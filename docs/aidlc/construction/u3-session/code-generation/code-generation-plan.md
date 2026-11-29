# Plan de generación de código: U3 sesión completa (`u3-session`)

## Summary

- Builds: el Pomodoro (fases, pausa, aviso con sonido y "¿Sigues ahí?"), el autoguardado con búfer sin conexión y dueño por pestaña, retomar una sesión a medias, descartar, no perder lo escrito si vence la sesión y el nombre de la fuente en P3
- Touches: `api/src/` (servicio, repositorio, esquemas y router de sesiones), `web/src/` (P3, `pomodoroClock`, `sessionSync`, `SaveIndicator` y el espacio `resumeBanner` de P1), `web/public/sounds/`, `e2e/`, `.github/workflows/ci.yml`, `scripts/`, `infra/app/monitoring.tf`, `infra/README.md`
- Tests: unas 100 pruebas: 60 unitarias (Vitest), 16 de integración contra DynamoDB Local, 10 de punta a punta con accesibilidad y 2 de Terraform nuevas
- Adds: 1 elemento de datos que no pide ningún requisito: `version` en la respuesta de `GET /api/health`; ver Assumptions

## Contexto

**Insumos:**

- **Historias:** US1.2, US4.1, US4.2, US4.3, US5.2 y US7.1 (`unit-of-work-story-map.md`).
- **Diseño funcional:** `functional-spec.md` (W13 a W17), `entities.md` y `rules.md` (BR9.1 a BR12.3).
- **Contrato:** C3 y C6 de `contract-summary.md`.
- **Diseño no funcional:**
  - `reliability-design.md`, con el ciclo de guardado, el algoritmo de `PATCH` y los 409;
  - `security-design.md`, con el búfer y el texto no guardado;
  - `performance-design.md`, `scalability-design.md` y `observability-design.md`.
- **Infraestructura:** `infrastructure-specification.md`, sin recursos nuevos.
- **Base:** el código aprobado de U1 y U2. Este plan lo amplía, no lo duplica.
- **Orden de pruebas:** test-after, según el Testing Contract de `team.md`.
- **Volumen:** estrategia estándar, con un piso del 80 % de líneas sobre todo el proyecto.

**Pendientes que este plan cierra:**

1. **De U2 (AC3.2.3):** P3 muestra el nombre de la fuente (BR11.5), con `sourceName` resuelto por el servidor.
2. **De U2:** `ci.yml` corre `npx playwright test`, con todas las pruebas de punta a punta (NFR7.3).
3. **De la revisión de infraestructura, prueba de humo:** el 401 de `PATCH` sin token lo responde el autorizador sin llegar a la función. Por eso la prueba de humo compara además el `version` que devuelve `GET /api/health`, que sí pasa por la función, con la versión que se acaba de publicar. Si no coinciden, se hace la vuelta atrás automática.
4. **De la revisión de infraestructura, latencia del autoguardado:** se agrega una alarma `mlc-autosave-p95`. Usa un filtro de métricas sobre `durationMs` de `sessions.autosave` y salta con un p95 de más de 1.000 ms en 15 min con al menos 5 muestras. Son 3 alarmas en total, dentro de las 10 gratuitas.
5. **De la revisión de infraestructura, prueba de humo del sonido:** además del 200, exige `Content-Type: audio/ogg`, así un `index.html` de respaldo no pasa.

**Archivos que ya estaban:** no se tocan `.gitignore`, `.mcp.json`, el Discovery Brief ni los prototipos.

## Assumptions

- **Atributo `version` en `GET /api/health`** (Step 9): la versión publicada de la función, tomada de la variable de entorno que fija Lambda. Ningún requisito la pide. Hace falta para que la prueba de humo compruebe que la función nueva quedó publicada (pendiente 3). No se guarda en la tabla.

## Pasos

### Step 1: Preparación
- [x] Crear la rama `bolt/b3-u3-session` con `git checkout -b`, sobre la rama de U2. No se hacen commits.
- [x] Comprobar que la regresión de U1 y U2 sigue en verde: `npx vitest run --project api api/test/unit/smoke.test.ts`.

### Step 2: Modelo de datos: implementar (`api/src/domain/`)
- [x] `entities.ts`: la sesión agrega `paused`, `pauseReason` (`user`, `idleCheck` o `resume`), `ownerTabId`, `revision`, `lastSaveKey` y `discardedAt` (`entities.md`, `reliability-design.md`).
- [x] `schemas.ts`:
  - `PATCH` gana `paused`, `pauseReason`, `tabId` (UUID, obligatorio), `baseRevision` (obligatorio) y `takeOver`.
  - `POST /api/sessions` gana `tabId`.
  - Las notas quedan con un máximo de 20.000 caracteres (NFR1.19).
- [x] `pomodoro.ts`: las fases y duraciones de BR9.2, como funciones puras que el servidor usa para validar los valores recibidos (fase y ciclo válidos, segundos restantes dentro de la duración de la fase).
- Implementa: BR9.2, NFR1.19, NFR3.10.

### Step 3: Modelo de datos: pruebas
- [x] `api/test/unit/domain/u3-schemas.test.ts` (6 pruebas) y `api/test/unit/domain/u3-pomodoro.test.ts` (6 pruebas): esquemas válidos e inválidos, y la secuencia de fases de los ciclos 1 a 4 más el descanso largo.

### Step 4: Acceso a datos: implementar (`api/src/repo/sessionsRepo.ts`)
- [x] `createSession` guarda `ownerTabId`, `revision = 0` y `lastSaveKey` vacío (NFR2.15).
- [x] `autosave`, con el algoritmo de `reliability-design.md`:
  1. lectura fuerte de la sesión;
  2. si la clave coincide con `lastSaveKey`, responde 200 sin escribir;
  3. clasifica el caso (`SESSION_NOT_ACTIVE`, `SESSION_TAKEN` o `REVISION_STALE`);
  4. calcula el estado nuevo: el máximo de segundos y, en una toma, las notas con `notesKept`;
  5. un `UpdateItem` condicional sobre `revision` y `status`, con un reintento si choca y `CONFLICT` después.
- [x] `discardSession`: una transacción con la condición `status = active`, que borra `ACTIVE_SESSION`, escribe `IDEMP#` y no toca `LAST_CLOSED` (NFR2.17).
- [x] `getActiveSession` devuelve `sourceName`, leído de la fuente de la meta, o "Fuente eliminada" (BR11.5).
- Implementa: NFR2.13 a NFR2.17, BR10.4, BR10.5, BR11.5, BR12.2.

### Step 5: Acceso a datos: pruebas de integración
- [x] `api/test/integration/u3-sessionsRepo.test.ts` (10 pruebas):
  - guardar con el dueño y la revisión correctos;
  - repetir la clave no vuelve a escribir;
  - otra pestaña recibe `SESSION_TAKEN`;
  - una revisión vieja recibe `REVISION_STALE`;
  - una sesión descartada recibe `SESSION_NOT_ACTIVE`;
  - una toma con `notesKept`;
  - los segundos nunca bajan;
  - una carrera entre lectura y escritura da `CONFLICT`;
  - descartar libera la sesión y deja `LAST_CLOSED` igual;
  - `sourceName` con la fuente borrada.
- [x] `api/test/integration/u3-handler.test.ts` (2 pruebas): los recorridos W13 a W17 por el handler, y dos pestañas simuladas.

### Step 6: Lógica de negocio: implementar (`api/src/services/sessionsService.ts`)
- [x] `autosave` y `takeOver` usan el repositorio y validan los valores del Pomodoro con `pomodoro.ts`.
- [x] `discard` y `close` aceptan cualquier pestaña, porque son decisiones explícitas del usuario.
- Implementa: BR9.5, BR10.4, BR10.5, BR12.2.

### Step 7: Lógica de negocio: pruebas
- [x] `api/test/unit/services/u3-sessionsService.test.ts` (8 pruebas).

### Step 8: API: implementar (`api/src/http/router.ts`)
- [x] Las operaciones `sessions.autosave`, `sessions.takeOver` y `sessions.discard`, con los 409 y sus códigos (NFR8.11).
- [x] `GET /api/health` devuelve `{ status: "ok", version }`, con la versión publicada de la función (ver Assumptions).
- [x] `api/README.md` documenta los cambios a C3.

### Step 9: API: pruebas
- [x] `api/test/unit/http/u3-router.test.ts` (6 pruebas): un `PATCH` sin `tabId` da 400; cada 409 con su código; `discard` sin `sub` da 401; `health` con `version`; los nombres de operación en el registro.

### Step 10: Interfaz: implementar (`web/src/`)
- [x] `session/pomodoroClock.ts`: reloj monotónico con `performance.now`, fases (BR9.1, BR9.2), pausa (BR9.4), solo tiempo de trabajo (BR9.5), avance de varias fases al volver del segundo plano (NFR5.11) y "¿Sigues ahí?" (BR9.6).
- [x] `session/sessionSync.ts`: el ciclo de guardado de `reliability-design.md`.
  - Temporizador de 4 s y un solo envío a la vez.
  - El `PendingSave` en `mlc.pendingSave.v1.<sessionId>`, con su clave y su cuerpo.
  - Reintentos con la misma clave y tratamiento de cada 409, con un tope de 3 reenvíos.
  - El texto no guardado en `mlc.unsaved.v1.<tabId>`, con "Copiar" y "Descartar".
  - Si falla `localStorage`, el búfer queda en memoria (NFR3.9).
  - Ante un 401, se pide entrar sin perder nada (BR12.3).
  - El `tabId` se crea en memoria en cada carga de la página.
- [x] `components/SaveIndicator.tsx`: los 4 estados con `role="status"` (NFR8.10).
- [x] `screens/P3Session.tsx` completa:
  - el reloj, con la fase y el ciclo en texto y `aria-live` (NFR4.3);
  - Pausar, Reanudar y Terminar;
  - "Descartar sesión" con `ConfirmDialog` (BR12.1);
  - "Esta sesión sigue en otra pestaña" con "Usar aquí" (BR10.4);
  - el nombre de la fuente (BR11.5);
  - el sonido con Web Audio, cargado en la primera interacción (BR9.3).
- [x] Espacio `resumeBanner` de P1: "Tienes una sesión a medias", con Retomar (en pausa, BR11.2) y "Cerrarla ahora" (BR11.3).
- [x] `P4Close`: usa el tiempo y las notas del búfer si hay uno pendiente, y "Completar sesión" espera a que el búfer se envíe (BR11.3).
- [x] "Salir": si hay cambios sin enviar, pide confirmación antes de borrar nada (NFR1.18).
- [x] `web/public/sounds/phase.ogg`: un tono corto generado por un script propio de este plan (`scripts/make-phase-sound.mjs`), de 20 KB o menos y sin licencias de terceros.
- Implementa: AC1.2.1 a AC7.1.4 de U3 y NFR4.3, NFR5.10 a NFR5.13, NFR6.3 y NFR8.10.

### Step 11: Interfaz: pruebas
- [x] `web/test/u3/` (Vitest y Testing Library), unas 34 pruebas:
  - `pomodoroClock.test.ts` (10): fases, pausa, solo trabajo, cambio de hora, segundo plano, "¿Sigues ahí?";
  - `sessionSync.test.ts` (12): 4 s, sin conexión, recarga con búfer, cada 409, misma clave en los reintentos, falla de `localStorage`, 401, texto no guardado;
  - `P3Session.test.tsx` (7);
  - `resumeBanner.test.tsx` (3);
  - `SaveIndicator.test.tsx` (2).
- [x] `e2e/u3-session.spec.ts` (Playwright con axe), 10 pruebas:
  - el Pomodoro con un reloj simulado;
  - pausar y reanudar;
  - guardado a los 5 s;
  - sin conexión, recargar y volver;
  - 401 y volver a entrar;
  - retomar en pausa;
  - "Cerrarla ahora";
  - dos pestañas con "Usar aquí";
  - descartar;
  - el recorrido con teclado, sin violaciones de axe.

### Step 12: Infraestructura, pipeline y documentación
- [x] `.github/workflows/ci.yml`: corre `npx playwright test` con todas las pruebas de punta a punta (pendiente 2).
- [x] `scripts/check-bundle-size.mjs`: el sonido no pasa de 20 KB.
- [x] `scripts/smoke-test.sh`:
  - `GET /api/health` devuelve la `version` recién publicada (pendiente 3);
  - `GET /sounds/phase.ogg` responde 200 con `Content-Type: audio/ogg` (pendiente 5);
  - `PATCH /api/sessions/x` sin token responde 401.
- [x] `scripts/deploy-app.sh`: pasa a la prueba de humo la versión publicada.
- [x] `infra/app/monitoring.tf`: el filtro de métricas y la alarma `mlc-autosave-p95` (pendiente 4).
- [x] `infra/app/tests/app.tftest.hcl`: 2 pruebas nuevas, que hay 3 alarmas y que la de autoguardado usa el umbral de 1.000 ms.
- [x] `infra/README.md`: las consultas de 409 de sesión y del p95 del autoguardado, y la compatibilidad durante el despliegue.
- [x] `README.md`: la sesión completa.
- Implementa: NFR7.3, NFR9.5, NFR5.13, NFR1.21.

## Trazabilidad historia → paso

| Historia | Pasos |
|---|---|
| US1.2 No perder lo escrito si vence la sesión | 10, 11 |
| US4.1 Pomodoro | 2, 3, 10, 11 |
| US4.2 Notas que se guardan solas | 4-11 |
| US4.3 Tiempo real | 2, 4, 10, 11 |
| US5.2 Descartar | 4-11 |
| US7.1 Retomar | 4-11 |
| Pendientes de U2 y de la revisión de infraestructura | 4, 10, 12 |

## Testing Contract

```json
{
  "version": 1,
  "methodology": "test-after",
  "source": "team",
  "ordering": "el asistente implementa cada capa comprobable y, antes de pasar a la siguiente, escribe y ejecuta las pruebas de esa capa.",
  "scope": "mvp",
  "test_strategy": "standard",
  "project_type": "greenfield",
  "applicable_notes": [
    {
      "layer": "org",
      "text": "We treat tests as a first-class deliverable in every Bolt. The specific\nmethodology (TDD, BDD, ATDD, or classic test-after) is affirmed at\npractices-discovery and recorded in `team.md` under this heading with explicit\n`Methodology` and `Ordering` fields; Code Generation resolves those fields\nindependently from coverage, tooling, and scope notes.\n\nWhen no posture has been affirmed, our default per scope is:\n- **Methodology**: test-after\n- **Ordering**: implement each applicable testable layer, then write and run\n  that layer's tests.\n- `mvp`, `enterprise`, `feature`, `infra` add an 80% line-coverage\n  floor and CI execution before merge.\n- `bugfix`, `security-patch` add a targeted regression for the specific\n  bug/vulnerability and require the existing suite to remain green.\n- `express` uses the Minimal strategy: requirement-driven unit tests (one per\n  requirement, with a happy-path floor per component); existing tests remain\n  green.\n- `poc`, `refactor`, `workshop`, `classic` add no extra new-test floor and require the\n  existing suite to remain green.\n\nThe active `Test Strategy` still applies in every scope and determines test\nvolume/types. Scope floors are additive; they never reduce or replace the\nselected strategy.\n\nBuild and Test verifies defined coverage floors and affirmed quality targets;\nthey may not be weakened to make a step pass.\n\nAffirm a stricter posture in `team.md` if the team commits to one."
    },
    {
      "layer": "team",
      "text": "- **Methodology**: test-after\n- **Methodology evidence**: El autor eligió la opción A en Q3 (\"se implementa y\n  luego se prueba\"); coincide con el valor por defecto de `org.md` y, como el\n  asistente escribe el código y las pruebas, el orden no consume horas de\n  el autor.\n- **Ordering**: el asistente implementa cada capa comprobable y, antes de pasar\n  a la siguiente, escribe y ejecuta las pruebas de esa capa.\n- Mantenemos el piso del alcance `mvp`: al menos 80 % de cobertura de líneas y\n  pruebas automáticas ejecutadas en CI antes de fusionar a `main`; este piso no\n  se rebaja para que un paso pase.\n- La estrategia de pruebas activa decide el volumen y los tipos de prueba; el\n  piso del alcance se suma a ella.\n- Las pruebas se ejecutan sin preparación manual más allá de los prerrequisitos\n  documentados."
    }
  ],
  "obligations": {
    "strategy": "standard",
    "strategy_volume": [
      "Five to eight tests per component.",
      "Unit tests plus integration tests for key boundaries.",
      "Add E2E, performance, or security tests when requirements demand them."
    ],
    "scope_floor": [
      "Meet an 80% line-coverage floor.",
      "Run the selected tests in CI before merge."
    ],
    "combination_rule": "Apply every selected-strategy obligation and every scope-floor obligation; neither replaces the other, and a targeted scope regression may add the narrowest necessary test type beyond the strategy default."
  },
  "plan_profile": {
    "methodology": "test-after",
    "runner_step": "Bootstrap the minimal test runner/configuration and record the exact unit-scoped command.",
    "runner_ready_before_first_test": true,
    "testable_layers": [
      "Data model / database behavior",
      "Repository / data access",
      "Business logic",
      "API / endpoint",
      "Frontend behavior"
    ],
    "steps": [
      "Project structure and production configuration skeleton.",
      "Bootstrap the minimal test runner/configuration and record the exact unit-scoped command.",
      "Data model / database behavior - implement.",
      "Data model / database behavior - write and run its tests after implementation.",
      "Repository / data access - implement.",
      "Repository / data access - write and run its tests after implementation.",
      "Business logic - implement.",
      "Business logic - write and run its tests after implementation.",
      "API / endpoint - implement.",
      "API / endpoint - write and run its tests after implementation.",
      "Frontend behavior - implement.",
      "Frontend behavior - write and run its tests after implementation.",
      "Environment/build configuration.",
      "Documentation and traceability."
    ]
  },
  "input_sha256": "sha256:57cb1291d2dd2f509e6597481eabc46358b66aba01b67e898408540f5a3df7e8",
  "contract_sha256": "sha256:662ec6216fa166a10bf3514a71dad9ca2ff2f93199a652068bcc2b8e6b338f51"
}
```
