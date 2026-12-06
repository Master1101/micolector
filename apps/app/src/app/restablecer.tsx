// Nueva contraseña desde el link de restablecer (/restablecer?token=...). Al guardarla queda la sesión abierta.
import { useState } from "react";
import { ScrollView, Text } from "react-native";
import Head from "expo-router/head";
import { Link, Stack, useLocalSearchParams, useRouter } from "expo-router";
import { Button, Field, Notice, Section } from "@/components/form";
import { useAuth } from "@/lib/auth";
import { useTheme } from "@/theme";
import { usePageTitle } from "@/lib/page-title";
import { tr } from "@/lib/i18n";

export default function Restablecer() {
  usePageTitle(tr("Nueva contraseña"));
  const t = useTheme();
  const router = useRouter();
  const { token } = useLocalSearchParams<{ token?: string }>();
  const { resetPassword } = useAuth();
  const [password, setPassword] = useState("");
  const [again, setAgain] = useState("");
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(false);

  const save = async () => {
    if (password.length < 8) return setMsg({ ok: false, text: tr("La contraseña debe tener al menos 8 caracteres.") });
    if (password !== again) return setMsg({ ok: false, text: tr("Las dos contraseñas no coinciden.") });
    setBusy(true);
    try {
      await resetPassword(String(token ?? ""), password);
      router.replace("/portafolio");
    } catch (e) {
      setMsg({ ok: false, text: (e as Error).message || tr("No se pudo cambiar la contraseña.") });
    } finally {
      setBusy(false);
    }
  };

  return (
    <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: 48, gap: 14, maxWidth: 480, width: "100%", alignSelf: "center" }}>
      <Stack.Screen options={{ title: tr("Nueva contraseña") }} />
      <Head><meta name="robots" content="noindex" /></Head>
      {!token ? (
        <Text style={{ color: t.text, fontSize: 15 }}>
          {tr("Este link no está completo.")} <Link href="/olvide" style={{ color: t.accent, textDecorationLine: "underline" }}>{tr("Pide uno nuevo")}</Link>.
        </Text>
      ) : (
        <Section t={t} title={tr("Elige tu nueva contraseña")} desc={tr("Al guardarla entrarás a tu cuenta y se cerrará la sesión en los demás dispositivos.")}>
          <Field t={t} label={tr("Nueva contraseña (8 o más caracteres)")} password value={password} onChangeText={setPassword} autoComplete="new-password" />
          <Field t={t} label={tr("Repítela")} password value={again} onChangeText={setAgain} autoComplete="new-password" onSubmitEditing={save} />
          <Notice t={t} msg={msg} />
          <Button t={t} label={tr("Guardar y entrar")} onPress={save} busy={busy} />
        </Section>
      )}
    </ScrollView>
  );
}
