FROM node:24-alpine AS build
WORKDIR /workspace
COPY package.json package-lock.json ./
RUN npm ci
COPY . .
RUN npm run build

# Runs as an ordinary user, so it listens on 8080 instead of 80.
FROM nginxinc/nginx-unprivileged:stable-alpine
# Read when the container starts: the gateway's address can change without a new image.
ENV GATEWAY_URL=http://gateway:8080
# Gives the config the machine's own DNS servers as NGINX_LOCAL_RESOLVERS.
ENV NGINX_ENTRYPOINT_LOCAL_RESOLVERS=1
# Only these two are filled in; nginx's own $variables stay as they are.
ENV NGINX_ENVSUBST_FILTER=^(GATEWAY_URL|NGINX_LOCAL_RESOLVERS)$
COPY docker/nginx.conf.template /etc/nginx/templates/default.conf.template
COPY --from=build /workspace/dist /usr/share/nginx/html
EXPOSE 8080
HEALTHCHECK --interval=30s --timeout=3s --start-period=5s CMD wget -q -O /dev/null http://127.0.0.1:8080/ || exit 1
