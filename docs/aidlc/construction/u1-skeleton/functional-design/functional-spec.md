# Especificación funcional: U1 esqueleto (`u1-skeleton`)

U1 implementa estas historias de `stories.md`, según `unit-of-work-story-map.md`:

- US1.1;
- US2.1;
- la parte de U1 de US3.1, US3.2 y US5.1.

Se basa en `unit-of-work.md`, `requirements.md`, `components.md` y los contratos C1-C3 y C6 de `contract-summary.md`. Las entidades están en `entities.md` y las reglas en `rules.md`.

## Flujos

### W1. Entrar (US1.1)

1. El autor abre la app sin sesión → se muestra P0 Entrada (BR1.1).
2. Escribe usuario y contraseña y pulsa Entrar → el botón dice "Entrando..." y la entrada la valida el servicio de inicio de sesión (C1).
3. Si es correcta → se abre P1 Inicio (BR1.2).
4. Si es incorrecta → aparece "Usuario o contraseña incorrectos" y sigue en P0 (BR1.3).

### W2. Primera vez: crear la meta macro (US2.1)

1. P1 consulta la meta activa. Si no hay → muestra la invitación "Crear meta macro" (BR2.2).
2. El autor pulsa "Crear meta macro" → se abre P2 en su versión mínima: nombre, definición de terminado, fecha límite y lista de hitos con "+ Agregar hito".
3. Pulsa Guardar:
   - Si la meta está completa → `POST /api/goals`, la meta queda activa y vuelve a P1.
   - Si falta algo → se marca cada campo que falta junto al campo, sin borrar lo escrito (BR2.1).
   - Si ya hay una meta activa → 409 con el mensaje "Ya tienes una meta activa" (BR2.4).

### W3. Ver el Inicio (US3.1)

1. P1 pide en paralelo la meta activa (C2) y la última nota de cierre (C3).
2. Muestra:
   - el nombre de la meta, su fecha límite y el avance "0 de N hitos, 0 %" (BR2.3);
   - "dónde me quedé" (BR4.1);
   - el campo "Meta de hoy".
3. Mientras carga muestra esqueletos de tarjeta. Si falla → "No pude cargar tus datos." con Reintentar (BR4.2). Todo esto en 3 s o menos (BR4.3).

### W4. Iniciar una sesión (US3.2)

1. El botón "Iniciar sesión de estudio" está desactivado mientras "Meta de hoy" esté vacía o solo tenga espacios. Lo dice en texto (BR3.1).
2. El autor escribe la meta de hoy y pulsa el botón → `POST /api/sessions`. En U1 la fuente es siempre "Sin fuente"; el desplegable lo agrega U2 en el espacio `sourcePicker` (BR3.2).
3. Si ya hay una sesión activa → 409, y se abre esa sesión (BR3.3).
4. Se abre P3 en su versión mínima: la meta de hoy, "Sin fuente", el área de notas y "Terminar sesión".

### W5. Tomar notas (U1)

1. El autor escribe en el área de notas.
2. Cuando el área pierde el foco → `PATCH /api/sessions/{id}` con las notas (BR3.8).
3. Si falla → se reintenta hasta 3 veces y después aparece "No se pudo guardar" con Reintentar.

### W6. Cerrar la sesión (US5.1)

1. El autor pulsa "Terminar sesión" → se guardan las notas (BR3.8), se calcula el tiempo transcurrido (BR3.4) y se abre P4.
2. P4 muestra la meta de hoy, el tiempo ("50 min"), la nota de cierre y la pregunta Sí/No. El espacio `closeMilestones` queda vacío hasta U2.
3. "Completar sesión" está desactivado hasta que la nota tenga al menos 3 letras o números y haya una respuesta Sí/No. El motivo se muestra en texto (BR3.5, BR3.6).
4. Al pulsarlo → `POST /api/sessions/{id}/close` con closingNote, goalMet y closedLocalDay (BR3.9). El botón dice "Guardando..." y no acepta otro clic. Si la petición se repite, no se duplica nada (BR3.7).
5. Termina en P1 con la nueva nota como "dónde me quedé". La pantalla Resultado llega en U4.

## Máquina de estados: StudySession

| Estado actual | Evento | Condición | Siguiente estado | Acciones |
|---|---|---|---|---|
| (ninguno) | Iniciar | meta de hoy no vacía; no hay otra sesión activa | active | guardar startedAt |
| active | Salir de las notas | — | active | guardar notes |
| active | Completar | nota válida y respuesta Sí/No | completed | guardar closingNote, goalMet, closedAt, closedLocalDay y workSecondsAccumulated |
| completed | Completar (repetido) | — | completed | devolver la misma sesión |
| active | Descartar | — (llega en U3) | discarded | — |

Estado inicial: ninguno. Estados finales: completed y discarded.

## Máquina de estados: MacroGoal (en U1)

| Estado actual | Evento | Condición | Siguiente estado |
|---|---|---|---|
| (ninguno) | Crear | BR2.1 y no hay otra activa | active |

Las transiciones a waiting y finished llegan en U2.

## Diagrama de entidades (derivado de `entities.md`)

```mermaid
erDiagram
    MacroGoal ||--|{ Milestone : "tiene"
    MacroGoal ||--o{ Source : "tiene"
    MacroGoal ||--o{ StudySession : "recibe"
    Source |o--o{ StudySession : "usada en"
```

<!-- Text fallback: una MacroGoal tiene uno o más Milestone y cero o más Source; una MacroGoal recibe cero o más StudySession; una StudySession puede usar una Source. UserAccount no se relaciona con datos porque hay un solo usuario. -->

## Resumen de reglas (derivado de `rules.md`)

- **Acceso:** todo exige una sesión de usuario válida (BR1.1). La entrada correcta lleva al Inicio y la fallida muestra un mensaje genérico (BR1.2, BR1.3).
- **Meta:** debe tener nombre, definición de terminado, fecha y al menos un hito (BR2.1). Sin meta activa, el Inicio invita a crearla (BR2.2). El avance cuenta hitos completados (BR2.3). Solo puede haber una meta activa (BR2.4).
- **Sesión:**
  - No empieza sin la meta de hoy, y la fuente es opcional (BR3.1, BR3.2).
  - Solo puede haber una sesión activa (BR3.3).
  - En U1 el tiempo va de iniciar a terminar (BR3.4).
  - La nota de cierre necesita al menos 3 letras o números y la respuesta Sí/No es obligatoria (BR3.5, BR3.6).
  - Cerrar es idempotente (BR3.7).
  - Las notas se guardan al salir del área y al terminar (BR3.8).
  - El cierre registra el día local (BR3.9).
- **Inicio:** muestra "dónde me quedé" (BR4.1). Los errores se muestran con Reintentar (BR4.2). Carga en 3 s o menos (BR4.3).

## Fuera de U1

| Comportamiento | Unidad |
|---|---|
| Marcar hitos al cerrar (AC5.1.4) y desplegable de fuentes | U2 |
| Pomodoro, autoguardado cada 5 s, descartar y retomar | U3 |
| Planta, cuadrícula de días y pantalla Resultado | U4 |
