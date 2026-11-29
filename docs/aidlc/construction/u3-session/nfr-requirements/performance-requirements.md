# Requisitos de rendimiento: U3 sesión completa

Este documento deriva de NFR5 y NFR6 de `requirements.md`, de los flujos W13 a W16 de `functional-spec.md` y de las reglas BR9 a BR11 de `rules.md`. Usa los tiempos de espera del contrato C3 de `contract-summary.md`. La tecnología está en `tech-stack-decisions.md`.

U3 hereda del esqueleto sus límites: el Inicio carga en 3 s o menos, la API responde en 500 ms (p95), el paquete pesa como máximo 200 KB y cada petición espera como máximo 10 s.

## Requisitos

| ID | Requisito | Cómo se verifica |
|---|---|---|
| NFR5.10 | Cada cambio se guarda en 5 s o menos (BR10.1). Los cambios seguidos se agrupan en como máximo 1 guardado cada 5 s mientras se escribe, unos 12 por minuto. El estado del reloj se guarda solo al cambiar de fase, al pausar y al reanudar. El cálculo de peticiones está en NFR3.8 | Prueba de la interfaz con temporizadores falsos: 60 s escribiendo producen como máximo 12 guardados |
| NFR5.11 | El reloj del Pomodoro se desvía como máximo 1 s por cada fase de 25 min, aunque la pestaña quede en segundo plano. Se calcula con un reloj monotónico, no contando ticks | Prueba de la interfaz que simula ticks irregulares |
| NFR5.12 | Retomar abre P3 en 3 s o menos con una conexión doméstica normal. Usa una sola lectura (`GET /api/sessions/active`) más el búfer local | Prueba de punta a punta |
| NFR5.13 | Lo que U3 agrega al paquete principal pesa como máximo 10 KB comprimidos, sin contar el sonido, que se carga aparte y pesa como máximo 20 KB | Comprobación de tamaño del pipeline |
| NFR6.3 | Terminar sigue llevando a P4 sin pasos extra. Esperar a que se envíe el búfer no suma acciones del usuario | Prueba de punta a punta: el cierre sigue en 3 acciones |
