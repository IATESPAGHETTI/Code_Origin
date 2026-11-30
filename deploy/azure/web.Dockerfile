# The website as static files behind nginx (the laptop uses the Vite dev server instead).
FROM node:20-slim AS build
WORKDIR /app
COPY services/frontend/package.json services/frontend/package-lock.json ./
RUN npm ci
COPY services/frontend ./
# the pages call the services on their own address, under /svc/ (see Caddyfile)
ENV VITE_BRIDGE_URL=/svc/bridge VITE_CHANGEGUARD_API_URL=/svc/changeguard VITE_CODEORIGIN_API_URL=/svc/codeorigin \
    VITE_INSIGHTS_URL=/svc/insights VITE_LLM_ROUTER_URL=/svc/router
RUN npm run build

FROM nginx:1.27-alpine
COPY deploy/azure/nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=build /app/dist /usr/share/nginx/html
