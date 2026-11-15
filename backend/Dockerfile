FROM node:22-alpine

WORKDIR /app

COPY package.json package-lock.json ./
RUN npm ci --omit=dev

COPY . .

# SQLite audit DB lives in a volume so it persists across restarts
VOLUME ["/app/data"]

ENV PORT=5000
ENV SQLITE_PATH=/app/data/audit.db

EXPOSE 5000

CMD ["node", "server.js"]
