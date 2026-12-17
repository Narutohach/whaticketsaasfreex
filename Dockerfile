# Imagem única do HactoWhats (backend + frontend).
#
#   docker build -t danielhach/hactowhats:1.0 .
#
# O mesmo container roda como API ou como web, conforme o argumento:
#   (padrão)  backend  -> API + Socket.IO na porta 3000 (migrations/seed na subida)
#   frontend           -> painel web estático na porta 3250
#
# O frontend é compilado com URLs-placeholder (frontend/.env.production) que
# são trocadas na subida pelo REACT_APP_BACKEND_URL do ambiente.

FROM node:24.20.0-alpine AS frontend-build
WORKDIR /src
COPY frontend/package.json frontend/package-lock.json frontend/.npmrc ./
RUN npm ci
COPY frontend/ ./
RUN npm run build

FROM node:24.20.0 AS backend-build
WORKDIR /src
COPY backend/package.json backend/package-lock.json ./
RUN npm ci
COPY backend/ ./
RUN npm run build

FROM node:24.20.0 AS backend-deps
WORKDIR /src
ENV PUPPETEER_SKIP_CHROMIUM_DOWNLOAD=true
COPY backend/package.json backend/package-lock.json ./
RUN npm ci --omit=dev --no-audit --no-fund

FROM node:24.20.0

RUN apt-get update \
    && apt-get install -y --no-install-recommends wget gnupg ca-certificates postgresql-client \
    && wget -q -O - https://dl-ssl.google.com/linux/linux_signing_key.pub | gpg --dearmor -o /usr/share/keyrings/google.gpg \
    && echo "deb [arch=amd64 signed-by=/usr/share/keyrings/google.gpg] http://dl.google.com/linux/chrome/deb/ stable main" > /etc/apt/sources.list.d/google.list \
    && apt-get update \
    && apt-get install -y --no-install-recommends google-chrome-stable fonts-ipafont-gothic fonts-wqy-zenhei fonts-thai-tlwg fonts-kacst fonts-freefont-ttf libxss1 \
    && rm -rf /var/lib/apt/lists/*

ENV DOCKERIZE_VERSION=v0.6.1
RUN wget -q https://github.com/jwilder/dockerize/releases/download/$DOCKERIZE_VERSION/dockerize-linux-amd64-$DOCKERIZE_VERSION.tar.gz \
    && tar -C /usr/local/bin -xzf dockerize-linux-amd64-$DOCKERIZE_VERSION.tar.gz \
    && rm dockerize-linux-amd64-$DOCKERIZE_VERSION.tar.gz

ENV PUPPETEER_SKIP_CHROMIUM_DOWNLOAD=true \
    NODE_ENV=production \
    PORT=3000 \
    CHROME_BIN=google-chrome-stable \
    TZ=America/Sao_Paulo

# Backend
WORKDIR /usr/src/app
COPY --from=backend-build /src/package.json /src/package-lock.json /src/.sequelizerc ./
COPY --from=backend-deps /src/node_modules ./node_modules
COPY --from=backend-build /src/dist ./dist
COPY backend/public ./public
COPY backend/add-env-vars.sh ./add-env-vars.sh
RUN mkdir -p certs public

# Frontend (servidor express mínimo; usa o express do backend)
COPY --from=frontend-build /src/build /usr/src/frontend/build.orig
COPY frontend/server.js /usr/src/frontend/server.js

COPY docker/entrypoint.sh /usr/local/bin/hactowhats
RUN chmod +x /usr/local/bin/hactowhats ./add-env-vars.sh

EXPOSE 3000 3250
ENTRYPOINT ["hactowhats"]
CMD ["backend"]
