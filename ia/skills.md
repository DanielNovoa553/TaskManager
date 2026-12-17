# Skills usados

## 1. Skills Spec Kit del frontend (instalados)

Ruta: `sources/front/.github/skills/speckit-*/SKILL.md`. Provienen de GitHub Spec Kit 1.5.1 con integración Copilot (`sources/front/.specify/init-options.json`).

| Skill | Para qué sirve | Uso en el proyecto |
|---|---|---|
| `speckit-constitution` | Crear o actualizar la constitución del proyecto. | Generó `.specify/memory/constitution.md` con cinco principios. |
| `speckit-specify` | Crear la especificación de la feature desde lenguaje natural. | Generó `specs/001-responsive-task-manager/spec.md`. |
| `speckit-clarify` | Hacer hasta 5 preguntas para resolver ambigüedades de la especificación. | Aclaró decisiones de sesión, paginación y móvil. |
| `speckit-plan` | Generar el plan de implementación y los artefactos de diseño. | Generó `plan.md`, `research.md`, `data-model.md`, `contracts/api-usage.md` y `quickstart.md`. |
| `speckit-tasks` | Desglosar el plan en tareas ordenadas por dependencia. | Generó `tasks.md` con 38 tareas. |
| `speckit-implement` | Ejecutar las tareas de `tasks.md`. | Implementó el frontend React, estilos, pruebas y configuración. |
| `speckit-analyze` | Revisar consistencia entre `spec.md`, `plan.md` y `tasks.md`. | Verificación cruzada de la feature. |
| `speckit-converge` | Contrastar el código con la especificación y añadir tareas faltantes. | Comprobación de cierre sin tareas pendientes. |
| `speckit-checklist` | Generar checklists de calidad para requisitos. | Disponible para validaciones adicionales de la feature. |

## 2. Skills BMad declarados (backend)

Ruta del manifiesto: `sources/back/_bmad/_config/skill-manifest.csv`. El proyecto usa BMad Method v6.12.4 y conserva la configuración y los manifiestos en `sources/back/_bmad/`.

| Skill BMad | Rol o propósito | Uso en el proyecto |
|---|---|---|
| `bmad-agent-architect` | Persona de Winston, System Architect. | Diseño del backend y de la infraestructura AWS. |
| `bmad-architecture` | Crear, actualizar o validar el documento de arquitectura. | Base del flujo seguido para `architecture.md`. |
| `bmad-agent-dev` | Persona de Amelia, Senior Software Engineer. | Implementación test-first del gateway y del servicio Go. |
| `bmad-agent-analyst` | Persona de Mary, Business Analyst. | Equipo BMad configurado para análisis de requisitos. |
| `bmad-agent-pm` | Persona de John, Product Manager. | Equipo BMad configurado para priorización y valor. |
| `bmad-agent-ux-designer` | Persona de Sally, UX Designer. | Equipo BMad configurado para criterios de experiencia. |
| `bmad-prd` | Crear o validar un PRD. | Disponible en el manifiesto para planificación. |
| `bmad-create-epics-and-stories` | Dividir requisitos en épicas e historias. | Disponible en el manifiesto para planificación. |
| `bmad-project-context` | Mantener `AGENTS.md` como contexto de agentes. | Relacionado con `AGENTS.md` y `sources/front/AGENTS.md`. |
| `bmad-review` | Revisión con lentes de crítica y casos límite. | Disponible para revisiones de cambios o artefactos. |
| `bmad-party-mode` | Discusión entre varios agentes BMad. | Disponible para sesiones colaborativas. |
| `bmad-help` | Recomendar el siguiente skill según el estado. | Disponible para navegar el flujo BMad. |

> En la copia versionada de `sources/back/_bmad/` están la configuración, el manifiesto de skills y los scripts; los `SKILL.md` de BMad se resuelven desde la instalación BMad que describe el manifiesto. La nota aparece también en `sources/back/_bmad-output/planning-artifacts/architecture.md`.

## 3. Skills de la herramienta de desarrollo

El entorno del asistente permite cargar skills de apoyo para consultar el propio harness de desarrollo; se usaron únicamente para operar el entorno, no forman parte del producto entregado.

## 4. Cómo se invocaron

- **Spec Kit:** cada skill se activó por su nombre (`speckit-*`) y su salida quedó versionada en `sources/front/specs/001-responsive-task-manager/`.
- **BMad:** los agentes se definen en `sources/back/_bmad/config.toml`; las tareas de arquitectura e implementación se documentan en `ia/agentes.md` e `ia/prompts.md`.
- **Trazabilidad:** las reglas comunes están en `AGENTS.md` (raíz y `sources/front/AGENTS.md`).
