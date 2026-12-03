// Mi cuenta: nombre, contraseña, cerrar otras sesiones, descargar datos y borrar la cuenta (derechos ARCO).
import { useEffect, useState } from "react";
import { ActivityIndicator, ScrollView, Text, View } from "react-native";
import { Link, Stack, useRouter } from "expo-router";
import { Button, Field, Notice, Section } from "@/components/form";
import { LegalLinks } from "@/components/legal-page";
import { api } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { useTheme } from "@/theme";

type Msg = { ok: boolean; text: string } | null;
const fail = (e: unknown) => ({ ok: false, text: (e as Error).message || "No se pudo guardar." });

export default function Cuenta() {
  const t = useTheme();
  const router = useRouter();
  const { user, ready, updateUser, logout, forget } = useAuth();

  const [name, setName] = useState(user?.name ?? "");
  const [nameMsg, setNameMsg] = useState<Msg>(null);
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [passMsg, setPassMsg] = useState<Msg>(null);
  const [sessMsg, setSessMsg] = useState<Msg>(null);
  const [confirm, setConfirm] = useState(false);
  const [delPass, setDelPass] = useState("");
  const [delMsg, setDelMsg] = useState<Msg>(null);
  const [busy, setBusy] = useState<string | null>(null);

  useEffect(() => setName(user?.name ?? ""), [user?.name]);

  if (!ready) return <ActivityIndicator style={{ marginTop: 32 }} color={t.accent} />;
  if (!user) {
    return (
      <View style={{ padding: 24, alignItems: "center", gap: 10 }}>
        <Stack.Screen options={{ title: "Mi cuenta" }} />
        <Text style={{ color: t.text, fontSize: 16 }}>Inicia sesión para ver tu cuenta.</Text>
        <Link href="/portafolio?modo=entrar" style={{ color: t.accent, fontWeight: "700" }}>Entrar</Link>
      </View>
    );
  }

  const run = async (key: string, fn: () => Promise<void>) => {
    setBusy(key);
    try { await fn(); } finally { setBusy(null); }
  };

  const saveName = () => run("name", async () => {
    try {
      updateUser(await api.updateMe(name));
      setNameMsg({ ok: true, text: "Nombre guardado." });
    } catch (e) { setNameMsg(fail(e)); }
  });

  const savePassword = () => run("pass", async () => {
    if (next.length < 8) return setPassMsg({ ok: false, text: "La nueva contraseña debe tener al menos 8 caracteres." });
    try {
      const r = await api.changePassword(current, next);
      setCurrent(""); setNext("");
      setPassMsg({ ok: true, text: r.closed_sessions ? `Contraseña cambiada. Cerramos la sesión en ${r.closed_sessions} dispositivo(s) más.` : "Contraseña cambiada." });
    } catch (e) { setPassMsg(fail(e)); }
  });

  const closeOthers = () => run("sess", async () => {
    try {
      const r = await api.logoutOthers();
      setSessMsg({ ok: true, text: r.closed_sessions ? `Listo: cerramos ${r.closed_sessions} sesión(es) en otros dispositivos.` : "No había otras sesiones abiertas." });
    } catch (e) { setSessMsg(fail(e)); }
  });

  const remove = () => run("del", async () => {
    if (!delPass) return setDelMsg({ ok: false, text: "Escribe tu contraseña para confirmar." });
    try {
      await api.deleteAccount(delPass);
      await forget();
      router.replace("/");
    } catch (e) { setDelMsg(fail(e)); }
  });

  return (
    <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: 48, gap: 14, maxWidth: 640, width: "100%", alignSelf: "center" }}>
      <Stack.Screen options={{ title: "Mi cuenta" }} />
      <View style={{ gap: 4 }}>
        <Text style={{ color: t.text, fontFamily: t.display, fontSize: 26, fontWeight: "700" }}>Mi cuenta</Text>
        <Text style={{ color: t.muted, fontSize: 14 }}>
          {user.email} · Plan {user.plan === "pro" ? "Coleccionista" : "Gratis"}{" "}
          <Link href="/planes" style={{ color: t.accent }}>Ver planes</Link>
        </Text>
      </View>

      <Section t={t} title="Tu nombre" desc="Así te saludamos en la app. Puedes dejarlo vacío.">
        <Field t={t} label="Nombre" value={name} onChangeText={setName} maxLength={80} placeholder="Tu nombre" onSubmitEditing={saveName} />
        <Notice t={t} msg={nameMsg} />
        <Button t={t} label="Guardar nombre" onPress={saveName} busy={busy === "name"} />
      </Section>

      <Section t={t} title="Contraseña" desc="Al cambiarla cerramos tu sesión en los demás dispositivos.">
        <Field t={t} label="Contraseña actual" password value={current} onChangeText={setCurrent} autoComplete="current-password" />
        <Field t={t} label="Nueva contraseña (8 o más caracteres)" password value={next} onChangeText={setNext} autoComplete="new-password" onSubmitEditing={savePassword} />
        <Notice t={t} msg={passMsg} />
        <Button t={t} label="Cambiar contraseña" onPress={savePassword} busy={busy === "pass"} />
        <Text style={{ color: t.muted, fontSize: 13 }}>¿Olvidaste tu contraseña? Escríbenos desde <Link href="/ayuda" style={{ color: t.accent }}>Ayuda</Link> con el correo de tu cuenta.</Text>
      </Section>

      <Section t={t} title="Sesiones" desc="¿Entraste en una computadora que no es tuya? Cierra la sesión en todos los demás dispositivos.">
        <Notice t={t} msg={sessMsg} />
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 10 }}>
          <Button t={t} kind="secondary" label="Cerrar las demás sesiones" onPress={closeOthers} busy={busy === "sess"} />
          <Button t={t} kind="secondary" label="Cerrar sesión aquí" onPress={() => { logout(); router.replace("/"); }} />
        </View>
      </Section>

      <Section t={t} title="Tus datos" desc="Descarga tu colección en CSV desde tu portafolio (botón CSV). Ahí también puedes editar o quitar cartas, y tus alertas se editan en cada carta.">
        <Link href="/portafolio" style={{ color: t.accent, fontWeight: "700" }}>Ir a mi portafolio</Link>
      </Section>

      <Section t={t} danger title="Borrar mi cuenta" desc="Se borran para siempre tu cuenta, tus portafolios, tus cartas y tus alertas. No se puede deshacer.">
        {!confirm ? (
          <Button t={t} kind="secondary" label="Quiero borrar mi cuenta" onPress={() => setConfirm(true)} />
        ) : (
          <>
            <Field t={t} label="Escribe tu contraseña para confirmar" password value={delPass} onChangeText={setDelPass} autoComplete="current-password" />
            <Notice t={t} msg={delMsg} />
            <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 10 }}>
              <Button t={t} kind="danger" label="Borrar mi cuenta para siempre" onPress={remove} busy={busy === "del"} />
              <Button t={t} kind="secondary" label="Cancelar" onPress={() => { setConfirm(false); setDelPass(""); setDelMsg(null); }} />
            </View>
          </>
        )}
      </Section>
      <LegalLinks />
    </ScrollView>
  );
}
