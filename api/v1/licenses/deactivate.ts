import type { SupabaseClient } from "@supabase/supabase-js";
import { extractBearerToken, sha256Hex } from "../../../lib/auth.js";
import { jsonResponse } from "../../../lib/http.js";
import { getSupabaseAdmin } from "../../../lib/supabase.js";

interface DeactivateBody {
  license_key?: string;
  machine_id?: string;
  instance_id?: string;
  device_token?: string;
}

export async function handleDeactivate(
  request: Request,
  supabaseOverride?: SupabaseClient
): Promise<Response> {
  try {
    let body: DeactivateBody = {};
    const rawText = await request.text();
    if (rawText.trim().length > 0) {
      try {
        body = JSON.parse(rawText) as DeactivateBody;
      } catch {
        return jsonResponse({ deactivated: false, error: "Invalid JSON body." }, 400);
      }
    }

    const bearerToken = extractBearerToken(request);
    const deviceToken = (bearerToken ?? body.device_token ?? "").trim();
    const licenseKey = (body.license_key ?? "").trim();
    const machineId = (body.instance_id ?? body.machine_id ?? "").trim();

    if (!deviceToken && (!licenseKey || !machineId)) {
      return jsonResponse(
        {
          deactivated: false,
          error: "Provide either a device token or license_key + machine_id.",
        },
        400
      );
    }

    const supabase = supabaseOverride ?? getSupabaseAdmin();
    let activationId: string | null = null;
    let licenseId: string | null = null;

    if (deviceToken) {
      const tokenHash = sha256Hex(deviceToken);
      const { data: act, error: actErr } = await supabase
        .from("license_activations")
        .select("id, license_id, revoked_at")
        .eq("device_token_hash", tokenHash)
        .maybeSingle();

      if (actErr || !act) {
        return jsonResponse({ deactivated: false, error: "Activation not found." }, 404);
      }
      if (act.revoked_at) {
        return jsonResponse({
          deactivated: true,
          already_deactivated: true,
          instance_id: act.id,
        });
      }
      activationId = act.id;
      licenseId = act.license_id;
    } else {
      if (licenseKey.length < 8) {
        return jsonResponse({ deactivated: false, error: "Invalid license key." }, 400);
      }
      const keyHash = sha256Hex(licenseKey);
      const { data: license, error: licErr } = await supabase
        .from("licenses")
        .select("id")
        .eq("license_key_hash", keyHash)
        .maybeSingle();

      if (licErr || !license) {
        return jsonResponse(
          { deactivated: false, error: "That license key could not be verified." },
          404
        );
      }

      licenseId = license.id;

      // Match by activation UUID (instance_id / machine_id) first, then fall back to instance_name.
      let { data: act } = await supabase
        .from("license_activations")
        .select("id, revoked_at")
        .eq("license_id", license.id)
        .eq("id", machineId)
        .maybeSingle();

      if (!act) {
        const byName = await supabase
          .from("license_activations")
          .select("id, revoked_at")
          .eq("license_id", license.id)
          .eq("instance_name", machineId)
          .is("revoked_at", null)
          .order("activated_at", { ascending: false })
          .limit(1)
          .maybeSingle();
        act = byName.data;
      }

      if (!act) {
        return jsonResponse({ deactivated: false, error: "Machine activation not found." }, 404);
      }
      if (act.revoked_at) {
        return jsonResponse({
          deactivated: true,
          already_deactivated: true,
          instance_id: act.id,
        });
      }
      activationId = act.id;
    }

    const revokedAt = new Date().toISOString();
    const { error: updateErr } = await supabase
      .from("license_activations")
      .update({ revoked_at: revokedAt })
      .eq("id", activationId);

    if (updateErr) {
      console.error("[imraw-license-deactivate] update failed", {
        activationId,
        error: updateErr.message,
      });
      return jsonResponse({ deactivated: false, error: "Deactivation failed." }, 500);
    }

    const { count } = await supabase
      .from("license_activations")
      .select("id", { count: "exact", head: true })
      .eq("license_id", licenseId)
      .is("revoked_at", null);

    return jsonResponse({
      deactivated: true,
      instance_id: activationId,
      active_activations: count ?? 0,
    });
  } catch (err) {
    console.error("[imraw-license-deactivate] unhandled error", {
      error: err instanceof Error ? err.message : String(err),
    });
    return jsonResponse({ deactivated: false, error: "Internal server error." }, 500);
  }
}

export async function POST(request: Request): Promise<Response> {
  return handleDeactivate(request);
}
