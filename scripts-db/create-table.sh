#!/usr/bin/env bash
# Crea la tabla de tareas en DynamoDB y habilita Point-in-Time Recovery.
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"

# Carga variables KEY=VALUE de un .env sin sobrescribir las ya exportadas.
# Recibe la ruta del archivo; si no existe no hace nada. Termina con error si
# una línea con contenido no tiene formato KEY=VALUE.
load_dotenv() {
  local file="$1" line key value first last
  [[ -f "$file" ]] || return 0
  while IFS= read -r line || [[ -n "$line" ]]; do
    line="${line%$'\r'}"
    line="${line#"${line%%[![:space:]]*}"}"
    line="${line%"${line##*[![:space:]]}"}"
    [[ -z "$line" || "$line" == \#* ]] && continue
    if [[ "$line" == export\ * ]]; then
      line="${line#export }"
    fi
    if [[ "$line" != *=* ]]; then
      echo "Línea inválida en $file: $line" >&2
      exit 1
    fi
    key="${line%%=*}"
    value="${line#*=}"
    key="${key#"${key%%[![:space:]]*}"}"
    key="${key%"${key##*[![:space:]]}"}"
    value="${value#"${value%%[![:space:]]*}"}"
    value="${value%"${value##*[![:space:]]}"}"
    if (( ${#value} >= 2 )); then
      first="${value:0:1}"
      last="${value: -1}"
      if [[ ( "$first" == '"' || "$first" == "'" ) && "$first" == "$last" ]]; then
        value="${value:1:${#value}-2}"
      fi
    fi
    if [[ -n "$key" && -z "${!key+x}" ]]; then
      export "$key=$value"
    fi
  done < "$file"
}

load_dotenv "$SCRIPT_DIR/.env"

: "${TABLE_NAME:?Defina TABLE_NAME en el entorno o en scripts-db/.env}"
: "${AWS_REGION:?Defina AWS_REGION en el entorno o en scripts-db/.env}"

AWS_ARGS=(--region "$AWS_REGION")
if [[ -n "${DYNAMODB_ENDPOINT_URL:-}" ]]; then
  AWS_ARGS+=(--endpoint-url "$DYNAMODB_ENDPOINT_URL")
fi

# La definición se pasa como JSON en línea para evitar problemas de rutas en Windows.
DEFINITION="$(cat "$SCRIPT_DIR/table-definition.json")"

aws dynamodb create-table \
  --table-name "$TABLE_NAME" \
  --cli-input-json "$DEFINITION" \
  "${AWS_ARGS[@]}"

aws dynamodb wait table-exists \
  --table-name "$TABLE_NAME" \
  "${AWS_ARGS[@]}"

# DynamoDB Local no soporta PITR; solo se habilita cuando se usa AWS.
if [[ -z "${DYNAMODB_ENDPOINT_URL:-}" ]]; then
  aws dynamodb update-continuous-backups \
    --table-name "$TABLE_NAME" \
    --point-in-time-recovery-specification '{"PointInTimeRecoveryEnabled":true}' \
    "${AWS_ARGS[@]}"
fi

echo "Tabla $TABLE_NAME creada en $AWS_REGION."
