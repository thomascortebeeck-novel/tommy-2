FROM node:20-slim AS builder
WORKDIR /app
COPY shared/package.json ./shared/
RUN cd shared && npm install
COPY shared/src/ ./shared/src/
COPY shared/tsconfig.json ./shared/
RUN cd shared && npx tsc
COPY 03-story-preview/package.json ./service/
RUN cd service && npm install
COPY 03-story-preview/src/ ./service/src/
COPY 03-story-preview/tsconfig.json ./service/
RUN cd service && npx tsc

FROM node:20-slim
WORKDIR /app
COPY --from=builder /app/shared/package.json ./shared/
COPY --from=builder /app/shared/dist/ ./shared/dist/
COPY --from=builder /app/shared/node_modules/ ./shared/node_modules/
COPY --from=builder /app/service/dist/ ./dist/
COPY 03-story-preview/package.json ./
RUN npm install --omit=dev 2>/dev/null;     mkdir -p node_modules/@kidsnovel &&     ln -sf /app/shared node_modules/@kidsnovel/shared
ENV PORT=8080
EXPOSE 8080
CMD ["node", "dist/server.js"]
