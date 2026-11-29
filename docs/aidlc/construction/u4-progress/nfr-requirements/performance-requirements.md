# Requisitos de rendimiento: U4 avance

Este documento deriva de NFR5 y NFR6 de `requirements.md`, de los flujos W18 a W21 de `functional-spec.md` y de las reglas BR13 y BR14 de `rules.md`. Se apoya en el contrato C4 de `contract-summary.md`. La tecnología está en `tech-stack-decisions.md`.

## Requisitos

| ID | Requisito | Cómo se verifica |
|---|---|---|
| NFR5.14 | `GET /api/progress` responde en 500 ms o menos (p95), aunque haya 2.000 sesiones completadas, unos 13 meses de uso. Lee solo los datos pequeños de cada sesión (día de cierre, meta cumplida, hora de cierre), nunca sus notas | Prueba de integración con 2.000 sesiones y la alarma de latencia del esqueleto |
| NFR5.15 | El Inicio sigue mostrando la meta y "dónde me quedé" en 3 s o menos. La planta se carga en paralelo y no retrasa el resto: si tarda, su espacio muestra un esqueleto de tarjeta | Prueba de punta a punta |
| NFR5.16 | P5 se abre en cuanto termina el cierre, con el tiempo que devuelve la respuesta de cierre. La planta y la cuadrícula aparecen en 2 s o menos | Prueba de punta a punta |
| NFR5.17 | Las ilustraciones de la planta y la pantalla P5 agregan como máximo 15 KB comprimidos. P5 se carga aparte, en su propio trozo, y el paquete sigue en 200 KB o menos | Comprobación de tamaño del pipeline |
| NFR6.4 | El Resultado no suma acciones al cierre: "Volver al inicio" es opcional, y el cierre sigue siendo de 3 acciones | Prueba de punta a punta |
