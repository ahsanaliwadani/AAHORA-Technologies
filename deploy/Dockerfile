# AAHORA Production Multi-Stage Dockerfile (Node 22 Alpine)
FROM node:22-alpine AS builder
WORKDIR /app
COPY package*.json ./
RUN if [ -f package-lock.json ]; then \
      npm ci --no-audit --no-fund; \
    else \
      npm install --no-audit --no-fund --legacy-peer-deps; \
    fi
COPY . .
RUN npm run build

FROM node:22-alpine AS runner
WORKDIR /app
ENV NODE_ENV=production
ENV PORT=3000
ENV DATA_DIR=/data
RUN apk add --no-cache curl tini && addgroup -S aahora && adduser -S aahora -G aahora
COPY --from=builder --chown=aahora:aahora /app/package*.json ./
COPY --from=builder --chown=aahora:aahora /app/node_modules ./node_modules
COPY --from=builder --chown=aahora:aahora /app/dist ./dist
COPY --from=builder --chown=aahora:aahora /app/server.ts ./server.ts
COPY --from=builder --chown=aahora:aahora /app/server ./server
COPY --from=builder --chown=aahora:aahora /app/src/lib/seo.ts ./src/lib/seo.ts
COPY --from=builder --chown=aahora:aahora /app/src/data/toolRegistry.ts ./src/data/toolRegistry.ts
COPY --from=builder --chown=aahora:aahora /app/src/types ./src/types
RUN mkdir -p /data && chown -R aahora:aahora /data
USER aahora
EXPOSE 3000
ENTRYPOINT ["/sbin/tini", "--"]
CMD ["node", "--experimental-strip-types", "server.ts"]
