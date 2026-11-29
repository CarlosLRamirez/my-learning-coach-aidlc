# Plan de Bolts: My Learning Coach (MVP)

Un **Bolt** es una pasada de construcción sobre una parte del trabajo que termina en algo que funciona.

**Fuentes:**
- `requirements.md`, `stories.md` y `mockups.md`: qué se construye.
- `components.md`, `unit-of-work.md`, `unit-of-work-dependency.md` y `unit-of-work-story-map.md`: con qué piezas y unidades.
- `contract-summary.md`: las fronteras entre unidades.
- `team-practices.md`: tronco `main`, squash por entrega, esqueleto primero, test-after con 80 % de cobertura y un solo entorno de producción.
- Q1 a Q5 de `delivery-planning-questions.md`.

Hay un Bolt por unidad (Q2). Se construyen uno tras otro (Q3), y cada uno se fusiona a `main` cuando el autor lo aprueba.

## Orden

| # | Bolt | Unidad | Esqueleto | Demo esperada |
|---|---|---|---|---|
| 1 | B1 Esqueleto | U1 `u1-skeleton` | **Sí** | Abrir la app desplegada, entrar, crear una meta, iniciar y cerrar una sesión con nota, y ver la nota en "dónde me quedé" |
| 2 | B2 Sesión completa | U3 `u3-session` | No | Estudiar con el Pomodoro, cerrar la pestaña a mitad y retomar sin perder notas |
| 3 | B3 Avance | U4 `u4-progress` | No | Ver la planta crecer al cerrar una sesión con la meta cumplida, y la cuadrícula de días |
| 4 | B4 Metas completas | U2 `u2-goals` | No | Editar hitos, ver avanzar la barra, usar fuentes y lista de espera, terminar una meta |

## B1. Esqueleto (U1)

Un **walking skeleton** es la versión mínima que recorre todo el camino. Se construye primero para probar que las piezas conectan antes de añadir las funciones reales (`team-practices.md`).

- **Qué prueba de la arquitectura:** las 5 piezas de `components.md` conectadas de punta a punta. En concreto:
  - la entrada con el servicio de inicio de sesión gestionado (C1);
  - la API HTTP (C2 y C3 en su parte base);
  - el almacén de datos en la cuenta de AWS;
  - el despliegue automático al fusionar a `main`, con prueba de humo y vuelta atrás.
- **Definición de terminado:**
  - Están desplegadas en producción las historias US1.1, US2.1 y US3.1/US3.2 en su parte de U1, y US5.1 en su parte de U1.
  - Hay una alerta de gasto en la cuenta de AWS a 5 USD/mes (Q5).
  - Las pruebas pasan con al menos 80 % de cobertura y el linter pasa.
  - La prueba de humo pasa en producción.
  - el autor aprueba el punto de control del esqueleto.
- **Hipótesis de confianza:** con un solo usuario, la app completa (entrada, datos y despliegue) funciona en la cuenta de AWS por menos de 5 USD/mes, y "dónde me quedé" aparece en 3 segundos o menos (NFR3, NFR5).
- **Requisitos previos:** el repositorio privado con rama `main` y el acceso a AWS para desplegar, que prepara el autor (ver `external-dependency-map.md`).

## B2. Sesión completa (U3)

- **Definición de terminado:**
  - Están desplegadas US1.2, US4.1, US4.2, US4.3, US5.2 y US7.1.
  - Las pruebas cubren el Pomodoro (4 × 25+5 y descanso de 15), el tiempo estudiado sin descansos, el autoguardado sin conexión, retomar en pausa y una sola sesión activa.
  - Hay 80 % de cobertura.
- **Hipótesis de confianza:** cerrar la app a mitad de sesión no pierde más de 5 segundos de trabajo, y retomar toma menos de 2 minutos (métrica de `requirements.md`).

## B3. Avance (U4)

- **Definición de terminado:**
  - Están desplegadas US3.3, US6.1, US6.2 y US6.3, con la planta en el Inicio y la pantalla Resultado.
  - Las pruebas cubren los 5 niveles de la planta, el marchitamiento por día local, el revivir sin perder nivel, la sesión que cruza la medianoche y el cambio de horario de verano.
  - Hay 80 % de cobertura.
- **Hipótesis de confianza:** la planta y la cuadrícula se calculan a partir de las sesiones sin datos aparte (ADR-002) y sin hacer más lento el Inicio.

## B4. Metas completas (U2)

- **Definición de terminado:**
  - Están desplegadas US2.2 a US2.6 y las partes de U2 de US3.1, US3.2 y US5.1.
  - Las pruebas cubren el avance por hitos, el mínimo de un hito, activar desde la lista de espera conservando el avance, terminar la meta y la fecha vencida.
  - Hay 80 % de cobertura.
- **Hipótesis de confianza:** el avance por hitos refleja de verdad cuánto falta para la meta macro, como base para cerrar 1 meta macro en las 4 semanas de uso.

## Construcción

- **Orden de la construcción:** una unidad a la vez por todas sus etapas, en serie (`Construction Iteration: unit-major`, `Construction Execution: serial`).
- **Comando de verificación:** el proyecto todavía no tiene código, así que no hay un comando que ejecutar. Se elige en el primer punto de control, antes de verificar el esqueleto.
