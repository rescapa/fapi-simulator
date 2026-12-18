# Simulador FAPI 2.0 Perú

**Publicado en https://rescapa.github.io/fapi-simulator/**

Simulador visual de los flujos del Perfil de Seguridad FAPI 2.0 del Sistema de Finanzas Abiertas del Perú: **PAR, RAR y Grant Management**. La usuaria elige entre tres entidades ficticias (un banco, una caja y una financiera), cada una con su propio AS y sus datos. El simulador muestra a la vez la parte funcional (un móvil con la app de Finanzia, la ERD, y la de la entidad) y la técnica (diagrama de secuencia, peticiones HTTP, JWT decodificados, comprobaciones con su capítulo y relojes). La **consola de APIs** permite además invocar cada endpoint como en Postman, ver sus especificaciones OpenAPI y descargar la colección y los YAML (ver [Consola de APIs](#consola-de-apis)).

Normativa de referencia (carpeta superior):

- **Perfil de Seguridad FAPI 2.0 Perú v1.0.0**, tal como está publicado en el Confluence de la SBS (2026-12-10): `20261124 - Entregable 1 (V3) - Perfil de Seguridad FAPI 2.0.md`, regenerado desde Confluence, con las figuras en `media-fapi-confluence/`.
- **Especificación de la API de Cuentas** (SFA-API-CTA, borrador 1.0.0, 2026-11-27): `Especificacion API de Cuentas (SFA-API-CTA).md` y `sfa-accounts-v1.0.0.yaml`. El simulador toma de ella **solo los esquemas de petición y respuesta** de las APIs de cuentas. Rutas, consentimiento (RAR con actions y purpose) y errores siguen el Perfil, porque la especificación discrepa de él: usa `urn:sfa:pe:data:accounts:v1` con `datatypes` y `privileges`, la ruta `current-overdraft-limit` y errores con otro formato.

Estilos: `guia-estilos-MBC.md`.

## Cómo usarlo

- **En local:** desde esta carpeta, `python servidor.py` (igual que `python -m http.server 8765`, pero sin caché) y abrir `http://localhost:8765/`. Los módulos ES no funcionan abriendo el archivo con doble clic.
- **En GitHub Pages:** el repositorio `rescapa/fapi-simulator` publica la rama `main` desde la raíz (sin compilación; `.nojekyll` evita el procesado de Jekyll). Cada `git push` a `main` actualiza la web en uno o dos minutos. El dominio `rescapa.github.io` debe estar en los *Hostnames* del widget de Turnstile.
- Se entra por una **portada** con tres columnas según quién actúa (dar un consentimiento, gestionar desde Finanzia, gestionar desde la banca), la sección «Para desarrolladores» y, plegado debajo, «Probar errores». Cada opción es independiente y se abre en el simulador.
- El botón **«APIs»** de la cabecera abre la [consola de APIs](#consola-de-apis) (`apis.html`) desde cualquier pantalla.
- La barra del simulador es una sola fila: Inicio, opción actual, progreso de pasos y Anterior / Siguiente / Reiniciar. «Ajustes» reúne el escenario de error, «Partir de» (Ejemplo o Los míos), «Vaciar» y dónde se ejecutan las entidades. Si hay un escenario de error activo, la barra lo indica.
- Enlace directo a una opción y escenario: `#alta/uri-caducado`, `#revocar-erd/normal`, etc. `#inicio` (o sin `#`) abre la portada.
- Teclado: flecha derecha avanza y flecha izquierda retrocede. «Modo presentación» oculta el panel técnico y amplía el móvil.
- En las opciones de gestión, «Partir de» elige entre **Ejemplo** (uno por entidad, autorizado hace 40 días) y **Los míos**: todos los creados en «Alta» o «Actuación conjunta» (hasta 12, en cualquier entidad y de Lucía o de su empresa), con los cambios posteriores. «Vaciar» los borra.
  - Desde Finanzia, «Entidades conectadas» lista esos consentimientos agrupados por entidad y la usuaria elige cuál consultar, ampliar, reemplazar o revocar (los tres últimos, solo si está autorizado).
  - Desde la banca, el primer paso es elegir la entidad: cada banca muestra solo los consentimientos dados en ella, junto a los de otras apps ficticias.
  - Los cambios (ampliar, reemplazar, revocar desde Finanzia o desde la banca) se guardan sobre cada consentimiento: en este navegador en modo local, y como copias del mundo en Supabase con las entidades en la nube.

## Entidades y datos dinámicos

En el primer paso del alta la usuaria elige su entidad entre las tres habilitadas en el Directorio (`core/entidades.js`). Desde ahí todo es de esa entidad: Directorio, metadata, issuer y URL del AS, clave de firma (un `kid` por entidad), `sub` de la usuaria, productos, saldos, movimientos y límites.

| Entidad | Tipo | Productos de Lucía | Productos de Comercial Lima SAC | Particularidad |
|---|---|---|---|---|
| Banco Andino | Banco | Ahorros, Corriente (con sobregiro), CTS, Visa Clásica | Corriente empresarial, Recaudadora, Visa Empresarial | — |
| Caja Sol | Caja municipal | Ahorro Sol, Depósito a plazo, CTS, Mastercard Sol | Corriente MYPE, Mastercard Negocios | — |
| Financiera Inti | Financiera | Ahorro Inti, CTS | Cuenta negocio | No emite tarjetas: su AS solo publica el type de cuentas y Finanzia adapta la solicitud RAR y la finalidad |

Los productos que se ofrecen dependen del titular (persona en el alta, empresa en la actuación conjunta) y el AS solo acepta identificadores de esa entidad y ese titular. Las APIs devuelven los datos de los productos consentidos, y Finanzia solo llama a las de los tipos consentidos.


## Entidades en la nube (Supabase)

Si `config.js` tiene la configuración de Supabase, el AS y el RS de las tres entidades se ejecutan en la Edge Function `banco` y no en el navegador. La cabecera indica el modo («Entidades en la nube» o «Entidades en este navegador») y permite cambiarlo. Sin conexión, sin configuración o si algo falla, el simulador funciona entero en local.

- **Mismo código:** la función ejecuta el mismo `core/sfa.js` que el modo local. Cada simulación es un «mundo» (fila de `mundos`) con el estado del AS en JSON; la función lo carga, ejecuta la operación y lo guarda (con control de versión por si dos dispositivos escriben a la vez).
- **Claves:** las claves privadas ES256 de los tres AS son un secreto de la función (`AS_JWK`, una por entidad) y no llegan al navegador, que las verifica con `/functions/v1/banco/jwks`. Las de Finanzia (ERD) viven en el navegador, como en un cliente real, y se registran en el mundo al crearlo, como en el Directorio.
- **Reloj simulado:** el desfase lo fija el navegador de quien creó la simulación y lo usan también los demás dispositivos.
- **Firma desde un móvil real:** en «Actuación conjunta», tras la firma de Lucía, «Firmar desde un móvil real» genera un enlace de un solo uso con código QR (`firma.html`). Jorge se autentica y firma desde su móvil; la simulación de Lucía lo recibe por Realtime (tabla `acciones`) y pasa sola a la consulta de `/pre-grants`. Como Realtime no reenvía los avisos perdidos (pantalla bloqueada, cambio de red), mientras espera también lee las acciones pendientes de la tabla: al suscribirse, al volver a primer plano, al recuperar la red y cada 10 s.
- **Acceso:** sesión anónima de Supabase protegida con Cloudflare Turnstile. La función comprueba que cada mundo es de quien lo usa; el navegador no tiene permisos sobre `mundos` y solo puede leer las `acciones` de sus mundos (RLS). Los mundos sin uso se borran a los 7 días y los usuarios anónimos a los 14 (pg_cron).

Puesta en marcha (una vez):

1. En Supabase, *SQL Editor*: ejecutar `supabase/esquema.sql`.
2. *Authentication → Sign In / Providers*: activar *Allow anonymous sign-ins*. *Attack Protection*: CAPTCHA con Turnstile y su Secret Key.
3. En Cloudflare Turnstile, añadir a los *Hostnames* del widget el dominio donde se publique el simulador (y `localhost` para pruebas).
4. `npx supabase login` y, desde esta carpeta, `node supabase/desplegar.mjs --clave` (genera las claves de los AS y despliega la función). Para desplegar cambios de `core/` sin cambiar las claves: `node supabase/desplegar.mjs`.

## Opciones

| Grupo | Opción (ruta) | Escenarios de error |
|---|---|---|
| Dar un consentimiento | Alta del consentimiento (`alta`): PAR + RAR + SCA + JARM + PKCE | request_uri caducado o reutilizado, persona distinta a `sfa_user`, cliente sin rol ERD, `validTo` excesivo, PKCE erróneo, código caducado, certificado distinto, sin firma HTTP |
| Dar un consentimiento | Alta con dos finalidades (`dos-finalidades`): BAN-01 (6 meses, semanal) y BAN-07 (24 meses, diaria) en una sola solicitud; cada pantalla muestra la finalidad, los permisos, la vigencia y la frecuencia de cada objeto, y el grant vence con la más larga | una finalidad con `validTo` mayor que su vigencia máxima |
| Dar un consentimiento | Actuación conjunta (`conjunta`): 2 de 3, 24 h, dos móviles, `GET /pre-grants` | un apoderado rechaza la firma (`Rejected`), firmas fuera de plazo (`Expired`) |
| Gestionar desde Finanzia | Consultar en Finanzia (`consulta-erd`): la entidad devuelve la lista paginada de los consentimientos de Finanzia (`GET /grants`: resumen con `grant_id`, `status`, `created_at` y `validTo`, sin `authorization_details`, y nunca los de otras apps), la ficha de uno con su alcance (`GET /grants/{grant_id}`) y su historial de eventos (`GET /grants/{grant_id}/history`) | — |
| Gestionar desde Finanzia | Ampliar (`ampliar`): merge | — |
| Gestionar desde Finanzia | Reemplazar (`reemplazar`): replace | — |
| Gestionar desde Finanzia | Revocar desde Finanzia (`revocar-erd`) | `offline_access` junto con `grant_management_revoke` |
| Gestionar desde la banca | Consultar en la banca (`consulta-epd`): todas las apps, en los tres estados | — |
| Gestionar desde la banca | Revocar desde la banca (`revocar-epd`) | — |

La portada lista además todos los escenarios de error, agrupados por el control que demuestran.

Con «Ejemplo», las opciones de gestión parten de un consentimiento autorizado hace 40 días en la entidad elegida. Se crea al elegirla, de forma silenciosa y con los mismos controles del alta (el reloj simulado retrocede durante ese alta). Por eso su access token ya ha caducado y la ERD lo renueva con el refresh token antes de consultar el grant, y el panel «Estado» solo muestra los plazos de la solicitud en curso. Las opciones de la banca añaden, en cada entidad, consentimientos con otras apps ficticias: uno autorizado, uno revocado y uno expirado.

## Qué es real y qué es simulado

| Real (Web Crypto) | Simulado |
|---|---|
| Firmas PS256 (ERD) y ES256 (AS de cada entidad) del request object, JARM, ID Token, access token y eventos | mTLS: no es posible desde un navegador. Se usa la huella SHA-256 real de un certificado ficticio y se compara con `cnf` |
| PKCE S256, `Content-Digest` (RFC 9530) y firma de mensajes HTTP (RFC 9421) en peticiones y respuestas: ver abajo | La red: en local, todos los actores viven en el navegador; con las entidades en la nube, sus AS y RS corren en una Edge Function, pero Directorio y ERD siguen en el navegador |
| Validaciones del AS y del RS según los capítulos 4 a 8, 11 y el Anexo 4 | El paso del tiempo: un reloj simulado puede adelantarse para provocar caducidades |

### Controles del perfil v1.0.0 que conviene conocer

- **`sfa_user`:** `documentType` usa el catálogo del Anexo 1 · 7 (`01` DNI, `02` CE, `05` Pasaporte, `06` RUC, `07`, `08`, `09`). Cualquier otro valor se rechaza con `400 invalid_request`.
- **Introspección (Cap. 7.1.1):** con el token activo devuelve `cnf`, `client_id`, `grant_id`, `grant_status`, `sub`, `sfa_user` (identificación del titular) y `authorization_details`. El access token sigue sin `grant_id`.
- **Un solo uso (Cap. 8.6):** si todos los objetos tienen `recurringIndicator: false`, el AS no emite refresh token. El acceso único es el recorrido de cada endpoint habilitado por las actions, por cada recurso, hasta la última página. En los endpoints con filtros, como el de movimientos, cuenta como completa la consulta hecha con los parámetros que elija la ERD (por ejemplo, el rango de fechas), hasta su última página. Debe completarse dentro de la vigencia del access token (600 s desde su emisión); el simulador admite repetir una consulta mientras tanto. El AS, que custodia el grant, registra la lista de consultas al emitir el token; el RS le envía un aviso interno (dentro de la EPD, no es una API entre participantes) cada vez que sirve la última página de una consulta. Al completarse el recorrido o vencer el access token, lo que ocurra antes, el AS pasa el grant a `Expired` (el historial indica el motivo) y los accesos posteriores responden `401 invalid_token`; la respuesta que completa el recorrido se entrega con normalidad.
- **Recurrencia (Cap. 7.2; Anexo 12 · II.6.6):** el grant resultante no puede mezclar objetos con `recurringIndicator` true y false, aunque sean de types distintos (`400 invalid_authorization_details`). El perfil lo exige por type y el Anexo 12 lo extiende a todo el grant.
- **`x-sfa-user-initiated` y `frequency` (Cap. 7.1; Anexo 12 · IV.6):** la cabecera es obligatoria en el RS. Con `false`, se admite un acceso por periodo de `frequency`. `frequency` solo admite `FREQ` (de `SECONDLY` a `YEARLY`) e `INTERVAL` de 1 a 9999. El periodo es un bloque de `INTERVAL` unidades calendario (la semana va de lunes a domingo), en hora de Lima, contado desde la unidad que contiene el `validFrom` del objeto. El acceso es el recorrido de los endpoints y recursos del objeto, hasta la última página de cada consulta. Empieza con la primera solicitud automática del periodo, y mientras no se completa la ERD puede repetir consultas durante 60 minutos o hasta el fin del periodo, lo que ocurra antes. Después, toda solicitud automática del periodo recibe `429 frequency_exceeded` con `Retry-After` hasta el inicio del periodo siguiente. Finanzia envía siempre `true`, porque en el simulador los accesos los pide la usuaria.
- **Actuación conjunta (Cap. 8.8; Anexo 12 · II.9 y III.3.7):** si faltan firmas, la EPD responde ya por JARM con `error` `sfa_authorization_pending` y `sfa_pre_grant_id`, sin código. Finanzia consulta `GET /pre-grants/{pre_grant_id}?client_id=…` (mTLS y firma HTTP, sin access token; `sfa_pre_grant_endpoint` en los metadatos). Los estados son `AwaitingAuthorisation`, `Authorised` (con un código de 60 s; cada consulta lo renueva e invalida el anterior), `Rejected` y `Expired` (24 h para firmar y otras 24 h para canjear). La respuesta no dice quién firmó ni cuántas firmas faltan. El grant se crea al canjear el código, y el ID Token es de quien inició la solicitud.
- **Ampliación (Cap. 7.1.1):** la entidad muestra los recursos ya autorizados como fijos, sin poder retirarlos, y los adicionales sin marcar.
- **Eventos (Cap. 11):** la revocación se notifica con un Security Event Token (RFC 8417, Shared Signals, `typ` `secevent+jwt`). Se entrega por push (RFC 8935) a `POST /events` de la ERD, con `sub_id` opaco, `client_id` e `initiating_entity` (Anexo 12 · V.5) y acuse `202` firmado por la ERD. Con las entidades en la nube, la firma del acuse no se muestra, porque la clave de Finanzia está en el navegador. El tipo `urn:sfa:pe:events:grant-revoked` es el del catálogo del Anexo 12 · V.5.
- **`x-fapi-interaction-id`:** el AS y el RS devuelven el recibido o generan uno.
- **Anexo 4:** `401 invalid_signature` en todos los endpoints firmados y `404 invalid_grant_id` en Grant Management. El RS añade `405` (con `Allow`), `406`, `422 invalid_date_range` (movimientos) y `429 frequency_exceeded`. Los errores de las APIs de datos usan la estructura `{errors: [{code, title, detail}], meta}` del Anexo 12 · IV.7; el `401` sin token va sin código ni cuerpo.
- **Token y metadatos (Anexo 12 · II.4.1 y II.7.3):** toda respuesta de token lleva `grant_id` (en la revocación, el del grant a revocar), y la renovación también `authorization_details`. Los metadatos no publican `introspection_endpoint` (la introspección es interna de la EPD) e incluyen `grant_management_action_required: false`, `scopes_supported`, `grant_types_supported` y los nueve `claims_supported`.

### APIs de cuentas (esquemas de la especificación SFA-API-CTA)

- **Envoltorio:** `data`, `links` (`self`, y `next`/`prev` en colecciones) y `meta.requestDateTime` (hora de Lima).
- **Listado:** `data.holder` (identificación del usuario autenticado) y `data.accounts[]` (`accountId`, `productType`, `productName`, `currency`, `maskedAccountNumber`, `status`, `openingDate`).
- **Datos generales:** número completo, CCI, `subType` y tasa TREA.
- **Saldos:** `availableAmount`, `ledgerAmount` y `availableOverdraft`, como objetos `Amount`.
- **Movimientos:** `status`, `creditDebitIndicator`, importe positivo, categorías regulatorias, comercio y canal.
- **Sobregiro:** `overdraftFacility`, `creditLine`, `usedAmount`, `availableAmount` y tasa TEA.
- **Petición:** `pageSize` (1–100, 25 por defecto) y `cursor` opaco en las colecciones. `fromTransactionDate` y `toTransactionDate` en los movimientos: por defecto, los últimos 30 días; como máximo, 36 meses de profundidad.
- **Tarjetas:** no tienen especificación publicada; mantienen sus cuerpos de referencia con el mismo envoltorio.

### Firma de mensajes HTTP (RFC 9421)

Toda llamada de la ERD al AS (PAR, token, Grant Management) y al RS (APIs) va firmada, y toda respuesta también. Quien recibe verifica antes de procesar: el AS y el RS rechazan con `401 invalid_signature` y la ERD descarta la respuesta.

| | Petición (ERD) | Respuesta (AS y RS) |
|---|---|---|
| `tag` | `sfa-pe-request` | `sfa-pe-response` |
| Componentes cubiertos, en este orden | `@method`, `@target-uri`, `x-fapi-interaction-id`, `content-digest` (si hay cuerpo), `authorization` (si la hay) y, en las APIs de datos, `x-sfa-user-initiated` | `@status`, `x-fapi-interaction-id`, `content-digest` (si hay cuerpo), `@method;req` y `@target-uri;req`, que ligan la respuesta a su petición |
| Parámetros | `created`, `keyid` (= `kid` de la JWK), `tag` | Igual |

- **Algoritmo:** el de la clave de Firma JWS de cada participante, PS256 (ERD) o ES256 (EPD), como algoritmo JWS según RFC 9421 §3.3.7. Por eso `Signature-Input` no lleva `alg`: el verificador lo toma del `alg` de la JWK publicada en el JWKS. Una firma con `alg` se rechaza.
- **Verificación:** se analiza `Signature-Input` como campo estructurado (RFC 8941), se elige la firma con el `tag` esperado, se exigen los componentes obligatorios en el orden del perfil, se comprueba el `Content-Digest` y que `created` esté a ±300 s. Alterar `x-sfa-user-initiated` o `x-fapi-interaction-id` después de firmar da `401 invalid_signature`.
- **Perfil de firma:** es el del Anexo 12 · I.9 (AS) y IV.5 (APIs de datos), extensión propia del SFA, porque FAPI 2.0 Message Signing no perfila la firma de mensajes HTTP.
- **Metadatos (Anexo 12 · I.9.1):** la petición no va firmada (no hay autenticación del cliente), pero la respuesta sí. Finanzia la verifica con el JWKS de la EPD registrado en el Directorio antes de usar ningún endpoint. El JWKS no se firma, porque solo podría verificarse con sus propias llaves.

## Consola de APIs

**Publicada en https://rescapa.github.io/fapi-simulator/apis.html** (en local, `http://localhost:8765/apis.html`).

La consola reúne los 23 endpoints del Directorio, del AS y del RS de la entidad elegida, para quien integra una ERD o una EPD. Se entra desde el botón «APIs» de la cabecera (en todas las pantallas), desde el enlace «Explora y prueba las APIs» de la portada o desde su sección «Para desarrolladores». Tiene dos pestañas: **Colección** y **Especificaciones**.

### Colección

Funciona como Postman, pero las peticiones van contra el mismo AS y RS del simulador, en local o con las entidades en la nube (el mismo modo que el resto del simulador). La consola actúa como Finanzia (ERD):

- **Firma lo que el perfil exige:** el request object del PAR (JAR, con la clave de Firma JWS de Finanzia) y cada petición (firma HTTP RFC 9421, `tag="sfa-pe-request"`). El mTLS se simula con la huella del certificado, como en el resto del simulador.
- **Verifica las respuestas:** comprueba la firma de cada respuesta del AS y del RS (`tag="sfa-pe-response"`) y muestra las comprobaciones de la norma que hizo el AS o el RS, con su capítulo.
- **Rellena las variables:** `{{request_uri}}`, `{{code}}`, `{{code_verifier}}`, `{{access_token}}`, `{{refresh_token}}`, `{{grant_id}}`, `{{accountId}}` y `{{creditCardAccountId}}` se toman de las respuestas y se sustituyen al enviar. Las de la entidad (`{{issuer}}`, `{{mtls}}`, `{{api}}`…) cambian con el selector «Entidad».

Cómo se usa:

1. Elige la petición en el árbol (en móvil, en el selector «Petición») y pulsa **Enviar** (o Ctrl + Intro). La URL, la cabecera `Authorization` y el cuerpo se pueden editar.
2. Para un recorrido completo, sigue el orden que sugiere la consola: **Solicitud PAR → Autorización → Canje del código → APIs o Grant Management**. Cada respuesta deja en las variables lo que necesita la siguiente.
3. **Autorización:** se abre una ventana con la pantalla de la entidad. Primero la autenticación reforzada (con el DNI de `sfa_user`, tipo de documento `01`; otro DNI, por ejemplo 41234567, provoca el rechazo `access_denied`) y después el consentimiento, con los productos que se comparten. La consola recoge el `code` de la respuesta JARM.
4. **Revocación:** `DELETE /grants/{grant_id}` exige un token de revocación. Envía un PAR con `"scope": "openid grant_management_revoke"` y el `grant_id`, sin `authorization_details`, `grant_management_action` ni `offline_access`; confirma en la ventana; canjea el código y lanza la revocación. Con un token normal, el AS responde `403 insufficient_scope`.
5. **Probar rechazos:** en «Request object» se puede cambiar cualquier claim (quitar `openid`, poner un `validTo` excesivo…). En «Firma y mTLS» se puede quitar la firma HTTP (`401 invalid_signature`) o usar otro certificado habilitado de Finanzia que no está ligado a los tokens (`401 invalid_token`).
6. **APIs del RS:** en «Cabeceras», `x-sfa-user-initiated` se puede poner a `false` para ver el límite por `frequency`: dentro del acceso del periodo se pueden repetir consultas; cuando se ha recorrido todo lo consentido, la siguiente consulta automática responde `429 frequency_exceeded`. La URL admite `pageSize`, `cursor`, `fromTransactionDate` y `toTransactionDate`.
7. «Nueva sesión» empieza de cero con la misma entidad; cambiar de entidad también.

| Carpeta | Endpoints | Requisitos |
|---|---|---|
| Directorio | `GET /participantes/{organization_id}` | mTLS |
| AS · Descubrimiento | `GET /.well-known/openid-configuration`, `GET /jwks.json` | Públicos |
| AS · Autorización | `POST /par`, `GET /authorize` (navegador), `POST /token` (canje del código y renovación) | mTLS y firma HTTP (salvo `/authorize`) |
| AS · Grant Management | `GET /grants`, `GET /grants/{grant_id}`, `GET /grants/{grant_id}/history`, `DELETE /grants/{grant_id}` | mTLS, firma HTTP y access token |
| RS · Cuentas | Las 6 rutas de `urn:sfa:pe:accounts:v1` (Anexo 1 · 4.1), con los cuerpos de la API de Cuentas | mTLS, firma HTTP, access token y `x-sfa-user-initiated` |
| RS · Tarjetas de crédito | Las 6 rutas de `urn:sfa:pe:credit-cards:v1` (Anexo 1 · 4.2) | mTLS, firma HTTP, access token y `x-sfa-user-initiated` |

### Especificaciones

OpenAPI 3.1 del Authorization Server, del Resource Server y del Directorio, para la entidad elegida, con el YAML a la izquierda (con resaltado de sintaxis) y la documentación interactiva de Swagger UI a la derecha, como en editor.swagger.io. Las especificaciones se generan desde el mismo catálogo que la colección y siguen el perfil v1.0.0: seguridad mTLS y Bearer, cabeceras de firma HTTP, esquemas (request object, `sfa_user` con el catálogo de documentos, `authorization_details`, grants y eventos; en el RS, los de la API de Cuentas con sus parámetros `pageSize`, `cursor` y fechas, y la cabecera `x-sfa-user-initiated`), ejemplos de petición (el contenido del request object del PAR en alta, ampliación, reemplazo y revocación; los formularios del token para el canje y la renovación; y valores de ejemplo en cabeceras, rutas y paginación) y, en cada operación, un ejemplo de la respuesta correcta y de cada error del Anexo 4 con su motivo. Financiera Inti no emite tarjetas: su RS solo documenta las rutas de cuentas.

«Try it out» está desactivado, porque desde Swagger UI no se puede firmar ni simular el mTLS: las llamadas se hacen desde la Colección.

### Descargas

| Archivo | Contenido |
|---|---|
| `sfa-fapi2.postman_collection.json` | Colección de Postman v2.1 **de referencia**: las 23 peticiones por carpetas, con sus cabeceras, cuerpos y descripción, y 214 ejemplos guardados (la respuesta correcta y cada error del Anexo 4 de cada endpoint) |
| `sfa-<entidad>.postman_environment.json` | Entorno de Postman con las URL de la entidad elegida y las variables |
| `as-<entidad>.yaml`, `rs-<entidad>.yaml`, `directorio.yaml` | Especificaciones OpenAPI 3.1 («Descargar YAML» baja la que se está viendo; «Todos los YAML», las tres) |

La colección de Postman documenta, pero no se ejecuta tal cual: las entidades y sus URL son ficticias, el mTLS exige el certificado del participante y Postman no firma con PS256 o ES256 (firma HTTP y request object) sin un script propio. Su descripción explica qué haría falta para usarla contra una implementación real.

### Límites

- Swagger UI se carga desde un CDN (jsDelivr): sin conexión a internet, la pestaña Especificaciones muestra solo el YAML.
- La consola no simula la actuación conjunta (2 de 3 apoderados) ni, por tanto, `GET /pre-grants`: eso queda en el simulador y en la especificación OpenAPI del AS.
- Con las entidades en la nube, la consola necesita la misma conexión (sesión anónima y captcha) que el simulador.

## Estructura

```
index.html            simulador (armazón B: diagrama vivo)
apis.html             consola de APIs (colección, especificaciones y descargas)
firma.html            móvil real del segundo apoderado (actuación conjunta con las entidades en la nube)
config.js             configuración pública de Supabase y Turnstile (null = solo local)
supabase/             Edge Function «banco», esquema SQL y script de despliegue
assets/               tokens, capa común e iconos MBC (provisionales)
core/                 dominio: Directorio, AS, RS, cliente ERD, cripto, catálogos del Anexo 1
app/                  interfaz: flujos y pantallas, motor de pasos, estilos
app/apis/             consola de APIs:
  catalogo.js           los 23 endpoints, variables de cada entidad y request object por defecto
  consola.js            pantalla, ejecución contra el simulador (firma, mTLS simulado, verificación) y ventana de autorización
  openapi.js            especificaciones OpenAPI 3.1 (AS, RS, Directorio) y serializador YAML
  ejemplos.js           respuesta correcta y errores del Anexo 4 de cada endpoint (para OpenAPI y Postman)
  postman.js            colección y entorno de Postman de referencia
  apis.css              estilos de la consola
prototipos/           galerías de prototipos (solo en local, fuera del repositorio y de GitHub Pages)
docs/                 propuesta de prototipos y manual de pruebas del Anexo 12 (manual-pruebas.md)
```

## Pendiente

- Sustituir `assets/mbc-tokens.css`, `mbc-ui.css` y `mbc-iconos.js` por los oficiales de `jlemaclg/Open-Business-Tool`.
- Revocación en dos dispositivos (Finanzia en una pantalla y la banca en otra), con el mismo mecanismo que la firma conjunta.
