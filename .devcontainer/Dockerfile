FROM mcr.microsoft.com/devcontainers/javascript-node:24

# Setup aliases. Strip CR after the copy: on a Windows host the build context is the checked-out
# worktree, so this file can arrive with CRLF endings, and sourcing it from .bashrc would break.
COPY .bash_aliases /home/node/.bash_aliases
RUN sed -i 's/\r$//' /home/node/.bash_aliases

# poppler-utils (pdftotext) to check what the server's PDF text extraction should find;
# postgresql-client (psql) to inspect the Drive database on :5433.
RUN apt update && apt install -y poppler-utils postgresql-client yamllint \
  && rm -rf /var/lib/apt/lists/*

# yq (mikefarah/yq): apt's yq is a different Python tool.
ARG YQ_VERSION=4.53.2
RUN ARCH=$(dpkg --print-architecture) && \
    curl -sSL -o /usr/local/bin/yq "https://github.com/mikefarah/yq/releases/download/v${YQ_VERSION}/yq_linux_${ARCH}" && \
    chmod +x /usr/local/bin/yq

USER node
