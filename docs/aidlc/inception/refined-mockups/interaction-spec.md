# Especificación de interacción: My Learning Coach (MVP)

Componentes de `design-system-mapping.md` aplicados a las pantallas de `mockups.md`, a partir de `wireframes.md`, `user-flow.md`, `stories.md` y `requirements.md`. El formato sigue la plantilla de componentes del equipo de diseño. Solo es escritorio (≥1024 px, Q4), así que la tabla responsiva tiene una sola fila útil.

## Reglas generales

- **Foco inicial por pantalla:**
  - P0: el campo Usuario.
  - P1: "Retomar" si hay una sesión a medias; si no, "Meta de hoy".
  - P2: el nombre de la meta.
  - P3: Notas.
  - P4: la nota de cierre.
  - P5: "Volver al inicio".
- **Confirmaciones (Q5):** usan el cuadro de confirmación. Nunca hay un cuadro dentro de otro.
- **Mensajes de estado:** los cambios se anuncian en una región `aria-live="polite"`.
- **Movimiento:** las transiciones duran menos de 300 ms y se desactivan con `prefers-reduced-motion`.

---

## Reloj Pomodoro

| Field | Value |
|---|---|
| Component | Reloj Pomodoro |
| Description | Cuenta las fases de trabajo y descanso y las encadena solas |
| Category | display |

### States

| State | Description | Trigger |
|---|---|---|
| default (Trabajo) | "Trabajo, ciclo N de 4" y cuenta regresiva desde 25:00 | Iniciar sesión, o fin de un descanso |
| Descanso | "Descanso" y cuenta desde 5:00 | Fin de un Trabajo de los ciclos 1 a 3 |
| Descanso largo | "Descanso largo" y cuenta desde 15:00 | Fin del descanso del ciclo 4 |
| En pausa | "En pausa" y el tiempo congelado | Pausar |
| disabled | No aplica | — |

### Props / Inputs

| Prop | Type | Required | Default | Description |
|---|---|---|---|---|
| phase | string | yes | Trabajo | Trabajo, Descanso, Descanso largo |
| cycle | number | yes | 1 | 1 a 4 |
| remaining | number | yes | 1500 | Segundos restantes de la fase |
| paused | boolean | yes | false | Si está en pausa |

**Reglas:** al terminar el Descanso largo vuelve a "Trabajo, ciclo 1 de 4" (FR6.2). El tiempo estudiado suma solo los segundos de Trabajo sin pausa (Q2). El tiempo restante se calcula a partir de marcas de tiempo guardadas y no de un contador que pueda desfasarse: así no salta si cambia la hora del sistema (AC4.3.2) y no cuenta el tiempo con la app cerrada (AC7.1.2).

### Responsive Behaviour

| Breakpoint | Behaviour |
|---|---|
| desktop (>1024px) | Bloque centrado; cifras de 48 px |

### Accessibility

| Requirement | Implementation |
|---|---|
| ARIA role | `timer` para el tiempo; el texto de fase en una región `aria-live="polite"` |
| Keyboard interaction | Tab hasta Pausar/Reanudar; Enter o Espacio lo activa |
| Label / aria-label | "Tiempo restante de la fase" |
| Contrast ratio | WCAG AA (texto ~15:1) |
| Screen reader | Anuncia el cambio de fase ("Descanso, 5 minutos"), nunca cada segundo |
| Focus management | Pausar/Reanudar conserva el foco al cambiar de etiqueta |

---

## Indicador de guardado

| Field | Value |
|---|---|
| Component | Indicador de guardado |
| Description | Dice si las notas están guardadas |
| Category | feedback |

### States

| State | Description | Trigger |
|---|---|---|
| default (Guardado) | "Guardado", ícono check, color `success` | Guardado correcto |
| loading | "Guardando..." | Cambio en las notas, a más tardar 5 s después |
| Sin conexión | "Sin conexión, se guardará al volver", color `warning` | El navegador pierde conexión |
| error | "No se pudo guardar" con [Reintentar], color `error` | Error del servidor; además queda registrado (NFR8) |

### Props / Inputs

| Prop | Type | Required | Default | Description |
|---|---|---|---|---|
| status | string | yes | Guardado | Guardado, Guardando, SinConexion, Error |

### Responsive Behaviour

| Breakpoint | Behaviour |
|---|---|
| desktop (>1024px) | Arriba a la derecha del área de notas |

### Accessibility

| Requirement | Implementation |
|---|---|
| ARIA role | `status` |
| Keyboard interaction | Reintentar se alcanza con Tab |
| Label / aria-label | El texto visible |
| Contrast ratio | WCAG AA; el estado también se lee en texto, no solo por color |
| Screen reader | Anuncia los cambios a "Sin conexión" y a "No se pudo guardar", no cada "Guardado" |
| Focus management | No mueve el foco |

---

## Ilustración de planta

| Field | Value |
|---|---|
| Component | Ilustración de planta |
| Description | Muestra el nivel (1 a 5) y si la planta está viva o marchita |
| Category | display |

### States

| State | Description | Trigger |
|---|---|---|
| default (viva) | Ilustración del nivel con "<Nombre del nivel>, nivel N de 5. Viva." | Hubo una sesión completada ayer o hoy, o aún no hay sesiones |
| Marchita | Ilustración marchita del mismo nivel con "Se marchitó: una sesión hoy la revive" | Pasó un día completo sin sesión completada (FR9.2) |
| Revivida | "Revivió. Nivel N de 5" | Primera sesión completada tras estar marchita |
| empty | Nivel 1, Semilla, viva | Antes de la primera sesión: nunca aparece marchita |

### Props / Inputs

| Prop | Type | Required | Default | Description |
|---|---|---|---|---|
| level | number | yes | 1 | 1 Semilla, 2 Brote, 3 Planta pequeña, 4 Planta, 5 Planta en flor |
| state | string | yes | viva | viva, marchita, revivida |

### Responsive Behaviour

| Breakpoint | Behaviour |
|---|---|
| desktop (>1024px) | 96 px en Inicio, 160 px en Resultado |

### Accessibility

| Requirement | Implementation |
|---|---|
| ARIA role | `img` |
| Keyboard interaction | No es interactiva |
| Label / aria-label | El mismo texto del estado, por ejemplo "Planta pequeña, nivel 3 de 5, marchita" |
| Contrast ratio | Ilustración ≥3:1 frente al fondo; el estado siempre va en texto |
| Screen reader | Lee el texto del estado |
| Focus management | No recibe foco |

---

## Cuadrícula de días

| Field | Value |
|---|---|
| Component | Cuadrícula de días |
| Description | Los últimos 21 días, marcados si hubo al menos una sesión completada |
| Category | display |

### States

| State | Description | Trigger |
|---|---|---|
| default | 3 filas de 7 días; el estudiado lleva una marca rellena con check, el no estudiado un punto vacío | Datos cargados |
| empty | Todos los días con punto vacío y el texto "Aún no hay días estudiados" | Sin sesiones |
| loading | Celdas en gris | Cargando |

**Regla:** un día cuenta como estudiado según la hora local de la computadora al cerrar la sesión (AC6.3.2). Las fechas se calculan por día de calendario, no sumando 24 horas, para que el horario de verano no duplique ni salte días (AC6.3.5).

### Props / Inputs

| Prop | Type | Required | Default | Description |
|---|---|---|---|---|
| days | list | yes | — | 21 elementos con fecha y si fue estudiado |

### Responsive Behaviour

| Breakpoint | Behaviour |
|---|---|
| desktop (>1024px) | Celdas de 28 px con 4 px de separación |

### Accessibility

| Requirement | Implementation |
|---|---|
| ARIA role | `table` con encabezados de día de la semana |
| Keyboard interaction | Se recorre con el lector de pantalla; no es interactiva |
| Label / aria-label | Cada celda: "<fecha>, estudiado" o "<fecha>, sin estudiar" |
| Contrast ratio | Marca ≥3:1 frente al fondo; forma distinta (check o punto) además del color |
| Screen reader | Lee la tabla por filas |
| Focus management | No recibe foco |

---

## Cuadro de confirmación

| Field | Value |
|---|---|
| Component | Cuadro de confirmación |
| Description | Pide confirmar una acción delicada y dice qué va a pasar (Q5) |
| Category | feedback |

### States

| State | Description | Trigger |
|---|---|---|
| default | Título, texto de consecuencia, [Cancelar] y [Confirmar] | Descartar sesión, activar otra meta |
| focus | El foco empieza en Cancelar | Al abrirse |

### Props / Inputs

| Prop | Type | Required | Default | Description |
|---|---|---|---|---|
| title | string | yes | — | Por ejemplo "¿Descartar esta sesión?" |
| message | string | yes | — | Qué va a pasar |
| confirmLabel | string | yes | Confirmar | Texto del botón |

### Responsive Behaviour

| Breakpoint | Behaviour |
|---|---|
| desktop (>1024px) | Centrado, 480 px de ancho |

### Accessibility

| Requirement | Implementation |
|---|---|
| ARIA role | `alertdialog` |
| Keyboard interaction | El foco queda dentro; Escape cancela; Enter activa el botón con foco |
| Label / aria-label | `aria-labelledby` al título, `aria-describedby` al mensaje |
| Contrast ratio | WCAG AA |
| Screen reader | Lee el título y el mensaje al abrirse |
| Focus management | Al cerrar, el foco vuelve al botón que lo abrió |

---

## Botón principal

| Field | Value |
|---|---|
| Component | Botón principal |
| Description | La acción principal de cada pantalla (Entrar, Iniciar, Completar sesión) |
| Category | input |

### States

| State | Description | Trigger |
|---|---|---|
| default | Fondo `primary`, texto `on-primary` | — |
| hover | Fondo un 10 % más claro | Ratón encima |
| focus | Contorno de 2 px `focus-ring` | Tab |
| disabled | Opacidad baja y un texto debajo que explica por qué | Faltan datos obligatorios |
| loading | Texto "Guardando..." o "Entrando..."; no acepta otro clic | Envío en curso |

### Props / Inputs

| Prop | Type | Required | Default | Description |
|---|---|---|---|---|
| label | string | yes | — | Texto |
| disabledReason | string | no | — | Explicación visible cuando está desactivado |

### Responsive Behaviour

| Breakpoint | Behaviour |
|---|---|
| desktop (>1024px) | Al menos 44 px de alto |

### Accessibility

| Requirement | Implementation |
|---|---|
| ARIA role | `button` nativo |
| Keyboard interaction | Enter o Espacio |
| Label / aria-label | El texto visible; `aria-describedby` apunta al motivo cuando está desactivado |
| Contrast ratio | ~5,3:1 texto sobre fondo |
| Screen reader | Anuncia el motivo cuando está desactivado |
| Focus management | Conserva el foco al pasar a "Guardando..." |
