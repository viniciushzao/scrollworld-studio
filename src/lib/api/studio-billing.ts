export interface HealthCheckResponse {
  healthy: boolean;
  timestamp: string;
  checks: {
    gemini: { status: string; message: string; latencyMs?: number };
    monid: {
      status: string;
      hasApiKey: boolean;
      balanceUsd?: number;
      message: string;
    };
    ffmpeg: { status: string; message: string };
    storage: { status: string; message: string };
  };
  errors: string[];
}

export interface UserCreditsResponse {
  userId: string | null;
  balanceUsd: number;
  currency: string;
  isGuest?: boolean;
}

export async function checkSystemHealth(): Promise<HealthCheckResponse> {
  try {
    const res = await fetch("/api/health");
    return await res.json();
  } catch (e: unknown) {
    const message = e instanceof Error ? e.message : String(e);
    const unavail = { status: "unhealthy", message: "Health check unreachable." };
    return {
      healthy: false,
      timestamp: new Date().toISOString(),
      checks: {
        gemini: unavail,
        monid: { ...unavail, hasApiKey: false },
        ffmpeg: unavail,
        storage: unavail,
      },
      errors: [`Health check failed: ${message}`],
    };
  }
}

export async function getUserCredits(): Promise<UserCreditsResponse> {
  try {
    const res = await fetch("/api/credits");
    if (res.ok) {
      const json = await res.json();
      if (json.success && json.data) return json.data;
    }
  } catch {}
  return { userId: null, balanceUsd: 0.0, currency: "USD", isGuest: true };
}

export async function topUpCredits(
  amountUsd: number,
  description: string = "Creator top-up"
) {
  try {
    const res = await fetch("/api/credits", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ amount: amountUsd, description }),
    });
    const json = await res.json();
    if (res.ok && json.success) {
      return {
        success: true,
        newBalanceUsd: json.data?.newBalanceUsd ?? amountUsd,
      };
    }
    return {
      success: false,
      newBalanceUsd: 0,
      error: json.error || "Failed to add credits",
    };
  } catch (e: unknown) {
    const message = e instanceof Error ? e.message : "Network error";
    return { success: false, newBalanceUsd: 0, error: message };
  }
}

export async function createCheckoutSession(params: {
  planId: string;
  interval?: "month" | "year";
  successUrl?: string;
  cancelUrl?: string;
}) {
  try {
    const res = await fetch("/api/billing/checkout", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(params),
    });
    const json = await res.json();
    if (res.ok && json.success && json.url) {
      return { success: true, url: json.url };
    }
    return {
      success: false,
      error: json.message || "Falha ao criar sessão Stripe",
    };
  } catch (e: unknown) {
    const message = e instanceof Error ? e.message : "Erro Stripe";
    return { success: false, error: message };
  }
}

export async function openCustomerPortal() {
  try {
    const res = await fetch("/api/billing/portal", { method: "POST" });
    const json = await res.json();
    if (res.ok && json.success && json.url) {
      return { success: true, url: json.url };
    }
    return { success: false, error: json.message || "Falha ao abrir portal" };
  } catch (e: unknown) {
    const message = e instanceof Error ? e.message : "Erro portal";
    return { success: false, error: message };
  }
}
