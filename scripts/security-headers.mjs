// Cabeceras de seguridad de la web. Las usan Cloudflare (scripts/cloudflare-build.mjs) y el servidor de pruebas e2e
// (e2e/serve.mjs), así las pruebas de punta a punta corren con las mismas reglas que producción.
//
// Content-Security-Policy: el navegador solo corre scripts de nuestro dominio (ni inyectados ni de otros sitios),
// así un texto malicioso no puede robar la sesión. Lo que sí se permite y por qué:
//   - style-src 'unsafe-inline': react-native-web pone sus estilos en etiquetas <style>.
//   - img-src https: fotos de cartas de TCGplayer, Bandai, etc.
//   - 'wasm-unsafe-eval' y worker blob:: el lector del escáner (onnxruntime-web, servido desde /vendor/ort/).
//   - connect-src cdn.jsdelivr.net: modelos de PaddleOCR (solo datos, no código).
export const CSP = [
  "default-src 'self'",
  "script-src 'self' 'wasm-unsafe-eval'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob: https:",
  "font-src 'self' data:",
  "connect-src 'self' https://cdn.jsdelivr.net",
  "media-src 'self' blob:",
  "worker-src 'self' blob:",
  "manifest-src 'self'",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
].join("; ");

export const SECURITY_HEADERS = {
  "content-security-policy": CSP,
  // Solo HTTPS por 2 años (el navegador ya no intenta http://).
  "strict-transport-security": "max-age=63072000; includeSubDomains",
  "x-content-type-options": "nosniff",
  "x-frame-options": "DENY",
  "referrer-policy": "strict-origin-when-cross-origin",
  // La cámara solo para el escáner de este sitio; nada de micrófono, ubicación, pagos, etc.
  "permissions-policy": "camera=(self), microphone=(), geolocation=(), payment=(), usb=(), interest-cohort=()",
  "cross-origin-opener-policy": "same-origin",
};
