# Sistema de diseño: My Learning Coach (MVP)

No hay un sistema de diseño previo. Este documento define tokens y componentes propios y simples. Los colores salen del prototipo v3 del Discovery (Q1: tema oscuro). Cumple el contraste que piden NFR4 de `requirements.md` y la lista de `accessibility-checklist.md`.

## Tokens de color

| Token | Valor | Uso | Contraste sobre `bg` |
|---|---|---|---|
| `bg` | `#121218` | Fondo de la app | — |
| `surface` | `#1e1e2a` | Tarjetas y paneles | — |
| `border` | `#3a3a4e` | Bordes de campos y tarjetas | 1,9:1 (decorativo; los campos además llevan etiqueta visible) |
| `text` | `#e4e4ed` | Texto principal | ~15:1 |
| `text-secondary` | `#a0a0b4` | Texto de apoyo | ~7,5:1 |
| `primary` | `#8575ff` | Botón principal, enlaces, foco | ~5,3:1 |
| `on-primary` | `#121218` | Texto sobre botón principal | ~5,3:1 sobre `primary` |
| `success` | `#4ade80` | "Guardado", planta viva, día estudiado | ~11:1 |
| `warning` | `#fbbf24` | "Sin conexión", fecha vencida, planta marchita | ~11:1 |
| `error` | `#ff6b6b` | Errores de carga o validación | ~6,5:1 |
| `focus-ring` | `#8575ff` | Contorno de foco de 2 px | ~5,3:1 |

Regla: ningún estado se comunica solo con color. Cada uno lleva texto o ícono.

## Tipografía

- Familia: la fuente del sistema (`system-ui`). El prototipo v3 usaba una tipografía de marca con licencia propia, que no se reutiliza.
- Tamaños: cuerpo 16 px; texto de apoyo 14 px; títulos h1 24 px, h2 20 px. El reloj del Pomodoro va en 48 px con cifras de ancho fijo.
- Interlineado: 1,5 en el cuerpo.

## Espaciado y forma

- Escala de espaciado: 4, 8, 16, 24, 32 y 48 px.
- Radios: 8 px en botones y campos, 12 px en tarjetas.
- Layout: escritorio desde 1024 px, con una columna central de lectura de 720 px como máximo (Q4).

## Componentes

| Componente | Variantes | Dónde se usa |
|---|---|---|
| Botón | Principal (`primary`), secundario (borde), peligro (borde `error`) | Todas las pantallas |
| Campo de texto | Una línea, área de texto | Meta de hoy, notas, nota de cierre, Metas |
| Desplegable | Con opción "Sin fuentes" | Fuente (Inicio) |
| Tarjeta | Normal, aviso (`warning`) | Meta macro, "dónde me quedé", aviso de sesión a medias |
| Barra de avance | Con porcentaje y "N de M hitos" en texto | Meta macro (Inicio, Resultado) |
| Reloj Pomodoro | Trabajo, Descanso, Descanso largo, En pausa | Sesión activa |
| Indicador de guardado | Guardando..., Guardado, Sin conexión, No se pudo guardar | Sesión activa |
| Lista editable | Hitos (con casilla), fuentes, lista de espera | Metas, Cierre |
| Grupo de opciones | Sí / No | Cierre |
| Ilustración de planta | 5 niveles × viva o marchita | Inicio, Resultado |
| Cuadrícula de días | 21 días (3 semanas) | Resultado |
| Cuadro de confirmación | Confirmar / Cancelar | Descartar sesión, cambiar de meta (Q5) |
| Mensaje de estado | Vacío, error con Reintentar | Todas |

Las especificaciones de cada componente están en `interaction-spec.md`.
