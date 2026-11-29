# Evaluación de viabilidad: My Learning Coach (MVP)

Fuente de partida: `intent-statement.md` (Captura de la Intención): MVP de uso personal, un solo usuario, fecha límite ~24 dic 2026 y tope de construcción de 3 h/semana. Las referencias Q1-Q8 son las respuestas de `feasibility-questions.md`.

## Veredicto

**Viable con condiciones.** Técnicamente el MVP es sencillo: un solo usuario (Q3), una sola computadora (Q3), sin integraciones (Q2) y sin exigencias normativas (Q4). El riesgo real es de **tiempo y alcance**, no de tecnología.

## Viabilidad técnica

| Aspecto | Evaluación | Base |
|---|---|---|
| Integraciones | Ninguna. No hay sistemas externos de los que depender | Q2 |
| Datos compartidos entre dispositivos | No se necesitan; basta con guardar los datos para una sola computadora | Q3 |
| Privacidad y normativa | Sin requisitos especiales; no aplica ninguna normativa regulada | Q4 |
| Plataforma | Hay una cuenta personal de AWS disponible y se quiere usar | Q6 |
| Costo de operación | Debe caber en ~5 USD/mes; para un solo usuario es alcanzable | Q7 |
| Habilidades | Web básico y fuerte en infraestructura y nube; la parte de interfaz es la de mayor incertidumbre | Q5 |

## Viabilidad de calendario

- **Tiempo de construcción disponible:** ~12 h en total (3 h/semana × 4 semanas), según el tope de `intent-statement.md`.
- **Reducción esperada:** las fiestas de fin de año y el trabajo u otros compromisos pueden quitar horas (Q8). Es prudente planear con menos de 12 h efectivas.
- **Calendario de medición:** el uso empieza cuando el MVP esté terminado (Q1). Así, las métricas de 2 semanas se evalúan ~7 ene 2027 y las de 4 semanas (incluida la meta macro cerrada) ~21 ene 2027.

**Conclusión:** el alcance del MVP mínimo del Discovery (meta de hoy, dónde me quedé, meta macro, sesión con Pomodoro y notas, autoguardado, nota de cierre, planta con cuadrícula de días) es ajustado para ~12 h con experiencia web básica (Q5). Es viable solo si se prioriza sin piedad y se acepta recortar si el tiempo no alcanza.

## Riesgos principales

Detalle completo en `raid-log.md`.

1. El tiempo de construcción no alcanza para todo el MVP mínimo (Q5, Q8).
2. La interfaz web consume más horas de lo previsto por la experiencia web básica (Q5).
3. Construir la herramienta resta horas de estudio, el mayor riesgo del Discovery recogido en la señal de alarma de `intent-statement.md`.

## Condiciones para seguir

- Ordenar el alcance por prioridad en Definición del Alcance, con un recorte explícito si el tiempo no alcanza.
- Mantener el tope de 3 h/semana como límite duro (`intent-statement.md`).
- Respetar el costo máximo de ~5 USD/mes (Q7).

## Assumptions & Open Questions

- Para un solo usuario y una sola computadora, el costo de operación en la cuenta de AWS se mantiene por debajo de 5 USD/mes. [assumption]
