// Ventanas del portafolio: elegir portafolio (para agregar, mover o copiar), ponerle nombre y confirmar.
import { useEffect, useState, type ReactNode } from "react";
import { Modal, Pressable, ScrollView, Text, TextInput, View } from "react-native";
import { CheckIcon } from "@/components/icons";
import { api, type PortfolioSummary } from "@/lib/api";
import { refreshPortfolios, usePortfolios } from "@/lib/portfolios";
import { useMoney } from "@/lib/currency";
import { type Theme, holoFill, sheetStyle } from "@/theme";
import { tr, trn } from "@/lib/i18n";

/** Fondo oscuro y tarjeta centrada; tocar fuera cierra. */
export function Sheet({ t, visible, onClose, children }: { t: Theme; visible: boolean; onClose: () => void; children: ReactNode }) {
  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <Pressable onPress={onClose} style={{ flex: 1, backgroundColor: "rgba(0,0,0,0.55)", alignItems: "center", justifyContent: "center", padding: 16 }}>
        <Pressable onPress={() => {}} style={{
          width: "100%", maxWidth: 400, maxHeight: "90%", ...sheetStyle(t), borderRadius: 16,
          borderWidth: 1, borderColor: t.border, padding: 20, gap: 12,
        }}>
          {children}
        </Pressable>
      </Pressable>
    </Modal>
  );
}

const title = (t: Theme) => ({ color: t.text, fontFamily: t.display, fontSize: 20, fontWeight: "700" }) as const;
const primary = { ...holoFill(), borderRadius: 10, paddingVertical: 12, paddingHorizontal: 16, alignItems: "center" } as const;
const ghost = (t: Theme) => ({ borderWidth: 1, borderColor: t.border, borderRadius: 10, paddingVertical: 12, paddingHorizontal: 16, alignItems: "center" }) as const;

/** Escribe un nombre (portafolio nuevo o renombrar). Devuelve el error del servidor en la misma ventana. */
export function NameDialog({ t, visible, onClose, heading, initial = "", action, onSubmit }: {
  t: Theme; visible: boolean; onClose: () => void; heading: string; initial?: string; action: string;
  onSubmit: (name: string) => Promise<void>;
}) {
  const [name, setName] = useState(initial);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => { if (visible) { setName(initial); setError(null); } }, [visible, initial]);
  const submit = async () => {
    if (!name.trim()) { setError(tr("Ponle un nombre.")); return; }
    setBusy(true);
    setError(null);
    try {
      await onSubmit(name.trim());
      onClose();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <Sheet t={t} visible={visible} onClose={onClose}>
      <Text style={title(t)}>{heading}</Text>
      <TextInput
        value={name} onChangeText={setName} autoFocus maxLength={40} placeholder={tr("Ej. Para vender, Japonesas, Graded…")}
        placeholderTextColor={t.muted} onSubmitEditing={submit}
        style={{ color: t.text, backgroundColor: t.bg, borderWidth: 1, borderColor: t.border, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 11, fontSize: 16 }}
      />
      {error && <Text style={{ color: t.down }}>{error}</Text>}
      <View style={{ flexDirection: "row", gap: 10 }}>
        <Pressable onPress={onClose} style={[ghost(t), { flex: 1 }]}><Text style={{ color: t.text, fontWeight: "600" }}>{tr("Cancelar")}</Text></Pressable>
        <Pressable onPress={submit} disabled={busy} style={[primary, { flex: 1 }, busy && { opacity: 0.6 }]}>
          <Text style={{ color: t.accentText, fontWeight: "700" }}>{busy ? tr("Un momento…") : action}</Text>
        </Pressable>
      </View>
    </Sheet>
  );
}

/** Pregunta antes de algo que no se puede deshacer (borrar). El botón principal va en rojo. */
export function ConfirmDialog({ t, visible, onClose, heading, message, action, onConfirm, extra }: {
  t: Theme; visible: boolean; onClose: () => void; heading: string; message: string; action: string;
  onConfirm: () => Promise<void>; extra?: ReactNode;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => { if (visible) setError(null); }, [visible]);
  const go = async () => {
    setBusy(true);
    try {
      await onConfirm();
      onClose();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <Sheet t={t} visible={visible} onClose={onClose}>
      <Text style={title(t)}>{heading}</Text>
      <Text style={{ color: t.muted, fontSize: 14 }}>{message}</Text>
      {extra}
      {error && <Text style={{ color: t.down }}>{error}</Text>}
      <View style={{ flexDirection: "row", gap: 10 }}>
        <Pressable onPress={onClose} style={[ghost(t), { flex: 1 }]}><Text style={{ color: t.text, fontWeight: "600" }}>{tr("Cancelar")}</Text></Pressable>
        <Pressable onPress={go} disabled={busy} style={[{ flex: 1, borderRadius: 10, paddingVertical: 12, alignItems: "center", backgroundColor: t.down }, busy && { opacity: 0.6 }]}>
          <Text style={{ color: "#1A0710", fontWeight: "700" }}>{busy ? tr("Un momento…") : action}</Text>
        </Pressable>
      </View>
    </Sheet>
  );
}

/** Lista de portafolios para elegir uno, con opción de crear uno nuevo ahí mismo. */
export function PortfolioPicker({ t, visible, onClose, heading, message, current, exclude, onPick }: {
  t: Theme; visible: boolean; onClose: () => void; heading: string; message?: string;
  current?: number | null; exclude?: number | null; onPick: (p: PortfolioSummary) => void;
}) {
  const money = useMoney();
  const { list } = usePortfolios();
  const [creating, setCreating] = useState(false);
  const options = (list ?? []).filter((p) => p.id !== exclude);
  return (
    <>
      <Sheet t={t} visible={visible && !creating} onClose={onClose}>
        <Text style={title(t)}>{heading}</Text>
        {message ? <Text style={{ color: t.muted, fontSize: 14 }}>{message}</Text> : null}
        <ScrollView style={{ maxHeight: 360 }} contentContainerStyle={{ gap: 8 }}>
          {options.map((p) => {
            const on = p.id === current;
            return (
              <Pressable
                key={p.id}
                onPress={() => { onPick(p); onClose(); }}
                accessibilityRole="radio"
                aria-checked={on}
                style={{
                  flexDirection: "row", alignItems: "center", gap: 12, padding: 12, borderRadius: 12, borderWidth: on ? 2 : 1,
                  borderColor: on ? t.accent : t.border, backgroundColor: on ? t.accentSoft : t.bg,
                }}
              >
                <View style={{ flex: 1, minWidth: 0 }}>
                  <Text style={{ color: t.text, fontWeight: "700", fontSize: 15 }} numberOfLines={1}>{p.name}</Text>
                  <Text style={{ color: t.muted, fontSize: 12 }}>{trn(p.cards, "{n} pieza", "{n} piezas")} · {money(p.value)}</Text>
                </View>
                {on && <CheckIcon color={t.accent} />}
              </Pressable>
            );
          })}
          {!options.length && <Text style={{ color: t.muted }}>{tr("No tienes otro portafolio todavía.")}</Text>}
        </ScrollView>
        <Pressable onPress={() => setCreating(true)} style={ghost(t)}>
          <Text style={{ color: t.accent, fontWeight: "700" }}>{tr("＋ Nuevo portafolio")}</Text>
        </Pressable>
        <Pressable onPress={onClose} style={{ alignItems: "center", paddingVertical: 4 }}>
          <Text style={{ color: t.muted }}>{tr("Cancelar")}</Text>
        </Pressable>
      </Sheet>
      <NameDialog
        t={t} visible={visible && creating} onClose={() => setCreating(false)} heading={tr("Nuevo portafolio")} action={tr("Crear")}
        onSubmit={async (name) => {
          const p = await api.createPortfolio(name);
          await refreshPortfolios();
          onPick(p);
          onClose();
        }}
      />
    </>
  );
}

/** Botón chico "en: MAIN ▾" para cambiar a qué portafolio se agrega. Solo aparece con más de un portafolio. */
export function TargetButton({ t, compact }: { t: Theme; compact?: boolean }) {
  const { list, target, setTarget } = usePortfolios();
  const [open, setOpen] = useState(false);
  if (!list || list.length < 2 || !target) return null;
  return (
    <>
      <Pressable
        onPress={() => setOpen(true)}
        accessibilityLabel={tr("Agregar a {name}. Cambiar portafolio", { name: target.name })}
        style={{ flexDirection: "row", alignItems: "center", gap: 4, borderWidth: 1, borderColor: t.border, borderRadius: 999, paddingHorizontal: 10, paddingVertical: 6, backgroundColor: t.bg, maxWidth: compact ? 150 : 240 }}
      >
        <Text style={{ color: t.muted, fontSize: 12 }}>{tr("en")}</Text>
        <Text style={{ color: t.text, fontWeight: "700", fontSize: 13, flexShrink: 1 }} numberOfLines={1}>{target.name}</Text>
        <Text style={{ color: t.muted, fontSize: 12 }}>▾</Text>
      </Pressable>
      <PortfolioPicker
        t={t} visible={open} onClose={() => setOpen(false)} heading={tr("¿A qué portafolio?")} current={target.id}
        onPick={(p) => setTarget(p.id)}
      />
    </>
  );
}
