// Botón "Compartir imagen" de la ficha de carta: arma una imagen con la foto, el nombre, el precio, la gráfica y la
// marca (con los colores del tema elegido) y arriba "Vendo" o "Busco". Se comparte (celular), descarga o copia.
// Por ahora solo en la web: la app de celular lo tendrá cuando exista.
import { useEffect, useMemo, useRef, useState } from "react";
import { ActivityIndicator, Image, Modal, Platform, Pressable, ScrollView, Text, View } from "react-native";
import { BRAND } from "@/lib/brand";
import { locale, tr } from "@/lib/i18n";
import { canvasBlob, drawShareImage, SHARE_H, SHARE_W, type ShareData, type ShareMode } from "@/lib/share-image";
import { holoFill, sheetStyle, type Theme } from "@/theme";

type Props = { t: Theme; build: (mode: ShareMode) => Omit<ShareData, "mode" | "badge" | "footer" | "tagline" | "monthLabel">; slug: string; url: string };

export function ShareCardButton(props: Props) {
  const [open, setOpen] = useState(false);
  if (Platform.OS !== "web") return null;
  const { t } = props;
  return (
    <>
      <Pressable onPress={() => setOpen(true)} accessibilityRole="button"
        accessibilityLabel={tr("Compartir imagen para vender o buscar esta carta")}
        style={{ flexDirection: "row", alignItems: "center", gap: 6, alignSelf: "flex-start", borderWidth: 1, borderColor: t.borderStrong, borderRadius: 999, paddingHorizontal: 14, paddingVertical: 8, backgroundColor: t.accentSoft }}>
        <Text style={{ color: t.accent, fontSize: 15 }}>⇪</Text>
        <Text style={{ color: t.accent, fontWeight: "700", fontSize: 14 }}>{tr("Compartir imagen")}</Text>
      </Pressable>
      {open && <ShareDialog {...props} onClose={() => setOpen(false)} />}
    </>
  );
}

function ShareDialog({ t, build, slug, url, onClose }: Props & { onClose: () => void }) {
  const [mode, setMode] = useState<ShareMode>("sell");
  const [preview, setPreview] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const canvas = useRef<HTMLCanvasElement | null>(null);
  const month = useMemo(() => new Intl.DateTimeFormat(locale(), { month: "short" }), []);

  useEffect(() => {
    let live = true;
    setPreview(null);
    setNote(null);
    const c = canvas.current ?? (canvas.current = document.createElement("canvas"));
    const data: ShareData = {
      ...build(mode),
      mode,
      badge: (mode === "sell" ? tr("Vendo") : tr("Busco")).toUpperCase(),
      tagline: tr(BRAND.tagline),
      footer: tr("Precios de cartas en {site}", { site: url }),
      monthLabel: (d) => month.format(new Date(d)).replace(".", ""),
    };
    drawShareImage(c, t, data)
      .then(() => live && setPreview(c.toDataURL("image/png")))
      .catch(() => live && setNote(tr("No se pudo crear la imagen.")));
    return () => { live = false; };
  }, [mode, t, build, url, month]);

  const file = async () => new File([await canvasBlob(canvas.current!)], `${slug}-${mode === "sell" ? tr("vendo") : tr("busco")}.png`, { type: "image/png" });

  const nav = globalThis.navigator as Navigator | undefined;
  const canShareFiles = !!nav?.canShare && (() => {
    try { return nav.canShare({ files: [new File([""], "x.png", { type: "image/png" })] }); } catch { return false; }
  })();
  const canCopy = typeof globalThis.ClipboardItem !== "undefined" && !!nav?.clipboard?.write;

  const run = async (what: "share" | "download" | "copy") => {
    if (!preview || busy) return;
    setBusy(true);
    setNote(null);
    try {
      const f = await file();
      if (what === "share") {
        await nav!.share({ files: [f] });
      } else if (what === "copy") {
        await nav!.clipboard.write([new ClipboardItem({ "image/png": f })]);
        setNote(tr("Imagen copiada. Pégala en tu chat o publicación."));
      } else {
        const a = document.createElement("a");
        a.href = URL.createObjectURL(f);
        a.download = f.name;
        a.click();
        setTimeout(() => URL.revokeObjectURL(a.href), 4000);
      }
    } catch (e) {
      // Cancelar el menú de compartir no es un error.
      if ((e as Error)?.name !== "AbortError") setNote(tr("No se pudo. Prueba con Descargar."));
    } finally {
      setBusy(false);
    }
  };

  const modeButton = (m: ShareMode, label: string) => {
    const on = m === mode;
    return (
      <Pressable key={m} onPress={() => setMode(m)} accessibilityRole="radio" accessibilityState={{ checked: on }}
        style={{ flex: 1, alignItems: "center", paddingVertical: 10, borderRadius: 999, borderWidth: 1, borderColor: on ? t.accent : t.border, backgroundColor: on ? t.accentSelected : "transparent" }}>
        <Text style={{ color: on ? t.accent : t.text, fontWeight: "700", fontSize: 14 }}>{label}</Text>
      </Pressable>
    );
  };

  const action = (label: string, onPress: () => void, primary = false) => (
    <Pressable onPress={onPress} disabled={!preview || busy} accessibilityRole="button"
      style={{ flexGrow: 1, alignItems: "center", paddingVertical: 11, paddingHorizontal: 16, borderRadius: 999, opacity: !preview || busy ? 0.6 : 1,
        ...(primary ? holoFill() : { borderWidth: 1, borderColor: t.borderStrong }) }}>
      <Text style={{ color: primary ? t.accentText : t.text, fontWeight: "700", fontSize: 14 }}>{label}</Text>
    </Pressable>
  );

  return (
    <Modal visible transparent animationType="fade" onRequestClose={onClose}>
      <Pressable onPress={onClose} style={{ flex: 1, backgroundColor: "rgba(0,0,0,0.6)", alignItems: "center", justifyContent: "center", padding: 16 }}>
        <Pressable onPress={() => {}} accessibilityRole="none" aria-modal accessibilityLabel={tr("Compartir imagen")}
          style={{ width: "100%", maxWidth: 560, maxHeight: "94%", ...sheetStyle(t), borderRadius: 16, borderWidth: 1, borderColor: t.border }}>
          <ScrollView contentContainerStyle={{ padding: 18, gap: 12 }}>
            <View style={{ flexDirection: "row", alignItems: "center" }}>
              <Text style={{ flex: 1, color: t.text, fontFamily: t.display, fontSize: 20, fontWeight: "700" }}>{tr("Compartir imagen")}</Text>
              <Pressable onPress={onClose} accessibilityLabel={tr("Cerrar")} hitSlop={10}>
                <Text style={{ color: t.muted, fontSize: 18 }}>✕</Text>
              </Pressable>
            </View>
            <View accessibilityRole="radiogroup" style={{ flexDirection: "row", gap: 8 }}>
              {modeButton("sell", tr("Vendo"))}
              {modeButton("buy", tr("Busco"))}
            </View>
            <View style={{ width: "100%", aspectRatio: SHARE_W / SHARE_H, borderRadius: 12, overflow: "hidden", borderWidth: 1, borderColor: t.border, alignItems: "center", justifyContent: "center" }}>
              {preview
                ? <Image source={{ uri: preview }} style={{ width: "100%", height: "100%" }} resizeMode="contain" accessibilityLabel={tr("Vista previa de la imagen")} />
                : note ? <Text style={{ color: t.muted }}>{note}</Text> : <ActivityIndicator color={t.accent} />}
            </View>
            <Text style={{ color: t.muted, fontSize: 12 }}>{tr("Usa los colores de tu tema. Cambia el tema con el botón de paleta para otro estilo.")}</Text>
            <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
              {canShareFiles && action(tr("Compartir"), () => run("share"), true)}
              {action(tr("Descargar"), () => run("download"), !canShareFiles)}
              {canCopy && action(tr("Copiar imagen"), () => run("copy"))}
            </View>
            {note && preview && <Text style={{ color: t.muted, fontSize: 13 }} accessibilityRole="alert">{note}</Text>}
          </ScrollView>
        </Pressable>
      </Pressable>
    </Modal>
  );
}
