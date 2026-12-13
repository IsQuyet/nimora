import type { CSSProperties } from 'react'
import type { Metadata, Viewport } from 'next'
import { Geist, Geist_Mono } from 'next/font/google'
import './globals.css'
import { OverlayScrollbar } from '@/components/layout/overlay-scrollbar'
import { AppMotionProvider } from '@/components/motion/motion-provider'
import { Toaster } from '@/components/ui/sonner'
import { ThemeProvider } from 'next-themes'
import { EnI18nProvider } from '@/lib/i18n/provider-en'
import { ZhI18nProvider } from '@/lib/i18n/provider-zh'
import { getRequestLocaleContext } from '@/modules/preferences/server/locale'
import { buildReducedMotionInitScript } from '@/lib/motion-preference'
import { getSiteUrl } from '@/lib/server/site-config'
import { buildAccentInitScript, normalizeAccentTheme } from '@/lib/theme-accent'
import { THEME_STORAGE_KEY } from '@/lib/theme-storage'
import { getSiteShell } from '@/modules/site/server/site'

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  themeColor: [
    { media: '(prefers-color-scheme: light)', color: '#ffffff' },
    { media: '(prefers-color-scheme: dark)', color: '#09090b' },
  ],
}

export async function generateMetadata(): Promise<Metadata> {
  const { site } = await getSiteShell()
  return {
    metadataBase: getSiteUrl(),
    alternates: {
      canonical: '/',
    },
    title: {
      default: site.name,
      template: `%s | ${site.name}`,
    },
    description: site.description,
    openGraph: {
      images: ['/cover.jpg'],
    },
  }
}

const geist = Geist({
  variable: '--font-geist',
  subsets: ['latin'],
})

const geistMono = Geist_Mono({
  variable: '--font-geist-mono',
  subsets: ['latin'],
})

/**
 * 根布局仅承担全站基础设施（字体、主题、强调色首帧脚本、国际化上下文、滚动条与全局通知），
 * 公开站壳、登录页极简壳与管理员后台壳分别由各自子路由布局独立托管。
 */
export default async function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode
}>) {
  const { preferences } = await getSiteShell()
  const { locale, preference } = await getRequestLocaleContext(preferences.defaultLocale ?? 'auto')
  const siteAccent = normalizeAccentTheme(preferences.accent)

  const content = (
    <>
      {children}
      <OverlayScrollbar />
      <Toaster position="bottom-right" closeButton />
    </>
  )

  const htmlAccentStyle =
    siteAccent.mode === 'hue'
      ? ({ '--accent-hue': String(siteAccent.hue) } as CSSProperties)
      : undefined

  return (
    <html
      lang={locale}
      data-accent={siteAccent.mode === 'hue' ? 'hue' : undefined}
      style={htmlAccentStyle}
      className={`${geist.variable} ${geistMono.variable}`}
      suppressHydrationWarning
    >
      <head>
        <script
          dangerouslySetInnerHTML={{
            __html: `${buildAccentInitScript(siteAccent)}${buildReducedMotionInitScript()}`,
          }}
        />
      </head>
      <body className="bg-background text-foreground tracking-tight antialiased">
        <AppMotionProvider>
          <ThemeProvider
            enableSystem={true}
            attribute="class"
            storageKey={THEME_STORAGE_KEY}
            defaultTheme="system"
          >
            {locale === 'zh' ? (
              <ZhI18nProvider preference={preference}>{content}</ZhI18nProvider>
            ) : (
              <EnI18nProvider preference={preference}>{content}</EnI18nProvider>
            )}
          </ThemeProvider>
        </AppMotionProvider>
      </body>
    </html>
  )
}
