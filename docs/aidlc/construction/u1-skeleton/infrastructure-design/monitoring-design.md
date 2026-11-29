# Diseño de monitoreo: U1 esqueleto

Este documento lleva a CloudWatch y AWS Budgets lo que pide `observability-design.md` (NFR8.1-NFR8.6), sobre los recursos de `infrastructure-specification.md`. La parte de seguridad de los registros viene de `security-design.md` (NFR1.12), y la de disponibilidad y costo de `reliability-design.md` (NFR9.3) y `scalability-design.md` (NFR3.1).

## Metrics & KPIs

| Metric | Source | Threshold | Why it matters |
|---|---|---|---|
| `5xx` y `Count` de la API HTTP | Métricas de API Gateway, por API y etapa | Más del 5 % de 5xx en 15 min con al menos 20 peticiones, o 3 o más errores 5xx en 15 min | Mide la salud y es la base de la disponibilidad (NFR8.3, NFR9.3) |
| `Latency` p95 de la API HTTP | Métricas de API Gateway | Más de 2.000 ms en 15 min con al menos 5 peticiones | Cumple el objetivo de 500 ms con margen (NFR8.4, NFR5.2) |
| `Errors` y `Throttles` de la función | Métricas de Lambda | Sin alarma; se consultan al diagnosticar | Separan un fallo del código de uno de la API |
| Costo mensual | AWS Budgets | 3 USD previstos y 5 USD reales | Mantiene el tope de costo (NFR3.1) |

## Alerts

| Alert | Condition | Severity | Routes to |
|---|---|---|---|
| `mlc-api-5xx` | Expresión de métricas en periodos de 900 s y 1 evaluación: `(5xx/Count > 0.05 AND Count >= 20) OR 5xx >= 3`. Los datos faltantes cuentan como sin infracción | Alta | Tema `mlc-alerts`, que envía al correo de avisos. Avisa al entrar y al salir de la alarma |
| `mlc-api-latency-p95` | `Latency` p95 > 2.000 ms y `Count >= 5`, en periodos de 900 s y 1 evaluación. Los datos faltantes cuentan como sin infracción | Media | Tema `mlc-alerts` |
| Presupuesto, 3 USD previstos | El pronóstico del mes supera el 60 % de 5 USD | Media | Correo de avisos |
| Presupuesto, 5 USD reales | El gasto real llega al 100 % de 5 USD | Alta | Correo de avisos |
| Prueba de humo fallida | Falla un paso de la prueba de humo después de desplegar | Alta | El trabajo del pipeline falla, y GitHub avisa por correo al autor. Además, el pipeline vuelve atrás solo |

Cada aviso incluye en su descripción el enlace a la sección de `infra/README.md` que dice qué revisar.

## SLIs / SLOs

| SLI | SLO target | Measurement window |
|---|---|---|
| Disponibilidad de la API: 1 − (minutos con `mlc-api-5xx` en alarma ÷ minutos del mes) | 99 % (NFR9.3) | Mes calendario |
| Latencia p95 de la API | ≤ 500 ms (NFR5.2). La alarma salta a los 2 s para que avise antes de una falla grave | Ventanas de 15 min |
| Prueba de humo de cada despliegue | 100 % de despliegues verdes o vueltos atrás solos | Cada despliegue |

La alarma de 5xx salta mucho antes de gastar el margen del 99 % (unas 7 h al mes). Así queda tiempo para corregir.

## Logs & Tracing

| Registro | Formato | Retención | Contenido permitido |
|---|---|---|---|
| Función `mlc-api` | Una línea JSON por petición | 14 días (NFR8.5) | Solo `requestId`, `operation`, `status`, `errorCode` y `durationMs` (NFR8.1, NFR1.12). El registrador rechaza cualquier otro campo |
| Acceso de la API HTTP | JSON | 14 días | Solo `requestId`, `routeKey`, `status` y `responseLatency`, sin IP, cabeceras, consultas ni cuerpos (NFR1.12) |
| CloudFront | Sin registro de acceso | — | Se omite para no agregar costo ni guardar datos del navegador |

- **Trazas:** no se activa X-Ray. Con una sola función, el `requestId` de la API se propaga al registro de la función y basta para seguir una petición.
- **Panel:** no hay panel propio (ver `observability-design.md`). Para diagnosticar se usan la vista de alarmas y CloudWatch Logs Insights sobre los dos grupos de registros. Las consultas útiles quedan guardadas en `infra/README.md`.
- **Salud:** `GET /api/health` responde 200 `{ "status": "ok" }` sin tocar la tabla (NFR8.6). La usa la prueba de humo.
- **Errores en la interfaz (NFR8.2):** se muestran en pantalla con Reintentar. No se envían a ningún servicio externo, porque eso exigiría un script de terceros, que la política de contenido prohíbe.
