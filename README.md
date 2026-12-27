# Legra Liquidations — Tienda + Panel

Tienda en línea para **Legra Liquidations** (pallets, totes, scooters y más) con panel administrativo.
Hecho por **Arasoft Solutions**.

- **Tienda:** `/` (en inglés, para los clientes en EE. UU.)
- **Panel:** `/admin` (en inglés, pensado para usarse desde el celular)

Es un sitio estático: no necesita compilar nada. Vercel o Netlify lo publican tal cual.

---

## Cómo está armado

```
index.html            Tienda
admin/index.html      Panel administrativo
css/                  Estilos (store.css, admin.css, fonts.css — tipografía Archivo)
js/config.js          << Aquí se conecta Supabase (URL + llave pública)
js/data.js            Capa de datos: Supabase (modo en vivo) o JSON (modo demo)
js/store.js           Lógica de la tienda
js/admin.js           Lógica del panel
js/icons.js           Íconos SVG (sin emojis)
data/products.json    Productos del modo demo
data/settings.json    Ajustes del modo demo (WhatsApp, anuncios, FAQ, categorías…)
assets/               Fotos, logo, flyer y fuentes
supabase/schema.sql   Tablas, seguridad (RLS) y bucket de fotos
supabase/seed.sql     Carga los productos y ajustes actuales a Supabase
```

**Paleta 3D del hero:** cada caja es un producto disponible (hasta 9, primero los destacados), así que se actualiza sola cuando se publica o se vende algo. El código está en `src/hero3d.js` y la tienda carga la versión compilada `js/hero3d.min.js`. Si cambias el código, compílalo con `npm i three esbuild && npx esbuild src/hero3d.js --bundle --minify --format=esm --outfile=js/hero3d.min.js` (no subas `node_modules`). En celulares sin WebGL sale la foto del primer producto.

## Los dos modos

**Modo demo (como está ahora).** `js/config.js` está vacío.
- La tienda lee `data/products.json` y `data/settings.json`.
- El panel funciona completo (agregar, editar, fotos, pedidos, ajustes), pero **los cambios solo se guardan en el navegador donde se hicieron**. Los clientes no los ven.
- Para publicar cambios hechos en demo: Panel > Settings > **Export data**, y reemplazar `data/products.json` y `data/settings.json` en el repo.

**Modo en vivo (Supabase).** Cuando `js/config.js` tiene la URL y la llave:
- Todo lo que se haga en el panel se publica al instante para los clientes.
- Las fotos se suben a Supabase Storage.
- Los pedidos del carrito quedan guardados en el panel.
- El panel pide correo y contraseña reales.

---

## Paso a paso para pasar a modo en vivo

> Tu organización de Supabase (plan gratis) ya está en el límite de 2 proyectos. Opciones: pausar o borrar un proyecto viejo, o crear el proyecto en otra cuenta/organización (por ejemplo una cuenta nueva solo para clientes de Arasoft).

1. **Crear el proyecto** en https://supabase.com/dashboard → *New project* → nombre `legra-liquidations`, región **East US** (está en New Jersey).
2. **Crear las tablas:** en el proyecto, *SQL Editor* → *New query* → pegar todo `supabase/schema.sql` → **Run**.
   - Antes de correrlo, al final del archivo revisa los correos que van a poder entrar al panel (`admins`). Ya está el tuyo; agrega el del cliente si quieres.
3. **Cargar los productos actuales:** *New query* → pegar `supabase/seed.sql` → **Run**.
4. **Crear los usuarios del panel:** *Authentication* → *Users* → *Add user* → *Create new user* con el mismo correo que pusiste en `admins` y una contraseña. Marca *Auto Confirm User*.
5. **Copiar las llaves:** *Project Settings* → *API*. Copia **Project URL** y la llave **anon / publishable** (NO la `service_role`).
6. **Pegarlas** en `js/config.js`:
   ```js
   window.LEGRA_CONFIG = {
     supabaseUrl: "https://xxxx.supabase.co",
     supabaseAnonKey: "eyJ... o sb_publishable_...",
     imageBucket: "product-images"
   };
   ```
7. **Subir el cambio** a GitHub (`main`). Vercel publica solo en ~30 segundos.
8. Entrar a `/admin` con el correo y la contraseña del paso 4. La etiqueta arriba debe decir **Live**.

La llave anon es pública por diseño (va en el navegador). Lo que protege los datos son las reglas RLS de `schema.sql`: el público solo puede **ver** productos y **crear** pedidos nuevos; solo los correos en `admins` pueden editar.

---

## Cómo compran los clientes (por ahora)

1. Agregan productos al carrito.
2. Ponen nombre, teléfono, si recogen o quieren delivery.
3. Se abre **WhatsApp** con el pedido escrito, dirigido al número de *Settings > WhatsApp*.
4. En modo en vivo el pedido también queda en *Panel > Orders*, donde se marca Awaiting payment → Paid → Completed. Al marcarlo pagado, el panel ofrece marcar los productos como vendidos.

## Pagos en línea con Stripe (tarjeta, Apple Pay, Google Pay)

Ya está programado; solo funciona en **modo en vivo** y para **recogida local** (el delivery se cotiza, así que sigue por WhatsApp).

**Cómo funciona:**
1. En el checkout, el cliente toca **Pay now with card**. La tienda manda a la Edge Function `checkout` solo los ids y cantidades.
2. La función lee los **precios reales de la base de datos** (nadie puede cambiar el precio desde el navegador), revisa que todo siga disponible, **aparta 30 minutos** los artículos de una sola unidad (salen "On hold"), crea el pedido como *Awaiting payment* y abre Stripe Checkout.
3. Cuando Stripe confirma el pago, la función `stripe-webhook` marca el pedido **Paid** y los productos **Sold** (o resta la cantidad).
4. Si el cliente cancela o no paga en 30 minutos, el pedido queda *Cancelled* y los artículos vuelven a estar disponibles solos.

**Archivos:** `supabase/functions/checkout`, `supabase/functions/stripe-webhook`, `supabase/functions/_shared/common.ts`, `supabase/config.toml`. Las columnas nuevas están en la sección 10 de `schema.sql`.

**Activarlo (después de tener Supabase en vivo):**
1. El cliente crea su cuenta en https://dashboard.stripe.com y activa pagos (datos del negocio y banco). En *Settings > Payment methods* deja activos Cards, Apple Pay y Google Pay.
2. Publicar las funciones (una vez, desde la carpeta del repo):
   ```bash
   npx supabase login
   npx supabase functions deploy checkout stripe-webhook --project-ref <ref-del-proyecto>
   ```
3. En Stripe > *Developers > Webhooks* > *Add endpoint*:
   - URL: `https://<ref-del-proyecto>.supabase.co/functions/v1/stripe-webhook`
   - Eventos: `checkout.session.completed`, `checkout.session.async_payment_succeeded`, `checkout.session.async_payment_failed`, `checkout.session.expired`
   - Copiar el **Signing secret** (`whsec_...`).
4. En Supabase > *Edge Functions > Secrets* agregar:
   - `STRIPE_SECRET_KEY` = la llave secreta de Stripe (`sk_live_...`, o `sk_test_...` para probar)
   - `STRIPE_WEBHOOK_SECRET` = el `whsec_...` del paso 3
   - `SITE_URL` = la dirección pública de la tienda, sin `/` al final (ej. `https://legra-liquidations-demo.vercel.app`)
   - `ALLOWED_ORIGINS` (opcional) = otras direcciones separadas por coma, ej. el dominio propio
5. En el panel: *Settings > Payment methods* > activar **Online card payments (Stripe)** > *Save*.

**Probar antes de cobrar de verdad:** usar las llaves `sk_test_...` y la tarjeta `4242 4242 4242 4242` (cualquier fecha futura y CVC). Al terminar, cambiar a `sk_live_...` y crear el webhook también en modo live (tiene otro `whsec_`).

Stripe cobra su comisión por transacción (en EE. UU. normalmente 2.9% + 30¢ por tarjeta); revisa la tarifa vigente en stripe.com/pricing.

## Datos que faltan del cliente

- Confirmar que el WhatsApp de pedidos es `+1 (908) 413-0234`.
- Dirección o zona de la bodega, horario de recogida, correo.
- Links de Whatnot, Instagram, Facebook y TikTok.
- Precio del pallet de zapatos (ahora sale "Ask for price").
- Condición de cada producto (nuevo, open box, returns…) y cantidades de totes.
- Fechas de los próximos shows de Whatnot.
- Políticas: devoluciones, delivery/envíos.

Todo eso se llena desde **Panel > Settings** y **Panel > Products**, sin tocar código.

## Probar en tu computadora

Hace falta un servidor local (abrir el `index.html` con doble clic no carga los datos):

```bash
python -m http.server 8000
# abrir http://localhost:8000  y  http://localhost:8000/admin
```

## Hosting

El plan gratis de Vercel (Hobby) es solo para uso no comercial. Para la tienda en producción conviene **Netlify** (su plan gratis permite uso comercial) o Vercel Pro. Como el sitio es estático, en Netlify basta con conectar el repo; no hay comando de build y la carpeta a publicar es la raíz.
