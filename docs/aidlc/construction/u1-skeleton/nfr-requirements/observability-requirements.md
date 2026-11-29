# Requisitos de observabilidad: U1 esqueleto

Este documento deriva de NFR8 de `requirements.md`, de BR3.8 y BR4.2 de `rules.md`, de los flujos de `functional-spec.md` y del formato de errores de `contract-summary.md`. No hay notificaciones al usuario (`requirements.md`), así que las alertas van solo al correo de la cuenta de AWS.

| ID | Requisito | Cómo se verifica |
|---|---|---|
| NFR8.1 | Todo error del servidor queda registrado con: identificador de la petición, operación, código de error y duración. Nunca con notas ni tokens (NFR1.12) | Prueba de unidad del registro |
| NFR8.2 | Todo error que ve el usuario tiene un texto claro y la opción de reintentar (BR3.8, BR4.2). Ningún error se pierde sin mostrarse ni registrarse | Pruebas de unidad de la interfaz |
| NFR8.3 | Métrica de salud: porcentaje de respuestas 5xx de la API. Alarma si supera el 5 % en 15 minutos con al menos 20 peticiones en esa ventana, para que un error aislado no la dispare. Las ventanas sin datos cuentan como "sin infracción", porque sin uso no hay errores. Es la base de NFR9.3 | Alarma definida en la infraestructura (2 alarmas dentro de la capa gratuita de 10) |
| NFR8.4 | Métrica de latencia: el percentil 95 de duración de la API. Alarma si supera 2 s en 15 minutos, con al menos 20 peticiones | Alarma definida en la infraestructura |
| NFR8.5 | Los registros se guardan 14 días, lo que basta para diagnosticar sin elevar el costo | Configuración de retención |
| NFR8.6 | Una ruta de salud pública (`GET /api/health`, sin datos ni sesión) responde 200 `{ "status": "ok" }`. La usa la prueba de humo (NFR9.1). Es una adición compatible al contrato C1 de `contract-summary.md`, la única operación sin sesión, junto a la regla BR1.1 | Prueba de humo |
