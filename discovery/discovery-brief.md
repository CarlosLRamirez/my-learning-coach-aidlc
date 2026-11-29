# Discovery Brief: My Learning Coach

**Fecha:** 26 de noviembre de 2026
**Responsable de la decisión:** El autor (uso personal)
**Método:** AI-DLC Discovery (Signals, Working Backwards, Prototype, Validate, Handoff)
**Estado:** Discovery completo, versión 3 del brief. **Decisión registrada: comprometer ya** (ver sección 9).

> **Cómo leer este documento.** Cada afirmación lleva una etiqueta:
> **[Conocido]** respaldado por lo que el autor contó, **[Asumido]** supuesto razonable sin comprobar, **[Requiere evidencia]** hay que comprobarlo antes de confiar en él.
> **Limitación central:** toda la evidencia viene de **una sola fuente (el autor)** y de su recuerdo, sin datos medidos. Ninguna conclusión supera confianza media. No se usó feedback de clientes ni datos de terceros.

---

## 1. Resumen en 30 segundos

El autor estudia por su cuenta temas técnicos (AWS, Kubernetes, Docker, IA) con unas 8 horas semanales, en la madrugada. Termina lo que tiene una meta externa con fecha y costo (la certificación), pero abandona los proyectos prácticos en el último tramo: publicar o retomar tras una pausa. My Learning Coach es una herramienta personal que, al abrirla, dice **dónde te quedaste**, **qué te toca hoy** y **cómo esa sesión acerca una meta grande**, con una sola meta por sesión, sin notificaciones y sin exceso de información.

**Recomendación del facilitador:** comprometer con condiciones, con un experimento de 2 semanas con herramientas simples antes de construir.
**Decisión del autor (26 nov 2026): comprometer ya**, es decir, construir sin el experimento previo. Los criterios de éxito propuestos fueron aceptados (sección 10). Ver los riesgos que esto acepta en la sección 9.

## 2. Problema

| Hallazgo | Etiqueta |
|---|---|
| El autor empieza proyectos y los deja a medias (un laboratorio técnico, un artículo) | [Conocido] |
| Tras 1 o 2 semanas sin tocar un proyecto, le cuesta mucho retomar | [Conocido] |
| Sus notas en su app de notas quedan desorganizadas y no se convierten en tareas ni en bloques de calendario | [Conocido] |
| Tiene muchos intereses a la vez (Kubernetes, networking AWS, Docker, API gateways, IA) | [Conocido] |
| Anotarlo todo y usar mucha IA para tomar notas le resta concentración | [Conocido, autopercepción] |
| Los logros que le motivan (algo construido, un concepto entendido) ocurren aproximadamente una vez al mes | [Conocido, cifra aproximada] |
| Lo que sí funcionó: meta tangible, temario estructurado, fecha límite y costo de abandono (certificación); trabajo práctico y ganas de terminar (organización de AWS) | [Conocido] |

## 3. Usuario y objetivo

- **Usuario único:** el autor, uso personal. [Conocido]
- **Objetivo:** estructurar, organizar, mantener y medir su rutina de estudio con resultados visibles (artículo publicado, laboratorio o demo construido, infraestructura desplegada). [Conocido]
- **Definición de "terminado":** demo funcionando, documentada y, de preferencia, publicada. Quiere demostrar habilidades reales y verificables. [Conocido]

## 4. Hipótesis y veredictos (Fase 1)

| # | Hipótesis | Veredicto | Confianza |
|---|---|---|---|
| H1 | Falta de organización y estructura | Respaldada | Media |
| H2 | Demasiados intereses a la vez | Respaldada | Media |
| H3 | Empieza y deja a medias | Respaldada | Media |
| H4 | Faltan quick-wins frecuentes | Respaldada y matizada | Media |
| H5 | Lo visible y hands-on sostiene la constancia | Respaldada | Media |
| H6 | Anotar todo frena el avance | Respaldada (autopercepción) | Baja a media |
| H7 | Retomar tras 1 o 2 semanas es el punto de quiebre | Respaldada | Media |
| H8 | Ver cómo cada sesión acerca una meta grande aumenta la constancia | **Sin probar** | Baja |
| H9 | Una recompensa visual diaria y la racha aumentan la constancia | **Sin probar** (el autor afirma que ese tipo de juego le motiva; falta comprobar que se sostenga) | Baja |

Los hallazgos no anticipados por el autor fueron H6 y H7: el dato más fuerte apunta a la **fricción de volver**, no solo a la falta de orden.

## 5. Casos de uso y priorización (Fase 2)

Puntuación de 1 a 5 en seis dimensiones ponderadas: dolor 25%, frecuencia 20%, evidencia 20%, impacto 15%, viabilidad 10%, velocidad del primer quick-win 10%. Las puntuaciones son juicio del facilitador sobre los datos y son discutibles.

| Caso | Total | Confianza | Decisión sugerida |
|---|---|---|---|
| CU1 Dónde me quedé | 4.65 | Media | MVP |
| CU2 Meta única de sesión, ligada a la meta macro | 4.60 | Media | MVP |
| CU3 Meta macro con definición de terminado, fecha y costo de abandono | 4.25 | Media | MVP |
| CU5 Avance visible (macro y micro, racha, jardín) | 4.15 | Media | MVP simple |
| CU6 Fuentes y notas conectadas a su app de notas | 3.60 | Baja a media | Partido: fuentes y notas internas en MVP; exportar a Markdown y conectar el vault en v1 |
| CU4 Convertir un apunte en bloque de calendario | 3.20 | Baja | Aparcado |

## 6. Solución propuesta (prototipo v3)

Prototipo clicable guardado como `prototype_v3.html` (con la v1 y la v2 como historial). Flujo de una sesión:

1. **Inicio:** meta de hoy, dónde me quedé ayer, meta macro activa (ej. certificación de Kubernetes) y fuentes en un desplegable.
2. **Sesión activa:** un solo botón inicia la sesión; arranca el Pomodoro, se abre el panel de notas y se mide el tiempo real.
3. **Cierre:** nota de cierre **obligatoria, mínimo una línea**; se marca si la meta se cumplió.
4. **Resultado:** sesión completada, tiempo real medido, avance de la meta macro, planta que crece (si se cumplió la meta) y panel de días estudiados.

**Reglas de diseño**

| Regla | Etiqueta |
|---|---|
| **Una** meta macro activa a la vez; los demás intereses quedan en lista de espera | [Conocido: decisión del autor] |
| Una sola meta por sesión | [Asumido] |
| Sin notificaciones | [Conocido: lo pidió] |
| Cierre de sesión en menos de 1 minuto; nota de cierre de una línea mínima, obligatoria. El autor dice que la escribiría igual estando cansado, incluso como feedback para sí mismo | [Conocido] la respuesta; [Requiere evidencia] que se cumpla cansado |
| Autoguardado: si la app se cierra a mitad de sesión, se guarda lo avanzado y se puede retomar | [Conocido: decisión del autor]; su costo de construcción no está estimado |
| El Pomodoro encadena el descanso automáticamente (ciclo 25 + 5 min) | [Conocido: decisión del autor]; falta definir ciclos y descanso largo |
| Costo de abandono por **compromiso público**: cada meta macro guarda una fecha límite anunciada públicamente y la muestra en el inicio | [Conocido] la elección; [Asumido] su diseño |
| Plataforma principal: **app web** | [Conocido: respuesta del autor] |
| La planta crece al cumplir la meta de sesión, no por minutos | [Conocido: decisión del autor] |
| Si falta un día, la planta **se marchita, pero una sola sesión la revive** | [Conocido: decisión del autor]. Hipótesis a probar: que el marchitamiento motive sin aumentar el costo de retomar |
| El tiempo se mide como tiempo real de la sesión | [Conocido: decisión del autor] |

**Alcance del MVP mínimo (si se construye):** meta de hoy, dónde me quedé, meta macro, sesión con Pomodoro y notas, nota de cierre y una planta con cuadrícula de días.

**Fuera del MVP:** exportar notas a Markdown y conectar con una carpeta acotada del vault de su app de notas (v1; desde una app web es más difícil escribir en una carpeta local, así que habrá que evaluar descargar archivos `.md` o usar una carpeta sincronizada), conversión de notas a calendario, notificaciones, varios usuarios. **Restricción de seguridad propuesta:** que la herramienta solo escriba en una carpeta específica del vault y no lea el resto. [Asumido]

## 7. Go-to-market personal

| Elemento | Contenido | Etiqueta |
|---|---|---|
| Primer adoptante | El autor, desde el primer día | [Conocido] |
| Posicionamiento | Un entrenador que dice dónde quedaste y qué hacer hoy, no otro gestor de tareas | [Asumido] |
| Objetivo de adopción | Usarla 4 semanas seguidas, mínimo 3 sesiones por semana | [Asumido] |
| Segundo público posible | Otros autodidactas técnicos, solo si el uso personal funciona | [Requiere evidencia] |

## 8. Riesgos y validación (Fase 4)

| Riesgo | Nivel | Comentario |
|---|---|---|
| Valor | Medio | El dolor es real [Conocido]; la solución es una hipótesis [Asumido] |
| Usabilidad | Medio a alto | La nota obligatoria puede frenar en madrugadas de cansancio [Asumido] |
| Viabilidad técnica | Medio | Con ~8 h/semana el alcance completo es demasiado [Requiere evidencia] |
| Viabilidad de negocio | Bajo a medio | Es uso personal; el riesgo real es gastar horas de estudio construyendo la herramienta [Conocido] |

**Suposición más riesgosa:** "Ver el vínculo entre la sesión y la meta grande, con una sola meta por sesión, la nota de cierre y una recompensa visual, basta para sostener la constancia." [Asumido]

**Pre-mortem (por qué podría fracasar en 3 meses)**

| Causa | Probabilidad | Prevención propuesta |
|---|---|---|
| Se pasan las semanas construyéndola y casi no se estudia | Alta | Limitar la construcción a un tiempo fijo (ej. 2 h/semana) y definir un MVP mínimo |
| Se añaden funciones y el MVP nunca se termina | Alta | Congelar el alcance hasta cumplir el criterio de éxito del experimento |
| La nota obligatoria frena en madrugadas cansadas | Media | Probar primero con una versión simple |
| Romper la racha una vez lleva a abandonar. El autor dice que tras romper un hábito le cuesta retomar, aunque retoma | Media | La planta marchita se revive con una sola sesión; medir también por semanas |
| El compromiso público no basta como costo de abandono (el artículo técnico quedó sin publicar; la certificación sí tenía dinero en juego) | Media | Probarlo en el experimento de 2 semanas; añadir una persona que pida cuentas si falla |
| Uso por novedad dos semanas y luego se vuelve obligación | Media | Medir el uso en las semanas 3 y 4 |
| Una herramienta aparte añade fricción frente a abrir su app de notas | Media | Evaluar integrarla en su app de notas |

## 9. Decisión

**Decisión del equipo (El autor, 26 de noviembre de 2026): COMPROMETER YA.**
Se construye My Learning Coach sin ejecutar antes el experimento de 2 semanas sin código.

**Recomendación del facilitador (no seguida):** comprometer con condiciones, es decir, experimento previo y construir el MVP solo si se cumplían los criterios. La decisión final es del autor y se respeta.

| Opción | Cuándo convenía | Estado |
|---|---|---|
| Comprometer con condiciones | Quien quiere validar antes de invertir horas | Recomendada por el facilitador, no elegida |
| **Comprometer ya** | Quien prefiere construir y validar usando el propio MVP | **Elegida por el autor** |
| Pivotar | Algo del diseño no convence | No elegida |
| Aparcar | No es el momento | No elegida |

**Riesgos que se aceptan al comprometer ya** (el facilitador los deja explícitos para que se vigilen):

| Riesgo | Cómo vigilarlo |
|---|---|
| Se gastan horas de estudio construyendo la herramienta, sin comprobar antes si el método funciona [Conocido: es el mayor riesgo del Discovery] | Tope de construcción: máximo **3 h/semana** (señal de alarma de la sección 10) |
| El alcance crece y el MVP no se termina | Construir solo el MVP mínimo de la sección 6 y congelar el resto |
| Si el método no mejora la constancia, la herramienta no resolverá el problema [Asumido] | Usar el propio MVP como experimento: medir los criterios de las primeras 2 semanas de uso |
| El patrón de dejar proyectos a medias podría aplicarse a este mismo proyecto [Conocido] | Definir "terminado" del MVP, una fecha límite y un compromiso público (el costo de abandono elegido) |

**Condiciones que conviene fijar al empezar** (propuestas del facilitador, a confirmar por el autor):
1. Fecha límite del MVP y anuncio público de esa fecha.
2. Definición de "terminado" del MVP: la sesión completa funciona (inicio, sesión con Pomodoro y notas, cierre con nota, planta).
3. Revisión a las 2 semanas de uso: si los criterios no se cumplen, pivotar o aparcar.

## 10. Criterios de éxito

Cifras propuestas por el facilitador y **aceptadas por el autor el 26 de noviembre de 2026**. Como se decidió comprometer ya, los criterios de "experimento sin código" se miden durante las **primeras 2 semanas de uso del MVP**.

| Etapa | Plazo | Criterio |
|---|---|---|
| Primeras 2 semanas de uso | 2 semanas | Al menos 8 de 10 sesiones planeadas cumplidas, con nota de cierre |
| Primeras 2 semanas de uso | 2 semanas | Retomar una sesión tras una pausa en menos de 2 minutos |
| MVP | 4 semanas | Al menos 3 sesiones por semana durante 4 semanas seguidas |
| MVP | 4 semanas | 1 meta macro cerrada (demo, documentación y publicación) en el plazo fijado |
| Largo plazo | 12 semanas | Artículo publicado y laboratorio construido cada semana (meta del autor; viabilidad en duda) |
| Señal de alarma | En cualquier momento | 2 semanas sin abrir la herramienta, o más de 3 h/semana dedicadas a construirla |

## 11. Siguientes pasos

1. **Fijar las condiciones de arranque** (sección 9): fecha límite del MVP, definición de "terminado" y anuncio público de la fecha.
2. **Definir la meta de arranque semanal** realista (pregunta 11) y la **meta macro** única de las primeras semanas, con su fecha pública.
3. **Cerrar decisiones de diseño pendientes:** ciclos y descanso largo del Pomodoro (pregunta 12) y cómo exportar notas desde una app web (pregunta 13, puede ir en v1).
4. **Construir el MVP mínimo** con tope de 3 h/semana: meta de hoy, dónde me quedé, meta macro, sesión con Pomodoro y notas, autoguardado, nota de cierre, planta que se marchita y se revive.
5. **Usar el MVP durante 2 semanas** y medir contra los criterios de la sección 10.
6. **Revisión:** si se cumplen, seguir con las 4 semanas de MVP; si no, pivotar o aparcar según la causa.
7. **Opcional:** contrastar con otros autodidactas técnicos (pregunta 10) si se piensa abrir la herramienta a más usuarios.

## 12. Preguntas abiertas y respondidas

**Respondidas por el autor**

| # | Pregunta | Respuesta | Etiqueta |
|---|---|---|---|
| 1 | ¿Es realista 1 artículo y 1 laboratorio por semana? | Es el **ideal** de largo plazo, no la meta de arranque | [Conocido] |
| 2 | ¿Qué costo de abandono? | **Compromiso público** | [Conocido] |
| 3 | ¿Escribiría la nota de cierre cansado? | Sí, incluso como feedback a sí mismo | [Conocido]; falta comprobarlo en la práctica |
| 4 | ¿Dónde la usaría? | **App web**, principalmente | [Conocido] |
| 5 | ¿Qué pasa si se cierra la app a mitad de sesión? | Que guarde lo avanzado | [Conocido] |
| 6 | ¿Qué hace el Pomodoro al terminar? | Que encadene el descanso | [Conocido] |
| 7 | ¿Cuántas metas macro activas? | **Una** | [Conocido] |
| 8 | ¿Qué pasa si falta un día? | La planta se marchita y se revive con una sesión | [Conocido] |
| 9 | ¿Qué hace al romper una racha? | Le cuesta, pero retoma | [Conocido, autopercepción] |

**Siguen abiertas**

| # | Pregunta | Por qué importa |
|---|---|---|
| 10 | ¿Se confirma lo hallado con otros autodidactas técnicos? | Hoy todo es una sola fuente |
| 11 | ¿Cuál es la meta de arranque semanal realista, dado que 1 artículo y 1 lab por semana es el ideal? (propuesta del facilitador: 1 lab cada 2 semanas y 1 artículo al mes, sin validar) | Define los criterios de éxito reales |
| 12 | ¿Cuántos ciclos de Pomodoro hay y existe un descanso largo? | Falta decidir para el diseño |
| 13 | ¿Cómo se exportan las notas a Markdown hacia el vault desde una app web? | Condiciona la v1 |
| 14 | ¿La planta marchita motiva o aumenta el costo de volver? | Tensión entre las respuestas 8 y 9; se prueba en el experimento |
| 15 | ¿El compromiso público basta como costo de abandono? | El artículo técnico quedó sin publicar |

## 13. Anexo: artefactos del Discovery

| Artefacto | Archivo |
|---|---|
| Prototipo v1 (4 pantallas, flujo, móvil y escritorio) | `prototype_v1.html` |
| Prototipo v2 (añade Pomodoro, jardín y panel de días) | `prototype_v2.html` |
| Prototipo v3 (flujo completo de sesión; versión base) | `prototype_v3.html` |

Los datos, nombres de libros y cursos y cifras de los prototipos son **ficticios**, solo para ilustrar. Este brief no incluye datos personales de terceros.
