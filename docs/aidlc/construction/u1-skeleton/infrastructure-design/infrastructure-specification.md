# Especificación de infraestructura: U1 esqueleto

Este documento traduce a recursos de AWS el diseño no funcional de U1:

- los diseños `security-design.md`, `performance-design.md`, `scalability-design.md`, `reliability-design.md` y `observability-design.md`;
- los componentes lógicos de `logical-components.md` y los componentes de `components.md`;
- los flujos W1-W6 de `functional-spec.md` y los contratos C1-C3 de `contract-summary.md`.

Las respuestas de `infrastructure-design-questions.md` fijan tres puntos: Q1 (dominio propio), Q2 (Terraform de arranque) y Q3 (el DNS ya está en Route 53, en esta cuenta).

Todo vive en una sola cuenta de AWS, la personal del autor, en `us-east-1`. Hay un solo entorno, producción, como pide `team.md`. Los recursos llevan el prefijo `mlc-` y las etiquetas `Project=my-learning-coach` y `Environment=prod`.

## Deployment

| Facet | Choice | Rationale |
|---|---|---|
| Modelo de cómputo | Sin servidores: una función Lambda (Node.js 22, arm64, 512 MB, tiempo máximo 6 s) detrás de una API HTTP | Se cobra solo por uso y no hay costo fijo (NFR3.2). arm64 cuesta un 20 % menos. 512 MB cumple el arranque en frío de ≤2 s (NFR5.3). Los 6 s quedan por debajo del corte de 10 s del cliente (NFR5.5) |
| Topología de red | Pública y gestionada, sin VPC. La entrada es solo la CDN, por HTTPS: `/*` va al bucket de la interfaz y `/api/*` va a la API HTTP | Sin VPC no hay pasarela NAT (unos 32 USD al mes) y se cumple el presupuesto. Un solo origen evita CORS (NFR1.6). La tabla y el servicio de usuarios se alcanzan por los puntos de acceso públicos de AWS, cifrados con TLS |
| Dirección | El subdominio `<APP_SUBDOMAIN>.<DOMAIN_NAME>` de la zona de Route 53 que ya existe en la cuenta (Q1, Q3). Tiene un certificado de ACM validado por DNS y registros alias A y AAAA hacia la CDN | Terraform lo crea todo sin pasos a mano (Q3). El dominio y el subdominio son variables de despliegue, no código |
| Almacenamiento | Una tabla de DynamoDB para los datos y un bucket S3 para los archivos de la interfaz | Ver la tabla de servicios |
| Entornos | Solo producción | `team.md`, sección Deployment |
| Infraestructura como código | Terraform en dos raíces. `infra/bootstrap/` tiene el bucket del estado, el proveedor OIDC de GitHub y el rol del pipeline; el autor lo aplica una vez con sus credenciales (Q2). `infra/app/` tiene el resto y lo aplica el pipeline. El estado está en S3 con bloqueo nativo (`use_lockfile`) | El arranque separado resuelve el problema del huevo y la gallina: el pipeline necesita el rol para existir. Sin tabla de bloqueo (NFR3.2) |
| Tamaño | La función con 512 MB. La tabla en modo bajo demanda. La API con un límite de 10 peticiones por segundo y ráfagas de 20 (NFR3.3) | Uso de un solo usuario, hasta 5.000 peticiones al día (NFR3.1) |

## Infrastructure Services

| Service | Role | Configuration | Notes |
|---|---|---|---|
| CloudFront | cdn | HTTPS obligatorio con TLS 1.2 o superior, HTTP redirige a HTTPS y PriceClass_100. El comportamiento `/*` va al bucket por OAC con caché larga y `index.html` sin caché. El comportamiento `/api/*` va a la API con la política administrada `CachingDisabled` y la política de petición `AllViewerExceptHostHeader`, que reenvía `Authorization` e `Idempotency-Key`. Una política de cabeceras de respuesta añade HSTS, `X-Content-Type-Options`, `Referrer-Policy` y la política de contenido de NFR1.6 (`script-src 'self'` y `connect-src 'self'` más el dominio de Cognito). El enrutado de la SPA lo resuelve una función de CloudFront (evento de petición del visor), asociada solo al comportamiento `/*`. Si la ruta no tiene extensión de archivo, la reescribe a `/index.html`. **No** se usan respuestas de error personalizadas de la distribución, porque afectan a todos los comportamientos y cambiarían los 404 y 403 de la API que define `contract-summary.md` | Sirve NFR1.6, NFR1.11 y NFR5.1. Code Generation incluye una prueba que confirma que `Authorization` llega a la API a través de la CDN. La prueba de humo comprueba que un 404 de la API llega como JSON y no como `index.html` |
| S3 `mlc-web-<cuenta>` | storage | Bloqueo de todo acceso público, cifrado SSE-S3 y versionado activo. Solo la CDN lo lee, por OAC. Las versiones anteriores de los objetos se borran a los 30 días. Los archivos con hash se conservan entre despliegues, y cada despliegue guarda una copia de `index.html` en `releases/<sha>/` | Sirve NFR1.10, NFR1.11 y la vuelta atrás de NFR9.2 |
| ACM | certificate | Un certificado para `<APP_SUBDOMAIN>.<DOMAIN_NAME>` en `us-east-1`, validado por DNS en la zona de Route 53 | La CDN exige certificados en `us-east-1`, la región elegida |
| Route 53 | dns | La zona ya existe (Q3) y se lee como `data`, sin crearla. Terraform agrega el registro de validación y los alias A y AAAA | Cuesta unos 0,50 USD al mes por la zona, si no se pagaba ya |
| API Gateway (API HTTP) | load-balancer | Etapa `$default` con despliegue automático. Las rutas de C1-C3 usan el autorizador JWT, con el emisor del grupo de Cognito y la audiencia del cliente de la app. `GET /api/health` no lleva autorizador. En la etapa `$default` se configura de forma explícita el límite de ruta por defecto (`default_route_settings`): 10 peticiones por segundo con ráfagas de 20. No es un valor por defecto de AWS, que es mucho más alto. El registro de acceso es JSON con solo `requestId`, `routeKey`, `status` y `responseLatency`, y se guarda 14 días. La integración es Lambda con carga v2 y apunta al alias `live` | Sirve NFR1.2, NFR1.12, NFR3.3 y NFR8.6 |
| Lambda `mlc-api` | compute | Node.js 22, arm64, 512 MB y 6 s. Un solo paquete minimizado. Publica versiones, y el alias `live` es el que recibe el tráfico. Terraform y el pipeline se reparten la función así:
- Terraform crea la función con un paquete inicial (el que sale de la compilación del mismo commit), publica la versión 1 y crea el alias `live` apuntando a ella.
- Después, Terraform ignora los cambios del código (`ignore_changes` sobre `filename`, `source_code_hash` y `publish`) y de la versión del alias (`ignore_changes` sobre `function_version`).
- Desde ese momento, solo el pipeline cambia el código y mueve el alias, y Terraform no lo deshace al aplicar. Sus variables de entorno son solo el nombre de la tabla y el nivel de registro, sin secretos. El grupo de registros guarda 14 días. Su rol permite `GetItem`, `PutItem`, `UpdateItem`, `DeleteItem`, `Query`, `TransactWriteItems` y `ConditionCheckItem` solo sobre la tabla y sus índices, y escribir en su propio grupo de registros | Sirve NFR1.7, NFR2.1, NFR5.2 y NFR5.3. No se reserva concurrencia, porque las cuentas nuevas no lo permiten con su cuota inicial. El límite de la API acota el costo |
| DynamoDB `mlc-data` | database | Bajo demanda, con las claves `PK` y `SK` de texto y el esquema de `scalability-design.md`. Tiene recuperación a un punto en el tiempo (35 días), TTL sobre el atributo `expiresAt` (para las claves de idempotencia), protección contra borrado y cifrado administrado por AWS. U1 no tiene índices secundarios; U4 agrega el índice disperso por `closedLocalDay` | Sirve NFR2.2, NFR2.3, NFR2.4, NFR3.2 y NFR3.4. El puntero `ACTIVE_SESSION` guarda la `SK` completa de la sesión (`SESSION#<startedAt>#<sessionId>`), no solo su id, para que una sola lectura llegue a la sesión |
| Cognito (grupo de usuarios) | identity | Registro propio desactivado. Contraseña de 12 caracteres o más, con mayúsculas, minúsculas y números. Plan Lite, gratis para un usuario. Cliente público sin secreto, con los flujos `ALLOW_USER_SRP_AUTH` y `ALLOW_REFRESH_TOKEN_AUTH`. Los tokens de acceso e identidad duran 15 min y el de renovación 30 días. La revocación de tokens está activa. Los errores no revelan si el usuario existe | Sirve NFR1.1, NFR1.3, NFR1.4 y NFR1.5. El usuario único lo crea el autor una vez, según `external-dependency-map.md` |
| SNS `mlc-alerts` | queue | Un tema con una suscripción de correo a la dirección `ALERT_EMAIL`, que se pasa como secreto del pipeline. El autor confirma la suscripción una vez, desde el correo que recibe | Es el destino de las alarmas (Q1 del diseño no funcional) |
| AWS Budgets | cost | Un presupuesto mensual de 5 USD. Avisa al llegar al 60 % previsto (3 USD) y al 100 % real (5 USD), por correo a `ALERT_EMAIL` | Sirve NFR3.1 |
| SSM Parameter Store | config | Parámetros estándar, sin costo: `/mlc/release/current` y `/mlc/release/previous`, con el sha de la interfaz y la versión de la función, en JSON. Terraform los crea con el valor `{"sha":"none","version":"1"}` y luego ignora su valor (`ignore_changes` sobre `value`). El pipeline es el único que los actualiza | La vuelta atrás de NFR9.2 sabe así a qué volver. Ver el primer despliegue en `cicd-pipeline.md` |
| S3 `mlc-tfstate-<cuenta>` (arranque) | storage | Versionado, bloqueo de acceso público, cifrado SSE-S3 y bloqueo nativo de Terraform | Lo crea `infra/bootstrap/` (Q2) |
| IAM: proveedor OIDC y rol `mlc-deploy` (arranque) | identity | El proveedor es `token.actions.githubusercontent.com`. La confianza exige `aud = sts.amazonaws.com` y `sub = repo:<owner>/<repo>:ref:refs/heads/main`. Los permisos se limitan a los servicios de esta tabla y se acotan por servicio:
- **Nombre `mlc-`:** S3, DynamoDB, Lambda, SNS, CloudWatch, Logs y SSM (`/mlc/*`) se limitan por ARN con ese prefijo.
- **Etiqueta `Project=my-learning-coach`:** CloudFront, ACM, Cognito y Budgets no admiten ARN por nombre. Se limitan por la etiqueta en las acciones de modificación y borrado, y se exige la etiqueta al crear (`aws:RequestTag`).
- **Route 53:** solo la zona del dominio, por su ARN de zona.
- **IAM:** solo roles y políticas bajo la ruta `/mlc/`, con un límite de permisos obligatorio. El rol no puede cambiar su propia confianza.

Cuando una acción de solo lectura no admite acotarse (por ejemplo `List*` de CloudFront), se permite con `Resource: *` y se documenta en el código | Sirve NFR1.7. Nunca hay claves de larga duración |

### Costo estimado mensual

| Recurso | Uso supuesto | Costo |
|---|---|---|
| CloudFront, S3, Lambda, API HTTP, DynamoDB, SNS, SSM | Hasta 5.000 peticiones al día y menos de 1 GB | Capas gratuitas o centavos, menos de 0,50 USD |
| Route 53, zona alojada | 1 zona (puede que ya la pagues) | 0,50 USD |
| CloudWatch: 2 alarmas y registros de 14 días | Menos de 1 GB de registros | Dentro de la capa gratuita (10 alarmas) |
| Cognito Lite | 1 usuario activo | 0 USD |
| **Total** | | **Unos 1 USD, por debajo del tope de 5 USD** |

## Shared Infrastructure

| Shared Resource | Owner Unit | Consumer Units | Access Boundary |
|---|---|---|---|
| Tabla `mlc-data` | U1 | U2, U3, U4 | Solo la función `mlc-api` la lee y escribe. Cada unidad usa sus prefijos de `SK` del esquema de `scalability-design.md` |
| Función `mlc-api` y API HTTP | U1 | U2, U3, U4 | Cada unidad agrega módulos y rutas a la misma función y API, detrás del mismo autorizador |
| CDN, bucket, dominio y Cognito | U1 | U2, U3, U4 | Las unidades solo agregan pantallas a la misma interfaz, en los huecos de C6 |
| Tema `mlc-alerts` y alarmas | U1 | U2, U3, U4 | Las alarmas cubren toda la API, sin cambios por unidad |

## Restauración de datos (NFR2.2)

1. Restaurar la tabla a un punto en el tiempo en una tabla nueva `mlc-data-restore-<fecha>`.
2. Comprobar los datos.
3. Cambiar la variable `table_name` de Terraform a la tabla restaurada y desplegar.

La tabla original se conserva hasta confirmar que todo funciona. El procedimiento queda escrito en `infra/README.md`.
