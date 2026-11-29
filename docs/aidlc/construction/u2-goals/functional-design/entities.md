# Entidades: U2 metas completas (`u2-goals`)

U2 amplía las entidades que U1 creó (`unit-of-work.md`), siguiendo el catálogo de `components.md` y el contrato C2 de `contract-summary.md`. Cubre FR2.2-FR2.5, FR3, FR4 y FR8.3 de `requirements.md` y las historias de U2 en `unit-of-work-story-map.md` y `stories.md`. Las respuestas de `functional-design-questions.md` fijan tres cosas: dónde se propone terminar la meta (Q1), la lista única "En espera" (Q2) y que las metas terminadas no se reactivan (Q3).

```yaml
entities:
  - name: MacroGoal
    owner: Goals
    description: Meta grande de estudio. U2 usa sus tres estados
    attributes:
      - { name: goalId, type: identifier, required: true, unique: true }
      - { name: name, type: text, required: true, min_length: 1, max_length: 120 }
      - { name: doneDefinition, type: text, required: false, max_length: 500, description: "obligatoria para estar lista para estudiar" }
      - { name: deadline, type: date, required: false, description: "obligatoria para estar lista para estudiar" }
      - { name: status, type: enum, required: true, allowed: [active, waiting, finished] }
      - { name: createdAt, type: instant, required: true }
      - { name: waitingSince, type: instant, required: false, description: "cuándo pasó a la lista de espera; ordena la lista" }
      - { name: finishedAt, type: instant, required: false }
    constraints:
      - Como máximo un MacroGoal con status active
      - Una meta active está lista para estudiar solo si tiene doneDefinition, deadline y al menos un hito
      - Una meta finished no vuelve a otro estado (Q3)
    relationships:
      - { to: Milestone, cardinality: "0..*", direction: "MacroGoal tiene hitos (al menos 1 para estudiar)" }
      - { to: Source, cardinality: "0..*", direction: "MacroGoal tiene fuentes" }

  - name: Milestone
    owner: Goals
    description: Paso concreto de una meta
    attributes:
      - { name: milestoneId, type: identifier, required: true, unique: true }
      - { name: goalId, type: reference, required: true, references: MacroGoal }
      - { name: title, type: text, required: true, min_length: 1, max_length: 120 }
      - { name: position, type: integer, required: true, min: 0 }
      - { name: completed, type: boolean, required: true, default: false }
      - { name: completedAt, type: instant, required: false }

  - name: Source
    owner: Goals
    description: Fuente de estudio de una meta (curso, libro, lab)
    attributes:
      - { name: sourceId, type: identifier, required: true, unique: true }
      - { name: goalId, type: reference, required: true, references: MacroGoal }
      - { name: name, type: text, required: true, min_length: 1, max_length: 120 }
      - { name: createdAt, type: instant, required: true }

  - name: WaitlistInterest
    owner: Goals
    description: Interés suelto anotado en la lista de espera (solo título)
    attributes:
      - { name: interestId, type: identifier, required: true, unique: true }
      - { name: title, type: text, required: true, min_length: 1, max_length: 120 }
      - { name: createdAt, type: instant, required: true }
    constraints:
      - Al activarse se convierte en un MacroGoal active con name = title y deja de existir como interés
```

## Resumen

| Entidad | Qué cambia en U2 |
|---|---|
| MacroGoal | Se editan sus campos. Pasa entre `active` y `waiting`, y de `active` a `finished`. `waitingSince` ordena la lista de espera. Una meta que viene de un interés puede quedar activa sin fecha ni hitos hasta completarlos (`readyToStudy: false` en C2) |
| Milestone | Se agregan, renombran, quitan, marcan y desmarcan |
| Source | Se agregan y se quitan |
| WaitlistInterest | Entidad nueva de U2, del catálogo de `components.md` |

`StudySession` no cambia. Su `completedMilestoneIds` ya existe desde U1 y U2 empieza a llenarlo en el cierre.
