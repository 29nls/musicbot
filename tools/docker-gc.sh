#!/usr/bin/env bash
# Pembersihan rutin cache npm, image dangling, dan cache build Docker lama.
#
# Batas: image TIDAK dihapus (hanya <none>:<none> dangling) dan cache build hanya
# yang lebih tua dari 1 hari. Image bertag beserta container yang berjalan aman.
#
# Dipasang lewat cron (root): lihat SETUP.md, bagian "Pembersihan rutin".

set -euo pipefail

# cron tidak mewarisi PATH shell interaktif.
export PATH="/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin"

LOG=/var/log/docker-gc.log
LOCK=/run/docker-gc.lock
KEEP_BUILD_HOURS=24

# Jangan bertabrakan dengan `docker compose build` yang sedang berjalan.
exec 9>"$LOCK"
if ! flock -n 9; then
	echo "$(date -Is) lewati: pembersihan lain masih jalan" >>"$LOG"
	exit 0
fi

# SpaceAvailable di filesystem root, dalam KiB. Lebih jujur daripada
# "Total reclaimed space" Docker: pembersihan lain (mis. cache prune prisma, atau
# docker compose build) bisa melepas ruang di tengah jalan dan prune kita sendiri
# melaporkan 0B.
df_avail_kib() {
	df -Pk / | awk 'NR == 2 { print $4 }'
}

{
	echo "=== $(date -Is) mulai ==="
	df -h / | tail -1
	before=$(df_avail_kib)
	echo "bebas_sebelum_kib=$before"

	# Cache npm user: _npx (paket ad-hoc `npx`) dan _cacache (tarball). Tidak
	# menyentuh paket yang sudah terpasang di node_modules mana pun.
	if [ -d /root/.npm ]; then
		rm -rf /root/.npm/_npx /root/.npm/_cacache /root/.npm/_logs
	fi
	if [ -d /home/flowpa/.npm ]; then
		rm -rf /home/flowpa/.npm/_npx /home/flowpa/.npm/_cacache /home/flowpa/.npm/_logs
	fi

	# Hanya image <none> yang tidak dipegang container mana pun.
	docker image prune -f

	# Cache build lebih tua dari 1 hari. Image bertag tetap utuh.
	docker builder prune -f --filter "until=${KEEP_BUILD_HOURS}h"

	df -h / | tail -1
	after=$(df_avail_kib)
	echo "bebas_sesudah_kib=$after"
	echo "bebas_delta_kib=$((after - before))"
	echo "=== $(date -Is) selesai ==="
} >>"$LOG" 2>&1
