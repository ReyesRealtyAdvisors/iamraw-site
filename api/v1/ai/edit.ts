import { randomUUID } from "node:crypto";
import { authenticateDeviceToken } from "../../../lib/auth.js";
import { getTopUpUrl, jsonResponse } from "../../../lib/http.js";
import {
  computeChargeMicroUsd,
  formatMicroUsd,
  resolveAllowedModel,
  type AllowedModelSpec,
} from "../../../lib/pricing.js";
import { getSupabaseAdmin } from "../../../lib/supabase.js";

interface AIEditRequestBody {
  provider?: "openrouter" | "openai" | "gemini";
  model: string;
  messages?: Array<{ role: string; content: unknown }>;
  prompt?: string;
  image_base64?: string;
  image_mime_type?: string;
  temperature?: number;
  max_tokens?: number;
  modalities?: string[];
  response_format?: Record<string, unknown>;
}

interface UpstreamResult {
  status: number;
  payload: unknown;
  reportedCostUsd?: number | null;
  promptTokens?: number | null;
  completionTokens?: number | null;
}

async function forwardToOpenRouter(
  spec: AllowedModelSpec,
  body: AIEditRequestBody
): Promise<UpstreamResult> {
  const apiKey = process.env.OPENROUTER_MASTER_KEY;
  if (!apiKey) {
    throw new Error("Server missing OPENROUTER_MASTER_KEY");
  }

  const messages =
    body.messages ??
    (body.prompt ? [{ role: "user", content: body.prompt }] : []);

  const upstreamBody: Record<string, unknown> = {
    model: spec.upstreamModel,
    messages,
    usage: { include: true },
  };
  if (typeof body.temperature === "number") upstreamBody.temperature = body.temperature;
  if (typeof body.max_tokens === "number") upstreamBody.max_tokens = body.max_tokens;
  if (Array.isArray(body.modalities)) upstreamBody.modalities = body.modalities;
  if (body.response_format) upstreamBody.response_format = body.response_format;

  const res = await fetch("https://openrouter.ai/api/v1/chat/completions", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${apiKey}`,
      "Content-Type": "application/json",
      "HTTP-Referer": process.env.APP_REFERER || "https://imraw.app",
      "X-Title": "IAM Raw",
    },
    body: JSON.stringify(upstreamBody),
  });

  const payload = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  const usage = (payload.usage ?? {}) as Record<string, unknown>;

  return {
    status: res.status,
    payload,
    reportedCostUsd: typeof usage.cost === "number" ? usage.cost : null,
    promptTokens: typeof usage.prompt_tokens === "number" ? usage.prompt_tokens : null,
    completionTokens:
      typeof usage.completion_tokens === "number" ? usage.completion_tokens : null,
  };
}

async function forwardToOpenAI(
  spec: AllowedModelSpec,
  body: AIEditRequestBody
): Promise<UpstreamResult> {
  const apiKey = process.env.OPENAI_API_KEY;
  if (!apiKey) {
    throw new Error("Server missing OPENAI_API_KEY");
  }

  if (spec.kind === "ai_image") {
    const res = await fetch("https://api.openai.com/v1/images/generations", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        model: spec.upstreamModel,
        prompt: body.prompt || "",
        n: 1,
      }),
    });
    const payload = (await res.json().catch(() => ({}))) as Record<string, unknown>;
    return { status: res.status, payload };
  }

  const messages =
    body.messages ??
    (body.prompt ? [{ role: "user", content: body.prompt }] : []);

  const res = await fetch("https://api.openai.com/v1/chat/completions", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${apiKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      model: spec.upstreamModel,
      messages,
      ...(typeof body.temperature === "number" ? { temperature: body.temperature } : {}),
      ...(typeof body.max_tokens === "number" ? { max_tokens: body.max_tokens } : {}),
    }),
  });

  const payload = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  const usage = (payload.usage ?? {}) as Record<string, unknown>;

  return {
    status: res.status,
    payload,
    promptTokens: typeof usage.prompt_tokens === "number" ? usage.prompt_tokens : null,
    completionTokens:
      typeof usage.completion_tokens === "number" ? usage.completion_tokens : null,
  };
}

async function forwardToGemini(
  spec: AllowedModelSpec,
  body: AIEditRequestBody
): Promise<UpstreamResult> {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error("Server missing GEMINI_API_KEY");
  }

  const parts: Array<Record<string, unknown>> = [];
  if (body.prompt) {
    parts.push({ text: body.prompt });
  } else if (Array.isArray(body.messages)) {
    for (const m of body.messages) {
      if (typeof m.content === "string") {
        parts.push({ text: m.content });
      }
    }
  }
  if (body.image_base64) {
    parts.push({
      inlineData: {
        mimeType: body.image_mime_type || "image/jpeg",
        data: body.image_base64,
      },
    });
  }

  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
    spec.upstreamModel
  )}:generateContent?key=${encodeURIComponent(apiKey)}`;

  const res = await fetch(endpoint, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      contents: [{ role: "user", parts }],
      ...(spec.kind === "ai_image"
        ? { generationConfig: { responseModalities: ["IMAGE", "TEXT"] } }
        : {}),
    }),
  });

  const payload = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  const meta = (payload.usageMetadata ?? {}) as Record<string, unknown>;

  return {
    status: res.status,
    payload,
    promptTokens:
      typeof meta.promptTokenCount === "number" ? meta.promptTokenCount : null,
    completionTokens:
      typeof meta.candidatesTokenCount === "number" ? meta.candidatesTokenCount : null,
  };
}

export async function POST(request: Request): Promise<Response> {
  const requestId = randomUUID();

  try {
    // 1. Authenticate bearer device token
    const device = await authenticateDeviceToken(request);
    if (!device) {
      return jsonResponse(
        {
          error: "UNAUTHORIZED",
          message:
            "Please activate your IAM Raw license on this Mac to use IAM Raw Credits.",
        },
        401,
        { "X-IMRaw-Request-Id": requestId }
      );
    }

    // 2. Parse and validate request body + model allowlist
    let body: AIEditRequestBody;
    try {
      body = (await request.json()) as AIEditRequestBody;
    } catch {
      return jsonResponse(
        { error: "INVALID_JSON", message: "Request body must be valid JSON." },
        400,
        { "X-IMRaw-Request-Id": requestId }
      );
    }

    if (!body?.model || typeof body.model !== "string") {
      return jsonResponse(
        { error: "MISSING_MODEL", message: "A curated studio model is required." },
        400,
        { "X-IMRaw-Request-Id": requestId }
      );
    }

    const spec = resolveAllowedModel(body.model, body.provider);
    if (!spec) {
      return jsonResponse(
        {
          error: "MODEL_NOT_ALLOWED",
          message: `Model "${body.model}" is not enabled on IAM Raw Credits.`,
        },
        400,
        { "X-IMRaw-Request-Id": requestId }
      );
    }

    // 3. Pre-flight balance check
    if (device.balanceMicroUsd < spec.minBalanceMicroUsd) {
      return jsonResponse(
        {
          error: "INSUFFICIENT_CREDITS",
          message:
            "Add IAM Raw Credits to continue, or switch to your own OpenRouter key.",
          balance_micro_usd: device.balanceMicroUsd,
          balance_formatted: formatMicroUsd(device.balanceMicroUsd),
          required_micro_usd: spec.minBalanceMicroUsd,
          topup_url: getTopUpUrl(),
        },
        402,
        {
          "X-IMRaw-Balance-MicroUSD": String(device.balanceMicroUsd),
          "X-IMRaw-Request-Id": requestId,
        }
      );
    }

    // 4. Proxy to configured upstream (OpenRouter / OpenAI / Gemini)
    let upstream: UpstreamResult;
    if (spec.provider === "openai") {
      upstream = await forwardToOpenAI(spec, body);
    } else if (spec.provider === "gemini") {
      upstream = await forwardToGemini(spec, body);
    } else {
      upstream = await forwardToOpenRouter(spec, body);
    }

    if (upstream.status < 200 || upstream.status >= 300) {
      console.error("[imraw-ai-edit] upstream failure", {
        requestId,
        provider: spec.provider,
        model: spec.upstreamModel,
        status: upstream.status,
      });
      return jsonResponse(
        {
          error: "UPSTREAM_ERROR",
          message: "The AI service could not complete that request. No credits were charged.",
          upstream_status: upstream.status,
        },
        upstream.status >= 500 ? 502 : upstream.status,
        {
          "X-IMRaw-Balance-MicroUSD": String(device.balanceMicroUsd),
          "X-IMRaw-Request-Id": requestId,
        }
      );
    }

    // 5. Meter exact wholesale cost + margin and settle atomically via Postgres RPC
    const { upstreamMicroUsd, chargeMicroUsd, margin } = computeChargeMicroUsd({
      spec,
      reportedCostUsd: upstream.reportedCostUsd,
      promptTokens: upstream.promptTokens,
      completionTokens: upstream.completionTokens,
    });

    const idempotencyKey =
      request.headers.get("x-idempotency-key")?.trim() || `ai_${requestId}`;

    const supabase = getSupabaseAdmin();
    const { data: newBalance, error: settleErr } = await supabase.rpc(
      "settle_ai_charge",
      {
        p_license_id: device.licenseId,
        p_idempotency_key: idempotencyKey,
        p_charge_micro_usd: chargeMicroUsd,
        p_upstream_cost_micro_usd: upstreamMicroUsd,
        p_margin: margin,
        p_kind: spec.kind,
        p_model: spec.upstreamModel,
        p_prompt_tokens: upstream.promptTokens ?? 0,
        p_completion_tokens: upstream.completionTokens ?? 0,
      }
    );

    if (settleErr) {
      console.error("[imraw-ai-edit] credit settlement error", {
        requestId,
        licenseId: device.licenseId,
        code: settleErr.code,
        message: settleErr.message,
      });
      if (settleErr.message?.includes("INSUFFICIENT_CREDITS")) {
        return jsonResponse(
          {
            error: "INSUFFICIENT_CREDITS",
            message:
              "Add IAM Raw Credits to continue, or switch to your own OpenRouter key.",
            topup_url: getTopUpUrl(),
          },
          402,
          { "X-IMRaw-Request-Id": requestId }
        );
      }
      return jsonResponse(
        {
          error: "LEDGER_ERROR",
          message: "Could not settle credits for this request.",
        },
        500,
        { "X-IMRaw-Request-Id": requestId }
      );
    }

    const updatedBalance = Number(newBalance ?? 0);

    return jsonResponse(
      {
        provider: spec.provider,
        model: spec.upstreamModel,
        result: upstream.payload,
        billing: {
          charged_micro_usd: chargeMicroUsd,
          balance_micro_usd: updatedBalance,
          balance_formatted: formatMicroUsd(updatedBalance),
        },
      },
      200,
      {
        "X-IMRaw-Balance-MicroUSD": String(updatedBalance),
        "X-IMRaw-Charged-MicroUSD": String(chargeMicroUsd),
        "X-IMRaw-Request-Id": requestId,
      }
    );
  } catch (err) {
    console.error("[imraw-ai-edit] unhandled error", {
      requestId,
      error: err instanceof Error ? err.message : String(err),
    });
    return jsonResponse(
      {
        error: "INTERNAL_ERROR",
        message: "An unexpected error occurred while processing the AI edit.",
      },
      500,
      { "X-IMRaw-Request-Id": requestId }
    );
  }
}
