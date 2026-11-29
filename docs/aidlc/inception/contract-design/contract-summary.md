# Resumen de contratos: My Learning Coach (MVP)

Este documento fija las fronteras entre las unidades de `unit-of-work.md`, según el grafo de `unit-of-work-dependency.md` (U2, U3 y U4 dependen de U1). Usa las piezas y entidades de `components.md` y los requisitos de `requirements.md`. No hay API pública: el único consumidor externo del servidor es la interfaz de la propia app en el navegador del autor. Todo se despliega como una sola aplicación.

## Contratos

| # | Provider Unit | Consumer | Mechanism | Owner |
|---|---|---|---|---|
| C1 | U1 (Access) | Interfaz web (AppShell); todas las operaciones de C2-C4 | HTTP + JSON; sesión del servicio de inicio de sesión gestionado | U1 |
| C2 | U1 (Goals base), ampliado por U2 | Interfaz web | HTTP + JSON (REST) | U1 define la base; U2 agrega operaciones |
| C3 | U1 (StudySession base), ampliado por U3 | Interfaz web | HTTP + JSON (REST) | U1 define la base; U3 agrega operaciones |
| C4 | U4 (Progress) | Interfaz web | HTTP + JSON (REST) | U4 |
| C5 | U1 (Goals, interno) | StudySession (U1, U3) y Progress (U4) dentro del servidor | Interfaz interna en el mismo proceso | U1 |
| C6 | U1 (AppShell) | U2, U3 y U4 (partes de pantalla) | Contrato de espacios de interfaz | U1 |

## Reglas comunes (Q1, Q3, Q4)

- **Formato:** JSON en UTF-8. Las fechas y horas son instantes ISO 8601 con zona (`2026-12-24T03:15:00-05:00`). Los días locales son fechas `YYYY-MM-DD`.
- **Identidad:** toda operación exige una sesión válida de C1. Sin ella responde `401` y no devuelve datos (FR1.2, NFR1).
- **Errores:** cuerpo `{ "error": { "code": "<CODIGO>", "message": "<texto para mostrar>" } }`. `400` datos inválidos (con `fields` por campo), `401` sin sesión, `404` no existe, `409` conflicto de estado, `500` error del servidor.
- **Reintentos:** la interfaz reintenta `5xx` y fallos de red hasta 3 veces, con esperas de 1 s, 2 s y 4 s más un pequeño azar. Cada escritura lleva la cabecera `Idempotency-Key`, y repetir la misma clave devuelve el mismo resultado sin duplicar. Tras el tercer fallo muestra "No se pudo guardar" con Reintentar (NFR8). Los `4xx` nunca se reintentan.
- **Tiempos de espera:** 10 s por petición.
- **Cambios:** no hay número de versión. Solo se agregan campos opcionales y quien lee ignora los campos que no conoce. Para quitar o cambiar un campo se cambian a la vez la interfaz y el servidor, en el mismo despliegue (Q3).

## C1. Acceso

La entrada la hace el servicio de inicio de sesión gestionado (ADR-004). La app recibe una sesión firmada y nunca ve la contraseña.

```yaml
openapi: 3.0.3
info: { title: Access, version: "0" }
paths:
  /api/me:
    get:
      summary: Devuelve el usuario autenticado (comprueba que la sesión es válida)
      responses:
        "200":
          description: Sesión válida
          content:
            application/json:
              schema:
                type: object
                required: [userId, username]
                properties:
                  userId: { type: string }
                  username: { type: string }
        "401": { description: Sin sesión o sesión vencida }
```

## C2. Metas

```yaml
openapi: 3.0.3
info: { title: Goals, version: "0" }
paths:
  /api/goals/active:
    get:
      summary: Meta macro activa con hitos, fuentes y avance (U1)
      responses:
        "200": { description: Meta activa, content: { application/json: { schema: { $ref: "#/components/schemas/Goal" } } } }
        "404": { description: No hay meta activa (estado de primera vez) }
  /api/goals:
    post:
      summary: Crear meta macro; si ya hay una activa responde 409 salvo que confirmReplace sea true (U1; confirmReplace en U2)
      requestBody:
        content:
          application/json:
            schema:
              type: object
              required: [name, doneDefinition, deadline, milestones]
              properties:
                name: { type: string, minLength: 1 }
                doneDefinition: { type: string, minLength: 1 }
                deadline: { type: string, format: date }
                milestones: { type: array, minItems: 1, items: { type: string, minLength: 1 } }
                confirmReplace: { type: boolean, default: false }
      responses:
        "201": { description: Creada y activa }
        "400": { description: Falta un campo (fields indica cuál) }
        "409": { description: Ya hay una meta activa; se requiere confirmReplace }
  /api/goals/{goalId}:
    patch:
      summary: Editar nombre, definición, fecha (U2)
  /api/goals/{goalId}/milestones:
    post: { summary: Agregar hito (U2) }
  /api/goals/{goalId}/milestones/{milestoneId}:
    patch: { summary: Marcar o desmarcar hito, o renombrar (U2) }
    delete: { summary: Quitar hito; 409 si es el último (U2) }
  /api/goals/{goalId}/sources:
    post: { summary: Agregar fuente (U2) }
  /api/goals/{goalId}/sources/{sourceId}:
    delete: { summary: Quitar fuente (U2) }
  /api/goals/{goalId}/finish:
    post: { summary: Marcar como terminada; 409 si quedan hitos pendientes (U2) }
  /api/waitlist:
    get: { summary: Listar intereses en espera (U2) }
    post: { summary: Agregar interés; 400 si está vacío (U2) }
  /api/waitlist/{interestId}:
    delete: { summary: Quitar interés (U2) }
  /api/waitlist/{interestId}/activate:
    post: { summary: Activar como meta; la actual pasa a espera con su avance (U2) }
components:
  schemas:
    Goal:
      type: object
      required: [goalId, name, doneDefinition, deadline, status, milestones, sources, progress]
      properties:
        goalId: { type: string }
        name: { type: string }
        doneDefinition: { type: string }
        deadline: { type: string, format: date, nullable: true }
        status: { type: string, enum: [active, waiting, finished] }
        milestones:
          type: array
          items:
            type: object
            properties:
              milestoneId: { type: string }
              title: { type: string }
              completed: { type: boolean }
        sources:
          type: array
          items: { type: object, properties: { sourceId: { type: string }, name: { type: string } } }
        progress:
          type: object
          properties:
            completed: { type: integer }
            total: { type: integer }
            percent: { type: integer, description: "redondeado hacia abajo; 0 si total es 0" }
        readyToStudy: { type: boolean, description: "false si falta fecha o hitos (meta activada desde la lista de espera)" }
```

## C3. Sesiones

```yaml
openapi: 3.0.3
info: { title: StudySession, version: "0" }
paths:
  /api/sessions/active:
    get:
      summary: Sesión activa o a medias, si existe (U1; usada por el aviso de U3)
      responses:
        "200": { description: Hay sesión activa, content: { application/json: { schema: { $ref: "#/components/schemas/Session" } } } }
        "404": { description: No hay sesión activa }
  /api/sessions:
    post:
      summary: Iniciar sesión con la meta de hoy (U1)
      requestBody:
        content:
          application/json:
            schema:
              type: object
              required: [todayGoal]
              properties:
                todayGoal: { type: string, minLength: 1 }
                sourceId: { type: string, nullable: true }
      responses:
        "201": { description: Sesión creada }
        "400": { description: Meta de hoy vacía }
        "409": { description: Ya hay una sesión activa (se devuelve en el cuerpo) o la meta no está lista }
  /api/sessions/{sessionId}:
    patch:
      summary: Autoguardado de notas y estado del Pomodoro (U1 notas; U3 estado del reloj)
      requestBody:
        content:
          application/json:
            schema:
              type: object
              properties:
                notes: { type: string }
                pomodoroPhase: { type: string, enum: [work, break, longBreak] }
                pomodoroCycle: { type: integer, minimum: 1, maximum: 4 }
                phaseRemainingSeconds: { type: integer, minimum: 0 }
                workSecondsAccumulated: { type: integer, minimum: 0, description: "solo crece; un valor menor que el guardado se ignora" }
                clientUpdatedAt: { type: string, format: date-time }
      responses:
        "200": { description: Guardado }
        "409": { description: La sesión ya no está activa }
  /api/sessions/{sessionId}/close:
    post:
      summary: Cerrar sesión y marcar hitos en una sola operación atómica (U1; completedMilestoneIds en U2)
      requestBody:
        content:
          application/json:
            schema:
              type: object
              required: [closingNote, goalMet, closedLocalDay]
              properties:
                closingNote: { type: string, description: "al menos 3 letras o números" }
                goalMet: { type: boolean }
                closedLocalDay: { type: string, format: date, description: "día local de la computadora al cerrar" }
                completedMilestoneIds: { type: array, items: { type: string }, default: [] }
      responses:
        "200": { description: Cerrada; repetir con la misma clave devuelve la misma sesión cerrada }
        "400": { description: Nota inválida o falta goalMet }
  /api/sessions/{sessionId}/discard:
    post:
      summary: Descartar sesión activa (U3)
      responses:
        "200": { description: Descartada; no cuenta como día estudiado }
        "409": { description: La sesión no está activa }
  /api/sessions/last-closing-note:
    get:
      summary: Nota de cierre de la última sesión completada ("dónde me quedé") (U1)
      responses:
        "200": { description: "{ closingNote, closedAt }" }
        "404": { description: No hay sesiones completadas }
components:
  schemas:
    Session:
      type: object
      properties:
        sessionId: { type: string }
        status: { type: string, enum: [active, completed, discarded] }
        todayGoal: { type: string }
        sourceId: { type: string, nullable: true }
        notes: { type: string }
        pomodoroPhase: { type: string }
        pomodoroCycle: { type: integer }
        phaseRemainingSeconds: { type: integer }
        workSecondsAccumulated: { type: integer }
        startedAt: { type: string, format: date-time }
```

**Reglas de C3:**
- **Cierre atómico (Q2):** guardar la sesión como completada y marcar `completedMilestoneIds` en Goals ocurre en una sola transacción. Si algo falla, no se guarda nada y la interfaz reintenta con la misma clave. `Milestone.completed` de Goals es la única fuente de verdad. La lista de la sesión es solo un registro de lo que se marcó ese día.
- **Una sola sesión activa (ADR-005):** `POST /api/sessions` responde `409` con la sesión existente. Si dos pestañas autoguardan, gana el valor más reciente según `clientUpdatedAt`, salvo `workSecondsAccumulated`, que nunca baja.
- **Al retomar:** la interfaz vuelve en pausa con la fase y los segundos restantes del último guardado (ADR-003).

## C4. Avance

```yaml
openapi: 3.0.3
info: { title: Progress, version: "0" }
paths:
  /api/progress:
    get:
      summary: Planta y días estudiados de las últimas 3 semanas, calculados (U4)
      parameters:
        - { name: today, in: query, required: true, schema: { type: string, format: date }, description: "día local de la computadora" }
      responses:
        "200":
          description: Avance calculado
          content:
            application/json:
              schema:
                type: object
                properties:
                  plant:
                    type: object
                    properties:
                      level: { type: integer, minimum: 1, maximum: 5 }
                      state: { type: string, enum: [alive, withered, revived] }
                  days:
                    type: array
                    description: "21 días de calendario terminando en today, sin días futuros"
                    items:
                      type: object
                      properties:
                        date: { type: string, format: date }
                        studied: { type: boolean }
                        isToday: { type: boolean }
```

## C5. Interfaz interna de Goals

Dentro del servidor, StudySession y Progress usan estas operaciones de Goals, y nunca leen sus datos directamente:

```yaml
shared-interface: GoalsInternal
owner: U1
operations:
  - name: getActiveGoal
    returns: Goal | none
  - name: completeMilestones
    params: { goalId: string, milestoneIds: [string], transaction: Transaction }
    rule: se ejecuta dentro de la transacción del cierre de sesión (C3); falla si un hito no es de la meta
consumers: [StudySession (U1, U3)]
---
shared-interface: SessionsInternal
owner: U1
operations:
  - name: listCompletedSessions
    params: { fromDay: date, toDay: date }
    returns: [{ sessionId, closedLocalDay, goalMet }]
consumers: [Progress (U4)]
```

## C6. Espacios de las pantallas

U1 es dueño de las pantallas P1 (Inicio) y P4 (Cierre). Las demás unidades solo llenan estos espacios, sin cambiar el resto de la pantalla:

```yaml
ui-slots:
  owner: U1
  screens:
    P1:
      - slot: resumeBanner      # arriba de todo; U3
      - slot: goalProgress      # dentro de la tarjeta de meta; U2 (U1 muestra 0 de N)
      - slot: deadlineNotice    # junto a la fecha; U2
      - slot: plant             # debajo de la meta; U4
      - slot: sourcePicker      # junto a la meta de hoy; U2
    P4:
      - slot: closeMilestones   # entre Sí/No y Completar; U2
  shared-components:
    - ConfirmDialog             # U1 lo provee; U2 y U3 lo usan
    - PrimaryButton             # U1
  notice-priority: [resumeBanner, loadError, deadlineNotice, witheredPlant]
```

## Propiedad de los contratos

- Cada contrato tiene un dueño (tabla de arriba). Una unidad que amplía un contrato ajeno (U2 sobre C2, U3 sobre C3) solo agrega operaciones o campos opcionales.
- Un cambio que rompe a otra unidad necesita el acuerdo del dueño y se despliega con la interfaz y el servidor juntos.
- Los cambios aditivos son seguros porque quien lee ignora los campos desconocidos.

## Preguntas abiertas

| Contract | Question | Blocks |
|---|---|---|
| C1 | Qué servicio concreto de inicio de sesión se usa y cuánto dura la sesión de usuario: se decide en la etapa de requisitos no funcionales | U1 |
| C3 | Cuánto tiempo puede esperar en el navegador un cambio sin conexión antes de avisar que no se guardó | U3 |
