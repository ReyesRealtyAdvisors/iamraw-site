import {
  extractBearerToken,
  sha256Hex,
} from "../../../lib/auth.js";
import { jsonResponse } from "../../../lib/http.js";
import { getSupabaseAdmin } from "../../../lib/supabase.js";

interface ValidateRequest {
  device_token?: string;
}

interface LicenseValidationRow {
  id: string;
  status: string;
  plan_type?: string | null;
  subscription_status?: string | null;
  current_period_end?: string | null;
  cancel_at_period_end?: boolean | null;
  grace_until?: string | null;
}

function isMissingColumnError(err: { code?: string; message?: string } | null): boolean {
  if (!err) return false;
  if (err.code === "42703") return true;
  const msg = String(err.message ?? "").toLowerCase();
  return msg.includes("does not exist") && msg.includes("column");
}

function parseIsoMs(value: string | null | undefined): number | null {
  if (!value) return null;
  const ms = Date.parse(value);
  return Number.isFinite(ms) ? ms : null;
}

export async function POST(request: Request): Promise<Response> {
  const headerToken = extractBearerToken(request);
  let bodyToken = "";
  if (!headerToken) {
    const body = (await request.json().catch(() => null)) as ValidateRequest | null;
    bodyToken = typeof body?.device_token === "string" ? body.device_token.trim() : "";
  }

  const deviceToken = headerToken ?? bodyToken;
  if (!deviceToken) {
    return jsonResponse(
      {
        valid: false,
        status: "missing_token",
        error: "MISSING_DEVICE_TOKEN",
      },
      400
    );
  }

  const supabase = getSupabaseAdmin();
  const tokenHash = sha256Hex(deviceToken);

  const { data: activation, error: actErr } = await supabase
    .from("license_activations")
    .select("id, license_id, revoked_at")
    .eq("device_token_hash", tokenHash)
    .maybeSingle();

  if (actErr || !activation) {
    return jsonResponse({
      valid: false,
      status: "invalid_token",
      plan_type: null,
      subscription_status: null,
      current_period_end: null,
      grace_until: null,
      cancel_at_period_end: false,
    });
  }

  if (activation.revoked_at) {
    return jsonResponse({
      valid: false,
      status: "revoked",
      plan_type: null,
      subscription_status: null,
      current_period_end: null,
      grace_until: null,
      cancel_at_period_end: false,
    });
  }

  let license: LicenseValidationRow | null = null;
  const fullQuery = await supabase
    .from("licenses")
    .select(
      "id, status, plan_type, subscription_status, current_period_end, cancel_at_period_end, grace_until"
    )
    .eq("id", activation.license_id)
    .maybeSingle();

  if (fullQuery.error && isMissingColumnError(fullQuery.error)) {
    const fallbackQuery = await supabase
      .from("licenses")
      .select("id, status")
      .eq("id", activation.license_id)
      .maybeSingle();
    if (!fallbackQuery.error && fallbackQuery.data) {
      license = {
        id: fallbackQuery.data.id,
        status: fallbackQuery.data.status,
        plan_type: "perpetual",
        subscription_status: null,
        current_period_end: null,
        cancel_at_period_end: false,
        grace_until: null,
      };
    }
  } else if (!fullQuery.error && fullQuery.data) {
    license = fullQuery.data as LicenseValidationRow;
  }

  if (!license) {
    return jsonResponse({
      valid: false,
      status: "not_found",
      plan_type: null,
      subscription_status: null,
      current_period_end: null,
      grace_until: null,
      cancel_at_period_end: false,
    });
  }

  const planType = license.plan_type ?? "perpetual";
  const currentPeriodEnd = license.current_period_end ?? null;
  const graceUntil = license.grace_until ?? null;
  const cancelAtPeriodEnd = Boolean(license.cancel_at_period_end);
  const subscriptionStatus = license.subscription_status ?? null;

  let valid = license.status === "active";
  let effectiveStatus = license.status;

  const isSubscription =
    planType === "subscription_monthly" || planType === "subscription_annual";

  if (valid && isSubscription) {
    const periodMs = parseIsoMs(currentPeriodEnd);
    const graceMs = parseIsoMs(graceUntil);
    const deadlines = [periodMs, graceMs].filter((v): v is number => v !== null);
    if (deadlines.length > 0) {
      const latestAllowedMs = Math.max(...deadlines);
      if (Date.now() > latestAllowedMs) {
        valid = false;
        effectiveStatus = "expired";
      }
    }
  }

  if (valid) {
    void supabase
      .from("license_activations")
      .update({ last_seen_at: new Date().toISOString() })
      .eq("id", activation.id);
  }

  return jsonResponse({
    valid,
    status: effectiveStatus,
    plan_type: planType,
    subscription_status: subscriptionStatus,
    current_period_end: currentPeriodEnd,
    grace_until: graceUntil,
    cancel_at_period_end: cancelAtPeriodEnd,
  });
}
