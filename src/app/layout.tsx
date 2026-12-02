import type { Metadata } from "next";
import { Plus_Jakarta_Sans, Inter } from "next/font/google";
import "./globals.css";
import { AppShell } from "@/components/layout/AppShell";
import { ThemeProvider } from "@/lib/theme/context";
import { TrackingScripts } from "@/components/analytics/TrackingScripts";
import { SITE_TITLE_DEFAULT, SITE_TITLE_TEMPLATE } from "@/constants/seo";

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
  metadataBase: new URL(process.env.NEXT_PUBLIC_APP_URL || "http://localhost:3000"),
  title: {
    default: SITE_TITLE_DEFAULT,
    template: SITE_TITLE_TEMPLATE,
  },
  description:
    "Orbit Flow Space generates continuous frame-locked 60 FPS interactive video worlds with generative AI, zero buffering, and instant scroll-driven playback.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className={`${jakarta.variable} ${inter.variable}`} suppressHydrationWarning>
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
                var primaryLocale = localStorage.getItem('orbitflow_locale');
                var legacyLocale = localStorage.getItem('scrollworld_locale');
                var savedLocale = (primaryLocale === 'en' || primaryLocale === 'pt-BR' || primaryLocale === 'zh-CN')
                  ? primaryLocale
                  : (legacyLocale === 'en' || legacyLocale === 'pt-BR' || legacyLocale === 'zh-CN')
                    ? legacyLocale
                    : null;
                if (savedLocale) {
                  document.documentElement.lang = savedLocale;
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
          <AppShell>{children}</AppShell>
        </ThemeProvider>
      </body>
    </html>
  );
}
