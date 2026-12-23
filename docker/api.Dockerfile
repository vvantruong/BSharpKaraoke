FROM node:23-bookworm
WORKDIR /app
COPY package.json ./
COPY apps/api/package.json apps/api/package.json
COPY apps/worker/package.json apps/worker/package.json
COPY apps/web/package.json apps/web/package.json
COPY apps/agent/package.json apps/agent/package.json
COPY packages/shared/package.json packages/shared/package.json
COPY packages/karaoke-runtime/package.json packages/karaoke-runtime/package.json
RUN npm install
COPY . .
ENV DATA_DIR=/app/data
EXPOSE 4000
CMD ["npm", "run", "start", "--workspace=@bsharp/api"]
