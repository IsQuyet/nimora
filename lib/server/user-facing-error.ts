import { ZodError } from 'zod'

/**
 * 显式声明可安全透传给前端展示的业务校验错误。
 * 与底层数据库 / 驱动 / 网络 / 未预期运行时异常严格隔离，避免破坏 `runAdminAction` 脱敏边界。
 */
export class UserFacingError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'UserFacingError'
  }
}

/**
 * 提取可安全展示给前端的单行错误消息；
 * - `UserFacingError`：返回其业务文案；
 * - `ZodError`：仅返回首条 `issues[0].message`（绝不返回整段 JSON 字符串）；
 * - 其它未知异常：返回 `null`，交由外层 `runAdminAction` 记服务端日志并统一脱敏。
 */
export function extractSafeErrorMessage(error: unknown): string | null {
  if (error instanceof UserFacingError) {
    return error.message
  }
  if (error instanceof ZodError) {
    return error.issues[0]?.message ?? null
  }
  return null
}
