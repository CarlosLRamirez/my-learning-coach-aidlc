# Especificación funcional: U4 avance (`u4-progress`)

U4 implementa estas historias de `stories.md`, según `unit-of-work-story-map.md`: US3.3, US6.1, US6.2 y US6.3. Se apoya en `unit-of-work.md`, `requirements.md`, `components.md` (ADR-002: el avance se calcula, no se guarda) y los contratos C4, C5 y C6 de `contract-summary.md`. Las entidades están en `entities.md` y las reglas en `rules.md`. Las decisiones Q1 a Q3 están en `functional-design-questions.md`.

U4 llena el espacio `plant` de P1, construye P5 Resultado y agrega a P2 la vista de hitos de las metas terminadas, que quedaba pendiente de U2.

## Flujos

### W18. Ver la planta en el Inicio (US3.3)

1. Al abrir el Inicio, la interfaz pide `GET /api/progress?today=<día local>` (C4), en paralelo con las demás lecturas.
2. El espacio `plant` muestra la ilustración del nivel y el texto (BR13.6):
   - viva: "Brote, nivel 2 de 5";
   - marchita: "Se marchitó: una sesión hoy la revive" (BR13.4).
3. Si falla la carga, el espacio muestra "No pude cargar tu planta." con Reintentar, sin bloquear el resto del Inicio.

### W19. Resultado al cerrar (US6.1)

1. Después de "Completar sesión" (P4), se abre P5 (BR15.1). P5 muestra:
   - el tiempo real, por ejemplo "50 min";
   - el avance nuevo de la meta, por ejemplo "2 de 4 hitos, 50 %";
   - la planta con el mensaje de lo que pasó;
   - la cuadrícula.
2. Si no quedan hitos pendientes, P5 muestra "Marcar la meta como terminada", con la misma operación y la misma confirmación que en U2.
3. "Volver al inicio" abre P1 con la nota recién cerrada como "dónde me quedé" (BR15.2).

### W20. Crecer, marchitar y revivir (US6.2)

El servidor recorre todas las sesiones completadas en orden de cierre y aplica las reglas en este orden:

1. Antes de cada sesión, si hubo al menos un día completo sin sesiones desde la anterior, la planta queda marchita (BR13.4).
2. Si estaba marchita, esa sesión la revive (BR13.5).
3. Si en la sesión se cumplió la meta, la planta sube un nivel, hasta el 5 (BR13.2). Si no se cumplió, sigue viva en su nivel (BR13.3).

Al final, el servidor vuelve a comprobar si hubo algún día completo sin sesiones entre la última sesión y hoy (BR13.4).

### W21. Días estudiados (US6.3)

1. La cuadrícula muestra tres filas de lunes a domingo: la semana actual y las dos anteriores (BR14.1, Q2).
2. Un día está marcado si tiene al menos una sesión completada ese día local, se haya cumplido la meta o no (BR14.2).
3. Los días que todavía no llegan quedan vacíos.
4. Hoy se distingue con texto.
5. Cada celda dice su fecha y "estudiado" o "no estudiado" (BR14.4).
6. Las fechas se generan por días de calendario, así que el horario de verano no repite ni salta días (BR14.3).

### W22. Hitos de una meta terminada (pendiente de U2)

1. En "Metas terminadas", al abrir una meta se ven sus hitos con su estado, solo para leer (BR15.3, Q3).

## Cálculo de la planta (resumen)

| Antes | Sesión completada | Después | Mensaje en P5 |
|---|---|---|---|
| Viva, nivel N < 5 | con la meta cumplida | Viva, nivel N + 1 | "Creció" |
| Viva, nivel 5 | con la meta cumplida | Viva, nivel 5 | "Ya está en flor" |
| Viva, nivel N | sin cumplir la meta | Viva, nivel N | "Hoy no creció; mañana es otra sesión" |
| Marchita, nivel N | con la meta cumplida | Revivida, nivel min(N + 1, 5) | "Revivió" |
| Marchita, nivel N | sin cumplir la meta | Revivida, nivel N | "Revivió" |

La planta se marchita cuando pasa un día local completo sin ninguna sesión completada. Hoy no cuenta mientras no termine.

## Diagrama de entidades (derivado de `entities.md`)

```mermaid
erDiagram
    StudySession }o--|| PlantState : "se calcula desde"
    StudySession }o--o{ StudyDay : "marca"
```

<!-- Text fallback: el PlantState y los StudyDay se calculan a partir de las StudySession completadas; ninguno se guarda. -->

## Resumen de reglas (derivado de `rules.md`)

- **Planta:**
  - Empieza viva en el nivel 1 (BR13.1).
  - Una sesión con la meta cumplida la sube un nivel, hasta el 5 (BR13.2). Una sesión sin cumplirla la mantiene viva (BR13.3).
  - Un día entero sin sesiones la marchita sin quitarle niveles (BR13.4), y una sesión completada la revive (BR13.5).
  - Su estado siempre se dice en texto (BR13.6).
- **Cuadrícula:**
  - Muestra tres semanas de lunes a domingo (BR14.1).
  - Un día cuenta como estudiado si tiene al menos una sesión completada (BR14.2).
  - Las fechas se generan por días de calendario (BR14.3).
  - Cada día se lee con un lector de pantalla (BR14.4).
- **Resultado:**
  - Resume la sesión (BR15.1).
  - Volver al inicio muestra la nota nueva (BR15.2).
- **Metas terminadas:** muestran sus hitos (BR15.3).

## De dónde sale cada dato

| Dato | Fuente | Detalle |
|---|---|---|
| Planta y cuadrícula | `GET /api/progress?today=` (C4) | Progress usa `SessionsInternal.listCompletedSessions` (C5) con `fromDay` = el primer día de cierre registrado y `toDay` = `today`, es decir, todo el historial. U4 amplía esa operación para que cada elemento incluya `closedAt`. Las sesiones se ordenan por `closedAt` y, si dos coinciden, por `sessionId`. Así, entre varias sesiones del mismo día, `lastEvent` sale siempre de la última cerrada |
| Tiempo real en P5 | La respuesta de `POST /api/sessions/{id}/close` (C3), que ya devuelve la sesión cerrada con `workSecondsAccumulated` | No hace falta otra lectura |
| Avance de la meta en P5 | `GET /api/goals/active` (C2), que la interfaz lee después del cierre | Lo provee Goals. Progress no lo toca |
| Hitos de una meta terminada | `GET /api/goals/{goalId}` (C2), operación nueva de U4 | Devuelve la meta con sus hitos, sea cual sea su estado. Si la meta no existe, responde 404 |

Validación de `today` en C4:
- Si `today` no es una fecha `YYYY-MM-DD` válida, responde 400.
- Si `today` es anterior al último día con sesión cerrada (por ejemplo, porque cambió la hora de la computadora), se usa ese último día como `today`. Así ninguna sesión cerrada queda en el "futuro".

## Cambio al contrato C4

C4 define `days` como "21 días que terminan hoy, sin días futuros". Por Q2, la respuesta pasa a ser las tres semanas de lunes a domingo, de 21 días en total:

- los días posteriores a hoy vienen con `isFuture: true` y `studied: false`;
- se agregan `levelName` y `lastEvent` a `plant`.

El cambio no es solo agregar un campo: también cambia qué ventana de días cubre `days`, que pasa de "los 21 días que terminan hoy" a "las 3 semanas de lunes a domingo". Por eso, según la regla de cambios de C4, la interfaz y el servidor se cambian en el mismo despliegue. Los dos son de U4 y todavía no hay ningún consumidor desplegado.

U4 también agrega:
- `closedAt` a los elementos de `SessionsInternal.listCompletedSessions` (C5);
- la operación `GET /api/goals/{goalId}` a C2, que es de solo lectura.

Ninguno de los dos cambios rompe a quien ya los usa.

## Fuera de U4

Nada. U4 es la última unidad del MVP.
