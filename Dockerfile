# Duas imagens no mesmo arquivo: `api` (Node) e `web` (site estático no nginx).

FROM node:22-alpine AS api
WORKDIR /app
ENV NODE_ENV=production
COPY package.json package-lock.json ./
RUN npm ci --omit=dev --no-audit --no-fund
COPY server ./server
COPY compartilhado ./compartilhado
USER node
EXPOSE 5103
CMD ["node", "--import", "tsx", "server/local.ts"]

FROM node:22-alpine AS construcao
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY . .
# Vazio: o painel roda em modo demonstração, sem API.
ARG VITE_API_URL=""
ARG VITE_LOJA_URL=""
ENV VITE_API_URL=$VITE_API_URL VITE_LOJA_URL=$VITE_LOJA_URL
RUN npm run build

FROM nginx:alpine AS web
COPY nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=construcao /app/dist /usr/share/nginx/html
EXPOSE 80
