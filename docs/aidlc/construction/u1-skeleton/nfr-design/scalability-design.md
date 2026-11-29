# Diseño de escalabilidad y costo: U1 esqueleto

Cómo se cumplen los requisitos de `scalability-requirements.md` con la tecnología de `tech-stack-decisions.md`, sobre los flujos de `functional-spec.md` y `contract-summary.md`. Ver `logical-components.md`.

- **NFR3.1 (≤5 USD/mes):** todo cobra por uso.
  - Con 5.000 peticiones al día, las funciones, la API, la tabla y la CDN quedan dentro de sus capas gratuitas o en centavos.
  - AWS Budgets tiene dos alertas por correo: a 3 USD previstos y a 5 USD reales.
- **NFR3.2 (sin costos fijos):**
  - No hay servidores encendidos ni base de datos con instancia.
  - La tabla está en modo bajo demanda.
  - El estado de Terraform vive en un bucket S3 con bloqueo nativo de S3, sin tabla extra.
- **NFR3.3 (límite de peticiones):** la API limita a 10 peticiones por segundo con ráfagas de 20. Las peticiones de más reciben 429. Como `contract-summary.md` dice que los 4xx no se reintentan, la interfaz muestra el error con Reintentar y no reintenta sola.
- **NFR3.4 (1 año de datos):** una sola tabla. La clave de partición `PK` es fija (`USER`) porque hay un solo usuario, y la clave de orden `SK` depende del tipo de elemento:

  | Elemento | SK | Uso |
  |---|---|---|
  | Meta | `GOAL#<goalId>` | Datos de la meta |
  | Hito | `GOAL#<goalId>#MS#<milestoneId>` | Se lee con la meta por prefijo |
  | Fuente | `GOAL#<goalId>#SRC#<sourceId>` | Se lee con la meta por prefijo |
  | Puntero de meta activa | `ACTIVE_GOAL` | Guarda el `goalId` activo. Su escritura condicional garantiza una sola meta activa (BR2.4) |
  | Sesión | `SESSION#<startedAt>#<sessionId>` | Datos de la sesión, ordenados por inicio |
  | Puntero de sesión activa | `ACTIVE_SESSION` | Guarda el `sessionId` activo. Su escritura condicional garantiza una sola sesión activa (BR3.3) |
  | Última nota de cierre | `LAST_CLOSED` | closingNote y closedAt, actualizados en la transacción del cierre |
  | Clave de idempotencia | `IDEMP#<clave>` | Respuesta guardada, con vencimiento a 24 h |

  - U4 agrega un índice secundario disperso por `closedLocalDay` para leer los días estudiados sin recorrer la tabla.
  - El tamaño máximo de nota (20.000 caracteres) mantiene cada elemento bajo el límite de 400 KB de la tabla.
