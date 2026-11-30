# Fairytale Maker: one container serving the website and the API on the same address.
# Build:  docker build -t fairytale-maker .
# Run:    docker run -p 8787:8787 -e GEMINI_API_KEY=... fairytale-maker

# 1. Website (Expo web export)
FROM node:22-slim AS web
WORKDIR /app
COPY app/package.json app/package-lock.json ./
RUN npm ci
COPY app/ ./
# Empty = the website calls the API on its own address.
ARG EXPO_PUBLIC_API_URL=
ENV EXPO_OFFLINE=1
RUN npx expo export -p web --output-dir /web

# 2. Server (TypeScript -> JavaScript)
FROM node:22-slim AS server
WORKDIR /server
COPY server/package.json server/package-lock.json ./
RUN npm ci
COPY server/tsconfig.json ./
COPY server/src ./src
RUN npm run build && npm prune --omit=dev

# 3. Runtime
FROM node:22-slim
ENV NODE_ENV=production PORT=8787 WEB_DIR=/srv/web TRUST_PROXY=1
WORKDIR /srv/server
COPY --from=server /server/node_modules ./node_modules
COPY --from=server /server/dist ./dist
COPY --from=server /server/package.json ./
COPY --from=web /web /srv/web
USER node
EXPOSE 8787
CMD ["node", "dist/index.js"]
