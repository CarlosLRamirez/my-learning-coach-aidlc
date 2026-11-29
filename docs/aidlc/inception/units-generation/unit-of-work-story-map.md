# Mapa de historias por unidad: My Learning Coach (MVP)

Asigna cada historia de `stories.md` a las unidades de `unit-of-work.md` que la implementan. Todas las unidades son `service` y construyen sus propias pantallas.

## Mapa

| Historia | Unit ID | Directory | Nota |
|---|---|---|---|
| US1.1 | U1 | u1-skeleton | Entrada completa |
| US1.2 | U3 | u3-session | Requiere el autoguardado |
| US2.1 | U1 | u1-skeleton | Crear meta con validación y estado de primera vez |
| US2.2 | U2 | u2-goals | |
| US2.3 | U2 | u2-goals | |
| US2.4 | U2 | u2-goals | |
| US2.5 | U2 | u2-goals | |
| US2.6 | U2 | u2-goals | |
| US3.1 | U1; U2 | u1-skeleton; u2-goals | U1: meta, fecha, "dónde me quedé", carga y error. U2: avance con hitos marcados |
| US3.2 | U1; U2 | u1-skeleton; u2-goals | U1: meta de hoy. U2: desplegable de fuente |
| US3.3 | U4 | u4-progress | |
| US4.1 | U3 | u3-session | |
| US4.2 | U3 | u3-session | |
| US4.3 | U3 | u3-session | |
| US5.1 | U1; U2 | u1-skeleton; u2-goals | U1: nota, Sí/No, cierre idempotente. U2: hitos completados hoy (AC5.1.4) |
| US5.2 | U3 | u3-session | |
| US6.1 | U4 | u4-progress | |
| US6.2 | U4 | u4-progress | |
| US6.3 | U4 | u4-progress | |
| US7.1 | U3 | u3-session | |

## Historias repartidas entre unidades

- **US3.1, US3.2 y US5.1** se reparten entre U1 y U2. U1 construye la parte del esqueleto y U2 añade lo que depende de hitos y fuentes. Cada unidad traza en su Diseño Funcional los criterios de la parte que le toca.

## Orden de implementación dentro de cada unidad

- **U1:**
  1. Estructura de la aplicación y despliegue.
  2. Access y P0.
  3. Crear meta.
  4. Iniciar sesión.
  5. Cierre.
  6. Inicio con "dónde me quedé".
- **U2:**
  1. Edición de meta e hitos.
  2. Avance.
  3. Fuentes.
  4. Lista de espera y activar.
  5. Terminar meta y fecha vencida.
  6. Hitos en el cierre.
- **U3:**
  1. Reloj Pomodoro y tiempo estudiado.
  2. Autoguardado y sin conexión.
  3. Retomar y una sola sesión activa.
  4. Descartar.
  5. Sesión de usuario vencida.
- **U4:**
  1. Cálculo de días estudiados.
  2. Planta.
  3. Pantalla Resultado.
  4. Planta en el Inicio.

## Comprobación de cobertura

- Las 20 historias están asignadas a al menos una unidad.
- Todas las unidades tienen filas: U1 (5), U2 (8), U3 (6), U4 (4).
