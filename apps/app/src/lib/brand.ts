// Nombre de la marca: para cambiarlo, edita este archivo y apps/api/src/brand.ts (más app.json,
// public/manifest.webmanifest y public/sw.js, que no pueden importar código). Ver docs/marca.md.
export const BRAND = {
  name: "MiColector",
  // El logo pinta la segunda parte con brillo holográfico.
  logo: ["Mi", "Colector"] as const,
  tagline: "Precios de cartas TCG",
  // Correo público de contacto (vacío = se usa el formulario de Ayuda).
  email: "",
};
