# Diseño de seguridad: U4 avance

Este documento explica cómo se cumplen los requisitos de `security-requirements.md` con la tecnología de `tech-stack-decisions.md`, para los flujos W18 a W22 de `functional-spec.md` y los contratos C2 y C4 de `contract-summary.md`. Ver `logical-components.md`.

- **NFR1.22:** `GET /api/progress` ya estaba declarada desde el esqueleto. Si no lo estuviera, se agrega con el autorizador. `GET /api/goals/{goalId}` es una ruta nueva y también lleva el autorizador. Una prueba de Terraform comprueba que ninguna de las dos queda sin protección.
- **NFR1.23:** un esquema de zod valida `today`:
  - debe tener el formato `YYYY-MM-DD`;
  - debe ser una fecha real (por ejemplo, rechaza el 31 de febrero);
  - debe estar a no más de 2 días del día UTC del servidor, hacia adelante o hacia atrás. Si no cumple, responde 400.

  Cuando `today` es válido pero anterior al último cierre, se ajusta según `reliability-design.md`. `goalId` se valida con el formato de U2.
- **NFR1.24:** las 6 ilustraciones (5 niveles y la planta marchita) son componentes SVG escritos a mano dentro del paquete, sin ningún recurso externo.
- **NFR1.25:** `GET /api/goals/{goalId}` consulta solo el prefijo `GOAL#<goalId>`, así que nunca toca las sesiones.
