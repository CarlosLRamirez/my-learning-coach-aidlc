# Reglas de negocio: U2 metas completas (`u2-goals`)

Estas reglas implementan las historias de U2 de `unit-of-work-story-map.md` y `stories.md`, sobre los requisitos de `requirements.md`, el componente Goals de `components.md`, la unidad de `unit-of-work.md` y los contratos C2, C5 y C6 de `contract-summary.md`. Las respuestas Q1, Q2 y Q3 de `functional-design-questions.md` fijan dónde se propone terminar la meta, la lista de espera y las metas terminadas. Las reglas de U1 (BR1-BR4) siguen vigentes.

```yaml
rules:
  - id: BR5.1
    statement: Editar la meta activa cambia lo que muestra el Inicio
    category: policy
    applies_to: MacroGoal (name, doneDefinition, deadline), Milestone.title
    trigger: guardar cambios en P2
    logic: IF los campos pasan la validación de BR2.1 THEN guardar y el Inicio muestra los valores nuevos
    violation: 400 con fields; la interfaz conserva lo escrito
    source: FR2.3
  - id: BR5.2
    statement: Una meta necesita al menos un hito
    category: constraint
    applies_to: Milestone
    trigger: quitar un hito
    logic: IF es el último hito de la meta THEN no quitarlo y mostrar "La meta necesita al menos un hito"; se puede quitar un hito completado si queda otro, y el avance se recalcula
    violation: 409
    source: FR2.3
  - id: BR5.3
    statement: Marcar o desmarcar un hito cambia el avance al momento
    category: calculation
    applies_to: Milestone.completed
    trigger: marcar o desmarcar en P2
    logic: completed cambia; completedAt se guarda al marcar y se borra al desmarcar; el avance se recalcula con BR2.3
    violation: no aplica
    source: FR2.5
  - id: BR5.4
    statement: Fecha límite vencida
    category: calculation
    applies_to: MacroGoal.deadline
    trigger: abrir el Inicio con una meta activa
    logic: IF deadline es anterior al día local de hoy THEN mostrar "Fecha límite vencida hace N días" (N = días locales entre deadline y hoy) junto a la meta, con un enlace a editar la fecha; nada se bloquea
    violation: no aplica
    source: FR2.4
  - id: BR5.5
    statement: Proponer terminar la meta cuando no quedan hitos pendientes
    category: policy
    applies_to: MacroGoal
    trigger: la meta activa tiene al menos un hito y todos sus hitos completados
    logic: IF la meta no tiene hitos THEN no se propone nada; ELSE mostrar en el Inicio el aviso "Completaste todos los hitos" con "Marcar como terminada", y el mismo botón en Metas; cuando exista el Resultado (U4), el botón aparece ahí también (Q1)
    violation: no aplica
    source: FR2.4
  - id: BR5.6
    statement: Solo se termina una meta sin hitos pendientes
    category: validation
    applies_to: POST /api/goals/{goalId}/finish
    trigger: pulsar "Marcar como terminada"
    logic: IF la meta no tiene hitos o queda algún hito sin completar THEN 409; ELSE status = finished, finishedAt = ahora, la meta pasa a "Metas terminadas" y el Inicio invita a activar un interés o crear una meta
    violation: 409
    source: FR2.4
  - id: BR5.7
    statement: Las metas terminadas no se reactivan
    category: constraint
    applies_to: MacroGoal con status finished
    trigger: cualquier intento de activarla o editarla
    logic: una meta finished solo se consulta; responde 409 a cambios (Q3)
    violation: 409
    source: FR2.4
  - id: BR6.1
    statement: La lista de espera vacía lo dice
    category: policy
    applies_to: lista "En espera"
    trigger: ver la lista sin intereses ni metas en espera
    logic: mostrar "No tienes intereses en espera."
    violation: no aplica
    source: FR3.1
  - id: BR6.2
    statement: Agregar y quitar intereses
    category: validation
    applies_to: WaitlistInterest.title
    trigger: pulsar Agregar o Quitar
    logic: IF title vacío o solo espacios THEN no agregar y mostrar "Escribe el interés antes de agregarlo."; ELSE el interés aparece al final de la lista; quitar lo borra de la lista
    violation: 400
    source: FR3.1
  - id: BR6.3
    statement: Una sola lista de espera con intereses y metas pausadas
    category: policy
    applies_to: lista "En espera"
    trigger: ver la lista
    logic: los intereses muestran su título; las metas en espera muestran su nombre y su avance ("2 de 5 hitos"); el orden es por createdAt del interés o waitingSince de la meta, del más antiguo al más nuevo (Q2)
    violation: no aplica
    source: FR3.1, FR3.2
  - id: BR6.4
    statement: Activar algo de la lista pide confirmar si ya hay meta activa
    category: policy
    applies_to: activar un interés o una meta en espera; crear una meta nueva
    trigger: pulsar Activar o Crear con una meta activa
    logic: IF hay meta activa THEN pedir "Solo puedes tener una meta macro activa. ¿Mover <actual> a la lista de espera?"; al confirmar, en una sola operación la actual pasa a waiting (waitingSince = ahora) y la elegida pasa a active
    violation: sin confirmación no cambia nada; el servidor responde 409 sin confirmReplace
    source: FR2.2, FR3.2
  - id: BR6.5
    statement: Una meta en espera conserva todo
    category: constraint
    applies_to: MacroGoal waiting
    trigger: pasar a espera y reactivar
    logic: hitos, sus estados, fuentes y avance no cambian al pasar a waiting ni al volver a active
    violation: no aplica
    source: FR3.2
  - id: BR6.6
    statement: Un interés activado pide lo que le falta
    category: policy
    applies_to: MacroGoal creado desde un interés
    trigger: activar un interés
    logic: la meta queda active con name = title y readyToStudy = false; Metas pide la definición de terminado, la fecha límite y al menos un hito; hasta tenerlos, "Iniciar sesión de estudio" queda desactivado con el motivo
    violation: 409 al iniciar sesión (C3)
    source: FR3.2, FR2.1
  - id: BR6.7
    statement: No se cambia de meta con una sesión activa
    category: constraint
    applies_to: activar o crear con confirmReplace
    trigger: activar otra meta mientras hay una sesión de estudio activa
    logic: IF hay una sesión activa THEN responder 409 con "Termina o descarta la sesión activa antes de cambiar de meta."
    violation: 409
    source: FR7.3
  - id: BR7.1
    statement: Agregar fuentes
    category: validation
    applies_to: Source.name
    trigger: pulsar Agregar fuente en Metas
    logic: IF name vacío o solo espacios THEN no agregar y explicar por qué; ELSE aparece en la lista de fuentes y en el desplegable del Inicio
    violation: 400
    source: FR4.1
  - id: BR7.2
    statement: Quitar una fuente no toca las sesiones pasadas
    category: policy
    applies_to: Source
    trigger: quitar una fuente
    logic: deja de aparecer en Metas y en el desplegable; las sesiones que la usaron guardan su sourceId y muestran "Fuente eliminada"
    violation: no aplica
    source: FR4.1
  - id: BR7.3
    statement: Desplegable de fuente en el Inicio
    category: policy
    applies_to: espacio sourcePicker de P1
    trigger: abrir el Inicio
    logic: el desplegable lista las fuentes de la meta activa con "Sin fuente" primero; IF la meta no tiene fuentes THEN dice "Sin fuentes" y se puede iniciar igual; el servidor acepta en POST /api/sessions solo un sourceId nulo o de una fuente de la meta activa
    violation: 400 si el sourceId no es de la meta activa
    source: FR4.2
  - id: BR8.1
    statement: El Inicio muestra el avance real
    category: calculation
    applies_to: espacio goalProgress de P1
    trigger: abrir el Inicio
    logic: mostrar "N de M hitos" y "P %" con los hitos completados (BR2.3), en lugar del "0 de N" de U1
    violation: no aplica
    source: FR2.5
  - id: BR8.2
    statement: Marcar hitos al cerrar la sesión
    category: policy
    applies_to: espacio closeMilestones de P4; POST /api/sessions/{id}/close
    trigger: cerrar la sesión
    logic: P4 lista los hitos pendientes de la meta activa para marcar los completados hoy; se envían en completedMilestoneIds y se marcan en la misma transacción del cierre (C3, C5); un id que ya no existe (el hito se quitó mientras P4 estaba abierta) se ignora y no impide el cierre; un hito que ya estaba completado queda igual; un id de otra meta hace que nada se guarde
    violation: 400 solo si un id pertenece a otra meta
  - id: BR8.3
    statement: Las metas en espera no se editan
    category: constraint
    applies_to: MacroGoal con status waiting
    trigger: intentar editar una meta en espera, sus hitos o fuentes
    logic: una meta waiting solo se ve en la lista con su avance; para editarla se activa primero (BR6.4); el servidor responde 409 a cambios
    violation: 409
    source: FR2.3, FR3.2
  - id: BR8.4
    statement: Un hito nuevo va al final
    category: calculation
    applies_to: Milestone.position
    trigger: agregar un hito
    logic: position = la mayor position de la meta + 1 (0 si no tiene hitos)
    violation: no aplica
    source: FR2.3
    source: FR8.3
```

## Resumen de reglas

| ID | Regla | Tipo |
|---|---|---|
| BR5.1 | Editar la meta activa | política |
| BR5.2 | Al menos un hito | restricción |
| BR5.3 | Marcar y desmarcar hitos | cálculo |
| BR5.4 | Fecha límite vencida hace N días | cálculo |
| BR5.5 | Proponer terminar la meta | política |
| BR5.6 | Terminar solo sin hitos pendientes | validación |
| BR5.7 | Las terminadas no se reactivan | restricción |
| BR6.1 | Lista vacía | política |
| BR6.2 | Agregar y quitar intereses | validación |
| BR6.3 | Una sola lista "En espera" | política |
| BR6.4 | Confirmar al cambiar de meta | política |
| BR6.5 | Una meta en espera conserva todo | restricción |
| BR6.6 | Un interés activado pide lo que falta | política |
| BR6.7 | No cambiar de meta con una sesión activa | restricción |
| BR7.1 | Agregar fuentes | validación |
| BR7.2 | Quitar fuentes sin tocar el pasado | política |
| BR7.3 | Desplegable de fuente | política |
| BR8.1 | Avance real en el Inicio | cálculo |
| BR8.2 | Hitos completados al cerrar | política |
| BR8.3 | Las metas en espera no se editan | restricción |
| BR8.4 | Un hito nuevo va al final | cálculo |
