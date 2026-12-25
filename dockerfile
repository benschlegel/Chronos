FROM oven/bun:1

WORKDIR /app

# Copy the lock and package file
COPY bun.lockb package.json ./

# Install dependencies
RUN bun install --frozen-lockfile --production

# Copy your source code
# If only files in the src folder changed, this is the only step that gets executed!
COPY tsconfig.json ./
COPY src ./src

CMD ["bun", "run", "src/index.ts"]
