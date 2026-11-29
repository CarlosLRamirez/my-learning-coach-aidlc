# Componentes lógicos: U4 avance

Este documento une el diseño no funcional de U4 con la infraestructura. Parte de:

- `tech-stack-decisions.md`;
- los requisitos de `security-requirements.md`, `performance-requirements.md`, `scalability-requirements.md`, `reliability-requirements.md` y `observability-requirements.md`;
- los flujos de `functional-spec.md` y los contratos C2, C4 y C5 de `contract-summary.md`.

U4 no agrega recursos de AWS.

| Componente lógico | Qué contiene | Dominio de fallo | Radio de impacto si falla |
|---|---|---|---|
| Progress (servidor) | `computePlant`, `computeDays` y la ruta `GET /api/progress` | Cómputo | No se ven la planta ni la cuadrícula; sesiones y metas siguen funcionando |
| StudySession (servidor) | `listCompletedSessions` sobre `CLOSED#` y el registro dentro de la transacción del cierre | Persistencia | Si falla el registro, falla todo el cierre y no se guarda nada a medias; la interfaz reintenta |
| Goals (servidor) | `GET /api/goals/{goalId}` | Cómputo | No se ven los hitos de las metas terminadas |
| Interfaz | El espacio `plant`, P5, la cuadrícula y la vista de metas terminadas | Navegador | Cada espacio falla por separado |

**Aislamiento:** Progress solo lee. Nunca escribe ni bloquea las sesiones ni las metas.
