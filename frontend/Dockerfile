# syntax=docker/dockerfile:1

# ---- Build the static site --------------------------------------------------------------------
FROM node:26-bookworm-slim AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY . .
RUN npm run build

# ---- Serve it with an unprivileged nginx that also proxies /api to the .NET container ------------
FROM nginxinc/nginx-unprivileged:stable-alpine AS final
COPY nginx/default.conf /etc/nginx/conf.d/default.conf
COPY nginx/security-headers.conf /etc/nginx/snippets/security-headers.conf
COPY --from=build /app/dist /usr/share/nginx/html
EXPOSE 8080
