# Bocetos iniciales: My Learning Coach (MVP)

Bocetos de baja fidelidad, descritos por zonas de pantalla. Parten de las 4 pantallas del prototipo v3 del Discovery (Q1) y agregan las que pide el alcance de `scope-document.md`. Cada pantalla cubre una o más proto-unidades de `intent-backlog.md`. El objetivo de producto sale de `intent-statement.md`: al abrir la herramienta, saber dónde te quedaste, qué toca hoy y cómo la sesión acerca la meta grande.

- **Dispositivo:** navegador de escritorio en una sola computadora (restricción C-T2 de la viabilidad).
- **Accesibilidad (Q5):** WCAG 2.1 AA básico. Todo se usa con teclado, el contraste es suficiente y ningún estado se comunica solo con color.
- **Sin notificaciones** (`scope-document.md`, fuera del alcance). El Pomodoro avisa solo dentro de la pantalla.

## Mapa de pantallas

| # | Pantalla | Proto-unidades | Llega desde |
|---|---|---|---|
| P1 | Inicio | IB-1, IB-2, IB-3, IB-5, IB-6 | Abrir la app; Resultado; Metas |
| P2 | Metas | IB-1, IB-7 | Inicio |
| P3 | Sesión activa | IB-2, IB-5, IB-6 | Inicio |
| P4 | Cierre | IB-2 | Sesión activa |
| P5 | Resultado | IB-3, IB-4 | Cierre |

## P1. Inicio

Nueva respecto a v3: el aviso de sesión a medias (Q4), el campo de meta de hoy (Q2) y el acceso a Metas (Q3).

```
+--------------------------------------------------------+
| My Learning Coach                              [Metas] |
+--------------------------------------------------------+
| AVISO: Tienes una sesion a medias                      |
| [Retomar]   [Cerrarla ahora]                           |
+--------------------------------------------------------+
| META MACRO: <nombre>            Fecha limite: <fecha>  |
| Avance: [#####-----]                                   |
+--------------------------------------------------------+
| Donde me quede: "<nota de cierre anterior>"            |
+--------------------------------------------------------+
| Meta de hoy: [__________________________________]      |
| Fuente:      [ <fuente de la meta>             v ]     |
|                                                        |
|            [ Iniciar sesion de estudio ]               |
+--------------------------------------------------------+
```

<!-- Text fallback: Inicio, de arriba abajo: título y botón Metas; aviso opcional de sesión a medias con Retomar y Cerrarla ahora; meta macro con fecha límite y barra de avance; "dónde me quedé" con la nota de cierre anterior; campo de meta de hoy, desplegable de fuente y botón Iniciar sesión de estudio. -->

| Zona | Contenido | Comportamiento |
|---|---|---|
| Cabecera | Título y botón "Metas" | Lleva a P2 (Q3) |
| Aviso de sesión a medias | "Tienes una sesión a medias" con Retomar y Cerrarla ahora | Solo aparece si hay una sesión interrumpida (Q4). Retomar abre P3 donde quedó; Cerrarla ahora abre P4 |
| Meta macro | Nombre, fecha límite visible y barra de avance con su porcentaje en texto | Siempre visible (`scope-document.md`) |
| Dónde me quedé | La nota de cierre de la última sesión | Solo lectura |
| Meta de hoy | Un solo campo de texto (Q2) | Obligatoria: el botón de iniciar queda desactivado hasta escribirla, con el motivo en texto |
| Fuente | Desplegable con las fuentes de la meta macro | Opcional; es lo primero que se pospone si algo se atrasa (Q2 de alcance) |
| Acción principal | "Iniciar sesión de estudio" | Abre P3 y arranca el Pomodoro |

**Estados**

- **Primera vez (vacío):** no hay meta macro. En lugar de la meta, "dónde me quedé" y la meta de hoy, se muestra "Aún no tienes una meta macro. Crea la primera para empezar." con el botón "Crear meta macro" (lleva a P2).
- **Sin sesiones previas:** "Dónde me quedé" dice "Todavía no hay sesiones. Tu primera nota de cierre aparecerá aquí."
- **Error al guardar o leer datos:** mensaje en texto ("No pude cargar tus datos. Reintentar.") con un botón para reintentar.

**Accesibilidad:** h1 "My Learning Coach"; regiones header y main; con sesión a medias, el foco inicial va al botón "Retomar", y si no, al campo "Meta de hoy".

## P2. Metas

Pantalla nueva (Q3).

| Zona | Contenido | Comportamiento |
|---|---|---|
| Meta macro activa | Nombre, definición de terminado, fecha límite | Editable; solo puede haber una activa (`scope-document.md`) |
| Fuentes | Lista de fuentes de la meta (curso, libro, lab) | Agregar o quitar |
| Lista de espera | Lista simple de otros intereses | Agregar, quitar y "Activar" (IB-7) |
| Volver | "Volver al inicio" | Lleva a P1 |

**Regla visible:** al activar un interés de la lista de espera con una meta activa, se pide confirmar que la meta actual pasa a la lista de espera ("Solo puedes tener una meta macro activa. ¿Mover <actual> a la lista de espera?").

**Estados**

- **Lista de espera vacía:** "No tienes intereses en espera."
- **Validación:** si falta el nombre o la fecha límite, se dice qué campo falta junto al campo, sin borrar lo ya escrito.

**Accesibilidad:** h1 "Metas"; h2 por sección (Meta macro activa, Fuentes, Lista de espera); regiones header y main; el foco inicial va al nombre de la meta macro.

## P3. Sesión activa

Base: pantalla "Sesión activa" de v3.

| Zona | Contenido | Comportamiento |
|---|---|---|
| Meta de hoy | El texto escrito en P1 | Solo lectura |
| Pomodoro | Tiempo restante, fase (Trabajo, Descanso o Descanso largo) y ciclo "2 de 4" | 4 ciclos de 25 + 5 min y luego un descanso largo de 15; cada fase pasa sola a la siguiente (Q3 de alcance). Botones Pausar y Reanudar |
| Fuente actual | La fuente elegida en P1 | Solo lectura |
| Notas de sesión | Área de texto libre | Se guarda sola mientras escribes; un indicador en texto dice "Guardado" o "Guardando..." (IB-5) |
| Tiempo real | Minutos reales de la sesión | Cuenta aparte del Pomodoro |
| Acción | "Terminar sesión" | Lleva a P4 |

**Estados**

- **Cambio de fase:** la fase se anuncia en texto en la pantalla, no solo con color.
- **App cerrada a mitad de sesión:** al volver, P1 muestra el aviso de sesión a medias (Q4).

**Accesibilidad:** h1 con la meta de hoy; regiones header y main; el tiempo restante se anuncia a lectores de pantalla solo al cambiar de fase, no cada segundo; el foco inicial va al área de notas.

## P4. Cierre

Base: pantalla "Cierre" de v3.

| Zona | Contenido | Comportamiento |
|---|---|---|
| Resumen | Meta de hoy y tiempo real | Solo lectura |
| Nota de cierre | Campo de texto "Nota de cierre (obligatoria, mínimo una línea)" | Obligatoria |
| ¿Cumpliste la meta de hoy? | Dos opciones: Sí / No | Obligatoria |
| Acción | "Completar sesión" | Desactivada hasta tener nota y respuesta; el motivo se muestra en texto. Lleva a P5 |

**Estados:** si falta la nota, se dice junto al campo: "Escribe al menos una línea para cerrar la sesión."

**Accesibilidad:** h1 "Cierre de sesión"; regiones header y main; las opciones Sí/No son un grupo de radio con su leyenda; el foco inicial va a la nota de cierre.

## P5. Resultado

Base: pantalla "Resultado" de v3.

| Zona | Contenido | Comportamiento |
|---|---|---|
| Sesión completada | Tiempo real medido | Solo lectura |
| Avance de la meta macro | Barra y porcentaje en texto | Se actualiza con la sesión (IB-3) |
| Planta | Estado de la planta con texto: "Creció", "Se marchitó" o "Revivió" | Crece si cumpliste la meta de sesión; se marchita si faltó un día; una sesión la revive (IB-4) |
| Días estudiados | Cuadrícula de las últimas 3 semanas | Cada día estudiado lleva marca y texto o patrón, no solo color |
| Acción | "Volver al inicio" | Lleva a P1 |

**Estados:** si no cumpliste la meta, la planta no crece y se dice en texto ("Hoy la planta no creció; mañana es otra sesión").

**Accesibilidad:** h1 "Sesión completada"; regiones header y main; la planta tiene una descripción en texto; la cuadrícula se puede leer como lista o tabla; el foco inicial va a "Volver al inicio".

## Assumptions & Open Questions

- Los ejemplos de datos del prototipo v3 (nombres de cursos, cifras) son ficticios y solo ilustran; los bocetos usan marcadores como `<nombre>`. [assumption]
- La cuadrícula de días muestra las últimas 3 semanas, como el prototipo v3. [assumption]
