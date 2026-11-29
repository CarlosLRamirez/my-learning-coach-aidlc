# Diseño de rendimiento: U2 metas completas

Cómo se cumplen los requisitos de `performance-requirements.md` con la tecnología de `tech-stack-decisions.md`, para los flujos W7 a W12 de `functional-spec.md` y los tiempos de espera de `contract-summary.md`. Ver `logical-components.md`.

- **NFR5.6:**
  - `GET /api/goals/active` ya devuelve la meta con sus hitos y fuentes en una consulta por prefijo, así que el Inicio no hace peticiones nuevas.
  - El aviso de fecha y la propuesta de terminar se calculan en el navegador con esos mismos datos.
- **NFR5.7:**
  - Cada operación nueva lee por clave o por prefijo, y escribe en una transacción (ver `scalability-design.md`).
  - Las pruebas de integración espían el cliente y fallan si aparece un `Scan`.
- **NFR5.8:**
  - Marcar o desmarcar un hito actualiza el estado local de la pantalla al momento.
  - Si el servidor responde con error, la casilla vuelve a su estado anterior y aparece el mensaje con Reintentar (NFR8.8).
- **NFR5.9:**
  - P2 completa y `ConfirmDialog` van en el trozo que se carga con `React.lazy` al abrir Metas.
  - Los espacios de P1 y P4 van en el paquete principal.
  - La comprobación del pipeline mide el total, que no puede pasar de 200 KB, y además el aumento del paquete principal, que no puede pasar de 10 KB.
- **NFR6.2:** las casillas de `closeMilestones` empiezan sin marcar y no son obligatorias. El cierre sigue en 3 acciones obligatorias.
