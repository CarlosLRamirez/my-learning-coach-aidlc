# Diseño de confiabilidad: U2 metas completas

Cómo se cumplen los requisitos de `reliability-requirements.md` con la tecnología de `tech-stack-decisions.md`, para los flujos de `functional-spec.md` y las reglas de cierre atómico y reintentos de `contract-summary.md`. Ver `logical-components.md`.

## Datos

- **NFR2.7 (cambio de meta), NFR2.10 y terminar:** cada operación es una sola transacción. En la tabla, A es la meta activa actual y G la elegida. Las claves de índice son `GOALSTATUS#waiting#<goalId>` y `GOALSTATUS#finished#<goalId>`, y el orden de las listas sale de los atributos `waitingSince` y `finishedAt` (ver `scalability-design.md`). No existe un índice `GOALSTATUS#active#`, porque la meta activa se lee por `ACTIVE_GOAL`.

  | Operación | Elementos de la transacción, con su condición | Total máximo |
  |---|---|---|
  | Activar una meta en espera G, con A activa | Update A → `waiting` + `waitingSince` (`status = active`); Put `GOALSTATUS#waiting#A`; Update G → `active` y quita `waitingSince` (`status = waiting`); Delete `GOALSTATUS#waiting#G`; Update `ACTIVE_GOAL` = G (`goalId = A`); ConditionCheck `ACTIVE_SESSION` no existe; Put clave de idempotencia (no existe) | 7 |
  | Activar un interés I, con A activa | Update A → `waiting` (`status = active`); Put `GOALSTATUS#waiting#A`; Put `GOAL#G` nueva (no existe); Delete `WAITLIST#I` (existe); Update `WAITLIST_COUNT` −1; Update `ACTIVE_GOAL` = G (`goalId = A`); ConditionCheck `ACTIVE_SESSION`; Put clave de idempotencia | 8 |
  | Activar sin meta activa | Lo mismo, sin los dos elementos de A. `ACTIVE_GOAL` se escribe con la condición de que no exista | 5 (meta en espera) o 6 (interés) |
  | Crear una meta con `confirmReplace` | Update A → `waiting`; Put `GOALSTATUS#waiting#A`; Put `GOAL#G` con contadores; hasta 40 Put de hitos; Update `ACTIVE_GOAL` = G (`goalId = A`); ConditionCheck `ACTIVE_SESSION`; Put clave de idempotencia | 46 |
  | Terminar A | Update A → `finished` + `finishedAt` (`status = active` y `milestoneCount > 0`); un ConditionCheck por hito (`completed = true`, hasta 40); Delete `ACTIVE_GOAL` (`goalId = A`); Put `GOALSTATUS#finished#A`; ConditionCheck `ACTIVE_SESSION` no existe; Put clave de idempotencia | 45 |

  Si una condición falla, no cambia nada.
- **NFR2.8:** pasar a espera o volver solo cambia el elemento de la meta, su elemento de índice y el puntero. Los hitos y las fuentes no se tocan, así que quedan idénticos.
- **NFR2.9 (cierre con hitos):** el servicio de sesiones lee los hitos de la meta activa y clasifica cada id recibido:
  - si no tiene el prefijo de la meta activa, es de otra meta: se responde 400 y no se guarda nada;
  - si tiene el prefijo pero no existe, se descarta;
  - si existe, se incluye.

  Por cada hito incluido, `completeMilestones` agrega a la transacción del cierre un Update que pone `completed = true` y `completedAt` solo si no tenía valor, con la condición de que el hito exista. No exige que siga pendiente, para que marcarlo en Metas al mismo tiempo no aborte el cierre: el resultado es el mismo. Si un hito se quita justo entre la lectura y la transacción, la condición falla. El servicio entonces vuelve a leer y reintenta una vez sin ese hito. Son como máximo 40 hitos más los 4 elementos del cierre.

  Los contadores no cambian al cerrar ni al marcar o desmarcar, porque solo cuentan altas y bajas (`scalability-design.md`). El avance se calcula leyendo los hitos.
- **Errores de transacción:** cuando una transacción se cancela, el servicio mira los motivos por elemento.
  - Si falló una condición, responde 409. El `code` sale del elemento que falló:
    - `ACTIVE_SESSION` da `ACTIVE_SESSION`;
    - el estado de la meta da `GOAL_NOT_EDITABLE`;
    - un hito pendiente al terminar da `MILESTONES_PENDING`;
    - un contador da `LIMIT_REACHED`;
    - `ACTIVE_GOAL` da `GOAL_CHANGED`.
  - Si hubo un conflicto con otra transacción en curso, reintenta hasta 2 veces con una espera corta y después responde 409 `CONFLICT`.
  - Cualquier otro error responde 500, que la interfaz reintenta según C2.
- **NFR2.10:**
  - Terminar y cambiar de meta incluyen `ConditionCheck(ACTIVE_SESSION no existe)`.
  - En el otro sentido, `POST /api/sessions` (del esqueleto) agrega a su transacción `ConditionCheck(ACTIVE_GOAL.goalId = <meta> y la meta tiene status active)`.
  - Las dos transacciones tocan los mismos elementos, así que la tabla aborta una de ellas. Una gana y la otra recibe 409.
  - Es el único cambio que U2 hace en una operación de U1, y se despliega junto con la interfaz (NFR9.4).
- **NFR2.11:** todas las escrituras nuevas pasan por el mismo `idempotency.ts` del esqueleto. Repetir la clave devuelve la respuesta guardada.

## Una meta que viene de un interés

- La meta se crea con `name`. Su definición y su fecha quedan nulas, y no tiene hitos.
- `readyToStudy` se calcula en cada lectura: es verdadero si hay definición, fecha y al menos un hito.
- `PATCH` y "+ Agregar hito" permiten completarla por partes. Cuando `readyToStudy` pasa a verdadero, el Inicio activa "Iniciar sesión de estudio".
- Iniciar una sesión con `readyToStudy` en falso responde 409, como ya define C3.

## Calidad, accesibilidad y despliegue

- **NFR4.2:**
  - `ConfirmDialog` usa `role="dialog"`, `aria-modal`, trampa de foco, Esc para cancelar y devuelve el foco al botón que lo abrió.
  - Los hitos completados se marcan con una casilla y el texto "completado", no solo con color.
  - Los colores de `design-system-mapping.md` ya cumplen 4,5:1, y axe lo comprueba en P2.
- **NFR7.2:** las pruebas nuevas entran en la misma cobertura del proyecto, con el umbral del 80 % sin cambios.
- **NFR9.4:**
  - Los cambios de C2 se escriben en `contract-summary.md` durante la generación de código: las rutas, `kind`, `finishedAt` y `doneDefinition` que admite nulo.
  - El endurecimiento de `POST /api/sessions` sale en el mismo despliegue que la interfaz.
  - El esqueleto aún no se ha desplegado, así que no hay datos guardados que migrar.
  - U2 cambia el generador de ids de hitos y fuentes a `<goalId>-<ULID>`. El ULID es único y ordenable, sin contador que mantener.
  - U2 agrega los contadores `milestoneCount` y `sourceCount` al crear la meta.
  - Un id sin ese prefijo siempre responde 400 (NFR1.15), sin excepciones.
