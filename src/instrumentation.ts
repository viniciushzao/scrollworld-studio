/**
 * Next.js Server Instrumentation Hook
 *
 * Registers Node-only runtime bridges (such as Redis session revocation) once
 * on server boot so every API route inherits distributed revocation state
 * without importing Node modules into the Edge middleware bundle.
 */
export async function register(): Promise<void> {
  if (process.env.NEXT_RUNTIME === "nodejs") {
    await import("@/lib/security/session-revocation-redis");
  }
}
