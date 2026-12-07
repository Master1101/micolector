#!/bin/bash
# Va en el servidor como ~/actualizar-precios.sh (cp ~/micolector/servidor/correr.sh ~/actualizar-precios.sh).
# Baja main y corre la versión del repo de servidor/actualizar-precios.sh. Cron (crontab -e):
#   0 10 * * 1  /home/ubuntu/actualizar-precios.sh semanal
#   0 15 * * *  /home/ubuntu/actualizar-precios.sh diario
cd /home/ubuntu/micolector || exit 1
git fetch -q origin main && git reset -q --hard origin/main || echo "aviso: no se pudo bajar el código" >> "/home/ubuntu/logs/precios-$(date -u +%F).log"
exec bash servidor/actualizar-precios.sh "${1:-semanal}"
