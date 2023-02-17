FROM node:latest AS builder
WORKDIR /app
COPY . .
RUN yarn install --frozen-lockfile

FROM alpine
RUN apk add --update nodejs

WORKDIR /app

COPY --from=builder /app ./

CMD ["node", "--loader", "ts-node/esm", "src/index.ts"]
