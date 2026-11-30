FROM node:22-slim
WORKDIR /app
ENV NODE_ENV=production DATA_DIR=/data
COPY package*.json ./
# better-sqlite3 já traz o binário pronto; sem isto o npm tenta recompilar e a imagem slim não tem Python.
RUN npm ci --omit=dev --ignore-scripts
COPY src ./src
COPY views ./views
COPY public ./public
RUN mkdir /data && chown node:node /data
USER node
VOLUME /data
EXPOSE 4000
CMD ["node", "src/server.js"]
