# Diseño de escalabilidad y costo: U4 avance

Este documento explica cómo se cumplen los requisitos de `scalability-requirements.md` con la tecnología de `tech-stack-decisions.md`, para los flujos de `functional-spec.md` y los contratos C4 y C5 de `contract-summary.md`. Ver `logical-components.md`.

## Elementos nuevos de la tabla

| Elemento | SK | Contenido |
|---|---|---|
| Registro de sesión cerrada | `CLOSED#<closedAt>#<sessionId>` | `sessionId`, `closedLocalDay`, `goalMet`, `closedAt` (unos 120 bytes) |
| Marca de relleno | `PROGRESS_BACKFILLED` | Fecha en que se completó el relleno único (ver `reliability-design.md`) |

## Requisitos

- **NFR3.11:**
  - Cada cálculo lee solo los registros `CLOSED#`, de unos 240 KB con 2.000 sesiones, que son unas 60 unidades de lectura fuerte.
  - Las notas nunca se leen.
  - El relleno único es la única excepción y solo ocurre si existen sesiones anteriores a U4.
- **NFR3.12:**
  - **Volumen:** 2 cálculos por sesión, con 5 sesiones al día, dan unos 300 cálculos al mes.
  - **Costo de lectura:** 300 × 60 = 18.000 unidades de lectura, unos 0,002 USD.
  - **Costo de escritura:** el registro del cierre suma 1 unidad de escritura por sesión, que es una cantidad despreciable.
  - **Total:** sigue por debajo de 5 USD.
- **NFR3.13:** no hay índices secundarios ni recursos nuevos. El registro se escribe en la transacción del cierre, que tiene como máximo 45 elementos.
