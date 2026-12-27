import { createHmac, timingSafeEqual } from "node:crypto";

export interface StripeVerificationResult {
  valid: boolean;
  reason?: string;
}

/**
 * Verifies a Stripe `Stripe-Signature` header (`t=...,v1=...`) against the raw request body
 * using constant-time HMAC-SHA256 comparison and a 5-minute replay tolerance window.
 */
export function verifyStripeWebhookSignature(
  rawBody: string,
  signatureHeader: string | null,
  webhookSecret: string,
  toleranceSeconds = 300,
  nowSeconds = Math.floor(Date.now() / 1000)
): StripeVerificationResult {
  if (!signatureHeader) {
    return { valid: false, reason: "Missing Stripe-Signature header" };
  }
  if (!webhookSecret) {
    return { valid: false, reason: "Missing STRIPE_WEBHOOK_SECRET configuration" };
  }

  let timestamp = 0;
  const signatures: string[] = [];

  for (const part of signatureHeader.split(",")) {
    const [k, v] = part.split("=", 2).map((s) => s?.trim());
    if (k === "t" && v) {
      timestamp = Number.parseInt(v, 10);
    } else if (k === "v1" && v) {
      signatures.push(v);
    }
  }

  if (!Number.isFinite(timestamp) || timestamp <= 0 || signatures.length === 0) {
    return { valid: false, reason: "Malformed Stripe-Signature header" };
  }

  if (Math.abs(nowSeconds - timestamp) > toleranceSeconds) {
    return { valid: false, reason: "Stripe webhook timestamp outside tolerance window" };
  }

  const signedPayload = `${timestamp}.${rawBody}`;
  const expectedHex = createHmac("sha256", webhookSecret)
    .update(signedPayload, "utf8")
    .digest("hex");
  const expectedBuf = Buffer.from(expectedHex, "hex");

  for (const candidate of signatures) {
    if (!/^[0-9a-f]{64}$/i.test(candidate)) continue;
    const candidateBuf = Buffer.from(candidate, "hex");
    if (
      candidateBuf.length === expectedBuf.length &&
      timingSafeEqual(candidateBuf, expectedBuf)
    ) {
      return { valid: true };
    }
  }

  return { valid: false, reason: "Invalid Stripe webhook signature" };
}
