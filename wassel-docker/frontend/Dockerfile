# Etape 1 : build React/Vite (la sortie va dans ../backend/public, soit /app/backend/public)
FROM node:22-alpine AS build
WORKDIR /app/frontend
COPY package*.json ./
RUN npm ci
COPY . .
# L'API est jointe via Nginx (/api). L'hote sert uniquement a valider la config Vite.
ENV VITE_API_BASE_URL=/api
ENV VITE_FRONTEND_HOST=192.168.1.10
RUN npm run build

# Etape 2 : Nginx sert l'interface et transmet /api au backend
FROM nginx:1.27-alpine
COPY nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=build /app/backend/public /usr/share/nginx/html
EXPOSE 80
