FROM node:22-alpine
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --omit=dev && npm cache clean --force
COPY data ./data
COPY scripts ./scripts
COPY src ./src
RUN [ -f data/oui.json ] || node scripts/build-oui.mjs || echo "OUI 표 없이 진행합니다 (기기 제조사 표시 없음)"
USER node
ENV NODE_ENV=production PORT=8787
EXPOSE 8787
CMD ["node", "src/server.js"]
