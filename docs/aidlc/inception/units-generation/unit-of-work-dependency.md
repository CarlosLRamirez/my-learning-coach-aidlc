# Dependencias entre unidades: My Learning Coach (MVP)

Topología de las unidades de `unit-of-work.md`, construidas sobre las piezas de `components.md`. Aquí no se elige un orden de construcción: lo decide Planificación de la Entrega.

## Grafo

```yaml
units:
  - name: u1-skeleton
    kind: service
    depends_on: []
  - name: u2-goals
    kind: service
    depends_on: [u1-skeleton]
  - name: u3-session
    kind: service
    depends_on: [u1-skeleton]
  - name: u4-progress
    kind: service
    depends_on: [u1-skeleton]
```

```mermaid
graph TD
    u2-goals --> u1-skeleton
    u3-session --> u1-skeleton
    u4-progress --> u1-skeleton
```

<!-- Text fallback: u2-goals, u3-session y u4-progress dependen de u1-skeleton. No hay dependencias entre u2, u3 y u4. No hay ciclos. -->

## Por qué dependen de U1

- **U2** amplía la meta macro y los hitos que crea U1. Su código y sus pruebas necesitan la estructura de la aplicación, el acceso y el almacén de datos de U1.
- **U3** amplía la sesión de estudio que inicia y cierra U1.
- **U4** calcula la planta y los días a partir de las sesiones completadas que guarda U1. Sus pruebas preparan sesiones completadas con lo que U1 ya tiene, sin necesitar el Pomodoro de U3.

## Esqueleto

U1 (`u1-skeleton`) es la primera unidad del grafo y la porción integrada de punta a punta. Funciona sola: entras, creas una meta mínima, inicias y cierras una sesión con nota, y ves "dónde me quedé", todo desplegado en tu cuenta de AWS. Ninguna otra unidad hace falta para eso.

## Puntos de integración

| Entre | Qué se comparte |
|---|---|
| U2 ↔ U1 | Goals: entidad MacroGoal, hitos y verificación de identidad de Access |
| U3 ↔ U1 | StudySession: entidad StudySession, pantallas P1, P3 y P4 |
| U4 ↔ U1 | Lectura de sesiones completadas (día local de cierre y meta cumplida) |
| U2 ↔ U4 | Ninguna directa: U4 no depende de los hitos |
| U2, U3 y U4 | Las tres agregan partes a P1 (y U2 y U3 a P4); al integrarlas se unen en la misma pantalla |

Los contratos de cada frontera se definen en Diseño de Contratos.

## Desarrollo en paralelo

Después de U1, U2, U3 y U4 no dependen entre sí y pueden construirse a la vez (Q3), cada una en su propia copia del proyecto con U1 dentro. Valen varios órdenes: U1 → {U2, U3, U4} en cualquier orden o en paralelo.
