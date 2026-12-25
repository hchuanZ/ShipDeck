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

FROM node:24-bookworm-slim AS runtime
WORKDIR /opt/shipdeck
ENV NODE_ENV=production PORT=3000
COPY --from=build --chown=node:node /opt/shipdeck ./
COPY --from=build --chown=node:node /workspace/apps/web/dist ./public
USER node
EXPOSE 3000
CMD ["node", "dist/main.js"]
