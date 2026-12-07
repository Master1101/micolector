import { LegalPage } from "@/components/legal-page";
import { contactoTexto, responsableTexto } from "@/components/legal-info";
import { usePageTitle } from "@/lib/page-title";
import { BRAND } from "@/lib/brand";
import { tr } from "@/lib/i18n";

// Aviso de privacidad integral conforme a la Ley Federal de Protección de Datos Personales en Posesión de los
// Particulares publicada en el DOF el 20 de marzo de 2025. Preparado sin abogado: ver docs/legal.md con los puntos a confirmar.
export default function Privacidad() {
  usePageTitle(tr("Aviso de privacidad"));
  return (
    <LegalPage
      title={tr("Aviso de privacidad")}
      updated={tr("7 de diciembre de 2026")}
      sections={[
        { h: tr("Quién es el responsable"), p: [
          tr("{name} es un servicio para consultar precios de cartas coleccionables y llevar el valor de tu colección. {v}", { name: BRAND.name, v: responsableTexto() }),
          tr("Para cualquier tema de privacidad, {v}.", { v: contactoTexto() }),
        ] },
        { h: tr("Datos que recabamos"), p: [
          tr("Si creas una cuenta: tu correo electrónico, el nombre que elijas (opcional) y tu contraseña, que guardamos solo cifrada de forma irreversible (nadie puede verla)."),
          tr("Lo que guardas en la app: tus portafolios, las cartas y productos que tienen, sus cantidades y tus alertas de precio."),
          tr("Si contratas un plan de pago: tu plan, sus fechas y el estado de tus pagos. Los datos de tu tarjeta, OXXO o SPEI los recibe directamente el proveedor de pagos (o Apple o Google si pagas en su tienda); nosotros no los vemos ni los guardamos."),
          tr("Si nos escribes desde Ayuda: tu correo, el tema y tu mensaje."),
          tr("Datos técnicos: un identificador de sesión en tu dispositivo y los registros que guardan automáticamente nuestros proveedores de alojamiento (como dirección IP, navegador y hora de la solicitud) por seguridad y para corregir errores."),
          tr("No recabamos datos personales sensibles ni datos financieros o patrimoniales tuyos. El valor de tu colección se calcula con precios públicos de mercado."),
        ] },
        { h: tr("Para qué los usamos"), p: [
          tr("Finalidades necesarias para darte el servicio: crear y administrar tu cuenta; guardar tus portafolios y calcular su valor; avisarte en la app o por correo cuando se cumpla una alerta; mandarte correos de servicio (recuperar tu contraseña, avisos de tu suscripción, como el aviso antes de cada renovación); cobrar y administrar tu plan; responder tus mensajes y solicitudes; mantener el servicio seguro y cumplir obligaciones legales y fiscales."),
          tr("No tenemos finalidades secundarias: no usamos tus datos para publicidad, mercadotecnia ni perfiles, y no los vendemos ni rentamos. Si algún día quisiéramos hacerlo, te pediríamos permiso antes y podrías negarte sin perder el servicio."),
        ] },
        { h: tr("Con quién los compartimos"), p: [
          tr("Usamos proveedores que tratan tus datos solo por cuenta nuestra y bajo nuestras instrucciones (encargados): alojamiento del sitio y la app (Vercel), base de datos (Neon), respaldos y tareas automáticas (GitHub), envío de correos (Resend) y, cuando se active el cobro, el proveedor de pagos, Apple App Store o Google Play. Algunos tienen sus servidores fuera de México, principalmente en Estados Unidos, así que tus datos pueden guardarse allá con medidas de seguridad equivalentes."),
          tr("Fuera de eso no transferimos tus datos a terceros, salvo que lo exija una autoridad competente o lo permita la ley sin tu consentimiento (por ejemplo, para cumplir un contrato contigo)."),
        ] },
        { h: tr("Cuánto tiempo los guardamos"), p: [
          tr("Mientras tengas tu cuenta. Si la borras, se eliminan de inmediato tu cuenta, portafolios y alertas; las copias de respaldo se borran solas en un máximo de 90 días."),
          tr("Los mensajes de Ayuda se guardan hasta un año después de resolverlos. Los datos de pagos y facturas, el tiempo que exigen las leyes fiscales (normalmente 5 años)."),
        ] },
        { h: tr("Tus derechos (ARCO) y cómo retirar tu consentimiento"), p: [
          tr("Puedes acceder a tus datos, rectificarlos, cancelarlos u oponerte a su uso, y revocar tu consentimiento. Muchas cosas las puedes hacer tú mismo: editar o borrar tus cartas y alertas, descargar tu colección en CSV y, en Mi cuenta, cambiar tus datos o borrar tu cuenta con todo lo que guardaste."),
          tr("Para lo demás, {v}. Dinos tu nombre, el correo de tu cuenta (para comprobar que eres tú), qué derecho quieres ejercer y sobre qué datos. Si es una corrección, dinos el dato correcto. Te respondemos en un máximo de 20 días hábiles y, si procede, lo hacemos efectivo dentro de los 15 días hábiles siguientes. Es gratis.", { v: contactoTexto() }),
          tr("Si te niegas a que tratemos datos necesarios para el servicio (como tu correo), no podremos mantener tu cuenta, pero puedes seguir consultando precios sin cuenta."),
          tr("Para que dejemos de mandarte correos de alertas, borra la alerta o pídelo desde Ayuda. Los correos indispensables del servicio (como recuperar tu contraseña o el aviso antes de una renovación) siguen llegando mientras tengas cuenta."),
          tr("Si crees que no atendimos bien tu solicitud, puedes acudir a la autoridad de protección de datos personales (actualmente la Secretaría Anticorrupción y Buen Gobierno)."),
        ] },
        { h: tr("Escaneo de cartas"), p: [tr("Cuando escaneas una carta, la foto se lee en tu propio dispositivo para sacar el nombre y el número. No subimos ni guardamos la foto.")] },
        { h: tr("Cookies y almacenamiento local"), p: [tr("Usamos el almacenamiento de tu navegador o teléfono solo para mantener tu sesión y tus preferencias (por ejemplo, la vista, los filtros, el idioma, la moneda y una marca de que ya habías venido). No usamos cookies de publicidad ni de rastreo. Si borras ese almacenamiento, solo se cierra tu sesión.")] },
        { h: tr("Estadísticas de uso"), p: [tr("Contamos cuántas veces se abre cada tipo de página (por ejemplo, \"ficha de carta\" o \"Explorar\"), de qué sitio llegaste (solo el dominio, como google.com), tu país aproximado, si es celular o computadora y si es tu primera visita, para saber qué mejorar. Es anónimo: no guardamos tu IP, tu cuenta ni cookies; para no contar dos veces a la misma persona en un día usamos una huella que cambia cada día y no se puede ligar a ti. Estos datos se borran a los 90 días y no usamos servicios de analítica de terceros.")] },
        { h: tr("Menores de edad"), p: [tr("{name} es para mayores de 18 años. Si eres menor, usa el servicio con permiso y supervisión de tu madre, padre o tutor, quien crea la cuenta y contrata cualquier plan. Si sabemos que una cuenta es de un menor sin ese permiso, la borramos.", { name: BRAND.name })] },
        { h: tr("Seguridad"), p: [tr("Protegemos tus datos con conexiones cifradas, contraseñas guardadas con cifrado irreversible, sesiones que caducan y acceso restringido a la base de datos. Si ocurriera una vulneración que afecte tus derechos, te avisaremos sin demora.")] },
        { h: tr("Cambios a este aviso"), p: [tr("Si cambiamos este aviso lo publicaremos aquí con su nueva fecha y, si el cambio es importante (por ejemplo, una nueva finalidad o un nuevo tipo de dato), te avisaremos en la app o por correo.")] },
      ]}
    />
  );
}
