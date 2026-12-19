# Build stage
FROM node:26.15.0-alpine3.24 AS build
RUN apk add --no-cache build-base python3
WORKDIR /app
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
RUN npm install --global corepack@latest && corepack enable
RUN pnpm install --frozen-lockfile
COPY tsconfig.json ./
COPY src/ src/
RUN pnpm build

# Runtime stage
FROM node:26.15.0-alpine3.24
WORKDIR /app
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
RUN apk add --no-cache libstdc++ build-base python3 && \
    npm install --global corepack@latest && corepack enable && \
    pnpm install --frozen-lockfile --prod && \
    apk del build-base python3
COPY --from=build /app/dist/ dist/
COPY drizzle/ drizzle/
RUN mkdir -p /app/data
VOLUME ["/app/data"]
CMD ["node", "dist/index.js"]
