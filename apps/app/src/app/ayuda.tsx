// Ayuda: preguntas frecuentes y formulario de contacto. Los mensajes se guardan en nuestra BD
// (no hace falta un servicio de correo) y salen en el resumen de la sincronización semanal.
import { useState } from "react";
import { Platform, Pressable, ScrollView, Text, View } from "react-native";
import { Link, Stack } from "expo-router";
import { Chip } from "@/components/chip";
import { Button, Field, Notice, Section } from "@/components/form";
import { LegalLinks } from "@/components/legal-page";
import { api } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { useTheme, type Theme } from "@/theme";
import { usePageTitle } from "@/lib/page-title";
import { tr } from "@/lib/i18n";

const FAQ: { q: string; a: string }[] = [
  { q: tr("¿De dónde salen los precios?"), a: tr("El precio actual es el precio de mercado de TCGplayer (Estados Unidos), que actualizamos cada semana, el lunes en la mañana. En las cartas que lo tienen también mostramos la última venta en eBay y las 3 más recientes.") },
  { q: tr("¿Cómo se convierten los precios a tu moneda?"), a: tr("Convertimos los dólares con el tipo de cambio oficial más reciente del Banco Central Europeo (y de ExchangeRate-API para algunas monedas de Latinoamérica). No incluimos envío, impuestos ni costo de importación. Cambia la moneda con el botón de idioma y moneda de arriba.") },
  { q: tr("¿Por qué una carta no tiene precio?"), a: tr("Algunas cartas no tienen ventas recientes en TCGplayer, o son versiones japonesas que solo tienen precio de eBay. Si crees que falta un precio que sí debería estar, avísanos abajo.") },
  { q: tr("¿Qué juegos hay?"), a: tr("Pokémon, Magic, Yu-Gi-Oh!, One Piece, Dragon Ball Super, Digimon, Lorcana, Union Arena, Gundam y más, con cartas y producto sellado. También hay mercados japoneses de Pokémon, One Piece, Digimon, Fusion World, Union Arena y Gundam.") },
  { q: tr("¿Cómo agrego cartas a mi portafolio?"), a: tr("Busca la carta y tócala para agregarla, o selecciona varias a la vez. También puedes escanear una foto de la carta o pegar una lista en \"Agregar en lote\". Tus cartas se pueden repartir en varios portafolios.") },
  { q: tr("¿Cómo funcionan las alertas de precio?"), a: tr("En la página de cada carta eliges un precio objetivo y si te avisamos cuando baje o cuando suba. Revisamos las alertas cada semana con los precios nuevos y las verás marcadas en la app. El plan Gratis incluye 1 alerta y el Coleccionista 10.") },
  { q: tr("¿Puedo instalarla en mi celular?"), a: tr("Sí. En Android abre la página y toca \"Instalar\". En iPhone abre la página en Safari, toca Compartir y luego \"Agregar a inicio\".") },
  { q: tr("¿Cómo descargo o borro mis datos?"), a: tr("En tu portafolio está el botón CSV para descargar tu colección. En Mi cuenta puedes cambiar tu nombre y contraseña, o borrar tu cuenta con todo lo que guardaste.") },
  { q: tr("Olvidé mi contraseña"), a: tr("En Entrar toca \"¿Olvidaste tu contraseña?\" y escribe el correo de tu cuenta. Te llega un link para elegir una nueva (sirve una vez y vence en 24 horas). Si no llega en unos minutos, revisa spam o escríbenos abajo con el tema \"Mi cuenta\".") },
];

const TOPICS = [
  { id: "duda", label: tr("Duda") },
  { id: "error", label: tr("Algo no funciona") },
  { id: "precio", label: tr("Un precio está mal") },
  { id: "cuenta", label: tr("Mi cuenta") },
  { id: "privacidad", label: tr("Mis datos (ARCO)") },
  { id: "idea", label: tr("Idea o sugerencia") },
  { id: "otro", label: tr("Otro") },
];

export default function Ayuda() {
  usePageTitle(tr("Ayuda"));
  const t = useTheme();
  return (
    <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: 48, gap: 14, maxWidth: 760, width: "100%", alignSelf: "center" }}>
      <Stack.Screen options={{ title: tr("Ayuda") }} />
      <View style={{ gap: 4 }}>
        <Text style={{ color: t.text, fontFamily: t.display, fontSize: 26, fontWeight: "700" }}>{tr("Ayuda")}</Text>
        <Text style={{ color: t.muted, fontSize: 15 }}>{tr("Respuestas rápidas y un formulario para escribirnos.")}</Text>
      </View>
      <View style={{ backgroundColor: t.card, borderRadius: 16, borderWidth: 1, borderColor: t.border, overflow: "hidden" }}>
        {FAQ.map((f, i) => <Faq key={f.q} t={t} q={f.q} a={f.a} first={i === 0} />)}
      </View>
      <ContactForm t={t} />
      <LegalLinks />
    </ScrollView>
  );
}

function Faq({ t, q, a, first }: { t: Theme; q: string; a: string; first: boolean }) {
  const [open, setOpen] = useState(false);
  return (
    <View style={{ borderTopWidth: first ? 0 : 1, borderTopColor: t.border }}>
      <Pressable onPress={() => setOpen((v) => !v)} accessibilityRole="button" aria-expanded={open}
        style={{ flexDirection: "row", alignItems: "center", gap: 10, paddingHorizontal: 16, paddingVertical: 14 }}>
        <Text style={{ color: t.text, fontSize: 15, fontWeight: "600", flex: 1 }}>{q}</Text>
        <Text style={{ color: t.accent, fontSize: 18, fontWeight: "700" }}>{open ? "−" : "+"}</Text>
      </Pressable>
      {open && <Text style={{ color: t.muted, fontSize: 14, lineHeight: 21, paddingHorizontal: 16, paddingBottom: 14 }}>{a}</Text>}
    </View>
  );
}

function ContactForm({ t }: { t: Theme }) {
  const { user } = useAuth();
  const [email, setEmail] = useState("");
  const [topic, setTopic] = useState("duda");
  const [message, setMessage] = useState("");
  const [website, setWebsite] = useState(""); // campo trampa para bots (oculto)
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [sent, setSent] = useState(false);

  const send = async () => {
    if (!user && !email.trim()) return setMsg({ ok: false, text: tr("Escribe tu correo para poder responderte.") });
    if (message.trim().length < 10) return setMsg({ ok: false, text: tr("Cuéntanos un poco más (al menos 10 letras).") });
    setBusy(true);
    try {
      await api.support({ email: user ? undefined : email, topic, message, website });
      setSent(true);
      setMessage("");
      setMsg({ ok: true, text: tr("¡Gracias! Te respondemos a {v} lo antes posible.", { v: user?.email ?? email.trim() }) });
    } catch (e) {
      setMsg({ ok: false, text: (e as Error).message || tr("No se pudo enviar. Intenta de nuevo.") });
    } finally {
      setBusy(false);
    }
  };

  return (
    <Section t={t} title={tr("Escríbenos")} desc={tr("¿Algo no funciona, un precio no cuadra o tienes una idea? Mándanos un mensaje.")}>
      {sent ? (
        <>
          <Notice t={t} msg={msg} />
          <Button t={t} kind="secondary" label={tr("Enviar otro mensaje")} onPress={() => { setSent(false); setMsg(null); }} />
        </>
      ) : (
        <>
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
            {TOPICS.map((tp) => <Chip key={tp.id} t={t} label={tp.label} active={topic === tp.id} onPress={() => setTopic(tp.id)} />)}
          </View>
          {user ? (
            <Text style={{ color: t.muted, fontSize: 13 }}>{tr("Te respondemos a {email}.", { email: user.email })}</Text>
          ) : (
            <Field t={t} label={tr("Tu correo")} value={email} onChangeText={setEmail} placeholder={tr("tu@correo.com")}
              autoCapitalize="none" autoCorrect={false} keyboardType="email-address" autoComplete="email" inputMode="email" />
          )}
          <Field t={t} label={tr("Mensaje")} value={message} onChangeText={setMessage} multiline maxLength={4000}
            placeholder={topic === "precio" ? tr("¿Qué carta es y qué precio esperabas?") : tr("Cuéntanos qué pasó o qué necesitas")} />
          {Platform.OS === "web" && (
            <View style={{ position: "absolute", left: -10000, width: 1, height: 1, overflow: "hidden" }} aria-hidden>
              <Field t={t} label={tr("Sitio web")} value={website} onChangeText={setWebsite} tabIndex={-1} autoComplete="off" />
            </View>
          )}
          <Notice t={t} msg={msg} />
          <Button t={t} label={tr("Enviar mensaje")} onPress={send} busy={busy} />
          <Text style={{ color: t.muted, fontSize: 12 }}>
            {tr("Usamos tu correo solo para responderte. Más en el")} <Link href="/privacidad" style={{ color: t.accent, textDecorationLine: "underline" }}>{tr("Aviso de privacidad")}</Link>.
          </Text>
        </>
      )}
    </Section>
  );
}
