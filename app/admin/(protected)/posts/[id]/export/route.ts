import { unstable_rethrow } from 'next/navigation'
import { exportPostMarkdown } from '@/modules/posts/server/file-exchange'
import { withAdminPostStore } from '@/modules/posts/server/admin'

function errorResponse(message: string, status: number) {
  return new Response(message, {
    status,
    headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'private, no-store' },
  })
}

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const result = await withAdminPostStore(async store => {
      const { id } = await params
      const file = await exportPostMarkdown(store, id)
      if (file.status === 'missing') return errorResponse('This article does not exist.', 404)
      if (file.status === 'invalid') return errorResponse(file.message, 422)
      return new Response(file.source, {
        headers: {
          'Content-Type': 'text/markdown; charset=utf-8',
          'Content-Disposition': `attachment; filename="${file.filename}"`,
          'Cache-Control': 'private, no-store',
        },
      })
    })
    if (!result.authorized) return errorResponse('Sign in to download this Markdown file.', 401)
    return result.value
  } catch (error) {
    unstable_rethrow(error)
    console.error('[posts:export] Failed to export Markdown file:', error)
    return errorResponse('Could not export the Markdown file. Please try again.', 500)
  }
}
