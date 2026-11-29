# Decisiones de tecnología: U3 sesión completa

U3 no agrega tecnología de servidor ni recursos de AWS. Usa la pila del esqueleto para lo que piden `requirements.md`, los flujos de `functional-spec.md` y las reglas de `rules.md`, sobre el contrato C3 de `contract-summary.md`.

| Área | Decisión | Por qué |
|---|---|---|
| Reloj del Pomodoro | `performance.now()`, el reloj monotónico del navegador. El tiempo restante se calcula restando instantes, no contando ticks | No depende de la hora de la computadora (BR9.5) y no se desvía en segundo plano (NFR5.11) |
| Búfer sin conexión | `localStorage` con una clave propia de la app. Se escribe en cada cambio y se lee al abrir | Sobrevive a recargar y cerrar la pestaña (Q1), sin librerías |
| Detección de conexión | Eventos `online` y `offline` del navegador, más el resultado de cada guardado: un fallo de red cuenta como sin conexión | Los eventos solos no bastan, porque el navegador puede creer que hay conexión |
| Sonido | Un archivo de audio corto propio (`.ogg`, de 20 KB como máximo) con la API Web Audio, que se carga en la primera interacción | Cumple la política de los navegadores y la de contenido (NFR1.21) |
| Identidad de la pestaña | `crypto.randomUUID()` en cada carga de la página, guardado solo en memoria y nunca en `sessionStorage` | Duplicar una pestaña copia `sessionStorage`, así que dos pestañas compartirían el mismo id. Con el id en memoria, cada carga es una pestaña nueva. Al recargar, P3 toma la sesión con `takeOver` (BR10.5). Un `PendingSave` con un `tabId` viejo se reenvía también con `takeOver`, así que ese id viejo nunca hace falta |
| Servidor | Los mismos módulos de StudySession en la función única, con condiciones sobre `ownerTabId` y `revision` | Sin recursos nuevos |
| Pruebas | Vitest con temporizadores falsos; Playwright con `context.setOffline` y dos páginas para las pestañas | Las mismas herramientas |

**Alternativas descartadas:**

- **IndexedDB para el búfer:** sobra para un solo registro de unos 40 KB.
- **`BroadcastChannel` entre pestañas en lugar de dueño en el servidor:** no protege si una pestaña está en otra ventana sin foco, ni al recargar. El dueño en el servidor sí.
- **Notificaciones del navegador:** quedaron fuera por Q2, que eligió texto y sonido.
