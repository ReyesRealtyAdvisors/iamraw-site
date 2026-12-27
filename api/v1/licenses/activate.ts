import { generateOpaqueToken, sha256Hex } from "../../../lib/auth.js";
import { jsonResponse } from "../../../lib/http.js";
import { formatMicroUsd } from "../../../lib/pricing.js";
import { getSupabaseAdmin } from "../../../lib/supabase.js";

interface ActivateBody {
  license_key?: string;
  instance_name?: string;
}

export async function POST(request: Request): Promise<Response> {
  try {
    let body: ActivateBody;
    try {
      body = (await request.json()) as ActivateBody;
    } catch {
      return jsonResponse({ activated: false, error: "Invalid JSON body." }, 400);
    }

    const licenseKey = (body.license_key ?? "").trim();
    const instanceName = (body.instance_name ?? "Mac").trim().slice(0, 120) || "Mac";
    if (licenseKey.length < 8) {
      return jsonResponse({ activated: false, error: "Invalid license key." }, 400);
    }

    const keyHash = sha256Hex(licenseKey);
    const supabase = getSupabaseAdmin();

    const { data: license, error: licErr } = await supabase
      .from("licenses")
      .select("id, customer_email, status, max_activations")
      .eq("license_key_hash", keyHash)
      .maybeSingle();

    if (licErr || !license) {
      return jsonResponse(
        { activated: false, error: "That license key could not be verified." },
        404
      );
    }

    if (license.status !== "active") {
      return jsonResponse(
        { activated: false, error: `License status is "${license.status}".` },
        403
      );
    }

    const { count } = await supabase
      .from("license_activations")
      .select("id", { count: "exact", head: true })
      .eq("license_id", license.id)
      .is("revoked_at", null);

    if ((count ?? 0) >= license.max_activations) {
      return jsonResponse(
        {
          activated: false,
          error: `Maximum of ${license.max_activations} Mac activations reached. Deactivate another Mac first.`,
        },
        409
      );
    }

    const deviceToken = generateOpaqueToken(32);
    const deviceTokenHash = sha256Hex(deviceToken);

    const { data: activation, error: actErr } = await supabase
      .from("license_activations")
      .insert({
        license_id: license.id,
        instance_name: instanceName,
        device_token_hash: deviceTokenHash,
      })
      .select("id")
      .single();

    if (actErr || !activation) {
      console.error("[imraw-license-activate] insert failed", {
        licenseId: license.id,
        error: actErr?.message,
      });
      return jsonResponse({ activated: false, error: "Activation failed." }, 500);
    }

    const { data: wallet } = await supabase
      .from("credit_accounts")
      .select("balance_micro_usd")
      .eq("license_id", license.id)
      .maybeSingle();

    const balanceMicroUsd = Number(wallet?.balance_micro_usd ?? 0);

    return jsonResponse({
      activated: true,
      status: license.status,
      product: "iamraw",
      seller: "iamimagery",
      customer_email: license.customer_email,
      instance: { id: activation.id, name: instanceName },
      device_token: deviceToken,
      balance_micro_usd: balanceMicroUsd,
      balance_formatted: formatMicroUsd(balanceMicroUsd),
    });
  } catch (err) {
    console.error("[imraw-license-activate] unhandled error", {
      error: err instanceof Error ? err.message : String(err),
    });
    return jsonResponse({ activated: false, error: "Internal server error." }, 500);
  }
}
