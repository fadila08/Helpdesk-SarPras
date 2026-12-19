FROM node:24-bookworm-slim AS web-build
WORKDIR /build
COPY frontend/package*.json ./
RUN npm ci
COPY frontend/index.html ./
COPY frontend/src ./src
RUN npm run build

FROM node:24-bookworm-slim
ENV NODE_ENV=production
WORKDIR /app
COPY backend/package*.json ./
RUN npm ci --omit=dev
COPY backend/src ./src
COPY --from=web-build /build/dist ./public
USER node
EXPOSE 3001
CMD ["node", "src/server.js"]
