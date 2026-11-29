# Decisiones de tecnología: U4 avance

U4 no agrega tecnología ni recursos. Usa la pila del esqueleto para lo que piden `requirements.md`, los flujos de `functional-spec.md` y las reglas de `rules.md`, sobre los contratos C2, C4 y C5 de `contract-summary.md`.

| Área | Decisión | Por qué |
|---|---|---|
| Cálculo | Funciones puras en `api/src/domain/progress/`, que reciben las sesiones y `today` y devuelven la planta y los días | El cálculo es determinista y se prueba sin la base de datos (NFR2.19) |
| Datos para el cálculo | Un registro pequeño por sesión completada, `CLOSED#<closedAt>#<sessionId>`, con `closedLocalDay`, `goalMet` y `closedAt`. Se escribe en la transacción del cierre y se lee con una consulta por prefijo | Cumple la lectura fuerte (NFR2.18) y no lee notas (NFR3.11) |
| Fechas | Aritmética sobre `YYYY-MM-DD` con una función propia (días desde una fecha base), sin librerías | Evita los errores del horario de verano (NFR2.21) |
| Ilustraciones | 5 SVG propios, uno por nivel, más una versión marchita, como componentes de React | Sin recursos externos (NFR1.24) y livianos (NFR5.17) |
| Pruebas | Vitest, DynamoDB Local y Playwright con axe | Las mismas herramientas |

**Alternativas descartadas:**

- **El índice secundario por `closedLocalDay` que proponía el esqueleto:** sus lecturas no son inmediatas, así que justo después del cierre el Resultado podría no contar la sesión. Eso choca con NFR2.18.
- **Leer los elementos `SESSION#` completos:** leería las notas de cada sesión, de hasta 90 KB cada una. Eso choca con NFR3.11.
- **Guardar la planta ya calculada:** va contra ADR-002, que pide calcular el avance, y podría quedar desfasada con respecto a las sesiones.
