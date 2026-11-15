FROM node:20-slim

RUN apt-get update && apt-get install -y --no-install-recommends python3 make g++ && rm -rf /var/lib/apt/lists/*

WORKDIR /app

COPY package.json package-lock.json ./
RUN npm install --omit=dev --legacy-peer-deps && npm rebuild sqlite3 --build-from-source

COPY . .

VOLUME ["/app/data"]

ENV PORT=5000
ENV SQLITE_PATH=/app/data/audit.db

EXPOSE 5000

CMD ["node", "server.js"]
