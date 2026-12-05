// Mi cuenta: nombre, contraseña, cerrar otras sesiones, descargar datos y borrar la cuenta (derechos ARCO).
import { useEffect, useState } from "react";
import { ActivityIndicator, ScrollView, Text, View } from "react-native";
import { Link, Stack, useRouter } from "expo-router";
import { Button, Field, Notice, Section } from "@/components/form";
import { LegalLinks } from "@/components/legal-page";
import { api } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { useTheme } from "@/theme";
import { usePageTitle } from "@/lib/page-title";
import { tr, trn } from "@/lib/i18n";

type Msg = { ok: boolean; text: string } | null;
const fail = (e: unknown) => ({ ok: false, text: (e as Error).message || tr("No se pudo guardar.") });

export default function Cuenta() {
  usePageTitle(tr("Mi cuenta"));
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
        <Stack.Screen options={{ title: tr("Mi cuenta") }} />
        <Text style={{ color: t.text, fontSize: 16 }}>{tr("Inicia sesión para ver tu cuenta.")}</Text>
        <Link href="/portafolio?modo=entrar" style={{ color: t.accent, fontWeight: "700" }}>{tr("Entrar")}</Link>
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
      setNameMsg({ ok: true, text: tr("Nombre guardado.") });
    } catch (e) { setNameMsg(fail(e)); }
  });

  const savePassword = () => run("pass", async () => {
    if (next.length < 8) return setPassMsg({ ok: false, text: tr("La nueva contraseña debe tener al menos 8 caracteres.") });
    try {
      const r = await api.changePassword(current, next);
      setCurrent(""); setNext("");
      setPassMsg({ ok: true, text: r.closed_sessions ? trn(r.closed_sessions, "Contraseña cambiada. Cerramos la sesión en {n} dispositivo más.", "Contraseña cambiada. Cerramos la sesión en {n} dispositivos más.") : tr("Contraseña cambiada.") });
    } catch (e) { setPassMsg(fail(e)); }
  });

  const closeOthers = () => run("sess", async () => {
    try {
      const r = await api.logoutOthers();
      setSessMsg({ ok: true, text: r.closed_sessions ? trn(r.closed_sessions, "Listo: cerramos {n} sesión en otros dispositivos.", "Listo: cerramos {n} sesiones en otros dispositivos.") : tr("No había otras sesiones abiertas.") });
    } catch (e) { setSessMsg(fail(e)); }
  });

  const remove = () => run("del", async () => {
    if (!delPass) return setDelMsg({ ok: false, text: tr("Escribe tu contraseña para confirmar.") });
    try {
      await api.deleteAccount(delPass);
      await forget();
      router.replace("/");
    } catch (e) { setDelMsg(fail(e)); }
  });

  return (
    <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: 48, gap: 14, maxWidth: 640, width: "100%", alignSelf: "center" }}>
      <Stack.Screen options={{ title: tr("Mi cuenta") }} />
      <View style={{ gap: 4 }}>
        <Text style={{ color: t.text, fontFamily: t.display, fontSize: 26, fontWeight: "700" }}>{tr("Mi cuenta")}</Text>
        <Text style={{ color: t.muted, fontSize: 14 }}>
          {user.email} · {user.plan === "pro" ? tr("Plan Coleccionista") : tr("Plan Gratis")}{" "}
          <Link href="/planes" style={{ color: t.accent }}>{tr("Ver planes")}</Link>
        </Text>
      </View>

      <Section t={t} title={tr("Tu nombre")} desc={tr("Así te saludamos en la app. Puedes dejarlo vacío.")}>
        <Field t={t} label={tr("Nombre")} value={name} onChangeText={setName} maxLength={80} placeholder={tr("Tu nombre")} onSubmitEditing={saveName} />
        <Notice t={t} msg={nameMsg} />
        <Button t={t} label={tr("Guardar nombre")} onPress={saveName} busy={busy === "name"} />
      </Section>

      <Section t={t} title={tr("Contraseña")} desc={tr("Al cambiarla cerramos tu sesión en los demás dispositivos.")}>
        <Field t={t} label={tr("Contraseña actual")} password value={current} onChangeText={setCurrent} autoComplete="current-password" />
        <Field t={t} label={tr("Nueva contraseña (8 o más caracteres)")} password value={next} onChangeText={setNext} autoComplete="new-password" onSubmitEditing={savePassword} />
        <Notice t={t} msg={passMsg} />
        <Button t={t} label={tr("Cambiar contraseña")} onPress={savePassword} busy={busy === "pass"} />
        <Link href="/olvide" style={{ color: t.accent, fontSize: 13 }}>{tr("¿Olvidaste tu contraseña?")}</Link>
      </Section>

      <Section t={t} title={tr("Sesiones")} desc={tr("¿Entraste en una computadora que no es tuya? Cierra la sesión en todos los demás dispositivos.")}>
        <Notice t={t} msg={sessMsg} />
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 10 }}>
          <Button t={t} kind="secondary" label={tr("Cerrar las demás sesiones")} onPress={closeOthers} busy={busy === "sess"} />
          <Button t={t} kind="secondary" label={tr("Cerrar sesión aquí")} onPress={() => { logout(); router.replace("/"); }} />
        </View>
      </Section>

      <Section t={t} title={tr("Tus datos")} desc={tr("Descarga tu colección en CSV desde tu portafolio (botón CSV). Ahí también puedes editar o quitar cartas, y tus alertas se editan en cada carta.")}>
        <Link href="/portafolio" style={{ color: t.accent, fontWeight: "700" }}>{tr("Ir a mi portafolio")}</Link>
      </Section>

      <Section t={t} danger title={tr("Borrar mi cuenta")} desc={tr("Se borran para siempre tu cuenta, tus portafolios, tus cartas y tus alertas. No se puede deshacer.")}>
        {!confirm ? (
          <Button t={t} kind="secondary" label={tr("Quiero borrar mi cuenta")} onPress={() => setConfirm(true)} />
        ) : (
          <>
            <Field t={t} label={tr("Escribe tu contraseña para confirmar")} password value={delPass} onChangeText={setDelPass} autoComplete="current-password" />
            <Notice t={t} msg={delMsg} />
            <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 10 }}>
              <Button t={t} kind="danger" label={tr("Borrar mi cuenta para siempre")} onPress={remove} busy={busy === "del"} />
              <Button t={t} kind="secondary" label={tr("Cancelar")} onPress={() => { setConfirm(false); setDelPass(""); setDelMsg(null); }} />
            </View>
          </>
        )}
      </Section>
      <LegalLinks />
    </ScrollView>
  );
}
