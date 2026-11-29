# Plan de generación de código: U4 avance (`u4-progress`)

## Summary

- Builds: la planta de 5 niveles (crece, se marchita y revive) en el Inicio y en el Resultado, la cuadrícula de 3 semanas, la pantalla Resultado (P5) con "Marcar la meta como terminada", los hitos de las metas terminadas y la ruta de descarte de U3 que faltaba en API Gateway
- Touches: `api/src/domain/progress/`, `api/src/repo/sessionsRepo.ts` (registro `CLOSED#` en el cierre y `listCompletedSessions`), `api/src/services/`, `api/src/http/router.ts` y `routes.json`, `web/src/` (P5, el espacio `plant`, la cuadrícula, la planta en SVG y las metas terminadas en P2), `e2e/`, `infra/app/api.tf` y su prueba, `scripts/`, `README.md`
- Tests: unas 75 pruebas: 45 unitarias (Vitest), 12 de integración contra DynamoDB Local, 8 de punta a punta con accesibilidad y 3 de Terraform nuevas o actualizadas
- Adds: 2 elementos de datos que no pide ningún requisito: el registro `CLOSED#` por sesión cerrada y la marca `PROGRESS_BACKFILLED`. Ver Assumptions

## Contexto

**Insumos:**

- **Historias:** US3.3, US6.1, US6.2 y US6.3 (`unit-of-work-story-map.md`).
- **Diseño funcional:** `functional-spec.md` (W18 a W22), `entities.md` y `rules.md` (BR13.1 a BR15.3).
- **Contratos:** C2, C3, C4 y C5 de `contract-summary.md`.
- **Diseño no funcional:** `reliability-design.md` (una sola ruta de lectura y el relleno), `security-design.md`, `performance-design.md` y `scalability-design.md`.
- **Infraestructura:** `infrastructure-specification.md`, con 3 rutas nuevas.
- **Base:** el código aprobado de U1 a U3.
- **Método de pruebas:** test-after (`team.md`).
- **Estrategia:** estándar, con un piso del 80 % de líneas sobre todo el proyecto.

**Puntos de las revisiones que este plan resuelve:**

1. **Clave por día local:** el diseño no funcional ponía `CLOSED#<closedAt>`, que está en UTC, y no coincide con los días locales de `fromDay` y `toDay`. Este plan usa `CLOSED#<closedLocalDay>#<closedAt>#<sessionId>`. Así la consulta por rango de días locales (`between CLOSED#<fromDay> y CLOSED#<toDay>~`) es exacta. El orden dentro del día sigue siendo por `closedAt` y después por `sessionId`. Progress llama sin `fromDay`, que significa todo el historial, y con `toDay = today`.
2. **El relleno escribe los registros:** el relleno único no solo agrega las sesiones viejas a la respuesta, también les escribe su registro `CLOSED#`. Cada `Put` lleva la condición de que no exista, así que se puede repetir sin duplicar. Escribe `PROGRESS_BACKFILLED` solo al terminar.
   - **Cuándo se dispara:** en la primera llamada a `listCompletedSessions` sin la marca.
   - **Si coinciden dos rellenos:** los `Put` condicionales hacen que un segundo relleno al mismo tiempo no cause daño.
   - **Registro:** cada relleno deja una línea `progress.backfill` con el número de registros escritos.
3. **`routes.json`:** se agrega `scripts/export-routes.mjs`, que escribe `api/src/http/routes.json` desde la tabla de rutas del router. Una prueba de Vitest falla si `routes.json` no coincide con el router. Una prueba de Terraform lee el archivo con `jsondecode(file(...))` y lo compara con las rutas de `api.tf`.
4. **La prueba de las 22 rutas:** `u2_api_has_22_routes_including_the_13_of_u2` se actualiza a 25. El `merge` de `api.tf` incluye `u4_api_routes`.
5. **La ruta de descarte de U3:** se declara en `api.tf` y la prueba de humo la comprueba.

**Archivos que ya estaban:** no se tocan `.gitignore`, `.mcp.json`, el Discovery Brief ni los prototipos.

## Assumptions

- **Registro `CLOSED#<closedLocalDay>#<closedAt>#<sessionId>`** (Step 4), con `sessionId`, `closedLocalDay`, `goalMet` y `closedAt`. Ningún requisito lo pide; lo pide el diseño no funcional de U4 (`tech-stack-decisions.md`, `scalability-design.md`). Hace falta para leer el avance sin leer las notas (NFR3.11) y con lectura fuerte justo después del cierre (NFR2.18). Se escribe dentro de la transacción del cierre.
- **Marca `PROGRESS_BACKFILLED`** (Step 4), con la fecha del relleno. Ningún requisito la pide. Hace falta para que el relleno de sesiones anteriores a U4 ocurra una sola vez (NFR2.20).

## Pasos

### Step 1: Preparación
- [x] Rama `bolt/b4-u4-progress` con `git checkout -b`, sin commits.
- [x] Comprobar que la regresión sigue en verde: `npx vitest run --project api api/test/unit/smoke.test.ts`.

### Step 2: Dominio: implementar (`api/src/domain/progress/`)
- [x] `days.ts`: convierte entre `YYYY-MM-DD` y un número de día por aritmética de días, calcula el lunes de una semana y arma las 3 semanas (BR14.1, BR14.3, NFR2.21).
- [x] `plant.ts`: `computePlant(sessions, today)` según la tabla de `functional-spec.md` (BR13.1 a BR13.5, `lastEvent`, `levelName`).
- [x] `grid.ts`: `computeDays(sessions, today)` con `studied`, `isToday` e `isFuture` (BR14.2).
- [x] `schemas.ts`: valida `today` (una fecha real a no más de 2 días del día UTC del servidor) y `goalId` (NFR1.23).

### Step 3: Dominio: pruebas
- [x] `api/test/unit/domain/u4-plant.test.ts` (12 pruebas): cada fila de la tabla de la planta, `revived` que pasa a `alive`, el nivel 5 al máximo, que las descartadas no cuentan y el desempate por `sessionId`.
- [x] `api/test/unit/domain/u4-days.test.ts` (8 pruebas): las semanas que empiezan en lunes, el cambio de horario de marzo y de noviembre, los días futuros, la sesión de las 23:50 cerrada a las 00:10 y el fin de año.

### Step 4: Acceso a datos: implementar
- [x] `sessionsRepo.closeSession` agrega a la transacción el `Put` de `CLOSED#…` con la condición de que no exista, hasta 45 elementos (NFR2.18). Si esa condición falla sin una clave repetida, se registra `CLOSED_EXISTS`.
- [x] `sessionsRepo.listCompletedSessions(fromDay?, toDay)` (C5, con `closedAt` agregado):
  - consulta por rango de días locales con lectura fuerte, recorriendo todas las páginas;
  - hace el relleno único según el punto 2.
- [x] `goalsRepo.getGoalById` para `GET /api/goals/{goalId}`, con todos sus hitos y fuentes y respuesta 404 si no existe (BR15.3).

### Step 5: Acceso a datos: pruebas de integración
- [x] `api/test/integration/u4-progress.test.ts` (8 pruebas):
  - cerrar y leer el avance enseguida, con lectura fuerte;
  - un cierre repetido no duplica el registro;
  - el rango de días locales en una zona al este de UTC;
  - 2.000 sesiones leídas en una consulta, sin leer notas: se espían los bytes;
  - el relleno escribe los registros y la marca;
  - un segundo relleno no causa daño;
  - las sesiones descartadas no aparecen;
  - todas las páginas se leen.
- [x] `api/test/integration/u4-goals.test.ts` (2 pruebas): una meta terminada con sus hitos, y una meta que no existe responde 404.

### Step 6: Lógica de negocio: implementar y probar
- [x] `api/src/services/progressService.ts` lee por C5 y ajusta `today` si es anterior al último cierre.
- [x] `api/test/unit/services/u4-progressService.test.ts` (6 pruebas).

### Step 7: API: implementar y probar
- [x] El router agrega `GET /api/progress` (`progress.get`, con `sessionsRead` en el registro) y `GET /api/goals/{goalId}` (`goals.get`). La ruta `POST /api/sessions/{id}/discard` ya existe en el router.
- [x] `scripts/export-routes.mjs` genera `api/src/http/routes.json`.
- [x] `api/test/unit/http/u4-router.test.ts` (6 pruebas): sin token responde 401, un `today` inválido responde 400, la forma de C4, el 404 de la meta, el registro, y que `routes.json` coincide con el router.
- [x] `api/README.md` documenta los cambios a C2, C4 y C5.

### Step 8: Interfaz: implementar
- [x] `web/src/progress/PlantFigure.tsx`: 6 SVG propios (5 niveles y la planta marchita), cada uno de menos de 2 KB, dentro de un `<figure>` con su `<figcaption>` (BR13.6, NFR4.4).
- [x] `web/src/progress/StudyGrid.tsx`: una tabla de 3 filas de lunes a domingo. Cada celda dice su fecha y si se estudió, lleva ✓ si se estudió y muestra "Hoy" en el día actual (BR14.4).
- [x] El espacio `plant` de P1 se carga en paralelo, con esqueleto y Reintentar (NFR5.15, NFR8.14).
- [x] `screens/P5Result.tsx`, en su propio trozo y precargado desde P4:
  - el tiempo de la respuesta del cierre y el avance de la meta;
  - la planta con su mensaje y la cuadrícula;
  - "Marcar la meta como terminada" si no quedan hitos pendientes, con la operación de U2;
  - "Volver al inicio" (BR15.1, BR15.2).
- [x] P4 lleva a P5 después de "Completar sesión", en vez de volver a P1.
- [x] P2, "Metas terminadas": al abrir una meta se ven sus hitos, solo para leer, con Reintentar (BR15.3).

### Step 9: Interfaz: pruebas
- [x] `web/test/u4/` (Vitest), unas 13 pruebas:
  - `PlantFigure.test.tsx` (4);
  - `StudyGrid.test.tsx` (4);
  - `P5Result.test.tsx` (3);
  - `FinishedGoals.test.tsx` (2).
- [x] `e2e/u4-progress.spec.ts` (Playwright con axe), 8 pruebas:
  - la planta viva y marchita en el Inicio;
  - el Resultado después del cierre;
  - "Volver al inicio" con la nota nueva;
  - la cuadrícula con días estudiados;
  - "Marcar la meta como terminada" desde P5;
  - los hitos de una meta terminada;
  - el recorrido con teclado y axe sin violaciones.

  La API simulada se amplía con C4 y `GET /api/goals/{goalId}`.
- [x] Se actualizan las pruebas de U1 y U3 que esperaban volver a P1 después del cierre, porque ahora se va a P5.

### Step 10: Infraestructura y pipeline
- [x] `infra/app/api.tf`: agrega `u4_api_routes` (`GET /api/progress`, `GET /api/goals/{goalId}` y `POST /api/sessions/{id}/discard`) y la incluye en el `merge`, para un total de 25 rutas.
- [x] `infra/app/tests/app.tftest.hcl`: la prueba de 22 rutas pasa a 25, y se agrega una prueba de que `api.tf` coincide con `routes.json`.
- [x] `scripts/smoke-test.sh`: comprueba que las 3 rutas nuevas responden 401 en JSON sin token.
- [x] `infra/README.md`: las consultas de `progress.get`, de `progress.backfill` y de `CLOSED_EXISTS`.
- [x] `README.md`: el avance.

## Trazabilidad historia → paso

| Historia | Pasos |
|---|---|
| US3.3 Planta en el Inicio | 2, 3, 6-9 |
| US6.1 Resultado | 4-9 |
| US6.2 Crecer, marchitar y revivir | 2, 3, 6 |
| US6.3 Días estudiados | 2-9 |
| Pendiente de U2: hitos de las metas terminadas | 4, 5, 8, 9 |
| Hueco de U3: ruta de descarte | 10 |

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
