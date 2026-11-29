# Instrucciones de pruebas de integración: My Learning Coach (MVP)

La estrategia es estándar, así que este archivo cubre las fronteras clave entre unidades. Las pruebas ya existen en el código; aquí se dice cuáles son, qué frontera cubren y cómo correrlas. Se ejecutan desde la raíz del proyecto.

## Configuración

- Las pruebas usan Vitest con DynamoDB Local real (`dynamo-db-local`, que necesita Java), levantado por `api/test/integration/global-setup.ts`.
- Cada archivo usa su propia tabla, con nombre único, que se crea al empezar y se borra al terminar.
- Las de punta a punta usan Playwright con Chromium real, contra la API simulada de `e2e/mockApi.ts`. Esa API simula C1 a C4 con estado y usa las mismas funciones puras del servidor para el avance.

## Fronteras entre unidades y sus pruebas

| Frontera | Contrato | Prueba |
|---|---|---|
| Cierre de sesión que marca hitos en la misma transacción (U1, U2) | C3 y C5 | `api/test/integration/u2-sessions.test.ts`, `handler.test.ts` |
| Iniciar una sesión mientras se cambia de meta: gana una sola de las dos operaciones (U2, U3) | C2 y C3 | `api/test/integration/u2-sessions.test.ts` |
| Dueño y revisión de la sesión entre pestañas (U3) sobre el cierre de U1 | C3 | `api/test/integration/u3-sessionsRepo.test.ts`, `u3-handler.test.ts` |
| Registro `CLOSED#` del cierre leído por Progress con lectura fuerte (U1, U4) | C3, C4 y C5 | `api/test/integration/u4-progress.test.ts` |
| Hitos de las metas terminadas (U2, U4) | C2 | `api/test/integration/u4-goals.test.ts` |
| Recorrido completo por el handler (W1 a W22) | C1 a C4 | `api/test/integration/handler.test.ts` |
| Rutas de la infraestructura frente a las rutas del código | API HTTP y router | `infra/app/tests/app.tftest.hcl` (`u4_api_routes_match_the_router_routes_json`) |
| Pantallas de punta a punta por unidad, en Chromium | P0 a P5 | `e2e/u1-skeleton.spec.ts`, `u2-goals.spec.ts`, `u3-session.spec.ts`, `u4-progress.spec.ts` |

## Cómo ejecutarlas

```bash
npx vitest run --project api api/test/integration
```

```bash
npx playwright test
```

```bash
terraform -chdir=infra/app init -backend=false -input=false
```

```bash
terraform -chdir=infra/app test
```

## Cobertura esperada

- Las pruebas de integración entran en la cobertura del proyecto, con un piso del 80 % de líneas en la suite completa.
- Lo que no puede cubrirse en local queda para la app desplegada: la autorización real de Cognito, la latencia real de la API y las alarmas disparándose. Ver la matriz de `build-and-test-summary.md`.
