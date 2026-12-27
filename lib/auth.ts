import { createHash, randomBytes } from "node:crypto";
import { getSupabaseAdmin } from "./supabase.js";

export interface AuthenticatedDevice {
  activationId: string;
  licenseId: string;
  customerEmail: string;
  balanceMicroUsd: number;
  lifetimePurchasedMicroUsd: number;
  lifetimeSpentMicroUsd: number;
}

export function sha256Hex(value: string): string {
  return createHash("sha256").update(value, "utf8").digest("hex");
}

export function generateOpaqueToken(bytes = 32): string {
  return randomBytes(bytes).toString("hex");
}

export function generateCommercialLicenseKey(): string {
  const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  const raw = randomBytes(12);
  const seg = (offset: number) =>
    Array.from({ length: 4 }, (_, i) => alphabet[raw[offset + i] % alphabet.length]).join("");
  return `IAMRAW-PRO-${seg(0)}-${seg(4)}-${seg(8)}`;
}

export function extractBearerToken(request: Request): string | null {
  const auth = request.headers.get("authorization") ?? "";
  const match = auth.match(/^Bearer\s+([A-Za-z0-9._~+/-]+=*)$/i);
  return match ? match[1].trim() : null;
}

export async function authenticateDeviceToken(
  request: Request
): Promise<AuthenticatedDevice | null> {
  const token = extractBearerToken(request);
  if (!token || token.length < 16) return null;

  const tokenHash = sha256Hex(token);
  const supabase = getSupabaseAdmin();

  const { data: activation, error: actErr } = await supabase
    .from("license_activations")
    .select("id, license_id, revoked_at")
    .eq("device_token_hash", tokenHash)
    .is("revoked_at", null)
    .maybeSingle();

  if (actErr || !activation) return null;

  const { data: license, error: licErr } = await supabase
    .from("licenses")
    .select("id, customer_email, status")
    .eq("id", activation.license_id)
    .eq("status", "active")
    .maybeSingle();

  if (licErr || !license) return null;

  const { data: wallet } = await supabase
    .from("credit_accounts")
    .select("balance_micro_usd, lifetime_purchased_micro_usd, lifetime_spent_micro_usd")
    .eq("license_id", license.id)
    .maybeSingle();

  // Touch last_seen_at opportunistically without failing the request
  void supabase
    .from("license_activations")
    .update({ last_seen_at: new Date().toISOString() })
    .eq("id", activation.id);

  return {
    activationId: activation.id,
    licenseId: license.id,
    customerEmail: license.customer_email,
    balanceMicroUsd: Number(wallet?.balance_micro_usd ?? 0),
    lifetimePurchasedMicroUsd: Number(wallet?.lifetime_purchased_micro_usd ?? 0),
    lifetimeSpentMicroUsd: Number(wallet?.lifetime_spent_micro_usd ?? 0),
  };
}
