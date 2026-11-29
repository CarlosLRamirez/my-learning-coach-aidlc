# Decisiones de arquitectura: My Learning Coach (MVP)

Registro de decisiones del Diseño de Dominio. Se basan en `requirements.md`, `stories.md`, `team-practices.md` y las respuestas Q1-Q4 de `domain-design-questions.md`. Fecha: 2026-11-26.

## ADR-001: Cuatro piezas de lógica más la interfaz

### Status: Accepted

**Context:** el MVP tiene cuatro preocupaciones con ciclos de vida y ritmos de cambio distintos: entrar, metas, sesiones y avance (`requirements.md`, FR1-FR9). Lo construye una sola persona (el asistente), con revisión del autor, y el tiempo de revisión es limitado (3 h/semana, `project.md`).

**Decision:** se separan Access, Goals, StudySession y Progress, más AppShell para la interfaz (Q1).

**Consequences:**
- A favor: cada pieza se prueba por separado, con fronteras claras de propiedad de datos. La lógica de motivación (Progress) se puede ajustar sin tocar las sesiones.
- En contra: hay más fronteras que definir en Contract Design que con menos piezas.
- Seguridad: cada pieza verifica la identidad a través de Access antes de leer o escribir (NFR1).

**Alternatives Rejected:**
- *Tres piezas (Progress dentro de StudySession):* menos fronteras, pero mezcla la lógica de motivación, que cambiará tras las 2 semanas de uso, con la de sesiones, que es estable.
- *Dos piezas (Acceso y todo lo demás):* lo más simple, pero sin fronteras de propiedad, y las pruebas por regla quedarían acopladas.

## ADR-002: La planta y los días estudiados se calculan, no se guardan

### Status: Accepted

**Context:** la planta y la cuadrícula dependen solo de las sesiones completadas: su día local y si cumplieron la meta (FR9.1-FR9.4). Guardarlas aparte crea dos copias del mismo hecho.

**Decision:** Progress no guarda datos. Calcula el nivel, el estado de la planta y los días estudiados a partir de las sesiones cada vez que se piden (Q2).

**Consequences:**
- A favor: nunca hay desalineación. Cambiar las reglas de la planta no requiere migrar datos.
- En contra: hay que leer las sesiones en cada cálculo. Para un usuario y unos cientos de sesiones el costo es bajo, así que NFR5 (Inicio en 3 s o menos) no se ve afectado.

**Alternatives Rejected:**
- *Guardar el estado de la planta:* lectura más rápida, pero exige mantener sincronía en cada cierre, descarte y cambio de hora.

## ADR-003: El Pomodoro corre en el navegador y se guarda el tiempo acumulado

### Status: Accepted

**Context:** el Pomodoro debe seguir aunque se pierda la conexión. No debe saltar si cambia la hora del sistema (AC4.3.2), y el tiempo con la app cerrada no debe contar (AC7.1.2).

**Decision:** el reloj corre en el navegador con una fuente de tiempo que no depende de la hora del sistema (Q3). StudySession guarda la fase, el ciclo, los segundos restantes y el tiempo de trabajo acumulado en cada autoguardado. Al retomar, la sesión vuelve en pausa con los valores del último guardado.

**Consequences:**
- A favor: el Pomodoro funciona sin conexión y el servidor no necesita relojes.
- En contra: si la app se cierra de golpe, se pierden como máximo los últimos 5 segundos de tiempo (el intervalo de autoguardado).

**Alternatives Rejected:**
- *Reloj en el servidor:* fuente única de verdad, pero se rompe sin conexión y suma tiempo con la app cerrada.

## ADR-004: Las credenciales las guarda un servicio de inicio de sesión gestionado

### Status: Accepted

**Context:** la app está en internet y debe abrirla solo el autor (FR1.1, NFR1). Guardar contraseñas en código propio trae riesgos de seguridad que no aportan valor al producto.

**Decision:** Access delega usuario, contraseña y sesión en un servicio de inicio de sesión gestionado de la cuenta de AWS del autor. La app nunca ve ni guarda la contraseña (Q4).

**Consequences:**
- A favor: no hay credenciales en el código ni en la base de datos, y el servicio ya trae la expiración de sesión y el límite de intentos.
- En contra: depende de ese servicio. El costo, para un solo usuario, se verificará en la etapa de requisitos no funcionales (NFR3).
- Seguridad: es la decisión que más reduce la superficie de ataque.

**Alternatives Rejected:**
- *Contraseña con hash en la base de datos propia:* sin dependencia externa, pero obliga a implementar y mantener el hash, la expiración y el límite de intentos.

## ADR-005: Una sola sesión activa y cierre idempotente

### Status: Accepted

**Context:** la app puede abrirse en dos pestañas (AC7.1.4), y "Completar sesión" puede pulsarse dos veces (AC5.1.5).

**Decision:** StudySession admite como máximo una sesión con estado activa. El cierre de una sesión ya cerrada no crea nada nuevo y devuelve la misma sesión.

**Consequences:**
- A favor: no se duplican sesiones ni días estudiados.
- En contra: la segunda pestaña ve la sesión en curso y no puede iniciar otra.

**Alternatives Rejected:**
- *Permitir varias sesiones activas:* más flexible, pero rompe "dónde me quedé" y las métricas de constancia.
