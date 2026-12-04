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
COPY scripts/bundle-domain-feeds.ts scripts/HaGeZi-LICENSE.txt ./scripts/
RUN deno run --no-prompt --allow-net=cdn.jsdelivr.net,raw.githubusercontent.com --allow-read=scripts/HaGeZi-LICENSE.txt --allow-write=build ./scripts/bundle-domain-feeds.ts

FROM deno AS production-dependencies
WORKDIR /app
COPY deno.json deno.lock package.json ./
RUN deno install --frozen --prod

FROM gcr.io/distroless/cc-debian13:nonroot AS production
WORKDIR /app
ARG BOOKMARKABLE_GIT_SHA
ENV BOOKMARKABLE_GIT_SHA=${BOOKMARKABLE_GIT_SHA}
ENV DENO_DIR=/tmp/deno DENO_NO_UPDATE_CHECK=1 DENO_USE_CGROUPS=1 HOST=0.0.0.0 PORT=3000
COPY --from=deno /usr/bin/deno /usr/bin/deno
COPY --from=deno /tini /tini
COPY --from=dbmate /usr/local/bin/dbmate /usr/local/bin/dbmate
COPY --from=build /app/build ./build
COPY --from=production-dependencies /app/node_modules ./node_modules
COPY package.json ./
COPY LICENSE THIRD_PARTY_NOTICES.md ./
COPY migrations ./migrations
COPY scripts/start-container.ts ./scripts/
USER 65532:65532
RUN ["/tini", "--", "/usr/bin/deno", "--version"]
RUN ["/usr/local/bin/dbmate", "--version"]
EXPOSE 3000
ENTRYPOINT ["/tini", "-g", "--", "/usr/bin/deno", "run", "--no-config", "--node-modules-dir=manual", "--no-prompt", "--deny-import", "--allow-env", "--allow-net", "--allow-run=/usr/local/bin/dbmate", "--allow-read=build,node_modules,/tmp/bookmarkable-deployed-at", "--allow-write=/tmp/bookmarkable-deployed-at", "./scripts/start-container.ts"]
