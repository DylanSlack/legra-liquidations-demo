// Utilidades compartidas por las Edge Functions de pagos.
import Stripe from "npm:stripe@17.7.0";
import { createClient } from "npm:@supabase/supabase-js@2";

export const env = (k: string, required = true) => {
  const v = Deno.env.get(k) ?? "";
  if (required && !v) throw new Error(`Falta la variable ${k} en Supabase > Edge Functions > Secrets`);
  return v;
};

export const stripe = () =>
  new Stripe(env("STRIPE_SECRET_KEY"), { httpClient: Stripe.createFetchHttpClient() });

// Cliente con service_role: salta RLS. Solo se usa dentro de las funciones.
export const admin = () =>
  createClient(env("SUPABASE_URL"), env("SUPABASE_SERVICE_ROLE_KEY"), { auth: { persistSession: false } });

// Dirección pública de la tienda, sin "/" al final (ej. https://legraliquidations.com)
export const siteUrl = () => env("SITE_URL").replace(/\/+$/, "");

export function cors(req: Request) {
  const origin = req.headers.get("origin") ?? "";
  const allowed = [siteUrl(), ...env("ALLOWED_ORIGINS", false).split(",").map((s) => s.trim()).filter(Boolean)];
  return {
    "Access-Control-Allow-Origin": allowed.includes(origin) ? origin : allowed[0],
    "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Vary": "Origin",
  };
}

export const json = (body: unknown, status: number, headers: Record<string, string> = {}) =>
  new Response(JSON.stringify(body), { status, headers: { ...headers, "Content-Type": "application/json" } });

type Item = { id: string; qty: number };

// Pone como "sold" (o resta cantidad) los productos de un pedido pagado y quita la reserva.
export async function sellItems(db: ReturnType<typeof admin>, items: Item[]) {
  for (const it of items) {
    const { data: p } = await db.from("products").select("id,quantity,status").eq("id", it.id).maybeSingle();
    if (!p) continue;
    const patch: Record<string, unknown> = { reserved_until: null, updated_at: new Date().toISOString() };
    if (typeof p.quantity === "number" && p.quantity > 1) {
      const left = Math.max(0, p.quantity - (it.qty || 1));
      patch.quantity = left;
      patch.status = left === 0 ? "sold" : "available";
    } else {
      patch.status = "sold";
      if (typeof p.quantity === "number") patch.quantity = 0;
    }
    await db.from("products").update(patch).eq("id", it.id);
  }
}

// Devuelve a "available" los productos que este pedido tenía reservados.
export async function releaseHolds(db: ReturnType<typeof admin>, ids: string[]) {
  if (!ids?.length) return;
  await db.from("products").update({ status: "available", reserved_until: null })
    .in("id", ids).eq("status", "reserved");
}
