# Instrucciones de pruebas: U1 esqueleto (`u1-skeleton`)

Estas instrucciones sirven para el plan de `code-generation-plan.md`. El método es test-after: primero se implementa cada capa y luego se escriben y ejecutan sus pruebas (Testing Contract de `team.md`). La estrategia es estándar, con el piso de `mvp`.

## Prerrequisitos documentados

- Node.js 22 o superior y npm. Desde la raíz: `npm ci`.
- Java 17 o superior. DynamoDB Local (paquete `dynamo-db-local`) lo usa en las pruebas de integración. No hace falta Docker ni una cuenta de AWS.
- Terraform 1.7 o superior, para `terraform test` con `mock_provider`. Tampoco necesita credenciales.
- Navegador de Playwright, que se instala una vez con `npx playwright install chromium`.

## Configuración del ejecutor

- **Vitest:** `vitest.config.ts` en la raíz define dos proyectos:
  - `api`, en Node, con `globalSetup` en `api/test/integration/global-setup.ts`, que levanta DynamoDB Local en un puerto libre y crea la tabla;
  - `web`, en jsdom, con Testing Library.
- **Cobertura:** v8, con umbral de 80 % de líneas sobre `api/src/**` y `web/src/**`, sin contar `web/src/main.tsx` ni `api/src/handler.ts`, que solo arrancan.
- **Playwright:** `playwright.config.ts` compila `e2e/main.e2e.tsx` y lo sirve con `vite preview` en el puerto 4173.
- **Terraform:** las pruebas viven en `infra/app/tests/` y `infra/bootstrap/tests/`.

## Comandos de esta unidad

Se ejecutan desde la raíz del proyecto, tal como están escritos.

1. **Comprobar el ejecutor:** es el primer comando que corre, antes de la primera capa.

   ```bash
   npx vitest run --project api api/test/unit/smoke.test.ts
   ```

2. **Pruebas unitarias del servidor:**

   ```bash
   npx vitest run --project api api/test/unit/smoke.test.ts api/test/unit/domain/schemas.test.ts api/test/unit/domain/rules.test.ts api/test/unit/services/goalsService.test.ts api/test/unit/services/sessionsService.test.ts api/test/unit/services/idempotency.test.ts api/test/unit/http/router.test.ts api/test/unit/http/logger.test.ts
   ```

3. **Pruebas de integración del servidor:** levantan DynamoDB Local.

   ```bash
   npx vitest run --project api api/test/integration/goalsRepo.test.ts api/test/integration/sessionsRepo.test.ts api/test/integration/idempotencyRepo.test.ts api/test/integration/handler.test.ts
   ```

4. **Pruebas unitarias de la interfaz:**

   ```bash
   npx vitest run --project web web/test/client.test.ts web/test/auth.test.ts web/test/P1Home.test.tsx web/test/P2GoalForm.test.tsx web/test/P3Session.test.tsx web/test/P4Close.test.tsx
   ```

5. **Punta a punta con accesibilidad:**

   ```bash
   npx playwright test e2e/u1-skeleton.spec.ts
   ```

6. **Terraform:**

   ```bash
   terraform -chdir=infra/app init -backend=false
   ```

   ```bash
   terraform -chdir=infra/app test
   ```

   ```bash
   terraform -chdir=infra/bootstrap init -backend=false
   ```

   ```bash
   terraform -chdir=infra/bootstrap test
   ```

## Metas de cobertura

- **Piso del proyecto:** 80 % de líneas sobre `api/src` y `web/src` (piso de `mvp` en `team.md`). Es un piso de todo el proyecto, y Build and Test lo comprueba sobre la suite completa con este comando aparte:

  ```bash
  npx vitest run --coverage
  ```

  Los comandos 2 a 4 de esta unidad no juzgan ese piso. Si el comando de cobertura sale con error solo por el umbral, con todas las pruebas en verde, se anota así en los resultados y no cuenta como prueba fallida. El umbral no se baja nunca.
- **Terraform:** no tiene herramienta de cobertura de líneas. Su verificación son las 10 pruebas de `terraform test`, que no aportan cifra.

## Simulaciones

- **DynamoDB:**
  - Las pruebas de integración usan DynamoDB Local real, no simulaciones.
  - Las pruebas unitarias de los servicios reciben repositorios falsos por inyección, sin `aws-sdk-client-mock` salvo en `router.test.ts`.
  - Para comprobar que nunca se recorre la tabla, se espía el cliente y no debe haber ningún comando `Scan`.
- **Cognito:**
  - En las pruebas unitarias, `amazon-cognito-identity-js` se simula con `vi.mock`.
  - En las de punta a punta se usa el `AuthAdapter` falso de `e2e/main.e2e.tsx`, que no entra en la compilación de producción. CI lo comprueba buscando la marca `E2E_FAKE_AUTH` en `web/dist`.
- **API en la interfaz:**
  - Las pruebas unitarias usan `fetch` simulado y temporizadores falsos de Vitest, para los reintentos y el corte de 10 s.
  - Las de punta a punta usan `page.route`, con respuestas según C1-C3 de `contract-summary.md`.
- **Reloj:** `P4Close` usa `performance.now`, que se simula con temporizadores falsos.

## Datos de prueba

- `api/test/fixtures.ts` tiene las constructoras de meta (con 4 hitos), sesión activa, sesión cerrada y clave de idempotencia.
- Cada prueba de integración trabaja en una tabla con un nombre único (`mlc-data-test-<uuid>`), que se crea en `beforeAll` y se borra en `afterAll`. Así las pruebas no se pisan entre sí.
- Ninguna prueba usa datos reales ni cuentas de AWS.
