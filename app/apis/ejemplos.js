// Ejemplos de respuesta de cada endpoint: el caso correcto y los errores del Anexo 4 del
// Perfil FAPI 2.0 Perú (V3), con los códigos y motivos de sus tablas. Valores de la entidad elegida.
import { entorno } from './catalogo.js';
import { ENTIDADES, kidAS } from '../../core/entidades.js';

// Datos de ejemplo de cada API del RS (los mismos del simulador).
export const DATOS = {
  ReadAccountList: { data: [{ accountId: 'ACC-4821', nickname: 'Ahorros', mask: '••4821', currency: 'PEN' }] },
  ReadAccountInformation: { data: { accountId: 'ACC-4821', nickname: 'Ahorros', mask: '••4821', currency: 'PEN' } },
  ReadAccountBalances: { data: { accountId: 'ACC-4821', available: { amount: '8210.50', currency: 'PEN' } } },
  ReadAccountTransactions: { data: [{ fecha: '2026-11-28', concepto: 'Pago de haberes', importe: 3500, currency: 'PEN' }] },
  ReadOverdraftLimits: { data: { accountId: 'ACC-1093', limit: { amount: '2000.00', currency: 'PEN' } } },
  ReadOverdraftTransactions: { data: [] },
  ReadCreditCardList: { data: [{ creditCardAccountId: 'CC-7731', brand: 'Visa Clásica', mask: '••7731' }] },
  ReadCreditCardInformation: { data: { creditCardAccountId: 'CC-7731', brand: 'Visa Clásica', mask: '••7731' } },
  ReadCreditCardStatementBalance: { data: { creditCardAccountId: 'CC-7731', statementBalance: { amount: '2620.00', currency: 'PEN' } } },
  ReadCreditCardCurrentBalance: { data: { creditCardAccountId: 'CC-7731', currentBalance: { amount: '2620.00', currency: 'PEN' } } },
  ReadCreditCardLimits: { data: { creditCardAccountId: 'CC-7731', approved: { amount: '12000.00' }, available: { amount: '9380.00' }, currency: 'PEN' } },
  ReadCreditCardTransactions: { data: [] }
};

let v = entorno('andino');
let ent = ENTIDADES.andino;
const GRANT = 'grt_7c3e9a1f-2b4d-4e8a-9f01-5d6c7b8a9e0f';
const AD = [{
  type: 'urn:sfa:pe:accounts:v1', actions: ['ReadAccountList', 'ReadAccountBalances', 'ReadAccountTransactions'],
  purpose: { code: 'BAN-01', detail: 'Evaluar tu solicitud de préstamo personal con tus saldos y movimientos.' },
  recurringIndicator: true, frequency: 'FREQ=WEEKLY;INTERVAL=1', validFrom: '2026-12-03T00:00:00Z', validTo: '2027-06-03T00:00:00Z', identifier: ['ACC-4821', 'ACC-1093']
}];
const JWT = 'eyJhbGciOiJFUzI1NiIsImtpZCI6InNpZy1hcy1hbmRpbm8tMjAyNi0xMSJ9…';

// Errores: [código HTTP, error, descripción del Anexo 4, motivo].
const e = (codigo, error, descripcion, motivo, extra = {}) => ({ codigo, nombre: `${codigo} ${error || ''} · ${descripcion}`.replace('  ', ' '), cuerpo: error ? { error, ...(extra.detalle ? { error_description: extra.detalle } : {}) } : '', motivo, ...extra });
const ok = (codigo, nombre, cuerpo, extra = {}) => ({ codigo, nombre: `${codigo} · ${nombre}`, cuerpo, ...extra });

const FIRMA_TOKEN = [
  e(401, 'invalid_client', 'Cliente no autenticado', 'Falla la autenticación mTLS o el certificado no corresponde al cliente registrado.'),
  e(401, 'invalid_signature', 'Firma del mensaje no válida', 'Falta la firma HTTP (RFC 9421) o el Content-Digest, o no verifican contra el JWKS del participante (Cap. 4.2). El Anexo 4 solo tabula este código para las APIs del RS; el simulador lo usa también aquí.')
];
const GM_COMUNES = [
  e(401, 'invalid_token', 'Token no válido', 'El access token falta, venció, está inactivo o no está vinculado al certificado presentado (cnf).'),
  e(403, 'insufficient_scope', 'Falta el scope', 'El access token no incluye grant_management_query (consulta, listado o historial) o grant_management_revoke (revocación), o se emitió para revocar otro grant.')
];
const NO_ENCONTRADO = e(404, '', 'Grant no encontrado', 'El grant_id no existe o no pertenece al cliente ni al usuario; ambos casos reciben la misma respuesta.');
const PAGINACION = e(400, 'invalid_request', 'Parámetros no válidos', 'page o page-size no son enteros positivos, page-size supera 100, o status no es Authorised, Revoked ni Expired.', { detalle: 'Parámetros de paginación no válidos' });

const PAGINA = (base, data) => ({ data, links: { self: `${base}?page=1&page-size=25`, first: `${base}?page=1&page-size=25`, last: `${base}?page=1&page-size=25` }, meta: { totalRecords: data.length, totalPages: 1 } });

function rs(endpoint) {
  const conRecurso = /\{\{(accountId|creditCardAccountId)\}\}/.test(endpoint.url);
  const bearer = (error) => ({ cabeceras: { 'WWW-Authenticate': error ? `Bearer error="${error}"` : 'Bearer' } });
  return [
    ok(200, 'Datos', DATOS[endpoint.action]),
    e(400, 'invalid_request', 'Solicitud mal formada', 'Falta el encabezado x-fapi-interaction-id u otro parámetro obligatorio, o un parámetro no tiene el formato esperado.', { detalle: 'Falta x-fapi-interaction-id' }),
    e(401, '', 'Token ausente', 'La solicitud no incluye Authorization; la respuesta incluye WWW-Authenticate: Bearer, sin código de error.', bearer()),
    e(401, 'invalid_token', 'Token no válido', 'La introspección indica que el access token venció, está inactivo o su grant está revocado o expirado (Cap. 7.1.1).', bearer('invalid_token')),
    e(401, 'invalid_token', 'Token no vinculado al certificado', 'El certificado de la conexión mTLS no coincide con el hash del claim cnf (Cap. 6.2).', { ...bearer('invalid_token'), detalle: 'Token no vinculado al certificado' }),
    e(401, 'invalid_signature', 'Firma del mensaje no válida', 'Falta la firma HTTP (RFC 9421) o el Content-Digest, o no verifican contra el JWKS del participante firmante (Cap. 4.2).', bearer('invalid_signature')),
    e(403, 'insufficient_scope', 'Operación no consentida', `El grant no incluye la action ${endpoint.action} (Anexo 1).`, { ...bearer('insufficient_scope'), detalle: 'Operación no consentida' }),
    ...(conRecurso ? [e(403, 'insufficient_scope', 'Recurso no consentido', 'El identificador no está entre los consentidos (identifier) o no existe; ambos casos reciben la misma respuesta.', bearer('insufficient_scope'))] : []),
    e(403, 'insufficient_scope', 'Permiso fuera de vigencia', 'La solicitud llega fuera del rango validFrom/validTo del objeto de authorization_details que la habilita.', bearer('insufficient_scope')),
    e(403, 'insufficient_scope', 'Consentimiento de un solo uso ya utilizado', 'El grant de uso único (recurringIndicator = false) ya fue consumido.', { ...bearer('insufficient_scope'), detalle: 'Consentimiento de un solo uso ya utilizado' }),
    e(404, '', 'Endpoint inexistente', 'La ruta o el método no existen en la especificación de la API.')
  ];
}

const porEndpoint = () => ({
  'dir-participante': [
    ok(200, 'Participante', { organization_id: v.organization_id, organization_name: `${ent.nombre} (${ent.ficticio})`, roles: ['EPD'], status: 'Enabled', issuer: v.issuer, metadata: `${v.issuer}/.well-known/openid-configuration`, jwks_uri: v.jwks_uri }),
    e(404, '', 'Participante no encontrado', 'El organization_id no existe en el Directorio.')
  ],
  'as-metadata': [ok(200, 'Metadata', {
    issuer: v.issuer, authorization_endpoint: `${v.issuer}/authorize`, pushed_authorization_request_endpoint: `${v.issuer}/par`, token_endpoint: `${v.issuer}/token`,
    grant_management_endpoint: `${v.issuer}/grants`, grant_management_actions_supported: ['create', 'merge', 'replace', 'query', 'revoke'], jwks_uri: v.jwks_uri,
    require_pushed_authorization_requests: true, response_types_supported: ['code'], response_modes_supported: ['jwt'], token_endpoint_auth_methods_supported: ['tls_client_auth'],
    tls_client_certificate_bound_access_tokens: true, code_challenge_methods_supported: ['S256'], authorization_details_types_supported: ent.tipos,
    acr_values_supported: ['urn:sfa:pe:acr:reforzada'], claims_supported: ['sub', 'acr', 'amr', 'auth_time'], subject_types_supported: ['public'],
    mtls_endpoint_aliases: { pushed_authorization_request_endpoint: `${v.mtls}/par`, token_endpoint: `${v.mtls}/token`, grant_management_endpoint: `${v.mtls}/grants` }
  })],
  'as-jwks': [ok(200, 'JWKS', { keys: [{ kty: 'EC', crv: 'P-256', x: 'f83OJ3D2xF1Bg8vub9tLe1gHMzV76e8Tus9uPHvRVEU', y: 'x_FEzRu9m36HLN_tue659LNpXW6pCyStikYjKIWI5a0', alg: 'ES256', kid: kidAS(ent.clave), use: 'sig' }] })],
  'as-par': [
    ok(201, 'request_uri emitido', { request_uri: 'urn:ietf:params:oauth:request_uri:6esc_11ACC5bwc014ltc14eY22c', expires_in: 90 }),
    e(400, 'invalid_request', 'Solicitud mal formada', 'Falta el parámetro request o un parámetro obligatorio del request object (por ejemplo sfa_user o response_type).', { detalle: 'Falta el parámetro request' }),
    e(400, 'invalid_request_object', 'Request object no válido', 'La firma no verifica, el algoritmo no es PS256 ni ES256, aud no es el issuer, exp o nbf fuera de vigencia (más de 60 min entre ambos) o el jti ya se usó.'),
    e(400, 'invalid_authorization_details', 'Permisos no válidos', 'authorization_details no cumple la estructura del perfil, o incluye un type o una action fuera del Anexo 1 o de los registrados por el cliente, o validTo supera la vigencia máxima de la finalidad.', { detalle: 'authorization_details[0].validTo excede la vigencia máxima de BAN-01 (12 meses)' }),
    e(400, 'invalid_scope', 'Scopes no admitidos', 'Se piden a la vez offline_access y grant_management_revoke (Cap. 8.7), o un scope no admitido (falta openid, scopes OIDC de datos o scopes estáticos).', { detalle: 'offline_access y grant_management_revoke no pueden combinarse' }),
    e(400, 'invalid_request', 'Acción de Grant Management no válida', 'grant_management_action distinto de create, merge o replace; merge o replace sin grant_id; create con grant_id; o revocación sin grant_id.', { detalle: 'Acción de Grant Management no válida' }),
    e(400, 'invalid_grant_id', 'Grant no utilizable', 'El grant_id no existe, es de otro cliente o no está en estado autorizado.'),
    e(400, 'invalid_request', 'Redirección no registrada', 'El redirect_uri no coincide exactamente con alguno de los registrados para el cliente.', { detalle: 'Redirección no registrada' }),
    e(400, 'unauthorized_client', 'Fuera del rol habilitado', 'Los permisos solicitados exceden el rol habilitado del cliente en el Directorio (Cap. 2.4).'),
    e(400, 'invalid_request', 'Parámetro no admitido', 'El request object incluye acr_values o claims: el nivel y los métodos de autenticación del titular no los pide el Cliente OAuth (Cap. 4). La tabla del Anexo 4 escribe «Invalidad_request» por errata.', { detalle: 'Parámetro no admitido' }),
    ...FIRMA_TOKEN
  ],
  'as-authorize': [
    ok(303, 'Autorizado (JARM con code)', '', { cabeceras: { Location: `${v.redirect_uri}?response=${JWT}` }, motivo: `Contenido de la respuesta JARM: {"iss":"${v.issuer}","aud":"<client_id>","exp":…,"code":"…","state":"…"}` }),
    { ...e(303, 'access_denied', 'Rechazo del usuario', 'El usuario rechaza el consentimiento, o no se completan las firmas de la actuación conjunta en plazo (Cap. 8.8). Va dentro del JARM.'), cuerpo: '', cabeceras: { Location: `${v.redirect_uri}?response=${JWT}` } },
    { ...e(303, 'access_denied', 'Usuario distinto del esperado', 'El usuario autenticado no corresponde al documento informado en sfa_user (Cap. 5.2). Va dentro del JARM.'), cuerpo: '', cabeceras: { Location: `${v.redirect_uri}?response=${JWT}` } },
    { ...e(303, 'access_denied', 'Solicitud decaída', 'Se supera el plazo máximo de la solicitud de autorización (Cap. 8.2). Va dentro del JARM.'), cuerpo: '', cabeceras: { Location: `${v.redirect_uri}?response=${JWT}` } },
    { ...e(400, 'invalid_request_uri', 'request_uri no válido', 'El request_uri expiró, ya se usó o es de otro cliente (Cap. 5.2). El AS muestra una página de error, sin redirigir al usuario.'), cuerpo: '<!doctype html><title>Este enlace ya no es válido</title>…', html: true }
  ],
  'as-token-code': [
    ok(200, 'Tokens', { access_token: JWT, id_token: JWT, token_type: 'Bearer', expires_in: 600, refresh_token: '8xLOxBtZp8', grant_id: GRANT, authorization_details: AD }),
    e(400, 'invalid_request', 'Solicitud mal formada', 'Falta un parámetro obligatorio: code, redirect_uri o code_verifier.', { detalle: 'Falta code_verifier' }),
    e(400, 'invalid_grant', 'Código no válido', 'El código venció (60 s), ya se usó, es de otro cliente o el redirect_uri no coincide. Ante su reutilización, el AS revoca además los tokens emitidos a partir de él.', { detalle: 'Código ya utilizado' }),
    e(400, 'invalid_grant', 'PKCE no válido', 'El code_verifier no corresponde al code_challenge de la solicitud.', { detalle: 'PKCE no válido' }),
    e(400, 'unsupported_grant_type', 'Tipo de grant no admitido', 'grant_type distinto de authorization_code o refresh_token.'),
    ...FIRMA_TOKEN
  ],
  'as-token-refresh': [
    ok(200, 'Nuevo access token', { access_token: JWT, token_type: 'Bearer', expires_in: 600 }),
    e(400, 'invalid_request', 'Solicitud mal formada', 'Falta el refresh_token.', { detalle: 'Falta refresh_token' }),
    e(400, 'invalid_grant', 'Refresh token no válido', 'No existe, es de otro cliente, lo invalidó un merge o un replace, o su grant no está en estado autorizado.', { detalle: 'Refresh token invalidado: operación merge' }),
    e(400, 'unsupported_grant_type', 'Tipo de grant no admitido', 'grant_type distinto de authorization_code o refresh_token.'),
    ...FIRMA_TOKEN
  ],
  'gm-listado': [
    ok(200, 'Resumen paginado', PAGINA(`${v.mtls}/grants`, [{ grant_id: GRANT, status: 'Authorised', created_at: '2026-12-03T14:02:00Z', validTo: '2027-06-03T00:00:00Z' }, { grant_id: 'grt_1d0a8e…', status: 'Revoked', created_at: '2026-10-20T09:40:00Z', validTo: '2027-04-20T00:00:00Z' }])),
    PAGINACION, ...GM_COMUNES
  ],
  'gm-consulta': [
    ok(200, 'Grant', { grant_id: GRANT, status: 'Authorised', created_at: '2026-12-03T14:02:00Z', validTo: '2027-06-03T00:00:00Z', authorization_details: AD }),
    ...GM_COMUNES, NO_ENCONTRADO
  ],
  'gm-historial': [
    ok(200, 'Eventos', PAGINA(`${v.mtls}/grants/${GRANT}/history`, [{ type: 'created', time: '2026-12-03T14:02:00Z', channel: 'ERD' }, { type: 'merged', time: '2026-12-05T09:15:00Z', channel: 'ERD' }, { type: 'revoked', time: '2026-12-10T10:40:00Z', channel: 'EPD' }])),
    PAGINACION, ...GM_COMUNES, NO_ENCONTRADO
  ],
  'gm-revocar': [
    ok(204, 'Revocado', ''),
    ok(204, 'Ya revocado o expirado: sin cambios', '', { motivo: 'Revocar un grant ya revocado o expirado responde 204 sin cambiar su estado ni emitir evento.' }),
    ...GM_COMUNES, NO_ENCONTRADO
  ]
});

const cache = {};
export function ejemplos(endpoint, clave = 'andino') {
  v = entorno(clave);
  ent = ENTIDADES[clave];
  cache[clave] ||= porEndpoint();
  return cache[clave][endpoint.id] || (endpoint.op === 'llamarRS' ? rs(endpoint) : []);
}
