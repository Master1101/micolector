import { LegalPage } from "@/components/legal-page";

// Borrador del aviso de privacidad (Ley Federal de Protección de Datos Personales en Posesión de los Particulares).
// Revisar con un abogado antes del lanzamiento y completar el correo de contacto.
export default function Privacidad() {
  return (
    <LegalPage
      title="Aviso de privacidad"
      updated="3 de diciembre de 2026"
      sections={[
        { h: "Quiénes somos", p: ["MiColector es un servicio para consultar precios de cartas coleccionables y llevar el valor de tu colección. Este aviso explica qué datos personales usamos y para qué."] },
        { h: "Datos que recabamos", p: [
          "Si creas una cuenta: tu correo electrónico, el nombre que elijas (opcional) y tu contraseña, que guardamos solo cifrada (nunca la vemos).",
          "Lo que guardas en la app: las cartas y productos de tu portafolio, sus cantidades y tus alertas de precio.",
          "Si nos escribes desde Ayuda: tu correo y tu mensaje, solo para responderte.",
          "Para que la app funcione: un identificador de sesión en tu dispositivo y datos técnicos básicos del servidor (como la dirección IP en los registros de errores).",
          "No pedimos datos sensibles ni datos de tarjetas. Cuando existan pagos, los procesará directamente el proveedor de pagos.",
        ] },
        { h: "Para qué los usamos", p: [
          "Darte acceso a tu cuenta, guardar tu portafolio, calcular su valor y avisarte cuando una alerta se cumpla.",
          "Mantener el servicio seguro y corregir errores.",
          "No vendemos ni rentamos tus datos. No los usamos para publicidad de terceros.",
        ] },
        { h: "Con quién los compartimos", p: ["Solo con los proveedores que nos dan la infraestructura (alojamiento del sitio, base de datos y envío de correos), que los tratan por cuenta nuestra. Te escribimos solo para lo que pides: el link para cambiar tu contraseña, los avisos de tus alertas de precio y las respuestas a tus mensajes de Ayuda. No hay otras transferencias, salvo que una autoridad lo requiera conforme a la ley."] },
        { h: "Tus derechos (ARCO)", p: [
          "Puedes acceder a tus datos, corregirlos, cancelarlos u oponerte a su uso, y retirar tu consentimiento. Desde la app puedes editar o borrar lo que guardas en tu portafolio y tus alertas, descargar tu colección en CSV y, en Mi cuenta, cambiar tus datos o borrar tu cuenta con todo lo que guardaste.",
          "Para cualquier otra solicitud, escríbenos desde la página de Ayuda eligiendo \"Mis datos (ARCO)\". Respondemos en un máximo de 20 días hábiles.",
        ] },
        { h: "Escaneo de cartas", p: ["Cuando escaneas una carta, la foto se lee en tu propio dispositivo para sacar el nombre y el número. No subimos ni guardamos la foto."] },
        { h: "Cookies y almacenamiento local", p: ["Usamos el almacenamiento de tu navegador o teléfono solo para mantener tu sesión y tus preferencias (moneda y vista). No usamos cookies de publicidad."] },
        { h: "Estadísticas de uso", p: ["Contamos cuántas veces se abre cada tipo de página por día (por ejemplo, \"ficha de carta\" o \"Explorar\") para saber qué mejorar. Es un conteo anónimo: no guarda tu IP, tu cuenta ni cookies, y no usamos servicios de analítica de terceros."] },
        { h: "Cambios a este aviso", p: ["Si cambiamos este aviso lo publicaremos aquí con su nueva fecha."] },
      ]}
    />
  );
}
