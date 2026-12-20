# Lightweight ephemeral build container for user-generated Vite/React projects.
# Non-root UID 1000 matches `docker run --user=1000:1000` in src/workers/buildWorker.ts.
FROM node:22-alpine

ENV PNPM_HOME="/pnpm"
ENV PATH="$PNPM_HOME:$PATH"

RUN corepack enable \
  && corepack prepare pnpm@10.12.4 --activate \
  && mkdir -p /pnpm-store /workspace \
  && chown -R 1000:1000 /pnpm-store /workspace

USER 1000:1000
WORKDIR /workspace
