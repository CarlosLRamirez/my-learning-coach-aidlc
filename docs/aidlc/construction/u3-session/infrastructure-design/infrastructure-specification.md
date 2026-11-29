# Especificación de infraestructura: U3 sesión completa

Este documento traduce a recursos de AWS el diseño no funcional de U3: `security-design.md`, `performance-design.md`, `scalability-design.md`, `reliability-design.md`, `observability-design.md` y `logical-components.md`. Lo hace sobre los componentes de `components.md`, los flujos W13 a W17 de `functional-spec.md` y el contrato C3 de `contract-summary.md`.

U3 no crea recursos nuevos ni agrega rutas. Todas las rutas que usa ya existen desde el esqueleto: `PATCH /api/sessions/{id}`, `POST /api/sessions`, `POST /api/sessions/{id}/discard` y `GET /api/sessions/active`. Lo que cambia es código de la función y de la interfaz, más un archivo de sonido que sirve la CDN.

## Deployment

| Facet | Choice | Rationale |
|---|---|---|
| Modelo de cómputo | La misma función `mlc-api`, con el algoritmo de `PATCH` de `reliability-design.md` (lectura fuerte y un `UpdateItem` condicional) | No agrega componentes |
| Topología de red | Sin cambios | Mismo origen para la interfaz, la API y el sonido |
| Almacenamiento | La misma tabla `mlc-data`. La sesión agrega atributos (`paused`, `pauseReason`, `ownerTabId`, `revision`, `lastSaveKey`, `discardedAt`); no cambia el esquema de claves | `scalability-design.md` NFR3.10 |
| Entornos | Solo producción | `team.md` |
| Infraestructura como código | Sin cambios en `infra/app/`. Las rutas ya existen y los permisos de la función ya incluyen `GetItem` y `UpdateItem` | `infrastructure-specification.md` del esqueleto |
| Tamaño | Sin cambios | Un usuario |

## Infrastructure Services

| Service | Role | Configuration | Notes |
|---|---|---|---|
| CloudFront y S3 | cdn | Sin cambios. Sirven el trozo de P3 y `sounds/phase.ogg` (de 20 KB como máximo) con la caché larga de los archivos estáticos | El sonido se sube con el mismo paso de despliegue de la interfaz |
| API HTTP | load-balancer | Sin cambios. El límite de 10 peticiones por segundo con ráfagas de 20 cubre de sobra un guardado cada 4 s | NFR3.8 |
| Lambda `mlc-api` | compute | Sin cambios de configuración | El `PATCH` hace una lectura y una escritura, igual que antes |
| DynamoDB `mlc-data` | database | Sin cambios: bajo demanda, con recuperación a un punto en el tiempo y TTL | Las claves `IDEMP#` de descartar y cerrar siguen con TTL de 24 h |

### Costo estimado mensual

| Escenario | U3 | Total con la base |
|---|---|---|
| Uso realista (unas 2.000 peticiones al día) | unos 0,50 USD | unos 1,50 USD |
| Peor caso (`scalability-design.md` NFR3.8) | unos 1,75 USD | unos 2,75 USD |

Las alertas del presupuesto (3 USD previstos y 5 USD reales) siguen como salvaguarda.

## Shared Infrastructure

| Shared Resource | Owner Unit | Consumer Units | Access Boundary |
|---|---|---|---|
| Tabla `mlc-data`: elemento de sesión, `ACTIVE_SESSION` e `IDEMP#` | U1 | U3 | U3 escribe solo sus atributos nuevos de la sesión y, al descartar, borra `ACTIVE_SESSION`. No toca `LAST_CLOSED` ni los prefijos de U2 |
| Función `mlc-api` y rutas de C3 | U1 | U3 | U3 cambia la lógica de `PATCH`, `POST /api/sessions` y `discard` detrás del mismo autorizador |
