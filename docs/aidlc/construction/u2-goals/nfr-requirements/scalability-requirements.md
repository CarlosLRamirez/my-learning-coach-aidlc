# Requisitos de escalabilidad y costo: U2 metas completas

Este documento deriva de NFR3 de `requirements.md`, de las entidades de `entities.md`, de las reglas BR6.3 y BR8.4 de `rules.md` y de los flujos de `functional-spec.md`. Respeta el contrato C2 de `contract-summary.md`. La tecnología está en `tech-stack-decisions.md`.

U2 hereda el tope de 5 USD al mes, la ausencia de costos fijos y el límite de peticiones de la API.

## Requisitos

| ID | Requisito | Cómo se verifica |
|---|---|---|
| NFR3.5 | Cada meta tiene como máximo 40 hitos y 40 fuentes. El tope se exige al crear la meta (`POST /api/goals`), al agregar y al activar un interés. La lista de espera admite como máximo 200 intereses. Pasar un límite responde 409 con un mensaje claro. Ninguna transacción reescribe los hitos ni las fuentes. La más grande es crear una meta, con 40 hitos más la meta, el puntero y la clave de idempotencia: 43 elementos, por debajo del máximo de 100 de la tabla. Cada lectura de una meta cabe en una sola página | Pruebas de integración en los límites |
| NFR3.6 | U2 no agrega recursos ni índices secundarios. Las metas en espera y terminadas se listan con elementos de índice propios (`GOALSTATUS#<status>#<goalId>`). Se escriben en la misma transacción que cambia el estado y se leen con una consulta por prefijo con lectura inmediata tras la escritura. El costo estimado sigue por debajo de 1,50 USD al mes | Revisión de la infraestructura y alertas de AWS Budgets del esqueleto; prueba de integración: la lista refleja el cambio justo después de escribir |
| NFR3.7 | Un año de uso de un solo usuario no cambia los tiempos de NFR5.7. Se prueba con unas 20 metas, 500 hitos y 200 intereses, el máximo de NFR3.5 | Prueba de integración con ese volumen de datos |
