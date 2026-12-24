# Yazgeç'i Cloudflare olmadan, tek bir sunucuda çalıştırır (bkz. README, "Kendi sunucunda çalıştırma").
# Aynı uygulama: statik dosyalar, kural defteri, paylaşım API'si ve link önizlemesi. Veri /data altında
# bir SQLite dosyasında durur.

# ---- Derleme ----
FROM node:24-alpine AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY . .
# Sitenin tam adresi (canonical, paylaşım önizlemesi, robots.txt, site haritası). Kendi adresini ver.
ARG SITE_URL=
ENV SITE_URL=$SITE_URL
RUN npm run build

# ---- Çalışma ----
# Çalışırken hiçbir npm paketi gerekmez: sunucu Node'un kendi http ve sqlite modüllerini kullanır.
FROM node:24-alpine
WORKDIR /app
ENV NODE_ENV=production PORT=8080 DATA_DIR=/data NODE_NO_WARNINGS=1
COPY --from=build /app/package.json ./
COPY --from=build /app/dist ./dist
COPY --from=build /app/server ./server
COPY --from=build /app/worker ./worker
COPY --from=build /app/src/lib ./src/lib
COPY --from=build /app/migrations ./migrations
ARG SITE_URL=
ENV SITE_URL=$SITE_URL
RUN mkdir -p /data && chown node:node /data
VOLUME /data
USER node
EXPOSE 8080
HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:'+(process.env.PORT||8080)+'/healthz').then(r=>process.exit(r.ok?0:1),()=>process.exit(1))"
CMD ["node", "server/index.js"]
