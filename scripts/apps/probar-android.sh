#!/usr/bin/env bash
# Prueba rápida de la app Android en el emulador de GitHub: instala el APK, abre pantallas y guarda capturas + errores.
set -u
APK="$1"; OUT="$2"; PKG="mx.micolector.app"
mkdir -p "$OUT"
adb install -r "$APK"
adb logcat -c
adb shell monkey -p "$PKG" -c android.intent.category.LAUNCHER 1 >/dev/null
sleep 30
adb exec-out screencap -p > "$OUT/01-inicio.png"
i=2
for ruta in explorar buscar portafolio cuenta; do
  adb shell am start -W -a android.intent.action.VIEW -d "micolector:///$ruta" "$PKG" >/dev/null
  sleep 12
  adb exec-out screencap -p > "$OUT/0$i-$ruta.png"
  i=$((i+1))
done
adb logcat -d > "$OUT/logcat-completo.txt"
grep -E "ReactNativeJS|AndroidRuntime|FATAL|ReactNative" "$OUT/logcat-completo.txt" > "$OUT/errores.txt" || true
# Si la app se cerró sola, el proceso ya no existe.
if adb shell pidof "$PKG" >/dev/null; then echo "La app sigue abierta" | tee "$OUT/estado.txt"; else echo "LA APP SE CERRÓ" | tee "$OUT/estado.txt"; fi
