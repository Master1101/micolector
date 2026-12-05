// Datos del responsable para el aviso de privacidad y los términos. Por decisión de Ogar (5 dic 2026) se publica
// la marca, no su nombre personal. El nombre sale de lib/brand.ts, así que cambia solo si cambia la marca.
import { BRAND } from "@/lib/brand";

export const RESPONSABLE = {
  nombre: BRAND.name,
  domicilio: "", // opcional: domicilio para recibir notificaciones, si algún día se publica
  correo: BRAND.email,
};

export const responsableTexto = () =>
  `${RESPONSABLE.nombre} es el responsable del tratamiento de tus datos personales${RESPONSABLE.domicilio ? ` y su domicilio para oír y recibir notificaciones es ${RESPONSABLE.domicilio}` : ""}.`;

export const contactoTexto = () =>
  RESPONSABLE.correo
    ? `escríbenos a ${RESPONSABLE.correo} o usa el formulario de Ayuda eligiendo "Mis datos (ARCO)"`
    : `usa el formulario de la página de Ayuda eligiendo "Mis datos (ARCO)"`;
