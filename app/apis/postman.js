// Colección de Postman (v2.1) y su entorno, de referencia: documentan cada petición del perfil
// con sus cabeceras y cuerpos. No se pueden ejecutar tal cual: las entidades son ficticias,
// el mTLS exige el certificado del participante y la firma HTTP (RFC 9421) y el request object
// firmado los calcula el cliente (en el simulador, la consola).
import { ENDPOINTS, CARPETAS, entorno, requestObjectAlta, CAPTURADAS } from './catalogo.js';
import { ENTIDADES } from '../../core/entidades.js';

const ESQUEMA = 'https://schema.getpostman.com/json/collection/v2.1.0/collection.json';

const AVISO = [
  'Colección de referencia del Simulador FAPI 2.0 Perú (Perfil de Seguridad FAPI 2.0, Entregable 1, V3).',
  '',
  'Las entidades y sus URL son ficticias: las peticiones documentan el perfil y se ejecutan desde la consola del simulador, que firma y simula el mTLS. Para usarla contra una implementación real hace falta:',
  '- Certificado Cliente mTLS del participante (tls_client_auth), configurado en Postman para los hosts mtls.* y api.*.',
  '- Firma HTTP (RFC 9421) en cada petición: cabeceras Signature-Input y Signature con tag="fapi-2-request", y Content-Digest (RFC 9530) si hay cuerpo. Postman no firma con PS256/ES256 por sí solo: requiere un script de pre-request.',
  '- Request object firmado (JAR) en la solicitud PAR, con la clave de Firma JWS del participante.',
  '- La autorización la abre el navegador de la usuaria (GET /authorize): el code vuelve en la respuesta JARM.'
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
  if (e.cuerpo) h.push({ key: 'Content-Type', value: 'application/x-www-form-urlencoded' });
  if (e.firma) {
    if (e.cuerpo) h.push({ key: 'Content-Digest', value: 'sha-256=:<SHA-256 del cuerpo en Base64>:', description: 'RFC 9530' });
    const comps = ['"@method"', '"@target-uri"', ...(e.bearer ? ['"authorization"'] : []), ...(e.cuerpo ? ['"content-digest"'] : [])].join(' ');
    h.push({ key: 'Signature-Input', value: `sig1=(${comps});created=<unix>;keyid="<kid del JWKS>";tag="fapi-2-request"`, description: 'RFC 9421, calculada por un script de pre-request' });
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
      item: ENDPOINTS.filter((e) => e.carpeta === c).map((e) => ({
        name: e.nombre,
        request: { method: e.metodo, header: cabeceras(e), url: url(e.url), ...(cuerpo(e) ? { body: cuerpo(e) } : {}), description: e.descripcion }
      }))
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
