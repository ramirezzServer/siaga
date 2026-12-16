# syntax=docker/dockerfile:1.7
# Image layanan Node SIAGA (core-api). Lihat docs/adr/0032.
#
#   docker buildx build -f deploy/images/node/Dockerfile --target core-api \
#     --build-arg VERSION=$(git describe --always --dirty) -t siaga-core-api .
#
# Semua dependensi murni JavaScript (tanpa addon native), jadi build cukup
# sekali di platform mesin build dan hasilnya dipakai untuk amd64 dan arm64
# tanpa emulasi QEMU.
ARG NODE_MAJOR=22

FROM --platform=$BUILDPLATFORM node:${NODE_MAJOR}-trixie-slim AS build
ENV CI=true COREPACK_ENABLE_DOWNLOAD_PROMPT=0
WORKDIR /src
# Lapisan dependensi: hanya manifest paket, supaya cache tidak rusak tiap kode
# berubah. Versi pnpm dari packageManager di package.json.
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
RUN corepack enable && corepack install
COPY packages/api-client/package.json packages/api-client/
COPY services/core-api/package.json services/core-api/
# Paket akar ikut dipasang karena TypeScript ada di sana.
RUN --mount=type=cache,id=pnpm,target=/pnpm/store \
    pnpm install --frozen-lockfile --ignore-scripts --store-dir /pnpm/store \
      --filter siaga --filter "@siaga/core-api..."

COPY tsconfig.base.json ./
COPY packages/api-client/ packages/api-client/
COPY services/core-api/ services/core-api/
RUN pnpm --filter "@siaga/core-api..." run build
# Folder mandiri: package.json, dist, dan node_modules produksi. Addon native
# menggagalkan build, karena hasil tahap ini dipakai untuk dua arsitektur.
RUN --mount=type=cache,id=pnpm,target=/pnpm/store \
    pnpm --filter @siaga/core-api deploy --legacy --prod --ignore-scripts \
      --store-dir /pnpm/store /out \
    && rm -rf /out/src /out/test /out/tsconfig*.json /out/vitest*.ts \
    && test -f /out/dist/main.js \
    && test -z "$(find /out/node_modules -name '*.node' -print -quit)"

# distroless: node tanpa shell dan package manager; user nonroot (UID 65532).
FROM gcr.io/distroless/nodejs${NODE_MAJOR}-debian13:nonroot AS core-api
ARG VERSION=dev
ENV NODE_ENV=production SIAGA_VERSION=${VERSION}
LABEL org.opencontainers.image.source="https://github.com/ramirezzServer/siaga" \
      org.opencontainers.image.version="${VERSION}" \
      org.opencontainers.image.licenses="MIT" \
      org.opencontainers.image.title="siaga-core-api" \
      org.opencontainers.image.description="SIAGA core-api: API publik baca-saja untuk peta bahaya"
WORKDIR /app
COPY --from=build /out/ /app/
USER 65532:65532
EXPOSE 8083
# Tanpa npm/pnpm: node menjadi PID 1 dan menerima SIGTERM langsung.
ENTRYPOINT ["/nodejs/bin/node", "--enable-source-maps", "dist/main.js"]
