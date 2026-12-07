# Builds beaconai-drive-front: nginx serving the Drive Angular SPA and proxying /api to the server.
#
# The server-build stage exists only to produce server/dist/swagger.json, which the SPA's
# `npm run generate` reads to produce the typed API client. Build context is the repo root:
# `task drive:front:docker:build`.

# Override for disconnected environments where ubi9/nginx-126 isn't mirrored; the replacement
# must expose the same paths and /usr/libexec/s2i/run.
ARG NGINX_BASE_IMAGE=registry.access.redhat.com/ubi9/nginx-126

# ---- Build server (only enough to produce swagger.json) ----
FROM registry.access.redhat.com/ubi9/nodejs-24 AS server-build
USER root

WORKDIR /app/services/drive/server

COPY services/drive/server/package*.json ./
RUN --mount=type=cache,target=/root/.npm \
  npm ci --no-audit --no-fund

COPY services/drive/server/src/ ./src/
COPY services/drive/server/tsconfig.json services/drive/server/tsoa.json ./
RUN npm run generate

# ---- Build front ----
FROM registry.access.redhat.com/ubi9/nodejs-24 AS front-build
USER root

# openapi-generator-cli runs a Java jar.
RUN dnf install -y java-21-openjdk-headless && dnf clean all && rm -rf /var/cache/dnf

WORKDIR /app

COPY --from=server-build /app/services/drive/server/dist ./services/drive/server/dist

WORKDIR /app/services/drive/front

COPY services/drive/front/package*.json ./
RUN --mount=type=cache,target=/root/.npm \
  npm ci --no-audit --no-fund

COPY services/drive/front/public/ ./public/
COPY services/drive/front/src/ ./src/
COPY services/drive/front/angular.json services/drive/front/tsconfig.json services/drive/front/tsconfig.app.json services/drive/front/tsconfig.spec.json ./
COPY services/drive/front/openapitools.json ./

RUN npm run build

# ---- Runtime: nginx with the SPA baked in ----
# UBI9 nginx-126: non-root (UID 1001), listens on 8080, tolerates an arbitrary injected UID. Its
# default nginx.conf has a server block that would shadow ours, so infra/nginx/ubi9-base.conf
# replaces it.
FROM ${NGINX_BASE_IMAGE}

# Strips build-time packages and the nginx modules nothing here loads.
USER root
RUN dnf -y remove rsync gdb-gdbserver binutils vim-filesystem emacs nodejs-docs openssh git go-srpm-macros raptor2 pipewire python glibc-headers glibc-devel openssl-devel npm nodejs-nodemon \
  nginx-mod-stream nginx-mod-http-xslt-filter nginx-mod-http-perl nginx-mod-http-image-filter nginx-mod-mail \
  && dnf -y clean all \
  && rm -rf /var/cache/dnf

# Reruns every release so each image ships current errata. An nginx update restores root-only
# log and temp dirs, hence the chown.
ARG IMAGE_VERSION="0.0.0-default"
RUN dnf update -y --setopt=tsflags=nodocs \
  && dnf -y clean all \
  && rm -rf /var/cache/dnf \
  && chown -R 1001:0 /var/log/nginx /var/lib/nginx \
  && chmod -R ug+rwX /var/log/nginx /var/lib/nginx
USER 1001

COPY infra/nginx/ubi9-base.conf /etc/nginx/nginx.conf
COPY services/drive/front/nginx.conf.template /etc/nginx/templates/default.conf.template
COPY --from=front-build /app/services/drive/front/dist/drive-front/browser /usr/share/nginx/html

COPY LICENSE /licenses/

ENV NGINX_BACKEND_URL=http://drive-server:3100
ENV NGINX_CLIENT_MAX_BODY_SIZE=500m
ENV NGINX_RESOLVER=127.0.0.11

EXPOSE 8080

# Single-quoted var list so envsubst leaves nginx's own variables ($host, $uri) alone.
CMD ["/bin/sh", "-c", "envsubst '${NGINX_BACKEND_URL} ${NGINX_CLIENT_MAX_BODY_SIZE} ${NGINX_RESOLVER}' < /etc/nginx/templates/default.conf.template > /opt/app-root/etc/nginx.d/default.conf && exec /usr/libexec/s2i/run"]
