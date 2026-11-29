# Instrucciones de pruebas: U2 metas completas (`u2-goals`)

Estas instrucciones sirven para el plan de `code-generation-plan.md`. El método es test-after: primero se implementa cada capa y luego se escriben y ejecutan sus pruebas (Testing Contract de `team.md`). La estrategia es estándar, con el piso de `mvp`.

## Prerrequisitos documentados

Son los mismos del esqueleto:

- Node.js 22 o superior y `npm ci` desde la raíz.
- Java 17 o superior, para DynamoDB Local.
- Terraform 1.10 o superior.
- Chromium de Playwright, que se instala una vez con `npx playwright install chromium`.

No hace falta Docker ni una cuenta de AWS.

## Configuración del ejecutor

- **Vitest:** se usa el `vitest.config.ts` del esqueleto, sin cambios. Los proyectos `api` y `web` toman los archivos nuevos por su ruta.
- **DynamoDB Local:** lo levanta el mismo `api/test/integration/global-setup.ts`.
- **Playwright:** `playwright.config.ts` del esqueleto.

## Comandos de esta unidad

Se ejecutan desde la raíz del proyecto, tal como están escritos.

1. **Pruebas unitarias del servidor:**

   ```bash
   npx vitest run --project api api/test/unit/domain/u2-schemas.test.ts api/test/unit/domain/u2-rules.test.ts api/test/unit/services/u2-goalsService.test.ts api/test/unit/services/u2-waitlistService.test.ts api/test/unit/services/u2-sessionsService.test.ts api/test/unit/http/u2-router.test.ts
   ```

2. **Pruebas de integración del servidor:**

   ```bash
   npx vitest run --project api api/test/integration/u2-goalsRepo.test.ts api/test/integration/u2-waitlist.test.ts api/test/integration/u2-sessions.test.ts api/test/integration/handler.test.ts
   ```

3. **Pruebas unitarias de la interfaz:**

   ```bash
   npx vitest run --project web web/test/u2/P2Goals.test.tsx web/test/u2/ConfirmDialog.test.tsx web/test/u2/slots.test.tsx web/test/u2/errors.test.ts
   ```

4. **Punta a punta con accesibilidad:**

   ```bash
   npx playwright test e2e/u2-goals.spec.ts
   ```

5. **Terraform:**

   ```bash
   terraform -chdir=infra/app init -backend=false -input=false
   ```

   ```bash
   terraform -chdir=infra/app test
   ```

6. **Regresión del esqueleto:** U2 cambia el inicio y el cierre de sesión, así que se vuelven a correr las pruebas de U1.

   ```bash
   npx vitest run --project api api/test/unit/services/sessionsService.test.ts api/test/integration/sessionsRepo.test.ts
   ```

   ```bash
   npx playwright test e2e/u1-skeleton.spec.ts
   ```

## Metas de cobertura

- **Piso del proyecto:** 80 % de líneas sobre `api/src` y `web/src` (piso de `mvp` en `team.md`). Build and Test lo comprueba sobre la suite completa con este comando aparte:

  ```bash
  npx vitest run --coverage
  ```

  Los comandos de esta unidad no juzgan ese piso. El umbral no se baja nunca.
- **Terraform:** no tiene cobertura de líneas. Su verificación son las pruebas de `terraform test`.

## Simulaciones

- **DynamoDB:**
  - Las pruebas de integración usan DynamoDB Local real, con una tabla por archivo de prueba, como en el esqueleto.
  - Las de servicios reciben repositorios falsos.
  - Las carreras se simulan con dos transacciones en paralelo contra DynamoDB Local.
- **Interfaz:**
  - En las pruebas unitarias, `fetch` está simulado.
  - En las de punta a punta, la API se simula con `e2e/mockApi.ts` ampliado y la entrada usa el `AuthAdapter` falso del esqueleto, que no entra en la compilación de producción.

## Datos de prueba

- `api/test/fixtures.ts` se amplía con constructoras de:
  - una meta con N hitos, de los cuales M están completados;
  - una meta en espera;
  - una meta terminada;
  - un interés;
  - una meta creada desde un interés, sin definición ni fecha.
- Ninguna prueba usa datos reales ni cuentas de AWS.
