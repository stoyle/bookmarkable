# Keep these versions in sync with mise.toml.
FROM denoland/deno:2.9.8 AS deno
FROM ghcr.io/amacneil/dbmate:2.38.1 AS dbmate

FROM deno AS build
WORKDIR /app
COPY deno.json deno.lock package.json ./
RUN deno install --frozen
COPY tsconfig.json vite.config.ts ./
COPY src ./src
COPY static ./static
RUN deno task build
COPY scripts/bundle-domain-feeds.ts ./scripts/
RUN deno run --no-prompt --allow-net=cdn.jsdelivr.net --allow-write=build ./scripts/bundle-domain-feeds.ts

FROM deno AS production-dependencies
WORKDIR /app
COPY deno.json deno.lock package.json ./
RUN deno install --frozen --prod

FROM deno AS production
WORKDIR /app
ARG BOOKMARKABLE_GIT_SHA
ENV BOOKMARKABLE_GIT_SHA=${BOOKMARKABLE_GIT_SHA}
ENV DENO_DIR=/tmp/deno DENO_NO_UPDATE_CHECK=1 HOST=0.0.0.0 PORT=3000
COPY --from=dbmate /usr/local/bin/dbmate /usr/local/bin/dbmate
COPY --from=build /app/build ./build
COPY --from=production-dependencies /app/node_modules ./node_modules
COPY package.json ./
COPY LICENSE THIRD_PARTY_NOTICES.md ./
COPY migrations ./migrations
COPY scripts/start scripts/start-container ./scripts/
USER deno
EXPOSE 3000
ENTRYPOINT ["/tini", "--", "/bin/sh", "./scripts/start-container"]
