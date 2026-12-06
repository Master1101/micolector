// Datos del responsable para el aviso de privacidad y los términos. Por decisión de Ogar (5 dic 2026) se publica
// la marca, no su nombre personal. El nombre sale de lib/brand.ts, así que cambia solo si cambia la marca.
import { BRAND } from "@/lib/brand";
import { tr } from "@/lib/i18n";

export const RESPONSABLE = {
  nombre: BRAND.name,
  domicilio: "", // opcional: domicilio para recibir notificaciones, si algún día se publica
  correo: BRAND.email,
};

export const responsableTexto = () =>
  tr("{nombre} es el responsable del tratamiento de tus datos personales{v}.", { nombre: RESPONSABLE.nombre, v: RESPONSABLE.domicilio ? tr(" y su domicilio para oír y recibir notificaciones es {domicilio}", { domicilio: RESPONSABLE.domicilio }) : "" });

/** Cómo contactarnos. `topic` = el tema que hay que elegir en Ayuda (por defecto "Mis datos (ARCO)"). */
export const contactoTexto = (topic = `"${tr("Mis datos (ARCO)")}"`) =>
  RESPONSABLE.correo
    ? tr("escríbenos a {correo} o usa el formulario de Ayuda eligiendo {topic}", { correo: RESPONSABLE.correo, topic })
    : tr("usa el formulario de la página de Ayuda eligiendo {topic}", { topic });
