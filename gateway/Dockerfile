# Stage 1: Build TypeScript (build context is repo root so ../../web/shared/authMessages.js resolves)
FROM node:22-bookworm-slim AS builder
WORKDIR /workspace/gateway

COPY gateway/package.json gateway/package-lock.json* ./
RUN npm ci --no-audit --no-fund

COPY web/shared /workspace/web/shared
COPY gateway/tsconfig.json ./
COPY gateway/src ./src
RUN npm run build && npm prune --omit=dev

# Stage 2: Minimal runtime image (non-root)
FROM node:22-bookworm-slim
WORKDIR /workspace/gateway

COPY --from=builder /workspace/web/shared /workspace/web/shared
COPY --from=builder /workspace/gateway/package.json ./
COPY --from=builder /workspace/gateway/node_modules ./node_modules
COPY --from=builder /workspace/gateway/dist ./dist

RUN mkdir -p /tmp/wallet && chown -R node:node /workspace /tmp/wallet
USER node

ENV NODE_ENV=production
ENV PQC_WALLET_DIR=/tmp/wallet

CMD ["node", "dist/index.js"]
