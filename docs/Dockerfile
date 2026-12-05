# ShopTrack 360 — GCP Cloud Run deployment
# Stage 1: Build
FROM node:22-alpine AS builder
WORKDIR /app
COPY package.json package-lock.json* yarn.lock* ./
RUN npm install --frozen-lockfile 2>/dev/null || npm install
COPY . .
RUN npm run build
RUN echo "BUILD_SHA=$(date -u +%Y%m%dT%H%M%SZ)-shoptrack360" > /app/dist/build-fingerprint.txt

# Stage 2: Production
FROM node:22-alpine AS production
WORKDIR /app
COPY package.json package-lock.json* yarn.lock* ./
RUN npm install --omit=dev --frozen-lockfile 2>/dev/null || npm install --omit=dev
COPY --from=builder /app/dist ./dist
COPY --from=builder /app/gcp-secrets ./gcp-secrets
COPY --from=builder /app/bootstrap.mjs ./bootstrap.mjs
ENV PORT=8080
ENV HOST=0.0.0.0
ENV NODE_ENV=production
EXPOSE 8080
CMD ["node", "bootstrap.mjs"]
