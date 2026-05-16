# Build Stage
FROM elixir:1.18-otp-27-alpine AS builder

WORKDIR /app

RUN apk add --no-cache build-base git

RUN mix local.hex --force && \
    mix local.rebar --force

ENV MIX_ENV=prod

COPY mix.exs mix.lock ./
RUN mix deps.get --only prod
RUN mix deps.compile

COPY config config
COPY lib lib
COPY priv priv

RUN mix compile
RUN mix release

# Runner Stage
# Use the same Alpine base as the builder so OpenSSL is version-compatible
# with the compiled crypto NIF — avoids EVP_MD_CTX_get_size_ex symbol errors.
FROM elixir:1.18-otp-27-alpine

RUN apk add --no-cache libstdc++ ncurses-libs sqlite

WORKDIR /app

COPY --from=builder /app/_build/prod/rel/golf_stats_server ./

RUN mkdir -p /data
ENV DATABASE_PATH=/data/golf.db

CMD ["sh", "-c", "bin/golf_stats_server eval 'GolfStatsServer.Release.migrate' && bin/golf_stats_server start"]
