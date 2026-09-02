# Build stage
FROM node:20-slim AS builder
WORKDIR /app

# Install and build shared
COPY shared/package.json ./shared/
RUN cd shared && npm install
COPY shared/src/ ./shared/src/
COPY shared/tsconfig.json ./shared/
RUN cd shared && npx tsc

# Install and build service
COPY 01-auth-profile/package.json ./service/
# Fix the shared path for Docker context (../shared → ../shared still works since we're in /app/service)
RUN cd service && npm install
COPY 01-auth-profile/src/ ./service/src/
COPY 01-auth-profile/tsconfig.json ./service/
RUN cd service && npx tsc

# Production stage
FROM node:20-slim
WORKDIR /app

# Copy shared package (built)
COPY --from=builder /app/shared/package.json ./shared/
COPY --from=builder /app/shared/dist/ ./shared/dist/
COPY --from=builder /app/shared/node_modules/ ./shared/node_modules/

# Copy service (built)
COPY --from=builder /app/service/dist/ ./dist/
COPY 01-auth-profile/package.json ./

# Install production deps and link shared
RUN npm install --omit=dev 2>/dev/null; \
    mkdir -p node_modules/@kidsnovel && \
    ln -sf /app/shared node_modules/@kidsnovel/shared

ENV PORT=8080
EXPOSE 8080
CMD ["node", "dist/server.js"]
