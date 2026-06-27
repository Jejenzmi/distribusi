FROM node:22-bookworm-slim

# Prisma needs openssl
RUN apt-get update && apt-get install -y --no-install-recommends openssl ca-certificates && rm -rf /var/lib/apt/lists/*

WORKDIR /app
COPY package*.json ./
RUN npm ci
COPY . .
RUN npx prisma generate

ENV NODE_ENV=production
EXPOSE 5001

# Apply migrations then start. (Seed once manually: docker compose exec backend npx tsx prisma/seed.ts)
CMD ["sh", "-c", "npx prisma migrate deploy && npx tsx src/server.ts"]
