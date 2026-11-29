# Diseño de monitoreo: U4 avance

Este documento lleva a CloudWatch lo que piden NFR8.13 y NFR8.14 de `observability-design.md`. Se apoya en los recursos de `infrastructure-specification.md` y en el cálculo de `reliability-design.md`.

U4 no agrega alarmas. Siguen las 3 de antes: 5xx, latencia p95 y latencia del autoguardado.

## Metrics & KPIs

| Metric | Source | Threshold | Why it matters |
|---|---|---|---|
| `Latency` p95 de la API | API Gateway | 2.000 ms, en la alarma `mlc-api-latency-p95` | Incluye `GET /api/progress`, cuyo objetivo es de 500 ms o menos (NFR5.14) |
| `durationMs` y `sessionsRead` de `progress.get` | Logs Insights | Revisión manual | Muestra cuánto crece el cálculo con el historial |
| Relleno de datos (`progress.backfill`) | Registro de la función, una línea por relleno con el número de registros escritos | Revisión manual | El relleno solo debería pasar una vez |
| Fallo de la condición de no existencia de `CLOSED#` en el cierre | `errorCode` `CLOSED_EXISTS` en el registro | Revisión manual | Solo puede pasar si se repite un cierre sin su clave de idempotencia |

## Alerts

| Alert | Condition | Severity | Routes to |
|---|---|---|---|
| `mlc-api-5xx` (sin cambios) | La del esqueleto | Alta | Tema `mlc-alerts` |
| `mlc-api-latency-p95` (sin cambios) | La del esqueleto | Media | Tema `mlc-alerts` |
| `mlc-autosave-p95` (sin cambios) | La de U3 | Media | Tema `mlc-alerts` |

## SLIs / SLOs

| SLI | SLO target | Measurement window |
|---|---|---|
| Disponibilidad de la API, con U4 | 99 % | Mes calendario |
| p95 de `progress.get` | 500 ms o menos | Ventanas de 15 min, medido con Logs Insights |

## Logs & Tracing

- `infra/README.md` agrega dos consultas guardadas: "p95 de `progress.get` y sesiones leídas" y "rellenos y `CLOSED_EXISTS`".
- No hay trazas ni panel propio.
