# Quickstart de validación

## Requisitos

- Node.js 24 LTS y npm.
- Un User Pool de Cognito con proveedor Google, cliente de navegador público
  sin secreto, autorización por código con PKCE y callback/logout URLs para
  el entorno local y la distribución CloudFront.
- URL base del gateway configurada para aceptar el origen local.

El App Client para navegador no debe contener un secreto. La configuración
del proveedor Google y de las URLs de callback se administra en Cognito; el
front solo recibe identificadores y URLs públicos. `.env.example` documenta
`VITE_API_BASE_URL`, `VITE_COGNITO_USER_POOL_ID`,
`VITE_COGNITO_USER_POOL_CLIENT_ID`, `VITE_COGNITO_DOMAIN`,
`VITE_COGNITO_REDIRECT_SIGN_IN`, `VITE_COGNITO_REDIRECT_SIGN_OUT` y
`VITE_COGNITO_OAUTH_SCOPES=openid,email,profile,aws.cognito.signin.user.admin`.

## Configuración local

Desde PowerShell, en `sources/front`:

```powershell
Copy-Item .env.example .env
# Completar .env con los identificadores públicos de Cognito,
# las URLs de redirección y la URL base del gateway.
npm ci
npm run dev
```

Abrir la URL local que imprime Vite, iniciar sesión con Google y comprobar
que el nombre, correo y tareas corresponden a la cuenta autenticada.

## Validación automatizada

```powershell
npm test
npx playwright install chromium
npm run test:e2e
npm run build
```

`npx playwright install chromium` se ejecuta una vez por máquina después de
instalar dependencias para descargar el navegador de prueba.

Resultados esperados:

- Las pruebas unitarias y de componentes verifican Provider de sesión,
  Adapter GraphQL, estados de carga/vacío/error, validaciones y transiciones.
- Las pruebas de navegador cubren inicio de sesión simulado para pruebas,
  gestión de tareas y tamaños móviles sin habilitar un modo de autenticación
  simulado en el build de producción.
- Las pruebas de accesibilidad verifican foco visible, anuncios de estado,
  etiquetas de acciones con iconos y movimiento reducido.
- Las pruebas de paginación usan más de una página, verifican ausencia de
  duplicados, fallo y reintento, y confirman que el observador deja de pedir
  páginas al llegar al final.
- La compilación de producción termina correctamente y genera archivos
  estáticos en `dist/`.

## Despliegue de validación

Publicar el contenido de `dist/` en el bucket S3 privado asociado a la
distribución CloudFront del entorno. Verificar inicio de sesión y flujos de
tareas desde el dominio HTTPS de CloudFront. La configuración del bucket,
OAC, distribución, proveedor Google y callbacks se mantiene fuera de los
artefactos estáticos; no se incluyen credenciales en el repositorio ni en
los archivos compilados.
