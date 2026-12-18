// Colección de Postman (v2.1) y su entorno, de referencia: documentan cada petición del perfil
// con sus cabeceras y cuerpos. No se pueden ejecutar tal cual: las entidades son ficticias,
// el mTLS exige el certificado del participante y la firma HTTP (RFC 9421) y el request object
// firmado los calcula el cliente (en el simulador, la consola).
import { ENDPOINTS, CARPETAS, entorno, requestObjectAlta, CAPTURADAS } from './catalogo.js';
import { ENTIDADES } from '../../core/entidades.js';
import { ejemplos } from './ejemplos.js';

const ESTADOS = { 200: 'OK', 201: 'Created', 204: 'No Content', 303: 'See Other', 400: 'Bad Request', 401: 'Unauthorized', 403: 'Forbidden', 404: 'Not Found', 405: 'Method Not Allowed', 406: 'Not Acceptable', 422: 'Unprocessable Content', 429: 'Too Many Requests' };

// Ejemplos guardados (pestaña «Examples» de Postman): la respuesta correcta y los errores del Anexo 4.
function respuestas(e, request) {
  return ejemplos(e).map((x) => {
    const firmada = (e.mtls || e.id === 'as-metadata') && x.codigo !== 303;
    const cuerpo = x.cuerpo === '' || x.cuerpo === undefined ? '' : typeof x.cuerpo === 'string' ? x.cuerpo : JSON.stringify(x.cuerpo, null, 2);
    const header = [
      ...(cuerpo && !x.html ? [{ key: 'Content-Type', value: 'application/json' }] : x.html ? [{ key: 'Content-Type', value: 'text/html; charset=utf-8' }] : []),
      ...(e.mtls || e.firma ? [{ key: 'x-fapi-interaction-id', value: '93bac548-d2de-4546-b106-880a5018460d' }] : []),
      ...(firmada && cuerpo ? [{ key: 'Content-Digest', value: 'sha-256=:<SHA-256 del cuerpo>:' }] : []),
      ...(firmada ? [{ key: 'Signature-Input', value: `sig1=("@status" "x-fapi-interaction-id"${cuerpo ? ' "content-digest"' : ''} "@method";req "@target-uri";req);created=<unix>;keyid="sig-as-andino-2026-11";tag="sfa-pe-response"` }, { key: 'Signature', value: 'sig1=:<firma ES256 de la EPD>:' }] : []),
      ...Object.entries(x.cabeceras || {}).map(([key, value]) => ({ key, value }))
    ];
    return {
      name: x.nombre, originalRequest: request, status: ESTADOS[x.codigo] || '', code: x.codigo,
      _postman_previewlanguage: x.html ? 'html' : cuerpo ? 'json' : 'text', header, cookie: [],
      body: x.motivo ? (cuerpo ? `${cuerpo}` : `(${x.motivo})`) : cuerpo,
      ...(x.motivo ? { description: x.motivo } : {})
    };
  });
}

const ESQUEMA = 'https://schema.getpostman.com/json/collection/v2.1.0/collection.json';

const AVISO = [
  'Colección de referencia del Simulador FAPI 2.0 Perú (Perfil de Seguridad FAPI 2.0 Perú, v1.0.0).',
  '',
  'Las entidades y sus URL son ficticias: las peticiones documentan el perfil y se ejecutan desde la consola del simulador, que firma y simula el mTLS. Para usarla contra una implementación real hace falta:',
  '- Certificado Cliente mTLS del participante (tls_client_auth), configurado en Postman para los hosts mtls.* y api.*.',
  '- Firma HTTP (RFC 9421) en cada petición: cabeceras Signature-Input y Signature con tag="sfa-pe-request" (Anexo 12 · I.9), que cubren también x-fapi-interaction-id y, en las APIs de datos, x-sfa-user-initiated, y Content-Digest (RFC 9530) si hay cuerpo. Postman no firma con PS256/ES256 por sí solo: requiere un script de pre-request.',
  '- Request object firmado (JAR) en la solicitud PAR, con la clave de Firma JWS del participante.',
  '- La autorización la abre el navegador de la usuaria (GET /authorize): el code vuelve en la respuesta JARM.',
  '',
  'Cuerpos de petición y respuesta de la API de Cuentas según su especificación técnica (SFA-API-CTA); rutas, consentimiento y errores según el Perfil.'
].join('\n');

function url(raw) {
  const [base, query] = raw.split('?');
  const m = /^(\{\{\w+\}\})(.*)$/.exec(base);
  return {
    raw, host: [m ? m[1] : base], path: (m ? m[2] : '').split('/').filter(Boolean),
    ...(query ? { query: query.split('&').map((p) => { const [key, value] = p.split('='); return { key, value }; }) } : {})
  };
}

function cabeceras(e) {
  const h = [];
  if (e.mtls || e.firma || e.bearer) h.push({ key: 'x-fapi-interaction-id', value: '{{$guid}}' });
  if (e.bearer) h.push({ key: 'Authorization', value: 'Bearer {{access_token}}' });
  if (e.op === 'llamarRS') {
    h.push({ key: 'Accept', value: 'application/json' });
    h.push({ key: 'x-sfa-user-initiated', value: 'true', description: 'true si la pide el usuario; false si es un acceso automático, limitado a frequency (Cap. 7.1).' });
  }
  if (e.cuerpo) h.push({ key: 'Content-Type', value: 'application/x-www-form-urlencoded' });
  if (e.firma) {
    if (e.cuerpo) h.push({ key: 'Content-Digest', value: 'sha-256=:<SHA-256 del cuerpo en Base64>:', description: 'RFC 9530' });
    const comps = ['"@method"', '"@target-uri"', '"x-fapi-interaction-id"', ...(e.cuerpo ? ['"content-digest"'] : []), ...(e.bearer ? ['"authorization"'] : []), ...(e.op === 'llamarRS' ? ['"x-sfa-user-initiated"'] : [])].join(' ');
    h.push({ key: 'Signature-Input', value: `sig1=(${comps});created=<unix>;keyid="<kid del JWKS>";tag="sfa-pe-request"`, description: 'RFC 9421, calculada por un script de pre-request' });
    h.push({ key: 'Signature', value: 'sig1=:<firma PS256 o ES256 en Base64>:', description: 'RFC 9421' });
  }
  return h;
}

function cuerpo(e) {
  if (!e.cuerpo) return undefined;
  if (e.cuerpo === 'request') {
    return {
      mode: 'urlencoded',
      urlencoded: [
        { key: 'client_id', value: '{{client_id}}' },
        { key: 'request', value: '<request object firmado (JWT, typ oauth-authz-req+jwt)>', description: `Contenido del request object (además de iss, aud, iat, nbf, exp, jti, client_id, code_challenge y state):\n${JSON.stringify(requestObjectAlta(), null, 2)}` }
      ]
    };
  }
  return { mode: 'urlencoded', urlencoded: Object.entries(e.cuerpo).map(([key, value]) => ({ key, value })) };
}

export function coleccion() {
  return {
    info: { name: 'Simulador FAPI 2.0 Perú · SFA (referencia)', description: AVISO, schema: ESQUEMA },
    item: CARPETAS.map((c) => ({
      name: c,
      item: ENDPOINTS.filter((e) => e.carpeta === c).map((e) => {
        const request = { method: e.metodo, header: cabeceras(e), url: url(e.url), ...(cuerpo(e) ? { body: cuerpo(e) } : {}) };
        const lista = ejemplos(e);
        const motivos = lista.filter((x) => x.codigo >= 300).map((x) => `- **${x.nombre}**: ${x.motivo || ''}`).join('\n');
        const descripcion = motivos ? `${e.descripcion}\n\n**Respuestas de error (Anexo 4)**\n${motivos}` : e.descripcion;
        return { name: e.nombre, request: { ...request, description: descripcion }, response: respuestas(e, request) };
      })
    })),
    variable: [...Object.keys(entorno('andino')), ...CAPTURADAS].map((key) => ({ key, value: '' }))
  };
}

export function entornoPostman(clave) {
  const v = entorno(clave);
  return {
    name: `SFA · ${ENTIDADES[clave].nombre} (simulador)`,
    values: [...Object.entries(v).map(([key, value]) => ({ key, value, enabled: true })), ...CAPTURADAS.map((key) => ({ key, value: '', enabled: true }))],
    _postman_variable_scope: 'environment'
  };
}
