# Entidades: U4 avance (`u4-progress`)

U4 no guarda entidades nuevas. Su avance se calcula siempre a partir de las sesiones completadas, como decide ADR-002 en `components.md`. U4 lee `StudySession` por la interfaz interna `SessionsInternal` del contrato C5 de `contract-summary.md`, y la forma de la respuesta es la del contrato C4.

Este diseño cubre FR5.4 y FR9 de `requirements.md` y las historias de U4 de `unit-of-work-story-map.md` y `stories.md`. Las respuestas Q1 a Q3 de `functional-design-questions.md` fijan las reglas de la planta, la cuadrícula y la vista de las metas terminadas.

```yaml
entities:
  - name: PlantState
    owner: Progress
    description: Estado de la planta; se calcula, nunca se guarda (ADR-002)
    attributes:
      - { name: level, type: integer, required: true, min: 1, max: 5 }
      - { name: levelName, type: enum, required: true, allowed: [semilla, brote, plantaPequena, planta, plantaEnFlor] }
      - { name: state, type: enum, required: true, allowed: [alive, withered, revived] }
      - { name: lastEvent, type: enum, required: false, allowed: [grew, kept, revived, maxed], description: "qué pasó con la última sesión completada, para el mensaje del Resultado" }
    constraints:
      - Se deriva solo de las sesiones completed, ordenadas por closedAt; las discarded no cuentan

  - name: StudyDay
    owner: Progress
    description: Un día de la cuadrícula; se calcula, nunca se guarda
    attributes:
      - { name: date, type: date, required: true }
      - { name: studied, type: boolean, required: true }
      - { name: isToday, type: boolean, required: true }
      - { name: isFuture, type: boolean, required: true, description: "días de esta semana que todavía no llegan (Q2)" }
    constraints:
      - Un día cuenta si tiene al menos una sesión completed con closedLocalDay igual a esa fecha (FR9.4)
```

## Resumen

| Entidad | Cómo se obtiene |
|---|---|
| PlantState | Se recorren en orden todas las sesiones completadas (BR13) |
| StudyDay | Se toman las fechas de cierre local de las sesiones completadas de las últimas 3 semanas, de lunes a domingo (Q2) |

**Fuente de los datos:**

- **Sesiones:** U4 usa `closedLocalDay` y `goalMet` de `StudySession`, que ya existen desde U1.
- **Metas terminadas (Q3):** los hitos de una meta terminada siguen guardados bajo su meta, porque U2 nunca los borra. Para mostrarlos basta con leerlos, sin guardar ninguna copia.
