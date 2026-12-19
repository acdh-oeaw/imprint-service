# syntax=docker/dockerfile:1

# build
FROM oven/bun:1-slim AS build

WORKDIR /usr/src/app

COPY package.json bun.lock ./
RUN bun install --frozen-lockfile

COPY . .
ENV NODE_ENV=production
RUN bun run build

# serve
FROM gcr.io/distroless/base-debian13:nonroot AS serve

WORKDIR /usr/src/app

COPY --from=build /usr/src/app/imprint-service .

EXPOSE 3000
ENTRYPOINT [ "./imprint-service" ]
