# Requisitos de confiabilidad: U1 esqueleto

Este documento deriva de NFR2 y NFR9 de `requirements.md` y del despliegue de `team-practices.md`. Cubre las reglas BR3.7 y BR3.8 de `rules.md`, el flujo W6 de `functional-spec.md` y los reintentos y el cierre atómico de `contract-summary.md`.

| ID | Requisito | Cómo se verifica |
|---|---|---|
| NFR2.1 | Una escritura solo responde éxito cuando ya está guardada de forma duradera en la base de datos. Nunca hay "éxito" con datos sin guardar | Prueba de integración: respuesta 2xx implica lectura posterior con el dato |
| NFR2.2 | La base de datos tiene activada la recuperación a un punto en el tiempo de los últimos 35 días | Revisión de la infraestructura |
| NFR2.3 | El cierre de una sesión (y en U2 sus hitos) se guarda en una sola transacción: todo o nada (C3) | Prueba de integración que simula un fallo a mitad |
| NFR2.4 | Las escrituras se pueden repetir con la misma clave sin duplicar (BR3.7) | Prueba: dos cierres con la misma clave → una sola sesión cerrada |
| NFR2.5 | Si guardar las notas falla al pulsar "Terminar sesión", no se abre el cierre. Se muestra "No se pudo guardar" con Reintentar y las notas quedan en pantalla, de modo que el fallo nunca pierde notas (concreta BR3.8 de `rules.md`) | Prueba de unidad de la interfaz |
| NFR2.6 | Borrar los datos del navegador no pierde ningún dato guardado (NFR2) | Prueba de punta a punta: borrar el almacenamiento local, entrar y ver los datos |
| NFR9.1 | Cada fusión a `main` despliega sola y ejecuta una prueba de humo **sin entrar y sin escribir datos**, para no tocar los datos reales del autor ni crear un segundo usuario. La prueba comprueba tres cosas: (1) la interfaz carga por HTTPS desde la CDN; (2) `/api/health` responde 200; (3) una operación protegida sin token responde 401. El flujo completo con entrada se prueba antes de fusionar, en las pruebas de punta a punta contra un entorno local, y en la verificación del esqueleto que el autor autoriza | Paso del pipeline |
| NFR9.2 | Si la prueba de humo falla, el pipeline vuelve automáticamente a la versión anterior de la interfaz y de las funciones, que se conserva identificada | Prueba del pipeline con un fallo provocado |
| NFR9.3 | Objetivo de disponibilidad: 99 % mensual de la API. Se mide con la métrica de errores 5xx de la API (NFR8.3) y con la prueba de humo de cada despliegue. No hay monitor sintético aparte, para no salir del presupuesto | Alarma NFR8.3 y resultados de la prueba de humo |

## Calidad y accesibilidad (aseguran que lo construido siga funcionando)

| ID | Requisito | Cómo se verifica |
|---|---|---|
| NFR7.1 | Al menos 80 % de cobertura de líneas. Las pruebas, Prettier y ESLint se ejecutan en GitHub Actions antes de fusionar a `main`, y si fallan bloquean la fusión | Paso del pipeline con umbral de cobertura |
| NFR4.1 | Las pantallas P0, P1, P2 (mínima), P3 (mínima) y P4 pasan un análisis automático de accesibilidad WCAG 2.1 AA con cero violaciones de impacto "serious" o "critical". Eso incluye un contraste de al menos 4,5:1 en texto normal y ningún estado que dependa solo del color. Todo el flujo W1-W6 se puede hacer solo con teclado | Prueba de punta a punta con análisis de accesibilidad y recorrido por teclado |
