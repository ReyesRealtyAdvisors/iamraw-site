export type AIProvider = "openrouter" | "openai" | "gemini";
export type AIKind = "ai_chat" | "ai_image";

export interface AllowedModelSpec {
  provider: AIProvider;
  upstreamModel: string;
  kind: AIKind;
  /** Minimum pre-flight balance required in micro-USD (1_000_000 = $1.00) */
  minBalanceMicroUsd: number;
  /** Fallback wholesale floor cost in micro-USD if upstream omits exact cost */
  fallbackWholesaleMicroUsd: number;
  /** Wholesale input cost per 1M tokens in micro-USD */
  inputPerMillionMicroUsd?: number;
  /** Wholesale output cost per 1M tokens in micro-USD */
  outputPerMillionMicroUsd?: number;
}

export const MICRO_USD_PER_DOLLAR = 1_000_000;
export const MIN_CHARGE_MICRO_USD = 1_000; // $0.001 minimum charge

export const CREDIT_PACKS: Record<
  string,
  { name: string; retailUsd: number; creditsMicroUsd: number }
> = {
  starter: { name: "Starter Pack", retailUsd: 10, creditsMicroUsd: 10_000_000 },
  studio: { name: "Studio Pack", retailUsd: 25, creditsMicroUsd: 27_500_000 },
  agency: { name: "Agency Pack", retailUsd: 75, creditsMicroUsd: 85_000_000 },
};

/**
 * Curated studio model allowlist per IMRAW_CREDITS_PROXY_DESIGN.md.
 * Declines unapproved/arbitrary models to prevent abuse or unbounded bills.
 */
export const ALLOWED_MODELS: Record<string, AllowedModelSpec> = {
  // OpenRouter curated models
  "google/gemini-2.5-flash": {
    provider: "openrouter",
    upstreamModel: "google/gemini-2.5-flash",
    kind: "ai_chat",
    minBalanceMicroUsd: 50_000,
    fallbackWholesaleMicroUsd: 5_000,
    inputPerMillionMicroUsd: 300_000,
    outputPerMillionMicroUsd: 2_500_000,
  },
  "openai/gpt-4o-mini": {
    provider: "openrouter",
    upstreamModel: "openai/gpt-4o-mini",
    kind: "ai_chat",
    minBalanceMicroUsd: 50_000,
    fallbackWholesaleMicroUsd: 5_000,
    inputPerMillionMicroUsd: 150_000,
    outputPerMillionMicroUsd: 600_000,
  },
  "anthropic/claude-sonnet-4": {
    provider: "openrouter",
    upstreamModel: "anthropic/claude-sonnet-4",
    kind: "ai_chat",
    minBalanceMicroUsd: 50_000,
    fallbackWholesaleMicroUsd: 15_000,
    inputPerMillionMicroUsd: 3_000_000,
    outputPerMillionMicroUsd: 15_000_000,
  },
  "google/gemini-3-pro-image": {
    provider: "openrouter",
    upstreamModel: "google/gemini-3-pro-image",
    kind: "ai_image",
    minBalanceMicroUsd: 250_000,
    fallbackWholesaleMicroUsd: 65_000,
  },
  "google/gemini-nano-banana-3": {
    provider: "openrouter",
    upstreamModel: "google/gemini-nano-banana-3",
    kind: "ai_image",
    minBalanceMicroUsd: 250_000,
    fallbackWholesaleMicroUsd: 45_000,
  },
  "openai/gpt-5.4-image-2": {
    provider: "openrouter",
    upstreamModel: "openai/gpt-5.4-image-2",
    kind: "ai_image",
    minBalanceMicroUsd: 250_000,
    fallbackWholesaleMicroUsd: 80_000,
  },

  // Direct OpenAI models (optional direct routing when provider="openai")
  "gpt-4o-mini": {
    provider: "openai",
    upstreamModel: "gpt-4o-mini",
    kind: "ai_chat",
    minBalanceMicroUsd: 50_000,
    fallbackWholesaleMicroUsd: 5_000,
    inputPerMillionMicroUsd: 150_000,
    outputPerMillionMicroUsd: 600_000,
  },
  "gpt-image-1": {
    provider: "openai",
    upstreamModel: "gpt-image-1",
    kind: "ai_image",
    minBalanceMicroUsd: 250_000,
    fallbackWholesaleMicroUsd: 80_000,
  },

  // Direct Gemini models (optional direct routing when provider="gemini")
  "gemini-2.5-flash": {
    provider: "gemini",
    upstreamModel: "gemini-2.5-flash",
    kind: "ai_chat",
    minBalanceMicroUsd: 50_000,
    fallbackWholesaleMicroUsd: 5_000,
    inputPerMillionMicroUsd: 300_000,
    outputPerMillionMicroUsd: 2_500_000,
  },
  "gemini-2.5-flash-image": {
    provider: "gemini",
    upstreamModel: "gemini-2.5-flash-image",
    kind: "ai_image",
    minBalanceMicroUsd: 250_000,
    fallbackWholesaleMicroUsd: 45_000,
  },
};

export function resolveAllowedModel(
  model: string,
  requestedProvider?: string
): AllowedModelSpec | null {
  const spec = ALLOWED_MODELS[model];
  if (!spec) return null;
  if (requestedProvider && requestedProvider !== spec.provider) {
    // Allow explicit openrouter override for namespaced models
    if (requestedProvider === "openrouter" && model.includes("/")) {
      return { ...spec, provider: "openrouter" };
    }
    return null;
  }
  return spec;
}

export function getMarginMultiplier(): number {
  const raw = Number(process.env.CREDIT_MARGIN_MULTIPLIER ?? "2.5");
  if (!Number.isFinite(raw) || raw < 1.0 || raw > 10.0) return 2.5;
  return raw;
}

export function computeChargeMicroUsd(params: {
  spec: AllowedModelSpec;
  reportedCostUsd?: number | null;
  promptTokens?: number | null;
  completionTokens?: number | null;
  margin?: number;
}): { upstreamMicroUsd: number; chargeMicroUsd: number; margin: number } {
  const margin = params.margin ?? getMarginMultiplier();
  let upstreamMicroUsd = 0;

  if (
    typeof params.reportedCostUsd === "number" &&
    Number.isFinite(params.reportedCostUsd) &&
    params.reportedCostUsd > 0
  ) {
    upstreamMicroUsd = Math.ceil(params.reportedCostUsd * MICRO_USD_PER_DOLLAR);
  } else if (
    params.spec.inputPerMillionMicroUsd != null &&
    params.spec.outputPerMillionMicroUsd != null &&
    ((params.promptTokens ?? 0) > 0 || (params.completionTokens ?? 0) > 0)
  ) {
    const inCost =
      ((params.promptTokens ?? 0) / 1_000_000) * params.spec.inputPerMillionMicroUsd;
    const outCost =
      ((params.completionTokens ?? 0) / 1_000_000) * params.spec.outputPerMillionMicroUsd;
    upstreamMicroUsd = Math.max(1, Math.ceil(inCost + outCost));
  } else {
    upstreamMicroUsd = params.spec.fallbackWholesaleMicroUsd;
  }

  const chargeMicroUsd = Math.max(
    MIN_CHARGE_MICRO_USD,
    Math.ceil(upstreamMicroUsd * margin)
  );

  return { upstreamMicroUsd, chargeMicroUsd, margin };
}

export function formatMicroUsd(microUsd: number): string {
  const dollars = microUsd / MICRO_USD_PER_DOLLAR;
  return `$${dollars.toFixed(2)}`;
}
