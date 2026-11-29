# Diseño de monitoreo: U3 sesión completa

Este documento lleva a CloudWatch lo que piden NFR8.10 a NFR8.12 de `observability-design.md`, sobre los recursos de `infrastructure-specification.md`. Usa los nombres y códigos de `reliability-design.md`.

U3 no agrega alarmas.

## Metrics & KPIs

| Metric | Source | Threshold | Why it matters |
|---|---|---|---|
| `5xx` y `Count` de la API | API Gateway, como en el esqueleto | La alarma `mlc-api-5xx` | Los guardados entran en la misma métrica |
| `Latency` p95 | API Gateway | 2.000 ms (`mlc-api-latency-p95`) | Si el `PATCH` pasa de 1 s, el guardado en 5 s o menos queda en riesgo (NFR5.10) |
| 409 por `errorCode` (`SESSION_TAKEN`, `SESSION_NOT_ACTIVE`, `REVISION_STALE`, `CONFLICT`) | Logs Insights sobre el registro de la función | Sin alarma | Muchos `CONFLICT` o `REVISION_STALE` indican un problema de pestañas o de reintentos |
| Duración de `sessions.autosave` (`durationMs`) | Logs Insights | Revisión manual | Sirve para medir el p95 de esa operación en concreto |

## Alerts

| Alert | Condition | Severity | Routes to |
|---|---|---|---|
| `mlc-api-5xx` (sin cambios) | La del esqueleto. Los 409 no la disparan | Alta | Tema `mlc-alerts` |
| `mlc-api-latency-p95` (sin cambios) | La del esqueleto | Media | Tema `mlc-alerts` |
| Presupuesto (sin cambios) | 3 USD previstos y 5 USD reales | Media y alta | Correo de avisos |

## SLIs / SLOs

| SLI | SLO target | Measurement window |
|---|---|---|
| Disponibilidad de la API, con los guardados de U3 | 99 % | Mes calendario |
| Duración p95 de `sessions.autosave` | ≤ 500 ms | Ventanas de 15 min, medida con la consulta de Logs Insights |

## Logs & Tracing

- `infra/README.md` agrega dos consultas guardadas: "409 de sesión por código, últimas 24 h" y "p95 de `sessions.autosave`".
- Los estados del indicador de guardado son solo de la interfaz y no se envían a ningún servicio (NFR8.10). La política de contenido no permite scripts de terceros.
