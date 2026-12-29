import type { SupabaseClient } from "@supabase/supabase-js";
import {
  generateCommercialLicenseKey,
  sha256Hex,
} from "../../../lib/auth.js";
import {
  sendLicenseKeyEmail,
  type LicensePlanType,
} from "../../../lib/email.js";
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

const GRACE_WINDOW_MS = 7 * 24 * 60 * 60 * 1000; // 7-day grace window

export function isPaidCheckoutSession(session: Record<string, unknown>): boolean {
  const status = String(session.payment_status ?? "").toLowerCase();
  return status === "paid" || status === "no_payment_required";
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

function toIsoFromUnix(val: unknown): string | null {
  if (typeof val === "number" && Number.isFinite(val) && val > 0) {
    return new Date(val * 1000).toISOString();
  }
  if (typeof val === "string" && /^\d+$/.test(val.trim())) {
    const n = Number.parseInt(val.trim(), 10);
    if (Number.isFinite(n) && n > 0) return new Date(n * 1000).toISOString();
  }
  return null;
}

function isMissingColumnError(err: { code?: string; message?: string } | null): boolean {
  if (!err) return false;
  if (err.code === "42703") return true;
  const msg = String(err.message ?? "").toLowerCase();
  return msg.includes("does not exist") && msg.includes("column");
}

function resolveSubscriptionPlanType(
  metadata: Record<string, string>,
  interval?: string | null
): LicensePlanType {
  const plan = (metadata.plan ?? "").toLowerCase();
  if (plan === "annual" || plan === "yearly" || plan === "subscription_annual") {
    return "subscription_annual";
  }
  if (plan === "monthly" || plan === "subscription_monthly") {
    return "subscription_monthly";
  }
  if (interval === "year") return "subscription_annual";
  return "subscription_monthly";
}

function extractInvoiceSubscriptionId(invoice: Record<string, unknown>): string {
  const direct = extractStripeId(invoice.subscription);
  if (direct) return direct;
  const parent = invoice.parent as
    | { subscription_details?: { subscription?: unknown } }
    | undefined;
  const fromParent = extractStripeId(parent?.subscription_details?.subscription);
  if (fromParent) return fromParent;
  const lines = (invoice.lines as { data?: Array<{ subscription?: unknown }> } | undefined)
    ?.data;
  if (Array.isArray(lines)) {
    for (const line of lines) {
      const id = extractStripeId(line?.subscription);
      if (id) return id;
    }
  }
  return "";
}

function extractSubscriptionPeriodEnd(sub: Record<string, unknown>): string | null {
  const direct = toIsoFromUnix(sub.current_period_end);
  if (direct) return direct;
  const items = (
    sub.items as { data?: Array<{ current_period_end?: unknown }> } | undefined
  )?.data;
  if (Array.isArray(items) && items.length > 0) {
    const fromItem = toIsoFromUnix(items[0]?.current_period_end);
    if (fromItem) return fromItem;
  }
  return null;
}

function extractSubscriptionInterval(sub: Record<string, unknown>): string | null {
  const items = (
    sub.items as
      | {
          data?: Array<{
            price?: { recurring?: { interval?: string } };
            plan?: { interval?: string };
          }>;
        }
      | undefined
  )?.data;
  if (Array.isArray(items) && items.length > 0) {
    return items[0]?.price?.recurring?.interval ?? items[0]?.plan?.interval ?? null;
  }
  return null;
}

async function fetchStripeSubscription(
  subscriptionId: string
): Promise<Record<string, unknown> | null> {
  const apiKey = (process.env.STRIPE_SECRET_KEY ?? "").trim();
  if (!apiKey || !subscriptionId) return null;
  try {
    const res = await fetch(
      "https://api.stripe.com/v1/subscriptions/" + encodeURIComponent(subscriptionId),
      { headers: { Authorization: "Bearer " + apiKey } }
    );
    if (!res.ok) return null;
    return (await res.json()) as Record<string, unknown>;
  } catch {
    return null;
  }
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

async function revokeActiveMacSlots(
  supabase: SupabaseClient,
  licenseId: string,
  nowIso: string
): Promise<void> {
  await supabase
    .from("license_activations")
    .update({ revoked_at: nowIso })
    .eq("license_id", licenseId)
    .is("revoked_at", null);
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
    console.error("[imraw-stripe-webhook] signature not accepted", {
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
      const stripeSubscriptionId = extractStripeId(session.subscription);
      const sessionMode = String(session.mode ?? "").toLowerCase();
      const productType = (metadata.product_type ?? "credits_topup").toLowerCase();

      const isSubscription =
        sessionMode === "subscription" || productType === "subscription";

      // Case A: Commercial I AM RAW License Purchase (Perpetual or Subscription)
      if (isSubscription || productType === "license") {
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

        // Also check by stripe_subscription_id if subscription
        if (isSubscription && stripeSubscriptionId) {
          const existingSub = await supabase
            .from("licenses")
            .select("id")
            .eq("stripe_subscription_id", stripeSubscriptionId)
            .maybeSingle();
          if (!existingSub.error && existingSub.data) {
            return jsonResponse({
              received: true,
              duplicate: true,
              license_id: existingSub.data.id,
            });
          }
        }

        let planType: LicensePlanType = "perpetual";
        let subscriptionStatus: string | null = null;
        let currentPeriodEnd: string | null = null;
        let cancelAtPeriodEnd = false;

        if (isSubscription) {
          const stripeSub = stripeSubscriptionId
            ? await fetchStripeSubscription(stripeSubscriptionId)
            : null;
          const interval = stripeSub ? extractSubscriptionInterval(stripeSub) : null;
          planType = resolveSubscriptionPlanType(metadata, interval);
          subscriptionStatus = String(stripeSub?.status ?? "active").toLowerCase();
          cancelAtPeriodEnd = Boolean(stripeSub?.cancel_at_period_end);
          currentPeriodEnd =
            (stripeSub ? extractSubscriptionPeriodEnd(stripeSub) : null) ??
            new Date(
              Date.now() +
                (planType === "subscription_annual" ? 366 : 31) * 24 * 60 * 60 * 1000
            ).toISOString();
        }

        const plainLicenseKey = generateCommercialLicenseKey();
        const licenseKeyHash = sha256Hex(plainLicenseKey);

        const corePayload: Record<string, unknown> = {
          license_key_hash: licenseKeyHash,
          provider: "stripe",
          provider_license_id: sessionId,
          customer_email: customerEmail,
          status: "active",
          max_activations: 3,
        };
        if (stripeCustomerId) corePayload.stripe_customer_id = stripeCustomerId;
        if (stripePaymentIntentId) {
          corePayload.stripe_payment_intent_id = stripePaymentIntentId;
        }

        const fullPayload: Record<string, unknown> = {
          ...corePayload,
          plan_type: planType,
          cancel_at_period_end: cancelAtPeriodEnd,
        };
        if (isSubscription) {
          if (stripeSubscriptionId) {
            fullPayload.stripe_subscription_id = stripeSubscriptionId;
          }
          fullPayload.subscription_status = subscriptionStatus ?? "active";
          fullPayload.current_period_end = currentPeriodEnd;
          fullPayload.grace_until = null;
        }

        let created: { id: string } | null = null;
        let createErr: { code?: string; message?: string } | null = null;

        const firstInsert = await supabase
          .from("licenses")
          .insert(fullPayload)
          .select("id")
          .single();

        if (firstInsert.error && isMissingColumnError(firstInsert.error)) {
          const fallbackInsert = await supabase
            .from("licenses")
            .insert(corePayload)
            .select("id")
            .single();
          created = fallbackInsert.data;
          createErr = fallbackInsert.error;
        } else {
          created = firstInsert.data;
          createErr = firstInsert.error;
        }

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
              stripe_subscription_id: stripeSubscriptionId || null,
              plan_type: planType,
            },
          });
        } else {
          await supabase
            .from("credit_accounts")
            .upsert(
              { license_id: created.id, balance_micro_usd: 0 },
              { onConflict: "license_id" }
            );
        }

        const emailResult = await sendLicenseKeyEmail({
          to: customerEmail,
          licenseKey: plainLicenseKey,
          sessionId,
          planType,
        });

        return jsonResponse({
          received: true,
          action: isSubscription ? "subscription_license_issued" : "license_issued",
          plan_type: planType,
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

    if (event.type === "invoice.paid") {
      const invoice = event.data.object;
      const subscriptionId = extractInvoiceSubscriptionId(invoice);
      if (!subscriptionId) {
        return jsonResponse({ received: true, action: "ignored_non_subscription_invoice" });
      }

      const lines = (
        invoice.lines as { data?: Array<{ period?: { end?: unknown } }> } | undefined
      )?.data;
      let periodEnd: string | null = null;
      if (Array.isArray(lines) && lines.length > 0) {
        periodEnd = toIsoFromUnix(lines[0]?.period?.end);
      }
      if (!periodEnd) {
        const stripeSub = await fetchStripeSubscription(subscriptionId);
        if (stripeSub) periodEnd = extractSubscriptionPeriodEnd(stripeSub);
      }

      const updateFields: Record<string, unknown> = {
        status: "active",
        subscription_status: "active",
        grace_until: null,
        updated_at: new Date().toISOString(),
      };
      if (periodEnd) updateFields.current_period_end = periodEnd;

      const { data: updated, error: updErr } = await supabase
        .from("licenses")
        .update(updateFields)
        .eq("stripe_subscription_id", subscriptionId)
        .select("id")
        .maybeSingle();

      if (updErr && isMissingColumnError(updErr)) {
        return jsonResponse({
          received: true,
          action: "skipped_migration_0003_pending",
        });
      }

      return jsonResponse({
        received: true,
        action: updated?.id ? "subscription_renewed" : "ignored_subscription_not_found",
        license_id: updated?.id ?? null,
        current_period_end: periodEnd,
      });
    }

    if (event.type === "invoice.payment_failed") {
      const invoice = event.data.object;
      const subscriptionId = extractInvoiceSubscriptionId(invoice);
      if (!subscriptionId) {
        return jsonResponse({ received: true, action: "ignored_non_subscription_invoice" });
      }

      const nowIso = new Date().toISOString();
      const graceUntil = new Date(Date.now() + GRACE_WINDOW_MS).toISOString();

      const { data: updated, error: updErr } = await supabase
        .from("licenses")
        .update({
          status: "active",
          subscription_status: "past_due",
          grace_until: graceUntil,
          updated_at: nowIso,
        })
        .eq("stripe_subscription_id", subscriptionId)
        .select("id")
        .maybeSingle();

      if (updErr && isMissingColumnError(updErr)) {
        return jsonResponse({
          received: true,
          action: "skipped_migration_0003_pending",
        });
      }

      return jsonResponse({
        received: true,
        action: updated?.id ? "subscription_past_due_grace" : "ignored_subscription_not_found",
        license_id: updated?.id ?? null,
        grace_until: graceUntil,
      });
    }

    if (event.type === "customer.subscription.updated") {
      const sub = event.data.object;
      const subscriptionId = extractStripeId(sub.id);
      if (!subscriptionId) {
        return jsonResponse({ received: true, action: "ignored_missing_subscription_id" });
      }

      const subStatus = String(sub.status ?? "").toLowerCase();
      const cancelAtPeriodEnd = Boolean(sub.cancel_at_period_end);
      const currentPeriodEnd = extractSubscriptionPeriodEnd(sub);
      const interval = extractSubscriptionInterval(sub);
      const metadata = (sub.metadata ?? {}) as Record<string, string>;
      const nowIso = new Date().toISOString();

      const shouldExpire =
        subStatus === "unpaid" ||
        subStatus === "canceled" ||
        subStatus === "incomplete_expired";

      const updateFields: Record<string, unknown> = {
        subscription_status: subStatus || null,
        cancel_at_period_end: cancelAtPeriodEnd,
        updated_at: nowIso,
      };
      if (currentPeriodEnd) updateFields.current_period_end = currentPeriodEnd;
      if (interval === "year" || interval === "month") {
        updateFields.plan_type = resolveSubscriptionPlanType(metadata, interval);
      }

      if (shouldExpire) {
        updateFields.status = "expired";
        updateFields.grace_until = null;
      } else if (subStatus === "past_due") {
        updateFields.status = "active";
        updateFields.grace_until = new Date(Date.now() + GRACE_WINDOW_MS).toISOString();
      } else if (subStatus === "active" || subStatus === "trialing") {
        updateFields.status = "active";
        updateFields.grace_until = null;
      }

      const { data: updated, error: updErr } = await supabase
        .from("licenses")
        .update(updateFields)
        .eq("stripe_subscription_id", subscriptionId)
        .select("id")
        .maybeSingle();

      if (updErr && isMissingColumnError(updErr)) {
        return jsonResponse({
          received: true,
          action: "skipped_migration_0003_pending",
        });
      }

      if (shouldExpire && updated?.id) {
        await revokeActiveMacSlots(supabase, updated.id, nowIso);
      }

      return jsonResponse({
        received: true,
        action: shouldExpire
          ? "subscription_expired_and_revoked"
          : "subscription_updated",
        license_id: updated?.id ?? null,
        subscription_status: subStatus,
      });
    }

    if (event.type === "customer.subscription.deleted") {
      const sub = event.data.object;
      const subscriptionId = extractStripeId(sub.id);
      if (!subscriptionId) {
        return jsonResponse({ received: true, action: "ignored_missing_subscription_id" });
      }

      const nowIso = new Date().toISOString();
      const { data: updated, error: updErr } = await supabase
        .from("licenses")
        .update({
          status: "expired",
          subscription_status: "canceled",
          cancel_at_period_end: false,
          grace_until: null,
          updated_at: nowIso,
        })
        .eq("stripe_subscription_id", subscriptionId)
        .select("id")
        .maybeSingle();

      if (updErr && isMissingColumnError(updErr)) {
        return jsonResponse({
          received: true,
          action: "skipped_migration_0003_pending",
        });
      }

      if (updated?.id) {
        await revokeActiveMacSlots(supabase, updated.id, nowIso);
      }

      return jsonResponse({
        received: true,
        action: updated?.id
          ? "subscription_deleted_and_revoked"
          : "ignored_subscription_not_found",
        license_id: updated?.id ?? null,
      });
    }

    if (event.type === "charge.refunded") {
      const charge = event.data.object;
      const chargeId = String(charge.id ?? "");
      const paymentIntentId = extractStripeId(charge.payment_intent);
      const metadata = (charge.metadata ?? {}) as Record<string, string>;
      const productType = (metadata.product_type ?? "").toLowerCase();
      const nowIso = new Date().toISOString();

      const markRefundedAndRevoke = async (licenseId: string) => {
        await supabase
          .from("licenses")
          .update({ status: "refunded", updated_at: nowIso })
          .eq("id", licenseId);
        await revokeActiveMacSlots(supabase, licenseId, nowIso);
      };

      // 1) Explicit metadata on charge (legacy / custom checkout sessions)
      if ((productType === "license" || productType === "subscription") && metadata.license_id) {
        await markRefundedAndRevoke(metadata.license_id);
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
            p_metadata: {
              stripe_event_id: event.id,
              charge_id: chargeId,
              payment_intent_id: paymentIntentId || null,
            },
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
          await markRefundedAndRevoke(licByPi.id);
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
              p_metadata: {
                stripe_event_id: event.id,
                charge_id: chargeId,
                payment_intent_id: paymentIntentId,
              },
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
            await markRefundedAndRevoke(licBySession.id);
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
        await revokeActiveMacSlots(supabase, licenseId, nowIso);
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

      if (
        (productType === "license" || productType === "subscription") &&
        metadata.license_id
      ) {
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

    return jsonResponse({ received: true, action: "ignored_event_type" });
  } catch (err) {
    console.error("[imraw-stripe-webhook] unhandled error", {
      eventId: event.id,
      type: event.type,
      error: err instanceof Error ? err.message : String(err),
    });
    return jsonResponse({ error: "WEBHOOK_INTERNAL_ERROR" }, 500);
  }
}
