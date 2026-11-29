# Diseño de observabilidad: U2 metas completas

Cómo se cumplen los requisitos de `observability-requirements.md` con la tecnología de `tech-stack-decisions.md`, para los flujos de `functional-spec.md` y el formato de errores de `contract-summary.md`. Ver `logical-components.md`.

- **NFR8.7:**
  - Cada ruta nueva tiene un nombre de operación fijo en el router: `goals.update`, `goals.finish`, `goals.activate`, `goals.listByStatus`, `milestones.add`, `milestones.toggle` (marcar o desmarcar), `milestones.rename`, `milestones.remove`, `sources.add`, `sources.remove`, `waitlist.list`, `waitlist.add`, `waitlist.remove` y `waitlist.activate`.
  - El registrador del esqueleto ya descarta cualquier campo fuera de la lista cerrada, así que los títulos y nombres nunca llegan al registro.
- **NFR8.8:**
  - Cada 409 de regla lleva un `code` propio, y la interfaz lo traduce al mensaje de la regla.
  - Los códigos son `LAST_MILESTONE`, `MILESTONES_PENDING`, `ACTIVE_SESSION`, `GOAL_NOT_EDITABLE`, `GOAL_CHANGED`, `LIMIT_REACHED` y `CONFLICT`. Salen de los motivos de cancelación de la transacción, según `reliability-design.md`.
  - Un `code` desconocido muestra el `message` del servidor.
- **NFR8.9:** los 409 son respuestas 4xx. La alarma `mlc-api-5xx` mira solo los 5xx, así que no la disparan. Se registran con su `errorCode`.
