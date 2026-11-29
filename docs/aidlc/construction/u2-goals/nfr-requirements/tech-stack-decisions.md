# Decisiones de tecnología: U2 metas completas

U2 no agrega tecnología nueva. Corre dentro de la aplicación única que montó U1 y usa su pila tal como está. Cubre lo que piden `requirements.md` y los flujos de `functional-spec.md` con las reglas de `rules.md`, sobre el contrato C2 de `contract-summary.md`.

| Área | Decisión | Por qué |
|---|---|---|
| Lenguaje e interfaz | TypeScript, React y Vite. P2 se carga como un trozo aparte del paquete | Es la misma base del esqueleto, y la carga aparte cuida el límite de 200 KB (NFR5.9) |
| Servidor | Los mismos módulos de la función única de Node.js 22. U2 agrega módulos de metas, hitos, fuentes y lista de espera al servicio Goals | No hay componentes nuevos (`logical-components.md` del esqueleto) |
| Datos | La misma tabla única, sin índices secundarios. Tiene elementos nuevos `WAITLIST#<interestId>` y elementos de índice `GOALSTATUS#<status>#<goalId>`, que se escriben en la misma transacción del cambio de estado | Lectura acotada con lectura inmediata tras la escritura (NFR5.7, NFR3.6), sin costo fijo |
| Validación | Esquemas de zod, como en el esqueleto | Misma validación en el borde (NFR1.14) |
| Pruebas | Vitest, DynamoDB Local y Playwright con axe | Las mismas herramientas y el mismo piso de cobertura (NFR7.2) |

**Alternativas descartadas:**

1. **Consultar todo el prefijo `GOAL#` y filtrar por estado.** Lee los hitos y las fuentes de todas las metas.
2. **Un índice secundario disperso por `status`.** Sus lecturas son eventualmente consistentes. Justo después de pasar una meta a espera, la lista podría no mostrarla todavía.

Los elementos de índice propios dan lectura inmediata y acotada, sin índice extra.
