# Flujo de usuario: My Learning Coach (MVP)

Flujos sobre las pantallas de `wireframes.md`. Siguen el orden de valor de `scope-document.md` y el mapa de flujo de valor de `intent-backlog.md`. La métrica que los guía viene de `intent-statement.md`: retomar una sesión tras una pausa en menos de 2 minutos.

## Flujo principal: una sesión de estudio

```mermaid
flowchart TD
    A["Abrir la app"] --> B{"Hay meta macro?"}
    B -- No --> M["P2 Metas: crear meta macro"]
    M --> C
    B -- Si --> R{"Hay sesion a medias?"}
    R -- Si --> AV["P1 Inicio con aviso"]
    AV -- Retomar --> S
    AV -- Cerrarla ahora --> K
    R -- No --> C["P1 Inicio: ver meta macro y donde me quede"]
    C --> D["Escribir meta de hoy y elegir fuente"]
    D --> S["P3 Sesion activa: Pomodoro y notas"]
    S --> K["P4 Cierre: nota obligatoria y meta cumplida"]
    K --> F["P5 Resultado: avance, planta y dias"]
    F --> C
```

<!-- Text fallback: Al abrir la app, si no hay meta macro se va a Metas para crearla y luego al Inicio. Si hay una sesión a medias, el Inicio muestra un aviso: Retomar lleva a la Sesión activa y Cerrarla ahora lleva al Cierre. Si no, el Inicio muestra la meta macro y "dónde me quedé"; se escribe la meta de hoy, se elige fuente, se inicia la Sesión activa, luego el Cierre con nota obligatoria, luego el Resultado, y de vuelta al Inicio. -->

| Paso | Pantalla | Acción | Respuesta |
|---|---|---|---|
| 1 | P1 Inicio | Abrir la app | Muestra meta macro, fecha límite, avance y "dónde me quedé" |
| 2 | P1 Inicio | Escribir la meta de hoy y elegir fuente | Se activa "Iniciar sesión de estudio" |
| 3 | P3 Sesión activa | Iniciar sesión | Arranca el Pomodoro (ciclo 1 de 4) y se abren las notas |
| 4 | P3 Sesión activa | Estudiar y tomar notas | Las fases cambian solas; las notas se guardan solas |
| 5 | P4 Cierre | "Terminar sesión" | Pide la nota de cierre y si se cumplió la meta |
| 6 | P5 Resultado | "Completar sesión" | Muestra tiempo real, avance, planta y días estudiados |
| 7 | P1 Inicio | "Volver al inicio" | La nota de cierre queda como "dónde me quedé" para la próxima vez |

**Resultado esperado:** la sesión queda registrada y la próxima vez el inicio dice dónde te quedaste.

## Flujo: retomar una sesión interrumpida

| Paso | Pantalla | Acción | Respuesta |
|---|---|---|---|
| 1 | P1 Inicio | Abrir la app tras cerrarla a mitad de sesión | Aviso "Tienes una sesión a medias" |
| 2a | P3 Sesión activa | "Retomar" | Vuelve con la meta, las notas y el tiempo guardados |
| 2b | P4 Cierre | "Cerrarla ahora" | Pide la nota de cierre para terminarla |

## Flujo: primera vez

| Paso | Pantalla | Acción | Respuesta |
|---|---|---|---|
| 1 | P1 Inicio | Abrir la app sin datos | "Aún no tienes una meta macro" con "Crear meta macro" |
| 2 | P2 Metas | Escribir nombre, definición de terminado y fecha límite | Queda como meta macro activa |
| 3 | P1 Inicio | Volver al inicio | Listo para escribir la primera meta de hoy |

## Flujo: cambiar de meta macro

| Paso | Pantalla | Acción | Respuesta |
|---|---|---|---|
| 1 | P2 Metas | "Activar" un interés de la lista de espera | Pide confirmar que la meta actual pasa a la lista de espera |
| 2 | P2 Metas | Confirmar | El interés queda como meta macro activa |

## Caminos de error

| Condición | Qué se ve | Cómo se sale |
|---|---|---|
| Falta la meta de hoy | El botón de iniciar está desactivado con el motivo en texto | Escribir la meta |
| Falta la nota de cierre | "Escribe al menos una línea para cerrar la sesión." | Escribir la nota |
| No se pudieron cargar o guardar los datos | "No pude cargar tus datos." con Reintentar | Reintentar |

## Arquitectura de información

```
Inicio (P1)
  |-- Metas (P2)
  |     |-- Meta macro activa
  |     |-- Fuentes
  |     |-- Lista de espera
  |-- Sesion activa (P3)
        |-- Cierre (P4)
              |-- Resultado (P5) --> Inicio
```

<!-- Text fallback: Inicio es el centro. De él salen Metas (con meta macro activa, fuentes y lista de espera) y Sesión activa, que lleva a Cierre, luego a Resultado y de vuelta al Inicio. -->

## Assumptions & Open Questions

None.
