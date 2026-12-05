# ShopTrack 360 — GCP Cloud Run deployment
# Node 22 required: package.json engines >= 22.22.0
# ─── Stage 1: Build ───────────────────────────────────────────────────────────
FROM node:22-alpine AS builder

WORKDIR /app

# Copy dependency manifests first for layer caching
COPY package.json package-lock.json* yarn.lock* ./

# Install all dependencies (including devDependencies needed for build)
RUN npm install --frozen-lockfile 2>/dev/null || npm install

# Copy source code
COPY . .

# Build the app (client + SSR server bundle)
RUN npm run build

# Write a non-secret build fingerprint into the static root so it is
# reachable at /build-fingerprint.txt after deploy
RUN echo "BUILD_SHA=$(date -u +%Y%m%dT%H%M%SZ)-shoptrack360" > /app/dist/client/build-fingerprint.txt && \
    cat /app/dist/client/build-fingerprint.txt

# ─── Stage 2: Production ──────────────────────────────────────────────────────
FROM node:22-alpine AS production

WORKDIR /app

# Copy dependency manifests
COPY package.json package-lock.json* yarn.lock* ./

# Install production dependencies only
RUN npm install --omit=dev --frozen-lockfile 2>/dev/null || npm install --omit=dev

# Copy built output from builder stage
COPY --from=builder /app/dist ./dist

# Copy secrets adapter (reads from process.env — no airo-secrets dir needed)
COPY --from=builder /app/gcp-secrets ./gcp-secrets

# Copy bootstrap script (creates /local/config.json from env vars before bundle loads)
COPY --from=builder /app/bootstrap.mjs ./bootstrap.mjs

# Cloud Run sets PORT env var — default to 8080
ENV PORT=8080
ENV HOST=0.0.0.0
ENV NODE_ENV=production

EXPOSE 8080

# Bootstrap writes /local/config.json from env vars, then starts the server bundle
CMD ["node", "bootstrap.mjs"]
