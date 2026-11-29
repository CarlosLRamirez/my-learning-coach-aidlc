# Requisitos de rendimiento: U1 esqueleto

Este documento deriva de NFR5 y NFR6 de `requirements.md`, de BR4.3 de `rules.md`, de los flujos W3 y W6 de `functional-spec.md` y de los tiempos de espera de `contract-summary.md`.

Las mediciones se hacen con una **conexión de referencia** de 10 Mbps de bajada y 50 ms de latencia, en un navegador de escritorio actual.

| ID | Requisito | Cómo se mide |
|---|---|---|
| NFR5.1 | El Inicio muestra la meta y "dónde me quedé" en 3 s o menos, desde que se abre la página, en el 95 % de las cargas, incluido el primer uso tras un rato sin actividad (arranque en frío) | Prueba de humo de punta a punta con red limitada a la conexión de referencia |
| NFR5.2 | Con el servidor ya activo, cada operación de la API responde en 500 ms o menos en el 95 % de las peticiones | Pruebas de integración contra el entorno desplegado; tiempos en los registros |
| NFR5.3 | Con arranque en frío, cada operación responde en 2 s o menos | Prueba de humo tras 30 min sin uso |
| NFR5.4 | La interfaz descargada al abrir pesa 200 KB comprimidos o menos | Comprobación del tamaño del paquete en el pipeline |
| NFR5.5 | Los tiempos de espera de las peticiones son de 10 s, según `contract-summary.md` | Prueba de unidad del cliente HTTP |
| NFR6.1 | Cerrar una sesión pide como máximo 3 acciones: escribir la nota, responder Sí/No y pulsar "Completar sesión" | Prueba de punta a punta del flujo W6 |
