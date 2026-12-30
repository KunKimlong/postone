# One image for the web app, the worker, the database changes and the invitation command.
# deploy/compose.yml starts each one with its own command.

FROM node:26.15.0-slim AS base
ENV NEXT_TELEMETRY_DISABLED=1
WORKDIR /app

FROM base AS packages
RUN npm install --global pnpm@12.29.0
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./

FROM packages AS build
# next.config.ts then makes a small web app with its own server.js.
ENV NEXT_OUTPUT=standalone
RUN pnpm install --frozen-lockfile
COPY . .
RUN mkdir -p public && pnpm build && pnpm worker:build

FROM packages AS production-packages
RUN pnpm install --frozen-lockfile --prod

FROM base AS app
ENV NODE_ENV=production HOSTNAME=0.0.0.0 PORT=3000
# The worker, the database changes and the invitation command
COPY --from=production-packages /app/node_modules ./node_modules
COPY --from=build /app/package.json ./
COPY --from=build /app/dist ./dist
COPY --from=build /app/src/db/migrations ./src/db/migrations
# The web app. Next.js writes its cache in .next while it runs.
COPY --from=build --chown=node:node /app/.next/standalone ./web
COPY --from=build --chown=node:node /app/.next/static ./web/.next/static
COPY --from=build /app/public ./web/public
USER node
EXPOSE 3000
CMD ["node", "web/server.js"]
