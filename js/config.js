/*
  Legra Liquidations — configuración
  -----------------------------------
  Mientras supabaseUrl y supabaseAnonKey estén vacíos, la tienda funciona en
  "modo demo": lee los productos de /data/products.json y el panel guarda los
  cambios solo en el navegador donde se hicieron.

  Cuando tengas el proyecto de Supabase listo (ver README.md), pega aquí la
  URL del proyecto y la llave pública (anon / publishable). Esa llave es
  pública por diseño: la seguridad la ponen las reglas (RLS) de schema.sql.
*/
window.LEGRA_CONFIG = {
  supabaseUrl: "",
  supabaseAnonKey: "",
  imageBucket: "product-images",
  fileBucket: "manifests"
};
