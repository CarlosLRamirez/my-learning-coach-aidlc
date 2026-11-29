# Documento de alcance: My Learning Coach (MVP)

Parte de `intent-statement.md` (problema, usuario, métricas y fecha), `feasibility-assessment.md` (veredicto "viable con condiciones") y `constraint-register.md` (restricciones C-T1 a C-R1). Las referencias Q1-Q7 son las respuestas de `scope-definition-questions.md`.

## Objetivo del MVP

Que, al abrir la herramienta, el autor sepa dónde se quedó, qué le toca hoy y cómo la sesión acerca su meta grande, con un flujo de sesión completo funcionando para ~24 dic 2026 (`intent-statement.md`, Q7).

## Quién construye

El asistente escribe el código, las pruebas y los diseños. Las ~3 h/semana del autor (`constraint-register.md`, C-O2) se usan en decidir, revisar, aprobar y dar acceso a su cuenta de AWS. Esto se aclaró en esta etapa y corrige un supuesto de `feasibility-assessment.md`: los riesgos de tiempo de construcción (R1) y de experiencia web (R2) del registro RAID son menores de lo que allí se estimó.

## Dentro del alcance (todo Must have, Q1)

| Capacidad | Detalle | Origen |
|---|---|---|
| Meta macro | Una sola activa a la vez, con su fecha límite visible en el inicio y su avance | Q1 |
| Lista de espera de intereses | Lista simple de los demás intereses mientras hay una meta macro activa | Q5 |
| Inicio de sesión | Meta de hoy y "dónde me quedé" la última vez | Q1 |
| Sesión activa con Pomodoro | 4 ciclos de 25 min de trabajo + 5 de descanso, luego un descanso largo de 15 min; el descanso se encadena solo; se mide el tiempo real | Q1, Q3 |
| Notas de sesión | Panel de notas durante la sesión | Q1 |
| Cierre de sesión | Nota de cierre obligatoria (mínimo una línea) y marca de si se cumplió la meta | Q1 |
| Planta y cuadrícula de días | Crece al cumplir la meta de sesión, se marchita si falta un día, una sola sesión la revive; cuadrícula de días estudiados | Q1, Q4 |
| Autoguardado | Si la app se cierra a mitad de sesión, se guarda lo avanzado y se puede retomar | Q1 |
| Fuentes | Fuentes de estudio de la meta en un desplegable | Q1 |

## Fuera del alcance

- Exportar notas a Markdown y conectar el vault de su app de notas; convertir notas en bloques de calendario; notificaciones; varios usuarios (`intent-statement.md`).
- Conexiones con sistemas externos (`constraint-register.md`, C-T1).
- Usar la herramienta en varios dispositivos con los mismos datos (`constraint-register.md`, C-T2).

## Contingencia si algo se atrasa (Q2)

Se posponen, en este orden: 1) fuentes, 2) autoguardado, 3) planta. El flujo de sesión y la meta macro no se posponen.

## Orden de construcción (Q6)

Por valor: primero el flujo completo de una sesión (inicio, sesión, cierre), después lo demás. Ver `intent-backlog.md`.

## Fechas

Solo una fecha: el MVP completo para ~24 dic 2026, sin hitos intermedios (Q7, `intent-statement.md`).

## Validación de alcance contra calendario

Como el asistente construye, las ~12 h del autor en 4 semanas alcanzan para revisar y aprobar el alcance completo. El riesgo restante es que las fiestas y el trabajo (`constraint-register.md`, C-O5) retrasen las revisiones; la contingencia de Q2 lo cubre.

## Assumptions & Open Questions

- La lista de espera de intereses no tiene lugar en el orden de contingencia de Q2; se asume que se pospone junto con las fuentes si algo se atrasa. [assumption]
