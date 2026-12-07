# Builds beaconai-drive-server: the Drive REST API (TSOA + Express) that keeps file bytes on a
# local volume (BAI_DRIVE_STORAGE_PATH, /data/storage here) and metadata in Postgres.
#
# Build context is the repo root: `task drive:server:docker:build`.

# ---- Build server ----
FROM registry.access.redhat.com/ubi9/nodejs-24 AS server-build
USER root

WORKDIR /app/services/drive/server

COPY services/drive/server/package*.json ./
RUN --mount=type=cache,target=/root/.npm \
  npm ci --no-audit --no-fund

COPY services/drive/server/src/ ./src/
COPY services/drive/server/tsconfig.json services/drive/server/tsoa.json ./
RUN npm run build

# Drop dev deps so the runtime stage can COPY the pruned tree forward instead of a second npm ci.
RUN npm prune --omit=dev

# ---- Runtime ----
# The minimal image: the Drive server needs no system tools (no pandoc, chromium or LibreOffice),
# so it skips the beaconai-server-base image rag-in-a-box's server uses.
FROM registry.access.redhat.com/ubi9/nodejs-24-minimal

ARG IMAGE_VERSION="0.0.0-default"
ARG GIT_COMMIT_SHA="unknown"

ENV IMAGE_VERSION=${IMAGE_VERSION}
ENV GIT_COMMIT_SHA=${GIT_COMMIT_SHA}
ENV NODE_ENV=production

WORKDIR /app/services/drive/server

COPY services/drive/server/package*.json ./
COPY --from=server-build /app/services/drive/server/node_modules ./node_modules
COPY --from=server-build /app/services/drive/server/dist ./dist

COPY LICENSE /licenses/

# Group-0 writable so a fresh docker named volume, or OpenShift's arbitrary UID, can write the
# file store. In Kubernetes a PV mounted with fsGroup replaces this directory.
USER root
RUN mkdir -p /data/storage \
  && chgrp -R 0 /data && chmod -R g=u /data

# Reruns every build (below the per-build args), so each image ships current RHEL errata.
RUN microdnf update -y --setopt=tsflags=nodocs \
  && microdnf clean all \
  && rm -rf /var/cache/yum

# os.tmpdir() holds uploads in flight and os.homedir() must resolve without an /etc/passwd entry
# for an injected UID; /tmp is writable for any UID.
ENV HOME=/tmp
ENV BAI_DRIVE_STORAGE_PATH=/data/storage
ENV BAI_PORT=3100

VOLUME ["/data"]
EXPOSE 3100

USER 1000
ENTRYPOINT ["node", "dist/src/main.js"]
