# Build multi-stage untuk dashboard Next.js.
# syntax=docker/dockerfile:1
#
# Konteks build adalah AKAR REPO. Struktur direktori di container sengaja
# dibuat sama dengan di mesin pengembangan: dashboard di /app/dashboard,
# src di /app/src, node_modules bot di /app/node_modules. Dengan begitu
# alias @bot/* (../src) dan resolusi modul bot (discord.js, zod, dll.)
# tetap bekerja tanpa penyesuaian.
#
# Dua paket di-install di tahap terpisah supaya menambah dependensi bot tidak
# membatalkan cache `npm ci` dashboard (dan sebaliknya). Stage sumber juga
# dipisah dari stage instalasi: mengubah kode bot atau dashboard hanya
# mengulang COPY, bukan `npm ci`.
#
# Catatan: dependensi bot tetap disalin penuh ke image runtime. Dashboard
# mengimpor modul bot yang pada gilirannya mengimpor discord.js dan kawan-kawan,
# jadi memangkasnya ke daftar paket tertentu hanya akan gagal saat runtime.

FROM node:24-alpine AS prisma-client
WORKDIR /app
# `npm ci` dijalankan tanpa script paket: build npm image ini (11.19.1) saja tidak
# akan menjalankan `postinstall` root, dan allow-scripts tidak bisa dipakai di
# baris perintah. `prisma generate` dipanggil eksplisit supaya tahap ini tidak
# bergantung pada perilaku script npm. Skema dan prisma.config.ts harus ada:
# generate membacanya, tapi DATABASE_URL tidak dipakai (placeholder cukup).
COPY package.json package-lock.json prisma.config.ts ./
COPY prisma ./prisma
RUN npm ci --ignore-scripts \
 && npx --no-install prisma generate

FROM node:24-alpine AS dashboard-deps
WORKDIR /app/dashboard
COPY dashboard/package.json dashboard/package-lock.json ./
RUN npm ci

FROM node:24-alpine AS build
WORKDIR /app
COPY --from=prisma-client /app/node_modules ./node_modules
COPY --from=prisma-client /app/src/generated ./src/generated
COPY --from=dashboard-deps /app/dashboard/node_modules ./dashboard/node_modules
COPY package.json ./
COPY src ./src
COPY dashboard/package.json dashboard/tsconfig.json dashboard/next.config.mjs ./dashboard/
COPY dashboard/app ./dashboard/app
COPY dashboard/components ./dashboard/components
COPY dashboard/lib ./dashboard/lib
# Next memanggil lewat `npm exec`, bukan perintah `next` polos: bila `prefix` npm
# diset (mis. HOME root disamakan dengan pengguna lain), bin npm dipasang di
# <prefix>/bin sehingga `next` tidak ada di PATH build. `npm exec` tetap menaruh
# ./dashboard/node_modules/.bin di PATH, jadi build menemukan biner tersebut
# dari node_modules lokal. Jangan ganti dengan `npm run <skrip>:<nama>`: npm
# mem-parse nama bertitik dua sebagai skrip `<skrip>` saja.
RUN cd dashboard \
 && npm exec -- next build

FROM node:24-alpine AS runtime
ENV NODE_ENV=production
WORKDIR /app
COPY --from=build --chown=node:node /app/node_modules ./node_modules
COPY --from=build --chown=node:node /app/dashboard/node_modules ./dashboard/node_modules
COPY --from=build --chown=node:node /app/dashboard/.next ./dashboard/.next
COPY --from=build --chown=node:node /app/dashboard/package.json ./dashboard/package.json
COPY --from=build --chown=node:node /app/dashboard/next.config.mjs ./dashboard/next.config.mjs
COPY --from=build --chown=node:node /app/src ./src

USER node
EXPOSE 3000
CMD ["sh", "-c", "cd /app/dashboard && exec npx next start -p \"${DASHBOARD_PORT:-3000}\""]
