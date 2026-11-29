'use client'

import Link from 'next/link'
import { useI18n } from '@/lib/i18n'
import { routes } from '@/lib/routes'
import { AuthSecretGenerator, CallbackUrlBox, GitHubIdLookup } from '@/modules/auth/ui/admin-setup-tools'

export function AdminGuide({ siteOrigin }: { siteOrigin: string }) {
  const { t } = useI18n()

  return (
    <div className="space-y-8">
      <section className="space-y-3 rounded-2xl border p-5">
        <h2 className="font-medium">{t.guide.section1Title}</h2>
        <ul className="list-disc space-y-2 pl-5 text-sm text-muted-foreground">
          <li>
            {t.guide.section1Item1Prefix}{' '}
            <Link href={routes.admin.settingsSite} className="text-foreground underline underline-offset-4">
              {t.guide.section1Item1Link}
            </Link>
            .
          </li>
          <li>
            {t.guide.section1Item2Prefix}{' '}
            <Link href={routes.admin.settingsHomepage} className="text-foreground underline underline-offset-4">
              {t.guide.section1Item2Link}
            </Link>
            .
          </li>
          <li>
            {t.guide.section1Item3Prefix}{' '}
            <Link href={routes.admin.posts} className="text-foreground underline underline-offset-4">
              {t.guide.section1Item3LinkPosts}
            </Link>{' '}
            {t.guide.section1Item3And}{' '}
            <Link href={routes.admin.media} className="text-foreground underline underline-offset-4">
              {t.guide.section1Item3LinkMedia}
            </Link>
            {t.guide.section1Item3Suffix}
          </li>
        </ul>
      </section>

      <section className="space-y-3 rounded-2xl border p-5">
        <h2 className="font-medium">{t.guide.section2Title}</h2>
        <ul className="list-disc space-y-2 pl-5 text-sm text-muted-foreground">
          <li>
            {t.guide.section2Item1Prefix}{' '}
            <Link href={routes.admin.settingsStorage} className="text-foreground underline underline-offset-4">
              {t.guide.section2Item1Link}
            </Link>
            {t.guide.section2Item1Mid} <code className="text-foreground">AUTH_SECRET</code> {t.guide.section2Item1Suffix}
          </li>
          <li>
            {t.guide.section2Item2Prefix} <code className="text-foreground">auto</code> {t.guide.section2Item2Mid1}{' '}
            <code className="text-foreground">https://&lt;account-id&gt;.r2.cloudflarestorage.com</code> {t.guide.section2Item2Mid2}
          </li>
          <li>
            {t.guide.section2Item3}
          </li>
        </ul>
      </section>

      <section className="space-y-3 rounded-2xl border p-5">
        <h2 className="font-medium">{t.guide.section3Title}</h2>
        <ul className="list-disc space-y-2 pl-5 text-sm text-muted-foreground">
          <li>
            {t.guide.section3Item1Prefix}{' '}
            <Link href={routes.admin.settingsAgent} className="text-foreground underline underline-offset-4">
              {t.guide.section3Item1Link}
            </Link>
            .
          </li>
          <li>
            {t.guide.section3Item2Prefix} <code className="text-foreground">https://.../v1</code>
            {t.guide.section3Item2Mid}{' '}
            <code className="text-foreground">https://.../v1beta</code>.
          </li>
          <li>
            {t.guide.section3Item3}
          </li>
          <li>
            {t.guide.section3Item4Prefix} <code className="text-foreground">save_post_draft</code> {t.guide.section3Item4Suffix}
          </li>
        </ul>
      </section>

      <section className="space-y-5 rounded-2xl border p-5">
        <h2 className="font-medium">{t.guide.section4Title}</h2>

        <div className="space-y-2">
          <p className="text-xs font-medium text-foreground">{t.guide.helperCallbackUrl}</p>
          <CallbackUrlBox fallbackOrigin={siteOrigin} />
        </div>

        <div className="space-y-2">
          <p className="text-xs font-medium text-foreground">{t.guide.helperGithubId}</p>
          <GitHubIdLookup />
        </div>

        <div className="space-y-2">
          <p className="text-xs font-medium text-foreground">{t.guide.helperAuthSecret}</p>
          <AuthSecretGenerator />
        </div>
      </section>
    </div>
  )
}
