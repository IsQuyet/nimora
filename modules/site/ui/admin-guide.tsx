import Link from 'next/link'
import { routes } from '@/lib/routes'
import { AuthSecretGenerator, CallbackUrlBox, GitHubIdLookup } from '@/modules/auth/ui/admin-setup-tools'

export function AdminGuide({ siteOrigin }: { siteOrigin: string }) {
  return (
    <div className="space-y-8">
      <section className="space-y-3 rounded-2xl border p-5">
        <h2 className="font-medium">1. First-run checklist</h2>
        <ul className="list-disc space-y-2 pl-5 text-sm text-muted-foreground">
          <li>
            Update site title, bio, social links, projects, and work experience in{' '}
            <Link href={routes.admin.settingsSite} className="text-foreground underline underline-offset-4">
              Settings → Site
            </Link>
            .
          </li>
          <li>
            Arrange homepage section order and visibility in{' '}
            <Link href={routes.admin.settingsHomepage} className="text-foreground underline underline-offset-4">
              Settings → Homepage
            </Link>
            .
          </li>
          <li>
            Edit or delete the seeded sample entries in{' '}
            <Link href={routes.admin.posts} className="text-foreground underline underline-offset-4">
              Posts
            </Link>{' '}
            and{' '}
            <Link href={routes.admin.media} className="text-foreground underline underline-offset-4">
              Media
            </Link>
            ; deleted seed items will not return on future restarts.
          </li>
        </ul>
      </section>

      <section className="space-y-3 rounded-2xl border p-5">
        <h2 className="font-medium">2. Object storage (S3 / Cloudflare R2)</h2>
        <ul className="list-disc space-y-2 pl-5 text-sm text-muted-foreground">
          <li>
            Configure storage under{' '}
            <Link href={routes.admin.settingsStorage} className="text-foreground underline underline-offset-4">
              Settings → Storage
            </Link>
            . Credentials are encrypted with <code className="text-foreground">AUTH_SECRET</code> and stored in PostgreSQL.
          </li>
          <li>
            For Cloudflare R2, use <code className="text-foreground">auto</code> as Region and{' '}
            <code className="text-foreground">https://&lt;account-id&gt;.r2.cloudflarestorage.com</code> as Endpoint URL (without the bucket name).
          </li>
          <li>
            Uploaded images are validated and converted to WebP before storage; keep uploads under 4.5 MB on serverless deployments (10 MB on self-hosted).
          </li>
        </ul>
      </section>

      <section className="space-y-3 rounded-2xl border p-5">
        <h2 className="font-medium">3. AI writing assistant</h2>
        <ul className="list-disc space-y-2 pl-5 text-sm text-muted-foreground">
          <li>
            Configure OpenAI, Anthropic, Google, or any custom third-party provider in{' '}
            <Link href={routes.admin.settingsAgent} className="text-foreground underline underline-offset-4">
              Settings → Agent
            </Link>
            .
          </li>
          <li>
            OpenAI-compatible and Anthropic endpoints expect <code className="text-foreground">https://.../v1</code>; Google Generative AI endpoints expect{' '}
            <code className="text-foreground">https://.../v1beta</code>.
          </li>
          <li>
            Click Fetch to discover upstream models or add model IDs manually. Only enabled models appear in the header assistant drawer.
          </li>
          <li>
            Draft updates proposed by the assistant via <code className="text-foreground">save_post_draft</code> always pause for a side-by-side diff approval and never publish directly.
          </li>
        </ul>
      </section>

      <section className="space-y-5 rounded-2xl border p-5">
        <h2 className="font-medium">4. Helper tools</h2>

        <div className="space-y-2">
          <p className="text-xs font-medium text-foreground">GitHub OAuth callback URL</p>
          <CallbackUrlBox fallbackOrigin={siteOrigin} />
        </div>

        <div className="space-y-2">
          <p className="text-xs font-medium text-foreground">Find GitHub numeric user ID</p>
          <GitHubIdLookup />
        </div>

        <div className="space-y-2">
          <p className="text-xs font-medium text-foreground">Generate AUTH_SECRET</p>
          <AuthSecretGenerator />
        </div>
      </section>
    </div>
  )
}
