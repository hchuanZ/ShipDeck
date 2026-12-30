FROM node:24-bookworm-slim AS build
WORKDIR /workspace
RUN npm install --global pnpm@10.33.2

COPY package.json pnpm-workspace.yaml pnpm-lock.yaml ./
COPY apps/api/package.json apps/api/package.json
COPY apps/web/package.json apps/web/package.json
RUN pnpm install --frozen-lockfile

COPY apps/api apps/api
COPY apps/web apps/web
RUN pnpm build && pnpm --filter @shipdeck/api deploy --prod /opt/shipdeck

FROM moby/buildkit:v0.34.0 AS buildkit

FROM node:24-bookworm-slim AS runtime
WORKDIR /opt/shipdeck
ENV NODE_ENV=production PORT=3000
COPY --from=build --chown=node:node /opt/shipdeck ./
COPY --from=build --chown=node:node /workspace/apps/web/dist ./public
USER node
EXPOSE 3000
CMD ["node", "dist/main.js"]

FROM runtime AS ci-runner
COPY --from=buildkit /usr/bin/buildctl /usr/local/bin/buildctl
# The Go client uses system trust to request registry tokens.
COPY --from=buildkit /etc/ssl/certs/ca-certificates.crt /etc/ssl/certs/ca-certificates.crt

FROM runtime AS app
