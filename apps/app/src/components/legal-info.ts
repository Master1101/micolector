// Datos del responsable para el aviso de privacidad y los términos.
// La ley pide nombre completo y domicilio de quien opera el servicio: Ogar los llena aquí.
// Mientras estén vacíos, las páginas muestran un texto neutro y el formulario de Ayuda como contacto.
export const RESPONSABLE = {
  nombre: "", // ej. "Nombre Apellido Apellido"
  domicilio: "", // ej. "Calle 123, Colonia, Alcaldía, C.P. 00000, Ciudad de México"
  correo: "", // ej. "privacidad@tudominio.com"
};

export const responsableTexto = () =>
  RESPONSABLE.nombre
    ? `${RESPONSABLE.nombre}, persona física${RESPONSABLE.domicilio ? `, con domicilio en ${RESPONSABLE.domicilio}` : ""}, es quien opera MiColector y el responsable de tus datos personales.`
    : "La persona física que opera MiColector es el responsable de tus datos personales. Su nombre completo y domicilio se publican aquí antes de empezar a cobrar suscripciones y te los damos de inmediato si los pides desde Ayuda.";

export const contactoTexto = () =>
  RESPONSABLE.correo
    ? `escríbenos a ${RESPONSABLE.correo} o usa el formulario de Ayuda eligiendo "Mis datos (ARCO)"`
    : `usa el formulario de la página de Ayuda eligiendo "Mis datos (ARCO)"`;
