FROM node:22-alpine
WORKDIR /app
COPY package*.json ./
RUN npm ci --omit=dev
COPY src ./src
COPY scripts ./scripts
EXPOSE 3000
# Le serveur exige une adresse IPv4 reseau (pas 0.0.0.0 ni 127.x) : on prend celle du conteneur.
CMD ["sh", "-c", "export APP_HOST=$(hostname -i | awk '{print $1}') && exec node src/server.js"]
