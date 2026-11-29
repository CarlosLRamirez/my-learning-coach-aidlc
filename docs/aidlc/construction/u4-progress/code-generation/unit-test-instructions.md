# Instrucciones de pruebas: U4 avance (`u4-progress`)

Estas instrucciones acompañan a `code-generation-plan.md`. La metodología es test-after: primero se implementa cada capa y después se escriben y ejecutan sus pruebas (Testing Contract de `team.md`). La estrategia es estándar, con el piso de `mvp`.

## Prerrequisitos documentados

Son los mismos del esqueleto:

- Node.js 22 o superior y `npm ci` en la raíz;
- Java 17 o superior, para DynamoDB Local;
- Terraform 1.10 o superior;
- Chromium de Playwright.

## Configuración del ejecutor

Son los `vitest.config.ts` y `playwright.config.ts` del esqueleto, sin cambios.

- Las pruebas de fechas fijan la zona horaria con `process.env.TZ` dentro de cada prueba, por ejemplo `America/Mexico_City` y `Europe/Madrid`.
- Las de punta a punta usan `page.clock`.

## Comandos de esta unidad

Desde la raíz del proyecto, tal como están escritos:

1. Pruebas unitarias del servidor:

   ```bash
   npx vitest run --project api api/test/unit/domain/u4-plant.test.ts api/test/unit/domain/u4-days.test.ts api/test/unit/services/u4-progressService.test.ts api/test/unit/http/u4-router.test.ts
   ```

2. Pruebas de integración del servidor:

   ```bash
   npx vitest run --project api api/test/integration/u4-progress.test.ts api/test/integration/u4-goals.test.ts
   ```

3. Pruebas unitarias de la interfaz:

   ```bash
   npx vitest run --project web web/test/u4/PlantFigure.test.tsx web/test/u4/StudyGrid.test.tsx web/test/u4/P5Result.test.tsx web/test/u4/FinishedGoals.test.tsx
   ```

4. Punta a punta con accesibilidad:

   ```bash
   npx playwright test e2e/u4-progress.spec.ts
   ```

5. Terraform:

   ```bash
   terraform -chdir=infra/app init -backend=false -input=false
   ```

   ```bash
   terraform -chdir=infra/app test
   ```

6. Regresión de U1 a U3. U4 cambia el cierre, la salida de P4 y las rutas, así que se repiten estas pruebas:

   ```bash
   npx vitest run --project api api/test/integration/sessionsRepo.test.ts api/test/integration/u2-sessions.test.ts api/test/integration/u3-sessionsRepo.test.ts api/test/integration/handler.test.ts
   ```

   ```bash
   npx playwright test e2e/u1-skeleton.spec.ts e2e/u2-goals.spec.ts e2e/u3-session.spec.ts
   ```

## Metas de cobertura

- **Piso del proyecto:** 80 % de líneas sobre `api/src` y `web/src`. Build and Test lo comprueba sobre la suite completa con `npx vitest run --coverage`, en un comando aparte. El umbral nunca se baja.
- **Terraform:** no tiene cobertura de líneas.

## Simulaciones

- **DynamoDB:** DynamoDB Local real.
  - Para medir que no se leen las notas, la prueba espía el cliente y suma el tamaño de lo devuelto.
  - Para el relleno, la prueba escribe sesiones completadas sin su registro `CLOSED#`.
- **Interfaz:** `fetch` simulado. En las de punta a punta se usan `e2e/mockApi.ts` ampliado y el `AuthAdapter` falso, que no entra en la compilación de producción.

## Datos de prueba

- `api/test/fixtures.ts` se amplía con una constructora de historiales de sesiones: días, si se cumplió la meta, descartadas y zona horaria.
- Ninguna prueba usa datos reales ni cuentas de AWS.
