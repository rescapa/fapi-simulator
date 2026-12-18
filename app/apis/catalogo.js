// Catálogo de endpoints de la consola de APIs: una sola fuente para la colección, las
// especificaciones OpenAPI y la colección de Postman de referencia.
import { ENTIDADES, urls } from '../../core/entidades.js';
import { RUTAS, ACTIONS, CUENTAS, TYPES } from '../../core/catalogo.js';
import { ERD, DIRECTORIO } from '../../core/sfa.js';

// Variables de entorno de una entidad (las que no dependen de respuestas anteriores).
export function entorno(clave) {
  const e = ENTIDADES[clave];
  const u = urls(e);
  return {
    directorio: DIRECTORIO, organization_id: e.id, issuer: u.issuer, mtls: u.mtls, api: u.api, jwks_uri: u.jwksUri,
    client_id: ERD.clientId, redirect_uri: ERD.redirectUri
  };
}

// Variables que la consola rellena con las respuestas.
export const CAPTURADAS = ['request_uri', 'code', 'code_verifier', 'access_token', 'refresh_token', 'grant_id', 'accountId', 'creditCardAccountId'];

const rutaRS = (r) => r.re.source.replace(/^\^/, '').replace(/\$$/, '').replace(/\\\//g, '/')
  .replace('([^/]+)', r.type === CUENTAS ? '{{accountId}}' : '{{creditCardAccountId}}');

// Request object por defecto del PAR (alta): la consola añade iss, aud, iat, nbf, exp, jti,
// code_challenge y state, y lo firma con la clave de Firma JWS de Finanzia.
export function requestObjectAlta() {
  const hoy = new Date();
  hoy.setUTCHours(0, 0, 0, 0);
  const hasta = new Date(hoy);
  hasta.setUTCMonth(hasta.getUTCMonth() + 6);
  const f = (d) => d.toISOString().replace('.000Z', 'Z');
  const base = { purpose: { code: 'BAN-01', detail: 'Evaluar tu solicitud de préstamo personal con tus saldos y movimientos.' }, recurringIndicator: true, frequency: 'FREQ=WEEKLY;INTERVAL=1', validFrom: f(hoy), validTo: f(hasta) };
  return {
    response_type: 'code', response_mode: 'jwt', redirect_uri: ERD.redirectUri,
    scope: 'openid offline_access grant_management_query',
    grant_management_action: 'create',
    sfa_user: { documentType: '01', documentNumber: '45678912' },
    authorization_details: [{ type: CUENTAS, ...base, actions: ['ReadAccountList', 'ReadAccountBalances', 'ReadAccountTransactions'] }]
  };
}

// Cada endpoint: carpeta, nombre, método, URL con {{variables}}, operación del simulador y requisitos.
// mtls: va por la conexión mTLS; firma: firma HTTP (RFC 9421); bearer: Authorization con el access token.
export const ENDPOINTS = [
  {
    id: 'dir-participante', carpeta: 'Directorio', nombre: 'Participante (EPD)', metodo: 'GET', url: '{{directorio}}/participantes/{{organization_id}}', op: 'directorio', mtls: true,
    descripcion: 'Estado, roles, issuer y ubicación de la metadata y del JWKS de la EPD. Finanzia lo consulta antes de conectar (Cap. 2.3 y 2.4).'
  },
  {
    id: 'as-metadata', carpeta: 'AS · Descubrimiento', nombre: 'Metadata del AS', metodo: 'GET', url: '{{issuer}}/.well-known/openid-configuration', op: 'metadata',
    descripcion: 'Metadata del AS (RFC 8414, OpenID Connect Discovery): endpoints, mtls_endpoint_aliases, algoritmos, acr y tipos de authorization_details (Cap. 2.4). La petición no va firmada; la respuesta sí (Anexo 12 · I.9.1).'
  },
  {
    id: 'as-jwks', carpeta: 'AS · Descubrimiento', nombre: 'JWKS del AS', metodo: 'GET', url: '{{jwks_uri}}', op: 'jwks',
    descripcion: 'Claves públicas de Firma JWS del AS: verifican JARM, ID Token, access token y firmas HTTP de sus respuestas (Cap. 4.2).'
  },
  {
    id: 'as-par', carpeta: 'AS · Autorización', nombre: 'Solicitud PAR', metodo: 'POST', url: '{{mtls}}/par', op: 'par', mtls: true, firma: true, cuerpo: 'request',
    descripcion: 'Envía por mTLS el request object firmado (JAR) con authorization_details (RAR) y sfa_user. Responde un request_uri de un solo uso que caduca a los 90 s (Cap. 5).'
  },
  {
    id: 'as-authorize', carpeta: 'AS · Autorización', nombre: 'Autorización (navegador)', metodo: 'GET', url: '{{issuer}}/authorize?client_id={{client_id}}&request_uri={{request_uri}}', op: 'authorize',
    descripcion: 'La abre el navegador de la usuaria: autenticación reforzada y consentimiento. La consola la muestra en una ventana y recoge el code del JARM (Cap. 5.2).'
  },
  {
    id: 'as-token-code', carpeta: 'AS · Autorización', nombre: 'Canje del código (PKCE)', metodo: 'POST', url: '{{mtls}}/token', op: 'token', mtls: true, firma: true,
    cuerpo: { grant_type: 'authorization_code', code: '{{code}}', redirect_uri: '{{redirect_uri}}', code_verifier: '{{code_verifier}}', client_id: '{{client_id}}' },
    descripcion: 'Canjea el código por el access token (600 s, ligado al certificado), el ID Token, el refresh token, el grant_id y los authorization_details (Cap. 8.4).'
  },
  {
    id: 'as-token-refresh', carpeta: 'AS · Autorización', nombre: 'Renovación (refresh_token)', metodo: 'POST', url: '{{mtls}}/token', op: 'token', mtls: true, firma: true,
    cuerpo: { grant_type: 'refresh_token', refresh_token: '{{refresh_token}}', client_id: '{{client_id}}' },
    descripcion: 'Renueva el access token sin la usuaria mientras el grant esté autorizado. El refresh token no rota (Cap. 8.6).'
  },
  {
    id: 'gm-listado', carpeta: 'AS · Grant Management', nombre: 'Listado de grants', metodo: 'GET', url: '{{mtls}}/grants?page=1&page-size=25', op: 'listarGrants', mtls: true, firma: true, bearer: true,
    descripcion: 'Resumen paginado (grant_id, status, created_at, validTo) de los grants que la usuaria dio a este cliente; nunca los de otras ERD. Extensión del SFA (Cap. 8.5).'
  },
  {
    id: 'gm-consulta', carpeta: 'AS · Grant Management', nombre: 'Consulta de un grant', metodo: 'GET', url: '{{mtls}}/grants/{{grant_id}}', op: 'consultarGrant', mtls: true, firma: true, bearer: true,
    descripcion: 'Estado, alcance (authorization_details) y vigencia del grant, sin datos de las cuentas ni autenticación de la usuaria (Cap. 8.5).'
  },
  {
    id: 'gm-historial', carpeta: 'AS · Grant Management', nombre: 'Historial de un grant', metodo: 'GET', url: '{{mtls}}/grants/{{grant_id}}/history?page=1&page-size=25', op: 'historialGrant', mtls: true, firma: true, bearer: true,
    descripcion: 'Eventos del grant (created, merged, replaced, revoked, expired) con hora y canal, paginados. Extensión del SFA (Cap. 8.5).'
  },
  {
    id: 'gm-revocar', carpeta: 'AS · Grant Management', nombre: 'Revocación', metodo: 'DELETE', url: '{{mtls}}/grants/{{grant_id}}', op: 'revocarGrant', mtls: true, firma: true, bearer: true,
    descripcion: 'Exige un access token de revocación: PAR con scope grant_management_revoke y el grant_id, autenticación de la usuaria y canje. Con un token normal responde 403 (Cap. 8.7).'
  },
  ...RUTAS.map((r) => ({
    id: `rs-${r.action}`, carpeta: r.type === CUENTAS ? 'RS · Cuentas' : 'RS · Tarjetas de crédito', nombre: ACTIONS[r.type][r.action],
    metodo: 'GET', url: `{{api}}${rutaRS(r)}`, op: 'llamarRS', mtls: true, firma: true, bearer: true, action: r.action, type: r.type,
    descripcion: `Requiere la action ${r.action} del type ${TYPES[r.type].nombre} en el grant y, si lleva identificador, que el recurso esté entre los identifier consentidos (Anexo 1 · 4, Cap. 7.1.1). Cabeceras x-fapi-interaction-id y x-sfa-user-initiated obligatorias.${r.type === CUENTAS ? ' Cuerpos según la especificación de la API de Cuentas (SFA-API-CTA).' : ''}`
  }))
];

export const CARPETAS = [...new Set(ENDPOINTS.map((e) => e.carpeta))];
export const ENTIDADES_CONSOLA = Object.values(ENTIDADES).map((e) => ({ clave: e.clave, nombre: e.nombre }));

// Sustituye {{variables}}; las que no tienen valor se quedan tal cual.
export const resolver = (texto, vars) => String(texto).replace(/\{\{(\w+)\}\}/g, (m, k) => (vars[k] !== undefined && vars[k] !== '' ? vars[k] : m));
