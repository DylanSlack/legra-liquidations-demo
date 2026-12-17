# Publicación diaria automática

Fuente: carpeta de Google Drive **"Legra Liquidations - Para subir"** (id `1Iz2O34QDGTfwm4zki6VQ5NuZoiSV_XX6`).

- Fotos con el precio al final del nombre: `plancha 25.jpg`, `scooter segway 200 (1).jpg`.
- Notas opcionales: archivo de texto con el mismo nombre (`plancha 25.txt`).
- Documento **"Vendidos"** en la misma carpeta: una línea por producto vendido (nombre o parte del nombre).

Una tarea programada diaria:
1. Publica las fotos nuevas en `data/products.json` + `assets/img/` (título y descripción en inglés).
2. Marca como vendidos los productos listados en "Vendidos".
3. Hace commit a `main` (Vercel publica solo) y mueve las fotos a "Publicados".
