# Historias de usuario: My Learning Coach (MVP)

Fuentes: `requirements.md` (FR1-FR9, NFR1-NFR9), `team-practices.md` (las pruebas se escriben después del código y se automatizan) y las respuestas Q1-Q4 de `user-stories-questions.md`. La persona es el autor (`personas.md`).

- **Organización:** por el flujo de una sesión (Q2): 1 Entrar, 2 Metas, 3 Preparar, 4 Estudiar, 5 Cerrar, 6 Ver avance, 7 Retomar.
- **Prioridad:** todas las historias son Must have (Q4). La columna "Contingencia" indica el orden en que se posponen si algo se atrasa (`scope-document.md`): 1.º fuentes, 2.º autoguardado, 3.º planta.
- **Criterios marcados "Propuesta":** cierran los puntos abiertos R-01 a R-03 de la revisión de requisitos con un valor concreto. Su origen es esa revisión y se confirman en esta aprobación.

## Resumen

| ID | Historia | Requisitos | Contingencia |
|---|---|---|---|
| US1.1 | Entrar con mi usuario | FR1.1, FR1.2, NFR1 | No se pospone |
| US1.2 | No perder lo escrito si vence la sesión | FR1.3 | No se pospone |
| US2.1 | Crear mi meta macro con hitos | FR2.1, FR5.3 | No se pospone |
| US2.2 | Editar la meta y sus hitos | FR2.3 | No se pospone |
| US2.3 | Terminar una meta o ver que se venció | Propuesta R-03 | No se pospone |
| US2.4 | Guardar intereses en espera | FR3.1 | Con fuentes (1.º) |
| US2.5 | Cambiar de meta macro | FR2.2, FR3.2 | Con fuentes (1.º) |
| US2.6 | Gestionar las fuentes de mi meta | FR4.1 | 1.º |
| US3.1 | Ver dónde me quedé al abrir | FR2.4, FR2.5, FR5.1, NFR5 | No se pospone |
| US3.2 | Escribir la meta de hoy y elegir fuente | FR5.2, FR4.2 | No se pospone |
| US3.3 | Ver el estado de mi planta al abrir | FR5.4 | 3.º |
| US4.1 | Estudiar con el Pomodoro | FR6.1, FR6.2, FR6.3, FR6.5, NFR4 | No se pospone |
| US4.2 | Tomar notas que se guardan solas | FR6.6, FR7.1, NFR2, NFR8 | 2.º (el guardado automático) |
| US4.3 | Saber cuánto estudié de verdad | FR6.4 | No se pospone |
| US5.1 | Cerrar la sesión con mi nota | FR8.1, FR8.2, FR8.3, FR8.4, NFR6 | No se pospone |
| US5.2 | Descartar una sesión iniciada por error | FR8.5 | No se pospone |
| US6.1 | Ver el resultado de la sesión | FR9.5 | No se pospone |
| US6.2 | Ver crecer, marchitar y revivir mi planta | FR9.1, FR9.2, FR9.3 | 3.º |
| US6.3 | Ver mis días estudiados | FR9.4, NFR4 | No se pospone |
| US7.1 | Retomar una sesión a medias | FR7.2, FR7.3, NFR2 | 2.º |

Dependencias: US2.1 va antes que todas las historias de 3 a 6, porque sin meta macro no se inicia una sesión. US5.1 va antes que US6.1 y US6.2, porque necesitan una sesión cerrada. Cada historia se prueba por separado preparando sus datos de partida.

---

## 1. Entrar

### US1.1 Entrar con mi usuario
Como el autor, quiero entrar con mi usuario y contraseña, para que solo yo vea y cambie mis metas y notas.

- **AC1.1.1** Dado que no inicié sesión, cuando abro la app, entonces veo la pantalla de entrada y ningún dato mío.
- **AC1.1.2** Dado que escribo bien usuario y contraseña, cuando pulso Entrar, entonces llego al Inicio.
- **AC1.1.3** Dado que escribo una contraseña incorrecta, cuando pulso Entrar, entonces veo "Usuario o contraseña incorrectos" y sigo en la pantalla de entrada.
- **AC1.1.4** Dado que no tengo sesión válida, cuando se pide leer o guardar cualquier dato, entonces la petición se rechaza sin devolver datos.

INVEST: pequeña y comprobable por sí sola; es la base de las demás.

### US1.2 No perder lo escrito si vence la sesión
Como el autor, quiero que mis notas no se pierdan si mi sesión de usuario vence, para no rehacer trabajo de madrugada.

- **AC1.2.1** Dado que estoy en una sesión de estudio y mi sesión de usuario vence, cuando intento guardar, entonces se me pide entrar de nuevo y lo escrito sigue en pantalla.
- **AC1.2.2** Dado que vuelvo a entrar, cuando llego a la sesión de estudio, entonces mis notas, la meta de hoy y el tiempo siguen como estaban.

---

## 2. Metas

### US2.1 Crear mi meta macro con hitos
Como el autor, quiero crear una meta macro con su definición de terminado, su fecha límite y sus hitos, para tener una sola meta grande clara.

- **AC2.1.1** Dado que no tengo meta macro, cuando abro el Inicio, entonces veo "Aún no tienes una meta macro" con el botón "Crear meta macro".
- **AC2.1.2** Dado que estoy en Metas, cuando guardo una meta con nombre, definición de terminado, fecha límite y al menos un hito, entonces queda como meta activa y vuelvo al Inicio.
- **AC2.1.3** Dado que me falta el nombre, la fecha límite o todos los hitos, cuando intento guardar, entonces veo junto a cada campo qué falta y no se borra nada de lo que escribí.

### US2.2 Editar la meta y sus hitos
Como el autor, quiero editar mi meta activa y sus hitos, para ajustarla a lo que voy aprendiendo.

- **AC2.2.1** Dado que tengo una meta activa, cuando cambio su nombre, definición, fecha o hitos y guardo, entonces el Inicio muestra los cambios.
- **AC2.2.2** Dado que la meta tiene 1 hito, cuando intento quitarlo sin agregar otro, entonces veo "La meta necesita al menos un hito" y no se quita. (Propuesta, R-03)
- **AC2.2.3** Dado que marqué un hito como completado por error, cuando lo desmarco en Metas, entonces el avance baja (de 2 de 4 a 1 de 4: "25 %"). (Propuesta, R-03)

### US2.3 Terminar una meta o ver que se venció
Como el autor, quiero saber cuándo terminé mi meta y cuándo se me pasó la fecha, para cerrar el ciclo y elegir la siguiente.

- **AC2.3.1** Dado que completo el último hito al cerrar una sesión, cuando veo el Resultado, entonces se me propone "Marcar la meta como terminada". (Propuesta, R-03)
- **AC2.3.2** Dado que la marco como terminada, cuando vuelvo al Inicio, entonces la meta pasa a "Metas terminadas" y el Inicio me invita a activar otra de la lista de espera o a crear una nueva. (Propuesta, R-03)
- **AC2.3.3** Dado que la fecha límite ya pasó y la meta no está terminada, cuando abro el Inicio, entonces veo "Fecha límite vencida hace N días" junto a la meta, puedo editar la fecha y nada se bloquea. (Propuesta, R-03)

### US2.4 Guardar intereses en espera
Como el autor, quiero anotar mis otros intereses en una lista de espera, para no perderlos sin distraerme de la meta activa.

- **AC2.4.1** Dado que la lista está vacía, cuando la veo, entonces dice "No tienes intereses en espera."
- **AC2.4.2** Dado que escribo un interés y pulso Agregar, cuando miro la lista, entonces aparece al final.
- **AC2.4.3** Dado que quito un interés, cuando miro la lista, entonces ya no aparece.
- **AC2.4.4** Dado que intento agregar un interés vacío o con solo espacios, cuando pulso Agregar, entonces no se agrega y se explica por qué.

### US2.5 Cambiar de meta macro
Como el autor, quiero activar un interés de la lista de espera como meta, para cambiar de foco sin perder lo avanzado.

- **AC2.5.1** Dado que tengo una meta activa, cuando activo un interés de la lista, entonces se me pide confirmar: "Solo puedes tener una meta macro activa. ¿Mover <actual> a la lista de espera?".
- **AC2.5.2** Dado que confirmo, cuando miro Metas, entonces el interés es la meta activa (y se me piden la fecha límite y al menos un hito si no los tiene) y la meta anterior está en la lista de espera.
- **AC2.5.3** Dado que una meta en espera tenía hitos, fuentes y avance, cuando la reactivo, entonces vuelve con todo eso intacto (por ejemplo, 2 de 5 hitos: "40 %"). (Propuesta, R-03)

### US2.6 Gestionar las fuentes de mi meta
Como el autor, quiero anotar las fuentes de estudio de mi meta (curso, libro, lab), para elegirlas rápido al empezar.

- **AC2.6.1** Dado que estoy en Metas, cuando agrego una fuente con su nombre, entonces aparece en la lista de fuentes y en el desplegable del Inicio.
- **AC2.6.2** Dado que quito una fuente, cuando abro el Inicio, entonces ya no aparece en el desplegable.
- **AC2.6.3** Dado que la meta no tiene fuentes, cuando abro el Inicio, entonces el desplegable dice "Sin fuentes" y puedo iniciar igual.

---

## 3. Preparar

### US3.1 Ver dónde me quedé al abrir
Como el autor, quiero ver al abrir mi meta, su avance y mi última nota de cierre, para retomar en menos de 2 minutos.

- **AC3.1.1** Dado que tengo meta activa y sesiones previas, cuando abro el Inicio, entonces veo el nombre de la meta, su fecha límite, el avance (por ejemplo "25 %", 1 de 4 hitos) y la nota de cierre de la última sesión completada.
- **AC3.1.2** Dado que no hay sesiones completadas, cuando abro el Inicio, entonces veo "Todavía no hay sesiones. Tu primera nota de cierre aparecerá aquí."
- **AC3.1.3** Dado que tengo una conexión doméstica normal, cuando abro el Inicio, entonces la meta y "dónde me quedé" aparecen en 3 segundos o menos.
- **AC3.1.4** Dado que no se pudieron cargar los datos, cuando abro el Inicio, entonces veo "No pude cargar tus datos." con un botón Reintentar.

### US3.2 Escribir la meta de hoy y elegir fuente
Como el autor, quiero escribir una sola meta para la sesión y elegir la fuente, para empezar enfocado.

- **AC3.2.1** Dado que el campo "Meta de hoy" está vacío o solo tiene espacios, cuando miro el botón "Iniciar sesión de estudio", entonces está desactivado y dice por qué.
- **AC3.2.2** Dado que escribo la meta de hoy, cuando pulso "Iniciar sesión de estudio", entonces se abre la sesión activa con esa meta y arranca el Pomodoro.
- **AC3.2.3** Dado que elijo una fuente del desplegable, cuando inicio, entonces la sesión muestra esa fuente; si no elijo ninguna, la sesión muestra "Sin fuente".

### US3.3 Ver el estado de mi planta al abrir
Como el autor, quiero ver mi planta en el Inicio, para notar enseguida si se marchitó y animarme a estudiar hoy.

- **AC3.3.1** Dado que ayer completé una sesión, cuando abro el Inicio hoy, entonces veo la planta viva con su nivel en texto (por ejemplo "Brote, nivel 2 de 5").
- **AC3.3.2** Dado que ayer no completé ninguna sesión, cuando abro el Inicio hoy, entonces veo la planta marchita con el texto "Se marchitó: una sesión hoy la revive".

---

## 4. Estudiar

### US4.1 Estudiar con el Pomodoro
Como el autor, quiero que el Pomodoro me guíe solo entre trabajo y descanso, para no tener que pensar en el tiempo.

- **AC4.1.1** Dado que inicio la sesión, cuando miro el Pomodoro, entonces dice "Trabajo, ciclo 1 de 4" y cuenta 25:00 hacia atrás.
- **AC4.1.2** Dado que terminan los 25 minutos, cuando pasa el tiempo, entonces cambia solo a "Descanso" de 5:00 y el cambio se anuncia en texto.
- **AC4.1.3** Dado que termina el descanso del ciclo 4, cuando pasa el tiempo, entonces empieza "Descanso largo" de 15:00, y al terminar vuelve a "Trabajo, ciclo 1 de 4" hasta que pulse "Terminar sesión".
- **AC4.1.4** Dado que pulso Pausar, cuando pasan 3 minutos y pulso Reanudar, entonces el Pomodoro sigue donde estaba y esos 3 minutos no cuentan como tiempo estudiado.
- **AC4.1.5** Dado que uso solo el teclado, cuando recorro la sesión, entonces puedo pausar, reanudar, escribir notas y terminar sin usar el ratón.

### US4.2 Tomar notas que se guardan solas
Como el autor, quiero escribir notas durante la sesión sin preocuparme por guardarlas, para concentrarme en estudiar.

- **AC4.2.1** Dado que escribo en las notas, cuando pasan 5 segundos, entonces el indicador dice "Guardado".
- **AC4.2.2** Dado que me quedo sin conexión, cuando escribo, entonces el indicador dice "Sin conexión, se guardará al volver", y al volver la conexión lo escrito se guarda sin perder nada.
- **AC4.2.3** Dado que el guardado falla por un error, cuando miro el indicador, entonces dice "No se pudo guardar" con la opción de reintentar, y el error queda registrado.
- **AC4.2.4** Dado que borro los datos del navegador, cuando vuelvo a entrar, entonces mis notas siguen ahí porque se guardan en mi cuenta de AWS.

### US4.3 Saber cuánto estudié de verdad
Como el autor, quiero que se mida el tiempo real de la sesión, para saber cuánto estudié.

- **AC4.3.1** Dado que estudio 50 minutos con una pausa de 10, cuando cierro la sesión, entonces el tiempo real es 50 minutos.
- **AC4.3.2** Dado que cambia la hora de la computadora durante la sesión, cuando cierro, entonces el tiempo real no es negativo ni salta.

---

## 5. Cerrar

### US5.1 Cerrar la sesión con mi nota
Como el autor, quiero cerrar la sesión con una nota corta y decir si cumplí la meta, para saber dónde me quedé la próxima vez.

- **AC5.1.1** Dado que pulso "Terminar sesión", cuando llego al cierre, entonces veo la meta de hoy, el tiempo real, el campo "Nota de cierre" y la pregunta "¿Cumpliste la meta de hoy?" (Sí/No).
- **AC5.1.2** Dado que la nota está vacía, solo tiene espacios o tiene menos de 3 letras o números, cuando intento completar, entonces veo "Escribe al menos una línea para cerrar la sesión." y no se cierra.
- **AC5.1.3** Dado que escribo la nota y respondo Sí o No, cuando pulso "Completar sesión", entonces la sesión se guarda y voy al Resultado; son 3 acciones como máximo.
- **AC5.1.4** Dado que marco 1 hito como completado en el cierre, cuando veo el Resultado, entonces el avance sube (de 1 de 4 a 2 de 4: "50 %").
- **AC5.1.5** Dado que pulso "Completar sesión" dos veces seguidas, cuando miro mis sesiones, entonces hay una sola.

### US5.2 Descartar una sesión iniciada por error
Como el autor, quiero descartar una sesión que inicié sin querer, para que no ensucie mi registro.

- **AC5.2.1** Dado que estoy en una sesión activa, cuando pulso "Descartar sesión", entonces se me pide confirmar.
- **AC5.2.2** Dado que confirmo, cuando vuelvo al Inicio, entonces "dónde me quedé" muestra la nota anterior y el día no cuenta como estudiado.
- **AC5.2.3** Dado que cancelo la confirmación, cuando miro la pantalla, entonces sigo en la sesión sin perder nada.

---

## 6. Ver avance

### US6.1 Ver el resultado de la sesión
Como el autor, quiero ver qué logré al cerrar la sesión, para sentir el avance.

- **AC6.1.1** Dado que completo una sesión de 50 minutos y marco 1 hito, cuando veo el Resultado, entonces dice "50 min", muestra el nuevo avance de la meta, el estado de la planta y la cuadrícula actualizada.
- **AC6.1.2** Dado que estoy en el Resultado, cuando pulso "Volver al inicio", entonces el Inicio muestra mi nota de cierre como "dónde me quedé".

### US6.2 Ver crecer, marchitar y revivir mi planta
Como el autor, quiero una planta que crezca cuando cumplo mi meta y que se marchite si falto, para tener una recompensa visual de mi constancia.

Reglas propuestas (R-01, a confirmar): la planta tiene 5 niveles (1 semilla, 2 brote, 3 planta pequeña, 4 planta, 5 planta en flor) y empieza en nivel 1. Sube un nivel por cada sesión completada con la meta de hoy cumplida, hasta el 5. Una sesión completada sin cumplir la meta no la hace subir, pero sí la mantiene viva. Marchitarse no le quita niveles.

- **AC6.2.1** Dado que la planta está en nivel 2, cuando completo una sesión con la meta cumplida, entonces sube a nivel 3 ("Creció"). (Propuesta, R-01)
- **AC6.2.2** Dado que la planta está en nivel 3, cuando completo una sesión con la meta no cumplida, entonces sigue en nivel 3 y viva ("Hoy no creció; mañana es otra sesión"). (Propuesta, R-01)
- **AC6.2.3** Dado que el lunes completé una sesión y el martes no completé ninguna, cuando abro la app el miércoles, entonces la planta está marchita.
- **AC6.2.4** Dado que la planta está marchita en nivel 3, cuando completo una sesión, cumplida o no, entonces revive en nivel 3 ("Revivió"), y si la meta se cumplió además sube a nivel 4. (Propuesta, R-01)
- **AC6.2.5** Dado que la planta está en nivel 5, cuando completo otra sesión con la meta cumplida, entonces sigue en nivel 5. (Propuesta, R-01)

### US6.3 Ver mis días estudiados
Como el autor, quiero ver en una cuadrícula qué días estudié, para ver mi constancia de las últimas semanas.

- **AC6.3.1** Dado que completé sesiones el lunes y el miércoles de esta semana, cuando veo la cuadrícula, entonces esos dos días están marcados y los demás no.
- **AC6.3.2** Dado que una sesión empieza a las 23:50 y la completo a las 00:10, cuando veo la cuadrícula, entonces cuenta para el día en que la completé, según la hora local de la computadora al cerrarla. (Propuesta, R-02)
- **AC6.3.3** Dado que el lunes completé una sesión con la meta no cumplida, cuando veo la cuadrícula, entonces el lunes cuenta como estudiado.
- **AC6.3.4** Dado que veo la cuadrícula, cuando la recorro con un lector de pantalla, entonces cada día dice su fecha y si fue estudiado; la marca no depende solo del color.
- **AC6.3.5** Dado que la cuadrícula muestra las últimas 3 semanas, cuando cambia el horario de verano, entonces ningún día aparece dos veces ni se salta. (Propuesta, R-02)

---

## 7. Retomar

### US7.1 Retomar una sesión a medias
Como el autor, quiero que la app me ofrezca retomar si la cerré a mitad de sesión, para no perder lo que llevaba.

- **AC7.1.1** Dado que cerré la app a mitad de una sesión, cuando la vuelvo a abrir, entonces el Inicio dice "Tienes una sesión a medias" con Retomar y Cerrarla ahora.
- **AC7.1.2** Dado que pulso Retomar, cuando se abre la sesión, entonces están mi meta de hoy, mis notas y el tiempo estudiado hasta el último guardado; el tiempo con la app cerrada no cuenta.
- **AC7.1.3** Dado que pulso "Cerrarla ahora", cuando se abre el cierre, entonces puedo escribir la nota y completarla como cualquier sesión.
- **AC7.1.4** Dado que la app está abierta en dos pestañas con una sesión en curso, cuando abro la segunda, entonces muestra la misma sesión y no crea otra.

---

## Notas INVEST

- **Independiente:** cada historia se prueba por separado con sus datos de partida (por ejemplo, US6.2 parte de una planta en un nivel dado).
- **Negociable:** los criterios "Propuesta" están abiertos a cambio en esta aprobación.
- **Valiosa:** cada historia nombra el beneficio para el autor.
- **Estimable y pequeña:** 3 a 5 criterios por historia (Q3).
- **Comprobable:** todos los criterios tienen datos concretos para pasar o fallar.
