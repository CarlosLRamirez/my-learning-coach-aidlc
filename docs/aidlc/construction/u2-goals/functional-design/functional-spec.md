# Especificación funcional: U2 metas completas (`u2-goals`)

U2 implementa estas historias de `stories.md`, según `unit-of-work-story-map.md`:

- US2.2 a US2.6;
- la parte de U2 de US3.1 (avance con hitos marcados), US3.2 (desplegable de fuente) y US5.1 (hitos completados hoy, AC5.1.4).

Se basa en `unit-of-work.md`, `requirements.md`, `components.md` y los contratos C2, C5 y C6 de `contract-summary.md`. Las entidades están en `entities.md` y las reglas en `rules.md`. Las decisiones Q1 a Q3 están en `functional-design-questions.md`.

U2 llena los espacios de C6 que U1 dejó vacíos: `goalProgress`, `deadlineNotice` y `sourcePicker` en P1, y `closeMilestones` en P4. Además completa P2 Metas.

## Flujos

### W7. Editar la meta y sus hitos (US2.2)

1. En P2, el autor cambia el nombre, la definición de terminado, la fecha límite o el texto de un hito, y pulsa Guardar.
2. Si la validación de BR2.1 pasa → `PATCH /api/goals/{goalId}` y el Inicio muestra los cambios (BR5.1). Si no pasa → se marca cada campo, sin borrar lo escrito.
3. "+ Agregar hito" → `POST /api/goals/{goalId}/milestones`.
4. Quitar un hito:
   - si es el último → aparece "La meta necesita al menos un hito" y no se quita (BR5.2);
   - si no → `DELETE /api/goals/{goalId}/milestones/{milestoneId}`.
5. Marcar o desmarcar un hito → `PATCH /api/goals/{goalId}/milestones/{milestoneId}` con `completed`. El avance cambia al momento (BR5.3).

### W8. Fecha vencida y terminar la meta (US2.3)

1. Al abrir el Inicio, si la fecha límite ya pasó → aparece "Fecha límite vencida hace N días" en `deadlineNotice`, con "Editar fecha", que abre P2. Nada se bloquea (BR5.4).
2. Si todos los hitos están completados → el Inicio muestra "Completaste todos los hitos" con "Marcar como terminada" (BR5.5, Q1). Metas muestra el mismo botón.
3. "Marcar como terminada" → `POST /api/goals/{goalId}/finish`:
   - si quedan hitos pendientes → 409 (BR5.6);
   - si no → la meta pasa a "Metas terminadas". El Inicio vuelve al estado sin meta activa y ofrece "Activar un interés" y "Crear meta macro".
4. "Metas terminadas" es una lista de solo lectura, con el nombre, la fecha en que se terminó y los hitos (BR5.7, Q3).

### W9. Lista de espera (US2.4)

1. P2 muestra la sección "En espera" (BR6.3, Q2). Es una sola lista:
   - los intereses muestran su título;
   - las metas en espera muestran su nombre y su avance.
2. Si está vacía → "No tienes intereses en espera." (BR6.1).
3. Escribir un interés y pulsar Agregar → `POST /api/waitlist`, y el interés aparece al final. Si está vacío → no se agrega y se dice por qué (BR6.2).
4. Quitar un interés → `DELETE /api/waitlist/{interestId}`.

### W10. Cambiar de meta (US2.5)

1. El autor pulsa Activar en un interés o en una meta en espera.
2. Si hay una sesión de estudio activa → 409 con "Termina o descarta la sesión activa antes de cambiar de meta." (BR6.7).
3. Si hay una meta activa → se abre `ConfirmDialog` con "Solo puedes tener una meta macro activa. ¿Mover <actual> a la lista de espera?" (BR6.4):
   - si cancela → nada cambia;
   - si confirma → `POST /api/waitlist/{interestId}/activate`, o `POST /api/goals/{goalId}/activate` para una meta en espera, con `confirmReplace: true`.
4. En una sola operación, la meta actual pasa a espera con todo intacto (BR6.5) y la elegida queda activa.
5. Si la elegida era un interés → Metas pide la definición de terminado, la fecha límite y al menos un hito. Hasta tenerlos, "Iniciar sesión de estudio" queda desactivado con el motivo (BR6.6).
6. "Crear meta macro" con una meta activa usa la misma confirmación (`POST /api/goals` con `confirmReplace`).

### W11. Fuentes (US2.6, US3.2)

1. En P2, "Agregar fuente" con un nombre → `POST /api/goals/{goalId}/sources`. Aparece en la lista y en el desplegable del Inicio (BR7.1).
2. Quitar una fuente → `DELETE /api/goals/{goalId}/sources/{sourceId}`. Las sesiones pasadas no cambian (BR7.2).
3. En el Inicio, `sourcePicker` lista "Sin fuente" y luego las fuentes de la meta. Si la meta no tiene fuentes, dice "Sin fuentes" y se puede iniciar igual. La fuente elegida viaja en `POST /api/sessions` (BR7.3).

### W12. Avance en el Inicio y en el cierre (US3.1, US5.1)

1. `goalProgress` muestra "N de M hitos" y "P %" con los hitos completados (BR8.1).
2. En P4, `closeMilestones` lista los hitos pendientes de la meta activa, con una casilla por hito. Marcarlos es opcional y no suma acciones obligatorias al cierre.
3. "Completar sesión" envía `completedMilestoneIds`. El cierre y el marcado ocurren en la misma transacción (BR8.2, C3, C5). Si uno falla, no se guarda nada y se reintenta con la misma clave.
4. Al volver al Inicio, el avance ya incluye los hitos marcados (de 1 de 4 a 2 de 4, "50 %").
5. Si con eso se completan todos los hitos, aparece la propuesta de W8, paso 2.

## Máquina de estados: MacroGoal

| Estado actual | Evento | Condición | Siguiente estado | Acciones |
|---|---|---|---|---|
| (ninguno) | Crear | BR2.1; sin otra activa, o con confirmación | active | si había otra activa, esa pasa a waiting |
| (interés) | Activar interés | confirmación si hay activa; sin sesión activa | active | name = title, readyToStudy = false; el interés deja de existir |
| active | Activar otra | confirmación; sin sesión activa | waiting | waitingSince = ahora; hitos, fuentes y avance intactos |
| waiting | Activar | confirmación si hay activa; sin sesión activa | active | la activa pasa a waiting |
| active | Marcar como terminada | todos los hitos completados | finished | finishedAt = ahora |
| finished | cualquier cambio | — | finished | 409 (Q3) |

Estado final: finished.

## Máquina de estados: Milestone

| Estado actual | Evento | Condición | Siguiente estado |
|---|---|---|---|
| pendiente | Marcar (en Metas o en el cierre) | la meta está activa | completado |
| completado | Desmarcar (en Metas) | la meta está activa | pendiente |
| cualquiera | Quitar | no es el último hito | (eliminado) |

## Diagrama de entidades (derivado de `entities.md`)

```mermaid
erDiagram
    MacroGoal ||--o{ Milestone : "tiene"
    MacroGoal ||--o{ Source : "tiene"
    WaitlistInterest |o--o| MacroGoal : "se activa como"
    MacroGoal ||--o{ StudySession : "recibe"
```

<!-- Text fallback: una MacroGoal tiene cero o más Milestone (al menos uno para estudiar) y cero o más Source. Un WaitlistInterest, al activarse, se convierte en una MacroGoal. Una MacroGoal recibe cero o más StudySession. -->

## Resumen de reglas (derivado de `rules.md`)

- **Editar:** la meta activa se edita con la validación de U1 (BR5.1). Siempre queda al menos un hito (BR5.2). Marcar y desmarcar cambia el avance (BR5.3).
- **Fecha y fin:**
  - El Inicio avisa si la fecha límite venció (BR5.4).
  - Sin hitos pendientes, se propone terminar la meta en el Inicio y en Metas (BR5.5).
  - Solo se termina sin hitos pendientes (BR5.6), y una meta terminada no vuelve (BR5.7).
- **Lista de espera:**
  - Hay un mensaje para la lista vacía (BR6.1), y los intereses se agregan y se quitan con validación (BR6.2).
  - Es una sola lista con intereses y metas pausadas (BR6.3).
  - Cambiar de meta pide confirmación (BR6.4), la meta pausada conserva todo (BR6.5) y un interés activado pide lo que le falta (BR6.6).
  - No se cambia de meta con una sesión activa (BR6.7).
- **Fuentes:** se agregan con validación (BR7.1). Quitar una no toca el pasado (BR7.2). El desplegable del Inicio ofrece "Sin fuente" o "Sin fuentes" (BR7.3).
- **Avance:** el Inicio muestra el avance real (BR8.1) y el cierre marca hitos en la misma transacción (BR8.2).

## Contrato: lo que U2 agrega a C2

Las rutas ya listadas en C2 (`PATCH /api/goals/{goalId}`, hitos, fuentes, `finish` y `waitlist`) se usan tal como están. U2 agrega tres cosas, todas compatibles hacia atrás porque solo suman:

- `POST /api/goals/{goalId}/activate`, con `confirmReplace`, para reactivar una meta en espera;
- `GET /api/goals?status=waiting|finished`, para la lista de espera y las metas terminadas;
- en `GET /api/waitlist`, que cada elemento diga si es un interés o una meta (`kind: interest | goal`), con el avance de las metas.

Además, U2 relaja un campo del esquema `Goal` de C2: `doneDefinition` pasa a admitir `null`, igual que `deadline`. Así cabe una meta que viene de un interés antes de tener definición; `readyToStudy: false` lo indica. Es compatible porque U1 siempre la envía con valor. U2 debe dejarlo escrito en `contract-summary.md` al construir.

**Otras reglas nuevas:**

- Las metas en espera no se editan hasta activarlas (BR8.3).
- Un hito nuevo va al final de la lista (BR8.4).
- La fuente de una sesión tiene que ser de la meta activa (BR7.3).
- Un hito quitado mientras el cierre estaba abierto no impide cerrar (BR8.2).
- Solo se propone o se permite terminar una meta que tenga al menos un hito, todos completados (BR5.5, BR5.6).

## Fuera de U2

| Comportamiento | Unidad |
|---|---|
| Botón "Marcar como terminada" en la pantalla Resultado | U4 (usa la operación de U2) |
| Aviso de sesión a medias en el Inicio | U3 |
| Planta y días estudiados | U4 |
