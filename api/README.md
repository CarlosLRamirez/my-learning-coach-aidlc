# API de My Learning Coach (U1, U2, U3 y U4)

Una sola función Lambda (`src/handler.ts`) atiende todas las rutas detrás de la API HTTP. La interfaz la llama en el mismo origen, bajo `/api/*`. Los contratos completos (C1 a C5) están en [`contract-summary.md`](../docs/aidlc/inception/contract-design/contract-summary.md). Los cambios que U2 hace a C2, los que U3 hace a C3 y los que U4 hace a C2, C4 y C5 se describen abajo, en "Cambios de U2 al contrato C2", "Cambios de U3 al contrato C3" y "Cambios de U4 a los contratos C2, C4 y C5", y todavía no están copiados en ese archivo.

La lista de rutas de la función está en [`src/http/routes.json`](src/http/routes.json), que genera `node scripts/export-routes.mjs` a partir del router (25 rutas). Una prueba de Vitest falla si el archivo no coincide con el router, y una prueba de Terraform falla si no coincide con las rutas de `infra/app/api.tf`. Después de agregar o quitar una ruta, se vuelve a ejecutar el script.

## Rutas de U1

| Ruta                                  | Autorización              | Respuestas                                                                                                                    | Contrato |
| ------------------------------------- | ------------------------- | ----------------------------------------------------------------------------------------------------------------------------- | -------- |
| `GET /api/health`                     | Ninguna; no toca la tabla | 200 `{ "status": "ok" }`                                                                                                      | NFR8.6   |
| `GET /api/me`                         | JWT                       | 200 `{ userId, username }`                                                                                                    | C1       |
| `GET /api/goals/active`               | JWT                       | 200 `Goal` · 404 sin meta activa                                                                                              | C2       |
| `POST /api/goals`                     | JWT + `Idempotency-Key`   | 201 `Goal` · 400 con `fields` · 409 `ACTIVE_GOAL_EXISTS` sin `confirmReplace` · 409 `ACTIVE_SESSION` al reemplazar            | C2       |
| `GET /api/sessions/active`            | JWT                       | 200 `Session` · 404 sin sesión activa                                                                                         | C3       |
| `POST /api/sessions`                  | JWT + `Idempotency-Key`   | 201 `Session` · 400 meta de hoy vacía o fuente ajena · 409 ya hay una sesión activa (va en `session`), meta no lista o cambió | C3       |
| `PATCH /api/sessions/{id}`            | JWT + `Idempotency-Key`   | Desde U3 es el autoguardado: ver "Cambios de U3 al contrato C3"                                                               | C3       |
| `POST /api/sessions/{id}/close`       | JWT + `Idempotency-Key`   | 200 `Session` cerrada; repetirla devuelve la misma sesión · 400 nota inválida, falta `goalMet` o hito de otra meta · 404      | C3       |
| `GET /api/sessions/last-closing-note` | JWT                       | 200 `{ closingNote, closedAt }` · 404 sin sesiones completadas                                                                | C3       |

## Rutas de U2

Todas exigen JWT; las escrituras exigen además `Idempotency-Key`. La columna "Operación" es el valor de `operation` en el registro (NFR8.7).

| Ruta                                                  | Operación                                 | Cuerpo                                            | Respuestas                                                                                                                |
| ----------------------------------------------------- | ----------------------------------------- | ------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------- |
| `PATCH /api/goals/{goalId}`                           | `goals.update`                            | `name?`, `doneDefinition?`, `deadline?` (parcial) | 200 `Goal` · 400 · 404 · 409 `GOAL_NOT_EDITABLE`                                                                          |
| `POST /api/goals/{goalId}/milestones`                 | `milestones.add`                          | `title`                                           | 201 `Goal` (el hito va al final) · 400 · 404 · 409 `GOAL_NOT_EDITABLE` o `LIMIT_REACHED`                                  |
| `PATCH /api/goals/{goalId}/milestones/{milestoneId}`  | `milestones.toggle` o `milestones.rename` | `completed?`, `title?`                            | 200 `Goal` · 400 · 404 (también si el hito es de otra meta) · 409 `GOAL_NOT_EDITABLE`                                     |
| `DELETE /api/goals/{goalId}/milestones/{milestoneId}` | `milestones.remove`                       | —                                                 | 200 `Goal` · 404 · 409 `LAST_MILESTONE` o `GOAL_NOT_EDITABLE`                                                             |
| `POST /api/goals/{goalId}/sources`                    | `sources.add`                             | `name`                                            | 201 `Goal` · 400 · 404 · 409 `GOAL_NOT_EDITABLE` o `LIMIT_REACHED`                                                        |
| `DELETE /api/goals/{goalId}/sources/{sourceId}`       | `sources.remove`                          | —                                                 | 200 `Goal` · 404 · 409 `GOAL_NOT_EDITABLE`                                                                                |
| `POST /api/goals/{goalId}/finish`                     | `goals.finish`                            | —                                                 | 200 `Goal` con `status: finished` y `finishedAt` · 404 · 409 `MILESTONES_PENDING`, `ACTIVE_SESSION` o `GOAL_NOT_EDITABLE` |
| `POST /api/goals/{goalId}/activate`                   | `goals.activate`                          | `confirmReplace?`                                 | 200 `Goal` activa · 404 · 409 `ACTIVE_GOAL_EXISTS`, `ACTIVE_SESSION`, `GOAL_NOT_EDITABLE` o `GOAL_CHANGED`                |
| `GET /api/goals?status=waiting\|finished`             | `goals.listByStatus`                      | —                                                 | 200 `{ goals: [...] }` · 400 sin `status` válido                                                                          |
| `GET /api/waitlist`                                   | `waitlist.list`                           | —                                                 | 200 `{ items: [...] }` con `kind: interest \| goal`                                                                       |
| `POST /api/waitlist`                                  | `waitlist.add`                            | `title`                                           | 201 `{ kind: "interest", interestId, title, createdAt }` · 400 · 409 `LIMIT_REACHED`                                      |
| `DELETE /api/waitlist/{interestId}`                   | `waitlist.remove`                         | —                                                 | 200 `{ interestId }` · 404                                                                                                |
| `POST /api/waitlist/{interestId}/activate`            | `waitlist.activate`                       | `confirmReplace?`                                 | 201 `Goal` nueva (`readyToStudy: false`) · 404 · 409 `ACTIVE_GOAL_EXISTS`, `ACTIVE_SESSION` o `GOAL_CHANGED`              |

## Cambios de U2 al contrato C2

Todos suman y no rompen la interfaz de U1. La interfaz y la función se publican en el mismo despliegue (NFR9.4).

- **Rutas nuevas** que no estaban en C2: `POST /api/goals/{goalId}/activate` y `GET /api/goals?status=waiting|finished`.
- **`Goal.doneDefinition`** admite `null`, igual que `deadline`. Solo pasa en una meta creada desde un interés, hasta que se completa. `readyToStudy` es verdadero solo con definición, fecha y al menos un hito, y se calcula en cada lectura.
- **`Goal.finishedAt`**: campo opcional, presente en una meta terminada.
- **`GET /api/waitlist`**: cada elemento tiene `kind`.
  - `interest`: `{ kind, interestId, title, createdAt }`.
  - `goal`: `{ kind, goalId, name, waitingSince, progress }`, con el avance copiado al pasar a espera.
  - El orden es del más antiguo al más nuevo, por `createdAt` o `waitingSince`.
- **`GET /api/goals?status=`**: `waiting` devuelve `{ goalId, name, waitingSince, progress }` del más antiguo al más nuevo. `finished` devuelve `{ goalId, name, finishedAt }` del más reciente al más antiguo.
- **`POST /api/sessions`**: el `sourceId` debe ser de la meta activa (400 si no). La sesión solo se crea si la meta sigue activa (409 `GOAL_CHANGED` si cambió al mismo tiempo, NFR2.10).
- **`POST /api/sessions/{id}/close`**: un id de `completedMilestoneIds` de otra meta responde 400. Uno de la meta que ya no existe se ignora. La sesión guarda solo los hitos marcados.
- **Ids:** los `milestoneId` y `sourceId` nuevos tienen la forma `<goalId>-<ULID>`, y los `interestId` son ULID.

## Cambios de U3 al contrato C3

U3 rompe a propósito una parte de C3: `PATCH /api/sessions/{id}` exige ahora `tabId` y `baseRevision`. Por eso la interfaz y la función se publican en el mismo despliegue (NFR9.5). Todo lo demás suma.

| Ruta                              | Operación                                 | Cuerpo                                                                                                                                                                                                                                  | Respuestas                                                                                                                                 |
| --------------------------------- | ----------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------ |
| `GET /api/health`                 | `GET /api/health`                         | —                                                                                                                                                                                                                                       | 200 `{ "status": "ok", "version" }`, con la versión publicada de la función (`AWS_LAMBDA_FUNCTION_VERSION`), o `"unknown"` fuera de Lambda |
| `POST /api/sessions`              | `POST /api/sessions`                      | `todayGoal`, `sourceId?`, `tabId?` (UUID)                                                                                                                                                                                               | 201 `Session`, con `ownerTabId = tabId` y `revision: 0` (NFR2.15)                                                                          |
| `PATCH /api/sessions/{id}`        | `sessions.autosave` o `sessions.takeOver` | `tabId` (UUID), `baseRevision` (entero ≥ 0), `notes?` (≤ 20.000), `pomodoroPhase?`, `pomodoroCycle?`, `phaseRemainingSeconds?` (los tres juntos), `workSecondsAccumulated?`, `paused?`, `pauseReason?`, `clientUpdatedAt?`, `takeOver?` | 200 `Session` (con `notesKept` en una toma) · 400 · 404 · 409 `SESSION_NOT_ACTIVE`, `SESSION_TAKEN`, `REVISION_STALE` o `CONFLICT`         |
| `POST /api/sessions/{id}/discard` | `sessions.discard`                        | sin cuerpo                                                                                                                                                                                                                              | 200 `Session` con `status: discarded` y `discardedAt`; repetirla con la misma clave devuelve lo mismo · 404 · 409 `SESSION_NOT_ACTIVE`     |

- **`Session` gana** `pomodoroPhase` (`work`, `break` o `longBreak`), `pomodoroCycle` (1 a 4), `phaseRemainingSeconds`, `paused`, `pauseReason?` (`user`, `idleCheck` o `resume`), `ownerTabId?`, `revision`, `discardedAt?` y `sourceName?`. `sourceName` lo resuelve el servidor desde la meta activa (C5), o vale `"Fuente eliminada"` si la fuente se quitó. No viene si la sesión no tiene fuente. `lastSaveKey` nunca sale del servidor.
- **Estado del Pomodoro válido:** la fase, el ciclo y los segundos restantes van juntos. El descanso largo solo existe en el ciclo 4, y los segundos restantes van de 0 a la duración de la fase (25:00, 5:00 o 15:00). Si no, 400.
- **Algoritmo del autoguardado** (`reliability-design.md`): lectura fuerte; si la `Idempotency-Key` es la del último guardado (`lastSaveKey`), 200 con el estado actual sin escribir nada; si la sesión no está activa, 409 `SESSION_NOT_ACTIVE`; sin `takeOver`, otra pestaña dueña da 409 `SESSION_TAKEN` y una revisión distinta, 409 `REVISION_STALE`. Después, un solo `UpdateItem` con la condición `revision = leída AND status = active`, que sube `revision` y guarda `lastSaveKey`. Si alguien escribió entre la lectura y la escritura, se repite una vez y luego responde 409 `CONFLICT`.
- **Cada 409 del autoguardado** trae `session` con el estado guardado, incluidos `ownerTabId` y `revision` (NFR2.13).
- **`workSecondsAccumulated`** nunca baja, tampoco en una toma (NFR2.14).
- **Toma (`takeOver: true`, BR10.5):** la pestaña pasa a ser dueña. Sus notas y su reloj se aplican solo si `baseRevision` es igual o mayor que la revisión guardada. Si no, se conservan los guardados y la respuesta trae `notesKept: true`.
- **Idempotencia del autoguardado:** la clave queda en la sesión como `lastSaveKey`, no en un elemento `IDEMP#`; así cada guardado es una sola escritura. Descartar y cerrar siguen usando `IDEMP#`, como en U1.
- **Sesiones guardadas antes de U3** (NFR9.5): se leen como trabajo, ciclo 1, 25:00, sin pausa, `revision: 0` y sin dueño. La primera pestaña que guarda la toma con `takeOver`.
- **Descartar** (NFR2.17): una transacción que pasa la sesión a `discarded` con la condición `status = active`, borra `ACTIVE_SESSION` y escribe `IDEMP#`. No toca `LAST_CLOSED`, así que "dónde me quedé" sigue con la nota anterior. Descartar y cerrar no exigen ser la pestaña dueña.

## Cambios de U4 a los contratos C2, C4 y C5

U4 cambia a propósito la ventana de días de C4, así que la interfaz y la función se publican en el mismo despliegue (NFR9.6). Los demás cambios suman y no rompen a nadie.

| Ruta                      | Operación      | Parámetros                                     | Respuestas                                                                                                  |
| ------------------------- | -------------- | ---------------------------------------------- | ----------------------------------------------------------------------------------------------------------- |
| `GET /api/progress`       | `progress.get` | `today` en la consulta, día local `YYYY-MM-DD` | 200 `{ plant, days }` · 400 si `today` no es una fecha real o está a más de 2 días del día UTC del servidor |
| `GET /api/goals/{goalId}` | `goals.get`    | `goalId` con el formato de U2                  | 200 `Goal` con todos sus hitos y fuentes, sea cual sea su estado · 400 id inválido · 404 `GOAL_NOT_FOUND`   |

- **C4, `plant`:** `{ level, levelName, state, lastEvent? }`.
  - `level` va de 1 a 5, y `levelName` es `semilla`, `brote`, `plantaPequena`, `planta` o `plantaEnFlor`.
  - `state` es `alive`, `withered` o `revived`. `revived` solo describe la última sesión y se muestra como viva.
  - `lastEvent` dice qué hizo la última sesión completada: `grew`, `kept`, `revived` o `maxed`. No viene si todavía no hay sesiones.
  - Reglas: BR13.1 a BR13.5 de `functional-design/rules.md` (Q1 A). Al marchitarse no pierde niveles.
- **C4, `days`:** antes eran "21 días que terminan hoy". Ahora son las 3 semanas de lunes a domingo (la actual y las dos anteriores, Q2 A), también 21 días: `{ date, studied, isToday, isFuture }`. Los días posteriores a hoy vienen con `isFuture: true` y `studied: false`. Un día está estudiado si tiene al menos una sesión completada con ese `closedLocalDay`, se haya cumplido la meta o no.
- **C4, `today`:** si es anterior al último día con una sesión cerrada (porque cambió la hora de la computadora), se usa ese último día. Así ninguna sesión cerrada queda en el futuro.
- **C2:** operación nueva `GET /api/goals/{goalId}`, de solo lectura, para ver los hitos de una meta terminada (BR15.3, Q3 B). Lee solo el prefijo `GOAL#<goalId>` y se queda con los elementos de esa meta (NFR1.25).
- **C5, `SessionsInternal.listCompletedSessions({ fromDay?, toDay })`:** cada elemento suma `closedAt`: `{ sessionId, closedLocalDay, goalMet, closedAt }`. Sin `fromDay` devuelve todo el historial hasta `toDay`.
  - Lee los registros `CLOSED#<closedLocalDay>#<closedAt>#<sessionId>` con lectura fuerte, por rango de días locales y recorriendo todas las páginas. Nunca lee las notas (NFR3.11).
  - Progress la llama sin `fromDay` y con el final del historial como `toDay`, para poder ajustar `today` como dice el punto anterior.
- **Cierre de sesión (C3, sin cambio visible):** la transacción del cierre agrega el `Put` del registro `CLOSED#…` con la condición de que no exista; tiene a lo sumo 45 elementos (NFR2.18). Si el registro ya existía sin una clave repetida, el cierre responde 409 `CONFLICT` y el registro de la función lleva `errorCode: CLOSED_EXISTS`.
- **Relleno único (NFR2.20):** la primera llamada a `listCompletedSessions` sin la marca `PROGRESS_BACKFILLED` lee las sesiones `SESSION#` con una proyección sin notas, escribe el registro `CLOSED#` de cada sesión completada que no lo tenga (cada `Put` con la condición de que no exista, así que repetirlo no duplica nada) y al final escribe la marca con la fecha. Deja una línea `{ "operation": "progress.backfill", "recordsWritten": N }`.
- **Registro (NFR8.13):** la lista cerrada de campos suma dos campos numéricos: `sessionsRead` en `progress.get` y `recordsWritten` en `progress.backfill`. Nunca lleva fechas ni textos.

## Códigos 409 de la sesión (U3, NFR8.11)

| `code`               | Cuándo                                                                              |
| -------------------- | ----------------------------------------------------------------------------------- |
| `SESSION_NOT_ACTIVE` | La sesión ya se cerró o se descartó                                                 |
| `SESSION_TAKEN`      | Otra pestaña tomó la sesión; el cuerpo trae su `ownerTabId`                         |
| `REVISION_STALE`     | La pestaña dueña conocía una revisión vieja; el cuerpo trae la actual               |
| `CONFLICT`           | Alguien escribió la sesión entre la lectura y la escritura, también en el reintento |

Como los de regla, ninguno es un 5xx: se registran con su `errorCode` y no cuentan como errores del servidor.

## Códigos 409 de regla (NFR8.8)

| `code`               | Cuándo                                                                             |
| -------------------- | ---------------------------------------------------------------------------------- |
| `ACTIVE_GOAL_EXISTS` | Hay una meta activa y la petición no trae `confirmReplace: true`                   |
| `ACTIVE_SESSION`     | Cambiar o terminar la meta con una sesión de estudio activa                        |
| `GOAL_NOT_EDITABLE`  | Editar o terminar una meta que no está activa, o activar una que no está en espera |
| `MILESTONES_PENDING` | Terminar una meta sin hitos o con hitos pendientes                                 |
| `LIMIT_REACHED`      | 40 hitos, 40 fuentes o 200 intereses                                               |
| `GOAL_CHANGED`       | La meta activa cambió entre la lectura y la escritura                              |
| `LAST_MILESTONE`     | Quitar el último hito                                                              |
| `CONFLICT`           | Otra transacción chocó con esta después de 2 reintentos                            |

Ninguno de estos rechazos es un 5xx: se registran con su `errorCode` y no cuentan como errores del servidor (NFR8.9).

## Reglas comunes

- **Errores:** siempre con el formato `{ "error": { "code", "message", "fields"? } }`. Un 500 nunca trae detalles internos. Una ruta desconocida responde 404 en JSON.
- **Identidad:** el autorizador JWT de API Gateway valida el token antes de llegar a la función. La función vuelve a exigir el claim `sub` y, si falta, responde 401 sin datos.
- **Validación:** cada cuerpo se valida con zod (`src/domain/schemas.ts`) antes de cualquier lógica, con los largos de `entities.md`.
- **Idempotencia:** cada escritura exige `Idempotency-Key`. La clave se guarda como `IDEMP#<clave>` en la misma transacción que la escritura y vence a las 24 h. La excepción es el autoguardado de U3, que la guarda en la propia sesión (`lastSaveKey`).
  - Misma clave y mismo cuerpo: devuelve la respuesta guardada.
  - Misma clave y otro cuerpo: 409.
- **Transacciones:** cada escritura de U2 es una sola transacción con las condiciones de `reliability-design.md`. Si otra transacción choca con ella, se reintenta hasta 2 veces.
- **Registros:** una línea JSON por petición, solo con `requestId`, `operation`, `status`, `errorCode` y `durationMs`, más los campos numéricos `sessionsRead` y `recordsWritten` de U4.

## Código

| Carpeta         | Qué contiene                                                                                                                                                                                                          |
| --------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `src/domain/`   | Tipos, esquemas, claves de la tabla, ids (`<goalId>-<ULID>`), avance (BR2.3), `readyToStudy` y días vencidos (BR5.4), nota de cierre (BR3.5); en `progress/`, la planta, la cuadrícula y los días de calendario de U4 |
| `src/repo/`     | Acceso a DynamoDB: punteros `ACTIVE_GOAL`, `ACTIVE_SESSION` y `LAST_CLOSED`, índices `GOALSTATUS#…`, lista de espera, transacciones condicionales, motivos de cancelación e idempotencia                              |
| `src/services/` | Reglas de negocio de metas, lista de espera y sesiones; lógica de idempotencia                                                                                                                                        |
| `src/http/`     | Router, formato de errores y registro                                                                                                                                                                                 |
| `src/app.ts`    | Composición de dependencias                                                                                                                                                                                           |

Compilar el paquete de la función: `npm run build --workspace api`, que deja `api/dist/index.mjs`.
