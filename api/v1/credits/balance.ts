import { authenticateDeviceToken } from "../../../lib/auth.js";
import { getTopUpUrl, jsonResponse } from "../../../lib/http.js";
import { formatMicroUsd } from "../../../lib/pricing.js";

export async function GET(request: Request): Promise<Response> {
  try {
    const device = await authenticateDeviceToken(request);
    if (!device) {
      return jsonResponse(
        { error: "UNAUTHORIZED", message: "Valid device token required." },
        401
      );
    }

    return jsonResponse({
      license_id: device.licenseId,
      balance_micro_usd: device.balanceMicroUsd,
      balance_formatted: `${formatMicroUsd(device.balanceMicroUsd)} remaining`,
      lifetime_purchased_micro_usd: device.lifetimePurchasedMicroUsd,
      lifetime_spent_micro_usd: device.lifetimeSpentMicroUsd,
      topup_url: getTopUpUrl(),
    });
  } catch (err) {
    console.error("[imraw-credits-balance] unhandled error", {
      error: err instanceof Error ? err.message : String(err),
    });
    return jsonResponse({ error: "INTERNAL_ERROR" }, 500);
  }
}
