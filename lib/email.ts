const DEFAULT_FROM = "I AM RAW Licensing <studio@iamimagery.com>";
const DEFAULT_BILLING_PORTAL_URL =
  "https://billing.stripe.com/p/login/9B600k0jB5IY0JZ1gpfEk00";

export type LicensePlanType =
  | "perpetual"
  | "subscription_monthly"
  | "subscription_annual";

export interface LicenseEmailResult {
  sent: boolean;
  id?: string;
  reason?: string;
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function planDisplayName(planType?: LicensePlanType): string {
  if (planType === "subscription_monthly") return "Monthly Subscription ($19/mo)";
  if (planType === "subscription_annual") return "Annual Subscription ($149/yr)";
  return "Perpetual Commercial License";
}

export async function sendLicenseKeyEmail(params: {
  to: string;
  licenseKey: string;
  sessionId: string;
  planType?: LicensePlanType;
  billingPortalUrl?: string;
}): Promise<LicenseEmailResult> {
  const apiKey = (process.env.RESEND_API_KEY ?? "").trim();
  if (!apiKey) {
    return { sent: false, reason: "RESEND_API_KEY_NOT_CONFIGURED" };
  }

  const from = (process.env.RESEND_FROM ?? DEFAULT_FROM).trim();
  const isSubscription =
    params.planType === "subscription_monthly" ||
    params.planType === "subscription_annual";
  const planLabel = planDisplayName(params.planType);
  const portalUrl =
    (params.billingPortalUrl ?? process.env.STRIPE_BILLING_PORTAL_URL ?? DEFAULT_BILLING_PORTAL_URL).trim();

  const subject = isSubscription
    ? "Your I AM RAW Subscription License Key"
    : "Your I AM RAW Pro License Key";

  const textLines = [
    isSubscription
      ? "Thank you for subscribing to I AM RAW (" + planLabel + ") by IAMIMAGERY."
      : "Thank you for purchasing I AM RAW Pro by IAMIMAGERY.",
    "",
    "Plan: " + planLabel,
    "Your commercial license key (valid on up to 3 Macs):",
    "",
    "  " + params.licenseKey,
    "",
    "How to activate:",
    "1. Download & open I AM RAW on macOS: https://raw.iamimagery.com/",
    "2. Choose I AM RAW -> License & Free Trial... (or click Activate License).",
    "3. Paste the license key above and click Activate.",
    "",
  ];
  if (isSubscription) {
    textLines.push(
      "Manage or cancel your subscription anytime via Stripe Billing Portal:",
      "  " + portalUrl,
      ""
    );
  }
  textLines.push(
    "Keep this email for your records. Need help or want to move activations?",
    "Reply to studio@iamimagery.com with your order reference: " + params.sessionId
  );
  const text = textLines.join("\n");

  const html = [
    '<div style="font-family:-apple-system,BlinkMacSystemFont,Segoe UI,sans-serif;max-width:560px;margin:0 auto;color:#111">',
    '<h2 style="margin-bottom:8px">' +
      (isSubscription ? "Your I AM RAW Subscription Key" : "Your I AM RAW Pro License Key") +
      "</h2>",
    "<p>" +
      (isSubscription
        ? "Thank you for subscribing to <strong>I AM RAW</strong> (<strong>" +
          escapeHtml(planLabel) +
          "</strong>) by IAMIMAGERY. Your key activates up to <strong>3 Macs</strong> and includes all updates while active."
        : "Thank you for purchasing <strong>I AM RAW Pro</strong> by IAMIMAGERY. Your commercial perpetual license activates up to <strong>3 Macs</strong>.") +
      "</p>",
    '<div style="background:#09090B;color:#C9A25B;padding:16px 20px;border-radius:8px;font-family:ui-monospace,SFMono-Regular,Menlo,monospace;font-size:18px;letter-spacing:1px;text-align:center;margin:20px 0">',
    escapeHtml(params.licenseKey),
    "</div>",
    "<p><strong>To activate:</strong></p>",
    "<ol>",
    '<li>Open <strong>I AM RAW</strong> on your Mac (<a href="https://raw.iamimagery.com/">download latest DMG</a>).</li>',
    "<li>Open <em>I AM RAW &rarr; License &amp; Free Trial&hellip;</em>.</li>",
    "<li>Paste your license key above and click <strong>Activate</strong>.</li>",
    "</ol>",
    isSubscription
      ? '<p style="margin-top:16px"><strong>Manage billing:</strong> Update your card, switch between monthly/annual, or cancel anytime in the <a href="' +
        escapeHtml(portalUrl) +
        '">Stripe Customer Billing Portal</a>.</p>'
      : "",
    '<p style="color:#666;font-size:13px;margin-top:24px">Order reference: ' +
      escapeHtml(params.sessionId) +
      ' &middot; Support: <a href="mailto:studio@iamimagery.com">studio@iamimagery.com</a></p>',
    "</div>",
  ].join("");

  try {
    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: "Bearer " + apiKey,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        from,
        to: [params.to],
        subject,
        text,
        html,
      }),
    });

    if (!res.ok) {
      const errText = await res.text().catch(() => "");
      console.error("[imraw-email] Resend returned non-2xx", {
        status: res.status,
        detail: errText.slice(0, 200),
      });
      return { sent: false, reason: "RESEND_HTTP_" + res.status };
    }

    const data = (await res.json().catch(() => ({}))) as { id?: string };
    return { sent: true, id: data.id };
  } catch (err) {
    console.error("[imraw-email] Resend request failed", {
      error: err instanceof Error ? err.message : String(err),
    });
    return { sent: false, reason: "RESEND_NETWORK_ERROR" };
  }
}

export async function sendLicenseRecoveryEmail(params: {
  to: string;
  licenseKeys: string[];
}): Promise<LicenseEmailResult> {
  const apiKey = (process.env.RESEND_API_KEY ?? "").trim();
  if (!apiKey) {
    return { sent: false, reason: "RESEND_API_KEY_NOT_CONFIGURED" };
  }

  const from = (process.env.RESEND_FROM ?? DEFAULT_FROM).trim();
  const plural = params.licenseKeys.length > 1;
  const subject = plural
    ? "Your Replacement I AM RAW Pro License Keys"
    : "Your Replacement I AM RAW Pro License Key";

  const keysBlock = params.licenseKeys.map((k) => escapeHtml(k)).join("\n");
  const text = [
    "You requested a license key recovery for I AM RAW Pro.",
    "",
    "For your security, IAMIMAGERY does not store license keys in plain text.",
    plural
      ? "We generated fresh replacement keys for your active licenses (your existing Mac activations remain valid):"
      : "We generated a fresh replacement key for your active license (your existing Mac activations remain valid):",
    "",
    ...params.licenseKeys.map((k) => "  " + k),
    "",
    "How to activate on a new Mac:",
    "1. Open I AM RAW -> License & Free Trial...",
    "2. Paste your replacement key above and click Activate.",
    "",
    "Did not request this? Email studio@iamimagery.com immediately.",
  ].join("\n");

  const html = [
    '<div style="font-family:-apple-system,BlinkMacSystemFont,Segoe UI,sans-serif;max-width:560px;margin:0 auto;color:#111">',
    '<h2 style="margin-bottom:8px">I AM RAW Pro License Recovery</h2>',
    "<p>For your security, IAMIMAGERY does not store license keys in plain text. Here is " +
      (plural ? "your set of fresh replacement keys" : "your fresh replacement key") +
      " for your active I AM RAW Pro license. Any Macs already activated will continue working.</p>",
    '<pre style="background:#09090B;color:#C9A25B;padding:16px;border-radius:8px;font-size:15px;letter-spacing:1px">' +
      keysBlock +
      "</pre>",
    "<p><strong>To activate:</strong> Open <em>I AM RAW</em> &rarr; <em>License &amp; Free Trial&hellip;</em>, paste the key above, and click <strong>Activate</strong>.</p>",
    '<p style="color:#666;font-size:13px">Did not request this? Contact <a href="mailto:studio@iamimagery.com">studio@iamimagery.com</a>.</p>',
    "</div>",
  ].join("");

  try {
    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: "Bearer " + apiKey,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        from,
        to: [params.to],
        subject,
        text,
        html,
      }),
    });
    if (!res.ok) {
      const errText = await res.text().catch(() => "");
      console.error("[imraw-email] Resend recovery returned non-2xx", {
        status: res.status,
        detail: errText.slice(0, 200),
      });
      return { sent: false, reason: "RESEND_HTTP_" + res.status };
    }
    const data = (await res.json().catch(() => ({}))) as { id?: string };
    return { sent: true, id: data.id };
  } catch (err) {
    console.error("[imraw-email] Resend recovery request failed", {
      error: err instanceof Error ? err.message : String(err),
    });
    return { sent: false, reason: "RESEND_NETWORK_ERROR" };
  }
}
