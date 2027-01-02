# --- Stage 1: Build React + Vite ---
FROM node:22-alpine AS builder
WORKDIR /app

COPY package.json package-lock.json ./
RUN npm ci

COPY . .
ARG VITE_BASE_DOMAIN=deployra.localhost
ENV VITE_BASE_DOMAIN=${VITE_BASE_DOMAIN}
RUN npm run build

# --- Stage 2: Nginx serve static + proxy /api sang EC2 A backend ---
FROM nginx:1.27-alpine

COPY nginx.conf.template /etc/nginx/templates/default.conf.template
COPY --from=builder /app/dist /usr/share/nginx/html

ENV BACKEND_URL=http://app:8080
EXPOSE 80
