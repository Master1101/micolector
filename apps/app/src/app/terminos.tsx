import { LegalPage } from "@/components/legal-page";

// Borrador de términos de uso. Revisar con un abogado antes del lanzamiento.
export default function Terminos() {
  return (
    <LegalPage
      title="Términos de uso"
      updated="2 de diciembre de 2026"
      sections={[
        { h: "El servicio", p: ["MiColector muestra precios de mercado de cartas coleccionables y producto sellado, y te deja llevar un portafolio y alertas. Al usarlo aceptas estos términos."] },
        { h: "Precios e información", p: [
          "Los precios son referencias de mercado que se actualizan cada semana a partir de fuentes públicas y pueden tener errores o retrasos. Los rendimientos pasados no garantizan resultados futuros.",
          "Nada en MiColector es consejo financiero ni de inversión. Las decisiones de compra o venta son tuyas.",
        ] },
        { h: "Tu cuenta", p: ["Eres responsable de cuidar tu contraseña y de lo que se haga con tu cuenta. Puedes dejar de usar el servicio cuando quieras y pedir que borremos tu cuenta."] },
        { h: "Uso permitido", p: ["No uses el servicio para actividades ilegales, para intentar acceder a cuentas ajenas, ni para descargar los datos de forma automatizada o masiva."] },
        { h: "Planes de pago", p: ["Algunas funciones podrán requerir una suscripción. Su precio, forma de pago y cancelación se mostrarán antes de contratar."] },
        { h: "Marcas", p: ["Los nombres de juegos, cartas y sets pertenecen a sus dueños. MiColector no está afiliado ni patrocinado por ellos."] },
        { h: "Responsabilidad", p: ["El servicio se ofrece tal cual. Hacemos lo posible por que funcione bien, pero no garantizamos que esté libre de errores o interrupciones."] },
        { h: "Cambios", p: ["Podemos actualizar estos términos; publicaremos aquí la nueva versión con su fecha."] },
      ]}
    />
  );
}
