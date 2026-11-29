# Catálogo de componentes: My Learning Coach (MVP)

Fuentes: `requirements.md` (FR1-FR9, NFR1-NFR9), `stories.md` (US1.1-US7.1), `team-practices.md` y las respuestas Q1-Q4 de `domain-design-questions.md`. El catálogo define piezas de software y la propiedad de cada dato. No define despliegue ni tecnología: eso queda para Units Generation y las etapas de requisitos no funcionales.

## Catálogo (fuente de verdad)

```yaml
components:
  - name: Access
    summary: Entrada del usuario único y verificación de que cada petición viene de él
    behaviour: >
      Delega usuario y contraseña en un servicio de inicio de sesión gestionado; la app nunca
      ve ni guarda la contraseña (Q4). Expone la identidad del usuario autenticado y rechaza
      toda lectura o escritura sin una sesión válida (FR1.2). Al vencer la sesión de usuario
      pide entrar de nuevo sin descartar nada que el navegador tenga pendiente de guardar (FR1.3).
    responsibilities:
      - Iniciar y cerrar la sesión de usuario
      - Verificar la identidad en cada petición de las demás piezas
    depends_on: []
    dependents:
      - component: Goals
        interaction: verificar que quien pide leer o cambiar metas es el usuario
      - component: StudySession
        interaction: verificar que quien pide leer o guardar sesiones es el usuario
      - component: Progress
        interaction: verificar que quien pide el avance es el usuario
      - component: AppShell
        interaction: mostrar la pantalla de entrada y obtener la sesión de usuario
    external_dependencies:
      - name: Servicio de inicio de sesión gestionado (cuenta de AWS)
        kind: third-party-api
        purpose: guardar las credenciales y emitir la sesión de usuario
    entities:
      - name: UserAccount
        identifier: userId
        attributes: [userId, username]

  - name: Goals
    summary: Meta macro activa, sus hitos y fuentes, la lista de espera y las metas terminadas
    behaviour: >
      Solo una meta macro activa a la vez (FR2.2). Una meta necesita nombre, definición de
      terminado, fecha límite y al menos un hito para poder iniciar sesiones (FR2.1, AC2.2.2).
      El avance es hitos completados / hitos totales (FR2.5). Activar un interés o crear una meta
      con otra activa mueve la actual a la lista de espera conservando hitos, fuentes y avance
      (FR3.2, AC2.5.3). Una meta con todos sus hitos completados puede marcarse como terminada
      (AC2.3.1). La fecha vencida se informa pero no bloquea (AC2.3.3).
    responsibilities:
      - Crear, editar, activar, poner en espera y terminar metas macro
      - Gestionar hitos (marcar y desmarcar), fuentes e intereses en espera
      - Calcular el avance de la meta
    depends_on:
      - component: Access
        interaction: verificar la identidad antes de leer o escribir
        style: sync
    dependents:
      - component: StudySession
        interaction: leer la meta activa y sus fuentes, y marcar hitos completados al cerrar
      - component: AppShell
        interaction: mostrar y editar metas, avance, fuentes y lista de espera
    external_dependencies:
      - name: Base de datos en la cuenta de AWS
        kind: database
        purpose: guardar metas, hitos, fuentes e intereses (NFR2)
    entities:
      - name: MacroGoal
        identifier: goalId
        attributes: [goalId, name, doneDefinition, deadline, status, finishedAt]
      - name: Milestone
        identifier: milestoneId
        attributes: [milestoneId, goalId, title, completed, completedAt]
        references:
          - entity: MacroGoal
            owned_by: Goals
            relationship: cada hito pertenece a una meta macro
      - name: Source
        identifier: sourceId
        attributes: [sourceId, goalId, name]
        references:
          - entity: MacroGoal
            owned_by: Goals
            relationship: cada fuente pertenece a una meta macro
      - name: WaitlistInterest
        identifier: interestId
        attributes: [interestId, title, createdAt]

  - name: StudySession
    summary: Una sesión de estudio de principio a fin, con Pomodoro, notas, cierre, descarte y retomar
    behaviour: >
      Solo una sesión activa a la vez (FR7.3). Exige la meta de hoy para empezar (FR5.2). El
      Pomodoro corre en el navegador (Q3): 4 ciclos de 25+5 y un descanso largo de 15, luego
      vuelve al ciclo 1 (FR6.1, FR6.2). El tiempo estudiado suma solo el tiempo de Trabajo sin
      pausa, con un reloj que no depende de la hora del sistema; se guarda acumulado, así el
      tiempo con la app cerrada no cuenta (FR6.4, AC7.1.2). Fase, tiempo acumulado y notas se
      guardan en la cuenta de AWS a más tardar 5 s después de cada cambio, con un búfer local
      mientras no hay conexión (FR7.1). El cierre exige nota válida y respuesta Sí/No, registra
      el día local del cierre y es idempotente (FR8.1, FR8.2, FR8.4, AC6.3.2). Una sesión
      descartada no cuenta y no cambia "dónde me quedé" (FR8.5).
    responsibilities:
      - Iniciar, pausar, reanudar, retomar, cerrar y descartar sesiones
      - Llevar el Pomodoro y el tiempo estudiado
      - Guardar notas automáticamente y entregar la última nota de cierre
    depends_on:
      - component: Access
        interaction: verificar la identidad antes de leer o guardar
        style: sync
      - component: Goals
        interaction: leer la meta activa y sus fuentes, y marcar los hitos completados al cerrar
        style: sync
    dependents:
      - component: Progress
        interaction: leer las sesiones completadas para calcular planta y días estudiados
      - component: AppShell
        interaction: mostrar la sesión activa, el cierre, el aviso de sesión a medias y "dónde me quedé"
    external_dependencies:
      - name: Base de datos en la cuenta de AWS
        kind: database
        purpose: guardar las sesiones y sus notas (NFR2)
      - name: Almacenamiento local del navegador
        kind: other
        purpose: búfer de cambios pendientes mientras no hay conexión (AC4.2.2)
    entities:
      - name: StudySession
        identifier: sessionId
        attributes: [sessionId, goalId, todayGoal, sourceId, status, startedAt, closedAt, closedLocalDay, workSecondsAccumulated, pomodoroPhase, pomodoroCycle, phaseRemainingSeconds, notes, closingNote, goalMet, completedMilestoneIds]
        references:
          - entity: MacroGoal
            owned_by: Goals
            relationship: cada sesión se hace para una meta macro
          - entity: Source
            owned_by: Goals
            relationship: una sesión puede usar una fuente de su meta
          - entity: Milestone
            owned_by: Goals
            relationship: al cerrar, una sesión puede completar hitos de su meta

  - name: Progress
    summary: Estado de la planta y cuadrícula de días estudiados, calculados a partir de las sesiones
    behaviour: >
      No guarda datos propios: todo se calcula a partir de las sesiones completadas (Q2). Un día
      estudiado es un día local con al menos una sesión completada (FR9.4). La planta tiene 5
      niveles, empieza en nivel 1 viva, sube un nivel por sesión completada con la meta cumplida
      hasta el 5, se marchita si pasa un día local completo sin sesión completada y revive con la
      siguiente sesión sin perder niveles (FR9.1-FR9.3, AC6.2.1-AC6.2.5). Antes de la primera
      sesión nunca está marchita. Las fechas se calculan por día de calendario para que el horario
      de verano no duplique ni salte días (AC6.3.5).
    responsibilities:
      - Calcular el nivel y el estado de la planta
      - Calcular los días estudiados de las últimas 3 semanas
    depends_on:
      - component: Access
        interaction: verificar la identidad antes de calcular
        style: sync
      - component: StudySession
        interaction: leer las sesiones completadas con su día local y si cumplieron la meta
        style: sync
    dependents:
      - component: AppShell
        interaction: mostrar la planta en Inicio y Resultado, y la cuadrícula en Resultado
    external_dependencies: []
    entities: []

  - name: AppShell
    summary: La interfaz web que compone las pantallas P0 a P5 y navega entre ellas
    behaviour: >
      Muestra las pantallas de los bocetos refinados en tema oscuro, con foco inicial, estados de
      carga, vacío y error, y confirmaciones (NFR4, NFR8). No guarda reglas de negocio propias:
      toda decisión la toma la pieza dueña del dato. Decide la pantalla inicial: entrada, aviso
      de sesión a medias o Inicio.
    responsibilities:
      - Componer y navegar las pantallas
      - Mostrar estados, errores y confirmaciones
    depends_on:
      - component: Access
        interaction: entrada y sesión de usuario
        style: sync
      - component: Goals
        interaction: metas, hitos, fuentes, lista de espera y avance
        style: sync
      - component: StudySession
        interaction: sesión activa, cierre, descarte, retomar y última nota
        style: sync
      - component: Progress
        interaction: planta y días estudiados
        style: sync
    dependents: []
    external_dependencies: []
    entities: []
```

## Diagrama de componentes

```mermaid
graph TD
    AppShell -->|entrada y sesion| Access
    AppShell -->|metas y avance| Goals
    AppShell -->|sesion de estudio| StudySession
    AppShell -->|planta y dias| Progress
    Goals -->|verifica identidad| Access
    StudySession -->|verifica identidad| Access
    StudySession -->|meta activa e hitos| Goals
    Progress -->|verifica identidad| Access
    Progress -->|sesiones completadas| StudySession
```

<!-- Text fallback: AppShell usa Access, Goals, StudySession y Progress. Goals usa Access. StudySession usa Access y Goals. Progress usa Access y StudySession. Access no depende de nadie. No hay ciclos. -->

## Resumen de componentes

| Component | Purpose | Depends On | Dependents | Entities Owned |
|---|---|---|---|---|
| Access | Entrada y verificación de identidad | — | Goals, StudySession, Progress, AppShell | UserAccount |
| Goals | Metas, hitos, fuentes, lista de espera y avance | Access | StudySession, AppShell | MacroGoal, Milestone, Source, WaitlistInterest |
| StudySession | Sesión de estudio: Pomodoro, notas, cierre, descarte y retomar | Access, Goals | Progress, AppShell | StudySession |
| Progress | Planta y días estudiados, calculados | Access, StudySession | AppShell | — |
| AppShell | Interfaz: pantallas P0-P5 | Access, Goals, StudySession, Progress | — | — |

## Propiedad de entidades

| Entity | Owning Component | Identifier | Attributes | References |
|---|---|---|---|---|
| UserAccount | Access | userId | userId, username | — |
| MacroGoal | Goals | goalId | goalId, name, doneDefinition, deadline, status, finishedAt | — |
| Milestone | Goals | milestoneId | milestoneId, goalId, title, completed, completedAt | MacroGoal |
| Source | Goals | sourceId | sourceId, goalId, name | MacroGoal |
| WaitlistInterest | Goals | interestId | interestId, title, createdAt | — |
| StudySession | StudySession | sessionId | sessionId, goalId, todayGoal, sourceId, status, startedAt, closedAt, closedLocalDay, workSecondsAccumulated, pomodoroPhase, pomodoroCycle, phaseRemainingSeconds, notes, closingNote, goalMet, completedMilestoneIds | MacroGoal, Source, Milestone |

## Dependencias externas

| Component | Dependency | Kind | Purpose |
|---|---|---|---|
| Access | Servicio de inicio de sesión gestionado (cuenta de AWS) | third-party-api | Credenciales y sesión de usuario |
| Goals | Base de datos en la cuenta de AWS | database | Metas, hitos, fuentes e intereses |
| StudySession | Base de datos en la cuenta de AWS | database | Sesiones y notas |
| StudySession | Almacenamiento local del navegador | other | Búfer sin conexión |

## Razones de cada pieza

| Component | Por qué es una pieza aparte |
|---|---|
| Access | Su preocupación es la seguridad, distinta del resto; cambia por motivos distintos (proveedor de inicio de sesión) |
| Goals | Es dueña de los datos de metas, con un ciclo de vida propio (activa, en espera, terminada) que cambia con poca frecuencia |
| StudySession | Tiene el ciclo de vida más rico (activa, completada, descartada) y la mayor frecuencia de escritura (autoguardado) |
| Progress | Su lógica de cálculo (niveles, marchitar, días) cambia por motivos de motivación, no de datos; al no guardar nada, se puede ajustar sin migrar datos |
| AppShell | La presentación cambia por motivos de diseño, independientes de las reglas de negocio |

**Alternativas rechazadas:** tres piezas (planta y días dentro de StudySession) y dos piezas (Acceso y todo lo demás). Se eligieron cuatro (Q1). Ver ADR-001 en `decisions.md`.
