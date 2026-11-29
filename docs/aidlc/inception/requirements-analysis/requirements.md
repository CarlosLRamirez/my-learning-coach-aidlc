# Requisitos: My Learning Coach (MVP)

**Fuentes:** `intent-statement.md` (problema, usuario, métricas, fecha), `scope-document.md` (9 capacidades dentro del alcance, contingencia, orden), `team-practices.md` (pruebas, despliegue, estilo), los bocetos `wireframes.md` y `user-flow.md`, y las respuestas Q1-Q8 de `requirements-analysis-questions.md`.

## Análisis de la intención

El autor deja proyectos de estudio a medias, y el punto de quiebre es retomar después de 1 o 2 semanas sin tocarlos (`intent-statement.md`). La herramienta tiene que decirle, al abrirla, dónde se quedó, qué le toca hoy y cómo la sesión acerca su meta grande, con una sola meta por sesión y sin notificaciones. El éxito se mide con constancia, no con funciones. Algunas métricas: retomar en menos de 2 minutos, al menos 8 de 10 sesiones con nota de cierre en las primeras 2 semanas y al menos 3 sesiones por semana durante 4 semanas.

- **Tipo:** producto nuevo (greenfield), una app web para un solo usuario.
- **Alcance:** varias capacidades dentro de una sola aplicación.
- **Complejidad:** estándar.

## Requisitos funcionales

### FR1. Acceso

- **FR1.1** El sistema permite entrar solo al usuario único con su usuario y contraseña (Q8).
  - Dado que no inicié sesión, cuando abro la app, entonces veo la pantalla de entrada y ningún dato mío.
  - Dado que escribo una contraseña incorrecta, cuando intento entrar, entonces veo "Usuario o contraseña incorrectos" y no entro.
- **FR1.2** Toda lectura o escritura de datos exige una sesión de usuario válida (Q8).
  - Dado que no inicié sesión, cuando se pide leer o guardar datos, entonces la petición se rechaza y no se devuelve ningún dato.
- **FR1.3** Si la sesión de usuario vence a mitad de una sesión de estudio, no se pierde lo escrito.
  - Dado que estoy escribiendo notas y mi sesión de usuario vence, cuando vuelvo a entrar, entonces mis notas y el estado de la sesión de estudio siguen ahí.

### FR2. Meta macro

- **FR2.1** El sistema permite crear una meta macro con nombre, definición de terminado, fecha límite y una lista de hitos (al menos uno) (`scope-document.md`, Q1).
  - Dado que estoy en Metas, cuando guardo una meta sin nombre, sin fecha límite o sin hitos, entonces veo junto al campo qué falta y no pierdo lo que ya escribí.
- **FR2.2** Solo puede haber una meta macro activa a la vez (`scope-document.md`).
  - Dado que ya tengo una meta activa, cuando intento crear o activar otra, entonces se me pide confirmar que la actual pasa a la lista de espera.
- **FR2.3** El sistema permite editar la meta macro activa: nombre, definición de terminado, fecha límite e hitos.
- **FR2.4** El Inicio muestra el nombre de la meta macro activa y su fecha límite (`scope-document.md`).
- **FR2.5** El avance de la meta macro es hitos completados / hitos totales, en barra y en porcentaje escrito (Q1).
  - Dado que mi meta tiene 4 hitos y completé 1, cuando veo el Inicio, entonces el avance dice "25 %" (1 de 4).
  - Dado que agrego un hito nuevo a una meta con 1 de 4 completados, cuando veo el avance, entonces dice "20 %" (1 de 5).

### FR3. Lista de espera de intereses

- **FR3.1** El sistema permite agregar y quitar intereses en una lista de espera (`scope-document.md`).
  - Dado que la lista está vacía, cuando la veo, entonces dice "No tienes intereses en espera."
- **FR3.2** El sistema permite activar un interés de la lista como meta macro. Si hay una meta activa, primero pide confirmación y luego la mueve a la lista de espera con su avance intacto.

### FR4. Fuentes

- **FR4.1** El sistema permite agregar y quitar fuentes de estudio (curso, libro, lab) para la meta macro activa (`scope-document.md`).
- **FR4.2** En el Inicio, elegir una fuente es opcional. Si la meta no tiene fuentes, el desplegable dice "Sin fuentes" y no impide empezar.

### FR5. Inicio

- **FR5.1** El Inicio muestra "dónde me quedé", que es la nota de cierre de la última sesión completada (`intent-statement.md`).
  - Dado que no hay sesiones completadas, cuando abro el Inicio, entonces dice "Todavía no hay sesiones. Tu primera nota de cierre aparecerá aquí."
- **FR5.2** No se puede iniciar una sesión sin escribir la meta de hoy, en un solo campo (`wireframes.md`).
  - Dado que el campo está vacío o solo tiene espacios, cuando intento iniciar, entonces el botón sigue desactivado y se explica por qué.
- **FR5.3** La primera vez, sin meta macro, el Inicio invita a crearla y lleva a Metas.
- **FR5.4** El Inicio muestra el estado actual de la planta: creciendo, marchita o revivida (Q3).

### FR6. Sesión activa y Pomodoro

- **FR6.1** Al iniciar la sesión arranca el Pomodoro: 4 ciclos de 25 min de trabajo + 5 min de descanso, y después un descanso largo de 15 min. Cada fase pasa sola a la siguiente (`scope-document.md`).
- **FR6.2** Tras el descanso largo, el Pomodoro vuelve al ciclo 1 y sigue así hasta que el usuario pulse "Terminar sesión" (Q5).
- **FR6.3** El Pomodoro se puede pausar y reanudar.
- **FR6.4** La sesión registra su tiempo real. El tiempo nunca es negativo y no depende de cambios en el reloj de la computadora.
- **FR6.5** La fase actual (Trabajo, Descanso, Descanso largo) y el ciclo ("2 de 4") se muestran en texto, no solo con color (`wireframes.md`).
- **FR6.6** La sesión tiene un panel de notas de texto libre.

### FR7. Autoguardado y retomar

- **FR7.1** Las notas y el estado de la sesión de estudio se guardan solos, a más tardar 5 segundos después de cada cambio. Un indicador escrito dice "Guardado" o "Guardando..." (`scope-document.md`).
  - Dado que no hay conexión, cuando escribo notas, entonces el indicador dice "Sin conexión, se guardará al volver" y nada de lo escrito se pierde al recuperar la conexión.
- **FR7.2** Al abrir la app con una sesión a medias, el Inicio muestra "Tienes una sesión a medias" con dos opciones: Retomar (vuelve a la sesión con su meta, notas y tiempo) o Cerrarla ahora (va al cierre) (`wireframes.md`).
- **FR7.3** Solo puede haber una sesión de estudio activa a la vez. Si la app está abierta en dos pestañas, la segunda muestra la sesión en curso y no crea otra.

### FR8. Cierre de sesión

- **FR8.1** Para cerrar la sesión hace falta una nota de cierre de al menos una línea con texto real. Una nota vacía o con solo espacios no vale (`intent-statement.md`).
- **FR8.2** Para cerrar la sesión hay que responder "¿Cumpliste la meta de hoy?" con Sí o No.
- **FR8.3** En el cierre se pueden marcar como completados los hitos de la meta macro (opcional), y eso actualiza el avance (Q1).
- **FR8.4** Pulsar "Completar sesión" dos veces no crea dos sesiones.
- **FR8.5** Una sesión se puede descartar con confirmación. Una sesión descartada no pide nota, no cuenta como día estudiado y no cambia "dónde me quedé" (Q6).

### FR9. Avance visible

- **FR9.1** La planta crece cuando se completa una sesión con la meta de hoy cumplida (`scope-document.md`).
- **FR9.2** La planta se marchita si pasa un día completo, de medianoche a medianoche en la hora de la computadora, sin ninguna sesión completada (Q4).
- **FR9.3** Una sola sesión completada revive una planta marchita (`scope-document.md`).
- **FR9.4** La cuadrícula de días estudiados muestra las últimas 3 semanas. Un día cuenta como estudiado si tiene al menos una sesión completada con nota de cierre, se haya cumplido la meta o no (Q2). Cada día estudiado lleva una marca que no depende solo del color.
- **FR9.5** Al terminar una sesión, la pantalla de Resultado muestra el tiempo real, el avance de la meta macro, el estado de la planta y la cuadrícula.

## Requisitos no funcionales

- **NFR1 Seguridad.** Solo el usuario autenticado puede leer o cambiar datos (Q8). Toda la comunicación va cifrada (HTTPS). Ninguna credencial, clave o secreto queda en el código (`team-practices.md`).
- **NFR2 Durabilidad.** Los datos se guardan en la cuenta de AWS del autor y no se pierden si se borran los datos del navegador o se cambia de computadora (Q7). Ninguna escritura que el sistema aceptó se pierde.
- **NFR3 Costo.** El costo de operación no supera 5 USD al mes con el uso de un solo usuario (restricción C-O3 de la viabilidad).
- **NFR4 Accesibilidad.** Cumple lo básico de WCAG 2.1 AA: todo se usa con teclado, el contraste es de al menos 4,5:1 en texto normal y ningún estado se comunica solo con color (`wireframes.md`).
- **NFR5 Rapidez para retomar.** Con una conexión doméstica normal, el Inicio muestra la meta macro y "dónde me quedé" en 3 segundos o menos. Esto sostiene la métrica de retomar en menos de 2 minutos (`intent-statement.md`).
- **NFR6 Cierre breve.** Cerrar una sesión pide como máximo 3 acciones (escribir la nota, responder Sí/No y pulsar "Completar sesión"), para que el cierre tome menos de 1 minuto (`intent-statement.md`).
- **NFR7 Calidad.** Al menos 80 % de cobertura de líneas, y las pruebas, el formateador y el linter se ejecutan antes de fusionar a `main` (`team-practices.md`).
- **NFR8 Errores visibles.** Todo error al cargar o guardar datos se muestra al usuario en texto, con una forma de reintentar, y queda registrado. Nunca se falla en silencio.
- **NFR9 Despliegue.** Un solo entorno de producción, desplegado al fusionar a `main`. Cada despliegue tiene una prueba de humo y, si falla, se vuelve a la versión anterior (`team-practices.md`).

## Restricciones

- Un solo usuario, una sola computadora, navegador de escritorio (restricción C-T2 de la viabilidad).
- La app web se despliega en la cuenta personal de AWS del autor (restricción C-T3 de la viabilidad).
- No se conecta con sistemas externos (restricción C-T1 de la viabilidad).
- Fecha límite del MVP: ~24 dic 2026 (`intent-statement.md`).
- Sin notificaciones (`scope-document.md`).
- El código y las pruebas los escribe el asistente; el autor decide, revisa y aprueba (`project.md`).

## Supuestos

- El tiempo real de una sesión no incluye las pausas del Pomodoro. Es la lectura más útil de "tiempo real de sesión" para medir el estudio.
- El navegador soportado es la versión actual de un navegador de escritorio común (Chrome, Firefox o Safari), porque es una sola computadora.
- Guardar en la nube e iniciar sesión para un solo usuario cabe en 5 USD al mes. Se comprobará en el diseño de infraestructura.
- Los nombres de cursos y cifras del prototipo v3 son ficticios y no son requisitos.

## Fuera del alcance

- Exportar notas a Markdown y conectar el vault de su app de notas; convertir notas en bloques de calendario; notificaciones; varios usuarios (`scope-document.md`).
- Usar la app en celular o compartir datos entre varios dispositivos a la vez (restricción C-T2 de la viabilidad).
- Recuperar la contraseña por correo. Al ser un solo usuario, se restablece desde la cuenta de AWS.

## Preguntas abiertas

- Si algo se atrasa, ¿la lista de espera se pospone junto con las fuentes? (supuesto de `scope-document.md`).
- ¿El marchitamiento de la planta motiva o desanima? Se mide en las 2 primeras semanas de uso (`intent-statement.md`).
