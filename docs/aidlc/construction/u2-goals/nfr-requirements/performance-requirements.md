# Requisitos de rendimiento: U2 metas completas

Este documento deriva de NFR5 y NFR6 de `requirements.md`, de los flujos W7 a W12 de `functional-spec.md` y de las reglas BR7.3, BR8.1 y BR8.2 de `rules.md`. Respeta los tiempos de espera de `contract-summary.md`. La tecnología está en `tech-stack-decisions.md`.

U2 hereda los objetivos del esqueleto. El Inicio carga en 3 s o menos, la API responde en 500 ms en el percentil 95, el paquete de la interfaz pesa como máximo 200 KB comprimido y cada petición tiene un tiempo de espera de 10 s.

## Requisitos

| ID | Requisito | Cómo se verifica |
|---|---|---|
| NFR5.6 | El Inicio, con el avance real, la fuente, el aviso de fecha y la propuesta de terminar, sigue cargando en 3 s o menos. Los espacios de U2 no agregan peticiones al Inicio: el avance y las fuentes llegan en la misma respuesta de `GET /api/goals/active` | Prueba de punta a punta: el Inicio hace las mismas 2 lecturas que en U1 |
| NFR5.7 | Cada operación nueva de C2 responde en 500 ms o menos en el percentil 95. Ninguna recorre la tabla. La lista de espera y las metas terminadas se leen con una consulta acotada cada una | Prueba de integración: sin comandos `Scan`; alarma de latencia del esqueleto |
| NFR5.8 | Marcar o desmarcar un hito actualiza el avance en pantalla al momento, sin esperar otra lectura completa de la meta | Prueba de la interfaz |
| NFR5.9 | La pantalla Metas completa y `ConfirmDialog` se cargan solo al abrir Metas, en su propio trozo del paquete. Los espacios que U2 llena en P1 y P4 (`goalProgress`, `deadlineNotice`, `sourcePicker` y `closeMilestones`) van con esas pantallas y agregan como máximo 10 KB comprimidos. El total sigue dentro de 200 KB comprimido | Comprobación de tamaño del pipeline |
| NFR6.2 | Marcar hitos en el cierre es opcional. El cierre sigue en 3 acciones obligatorias como máximo | Prueba de punta a punta: cerrar sin marcar hitos toma 3 acciones |
