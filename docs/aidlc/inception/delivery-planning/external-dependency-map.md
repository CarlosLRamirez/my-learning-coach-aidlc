# Mapa de dependencias externas: My Learning Coach (MVP)

Un **Bolt** es una pasada de construcción sobre una parte del trabajo que termina en algo que funciona (ver `bolt-plan.md`).

La app no se conecta con sistemas externos (`requirements.md`). Las únicas dependencias externas son accesos que prepara el autor (Q4).

| Dependencia | Dueño | Cuánto toma | Bloquea | Si se atrasa |
|---|---|---|---|---|
| Repositorio git privado (por ejemplo, GitHub) con rama `main`, conectado a la carpeta del proyecto | El autor, con instrucciones del asistente | ~15 min | B1 | B1 avanza en local con git, pero no se puede fusionar ni desplegar hasta tenerlo |
| Acceso para desplegar en la cuenta de AWS sin credenciales en el código (un rol o secretos del pipeline, `team-practices.md`) | El autor, con instrucciones del asistente | ~30 min | B1 (despliegue) | B1 se construye y se prueba en local; el punto de control del esqueleto espera al despliegue real |
| Alerta de gasto de 5 USD/mes en la cuenta de AWS | El autor, con instrucciones del asistente | ~10 min | B1 (definición de terminado) | B1 no se da por terminado sin ella |
| Servicio de inicio de sesión gestionado y almacén de datos en la cuenta | Se crean desde el código de infraestructura de B1 | Parte de B1 | B1 | — |
