#!/usr/bin/env python3
"""Inserta 60 tareas de ejemplo en DynamoDB para un userId configurable."""

from __future__ import annotations

import argparse
import json
import os
import secrets
import subprocess
import sys
import tempfile
import time
import uuid
from datetime import datetime, timezone
from pathlib import Path

SCRIPT_DIR = Path(__file__).resolve().parent
BATCH_SIZE = 25
TOTAL_TASKS = 60
MAX_ATTEMPTS = 5

# Títulos, descripciones y estado de ejemplo, en español y dentro de los límites del OAS.
TASK_TEMPLATES: list[tuple[str, str, bool]] = [
    (
        "Preparar informe semanal de ventas",
        "Revisar las métricas de la semana y enviar el resumen al equipo.",
        True,
    ),
    (
        "Responder correos pendientes",
        "Contestar los mensajes importantes de la bandeja de entrada.",
        True,
    ),
    (
        "Planificar la semana",
        "Definir prioridades y bloques de trabajo para los próximos días.",
        True,
    ),
    (
        "Actualizar el tablero de tareas",
        "Mover las tarjetas al estado correspondiente.",
        False,
    ),
    (
        "Revisar el presupuesto mensual",
        "Comparar gastos reales con lo presupuestado.",
        False,
    ),
    (
        "Llamar al proveedor de internet",
        "Consultar por la renovación del contrato y la factura.",
        True,
    ),
    (
        "Comprar víveres de la semana",
        "Preparar la lista y hacer las compras del mercado.",
        True,
    ),
    (
        "Pagar los servicios del hogar",
        "Luz, agua e internet antes de la fecha de vencimiento.",
        False,
    ),
    (
        "Hacer ejercicio por la mañana",
        "Treinta minutos de caminata o bicicleta.",
        True,
    ),
    (
        "Leer el capítulo del libro",
        "Avanzar al menos veinte páginas.",
        True,
    ),
    (
        "Preparar la presentación del proyecto",
        "Armar las diapositivas con objetivos, alcance y cronograma.",
        False,
    ),
    (
        "Revisar el diseño de la interfaz",
        "Verificar espaciados, colores y textos con el equipo.",
        False,
    ),
    (
        "Crear pruebas para el servicio",
        "Cubrir los casos de paginación y validación.",
        False,
    ),
    (
        "Corregir error en el formulario",
        "El campo de correo no valida direcciones sin dominio.",
        True,
    ),
    (
        "Actualizar dependencias del proyecto",
        "Revisar versiones y ejecutar las pruebas después de actualizar.",
        False,
    ),
    (
        "Documentar la API de tareas",
        "Añadir ejemplos de peticiones y respuestas al contrato.",
        False,
    ),
    (
        "Realizar copia de seguridad",
        "Verificar que las copias automáticas estén activas.",
        True,
    ),
    (
        "Organizar el escritorio",
        "Archivar documentos y descartar papeles innecesarios.",
        True,
    ),
    (
        "Preparar café para la reunión",
        "Coordinar con recepción la sala y el refrigerio.",
        True,
    ),
    (
        "Agendar cita con el dentista",
        "Confirmar horario para el control semestral.",
        True,
    ),
    (
        "Renovar el carné de conducir",
        "Reunir los documentos y sacar turno en línea.",
        False,
    ),
    (
        "Regar las plantas",
        "Revisar la humedad de las macetas del balcón.",
        True,
    ),
    (
        "Limpiar el garaje",
        "Separar herramientas y donar lo que ya no se usa.",
        False,
    ),
    (
        "Planificar las vacaciones",
        "Comparar destinos y presupuestos para el verano.",
        False,
    ),
    (
        "Reservar el alojamiento",
        "Confirmar fechas y política de cancelación.",
        False,
    ),
    (
        "Revisar el coche",
        "Controlar aceite, neumáticos y niveles antes del viaje.",
        False,
    ),
    (
        "Escribir reseña del restaurante",
        "Compartir la experiencia en la guía local.",
        True,
    ),
    (
        "Enviar felicitación a María",
        "Recordar su cumpleaños con un mensaje.",
        True,
    ),
    (
        "Actualizar la hoja de vida",
        "Añadir los últimos proyectos y certificaciones.",
        False,
    ),
    (
        "Practicar inglés con una aplicación",
        "Completar la lección diaria de vocabulario.",
        True,
    ),
    (
        "Ver el tutorial del nuevo framework",
        "Tomar notas de los conceptos principales.",
        True,
    ),
    (
        "Configurar el entorno de desarrollo",
        "Instalar las herramientas y variables necesarias.",
        True,
    ),
    (
        "Revisar solicitudes de soporte",
        "Clasificar los tickets abiertos por prioridad.",
        False,
    ),
    (
        "Preparar el informe de incidencias",
        "Resumir los problemas detectados y sus soluciones.",
        False,
    ),
    (
        "Reunión de seguimiento con el cliente",
        "Presentar avances y acordar próximos pasos.",
        False,
    ),
    (
        "Definir criterios de aceptación",
        "Dejar por escrito las condiciones para cerrar la historia.",
        False,
    ),
    (
        "Revisar el código del compañero",
        "Dejar comentarios constructivos sobre la última propuesta.",
        True,
    ),
    (
        "Optimizar consultas de la base de datos",
        "Revisar índices y tiempos de respuesta.",
        False,
    ),
    (
        "Limpiar archivos temporales",
        "Liberar espacio en disco y borrar descargas antiguas.",
        True,
    ),
    (
        "Actualizar contraseñas",
        "Cambiar claves reiteradas usando el gestor de contraseñas.",
        False,
    ),
    (
        "Comprar un regalo para Pedro",
        "Buscar una opción dentro del presupuesto acordado.",
        True,
    ),
    (
        "Preparar la cena del domingo",
        "Elegir receta y comprar los ingredientes.",
        True,
    ),
    (
        "Hacer la colada",
        "Lavar y tender la ropa clara.",
        True,
    ),
    (
        "Ordenar el armario",
        "Separar la ropa de temporada y donar la que no se usa.",
        False,
    ),
    (
        "Pintar la habitación",
        "Comprar pintura y cinta para preparar la pared.",
        False,
    ),
    (
        "Revisar suscripciones mensuales",
        "Cancelar los servicios que ya no se utilizan.",
        True,
    ),
    (
        "Meditar diez minutos",
        "Usar la pausa del mediodía para relajarse.",
        True,
    ),
    (
        "Caminar al trabajo",
        "Salir con tiempo y aprovechar el trayecto.",
        True,
    ),
    (
        "Preparar el almuerzo semanal",
        "Cocinar las comidas de lunes a miércoles.",
        True,
    ),
    (
        "Planificar el menú de la semana",
        "Elegir desayunos, almuerzos y cenas equilibrados.",
        False,
    ),
    (
        "Revisar el correo del consorcio",
        "Leer las novedades del edificio.",
        True,
    ),
    (
        "Informar una reparación",
        "Avisar al administrador por la filtración del baño.",
        False,
    ),
    (
        "Actualizar la lista de contactos",
        "Verificar teléfonos y correos del equipo.",
        True,
    ),
    (
        "Organizar la biblioteca",
        "Ordenar los libros por autor y tema.",
        False,
    ),
    (
        "Escuchar un episodio de podcast",
        "Seguir la serie sobre productividad.",
        True,
    ),
    (
        "Preparar el equipo para el viaje",
        "Cargar baterías, adaptadores y documentación.",
        False,
    ),
    (
        "Revisar el seguro del hogar",
        "Comprobar coberturas y fecha de renovación.",
        False,
    ),
    (
        "Enviar la factura al gestor",
        "Adjuntar el comprobante del último servicio.",
        False,
    ),
    (
        "Celebrar el cierre del trimestre",
        "Coordinar un almuerzo con el equipo.",
        False,
    ),
    (
        "Escribir objetivos del próximo mes",
        "Definir tres metas medibles y revisarlas cada semana.",
        False,
    ),
]


def load_dotenv(path: Path) -> None:
    """Carga variables KEY=VALUE desde un .env sin sobrescribir el entorno.

    Args:
        path: Ruta del archivo .env; si no existe, la función no hace nada.

    Raises:
        OSError: Si el archivo existe pero no se puede leer.
        ValueError: Si una línea con contenido no tiene el formato KEY=VALUE.
    """
    if not path.is_file():
        return
    for number, raw_line in enumerate(
        path.read_text(encoding="utf-8").splitlines(), start=1
    ):
        line = raw_line.strip()
        if not line or line.startswith("#"):
            continue
        if line.startswith("export "):
            line = line[len("export ") :].strip()
        if "=" not in line:
            raise ValueError(f"línea {number} inválida en {path}: {raw_line!r}")
        key, value = line.split("=", 1)
        key = key.strip()
        value = value.strip()
        if len(value) >= 2 and value[0] == value[-1] and value[0] in ("'", '"'):
            value = value[1:-1]
        if key:
            os.environ.setdefault(key, value)


def parse_args() -> argparse.Namespace:
    """Interpreta los argumentos de línea de comandos del script.

    Returns:
        Un Namespace con el atributo opcional user_id.

    Raises:
        SystemExit: Si los argumentos son inválidos o se pidió ayuda.
    """
    parser = argparse.ArgumentParser(
        description="Inserta 60 tareas de ejemplo en la tabla DynamoDB de Task Manager."
    )
    parser.add_argument(
        "--user-id",
        dest="user_id",
        default=None,
        help="userId destino; si falta se usa SEED_USER_ID del entorno o de .env.",
    )
    return parser.parse_args()


def uuidv7(timestamp_ms: int) -> str:
    """Genera un UUIDv7 RFC 9562 en minúsculas para el timestamp indicado.

    Args:
        timestamp_ms: Milisegundos desde la época Unix que se guardan en los
            primeros 48 bits del UUID.

    Returns:
        El UUIDv7 como string con guiones y en minúsculas.
    """
    rand_a = secrets.randbits(12)
    rand_b = secrets.randbits(62)
    value = (
        ((timestamp_ms & ((1 << 48) - 1)) << 80)
        | (0x7 << 76)
        | (rand_a << 64)
        | (0b10 << 62)
        | rand_b
    )
    return str(uuid.UUID(int=value))


def build_tasks(user_id: str, base_ms: int) -> list[dict]:
    """Construye las 60 tareas de ejemplo con el formato de atributos DynamoDB.

    Args:
        user_id: Valor de la partition key userId para todas las tareas.
        base_ms: Timestamp en milisegundos de la tarea más antigua; cada tarea
            siguiente se separa un minuto para conservar el orden de los UUIDv7.

    Returns:
        Lista de 60 mapas de atributos DynamoDB listos para PutRequest.

    Raises:
        ValueError: Si la cantidad de plantillas no coincide con TOTAL_TASKS.
    """
    if len(TASK_TEMPLATES) != TOTAL_TASKS:
        raise ValueError(
            f"se esperaban {TOTAL_TASKS} plantillas de tarea y hay {len(TASK_TEMPLATES)}"
        )

    items: list[dict] = []
    for index, (title, description, completed) in enumerate(TASK_TEMPLATES):
        timestamp_ms = base_ms + index * 60_000
        created_at = datetime.fromtimestamp(
            timestamp_ms / 1000, tz=timezone.utc
        ).strftime("%Y-%m-%dT%H:%M:%SZ")
        items.append(
            {
                "userId": {"S": user_id},
                "id": {"S": uuidv7(timestamp_ms)},
                "title": {"S": title},
                "description": {"S": description},
                "completed": {"BOOL": completed},
                "createdAt": {"S": created_at},
            }
        )
    return items


def run_aws(args: list[str], cwd: Path | None = None) -> dict:
    """Ejecuta AWS CLI y devuelve su salida JSON.

    Args:
        args: Argumentos que se pasan después del ejecutable aws.
        cwd: Directorio de trabajo opcional para resolver rutas relativas.

    Returns:
        El objeto JSON devuelto por AWS CLI, o un diccionario vacío si no hubo
        salida.

    Raises:
        RuntimeError: Si AWS CLI no está disponible, termina con error o su
            salida no es JSON válido.
    """
    try:
        completed = subprocess.run(
            ["aws", *args],
            cwd=cwd,
            capture_output=True,
            text=True,
            encoding="utf-8",
            check=False,
        )
    except OSError as exc:
        raise RuntimeError(f"no se pudo ejecutar AWS CLI: {exc}") from exc

    if completed.returncode != 0:
        detail = (completed.stderr or completed.stdout).strip()
        raise RuntimeError(detail or f"aws terminó con código {completed.returncode}")
    try:
        return json.loads(completed.stdout or "{}")
    except json.JSONDecodeError as exc:
        raise RuntimeError(f"respuesta JSON inválida de AWS CLI: {exc}") from exc


def write_batch(items: list[dict], table_name: str, aws_args: list[str]) -> None:
    """Envía un lote de hasta 25 tareas con batch-write-item y reintenta lo no procesado.

    Args:
        items: Items de DynamoDB que se enviarán en un solo lote.
        table_name: Nombre de la tabla de destino.
        aws_args: Opciones globales de AWS CLI (región, endpoint, salida).

    Returns:
        None cuando todos los elementos del lote se procesaron.

    Raises:
        RuntimeError: Si AWS CLI falla o quedan elementos sin procesar tras
            MAX_ATTEMPTS intentos.
    """
    pending = items
    attempts = 0
    with tempfile.TemporaryDirectory() as tmp_dir:
        tmp_path = Path(tmp_dir)
        request_file = tmp_path / "batch.json"
        while pending:
            attempts += 1
            request_items = {
                table_name: [{"PutRequest": {"Item": item}} for item in pending]
            }
            request_file.write_text(
                json.dumps(request_items, ensure_ascii=False),
                encoding="utf-8",
            )
            response = run_aws(
                [
                    "dynamodb",
                    "batch-write-item",
                    "--request-items",
                    "file://batch.json",
                    *aws_args,
                ],
                cwd=tmp_path,
            )
            unprocessed = response.get("UnprocessedItems") or {}
            pending = [
                request["PutRequest"]["Item"]
                for request in unprocessed.get(table_name, [])
            ]
            if pending:
                if attempts >= MAX_ATTEMPTS:
                    raise RuntimeError(
                        f"quedaron {len(pending)} elementos sin procesar tras {attempts} intentos"
                    )
                # Espera breve y creciente antes de reintentar lo no procesado.
                time.sleep(attempts)


def main() -> int:
    """Punto de entrada del seed de tareas de ejemplo.

    Returns:
        0 si las 60 tareas se insertaron correctamente; 1 si falta configuración
        o falla la llamada a AWS CLI.
    """
    try:
        load_dotenv(SCRIPT_DIR / ".env")
    except (OSError, ValueError) as exc:
        print(f"Error al leer scripts-db/.env: {exc}", file=sys.stderr)
        return 1

    args = parse_args()
    user_id = (args.user_id or os.environ.get("SEED_USER_ID", "")).strip()
    table_name = os.environ.get("TABLE_NAME", "").strip()
    region = os.environ.get("AWS_REGION", "").strip()
    endpoint = os.environ.get("DYNAMODB_ENDPOINT_URL", "").strip()

    missing: list[str] = []
    if not user_id:
        missing.append("userId (--user-id o SEED_USER_ID)")
    if not table_name:
        missing.append("TABLE_NAME")
    if not region:
        missing.append("AWS_REGION")
    if missing:
        print(
            "Faltan valores de configuración: "
            + ", ".join(missing)
            + ". Revise scripts-db/.env o el entorno.",
            file=sys.stderr,
        )
        return 1

    aws_args = ["--region", region, "--output", "json", "--no-cli-pager"]
    if endpoint:
        aws_args.extend(["--endpoint-url", endpoint])

    # Las 60 tareas se reparten en la última hora para que el id UUIDv7 conserve
    # el orden cronológico de creación.
    base_ms = (time.time_ns() // 1_000_000) - (TOTAL_TASKS - 1) * 60_000
    tasks = build_tasks(user_id, base_ms)
    batches = [
        tasks[index : index + BATCH_SIZE]
        for index in range(0, len(tasks), BATCH_SIZE)
    ]

    try:
        for number, batch in enumerate(batches, start=1):
            print(f"Enviando lote {number}/{len(batches)} ({len(batch)} tareas)...")
            write_batch(batch, table_name, aws_args)
    except RuntimeError as exc:
        print(f"Error al insertar las tareas: {exc}", file=sys.stderr)
        return 1

    print(
        f"Seed completado: {len(tasks)} tareas para userId={user_id} "
        f"en la tabla {table_name}."
    )
    return 0


if __name__ == "__main__":
    sys.exit(main())
