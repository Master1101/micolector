#!/usr/bin/env bash
# Deja en el log de la corrida el estado, los errores y las capturas (chicas, en base64) para revisarlos sin bajar artefactos.
D="$1"
echo "=== ESTADO ==="; cat "$D/estado.txt" 2>/dev/null
echo "=== ERRORES ==="; grep -iE "error|exception|fatal|warn" "$D/errores.txt" 2>/dev/null | tail -80
for f in "$D"/*.png; do
  [ -f "$f" ] || continue
  small="/tmp/$(basename "$f" .png)-chica.jpg"
  if command -v sips >/dev/null; then sips -s format jpeg -s formatOptions 60 -Z 900 "$f" --out "$small" >/dev/null
  else convert "$f" -resize 900x900 -quality 60 "$small"; fi
  echo "=== CAPTURA $(basename "$f") ==="; base64 < "$small" | tr -d '\n'; echo; echo "=== FIN CAPTURA ==="
done
