# Diseño de seguridad: U2 metas completas

Cómo se cumplen los requisitos de `security-requirements.md` con la tecnología de `tech-stack-decisions.md`, para los flujos W7 a W12 de `functional-spec.md` y el contrato C2 de `contract-summary.md`. Los componentes están en `logical-components.md`.

U2 usa el autorizador, la validación con esquemas, el registro de campos cerrados y la política de contenido del esqueleto. Solo agrega lo que sigue.

## Requisitos

- **NFR1.13:**
  - Las rutas nuevas se declaran en la API HTTP con el mismo autorizador JWT que las de U1: edición de la meta, hitos, fuentes, `finish`, `activate`, la lista de espera y el listado por estado.
  - El router de la función mantiene la defensa del esqueleto: sin el claim `sub`, responde 401.
  - Una prueba de infraestructura comprueba que ninguna ruta nueva queda sin autorizador.
- **NFR1.14:** cada ruta nueva tiene su esquema de zod y se valida antes de cualquier lógica.
  - **Límites:** textos de 1 a 120 caracteres; definición de hasta 500; fecha `YYYY-MM-DD`.
  - **Topes de lista:** como máximo 40 hitos al crear la meta.
  - **Editar con `PATCH`:** acepta campos parciales y valida solo los que llegan. Si la meta ya está lista para estudiar, no se puede dejar `doneDefinition` vacía ni quitar la fecha.
- **NFR1.15 (pertenencia):**
  - Los hitos y fuentes se leen siempre bajo la clave de su meta (`GOAL#<goalId>#MS#…` y `GOAL#<goalId>#SRC#…`). Un id de otra meta nunca se encuentra ahí y responde 404 cuando viene en la ruta.
  - Los `milestoneId` y `sourceId` son `<goalId>-<ULID>`. Así un id ajeno en el cuerpo se reconoce sin buscar, y responde 400. Un id sin ese formato también responde 400.
  - Al iniciar una sesión, `sourceId` debe tener el prefijo de la meta activa y existir bajo ella.
- **NFR1.16:** `ConfirmDialog` recibe el nombre de la meta como texto y lo pinta como nodo de texto. La regla del linter que prohíbe insertar HTML cubre también los componentes de U2.
- **NFR1.17:**
  - Toda edición de una meta lleva la condición `status = active` en la tabla: `PATCH`, hitos, fuentes y `finish`.
  - Activar una meta exige `status = waiting` en la elegida.
  - Una meta terminada no pasa ninguna de las dos condiciones, así que siempre responde 409 (`GOAL_NOT_EDITABLE`), aunque la interfaz no lo ofrezca.
  - Las transacciones exactas están en `reliability-design.md`.
