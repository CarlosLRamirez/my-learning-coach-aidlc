# Entidades: U1 esqueleto (`u1-skeleton`)

Las entidades que crea y usa U1 (`unit-of-work.md`) salen del catálogo de `components.md`, con la forma de los contratos C1-C3 de `contract-summary.md`. Cubren los requisitos FR1, FR2.1, FR5 y FR8 de `requirements.md` y las historias de U1 en `unit-of-work-story-map.md` y `stories.md`. `Source` existe en el modelo para que la sesión pueda referirla, pero su gestión la hace U2.

```yaml
entities:
  - name: UserAccount
    owner: Access
    description: El usuario único. Lo gestiona el servicio de inicio de sesión; la app solo conoce su identificador
    attributes:
      - { name: userId, type: identifier, required: true, unique: true }
      - { name: username, type: text, required: true, unique: true }
    constraints:
      - Existe exactamente un UserAccount
      - La app nunca guarda ni recibe la contraseña

  - name: MacroGoal
    owner: Goals
    description: Meta grande de estudio
    attributes:
      - { name: goalId, type: identifier, required: true, unique: true }
      - { name: name, type: text, required: true, min_length: 1, max_length: 120 }
      - { name: doneDefinition, type: text, required: true, min_length: 1, max_length: 500 }
      - { name: deadline, type: date, required: true }
      - { name: status, type: enum, required: true, allowed: [active, waiting, finished], default: active }
      - { name: createdAt, type: instant, required: true }
      - { name: finishedAt, type: instant, required: false }
    constraints:
      - Como máximo un MacroGoal con status active
    relationships:
      - { to: Milestone, cardinality: "1..*", direction: "MacroGoal tiene hitos" }
      - { to: Source, cardinality: "0..*", direction: "MacroGoal tiene fuentes" }

  - name: Milestone
    owner: Goals
    description: Paso concreto de una meta macro
    attributes:
      - { name: milestoneId, type: identifier, required: true, unique: true }
      - { name: goalId, type: reference, required: true, references: MacroGoal }
      - { name: title, type: text, required: true, min_length: 1, max_length: 120 }
      - { name: position, type: integer, required: true, min: 0 }
      - { name: completed, type: boolean, required: true, default: false }
      - { name: completedAt, type: instant, required: false }

  - name: Source
    owner: Goals
    description: Fuente de estudio de una meta (gestión en U2)
    attributes:
      - { name: sourceId, type: identifier, required: true, unique: true }
      - { name: goalId, type: reference, required: true, references: MacroGoal }
      - { name: name, type: text, required: true, min_length: 1, max_length: 120 }

  - name: StudySession
    owner: StudySession
    description: Una sesión de estudio
    attributes:
      - { name: sessionId, type: identifier, required: true, unique: true }
      - { name: goalId, type: reference, required: true, references: MacroGoal }
      - { name: todayGoal, type: text, required: true, min_length: 1, max_length: 200 }
      - { name: sourceId, type: reference, required: false, references: Source }
      - { name: status, type: enum, required: true, allowed: [active, completed, discarded], default: active }
      - { name: startedAt, type: instant, required: true }
      - { name: closedAt, type: instant, required: false }
      - { name: closedLocalDay, type: date, required: false, description: "día local de la computadora al cerrar" }
      - { name: workSecondsAccumulated, type: integer, required: true, min: 0, default: 0, description: "en U1, segundos entre startedAt y closedAt" }
      - { name: notes, type: text, required: true, default: "", max_length: 20000 }
      - { name: closingNote, type: text, required: false, max_length: 1000 }
      - { name: goalMet, type: boolean, required: false }
      - { name: completedMilestoneIds, type: list of reference, required: true, default: [], references: Milestone }
    constraints:
      - Como máximo una StudySession con status active
      - closingNote, goalMet, closedAt y closedLocalDay son obligatorios cuando status es completed
    relationships:
      - { to: MacroGoal, cardinality: "*..1", direction: "cada sesión pertenece a una meta" }
      - { to: Source, cardinality: "*..0..1", direction: "una sesión puede usar una fuente" }
```

## Resumen

| Entidad | Dueño | Qué guarda | Notas para U1 |
|---|---|---|---|
| UserAccount | Access | El usuario único | Lo crea el servicio de inicio de sesión |
| MacroGoal | Goals | Nombre, definición de terminado, fecha, estado | U1 crea y lee la meta activa |
| Milestone | Goals | Pasos de la meta | U1 los crea con la meta; marcarlos es de U2 |
| Source | Goals | Fuentes de la meta | U1 solo permite que la sesión no tenga fuente |
| StudySession | StudySession | Una sesión de principio a fin | U1 la inicia y la cierra; descartar y el Pomodoro son de U3 |
