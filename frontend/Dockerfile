FROM node:24-alpine AS build
WORKDIR /ui
COPY package*.json ./
RUN npm ci
COPY . .
RUN npm run build
FROM caddy:2-alpine
COPY --from=build /ui/dist /srv
COPY Caddyfile /etc/caddy/Caddyfile
