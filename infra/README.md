# Operación de la infraestructura

Todo vive en tu cuenta de AWS, en `us-east-1`, con el prefijo `mlc-` y las etiquetas `Project=my-learning-coach` y `Environment=dev`. Las etiquetas viajan en la creación (proveedor AWS 6.23 o superior). Hay dos raíces de Terraform:

- `infra/bootstrap/`: se aplica una vez a mano. Ver [`bootstrap/README.md`](bootstrap/README.md).
- `infra/app/`: la aplica el pipeline en cada fusión a `main`.

**El dominio propio es opcional.** Sin él no hay certificado ni registros DNS, la app se sirve en `https://<distribución>.cloudfront.net` y no se puede exigir TLS 1.2 como mínimo. Con él (`domain_name` y `app_subdomain`), hay certificado de ACM, registros A y AAAA en la zona de Route 53 de la misma cuenta y TLS mínimo `TLSv1.2_2021`. Cómo añadirlo: [`bootstrap/README.md`](bootstrap/README.md).

**No hay alarmas.** El único aviso por correo es el del presupuesto de 5 USD. Si la app falla o va lenta, nadie avisa: se diagnostica a mano al usarla ([Diagnóstico por síntoma](#diagnóstico-por-síntoma)).

Los comandos de esta guía usan la CLI de AWS con un perfil que tenga permisos sobre la cuenta.

## Restaurar los datos (NFR2.2)

La tabla `mlc-data` tiene recuperación a un punto en el tiempo de 7 días. Un error o un borrado de datos de hace más de 7 días no se puede recuperar.

1. Restaurar en una tabla nueva, sin tocar la original (la fecha debe estar dentro de los últimos 7 días):

   ```bash
   aws dynamodb restore-table-to-point-in-time \
     --source-table-name mlc-data \
     --target-table-name mlc-data-restore-AAAAMMDD \
     --restore-date-time 2026-12-01T10:00:00Z
   aws dynamodb wait table-exists --table-name mlc-data-restore-AAAAMMDD
   ```

2. Comprobar los datos, por ejemplo la meta activa y la última nota:

   ```bash
   aws dynamodb get-item --table-name mlc-data-restore-AAAAMMDD \
     --key '{"PK":{"S":"USER"},"SK":{"S":"ACTIVE_GOAL"}}'
   aws dynamodb get-item --table-name mlc-data-restore-AAAAMMDD \
     --key '{"PK":{"S":"USER"},"SK":{"S":"LAST_CLOSED"}}'
   ```

3. Una tabla restaurada no trae el TTL activo. Hay que activarlo:

   ```bash
   aws dynamodb update-time-to-live --table-name mlc-data-restore-AAAAMMDD \
     --time-to-live-specification "Enabled=true,AttributeName=expiresAt"
   ```

Los pasos 4 a 8 cambian la app a la tabla restaurada. **No se han probado contra AWS.** No basta con cambiar `table_name`: en Terraform, cambiar el nombre de una tabla obliga a reemplazarla, así que el plan intentaría borrar `mlc-data` (la protección contra borrado lo rechaza) y crear una tabla que ya existe. Primero hay que cambiar en el estado de Terraform cuál es la tabla de la app, y solo después cambiar `table_name`. Las órdenes las ejecutas tú desde la raíz del proyecto, con `main` actualizado, en una misma terminal y con tu perfil de administrador.

4. Proteger la tabla restaurada contra borrado y parar el pipeline. Si hay un despliegue en curso, espera a que termine antes de seguir.

   ```bash
   aws dynamodb update-table --table-name mlc-data-restore-AAAAMMDD \
     --deletion-protection-enabled
   gh workflow disable deploy
   gh run list --workflow deploy --limit 5
   ```

5. Preparar Terraform en tu equipo con las mismas variables que usa el pipeline. El paquete de la función no hace falta que exista. Si usas dominio propio, exporta además `TF_VAR_domain_name` y `TF_VAR_app_subdomain` con los valores de GitHub.

   ```bash
   export AWS_PROFILE=<tu-perfil-admin>
   export TF_VAR_alert_email="<tu-correo>"
   export TF_VAR_lambda_package_path="dist/api.zip"
   ACCOUNT_ID=$(aws sts get-caller-identity --query Account --output text)
   terraform -chdir=infra/app init -reconfigure \
     -backend-config="bucket=mlc-tfstate-$ACCOUNT_ID"
   ```

6. Sacar la tabla original del estado de Terraform e importar la restaurada. `state rm` solo hace que Terraform deje de gestionarla: **no borra la tabla**.

   ```bash
   terraform -chdir=infra/app state rm aws_dynamodb_table.data
   terraform -chdir=infra/app import -var table_name=mlc-data-restore-AAAAMMDD \
     aws_dynamodb_table.data mlc-data-restore-AAAAMMDD
   ```

   Antes de seguir, revisa el plan:

   ```bash
   terraform -chdir=infra/app plan -var table_name=mlc-data-restore-AAAAMMDD
   ```

   No debe borrar ni reemplazar ninguna tabla. Si lo hace, o si la importación falla, no fusiones nada y deja el pipeline parado.

7. Solo ahora, cambiar el valor por defecto de `table_name` en `infra/app/variables.tf` a `mlc-data-restore-AAAAMMDD`, volver a activar el pipeline y fusionar a `main`. El pipeline tiene que estar activo antes de fusionar, o la fusión no despliega.

   ```bash
   gh workflow enable deploy
   ```

8. Cuando el despliegue termine, comprobar que la versión en servicio usa la tabla restaurada y revisar tus datos en la app:

   ```bash
   aws lambda get-function-configuration --function-name mlc-api --qualifier live \
     --query Environment.Variables.TABLE_NAME --output text
   ```

La tabla original `mlc-data` **no se borra**: queda fuera de Terraform, con su protección contra borrado, hasta confirmar que todo funciona.

Después del cambio:

- Mientras corre ese despliegue puede haber errores durante un rato: el permiso de la función pasa a la tabla restaurada antes de que se publique la versión nueva.
- No vuelvas atrás a una versión anterior al cambio: apunta a `mlc-data` y la función ya no tiene permiso sobre ella. Si falla la prueba de humo de ese despliegue, la vuelta atrás automática hace justo eso, y la app dará errores hasta corregir el fallo y desplegar de nuevo.
- No repitas ejecuciones de `deploy` anteriores al cambio ni reviertas el commit de `table_name`: Terraform intentaría reemplazar la tabla restaurada.

## Volver atrás a mano (NFR9.2)

La vuelta atrás automática corre sola cuando falla un despliegue. Para volver a mano a una versión anterior:

1. En GitHub, abre **Actions → rollback → Run workflow** y escribe el sha de la versión a la que quieres volver.
2. El flujo hace tres cosas: mueve el alias `live` a la versión de la función publicada con ese sha, copia `releases/<sha>/index.html` a la raíz e invalida la caché. Después corre la prueba de humo.

La vuelta atrás solo cubre la función y la interfaz:

- Para deshacer un cambio de infraestructura, revierte el commit en `main` (`git revert <sha>` y fusión). El pipeline vuelve a aplicar el estado anterior.
- Los cambios de datos solo agregan campos, así que una versión anterior de la función siempre puede leerlos.

Versiones publicadas y release actual:

```bash
aws lambda list-versions-by-function --function-name mlc-api \
  --query 'Versions[].[Version,Description]' --output table
aws ssm get-parameter --name /mlc/release/current --query Parameter.Value --output text
```

## Diagnóstico por síntoma

No hay alarmas ni revisión periódica. Empieza por lo que notas al usar la app.

### Dónde mirar las métricas

En la consola, **CloudWatch → Metrics**, en `us-east-1`:

| Origen                              | Métricas                          | Qué dicen                                           |
| ----------------------------------- | --------------------------------- | --------------------------------------------------- |
| API Gateway (`ApiGateway`, `ApiId`) | `Count`                           | Peticiones recibidas                                |
| API Gateway                         | `4xx` (incluye los 429), `5xx`    | Peticiones rechazadas o con error                   |
| API Gateway                         | `Latency`, `IntegrationLatency`   | Tiempo total y tiempo esperando a la función        |
| Lambda (función `mlc-api`)          | `Errors`, `Throttles`, `Duration` | Fallos, falta de concurrencia y tiempo de ejecución |
| DynamoDB (tabla `mlc-data`)         | `SuccessfulRequestLatency`        | Tiempo de cada operación de la tabla                |

Desde la terminal (macOS), por ejemplo las respuestas 4xx de las últimas 24 horas. Cambia `--metric-name` por `5xx` o `Count`; para `Latency`, cambia además `--statistics Sum` por `--extended-statistics p95`:

```bash
API_ID=$(aws apigatewayv2 get-apis --query "Items[?Name=='mlc-api'].ApiId | [0]" --output text)
aws cloudwatch get-metric-statistics --namespace AWS/ApiGateway --metric-name 4xx \
  --dimensions Name=ApiId,Value="$API_ID" \
  --start-time "$(date -u -v-24H +%Y-%m-%dT%H:%M:%SZ)" --end-time "$(date -u +%Y-%m-%dT%H:%M:%SZ)" \
  --period 3600 --statistics Sum
```

### La app muestra errores o no guarda

1. Busca los errores en el registro de la función, con la consulta "Errores por código" de abajo. El campo `errorCode` dice la causa. `DB_<nombre>` es un fallo de DynamoDB; `INTERNAL` es un error del código.
2. Revisa la métrica `5xx` de la API y las métricas `Errors` y `Throttles` de la función `mlc-api`.
3. Si el registro de la función no muestra nada, mira la consulta "Respuestas por ruta y estado": un rechazo de API Gateway (401 o 429) nunca llega a la función.
4. Si empezó justo después de un despliegue, vuelve atrás a mano al sha anterior.

### La API rechaza peticiones (429)

Cada ruta admite 5 peticiones por segundo con ráfagas de 10 (`default_route_settings` en `infra/app/api.tf`). Por encima, API Gateway responde 429. La interfaz no reintenta un 429: lo muestra como un error de carga o de guardado.

Dónde verlo:

- En el navegador: herramientas de desarrollo, pestaña **Red**, columna del estado.
- En CloudWatch Logs Insights, grupo `/aws/apigateway/mlc-api`, con la consulta "Peticiones rechazadas por el límite (429)" de abajo.
- En la métrica `4xx` de la API, que suma todos los 4xx: no distingue un 429 de un 401.
- **No** en el registro de la función: la petición rechazada no llega a ella.

Si aparecen en el uso normal, el límite se revisa antes de seguir. Si no vienen de tu uso (mira `Count`), puede ser uso indebido.

### La app va lenta

1. Usa la consulta "Peticiones más lentas" para ver qué operación tarda, y "Latencia por operación" para ver su p95.
2. Revisa en CloudWatch `Latency` e `IntegrationLatency` de la API, `Duration` de la función (los arranques en frío deben estar bajo 2 s) y `SuccessfulRequestLatency` de DynamoDB.

### El guardado automático tarda

El objetivo es un p95 de `sessions.autosave` de 500 ms o menos. Si crece mucho, el guardado en 5 s o menos de BR10.1 queda en riesgo. La función escribe su línea de registro como JSON puro en la salida estándar, sin el prefijo que Lambda agrega a `console.log`, para que Logs Insights lea `durationMs`.

1. Usa la consulta "p95 de `sessions.autosave`" de abajo para ver si el problema es de todas las peticiones o de unas pocas.
2. Revisa la latencia de DynamoDB (`SuccessfulRequestLatency` de `GetItem` y `UpdateItem`) y los `Throttles` de la función.
3. Si hay muchos 409 `CONFLICT` o `REVISION_STALE` (consulta "409 de sesión por código"), puede haber dos pestañas peleando por la sesión o reintentos de más.
4. Si ves "No se pudo guardar", comprueba también si hay respuestas 429.

### Llega un aviso del presupuesto (60 % previsto o 100 % real de 5 USD)

1. Abre **Billing → Cost Explorer** y agrupa por servicio. El presupuesto cuenta todo el costo de la cuenta, incluido el de la organización (AWS Config y CloudTrail); filtra por la etiqueta `Project=my-learning-coach` para ver solo lo de la app.
2. Revisa el número de peticiones de la API (métrica `Count`). El límite por ruta (5 peticiones por segundo, ráfagas de 10) acota el gasto. Un pico raro puede indicar uso indebido.

El aviso del 60 % previsto necesita varias semanas de historial para dispararse; el del 100 % real no.

### Prueba de humo fallida

El trabajo `deploy` aparece en rojo y el pipeline ya volvió atrás solo. En el registro del paso "Deploy the app", cada línea `FAIL -` dice qué comprobación falló: cabeceras, salud, 401 de una ruta protegida, 401 de `GET /api/waitlist` (rutas de U2), la versión que devuelve `GET /api/health`, el sonido `GET /sounds/phase.ogg` con `Content-Type: audio/ogg`, el 401 de `PATCH /api/sessions/x` (U3), los 401 de `GET /api/progress`, `POST /api/sessions/x/discard` y `GET /api/goals/x` (U4), ruta de la interfaz o 404 de la API.

- **401 de U4 que no llega:** si una de las 3 rutas de U4 responde 404 en JSON, la ruta no está declarada en API Gateway. Revisa `u4_api_routes` en `infra/app/api.tf`; la prueba de Terraform `u4_api_routes_match_the_router_routes_json` la compara con `api/src/http/routes.json`.

- **Versión distinta:** la función que responde no es la recién publicada. Revisa que el alias `live` apunte a la versión que imprimió el despliegue.
- **Sonido sin `audio/ogg`:** el archivo no se subió o la CDN devuelve `index.html`. Revisa `s3://<bucket>/sounds/phase.ogg` y su tipo de contenido.

## Despliegue de U4: avance y ruta de descarte

U4 no crea recursos de AWS: solo agrega 3 rutas a la API (`GET /api/progress`, `GET /api/goals/{goalId}` y `POST /api/sessions/{id}/discard`, la de U3 que faltaba), con 25 rutas en total. Cambia a propósito la ventana de días de C4 (3 semanas de lunes a domingo), así que la función y la interfaz se publican en el mismo despliegue (NFR9.6).

- **Registros nuevos en la tabla:** el cierre escribe un `CLOSED#<día local>#<cierre>#<sesión>` por sesión completada, y el primer cálculo del avance escribe `PROGRESS_BACKFILLED` después de rellenar los registros de las sesiones anteriores, si las hay.
- **Vuelta atrás:** los registros `CLOSED#` y la marca quedan en la tabla. Una versión anterior a U4 nunca consulta esos prefijos, así que no la afectan.
- **Sesiones cerradas durante una vuelta atrás:** la versión anterior no escribe su registro `CLOSED#`. Al volver a U4, para que cuenten en la planta y en la cuadrícula, borra el elemento `PROGRESS_BACKFILLED` (PK `USER`); el siguiente cálculo vuelve a rellenar sin duplicar nada.

## Despliegue de U3: compatibilidad entre interfaz y función

U3 cambia el contrato C3 de forma incompatible a propósito: `PATCH /api/sessions/{id}` exige `tabId` y `baseRevision` (NFR9.5). Por eso la función y la interfaz se publican en el mismo despliegue, que no agrega recursos de AWS. Mientras dura, unos segundos:

- **Interfaz vieja con función nueva:** sus guardados reciben 400 porque falta `tabId`. Quedan en "No se pudo guardar" con Reintentar y el texto se conserva en pantalla.
- **Al recargar:** sale la interfaz nueva, que toma la sesión con `takeOver` y envía lo pendiente.
- **Vuelta atrás:** los atributos nuevos de la sesión (`revision`, `ownerTabId`, `lastSaveKey` y los del Pomodoro) quedan guardados, pero la función de U2 los ignora. Una sesión activa sigue funcionando con el guardado de U1 y U2.
- **Sesiones guardadas antes de U3:** se leen con `revision = 0` y sin dueño; la primera pestaña que guarda la toma.

## Despliegue de U2: ventana entre rutas y función

El despliegue aplica primero Terraform, que agrega las 13 rutas de U2, y después publica la función nueva. Durante esos segundos las rutas nuevas ya existen en la API, pero la función que responde todavía es la de U1: su router no las conoce y responde 404 en JSON (`ROUTE_NOT_FOUND`). Nadie las llama en esa ventana, porque la interfaz que las usa se publica al final del mismo despliegue. Si el despliegue falla en medio, la vuelta atrás mueve la función y la interfaz juntas; las rutas que queden sin uso no hacen daño y se quitan revirtiendo el commit de Terraform.

Si se vuelve a la versión de U1 después de usar U2, los elementos `WAITLIST#…`, `WAITLIST_COUNT` y `GOALSTATUS#…` quedan en la tabla sin uso. La función de U1 nunca consulta esos prefijos, así que no la afectan, y vuelven a verse al desplegar U2 de nuevo.

## Consultas de Logs Insights

Úsalas en **CloudWatch → Logs Insights**, sobre el grupo indicado en cada caso.

Errores por código (grupo `/aws/lambda/mlc-api`):

```
fields @timestamp, operation, status, errorCode, durationMs, requestId
| filter status >= 500
| stats count() as errores by errorCode, operation
| sort errores desc
```

Peticiones más lentas (grupo `/aws/lambda/mlc-api`):

```
fields @timestamp, operation, status, durationMs, requestId
| filter ispresent(durationMs)
| sort durationMs desc
| limit 20
```

Latencia por operación, últimos 7 días (grupo `/aws/lambda/mlc-api`). Sirve para comprobar que cada operación de U2 (`goals.update`, `milestones.toggle`, `waitlist.activate`…) responde en 500 ms o menos en el percentil 95 (NFR5.7):

```
fields operation, durationMs
| filter ispresent(durationMs)
| stats count() as peticiones, pct(durationMs, 50) as p50, pct(durationMs, 95) as p95, max(durationMs) as maximo by operation
| sort p95 desc
```

Rechazos por regla en las últimas 24 h (grupo `/aws/lambda/mlc-api`). Los 409 de U2 (`LAST_MILESTONE`, `MILESTONES_PENDING`, `ACTIVE_SESSION`, `GOAL_NOT_EDITABLE`, `GOAL_CHANGED`, `LIMIT_REACHED`, `CONFLICT`) son respuestas esperadas, no fallos: no cuentan como 5xx (NFR8.9). Esta consulta sirve para diagnosticar:

```
fields @timestamp, operation, errorCode
| filter status = 409
| stats count() as rechazos by operation, errorCode
| sort rechazos desc
```

409 de sesión por código, últimas 24 h (grupo `/aws/lambda/mlc-api`). `SESSION_TAKEN`, `SESSION_NOT_ACTIVE`, `REVISION_STALE` y `CONFLICT` son respuestas esperadas del autoguardado de U3 (NFR8.11), no fallos, y no cuentan como 5xx. Muchos `CONFLICT` o `REVISION_STALE` indican un problema de pestañas o de reintentos:

```
fields @timestamp, operation, errorCode
| filter status = 409 and operation like /^sessions\./
| stats count() as respuestas by operation, errorCode
| sort respuestas desc
```

p95 de `sessions.autosave` en ventanas de 15 min (grupo `/aws/lambda/mlc-api`). El objetivo es 500 ms o menos (monitoring-design.md) y se revisa a mano:

```
fields @timestamp, durationMs
| filter operation = "sessions.autosave"
| stats count() as guardados, pct(durationMs, 95) as p95 by bin(15m)
| sort @timestamp desc
```

p95 de `progress.get` y sesiones leídas, en ventanas de 15 min (grupo `/aws/lambda/mlc-api`). El objetivo es 500 ms o menos (NFR5.14, monitoring-design.md) y se revisa a mano. `sessionsRead` muestra cuánto crece el cálculo con el historial:

```
fields @timestamp, durationMs, sessionsRead
| filter operation = "progress.get"
| stats count() as lecturas, pct(durationMs, 95) as p95, max(sessionsRead) as sesionesLeidas by bin(15m)
| sort @timestamp desc
```

Rellenos y `CLOSED_EXISTS` (grupo `/aws/lambda/mlc-api`). El relleno de los registros `CLOSED#` (`progress.backfill`, con `recordsWritten`) solo debería aparecer una vez, la primera vez que se lee el avance. `CLOSED_EXISTS` solo puede salir si se repite un cierre sin su `Idempotency-Key`; el cierre responde 409 y no guarda nada a medias:

```
fields @timestamp, operation, status, errorCode, recordsWritten, requestId
| filter operation = "progress.backfill" or errorCode = "CLOSED_EXISTS"
| sort @timestamp desc
| limit 50
```

Respuestas por ruta y estado (grupo `/aws/apigateway/mlc-api`):

```
fields @timestamp, routeKey, status, responseLatency, requestId
| stats count() as peticiones, avg(responseLatency) as latenciaMedia by routeKey, status
| sort peticiones desc
```

Peticiones rechazadas por el límite (429), por ruta y en ventanas de 5 min (grupo `/aws/apigateway/mlc-api`):

```
fields @timestamp, routeKey, status
| filter status = 429
| stats count() as rechazadas by routeKey, bin(5m)
```

Seguir una petición: el `requestId` de la API se propaga al registro de la función.

```
fields @timestamp, @message
| filter requestId = "<requestId>"
```
