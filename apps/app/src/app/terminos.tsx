import { LegalPage } from "@/components/legal-page";
import { contactoTexto, RESPONSABLE } from "@/components/legal-info";
import { usePageTitle } from "@/lib/page-title";

// Términos de uso conforme a la Ley Federal de Protección al Consumidor (incluida la reforma al art. 76 Bis
// del 12 de diciembre de 2025 sobre cobros recurrentes y cancelación). Preparado sin abogado: ver docs/legal.md.
const quien = RESPONSABLE.nombre ? `${RESPONSABLE.nombre}, persona física que opera MiColector` : "la persona física que opera MiColector";

export default function Terminos() {
  usePageTitle("Términos de uso");
  return (
    <LegalPage
      title="Términos de uso"
      updated="3 de diciembre de 2026"
      sections={[
        { h: "El servicio", p: [
          `MiColector es un servicio de ${quien} ("nosotros") que muestra precios de mercado de cartas coleccionables y producto sellado, y te deja llevar portafolios y alertas de precio. Al usarlo aceptas estos términos y nuestro Aviso de privacidad. Si no estás de acuerdo, no uses el servicio.`,
          "Para crear una cuenta o contratar un plan debes ser mayor de 18 años. Si eres menor, tu madre, padre o tutor crea la cuenta, contrata y es responsable de su uso.",
        ] },
        { h: "Precios e información", p: [
          "Los precios son referencias de mercado, no ofertas de venta. Vienen de fuentes públicas como TCGplayer (vía TCGCSV) y ventas terminadas de eBay, se actualizan cada semana y se convierten a pesos con un tipo de cambio de referencia, sin costos de envío ni de importación. Pueden tener errores, faltantes o retrasos.",
          "MiColector no compra ni vende cartas y no interviene en ninguna compra que hagas con terceros. Nada en MiColector es consejo financiero ni de inversión, y los precios pasados no garantizan precios futuros. Las decisiones de compra o venta son tuyas.",
        ] },
        { h: "Tu cuenta", p: [
          "Da un correo real y cuida tu contraseña: eres responsable de lo que se haga con tu cuenta. Si crees que alguien entró a ella, cambia tu contraseña y avísanos desde Ayuda.",
          "Puedes borrar tu cuenta cuando quieras desde Mi cuenta. Si tienes un plan de pago, primero se cancela su renovación.",
        ] },
        { h: "Uso permitido", p: ["No uses el servicio para actividades ilegales, para intentar entrar a cuentas ajenas o a nuestros sistemas, para sobrecargarlo, ni para copiar o descargar los datos de forma automatizada o masiva (por ejemplo con bots o scrapers) o revenderlos. Si incumples estas reglas podemos suspender o cerrar tu cuenta; si tenías un plan de pago te avisaremos y, si la falta no fue tuya, te devolveremos la parte no usada."] },
        { h: "Plan gratis y planes de pago", p: [
          "Puedes usar MiColector gratis con algunos límites. El plan Coleccionista cuesta $99 MXN al mes o $990 MXN al año, IVA incluido. Antes de pagar verás el precio total, qué incluye, cada cuánto se cobra y la fecha del cobro.",
          "Cobro automático: si pagas con tarjeta, tu plan se renueva y se cobra solo cada mes o cada año, según elijas, solo si lo aceptas expresamente al contratar. Te avisaremos por correo al menos 5 días naturales antes de cada renovación, con el monto y la fecha, para que puedas cancelar sin penalización. Si pagas con OXXO o SPEI no hay cobro automático: pagas cada periodo y, si no pagas, tu cuenta regresa al plan gratis.",
          "Cancelación: puedes cancelar en cualquier momento, de inmediato y sin penalización, desde Mi cuenta (o desde Ayuda). Al cancelar ya no se te cobra de nuevo y conservas el plan hasta el final del periodo que ya pagaste. No hay permanencia mínima.",
          "Reembolsos: como el plan da acceso inmediato, no devolvemos periodos ya iniciados, salvo que haya un cobro que no autorizaste, un cobro duplicado, una falla nuestra que te impida usar el plan, o cuando la ley lo indique. Pídelo desde Ayuda y lo resolvemos en un máximo de 10 días hábiles.",
          "Cambios de precio: si cambiamos el precio te avisaremos al menos 30 días antes y aplicará desde tu siguiente renovación; puedes cancelar antes sin costo.",
          "Si contratas desde la App Store o Google Play, el cobro, la renovación, la cancelación y los reembolsos los maneja Apple o Google con sus propias reglas, desde la configuración de suscripciones de tu teléfono.",
        ] },
        { h: "Contenido y marcas", p: [
          "Los nombres de juegos, cartas, sets e imágenes de cartas pertenecen a sus dueños (por ejemplo, The Pokémon Company, Bandai, Konami o Wizards of the Coast) y se muestran solo para identificar cada producto. MiColector no está afiliado ni patrocinado por ellos, ni por TCGplayer o eBay.",
          "El diseño, el código y las recopilaciones de MiColector son nuestros. Lo que tú guardas (tus portafolios) es tuyo y puedes descargarlo en CSV.",
        ] },
        { h: "Disponibilidad y responsabilidad", p: [
          "Hacemos lo posible por que el servicio funcione bien, pero puede tener errores o interrupciones, por ejemplo por mantenimiento o por fallas de nuestros proveedores. Si una falla nuestra te impide usar un plan de pago por un tiempo relevante, te compensaremos con tiempo extra o la devolución proporcional.",
          "En lo que permita la ley, no respondemos por pérdidas derivadas de decisiones de compra o venta tomadas con base en los precios mostrados. Nada de estos términos limita los derechos que te da la Ley Federal de Protección al Consumidor.",
        ] },
        { h: "Cambios a estos términos", p: ["Podemos actualizar estos términos; publicaremos aquí la nueva versión con su fecha y, si el cambio te afecta de forma importante (por ejemplo, en precios o cobros), te avisaremos antes por correo o en la app. Si no estás de acuerdo, puedes cancelar y borrar tu cuenta."] },
        { h: "Contacto, quejas y ley aplicable", p: [
          `Para dudas, quejas o aclaraciones, ${contactoTexto().replace('"Mis datos (ARCO)"', "el tema que corresponda")}. Respondemos en un máximo de 10 días hábiles.`,
          "Estos términos se rigen por las leyes federales de México. Como consumidor, puedes acudir en cualquier momento a la Procuraduría Federal del Consumidor (Profeco, profeco.gob.mx, Teléfono del Consumidor 55 5568 8722 u 800 468 8722). Para cualquier controversia nos sometemos a los tribunales competentes de la Ciudad de México, sin que esto te impida acudir a Profeco o a los tribunales de tu domicilio.",
        ] },
      ]}
    />
  );
}
