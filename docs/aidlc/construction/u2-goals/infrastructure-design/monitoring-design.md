# Diseño de monitoreo: U2 metas completas

Este documento lleva a CloudWatch lo que pide `observability-design.md` (NFR8.7 a NFR8.9) de U2, sobre los recursos de `infrastructure-specification.md`. Usa los nombres de operación y los códigos de `reliability-design.md` y `security-design.md`.

U2 no agrega alarmas ni recursos de monitoreo. Usa los del esqueleto.

## Metrics & KPIs

| Metric | Source | Threshold | Why it matters |
|---|---|---|---|
| `5xx` y `Count` de la API HTTP | Métricas de API Gateway, como en U1 | Las mismas de la alarma `mlc-api-5xx` | Las rutas nuevas entran en la misma métrica |
| `Latency` p95 | Métricas de API Gateway | 2.000 ms (alarma `mlc-api-latency-p95`) | Cubre las transacciones nuevas de hasta 46 elementos (NFR5.7) |
| Rechazos por regla (409) por `errorCode` | Consulta de Logs Insights sobre el registro de la función | Sin alarma | Sirve para diagnosticar. No son fallos (NFR8.9) |

## Alerts

| Alert | Condition | Severity | Routes to |
|---|---|---|---|
| `mlc-api-5xx` (sin cambios) | La del esqueleto. Los 409 de U2 no la disparan, porque son 4xx | Alta | Tema `mlc-alerts` |
| `mlc-api-latency-p95` (sin cambios) | La del esqueleto | Media | Tema `mlc-alerts` |

## SLIs / SLOs

| SLI | SLO target | Measurement window |
|---|---|---|
| Disponibilidad de la API, con las rutas de U2 incluidas | 99 %, como en el esqueleto | Mes calendario |
| Latencia p95 de las operaciones de U2 | ≤ 500 ms (NFR5.7) | Ventanas de 15 min |

## Logs & Tracing

- **Nombres de operación (NFR8.7):** el registro de la función usa los nombres de `observability-design.md`, con la misma lista cerrada de campos. Ningún título ni nombre llega al registro.
- **Consulta nueva en `infra/README.md`:** "rechazos por regla en las últimas 24 h", que agrupa por `operation` y `errorCode` solo las líneas con `status = 409`.
- **Trazas y panel:** sin cambios. No hay X-Ray ni panel propio.
