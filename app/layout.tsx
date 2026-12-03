import type { CSSProperties } from 'react'
import type { Metadata, Viewport } from 'next'
import { Geist, Geist_Mono } from 'next/font/google'
import './globals.css'
import { Header } from '@/modules/site/ui/header'
import { Footer } from '@/modules/site/ui/footer'
import { OverlayScrollbar } from '@/components/layout/overlay-scrollbar'
import { AppMotionProvider } from '@/components/motion/motion-provider'
import { Toaster } from '@/components/ui/sonner'
import { ThemeProvider } from 'next-themes'
import { EnI18nProvider } from '@/lib/i18n/provider-en'
import { ZhI18nProvider } from '@/lib/i18n/provider-zh'
import { getRequestLocaleContext } from '@/lib/i18n/server'
import { buildReducedMotionInitScript } from '@/lib/motion-preference'
import { getSiteUrl } from '@/lib/server/site-config'
import { buildAccentInitScript, normalizeAccentTheme } from '@/lib/theme-accent'
import { getPublicAgentRuntimeStatus } from '@/modules/agent/server/runtime-status'
import { SiteAgentDrawer } from '@/modules/agent/ui/site-agent-drawer'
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

export default async function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode
}>) {
  const [{ site, profileName }, agentRuntime] = await Promise.all([
    getSiteShell(),
    getPublicAgentRuntimeStatus(),
  ])
  const { locale, preference } = await getRequestLocaleContext(site.defaultLocale ?? 'auto')
  const siteAccent = normalizeAccentTheme(site.accent)

  const shell = (
    <>
      <div className="flex min-h-screen flex-col">
        <Header
          title={profileName}
          defaultAccent={siteAccent}
          agentSlot={
            <SiteAgentDrawer
              databaseConfigured={agentRuntime.databaseConfigured}
              publicChatEnabled={agentRuntime.publicChatEnabled}
              publicConfigured={agentRuntime.publicConfigured}
              publicModel={agentRuntime.publicModel}
              publicModels={agentRuntime.publicModels}
            />
          }
        />
        <div className="flex-1">{children}</div>
        <Footer />
      </div>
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
            __html: `(function(){try{if(!localStorage.getItem('nimora-theme')){var t=localStorage.getItem('theme');if(t){localStorage.setItem('nimora-theme',t);localStorage.removeItem('theme');}}}catch(e){}})();${buildAccentInitScript(siteAccent)}${buildReducedMotionInitScript()}`,
          }}
        />
      </head>
      <body className="bg-background text-foreground tracking-tight antialiased">
        <AppMotionProvider>
          <ThemeProvider
            enableSystem={true}
            attribute="class"
            storageKey="nimora-theme"
            defaultTheme="system"
          >
            {locale === 'zh' ? (
              <ZhI18nProvider preference={preference}>{shell}</ZhI18nProvider>
            ) : (
              <EnI18nProvider preference={preference}>{shell}</EnI18nProvider>
            )}
          </ThemeProvider>
        </AppMotionProvider>
      </body>
    </html>
  )
}
