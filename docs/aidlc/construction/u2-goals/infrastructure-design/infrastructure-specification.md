# Especificación de infraestructura: U2 metas completas

Este documento traduce a recursos de AWS el diseño no funcional de U2: `security-design.md`, `performance-design.md`, `scalability-design.md`, `reliability-design.md`, `observability-design.md` y `logical-components.md`. Sigue los componentes de `components.md`, los flujos W7 a W12 de `functional-spec.md` y el contrato C2 de `contract-summary.md`.

U2 no crea recursos nuevos ni cambia el costo. Todo se despliega en la infraestructura de U1, en la misma raíz `infra/app/`, la misma cuenta y `us-east-1`. Solo cambian las rutas de la API y una prueba de infraestructura.

## Deployment

| Facet | Choice | Rationale |
|---|---|---|
| Modelo de cómputo | La misma función `mlc-api` (Node.js 22, arm64, 512 MB, 6 s) con los módulos nuevos de Goals | `logical-components.md`: U2 no agrega componentes |
| Topología de red | Sin cambios: la CDN sirve `/*` y `/api/*` en el mismo origen | Las rutas nuevas también van bajo `/api/*` |
| Almacenamiento | La misma tabla `mlc-data`, sin índices secundarios nuevos. Los elementos nuevos `WAITLIST#…`, `WAITLIST_COUNT` y `GOALSTATUS#…` no cambian el esquema de claves | `scalability-design.md` NFR3.6 |
| Entornos | Solo producción | `team.md` |
| Infraestructura como código | Cambia `infra/app/api.tf` (13 rutas nuevas) y `infra/app/tests/app.tftest.hcl` | La misma raíz de U1 |
| Tamaño | Sin cambios | El uso sigue en un solo usuario |

## Infrastructure Services

| Service | Role | Configuration | Notes |
|---|---|---|---|
| API Gateway (API HTTP) | load-balancer | Se agregan 13 rutas, todas con el autorizador JWT del esqueleto y la integración al alias `live`. El límite de 10 rps con ráfagas de 20 queda igual | NFR1.13. Rutas: `PATCH /api/goals/{goalId}`; `POST /api/goals/{goalId}/milestones`; `PATCH` y `DELETE /api/goals/{goalId}/milestones/{milestoneId}`; `POST /api/goals/{goalId}/sources`; `DELETE /api/goals/{goalId}/sources/{sourceId}`; `POST /api/goals/{goalId}/finish`; `POST /api/goals/{goalId}/activate`; `GET /api/goals` (con `status`); `GET` y `POST /api/waitlist`; `DELETE /api/waitlist/{interestId}`; `POST /api/waitlist/{interestId}/activate` |
| Lambda `mlc-api` | compute | Sin cambios de configuración. El rol ya permite `TransactWriteItems`, `ConditionCheckItem`, `Query`, `DeleteItem` y `UpdateItem` sobre la tabla | Las transacciones de `reliability-design.md` (hasta 46 elementos) caben en los permisos actuales |
| DynamoDB `mlc-data` | database | Sin cambios: bajo demanda, recuperación a un punto en el tiempo y TTL | NFR3.6: sin índices secundarios |
| CloudFront y S3 | cdn | Sin cambios. El trozo de P2 es un archivo con hash más, con la misma caché larga | NFR5.9 |

### Costo estimado mensual

Sigue en unos 1 USD (ver la especificación del esqueleto). Las escrituras extra de los elementos de índice son centavos con el uso de un usuario.

## Shared Infrastructure

| Shared Resource | Owner Unit | Consumer Units | Access Boundary |
|---|---|---|---|
| Tabla `mlc-data` | U1 | U2 | U2 escribe solo los prefijos `GOAL#`, `WAITLIST#`, `WAITLIST_COUNT` y `GOALSTATUS#`, y los punteros `ACTIVE_GOAL` y `ACTIVE_SESSION` (este último, solo con `ConditionCheck`) |
| Función `mlc-api` y API HTTP | U1 | U2 | U2 agrega rutas y módulos detrás del mismo autorizador. Cambia `POST /api/sessions` de U1 con la condición de NFR2.10 |
