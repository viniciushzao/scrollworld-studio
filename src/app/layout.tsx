import type { Metadata } from "next";
import { headers } from "next/headers";
import { Plus_Jakarta_Sans, Inter } from "next/font/google";
import "./globals.css";
import { AppShell } from "@/components/layout/AppShell";
import { ThemeProvider } from "@/lib/theme/context";
import { TrackingScripts } from "@/components/analytics/TrackingScripts";
import type { SupportedLocale } from "@/lib/i18n/types";
import {
  SITE_URL,
  SITE_TITLE_DEFAULT,
  SITE_TITLE_TEMPLATE,
} from "@/constants/seo";

export const viewport = {
  width: "device-width",
  initialScale: 1,
  maximumScale: 5,
  viewportFit: "cover" as const,
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#fbfbfd" },
    { media: "(prefers-color-scheme: dark)", color: "#000000" },
  ],
};

const jakarta = Plus_Jakarta_Sans({
  subsets: ["latin"],
  variable: "--font-jakarta",
  display: "swap",
});

const inter = Inter({
  subsets: ["latin"],
  variable: "--font-inter",
  display: "swap",
});

export const metadata: Metadata = {
  metadataBase: new URL(process.env.NEXT_PUBLIC_APP_URL || SITE_URL),
  title: {
    default: SITE_TITLE_DEFAULT,
    template: SITE_TITLE_TEMPLATE,
  },
  description:
    "Orbit Flow Space generates continuous frame-locked 60 FPS interactive video worlds with generative AI, zero buffering, and instant scroll-driven playback.",
  robots: {
    index: true,
    follow: true,
    googleBot: {
      index: true,
      follow: true,
      "max-image-preview": "large",
      "max-snippet": -1,
    },
  },
};

export default async function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  const headerStore = await headers();
  const headerLocale = headerStore.get("x-orbitflow-locale");
  const initialLocale: SupportedLocale =
    headerLocale === "pt-BR" || headerLocale === "es" ? headerLocale : "en";

  return (
    <html lang={initialLocale} className={`${jakarta.variable} ${inter.variable}`} suppressHydrationWarning>
      <head>
        <script
          dangerouslySetInnerHTML={{
            __html: `
              try {
                if ('scrollRestoration' in window.history) {
                  window.history.scrollRestoration = 'manual';
                }
                if (!window.location.hash) {
                  window.scrollTo(0, 0);
                }
              } catch (e) {}
              try {
                var primaryTheme = localStorage.getItem('orbitflow_theme');
                var legacyTheme = localStorage.getItem('scrollworld_theme');
                var savedTheme = (primaryTheme === 'light' || primaryTheme === 'dark' || primaryTheme === 'system')
                  ? primaryTheme
                  : (legacyTheme === 'light' || legacyTheme === 'dark' || legacyTheme === 'system')
                    ? legacyTheme
                    : null;
                var resolvedTheme = 'dark';
                if (savedTheme === 'light') {
                  resolvedTheme = 'light';
                } else if (savedTheme === 'dark') {
                  resolvedTheme = 'dark';
                } else if (savedTheme === 'system') {
                  resolvedTheme = window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
                }
                if (resolvedTheme === 'light') {
                  document.documentElement.classList.remove('dark');
                  document.documentElement.classList.add('light');
                  document.documentElement.setAttribute('data-theme', 'light');
                  document.documentElement.style.colorScheme = 'light';
                } else {
                  document.documentElement.classList.remove('light');
                  document.documentElement.classList.add('dark');
                  document.documentElement.setAttribute('data-theme', 'dark');
                  document.documentElement.style.colorScheme = 'dark';
                }
              } catch (e) {}
              try {
                var p = window.location.pathname || '/';
                var isSeoRoute = p === '/' || p === '/pt' || p === '/es' || p.indexOf('/pt/') === 0 || p.indexOf('/es/') === 0 || p.indexOf('/about') === 0 || p.indexOf('/samsung-s26-ultra') === 0 || p.indexOf('/demonstracao-vendas') === 0 || p.indexOf('/alternatives') === 0 || p.indexOf('/use-cases') === 0 || p.indexOf('/privacidade') === 0 || p.indexOf('/termos') === 0;
                if (!isSeoRoute) {
                  var primaryLocale = localStorage.getItem('orbitflow_locale');
                  var legacyLocale = localStorage.getItem('scrollworld_locale');
                  var savedLocale = (primaryLocale === 'en' || primaryLocale === 'pt-BR' || primaryLocale === 'es' || primaryLocale === 'zh-CN')
                    ? primaryLocale
                    : (legacyLocale === 'en' || legacyLocale === 'pt-BR' || legacyLocale === 'es' || legacyLocale === 'zh-CN')
                      ? legacyLocale
                      : null;
                  if (savedLocale) {
                    document.documentElement.lang = savedLocale;
                  }
                }
              } catch (e) {}
            `,
          }}
        />
        <link
          rel="preload"
          href="/generated/samsung_s26_desktop_hd.mp4?v=hd60-v4"
          as="fetch"
          crossOrigin="anonymous"
          media="(min-width: 768px)"
        />
        <link
          rel="preload"
          href="/generated/samsung_s26_mobile_hd.mp4?v=hd60-v4"
          as="fetch"
          crossOrigin="anonymous"
          media="(max-width: 767px)"
        />
        <link
          rel="prefetch"
          href="/generated/commercial/videos/commercial_full_desktop_hd.mp4?v=hd60-v4"
          as="fetch"
          crossOrigin="anonymous"
          media="(min-width: 768px)"
        />
        <link
          rel="prefetch"
          href="/generated/commercial/videos/commercial_full_mobile_hd.mp4?v=hd60-v4"
          as="fetch"
          crossOrigin="anonymous"
          media="(max-width: 767px)"
        />
      </head>
      <body>
        <TrackingScripts />
        <ThemeProvider defaultTheme="dark">
          <AppShell initialLocale={initialLocale}>{children}</AppShell>
        </ThemeProvider>
      </body>
    </html>
  );
}
