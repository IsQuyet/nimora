import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { loadEnvConfig } from '@next/env'
import { z } from 'zod'

/**
 * 第 1 课：最小 Tool Calling 单步协议实验（基于 OpenAI Responses API）
 *
 * 运行方式：
 *   1. 在 .env.local 填入 OPENAI_API_KEY=sk-...（可选 OPENAI_MODEL=gpt-4.1-mini）
 *   2. 执行：npx tsx scripts/agent-lab/01-tool-call.ts
 *   3. 也可自定义问题：npx tsx scripts/agent-lab/01-tool-call.ts "网站作者是谁？"
 */

loadEnvConfig(process.cwd(), true)

// 1. 定义工具入参契约（用 Zod v4 描述：既能自动生成 JSON Schema 给模型看，也能在执行前校验模型传回的参数）
const readSiteSummaryArgsSchema = z.strictObject({
  section: z
    .enum(['all', 'site', 'profile', 'projects', 'workExperience'])
    .describe('要查看的站点配置区块，不确定时传 all'),
})

function executeReadSiteSummary(args: z.infer<typeof readSiteSummaryArgsSchema>): string {
  const siteFile = join(process.cwd(), 'content', 'site.json')
  const raw = JSON.parse(readFileSync(siteFile, 'utf8')) as Record<string, unknown>

  if (args.section === 'all') {
    return JSON.stringify(raw)
  }

  return JSON.stringify({ [args.section]: raw[args.section] ?? null })
}

function toOpenAIToolSchema(schema: z.ZodType) {
  const jsonSchema = z.toJSONSchema(schema) as Record<string, unknown>
  const rest = { ...jsonSchema }
  delete rest.$schema
  return rest
}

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
  status?: string
  output: ResponsesOutputItem[]
  output_text?: string
  usage?: {
    input_tokens?: number
    output_tokens?: number
    total_tokens?: number
  }
}

async function callOpenAIResponses(body: Record<string, unknown>): Promise<ResponsesPayload> {
  const apiKey = process.env.OPENAI_API_KEY?.trim()
  if (!apiKey) {
    throw new Error('缺少 OPENAI_API_KEY。请在 .env.local 中添加 OPENAI_API_KEY=你的密钥 后重试。')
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

function extractText(payload: ResponsesPayload): string {
  if (typeof payload.output_text === 'string' && payload.output_text.trim()) {
    return payload.output_text
  }
  const chunks: string[] = []
  for (const item of payload.output) {
    if (item.type === 'message' && Array.isArray(item.content)) {
      for (const part of item.content) {
        if (typeof part.text === 'string') chunks.push(part.text)
      }
    }
  }
  return chunks.join('\n')
}

async function main() {
  const question = process.argv.slice(2).join(' ').trim() || '这个站点配置了哪些项目？请简短介绍。'

  const tools = [
    {
      type: 'function',
      name: 'read_site_summary',
      description: '读取站点配置文件（content/site.json）中的站点信息、作者资料、项目与工作经历。',
      parameters: toOpenAIToolSchema(readSiteSummaryArgsSchema),
      strict: true,
    },
  ]

  const initialInput: Array<Record<string, unknown>> = [
    {
      role: 'user',
      content: question,
    },
  ]

  console.log('=== [第 1 次请求] 发给模型的工具定义与用户问题 ===')
  console.log('问题:', question)
  console.log('工具 Schema:', JSON.stringify(tools, null, 2))

  const firstTurn = await callOpenAIResponses({
    instructions: '你是 Nimora 站点的实验助手。遇到站点配置或项目相关问题时，先调用工具读取真实数据再回答。',
    input: initialInput,
    tools,
  })

  console.log('\n=== [第 1 次响应] 模型返回的 output items ===')
  console.log(JSON.stringify(firstTurn.output, null, 2))
  console.log('Token 用量:', firstTurn.usage ?? {})

  const functionCalls = firstTurn.output.filter(
    (item): item is Extract<ResponsesOutputItem, { type: 'function_call' }> => item.type === 'function_call',
  )

  if (functionCalls.length === 0) {
    console.log('\n模型未调用工具，直接回复：')
    console.log(extractText(firstTurn))
    return
  }

  // 2. 在我们自己的服务端校验参数并执行本地函数（模型本身不运行代码）
  const toolOutputs: Array<Record<string, unknown>> = []
  for (const call of functionCalls) {
    console.log(`\n=== [本地执行工具] ${call.name} (call_id: ${call.call_id}) ===`)
    console.log('模型生成的原始参数字符串:', call.arguments)

    if (call.name !== 'read_site_summary') {
      toolOutputs.push({
        type: 'function_call_output',
        call_id: call.call_id,
        output: JSON.stringify({ error: `未知工具: ${call.name}` }),
      })
      continue
    }

    let parsedJson: unknown
    try {
      parsedJson = JSON.parse(call.arguments)
    } catch {
      toolOutputs.push({
        type: 'function_call_output',
        call_id: call.call_id,
        output: JSON.stringify({ error: '参数不是合法 JSON' }),
      })
      continue
    }

    const validated = readSiteSummaryArgsSchema.safeParse(parsedJson)
    if (!validated.success) {
      toolOutputs.push({
        type: 'function_call_output',
        call_id: call.call_id,
        output: JSON.stringify({ error: validated.error.issues[0]?.message ?? '参数校验失败' }),
      })
      continue
    }

    const result = executeReadSiteSummary(validated.data)
    console.log('工具返回结果:', result)
    toolOutputs.push({
      type: 'function_call_output',
      call_id: call.call_id,
      output: result,
    })
  }

  // 3. 把第一轮输入 + 模型返回的 function_call + 我们的 function_call_output 拼起来发回模型
  // （这里采用无状态显式传递完整历史，不依赖 OpenAI 服务端 previous_response_id）
  console.log('\n=== [第 2 次请求] 把工具执行结果回传给模型 ===')
  const secondTurn = await callOpenAIResponses({
    instructions: '你是 Nimora 站点的实验助手。根据工具返回的数据准确回答用户问题。',
    input: [...initialInput, ...firstTurn.output, ...toolOutputs],
    tools,
  })

  console.log('\n=== [第 2 次响应] 模型结合工具结果生成的最终回复 ===')
  console.log(extractText(secondTurn))
  console.log('Token 用量:', secondTurn.usage ?? {})
}

main().catch(error => {
  const message = error instanceof Error ? error.message : String(error)
  const cause = error instanceof Error && 'cause' in error && error.cause ? ` (${String(error.cause)})` : ''
  console.error(`实验脚本运行失败: ${message}${cause}`)
  process.exitCode = 1
})
