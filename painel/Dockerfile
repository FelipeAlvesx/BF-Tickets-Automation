# Painel BF Tickets: build do React + API Node numa porta só (8080).
# Contexto do build = raiz do repo: a API usa src/templates.js (mesmas regras de preço do bot).
FROM node:24.22.1-alpine AS build
WORKDIR /app
COPY painel/package*.json ./
RUN npm ci --no-audit --no-fund
COPY painel/ .
RUN npm run build

FROM node:24.22.1-alpine
WORKDIR /app
ENV NODE_ENV=production
COPY painel/package*.json ./
RUN npm ci --omit=dev --no-audit --no-fund
COPY painel/api ./api
# api/server.mjs importa ../../src/templates.js -> /src; o package.json da raiz marca /src como ESM.
COPY package.json /package.json
COPY src /src
COPY --from=build /app/dist ./dist
USER node
EXPOSE 8080
CMD ["node", "api/server.mjs"]
