# Manual de pruebas del simulador · cambios del Anexo 12

Este manual sirve para comprobar que el Simulador FAPI 2.0 Perú cumple el **Anexo 12, Especificaciones técnicas del Perfil de Seguridad**. Cada caso indica:

- dónde se ejecuta;
- los pasos;
- el resultado esperado;
- el apartado del Anexo que lo exige.

Solo cubre lo que el Anexo 12 cambió respecto del perfil v1.0.0. Los controles que ya estaban en el perfil (PAR, PKCE, request_uri, mTLS…) se prueban con los escenarios de error de la portada.

Orden de precedencia aplicado: **Perfil (Anexo 9) > Anexo 12 > YAML** de la SBS.

## 1. Preparación

| Entorno | URL |
|---|---|
| Publicado | https://rescapa.github.io/fapi-simulator/ (consola: `apis.html`) |
| Local | `python servidor.py` en la carpeta del simulador y `http://localhost:8765/` |

- Ejecuta cada caso en los dos modos de la cabecera, **«Entidades en este navegador»** y **«Entidades en la nube»**, salvo que el caso diga otra cosa. El resultado debe ser el mismo.
- Antes de cada caso, «Reiniciar» en el simulador o «Nueva sesión» en la consola.
- **Datos de prueba.** Lucía Ramos, DNI 45678912 (documentType `01`). Su empresa es Comercial Lima SAC: regla de 2 de 3 apoderados, con Jorge Paz (DNI 40112233) como segundo apoderado.
- **Dónde ver los detalles técnicos:**
  - en el simulador, en el panel técnico (diagrama, peticiones HTTP, JWT decodificados y comprobaciones con su capítulo);
  - en la consola, en las pestañas de la respuesta y en «Firma y mTLS».
- **Columna «Dónde»:**
  - **S**: simulador;
  - **C**: consola de APIs;
  - **A**: solo la suite automática (ver §9). Esos casos necesitan adelantar el reloj simulado o forzar estados que la interfaz no expone.

## 2. Firma de mensajes HTTP (Anexo 12 · I.9 y IV.5)

| ID | Dónde | Pasos | Resultado esperado |
|---|---|---|---|
| F-01 | C | **Solicitud PAR** → Enviar. Abre la cabecera `Signature-Input` de la petición. | `tag="sfa-pe-request"`. Componentes en este orden: `@method`, `@target-uri`, `x-fapi-interaction-id`, `content-digest`. Parámetros `created` y `keyid`, sin `alg`. |
| F-02 | C | Haz un recorrido completo hasta una API de cuentas (PAR → Autorización → Canje → **Listado de cuentas**) y abre la petición. | Componentes `@method`, `@target-uri`, `x-fapi-interaction-id`, `authorization`, `x-sfa-user-initiated`, en ese orden. Sin `content-digest`, porque no hay cuerpo. |
| F-03 | C | En F-02, abre la respuesta del RS. | `tag="sfa-pe-response"`. Componentes `@status`, `x-fapi-interaction-id`, `content-digest`, `@method;req`, `@target-uri;req`. La consola indica que la firma verifica con el JWKS de la EPD. |
| F-04 | C | En una API de datos, pestaña «Firma y mTLS»: quita la firma HTTP y envía. | `401` con ErrorResponse `invalid_signature`. |
| F-05 | S | Opción «Alta del consentimiento», escenario «Petición a la API sin firma HTTP» (`#alta/sin-firma-http`). | `401 invalid_signature` y Finanzia no recibe datos. |
| F-06 | A | Altera `x-sfa-user-initiated` o `x-fapi-interaction-id` después de firmar. | `401 invalid_signature`. |
| F-07 | A | Firma sin cubrir `x-sfa-user-initiated`. | `401 invalid_signature`. |
| F-08 | S, C | Mira la respuesta de cualquier petición. | Devuelve el `x-fapi-interaction-id` recibido. Si la petición no lo traía, devuelve uno generado. |

## 3. Metadatos del AS (Anexo 12 · I.9.1 y II.4.1)

| ID | Dónde | Pasos | Resultado esperado |
|---|---|---|---|
| M-01 | C | **AS · Descubrimiento → Metadata del AS** → Enviar. | La petición no va firmada. La respuesta sí: `tag="sfa-pe-response"`, verificada con el JWKS de la EPD. |
| M-02 | C | Revisa el cuerpo de M-01. | Sin `introspection_endpoint`. Con: `grant_management_action_required: false`, `scopes_supported`, `grant_types_supported`, `require_signed_request_object`, `authorization_response_iss_parameter_supported` y los 9 `claims_supported`. |
| M-03 | C | En el mismo cuerpo, busca `sfa_pre_grant_endpoint`. | Aparece en la raíz y en `mtls_endpoint_aliases`. |
| M-04 | S | «Alta del consentimiento», paso de descubrimiento: abre las comprobaciones de la ERD. | «Verifica la firma HTTP de la respuesta» en verde, antes de usar ningún endpoint. |
| M-05 | C | **JWKS del AS** → Enviar. | La respuesta no va firmada: el JWKS solo podría verificarse con sus propias llaves. |
| M-06 | A | Altera el cuerpo de los metadatos en tránsito. | La firma no verifica y la ERD no sigue. |

## 4. Token y Grant Management (Anexo 12 · II.6.6 y II.7.3)

| ID | Dónde | Pasos | Resultado esperado |
|---|---|---|---|
| T-01 | C | **Canje del código (PKCE)** tras una autorización. | La respuesta trae `grant_id` y `authorization_details`. |
| T-02 | C | **Renovación (refresh_token)**. | Trae `grant_id` (el mismo) y `authorization_details`. |
| T-03 | C | Revocación: PAR con `"scope": "openid grant_management_revoke"` y el `grant_id`, autorización y canje. | El token trae el `grant_id` del grant a revocar, sin `refresh_token` ni `authorization_details`. |
| T-04 | C | En «Request object» del PAR, pon dos objetos de types distintos, uno con `recurringIndicator: true` y otro con `false`. | `400 invalid_authorization_details`: el grant no puede mezclar recurrencias, aunque los types sean distintos. |
| T-05 | A | Haz un merge que añade un objeto con recurrencia distinta a la del grant. | `400 invalid_authorization_details`. |
| T-06 | C | **Consulta de un grant** con un `grant_id` inventado. | `404 invalid_grant_id`. |

## 5. Errores de las APIs de datos (Anexo 12 · IV.7)

Todos los errores del RS usan `{"errors":[{"code","title","detail"}],"meta":{"requestDateTime"}}`, con la hora en `-05:00` y sin el campo `error` de OAuth.

| ID | Dónde | Pasos | Resultado esperado |
|---|---|---|---|
| E-01 | C | En una API de cuentas, «Cabeceras»: borra `x-sfa-user-initiated`. | `400`, `code` `invalid_request`. |
| E-02 | C | **Movimientos** con `fromTransactionDate=11-2026`. | `400 invalid_request`. |
| E-03 | C | **Movimientos** con `fromTransactionDate` posterior a `toTransactionDate`. | `422 invalid_date_range`. |
| E-04 | C | **Movimientos** con `fromTransactionDate=2020-01-01`. | `422`: más de 36 meses de profundidad. |
| E-05 | C | **Movimientos** con `pageSize=0`. | `400 invalid_request`. |
| E-06 | C | Borra la cabecera `Authorization`. | `401` sin cuerpo, con `WWW-Authenticate: Bearer`. |
| E-07 | A | `Accept: text/html`. | `406 not_acceptable`. |
| E-08 | A | `POST` a una ruta de datos. | `405 method_not_allowed` con `Allow: GET`. |

## 6. Frecuencia de los accesos automáticos (Anexo 12 · IV.6)

`frequency` admite solo `FREQ` (de `SECONDLY` a `YEARLY`) e `INTERVAL` de 1 a 9999.

- **Periodo.** Es un bloque de unidades calendario en hora de Lima, contado desde la unidad que contiene el `validFrom`. La semana va de lunes a domingo.
- **Acceso.** Es el recorrido completo de los endpoints y recursos de un objeto de `authorization_details`.
- **Repetir consultas.** Se permite hasta completar el recorrido, hasta 60 minutos o hasta el fin del periodo, lo que ocurra antes.

| ID | Dónde | Pasos | Resultado esperado |
|---|---|---|---|
| Q-01 | C | En «Request object», pon `"frequency": "FREQ=HOURLY;INTERVAL=6"` en un objeto recurrente. | PAR `201`. |
| Q-02 | C | Pon `"frequency": "FREQ=WEEKLY;BYDAY=MO"`. | `400 invalid_authorization_details`. |
| Q-03 | C | Pon `frequency` en un objeto con `recurringIndicator: false`. | `400 invalid_authorization_details`. |
| Q-04 | C | Tras el canje, en «Cabeceras» pon `x-sfa-user-initiated: false`. Llama dos veces a **Listado de cuentas**. | `200` las dos veces: puede repetir mientras el recorrido no está completo. |
| Q-05 | C | Sigue con `false` y llama a cada endpoint que habilitan las actions, para cada cuenta, hasta la última página. Después, una consulta más. | `429` con `code` `frequency_exceeded` y `Retry-After` hasta el inicio del periodo siguiente. |
| Q-06 | C | Repite la última consulta con `x-sfa-user-initiated: true`. | `200`: los accesos iniciados por el usuario no se limitan. |
| Q-07 | A | WEEKLY con `validFrom` el miércoles 9/12/2026. | Periodo del lunes 7 a las 00:00 al lunes 14 a las 00:00, hora de Lima. Este es el ejemplo del Anexo. |
| Q-08 | A | HOURLY;INTERVAL=6, MONTHLY y MONTHLY;INTERVAL=3. | Bloques de 6 h desde la hora del `validFrom`. Mes natural en hora de Lima: el 31/12 a las 23:59 sigue en diciembre. Trimestres desde el mes del `validFrom`. |
| Q-09 | A | Recorrido completo y reloj al periodo siguiente. | La primera consulta automática da `200`. |
| Q-10 | A | Acceso sin completar a los 61 minutos de su inicio. | `429` (ventana de 60 minutos), salvo que el periodo ya haya cambiado. |

## 7. Actuación conjunta y `/pre-grants` (Anexo 12 · II.9 y III.3.7)

La consola no simula la actuación conjunta: estos casos se hacen en el simulador, opción **«Actuación conjunta»** (`#conjunta/normal`).

| ID | Dónde | Pasos | Resultado esperado |
|---|---|---|---|
| P-01 | S | Lucía elige la entidad, se autentica y firma. Revisa el JARM que recibe Finanzia. | `error=sfa_authorization_pending` y `sfa_pre_grant_id` (`pgr_…`), sin `code`. No existe todavía ningún grant. |
| P-02 | S | Pantalla de Finanzia «Faltan firmas de la empresa» y su `GET /pre-grants/{id}?client_id=…`. | `200 AwaitingAuthorisation`, con `expires_at` = `created_at` + 24 h. La respuesta va firmada (`sfa-pe-response`), con `Cache-Control: no-store`. No dice quién firmó ni cuántas firmas faltan. |
| P-03 | S | Jorge firma. Con las entidades en la nube, usa «Firmar desde un móvil real» y escanea el QR. | Finanzia pasa sola a la consulta: `200 Authorised` con un `code`. |
| P-04 | S | Canje del código. | `200` con `grant_id` y `authorization_details`. El grant se crea en este momento. El `sub` del ID Token es el de Lucía, que inició la solicitud. |
| P-05 | A | Consulta `/pre-grants` dos veces en `Authorised`. | Cada consulta da un código nuevo. El anterior queda inválido: `400 invalid_grant` al canjearlo. |
| P-06 | A | Consulta tras emitir los tokens. | `Authorised`, sin `code`. |
| P-07 | S | Escenario «Un apoderado rechaza la firma» (`#conjunta/firma-rechazada`). | `/pre-grants` → `Rejected`, sin `code` ni grant. Finanzia muestra que la empresa no autorizó. |
| P-08 | S | Escenario «Firmas conjuntas fuera de plazo» (`#conjunta/firmas-vencidas`). | `/pre-grants` → `Expired`, sin `code` ni grant. |
| P-09 | A | Una firma después del vencimiento. | No reabre la solicitud: sigue en `Expired`. |
| P-10 | A | Firmas completas, pero 24 h sin canjear. | `Expired`, sin `code` ni grant. |
| P-11 | A | `pre_grant_id` inexistente o de otro cliente. | `404 invalid_request` «Solicitud no encontrada.» |
| P-12 | S | Escenarios normal y «Un apoderado rechaza la firma»: en el paso «Finanzia consulta el resultado», mira el móvil de Lucía antes de pulsar «Consultar el estado». Después, púlsalo. | Antes: aviso «Estado sin actualizar» (la entidad no avisa a Finanzia) y, bajo «Estado en la consulta anterior», `AwaitingAuthorisation` con la hora de esa consulta, que no cambia aunque avance el reloj. Después: `Authorised` con canje y datos, o `Rejected` con «La empresa no autorizó el acceso». |

## 8. Eventos (Anexo 12 · V.5)

| ID | Dónde | Pasos | Resultado esperado |
|---|---|---|---|
| V-01 | S | «Revocar desde Finanzia» (`#revocar-erd/normal`). Abre el SET entregado a `POST /events`. | `typ` `secevent+jwt`, `sub_id` opaco y evento `urn:sfa:pe:events:grant-revoked` con `client_id` e `initiating_entity: user`. Acuse `202`. |
| V-02 | S | «Revocar desde la banca» (`#revocar-epd/normal`). | El mismo evento, con `client_id` e `initiating_entity`. La ERD marca el grant como revocado. |

## 9. Suite automática

La suite de regresión del simulador ejecuta todos los casos marcados como **A**, y también la mayoría de los demás, contra el mismo código del AS y del RS (`core/`). La última ejecución pasó **87 de 87** comprobaciones. Es la referencia para los casos que necesitan mover el reloj simulado: calendario de `frequency`, ventana de 60 minutos y plazos de 24 h.

Las pruebas de interfaz, en local y en la nube, recorren las opciones de la portada y los pasos de la consola. La firma remota recorre la firma y el rechazo desde un segundo dispositivo con `firma.html`.

### 9.1 Ejecución en la nube (2026-12-18)

Se ejecutó todo el manual contra el simulador publicado, con las entidades en la Edge Function `banco`.

- **Suite en la nube.** La suite corre dentro de la página publicada en modo nube. Cada operación del AS y del RS va a la Edge Function por la misma fachada que usa la app (`core/banco.js`). El desfase del reloj simulado viaja con cada llamada, así que los casos de calendario y de plazos también se ejecutan en la nube.
- **Comprobaciones de la interfaz.** La prueba de interfaz comprueba que cada paso termina sin errores. Los valores concretos de cada caso los comprueba la suite, con las mismas operaciones.

| Ejecución | Casos del manual | Resultado |
|---|---|---|
| Suite de regresión en la nube | Todos los **A**, más las comprobaciones de detalle de F, M, T, E, Q, P y V | 87/87 |
| Interfaz en modo nube | Los **S**: todas las opciones y escenarios de error, incluidos `conjunta/normal`, `firma-rechazada` y `firmas-vencidas`. También el recorrido de la consola (metadatos, PAR, autorización, canje, cuentas, saldos, movimientos, Grant Management y acceso automático repetido) | 40 OK, sin errores de página |
| Firma desde un segundo dispositivo | P-03 y P-04: Jorge firma en `firma.html`. Finanzia pasa sola a `/pre-grants` por Realtime, recibe `Authorised`, canjea y obtiene los datos de la empresa | OK |
| Rechazo desde un segundo dispositivo | P-07: Jorge rechaza. `/pre-grants` responde `Rejected` y Finanzia muestra el mensaje | OK |
| JWKS de la función | M-05: la respuesta no lleva firma | OK |

Diferencia conocida del modo nube: en V-01 el acuse `202` del evento llega **sin firma**. La clave de Finanzia vive en el navegador, como se explica en el README. El resto del SET se cumple igual que en local: `typ`, `sub_id` opaco, `client_id` e `initiating_entity: user`.

### 9.2 Ejecución en local (2026-12-18)

Se ejecutó el manual con las entidades en el navegador. El simulador se sirvió con `python servidor.py` y se abrió en `http://127.0.0.1:8765/`, porque el servidor solo escucha en IPv4 y `localhost` puede resolver a IPv6.

| Ejecución | Casos del manual | Resultado |
|---|---|---|
| Suite de regresión en local | Todos los **A**, más las comprobaciones de detalle de F, M, T, E, Q, P y V | 87/87 |
| Interfaz en modo local | Los mismos **S** y el mismo recorrido de la consola que en la nube | 39 OK, sin errores de página |

- **Misma cobertura que en la nube.** La interfaz tiene una comprobación menos que en la nube: la de conexión, que solo existe en modo nube.
- **V-01.** En local, el acuse `202` del evento sí va firmado, porque la clave de Finanzia está en el mismo navegador que las entidades.
- **No aplican en local.** La firma y el rechazo desde un segundo dispositivo (P-03 y P-07 con `firma.html`) y el JWKS de la Edge Function (M-05) solo existen en modo nube. Están cubiertos en §9.1.

### 9.3 Firma conjunta con dos móviles reales (2026-12-18)

Se ejecutó a mano la actuación conjunta del §7 con dos móviles físicos y las entidades en la nube, desde el simulador publicado.

1. En el primer móvil, Lucía abrió `#conjunta/normal`, se autenticó y firmó. Después pulsó «Firmar desde un móvil real».
2. En el segundo móvil, Jorge Paz abrió el enlace de un solo uso (QR), se autenticó con su DNI y firmó.

| Casos | Resultado |
|---|---|
| P-01 y P-02: JARM `sfa_authorization_pending` y `/pre-grants` en `AwaitingAuthorisation` en el móvil de Lucía | OK |
| P-03: el móvil de Lucía pasa solo a la consulta de `/pre-grants` (Realtime) y recibe `Authorised` | OK |
| P-04: canje del código, grant creado y datos de la empresa | OK |

También se ejecutó el rechazo con los dos móviles. Lucía firmó en el primer móvil y pulsó «Firmar desde un móvil real». En el segundo, Jorge abrió el enlace, se autenticó y rechazó.

| Casos | Resultado |
|---|---|
| P-07: el móvil de Lucía pasa solo a la consulta de `/pre-grants`. Al pulsar «Consultar el estado» recibe `Rejected` y el mensaje de que la empresa no autorizó el acceso | OK |

Hasta que se pulsa «Consultar el estado», el móvil de Lucía sigue mostrando `AwaitingAuthorisation`, el resultado de la última consulta de Finanzia, con el aviso «Estado sin actualizar» y la hora de esa consulta. Es lo esperado: la entidad no avisa a la ERD cuando se resuelven las firmas, y Finanzia solo conoce el estado al consultar `/pre-grants`.

En el primer intento, el móvil de Lucía no pasó a la consulta. Realtime no reenvía los avisos que se pierden con la pantalla bloqueada o sin red. Desde 8b0610b, mientras espera, la página también lee las acciones pendientes: al suscribirse, al volver a primer plano, al recuperar la red y cada 10 s. Para comprobarlo, bloquea el móvil de Lucía mientras Jorge firma o rechaza: al desbloquearlo pasa a la consulta en 10 s como mucho.

### 9.4 Aviso de estado sin actualizar en el simulador publicado (2026-12-19)

Se comprobó P-12 (commit 135816d) en el simulador publicado, con Jorge simulado en la misma pantalla:

| Escenario | Entidades en el navegador | Entidades en la nube |
|---|---|---|
| Normal: Jorge firma | OK | OK |
| «Un apoderado rechaza la firma» | OK | OK |

En las cuatro ejecuciones, el aviso y la hora de la consulta anterior aparecen antes de pulsar «Consultar el estado», el resultado posterior es el esperado y no hay errores en la página.

## 10. Interpretaciones aplicadas

Si la SBS aclara alguno de estos puntos, hay que revisar los casos afectados:

| Tema | Criterio del simulador | Casos |
|---|---|---|
| Ventana de un acceso automático | 60 minutos, como dice el Anexo 12 · IV.6. Es una sola constante. | Q-10 |
| Contador de frecuencia | Por objeto (`type` y `purpose`), no por grant. | Q-04 a Q-10 |
| `Authorised` tras emitir tokens | Sin `code`, como dice el texto del Anexo. El `if/then` del YAML lo exigiría. | P-06 |
| `/pre-grants` fuera de la consola | Solo en el simulador y en la especificación OpenAPI del AS. | §7 |
| `/.well-known` público de la Edge Function | Sin firma. El simulador no lo usa: obtiene los metadatos por la operación firmada. | M-01 |
