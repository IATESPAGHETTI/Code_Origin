# The website as static files behind nginx (the laptop uses the Vite dev server instead).
FROM node:20-slim AS build
WORKDIR /app
COPY services/frontend/package.json services/frontend/package-lock.json ./
RUN npm ci
COPY services/frontend ./
RUN npm run build

FROM nginx:1.27-alpine
COPY deploy/azure/nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=build /app/dist /usr/share/nginx/html
