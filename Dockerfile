FROM node:22-bookworm-slim AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --ignore-scripts
COPY . .
RUN npm run build

# The optional model runner stays on the user's computer.
FROM caddy:2-alpine
COPY --from=build /app/dist/ /srv/
USER 65534:65534
EXPOSE 8080
CMD ["caddy", "file-server", "--root", "/srv", "--listen", ":8080"]
