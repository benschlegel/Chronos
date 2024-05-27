FROM oven/bun:1-alpine AS build
WORKDIR /app

COPY bun.lockb .
COPY package.json .

RUN bun install --frozen-lockfile

COPY . .

# compile everything to a binary called cli which includes the bun runtime
RUN bun build ./src/index.ts --compile --minify --outfile cli

FROM gcr.io/distroless/cc

WORKDIR /app

# copy the compiled binary from the build image
COPY --from=build /app/cli /app/cli

# execute the binary!
CMD ["/app/cli"]
