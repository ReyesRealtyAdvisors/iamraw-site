export interface LicenseEmailResult {
  sent: boolean;
  reason?: string;
  id?: string;
}

export async function sendLicenseKeyEmail(params: {
  to: string;
  licenseKey: string;
  sessionId: string;
}): Promise<LicenseEmailResult> {
  const apiKey = (process.env.RESEND_API_KEY ?? "").trim();
  const from = (process.env.RESEND_FROM ?? "I AM RAW <studio@iamimagery.com>").trim();

  if (!apiKey) {
    console.warn("[imraw-email] RESEND_API_KEY is not set; skipping license email delivery", {
      sessionId: params.sessionId,
    });
    return { sent: false, reason: "RESEND_API_KEY_UNSET" };
  }

  const subject = "Your I AM RAW Pro License Key";
  const text = [
    "Thank you for purchasing I AM RAW Pro by IAMIMAGERY.",
    "",
    "Your license key:",
    params.licenseKey,
    "",
    "How to activate (up to 3 Macs):",
    "1. Open I AM RAW on your Mac.",
    "2. Choose I AM RAW > License & Free Trial...",
    "3. Paste your license key and click Activate.",
    "",
    "Need help? Reply to studio@iamimagery.com.",
  ].join("\n");

  const html = [
    '<div style="font-family:-apple-system,BlinkMacSystemFont,Segoe UI,sans-serif;max-width:560px;margin:0 auto;color:#111">',
    '<h2 style="margin-bottom:8px">Welcome to I AM RAW Pro</h2>',
    '<p>Thank you for supporting IAMIMAGERY. Here is your personal license key (valid on up to 3 Macs):</p>',
    '<pre style="background:#09090B;color:#C9A25B;padding:16px;border-radius:8px;font-size:16px;letter-spacing:1px">' + params.licenseKey + '</pre>',
    '<p><strong>To activate:</strong> Open <em>I AM RAW</em> &rarr; <em>License &amp; Free Trial&hellip;</em>, paste the key above, and click <strong>Activate</strong>.</p>',
    '<p style="color:#666;font-size:13px">Questions? Contact <a href="mailto:studio@iamimagery.com">studio@iamimagery.com</a>.</p>',
    '</div>',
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
        sessionId: params.sessionId,
        detail: errText.slice(0, 200),
      });
      return { sent: false, reason: "RESEND_HTTP_" + res.status };
    }
    const data = (await res.json().catch(() => ({}))) as { id?: string };
    return { sent: true, id: data.id };
  } catch (err) {
    console.error("[imraw-email] Resend request failed", {
      sessionId: params.sessionId,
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
  const from = (process.env.RESEND_FROM ?? "I AM RAW <studio@iamimagery.com>").trim();

  if (!apiKey) {
    console.warn("[imraw-email] RESEND_API_KEY is not set; skipping license recovery email");
    return { sent: false, reason: "RESEND_API_KEY_UNSET" };
  }

  const keysBlock = params.licenseKeys.join("\n");
  const plural = params.licenseKeys.length > 1;
  const subject = plural
    ? "Your I AM RAW Pro Recovery License Keys"
    : "Your I AM RAW Pro Recovery License Key";

  const text = [
    "We received a request to recover your I AM RAW Pro license key by IAMIMAGERY.",
    "",
    "For your security, we do not store original license keys in plain text. We have issued " +
      (plural ? "fresh replacement keys" : "a fresh replacement key") +
      " for your active license" +
      (plural ? "s" : "") +
      ". Any Macs already activated will continue working.",
    "",
    plural ? "Your replacement license keys:" : "Your replacement license key:",
    keysBlock,
    "",
    "How to activate (up to 3 Macs):",
    "1. Open I AM RAW on your Mac.",
    "2. Choose I AM RAW > License & Free Trial...",
    "3. Paste your license key and click Activate.",
    "",
    "If you did not request this recovery, contact studio@iamimagery.com immediately.",
  ].join("\n");

  const html = [
    '<div style="font-family:-apple-system,BlinkMacSystemFont,Segoe UI,sans-serif;max-width:560px;margin:0 auto;color:#111">',
    '<h2 style="margin-bottom:8px">I AM RAW Pro License Recovery</h2>',
    '<p>For your security, IAMIMAGERY does not store license keys in plain text. Here is ' +
      (plural ? "your set of fresh replacement keys" : "your fresh replacement key") +
      ' for your active I AM RAW Pro license. Any Macs already activated will continue working.</p>',
    '<pre style="background:#09090B;color:#C9A25B;padding:16px;border-radius:8px;font-size:15px;letter-spacing:1px">' +
      keysBlock +
      "</pre>",
    '<p><strong>To activate:</strong> Open <em>I AM RAW</em> &rarr; <em>License &amp; Free Trial&hellip;</em>, paste the key above, and click <strong>Activate</strong>.</p>',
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
