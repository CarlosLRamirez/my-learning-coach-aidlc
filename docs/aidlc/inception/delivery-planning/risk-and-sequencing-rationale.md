# Justificación del orden y riesgos: My Learning Coach (MVP)

Un **Bolt** es una pasada de construcción sobre una parte del trabajo que termina en algo que funciona (ver `bolt-plan.md`).

## Heurística usada

- **Primero el esqueleto** (Cockburn): el primer Bolt es la versión mínima de punta a punta, como piden las prácticas del equipo (`team-practices.md`).
- **Después, por valor** (Q1): el orden lo da el valor para el hábito de estudio del autor, no una puntuación formal. Sigue el problema de `requirements.md`, donde el punto de quiebre es retomar tras una pausa.

| Orden | Bolt | Por qué en este lugar |
|---|---|---|
| 1 | B1 Esqueleto (U1) | Prueba la arquitectura completa y el costo en AWS antes de construir encima. Es la preocupación principal del autor (Q5) |
| 2 | B2 Sesión completa (U3) | Retomar sin perder nada ataca directamente el punto de quiebre del Discovery |
| 3 | B3 Avance (U4) | La planta y la cuadrícula son la recompensa visual que sostiene la constancia |
| 4 | B4 Metas completas (U2) | U1 ya tiene una meta mínima utilizable. Lo que agrega U2 (editar, fuentes, lista de espera) aporta menos al hábito diario |

**Respeto del grafo:** U2, U3 y U4 dependen solo de U1 (`unit-of-work-dependency.md`). Cualquier orden después de U1 es válido, así que el elegido no se desvía del grafo.

**Relación con la contingencia del alcance:** el orden de contingencia era posponer primero las fuentes, luego el autoguardado y al final la planta. U2 (que incluye fuentes) va al final. Si algo se atrasa, se recorta lo que va último, lo que es coherente con esa contingencia.

## Riesgos

| Riesgo | Probabilidad | Impacto | Mitigación | Bolt |
|---|---|---|---|---|
| El costo en AWS pasa de 5 USD/mes | Media | Alto | Alerta de gasto a 5 USD desde B1. Medir el costo real tras el primer despliegue | B1 |
| Las horas de revisión del autor (3 h/semana, menos en fiestas) atrasan las aprobaciones | Media | Medio | Un Bolt a la vez y entregas chicas. U2 va al final por si hay que recortar | Todos |
| El autoguardado sin conexión es la parte más compleja | Media | Medio | Va en B2, temprano, con pruebas de cierre a mitad de sesión | B2 |
| Varias unidades tocan las pantallas P1 y P4 | Baja | Bajo | U1 es dueña de las pantallas y las demás solo llenan los espacios definidos en C6 de `contract-summary.md` | B2-B4 |
| Falta el repositorio o el acceso a AWS al empezar | Media | Alto | Instrucciones paso a paso para el autor antes de B1 (ver `external-dependency-map.md`) | B1 |
