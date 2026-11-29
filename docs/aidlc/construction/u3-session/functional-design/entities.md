# Entidades: U3 sesión completa (`u3-session`)

U3 amplía la entidad `StudySession` que creó U1 (`unit-of-work.md`), con los campos del Pomodoro del contrato C3 de `contract-summary.md` y el catálogo de `components.md`. Cubre FR1.3, FR6, FR7 y FR8.5 de `requirements.md` y las historias de U3 en `unit-of-work-story-map.md` y `stories.md`. Las respuestas de `functional-design-questions.md` fijan tres cosas: el búfer en el navegador (Q1), el aviso con sonido (Q2) y la pausa automática con "¿Sigues ahí?" (Q3).

```yaml
entities:
  - name: StudySession
    owner: StudySession
    description: Una sesión de estudio. U3 agrega el estado del Pomodoro, el descarte y el retomar
    attributes:
      - { name: sessionId, type: identifier, required: true, unique: true }
      - { name: status, type: enum, required: true, allowed: [active, completed, discarded] }
      - { name: pomodoroPhase, type: enum, required: true, allowed: [work, break, longBreak], default: work }
      - { name: pomodoroCycle, type: integer, required: true, min: 1, max: 4, default: 1 }
      - { name: phaseRemainingSeconds, type: integer, required: true, min: 0, default: 1500 }
      - { name: paused, type: boolean, required: true, default: false }
      - { name: pauseReason, type: enum, required: false, allowed: [user, idleCheck, resume], description: "por qué está en pausa: el usuario, la pregunta ¿Sigues ahí? o al retomar" }
      - { name: workSecondsAccumulated, type: integer, required: true, min: 0, default: 0, description: "solo segundos de fase work sin pausa; nunca baja" }
      - { name: notes, type: text, required: true, default: "", max_length: 20000 }
      - { name: clientUpdatedAt, type: instant, required: false, description: "hora del navegador del último guardado; solo informativa, no decide nada" }
      - { name: ownerTabId, type: identifier, required: false, description: "pestaña que escribe la sesión (BR10.4)" }
      - { name: revision, type: integer, required: true, min: 0, default: 0, description: "sube en cada guardado aceptado (BR10.4)" }
      - { name: discardedAt, type: instant, required: false }
    constraints:
      - Como máximo una StudySession con status active (U1)
      - workSecondsAccumulated nunca baja; un valor menor que el guardado se ignora (C3)
      - Una sesión discarded no cuenta como día estudiado y no cambia "dónde me quedé"

  - name: PendingSave
    owner: StudySession (solo en el navegador)
    description: Último cambio de la sesión que aún no confirmó el servidor (Q1)
    attributes:
      - { name: sessionId, type: reference, required: true, references: StudySession }
      - { name: notes, type: text, required: true, max_length: 20000 }
      - { name: pomodoroPhase, type: enum, required: true, allowed: [work, break, longBreak] }
      - { name: pomodoroCycle, type: integer, required: true, min: 1, max: 4 }
      - { name: phaseRemainingSeconds, type: integer, required: true, min: 0 }
      - { name: workSecondsAccumulated, type: integer, required: true, min: 0 }
      - { name: paused, type: boolean, required: true }
      - { name: pauseReason, type: enum, required: false, allowed: [user, idleCheck, resume] }
      - { name: tabId, type: identifier, required: true }
      - { name: baseRevision, type: integer, required: true, min: 0 }
      - { name: clientUpdatedAt, type: instant, required: true }
    constraints:
      - Hay como máximo un PendingSave por sesión, el más reciente; cada cambio reemplaza al anterior
      - Se borra cuando el servidor confirma el guardado o cuando la sesión deja de estar activa; no caduca mientras la sesión siga activa
      - Vive en el almacenamiento local de esta computadora; nunca se envía a otro lugar que la API propia
```

## Resumen

| Entidad | Qué cambia en U3 |
|---|---|
| StudySession | Pomodoro (fase, ciclo, segundos restantes, pausa), tiempo de trabajo real, descarte y retomar |
| PendingSave | Nueva y solo en el navegador. Es el búfer sin conexión de Q1, con lo último que falta enviar |
