import type { Metadata } from "next";
import Link from "next/link";

export const metadata: Metadata = {
  title: "404 — Page Not Found | OrbitFlow Studio",
  description: "The requested page could not be found on OrbitFlow Studio.",
  robots: {
    index: false,
    follow: false,
  },
};

export default function NotFound() {
  return (
    <main className="min-h-[70vh] flex flex-col items-center justify-center px-6 py-20 text-center bg-background text-foreground">
      <span className="inline-flex items-center px-3 py-1 rounded-full text-xs font-mono tracking-wider uppercase border border-black/10 dark:border-white/15 bg-black/[0.03] dark:bg-white/[0.05] text-[#6e6e73] dark:text-[#a1a1aa] mb-6">
        HTTP 404 • Not Found
      </span>
      <h1 className="text-3xl sm:text-5xl font-bold tracking-tight mb-4">
        Page Not Found
      </h1>
      <p className="max-w-md text-sm sm:text-base text-[#6e6e73] dark:text-[#a1a1aa] mb-8">
        The URL you requested does not exist or has been permanently removed. Explore our live 60 FPS showcase or return to the homepage.
      </p>
      <div className="flex flex-wrap items-center justify-center gap-3">
        <Link
          href="/"
          className="apple-button-primary h-11 px-6 text-sm inline-flex items-center justify-center"
        >
          Back to OrbitFlow Home
        </Link>
        <Link
          href="/samsung-s26-ultra"
          className="apple-button-secondary h-11 px-6 text-sm inline-flex items-center justify-center"
        >
          View Galaxy S26 Ultra Showcase
        </Link>
      </div>
    </main>
  );
}
