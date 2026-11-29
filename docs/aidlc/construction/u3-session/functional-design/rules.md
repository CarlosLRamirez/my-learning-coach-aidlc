# Reglas de negocio: U3 sesión completa (`u3-session`)

Estas reglas implementan las historias de U3 de `unit-of-work-story-map.md` y `stories.md`, sobre los requisitos de `requirements.md`, el componente StudySession de `components.md`, la unidad de `unit-of-work.md` y el contrato C3 de `contract-summary.md`. Las respuestas Q1 a Q3 de `functional-design-questions.md` fijan el búfer sin conexión, el sonido y la pausa automática. Las reglas de U1 (BR3) siguen vigentes; U3 reemplaza BR3.4 (tiempo) y BR3.8 (guardado al salir) por las de abajo.

```yaml
rules:
  - id: BR9.1
    statement: El Pomodoro arranca al iniciar la sesión
    category: policy
    applies_to: StudySession (pomodoroPhase, pomodoroCycle, phaseRemainingSeconds)
    trigger: se abre P3 con una sesión nueva
    logic: fase work, ciclo 1, 25:00 contando hacia atrás; se muestra "Trabajo, ciclo 1 de 4"
    violation: no aplica
    source: FR6.1
  - id: BR9.2
    statement: Las fases avanzan solas
    category: calculation
    applies_to: StudySession
    trigger: phaseRemainingSeconds llega a 0
    logic: work → break (5:00) en los ciclos 1 a 3; work del ciclo 4 → break (5:00) y luego longBreak (15:00); después de longBreak vuelve a work del ciclo 1; al pasar de break a work el ciclo sube en 1
    violation: no aplica
    source: FR6.1, FR6.2
  - id: BR9.3
    statement: El cambio de fase se anuncia en texto y con un sonido corto
    category: policy
    applies_to: P3
    trigger: cambia la fase
    logic: el texto de la fase cambia ("Descanso", "Descanso largo", "Trabajo, ciclo N de 4") y se anuncia a los lectores de pantalla; suena un tono corto (Q2); si el navegador bloquea el sonido, basta el texto
    violation: no aplica
    source: FR6.5
  - id: BR9.4
    statement: Pausar detiene el reloj y el tiempo estudiado
    category: calculation
    applies_to: StudySession.paused
    trigger: pulsar Pausar o Reanudar
    logic: en pausa no corren phaseRemainingSeconds ni workSecondsAccumulated; Reanudar sigue donde estaba
    violation: no aplica
    source: FR6.3
  - id: BR9.5
    statement: El tiempo estudiado es solo trabajo real
    category: calculation
    applies_to: StudySession.workSecondsAccumulated
    trigger: cada segundo con fase work y sin pausa
    logic: suma solo el tiempo de fase work sin pausa, medido con un reloj que no depende de la hora del sistema; nunca baja ni salta si cambia la hora de la computadora; reemplaza a BR3.4 de U1
    violation: no aplica
    source: FR6.4
  - id: BR9.6
    statement: Pausa automática por inactividad
    category: policy
    applies_to: StudySession
    trigger: termina un descanso largo
    logic: la sesión pasa a pausa con pauseReason idleCheck y muestra "¿Sigues ahí?" con "Sigo aquí" (reanuda el trabajo del ciclo 1) y "Terminar sesión"; mientras espera, nada cuenta como estudiado (Q3)
    violation: no aplica
    source: FR6.4
  - id: BR10.1
    statement: Autoguardado cada 5 segundos como máximo
    category: policy
    applies_to: StudySession (notas y estado del Pomodoro)
    trigger: cualquier cambio en las notas o en el Pomodoro
    logic: se guarda con PATCH /api/sessions/{id} a más tardar 5 s después del cambio; el indicador dice "Guardando..." y luego "Guardado"; reemplaza a BR3.8 de U1
    violation: no aplica
    source: FR7.1
  - id: BR10.2
    statement: Sin conexión, lo escrito queda en el navegador
    category: policy
    applies_to: PendingSave
    trigger: el guardado falla por falta de conexión
    logic: el último estado queda como PendingSave en el almacenamiento local; el indicador dice "Sin conexión, se guardará al volver"; al volver la conexión, o al abrir la app de nuevo, se envía y se borra (Q1). El PendingSave no caduca mientras la sesión siga activa; se borra cuando el servidor confirma, o cuando la sesión se cierra o se descarta. Esto responde la pregunta abierta de C3 sobre cuánto puede esperar un cambio sin conexión: espera sin límite, con el aviso visible desde el primer momento
    violation: no aplica
    source: FR7.1, NFR2
  - id: BR10.3
    statement: Un error al guardar se muestra con Reintentar
    category: policy
    applies_to: indicador de guardado
    trigger: el guardado falla con un error que no es de conexión, tras los reintentos de C3
    logic: el indicador dice "No se pudo guardar" con Reintentar; el error se registra; lo escrito sigue en pantalla y en PendingSave
    violation: no aplica
    source: NFR8
  - id: BR10.4
    statement: Una sola pestaña escribe la sesión a la vez
    category: constraint
    applies_to: PATCH /api/sessions/{id}
    trigger: dos pestañas tienen abierta la misma sesión
    logic: la sesión guarda ownerTabId (la pestaña que la escribe) y revision (un número que sube en cada guardado). Cada guardado lleva el tabId y la baseRevision que la pestaña conoce. El servidor lo aplica solo si tabId = ownerTabId y baseRevision = revision, y entonces sube revision. Si otra pestaña tomó la sesión, responde 409 SESSION_TAKEN con el estado actual. No depende de la hora de la computadora. workSecondsAccumulated nunca baja (C3)
    violation: 409 SESSION_TAKEN. La pestaña rechazada detiene su reloj, conserva lo escrito y muestra "Esta sesión sigue en otra pestaña" con "Usar aquí". Nunca dice "Guardado" si no se guardó
    source: FR7.3, NFR8
  - id: BR10.5
    statement: Tomar la sesión en esta pestaña
    category: policy
    applies_to: StudySession.ownerTabId
    trigger: pulsar "Usar aquí", Retomar o abrir P3 en otra pestaña
    logic: la pestaña envía takeOver con su tabId. El servidor la hace dueña, sube revision y devuelve el estado. Si esta pestaña tenía un PendingSave sin enviar, lo envía primero, en el mismo guardado de toma. Las notas de la pestaña que toma reemplazan a las guardadas solo si su PendingSave es de la misma revision base o más nueva; si no, se conservan las guardadas y lo de esta pestaña se muestra aparte como "Texto no guardado de esta pestaña", para copiarlo
    violation: no aplica
    source: FR7.3, NFR2
  - id: BR11.1
    statement: Aviso de sesión a medias
    category: policy
    applies_to: espacio resumeBanner de P1
    trigger: abrir el Inicio con una sesión activa
    logic: se muestra arriba "Tienes una sesión a medias" con Retomar y "Cerrarla ahora"; tiene prioridad sobre los demás avisos (C6)
    violation: no aplica
    source: FR7.2
  - id: BR11.2
    statement: Retomar vuelve en pausa con lo último guardado
    category: policy
    applies_to: StudySession
    trigger: pulsar Retomar, o abrir P3 en otra pestaña
    logic: P3 abre con la meta de hoy, la fuente, las notas, la fase y los segundos restantes del último guardado, en pausa (pauseReason resume); el tiempo con la app cerrada no cuenta; si hay un PendingSave más reciente, se usa ese
    violation: no aplica
    source: FR7.2, ADR-003
  - id: BR11.3
    statement: "Cerrarla ahora" lleva al cierre
    category: policy
    applies_to: resumeBanner
    trigger: pulsar "Cerrarla ahora"
    logic: lo mismo vale para "Terminar sesión" en P3, que pasa a P4. Si hay un PendingSave, primero se envía (con la toma de BR10.5). Si no se puede enviar (sin conexión o 401), P4 se abre igual con las notas y el tiempo del PendingSave, que es lo más reciente; el cierre en sí espera a que haya conexión o se vuelva a entrar, y no se pierde nada. Sin PendingSave, P4 usa el último guardado
    violation: no aplica
    source: FR7.2
  - id: BR11.4
    statement: La segunda pestaña muestra la misma sesión
    category: constraint
    applies_to: StudySession
    trigger: abrir la app en otra pestaña con una sesión activa
    logic: se muestra la sesión en curso (BR11.1). Al abrir P3 en esa pestaña, toma la sesión (BR10.5) y la abre en pausa; la otra pestaña recibe 409 SESSION_TAKEN en su siguiente guardado, detiene su reloj y lo dice (BR10.4). Así nunca corren dos relojes que guarden. "Iniciar sesión de estudio" responde 409 con esa sesión (BR3.3)
    violation: no aplica
    source: FR7.3
  - id: BR11.5
    statement: La sesión muestra su fuente
    category: policy
    applies_to: P3
    trigger: abrir P3
    logic: se muestra el nombre de la fuente elegida al iniciar, o "Sin fuente"; si la fuente se quitó después, "Fuente eliminada"
    violation: no aplica
    source: FR4.2
  - id: BR12.1
    statement: Descartar pide confirmación
    category: policy
    applies_to: P3
    trigger: pulsar "Descartar sesión"
    logic: se abre ConfirmDialog "¿Descartar esta sesión? No contará como día estudiado."; cancelar deja todo igual
    violation: no aplica
    source: FR8.5
  - id: BR12.2
    statement: Una sesión descartada no deja rastro en el avance
    category: constraint
    applies_to: POST /api/sessions/{id}/discard
    trigger: confirmar el descarte
    logic: status = discarded, discardedAt = ahora, se libera la sesión activa; "dónde me quedé" sigue mostrando la nota anterior y el día no cuenta como estudiado; si la sesión no está activa, 409
    violation: |
      409: la sesión ya se cerró o se descartó en otra pestaña; se vuelve al Inicio con "Esta sesión ya no está activa."
      Sin conexión: se queda en P3 con "Sin conexión: no se pudo descartar. Inténtalo al volver la conexión."
      401: se pide entrar de nuevo y luego se reintenta el descarte con la misma clave
    source: FR8.5
  - id: BR12.3
    statement: Una sesión de usuario vencida no pierde lo escrito
    category: policy
    applies_to: P3
    trigger: un guardado responde 401
    logic: lo escrito queda en PendingSave y en pantalla; se pide entrar de nuevo sin salir de P3; al entrar, se envía el PendingSave y la sesión sigue como estaba
    violation: no aplica
    source: FR1.3
```

## Resumen de reglas

| ID | Regla | Tipo |
|---|---|---|
| BR9.1 | El Pomodoro arranca al iniciar | política |
| BR9.2 | Las fases avanzan solas | cálculo |
| BR9.3 | Aviso en texto y con sonido | política |
| BR9.4 | Pausar detiene todo | cálculo |
| BR9.5 | Solo cuenta el trabajo real | cálculo |
| BR9.6 | Pausa automática con "¿Sigues ahí?" | política |
| BR10.1 | Autoguardado en 5 s o menos | política |
| BR10.2 | Búfer sin conexión en el navegador | política |
| BR10.3 | Error al guardar, con Reintentar | política |
| BR10.4 | Una sola pestaña escribe a la vez | restricción |
| BR10.5 | Tomar la sesión en esta pestaña | política |
| BR11.1 | Aviso de sesión a medias | política |
| BR11.2 | Retomar en pausa | política |
| BR11.3 | "Cerrarla ahora" va al cierre | política |
| BR11.4 | Segunda pestaña, misma sesión | restricción |
| BR11.5 | La sesión muestra su fuente | política |
| BR12.1 | Descartar pide confirmación | política |
| BR12.2 | Descartar no deja rastro | restricción |
| BR12.3 | Sesión de usuario vencida sin pérdidas | política |
