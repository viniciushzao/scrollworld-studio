/**
 * Stripe Billing Plans & Credit Top-Up Packages Configuration
 * Defines subscription tiers, one-time credit top-ups, pricing models, and Stripe line items.
 */

import { toStripeUnitAmount } from "./currency";

export type PlanType = "subscription" | "credit_topup";
export type BillingInterval = "month" | "year";

export interface BillingPlan {
  id: string;
  name: string;
  tagline: string;
  type: PlanType;
  popular?: boolean;
  roleUpgrade?: "PRO" | "CREATOR";
  creditsMonthlyUsd?: number;
  monthlyPriceUsd: number;
  yearlyPriceUsd: number;
  stripePriceMonthlyEnv?: string;
  stripePriceYearlyEnv?: string;
  features: string[];
  specs: {
    resolution: string;
    fps: string;
    aiModel: string;
    retention: string;
    concurrency: number;
  };
}

export interface CreditPack {
  id: string;
  name: string;
  priceUsd: number;
  creditsGivenUsd: number;
  bonusPercent: number;
  popular?: boolean;
  stripePriceEnv?: string;
  description: string;
}

export const SUBSCRIPTION_PLANS: Record<string, BillingPlan> = {
  "creator-pro": {
    id: "creator-pro",
    name: "Creator Pro",
    tagline: "Para criadores e marcas que exigem qualidade cinematográfica e velocidade",
    type: "subscription",
    popular: true,
    roleUpgrade: "PRO",
    creditsMonthlyUsd: 35.0,
    monthlyPriceUsd: 29.0,
    yearlyPriceUsd: 290.0,
    stripePriceMonthlyEnv: "STRIPE_PRICE_PRO_MONTHLY",
    stripePriceYearlyEnv: "STRIPE_PRICE_PRO_YEARLY",
    features: [
      "$35.00 em créditos de renderização todo mês",
      "Exportação 4K Ultra-HD a 60 FPS fluídos",
      "Acesso completo à engine de geração contínua 60 FPS",
      "Remoção total de marca d'água OrbitFlow",
      "Web Component autônomo <orbit-flow> ilimitado",
      "Suporte prioritário via chat & Discord",
    ],
    specs: {
      resolution: "4K (3840x2160)",
      fps: "60 FPS Nativo",
      aiModel: "OrbitFlow Motion + Gemini 3.8",
      retention: "Projetos salvos por 1 ano",
      concurrency: 3,
    },
  },
  "studio-team": {
    id: "studio-team",
    name: "Studio Team",
    tagline: "Para agências, estúdios de design e equipes com alta demanda de renderização",
    type: "subscription",
    popular: false,
    roleUpgrade: "PRO",
    creditsMonthlyUsd: 100.0,
    monthlyPriceUsd: 79.0,
    yearlyPriceUsd: 790.0,
    stripePriceMonthlyEnv: "STRIPE_PRICE_TEAM_MONTHLY",
    stripePriceYearlyEnv: "STRIPE_PRICE_TEAM_YEARLY",
    features: [
      "$100.00 em créditos de renderização todo mês",
      "Fila de GPU dedicada de alta prioridade (tempo de espera zero)",
      "Colaboração em equipe com assentos múltiplos",
      "Player customizável com identidade visual da sua agência",
      "Exportação em pacote autônomo offline (HTML único)",
      "SLA de geração com 99.9% de disponibilidade",
      "Gerente de conta técnico dedicado",
    ],
    specs: {
      resolution: "4K ProRes / H.265 Master",
      fps: "60 FPS Nativo",
      aiModel: "OrbitFlow Enterprise + Gemini 3.8 Pro",
      retention: "Projetos permanentes",
      concurrency: 10,
    },
  },
};

export const CREDIT_PACKS: Record<string, CreditPack> = {
  "starter-10": {
    id: "starter-10",
    name: "Recarga Starter",
    priceUsd: 10.0,
    creditsGivenUsd: 10.0,
    bonusPercent: 0,
    popular: false,
    stripePriceEnv: "STRIPE_PRICE_STARTER_10",
    description: "~8 cenas completas em 60 FPS com IA",
  },
  "starter-25": {
    id: "starter-25",
    name: "Recarga Creator Plus",
    priceUsd: 25.0,
    creditsGivenUsd: 27.5, // 10% bônus
    bonusPercent: 10,
    popular: true,
    stripePriceEnv: "STRIPE_PRICE_STARTER_25",
    description: "~22 cenas completas (+10% bônus em créditos)",
  },
  "starter-50": {
    id: "starter-50",
    name: "Recarga Studio Max",
    priceUsd: 50.0,
    creditsGivenUsd: 60.0, // 20% bônus
    bonusPercent: 20,
    popular: false,
    stripePriceEnv: "STRIPE_PRICE_STARTER_50",
    description: "~50 cenas completas (+20% bônus em créditos)",
  },
};

/**
 * Finds a subscription plan by ID
 */
export function getSubscriptionPlan(planId: string): BillingPlan | null {
  if (typeof planId !== "string" || !Object.hasOwn(SUBSCRIPTION_PLANS, planId)) {
    return null;
  }
  return SUBSCRIPTION_PLANS[planId];
}

/**
 * Finds a credit top-up pack by ID
 */
export function getCreditPack(packId: string): CreditPack | null {
  if (typeof packId !== "string" || !Object.hasOwn(CREDIT_PACKS, packId)) {
    return null;
  }
  return CREDIT_PACKS[packId];
}

const TEMPLATE_PRICE_PLACEHOLDERS = new Set([
  "price_starter_10_usd",
  "price_starter_25_usd",
  "price_starter_50_usd",
  "price_creator_pro_monthly",
  "price_creator_pro_yearly",
  "price_studio_team_monthly",
  "price_studio_team_yearly",
]);

function resolveConfiguredPriceId(envVarName?: string): string | undefined {
  if (!envVarName) return undefined;
  const val = process.env[envVarName]?.trim();
  if (!val || TEMPLATE_PRICE_PLACEHOLDERS.has(val) || !val.startsWith("price_")) {
    return undefined;
  }
  return val;
}

/**
 * Resolves or constructs line_items for Stripe Checkout Session
 * Uses configured priceId if available, or falls back to inline price_data
 */
export function buildStripeLineItems(params: {
  planId: string;
  interval?: BillingInterval;
  currency?: string;
  exchangeRate?: number;
}): {
  lineItems: any[];
  mode: "subscription" | "payment";
  metadata: {
    planId: string;
    planType: PlanType;
    creditAmount: string;
    billingInterval?: string;
  };
} {
  const { planId, interval = "month", currency = "usd", exchangeRate = 1 } = params;
  const targetCurrency = currency.trim().toLowerCase() || "usd";
  const useLocalCurrency = targetCurrency !== "usd";

  // 1. Check if it's a subscription plan
  const subPlan = getSubscriptionPlan(planId);
  if (subPlan) {
    const isYearly = interval === "year";
    const amountUsd = isYearly ? subPlan.yearlyPriceUsd : subPlan.monthlyPriceUsd;
    const priceEnvName = isYearly ? subPlan.stripePriceYearlyEnv : subPlan.stripePriceMonthlyEnv;
    const configuredPriceId = useLocalCurrency ? undefined : resolveConfiguredPriceId(priceEnvName);

    const lineItems = configuredPriceId
      ? [{ price: configuredPriceId, quantity: 1 }]
      : [
          {
            price_data: {
              currency: targetCurrency,
              product_data: {
                name: `OrbitFlow Studio - ${subPlan.name}`,
                description: `${subPlan.tagline} (${isYearly ? "Cobrança Anual" : "Cobrança Mensal"})`,
              },
              unit_amount: toStripeUnitAmount(amountUsd, targetCurrency, exchangeRate),
              recurring: {
                interval: isYearly ? "year" : "month",
              },
            },
            quantity: 1,
          },
        ];

    return {
      lineItems,
      mode: "subscription",
      metadata: {
        planId: subPlan.id,
        planType: "subscription",
        creditAmount: String((subPlan.creditsMonthlyUsd || 0) * (isYearly ? 12 : 1)),
        billingInterval: interval,
      },
    };
  }

  // 2. Check if it's a credit top-up pack
  const creditPack = getCreditPack(planId);
  if (creditPack) {
    const configuredPriceId = useLocalCurrency ? undefined : resolveConfiguredPriceId(creditPack.stripePriceEnv);

    const lineItems = configuredPriceId
      ? [{ price: configuredPriceId, quantity: 1 }]
      : [
          {
            price_data: {
              currency: targetCurrency,
              product_data: {
                name: `OrbitFlow Studio - ${creditPack.name} ($${creditPack.creditsGivenUsd.toFixed(2)} Créditos)`,
                description: creditPack.description,
              },
              unit_amount: toStripeUnitAmount(creditPack.priceUsd, targetCurrency, exchangeRate),
            },
            quantity: 1,
          },
        ];

    return {
      lineItems,
      mode: "payment",
      metadata: {
        planId: creditPack.id,
        planType: "credit_topup",
        creditAmount: String(creditPack.creditsGivenUsd),
      },
    };
  }

  throw new Error(`Plano ou pacote de recarga não encontrado para o ID: ${planId}`);
}
