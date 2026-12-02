# Simulador FAPI 2.0 Perú: propuesta de prototipos

> Versión 0.1 · 1 de diciembre de 2026 · documento de trabajo.
> Normativa de referencia: [Perfil de Seguridad FAPI 2.0 (Entregable 1, V3)](../../20261124%20-%20Entregable%201%20(V3)%20-%20Perfil%20de%20Seguridad%20FAPI%202.0.md).
> Estilos: [guía de estilos MBC](../../guia-estilos-MBC.md).
> Galería visual para elegir opciones: [prototipos/index.html](../prototipos/index.html).

## 1. Stack propuesto (compatible con GitHub Pages)

| Pieza | Propuesta | Motivo |
|---|---|---|
| Frontend | HTML, CSS y JavaScript en módulos ES, sin compilación | GitHub Pages sirve estáticos; lo exige la guía MBC |
| Criptografía | Web Crypto API del navegador: PKCE S256, firma PS256/ES256 de request object, JARM e ID Token, huella `x5t#S256` | Las firmas y los hashes son reales y se pueden verificar en el panel técnico |
| Actores simulados | ERD, AS, RS y Directorio como módulos JS con un bus de mensajes en el navegador | Se ve cada petición y respuesta sin servidores |
| Persistencia | **Supabase opcional**: grants, registro de eventos y sesiones compartidas, con RLS y solo clave publicable | Permite la actuación conjunta entre dos dispositivos (Realtime) y conservar la auditoría de la demo |
| Sin Supabase | `localStorage` dentro de `try/catch` | Que la demo funcione aunque Supabase no esté disponible |

mTLS no se puede hacer desde un navegador: se simula. La huella del certificado ficticio se calcula de verdad y se compara con el `cnf` del token.

## 2. Flujos y pasos

| # | Flujo | Pasos | Capítulos |
|---|---|---|---|
| 1 | Alta del consentimiento (create) | Inicio en la ERD · Resumen y PAR · Redirección · SCA · Consentimiento · Vuelta, token y APIs | 4.1, 5, 6, 7, 8.4 |
| 2 | Consulta (query) | Mis bancos conectados | 8.3, 8.5 |
| 3 | Ampliar (merge) | Propuesta en la ERD · Confirmación en el banco | 8.5, 8.9 |
| 4 | Reemplazar (replace) | Revisión del nuevo alcance | 8.5 |
| 5 | Revocar desde la ERD | Solicitud · Resultado y propagación | 8.7, 11 |
| 6 | Revocar desde la EPD | Accesos en la banca móvil · Aviso en la ERD | 8.7, 11.3 |
| 7 | Actuación conjunta | Esperando firmas | 8.8 |
| 8 | Escenarios de error | Error en el banco · Error en la ERD (11 escenarios inyectables) | 5.2, Anexo 4 |

## 3. Propuesta por elección

| Elección | Propuesta | Por qué |
|---|---|---|
| Armazón | **B · Diagrama vivo** | Es la única que enseña a la vez qué ve la persona y quién habla con quién. Desde ella se puede pasar al modo presentación (C) con un conmutador |
| Vistas técnicas | **T1, T2, T4 y T5** | T3 (JWT) va dentro de T2 al pulsar un token. T5 muestra los plazos (90 s, 60 s, 20 min, 600 s, 24 h) |
| 1.1 Inicio en la ERD | A · Elegir banco | Patrón conocido; la finalidad se informa en el paso siguiente |
| 1.2 Resumen y PAR | A · Tarjeta resumen | Qué, para qué (literal) y hasta cuándo antes de redirigir (7.2) |
| 1.3 Redirección | B · Navegador visible | Demuestra que solo viajan `client_id` y `request_uri` |
| 1.4 SCA | A · DNI, clave y rostro | Hace visibles `sfa_user` y `amr` |
| 1.5 Consentimiento | A · Todo en una pantalla | Finalidad, permisos, recursos y vigencia de forma diferenciada |
| 1.6 Vuelta y primer uso | B · Datos en uso | Enseña el consumo de APIs con el token ligado al certificado |
| 2.1 Consulta | B · Ficha con vigencia | Punto de entrada a ampliar, reemplazar y revocar |
| 3.1 Ampliar en la ERD | A · Diferencias | Lo autorizado no cambia; se ve qué se añade |
| 3.2 Ampliar en el banco | A · Nuevo resaltado | Coherente con el paso anterior |
| 4.1 Reemplazar | A · Lo que entra y lo que sale | Replace puede retirar permisos |
| 5.1 Revocar en la ERD | A · Hoja de confirmación | `confirmar()` con foco en «Cancelar» (guía MBC) |
| 5.2 Resultado | B · Línea de tiempo | Muestra los tres efectos y el plazo de 5 min |
| 6.1 Banca móvil | A · Por entidad | Un grant por ERD; se revoca uno cada vez |
| 6.2 Aviso en la ERD | A · Notificación | Hace visible el evento |
| 7.1 Firmas | B · Tarjeta por firmante | Evidencia por firmante y regla N-de-M |
| 8.1 Errores | A y B | Son escenarios distintos, no alternativas |
