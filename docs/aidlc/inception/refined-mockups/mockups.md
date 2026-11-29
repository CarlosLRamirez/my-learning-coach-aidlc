# Bocetos refinados: My Learning Coach (MVP)

Evolucionan las 5 pantallas de `wireframes.md` y los flujos de `user-flow.md`. Cada pantalla indica las historias de `stories.md` que cubre y los requisitos de `requirements.md` que cumple. El tema es oscuro y usa los tokens de `design-system-mapping.md`. La pantalla de entrada es nueva: la pide FR1.1. El modo de trabajo sigue `team-practices.md`: el asistente construye y el autor revisa cada entrega.

## Pantallas y cobertura de historias

| Pantalla | Historias |
|---|---|
| P0 Entrada | US1.1, US1.2 |
| P1 Inicio | US2.1 (vacío), US2.3, US3.1, US3.2, US3.3, US7.1 |
| P2 Metas | US2.1, US2.2, US2.3, US2.4, US2.5, US2.6 |
| P3 Sesión activa | US4.1, US4.2, US4.3, US5.2 |
| P4 Cierre | US5.1, US7.1 (Cerrarla ahora) |
| P5 Resultado | US2.3, US6.1, US6.2, US6.3 |

## P0. Entrada

```
+--------------------------------------------------------+
|                  My Learning Coach                     |
|                                                        |
|  Usuario     [________________________________]        |
|  Contrasena  [________________________________]        |
|                                                        |
|              [ Entrar ]                                |
|                                                        |
|  (error) Usuario o contrasena incorrectos              |
+--------------------------------------------------------+
```

<!-- Text fallback: pantalla de entrada con título, campos Usuario y Contraseña, botón Entrar y, si falla, el mensaje "Usuario o contraseña incorrectos". -->

- **Estados:** normal; enviando (el botón dice "Entrando..." y queda desactivado); error con el mensaje de AC1.1.3; sesión vencida ("Tu sesión terminó. Entra de nuevo; lo que escribiste sigue guardado.", AC1.2.1).

## P1. Inicio

```
+--------------------------------------------------------+
| My Learning Coach                             [Metas]  |
+--------------------------------------------------------+
| ! Tienes una sesion a medias                           |
|   [Retomar]   [Cerrarla ahora]                         |
+--------------------------------------------------------+
| META MACRO  Certificacion <nombre>                     |
| Fecha limite: <fecha>        [#####-----] 50 % (2/4)   |
+--------------------------------------------------------+
| (planta nivel 2: Brote)   Brote, nivel 2 de 5. Viva.   |
+--------------------------------------------------------+
| Donde me quede                                         |
| "<nota de cierre anterior>"                            |
+--------------------------------------------------------+
| Meta de hoy  [________________________________]        |
| Fuente       [ <fuente>                     v ]        |
|                                                        |
|            [ Iniciar sesion de estudio ]               |
+--------------------------------------------------------+
```

<!-- Text fallback: Inicio con cabecera y botón Metas; aviso opcional de sesión a medias con Retomar y Cerrarla ahora; tarjeta de meta macro con fecha límite y avance "50 % (2/4)"; planta con su nivel y estado en texto; "dónde me quedé" con la nota anterior; campo Meta de hoy, desplegable Fuente y botón Iniciar sesión de estudio. -->

**Variantes y estados**

| Situación | Qué se ve | Historia |
|---|---|---|
| Sin meta macro | Tarjeta: "Aún no tienes una meta macro. Crea la primera para empezar." con [Crear meta macro] en lugar del resto | AC2.1.1 |
| Sin sesiones | "Todavía no hay sesiones. Tu primera nota de cierre aparecerá aquí." La planta aparece en nivel 1 (Semilla), viva | AC3.1.2, R-02 de la revisión de historias |
| Planta marchita | Ilustración marchita con el texto "Se marchitó: una sesión hoy la revive" (aviso) | AC3.3.2 |
| Planta revivida | "Revivió. Nivel 3 de 5" durante el día en que revivió | FR5.4 |
| Fecha vencida | Junto a la fecha: "Fecha límite vencida hace N días" (aviso) y un enlace a [Editar fecha] | AC2.3.3 |
| Meta terminada | "Terminaste <meta>. Activa otra de tu lista de espera o crea una nueva." con [Ir a Metas] | AC2.3.2 |
| Sin fuentes | El desplegable dice "Sin fuentes" | AC2.6.3 |
| Meta de hoy vacía | El botón está desactivado y debajo dice "Escribe la meta de hoy para empezar" | AC3.2.1 |
| Cargando | Esqueletos grises en las tarjetas; nunca en blanco | NFR5 |
| Error de carga | "No pude cargar tus datos." con [Reintentar] | AC3.1.4 |

## P2. Metas

```
+--------------------------------------------------------+
| < Volver al inicio                       Metas         |
+--------------------------------------------------------+
| META MACRO ACTIVA                                      |
| Nombre       [________________________________]        |
| Terminado =  [________________________________]        |
| Fecha limite [ dd/mm/aaaa ]                            |
| Hitos        [x] Lab de Services                       |
|              [ ] Lab de Ingress                        |
|              [ + Agregar hito ]                        |
|              [ Guardar ]   [ Marcar como terminada ]   |
+--------------------------------------------------------+
| FUENTES      Curso <nombre>  [Quitar]                  |
|              [ + Agregar fuente ]                      |
+--------------------------------------------------------+
| LISTA DE ESPERA   <interes>  [Activar] [Quitar]        |
|                   [ + Agregar interes ]                |
+--------------------------------------------------------+
| METAS TERMINADAS  <meta>  <fecha en que se termino>    |
+--------------------------------------------------------+
```

<!-- Text fallback: Metas con volver al inicio; sección Meta macro activa con nombre, definición de terminado, fecha límite, hitos con casillas, agregar hito, Guardar y Marcar como terminada; sección Fuentes; sección Lista de espera con Activar y Quitar; sección Metas terminadas. -->

- **Hitos:** se marcan o desmarcan aquí y también en el Cierre. Si en Metas se completa el último hito, aparece el botón "Marcar como terminada" (AC2.3.1, AC2.2.3).
- **Activar un interés:** abre el cuadro de confirmación de AC2.5.1. Si el interés no tiene fecha ni hitos, la meta queda activa pero el Inicio pide completarlos ("Completa la fecha y al menos un hito para empezar") antes de dejar iniciar una sesión.
- **Validación:** el aviso aparece junto a cada campo y no se borra lo escrito (AC2.1.3). No se puede quitar el último hito (AC2.2.2).
- **Lista de espera vacía:** "No tienes intereses en espera." (AC2.4.1).

## P3. Sesión activa

```
+--------------------------------------------------------+
| Meta de hoy: <texto>                 [Descartar]       |
+--------------------------------------------------------+
|                 TRABAJO  -  ciclo 2 de 4               |
|                        18:42                           |
|               [ Pausar ]                               |
+--------------------------------------------------------+
| Fuente: <fuente o "Sin fuente">                        |
+--------------------------------------------------------+
| Notas                                       Guardado   |
| [                                                    ] |
| [                                                    ] |
+--------------------------------------------------------+
| Tiempo estudiado: 43 min        [ Terminar sesion ]    |
+--------------------------------------------------------+
```

<!-- Text fallback: Sesión activa con la meta de hoy y Descartar; reloj con fase "Trabajo, ciclo 2 de 4" y tiempo restante, botón Pausar; fuente; área de notas con indicador "Guardado"; tiempo estudiado y botón Terminar sesión. -->

- **Fases:** Trabajo 25:00, Descanso 5:00 y, tras el ciclo 4, Descanso largo 15:00. Luego vuelve al ciclo 1 (AC4.1.1 a AC4.1.3). En pausa, el reloj muestra "En pausa" y el botón cambia a [Reanudar] (AC4.1.4).
- **Tiempo estudiado:** solo suma el tiempo de Trabajo; los descansos y las pausas no cuentan (Q2). Con 2 ciclos completos marca 50 min.
- **Indicador de guardado:** Guardando..., Guardado, "Sin conexión, se guardará al volver" (aviso) o "No se pudo guardar" con [Reintentar] (error) (AC4.2.1 a AC4.2.3).
- **Descartar:** abre el cuadro "¿Descartar esta sesión? No contará como día estudiado y se borrarán sus notas." con Confirmar y Cancelar (AC5.2.1, Q5).

## P4. Cierre

```
+--------------------------------------------------------+
| Cierre de sesion                                       |
| Meta de hoy: <texto>              Tiempo: 50 min       |
+--------------------------------------------------------+
| Nota de cierre (obligatoria, minimo una linea)         |
| [____________________________________________]         |
|                                                        |
| Cumpliste la meta de hoy?   ( ) Si   ( ) No            |
|                                                        |
| Hitos completados hoy (opcional)                       |
|   [ ] Lab de Ingress                                   |
|                                                        |
|                 [ Completar sesion ]                   |
+--------------------------------------------------------+
```

<!-- Text fallback: Cierre con meta de hoy y tiempo; campo Nota de cierre obligatorio; pregunta Sí/No; lista opcional de hitos por marcar; botón Completar sesión. -->

- "Completar sesión" queda desactivado hasta que haya una nota válida y una respuesta Sí/No. Debajo del botón se explica por qué (AC5.1.2).
- Al pulsarlo, el botón dice "Guardando..." y no acepta un segundo clic (AC5.1.5).

## P5. Resultado

```
+--------------------------------------------------------+
| Sesion completada                     Tiempo: 50 min   |
+--------------------------------------------------------+
| Meta macro: [######----] 60 % (3/5)   +1 hito hoy      |
+--------------------------------------------------------+
| (planta nivel 3)   Crecio. Planta pequena, nivel 3/5.  |
+--------------------------------------------------------+
| Dias estudiados - ultimas 3 semanas                    |
|  L  M  X  J  V  S  D                                   |
|  x  .  x  x  .  .  x                                   |
|  x  x  .  x  x  .  .                                   |
|  x  .  x  x  .  .  x                                   |
+--------------------------------------------------------+
|                 [ Volver al inicio ]                   |
+--------------------------------------------------------+
```

<!-- Text fallback: Resultado con tiempo de la sesión, avance de la meta macro y hitos de hoy, planta con su nivel y si creció, cuadrícula de 3 semanas con días estudiados marcados con x y no estudiados con punto, y botón Volver al inicio. -->

- **Mensajes de la planta:** "Creció", "Hoy no creció; mañana es otra sesión", "Revivió" o "Revivió y creció" (AC6.2.1 a AC6.2.4).
- **Último hito completado:** aparece el aviso "Completaste todos los hitos. ¿Marcar <meta> como terminada?" con [Marcar como terminada] (AC2.3.1).
- **Cuadrícula:** el día estudiado lleva una marca rellena con check y el no estudiado, un punto vacío. Cada celda dice su fecha y estado al lector de pantalla (AC6.3.4).
