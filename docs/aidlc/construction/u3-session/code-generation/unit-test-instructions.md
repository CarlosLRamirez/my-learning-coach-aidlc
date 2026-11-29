# Instrucciones de pruebas: U3 sesión completa (`u3-session`)

Estas instrucciones acompañan a `code-generation-plan.md`. El método es test-after: se implementa cada capa y luego se escriben y ejecutan sus pruebas (Testing Contract de `team.md`). La estrategia es estándar, con el piso de `mvp`.

## Prerrequisitos documentados

Son los mismos del esqueleto:

- Node.js 22 o superior, y `npm ci` desde la raíz.
- Java 17 o superior, para DynamoDB Local.
- Terraform 1.10 o superior.
- Chromium de Playwright.

No hace falta Docker ni una cuenta de AWS.

## Configuración del ejecutor

Se usan `vitest.config.ts` y `playwright.config.ts` del esqueleto, sin cambios.

- **Pruebas del reloj:** usan temporizadores falsos de Vitest y una versión simulada de `performance.now`.
- **Pruebas de punta a punta:**
  - `page.clock` simula el reloj;
  - `context.setOffline` corta la conexión;
  - dos páginas del mismo contexto hacen de dos pestañas.

## Comandos de esta unidad

Se ejecutan desde la raíz del proyecto, tal como están escritos.

1. Pruebas unitarias del servidor:

   ```bash
   npx vitest run --project api api/test/unit/domain/u3-schemas.test.ts api/test/unit/domain/u3-pomodoro.test.ts api/test/unit/services/u3-sessionsService.test.ts api/test/unit/http/u3-router.test.ts
   ```

2. Pruebas de integración del servidor:

   ```bash
   npx vitest run --project api api/test/integration/u3-sessionsRepo.test.ts api/test/integration/u3-handler.test.ts
   ```

3. Pruebas unitarias de la interfaz:

   ```bash
   npx vitest run --project web web/test/u3/pomodoroClock.test.ts web/test/u3/sessionSync.test.ts web/test/u3/P3Session.test.tsx web/test/u3/resumeBanner.test.tsx web/test/u3/SaveIndicator.test.tsx
   ```

4. Punta a punta con accesibilidad:

   ```bash
   npx playwright test e2e/u3-session.spec.ts
   ```

5. Terraform:

   ```bash
   terraform -chdir=infra/app init -backend=false -input=false
   ```

   ```bash
   terraform -chdir=infra/app test
   ```

6. Regresión de U1 y U2. U3 cambia la sesión, P3, P4 y P1, así que se repiten estas pruebas:

   ```bash
   npx vitest run --project api api/test/integration/sessionsRepo.test.ts api/test/integration/u2-sessions.test.ts api/test/integration/handler.test.ts
   ```

   ```bash
   npx playwright test e2e/u1-skeleton.spec.ts e2e/u2-goals.spec.ts
   ```

## Metas de cobertura

- **Piso del proyecto:** 80 % de líneas sobre `api/src` y `web/src`. Build and Test lo comprueba sobre la suite completa con este comando, que va aparte:

  ```bash
  npx vitest run --coverage
  ```

  Ese umbral no se baja nunca.
- **Terraform:** no tiene cobertura de líneas. Su verificación son las pruebas de `terraform test`.

## Simulaciones

- **DynamoDB:** DynamoDB Local real en las pruebas de integración. Para la carrera entre lectura y escritura, la prueba hace una escritura entre las dos.
- **Interfaz:**
  - `fetch` simulado en las pruebas unitarias.
  - `localStorage` simulado, con una variante que lanza `QuotaExceededError`.
  - En las de punta a punta, la API simulada `e2e/mockApi.ts` se amplía con el dueño, la revisión y los 409, y se usa el `AuthAdapter` falso, que no entra en la compilación de producción.
- **Sonido:** Web Audio simulado en las pruebas unitarias. En las de punta a punta solo se comprueba que el archivo se pide una vez.

## Datos de prueba

- `api/test/fixtures.ts` se amplía con constructoras de:
  - una sesión con dueño y revisión;
  - una sesión en pausa;
  - una sesión descartada.
- Ninguna prueba usa datos reales ni cuentas de AWS.
