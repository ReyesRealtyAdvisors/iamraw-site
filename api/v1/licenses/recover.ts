import type { SupabaseClient } from "@supabase/supabase-js";
import { generateCommercialLicenseKey, sha256Hex } from "../../../lib/auth.js";
import { sendLicenseRecoveryEmail, type LicenseEmailResult } from "../../../lib/email.js";
import { jsonResponse } from "../../../lib/http.js";
import { getSupabaseAdmin } from "../../../lib/supabase.js";

interface RecoverBody {
  email?: string;
}

const GENERIC_OK_MESSAGE = "If an active license matches that email, we sent it.";
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const RATE_WINDOW_MS = 15 * 60 * 1000;
const RATE_LIMIT_MAX = 3;

const recentRequests = new Map<string, number[]>();

export function checkRecoveryRateLimit(key: string, now = Date.now()): boolean {
  const cutoff = now - RATE_WINDOW_MS;
  const stamps = (recentRequests.get(key) ?? []).filter((ts) => ts > cutoff);
  if (stamps.length >= RATE_LIMIT_MAX) {
    recentRequests.set(key, stamps);
    return false;
  }
  stamps.push(now);
  recentRequests.set(key, stamps);
  return true;
}

export function resetRecoveryRateLimitForTests(): void {
  recentRequests.clear();
}

export interface RecoverDeps {
  supabase?: SupabaseClient;
  sendEmail?: (params: { to: string; licenseKeys: string[] }) => Promise<LicenseEmailResult>;
  now?: () => number;
}

export async function handleRecover(
  request: Request,
  deps: RecoverDeps = {}
): Promise<Response> {
  try {
    let body: RecoverBody;
    try {
      body = (await request.json()) as RecoverBody;
    } catch {
      return jsonResponse({ ok: false, error: "Invalid JSON body." }, 400);
    }

    const email = (body.email ?? "").trim().toLowerCase();
    if (!email || email.length > 254 || !EMAIL_RE.test(email)) {
      return jsonResponse({ ok: false, error: "Please enter a valid email address." }, 400);
    }

    const now = deps.now ? deps.now() : Date.now();
    if (!checkRecoveryRateLimit(email, now)) {
      // Return the exact same generic 200 response to avoid email enumeration.
      return jsonResponse({ ok: true, message: GENERIC_OK_MESSAGE });
    }

    const supabase = deps.supabase ?? getSupabaseAdmin();
    const { data: licenses, error: licErr } = await supabase
      .from("licenses")
      .select("id, customer_email")
      .ilike("customer_email", email)
      .eq("status", "active")
      .order("created_at", { ascending: false })
      .limit(10);

    if (licErr || !licenses || licenses.length === 0) {
      return jsonResponse({ ok: true, message: GENERIC_OK_MESSAGE });
    }

    // Because only SHA-256 hashes are stored at rest, rotate each active license to a fresh
    // replacement key (existing activated Macs remain active via device_token_hash).
    const issuedKeys: string[] = [];
    const updatedAt = new Date(now).toISOString();

    for (const lic of licenses) {
      const replacementKey = generateCommercialLicenseKey();
      const keyHash = sha256Hex(replacementKey);
      const { error: updErr } = await supabase
        .from("licenses")
        .update({ license_key_hash: keyHash, updated_at: updatedAt })
        .eq("id", lic.id)
        .eq("status", "active");

      if (!updErr) {
        issuedKeys.push(replacementKey);
      }
    }

    if (issuedKeys.length > 0) {
      const sendFn = deps.sendEmail ?? sendLicenseRecoveryEmail;
      await sendFn({ to: email, licenseKeys: issuedKeys });
    }

    return jsonResponse({ ok: true, message: GENERIC_OK_MESSAGE });
  } catch (err) {
    console.error("[imraw-license-recover] unhandled error", {
      error: err instanceof Error ? err.message : String(err),
    });
    return jsonResponse({ ok: true, message: GENERIC_OK_MESSAGE });
  }
}

export async function POST(request: Request): Promise<Response> {
  return handleRecover(request);
}
