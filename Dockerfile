# 默认基线为 Node 24 LTS；可通过 --build-arg NODE_VERSION=25-alpine 切换
# 例如: docker compose build --build-arg NODE_VERSION=25-alpine
ARG NODE_VERSION=24-alpine

FROM node:${NODE_VERSION} AS deps
WORKDIR /app
COPY package.json package-lock.json* ./
# 使用 lockfile 保证可复现；--no-audit --no-fund 减少首次构建噪声
RUN npm ci --no-audit --no-fund

FROM node:${NODE_VERSION} AS builder
WORKDIR /app
COPY --from=deps /app/node_modules ./node_modules
COPY . .
RUN npx prisma generate
RUN npm run build

FROM node:${NODE_VERSION} AS runner
WORKDIR /app
ENV NODE_ENV=production
ENV DATABASE_URL=file:./data/seesum.db
COPY --from=builder /app/public ./public
COPY --from=builder /app/.next/standalone ./
COPY --from=builder /app/.next/static ./.next/static
COPY --from=builder /app/prisma ./prisma
COPY --from=builder /app/node_modules ./node_modules
COPY --from=builder /app/package.json ./package.json
COPY --from=builder /app/scripts/mcp-stdio.mjs ./scripts/mcp-stdio.mjs
RUN mkdir -p data uploads
EXPOSE 3000
CMD ["node", "server.js"]
