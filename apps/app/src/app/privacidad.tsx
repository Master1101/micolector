import { LegalPage } from "@/components/legal-page";
import { contactoTexto, responsableTexto } from "@/components/legal-info";
import { usePageTitle } from "@/lib/page-title";
import { BRAND } from "@/lib/brand";

// Aviso de privacidad integral conforme a la Ley Federal de Protección de Datos Personales en Posesión de los
// Particulares publicada en el DOF el 20 de marzo de 2025. Preparado sin abogado: ver docs/legal.md con los puntos a confirmar.
export default function Privacidad() {
  usePageTitle("Aviso de privacidad");
  return (
    <LegalPage
      title="Aviso de privacidad"
      updated="3 de diciembre de 2026"
      sections={[
        { h: "Quién es el responsable", p: [
          `${BRAND.name} es un servicio para consultar precios de cartas coleccionables y llevar el valor de tu colección. ${responsableTexto()}`,
          `Para cualquier tema de privacidad, ${contactoTexto()}.`,
        ] },
        { h: "Datos que recabamos", p: [
          "Si creas una cuenta: tu correo electrónico, el nombre que elijas (opcional) y tu contraseña, que guardamos solo cifrada de forma irreversible (nadie puede verla).",
          "Lo que guardas en la app: tus portafolios, las cartas y productos que tienen, sus cantidades y tus alertas de precio.",
          "Si contratas un plan de pago: tu plan, sus fechas y el estado de tus pagos. Los datos de tu tarjeta, OXXO o SPEI los recibe directamente el proveedor de pagos (o Apple o Google si pagas en su tienda); nosotros no los vemos ni los guardamos.",
          "Si nos escribes desde Ayuda: tu correo, el tema y tu mensaje.",
          "Datos técnicos: un identificador de sesión en tu dispositivo y los registros que guardan automáticamente nuestros proveedores de alojamiento (como dirección IP, navegador y hora de la solicitud) por seguridad y para corregir errores.",
          "No recabamos datos personales sensibles ni datos financieros o patrimoniales tuyos. El valor de tu colección se calcula con precios públicos de mercado.",
        ] },
        { h: "Para qué los usamos", p: [
          "Finalidades necesarias para darte el servicio: crear y administrar tu cuenta; guardar tus portafolios y calcular su valor; avisarte en la app o por correo cuando se cumpla una alerta; mandarte correos de servicio (recuperar tu contraseña, avisos de tu suscripción, como el aviso antes de cada renovación); cobrar y administrar tu plan; responder tus mensajes y solicitudes; mantener el servicio seguro y cumplir obligaciones legales y fiscales.",
          "No tenemos finalidades secundarias: no usamos tus datos para publicidad, mercadotecnia ni perfiles, y no los vendemos ni rentamos. Si algún día quisiéramos hacerlo, te pediríamos permiso antes y podrías negarte sin perder el servicio.",
        ] },
        { h: "Con quién los compartimos", p: [
          "Usamos proveedores que tratan tus datos solo por cuenta nuestra y bajo nuestras instrucciones (encargados): alojamiento del sitio y la app (Vercel), base de datos (Neon), respaldos y tareas automáticas (GitHub), envío de correos (Resend) y, cuando se active el cobro, el proveedor de pagos, Apple App Store o Google Play. Algunos tienen sus servidores fuera de México, principalmente en Estados Unidos, así que tus datos pueden guardarse allá con medidas de seguridad equivalentes.",
          "Fuera de eso no transferimos tus datos a terceros, salvo que lo exija una autoridad competente o lo permita la ley sin tu consentimiento (por ejemplo, para cumplir un contrato contigo).",
        ] },
        { h: "Cuánto tiempo los guardamos", p: [
          "Mientras tengas tu cuenta. Si la borras, se eliminan de inmediato tu cuenta, portafolios y alertas; las copias de respaldo se borran solas en un máximo de 90 días.",
          "Los mensajes de Ayuda se guardan hasta un año después de resolverlos. Los datos de pagos y facturas, el tiempo que exigen las leyes fiscales (normalmente 5 años).",
        ] },
        { h: "Tus derechos (ARCO) y cómo retirar tu consentimiento", p: [
          "Puedes acceder a tus datos, rectificarlos, cancelarlos u oponerte a su uso, y revocar tu consentimiento. Muchas cosas las puedes hacer tú mismo: editar o borrar tus cartas y alertas, descargar tu colección en CSV y, en Mi cuenta, cambiar tus datos o borrar tu cuenta con todo lo que guardaste.",
          `Para lo demás, ${contactoTexto()}. Dinos tu nombre, el correo de tu cuenta (para comprobar que eres tú), qué derecho quieres ejercer y sobre qué datos. Si es una corrección, dinos el dato correcto. Te respondemos en un máximo de 20 días hábiles y, si procede, lo hacemos efectivo dentro de los 15 días hábiles siguientes. Es gratis.`,
          "Si te niegas a que tratemos datos necesarios para el servicio (como tu correo), no podremos mantener tu cuenta, pero puedes seguir consultando precios sin cuenta.",
          "Para que dejemos de mandarte correos de alertas, borra la alerta o pídelo desde Ayuda. Los correos indispensables del servicio (como recuperar tu contraseña o el aviso antes de una renovación) siguen llegando mientras tengas cuenta.",
          "Si crees que no atendimos bien tu solicitud, puedes acudir a la autoridad de protección de datos personales (actualmente la Secretaría Anticorrupción y Buen Gobierno).",
        ] },
        { h: "Escaneo de cartas", p: ["Cuando escaneas una carta, la foto se lee en tu propio dispositivo para sacar el nombre y el número. No subimos ni guardamos la foto."] },
        { h: "Cookies y almacenamiento local", p: ["Usamos el almacenamiento de tu navegador o teléfono solo para mantener tu sesión y tus preferencias (por ejemplo, la vista y los filtros). No usamos cookies de publicidad ni de rastreo. Si borras ese almacenamiento, solo se cierra tu sesión."] },
        { h: "Estadísticas de uso", p: ["Contamos cuántas veces se abre cada tipo de página por día (por ejemplo, \"ficha de carta\" o \"Explorar\") para saber qué mejorar. Es un conteo anónimo: no guarda tu IP, tu cuenta ni cookies, y no usamos servicios de analítica de terceros."] },
        { h: "Menores de edad", p: [`${BRAND.name} es para mayores de 18 años. Si eres menor, usa el servicio con permiso y supervisión de tu madre, padre o tutor, quien crea la cuenta y contrata cualquier plan. Si sabemos que una cuenta es de un menor sin ese permiso, la borramos.`] },
        { h: "Seguridad", p: ["Protegemos tus datos con conexiones cifradas, contraseñas guardadas con cifrado irreversible, sesiones que caducan y acceso restringido a la base de datos. Si ocurriera una vulneración que afecte tus derechos, te avisaremos sin demora."] },
        { h: "Cambios a este aviso", p: ["Si cambiamos este aviso lo publicaremos aquí con su nueva fecha y, si el cambio es importante (por ejemplo, una nueva finalidad o un nuevo tipo de dato), te avisaremos en la app o por correo."] },
      ]}
    />
  );
}
