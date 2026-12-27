// POST /functions/v1/checkout
//   { action: "start",  items:[{id,qty}], name, phone, email?, note? }  -> { url, order_id }
//   { action: "cancel", order_id }                                       -> { ok }
//   { action: "status", session_id }                                     -> { paid, amount, items }
//
// Los precios SIEMPRE se leen de la base de datos; lo que mande el navegador
// solo dice qué productos y cuántos.
import { admin, cors, json, releaseHolds, siteUrl, stripe } from "../_shared/common.ts";

const HOLD_MIN = 30; // minutos que se aparta un artículo mientras el cliente paga
const str = (v: unknown, max: number) => (typeof v === "string" ? v.trim().slice(0, max) : "");

Deno.serve(async (req) => {
  const h = cors(req);
  if (req.method === "OPTIONS") return new Response("ok", { headers: h });
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405, h);

  let body: Record<string, unknown>;
  try { body = await req.json(); } catch { return json({ error: "Invalid request" }, 400, h); }

  const db = admin();
  try {
    if (body.action === "status") return json(await status(str(body.session_id, 200)), 200, h);
    if (body.action === "cancel") return json(await cancel(db, str(body.order_id, 60)), 200, h);
    if (body.action !== "start") return json({ error: "Unknown action" }, 400, h);

    // 1) ¿Está activado el pago con tarjeta?
    const { data: st } = await db.from("settings").select("data").eq("id", 1).maybeSingle();
    if (!st?.data?.card_checkout) return json({ error: "Online card payments are turned off." }, 403, h);

    // 2) Validar datos del cliente y del carrito
    const name = str(body.name, 80), phone = str(body.phone, 30), email = str(body.email, 120), note = str(body.note, 500);
    if (!name || phone.replace(/\D/g, "").length < 7) return json({ error: "Please enter your name and phone." }, 400, h);
    const raw = Array.isArray(body.items) ? body.items : [];
    const want = new Map<string, number>();
    for (const r of raw.slice(0, 30)) {
      const id = str((r as Record<string, unknown>)?.id, 80);
      const q = Math.floor(Number((r as Record<string, unknown>)?.qty));
      if (id && q >= 1 && q <= 99) want.set(id, (want.get(id) ?? 0) + q);
    }
    if (!want.size) return json({ error: "Your cart is empty." }, 400, h);

    await db.rpc("release_expired_holds");
    const { data: prods, error } = await db.from("products")
      .select("id,title,price,quantity,status,images,kind").in("id", [...want.keys()]);
    if (error) throw error;

    const problems: string[] = [];
    const lines: { id: string; title: string; qty: number; price: number; image?: string }[] = [];
    for (const [id, qty] of want) {
      const p = prods?.find((x) => x.id === id);
      if (!p || p.status !== "available" || p.price == null || Number(p.price) <= 0) { problems.push(p?.title ?? id); continue; }
      if (typeof p.quantity === "number" && qty > p.quantity) { problems.push(p.title); continue; }
      const im = (p.images ?? [])[0];
      lines.push({ id, title: p.title, qty, price: Number(p.price), image: im ? (/^https?:/.test(im) ? im : `${siteUrl()}/${im.replace(/^\//, "")}`) : undefined });
    }
    if (problems.length) return json({ error: `No longer available: ${problems.join(", ")}`, unavailable: problems }, 409, h);

    // 3) Apartar los artículos de una sola unidad (evita que dos personas paguen el mismo pallet)
    const single = lines.filter((l) => {
      const p = prods!.find((x) => x.id === l.id)!;
      return p.quantity == null || p.quantity <= 1;
    }).map((l) => l.id);
    const until = new Date(Date.now() + (HOLD_MIN + 1) * 60_000).toISOString();
    let held: string[] = [];
    if (single.length) {
      const { data: got, error: e2 } = await db.from("products")
        .update({ status: "reserved", reserved_until: until })
        .in("id", single).eq("status", "available").select("id");
      if (e2) throw e2;
      held = (got ?? []).map((x) => x.id);
      if (held.length !== single.length) {
        await releaseHolds(db, held);
        return json({ error: "Someone else is checking out one of these items right now. Try again in a few minutes." }, 409, h);
      }
    }

    // 4) Crear el pedido
    const subtotal = lines.reduce((a, l) => a + l.price * l.qty, 0);
    const { data: order, error: e3 } = await db.from("orders").insert({
      customer_name: name, phone, email: email || null, note: note || null, fulfillment: "pickup",
      items: lines.map(({ id, title, qty, price }) => ({ id, title, qty, price })),
      subtotal, status: "awaiting", payment: "card", reserved_ids: held,
    }).select("id").single();
    if (e3) { await releaseHolds(db, held); throw e3; }

    // 5) Sesión de Stripe Checkout (tarjeta, Apple Pay, Google Pay según el panel de Stripe)
    try {
      const session = await stripe().checkout.sessions.create({
        mode: "payment",
        client_reference_id: order.id,
        metadata: { order_id: order.id },
        payment_intent_data: { metadata: { order_id: order.id }, description: `Legra Liquidations order ${order.id.slice(0, 8)}` },
        customer_email: email || undefined,
        line_items: lines.map((l) => ({
          quantity: l.qty,
          price_data: { currency: "usd", unit_amount: Math.round(l.price * 100), product_data: { name: l.title.slice(0, 250), images: l.image ? [l.image] : undefined } },
        })),
        custom_text: { submit: { message: "Local pickup by appointment. We'll text you to schedule it." } },
        expires_at: Math.floor(Date.now() / 1000) + HOLD_MIN * 60,
        success_url: `${siteUrl()}/?paid={CHECKOUT_SESSION_ID}`,
        cancel_url: `${siteUrl()}/?checkout=cancelled&order=${order.id}`,
      });
      await db.from("orders").update({ stripe_session_id: session.id }).eq("id", order.id);
      return json({ url: session.url, order_id: order.id }, 200, h);
    } catch (e) {
      await releaseHolds(db, held);
      await db.from("orders").update({ status: "cancelled", note: `${note ? note + "\n" : ""}[Stripe error] ${(e as Error).message}`.slice(0, 900) }).eq("id", order.id);
      throw e;
    }
  } catch (e) {
    console.error(e);
    return json({ error: "We couldn't start the payment. Please try again or order on WhatsApp." }, 500, h);
  }
});

// El cliente volvió sin pagar: se vence la sesión y el webhook libera los artículos.
async function cancel(db: ReturnType<typeof admin>, orderId: string) {
  if (!/^[0-9a-f-]{36}$/i.test(orderId)) return { ok: false };
  const { data: o } = await db.from("orders").select("id,status,stripe_session_id,reserved_ids").eq("id", orderId).maybeSingle();
  if (!o || o.status !== "awaiting" || !o.stripe_session_id) return { ok: false };
  const s = await stripe().checkout.sessions.retrieve(o.stripe_session_id);
  if (s.status === "complete") return { ok: false };           // sí pagó: no tocar
  if (s.status === "open") await stripe().checkout.sessions.expire(o.stripe_session_id);
  // Liberar ya (sin esperar el webhook) para que el carrito del cliente siga válido.
  await db.from("orders").update({ status: "cancelled" }).eq("id", o.id).eq("status", "awaiting");
  await releaseHolds(db, o.reserved_ids ?? []);
  return { ok: true };
}

// Página de "gracias": confirma con Stripe si de verdad se pagó.
async function status(sessionId: string) {
  if (!/^cs_[A-Za-z0-9_]+$/.test(sessionId)) return { paid: false };
  const s = await stripe().checkout.sessions.retrieve(sessionId, { expand: ["line_items"] });
  return {
    paid: s.payment_status === "paid",
    amount: (s.amount_total ?? 0) / 100,
    items: (s.line_items?.data ?? []).map((l) => `${l.quantity} × ${l.description}`),
  };
}
