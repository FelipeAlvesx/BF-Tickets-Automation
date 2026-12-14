#!/bin/sh
# Copia o backup mais novo do banco (e o Caddyfile) para a pasta privada "BF Tickets - Backups"
# no Drive da conta do rob?? (rclone remote "bfbackup", escopo drive.file) e apaga l?? o que tiver mais de 30 dias.
# Roda pelo cron ??s 3h20, depois do "make backup" das 3h.
set -e
cd "$(dirname "$0")/.."
DESTINO="bfbackup:BF Tickets - Backups"
ULTIMO=$(ls -t backups/*.dump | head -1)
rclone copy "$ULTIMO" "$DESTINO/banco/"
rclone copyto /etc/caddy/Caddyfile "$DESTINO/Caddyfile"
rclone delete --min-age 30d "$DESTINO/banco/"
echo "$(date '+%F %T') enviado $(basename "$ULTIMO")"
