// Especificaciones OpenAPI 3.1 del AS, del RS y del Directorio, para la entidad elegida.
// Se generan desde el catálogo y siguen el Perfil de Seguridad FAPI 2.0 Perú (v1.0.0) y, en los cuerpos de cuentas, la especificación de la API de Cuentas.
import { ENTIDADES } from '../../core/entidades.js';
import { RUTAS, ACTIONS, TYPES, CUENTAS, FINALIDADES, DOCUMENTOS } from '../../core/catalogo.js';
import { entorno, ENDPOINTS, requestObjectAlta } from './catalogo.js';
import { DATOS, ejemplos } from './ejemplos.js';

// ---------- YAML ----------
const PLANA = /^[A-Za-z_][\w .()/-]*$/;
const RESERVADAS = /^(true|false|null|yes|no|on|off|~)$/i;
function cadena(s) {
  return PLANA.test(s) && !RESERVADAS.test(s) && !/[:#]\s|\s$|^\s/.test(s) ? s : JSON.stringify(s);
}
const clave = (k) => (/^[A-Za-z_$][\w$.-]*$/.test(k) || /^\/[\w/{}.-]*$/.test(k) ? k : JSON.stringify(k));

export function aYAML(v, n = 0) {
  const sangria = '  '.repeat(n);
  if (Array.isArray(v)) {
    if (!v.length) return '[]';
    return v.map((x) => {
      if (x !== null && typeof x === 'object' && !Array.isArray(x) && Object.keys(x).length) {
        const [primera, ...resto] = aYAML(x, n + 1).split('\n');
        return `${sangria}- ${primera.trimStart()}${resto.length ? `\n${resto.join('\n')}` : ''}`;
      }
      return `${sangria}- ${escalar(x, n + 1)}`;
    }).join('\n');
  }
  if (v !== null && typeof v === 'object') {
    if (!Object.keys(v).length) return '{}';
    return Object.entries(v).filter(([, x]) => x !== undefined).map(([k, x]) => {
      if (x !== null && typeof x === 'object' && (Array.isArray(x) ? x.length : Object.keys(x).length)) return `${sangria}${clave(k)}:\n${aYAML(x, n + 1)}`;
      return `${sangria}${clave(k)}: ${escalar(x, n + 1)}`;
    }).join('\n');
  }
  return escalar(v, n);
}
function escalar(x, n) {
  if (x === null) return 'null';
  if (Array.isArray(x)) return '[]';
  if (typeof x === 'object') return '{}';
  if (typeof x === 'string') {
    if (x.includes('\n')) return `|\n${x.split('\n').map((l) => `${'  '.repeat(n)}${l}`).join('\n')}`;
    return cadena(x);
  }
  return String(x);
}

// ---------- Piezas comunes ----------
const ref = (r) => ({ $ref: r });
const err = (descripcion, codigos) => ({ description: descripcion, content: { 'application/json': { schema: ref('#/components/schemas/Error'), ...(codigos ? { examples: Object.fromEntries(codigos.map((c) => [c, { value: { error: c } }])) } : {}) } } });
// Anexo 12 · IV.7: errores de las APIs de datos con la estructura ErrorResponse (sfa-data-common).
const errDatos = (descripcion, codigos, extra = {}) => ({ description: descripcion, ...extra, content: { 'application/json': { schema: ref('#/components/schemas/ErrorResponse'), examples: Object.fromEntries(codigos.map((c) => [c, { value: { errors: [{ code: c, title: c, detail: descripcion }], meta: { requestDateTime: '2026-12-01T08:00:01-05:00' } } }])) } } });
const FIRMA_RESP = { 'x-fapi-interaction-id': ref('#/components/headers/InteractionId'), 'Signature-Input': ref('#/components/headers/SignatureInput'), Signature: ref('#/components/headers/Signature') };
const PARAM_FIRMA = [ref('#/components/parameters/InteractionId'), ref('#/components/parameters/SignatureInput'), ref('#/components/parameters/Signature')];

const COMPONENTES_COMUNES = {
  securitySchemes: {
    mtls: { type: 'mutualTLS', description: 'tls_client_auth con el certificado Cliente mTLS del participante, habilitado en el Directorio (Cap. 6). En el simulador se representa con la huella SHA-256 del certificado.' },
    bearer: { type: 'http', scheme: 'bearer', description: 'Access token ligado al certificado mediante cnf.x5t#S256 (Cap. 6). El RS lo valida por introspección (Cap. 7.1.1).' }
  },
  parameters: {
    InteractionId: { name: 'x-fapi-interaction-id', in: 'header', required: true, schema: { type: 'string', format: 'uuid' }, description: 'Identificador de trazabilidad de extremo a extremo (Cap. 4.2).', example: '93bac548-d2de-4546-b106-880a5018460d' },
    SignatureInput: { name: 'Signature-Input', in: 'header', required: true, schema: { type: 'string' }, description: 'Firma HTTP (RFC 9421) con tag="sfa-pe-request" (Anexo 12 · I.9 y IV.5). Cubre, en este orden, @method, @target-uri, x-fapi-interaction-id, content-digest (si hay cuerpo), authorization (si la hay) y, en las APIs de datos, x-sfa-user-initiated. Incluye created y keyid (kid del JWKS del participante); sin alg.', example: 'sig1=("@method" "@target-uri" "x-fapi-interaction-id" "authorization");created=1796300000;keyid="sig-erd-2026-09";tag="sfa-pe-request"' },
    Signature: { name: 'Signature', in: 'header', required: true, schema: { type: 'string' }, description: 'Valor de la firma HTTP (PS256 o ES256 como algoritmo JWS, RFC 9421 §3.3.7).', example: 'sig1=:K2qGT5srn2OGbOIDzQ6kYT+ruaycnDAAUpKv+ePFfD0RAxn/1BUeZx/Kdrq32DrfakQ6bPsvB9aqZqognNT6be4olHROIkeV879RrsrObury8L9SCEibeoHyqU/yCjphSmEdd7WD+zrchK57quskKwRefy2iEC5S2uAH0EPyOZKWlvbKmKu5q4CaB8X/I5/+HLZLGvDiezqi6/7p2Gngf5hwZ0lSdy39vyNMaaAT0tKo6nuVw0S1MVg1Q7MpWYZs0soHjttq0uLIA3DIbQfLiIvK6/l0BdWTU7+2uQj7lBkQAsFZHoA96ZZgFquQrXRlmYOh+Hx5D9fJkXcXe5tmAg==:' },
    ContentDigest: { name: 'Content-Digest', in: 'header', required: true, schema: { type: 'string' }, description: 'Resumen SHA-256 del cuerpo (RFC 9530).', example: 'sha-256=:X48E9qOokqqrvdts8nOJRJN3OWDUoyWxBf7kbu9DBPE=:' }
  },
  headers: {
    InteractionId: { schema: { type: 'string', format: 'uuid' }, description: 'Mismo valor que el de la petición.' },
    SignatureInput: { schema: { type: 'string' }, description: 'Firma HTTP de la respuesta (tag="sfa-pe-response"): cubre @status, x-fapi-interaction-id, content-digest (si hay cuerpo), @method;req y @target-uri;req.' },
    Signature: { schema: { type: 'string' }, description: 'Valor de la firma HTTP de la respuesta, con la clave de Firma JWS de la EPD.' },
    ContentDigest: { schema: { type: 'string' }, description: 'Resumen SHA-256 del cuerpo (RFC 9530).' },
    WWWAuthenticate: { schema: { type: 'string' }, description: 'Bearer, con error="invalid_token" o "insufficient_scope" (Anexo 4).' }
  },
  schemas: {
    Error: { type: 'object', required: ['error'], properties: { error: { type: 'string' }, error_description: { type: 'string' } } }
  }
};

// ---------- Ejemplos de petición ----------
const GRANT_EJ = 'grt_7c3e9a1f-2b4d-4e8a-9f01-5d6c7b8a9e0f';
const JAR_EJ = 'eyJhbGciOiJQUzI1NiIsInR5cCI6Im9hdXRoLWF1dGh6LXJlcStqd3QiLCJraWQiOiJzaWctZXJkLTIwMjYtMDkifQ.eyJpc3MiOi…';

// Request objects de ejemplo (alta, ampliación, reemplazo y revocación), antes de firmarse (JAR).
function requestObjects(v) {
  const base = {
    iss: v.client_id, aud: v.issuer, iat: 1796300000, nbf: 1796300000, exp: 1796300300, jti: '5e2f1a7c-3b9d-4c6e-8a10-2f4b6d8e0c1a', client_id: v.client_id,
    response_type: 'code', response_mode: 'jwt', redirect_uri: v.redirect_uri,
    code_challenge: 'E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM', code_challenge_method: 'S256', state: 'k9Jt2fQx1rB'
  };
  const alta = requestObjectAlta();
  const ad = alta.authorization_details[0];
  return {
    alta: { summary: 'Alta del consentimiento (create)', value: { ...base, ...alta } },
    ampliar: {
      summary: 'Ampliación del grant (merge)',
      value: { ...base, scope: alta.scope, grant_management_action: 'merge', grant_id: GRANT_EJ, sfa_user: alta.sfa_user, authorization_details: [{ ...ad, actions: [...ad.actions, 'ReadOverdraftLimits'] }] }
    },
    reemplazar: {
      summary: 'Reemplazo del alcance (replace)',
      value: { ...base, scope: alta.scope, grant_management_action: 'replace', grant_id: GRANT_EJ, sfa_user: alta.sfa_user, authorization_details: [{ ...ad, actions: ['ReadAccountList', 'ReadAccountBalances'] }] }
    },
    revocar: {
      summary: 'Revocación (grant_management_revoke)',
      value: { ...base, scope: 'openid grant_management_revoke', grant_id: GRANT_EJ, sfa_user: alta.sfa_user }
    }
  };
}

// Ejemplos del formulario del PAR: el request object va firmado; su contenido se muestra en la descripción.
const ejemplosPAR = (v) => Object.fromEntries(Object.entries(requestObjects(v)).map(([k, x]) => [k, {
  summary: x.summary,
  description: `Contenido del request object, que el cliente firma (JAR, typ oauth-authz-req+jwt) con su clave de Firma JWS:\n\n\`\`\`json\n${JSON.stringify(x.value, null, 2)}\n\`\`\``,
  value: { client_id: v.client_id, request: JAR_EJ }
}]));

const bloqueJSON = (o) => `\`\`\`json\n${JSON.stringify(o, null, 2)}\n\`\`\``;
const descripcionPAR = (v) => [
  'Formulario con client_id y request (el request object firmado). Ejemplos del contenido del request object antes de firmarlo:',
  ...Object.values(requestObjects(v)).map((x) => `**${x.summary}**\n\n${bloqueJSON(x.value)}`)
].join('\n\n');
const descripcionToken = (v) => [
  'Formulario según el tipo de solicitud. Ejemplos:',
  ...Object.values(ejemplosToken(v)).map((x) => `**${x.summary}**\n\n\`\`\`\n${Object.entries(x.value).map(([k, val]) => `${k}=${encodeURIComponent(val)}`).join('&')}\n\`\`\``)
].join('\n\n');

const ejemplosToken = (v) => ({
  canje: { summary: 'Canje del código (authorization_code + PKCE)', value: { grant_type: 'authorization_code', code: 'SplxlOBeZQQYbYS6WxSbIA', redirect_uri: v.redirect_uri, code_verifier: 'dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk', client_id: v.client_id } },
  renovacion: { summary: 'Renovación (refresh_token)', value: { grant_type: 'refresh_token', refresh_token: '8xLOxBtZp8', client_id: v.client_id } }
});

// ---------- Authorization Server ----------
function especificacionAS(e, v) {
  const tags = ['Descubrimiento', 'Autorización', 'Grant Management', 'Actuación conjunta'];
  const servidorMTLS = [{ url: v.mtls, description: 'Endpoints mTLS (mtls_endpoint_aliases)' }];
  const ad = {
    type: 'object', required: ['type', 'actions', 'purpose', 'recurringIndicator', 'validTo'],
    properties: {
      type: { type: 'string', enum: e.tipos, description: 'Catálogo de types (Anexo 1 · 3).' },
      actions: { type: 'array', items: { type: 'string' }, description: 'Catálogo de actions del type; la de listado es obligatoria (Anexo 1 · 4).' },
      purpose: { type: 'object', required: ['code', 'detail'], properties: { code: { type: 'string', enum: Object.keys(FINALIDADES) }, detail: { type: 'string', description: 'Texto literal que la EPD muestra a la usuaria; sin HTML ni URL.' } } },
      recurringIndicator: { type: 'boolean' },
      frequency: { type: 'string', pattern: '^FREQ=(SECONDLY|MINUTELY|HOURLY|DAILY|WEEKLY|MONTHLY|YEARLY)(;INTERVAL=([1-9][0-9]{0,3}))?$', description: 'Obligatoria si recurringIndicator es true; no se admite si es false. Solo FREQ e INTERVAL (1 a 9999) de RFC 5545. Limita los accesos no iniciados por el usuario a uno por periodo calendario, en hora de Lima, contado desde la unidad que contiene validFrom (Anexo 12 · IV.6).', example: 'FREQ=WEEKLY;INTERVAL=1' },
      validFrom: { type: 'string', format: 'date-time' },
      validTo: { type: 'string', format: 'date-time', description: 'No puede superar la vigencia máxima de la finalidad (Anexo 1 · 5).' },
      identifier: { type: 'array', items: { type: 'string' }, description: 'Solo en las respuestas: productos elegidos por la usuaria. No se admite en la solicitud.' }
    }
  };
  const links = { type: 'object', properties: Object.fromEntries(['self', 'first', 'prev', 'next', 'last'].map((k) => [k, { type: 'string', format: 'uri' }])) };
  const meta = { type: 'object', properties: { totalRecords: { type: 'integer' }, totalPages: { type: 'integer' } } };
  const pag = [ref('#/components/parameters/Page'), ref('#/components/parameters/PageSize')];
  return {
    openapi: '3.1.0',
    info: {
      title: `SFA · Authorization Server (${e.nombre})`, version: '1.0.0',
      description: `Authorization Server de ${e.nombre} (ficticio) según el Perfil de Seguridad FAPI 2.0 Perú (v1.0.0): PAR, RAR, JARM, PKCE y Grant Management.\n\nToda llamada por mTLS lleva firma HTTP (RFC 9421) y x-fapi-interaction-id, y toda respuesta va firmada. El listado y el historial de grants son una extensión del SFA (Cap. 8.5).`
    },
    servers: servidorMTLS,
    tags: tags.map((name) => ({ name })),
    paths: {
      '/.well-known/openid-configuration': {
        servers: [{ url: v.issuer }],
        get: { tags: ['Descubrimiento'], summary: 'Metadata del AS', description: 'RFC 8414 y OpenID Connect Discovery. El issuer debe coincidir con el registrado en el Directorio (Cap. 2.4). La petición no va firmada; la respuesta sí (tag sfa-pe-response), y la ERD la verifica con el JWKS de la EPD registrado en el Directorio (Anexo 12 · I.9.1).', security: [], responses: { 200: { description: 'Metadata', headers: FIRMA_RESP, content: { 'application/json': { schema: { type: 'object' } } } } } }
      },
      [new URL(v.jwks_uri).pathname]: {
        servers: [{ url: new URL(v.jwks_uri).origin }],
        get: { tags: ['Descubrimiento'], summary: 'JWKS del AS', security: [], responses: { 200: { description: 'Claves públicas (PS256 o ES256)', content: { 'application/json': { schema: { type: 'object', properties: { keys: { type: 'array', items: { type: 'object' } } } } } } } } }
      },
      '/par': {
        post: {
          tags: ['Autorización'], summary: 'Solicitud PAR', description: 'Request object firmado (JAR) con authorization_details y sfa_user. El AS no acepta parámetros de autorización fuera del request_uri (Cap. 5).',
          security: [{ mtls: [] }], parameters: [...PARAM_FIRMA, ref('#/components/parameters/ContentDigest')],
          requestBody: { required: true, description: descripcionPAR(v), content: { 'application/x-www-form-urlencoded': { schema: ref('#/components/schemas/PARRequest'), examples: ejemplosPAR(v) } } },
          responses: {
            201: { description: 'request_uri de un solo uso; caduca a los 90 s', headers: FIRMA_RESP, content: { 'application/json': { schema: ref('#/components/schemas/PARResponse') } } },
            400: err('Solicitud rechazada sin emitir request_uri (Anexo 4 · 4.2)', ['invalid_request', 'invalid_request_object', 'invalid_scope', 'invalid_authorization_details', 'invalid_grant_id', 'unauthorized_client']),
            401: err('Cliente no autenticado o firma HTTP no válida', ['invalid_client', 'invalid_signature'])
          }
        }
      },
      '/authorize': {
        servers: [{ url: v.issuer }],
        get: {
          tags: ['Autorización'], summary: 'Autorización (navegador de la usuaria)', description: 'Solo client_id y request_uri. Autenticación reforzada, comprobación de sfa_user y consentimiento; la respuesta vuelve por JARM (response_mode=jwt).',
          security: [], parameters: [{ name: 'client_id', in: 'query', required: true, schema: { type: 'string' }, example: v.client_id }, { name: 'request_uri', in: 'query', required: true, schema: { type: 'string' }, example: 'urn:ietf:params:oauth:request_uri:6esc_11ACC5bwc014ltc14eY22c' }],
          responses: {
            303: { description: 'Redirección al redirect_uri con response=<JARM firmado> (code y state, o error como access_denied).', headers: { Location: { schema: { type: 'string', format: 'uri' } } } },
            400: { description: 'invalid_request_uri: caducado, ya usado o de otro cliente. El AS muestra su página de error y no redirige (Anexo 4 · 4.3).' }
          }
        }
      },
      '/token': {
        post: {
          tags: ['Autorización'], summary: 'Token: canje del código o renovación', security: [{ mtls: [] }], parameters: [...PARAM_FIRMA, ref('#/components/parameters/ContentDigest')],
          requestBody: { required: true, description: descripcionToken(v), content: { 'application/x-www-form-urlencoded': { schema: { oneOf: [ref('#/components/schemas/TokenCode'), ref('#/components/schemas/TokenRefresh')] }, examples: ejemplosToken(v) } } },
          responses: {
            200: { description: 'Tokens. El ID Token solo se emite en el canje del código (Cap. 4.2).', headers: FIRMA_RESP, content: { 'application/json': { schema: ref('#/components/schemas/TokenResponse') } } },
            400: err('Anexo 4 · 4.4', ['invalid_request', 'invalid_grant', 'unsupported_grant_type']),
            401: err('Cliente no autenticado o firma HTTP no válida', ['invalid_client', 'invalid_signature'])
          }
        }
      },
      '/grants': {
        get: {
          tags: ['Grant Management'], summary: 'Listado de grants (resumen)', description: 'Grants que la usuaria del access token ha dado al cliente, en cualquier estado; nunca los de otras ERD. Sin authorization_details: el alcance se obtiene consultando cada grant. Scope grant_management_query.',
          security: [{ mtls: [], bearer: [] }], parameters: [...PARAM_FIRMA, ...pag, ref('#/components/parameters/Status')],
          responses: {
            200: { description: 'Página de grants', headers: FIRMA_RESP, content: { 'application/json': { schema: { type: 'object', properties: { data: { type: 'array', items: ref('#/components/schemas/GrantResumen') }, links, meta } } } } },
            400: err('Parámetros de paginación no válidos', ['invalid_request']), 401: err('Token o firma HTTP no válidos', ['invalid_token', 'invalid_signature']), 403: err('Falta el scope', ['insufficient_scope'])
          }
        }
      },
      '/grants/{grant_id}': {
        parameters: [ref('#/components/parameters/GrantId')],
        get: {
          tags: ['Grant Management'], summary: 'Consulta de un grant', description: 'Estado, alcance y vigencia; nunca datos de las cuentas. Sin autenticación de la usuaria. Scope grant_management_query.',
          security: [{ mtls: [], bearer: [] }], parameters: PARAM_FIRMA,
          responses: { 200: { description: 'Grant', headers: FIRMA_RESP, content: { 'application/json': { schema: ref('#/components/schemas/Grant') } } }, 401: err('Token o firma HTTP no válidos', ['invalid_token', 'invalid_signature']), 403: err('Falta el scope', ['insufficient_scope']), 404: err('No existe o no es de este cliente y usuario (misma respuesta en ambos casos).', ['invalid_grant_id']) }
        },
        delete: {
          tags: ['Grant Management'], summary: 'Revocación', description: 'Access token de revocación: PAR con scope grant_management_revoke y el grant_id, sin offline_access, con autenticación específica de la usuaria; limitado a ese grant (Cap. 8.7). Revocar un grant ya revocado o expirado responde 204 sin cambios.',
          security: [{ mtls: [], bearer: [] }], parameters: PARAM_FIRMA,
          responses: { 204: { description: 'Revocado (o ya en estado final)', headers: FIRMA_RESP }, 401: err('Token o firma HTTP no válidos', ['invalid_token', 'invalid_signature']), 403: err('Falta el scope o el token es de otro grant', ['insufficient_scope']), 404: err('No existe o no es de este cliente y usuario.', ['invalid_grant_id']) }
        }
      },
      '/pre-grants/{pre_grant_id}': {
        parameters: [ref('#/components/parameters/PreGrantId'), { name: 'client_id', in: 'query', required: true, schema: { type: 'string' }, example: v.client_id, description: 'client_id de la aplicación que envió la solicitud.' }],
        get: {
          tags: ['Actuación conjunta'], summary: 'Consultar una solicitud pendiente de firmas',
          description: 'Extensión del SFA para la actuación conjunta (Cap. 8.8; Anexo 12 · II.9). Si faltan firmas, la respuesta de autorización (JARM) trae error sfa_authorization_pending y sfa_pre_grant_id. Mientras tanto no existe grant ni grant_id y no se emite ningún token. Cuando el estado es Authorised, la respuesta incluye un código de un solo uso (60 s) que la ERD canjea en /token con el code_verifier y el redirect_uri de la solicitud original; en ese momento la EPD crea el grant. Cada consulta en Authorised devuelve un código nuevo e invalida el anterior. La respuesta no identifica a los firmantes ni dice cuántas firmas faltan. Sin access token: mTLS y firma HTTP.',
          security: [{ mtls: [] }], parameters: PARAM_FIRMA,
          responses: {
            200: { description: 'Estado de la solicitud', headers: FIRMA_RESP, content: { 'application/json': { schema: ref('#/components/schemas/PreGrantResponse'), examples: {
              pendiente: { summary: 'Faltan firmas', value: { pre_grant_id: 'pgr_2f6b1c9e-8a47-4d03-b5e1-7c9d0a3e4f21', status: 'AwaitingAuthorisation', created_at: '2026-12-01T15:02:11Z', expires_at: '2026-12-02T15:02:11Z' } },
              completada: { summary: 'Firmas completas, con el código para canjear', value: { pre_grant_id: 'pgr_2f6b1c9e-8a47-4d03-b5e1-7c9d0a3e4f21', status: 'Authorised', created_at: '2026-12-01T15:02:11Z', expires_at: '2026-12-02T17:40:00Z', code: 'Yzk5ZDczMzRlNDEwY' } },
              rechazada: { summary: 'Un firmante rechazó', value: { pre_grant_id: 'pgr_2f6b1c9e-8a47-4d03-b5e1-7c9d0a3e4f21', status: 'Rejected', created_at: '2026-12-01T15:02:11Z', expires_at: '2026-12-02T15:02:11Z' } }
            } } } },
            401: err('Cliente o firma HTTP no válidos', ['invalid_client', 'invalid_signature']),
            404: { description: 'La solicitud no existe o no pertenece a la aplicación (misma respuesta en ambos casos).', content: { 'application/json': { schema: ref('#/components/schemas/Error'), example: { error: 'invalid_request', error_description: 'Solicitud no encontrada.' } } } }
          }
        }
      },
      '/grants/{grant_id}/history': {
        parameters: [ref('#/components/parameters/GrantId')],
        get: {
          tags: ['Grant Management'], summary: 'Historial de un grant', description: 'Eventos del grant en orden cronológico, con fines de auditoría. Scope grant_management_query. Extensión del SFA.',
          security: [{ mtls: [], bearer: [] }], parameters: [...PARAM_FIRMA, ...pag],
          responses: { 200: { description: 'Página de eventos', headers: FIRMA_RESP, content: { 'application/json': { schema: { type: 'object', properties: { data: { type: 'array', items: ref('#/components/schemas/GrantEvent') }, links, meta } } } } }, 400: err('Parámetros de paginación no válidos', ['invalid_request']), 401: err('Token o firma HTTP no válidos', ['invalid_token', 'invalid_signature']), 403: err('Falta el scope', ['insufficient_scope']), 404: err('No existe o no es de este cliente y usuario.', ['invalid_grant_id']) }
        }
      }
    },
    components: {
      ...COMPONENTES_COMUNES,
      parameters: {
        ...COMPONENTES_COMUNES.parameters,
        GrantId: { name: 'grant_id', in: 'path', required: true, schema: { type: 'string' }, example: 'grt_7c3e9a1f-2b4d-4e8a-9f01-5d6c7b8a9e0f' },
        PreGrantId: { name: 'pre_grant_id', in: 'path', required: true, schema: { type: 'string' }, description: 'Recibido en el claim sfa_pre_grant_id de la respuesta de autorización. No es un grant_id.', example: 'pgr_2f6b1c9e-8a47-4d03-b5e1-7c9d0a3e4f21' },
        Page: { name: 'page', in: 'query', schema: { type: 'integer', minimum: 1, default: 1 }, example: 1 },
        PageSize: { name: 'page-size', in: 'query', schema: { type: 'integer', minimum: 1, maximum: 100, default: 25 }, example: 25 },
        Status: { name: 'status', in: 'query', schema: { type: 'string', enum: ['Authorised', 'Revoked', 'Expired'] }, example: 'Authorised' }
      },
      schemas: {
        ...COMPONENTES_COMUNES.schemas,
        PARRequest: { type: 'object', required: ['client_id', 'request'], properties: { client_id: { type: 'string', example: v.client_id }, request: { type: 'string', description: 'Request object firmado (JWT, typ oauth-authz-req+jwt, PS256 o ES256). Ver RequestObject y los ejemplos de la descripción.', example: JAR_EJ } } },
        RequestObject: {
          type: 'object', examples: [requestObjects(v).alta.value], required: ['iss', 'aud', 'iat', 'nbf', 'exp', 'jti', 'client_id', 'response_type', 'response_mode', 'redirect_uri', 'scope', 'code_challenge', 'code_challenge_method', 'state', 'sfa_user'],
          properties: {
            iss: { type: 'string' }, aud: { type: 'string', description: 'issuer del AS' }, iat: { type: 'integer' }, nbf: { type: 'integer' }, exp: { type: 'integer', description: 'exp − nbf ≤ 60 min' }, jti: { type: 'string' },
            client_id: { type: 'string' }, response_type: { const: 'code' }, response_mode: { const: 'jwt' }, redirect_uri: { type: 'string', format: 'uri' },
            scope: { type: 'string', description: 'openid obligatorio; además offline_access, grant_management_query o grant_management_revoke (este último sin offline_access).' },
            code_challenge: { type: 'string' }, code_challenge_method: { const: 'S256' }, state: { type: 'string' }, nonce: { type: 'string' },
            grant_management_action: { type: 'string', enum: ['create', 'merge', 'replace'], description: 'Ausente en la revocación.' }, grant_id: { type: 'string' },
            sfa_user: ref('#/components/schemas/SfaUser'),
            authorization_details: { type: 'array', items: ref('#/components/schemas/AuthorizationDetail'), description: 'Ausente en la revocación.' }
          }
        },
        SfaUser: {
          type: 'object', required: ['documentType', 'documentNumber'], description: 'Extensión del SFA: usuario que la ERD espera que se autentique (Cap. 5.2).',
          properties: {
            documentType: { type: 'string', enum: Object.keys(DOCUMENTOS), description: `Catálogo del Anexo 1, numeral 7: ${Object.entries(DOCUMENTOS).map(([k, t]) => `${k} ${t}`).join('; ')}.`, example: '01' },
            documentNumber: { type: 'string', example: '45678912' }
          }
        },
        AuthorizationDetail: ad,
        PARResponse: { type: 'object', properties: { request_uri: { type: 'string' }, expires_in: { type: 'integer', example: 90 } } },
        TokenCode: { type: 'object', required: ['grant_type', 'code', 'redirect_uri', 'code_verifier', 'client_id'], properties: { grant_type: { const: 'authorization_code' }, code: { type: 'string', example: 'SplxlOBeZQQYbYS6WxSbIA' }, redirect_uri: { type: 'string', example: v.redirect_uri }, code_verifier: { type: 'string', example: 'dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk' }, client_id: { type: 'string', example: v.client_id } } },
        TokenRefresh: { type: 'object', required: ['grant_type', 'refresh_token', 'client_id'], properties: { grant_type: { const: 'refresh_token' }, refresh_token: { type: 'string', example: '8xLOxBtZp8' }, client_id: { type: 'string', example: v.client_id } } },
        PreGrantResponse: {
          type: 'object', required: ['pre_grant_id', 'status', 'created_at', 'expires_at'], description: 'Estado de una solicitud pendiente de firmas. Sin datos de los firmantes ni de los recursos (Anexo 12 · II.9.2).',
          properties: {
            pre_grant_id: { type: 'string' },
            status: { type: 'string', enum: ['AwaitingAuthorisation', 'Authorised', 'Rejected', 'Expired'], description: 'AwaitingAuthorisation: faltan firmas. Authorised: firmas completas. Rejected: un firmante rechazó. Expired: venció el plazo de firmas o el de canje, o un firmante perdió sus facultades. No son estados de un grant.' },
            created_at: { type: 'string', format: 'date-time', description: 'Momento en que el usuario que inició la solicitud la confirmó (UTC).' },
            expires_at: { type: 'string', format: 'date-time', description: 'En AwaitingAuthorisation, fin del plazo de firmas (24 h). En Authorised, fin del plazo para canjear el código (24 h).' },
            code: { type: 'string', description: 'Solo en Authorised y mientras no se hayan emitido tokens: código de un solo uso, 60 s.' }
          }
        },
        TokenResponse: { type: 'object', required: ['access_token', 'token_type', 'expires_in', 'grant_id'], description: 'grant_id en toda respuesta; authorization_details salvo en la revocación; id_token solo en el canje del código (Anexo 12 · II.7.3).', properties: { access_token: { type: 'string' }, id_token: { type: 'string' }, token_type: { const: 'Bearer' }, expires_in: { type: 'integer', example: 600 }, refresh_token: { type: 'string', description: 'Solo con offline_access y si el grant no es de un solo uso (Cap. 8.6).' }, grant_id: { type: 'string' }, authorization_details: { type: 'array', items: ref('#/components/schemas/AuthorizationDetail') } } },
        GrantResumen: { type: 'object', properties: { grant_id: { type: 'string' }, status: { type: 'string', enum: ['Authorised', 'Revoked', 'Expired'] }, created_at: { type: 'string', format: 'date-time' }, validTo: { type: 'string', format: 'date-time' } } },
        Grant: { allOf: [ref('#/components/schemas/GrantResumen'), { type: 'object', properties: { authorization_details: { type: 'array', items: ref('#/components/schemas/AuthorizationDetail') } } }] },
        GrantEvent: { type: 'object', properties: { type: { type: 'string', enum: ['created', 'merged', 'replaced', 'revoked', 'expired'] }, time: { type: 'string', format: 'date-time' }, channel: { type: 'string', enum: ['ERD', 'EPD', 'AS'] } } }
      }
    }
  };
}

// ---------- Resource Server ----------
// Cuentas: esquemas de petición y respuesta de la especificación técnica de la API de Cuentas
// (SFA-API-CTA). Rutas, consentimiento y errores: los del Perfil (Anexo 1 y Anexo 4).
const dinero = { $ref: '#/components/schemas/Amount' };
const ESQUEMAS_CUENTAS = {
  Amount: { type: 'object', required: ['amount', 'currency'], properties: { amount: { type: 'string', pattern: '^\\d+\\.\\d{2}$', description: 'Importe positivo con dos decimales.', example: '8210.50' }, currency: { type: 'string', description: 'ISO 4217', example: 'PEN' } } },
  Links: { type: 'object', required: ['self'], properties: { self: { type: 'string', format: 'uri' }, next: { type: 'string', format: 'uri', description: 'Salvo en la última página.' }, prev: { type: 'string', format: 'uri', description: 'Salvo en la primera página.' } } },
  Meta: { type: 'object', required: ['requestDateTime'], properties: { requestDateTime: { type: 'string', format: 'date-time' } } },
  Holder: { type: 'object', required: ['identificationType', 'identification'], description: 'Identificación del usuario autenticado.', properties: { identificationType: { type: 'string', description: 'Códigos SBS (01 DNI, 02 CE, 05 Pasaporte, 06 RUC…)', example: '01' }, identification: { type: 'string', maxLength: 15 } } },
  AccountSummary: {
    type: 'object', required: ['accountId', 'productType', 'productName', 'currency', 'maskedAccountNumber', 'status', 'openingDate'],
    properties: {
      accountId: { type: 'string', minLength: 1, maxLength: 100 }, productType: { type: 'string', enum: ['SAVINGS', 'CHECKING', 'TERM_DEPOSIT', 'CTS', 'ELECTRONIC_MONEY', 'OTHER'] },
      productName: { type: 'string', maxLength: 70 }, currency: { type: 'string' }, maskedAccountNumber: { type: 'string', example: '****4821' },
      status: { type: 'string', enum: ['ACTIVE', 'BLOCKED', 'CLOSED'] }, openingDate: { type: 'string', format: 'date' }, closeDate: { type: 'string', format: 'date', description: 'Obligatorio si status es CLOSED.' }
    }
  },
  AccountList: { type: 'object', required: ['holder', 'accounts'], properties: { holder: { $ref: '#/components/schemas/Holder' }, accounts: { type: 'array', items: { $ref: '#/components/schemas/AccountSummary' } } } },
  Account: {
    type: 'object', required: ['accountId', 'holder', 'productType', 'productName', 'subType', 'currency', 'accountNumber', 'cci', 'status', 'openingDate'],
    properties: {
      accountId: { type: 'string' }, holder: { $ref: '#/components/schemas/Holder' }, productType: { type: 'string', enum: ['SAVINGS', 'CHECKING', 'TERM_DEPOSIT', 'CTS', 'ELECTRONIC_MONEY', 'OTHER'] },
      productName: { type: 'string', maxLength: 70 }, subType: { type: 'string', enum: ['INDIVIDUAL', 'JOINT_SIMPLE', 'JOINT_SEVERAL'] }, currency: { type: 'string' },
      accountNumber: { type: 'string', pattern: '^\\d{1,20}$' }, cci: { type: 'string', pattern: '^\\d{20}$' }, status: { type: 'string', enum: ['ACTIVE', 'BLOCKED', 'CLOSED'] },
      openingDate: { type: 'string', format: 'date' }, closeDate: { type: 'string', format: 'date' },
      interestRate: { type: 'object', properties: { rate: { type: 'string', example: '1.50' }, rateType: { const: 'TREA' } }, description: 'Obligatorio si el producto genera intereses.' },
      maturityDate: { type: 'string', format: 'date', description: 'Obligatorio en depósitos a plazo.' }
    }
  },
  Balances: {
    type: 'object', required: ['availableAmount', 'ledgerAmount', 'updateDateTime'],
    properties: { availableAmount: dinero, ledgerAmount: dinero, heldAmount: dinero, blockedAmount: dinero, availableOverdraft: dinero, updateDateTime: { type: 'string', format: 'date-time' } }
  },
  Transaction: {
    type: 'object', required: ['transactionId', 'status', 'transactionDateTime', 'creditDebitIndicator', 'amount', 'transactionCategory', 'regulatoryCategory', 'additionalEntryInformation', 'channel'],
    properties: {
      transactionId: { type: 'string', maxLength: 100 }, status: { type: 'string', enum: ['BOOKED', 'PENDING'] },
      transactionDateTime: { type: 'string', format: 'date-time' }, bookingDateTime: { type: 'string', format: 'date-time', description: 'Obligatorio si status es BOOKED.' },
      creditDebitIndicator: { type: 'string', enum: ['CREDIT', 'DEBIT'] }, amount: dinero,
      transactionCategory: { type: 'string', enum: ['TRANSFER', 'DEBIT_CARD_PURCHASE', 'ATM', 'CORRESPONDENT_AGENT', 'OTHER'] },
      regulatoryCategory: { type: 'string', enum: ['INTERBANK_TRANSFER', 'INTRABANK_TRANSFER', 'BILL_PAYMENT', 'DEBIT_CARD_PURCHASE', 'ATM_WITHDRAWAL', 'CASH_DEPOSIT', 'PAYROLL_CREDIT', 'DIRECT_DEBIT', 'INTEREST_EARNED', 'FEE_CHARGE', 'CREDIT_OPERATION', 'TAX_PAYMENT', 'OTHER'] },
      additionalEntryInformation: { type: 'string', maxLength: 255 }, merchantIndicator: { type: 'boolean', description: 'Obligatorio en cargos.' },
      merchant: { type: 'object', properties: { categoryCode: { type: 'string', pattern: '^\\d{4}$' }, name: { type: 'string', maxLength: 140 } } },
      counterparty: { type: 'object', description: 'Solo personas jurídicas.', properties: { identificationType: { type: 'string' }, identification: { type: 'string', maxLength: 34 }, name: { type: 'string', maxLength: 140 } } },
      channel: { type: 'string', enum: ['BRANCH', 'ATM', 'CORRESPONDENT_AGENT', 'MOBILE_BANKING', 'INTERNET_BANKING', 'BANKING_APP', 'DIGITAL_WALLET', 'POS', 'OTHER'] }
    }
  },
  OverdraftLimit: {
    type: 'object', required: ['overdraftFacility', 'updateDateTime'],
    properties: {
      overdraftFacility: { type: 'boolean' }, creditLine: dinero, usedAmount: dinero, availableAmount: dinero, startDate: { type: 'string', format: 'date-time' },
      interestRate: { type: 'object', properties: { rate: { type: 'string', example: '65.00' }, rateType: { const: 'TEA' } } }, updateDateTime: { type: 'string', format: 'date-time' }
    }
  },
  OverdraftTransaction: {
    type: 'object', required: ['transactionId', 'transactionDateTime', 'creditDebitIndicator', 'amount', 'additionalEntryInformation'],
    properties: { transactionId: { type: 'string' }, transactionDateTime: { type: 'string', format: 'date-time' }, bookingDateTime: { type: 'string', format: 'date-time' }, creditDebitIndicator: { type: 'string', enum: ['CREDIT', 'DEBIT'] }, amount: dinero, additionalEntryInformation: { type: 'string', maxLength: 255 } }
  }
};
const DATA_CUENTAS = {
  ReadAccountList: { $ref: '#/components/schemas/AccountList' },
  ReadAccountInformation: { $ref: '#/components/schemas/Account' },
  ReadAccountBalances: { $ref: '#/components/schemas/Balances' },
  ReadAccountTransactions: { type: 'array', items: { $ref: '#/components/schemas/Transaction' } },
  ReadOverdraftLimits: { $ref: '#/components/schemas/OverdraftLimit' },
  ReadOverdraftTransactions: { type: 'array', items: { $ref: '#/components/schemas/OverdraftTransaction' } }
};
const sobreRS = (data) => ({ type: 'object', required: ['data', 'links', 'meta'], properties: { data, links: { $ref: '#/components/schemas/Links' }, meta: { $ref: '#/components/schemas/Meta' } } });

function especificacionRS(e, v) {
  const paths = {};
  for (const r of RUTAS.filter((x) => e.tipos.includes(x.type))) {
    const id = r.type === CUENTAS ? 'accountId' : 'creditCardAccountId';
    const ruta = r.re.source.replace(/^\^/, '').replace(/\$$/, '').replace(/\\\//g, '/').replace('([^/]+)', `{${id}}`);
    const cuentas = r.type === CUENTAS;
    const coleccion = cuentas && ['ReadAccountList', 'ReadAccountTransactions', 'ReadOverdraftTransactions'].includes(r.action);
    const fechas = cuentas && ['ReadAccountTransactions', 'ReadOverdraftTransactions'].includes(r.action);
    const auth = { 'WWW-Authenticate': ref('#/components/headers/WWWAuthenticate') };
    paths[ruta] = {
      get: {
        tags: [TYPES[r.type].nombre], summary: ACTIONS[r.type][r.action], operationId: r.action,
        description: `Habilitado por la action ${r.action} (type ${r.type}). El RS valida por introspección que el token esté activo, que su grant esté autorizado y que lo incluya; ${r.recurso ? 'que el recurso esté entre los identifier consentidos; ' : ''}y la ventana validFrom / validTo (Cap. 7.1.1, Anexo 4 · 4.6). Con x-sfa-user-initiated: false, el acceso se limita a frequency (Cap. 7.1).${cuentas ? ' Cuerpos según la especificación de la API de Cuentas (SFA-API-CTA).' : ' Sin especificación técnica publicada: cuerpo de referencia del simulador.'}`,
        security: [{ mtls: [], bearer: [] }],
        parameters: [
          ...PARAM_FIRMA, ref('#/components/parameters/UserInitiated'), ref('#/components/parameters/Accept'),
          ...(r.recurso ? [{ name: id, in: 'path', required: true, schema: { type: 'string', minLength: 1, maxLength: 100 }, description: 'Identificador opaco obtenido del listado.', example: cuentas ? (e.productos.persona.find((x) => x.type === CUENTAS)?.id || 'ACC-4821') : (e.productos.persona.find((x) => x.type !== CUENTAS)?.id || 'CC-7731') }] : []),
          ...(fechas ? [ref('#/components/parameters/FromTransactionDate'), ref('#/components/parameters/ToTransactionDate')] : []),
          ...(coleccion ? [ref('#/components/parameters/PageSize'), ref('#/components/parameters/Cursor')] : [])
        ],
        responses: {
          200: { description: 'Datos', headers: FIRMA_RESP, content: { 'application/json': { schema: cuentas ? sobreRS(DATA_CUENTAS[r.action]) : { type: 'object' }, example: DATOS[r.action] } } },
          400: errDatos('Falta x-fapi-interaction-id o x-sfa-user-initiated, o un parámetro no tiene el formato esperado', ['invalid_request']),
          401: errDatos('Token inválido, no ligado al certificado o firma HTTP no válida. Sin Authorization: WWW-Authenticate Bearer, sin código ni cuerpo', ['invalid_token', 'invalid_signature'], { headers: auth }),
          403: errDatos('Operación o recurso no consentidos, o fuera de vigencia', ['insufficient_scope'], { headers: auth }),
          404: errDatos('La ruta no existe en la especificación de la API', ['not_found']),
          405: errDatos('Método no admitido', ['method_not_allowed'], { headers: { Allow: { schema: { type: 'string' }, example: 'GET' } } }),
          406: errDatos('El encabezado Accept no admite application/json', ['not_acceptable']),
          ...(fechas ? { 422: errDatos('Rango de fechas invertido o fuera de la profundidad histórica de 36 meses', ['invalid_date_range']) } : {}),
          429: errDatos('Acceso no iniciado por el usuario que excede frequency (frequency_exceeded) o límite de consumo superado (too_many_requests)', ['frequency_exceeded', 'too_many_requests'], { headers: { 'Retry-After': { schema: { type: 'integer' }, description: 'Segundos hasta poder repetir.' } } })
        }
      }
    };
  }
  return {
    openapi: '3.1.0',
    info: { title: `SFA · Resource Server (${e.nombre})`, version: '1.0.0', description: `APIs de datos de ${e.nombre} (ficticio). Rutas, actions y errores según el Anexo 1 y el Anexo 4 del Perfil de Seguridad FAPI 2.0 Perú; cuerpos de petición y respuesta de cuentas según la especificación técnica de la API de Cuentas (SFA-API-CTA, borrador 1.0.0). Rutas relativas a la ruta base de cada type.` },
    servers: [{ url: v.api }],
    tags: e.tipos.map((t) => ({ name: TYPES[t].nombre, description: t })),
    paths,
    components: {
      ...COMPONENTES_COMUNES,
      parameters: {
        ...COMPONENTES_COMUNES.parameters,
        UserInitiated: { name: 'x-sfa-user-initiated', in: 'header', required: true, schema: { type: 'string', enum: ['true', 'false'] }, description: 'true si la solicitud la inicia el usuario; false si la ERD la realiza sin su intervención (limitada a frequency, Cap. 7.1).', example: 'true' },
        Accept: { name: 'Accept', in: 'header', schema: { type: 'string' }, example: 'application/json' },
        PageSize: { name: 'pageSize', in: 'query', schema: { type: 'integer', minimum: 1, maximum: 100, default: 25 }, description: 'Registros por página.' },
        Cursor: { name: 'cursor', in: 'query', schema: { type: 'string' }, description: 'Cursor opaco tomado de los enlaces next o prev.' },
        FromTransactionDate: { name: 'fromTransactionDate', in: 'query', schema: { type: 'string', format: 'date' }, description: 'Fecha inicial, inclusive (hora de Lima). Sin fechas: últimos 30 días.' },
        ToTransactionDate: { name: 'toTransactionDate', in: 'query', schema: { type: 'string', format: 'date' }, description: 'Fecha final, inclusive. Profundidad histórica: 36 meses.' }
      },
      schemas: {
        ...COMPONENTES_COMUNES.schemas, ...(e.tipos.includes(CUENTAS) ? ESQUEMAS_CUENTAS : {}),
        ErrorResponse: {
          type: 'object', required: ['errors', 'meta'], description: 'Estructura de error de las APIs de datos (Anexo 12 · IV.7; sfa-data-common). Códigos en minúsculas.',
          properties: {
            errors: { type: 'array', minItems: 1, items: { type: 'object', required: ['code', 'title', 'detail'], properties: { code: { type: 'string', pattern: '^[a-z][a-z0-9_]*$' }, title: { type: 'string', maxLength: 255 }, detail: { type: 'string', maxLength: 2048 }, field: { type: 'string' } } } },
            meta: { type: 'object', required: ['requestDateTime'], properties: { requestDateTime: { type: 'string', format: 'date-time' } } }
          }
        }
      }
    }
  };
}

// ---------- Directorio ----------
function especificacionDirectorio(e, v) {
  return {
    openapi: '3.1.0',
    info: { title: 'SFA · Directorio Centralizado de Participantes', version: '1.0.0', description: 'Consulta de participantes tal como la usa el simulador: estado, roles, issuer, metadata y jwks_uri (Cap. 2.3 y 2.4). Simplificado: no cubre el registro de clientes (DCR) ni los certificados.' },
    servers: [{ url: v.directorio }],
    paths: {
      '/participantes/{organization_id}': {
        get: {
          tags: ['Participantes'], summary: 'Participante', security: [{ mtls: [] }],
          parameters: [{ name: 'organization_id', in: 'path', required: true, schema: { type: 'string' }, example: e.id }],
          responses: { 200: { description: 'Participante', content: { 'application/json': { schema: ref('#/components/schemas/Participante') } } }, 404: { description: 'No existe.' } }
        }
      }
    },
    components: {
      securitySchemes: { mtls: COMPONENTES_COMUNES.securitySchemes.mtls },
      schemas: {
        Participante: {
          type: 'object',
          properties: {
            organization_id: { type: 'string' }, organization_name: { type: 'string' }, roles: { type: 'array', items: { type: 'string', enum: ['ERD', 'EPD'] } },
            status: { type: 'string', example: 'Enabled' }, issuer: { type: 'string', format: 'uri' }, metadata: { type: 'string', format: 'uri' }, jwks_uri: { type: 'string', format: 'uri' }
          }
        }
      }
    }
  };
}

export const APIS = [
  { id: 'as', nombre: 'Authorization Server', archivo: (c) => `as-${c}.yaml`, generar: especificacionAS },
  { id: 'rs', nombre: 'Resource Server · cuentas y tarjetas', archivo: (c) => `rs-${c}.yaml`, generar: especificacionRS },
  { id: 'directorio', nombre: 'Directorio', archivo: () => 'directorio.yaml', generar: especificacionDirectorio }
];

// ---------- Ejemplos del Anexo 4 en cada operación (los mismos que la colección de Postman) ----------
const apiDe = (e) => (e.carpeta.startsWith('RS') ? 'rs' : e.carpeta === 'Directorio' ? 'directorio' : 'as');
const rutaDe = (e, v) => (e.id === 'as-jwks' ? new URL(v.jwks_uri).pathname : e.url.split('?')[0].replace(/^\{\{\w+\}\}/, '').replace(/\{\{(\w+)\}\}/g, '{$1}'));
const slug = (t) => t.normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^\w]+/g, '-').replace(/^-|-$/g, '').toLowerCase();

function añadirEjemplos(spec, api, entidad) {
  const v = entorno(entidad);
  for (const e of ENDPOINTS.filter((x) => apiDe(x) === api)) {
    const op = spec.paths[rutaDe(e, v)]?.[e.metodo.toLowerCase()];
    if (!op) continue;
    const sinCuerpo = {};
    const nuevos = new Set();
    for (const x of ejemplos(e, entidad)) {
      const r = (op.responses[x.codigo] ||= { description: x.nombre.replace(/^\d+\s*·?\s*/, '') });
      if (x.cuerpo === '' || x.cuerpo === undefined) { (sinCuerpo[x.codigo] ||= []).push(x); continue; }
      const tipo = x.html ? 'text/html' : 'application/json';
      r.content ||= {};
      const c = (r.content[tipo] ||= {});
      // Los ejemplos genéricos ({ error }) se sustituyen por los del Anexo 4.
      if (!nuevos.has(c)) { c.examples = {}; nuevos.add(c); }
      c.examples[slug(x.nombre)] = { summary: x.nombre, ...(x.motivo ? { description: x.motivo } : {}), value: x.cuerpo };
    }
    for (const [codigo, lista] of Object.entries(sinCuerpo)) {
      const r = op.responses[codigo];
      const detalle = lista.map((x) => `- **${x.nombre}**${x.motivo ? `: ${x.motivo}` : ''}`).join('\n');
      r.description = `${r.description}\n\n${detalle}`;
    }
  }
  return spec;
}

export function especificacion(id, claveEntidad) {
  const api = APIS.find((a) => a.id === id);
  const e = ENTIDADES[claveEntidad];
  const objeto = añadirEjemplos(api.generar(e, entorno(claveEntidad)), id, claveEntidad);
  return { objeto, yaml: `${aYAML(objeto)}\n`, archivo: api.archivo(claveEntidad) };
}
