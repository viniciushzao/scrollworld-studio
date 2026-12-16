/**
 * Country-to-Currency Detection & Exchange Rate Conversion for Stripe Checkout
 * Keeps UI prices in USD while charging customers in their local currency.
 */

const EUROZONE_COUNTRIES = new Set([
  "AT", "BE", "CY", "DE", "EE", "ES", "FI", "FR", "GR", "HR",
  "IE", "IT", "LT", "LU", "LV", "MT", "NL", "PT", "SI", "SK",
]);

const COUNTRY_TO_CURRENCY: Record<string, string> = {
  BR: "brl",
  GB: "gbp",
  CA: "cad",
  AU: "aud",
  MX: "mxn",
  JP: "jpy",
  US: "usd",
};

const ZERO_DECIMAL_CURRENCIES = new Set(["jpy"]);

const FALLBACK_USD_RATES: Record<string, number> = {
  usd: 1,
  brl: 5.8,
  eur: 0.95,
  gbp: 0.79,
  cad: 1.42,
  aud: 1.56,
  mxn: 20.2,
  jpy: 152,
};

const RATE_CACHE_TTL_MS = 60 * 60 * 1000;

interface CachedRates {
  rates: Record<string, number>;
  fetchedAtMs: number;
}

let cachedRates: CachedRates | null = null;

export function resolveCountryFromRequest(request: Request): string {
  const cfCountry = request.headers.get("cf-ipcountry")?.trim().toUpperCase();
  if (cfCountry && /^[A-Z]{2}$/.test(cfCountry) && cfCountry !== "XX" && cfCountry !== "T1") {
    return cfCountry;
  }

  const acceptLang = request.headers.get("accept-language")?.toLowerCase() || "";
  if (acceptLang.includes("pt-br")) return "BR";
  if (acceptLang.includes("en-gb")) return "GB";
  if (acceptLang.includes("es-mx")) return "MX";
  if (acceptLang.includes("ja")) return "JP";

  return "US";
}

export function mapCountryToCurrency(countryCode: string): string {
  const upper = countryCode.trim().toUpperCase();
  if (EUROZONE_COUNTRIES.has(upper)) return "eur";
  return COUNTRY_TO_CURRENCY[upper] || "usd";
}

export async function getUsdExchangeRate(targetCurrency: string): Promise<number> {
  const code = targetCurrency.trim().toLowerCase();
  if (!code || code === "usd") return 1;

  const now = Date.now();
  if (cachedRates && now - cachedRates.fetchedAtMs < RATE_CACHE_TTL_MS) {
    return cachedRates.rates[code] ?? FALLBACK_USD_RATES[code] ?? 1;
  }

  try {
    const res = await fetch("https://open.er-api.com/v6/latest/USD", {
      signal: AbortSignal.timeout(2500),
    });
    if (res.ok) {
      const data = (await res.json()) as { rates?: Record<string, number> };
      if (data?.rates && typeof data.rates === "object") {
        const normalized: Record<string, number> = { ...FALLBACK_USD_RATES };
        for (const [k, v] of Object.entries(data.rates)) {
          if (typeof v === "number" && Number.isFinite(v) && v > 0) {
            normalized[k.toLowerCase()] = v;
          }
        }
        cachedRates = { rates: normalized, fetchedAtMs: now };
        return normalized[code] ?? FALLBACK_USD_RATES[code] ?? 1;
      }
    }
  } catch {
    // Fallback to static rates so checkout never fails on FX API timeout
  }

  return FALLBACK_USD_RATES[code] ?? 1;
}

export function toStripeUnitAmount(amountUsd: number, currency: string, exchangeRate: number): number {
  const code = currency.trim().toLowerCase();
  const converted = amountUsd * (exchangeRate > 0 ? exchangeRate : 1);
  if (ZERO_DECIMAL_CURRENCIES.has(code)) {
    return Math.max(1, Math.round(converted));
  }
  return Math.max(50, Math.round(converted * 100));
}
