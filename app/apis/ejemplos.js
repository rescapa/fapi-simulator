// Ejemplos de respuesta de cada endpoint: el caso correcto y los errores del Anexo 4 del
// Perfil FAPI 2.0 Perú (v1.0.0), con los códigos y motivos de sus tablas. Valores de la entidad elegida.
import { entorno } from './catalogo.js';
import { ENTIDADES, kidAS } from '../../core/entidades.js';

// Datos de ejemplo de cada API del RS (los mismos del simulador). Cuentas: esquemas de la
// especificación técnica de la API de Cuentas (SFA-API-CTA); tarjetas: sin especificación publicada.
const API = 'https://api.banco-andino.pe';
const META = { requestDateTime: '2026-12-11T09:30:00-05:00' };
const sobre = (ruta, data, links = {}) => ({ data, links: { self: `${API}${ruta}`, ...links }, meta: META });
const MOV = (n, fecha, cargo, importe, glosa, categoria, regulatoria, canal, extra = {}) => ({
  transactionId: `TX-ACC-4821-000${n}`, status: 'BOOKED', transactionDateTime: `${fecha}T10:00:00-05:00`, bookingDateTime: `${fecha}T10:00:00-05:00`,
  creditDebitIndicator: cargo ? 'DEBIT' : 'CREDIT', amount: { amount: importe, currency: 'PEN' }, transactionCategory: categoria, regulatoryCategory: regulatoria,
  additionalEntryInformation: glosa, ...(cargo ? { merchantIndicator: categoria === 'DEBIT_CARD_PURCHASE' } : {}), ...extra, channel: canal
});
export const DATOS = {
  ReadAccountList: sobre('/accounts/v1/accounts', {
    holder: { identificationType: '01', identification: '45678912' },
    accounts: [
      { accountId: 'ACC-1093', productType: 'CHECKING', productName: 'Corriente', currency: 'PEN', maskedAccountNumber: '****1093', status: 'ACTIVE', openingDate: '2023-04-15' },
      { accountId: 'ACC-4821', productType: 'SAVINGS', productName: 'Ahorros', currency: 'PEN', maskedAccountNumber: '****4821', status: 'ACTIVE', openingDate: '2022-03-15' }
    ]
  }),
  ReadAccountInformation: sobre('/accounts/v1/accounts/ACC-4821', {
    accountId: 'ACC-4821', holder: { identificationType: '01', identification: '45678912' }, productType: 'SAVINGS', productName: 'Ahorros', subType: 'INDIVIDUAL',
    currency: 'PEN', accountNumber: '19100000004821', cci: '00219100000000482158', status: 'ACTIVE', openingDate: '2022-03-15', interestRate: { rate: '1.50', rateType: 'TREA' }
  }),
  ReadAccountBalances: sobre('/accounts/v1/accounts/ACC-4821/balances', { availableAmount: { amount: '8210.50', currency: 'PEN' }, ledgerAmount: { amount: '8210.50', currency: 'PEN' }, updateDateTime: '2026-12-11T09:29:57-05:00' }),
  ReadAccountTransactions: sobre('/accounts/v1/accounts/ACC-4821/transactions?pageSize=2', [
    MOV(3, '2026-12-10', true, '250.00', 'TRANSFERENCIA A ANA', 'TRANSFER', 'INTERBANK_TRANSFER', 'MOBILE_BANKING'),
    MOV(2, '2026-12-09', true, '184.30', 'SUPERMERCADO PLAZA', 'DEBIT_CARD_PURCHASE', 'DEBIT_CARD_PURCHASE', 'POS', { merchant: { categoryCode: '5411', name: 'SUPERMERCADO PLAZA SAC' } })
  ], { next: `${API}/accounts/v1/accounts/ACC-4821/transactions?pageSize=2&cursor=bzoy` }),
  ReadOverdraftLimits: sobre('/accounts/v1/accounts/ACC-1093/overdraft-limits', {
    overdraftFacility: true, creditLine: { amount: '2000.00', currency: 'PEN' }, usedAmount: { amount: '0.00', currency: 'PEN' }, availableAmount: { amount: '2000.00', currency: 'PEN' },
    startDate: '2025-02-01T00:00:00-05:00', interestRate: { rate: '65.00', rateType: 'TEA' }, updateDateTime: '2026-12-11T09:29:57-05:00'
  }),
  ReadOverdraftTransactions: sobre('/accounts/v1/accounts/ACC-1093/overdraft-transactions', []),
  ReadCreditCardList: sobre('/credit-card-accounts/v1/accounts', [{ creditCardAccountId: 'CC-7731', brand: 'Visa Clásica', mask: '••7731' }]),
  ReadCreditCardInformation: sobre('/credit-card-accounts/v1/accounts/CC-7731', { creditCardAccountId: 'CC-7731', brand: 'Visa Clásica', mask: '••7731' }),
  ReadCreditCardStatementBalance: sobre('/credit-card-accounts/v1/accounts/CC-7731/statement-balance', { creditCardAccountId: 'CC-7731', statementBalance: { amount: '2620.00', currency: 'PEN' } }),
  ReadCreditCardCurrentBalance: sobre('/credit-card-accounts/v1/accounts/CC-7731/current-balance', { creditCardAccountId: 'CC-7731', currentBalance: { amount: '2620.00', currency: 'PEN' } }),
  ReadCreditCardLimits: sobre('/credit-card-accounts/v1/accounts/CC-7731/limits', { creditCardAccountId: 'CC-7731', approved: { amount: '12000.00', currency: 'PEN' }, available: { amount: '9380.00', currency: 'PEN' }, currency: 'PEN' }),
  ReadCreditCardTransactions: sobre('/credit-card-accounts/v1/accounts/CC-7731/transactions', [])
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

const FIRMA = e(401, 'invalid_signature', 'Firma del mensaje no válida', 'Falta la firma HTTP (RFC 9421) o el Content-Digest, o no verifican contra el JWKS del participante firmante (Cap. 4.2).');
const FIRMA_TOKEN = [
  e(401, 'invalid_client', 'Cliente no autenticado', 'Falla la autenticación mTLS o el certificado no corresponde al cliente registrado.'),
  FIRMA
];
const GM_COMUNES = [
  e(401, 'invalid_token', 'Token no válido', 'El access token falta, venció, está inactivo o no está vinculado al certificado presentado (cnf).'),
  FIRMA,
  e(403, 'insufficient_scope', 'Falta el scope', 'El access token no incluye grant_management_query (consulta, listado o historial) o grant_management_revoke (revocación), o se emitió para revocar otro grant.')
];
const NO_ENCONTRADO = e(404, 'invalid_grant_id', 'Grant no encontrado', 'El grant_id no existe o no pertenece al cliente ni al usuario; ambos casos reciben la misma respuesta.');
const PAGINACION = e(400, 'invalid_request', 'Parámetros no válidos', 'page o page-size no son enteros positivos, page-size supera 100, o status no es Authorised, Revoked ni Expired.', { detalle: 'Parámetros de paginación no válidos' });

const PAGINA = (base, data) => ({ data, links: { self: `${base}?page=1&page-size=25`, first: `${base}?page=1&page-size=25`, last: `${base}?page=1&page-size=25` }, meta: { totalRecords: data.length, totalPages: 1 } });

// Anexo 12 · IV.7: los errores de las APIs de datos usan ErrorResponse ({errors[], meta}); el 401 sin token va sin cuerpo.
const CODIGO_DATOS = { 404: 'not_found', 405: 'method_not_allowed', 406: 'not_acceptable', 429: 'frequency_exceeded' };
const aDatos = (x) => {
  if (x.codigo < 400 || (x.codigo === 401 && !x.cuerpo)) return x;
  const code = x.cuerpo?.error || CODIGO_DATOS[x.codigo];
  const titulo = x.nombre.split(' · ').slice(1).join(' · ');
  return { ...x, nombre: `${x.codigo} ${code} · ${titulo}`, cuerpo: { errors: [{ code, title: titulo, detail: x.cuerpo?.error_description || x.motivo }], meta: { requestDateTime: '2026-12-01T08:00:01-05:00' } } };
};

function rs(endpoint) {
  return rsBase(endpoint).map(aDatos);
}

function rsBase(endpoint) {
  const conRecurso = /\{\{(accountId|creditCardAccountId)\}\}/.test(endpoint.url);
  const movimientos = /^ReadAccountTransactions$|^ReadOverdraftTransactions$/.test(endpoint.action);
  const bearer = (error) => ({ cabeceras: { 'WWW-Authenticate': error ? `Bearer error="${error}"` : 'Bearer' } });
  return [
    ok(200, 'Datos', DATOS[endpoint.action]),
    e(400, 'invalid_request', 'Solicitud mal formada', 'Falta el encabezado x-fapi-interaction-id o x-sfa-user-initiated u otro parámetro obligatorio, o un parámetro (pageSize, cursor, fechas) no tiene el formato esperado.', { detalle: 'Falta x-sfa-user-initiated o no es true ni false' }),
    e(401, '', 'Token ausente', 'La solicitud no incluye Authorization; la respuesta incluye WWW-Authenticate: Bearer, sin código de error.', bearer()),
    e(401, 'invalid_token', 'Token no válido', 'La introspección indica que el access token venció, está inactivo o su grant está revocado o expirado, incluido el grant de un solo uso ya consumido (Cap. 7.1.1 y 8.6).', bearer('invalid_token')),
    e(401, 'invalid_token', 'Token no vinculado al certificado', 'El certificado de la conexión mTLS no coincide con el hash del claim cnf (Cap. 6.2).', { ...bearer('invalid_token'), detalle: 'Token no vinculado al certificado' }),
    e(401, 'invalid_signature', 'Firma del mensaje no válida', 'Falta la firma HTTP (RFC 9421) o el Content-Digest, o no verifican contra el JWKS del participante firmante (Cap. 4.2).', bearer('invalid_signature')),
    e(403, 'insufficient_scope', 'Operación no consentida', `El grant no incluye la action ${endpoint.action} (Anexo 1).`, { ...bearer('insufficient_scope'), detalle: 'Operación no consentida' }),
    ...(conRecurso ? [e(403, 'insufficient_scope', 'Recurso no consentido', 'El identificador no está entre los consentidos (identifier) o no existe; ambos casos reciben la misma respuesta.', bearer('insufficient_scope'))] : []),
    e(403, 'insufficient_scope', 'Permiso fuera de vigencia', 'La solicitud llega fuera del rango validFrom/validTo del objeto de authorization_details que la habilita.', bearer('insufficient_scope')),
    e(404, '', 'Endpoint inexistente', 'La ruta o el método no existen en la especificación de la API.'),
    e(405, '', 'Método no admitido', 'El método HTTP no está definido para la ruta; la respuesta incluye el encabezado Allow.', { cabeceras: { Allow: 'GET' } }),
    e(406, '', 'Formato no aceptable', 'El encabezado Accept no admite application/json.'),
    ...(movimientos ? [e(422, 'invalid_date_range', 'Error de negocio', 'El rango de fechas está invertido o excede la profundidad histórica de 36 meses (API de Cuentas, numeral 5.4).', { detalle: 'El rango está invertido o excede la profundidad histórica de 36 meses' })] : []),
    e(429, 'frequency_exceeded', 'Frecuencia autorizada superada', 'Acceso no iniciado por el usuario (x-sfa-user-initiated: false) cuando el acceso del periodo de frequency ya se completó o pasaron 60 min desde su inicio (Cap. 7.1; Anexo 12 · IV.6). Retry-After: segundos hasta el inicio del periodo siguiente.', { cabeceras: { 'Retry-After': '86400' } })
  ];
}

const porEndpoint = () => ({
  'dir-participante': [
    ok(200, 'Participante', { organization_id: v.organization_id, organization_name: `${ent.nombre} (${ent.ficticio})`, roles: ['EPD'], status: 'Enabled', issuer: v.issuer, metadata: `${v.issuer}/.well-known/openid-configuration`, jwks_uri: v.jwks_uri }),
    e(404, '', 'Participante no encontrado', 'El organization_id no existe en el Directorio.')
  ],
  'as-metadata': [ok(200, 'Metadata', {
    issuer: v.issuer, authorization_endpoint: `${v.issuer}/authorize`, pushed_authorization_request_endpoint: `${v.issuer}/par`, token_endpoint: `${v.issuer}/token`,
    grant_management_endpoint: `${v.issuer}/grants`, sfa_pre_grant_endpoint: `${v.issuer}/pre-grants`, grant_management_actions_supported: ['query', 'revoke', 'create', 'merge', 'replace'], grant_management_action_required: false, jwks_uri: v.jwks_uri,
    require_pushed_authorization_requests: true, require_signed_request_object: true, authorization_response_iss_parameter_supported: true,
    scopes_supported: ['openid', 'offline_access', 'grant_management_query', 'grant_management_revoke'], grant_types_supported: ['authorization_code', 'refresh_token'],
    response_types_supported: ['code'], response_modes_supported: ['jwt'], token_endpoint_auth_methods_supported: ['tls_client_auth'],
    tls_client_certificate_bound_access_tokens: true, code_challenge_methods_supported: ['S256'], authorization_details_types_supported: ent.tipos,
    acr_values_supported: ['urn:sfa:pe:acr:reforzada'], claims_supported: ['iss', 'sub', 'aud', 'exp', 'iat', 'auth_time', 'nonce', 'acr', 'amr'], claims_parameter_supported: false, subject_types_supported: ['public'],
    mtls_endpoint_aliases: { pushed_authorization_request_endpoint: `${v.mtls}/par`, token_endpoint: `${v.mtls}/token`, grant_management_endpoint: `${v.mtls}/grants`, sfa_pre_grant_endpoint: `${v.mtls}/pre-grants` }
  })],
  'as-jwks': [ok(200, 'JWKS', { keys: [{ kty: 'EC', crv: 'P-256', x: 'f83OJ3D2xF1Bg8vub9tLe1gHMzV76e8Tus9uPHvRVEU', y: 'x_FEzRu9m36HLN_tue659LNpXW6pCyStikYjKIWI5a0', alg: 'ES256', kid: kidAS(ent.clave), use: 'sig' }] })],
  'as-par': [
    ok(201, 'request_uri emitido', { request_uri: 'urn:ietf:params:oauth:request_uri:6esc_11ACC5bwc014ltc14eY22c', expires_in: 90 }),
    e(400, 'invalid_request', 'Solicitud mal formada', 'Falta el parámetro request o un parámetro obligatorio del request object (por ejemplo sfa_user o response_type), o sfa_user.documentType no pertenece al catálogo del Anexo 1 (numeral 7).', { detalle: 'sfa_user.documentType no pertenece al catálogo del Anexo 1' }),
    e(400, 'invalid_request_object', 'Request object no válido', 'La firma no verifica, el algoritmo no es PS256 ni ES256, aud no es el issuer, exp o nbf fuera de vigencia (más de 60 min entre ambos) o el jti ya se usó.'),
    e(400, 'invalid_authorization_details', 'Permisos no válidos', 'authorization_details no cumple la estructura del perfil, o incluye un type o una action fuera del Anexo 1 o de los registrados por el cliente, o validTo supera la vigencia máxima de la finalidad.', { detalle: 'authorization_details[0].validTo excede la vigencia máxima de BAN-01 (12 meses)' }),
    e(400, 'invalid_authorization_details', 'Recurrencia mezclada', 'Considerando el grant resultante, combina objetos con recurringIndicator true y false, aunque sean de types distintos (Anexo 12 · II.6.6, que extiende el Cap. 7.2).', { detalle: 'el grant resultante combina objetos con recurringIndicator true y false' }),
    e(400, 'invalid_scope', 'Scopes no admitidos', 'Se piden a la vez offline_access y grant_management_revoke (Cap. 8.7), o un scope no admitido (falta openid, scopes OIDC de datos o scopes estáticos).', { detalle: 'offline_access y grant_management_revoke no pueden combinarse' }),
    e(400, 'invalid_request', 'Acción de Grant Management no válida', 'grant_management_action distinto de create, merge o replace; merge o replace sin grant_id; create con grant_id; o revocación sin grant_id.', { detalle: 'Acción de Grant Management no válida' }),
    e(400, 'invalid_grant_id', 'Grant no utilizable', 'El grant_id no existe, es de otro cliente o no está en estado autorizado.'),
    e(400, 'invalid_request', 'Redirección no registrada', 'El redirect_uri no coincide exactamente con alguno de los registrados para el cliente.', { detalle: 'Redirección no registrada' }),
    e(400, 'unauthorized_client', 'Fuera del rol habilitado', 'Los permisos solicitados exceden el rol habilitado del cliente en el Directorio (Cap. 2.4).'),
    e(400, 'invalid_request', 'Parámetro no admitido', 'El request object incluye acr_values o claims: el nivel y los métodos de autenticación del titular no los pide el Cliente OAuth (Cap. 4).', { detalle: 'Parámetro no admitido' }),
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
    ok(200, 'Tokens para revocar (scope grant_management_revoke): grant_id del grant a revocar, sin refresh token ni authorization_details', { access_token: JWT, id_token: JWT, token_type: 'Bearer', expires_in: 600, grant_id: GRANT }),
    ok(200, 'Tokens de un grant de un solo uso (sin refresh token)', { access_token: JWT, id_token: JWT, token_type: 'Bearer', expires_in: 600, grant_id: GRANT, authorization_details: [{ ...AD[0], recurringIndicator: false, frequency: undefined }] }, { motivo: 'Con recurringIndicator false en todos los objetos, el AS no emite refresh token aunque se pida offline_access (Cap. 8.6).' }),
    e(400, 'invalid_request', 'Solicitud mal formada', 'Falta un parámetro obligatorio: code, redirect_uri o code_verifier.', { detalle: 'Falta code_verifier' }),
    e(400, 'invalid_grant', 'Código no válido', 'El código venció (60 s), ya se usó, es de otro cliente o el redirect_uri no coincide. Ante su reutilización, el AS revoca además los tokens emitidos a partir de él.', { detalle: 'Código ya utilizado' }),
    e(400, 'invalid_grant', 'PKCE no válido', 'El code_verifier no corresponde al code_challenge de la solicitud.', { detalle: 'PKCE no válido' }),
    e(400, 'unsupported_grant_type', 'Tipo de grant no admitido', 'grant_type distinto de authorization_code o refresh_token.'),
    ...FIRMA_TOKEN
  ],
  'as-token-refresh': [
    ok(200, 'Nuevo access token (con grant_id y authorization_details, sin ID Token)', { access_token: JWT, token_type: 'Bearer', expires_in: 600, grant_id: GRANT, authorization_details: AD }),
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
