# Keep tool versions in sync with mise.toml.
FROM node:26.14.0-trixie-slim AS node
FROM ghcr.io/amacneil/dbmate:2.38.1 AS dbmate

FROM node AS dependencies
WORKDIR /app
# Install the native binary directly so pnpm's wrapper needs no install hooks.
RUN pnpm_package="@pnpm/exe.linux-$(node -p process.arch)" \
    && npm install --global --ignore-scripts "${pnpm_package}@12.29.0" \
    && ln -s "$(npm root -g)/${pnpm_package}/pnpm" /usr/local/bin/pnpm \
    && pnpm --version
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
RUN pnpm install --frozen-lockfile --ignore-scripts

FROM dependencies AS build
COPY tsconfig.json vite.config.ts ./
COPY scripts/start-server.ts ./scripts/
COPY src ./src
COPY static ./static
RUN pnpm run build
COPY scripts/bundle-domain-feeds.ts scripts/HaGeZi-LICENSE.txt ./scripts/
RUN pnpm run bundle-domains

FROM dependencies AS production-dependencies
RUN rm -rf node_modules && pnpm install --offline --prod --frozen-lockfile --ignore-scripts

FROM node AS runtime-tools
RUN apt-get update && apt-get install -y --no-install-recommends tini libatomic1 \
    && cp -L /usr/lib/*/libatomic.so.1 /libatomic.so.1

FROM gcr.io/distroless/cc-debian13:nonroot AS production
WORKDIR /app
ARG BOOKMARKABLE_GIT_SHA
ENV BOOKMARKABLE_GIT_SHA=${BOOKMARKABLE_GIT_SHA}
ENV NODE_ENV=production HOST=0.0.0.0 PORT=3000
COPY --from=node /usr/local/bin/node /usr/bin/node
COPY --from=runtime-tools /libatomic.so.1 /usr/lib/libatomic.so.1
COPY --from=runtime-tools /usr/bin/tini /tini
COPY --from=dbmate /usr/local/bin/dbmate /usr/local/bin/dbmate
COPY --from=build /app/build ./build
COPY --from=production-dependencies /app/node_modules ./node_modules
COPY package.json ./
COPY LICENSE THIRD_PARTY_NOTICES.md ./
COPY migrations ./migrations
COPY scripts/start-container.ts ./scripts/
USER 65532:65532
RUN ["/tini", "--", "/usr/bin/node", "--version"]
RUN ["/usr/local/bin/dbmate", "--version"]
EXPOSE 3000
ENTRYPOINT ["/tini", "-g", "--", "/usr/bin/node", "--permission", "--allow-net", "--allow-worker", "--allow-child-process", "--allow-fs-read=build", "--allow-fs-read=node_modules", "--allow-fs-read=package.json", "--allow-fs-read=/tmp/bookmarkable-deployed-at", "--allow-fs-write=/tmp/bookmarkable-deployed-at", "./scripts/start-container.ts"]
