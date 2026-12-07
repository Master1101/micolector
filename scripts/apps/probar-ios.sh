#!/usr/bin/env bash
# Prueba rápida de la app iOS en el simulador de la Mac de GitHub: instala, abre pantallas y guarda capturas + errores.
set -u
APP="$1"; OUT="$2"; BUNDLE="mx.micolector.app"
mkdir -p "$OUT"
DEV=$(xcrun simctl list devices available | grep -E "iPhone [0-9]+ \(" | grep -v Plus | tail -1 | sed -E 's/.*\(([0-9A-F-]{36})\).*/\1/')
echo "Simulador: $DEV"
xcrun simctl boot "$DEV"; xcrun simctl bootstatus "$DEV" -b
xcrun simctl install "$DEV" "$APP"
xcrun simctl launch "$DEV" "$BUNDLE"
sleep 30
xcrun simctl io "$DEV" screenshot "$OUT/01-inicio.png"
i=2
for ruta in explorar buscar portafolio cuenta; do
  xcrun simctl openurl "$DEV" "micolector:///$ruta"
  sleep 12
  xcrun simctl io "$DEV" screenshot "$OUT/0$i-$ruta.png"
  i=$((i+1))
done
xcrun simctl spawn "$DEV" log show --last 5m --style compact --predicate 'subsystem == "com.facebook.react.log" OR eventMessage CONTAINS[c] "error"' > "$OUT/errores.txt" 2>&1 || true
if xcrun simctl spawn "$DEV" launchctl list | grep -q "$BUNDLE"; then echo "La app sigue abierta" | tee "$OUT/estado.txt"; else echo "LA APP SE CERRÓ" | tee "$OUT/estado.txt"; fi
