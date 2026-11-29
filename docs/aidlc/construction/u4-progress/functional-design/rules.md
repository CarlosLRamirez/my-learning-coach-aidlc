# Reglas de negocio: U4 avance (`u4-progress`)

Estas reglas implementan las historias de U4 (`unit-of-work-story-map.md`, `stories.md`) sobre los requisitos de `requirements.md`, el componente Progress de `components.md`, la unidad de `unit-of-work.md` y los contratos C4 y C5 de `contract-summary.md`. Las respuestas Q1 a Q3 de `functional-design-questions.md` las fijan: Q1 confirma las reglas de la planta, Q2 la cuadrícula por semanas y Q3 los hitos de las metas terminadas.

```yaml
rules:
  - id: BR13.1
    statement: La planta empieza viva en nivel 1
    category: calculation
    applies_to: PlantState
    trigger: no hay sesiones completadas
    logic: level = 1 (semilla), state = alive
    violation: no aplica
    source: FR9.1
  - id: BR13.2
    statement: Una sesión con la meta cumplida sube un nivel
    category: calculation
    applies_to: PlantState.level
    trigger: cada sesión completed con goalMet = true, en orden de closedAt y, si dos coinciden, de sessionId (closedAt llega por C5, ver functional-spec.md)
    logic: level = min(level + 1, 5); lastEvent = grew, o maxed si ya estaba en 5
    violation: no aplica
    source: FR9.1
  - id: BR13.3
    statement: Una sesión sin cumplir la meta mantiene viva la planta
    category: calculation
    applies_to: PlantState
    trigger: cada sesión completed con goalMet = false
    logic: el nivel no cambia; la planta queda viva; lastEvent = kept
    violation: no aplica
    source: FR9.1, FR9.3
  - id: BR13.4
    statement: Un día entero sin sesiones marchita la planta
    category: calculation
    applies_to: PlantState.state
    trigger: calcular el estado para hoy
    logic: IF entre el último día con sesión completada y hoy hay al menos un día local completo sin sesiones completadas THEN state = withered, sin perder niveles (Q1); el día de hoy no cuenta todavía, porque aún no terminó
    violation: no aplica
    source: FR9.2
  - id: BR13.5
    statement: Una sesión revive la planta marchita
    category: calculation
    applies_to: PlantState
    trigger: una sesión completed cuando la planta estaba marchita
    logic: state = revived (se muestra como viva); lastEvent = revived; si goalMet = true, además sube un nivel (BR13.2). revived solo describe la última sesión. Con la siguiente sesión completada sin que la planta se haya marchitado antes, vuelve a alive. Si se marchita antes, pasa a withered
    violation: no aplica
    source: FR9.3
  - id: BR13.6
    statement: El estado de la planta se dice en texto
    category: policy
    applies_to: espacio plant de P1, P5
    trigger: mostrar la planta
    logic: |
      Viva: "<Nombre>, nivel N de 5".
      Marchita: "Se marchitó: una sesión hoy la revive".
      En P5, según lastEvent: "Creció", "Hoy no creció; mañana es otra sesión", "Revivió" o "Ya está en flor".
      La ilustración acompaña al texto, nunca lo reemplaza.
    violation: no aplica
    source: FR5.4, NFR4
  - id: BR14.1
    statement: La cuadrícula son tres semanas de lunes a domingo
    category: calculation
    applies_to: StudyDay
    trigger: mostrar la cuadrícula
    logic: las filas son la semana actual y las dos anteriores, de lunes a domingo según el calendario local; los días posteriores a hoy se muestran vacíos (isFuture) (Q2)
    violation: no aplica
    source: FR9.4
  - id: BR14.2
    statement: Un día estudiado es un día con al menos una sesión completada
    category: calculation
    applies_to: StudyDay.studied
    trigger: calcular cada día
    logic: studied = existe una sesión completed con closedLocalDay = date, se haya cumplido la meta o no; las descartadas no cuentan; la sesión cuenta para el día local en que se cerró
    violation: no aplica
    source: FR9.4
  - id: BR14.3
    statement: Los días se cuentan por fecha de calendario, no por horas
    category: calculation
    applies_to: StudyDay.date
    trigger: armar las fechas de la cuadrícula
    logic: las fechas se generan sumando días de calendario a partir de una fecha YYYY-MM-DD, nunca sumando 24 horas; así un cambio de horario de verano no repite ni salta días
    violation: no aplica
    source: FR9.4
  - id: BR14.4
    statement: Cada día se lee con un lector de pantalla
    category: policy
    applies_to: cuadrícula
    trigger: mostrar la cuadrícula
    logic: cada celda tiene su fecha en texto y "estudiado" o "no estudiado"; un día estudiado lleva una marca que no es solo color; hoy se distingue con texto
    violation: no aplica
    source: FR9.4, NFR4
  - id: BR15.1
    statement: El Resultado resume la sesión recién cerrada
    category: policy
    applies_to: P5 Resultado
    trigger: la sesión se completó
    logic: P5 muestra el tiempo real ("50 min", de la respuesta del cierre en C3), el avance nuevo de la meta (de GET /api/goals/active en C2), la planta con su mensaje (BR13.6) y la cuadrícula (de C4); si ya no quedan hitos pendientes, muestra "Marcar la meta como terminada" con la operación de U2
    violation: si falla la carga del avance, P5 muestra el tiempo y "No pude cargar tu avance." con Reintentar; la sesión ya quedó cerrada
    source: FR9.5, FR2.4
  - id: BR15.2
    statement: Volver al inicio muestra la nota nueva
    category: policy
    applies_to: P5
    trigger: pulsar "Volver al inicio"
    logic: se abre P1 y "dónde me quedé" muestra la nota de cierre recién guardada
    violation: no aplica
    source: FR5.1
  - id: BR15.3
    statement: Las metas terminadas muestran sus hitos
    category: policy
    applies_to: "Metas terminadas" en P2
    trigger: abrir una meta terminada
    logic: se muestran sus hitos con su estado, solo para leer (Q3); se leen con la operación nueva GET /api/goals/{goalId} de C2, sin guardar una copia
    violation: si falla, "No pude cargar los hitos." con Reintentar
    source: FR2.4
```

## Resumen de reglas

| ID | Regla | Tipo |
|---|---|---|
| BR13.1 | La planta empieza viva en nivel 1 | cálculo |
| BR13.2 | La meta cumplida sube un nivel, hasta 5 | cálculo |
| BR13.3 | La meta no cumplida la mantiene viva | cálculo |
| BR13.4 | Un día entero sin sesiones la marchita | cálculo |
| BR13.5 | Una sesión la revive | cálculo |
| BR13.6 | El estado se dice en texto | política |
| BR14.1 | Tres semanas de lunes a domingo | cálculo |
| BR14.2 | Día estudiado = al menos una sesión completada | cálculo |
| BR14.3 | Días de calendario, sin saltos por el horario de verano | cálculo |
| BR14.4 | Cada día se lee en voz | política |
| BR15.1 | Resultado de la sesión | política |
| BR15.2 | Volver al inicio con la nota nueva | política |
| BR15.3 | Hitos de las metas terminadas | política |
