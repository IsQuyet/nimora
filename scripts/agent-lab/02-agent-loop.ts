import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { loadEnvConfig } from '@next/env'
import { z } from 'zod'
import { readBlogMarkdownDirectory } from '../../modules/posts/server/directory-import'

/**
 * 第 2 课：手写完整的 Agent Loop（多工具菜单 + 单轮多调用 + 中间文本观察 + 步数熔断）
 *
 * 运行方式（PowerShell 走本地代理时）：
 *   $env:NODE_USE_ENV_PROXY='1'; $env:HTTPS_PROXY='http://127.0.0.1:7897'; npx tsx scripts/agent-lab/02-agent-loop.ts
 * 也可以自定义问题：
 *   npx tsx scripts/agent-lab/02-agent-loop.ts "作者是谁？博客里有几篇文章？"
 */

loadEnvConfig(process.cwd(), true)

const MAX_STEPS = 5

type ToolDefinition<Schema extends z.ZodType = z.ZodType> = {
  name: string
  description: string
  schema: Schema
  execute: (args: z.infer<Schema>) => Promise<string> | string
}

function defineTool<Schema extends z.ZodType>(definition: ToolDefinition<Schema>): ToolDefinition {
  return definition as unknown as ToolDefinition
}

function toOpenAIToolSchema(schema: z.ZodType) {
  const jsonSchema = z.toJSONSchema(schema) as Record<string, unknown>
  const rest = { ...jsonSchema }
  delete rest.$schema
  return rest
}

// 1. 定义 3 个分工明确的只读工具（组成多工具菜单）
const tools: ToolDefinition[] = [
  defineTool({
    name: 'read_site_config',
    description: '读取站点配置（content/site.json），查看站点名称、作者简介、项目列表与工作经历。',
    schema: z.strictObject({
      section: z
        .enum(['all', 'site', 'profile', 'projects', 'workExperience'])
        .describe('要读取的配置区块'),
    }),
    execute({ section }) {
      const raw = JSON.parse(readFileSync(join(process.cwd(), 'content', 'site.json'), 'utf8')) as Record<
        string,
        unknown
      >
      return section === 'all' ? JSON.stringify(raw) : JSON.stringify({ [section]: raw[section] ?? null })
    },
  }),
  defineTool({
    name: 'list_blog_posts',
    description: '列出仓库内置的所有示例文章清单（只返回 id、title、description，不含正文，省 Token）。',
    schema: z.strictObject({}),
    execute() {
      const posts = readBlogMarkdownDirectory()
      return JSON.stringify(
        posts.map(post => ({
          id: post.id,
          title: post.title,
          description: post.description,
        })),
      )
    },
  }),
  defineTool({
    name: 'read_blog_post',
    description: '根据文章 UUID 读取指定文章的完整 Markdown 正文内容。请先通过 list_blog_posts 获取准确 id。',
    schema: z.strictObject({
      postId: z.string().uuid().describe('文章 UUID'),
    }),
    execute({ postId }) {
      const posts = readBlogMarkdownDirectory()
      const found = posts.find(post => post.id === postId)
      if (!found) {
        return JSON.stringify({ error: `未找到 id 为 ${postId} 的文章，请先调用 list_blog_posts 确认可用 id。` })
      }
      return JSON.stringify({
        id: found.id,
        title: found.title,
        body: found.body,
      })
    },
  }),
]

type ResponsesOutputItem =
  | {
      type: 'function_call'
      id?: string
      call_id: string
      name: string
      arguments: string
    }
  | {
      type: 'message'
      role?: string
      content?: Array<{ type: string; text?: string }>
    }
  | {
      type: string
      [key: string]: unknown
    }

type ResponsesPayload = {
  id: string
  model?: string
  status?: string
  output: ResponsesOutputItem[]
  output_text?: string
  usage?: {
    input_tokens?: number
    input_tokens_details?: { cached_tokens?: number }
    output_tokens?: number
    total_tokens?: number
  }
}

async function callOpenAIResponses(body: Record<string, unknown>): Promise<ResponsesPayload> {
  const apiKey = process.env.OPENAI_API_KEY?.trim()
  if (!apiKey) {
    throw new Error('缺少 OPENAI_API_KEY。请在 .env.local 中添加 OPENAI_API_KEY 后重试。')
  }

  const baseUrl = (process.env.OPENAI_BASE_URL?.trim() || 'https://api.openai.com/v1').replace(/\/+$/, '')
  const model = process.env.OPENAI_MODEL?.trim() || 'gpt-4.1-mini'

  const response = await fetch(`${baseUrl}/responses`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${apiKey}`,
    },
    body: JSON.stringify({ model, ...body }),
  })

  if (!response.ok) {
    const errorText = await response.text()
    throw new Error(`OpenAI API 请求失败 (${response.status}): ${errorText}`)
  }

  return (await response.json()) as ResponsesPayload
}

function extractMessagesFromOutput(output: ResponsesOutputItem[]): string[] {
  const texts: string[] = []
  for (const item of output) {
    if (item.type === 'message' && Array.isArray(item.content)) {
      for (const part of item.content) {
        if (typeof part.text === 'string' && part.text.trim()) {
          texts.push(part.text.trim())
        }
      }
    }
  }
  return texts
}

async function executeToolCall(
  registry: Map<string, ToolDefinition>,
  call: Extract<ResponsesOutputItem, { type: 'function_call' }>,
): Promise<string> {
  const tool = registry.get(call.name)
  if (!tool) {
    return JSON.stringify({ error: `未知工具: ${call.name}` })
  }

  let rawArgs: unknown
  try {
    rawArgs = JSON.parse(call.arguments)
  } catch {
    return JSON.stringify({ error: '参数不是合法 JSON 字符串，请重新传参。' })
  }

  const validated = tool.schema.safeParse(rawArgs)
  if (!validated.success) {
    const issue = validated.error.issues[0]
    return JSON.stringify({
      error: `参数校验失败 (${issue?.path.join('.') || 'root'}): ${issue?.message ?? 'invalid arguments'}`,
    })
  }

  return await tool.execute(validated.data)
}

async function main() {
  const configuredModel = process.env.OPENAI_MODEL?.trim() || 'gpt-4.1-mini'
  const question =
    process.argv.slice(2).join(' ').trim() ||
    '这个站点配置了哪些项目？另外博客里介绍 Markdown 语法的文章有哪些大标题？请核对后告诉我。'

  const registry = new Map(tools.map(tool => [tool.name, tool]))
  const openAITools = tools.map(tool => ({
    type: 'function',
    name: tool.name,
    description: tool.description,
    parameters: toOpenAIToolSchema(tool.schema),
    strict: true,
  }))

  console.log('=== [初始化] Agent Loop 参数 ===')
  console.log('目标模型:', configuredModel)
  console.log('最大步数上限 (MAX_STEPS):', MAX_STEPS)
  console.log('用户问题:', question)
  console.log('完整工具菜单 (tools):')
  console.log(JSON.stringify(openAITools, null, 2))

  // 上下文账本：每轮持续追加「模型本轮 output」+「我们执行完的工具输出」
  const history: Array<Record<string, unknown>> = [{ role: 'user', content: question }]
  let totalTokens = 0

  for (let step = 1; step <= MAX_STEPS; step += 1) {
    console.log(`\n==================== [第 ${step} 轮请求] ====================`)
    console.log(`当前发送上下文条目数 (history.length): ${history.length}`)

    const response = await callOpenAIResponses({
      instructions:
        '你是 Nimora 站点的实验助手。回答关于站点配置或文章的问题时，请先用工具核对真实内容再总结，不要凭空猜测。',
      input: history,
      tools: openAITools,
    })

    const stepTokens = response.usage?.total_tokens ?? 0
    const cachedTokens = response.usage?.input_tokens_details?.cached_tokens ?? 0
    totalTokens += stepTokens

    console.log(
      `响应模型: ${response.model ?? configuredModel} | 本轮 Token: input=${response.usage?.input_tokens ?? 0} (cached=${cachedTokens}), output=${response.usage?.output_tokens ?? 0}, total=${stepTokens}`,
    )
    console.log(
      '本轮 output item 类型列表:',
      response.output.map(item => item.type),
    )

    // 先把模型本轮产出的所有内容（不管是中间说话还是 function_call）原样记入上下文账本
    history.push(...response.output)

    const spokenTexts = extractMessagesFromOutput(response.output)
    const functionCalls = response.output.filter(
      (item): item is Extract<ResponsesOutputItem, { type: 'function_call' }> => item.type === 'function_call',
    )

    // 2. 终止条件判断：本轮没有请求任何工具，说明模型已经准备好收尾回答了
    if (functionCalls.length === 0) {
      console.log('\n=== [循环正常结束] 模型未继续请求工具 ===')
      console.log(spokenTexts.join('\n\n') || response.output_text || '(无文本输出)')
      console.log(`\n累计执行轮数: ${step} | 累计消耗 Token: ${totalTokens}`)
      return
    }

    // 如果模型在调用工具的同一轮里也顺带说了一句过渡的话（例如"我去查一下"），这里会如实打印出来，但循环不结束
    if (spokenTexts.length > 0) {
      console.log('[模型本轮附带的中间文本]:', spokenTexts.join('\n'))
    }

    // 3. 并行执行本轮模型下达的所有工具工单，再一起回填到 history
    console.log(`[本轮并行执行 ${functionCalls.length} 个工具]:`)
    const outputs = await Promise.all(
      functionCalls.map(async call => {
        console.log(`  -> ${call.name}(${call.arguments}) [call_id=${call.call_id}]`)
        const result = await executeToolCall(registry, call)
        const preview = result.length > 180 ? `${result.slice(0, 180)}... (共 ${result.length} 字符)` : result
        console.log(`  <- ${call.name} 返回: ${preview}`)
        return {
          type: 'function_call_output',
          call_id: call.call_id,
          output: result,
        }
      }),
    )

    history.push(...outputs)
  }

  // 4. 步数熔断保护：走到这里说明模型连跑 MAX_STEPS 轮都还在叫工具，强制收尾避免死循环烧钱
  console.log(`\n=== [触发步数熔断] 已达到最大步数 ${MAX_STEPS}，强制移除工具让模型直接总结 ===`)
  const fallback = await callOpenAIResponses({
    instructions: '已达到工具调用步数上限。请只根据目前上下文里已经获取的信息给出最终答复，缺漏处明确说明。',
    input: history,
  })
  totalTokens += fallback.usage?.total_tokens ?? 0
  console.log(extractMessagesFromOutput(fallback.output).join('\n\n') || fallback.output_text || '(无文本输出)')
  console.log(`\n累计执行轮数: ${MAX_STEPS} (+1 收尾) | 累计消耗 Token: ${totalTokens}`)
}

main().catch(error => {
  const message = error instanceof Error ? error.message : String(error)
  const cause = error instanceof Error && 'cause' in error && error.cause ? ` (${String(error.cause)})` : ''
  console.error(`实验脚本运行失败: ${message}${cause}`)
  process.exitCode = 1
})
