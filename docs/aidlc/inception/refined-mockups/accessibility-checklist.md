# Lista de accesibilidad: My Learning Coach (MVP)

Nivel objetivo: lo básico de WCAG 2.1 AA (NFR4 de `requirements.md`, Q5 de los bocetos iniciales en `wireframes.md`). Aplica a las pantallas de `mockups.md` y a los componentes de `interaction-spec.md`. Cada punto se comprueba en Construcción. Las pruebas automáticas siguen `team-practices.md`: se escriben después del código y se ejecutan antes de fusionar.

## Perceptible

- [ ] El texto normal tiene un contraste de al menos 4,5:1 (texto `#e4e4ed` sobre `#121218`, ~15:1).
- [ ] Los botones, campos y la ilustración de la planta tienen al menos 3:1 frente al fondo.
- [ ] Ningún estado depende solo del color: guardado, sin conexión, error, planta marchita, día estudiado y fecha vencida llevan texto o forma.
- [ ] La ilustración de la planta tiene una descripción en texto con su nivel y estado.
- [ ] La cuadrícula de días se puede leer como tabla, y cada celda dice su fecha y si fue estudiado.
- [ ] Nada parpadea más de 3 veces por segundo.

## Operable

- [ ] Todo se usa solo con teclado: entrar, crear metas, iniciar, pausar, tomar notas, cerrar, descartar y confirmar (AC4.1.5).
- [ ] El contorno de foco es visible (2 px, `#8575ff`) en todos los elementos interactivos.
- [ ] El orden de tabulación sigue el orden visual de cada pantalla.
- [ ] El cuadro de confirmación retiene el foco, se cierra con Escape y, al cerrarse, devuelve el foco al botón que lo abrió.
- [ ] El Pomodoro se puede pausar en cualquier momento (no hay límite de tiempo que no se pueda detener).
- [ ] Los elementos interactivos miden al menos 44 × 44 px.

## Comprensible

- [ ] La página declara su idioma (`lang="es"`).
- [ ] Cada campo tiene una etiqueta visible encima, no solo un texto de ejemplo dentro.
- [ ] Los errores se dicen en texto junto al campo, con cómo corregirlos (por ejemplo "Escribe al menos una línea para cerrar la sesión.").
- [ ] Un botón desactivado explica por qué en texto visible.
- [ ] Las acciones delicadas piden confirmación y dicen qué va a pasar.

## Robusto

- [ ] Se usan elementos HTML nativos (botones, campos, tablas) antes que roles ARIA.
- [ ] Los encabezados siguen un orden: un h1 por pantalla y h2 por sección.
- [ ] Cada pantalla tiene las regiones `header` y `main`.
- [ ] Los mensajes de estado se anuncian con `aria-live="polite"`: el cambio de fase, "Sin conexión" y "No se pudo guardar".
- [ ] Se respeta `prefers-reduced-motion`.

## Cómo se comprueba

1. Un análisis automático de accesibilidad en cada pantalla, dentro de las pruebas que se ejecutan antes de fusionar.
2. Una prueba manual con teclado de la sesión completa (P0 → P5).
3. Una lectura con VoiceOver (macOS) de P1, P3 y P5.
4. Un zoom al 200 % sin perder contenido.
