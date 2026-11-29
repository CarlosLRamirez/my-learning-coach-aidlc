# Funcionalidades

Comportamiento detallado de la app, por unidad de entrega.

La unidad U2 completa las metas:

- **Pantalla Metas**, que se abre con el botón "Metas" del Inicio:
  - editar la meta activa y sus hitos (marcar, desmarcar, renombrar, quitar y "+ Agregar hito");
  - las fuentes;
  - la lista "En espera", con los intereses y las metas pausadas con su avance;
  - "Metas terminadas", de solo lectura;
  - "Marcar como terminada" y "Crear meta macro", que pide confirmar antes de mover la meta activa a la lista de espera.
- **En el Inicio:** el avance real, el desplegable de fuente, el aviso "Fecha límite vencida hace N días" con "Editar fecha" y la propuesta "Completaste todos los hitos". Sin meta activa, ofrece "Activar un interés" y "Crear meta macro".
- **En el Cierre:** las casillas opcionales "Hitos completados hoy", que se guardan en la misma operación que la sesión.

La unidad U3 completa la sesión de estudio:

- **Pomodoro:** "Trabajo, ciclo N de 4" de 25:00, "Descanso" de 5:00 y, tras el ciclo 4, "Descanso largo" de 15:00. Las fases avanzan solas y cada cambio se anuncia en texto y con un tono corto. "Pausar" y "Reanudar" detienen y siguen el reloj. Solo cuenta como estudiado el trabajo sin pausa, medido con un reloj que no depende de la hora de la computadora. Tras cada descanso largo la sesión se pausa sola y pregunta "¿Sigues ahí?".
- **Autoguardado:** las notas y el estado del reloj se guardan en 5 s o menos, con un indicador de 4 estados ("Guardando...", "Guardado", "Sin conexión, se guardará al volver" y "No se pudo guardar" con Reintentar). Sin conexión, lo escrito queda en el navegador y se envía al volver, también después de recargar. Si vence la sesión de usuario, se pide entrar de nuevo sin perder nada.
- **Dos pestañas:** solo escribe la que tomó la sesión por última vez. La otra se detiene con "Esta sesión sigue en otra pestaña" y "Usar aquí". Lo que no se pudo guardar se muestra como "Texto no guardado" para copiarlo.
- **Retomar:** el Inicio avisa "Tienes una sesión a medias" con Retomar (en pausa, con lo último guardado) y "Cerrarla ahora".
- **Descartar sesión:** pide confirmación; la sesión no cuenta como día estudiado y "dónde me quedé" no cambia.
- **Fuente:** la sesión muestra el nombre de su fuente, o "Fuente eliminada" si se quitó.
- **Salir:** si hay cambios sin enviar, pide confirmación antes de borrarlos.

El tono es `web/public/sounds/phase.ogg` y se genera con `node scripts/make-phase-sound.mjs`, sin audio ni licencias de terceros.

La unidad U4 muestra el avance:

- **Planta en el Inicio:** 5 niveles (Semilla, Brote, Planta pequeña, Planta y Planta en flor). Empieza viva en el nivel 1, sube un nivel con cada sesión en la que se cumplió la meta de hoy, se marchita sin perder niveles si pasa un día entero sin sesiones ("Se marchitó: una sesión hoy la revive") y una sesión la revive. Su estado siempre se dice en texto; las 6 ilustraciones son SVG propios.
- **Resultado (P5):** después de "Completar sesión" se ven el tiempo real, el avance nuevo de la meta, la planta con lo que pasó ("Creció", "Hoy no creció; mañana es otra sesión", "Revivió" o "Ya está en flor") y la cuadrícula. Si ya no quedan hitos pendientes, ofrece "Marcar la meta como terminada". "Volver al inicio" muestra la nota recién guardada.
- **Días estudiados:** 3 semanas de lunes a domingo; cada día estudiado lleva ✓ y cada celda dice su fecha y si se estudió. Los días se cuentan por fecha de calendario, así que el horario de verano no repite ni salta días.
- **Metas terminadas:** al abrir una se ven sus hitos, solo para leer.
- **Ruta de descarte:** U4 declara en API Gateway `POST /api/sessions/{id}/discard`, que U3 usaba pero nunca se declaró. La lista de rutas del router (`api/src/http/routes.json`, generada con `node scripts/export-routes.mjs`) se compara en las pruebas con el router y con `infra/app/api.tf`.

El avance se calcula en cada lectura a partir de las sesiones completadas y nunca se guarda. Para no leer las notas, el cierre guarda además un registro pequeño por sesión (`CLOSED#…`).
