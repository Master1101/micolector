#!/bin/bash
# Actualización semanal de precios en el servidor Oracle (antes era sync-semanal.yml en GitHub Actions).
# Cron: lunes 10:00 UTC (4 a.m. CDMX). Registro en ~/logs/precios-<fecha>.log
set -u
cd /home/ubuntu/micolector || exit 1
mkdir -p /home/ubuntu/logs
exec >> "/home/ubuntu/logs/precios-$(date -u +%F).log" 2>&1
echo "== $(date -u) inicio"
set -a; . /home/ubuntu/db.env; set +a
export DATABASE_URL="$LOCAL_DATABASE_URL"
git fetch -q origin main && git reset -q --hard origin/main || echo "aviso: no se pudo bajar el código"
npm ci --workspace api --include-workspace-root --no-audit --no-fund || exit 1
npm run migrate -w api || exit 1
npm run sync -w api; echo "sync: $?"
npm run jp -w api; echo "jp: $?"
npm run portadas-jp -w api; echo "portadas-jp: $?"
npm run revisar-japonesas -w api; echo "revisar-japonesas: $?"
npm run resumen -w api; echo "resumen: $?"
# La API del servidor (escáner) toma el código nuevo y rearma su índice de nombres.
sudo -n systemctl restart micolector-api; echo "reinicio api: $?"
find /home/ubuntu/logs -name 'precios-*.log' -mtime +60 -delete
echo "== $(date -u) fin"
