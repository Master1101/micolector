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

const FAQ: { q: string; a: string }[] = [
  { q: "¿De dónde salen los precios?", a: "El precio actual es el precio de mercado de TCGplayer (Estados Unidos), que actualizamos cada semana, el lunes en la mañana. En las cartas que lo tienen también mostramos la última venta en eBay y las 3 más recientes." },
  { q: "¿Cómo se calculan los pesos?", a: "Convertimos los dólares con el tipo de cambio oficial más reciente del Banco Central Europeo. No incluimos envío, impuestos ni costo de importación. Puedes cambiar entre pesos y dólares con el botón MXN/USD." },
  { q: "¿Por qué una carta no tiene precio?", a: "Algunas cartas no tienen ventas recientes en TCGplayer, o son versiones japonesas que solo tienen precio de eBay. Si crees que falta un precio que sí debería estar, avísanos abajo." },
  { q: "¿Qué juegos hay?", a: "Pokémon, Magic, Yu-Gi-Oh!, One Piece, Dragon Ball Super, Digimon, Lorcana, Union Arena, Gundam y más, con cartas y producto sellado. También hay mercados japoneses de Pokémon, One Piece, Digimon, Fusion World, Union Arena y Gundam." },
  { q: "¿Cómo agrego cartas a mi portafolio?", a: "Busca la carta y tócala para agregarla, o selecciona varias a la vez. También puedes escanear una foto de la carta o pegar una lista en \"Agregar en lote\". Tus cartas se pueden repartir en varios portafolios." },
  { q: "¿Cómo funcionan las alertas de precio?", a: "En la página de cada carta eliges un precio objetivo y si te avisamos cuando baje o cuando suba. Revisamos las alertas cada semana con los precios nuevos y las verás marcadas en la app. El plan Gratis incluye 1 alerta y el Coleccionista 10." },
  { q: "¿Puedo instalarla en mi celular?", a: "Sí. En Android abre la página y toca \"Instalar\". En iPhone abre la página en Safari, toca Compartir y luego \"Agregar a inicio\"." },
  { q: "¿Cómo descargo o borro mis datos?", a: "En tu portafolio está el botón CSV para descargar tu colección. En Mi cuenta puedes cambiar tu nombre y contraseña, o borrar tu cuenta con todo lo que guardaste." },
  { q: "Olvidé mi contraseña", a: "En Entrar toca \"¿Olvidaste tu contraseña?\" y escribe el correo de tu cuenta. Te llega un link para elegir una nueva (sirve una vez y vence en 24 horas). Si no llega en unos minutos, revisa spam o escríbenos abajo con el tema \"Mi cuenta\"." },
];

const TOPICS = [
  { id: "duda", label: "Duda" },
  { id: "error", label: "Algo no funciona" },
  { id: "precio", label: "Un precio está mal" },
  { id: "cuenta", label: "Mi cuenta" },
  { id: "privacidad", label: "Mis datos (ARCO)" },
  { id: "idea", label: "Idea o sugerencia" },
  { id: "otro", label: "Otro" },
];

export default function Ayuda() {
  usePageTitle("Ayuda");
  const t = useTheme();
  return (
    <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: 48, gap: 14, maxWidth: 760, width: "100%", alignSelf: "center" }}>
      <Stack.Screen options={{ title: "Ayuda" }} />
      <View style={{ gap: 4 }}>
        <Text style={{ color: t.text, fontFamily: t.display, fontSize: 26, fontWeight: "700" }}>Ayuda</Text>
        <Text style={{ color: t.muted, fontSize: 15 }}>Respuestas rápidas y un formulario para escribirnos.</Text>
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
    if (!user && !email.trim()) return setMsg({ ok: false, text: "Escribe tu correo para poder responderte." });
    if (message.trim().length < 10) return setMsg({ ok: false, text: "Cuéntanos un poco más (al menos 10 letras)." });
    setBusy(true);
    try {
      await api.support({ email: user ? undefined : email, topic, message, website });
      setSent(true);
      setMessage("");
      setMsg({ ok: true, text: `¡Gracias! Te respondemos a ${user?.email ?? email.trim()} lo antes posible.` });
    } catch (e) {
      setMsg({ ok: false, text: (e as Error).message || "No se pudo enviar. Intenta de nuevo." });
    } finally {
      setBusy(false);
    }
  };

  return (
    <Section t={t} title="Escríbenos" desc="¿Algo no funciona, un precio no cuadra o tienes una idea? Mándanos un mensaje.">
      {sent ? (
        <>
          <Notice t={t} msg={msg} />
          <Button t={t} kind="secondary" label="Enviar otro mensaje" onPress={() => { setSent(false); setMsg(null); }} />
        </>
      ) : (
        <>
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
            {TOPICS.map((tp) => <Chip key={tp.id} t={t} label={tp.label} active={topic === tp.id} onPress={() => setTopic(tp.id)} />)}
          </View>
          {user ? (
            <Text style={{ color: t.muted, fontSize: 13 }}>Te respondemos a {user.email}.</Text>
          ) : (
            <Field t={t} label="Tu correo" value={email} onChangeText={setEmail} placeholder="tu@correo.com"
              autoCapitalize="none" autoCorrect={false} keyboardType="email-address" autoComplete="email" inputMode="email" />
          )}
          <Field t={t} label="Mensaje" value={message} onChangeText={setMessage} multiline maxLength={4000}
            placeholder={topic === "precio" ? "¿Qué carta es y qué precio esperabas?" : "Cuéntanos qué pasó o qué necesitas"} />
          {Platform.OS === "web" && (
            <View style={{ position: "absolute", left: -10000, width: 1, height: 1, overflow: "hidden" }} aria-hidden>
              <Field t={t} label="Sitio web" value={website} onChangeText={setWebsite} tabIndex={-1} autoComplete="off" />
            </View>
          )}
          <Notice t={t} msg={msg} />
          <Button t={t} label="Enviar mensaje" onPress={send} busy={busy} />
          <Text style={{ color: t.muted, fontSize: 12 }}>
            Usamos tu correo solo para responderte. Más en el <Link href="/privacidad" style={{ color: t.accent, textDecorationLine: "underline" }}>Aviso de privacidad</Link>.
          </Text>
        </>
      )}
    </Section>
  );
}
