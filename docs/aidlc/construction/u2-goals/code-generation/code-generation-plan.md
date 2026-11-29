# Plan de generación de código: U2 metas completas (`u2-goals`)

## Summary

- Builds: la pantalla Metas completa (editar, hitos, fuentes, lista de espera, cambiar y terminar la meta) y el avance, la fuente y la fecha vencida en el Inicio, más los hitos completados al cerrar la sesión
- Touches: `api/src/` (dominio, repositorios, servicios y router de Goals; inicio y cierre de sesión), `web/src/` (P2, `ConfirmDialog` y los espacios de P1 y P4), `e2e/`, `infra/app/api.tf` y su prueba, `scripts/check-bundle-size.mjs`, `api/README.md`
- Tests: unas 95 pruebas: 58 unitarias (Vitest), 18 de integración contra DynamoDB Local, 8 de punta a punta con accesibilidad (Playwright) y 2 de Terraform nuevas

## Contexto

**Insumos:**

- Historias de U2 según `unit-of-work-story-map.md`: US2.2 a US2.6, y la parte de U2 de US3.1, US3.2 y US5.1.
- Diseño funcional: `functional-spec.md` (W7 a W12), `entities.md` y `rules.md` (BR5.1 a BR8.4).
- Contrato: C2, C3, C5 y C6 de `contract-summary.md`.
- Diseño no funcional de U2: `security-design.md`, `performance-design.md`, `scalability-design.md`, `reliability-design.md` y `observability-design.md`. Ahí están la tabla de transacciones y los códigos 409.
- Infraestructura: `infrastructure-specification.md` (13 rutas nuevas, sin recursos nuevos).
- Base: el código del esqueleto, que ya está aprobado. Este plan lo amplía, no lo duplica.
- Orden de pruebas, según el Testing Contract (`team.md`): primero se implementa cada capa y luego se escriben y ejecutan sus pruebas.
- Volumen: estrategia estándar, con el piso de `mvp` del 80 % de líneas sobre todo el proyecto.

**Puntos abiertos de las revisiones que este plan resuelve:**

1. **Terminar con una sesión activa:** no se permite. Responde 409 `ACTIVE_SESSION` (NFR2.10).
2. **Meta que viene de un interés:**
   - `PATCH` acepta guardados parciales.
   - `readyToStudy` se calcula en cada lectura.
   - Iniciar una sesión sin estar lista responde 409.
3. **Avance copiado al pasar una meta a espera:** la transacción de cambio de meta agrega un `ConditionCheck` del estado leído de cada hito de la meta que pasa a espera, como máximo 40. Así la copia no puede quedar vieja. Si un hito cambió, se reintenta una vez.
4. **Latencia por operación:** se mide con una consulta guardada de Logs Insights sobre `durationMs` por `operation`. La alarma sigue siendo la del esqueleto.
5. **Despliegue:** Terraform agrega las rutas antes de publicar la función. En esa ventana, de segundos, el router del esqueleto responde 404 JSON a las rutas nuevas. La interfaz nueva aún no está publicada, así que no se llaman. Queda escrito en `infra/README.md`.
6. **`scripts/bundle-baseline.json`:** solo se actualiza en el commit de una entrega aprobada, como un paso del plan. Lo crea el paso 12 de este plan y nunca lo cambia el pipeline.
7. **Rutas nuevas fuera de C2:** `GET /api/goals?status=` y `POST /api/goals/{goalId}/activate` no estaban en `contract-summary.md`. Este plan las documenta en `api/README.md`, junto con `kind`, `finishedAt` y `doneDefinition` que admite nulo. **Desviación:** el código no escribe en los artefactos del registro. Pasar estos cambios a `contract-summary.md` queda para que lo haga el asistente, fuera del código.

**Archivos que ya estaban:** no se tocan `.gitignore`, `.mcp.json`, el Discovery Brief ni los prototipos.

## Pasos

### Step 1: Preparación
- [x] Rama `bolt/b2-u2-goals` desde `bolt/b1-u1-skeleton`, que sigue sin fusionar porque el repositorio remoto aún no existe.
- [x] Comprobar que los comandos de U1 siguen en verde antes de cambiar nada: `npx vitest run --project api api/test/unit/smoke.test.ts`.

### Step 2: Modelo de datos: implementar (`api/src/domain/`)
- [x] `entities.ts`. Las entidades salen de `entities.md`.
  - **MacroGoal:** `doneDefinition` y `deadline` pasan a admitir nulo. Se agregan `waitingSince` y `finishedAt`.
  - **Contadores de la meta:** `milestoneCount` y `sourceCount` (`scalability-design.md`).
  - **Source:** `createdAt`.
  - **WaitlistInterest** (nueva): `interestId`, `title` (1-120) y `createdAt`.
- [x] `ids.ts`: ids de hitos y fuentes `<goalId>-<ULID>`, `interestId` como ULID, y la función `belongsToGoal(id, goalId)` (NFR1.15).
- [x] `keys.ts`: claves `WAITLIST#<interestId>`, `WAITLIST_COUNT`, `GOALSTATUS#waiting#<goalId>` y `GOALSTATUS#finished#<goalId>`.
- [x] `schemas.ts`: esquemas zod de las 13 rutas nuevas (NFR1.14).
  - Al crear la meta, como máximo 40 hitos.
  - `PATCH` parcial de la meta.
  - Hito con `title` o `completed`.
  - Fuente, interés y activar con `confirmReplace`.
- [x] `readiness.ts`: `readyToStudy` es verdadero si hay definición, fecha y al menos un hito. `daysOverdue(deadline, today)` cuenta días locales (BR5.4).
- Implementa: BR5.4, BR6.6, BR8.4, NFR1.14, NFR1.15, NFR3.5.

### Step 3: Modelo de datos: pruebas
- [x] `api/test/unit/domain/u2-schemas.test.ts` (8 pruebas): cada esquema nuevo con un caso válido y uno inválido; tope de 40 hitos; `PATCH` parcial.
- [x] `api/test/unit/domain/u2-rules.test.ts` (7 pruebas): ids con y sin prefijo; `belongsToGoal`; `readyToStudy` con cada campo faltante; `daysOverdue` con hoy, ayer y 10 días; orden de los ULID.

### Step 4: Acceso a datos: implementar (`api/src/repo/`)
- [x] `goalsRepo.ts`. Cada operación es una transacción, con la tabla de `reliability-design.md`:
  - `updateGoal`, con `status = active`;
  - `addMilestone`, con `milestoneCount < 40`;
  - `updateMilestone`, que renombra o marca, con `completedAt`;
  - `removeMilestone`, con `milestoneCount > 1` (BR5.2);
  - `addSource`, con `sourceCount < 40`, y `removeSource`;
  - `finishGoal`: un `ConditionCheck` por hito completado, borra `ACTIVE_GOAL`, escribe el índice de terminadas y comprueba que no exista `ACTIVE_SESSION`;
  - `activateWaitingGoal` y `activateInterest`, con y sin meta activa;
  - `createGoal` con `confirmReplace`;
  - `listByStatus`, `listWaitlist`, `addInterest` y `removeInterest`, con `WAITLIST_COUNT`.
- [x] `transactionErrors.ts`: convierte los motivos de cancelación en errores con `code` (`ACTIVE_SESSION`, `GOAL_NOT_EDITABLE`, `MILESTONES_PENDING`, `LIMIT_REACHED`, `GOAL_CHANGED`, `LAST_MILESTONE`, `CONFLICT`). Reintenta 2 veces los conflictos entre transacciones.
- [x] `sessionsRepo.ts`:
  - `createSession` agrega `ConditionCheck(ACTIVE_GOAL = meta y la meta está active)` (NFR2.10).
  - `closeSession` marca los hitos con `completedAt` solo si no tenía valor y con la condición de que el hito exista. Si esa condición falla, vuelve a leer y reintenta una vez (NFR2.9).
- [x] `GoalsInternal.completeMilestones` (C5) recibe solo los ids que ya clasificó el servicio.
- Implementa: NFR2.7 a NFR2.11, NFR1.17, NFR3.5, NFR3.6, BR5.2, BR5.6, BR6.4, BR6.5, BR6.7, BR8.2, BR8.3.

### Step 5: Acceso a datos: pruebas de integración contra DynamoDB Local
- [x] `api/test/integration/u2-goalsRepo.test.ts` (10 pruebas):
  - editar y quitar el último hito;
  - topes de 40 hitos y 40 fuentes;
  - terminar con hitos pendientes, sin hitos y con una sesión activa;
  - cambiar de meta con y sin meta activa;
  - una meta en espera conserva todo al ida y vuelta (NFR2.8);
  - la copia del avance es correcta tras marcar un hito en carrera.
- [x] `api/test/integration/u2-waitlist.test.ts` (4 pruebas): agregar, quitar, tope de 200 y lectura inmediata tras escribir (NFR3.6).
- [x] `api/test/integration/u2-sessions.test.ts` (4 pruebas):
  - el cierre marca hitos e ignora los que ya no existen;
  - un hito de otra meta da 400;
  - iniciar una sesión mientras se cambia de meta deja una sola ganadora (NFR2.10);
  - sin comandos `Scan`.

### Step 6: Lógica de negocio: implementar (`api/src/services/`)
- [x] `goalsService.ts`:
  - armar `Goal` con `readyToStudy`, `finishedAt` y el avance real (BR8.1);
  - edición parcial (BR5.1);
  - hitos (BR5.2, BR5.3, BR8.4) y fuentes (BR7.1, BR7.2);
  - terminar (BR5.5 a BR5.7);
  - cambiar de meta (BR6.4 a BR6.7);
  - listas (BR6.1, BR6.3).
- [x] `waitlistService.ts`: altas y bajas con validación (BR6.2), y la lista única con `kind: interest | goal` (Q2).
- [x] `sessionsService.ts`:
  - al iniciar, `sourceId` debe tener el prefijo de la meta activa y existir (BR7.3), y la meta debe estar lista;
  - al cerrar, clasifica `completedMilestoneIds` (BR8.2, NFR2.9).
- Implementa: BR5.1 a BR8.4.

### Step 7: Lógica de negocio: pruebas
- [x] `api/test/unit/services/u2-goalsService.test.ts` (10 pruebas).
- [x] `api/test/unit/services/u2-waitlistService.test.ts` (5 pruebas).
- [x] `api/test/unit/services/u2-sessionsService.test.ts` (6 pruebas).

### Step 8: API: implementar (`api/src/http/router.ts`)
- [x] Las 13 rutas de `infrastructure-specification.md`, con `Idempotency-Key` en cada escritura y los nombres de operación de `observability-design.md` (NFR8.7).
- [x] Los 409 de regla con su `code` (NFR8.8). Ninguno se convierte en 5xx (NFR8.9).
- [x] `api/README.md` documenta las rutas nuevas y los cambios a C2 (punto abierto 7).

### Step 9: API: pruebas
- [x] `api/test/unit/http/u2-router.test.ts` (8 pruebas): cada ruta nueva sin `sub` da 401; un cuerpo inválido da 400; un 409 con `code`; un id ajeno en la ruta da 404; los nombres de operación en el registro; repetir `activate` con la misma clave.
- [x] `api/test/integration/u2-handler.test.ts` (0 nuevas; se amplía la existente): el recorrido W7 a W12 por el handler.

### Step 10: Interfaz: implementar (`web/src/`)
- [x] `screens/P2Goals.tsx` completa, en un trozo aparte con `React.lazy`:
  - editar la meta y sus hitos (marcar, desmarcar, renombrar, quitar y "+ Agregar hito");
  - fuentes;
  - la lista "En espera" única, con intereses y metas pausadas con su avance;
  - "Metas terminadas", de solo lectura;
  - "Marcar como terminada".
- [x] `components/ConfirmDialog.tsx` completo: `role="dialog"`, trampa de foco, Esc, devuelve el foco y muestra el nombre como texto (NFR4.2, NFR1.16).
- [x] Espacios de C6:
  - `goalProgress`: "N de M hitos · P %".
  - `deadlineNotice`: "Fecha límite vencida hace N días" y "Editar fecha".
  - `sourcePicker`: "Sin fuente", las fuentes o "Sin fuentes".
  - `closeMilestones`: casillas opcionales.
  - Además, el aviso "Completaste todos los hitos" con "Marcar como terminada" en P1 (Q1).
- [x] El Inicio sin meta activa ofrece "Activar un interés" y "Crear meta macro" (W8). "Iniciar sesión de estudio" se desactiva con el motivo si `readyToStudy` es falso.
- [x] Mensajes de los `code` 409 (NFR8.8). Marcar un hito cambia la pantalla al momento y vuelve atrás si falla (NFR5.8). Cada control lleva `data-testid`.
- Implementa: AC2.2.1 a AC2.6.3, AC3.1.1 (avance), AC3.2.3 (desplegable), AC5.1.4, NFR4.2, NFR5.6, NFR5.8, NFR5.9, NFR6.2.

### Step 11: Interfaz: pruebas
- [x] `web/test/u2/` (Vitest y Testing Library), unas 22 pruebas:
  - `P2Goals.test.tsx` (9);
  - `ConfirmDialog.test.tsx` (4);
  - `slots.test.tsx` (6): avance, fecha vencida, desplegable con y sin fuentes, casillas del cierre y propuesta de terminar;
  - `errors.test.ts` (3): mensajes de los `code`.
- [x] `e2e/u2-goals.spec.ts` (Playwright con axe, 8 pruebas):
  - W7, W8, W9, W10 (con el diálogo), W11 y W12;
  - el recorrido con teclado por P2 y el diálogo;
  - sin violaciones de axe en P2 ni en el diálogo.

  La API simulada de `e2e/mockApi.ts` se amplía con las rutas de U2.

### Step 12: Infraestructura y pipeline
- [x] `infra/app/api.tf`: las 13 rutas con el autorizador.
- [x] `infra/app/tests/app.tftest.hcl`: 2 pruebas nuevas. Hay 22 rutas y todas, salvo la de salud, llevan autorizador.
- [x] `scripts/check-bundle-size.mjs`: el segundo control, que el paquete principal crezca como máximo 10 KB. Se crea `scripts/bundle-baseline.json` con el tamaño del paquete principal de U1, antes de los cambios de este plan.
- [x] `scripts/smoke-test.sh`: comprueba que `GET /api/waitlist` sin token responde 401 JSON.
- [x] `infra/README.md`: la consulta de latencia por operación (punto abierto 4), la consulta de rechazos por regla y la nota de la ventana de despliegue (punto abierto 5).
- Implementa: NFR1.13, NFR5.7, NFR5.9, NFR9.4.

### Step 13: Documentación y trazabilidad
- [x] Actualizar `README.md` con la pantalla Metas y los comandos de prueba de U2.

## Trazabilidad historia → paso

| Historia (parte de U2) | Pasos |
|---|---|
| US2.2 Editar la meta y sus hitos | 2-11 |
| US2.3 Terminar o ver la fecha vencida | 2-11 |
| US2.4 Lista de espera | 2-11 |
| US2.5 Cambiar de meta | 2-11 |
| US2.6 Fuentes | 2-11 |
| US3.1 Avance real en el Inicio | 6, 10, 11 |
| US3.2 Desplegable de fuente | 6, 10, 11 |
| US5.1 Hitos completados al cerrar | 4-7, 10, 11 |
| Sin historia: NFR de rutas, tamaño y despliegue | 12, 13 |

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
