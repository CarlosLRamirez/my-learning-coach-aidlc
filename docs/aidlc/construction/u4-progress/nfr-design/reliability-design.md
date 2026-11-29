# Diseño de confiabilidad: U4 avance

Este documento explica cómo se cumplen los requisitos de `reliability-requirements.md` con la tecnología de `tech-stack-decisions.md`, sobre los flujos de `functional-spec.md` y los contratos C3 a C5 de `contract-summary.md`. Los componentes están en `logical-components.md`.

## Una sola ruta para leer las sesiones (NFR2.18)

Progress lee las sesiones completadas solo a través de `SessionsInternal.listCompletedSessions` (C5), nunca directamente de la tabla. U4 cambia cómo funciona por dentro esa operación de StudySession, que es la dueña de los datos:

- **Qué devuelve:** U4 le agrega `closedAt`. Los elementos quedan así: `{ sessionId, closedLocalDay, goalMet, closedAt }`. Agregar un campo no rompe nada, porque quien lee ignora lo que no conoce.
- **De dónde lee:** de los registros `CLOSED#<closedAt>#<sessionId>`, con una consulta por prefijo y lectura fuerte. Si llega `fromDay`, la consulta empieza en `CLOSED#<fromDay>`. Para la planta, Progress la llama sin `fromDay`, y así recibe todo el historial.
- **Cuándo se escriben los registros:** el cierre de sesión (C3) agrega a su transacción el `Put` de ese registro, con la condición de que no exista. Antes la transacción tenía 4 elementos más los hitos (hasta 40), es decir, hasta 44. Con el registro nuevo pasa a hasta 45, por debajo del límite de 100.
- **Idempotencia:** un cierre que se repite con la misma clave devuelve la respuesta guardada (U1) y no vuelve a escribir. La condición de que no exista impide que haya dos registros por sesión.

## Sesiones anteriores a U4 (NFR2.20)

- **El caso real:** la app todavía no está desplegada. El primer despliegue lleva juntas U1, U2, U3 y U4, así que en producción no existe ninguna sesión sin su registro.
- **El caso de prueba:** si alguna vez hubiera sesiones sin registro (por ejemplo, datos de una prueba local de U1), `listCompletedSessions` las completa sin leer las notas:
  - Usa la consulta del prefijo `SESSION#` con una proyección que trae solo `sessionId`, `status`, `closedLocalDay`, `goalMet` y `closedAt`.
  - Las sesiones completadas que no tienen registro se agregan al resultado.
  - Esa lectura solo se hace una vez. Al terminar se escribe la marca `PROGRESS_BACKFILLED`, y desde entonces se usan solo los registros.

  La proyección no evita que se cobren los elementos completos. Por eso solo se hace una vez y no forma parte del uso normal (NFR3.11).

## Cálculo

- **NFR2.19:** `computePlant(sessions, today)` y `computeDays(sessions, today)` son funciones puras.
  - Ordenan por `closedAt` y, si dos coinciden, por `sessionId`.
  - El servidor no lee la hora ni el día de ninguna otra parte: todo sale de los parámetros que recibe.
- **NFR2.21:** las fechas se convierten a un número de día con `Date.UTC(y, m - 1, d) / 86400000` y vuelven a `YYYY-MM-DD` desde ese número.
  - El lunes de la semana actual se calcula sobre ese número.
  - Como no se usan horas locales, el horario de verano no influye.
- **`today` (NFR1.23):** si `today` es anterior al último `closedLocalDay`, se usa ese último día, como dice `functional-spec.md`.
- **Metas terminadas:** `GET /api/goals/{goalId}` responde 404 si la meta no existe.

## Calidad, accesibilidad y despliegue

- **NFR4.4:**
  - La planta es un `<figure>` con su SVG marcado `aria-hidden` y un `<figcaption>` con el texto del estado.
  - La cuadrícula es una tabla con encabezados de día. Cada celda tiene una etiqueta como "Lunes 24 de noviembre, estudiado", y los días estudiados llevan además un ✓.
- **NFR7.4:** la planta tiene una prueba por cada fila de la tabla de `functional-spec.md`. Los días tienen pruebas de los cambios de horario de marzo y noviembre.
- **NFR9.6:** todo se despliega junto.
