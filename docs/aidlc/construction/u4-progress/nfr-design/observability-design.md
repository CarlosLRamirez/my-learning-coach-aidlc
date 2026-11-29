# Diseño de observabilidad: U4 avance

Este documento explica cómo se cumplen los requisitos de `observability-requirements.md` con la tecnología de `tech-stack-decisions.md`, para los flujos de `functional-spec.md` y el formato de errores de `contract-summary.md`. Ver `logical-components.md`.

- **NFR8.13:**
  - El router nombra las operaciones `progress.get` y `goals.get`.
  - Para `progress.get`, el registrador acepta un campo numérico extra, `sessionsRead`. Se suma a la lista cerrada de campos del registro, que sigue sin fechas ni textos.
  - `durationMs` ya está en el registro.
- **NFR8.14:** cada espacio tiene su propio estado de error con Reintentar, con estos textos:

  | Dónde | Texto |
  |---|---|
  | Planta (P1) | "No pude cargar tu planta." |
  | Avance (P5) | "No pude cargar tu avance." |
  | Hitos de una meta terminada (P2) | "No pude cargar los hitos." |

  Un error en un espacio no afecta a los demás.
