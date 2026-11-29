# Backlog de la intención: My Learning Coach (MVP)

Backlog priorizado (proto-unidades) a partir de `scope-document.md`, `intent-statement.md`, `feasibility-assessment.md` y `constraint-register.md`. Prioridad MoSCoW según Q1 (todo es Must have). Orden de construcción por valor según Q6. Orden de contingencia según Q2.

## Backlog priorizado

| Orden | ID | Proto-unidad | MoSCoW | Si algo se atrasa | Depende de | Origen |
|---|---|---|---|---|---|---|
| 1 | IB-1 | Meta macro mínima: crear la única meta activa con su fecha límite | Must | No se pospone | Ninguna | Q1, Q6 |
| 2 | IB-2 | Flujo de sesión: inicio (meta de hoy, dónde me quedé), sesión con Pomodoro (4 × 25+5, descanso largo de 15), notas, tiempo real, cierre con nota obligatoria y meta cumplida | Must | No se pospone | IB-1 | Q1, Q3, Q6 |
| 3 | IB-3 | Avance de la meta macro y fecha visible en el inicio | Must | No se pospone | IB-1, IB-2 | Q1 |
| 4 | IB-4 | Planta y cuadrícula de días (crece, se marchita, revive) | Must | 3.º en posponerse | IB-2 | Q1, Q4 |
| 5 | IB-5 | Autoguardado a mitad de sesión | Must | 2.º en posponerse | IB-2 | Q1, Q2 |
| 6 | IB-6 | Fuentes en desplegable | Must | 1.º en posponerse | IB-1 | Q1, Q2 |
| 7 | IB-7 | Lista de espera de intereses | Must | Ver supuesto | IB-1 | Q5 |

IB-1 e IB-2 juntas forman la primera porción completa: una sesión real de principio a fin (Q6).

## Mapa de flujo de valor

```mermaid
flowchart LR
    A["Abrir la herramienta"] --> B["Ver meta macro, meta de hoy y donde me quede"]
    B --> C["Iniciar sesion: Pomodoro y notas"]
    C --> D["Cerrar: nota obligatoria y meta cumplida"]
    D --> E["Resultado: avance de la meta, planta y dias estudiados"]
    E --> F["Constancia: retomar en menos de 2 minutos"]
```

<!-- Text fallback: Abrir la herramienta -> ver meta macro, meta de hoy y donde me quede -> iniciar sesion con Pomodoro y notas -> cerrar con nota obligatoria y meta cumplida -> ver resultado (avance, planta, dias) -> constancia: retomar en menos de 2 minutos. -->

Cada paso corresponde a una proto-unidad: B a IB-1/IB-3, C y D a IB-2, E a IB-3/IB-4. El valor final es la métrica de retomar en menos de 2 minutos de `intent-statement.md`.

## Assumptions & Open Questions

- IB-7 (lista de espera) se pospone junto con las fuentes si algo se atrasa. [assumption]
