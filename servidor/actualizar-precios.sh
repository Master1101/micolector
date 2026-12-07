#!/bin/bash
# Trabajos de precios del servidor Oracle. Lo llama ~/actualizar-precios.sh (copia de servidor/correr.sh), que antes baja
# el código de main: así este archivo se actualiza con cada merge y no hay que copiarlo a mano.
#   semanal  lunes 10:00 UTC (4 a.m. CDMX): TCGCSV, listas oficiales japonesas, portadas, revisión, avisos y resumen.
#   diario   15:00 UTC (9 a.m. CDMX): lo que subió la extensión (eBay/PriceCharting) pasa a Explorar y se avisan alertas.
# Registro en ~/logs/precios-<fecha>.log (60 días).
set -u
MODO="${1:-semanal}"
cd /home/ubuntu/micolector || exit 1
mkdir -p /home/ubuntu/logs
exec >> "/home/ubuntu/logs/precios-$(date -u +%F).log" 2>&1
echo "== $(date -u) inicio ($MODO)"
set -a; . /home/ubuntu/db.env; set +a
export DATABASE_URL="$LOCAL_DATABASE_URL"
npm ci --workspace api --include-workspace-root --no-audit --no-fund --silent || exit 1
npm run migrate -w api || exit 1
case "$MODO" in
  semanal)
    npm run sync -w api; echo "sync: $?"
    npm run jp -w api; echo "jp: $?"
    npm run portadas-jp -w api; echo "portadas-jp: $?"
    # diario = revisar japonesas + Explorar + avisos (el sync ya rearmó Explorar, pero la revisión puede quitar precios).
    npm run diario -w api; echo "diario: $?"
    npm run resumen -w api; echo "resumen: $?"
    ;;
  diario)
    npm run diario -w api; echo "diario: $?"
    ;;
  *) echo "modo desconocido: $MODO"; exit 1 ;;
esac
# La API del servidor (escáner) toma el código nuevo y rearma su índice de nombres.
sudo -n systemctl restart micolector-api; echo "reinicio api: $?"
find /home/ubuntu/logs -name 'precios-*.log' -mtime +60 -delete
echo "== $(date -u) fin ($MODO)"
