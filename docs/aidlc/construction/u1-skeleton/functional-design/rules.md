# Reglas de negocio: U1 esqueleto (`u1-skeleton`)

Las reglas implementan las historias de U1 (`unit-of-work-story-map.md`, `stories.md`) sobre los requisitos de `requirements.md`, las piezas de `components.md`, la unidad de `unit-of-work.md` y los contratos de `contract-summary.md`. Las respuestas Q1 y Q2 de `functional-design-questions.md` fijan el tiempo y el guardado de las notas mientras U3 no exista.

```yaml
rules:
  - id: BR1.1
    statement: Toda lectura o escritura de datos exige una sesión de usuario válida
    category: authorization
    applies_to: todas las operaciones de C2 y C3
    trigger: cualquier petición al servidor
    logic: IF no hay sesión válida THEN rechazar con 401 y no devolver datos; la interfaz muestra la pantalla de entrada
    violation: 401, ningún dato en la respuesta
    source: FR1.2, NFR1
  - id: BR1.2
    statement: Una entrada correcta lleva al Inicio
    category: policy
    applies_to: P0 Entrada
    trigger: el servicio de inicio de sesión acepta usuario y contraseña
    logic: IF la entrada es válida THEN abrir P1 Inicio
    violation: no aplica
    source: FR1.1
  - id: BR1.3
    statement: Una entrada fallida no dice qué dato falló
    category: validation
    applies_to: P0 Entrada
    trigger: el servicio rechaza la entrada
    logic: IF la entrada falla THEN mostrar "Usuario o contraseña incorrectos" y seguir en P0
    violation: no se entra
    source: FR1.1
  - id: BR2.1
    statement: Una meta macro necesita nombre, definición de terminado, fecha límite y al menos un hito
    category: validation
    applies_to: MacroGoal, Milestone
    trigger: guardar la meta en P2
    logic: IF falta nombre, definición, fecha o no hay ningún hito con texto THEN no guardar y marcar cada campo que falta
    violation: 400 con fields; la interfaz conserva todo lo escrito
    source: FR2.1
  - id: BR2.2
    statement: Sin meta macro activa, el Inicio invita a crearla
    category: policy
    applies_to: P1 Inicio
    trigger: abrir el Inicio
    logic: IF GET /api/goals/active responde 404 THEN mostrar "Aún no tienes una meta macro. Crea la primera para empezar." con "Crear meta macro"
    violation: no aplica
    source: FR5.3
  - id: BR2.3
    statement: El avance es hitos completados entre hitos totales, redondeado hacia abajo
    category: calculation
    applies_to: MacroGoal
    trigger: leer la meta activa
    logic: percent = floor(completados * 100 / total); se muestra "N de M" y "P %"
    violation: no aplica (total siempre es al menos 1 por BR2.1)
    source: FR2.5
  - id: BR2.4
    statement: Solo puede haber una meta macro activa
    category: constraint
    applies_to: MacroGoal
    trigger: crear una meta
    logic: IF ya hay una meta activa THEN rechazar con 409 (la confirmación para reemplazarla llega en U2)
    violation: 409
    source: FR2.2
  - id: BR3.1
    statement: No se inicia una sesión sin la meta de hoy
    category: validation
    applies_to: StudySession.todayGoal
    trigger: pulsar "Iniciar sesión de estudio"
    logic: IF todayGoal está vacía o solo tiene espacios THEN el botón queda desactivado con el motivo visible; el servidor responde 400 si llega vacía
    violation: no se crea la sesión
    source: FR5.2
  - id: BR3.2
    statement: La fuente es opcional
    category: policy
    applies_to: StudySession.sourceId
    trigger: iniciar sesión
    logic: IF no se eligió fuente o la meta no tiene fuentes THEN la sesión muestra "Sin fuente"
    violation: no aplica
    source: FR4.2
  - id: BR3.3
    statement: Solo puede haber una sesión activa
    category: constraint
    applies_to: StudySession
    trigger: iniciar sesión
    logic: IF ya hay una sesión activa THEN responder 409 con esa sesión y abrirla en vez de crear otra
    violation: 409
    source: FR7.3
  - id: BR3.4
    statement: En U1 el tiempo de la sesión es el tiempo entre iniciar y terminar
    category: calculation
    applies_to: StudySession.workSecondsAccumulated
    trigger: pulsar "Terminar sesión"
    logic: workSecondsAccumulated = segundos entre startedAt y el momento de "Terminar sesión", medidos con un reloj que no depende de la hora del sistema; se muestra en minutos
    violation: no aplica
    source: FR6.4
  - id: BR3.5
    statement: La nota de cierre necesita al menos 3 letras o números
    category: validation
    applies_to: StudySession.closingNote
    trigger: completar la sesión
    logic: IF la nota tiene menos de 3 letras o números THEN mostrar "Escribe al menos una línea para cerrar la sesión." y no cerrar
    violation: 400 en el servidor
    source: FR8.1
  - id: BR3.6
    statement: Hay que responder si se cumplió la meta de hoy
    category: validation
    applies_to: StudySession.goalMet
    trigger: completar la sesión
    logic: IF no hay respuesta Sí/No THEN "Completar sesión" queda desactivado con el motivo visible
    violation: 400 en el servidor
    source: FR8.2, NFR6
  - id: BR3.7
    statement: Cerrar una sesión es idempotente
    category: constraint
    applies_to: POST /api/sessions/{id}/close
    trigger: cerrar con la misma Idempotency-Key, o una sesión ya cerrada
    logic: IF la sesión ya está completed THEN devolver la misma sesión cerrada sin crear nada
    violation: no aplica
    source: FR8.4
  - id: BR3.8
    statement: En U1 las notas se guardan al salir del área de notas y al terminar
    category: policy
    applies_to: StudySession.notes
    trigger: el área de notas pierde el foco, o se pulsa "Terminar sesión"
    logic: guardar notes con PATCH /api/sessions/{id}; si falla, reintentar hasta 3 veces y luego mostrar "No se pudo guardar" con Reintentar
    violation: el error se muestra y se registra
    source: FR6.6, NFR8
  - id: BR3.9
    statement: El cierre guarda el día local de la computadora
    category: calculation
    applies_to: StudySession.closedLocalDay
    trigger: completar la sesión
    logic: closedLocalDay = fecha local de la computadora en el momento de completar
    violation: no aplica
    source: FR9.4
  - id: BR4.1
    statement: "Dónde me quedé" es la nota de cierre de la última sesión completada
    category: policy
    applies_to: P1 Inicio
    trigger: abrir el Inicio
    logic: IF hay sesiones completadas THEN mostrar la closingNote de la de closedAt más reciente ELSE mostrar "Todavía no hay sesiones. Tu primera nota de cierre aparecerá aquí."
    violation: no aplica
    source: FR5.1
  - id: BR4.2
    statement: Un error al cargar el Inicio se muestra con Reintentar
    category: policy
    applies_to: P1 Inicio
    trigger: falla una lectura del Inicio
    logic: IF falla la carga tras los reintentos THEN mostrar "No pude cargar tus datos." con Reintentar y registrar el error
    violation: no aplica
    source: NFR8
  - id: BR4.3
    statement: El Inicio muestra la meta y "dónde me quedé" en 3 segundos o menos
    category: constraint
    applies_to: P1 Inicio
    trigger: abrir el Inicio
    logic: la lectura de la meta activa y de la última nota no supera 3 s con una conexión doméstica normal
    violation: se registra como defecto de rendimiento
    source: NFR5
```

## Resumen de reglas

| ID | Regla | Tipo |
|---|---|---|
| BR1.1 | Todo exige sesión de usuario válida | autorización |
| BR1.2 | Entrada correcta lleva al Inicio | política |
| BR1.3 | Entrada fallida con mensaje genérico | validación |
| BR2.1 | La meta necesita nombre, definición, fecha y al menos un hito | validación |
| BR2.2 | Sin meta activa, invitación a crearla | política |
| BR2.3 | Avance = hitos completados / totales | cálculo |
| BR2.4 | Una sola meta activa | restricción |
| BR3.1 | Sin meta de hoy no hay sesión | validación |
| BR3.2 | Fuente opcional | política |
| BR3.3 | Una sola sesión activa | restricción |
| BR3.4 | Tiempo entre iniciar y terminar (U1) | cálculo |
| BR3.5 | Nota de cierre con al menos 3 letras o números | validación |
| BR3.6 | Respuesta Sí/No obligatoria | validación |
| BR3.7 | Cierre idempotente | restricción |
| BR3.8 | Notas guardadas al salir y al terminar (U1) | política |
| BR3.9 | Día local del cierre | cálculo |
| BR4.1 | "Dónde me quedé" | política |
| BR4.2 | Error de carga con Reintentar | política |
| BR4.3 | Inicio en 3 s o menos | restricción |
