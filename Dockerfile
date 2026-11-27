# اگر Docker Hub در دسترس نیست، NODE_IMAGE را در فایل .env روی یک آینه (mirror) یا ایمیج محلی بگذارید
ARG NODE_IMAGE=node:22-bookworm-slim
FROM ${NODE_IMAGE}
RUN apt-get update && apt-get install -y --no-install-recommends python3 make g++ ca-certificates && rm -rf /var/lib/apt/lists/*
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY . .
RUN node scripts/ensure-env.mjs && NODE_OPTIONS=--max-old-space-size=1800 npm run build
ENV NODE_ENV=production DB_DIALECT=mssql
EXPOSE 3003
CMD ["node", "docker/entrypoint.mjs"]
