# Diseño de observabilidad: U3 sesión completa

Este documento explica cómo se cumplen los requisitos de `observability-requirements.md` con la tecnología de `tech-stack-decisions.md`. Cubre los flujos de `functional-spec.md` y el formato de errores de `contract-summary.md`. Ver `logical-components.md`.

- **NFR8.10:** el indicador es un componente `SaveIndicator`. Lo alimenta una máquina de estados de `sessionSync` con 4 estados:

  | Estado | Texto | Cuándo |
  |---|---|---|
  | `saving` | "Guardando..." | Hay un envío en curso o un cambio pendiente con conexión |
  | `saved` | "Guardado" | La última respuesta fue 200 y no hay cambios después |
  | `offline` | "Sin conexión, se guardará al volver" | Falló la red o el navegador está sin conexión |
  | `error` | "No se pudo guardar", con Reintentar | Tercer fallo de un 5xx, o un 4xx que no es 401 ni `SESSION_TAKEN` |

  `saved` solo se alcanza con una respuesta 200 del servidor.
- **NFR8.11:**
  - El router nombra las operaciones:
    - `sessions.autosave`: `PATCH` normal;
    - `sessions.takeOver`: `PATCH` con `takeOver`;
    - `sessions.discard`.
  - `SESSION_TAKEN`, `SESSION_NOT_ACTIVE`, `REVISION_STALE` y `CONFLICT` son respuestas 409. No tocan la alarma de 5xx y se registran con su `errorCode`.
- **NFR8.12:** en el estado `error`, el `errorCode` de la respuesta se muestra en letra pequeña junto a Reintentar, para poder diagnosticarlo. En el servidor ya queda en el registro de la función.
