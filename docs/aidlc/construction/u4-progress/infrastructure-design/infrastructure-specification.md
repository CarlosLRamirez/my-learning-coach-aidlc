# Especificación de infraestructura: U4 avance

Este documento traduce a recursos de AWS el diseño no funcional de U4:

- `security-design.md`, `performance-design.md`, `scalability-design.md`, `reliability-design.md` y `observability-design.md`;
- `logical-components.md`.

Se apoya en los componentes de `components.md`, en los flujos W18 a W22 de `functional-spec.md` y en los contratos C2, C4 y C5 de `contract-summary.md`.

U4 no crea recursos nuevos. Solo agrega rutas a la API HTTP, en la misma raíz `infra/app/`. Al revisar las rutas declaradas en `infra/app/api.tf` apareció un hueco de U3:

- **Ruta de descarte:** `POST /api/sessions/{id}/discard` nunca se declaró, aunque el diseño de infraestructura de U3 lo daba por hecho.
- **Por qué no se notó:** las pruebas de U3 llaman a la función directamente, sin pasar por API Gateway.
- **Qué haría en producción:** "Descartar sesión" respondería 404.

U4 agrega esa ruta junto con las suyas, y una prueba que compara las rutas declaradas con las del router de la función.

## Deployment

| Facet | Choice | Rationale |
|---|---|---|
| Modelo de cómputo | La misma función `mlc-api` con el módulo Progress | Sin componentes nuevos (`logical-components.md`) |
| Topología de red | Sin cambios | Mismo origen |
| Almacenamiento | La misma tabla `mlc-data`, con los elementos nuevos `CLOSED#…` y `PROGRESS_BACKFILLED` y sin índices secundarios | `scalability-design.md` |
| Entornos | Solo producción | `team.md` |
| Infraestructura como código | `infra/app/api.tf` agrega `u4_api_routes`, con 3 rutas. `infra/app/tests/app.tftest.hcl` agrega la comprobación de que las rutas coinciden con el router | Ver la tabla siguiente |
| Tamaño | Sin cambios | Un usuario |

## Infrastructure Services

| Service | Role | Configuration | Notes |
|---|---|---|---|
| API Gateway (API HTTP) | load-balancer | Se agregan 3 rutas, todas con el autorizador JWT y la integración al alias `live`: `GET /api/progress`, `GET /api/goals/{goalId}` y `POST /api/sessions/{id}/discard`. El total pasa de 22 a 25 | NFR1.22. La ruta de descarte corrige el hueco de U3 |
| Lambda `mlc-api` | compute | Sin cambios. El rol ya permite `Query`, `PutItem` y `TransactWriteItems` | El registro `CLOSED#` viaja dentro de la transacción del cierre |
| DynamoDB `mlc-data` | database | Sin cambios | NFR3.13 |
| CloudFront y S3 | cdn | Sin cambios. Se sirve el trozo de P5 | NFR5.17 |

### Costo estimado mensual

U4 suma menos de 0,01 USD al mes (`scalability-design.md`). El total sigue en unos 1,50 USD con uso realista y unos 2,75 USD en el peor caso.

## Shared Infrastructure

| Shared Resource | Owner Unit | Consumer Units | Access Boundary |
|---|---|---|---|
| Tabla `mlc-data` | U1 | U4 | Progress solo lee `CLOSED#` a través de StudySession (C5). StudySession escribe `CLOSED#` en el cierre y `PROGRESS_BACKFILLED` una sola vez |
| API HTTP | U1 | U3, U4 | U4 declara 3 rutas, entre ellas la de descarte de U3, que faltaba |
