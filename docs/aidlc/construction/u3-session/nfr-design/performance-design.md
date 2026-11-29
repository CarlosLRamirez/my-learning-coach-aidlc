# Diseño de rendimiento: U3 sesión completa

Este documento explica cómo se cumplen los requisitos de `performance-requirements.md` con la tecnología de `tech-stack-decisions.md`. Cubre los flujos W13 a W16 de `functional-spec.md` y los tiempos de espera de `contract-summary.md`. Ver `logical-components.md`.

- **NFR5.10 (agrupar guardados):** `sessionSync` tiene un solo temporizador de 4 s, que deja 1 s para la petición dentro de los 5 s de BR10.1. El primer cambio lo arranca y los cambios siguientes no lo reinician. Al vencer, envía el estado entero, y como solo hay un envío a la vez, nunca se acumulan peticiones.

  El Pomodoro marca un estado "pendiente de guardar" en estos casos, y en ningún otro:
  - cambia de fase;
  - se pausa o se reanuda;
  - llega a "¿Sigues ahí?".
- **NFR5.11 (reloj sin desvíos):** el reloj guarda el instante de inicio de la fase según `performance.now()` y los segundos que le quedaban al empezar. En cada repintado calcula `restante = segundosAlEmpezar − (ahora − inicio)`.

  Cuando la pestaña vuelve del segundo plano, el reloj recalcula. Si en ese tiempo pasaron varias fases, las avanza todas de una vez, y suma como estudiado solo el tiempo que cayó en fases de trabajo.
- **NFR5.12 (retomar en 3 s o menos):**
  - Retomar hace una sola lectura, `GET /api/sessions/active`.
  - Si hay un búfer local del mismo `sessionId`, se muestra al momento.
  - La toma con `takeOver` se envía en segundo plano.
- **NFR5.13 (tamaño):**
  - P3 completa va en el trozo de P3, cargado con `React.lazy`.
  - El sonido se descarga en la primera interacción, no al cargar.
  - `check-bundle-size.mjs` sigue midiendo que el paquete principal no crezca más de 10 KB.
- **NFR6.3:** "Terminar sesión" abre P4 de inmediato con el estado local. El envío del búfer corre en paralelo y no bloquea la pantalla. "Completar sesión" espera a que ese envío termine (BR11.3).
