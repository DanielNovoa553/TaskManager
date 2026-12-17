# Entregable `/ia`

Documentación de los agentes de IA, prompts, skills, MCP y herramientas usados durante el desarrollo del Task Manager.

## Contenido

| Archivo | Contenido |
|---|---|
| [`agentes.md`](./agentes.md) | Agentes BMad del backend y flujo SDD con Spec Kit del frontend. |
| [`prompts.md`](./prompts.md) | Prompts usados por fase: examen, BMad, SDD, VibeCoding, depuración y auditoría. |
| [`skills.md`](./skills.md) | Skills Spec Kit instalados y skills BMad declarados en el manifiesto. |
| [`mcp-herramientas.md`](./mcp-herramientas.md) | Estado real de MCP y herramientas con sus versiones y usos. |
| [`mcp.example.json`](./mcp.example.json) | Plantilla de configuración MCP para reproducir el flujo con servidores MCP. |

## Resumen

- **Backend con BMad Method v6.12.4:** cinco agentes configurados en `sources/back/_bmad/config.toml` (Mary, John, Sally, Winston y Amelia). La arquitectura fue generada por **Winston (System Architect)** en `sources/back/_bmad-output/planning-artifacts/architecture.md` y la implementación siguió el enfoque test-first de **Amelia (Senior Software Engineer)**.
- **Frontend con SDD (GitHub Spec Kit 1.5.1, integración Copilot):** constitución, especificación, investigación, plan, modelo de datos, contrato de uso, tareas y guía rápida en `sources/front/.specify/` y `sources/front/specs/001-responsive-task-manager/`. Las 38 tareas de `tasks.md` están marcadas como completadas.
- **OAS con VibeCoding:** el contrato `oas/openapi.yaml` (OpenAPI 3.0.3) se generó y validó con `openapi-spec-validator`; cubre los cuatro endpoints, paginación por cursor, errores y seguridad bearer de Cognito.
- **MCP:** no se versionó ni utilizó un servidor MCP externo durante el examen; las acciones se ejecutaron con las herramientas nativas del asistente (lectura/edición de archivos, terminal, búsqueda y HTTP). Se documenta este estado en [`mcp-herramientas.md`](./mcp-herramientas.md) y se incluye una configuración MCP de ejemplo para replicar el flujo.
- **Seguridad:** esta carpeta no contiene secretos, tokens, contraseñas ni el Client Secret de Google.
