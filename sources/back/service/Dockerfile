# syntax=docker/dockerfile:1

# Etapa de compilación: binario estático de Go para linux/amd64.
FROM golang:1.24-bookworm AS build
WORKDIR /src
ENV CGO_ENABLED=0 GOOS=linux GOARCH=amd64
COPY go.mod go.sum ./
RUN go mod download
COPY . .
RUN go build -trimpath -ldflags="-s -w" -o /out/server ./cmd/api

# Etapa final: imagen mínima con certificados y zona horaria para el SDK de AWS.
FROM debian:bookworm-slim
RUN apt-get update \
    && apt-get install -y --no-install-recommends ca-certificates tzdata \
    && rm -rf /var/lib/apt/lists/*
# Extensión Lambda Web Adapter que expone el servidor HTTP como función Lambda.
COPY --from=public.ecr.aws/awsguru/aws-lambda-adapter:1.1.0 /lambda-adapter /opt/extensions/lambda-adapter
COPY --from=build /out/server /app/server
# UID/GID numérico sin privilegios para ejecutar el servidor y la extensión LWA.
USER 10001:10001
ENV PORT=8080
EXPOSE 8080
CMD ["/app/server"]
