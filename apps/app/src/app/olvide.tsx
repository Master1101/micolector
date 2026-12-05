// "Olvidé mi contraseña": pide el link por correo (/olvide?email=...). La API responde igual exista o no la cuenta.
import { useState } from "react";
import { ScrollView, Text } from "react-native";
import Head from "expo-router/head";
import { Link, Stack, useLocalSearchParams } from "expo-router";
import { Button, Field, Notice, Section } from "@/components/form";
import { api } from "@/lib/api";
import { useTheme } from "@/theme";
import { usePageTitle } from "@/lib/page-title";
import { tr } from "@/lib/i18n";

export default function Olvide() {
  usePageTitle(tr("Olvidé mi contraseña"));
  const t = useTheme();
  const params = useLocalSearchParams<{ email?: string }>();
  const [email, setEmail] = useState(typeof params.email === "string" ? params.email : "");
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(false);

  const send = async () => {
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) return setMsg({ ok: false, text: tr("Escribe un correo válido.") });
    setBusy(true);
    try {
      await api.forgotPassword(email.trim());
      setMsg({ ok: true, text: tr("Si {v} tiene cuenta, en unos minutos te llega un correo con el link. Revisa también spam.", { v: email.trim() }) });
    } catch (e) {
      setMsg({ ok: false, text: (e as Error).message || tr("No se pudo mandar el correo.") });
    } finally {
      setBusy(false);
    }
  };

  return (
    <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: 48, gap: 14, maxWidth: 480, width: "100%", alignSelf: "center" }}>
      <Stack.Screen options={{ title: tr("Olvidé mi contraseña") }} />
      <Head><meta name="robots" content="noindex" /></Head>
      <Section t={t} title={tr("¿Olvidaste tu contraseña?")} desc={tr("Escribe el correo de tu cuenta y te mandamos un link para elegir una nueva. Sirve una vez y vence en 24 horas.")}>
        <Field
          t={t} label={tr("Correo")} value={email} onChangeText={setEmail} onSubmitEditing={send}
          autoCapitalize="none" autoCorrect={false} keyboardType="email-address" autoComplete="email" inputMode="email"
        />
        <Notice t={t} msg={msg} />
        <Button t={t} label={tr("Mandar link")} onPress={send} busy={busy} />
      </Section>
      <Text style={{ color: t.muted, fontSize: 13, textAlign: "center" }}>
        {tr("¿No llega? Escríbenos desde")} <Link href="/ayuda" style={{ color: t.accent, textDecorationLine: "underline" }}>{tr("Ayuda")}</Link>.
      </Text>
    </ScrollView>
  );
}
