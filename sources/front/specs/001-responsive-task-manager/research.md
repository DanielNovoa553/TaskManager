# Investigación y decisiones técnicas

## 1. Inicio de sesión Google mediante Cognito

**Decisión**: usar la versión soportada de la biblioteca web AWS Amplify Auth solo como cliente
para el User Pool Cognito ya previsto. Redirigir al Managed Login de Cognito
con Google como proveedor, usando autorización por código y PKCE. El cliente
de navegador es público y no contiene secreto; Cognito almacena la
configuración confidencial del proveedor Google. Registrar callbacks HTTPS
para CloudFront y `localhost` únicamente para desarrollo.

**Razonamiento**: Cognito recomienda el flujo de autorización por código para
aplicaciones web y permite dirigir el inicio al proveedor externo Google.
Amplify encapsula redirección, recuperación de sesión y atributos de usuario,
lo que encaja con el Provider requerido sin añadir una implementación OAuth
propia.

**Alternativas consideradas**: implementar manualmente el flujo OAuth/OIDC
añadiría lógica de callback, `state`, PKCE y sesión que el SDK ya ofrece.
Usar solo el Managed Login sin biblioteca deja al front responsable del
intercambio y la gestión de tokens.

**Fuentes**:
[Cognito app clients](https://docs.aws.amazon.com/cognito/latest/developerguide/user-pool-settings-client-apps.html),
[Cognito authorization endpoint](https://docs.aws.amazon.com/cognito/latest/developerguide/authorization-endpoint.html),
[Amplify external identity provider](https://docs.amplify.aws/react/frontend/auth/sign-in/#sign-in-with-an-external-identity-provider).

## 2. Tipo de token enviado al gateway

**Decisión**: obtener y enviar el **ID token** de Cognito como bearer porque
el gateway de este repositorio valida `token_use=id` y el contrato describe
un ID token. No enviar el `sub` ni `X-User-Id` como credencial aparte. No
registrar ni mostrar el token.

**Razonamiento y riesgo**: la guía general de Amplify/AWS distingue el ID
token (atributos de identidad) del access token (autorización de recursos) y
recomienda no usar el ID token para autorizar recursos. El gateway actual,
sin embargo, espera explícitamente `token_use=id`; cambiarlo a access tokens
requeriría modificar y revisar el gateway y su contrato de autenticación,
fuera del alcance de este front. El ID token puede contener PII, por lo que el
cliente solo debe entregarlo al gateway confiable sobre HTTPS y el gateway no
debe escribirlo en logs. Mantener como seguimiento de seguridad una revisión
conjunta para migrar a access tokens con scopes si se decide alinear el
gateway con esa recomendación general.

**Almacenamiento**: Amplify usa `localStorage` de forma predeterminada. Se
configurará su almacén de tokens como `sessionStorage` para evitar que la
sesión persista entre sesiones del navegador. Esto reduce persistencia, pero
no protege los tokens frente a código malicioso ejecutado en el origen.

**Fuentes**:
[Amplify tokens and credentials](https://docs.amplify.aws/react/build-a-backend/auth/concepts/tokens-and-credentials/),
[Cognito token verification](https://docs.aws.amazon.com/cognito/latest/developerguide/amazon-cognito-user-pools-using-tokens-verifying-a-jwt.html).

## 3. Variables de entorno del frontend

**Decisión**: usar variables `VITE_*` solo para valores públicos requeridos
por la SPA: URL base del gateway, User Pool, App Client, dominio Cognito,
URLs de redirección y scopes OAuth (`openid,email,profile,aws.cognito.signin.user.admin`). Documentarlas en
`sources/front/.env.example` y en README; no incluir credenciales, secretos de
Google ni claves de AWS.

**Razonamiento**: Vite incorpora estas variables en el bundle en tiempo de
compilación. Por tanto, cualquier variable accesible desde el navegador debe
tratarse como información pública. La autorización se mantiene en Cognito y
en el gateway, no en secretos del build.

**Alternativas consideradas**: configuración runtime alojada fuera del bundle
permitiría promover el mismo artefacto entre entornos, pero requiere un
documento o servicio adicional; no se justifica para el alcance actual.

**Fuente**:
[Vite env variables and modes](https://vite.dev/guide/env-and-mode).

## 4. Scroll infinito con `IntersectionObserver`

**Decisión**: observar un único centinela al final de la lista; pedir la
siguiente página solo cuando intersecta, hay `nextCursor` y no existe otra
petición activa para ese cursor. Desconectar el observador al desmontar o
cuando cambien las condiciones. Usar `rootMargin` positivo para solicitar la
página antes de alcanzar el final y conservar un botón «Cargar más» como
alternativa accesible y reintento tras error.

**Razonamiento**: la API nativa está ampliamente disponible y está diseñada
para casos de scroll infinito. Su callback puede ejecutarse al empezar a
observar, por lo que el control de cursor y carga evita solicitudes
duplicadas. Una alternativa manual permite continuar si el observador no está
disponible o si la carga automática falla.

**Alternativas consideradas**: escuchar cada evento `scroll` y medir
geometría agrega trabajo en el hilo principal; una dependencia externa no
aporta valor frente a la API nativa solicitada.

**Fuentes**:
[MDN Intersection Observer API](https://developer.mozilla.org/en-US/docs/Web/API/Intersection_Observer_API),
[MDN disconnect](https://developer.mozilla.org/en-US/docs/Web/API/IntersectionObserver/disconnect),
[React useEffect](https://react.dev/reference/react/useEffect).

## 5. Accesibilidad y movimiento

**Decisión**: usar controles semánticos, foco visible y texto accesible para
estados de carga/error; los iconos decorativos no sustituyen etiquetas.
Respetar `prefers-reduced-motion` y limitar las transiciones solicitadas a
150–250 ms. La alternativa «Cargar más» mantiene la paginación operable sin
scroll automático.

**Fuentes**:
[Tailwind focus states](https://tailwindcss.com/docs/hover-focus-and-other-states),
[Font Awesome accessibility](https://docs.fontawesome.com/web/dig-deeper/accessibility),
[MDN prefers-reduced-motion](https://developer.mozilla.org/en-US/docs/Web/CSS/@media/prefers-reduced-motion).

## 6. Publicación estática en S3 y CloudFront

**Decisión**: generar archivos estáticos en `dist/`, alojarlos en un bucket S3
privado como origen S3 normal y conceder lectura únicamente a la distribución
CloudFront mediante Origin Access Control (OAC) con firma de solicitudes
activa. Usar HTTPS; establecer `index.html` como objeto raíz y TTL breve para
HTML y largo para assets con nombre versionado. Los callbacks OAuth devuelven
a la raíz de la SPA; no se añade una reescritura general de errores que pueda
ocultar recursos inexistentes.

**Razonamiento**: AWS recomienda OAC y restringir la política del bucket a la
distribución. El endpoint de sitio web de S3 no soporta OAC. Al no haber rutas
profundas de cliente en el alcance inicial, basta el objeto raíz y no se
necesita convertir cada 403/404 en `index.html`.

**Alternativas consideradas**: bucket público o endpoint website exponen el
origen directamente o impiden usar OAC; reescritura SPA general podría
devolver HTML ante errores de assets.

**Fuente**:
[CloudFront OAC for S3](https://docs.aws.amazon.com/AmazonCloudFront/latest/DeveloperGuide/private-content-restricting-access-to-s3.html),
[CloudFront default root object](https://docs.aws.amazon.com/AmazonCloudFront/latest/DeveloperGuide/DefaultRootObject.html).

## 7. Validación

**Decisión**: Vitest y React Testing Library para estados, Provider y
componentes; MSW para simular el contrato HTTP; Playwright para flujos de
navegador en anchuras móvil y escritorio. Los tests simulan el Provider solo
en el arnés de prueba y no agregan un modo de autenticación falso al build.

**Razonamiento**: estas capas comprueban contrato y UX sin requerir cuentas de
Cognito, credenciales AWS ni una tabla real. Los flujos reales de Cognito y
CloudFront se comprueban manualmente en un entorno con los callbacks y
recursos configurados.

**Alternativa considerada**: ejecutar todas las pruebas contra servicios AWS
reales aumenta costo, dependencia de red y riesgo de usar datos de usuario
sin mejorar la cobertura repetible de la interfaz.
