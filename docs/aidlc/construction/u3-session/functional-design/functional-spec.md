# Especificación funcional: U3 sesión completa (`u3-session`)

U3 implementa estas historias de `stories.md`, según `unit-of-work-story-map.md`: US1.2, US4.1, US4.2, US4.3, US5.2 y US7.1. Se basa en `unit-of-work.md`, `requirements.md`, `components.md` y el contrato C3 de `contract-summary.md`, con sus espacios de C6. Las entidades están en `entities.md` y las reglas en `rules.md`. Las decisiones Q1 a Q3 están en `functional-design-questions.md`.

U3 completa P3 Sesión: Pomodoro, autoguardado, descartar y el nombre de la fuente. También llena el espacio `resumeBanner` de P1.

## Flujos

### W13. Estudiar con el Pomodoro (US4.1, US4.3)

1. Al abrir P3 con una sesión nueva, el Pomodoro dice "Trabajo, ciclo 1 de 4" y cuenta desde 25:00 (BR9.1). La pantalla muestra también la meta de hoy y la fuente (BR11.5).
2. Al llegar a 0, la fase pasa sola a la siguiente (BR9.2). El cambio se anuncia en texto y con un tono corto (BR9.3).
3. Pausar y Reanudar detienen y siguen el reloj. En pausa no cuenta tiempo estudiado (BR9.4).
4. El tiempo estudiado suma solo la fase de trabajo sin pausa. Usa un reloj que no depende de la hora de la computadora (BR9.5).
5. Al terminar un descanso largo, la sesión se pausa sola y muestra "¿Sigues ahí?" (BR9.6):
   - "Sigo aquí" → Trabajo, ciclo 1 de 4;
   - "Terminar sesión" → P4.
6. Todo se usa con teclado: Pausar, Reanudar, las notas, Terminar y Descartar.

### W14. Notas que se guardan solas (US4.2)

1. Cada cambio en las notas o en el Pomodoro se guarda en 5 s o menos (BR10.1). El indicador dice "Guardando..." y después "Guardado".
2. Si no hay conexión:
   - el último estado queda en el navegador;
   - el indicador dice "Sin conexión, se guardará al volver";
   - al volver la conexión, se envía solo (BR10.2).
3. Si el guardado falla por otro error, el indicador dice "No se pudo guardar" con Reintentar, y el error se registra (BR10.3).
4. Si hay dos pestañas, solo una escribe la sesión: la que la tomó por última vez (BR10.4, BR10.5).
   - La otra recibe "Esta sesión sigue en otra pestaña", detiene su reloj y ofrece "Usar aquí".
   - Nunca se muestra "Guardado" si el servidor no aceptó el cambio.
   - El orden lo decide un número de revisión del servidor, no la hora de la computadora.
5. Lo guardado vive en la cuenta de AWS. Borrar los datos del navegador no lo pierde, salvo un cambio que aún no se envió.

### W15. Sesión de usuario vencida (US1.2)

1. Si un guardado responde 401, lo escrito queda en pantalla y en el búfer, y se pide entrar de nuevo sin salir de P3 (BR12.3).
2. Al entrar, se envía el búfer y la sesión sigue con sus notas, su meta y su tiempo.

### W16. Retomar una sesión a medias (US7.1)

1. Al abrir el Inicio con una sesión activa, `resumeBanner` muestra "Tienes una sesión a medias" con Retomar y "Cerrarla ahora" (BR11.1).
2. Retomar abre P3 en pausa con lo último guardado. Si el búfer del navegador es más reciente, usa el búfer (BR11.2). El tiempo con la app cerrada no cuenta.
3. "Cerrarla ahora" envía primero lo que quedó en el búfer y abre P4 con lo más reciente (BR11.3). Si no hay conexión, P4 se abre con el búfer y el cierre espera la conexión, sin perder nada.
4. En una segunda pestaña se ve la misma sesión, y no se puede crear otra. Al abrirla ahí, esa pestaña la toma y la otra se detiene (BR11.4, BR10.5).

### W17. Descartar (US5.2)

1. "Descartar sesión" abre `ConfirmDialog` con "¿Descartar esta sesión? No contará como día estudiado." (BR12.1).
2. Al confirmar → `POST /api/sessions/{id}/discard` y vuelve al Inicio. "Dónde me quedé" muestra la nota anterior y el día no cuenta (BR12.2). El búfer del navegador se borra.
3. Al cancelar, todo sigue igual.
4. Si falla (BR12.2):
   - Sin conexión: se queda en P3 con el aviso.
   - 401: se pide entrar de nuevo y se reintenta.
   - 409: la sesión ya no estaba activa, así que vuelve al Inicio con "Esta sesión ya no está activa."

## Máquina de estados: StudySession (completa)

| Estado actual | Evento | Condición | Siguiente estado | Acciones |
|---|---|---|---|---|
| (ninguno) | Iniciar | U1 y U2 | active (corriendo) | fase work, ciclo 1, 25:00 |
| active (corriendo) | Fin de fase | — | active (corriendo) | siguiente fase (BR9.2), aviso (BR9.3) |
| active (corriendo) | Fin de descanso largo | — | active (en pausa, idleCheck) | "¿Sigues ahí?" (BR9.6) |
| active (corriendo) | Pausar | — | active (en pausa, user) | se detiene el reloj |
| active (en pausa) | Reanudar o "Sigo aquí" | — | active (corriendo) | el reloj sigue |
| active (cualquiera) | App cerrada y vuelta a abrir | — | active (en pausa, resume) | aviso de sesión a medias |
| active | Completar | U1 y U2 | completed | cierre de U1 y U2 |
| active | Descartar | confirmación | discarded | se libera la sesión activa |

Estados finales: completed y discarded.

## Pomodoro (resumen de BR9.2)

| Fase | Duración | Siguiente |
|---|---|---|
| Trabajo, ciclo N (1 a 4) | 25:00 | Descanso |
| Descanso tras los ciclos 1 a 3 | 5:00 | Trabajo, ciclo N+1 |
| Descanso tras el ciclo 4 | 5:00 | Descanso largo |
| Descanso largo | 15:00 | Pausa automática "¿Sigues ahí?" y luego Trabajo, ciclo 1 |

## Diagrama de entidades (derivado de `entities.md`)

```mermaid
erDiagram
    StudySession ||--o| PendingSave : "tiene en el navegador"
```

<!-- Text fallback: una StudySession tiene como máximo un PendingSave, que vive solo en el navegador de esta computadora hasta que el servidor confirma el guardado. -->

## Resumen de reglas (derivado de `rules.md`)

- **Pomodoro:**
  - Arranca solo (BR9.1) y las fases avanzan solas (BR9.2).
  - Cada cambio de fase se avisa con texto y sonido (BR9.3).
  - La pausa detiene el reloj (BR9.4), y solo cuenta el trabajo real (BR9.5).
  - Tras cada descanso largo, se pausa solo con "¿Sigues ahí?" (BR9.6).
- **Guardado:**
  - Se guarda en 5 s o menos (BR10.1).
  - Sin conexión, el cambio queda en el navegador (BR10.2). Un error se muestra con Reintentar (BR10.3).
  - Entre pestañas gana el guardado más reciente (BR10.4).
- **Retomar:**
  - Aviso de sesión a medias en el Inicio (BR11.1).
  - Retomar abre en pausa (BR11.2) y "Cerrarla ahora" va al cierre (BR11.3).
  - Una segunda pestaña muestra la misma sesión (BR11.4).
  - La sesión muestra su fuente (BR11.5).
- **Descartar:** pide confirmación (BR12.1) y no deja rastro (BR12.2).
- **Sesión de usuario vencida:** no pierde lo escrito (BR12.3).

## Lo que U3 agrega al contrato C3

`PATCH /api/sessions/{sessionId}` ya define los campos del Pomodoro y `clientUpdatedAt`. `POST /api/sessions/{id}/discard` ya está en C3. U3 agrega:

- **En el cuerpo de `PATCH`:** `paused`, `pauseReason`, `tabId`, `baseRevision` y `takeOver` (opcional). Las pausas se guardan como cualquier cambio, así sobreviven a recargar y otra pestaña las ve.
- **En el esquema `Session`:** `paused`, `pauseReason`, `ownerTabId`, `revision` y `sourceName`. `sourceName` lo resuelve el servidor desde la meta, o vale "Fuente eliminada".
- **Respuesta nueva:** 409 `SESSION_TAKEN`, con el estado actual en el cuerpo.

Quien lee ignora los campos que no conoce. `tabId` y `baseRevision` pasan a ser obligatorios en `PATCH`, así que la interfaz y el servidor se cambian en el mismo despliegue (regla de cambios de C3).

Con esto queda resuelta la pregunta abierta de C3: un cambio sin conexión espera en el navegador sin límite mientras la sesión siga activa, con el aviso visible desde el primer momento (BR10.2).

## Fuera de U3

| Comportamiento | Unidad |
|---|---|
| Planta, días estudiados y pantalla Resultado | U4 |
