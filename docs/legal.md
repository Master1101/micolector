# Aviso de privacidad y términos

Actualizado: 3 de diciembre de 2026. Textos en `apps/app/src/app/privacidad.tsx` y `apps/app/src/app/terminos.tsx`.
El responsable es la marca (`apps/app/src/lib/brand.ts`); domicilio opcional en `apps/app/src/components/legal-info.ts`.

Se prepararon sin abogado, con base en:
- Nueva LFPDPPP (DOF 20-mar-2025): aviso integral con identidad y domicilio del responsable, datos, finalidades
  (sin secundarias), encargados y envío al extranjero, ARCO (20 + 15 días hábiles), revocación, cookies, cambios.
  La autoridad ahora es la Secretaría Anticorrupción y Buen Gobierno.
- LFPC, art. 76 Bis reformado (DOF 12-dic-2025, vigente desde el 13-dic-2025): avisar de forma clara que hay
  cobro automático (monto, periodicidad, fecha), consentimiento expreso que el proveedor debe poder probar,
  aviso al menos 5 días naturales antes de cada renovación, y cancelación inmediata sin penalización.
- Requisitos de tiendas: link al aviso dentro de la app y en la ficha de la tienda, borrar cuenta desde la app
  (ya existe en Mi cuenta), y que las suscripciones compradas en la tienda se manejen con sus reglas.

## Lo que el cobro (meta 7) debe cumplir para que los términos sean ciertos

- Casilla o paso explícito "Acepto el cobro automático de $99 cada mes" y guardar fecha/hora de esa aceptación.
- Correo automático 5 días naturales antes de cada renovación con monto y fecha (Resend).
- Botón "Cancelar suscripción" en Mi cuenta que cancela al instante; el plan sigue hasta fin de periodo.
- OXXO/SPEI sin renovación automática.
- Mostrar "IVA incluido" junto al precio (ya en /planes).

## Para Google Play y App Store (meta 9)

- Google Play: llenar "Seguridad de los datos" con: correo, nombre (opcional), contenido de la app (portafolio),
  compras; cifrado en tránsito; el usuario puede pedir borrar sus datos; sin compartir con terceros.
  Poner la URL https://micolector.vercel.app/privacidad y la de borrar cuenta.
- Apple: "Privacy Nutrition Label" con lo mismo (Contact Info, User Content, Purchases; no tracking).
  En suscripciones dentro de la app, mostrar en la pantalla de compra el precio, la duración y links a
  Términos (EULA) y Aviso de privacidad.

## Puntos que conviene confirmar con un abogado

1. Ogar decidió (5-dic-2026) publicar como responsable la marca (antes MiColector, desde el 7-dic-2026 TCG Hits) y no su nombre. La ley pide
   nombre o razón social y domicilio del responsable, y una marca no es persona: confirmar si basta mientras
   no se cobre, o si hay que publicar nombre/razón social y domicilio (o crear una sociedad) antes de cobrar.
2. Si hay que inscribir el contrato de adhesión de la suscripción en el Registro Público de Contratos de Adhesión
   de Profeco (la reforma de dic-2025 lo menciona para esquemas de suscripción).
3. Si aplica el derecho de revocación de 5 días hábiles de la LFPC a ventas en línea de un servicio digital,
   y si la política de reembolsos está bien.
4. El envío de datos a proveedores en EE. UU. (Vercel, Neon, GitHub, Resend, pagos) como remisiones a encargados
   sin consentimiento expreso, y si hacen falta cláusulas contractuales.
5. Edad mínima (18 con permiso de tutor para menores) y si se debe pedir verificación.
6. Uso de precios de TCGplayer (TCGCSV) y de ventas de eBay obtenidas con la extensión, y uso de imágenes y
   marcas de las cartas (riesgo de propiedad intelectual y de los términos de esos sitios).
7. Facturación (CFDI) a quien la pida y el régimen fiscal de los cobros.
