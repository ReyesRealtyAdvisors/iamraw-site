import type { SupabaseClient } from "@supabase/supabase-js";
import {
  generateCommercialLicenseKey,
  sha256Hex,
} from "../../../lib/auth.js";
import { sendLicenseKeyEmail } from "../../../lib/email.js";
import { jsonResponse } from "../../../lib/http.js";
import { CREDIT_PACKS } from "../../../lib/pricing.js";
import { verifyStripeWebhookSignature } from "../../../lib/stripe-signature.js";
import { getSupabaseAdmin } from "../../../lib/supabase.js";

interface StripeEvent {
  id: string;
  type: string;
  data: {
    object: Record<string, unknown>;
  };
}

export function isPaidCheckoutSession(session: Record<string, unknown>): boolean {
  return String(session.payment_status ?? "").toLowerCase() === "paid";
}

function resolveCreditsMicroUsd(metadata: Record<string, string>): number {
  const explicit = Number.parseInt(metadata.credits_micro_usd ?? "", 10);
  if (Number.isFinite(explicit) && explicit > 0) return explicit;
  const packKey = (metadata.pack ?? "").toLowerCase();
  return CREDIT_PACKS[packKey]?.creditsMicroUsd ?? 0;
}

function extractStripeId(val: unknown): string {
  if (typeof val === "string") return val.trim();
  if (val && typeof val === "object" && typeof (val as { id?: unknown }).id === "string") {
    return ((val as { id: string }).id).trim();
  }
  return "";
}

async function lookupCheckoutSessionByPaymentIntent(
  paymentIntentId: string
): Promise<{ id: string; metadata: Record<string, string> } | null> {
  const apiKey = (process.env.STRIPE_SECRET_KEY ?? "").trim();
  if (!apiKey || !paymentIntentId) return null;
  try {
    const url =
      "https://api.stripe.com/v1/checkout/sessions?payment_intent=" +
      encodeURIComponent(paymentIntentId) +
      "&limit=1";
    const res = await fetch(url, {
      headers: { Authorization: "Bearer " + apiKey },
    });
    if (!res.ok) return null;
    const json = (await res.json()) as {
      data?: Array<{ id?: string; metadata?: Record<string, string> }>;
    };
    const first = json.data?.[0];
    if (!first?.id) return null;
    return { id: first.id, metadata: first.metadata ?? {} };
  } catch {
    return null;
  }
}

export async function POST(request: Request): Promise<Response> {
  const rawBody = await request.text();
  const webhookSecret = process.env.STRIPE_WEBHOOK_SECRET ?? "";
  const sigHeader = request.headers.get("stripe-signature");

  const verification = verifyStripeWebhookSignature(
    rawBody,
    sigHeader,
    webhookSecret
  );
  if (!verification.valid) {
    console.error("[imraw-stripe-webhook] signature rejected", {
      reason: verification.reason,
    });
    return jsonResponse({ error: "INVALID_SIGNATURE" }, 400);
  }

  let event: StripeEvent;
  try {
    event = JSON.parse(rawBody) as StripeEvent;
  } catch {
    return jsonResponse({ error: "INVALID_PAYLOAD" }, 400);
  }

  return processStripeEvent(event, getSupabaseAdmin());
}

export async function processStripeEvent(
  event: StripeEvent,
  supabase: SupabaseClient
): Promise<Response> {
  try {
    if (event.type === "checkout.session.completed") {
      const session = event.data.object;
      const sessionId = String(session.id ?? event.id);

      if (!isPaidCheckoutSession(session)) {
        console.warn("[imraw-stripe-webhook] ignoring unpaid checkout session", {
          eventId: event.id,
          sessionId,
          paymentStatus: session.payment_status ?? null,
        });
        return jsonResponse({
          received: true,
          action: "ignored_unpaid_session",
          payment_status: String(session.payment_status ?? "unknown"),
        });
      }

      const metadata = (session.metadata ?? {}) as Record<string, string>;
      const customerDetails = (session.customer_details ?? {}) as Record<
        string,
        unknown
      >;
      const customerEmail = String(
        customerDetails.email ?? session.customer_email ?? metadata.customer_email ?? ""
      )
        .trim()
        .toLowerCase();
      const stripeCustomerId = extractStripeId(session.customer);
      const stripePaymentIntentId = extractStripeId(session.payment_intent);

      const productType = (metadata.product_type ?? "credits_topup").toLowerCase();

      // Case A: Commercial I AM RAW License Purchase
      if (productType === "license") {
        if (!customerEmail) {
          console.error("[imraw-stripe-webhook] license purchase missing email", {
            eventId: event.id,
            sessionId,
          });
          return jsonResponse({ error: "MISSING_CUSTOMER_EMAIL" }, 400);
        }

        // Idempotent check by provider_license_id
        const { data: existing } = await supabase
          .from("licenses")
          .select("id")
          .eq("provider_license_id", sessionId)
          .maybeSingle();

        if (existing) {
          return jsonResponse({ received: true, duplicate: true, license_id: existing.id });
        }

        const plainLicenseKey = generateCommercialLicenseKey();
        const licenseKeyHash = sha256Hex(plainLicenseKey);

        const insertPayload: Record<string, unknown> = {
          license_key_hash: licenseKeyHash,
          provider: "stripe",
          provider_license_id: sessionId,
          customer_email: customerEmail,
          status: "active",
          max_activations: 3,
        };
        if (stripeCustomerId) insertPayload.stripe_customer_id = stripeCustomerId;
        if (stripePaymentIntentId) insertPayload.stripe_payment_intent_id = stripePaymentIntentId;

        const { data: created, error: createErr } = await supabase
          .from("licenses")
          .insert(insertPayload)
          .select("id")
          .single();

        if (createErr || !created) {
          console.error("[imraw-stripe-webhook] failed creating license", {
            eventId: event.id,
            error: createErr?.message,
          });
          return jsonResponse({ error: "LICENSE_CREATE_FAILED" }, 500);
        }

        // Initialize credit wallet (optionally with welcome credits)
        const welcomeCredits = Number.parseInt(
          process.env.LICENSE_WELCOME_CREDITS_MICRO_USD ?? "0",
          10
        );
        if (welcomeCredits > 0) {
          await supabase.rpc("apply_credit_ledger_entry", {
            p_license_id: created.id,
            p_idempotency_key: "stripe_welcome_" + sessionId,
            p_delta_micro_usd: welcomeCredits,
            p_kind: "promo",
            p_metadata: {
              stripe_session_id: sessionId,
              stripe_event_id: event.id,
              stripe_payment_intent_id: stripePaymentIntentId || null,
            },
          });
        } else {
          await supabase
            .from("credit_accounts")
            .upsert({ license_id: created.id, balance_micro_usd: 0 }, { onConflict: "license_id" });
        }

        const emailResult = await sendLicenseKeyEmail({
          to: customerEmail,
          licenseKey: plainLicenseKey,
          sessionId,
        });

        return jsonResponse({
          received: true,
          action: "license_issued",
          license_id: created.id,
          email_sent: emailResult.sent,
          email_reason: emailResult.reason ?? null,
        });
      }

      // Case B: I AM RAW Credits Top-Up Pack
      const creditsMicroUsd = resolveCreditsMicroUsd(metadata);
      if (creditsMicroUsd <= 0) {
        console.error("[imraw-stripe-webhook] invalid credit pack metadata", {
          eventId: event.id,
          metadata,
        });
        return jsonResponse({ error: "INVALID_CREDIT_PACK" }, 400);
      }

      // Resolve license: 1) explicit metadata.license_id, 2) stripe_customer_id, 3) customer_email
      let targetLicenseId = metadata.license_id?.trim() || "";
      if (!targetLicenseId && stripeCustomerId) {
        const { data: lic } = await supabase
          .from("licenses")
          .select("id")
          .eq("stripe_customer_id", stripeCustomerId)
          .eq("status", "active")
          .order("created_at", { ascending: false })
          .limit(1)
          .maybeSingle();
        targetLicenseId = lic?.id ?? "";
      }
      if (!targetLicenseId && customerEmail) {
        const { data: lic } = await supabase
          .from("licenses")
          .select("id")
          .ilike("customer_email", customerEmail)
          .eq("status", "active")
          .order("created_at", { ascending: false })
          .limit(1)
          .maybeSingle();
        targetLicenseId = lic?.id ?? "";
      }

      if (!targetLicenseId) {
        console.error("[imraw-stripe-webhook] top-up could not resolve license", {
          eventId: event.id,
          sessionId,
        });
        return jsonResponse({ error: "LICENSE_NOT_FOUND" }, 404);
      }

      const { data: updatedBalance, error: creditErr } = await supabase.rpc(
        "apply_credit_ledger_entry",
        {
          p_license_id: targetLicenseId,
          p_idempotency_key: "stripe_" + event.id,
          p_delta_micro_usd: creditsMicroUsd,
          p_kind: "topup",
          p_metadata: {
            stripe_event_id: event.id,
            stripe_session_id: sessionId,
            stripe_payment_intent_id: stripePaymentIntentId || null,
            stripe_customer_id: stripeCustomerId || null,
            pack: metadata.pack ?? "custom",
          },
        }
      );

      if (creditErr) {
        console.error("[imraw-stripe-webhook] credit top-up RPC failed", {
          eventId: event.id,
          error: creditErr.message,
        });
        return jsonResponse({ error: "CREDIT_APPLY_FAILED" }, 500);
      }

      return jsonResponse({
        received: true,
        action: "credits_topped_up",
        license_id: targetLicenseId,
        balance_micro_usd: Number(updatedBalance ?? 0),
      });
    }

    if (event.type === "charge.refunded") {
      const charge = event.data.object;
      const chargeId = String(charge.id ?? "");
      const paymentIntentId = extractStripeId(charge.payment_intent);
      const metadata = (charge.metadata ?? {}) as Record<string, string>;
      const productType = (metadata.product_type ?? "").toLowerCase();

      // 1) Explicit metadata on charge (legacy / custom checkout sessions)
      if (productType === "license" && metadata.license_id) {
        await supabase
          .from("licenses")
          .update({ status: "refunded", updated_at: new Date().toISOString() })
          .eq("id", metadata.license_id);
        return jsonResponse({
          received: true,
          action: "license_refunded",
          license_id: metadata.license_id,
        });
      }

      const metaClawback = resolveCreditsMicroUsd(metadata);
      if (metadata.license_id && metaClawback > 0) {
        const { data: updatedBalance, error: clawErr } = await supabase.rpc(
          "apply_credit_ledger_entry",
          {
            p_license_id: metadata.license_id,
            p_idempotency_key: "stripe_refund_" + event.id,
            p_delta_micro_usd: -metaClawback,
            p_kind: "refund",
            p_metadata: { stripe_event_id: event.id, charge_id: chargeId, payment_intent_id: paymentIntentId || null },
          }
        );
        if (clawErr) {
          console.error("[imraw-stripe-webhook] refund clawback failed", {
            eventId: event.id,
            error: clawErr.message,
          });
          return jsonResponse({ error: "REFUND_CLAWBACK_FAILED" }, 500);
        }
        return jsonResponse({
          received: true,
          action: "credits_clawed_back",
          balance_micro_usd: Number(updatedBalance ?? 0),
        });
      }

      // 2) Payment Link / Checkout Session refund: reconcile by stored payment_intent_id
      if (paymentIntentId) {
        const { data: licByPi } = await supabase
          .from("licenses")
          .select("id")
          .eq("stripe_payment_intent_id", paymentIntentId)
          .maybeSingle();

        if (licByPi?.id) {
          await supabase
            .from("licenses")
            .update({ status: "refunded", updated_at: new Date().toISOString() })
            .eq("id", licByPi.id);
          return jsonResponse({
            received: true,
            action: "license_refunded",
            license_id: licByPi.id,
          });
        }

        const { data: topupByPi } = await supabase
          .from("credits_ledger")
          .select("license_id, delta_micro_usd")
          .eq("kind", "topup")
          .eq("metadata->>stripe_payment_intent_id", paymentIntentId)
          .order("created_at", { ascending: false })
          .limit(1)
          .maybeSingle();

        if (topupByPi?.license_id && Number(topupByPi.delta_micro_usd) > 0) {
          const { data: updatedBalance, error: clawErr } = await supabase.rpc(
            "apply_credit_ledger_entry",
            {
              p_license_id: topupByPi.license_id,
              p_idempotency_key: "stripe_refund_" + event.id,
              p_delta_micro_usd: -Number(topupByPi.delta_micro_usd),
              p_kind: "refund",
              p_metadata: { stripe_event_id: event.id, charge_id: chargeId, payment_intent_id: paymentIntentId },
            }
          );
          if (clawErr) {
            console.error("[imraw-stripe-webhook] refund clawback by PI failed", {
              eventId: event.id,
              error: clawErr.message,
            });
            return jsonResponse({ error: "REFUND_CLAWBACK_FAILED" }, 500);
          }
          return jsonResponse({
            received: true,
            action: "credits_clawed_back",
            license_id: topupByPi.license_id,
            balance_micro_usd: Number(updatedBalance ?? 0),
          });
        }

        // 3) Fallback: query Stripe Checkout Sessions API by payment_intent if STRIPE_SECRET_KEY is configured
        const sessionInfo = await lookupCheckoutSessionByPaymentIntent(paymentIntentId);
        if (sessionInfo) {
          const { data: licBySession } = await supabase
            .from("licenses")
            .select("id")
            .eq("provider_license_id", sessionInfo.id)
            .maybeSingle();
          if (licBySession?.id) {
            await supabase
              .from("licenses")
              .update({ status: "refunded", updated_at: new Date().toISOString() })
              .eq("id", licBySession.id);
            return jsonResponse({
              received: true,
              action: "license_refunded",
              license_id: licBySession.id,
            });
          }

          const { data: topupBySession } = await supabase
            .from("credits_ledger")
            .select("license_id, delta_micro_usd")
            .eq("kind", "topup")
            .eq("metadata->>stripe_session_id", sessionInfo.id)
            .order("created_at", { ascending: false })
            .limit(1)
            .maybeSingle();
          if (topupBySession?.license_id && Number(topupBySession.delta_micro_usd) > 0) {
            const { data: updatedBalance, error: clawErr } = await supabase.rpc(
              "apply_credit_ledger_entry",
              {
                p_license_id: topupBySession.license_id,
                p_idempotency_key: "stripe_refund_" + event.id,
                p_delta_micro_usd: -Number(topupBySession.delta_micro_usd),
                p_kind: "refund",
                p_metadata: {
                  stripe_event_id: event.id,
                  charge_id: chargeId,
                  payment_intent_id: paymentIntentId,
                  stripe_session_id: sessionInfo.id,
                },
              }
            );
            if (clawErr) {
              return jsonResponse({ error: "REFUND_CLAWBACK_FAILED" }, 500);
            }
            return jsonResponse({
              received: true,
              action: "credits_clawed_back",
              license_id: topupBySession.license_id,
              balance_micro_usd: Number(updatedBalance ?? 0),
            });
          }
        }
      }

      return jsonResponse({ received: true, action: "ignored_refund_unmatched" });
    }

    if (event.type === "charge.dispute.created") {
      const dispute = event.data.object;
      const disputeId = String(dispute.id ?? event.id);
      const chargeId = extractStripeId(dispute.charge);
      const paymentIntentId = extractStripeId(dispute.payment_intent);
      const metadata = (dispute.metadata ?? {}) as Record<string, string>;
      const productType = (metadata.product_type ?? "").toLowerCase();
      const nowIso = new Date().toISOString();

      const revokeLicenseAndSlots = async (licenseId: string) => {
        await supabase
          .from("licenses")
          .update({ status: "revoked", updated_at: nowIso })
          .eq("id", licenseId);
        await supabase
          .from("license_activations")
          .update({ revoked_at: nowIso })
          .eq("license_id", licenseId)
          .is("revoked_at", null);
      };

      const clawbackDisputedCredits = async (
        licenseId: string,
        deltaMicroUsd: number,
        extraMeta: Record<string, unknown> = {}
      ) => {
        const { data: updatedBalance, error: clawErr } = await supabase.rpc(
          "apply_credit_ledger_entry",
          {
            p_license_id: licenseId,
            p_idempotency_key: "stripe_dispute_" + disputeId,
            p_delta_micro_usd: -Math.abs(deltaMicroUsd),
            p_kind: "refund",
            p_metadata: {
              reason: "charge.dispute.created",
              stripe_event_id: event.id,
              dispute_id: disputeId,
              charge_id: chargeId || null,
              payment_intent_id: paymentIntentId || null,
              ...extraMeta,
            },
          }
        );
        if (clawErr) {
          console.error("[imraw-stripe-webhook] dispute clawback failed", {
            eventId: event.id,
            disputeId,
            error: clawErr.message,
          });
          return jsonResponse({ error: "DISPUTE_CLAWBACK_FAILED" }, 500);
        }
        return jsonResponse({
          received: true,
          action: "dispute_credits_clawed_back",
          license_id: licenseId,
          balance_micro_usd: Number(updatedBalance ?? 0),
        });
      };

      // 1) Explicit metadata on dispute
      if (productType === "license" && metadata.license_id) {
        await revokeLicenseAndSlots(metadata.license_id);
        return jsonResponse({
          received: true,
          action: "dispute_license_revoked",
          license_id: metadata.license_id,
        });
      }

      const metaClawback = resolveCreditsMicroUsd(metadata);
      if (metadata.license_id && metaClawback > 0) {
        return clawbackDisputedCredits(metadata.license_id, metaClawback);
      }

      // 2) Reconcile by payment_intent_id
      if (paymentIntentId) {
        const { data: licByPi } = await supabase
          .from("licenses")
          .select("id")
          .eq("stripe_payment_intent_id", paymentIntentId)
          .maybeSingle();

        if (licByPi?.id) {
          await revokeLicenseAndSlots(licByPi.id);
          return jsonResponse({
            received: true,
            action: "dispute_license_revoked",
            license_id: licByPi.id,
          });
        }

        const { data: topupByPi } = await supabase
          .from("credits_ledger")
          .select("license_id, delta_micro_usd")
          .eq("kind", "topup")
          .eq("metadata->>stripe_payment_intent_id", paymentIntentId)
          .order("created_at", { ascending: false })
          .limit(1)
          .maybeSingle();

        if (topupByPi?.license_id && Number(topupByPi.delta_micro_usd) > 0) {
          return clawbackDisputedCredits(
            topupByPi.license_id,
            Number(topupByPi.delta_micro_usd)
          );
        }

        // 3) Fallback via Stripe Checkout Session lookup
        const sessionInfo = await lookupCheckoutSessionByPaymentIntent(paymentIntentId);
        if (sessionInfo) {
          const { data: licBySession } = await supabase
            .from("licenses")
            .select("id")
            .eq("provider_license_id", sessionInfo.id)
            .maybeSingle();

          if (licBySession?.id) {
            await revokeLicenseAndSlots(licBySession.id);
            return jsonResponse({
              received: true,
              action: "dispute_license_revoked",
              license_id: licBySession.id,
            });
          }

          const { data: topupBySession } = await supabase
            .from("credits_ledger")
            .select("license_id, delta_micro_usd")
            .eq("kind", "topup")
            .eq("metadata->>stripe_session_id", sessionInfo.id)
            .order("created_at", { ascending: false })
            .limit(1)
            .maybeSingle();

          if (topupBySession?.license_id && Number(topupBySession.delta_micro_usd) > 0) {
            return clawbackDisputedCredits(
              topupBySession.license_id,
              Number(topupBySession.delta_micro_usd),
              { stripe_session_id: sessionInfo.id }
            );
          }
        }
      }

      return jsonResponse({ received: true, action: "ignored_dispute_unmatched" });
    }

    return jsonResponse({ received: true, ignored_event_type: event.type });
  } catch (err) {
    console.error("[imraw-stripe-webhook] unhandled error", {
      eventId: event.id,
      error: err instanceof Error ? err.message : String(err),
    });
    return jsonResponse({ error: "WEBHOOK_HANDLER_FAILED" }, 500);
  }
}
