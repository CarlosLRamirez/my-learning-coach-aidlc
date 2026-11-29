# Registro RAID: My Learning Coach (MVP)

Parte de `intent-statement.md` (Captura de la Intención) y de las respuestas de `feasibility-questions.md`. Dueño de todas las entradas: El autor.

## Riesgos

| ID | Riesgo | Probabilidad | Impacto | Mitigación | Origen |
|---|---|---|---|---|---|
| R1 | El tiempo de construcción (~12 h, reducido por fiestas y trabajo) no alcanza para todo el MVP mínimo | Alta | Alto | Priorizar el alcance en Definición del Alcance y definir de antemano qué se recorta | Q5, Q8, `intent-statement.md` |
| R2 | La interfaz web consume más horas de las previstas por la experiencia web básica | Media | Alto | Mantener la interfaz lo más simple posible; reutilizar el flujo del prototipo v3 como guía | Q5 |
| R3 | Construir la herramienta resta horas de estudio | Alta | Alto | Respetar el tope de 3 h/semana; la señal de alarma de `intent-statement.md` (más de 3 h/semana) lo detecta | `intent-statement.md` |
| R4 | Sin anuncio público de la fecha, este mismo proyecto puede quedar a medias | Media | Alto | La fecha límite y la revisión a las 2 semanas; la señal "2 semanas sin abrir la herramienta" lo detecta | `intent-statement.md` |
| R5 | El costo de operación supera los ~5 USD/mes | Baja | Medio | Revisarlo en el diseño de infraestructura y poner una alerta de gasto en la cuenta | Q6, Q7 |

## Supuestos

| ID | Supuesto | Estado | Origen |
|---|---|---|---|
| A1 | La fecha límite de 4 semanas y la revisión a las 2 semanas bastan para no dejar el MVP a medias | Aceptado (sin validar) | `intent-statement.md` |
| A2 | Para un solo usuario y una computadora, el costo en AWS queda por debajo de 5 USD/mes | Sin validar | `feasibility-assessment.md` |

## Problemas (issues)

| ID | Problema | Origen |
|---|---|---|
| I1 | Ninguno abierto por ahora | Q1-Q8 |

## Dependencias

| ID | Dependencia | Origen |
|---|---|---|
| D1 | Acceso a la cuenta personal de AWS del autor | Q6 |
| D2 | Ninguna dependencia de sistemas externos | Q2 |

## Fechas clave

| Hito | Fecha aproximada | Origen |
|---|---|---|
| MVP terminado; empieza el uso | ~24 dic 2026 | `intent-statement.md`, Q1 |
| Revisión de las 2 semanas de uso | ~7 ene 2027 | Q1 |
| Métricas de 4 semanas de uso (incluida la meta macro cerrada) | ~21 ene 2027 | Q1 |

## Assumptions & Open Questions

- Para un solo usuario y una computadora, el costo en AWS queda por debajo de 5 USD/mes. [assumption]
