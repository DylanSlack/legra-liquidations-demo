// POST /functions/v1/stripe-webhook   (lo llama Stripe, no el navegador)
// Eventos a activar en Stripe > Developers > Webhooks:
//   checkout.session.completed, checkout.session.async_payment_succeeded,
//   checkout.session.async_payment_failed, checkout.session.expired
import Stripe from "npm:stripe@17.7.0";
import { admin, env, json, releaseHolds, sellItems, stripe } from "../_shared/common.ts";

const crypto = Stripe.createSubtleCryptoProvider();

Deno.serve(async (req) => {
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);
  const sig = req.headers.get("stripe-signature");
  const raw = await req.text();
  let event: Stripe.Event;
  try {
    event = await stripe().webhooks.constructEventAsync(raw, sig ?? "", env("STRIPE_WEBHOOK_SECRET"), undefined, crypto);
  } catch (e) {
    console.warn("Firma inválida", (e as Error).message);
    return json({ error: "Bad signature" }, 400);
  }

  const db = admin();
  try {
    const s = event.data.object as Stripe.Checkout.Session;
    const orderId = s.metadata?.order_id ?? s.client_reference_id;
    if (!orderId) return json({ ignored: true }, 200);
    const { data: o } = await db.from("orders").select("*").eq("id", orderId).maybeSingle();
    if (!o) return json({ ignored: "order not found" }, 200);

    switch (event.type) {
      case "checkout.session.completed":
      case "checkout.session.async_payment_succeeded": {
        if (s.payment_status !== "paid") break;           // pago diferido: esperar el evento async
        if (["paid", "done"].includes(o.status)) break;    // ya procesado (Stripe puede repetir eventos)
        await db.from("orders").update({
          status: "paid",
          amount_paid: (s.amount_total ?? 0) / 100,
          paid_at: new Date().toISOString(),
          email: s.customer_details?.email ?? o.email,
          phone: o.phone || s.customer_details?.phone || null,
        }).eq("id", orderId);
        await sellItems(db, o.items ?? []);
        break;
      }
      case "checkout.session.expired":
      case "checkout.session.async_payment_failed": {
        if (o.status !== "awaiting") break;
        await db.from("orders").update({ status: "cancelled" }).eq("id", orderId);
        await releaseHolds(db, o.reserved_ids ?? []);
        break;
      }
    }
    return json({ received: true }, 200);
  } catch (e) {
    console.error(e);
    return json({ error: "Webhook handler failed" }, 500); // Stripe reintenta
  }
});
