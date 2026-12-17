<!--
Sync Impact Report
Version change: none -> 1.0.0 (initial ratification).
Modified principles: none.
Added sections: Core Principles (five principles), Frontend Constraints,
Development Workflow and Quality Gates, Governance.
Removed sections: none.
Follow-up TODOs: none.
-->

# Task Manager Frontend Constitution

## Core Principles

### I. Responsabilidad única y cambios acotados
Cada archivo y componente DEBE tener una responsabilidad clara. Los cambios
DEBEN resolver el requisito solicitado con la menor modificación coherente;
DEBEN extender el comportamiento antes que reescribir lo existente y NO DEBEN
añadir abstracciones, funciones ni alcance que no se hayan pedido. Esto reduce
regresiones y mantiene el front fácil de evolucionar.

### II. Seguridad e identidad por usuario
El acceso a la aplicación DEBE requerir autenticación de Google mediante
Amazon Cognito. La identidad y el token DEBEN gestionarse a través de un
Provider de sesión; el cliente DEBE llamar únicamente al gateway y nunca al
servicio Go directamente. El front NO DEBE permitir que un usuario consulte o
modifique tareas de otro usuario, ni incluir secretos o confiar en identidad
proporcionada por el cliente como autorización. Estas reglas preservan el
aislamiento de datos definido por el proyecto.

### III. Contratos y dependencias explícitas
Las llamadas HTTP DEBEN encapsularse en un Adapter de la API y respetar
`oas/openapi.yaml`, incluidos rutas, campos, paginación y errores. La lógica
de componentes DEBE depender de contratos pequeños y no acoplarse al
transporte. Implementaciones de prueba del Adapter DEBEN conservar el mismo
contrato observable que la implementación real. Esto permite sustituir
dependencias sin cambiar el comportamiento de la interfaz.

### IV. Comportamiento verificable
Los cambios DEBEN incluir pruebas enfocadas para el comportamiento nuevo o
corregido y ejecutar las pruebas pertinentes antes de considerarse completos.
Las pruebas DEBEN verificar resultados y casos límite relevantes del contrato,
como autenticación, operaciones de tareas y paginación cuando apliquen. Las
pruebas DEBEN aislar dependencias externas sin debilitar las garantías del
contrato real.

### V. Simplicidad, documentación y configuración segura
El código y la interfaz DEBEN usar nombres claros y comentarios en español
solo para explicar decisiones no obvias. Cada función DEBE documentarse en
español con JSDoc que indique qué hace, sus parámetros, su resultado y los
errores que puede producir. La configuración DEBE provenir de variables de
entorno; cada carpeta que las use DEBE incluir un `.env.example` comentado y
cualquier variable nueva DEBE documentarse también en `README.md`. Nunca se
DEBEN incluir secretos ni valores de configuración en el código. La solución
DEBE mantenerse simple para evitar complejidad y exposición innecesarias.

## Restricciones del Frontend

El front DEBE usar React, Vite, Tailwind y Font Awesome, y conservar su
despliegue estático en S3 y CloudFront. DEBE permitir ver, crear, completar y
eliminar tareas; las completadas DEBEN distinguirse visualmente como
tachadas. La lista DEBE admitir scroll infinito usando la paginación por
cursor del gateway. Cada tarea DEBE mostrar su identificador generado, título,
descripción, fecha `dd-mmm-yy` y hora `hh:mm`. Los cambios de UI y datos
DEBEN mantener coherencia con el contrato OpenAPI y las decisiones de
autenticación de este documento.

## Flujo de Desarrollo y Controles de Calidad

Antes de programar, el agente DEBE explicar en palabras sencillas el cambio
que realizará. Cada entrega DEBE mantener la responsabilidad única y las
restricciones anteriores, añadir o actualizar las pruebas directamente
relacionadas y ejecutar el conjunto mínimo que cubra el cambio. Si se agrega
configuración, también DEBE actualizar `.env.example` y `README.md`. Los
revisores DEBEN comprobar el contrato de API, el aislamiento de usuario, la
documentación y los resultados de pruebas relevantes antes de aprobar.

## Governance

Esta constitución complementa las reglas de `AGENTS.md`; ambas DEBEN cumplirse.
Si una decisión de implementación parece entrar en conflicto con ellas, el
cambio DEBE detenerse y aclarar el conflicto antes de continuar.

Para modificar esta constitución se DEBE documentar el impacto, obtener
revisión de los responsables del proyecto y actualizar la versión y la fecha
de enmienda. Se DEBE incrementar MAJOR cuando se elimine o redefina de forma
incompatible un principio; MINOR al añadir principios o ampliar materialmente
las obligaciones; PATCH para aclaraciones y correcciones sin cambio
normativo. Las revisiones de cambios DEBEN verificar el cumplimiento de esta
constitución y de `AGENTS.md`; toda excepción DEBE justificarse y aprobarse
explícitamente antes de implementarse.

**Version**: 1.0.0 | **Ratified**: 2026-12-16 | **Last Amended**: 2026-12-16
