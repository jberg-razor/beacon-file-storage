# Dev container

`devcontainer.json` builds this folder's `Dockerfile` on the Node 24 dev image, with Docker
(outside of Docker), Java (for openapi-generator), go-task, the GitHub CLI and Claude Code.

- Install a tool in the `Dockerfile` when you can, rather than as a feature: one place to keep in step.
- `--network=host` lets `localhost:5433` (Postgres) and `localhost:11434` (Ollama) reach the
  containers `task infra:start` publishes. On Docker Desktop (Windows, macOS) host networking
  does not reach the host itself; use `host.docker.internal` there.
- The `ollama` volume is shared with rag-in-a-box's dev container, so pulled models are reused.
- `LOCAL_WORKSPACE_FOLDER` is the host path of this checkout, for bind mounts in
  `docker run` commands issued from inside the container.
