# Unidades de trabajo: My Learning Coach (MVP)

Agrupan las piezas de `components.md` (Access, Goals, StudySession, Progress, AppShell) en porciones verticales construibles (Q2). Respetan las decisiones de `decisions.md`. Cubren los requisitos de `requirements.md`, las historias de `stories.md` y las pantallas de `mockups.md` e `interaction-spec.md`. Toda la app se despliega como una sola aplicación (Q1).

## Resumen

| Unit ID | Directory | Kind | Complejidad | Despliegue |
|---|---|---|---|---|
| U1 | u1-skeleton | service | L | La aplicación única, primer despliegue en la cuenta de AWS |
| U2 | u2-goals | service | M | Dentro de la aplicación única |
| U3 | u3-session | service | M | Dentro de la aplicación única |
| U4 | u4-progress | service | S | Dentro de la aplicación única |

## U1. Esqueleto de punta a punta (`u1-skeleton`)

**Qué es:** la porción mínima que recorre todo el camino, ya desplegada (prácticas del equipo, Walking Skeleton).

**Responsabilidades:**
- Estructura de la aplicación única: interfaz, servidor, almacén de datos y despliegue automático al fusionar a `main` con prueba de humo y vuelta atrás (`team-practices.md`).
- **Access completo:** pantalla P0 de entrada, entrada con el servicio de inicio de sesión gestionado y rechazo de peticiones sin sesión (FR1.1, FR1.2).
- **Goals mínimo:** crear la meta macro activa con nombre, definición de terminado, fecha límite y al menos un hito, con validación junto al campo (FR2.1). Incluye el estado de primera vez del Inicio (FR5.3) y el formulario básico de P2.
- **StudySession básico:** escribir la meta de hoy (FR5.2), iniciar la sesión, un área de notas simple, "Terminar sesión", y el cierre P4 con nota obligatoria, Sí/No y cierre idempotente (FR8.1, FR8.2, FR8.4). Guarda el tiempo transcurrido simple.
- **Inicio P1:** meta macro, fecha límite, avance (0 de N hitos) y "dónde me quedé" con estados vacío, carga y error (FR2.4, FR5.1, NFR5, NFR8).

**Restricciones:** credenciales nunca en el código (NFR1). Todo lo que se guarda va al almacén de datos de la cuenta (NFR2).

## U2. Metas completas (`u2-goals`)

**Responsabilidades:**
- Pantalla P2 completa:
  - editar la meta y sus hitos, marcarlos y desmarcarlos, con un mínimo de un hito (FR2.3);
  - fuentes (FR4.1);
  - lista de espera (FR3.1);
  - activar un interés con confirmación (FR2.2, FR3.2);
  - metas terminadas y "Marcar como terminada" (US2.3).
- Avance por hitos en P1 y P4: marcar hitos en el cierre (FR2.5, FR8.3).
- Desplegable de fuente en P1 con "Sin fuentes" (FR4.2), y aviso de fecha vencida en P1.

## U3. Sesión completa (`u3-session`)

**Responsabilidades:**
- Reloj Pomodoro en P3 (ADR-003):
  - 4 ciclos de 25+5 y descanso largo de 15, repitiendo hasta terminar (FR6.1, FR6.2);
  - pausa (FR6.3);
  - fase en texto (FR6.5);
  - tiempo estudiado solo de trabajo con un reloj que no depende de la hora del sistema (FR6.4).
- Autoguardado de notas y estado cada ≤5 s, con búfer sin conexión e indicador (FR6.6, FR7.1).
- Aviso "Tienes una sesión a medias" con Retomar y Cerrarla ahora (FR7.2). Una sola sesión activa también con dos pestañas (FR7.3, ADR-005).
- Descartar con cuadro de confirmación (FR8.5).
- Sesión de usuario vencida sin perder lo escrito (FR1.3).

## U4. Avance (`u4-progress`)

**Responsabilidades:**
- **Progress completo, calculado a partir de las sesiones (ADR-002):**
  - planta de 5 niveles: crece, se marchita, revive y empieza viva (FR9.1-FR9.3);
  - días estudiados por día local de cierre (FR9.4).
- Ilustración de la planta en P1 (FR5.4) y en P5.
- Pantalla P5 Resultado con tiempo, avance, planta y cuadrícula de 3 semanas (FR9.5).

## Pantallas y quién las construye

| Pantalla (`mockups.md`) | Unidad |
|---|---|
| P0 Entrada | U1 |
| P1 Inicio | U1 (base); U2 (avance, fuente, fecha vencida, meta terminada); U3 (aviso de sesión a medias); U4 (planta) |
| P2 Metas | U1 (crear meta mínima); U2 (completa) |
| P3 Sesión activa | U1 (meta de hoy, notas simples, Terminar); U3 (Pomodoro, autoguardado, Descartar) |
| P4 Cierre | U1 (nota, Sí/No, Completar); U2 (hitos completados hoy) |
| P5 Resultado | U4 |
| Componentes de `interaction-spec.md` | Reloj e indicador de guardado: U3. Planta y cuadrícula: U4. Cuadro de confirmación: U2 y U3. Botón principal: U1 |
