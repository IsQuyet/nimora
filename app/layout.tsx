import type { Metadata, Viewport } from 'next'
import { Geist, Geist_Mono } from 'next/font/google'
import './globals.css'
import { Header } from '@/modules/site/ui/header'
import { Footer } from '@/modules/site/ui/footer'
import { OverlayScrollbar } from '@/components/layout/overlay-scrollbar'
import { Toaster } from '@/components/ui/sonner'
import { ThemeProvider } from 'next-themes'
import { EnI18nProvider } from '@/lib/i18n/provider-en'
import { ZhI18nProvider } from '@/lib/i18n/provider-zh'
import { getRequestLocaleContext } from '@/lib/i18n/server'
import { getSiteUrl } from '@/lib/server/site-config'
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

  const shell = (
    <>
      <div className="flex min-h-screen flex-col">
        <Header
          title={profileName}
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

  return (
    <html lang={locale} className={`${geist.variable} ${geistMono.variable}`} suppressHydrationWarning>
      <body className="bg-background text-foreground tracking-tight antialiased">
        <ThemeProvider
          enableSystem={true}
          attribute="class"
          storageKey="theme"
          defaultTheme="system"
        >
          {locale === 'zh' ? (
            <ZhI18nProvider preference={preference}>{shell}</ZhI18nProvider>
          ) : (
            <EnI18nProvider preference={preference}>{shell}</EnI18nProvider>
          )}
        </ThemeProvider>
      </body>
    </html>
  )
}
