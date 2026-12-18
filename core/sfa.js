// Mundo simulado del SFA: Directorio, Authorization Server (AS) y Resource Server (RS) de la EPD.
// Todas las entidades y datos son ficticios.
import { registro, comprobador } from './registro.js';
import { reloj } from './reloj.js';
import { generarClaves, firmarJWT, verificarJWT, decodificarJWT, huellaCertificado, verificarPeticion, firmarRespuesta } from './cripto.js';
import { aleatorio, uuid, sha256, b64url, b64urlBytes, texto, sumarMeses, formulario } from './util.js';
import { TYPES, ACTIONS, FINALIDADES, RUTAS, CUENTAS, TARJETAS, ACR, DOCUMENTOS, DNI, EVENTO_REVOCACION } from './catalogo.js';
import { ENTIDADES, CLAVES_ENTIDAD, entidad, urls, kidAS, producto, productosDe } from './entidades.js';

export { producto, productosDe };
export const DIRECTORIO = 'https://directorio.sfa.gob.pe';

export const ERD = {
  id: 'PE-ERD-000112',
  nombre: 'Finanzia',
  clientId: 'eb58759b-4a77-4eea-be0c-aa2dd28f4521',
  redirectUri: 'https://app.finanzia.pe/callback',
  eventos: 'https://eventos.finanzia.pe/events',
  subjectDN: 'CN=finanzia-mtls, O=Finanzia SAC (ficticia), C=PE',
  jwksUri: 'https://finanzia.pe/.well-known/jwks.json'
};

// Entidad (EPD) de esta simulación: la que la usuaria eligió en Finanzia. Cada una tiene su
// propio AS, con su issuer, sus claves y un sub distinto para la misma persona.
export const epd = (m) => ({ ...entidad(m.banco), ...urls(entidad(m.banco)) });
// Titular de los productos: el del consentimiento restaurado o, si no, el de la opción (empresa en la conjunta).
export const perfil = (m) => m.perfil || (m.opciones.conjunta ? 'empresa' : 'persona');
const claveAS = (m) => m.k.as[m.banco] || m.k.as.andino;

export const PERSONAS = {
  45678912: { nombre: 'Lucía Ramos' },
  40112233: { nombre: 'Jorge Paz' },
  41234567: { nombre: 'Otra persona' }
};
export const subDe = (m, documento) => entidad(m.banco).subs[documento];
// Documento del titular a partir de su sub ante este AS (todas las personas ficticias tienen DNI).
const documentoDe = (m, sub) => Object.entries(entidad(m.banco).subs).find(([, s]) => s === sub)?.[0];

// Antes de la primera solicitud, la ERD elige con qué entidad conecta.
export function elegirEntidad(m, clave) {
  if (!ENTIDADES[clave]) return { error: 'entidad_desconocida' };
  if (m.as.par.size) return { error: 'solicitud_en_curso' };
  m.banco = clave;
  return { banco: clave };
}

const NOTA_CONJUNTA = 'Anexo 12 · II.9: faltan firmas. La EPD responde ya a la ERD con sfa_authorization_pending y sfa_pre_grant_id; la ERD consultará el resultado y el código en GET /pre-grants/{pre_grant_id}.';

export const FIRMANTES = ['Lucía Ramos', 'Jorge Paz', 'Ana Quispe'];
export const REGLA_FIRMAS = { requeridas: 2, de: 3 };
// Scopes admitidos (Cap. 4.2): openid obligatorio; el acceso a datos se rige por authorization_details.
const SCOPES = ['openid', 'offline_access', 'grant_management_query', 'grant_management_revoke'];

const PLAZO_REQUEST_URI = 90_000;
const PLAZO_CODIGO = 60_000;
const PLAZO_SOLICITUD = 20 * 60_000;
const PLAZO_FIRMAS = 24 * 3600_000;
// Anexo 12 · II.9.2: completadas las firmas, la ERD dispone de 24 h para canjear el código.
const PLAZO_CANJE_CONJUNTA = 24 * 3600_000;
// Anexo 12 · IV.6: un acceso no iniciado por el usuario puede repetir consultas hasta 60 min tras su inicio (o hasta el fin del periodo).
const VENTANA_ACCESO = 60 * 60_000;
const VIDA_ACCESS = 600;
// Cap. 8.6: el primer (y único) acceso de un consentimiento de un solo uso se completa dentro de la vigencia de su access token (sin refresh token).
const PLAZO_UNICO = VIDA_ACCESS * 1000;

export const KID_ERD = 'sig-erd-2026-09';
export const KID_AS = kidAS('andino');

// Claves de la ERD y certificados ficticios: viven en el navegador (la ERD es el cliente).
export async function clavesERD() {
  return {
    erd: await generarClaves('PS256', KID_ERD),
    huellaErd: await huellaCertificado(aleatorio(320)),
    huellaOtro: await huellaCertificado(aleatorio(320))
  };
}

// Claves de los AS de todas las entidades: { andino: clave, sol: clave, inti: clave }.
export async function clavesAS() {
  const k = {};
  for (const c of CLAVES_ENTIDAD) k[c] = await generarClaves('ES256', kidAS(c));
  return k;
}

// Modo local: todo el mundo en el navegador, con claves generadas al cargar.
let clavesCache = null;
async function clavesLocales() {
  if (!clavesCache) clavesCache = { ...(await clavesERD()), as: await clavesAS() };
  return clavesCache;
}

// k = { erd, as, huellaErd, huellaOtro }; as es un mapa por entidad. En el servidor, erd solo trae
// la clave pública; en el navegador con banco en la nube, as solo trae las públicas (del JWKS).
export async function crearMundo(escenario = 'normal', opciones = {}, k = null) {
  k = k || await clavesLocales();
  const { huellaErd, huellaOtro } = k;
  return {
    escenario,
    opciones,
    banco: 'andino',
    k,
    huellaErd,
    huellaOtro,
    directorio: {
      [ERD.id]: {
        roles: escenario === 'fuera-rol' ? ['EPD'] : ['ERD'],
        estado: 'Habilitado', certMtls: huellaErd, certificados: [huellaErd, huellaOtro], subjectDN: ERD.subjectDN,
        jwksUri: ERD.jwksUri, clave: k.erd, clientId: ERD.clientId, eventos: ERD.eventos
      },
      ...Object.fromEntries(Object.values(ENTIDADES).map((e) => {
        const u = urls(e);
        return [e.id, {
          roles: ['EPD'], estado: 'Habilitado', nombre: e.nombre, issuer: u.issuer,
          metadata: `${u.issuer}/.well-known/openid-configuration`, jwksUri: u.jwksUri, clave: k.as[e.clave]
        }];
      }))
    },
    as: {
      clientes: { [ERD.clientId]: { redirectUris: [ERD.redirectUri], tipos: [CUENTAS, TARJETAS], participante: ERD.id } },
      par: new Map(), sesiones: new Map(), codigos: new Map(), grants: new Map(),
      access: new Map(), refresh: new Map(), jtis: new Set(), preGrants: new Map()
    },
    erd: { eventos: new Set(), estados: {} },
    ultimo: {}
  };
}

// ---------- Estado serializable (JSON) ----------
// El AS en la nube guarda este estado entre peticiones; el navegador recibe una copia para pintar
// las pantallas y el panel «Estado». Las claves nunca forman parte de él.
export function serializar(m) {
  const a = m.as;
  return {
    banco: m.banco,
    perfil: perfil(m),
    as: {
      par: [...a.par], sesiones: [...a.sesiones],
      codigos: [...a.codigos].map(([k, c]) => [k, { ...c, sesion: c.sesion.id }]),
      grants: [...a.grants], access: [...a.access], refresh: [...a.refresh], jtis: [...a.jtis], preGrants: [...(a.preGrants || [])]
    },
    erd: { eventos: [...m.erd.eventos], estados: m.erd.estados },
    ultimo: {
      par: m.ultimo.par?.requestUri, sesion: m.ultimo.sesion?.id, codigo: m.ultimo.codigo?.code,
      access: m.ultimo.access?.jti, refresh: m.ultimo.refresh
    }
  };
}

export function restaurar(m, d) {
  const sesiones = new Map(d.as.sesiones);
  const codigos = new Map(d.as.codigos.map(([k, c]) => [k, { ...c, sesion: sesiones.get(c.sesion) }]));
  m.as = {
    ...m.as,
    par: new Map(d.as.par), sesiones, codigos, grants: new Map(d.as.grants),
    access: new Map(d.as.access), refresh: new Map(d.as.refresh), jtis: new Set(d.as.jtis), preGrants: new Map(d.as.preGrants || [])
  };
  m.erd = { eventos: new Set(d.erd.eventos), estados: d.erd.estados };
  m.banco = ENTIDADES[d.banco] ? d.banco : 'andino';
  m.perfil = d.perfil || null;
  const u = d.ultimo || {};
  m.ultimo = Object.fromEntries(Object.entries({
    par: m.as.par.get(u.par), sesion: sesiones.get(u.sesion), codigo: codigos.get(u.codigo),
    access: m.as.access.get(u.access), refresh: u.refresh
  }).filter(([, v]) => v !== undefined));
  return m;
}

// Une a este mundo los grants (con sus tokens) guardados en otros: la banca de una entidad ve
// todos los consentimientos dados en ella. De cada estado solo se toma su propio grant, para que
// una copia antigua de otro consentimiento no pise la suya.
export function combinar(m, estados) {
  for (const { estado: d, grantId } of estados) {
    const g = new Map(d.as.grants).get(grantId);
    if (!g) continue;
    m.as.grants.set(grantId, g);
    for (const [k, v] of d.as.refresh) if (v.grantId === grantId) m.as.refresh.set(k, v);
    for (const [k, v] of d.as.access) if (v.grantId === grantId) m.as.access.set(k, v);
  }
  return { combinados: estados.length };
}

// Olvida los plazos de una solicitud anterior (la precondición silenciosa de las secciones de gestión).
export function olvidarUltimo(m) { m.ultimo = {}; }

// ---------- Utilidades de registro ----------
function http(de, a, titulo, peticion, respuesta, extra = {}) {
  return registro.añadir({ tipo: 'http', de, a, titulo, peticion, respuesta, ...extra, error: extra.error ?? (respuesta?.estado >= 400) });
}
const error = (estado, codigo, descripcion) => ({ estado, cuerpo: descripcion ? { error: codigo, error_description: descripcion } : { error: codigo } });

// Firma HTTP (RFC 9421) de la petición de la ERD, verificada con la clave de su jwks_uri (Cap. 4.2).
async function firmaPeticion(m, peticion, ok, autorizacion) {
  const v = await verificarPeticion({ metodo: peticion.metodo, url: peticion.url, cuerpo: peticion.cuerpo, autorizacion }, peticion.cabeceras, m.directorio[ERD.id].clave);
  return ok(`Firma HTTP (RFC 9421, tag sfa-pe-request${peticion.cabeceras?.['x-sfa-user-initiated'] !== undefined ? ', con x-sfa-user-initiated cubierta' : ''}) y Content-Digest válidas con el JWKS de la ERD${v.ok ? '' : `: ${v.motivo}`}`, 'Cap. 4.2 · Anexo 12 · I.9', v.ok);
}

// Toda respuesta del AS y del RS va firmada (tag sfa-pe-response) con la clave de Firma JWS de la EPD.
// Cap. 4.2: devuelve el x-fapi-interaction-id recibido o, si la petición no lo trae, uno nuevo.
async function firmada(m, peticion, r) {
  const id = { 'x-fapi-interaction-id': peticion.cabeceras?.['x-fapi-interaction-id'] || uuid() };
  const cabeceras = { ...id, ...(r.cabeceras || {}) };
  return { ...r, cabeceras: { ...cabeceras, ...(await firmarRespuesta({ ...r, cabeceras }, peticion, claveAS(m))) } };
}

// El certificado presentado en el mTLS debe estar vigente y habilitado en el Directorio (Cap. 6 y 10).
function validarCertificado(m, mtls, ok) {
  const p = m.directorio[ERD.id];
  return ok('Certificado Cliente mTLS vigente y habilitado en el Directorio', 'Cap. 6 · Cap. 10', (p.certificados || [p.certMtls]).includes(mtls) && p.estado === 'Habilitado');
}

function validarCliente(m, mtls, clientId, ok) {
  const cert = validarCertificado(m, mtls, ok);
  const cli = ok('El certificado está registrado para este client_id (tls_client_auth)', 'Cap. 6 · RFC 8705 §2.1', clientId === m.directorio[ERD.id].clientId);
  return cert && cli;
}

// Titular del grant: quien lo inició o, en la actuación conjunta, cualquier firmante facultado (Cap. 8.8).
const esTitular = (g, sub) => !!g && !!sub && (g.sub === sub || (g.facultados || []).includes(sub));

export function estadoGrant(g) {
  if (g && g.estado === 'Authorised' && new Date(g.validTo).getTime() < reloj.ahora()) expirar(g, 'Expirado por validTo');
  // Cap. 8.6: vencido el access token del acceso único (600 s desde su emisión), el grant de un solo uso pasa a Expired.
  if (g && g.estado === 'Authorised' && g.unico && reloj.ahora() > g.unico.inicio + PLAZO_UNICO) expirar(g, 'Expirado: venció el access token del uso único');
  return g?.estado;
}

// Cap. 8.6 · aviso interno de la EPD (RS → AS): el RS informa de cada consulta del acceso único que ha servido
// hasta su última página. El AS lleva la cuenta y, completado el recorrido, pasa el grant a Expired, con lo que
// la introspección deja de dar el access token por activo. No es una API entre participantes.
export function avisoConsumo(m, grantId, consulta) {
  const g = m.as.grants.get(grantId);
  if (!g || !g.unico || g.estado !== 'Authorised') return null;
  g.unico.pendientes ??= recorridoUnico(g);
  if (g.unico.pendientes.includes(consulta) && !g.unico.hechas.includes(consulta)) g.unico.hechas.push(consulta);
  const faltan = g.unico.pendientes.filter((k) => !g.unico.hechas.includes(k));
  if (!faltan.length) expirar(g, 'Expirado: uso único completado (aviso interno del RS)');
  return { hechas: g.unico.hechas.length, total: g.unico.pendientes.length, completado: !faltan.length };
}

function expirar(g, evento) {
  g.estado = 'Expired';
  g.historial.push({ hora: reloj.ahora(), evento, tipo: 'expired', canal: 'AS' });
}

// Cap. 7.2 y 8.6: un grant es de un solo uso cuando todos sus objetos tienen recurringIndicator false.
export const esUnico = (ad) => ad.length > 0 && ad.every((o) => o.recurringIndicator === false);

// ---------- Metadata (RFC 8414; Anexo 12 · II.4.1) ----------
// Sin introspection_endpoint ni userinfo_endpoint: la introspección es interna de la EPD y el perfil excluye UserInfo.
export function metadataAS(m) {
  const EPD = epd(m);
  return {
    issuer: epd(m).issuer,
    authorization_endpoint: `${epd(m).issuer}/authorize`,
    pushed_authorization_request_endpoint: `${epd(m).issuer}/par`,
    token_endpoint: `${epd(m).issuer}/token`,
    grant_management_endpoint: `${epd(m).issuer}/grants`,
    // Anexo 12 · II.4.1: extensión del SFA para la actuación conjunta (Perfil 8.8).
    sfa_pre_grant_endpoint: `${epd(m).issuer}/pre-grants`,
    grant_management_actions_supported: ['query', 'revoke', 'create', 'merge', 'replace'],
    grant_management_action_required: false,
    jwks_uri: EPD.jwksUri,
    require_pushed_authorization_requests: true,
    require_signed_request_object: true,
    authorization_response_iss_parameter_supported: true,
    scopes_supported: ['openid', 'offline_access', 'grant_management_query', 'grant_management_revoke'],
    grant_types_supported: ['authorization_code', 'refresh_token'],
    response_types_supported: ['code'],
    response_modes_supported: ['jwt'],
    token_endpoint_auth_methods_supported: ['tls_client_auth'],
    tls_client_certificate_bound_access_tokens: true,
    code_challenge_methods_supported: ['S256'],
    request_object_signing_alg_values_supported: ['PS256', 'ES256'],
    authorization_signing_alg_values_supported: ['PS256', 'ES256'],
    id_token_signing_alg_values_supported: ['PS256', 'ES256'],
    authorization_details_types_supported: EPD.tipos,
    acr_values_supported: [ACR],
    claims_supported: ['iss', 'sub', 'aud', 'exp', 'iat', 'auth_time', 'nonce', 'acr', 'amr'],
    claims_parameter_supported: false,
    subject_types_supported: ['public'],
    mtls_endpoint_aliases: {
      pushed_authorization_request_endpoint: `${epd(m).mtls}/par`,
      token_endpoint: `${epd(m).mtls}/token`,
      grant_management_endpoint: `${epd(m).mtls}/grants`,
      sfa_pre_grant_endpoint: `${epd(m).mtls}/pre-grants`
    }
  };
}

// ---------- AS · GET /.well-known/openid-configuration (Anexo 12 · I.9.1) ----------
// La solicitud no va firmada ni por mTLS (el AS no puede identificar al cliente); la respuesta sí, con la clave
// de Firma JWS de la EPD, para que la ERD compruebe que los metadatos vienen de ella.
export async function metadatos(m, { cabeceras = {} } = {}) {
  const peticion = { metodo: 'GET', url: `${epd(m).issuer}/.well-known/openid-configuration`, cabeceras };
  const r = await firmada(m, peticion, { estado: 200, cuerpo: metadataAS(m) });
  http('erd', 'as', 'Metadata del AS (RFC 8414)', peticion, r, {
    comprobaciones: [
      { texto: 'Solicitud sin firma ni mTLS: endpoint público, sin autenticación del cliente', ref: 'Anexo 12 · I.9.1', ok: true },
      { texto: 'Respuesta firmada (RFC 9421, tag sfa-pe-response) con la clave de Firma JWS de la EPD', ref: 'Anexo 12 · I.9.1', ok: true }
    ]
  });
  return r;
}

// ---------- RAR: validación de authorization_details (Cap. 7, Anexo 1) ----------
export function validarAD(ad, ahoraMs, tiposRegistrados) {
  if (!Array.isArray(ad) || !ad.length) return 'authorization_details ausente o vacío';
  const vistos = new Set();
  const iguales = new Set();
  for (const [i, o] of ad.entries()) {
    const p = `authorization_details[${i}]`;
    if (!TYPES[o.type]) return `${p}.type no pertenece al catálogo`;
    if (!tiposRegistrados.includes(o.type)) return `${p}.type no está entre los registrados por el cliente`;
    if (!Array.isArray(o.actions) || !o.actions.length) return `${p}.actions ausente`;
    const fuera = o.actions.find((a) => !ACTIONS[o.type][a]);
    if (fuera) return `${p}.actions incluye ${fuera}, fuera del catálogo`;
    if (!o.actions.includes(TYPES[o.type].obligatoria)) return `${p}.actions debe incluir ${TYPES[o.type].obligatoria}`;
    if ('identifier' in o) return `${p}.identifier no se admite en la solicitud`;
    const f = FINALIDADES[o.purpose?.code];
    if (!f) return `${p}.purpose.code no pertenece al catálogo de finalidades`;
    const d = o.purpose.detail;
    if (typeof d !== 'string' || !d.trim() || /<|https?:\/\//i.test(d)) return `${p}.purpose.detail ausente o con formato no admitido`;
    if (typeof o.recurringIndicator !== 'boolean') return `${p}.recurringIndicator ausente`;
    if (o.recurringIndicator && !o.frequency) return `${p}.frequency es obligatoria si recurringIndicator es true`;
    if (!o.recurringIndicator && o.frequency !== undefined) return `${p}.frequency no se admite si recurringIndicator es false`;
    // Anexo 12 · IV.6: solo FREQ (cualquier unidad de RFC 5545) e INTERVAL opcional de 1 a 9999.
    if (o.recurringIndicator && !FREQUENCY.test(o.frequency)) return `${p}.frequency solo admite FREQ e INTERVAL (1 a 9999) de RFC 5545`;
    if (!o.validTo) return `${p}.validTo ausente`;
    if (!esFechaUTC(o.validTo)) return `${p}.validTo no es una fecha UTC (ISO 8601)`;
    if (o.validFrom !== undefined && !esFechaUTC(o.validFrom)) return `${p}.validFrom no es una fecha UTC (ISO 8601)`;
    const desde = o.validFrom || new Date(ahoraMs).toISOString();
    if (new Date(o.validTo) <= new Date(Math.max(new Date(desde).getTime(), ahoraMs))) return `${p}.validTo debe ser posterior a validFrom y a la fecha actual`;
    if (new Date(o.validTo) > new Date(sumarMeses(desde, f.meses))) return `${p}.validTo excede la vigencia máxima de ${o.purpose.code} (${f.meses} meses)`;
    const clave = `${o.type}|${o.purpose.code}`;
    if (vistos.has(clave)) return `${p} repite type y purpose.code`;
    vistos.add(clave);
    // Cap. 7.2: no puede haber objetos idénticos en type, actions, recurringIndicator, frequency y vigencia.
    const huella = JSON.stringify([o.type, [...o.actions].sort(), o.recurringIndicator, o.frequency || null, o.validFrom || null, o.validTo]);
    if (iguales.has(huella)) return `${p} es idéntico a otro objeto salvo en purpose`;
    iguales.add(huella);
  }
  return null;
}

// Cap. 7.2 y Anexo 12 · II.6.6 (validación 8): el grant resultante no puede combinar objetos de un solo uso
// (recurringIndicator false) y recurrentes (true). El perfil lo exige por type; el Anexo 12 lo extiende a todo
// el grant, porque el consentimiento de un solo uso se consume y expira como un todo (8.6).
export function mezclaRecurrencia(ad) {
  const valores = new Set(ad.map((o) => o.recurringIndicator));
  return valores.size > 1 ? 'el grant resultante combina objetos con recurringIndicator true y false' : null;
}

const FREQUENCY = /^FREQ=(SECONDLY|MINUTELY|HOURLY|DAILY|WEEKLY|MONTHLY|YEARLY)(;INTERVAL=([1-9]\d{0,3}))?$/;
const esFechaUTC = (v) => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?Z$/.test(v) && !Number.isNaN(new Date(v).getTime());

// ---------- AS · POST /par (Cap. 5) ----------
export async function par(m, { mtls, cuerpo, cabeceras }) {
  const { lista, ok } = comprobador();
  const url = `${epd(m).mtls}/par`;
  const peticion = { metodo: 'POST', url, cabeceras, cuerpo: formulario(cuerpo), mtls };
  const jwts = [{ etiqueta: 'Request object', token: cuerpo.request }];
  const fin = async (r) => { r = await firmada(m, peticion, r); http('erd', 'as', 'Solicitud PAR', peticion, r, { comprobaciones: lista, jwts }); return r; };

  if (!validarCliente(m, mtls, cuerpo.client_id, ok)) return fin(error(401, 'invalid_client'));
  if (!(await firmaPeticion(m, peticion, ok))) return fin(error(401, 'invalid_signature'));
  if (!ok('Incluye el parámetro request (request object firmado)', 'Anexo 4 · 4.2', !!cuerpo.request)) return fin(error(400, 'invalid_request', 'Falta el parámetro request'));

  const v = await verificarJWT(cuerpo.request, m.directorio[ERD.id].clave);
  jwts[0].verificado = v.ok;
  if (!ok('Firma PS256/ES256 del request object con la clave del jwks_uri registrado', 'Cap. 4.2', v.ok)) return fin(error(400, 'invalid_request_object', v.motivo));
  const r = v.contenido;
  const ahora = reloj.segundos();
  if (!ok('aud = issuer del AS', 'Anexo 4 · 4.2', r.aud === epd(m).issuer)) return fin(error(400, 'invalid_request_object'));
  if (!ok('nbf ≤ ahora < exp, y exp − nbf ≤ 60 min', 'Anexo 4 · 4.2', r.nbf <= ahora && ahora < r.exp && r.exp - r.nbf <= 3600)) return fin(error(400, 'invalid_request_object'));
  if (!ok('jti no utilizado antes', 'Anexo 4 · 4.2', !m.as.jtis.has(r.jti))) return fin(error(400, 'invalid_request_object'));
  m.as.jtis.add(r.jti);
  // La solicitud queda ligada al cliente autenticado por mTLS (Cap. 5.3 y 6).
  if (!ok('client_id e iss del request object = client_id autenticado por mTLS', 'Cap. 5.3 · Cap. 6', r.client_id === cuerpo.client_id && r.iss === cuerpo.client_id)) return fin(error(400, 'invalid_request_object', 'El request object no es del cliente autenticado'));
  if (!ok('Sin acr_values ni claims (no solicitables por el cliente)', 'Cap. 4.2 · 5.3', !('acr_values' in r) && !('claims' in r))) return fin(error(400, 'invalid_request', 'Parámetro no admitido'));
  if (!ok('response_type = code y response_mode = jwt (JARM)', 'Cap. 4.2', r.response_type === 'code' && r.response_mode === 'jwt')) return fin(error(400, 'invalid_request', 'response_type o response_mode no admitidos'));
  if (!ok('Incluye sfa_user con tipo y número de documento', 'Cap. 5.2 · 5.3', r.sfa_user?.documentType && r.sfa_user?.documentNumber)) return fin(error(400, 'invalid_request', 'Falta sfa_user'));
  if (!ok(`sfa_user.documentType del catálogo (01, 02, 05, 06, 07, 08 o 09): «${r.sfa_user.documentType}»`, 'Anexo 1 · 7', !!DOCUMENTOS[r.sfa_user.documentType])) return fin(error(400, 'invalid_request', 'sfa_user.documentType no pertenece al catálogo del Anexo 1'));

  const scopes = String(r.scope || '').split(' ').filter(Boolean);
  // Cap. 4.2: openid obligatorio; ni scopes OIDC de datos ni scopes estáticos (el acceso va en authorization_details).
  const fueraScope = scopes.filter((x) => !SCOPES.includes(x));
  if (!ok(`scope con openid y solo valores admitidos${fueraScope.length ? ` (no admitido: ${fueraScope.join(', ')})` : ''}`, 'Cap. 4.2', scopes.includes('openid') && !fueraScope.length)) return fin(error(400, 'invalid_scope', scopes.includes('openid') ? `Scope no admitido: ${fueraScope.join(', ')}` : 'Falta el scope openid'));
  const revocacion = scopes.includes('grant_management_revoke');
  if (!ok('No combina offline_access y grant_management_revoke', 'Cap. 8.7', !(revocacion && scopes.includes('offline_access')))) return fin(error(400, 'invalid_scope', 'offline_access y grant_management_revoke no pueden combinarse'));

  const accion = r.grant_management_action;
  const accionOk = revocacion
    ? !!r.grant_id && !accion
    : (accion === 'create' && !r.grant_id) || (['merge', 'replace'].includes(accion) && !!r.grant_id);
  if (!ok(revocacion ? 'Revocación: grant_id presente, sin grant_management_action' : `grant_management_action «${accion}» coherente con grant_id`, 'Anexo 4 · 4.2', accionOk)) return fin(error(400, 'invalid_request', 'Acción de Grant Management no válida'));
  if (r.grant_id) {
    const g = m.as.grants.get(r.grant_id);
    if (!ok('grant_id existe, es de este cliente y está autorizado', 'Anexo 4 · 4.2', g && g.clientId === r.client_id && estadoGrant(g) === 'Authorised')) return fin(error(400, 'invalid_grant_id'));
    // El titular no cambia en merge, replace ni revocación: sfa_user debe ser quien dio el grant (Cap. 8.5 y 8.7).
    if (!ok('sfa_user es el titular del grant', 'Cap. 8.5 · 8.7', esTitular(g, subDe(m, r.sfa_user.documentNumber)))) return fin(error(400, 'invalid_grant_id'));
  }

  const cliente = m.as.clientes[r.client_id];
  if (!ok('redirect_uri idéntico a uno registrado en DCR', 'Cap. 5.3', cliente?.redirectUris.includes(r.redirect_uri))) return fin(error(400, 'invalid_request', 'Redirección no registrada'));
  if (!ok('Rol ERD habilitado en el Directorio', 'Cap. 2.4', m.directorio[ERD.id].roles.includes('ERD'))) return fin(error(400, 'unauthorized_client'));
  if (!revocacion) {
    // Tipos que el cliente registró en el DCR y que además publica este AS (no todas emiten tarjetas).
    const e = validarAD(r.authorization_details, reloj.ahora(), cliente.tipos.filter((t) => epd(m).tipos.includes(t)));
    if (!ok('authorization_details conforme: types, actions, purpose y vigencia máxima', 'Cap. 7 · Anexo 1', !e)) return fin(error(400, 'invalid_authorization_details', e));
    const resultante = accion === 'merge' ? [...m.as.grants.get(r.grant_id).ad, ...r.authorization_details] : r.authorization_details;
    const mezcla = mezclaRecurrencia(resultante);
    if (!ok('El grant resultante no mezcla recurringIndicator true y false', 'Cap. 7.2 · Anexo 12 · II.6.6', !mezcla)) return fin(error(400, 'invalid_authorization_details', mezcla));
  }
  if (!ok('PKCE con método S256', 'Cap. 5.3', r.code_challenge && r.code_challenge_method === 'S256')) return fin(error(400, 'invalid_request'));

  const requestUri = `urn:ietf:params:oauth:request_uri:${uuid()}`;
  const ahoraMs = reloj.ahora();
  const s = { requestUri, solicitud: r, clientId: cuerpo.client_id, creado: ahoraMs, exp: ahoraMs + PLAZO_REQUEST_URI, consumido: false };
  m.as.par.set(requestUri, s);
  m.ultimo.par = s;
  return fin({ estado: 201, cuerpo: { request_uri: requestUri, expires_in: 90 } });
}

// ---------- AS · GET /authorize ----------
export function autorizar(m, { clientId, requestUri }) {
  const { lista, ok } = comprobador();
  const s = m.as.par.get(requestUri);
  const peticion = { metodo: 'GET', url: `${epd(m).issuer}/authorize?client_id=${clientId}&request_uri=${encodeURIComponent(requestUri)}` };
  let fallo = null;
  if (!ok('request_uri existe y pertenece al mismo client_id', 'Cap. 5.3', s && s.clientId === clientId)) fallo = 'otro';
  else if (!ok('request_uri de un solo uso: no consumido antes', 'Cap. 5.3', !s.consumido)) fallo = 'reutilizado';
  else if (!ok('request_uri vigente: ≤ 90 s desde la respuesta PAR', 'Cap. 5.3', reloj.ahora() <= s.exp)) fallo = 'caducado';

  if (fallo) {
    http('usuario', 'as', 'Navegador abre el endpoint de autorización', peticion,
      { estado: 400, cuerpo: { error: 'invalid_request_uri' } },
      { comprobaciones: lista, nota: 'El AS no puede confiar en el redirect_uri: muestra su propia página de error y no redirige (Anexo 4, numeral 2).' });
    if (fallo === 'reutilizado') {
      registro.añadir({ tipo: 'interno', de: 'as', a: 'as', titulo: 'Evento de seguridad: request_uri reutilizado', detalle: { type: 'security.request_uri_reuse', request_uri: requestUri, client_id: clientId }, error: true, nota: 'Se registra para auditoría (retención mínima de 10 años).' });
    }
    return { fallo };
  }
  s.consumido = true;
  const sesion = { id: uuid(), requestUri, solicitud: s.solicitud, creado: s.creado };
  m.as.sesiones.set(sesion.id, sesion);
  m.ultimo.sesion = sesion;
  http('usuario', 'as', 'Navegador abre el endpoint de autorización', peticion,
    { estado: 200, cuerpo: `Página de acceso de ${epd(m).nombre}` },
    { comprobaciones: lista, nota: 'A partir de aquí el request_uri queda ligado a esta sesión y no puede reutilizarse.' });
  return { sesion };
}

// ---------- AS · JARM ----------
async function responderJARM(m, s, params) {
  // Toda solicitud termina con una única respuesta: después no admite más decisiones. En la actuación conjunta,
  // la respuesta sfa_authorization_pending no la resuelve: siguen las firmas y el resultado llega por /pre-grants.
  if (params.error !== 'sfa_authorization_pending') s.resuelta = true;
  const ahora = reloj.segundos();
  const contenido = { iss: epd(m).issuer, aud: s.solicitud.client_id, iat: ahora, exp: ahora + 300, ...params, state: s.solicitud.state };
  const token = await firmarJWT({ typ: 'JWT' }, contenido, claveAS(m));
  http('as', 'erd', params.error ? 'Respuesta de autorización con error (JARM)' : 'Respuesta de autorización (JARM)', null,
    { estado: 303, cabeceras: { Location: `${s.solicitud.redirect_uri}?response=${token.slice(0, 32)}…` }, cuerpo: '' },
    { jwts: [{ etiqueta: 'Respuesta JARM', token, verificado: true }], error: !!params.error && params.error !== 'sfa_authorization_pending', nota: params.sfa_pre_grant_id ? NOTA_CONJUNTA : 'Viaja por el navegador hasta el redirect_uri de la ERD.' });
  return { jarm: token };
}

// ---------- AS · autenticación reforzada del usuario ----------
export async function autenticar(m, sesionId, { documento, metodo }) {
  const s = m.as.sesiones.get(sesionId);
  const { lista, ok } = comprobador();
  const persona = { nombre: PERSONAS[documento]?.nombre || 'Desconocida', sub: subDe(m, documento) || uuid() };
  const enPlazo = ok('Solicitud dentro del plazo de 20 min desde la respuesta PAR', 'Cap. 8.2', reloj.ahora() - s.creado <= PLAZO_SOLICITUD);
  ok('Autenticación reforzada (acr urn:sfa:pe:acr:reforzada)', 'Anexo 1 · 6', true);
  const coincide = ok('La persona autenticada corresponde al tipo y número de documento de sfa_user', 'Cap. 5.2', s.solicitud.sfa_user.documentType === DNI && documento === s.solicitud.sfa_user.documentNumber);
  const amr = metodo === 'app' ? ['swk', 'face', 'mfa'] : ['pwd', 'face', 'mfa'];
  s.auth = { sub: persona.sub, authTime: reloj.segundos(), amr, nombre: persona.nombre };
  registro.añadir({
    tipo: 'usuario', de: 'usuario', a: 'as', titulo: 'Autenticación reforzada (SCA)',
    detalle: { documentType: DNI, documentNumber: documento, amr }, comprobaciones: lista, error: !coincide || !enPlazo
  });
  if (!enPlazo) return { ...(await responderJARM(m, s, { error: 'access_denied', error_description: 'Solicitud decaída' })), fallo: 'plazo' };
  if (!coincide) return { ...(await responderJARM(m, s, { error: 'access_denied', error_description: 'Usuario distinto del esperado' })), fallo: 'persona' };
  return { ok: true };
}

// ---------- AS · decisión del usuario y materialización del grant (Cap. 8.4) ----------
const conIdentificadores = (ad, ids) => ad.map((o) => ({ ...o, identifier: ids.filter((id) => producto(id)?.type === o.type) }));

export async function decidir(m, sesionId, { aprobar, identificadores = [] }) {
  const s = m.as.sesiones.get(sesionId);
  const revocacion = String(s.solicitud.scope).includes('grant_management_revoke');
  if (!aprobar) {
    registro.añadir({ tipo: 'usuario', de: 'usuario', a: 'as', titulo: revocacion ? 'Cancela la revocación' : 'Rechaza el consentimiento', detalle: { decision: 'rejected' } });
    return responderJARM(m, s, { error: 'access_denied', error_description: 'El usuario rechazó la solicitud' });
  }
  // Solo cuentan los productos de esta entidad y de este titular (persona o empresa).
  const propios = productosDe(m.banco, perfil(m)).map((p) => p.id);
  s.identificadores = identificadores.filter((id) => propios.includes(id));
  registro.añadir({
    tipo: 'usuario', de: 'usuario', a: 'as',
    titulo: revocacion ? 'Confirma la revocación' : ({ merge: 'Aprueba la ampliación (merge)', replace: 'Aprueba el reemplazo (replace)' }[s.solicitud.grant_management_action] || 'Aprueba el consentimiento'),
    detalle: revocacion ? { grant_id: s.solicitud.grant_id, decision: 'approved' } : { decision: 'approved', identifier: identificadores }
  });
  // Cap. 8.2: 20 min desde la respuesta PAR hasta la emisión del código (salvo actuación conjunta, 8.8).
  if (!(m.opciones.conjunta && !revocacion) && reloj.ahora() - s.creado > PLAZO_SOLICITUD) {
    registro.añadir({
      tipo: 'interno', de: 'as', a: 'as', titulo: 'Solicitud decaída: 20 min sin emitir el código', error: true,
      detalle: { request_uri: s.requestUri, elapsed_seconds: Math.round((reloj.ahora() - s.creado) / 1000) },
      comprobaciones: [{ texto: 'Código emitido dentro de los 20 min desde la respuesta PAR', ref: 'Cap. 8.2', ok: false }],
      nota: 'Toda solicitud rechazada o decaída queda registrada para auditoría, aunque no genere grant.'
    });
    return responderJARM(m, s, { error: 'access_denied', error_description: 'Solicitud decaída' });
  }
  if (m.opciones.conjunta && !revocacion) {
    // Anexo 12 · II.9: no hay grant ni código; la solicitud queda como pre-grant hasta completar las firmas.
    const pg = { id: `pgr_${uuid()}`, sesion: s.id, clientId: s.solicitud.client_id, estado: 'AwaitingAuthorisation', creado: reloj.ahora(), plazo: reloj.ahora() + PLAZO_FIRMAS };
    m.as.preGrants.set(pg.id, pg);
    s.conjunta = {
      preGrant: pg.id,
      regla: REGLA_FIRMAS,
      plazo: pg.plazo,
      firmantes: FIRMANTES.map((nombre, i) => ({ nombre, firmo: i === 0, hora: i === 0 ? reloj.ahora() : null, canal: i === 0 ? 'Web' : null, amr: i === 0 ? s.auth.amr : null }))
    };
    registro.añadir({
      tipo: 'interno', de: 'as', a: 'as', titulo: 'Actuación conjunta: solicitud pendiente de firmas',
      detalle: { rule: { required: REGLA_FIRMAS.requeridas, of: REGLA_FIRMAS.de }, signatures: { collected: 1, required: REGLA_FIRMAS.requeridas }, deadline: new Date(s.conjunta.plazo).toISOString() },
      comprobaciones: [
        { texto: 'Se registran los firmantes requeridos y la regla (N-de-M)', ref: 'Cap. 8.8', ok: true },
        { texto: 'Mientras falten firmas no existe grant ni se emite token', ref: 'Cap. 8.8', ok: true },
        { texto: 'Firma 1 registrada con identidad, momento, canal, acr y amr', ref: 'Cap. 8.8', ok: true },
        { texto: `Pre-grant ${pg.id}: identifica la solicitud, no es un grant_id y no da acceso a datos`, ref: 'Anexo 12 · II.9', ok: true }
      ]
    });
    m.ultimo.sesion = s;
    return { ...(await responderJARM(m, s, { error: 'sfa_authorization_pending', error_description: 'Faltan firmas', sfa_pre_grant_id: pg.id })), pendiente: true, preGrant: pg.id };
  }
  return materializar(m, s);
}

export function avisarApoderados(m, sesionId) {
  const s = m.as.sesiones.get(sesionId);
  const pendientes = s.conjunta.firmantes.filter((x) => !x.firmo).map((x) => x.nombre);
  registro.añadir({
    tipo: 'usuario', de: 'as', a: 'usuario', titulo: 'Aviso a los apoderados pendientes (canal propio de la EPD)',
    detalle: { company: 'Comercial Lima SAC (ficticia)', pending_signers: pendientes, deadline: new Date(s.conjunta.plazo).toISOString() },
    comprobaciones: [
      { texto: 'El perfil no regula cómo se avisa: depende de los procedimientos internos de la EPD', ref: 'Cap. 8.8', ok: true },
      { texto: 'El aviso no se envía a la ERD: la solicitud sigue sin grant ni tokens', ref: 'Cap. 8.8', ok: true }
    ],
    nota: `En el simulador, ${epd(m).nombre} envía una notificación a la app de cada apoderado pendiente.`
  });
}

export function autenticarFirmante(m, sesionId, nombre, documento) {
  const s = m.as.sesiones.get(sesionId);
  const { lista, ok } = comprobador();
  const enPlazo = ok('Dentro del plazo de 24 h de la solicitud', 'Cap. 8.8', reloj.ahora() <= s.conjunta.plazo);
  const facultado = ok('Apoderado facultado de la empresa, con poderes vigentes', 'Cap. 8.8', PERSONAS[documento]?.nombre === nombre);
  if (!facultado) s.conjunta.sinPoderes = nombre;
  ok('Autenticación reforzada; acr y amr se guardan como evidencia de su firma', 'Cap. 8.8 · Anexo 1 · 6', true);
  ok('Su autenticación no se informa a la ERD: el ID Token será del titular que inició (sfa_user)', 'Cap. 8.8', true);
  s.conjunta.autenticado = nombre;
  registro.añadir({
    tipo: 'usuario', de: 'usuario', a: 'as', titulo: `Autenticación reforzada de ${nombre} (su móvil)`,
    detalle: { signer: nombre, documentType: DNI, documentNumber: documento, amr: ['swk', 'face', 'mfa'] },
    comprobaciones: lista, error: !enPlazo || !facultado
  });
  return enPlazo && facultado;
}

export async function rechazarFirma(m, sesionId, nombre) {
  const s = m.as.sesiones.get(sesionId);
  if (s.resuelta) return { resuelta: true };
  Object.assign(s.conjunta.firmantes.find((x) => x.nombre === nombre), { rechazo: true, hora: reloj.ahora(), canal: 'App' });
  registro.añadir({
    tipo: 'usuario', de: 'usuario', a: 'as', titulo: `${nombre} rechaza firmar`, error: true,
    detalle: { signer: nombre, decision: 'rejected' },
    comprobaciones: [
      { texto: 'Política interna de la EPD (no normada): un rechazo expreso de un apoderado hace decaer la solicitud', ref: 'Cap. 8.8', ok: true },
      { texto: 'No se crea grant ni se emite token', ref: 'Cap. 8.8', ok: true },
      { texto: 'El pre-grant pasa a Rejected: la ERD lo sabrá al consultar /pre-grants', ref: 'Anexo 12 · II.9.2', ok: true }
    ]
  });
  return cerrarPreGrant(m, s, 'Rejected');
}

// Anexo 12 · II.9: el resultado de la actuación conjunta queda en el pre-grant; la ERD lo obtiene con GET /pre-grants.
function cerrarPreGrant(m, s, estado) {
  s.resuelta = true;
  const pg = m.as.preGrants.get(s.conjunta.preGrant);
  Object.assign(pg, { estado, cerrado: reloj.ahora() });
  if (estado === 'Authorised') pg.expira = reloj.ahora() + PLAZO_CANJE_CONJUNTA;
  return { preGrant: estado };
}

export async function caducarConjunta(m, sesionId) {
  const s = m.as.sesiones.get(sesionId);
  if (s.resuelta) return { resuelta: true };
  if (s.conjunta.sinPoderes) {
    registro.añadir({
      tipo: 'interno', de: 'as', a: 'as', titulo: 'Solicitud decaída: un firmante sin poderes vigentes', error: true,
      detalle: { signer: s.conjunta.sinPoderes, signatures: { collected: s.conjunta.firmantes.filter((x) => x.firmo).length, required: REGLA_FIRMAS.requeridas } },
      comprobaciones: [{ texto: 'Si un firmante pierde sus poderes antes de completarse las firmas, la solicitud decae', ref: 'Cap. 8.8', ok: false }]
    });
    return cerrarPreGrant(m, s, 'Expired');
  }
  registro.añadir({
    tipo: 'interno', de: 'as', a: 'as', titulo: 'Solicitud decaída: plazo de 24 h vencido', error: true,
    detalle: { signatures: { collected: s.conjunta.firmantes.filter((x) => x.firmo).length, required: REGLA_FIRMAS.requeridas }, deadline: new Date(s.conjunta.plazo).toISOString() },
    comprobaciones: [{ texto: 'Firmas completadas dentro de las 24 h', ref: 'Cap. 8.8', ok: false }]
  });
  return cerrarPreGrant(m, s, 'Expired');
}

export async function firmar(m, sesionId, nombre) {
  const s = m.as.sesiones.get(sesionId);
  if (s.resuelta || s.conjunta.firmantes.find((x) => x.nombre === nombre)?.firmo) return { resuelta: true };
  const { lista, ok } = comprobador();
  const enPlazo = ok('Firma dentro del plazo de 24 h', 'Cap. 8.8', reloj.ahora() <= s.conjunta.plazo);
  const f = s.conjunta.firmantes.find((x) => x.nombre === nombre);
  if (enPlazo) Object.assign(f, { firmo: true, hora: reloj.ahora(), canal: 'App', amr: ['swk', 'face', 'mfa'] });
  ok('Firma registrada con identidad, momento y canal', 'Cap. 8.8', enPlazo);
  const hechas = s.conjunta.firmantes.filter((x) => x.firmo).length;
  ok(`Regla ${REGLA_FIRMAS.requeridas} de ${REGLA_FIRMAS.de}: ${hechas} de ${REGLA_FIRMAS.requeridas} firmas`, 'Cap. 8.8', hechas >= REGLA_FIRMAS.requeridas);
  registro.añadir({ tipo: 'usuario', de: 'usuario', a: 'as', titulo: `Firma de ${nombre} (su móvil)`, detalle: { signer: nombre, signatures: { collected: hechas, required: REGLA_FIRMAS.requeridas } }, comprobaciones: lista, error: !enPlazo });
  if (!enPlazo) return cerrarPreGrant(m, s, 'Expired');
  if (hechas >= REGLA_FIRMAS.requeridas) {
    registro.añadir({
      tipo: 'interno', de: 'as', a: 'as', titulo: 'Firmas completas: pre-grant Authorised',
      detalle: { pre_grant_id: s.conjunta.preGrant, status: 'Authorised', exchange_deadline: new Date(reloj.ahora() + PLAZO_CANJE_CONJUNTA).toISOString() },
      comprobaciones: [
        { texto: 'Todavía no hay grant: la EPD lo crea al canjear el código', ref: 'Anexo 12 · II.9.1', ok: true },
        { texto: 'La ERD dispone de 24 h para obtener y canjear el código', ref: 'Anexo 12 · II.9.2', ok: true }
      ]
    });
    return cerrarPreGrant(m, s, 'Authorised');
  }
  return { pendiente: true };
}

// ---------- AS · GET /pre-grants/{pre_grant_id} (Anexo 12 · II.9, extensión del SFA) ----------
export async function consultarPreGrant(m, { mtls, clientId, preGrantId, cabeceras = {} }) {
  const { lista, ok } = comprobador();
  const url = `${epd(m).mtls}/pre-grants/${preGrantId}?client_id=${encodeURIComponent(clientId)}`;
  const peticion = { metodo: 'GET', url, cabeceras, mtls };
  const fin = async (r) => { r = await firmada(m, peticion, r); http('erd', 'as', 'Consulta de la solicitud pendiente de firmas', peticion, r, { comprobaciones: lista }); return r; };
  if (!validarCliente(m, mtls, clientId, ok)) return fin(error(401, 'invalid_client'));
  if (!(await firmaPeticion(m, peticion, ok))) return fin(error(401, 'invalid_signature'));
  const pg = m.as.preGrants.get(preGrantId);
  // Misma respuesta si no existe o si es de otra aplicación.
  if (!ok('La solicitud existe y pertenece a la aplicación del client_id', 'Anexo 12 · II.9.1', pg && pg.clientId === clientId)) return fin(error(404, 'invalid_request', 'Solicitud no encontrada.'));
  const ahora = reloj.ahora();
  const s = m.as.sesiones.get(pg.sesion);
  if (pg.estado === 'AwaitingAuthorisation' && ahora > pg.plazo) {
    s.resuelta = true;
    Object.assign(pg, { estado: 'Expired', cerrado: pg.plazo });
    ok('Plazo de firmas de 24 h vencido: Expired', 'Anexo 12 · II.9.2', true);
  }
  if (pg.estado === 'Authorised' && !pg.canjeado && ahora > pg.expira) {
    pg.estado = 'Expired';
    ok('Plazo de 24 h para canjear el código vencido: Expired', 'Anexo 12 · II.9.2', true);
  }
  const iso = (t) => new Date(t).toISOString().replace(/\.\d{3}Z$/, 'Z');
  const cuerpo = { pre_grant_id: pg.id, status: pg.estado, created_at: iso(pg.creado), expires_at: iso(pg.estado === 'Authorised' ? pg.expira : pg.plazo) };
  ok('La respuesta no identifica a los firmantes ni indica cuántas firmas faltan', 'Anexo 12 · II.9.3', true);
  if (pg.estado === 'Authorised' && !pg.canjeado) {
    // Anexo 12 · II.9.3 a): cada consulta devuelve un código nuevo de 60 s e invalida el anterior.
    const previo = m.as.codigos.get(pg.codigo);
    if (previo && !previo.usado) previo.sustituido = true;
    const r = s.solicitud;
    const code = b64url(aleatorio(16));
    const c = { code, sesion: s, grantId: null, preGrant: pg.id, exp: ahora + PLAZO_CODIGO, usado: false, clientId: r.client_id, redirectUri: r.redirect_uri, reto: r.code_challenge };
    m.as.codigos.set(code, c);
    m.ultimo.codigo = c;
    pg.codigo = code;
    cuerpo.code = code;
    ok(`Código nuevo de un solo uso (60 s)${previo ? '; el anterior queda invalidado' : ''}`, 'Anexo 12 · II.9.3', true);
  } else if (pg.estado === 'Authorised') {
    ok('Tokens ya emitidos: la respuesta no incluye code', 'Anexo 12 · II.9.2', true);
  }
  return fin({ estado: 200, cabeceras: { 'Cache-Control': 'no-store' }, cuerpo });
}

async function materializar(m, s) {
  const g = aplicarSolicitud(m, s);
  const r = s.solicitud;
  const code = b64url(aleatorio(16));
  const c = { code, sesion: s, grantId: g?.id || r.grant_id, exp: reloj.ahora() + PLAZO_CODIGO, usado: false, clientId: r.client_id, redirectUri: r.redirect_uri, reto: r.code_challenge };
  m.as.codigos.set(code, c);
  m.ultimo.codigo = c;
  return responderJARM(m, s, { code });
}

// Crea o modifica el grant que pide la solicitud aprobada. En la actuación conjunta se ejecuta al canjear el código (Anexo 12 · II.9.1).
function aplicarSolicitud(m, s) {
  const r = s.solicitud;
  const revocacion = String(r.scope).includes('grant_management_revoke');
  let g = r.grant_id ? m.as.grants.get(r.grant_id) : null;
  const antes = g ? structuredClone(g.ad) : null;

  if (!revocacion) {
    if (r.grant_management_action === 'create') {
      const ad = conIdentificadores(r.authorization_details, s.identificadores);
      g = {
        id: `grt_${uuid()}`, clientId: r.client_id, erd: 'Finanzia (ficticia)', sub: s.auth.sub, estado: 'Authorised', ad,
        validTo: ad.map((o) => o.validTo).sort().at(-1), creado: reloj.ahora(),
        historial: [{ hora: reloj.ahora(), evento: 'Creado (create)', tipo: 'created', canal: 'ERD' }],
        firmas: s.conjunta?.firmantes,
        // Cap. 8.8: todo firmante facultado puede revocar el grant resultante.
        facultados: s.conjunta ? FIRMANTES.map((n) => subDe(m, Object.keys(PERSONAS).find((d) => PERSONAS[d].nombre === n))).filter(Boolean) : []
      };
      m.as.grants.set(g.id, g);
    } else if (r.grant_management_action === 'merge') {
      for (const nuevo of conIdentificadores(r.authorization_details, s.identificadores)) {
        const actual = g.ad.find((o) => o.type === nuevo.type && o.purpose.code === nuevo.purpose.code);
        if (actual) {
          actual.actions = [...new Set([...actual.actions, ...nuevo.actions])];
          actual.identifier = [...new Set([...actual.identifier, ...nuevo.identifier])];
          if (nuevo.validTo > actual.validTo) actual.validTo = nuevo.validTo;
        } else {
          g.ad.push(nuevo);
        }
      }
      g.validTo = g.ad.map((o) => o.validTo).sort().at(-1);
      g.historial.push({ hora: reloj.ahora(), evento: 'Ampliado (merge)', tipo: 'merged', canal: 'ERD' });
    } else if (r.grant_management_action === 'replace') {
      g.ad = conIdentificadores(r.authorization_details, s.identificadores);
      g.validTo = g.ad.map((o) => o.validTo).sort().at(-1);
      g.historial.push({ hora: reloj.ahora(), evento: 'Reemplazado (replace)', tipo: 'replaced', canal: 'ERD' });
    }
    // Cap. 8.5: el nuevo alcance exige tokens nuevos; los anteriores dejan de valer al aprobarse la operación.
    let invalidados = 0;
    if (['merge', 'replace'].includes(r.grant_management_action)) {
      for (const rt of m.as.refresh.values()) if (rt.grantId === g.id && rt.activo) { Object.assign(rt, { activo: false, motivo: `operación ${r.grant_management_action}` }); invalidados++; }
      for (const a of m.as.access.values()) if (a.grantId === g.id && !a.soloGrant && a.activo) { a.activo = false; invalidados++; }
    }
    registro.añadir({
      tipo: 'interno', de: 'as', a: 'as',
      titulo: r.grant_management_action === 'create' ? 'Grant materializado (Authorised)' : `Grant actualizado (${r.grant_management_action})`,
      detalle: { grant_id: g.id, status: g.estado, ...(antes ? { previous_authorization_details: antes } : {}), authorization_details: g.ad },
      comprobaciones: [
        { texto: 'Identificador único asignado al grant', ref: 'Cap. 8.4', ok: true },
        { texto: 'identifier completado con los productos elegidos por el usuario', ref: 'Cap. 7.1', ok: true },
        ...(r.grant_management_action !== 'create' ? [
          { texto: 'Mismo grant_id, mismo titular y mismo cliente', ref: 'Cap. 8.5', ok: esTitular(g, s.auth.sub) && g.clientId === r.client_id },
          { texto: `Tokens anteriores invalidados al aprobar (${invalidados}): el nuevo alcance exige tokens nuevos`, ref: 'Cap. 8.5', ok: true }
        ] : [])
      ]
    });
  }
  return g;
}

// ---------- AS · POST /token (Cap. 8.4 y 8.6) ----------
// El access token no lleva grant_id (la norma solo lo devuelve en la respuesta del endpoint token): la
// asociación token → grant la guarda el AS y el RS la obtiene por introspección (Cap. 7.1.1).
async function emitirAccess(m, { sub, clientId, scope, grantId, cnf, soloGrant }) {
  const ahora = reloj.segundos();
  const jti = uuid();
  const token = await firmarJWT({ typ: 'at+jwt' }, {
    iss: epd(m).issuer, sub, aud: epd(m).api, client_id: clientId, iat: ahora, exp: ahora + VIDA_ACCESS, jti, scope, cnf: { 'x5t#S256': cnf }
  }, claveAS(m));
  for (const a of m.as.access.values()) if (a.grantId === grantId && !a.soloGrant && !soloGrant) a.activo = false;
  const reg = { jti, token, grantId, sub, exp: (ahora + VIDA_ACCESS) * 1000, cnf, scope, activo: true, soloGrant };
  m.as.access.set(jti, reg);
  m.ultimo.access = reg;
  return token;
}

export async function token(m, { mtls, cuerpo, cabeceras }) {
  const { lista, ok } = comprobador();
  const url = `${epd(m).mtls}/token`;
  const peticion = { metodo: 'POST', url, cabeceras, cuerpo: formulario(cuerpo), mtls };
  const jwts = [];
  const titulo = cuerpo.grant_type === 'refresh_token' ? 'Renovación del access token' : 'Canje del código (PKCE)';
  const fin = async (r) => { r = await firmada(m, peticion, r); http('erd', 'as', titulo, peticion, r, { comprobaciones: lista, jwts }); return r; };

  if (!validarCliente(m, mtls, cuerpo.client_id, ok)) return fin(error(401, 'invalid_client'));
  if (!(await firmaPeticion(m, peticion, ok))) return fin(error(401, 'invalid_signature'));
  if (!ok('grant_type admitido (authorization_code o refresh_token)', 'Anexo 4 · 4.4', ['authorization_code', 'refresh_token'].includes(cuerpo.grant_type))) return fin(error(400, 'unsupported_grant_type'));
  const faltan = (cuerpo.grant_type === 'refresh_token' ? ['refresh_token'] : ['code', 'redirect_uri', 'code_verifier']).filter((k) => !cuerpo[k]);
  if (!ok('Incluye los parámetros obligatorios', 'Anexo 4 · 4.4', !faltan.length)) return fin(error(400, 'invalid_request', `Falta ${faltan.join(', ')}`));

  if (cuerpo.grant_type === 'refresh_token') {
    const rt = m.as.refresh.get(cuerpo.refresh_token);
    if (!ok('Refresh token existe y pertenece al cliente', 'Anexo 4 · 4.4', rt && rt.clientId === cuerpo.client_id)) return fin(error(400, 'invalid_grant', 'Refresh token no válido'));
    if (!ok('Refresh token vigente (no invalidado por merge, replace o revocación)', 'Cap. 8.5', rt.activo)) return fin(error(400, 'invalid_grant', `Refresh token invalidado: ${rt.motivo}`));
    const g = m.as.grants.get(rt.grantId);
    if (!ok('Grant en estado Authorised', 'Cap. 8.5', estadoGrant(g) === 'Authorised')) return fin(error(400, 'invalid_grant'));
    ok('Refresh token no rota en cada uso', 'Cap. 8.6', true);
    ok('El access token anterior queda invalidado', 'Anexo 3', true);
    const at = await emitirAccess(m, { sub: g.sub, clientId: cuerpo.client_id, scope: rt.scope, grantId: g.id, cnf: mtls });
    jwts.push({ etiqueta: 'Access token', token: at, verificado: true });
    // Anexo 12 · II.7.3: la renovación devuelve también grant_id y authorization_details (sin ID Token ni refresh token).
    return fin({ estado: 200, cuerpo: { access_token: at, token_type: 'Bearer', expires_in: VIDA_ACCESS, grant_id: g.id, authorization_details: g.ad } });
  }

  const c = m.as.codigos.get(cuerpo.code);
  if (!ok('Código existe y pertenece al cliente', 'RFC 6749 §4.1.2', c && c.clientId === cuerpo.client_id)) return fin(error(400, 'invalid_grant', 'Código no válido'));
  if (!ok('Código de un solo uso', 'Cap. 5.3', !c.usado)) {
    // Anexo 4.4: ante la reutilización, se revocan además los tokens emitidos a partir del código.
    const emitidos = c.emitidos || {};
    if (m.as.access.get(emitidos.access)) m.as.access.get(emitidos.access).activo = false;
    if (m.as.refresh.get(emitidos.refresh)) Object.assign(m.as.refresh.get(emitidos.refresh), { activo: false, motivo: 'reutilización del código' });
    ok('Tokens emitidos con este código revocados', 'Anexo 4 · 4.4', true);
    return fin(error(400, 'invalid_grant', 'Código ya utilizado'));
  }
  if (c.preGrant && !ok('Código vigente: ninguna consulta posterior a /pre-grants lo ha sustituido', 'Anexo 12 · II.9.3', !c.sustituido)) return fin(error(400, 'invalid_grant', 'Código sustituido por otro más reciente'));
  if (!ok('Código vigente: ≤ 60 s desde su emisión', 'Cap. 5.3', reloj.ahora() <= c.exp)) return fin(error(400, 'invalid_grant', 'Código caducado'));
  if (!ok('redirect_uri coincide con el de la solicitud', 'RFC 6749 §4.1.3', cuerpo.redirect_uri === c.redirectUri)) return fin(error(400, 'invalid_grant'));
  const calculado = b64url(await sha256(cuerpo.code_verifier || ''));
  if (!ok('PKCE: BASE64URL(SHA-256(code_verifier)) = code_challenge', 'RFC 7636 §4.6', calculado === c.reto)) return fin(error(400, 'invalid_grant', 'PKCE no válido'));
  let pg = null;
  if (c.preGrant) {
    pg = m.as.preGrants.get(c.preGrant);
    if (!ok('Pre-grant Authorised y dentro del plazo de 24 h para canjear', 'Anexo 12 · II.9.2', pg?.estado === 'Authorised' && !pg.canjeado && reloj.ahora() <= pg.expira)) return fin(error(400, 'invalid_grant', 'Solicitud no autorizada o vencida'));
  }
  c.usado = true;

  const s = c.sesion;
  if (pg) {
    // Anexo 12 · II.9.1: al canjear el código, la EPD crea la autorización y asigna el grant_id.
    const nuevo = aplicarSolicitud(m, s);
    c.grantId = nuevo.id;
    Object.assign(pg, { canjeado: true, grantId: nuevo.id });
    ok(`Actuación conjunta: el grant ${nuevo.id} se crea al canjear el código; el ID Token es de quien inició la solicitud`, 'Anexo 12 · II.9.1 · III.3.7', true);
  }
  const scopes = String(s.solicitud.scope).split(' ');
  const revocacion = scopes.includes('grant_management_revoke');
  const g = m.as.grants.get(c.grantId);
  if (['merge', 'replace'].includes(s.solicitud.grant_management_action)) {
    for (const rt of m.as.refresh.values()) if (rt.grantId === g.id && rt.activo) Object.assign(rt, { activo: false, motivo: `operación ${s.solicitud.grant_management_action}` });
    ok('La familia de refresh tokens anterior queda invalidada', 'Cap. 8.5', true);
  }
  const at = await emitirAccess(m, { sub: s.auth.sub, clientId: cuerpo.client_id, scope: s.solicitud.scope, grantId: c.grantId, cnf: mtls, soloGrant: revocacion ? c.grantId : null });
  ok('Access token de 600 s ligado al certificado (cnf x5t#S256)', 'Cap. 6.2 · 8.6', true);
  const ahora = reloj.segundos();
  const idToken = await firmarJWT({ typ: 'JWT' }, {
    iss: epd(m).issuer, sub: s.auth.sub, aud: cuerpo.client_id, iat: ahora, exp: ahora + 300, auth_time: s.auth.authTime, acr: ACR, amr: s.auth.amr,
    ...(s.solicitud.nonce ? { nonce: s.solicitud.nonce } : {})
  }, claveAS(m));
  jwts.push({ etiqueta: 'Access token', token: at, verificado: true }, { etiqueta: 'ID Token', token: idToken, verificado: true });
  const respuesta = { access_token: at, id_token: idToken, token_type: 'Bearer', expires_in: VIDA_ACCESS };
  // Cap. 8.6: un grant de un solo uso no recibe refresh token, aunque se pida offline_access.
  const unico = !revocacion && esUnico(g.ad);
  if (unico) {
    ok('Grant de un solo uso: sin refresh token, aunque se pida offline_access', 'Cap. 8.6', true);
    // Cap. 8.6: el acceso único se completa dentro de la vigencia de este access token. El AS, que custodia
    // el grant, fija aquí la lista de consultas del recorrido; el RS le avisará de cada una que complete.
    g.unico = { inicio: reloj.ahora(), pendientes: recorridoUnico(g), hechas: [] };
    ok(`AS: recorrido del acceso único registrado (${g.unico.pendientes.length} consultas: cada action por cada identifier, hasta la última página)`, 'Cap. 8.6', true);
  }
  if (scopes.includes('offline_access') && !unico) {
    const rt = b64url(aleatorio(12));
    m.as.refresh.set(rt, { grantId: g.id, clientId: cuerpo.client_id, scope: s.solicitud.scope, activo: true });
    respuesta.refresh_token = rt;
    m.ultimo.refresh = rt;
  }
  c.emitidos = { access: decodificarJWT(at).contenido.jti, refresh: respuesta.refresh_token };
  if (!unico) ok(revocacion ? 'Sin refresh token: token de revocación limitado a un único grant' : 'Refresh token solo porque se pidió offline_access', 'Cap. 8.7', true);
  // Anexo 12 · II.7.3: grant_id en toda respuesta (en la revocación, el grant a revocar); authorization_details salvo en la revocación.
  Object.assign(respuesta, { grant_id: g.id, ...(revocacion ? {} : { authorization_details: g.ad }) });
  return fin({ estado: 200, cuerpo: respuesta });
}

// ---------- AS · introspección (RFC 7662) ----------
function buscarAccess(m, tokenTexto) {
  try { return m.as.access.get(decodificarJWT(tokenTexto).contenido.jti); } catch { return null; }
}

export function introspeccion(m, tokenTexto) {
  const a = buscarAccess(m, tokenTexto);
  const g = a && m.as.grants.get(a.grantId);
  const estado = g ? estadoGrant(g) : null;
  const activo = !!a && a.activo && reloj.ahora() < a.exp && estado === 'Authorised';
  // Cap. 7.1.1: como mínimo, si el token está activo, cnf, client_id, el identificador del grant, su
  // estado, sus authorization_details y la identificación del titular. Inactivo: solo active (RFC 7662).
  const cuerpo = activo
    ? {
      active: true, client_id: ERD.clientId, scope: a.scope, exp: Math.floor(a.exp / 1000), cnf: { 'x5t#S256': a.cnf },
      grant_id: g.id, grant_status: estado, sub: a.sub, sfa_user: { documentType: DNI, documentNumber: documentoDe(m, a.sub) },
      ...(a.soloGrant ? {} : { authorization_details: g.ad })
    }
    : { active: false };
  http('rs', 'as', 'Introspección del access token', { metodo: 'POST', url: `${epd(m).mtls}/introspect`, cuerpo: 'token=eyJ…', mtls: 'certificado del RS' },
    { estado: 200, cuerpo },
    { error: false, comprobaciones: [{ texto: `Token ${activo ? 'activo' : 'inactivo'} · grant ${estado || 'inexistente'}`, ref: 'Cap. 7.1.1', ok: activo }] });
  return { activo, a, g };
}

// ---------- AS · Grant Management API (Cap. 8.5 y 8.7) ----------
function validarTokenGM(m, { mtls, tokenTexto, grantId, scope }, ok) {
  const a = buscarAccess(m, tokenTexto);
  const g = a && m.as.grants.get(a.grantId);
  if (!ok('Access token activo y ligado al certificado presentado (cnf)', 'Anexo 4 · 4.5', a && a.activo && reloj.ahora() < a.exp && a.cnf === mtls && (scope === 'grant_management_revoke' || estadoGrant(g) === 'Authorised'))) return error(401, 'invalid_token');
  if (!ok(`El token incluye el scope ${scope}`, 'Anexo 4 · 4.5', String(a.scope).includes(scope))) return error(403, 'insufficient_scope');
  if (scope === 'grant_management_revoke' && !ok('El token de revocación es para este grant concreto', 'Cap. 8.9', a.soloGrant === grantId)) return error(403, 'insufficient_scope');
  const objetivo = m.as.grants.get(grantId);
  if (!ok('El grant existe y pertenece al cliente y al usuario', 'Anexo 4 · 4.5', objetivo && objetivo.clientId === ERD.clientId && esTitular(objetivo, a.sub))) return error(404, 'invalid_grant_id');
  return null;
}

export async function consultarGrant(m, { mtls, tokenTexto, grantId, cabeceras = {} }) {
  const { lista, ok } = comprobador();
  const peticion = { metodo: 'GET', url: `${epd(m).mtls}/grants/${grantId}`, cabeceras: { Authorization: 'Bearer eyJ…', ...cabeceras }, mtls };
  const fallo = !validarCliente(m, mtls, ERD.clientId, ok) ? error(401, 'invalid_client')
    : !(await firmaPeticion(m, peticion, ok, `Bearer ${tokenTexto}`)) ? error(401, 'invalid_signature')
      : validarTokenGM(m, { mtls, tokenTexto, grantId, scope: 'grant_management_query' }, ok);
  const g = m.as.grants.get(grantId);
  const r = await firmada(m, peticion, fallo || { estado: 200, cuerpo: { grant_id: g.id, status: estadoGrant(g), created_at: iso(g.creado), validTo: g.validTo, authorization_details: g.ad } });
  if (!fallo) ok('Solo devuelve estado, alcance y vigencia: nunca datos de las cuentas', 'Cap. 8.5', true);
  http('erd', 'as', 'Consulta del grant (query)', peticion, r, { comprobaciones: lista });
  return r;
}

// ---------- AS · Listado e historial de grants (Cap. 8.5: extensión del SFA) ----------
const iso = (ms) => new Date(ms).toISOString().replace(/\.\d+Z$/, 'Z');
const ESTADOS = ['Authorised', 'Revoked', 'Expired'];

// page (desde 1), page-size (25 por defecto, 100 como máximo) y, en el listado, status.
function leerPaginacion(q = {}, conStatus) {
  const page = q.page === undefined ? 1 : Number(q.page);
  const size = q['page-size'] === undefined ? 25 : Number(q['page-size']);
  const valida = Number.isInteger(page) && page >= 1 && Number.isInteger(size) && size >= 1 && size <= 100
    && (!conStatus || q.status === undefined || ESTADOS.includes(q.status));
  return valida ? { page, size, status: conStatus ? q.status : undefined } : null;
}

const conConsulta = (base, q) => {
  const t = new URLSearchParams(Object.entries(q).filter(([, v]) => v !== undefined)).toString();
  return t ? `${base}?${t}` : base;
};

function paginar(base, items, { page, size, status }) {
  const paginas = Math.max(1, Math.ceil(items.length / size));
  const enlace = (n) => conConsulta(base, { status, page: n, 'page-size': size });
  return {
    data: items.slice((page - 1) * size, page * size),
    links: { self: enlace(page), first: enlace(1), ...(page > 1 ? { prev: enlace(page - 1) } : {}), ...(page < paginas ? { next: enlace(page + 1) } : {}), last: enlace(paginas) },
    meta: { totalRecords: items.length, totalPages: paginas }
  };
}

// Eventos de un grant; los guardados antes de tener tipo y canal se deducen de su texto.
function eventosDe(g) {
  return [...g.historial].sort((a, b) => a.hora - b.hora).map((h) => ({
    type: h.tipo || (/Ampliado/.test(h.evento) ? 'merged' : /Reemplazado/.test(h.evento) ? 'replaced' : /Revocado/.test(h.evento) ? 'revoked' : /Expirado/.test(h.evento) ? 'expired' : 'created'),
    time: iso(h.hora),
    channel: h.canal || (/Expirado/.test(h.evento) ? 'AS' : /banca/.test(h.evento) ? 'EPD' : 'ERD')
  }));
}

export async function listarGrants(m, { mtls, tokenTexto, consulta = {}, cabeceras = {} }) {
  const { lista, ok } = comprobador();
  const base = `${epd(m).mtls}/grants`;
  const peticion = { metodo: 'GET', url: conConsulta(base, consulta), cabeceras: { Authorization: 'Bearer eyJ…', ...cabeceras }, mtls };
  let r;
  if (!validarCliente(m, mtls, ERD.clientId, ok)) r = error(401, 'invalid_client');
  else if (!(await firmaPeticion(m, peticion, ok, `Bearer ${tokenTexto}`))) r = error(401, 'invalid_signature');
  else {
    // El usuario (sub) y el cliente salen del access token: el de cualquier grant autorizado del usuario con esa ERD.
    const a = buscarAccess(m, tokenTexto);
    const g = a && m.as.grants.get(a.grantId);
    const p = leerPaginacion(consulta, true);
    if (!ok('Access token activo, de un grant autorizado y ligado al certificado (cnf)', 'Anexo 4 · 4.5', a && a.activo && reloj.ahora() < a.exp && a.cnf === mtls && estadoGrant(g) === 'Authorised')) r = error(401, 'invalid_token');
    else if (!ok('El token incluye el scope grant_management_query', 'Cap. 8.5 · Anexo 4 · 4.5', String(a.scope).split(' ').includes('grant_management_query'))) r = error(403, 'insufficient_scope');
    else if (!ok('page, page-size y status válidos', 'Cap. 8.5 · Anexo 4 · 4.5', p)) r = error(400, 'invalid_request', 'Parámetros de paginación no válidos');
    else {
      const delUsuario = [...m.as.grants.values()].filter((x) => esTitular(x, a.sub));
      const delCliente = delUsuario.filter((x) => x.clientId === g.clientId);
      ok(`La EPD custodia ${delUsuario.length} grants del usuario; solo se devuelven los ${delCliente.length} de este cliente`, 'Cap. 8.1 · 8.9', true);
      ok('Resumen de cada grant (grant_id, status, created_at, validTo), sin authorization_details ni datos de las cuentas', 'Cap. 8.5 · 8.9', true);
      const items = delCliente.filter((x) => !p.status || estadoGrant(x) === p.status).sort((x, y) => y.creado - x.creado)
        .map((x) => ({ grant_id: x.id, status: estadoGrant(x), created_at: iso(x.creado), validTo: x.validTo }));
      r = { estado: 200, cuerpo: paginar(base, items, p) };
    }
  }
  r = await firmada(m, peticion, r);
  http('erd', 'as', 'Listado de grants (GET /grants)', peticion, r, { comprobaciones: lista });
  return r;
}

export async function historialGrant(m, { mtls, tokenTexto, grantId, consulta = {}, cabeceras = {} }) {
  const { lista, ok } = comprobador();
  const base = `${epd(m).mtls}/grants/${grantId}/history`;
  const peticion = { metodo: 'GET', url: conConsulta(base, consulta), cabeceras: { Authorization: 'Bearer eyJ…', ...cabeceras }, mtls };
  const p = leerPaginacion(consulta, false);
  let r = !validarCliente(m, mtls, ERD.clientId, ok) ? error(401, 'invalid_client')
    : !(await firmaPeticion(m, peticion, ok, `Bearer ${tokenTexto}`)) ? error(401, 'invalid_signature')
      : validarTokenGM(m, { mtls, tokenTexto, grantId, scope: 'grant_management_query' }, ok);
  if (!r && !ok('page y page-size válidos', 'Cap. 8.5 · Anexo 4 · 4.5', p)) r = error(400, 'invalid_request', 'Parámetros de paginación no válidos');
  if (!r) {
    ok('Eventos en orden cronológico, con tipo, hora y canal', 'Cap. 8.5', true);
    r = { estado: 200, cuerpo: paginar(base, eventosDe(m.as.grants.get(grantId)), p) };
  }
  r = await firmada(m, peticion, r);
  http('erd', 'as', 'Historial del grant (GET /grants/{id}/history)', peticion, r, { comprobaciones: lista });
  return r;
}

function revocar(m, g, origen) {
  g.estado = 'Revoked';
  g.historial.push({ hora: reloj.ahora(), evento: `Revocado desde ${origen}`, tipo: 'revoked', canal: /banca/.test(origen) ? 'EPD' : 'ERD' });
  for (const rt of m.as.refresh.values()) if (rt.grantId === g.id) Object.assign(rt, { activo: false, motivo: 'revocación' });
}

export async function revocarGrant(m, { mtls, tokenTexto, grantId, cabeceras = {} }) {
  const { lista, ok } = comprobador();
  const peticion = { metodo: 'DELETE', url: `${epd(m).mtls}/grants/${grantId}`, cabeceras: { Authorization: 'Bearer eyJ…', ...cabeceras }, mtls };
  const fallo = !validarCliente(m, mtls, ERD.clientId, ok) ? error(401, 'invalid_client')
    : !(await firmaPeticion(m, peticion, ok, `Bearer ${tokenTexto}`)) ? error(401, 'invalid_signature')
      : validarTokenGM(m, { mtls, tokenTexto, grantId, scope: 'grant_management_revoke' }, ok);
  if (fallo) { const f = await firmada(m, peticion, fallo); http('erd', 'as', 'Revocación del grant (DELETE)', peticion, f, { comprobaciones: lista }); return f; }
  const g = m.as.grants.get(grantId);
  const estado = estadoGrant(g);
  // Revoked y Expired son definitivos: revocarlos responde 204 sin cambiar el estado ni emitir evento.
  const transita = estado === 'Authorised';
  if (!transita) {
    ok(`El grant ya está en ${estado} (definitivo): 204 sin cambios`, 'Cap. 8.3 · Anexo 4 · 4.5', true);
  } else {
    revocar(m, g, 'la ERD (Finanzia)');
    ok('Grant en estado Revoked (definitivo)', 'Cap. 8.3', true);
    ok('Refresh tokens invalidados al instante; los access tokens fallarán en la introspección', 'Cap. 8.7', true);
  }
  const r = await firmada(m, peticion, { estado: 204, cuerpo: '' });
  http('erd', 'as', 'Revocación del grant (DELETE)', peticion, r, { comprobaciones: lista });
  if (transita) await emitirEvento(m, grantId);
  return r;
}

export function accederBancaEPD(m, documento) {
  const persona = PERSONAS[documento];
  registro.añadir({
    tipo: 'usuario', de: 'usuario', a: 'as', titulo: 'Acceso a la banca móvil (canal de la EPD)',
    detalle: { channel: `Banca móvil de ${epd(m).nombre}`, documentType: DNI, documentNumber: documento, amr: ['pwd', 'face', 'mfa'] },
    comprobaciones: [
      { texto: 'Autenticación reforzada del propio canal, conforme a la normativa vigente', ref: 'Cap. 8.7 · 8.9', ok: !!persona },
      { texto: 'No es un flujo OAuth del perfil: no hay PAR, request_uri ni tokens grant_management_*', ref: 'Cap. 8.7', ok: true }
    ],
    nota: 'La banca de la EPD usa su propia sesión. El perfil solo exige que la persona esté autenticada en el canal.'
  });
  return !!persona;
}

// Consentimientos de la misma persona con otras ERD ficticias, para la vista de la banca.
// Uno en cada estado del Cap. 8.3: los revocados y expirados se conservan (Cap. 8.1, duradero y verificable).
export function sembrarOtrasERD(m, documento) {
  const DIA = 86400_000;
  const ahora = reloj.ahora();
  const iso = (ms) => new Date(ms).toISOString().replace(/\.\d+Z$/, 'Z');
  const crear = ({ erd, codigo, detalle, actions, ids, frecuencia, haceDias, meses, revocadoHaceDias }) => {
    const desde = ahora - haceDias * DIA;
    const validTo = sumarMeses(iso(desde), meses);
    const g = {
      id: `grt_${uuid()}`, clientId: uuid(), erd, sub: subDe(m, documento), estado: 'Authorised',
      ad: [{ type: CUENTAS, purpose: { code: codigo, detail: detalle }, actions, identifier: ids, recurringIndicator: true, frequency: frecuencia, validFrom: iso(desde), validTo }],
      validTo, creado: desde, historial: [{ hora: desde, evento: 'Creado (create)', tipo: 'created', canal: 'ERD' }]
    };
    if (revocadoHaceDias) {
      g.estado = 'Revoked';
      g.historial.push({ hora: ahora - revocadoHaceDias * DIA, evento: 'Revocado desde la banca móvil de la EPD', tipo: 'revoked', canal: 'EPD' });
    } else if (new Date(validTo).getTime() < ahora) {
      g.estado = 'Expired';
      g.historial.push({ hora: new Date(validTo).getTime(), evento: 'Expirado por validTo', tipo: 'expired', canal: 'AS' });
    }
    m.as.grants.set(g.id, g);
    return g;
  };
  // Cuentas de esta entidad: cada app ficticia accede a una distinta.
  const c = productosDe(m.banco, 'persona').filter((p) => p.type === CUENTAS).map((p) => p.id);
  const cuenta = (i) => [c[i % c.length]];
  return [
    crear({ erd: 'Ahorra+ (ficticia)', codigo: 'BAN-07', detalle: 'Ver todas tus cuentas y gastos en un solo lugar.', actions: ['ReadAccountList', 'ReadAccountBalances'], ids: cuenta(0), frecuencia: 'FREQ=DAILY;INTERVAL=1', haceDias: 90, meses: 24 }),
    crear({ erd: 'Crédito Ágil (ficticia)', codigo: 'BAN-01', detalle: 'Evaluar tu solicitud de crédito vehicular.', actions: ['ReadAccountList', 'ReadAccountTransactions'], ids: cuenta(1), frecuencia: 'FREQ=MONTHLY;INTERVAL=1', haceDias: 150, meses: 12, revocadoHaceDias: 60 }),
    crear({ erd: 'Mira Tasas (ficticia)', codigo: 'BAN-04', detalle: 'Compararte ofertas de cuentas de ahorro con tu saldo actual.', actions: ['ReadAccountList', 'ReadAccountBalances'], ids: cuenta(c.length - 1), frecuencia: 'FREQ=WEEKLY;INTERVAL=1', haceDias: 240, meses: 6 })
  ];
}

export function grantsDePersona(m, documento) {
  const sub = subDe(m, documento);
  return [...m.as.grants.values()].filter((g) => esTitular(g, sub));
}

export function consultarDesdeEPD(m, grantId) {
  const g = m.as.grants.get(grantId);
  registro.añadir({
    tipo: 'interno', de: 'as', a: 'as', titulo: `Banca de la EPD → AS · consulta interna de ${g.erd}`,
    detalle: { grant_id: g.id, status: estadoGrant(g), validTo: g.validTo, authorization_details: g.ad },
    comprobaciones: [
      { texto: 'Desde los canales de la EPD se admite consultar el grant', ref: 'Cap. 8.7', ok: true },
      { texto: 'Sin token grant_management_query: la banca usa la sesión de su propio canal (interfaz no normada)', ref: 'Cap. 8.7', ok: true }
    ],
    nota: 'La banca lee el consentimiento de su propio AS por una interfaz interna que el perfil no regula.'
  });
}

export async function revocarDesdeEPD(m, grantId) {
  const g = m.as.grants.get(grantId);
  registro.añadir({
    tipo: 'usuario', de: 'usuario', a: 'as', titulo: 'Confirma la revocación en la banca',
    detalle: { grant_id: grantId, client: m.as.grants.get(grantId)?.erd || 'Finanzia (ficticia)', decision: 'revoke' }
  });
  revocar(m, g, 'la banca móvil de la EPD');
  registro.añadir({
    tipo: 'interno', de: 'as', a: 'as', titulo: 'Banca de la EPD → AS · revocación interna (interfaz no normada)',
    detalle: { grant_id: grantId, status: 'Revoked' },
    comprobaciones: [
      { texto: 'Sin PAR ni token grant_management_revoke: solo se exigen en la revocación iniciada desde la ERD', ref: 'Cap. 8.7 · 8.9', ok: true },
      { texto: 'Desde la EPD solo se consulta y se revoca; ampliar y reemplazar los inicia la ERD', ref: 'Cap. 8.5 · 8.7', ok: true },
      { texto: 'Se revoca un único grant, elegido por la usuaria', ref: 'Cap. 8.9', ok: true },
      { texto: 'Grant en Revoked y familia de tokens invalidada de inmediato', ref: 'Cap. 8.7', ok: true }
    ],
    nota: 'La banca llama a su propio AS por una interfaz interna que el perfil no regula. La frase de 8.7 «La revocación se ejecuta a través de la API de Grant Management» describe la revocación del Cliente OAuth (ERD), como precisa 8.9.'
  });
  await emitirEvento(m, grantId);
}

// ---------- Eventos (Cap. 11): Security Event Token (RFC 8417) entregado por push (RFC 8935) ----------
// Anexo 12 · V.5: grant-revoked lleva client_id e initiating_entity (user: el usuario, en la EPD o desde la ERD;
// epd: la EPD o su AS por una causa prevista, p. ej. la suspensión de la ERD).
async function emitirEvento(m, grantId, iniciador = 'user') {
  const origen = reloj.ahora();
  const iat = Math.floor(origen / 1000);
  // Solo tipo, sujeto (opaco), origen y hora: sin datos del usuario ni del consentimiento (Cap. 11.3).
  const set = {
    iss: epd(m).issuer, aud: ERD.id, iat, jti: uuid(), txn: uuid(),
    sub_id: { format: 'opaque', id: grantId },
    events: { [EVENTO_REVOCACION]: { event_timestamp: iat, client_id: m.as.grants.get(grantId)?.clientId || ERD.clientId, initiating_entity: iniciador } }
  };
  const jws = await firmarJWT({ typ: 'secevent+jwt' }, set, claveAS(m));
  const v = await verificarJWT(jws, m.directorio[epd(m).id].clave);
  const tipoOk = decodificarJWT(jws).cabecera?.typ === 'secevent+jwt' && v.contenido?.aud === ERD.id && !!v.contenido?.events?.[EVENTO_REVOCACION]?.client_id && ['user', 'epd'].includes(v.contenido?.events?.[EVENTO_REVOCACION]?.initiating_entity);
  const duplicado = m.erd.eventos.has(set.jti);
  m.erd.eventos.add(set.jti);
  if (v.ok && tipoOk && !duplicado) m.erd.estados[grantId] = 'Revocado';
  const segundos = Math.round((reloj.ahora() - origen) / 1000) + 2;
  const peticion = {
    metodo: 'POST', url: m.directorio[ERD.id].eventos,
    cabeceras: { 'Content-Type': 'application/secevent+jwt', 'x-fapi-interaction-id': uuid() }, cuerpo: jws, mtls: 'certificado Cliente mTLS de la EPD'
  };
  // El acuse 202 lo firma la ERD (RFC 9421). Su clave privada solo existe en el navegador: con el
  // banco en la nube, el acuse se muestra sin firma.
  const acuse = { estado: 202, cuerpo: '', cabeceras: { 'x-fapi-interaction-id': peticion.cabeceras['x-fapi-interaction-id'] } };
  const conFirma = !!m.k.erd?.privada;
  if (conFirma) Object.assign(acuse.cabeceras, await firmarRespuesta(acuse, peticion, m.k.erd));
  http('as', 'erd', 'Evento de revocación (SET por push)', peticion, acuse, {
    jwts: [{ etiqueta: 'Security Event Token (SET)', token: jws, verificado: v.ok }],
    comprobaciones: [
      { texto: 'Endpoint de eventos de la ERD registrado en el Directorio; la EPD se autentica con su certificado Cliente mTLS', ref: 'Cap. 11.1 · 11.5', ok: true },
      { texto: 'SET (typ secevent+jwt) firmado con la clave de Firma JWS de la EPD; firma verificada por la ERD', ref: 'Cap. 11.1 · RFC 8417', ok: v.ok && tipoOk },
      { texto: 'Un único evento, sujeto opaco (sub_id) y sin datos sensibles', ref: 'Cap. 11.1 · 11.3 · RFC 9493', ok: true },
      { texto: 'Deduplicación por jti y procesamiento idempotente', ref: 'Cap. 11.2', ok: !duplicado },
      { texto: `Entregado en ${segundos} s (máximo 5 min)`, ref: 'Cap. 11.3', ok: segundos <= 300 },
      { texto: conFirma ? 'Acuse HTTP 202 firmado por la ERD (RFC 9421)' : 'Acuse HTTP 202 (la firma de la ERD no se muestra: su clave privada está en el navegador)', ref: 'Cap. 11.2', ok: true }
    ],
    nota: `El tipo ${EVENTO_REVOCACION} lo elige el simulador: el perfil solo publica como ejemplo urn:sfa:pe:events:participant-status-changed.`
  });
}

// ---------- RS · APIs de datos (Cap. 6.2, 7.1.1, Anexo 4.6) ----------
// Cuerpos de petición y respuesta de la API de Cuentas según su especificación técnica (SFA-API-CTA):
// envoltorio data/links/meta, importes como objeto, paginación por cursor y filtros de fecha. Rutas,
// consentimiento y errores siguen el Perfil de Seguridad (Anexo 1 y Anexo 4).
const DIA = 86400_000;
const lima = (ms) => `${new Date(ms - 5 * 3600_000).toISOString().slice(0, 19)}-05:00`;
const fechaLima = (ms) => new Date(ms - 5 * 3600_000).toISOString().slice(0, 10);
const importe = (n) => ({ amount: Math.abs(Number(n || 0)).toFixed(2), currency: 'PEN' });

// Datos ficticios derivados de cada producto (número, CCI, tipo, apertura y tasa).
function cuenta(p) {
  const d = p.id.replace(/\D/g, '');
  const tipo = /CTS/i.test(p.nombre) ? 'CTS' : /plazo/i.test(p.nombre) ? 'TERM_DEPOSIT' : /Corriente|Recaudadora|negocio/i.test(p.nombre) ? 'CHECKING' : 'SAVINGS';
  const tasa = { SAVINGS: '1.50', CTS: '4.00', TERM_DEPOSIT: '5.25' }[tipo];
  return {
    tipo, tasa, numero: `191${d.padStart(11, '0')}`, cci: `002191${d.padStart(12, '0')}58`,
    apertura: `${2021 + (Number(d) % 4)}-0${1 + (Number(d) % 9)}-15`
  };
}

// Los movimientos de ejemplo se desplazan para que caigan en los últimos 30 días del reloj simulado.
const REFERENCIA_MOVS = Date.UTC(2026, 11, 1);
const CATEGORIAS = [
  [/haberes|planilla/i, 'TRANSFER', 'PAYROLL_CREDIT', 'INTERNET_BANKING'],
  [/supermercado|compra/i, 'DEBIT_CARD_PURCHASE', 'DEBIT_CARD_PURCHASE', 'POS'],
  [/recibo|celular/i, 'OTHER', 'BILL_PAYMENT', 'MOBILE_BANKING'],
  [/depósito cts|depósito en agencia/i, 'OTHER', 'CASH_DEPOSIT', 'BRANCH'],
  [/intereses/i, 'OTHER', 'INTEREST_EARNED', 'OTHER'],
  [/microcrédito/i, 'OTHER', 'CREDIT_OPERATION', 'BRANCH'],
  [/pos/i, 'OTHER', 'OTHER', 'POS'],
  [/./, 'TRANSFER', 'INTERBANK_TRANSFER', 'MOBILE_BANKING']
];
function transacciones(p) {
  const desplazamiento = Math.floor((reloj.ahora() - REFERENCIA_MOVS) / DIA) * DIA;
  return (p.movimientos || []).map((x, n) => {
    const [, categoria, regulatoria, canal] = CATEGORIAS.find(([re]) => re.test(x.description));
    const ms = Date.parse(`${x.date}T15:00:00Z`) + desplazamiento;
    const cargo = Number(x.amount) < 0;
    return {
      transactionId: `TX-${p.id}-${String(n + 1).padStart(4, '0')}`, status: 'BOOKED',
      transactionDateTime: lima(ms), bookingDateTime: lima(ms), creditDebitIndicator: cargo ? 'DEBIT' : 'CREDIT',
      amount: importe(x.amount), transactionCategory: categoria, regulatoryCategory: regulatoria,
      additionalEntryInformation: x.description.toUpperCase(),
      ...(cargo ? { merchantIndicator: categoria === 'DEBIT_CARD_PURCHASE' } : {}),
      ...(cargo && categoria === 'DEBIT_CARD_PURCHASE' ? { merchant: { categoryCode: '5411', name: `${x.description.toUpperCase()} SAC` } } : {}),
      channel: canal, _ms: ms
    };
  }).sort((a, b) => b._ms - a._ms || (a.transactionId < b.transactionId ? 1 : -1));
}

// Paginación por cursor (numeral 4.4 de la API de Cuentas): pageSize 1–100 (25 por defecto) y un
// cursor opaco que la ERD toma de los enlaces next y prev.
const COLECCIONES = /\/accounts\/v1\/accounts(\/[^/]+\/(transactions|overdraft-transactions))?$/;
const conDatos = (url, q) => {
  const t = new URLSearchParams(Object.entries(q).filter(([, v]) => v !== undefined && v !== '')).toString();
  return t ? `${url}?${t}` : url;
};
function leerConsultaRS(ruta, q) {
  const fechas = /transactions$/.test(ruta) && !/credit-card/.test(ruta);
  const size = q.pageSize === undefined ? 25 : Number(q.pageSize);
  if (!Number.isInteger(size) || size < 1 || size > 100) return { error: 'pageSize debe ser un entero entre 1 y 100' };
  let inicio = 0;
  if (q.cursor !== undefined) {
    try { inicio = Number(/^o:(\d+)$/.exec(texto(b64urlBytes(q.cursor)))[1]); } catch { return { error: 'cursor no válido' }; }
  }
  if (!fechas) return { size, inicio };
  const formato = (v) => v === undefined || (/^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(v)));
  if (!formato(q.fromTransactionDate) || !formato(q.toTransactionDate)) return { error: 'fromTransactionDate y toTransactionDate tienen formato AAAA-MM-DD' };
  const hoy = fechaLima(reloj.ahora());
  const hasta = q.toTransactionDate || hoy;
  const desde = q.fromTransactionDate || fechaLima(Date.parse(`${hasta}T12:00:00Z`) - 30 * DIA);
  const limite = sumarMeses(`${hoy}T00:00:00Z`, -36).slice(0, 10);
  if (desde > hasta || desde < limite) return { negocio: true, error: 'El rango está invertido o excede la profundidad histórica de 36 meses' };
  return { size, inicio, desde, hasta };
}
const cursor = (n) => b64url(`o:${n}`);
function pagina(url, q, lista, c) {
  const trozo = lista.slice(c.inicio, c.inicio + c.size);
  const base = { ...q, cursor: undefined };
  return {
    trozo,
    links: {
      self: conDatos(url, q),
      ...(c.inicio + c.size < lista.length ? { next: conDatos(url, { ...base, cursor: cursor(c.inicio + c.size) }) } : {}),
      ...(c.inicio > 0 ? { prev: conDatos(url, { ...base, cursor: cursor(Math.max(0, c.inicio - c.size)) }) } : {})
    }
  };
}

function datos(m, g, url, ruta, q, c, ids) {
  const id = (/\/accounts\/v1\/accounts\/([^/]+)/.exec(ruta) || /credit-card-accounts\/v1\/accounts\/([^/]+)/.exec(ruta) || [])[1];
  const p = producto(id);
  const meta = { requestDateTime: lima(reloj.ahora()) };
  const simple = (data) => ({ data, links: { self: conDatos(url, q) }, meta });
  const holder = { identificationType: DNI, identification: documentoDe(m, g.sub) };
  if (/\/accounts\/v1\/accounts$/.test(ruta)) {
    const lista = ids.filter((i) => producto(i)?.type === CUENTAS).sort().map((i) => {
      const x = producto(i);
      const k = cuenta(x);
      return { accountId: i, productType: k.tipo, productName: x.nombre, currency: 'PEN', maskedAccountNumber: `****${k.numero.slice(-4)}`, status: 'ACTIVE', openingDate: k.apertura };
    });
    const pg = pagina(url, q, lista, c);
    return { data: { holder, accounts: pg.trozo }, links: pg.links, meta };
  }
  if (/\/accounts\/v1\/accounts\/[^/]+$/.test(ruta)) {
    const k = cuenta(p);
    return simple({
      accountId: id, holder, productType: k.tipo, productName: p.nombre, subType: 'INDIVIDUAL', currency: 'PEN',
      accountNumber: k.numero, cci: k.cci, status: 'ACTIVE', openingDate: k.apertura,
      ...(k.tasa ? { interestRate: { rate: k.tasa, rateType: 'TREA' } } : {}),
      ...(k.tipo === 'TERM_DEPOSIT' ? { maturityDate: '2027-05-01' } : {})
    });
  }
  if (/\/accounts\/v1\/accounts\/[^/]+\/balances$/.test(ruta)) {
    return simple({
      availableAmount: importe(p.saldo), ledgerAmount: importe(p.saldo),
      ...(cuenta(p).tipo === 'CHECKING' && p.sobregiro ? { availableOverdraft: importe(p.sobregiro) } : {}),
      updateDateTime: lima(reloj.ahora() - 3000)
    });
  }
  if (/\/accounts\/v1\/accounts\/[^/]+\/transactions$/.test(ruta)) {
    const lista = transacciones(p).filter((t) => t.transactionDateTime.slice(0, 10) >= c.desde && t.transactionDateTime.slice(0, 10) <= c.hasta)
      .map(({ _ms, ...t }) => t);
    const pg = pagina(url, q, lista, c);
    return { data: pg.trozo, links: pg.links, meta };
  }
  if (/overdraft-limits$/.test(ruta)) {
    return simple(p.sobregiro
      ? { overdraftFacility: true, creditLine: importe(p.sobregiro), usedAmount: importe(0), availableAmount: importe(p.sobregiro), startDate: '2025-02-01T00:00:00-05:00', interestRate: { rate: '65.00', rateType: 'TEA' }, updateDateTime: lima(reloj.ahora() - 3000) }
      : { overdraftFacility: false, updateDateTime: lima(reloj.ahora() - 3000) });
  }
  if (/\/accounts\/v1\/accounts\/[^/]+\/overdraft-transactions$/.test(ruta)) {
    const pg = pagina(url, q, [], c);
    return { data: pg.trozo, links: pg.links, meta };
  }
  // Tarjetas de crédito: sin especificación técnica publicada; mismo envoltorio data/links/meta.
  const pen = (n) => ({ amount: Number(n || 0).toFixed(2), currency: 'PEN' });
  if (/credit-card-accounts\/v1\/accounts$/.test(ruta)) return simple(ids.filter((i) => producto(i)?.type === TARJETAS).map((i) => ({ creditCardAccountId: i, brand: producto(i).nombre, mask: producto(i).mascara })));
  if (/statement-balance$/.test(ruta)) return simple({ creditCardAccountId: id, statementBalance: pen(p.linea - p.disponible) });
  if (/current-balance$/.test(ruta)) return simple({ creditCardAccountId: id, currentBalance: pen(p.linea - p.disponible) });
  if (/limits$/.test(ruta)) return simple({ creditCardAccountId: id, approved: pen(p.linea), available: pen(p.disponible), currency: 'PEN' });
  if (/transactions$/.test(ruta)) return simple([]);
  return simple({ creditCardAccountId: id, brand: p.nombre, mask: p.mascara });
}

// Cap. 7.1 y Anexo 12 · IV.6: un acceso no iniciado por el usuario por periodo de frequency. El periodo es un
// bloque de INTERVAL unidades calendario de FREQ (la semana va de lunes a domingo), en hora de Lima (UTC-5),
// contado desde la unidad que contiene el validFrom del objeto.
const UNIDADES = { SECONDLY: 1000, MINUTELY: 60_000, HOURLY: 3600_000, DAILY: DIA, WEEKLY: 7 * DIA };
const LIMA = -5 * 3600_000;
export function periodoFrecuencia(frequency, ancla, ahora) {
  const [, f, n = '1'] = /^FREQ=(\w+)(?:;INTERVAL=(\d+))?$/.exec(frequency || '') || [null, 'DAILY'];
  const k = Number(n);
  // Se trabaja con la hora de Lima como si fuera UTC y se deshace al final.
  const a = ancla + LIMA;
  const x = ahora + LIMA;
  if (UNIDADES[f]) {
    const d = new Date(a);
    const base = f === 'WEEKLY'
      ? Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()) - ((d.getUTCDay() + 6) % 7) * DIA
      : Math.floor(a / UNIDADES[f]) * UNIDADES[f];
    const largo = UNIDADES[f] * k;
    const i = Math.floor((x - base) / largo);
    return { inicio: base + i * largo - LIMA, fin: base + (i + 1) * largo - LIMA };
  }
  const meses = f === 'YEARLY' ? 12 * k : k;
  const mes = (t) => { const d = new Date(t); return d.getUTCFullYear() * 12 + (f === 'YEARLY' ? 0 : d.getUTCMonth()); };
  const desde = mes(a);
  const i = Math.floor((new Date(x).getUTCFullYear() * 12 + new Date(x).getUTCMonth() - desde) / meses);
  const t = (mm) => Date.UTC(Math.floor(mm / 12), mm % 12, 1) - LIMA;
  return { inicio: t(desde + i * meses), fin: t(desde + (i + 1) * meses) };
}

// Recorrido de un objeto de authorization_details: cada endpoint de sus actions, por cada recurso.
function recorridoObjeto(o) {
  const claves = new Set();
  for (const a of o.actions) {
    const r = RUTAS.find((x) => x.type === o.type && x.action === a);
    if (!r) continue;
    if (r.recurso) for (const id of o.identifier) claves.add(`${a}|${id}`);
    else claves.add(`${a}|*`);
  }
  return [...claves];
}

// Cap. 8.6: recorrido que completa el acceso de un grant de un solo uso: cada endpoint habilitado por
// las actions, por cada recurso de identifier, hasta su última página.
function recorridoUnico(g) {
  return [...new Set(g.ad.flatMap(recorridoObjeto))];
}

// Anexo 12 · IV.7 y sfa-data-common: ErrorResponse de las APIs de datos. Sin datos de terceros ni del usuario.
const TITULOS_DATOS = {
  invalid_request: 'Solicitud mal formada', invalid_token: 'Token no válido', invalid_signature: 'Firma del mensaje no válida',
  insufficient_scope: 'Operación o recurso no consentido', not_found: 'Ruta no encontrada', method_not_allowed: 'Método no admitido',
  not_acceptable: 'Formato no admitido', too_many_requests: 'Límite de consumo superado', frequency_exceeded: 'Frecuencia autorizada superada',
  invalid_date_range: 'Rango de fechas no válido', internal_error: 'Error interno'
};
const DETALLES_DATOS = {
  invalid_token: 'El token de acceso no es válido.', invalid_signature: 'La firma del mensaje no es válida.',
  insufficient_scope: 'La autorización no comprende la operación o el recurso solicitado.', not_found: 'La ruta no existe en la especificación de la API.',
  method_not_allowed: 'El endpoint solo admite GET.', not_acceptable: 'La API solo responde application/json.',
  frequency_exceeded: 'El acceso no iniciado por el usuario de este periodo ya fue utilizado.'
};
const CODIGO_POR_ESTADO = { 404: 'not_found', 405: 'method_not_allowed', 406: 'not_acceptable', 429: 'too_many_requests', 500: 'internal_error' };
function errorDatos(r) {
  const code = r.cuerpo?.error || r.codigo || CODIGO_POR_ESTADO[r.estado] || 'internal_error';
  const detail = r.cuerpo?.error_description || DETALLES_DATOS[code] || TITULOS_DATOS[code] || code;
  return { errors: [{ code, title: TITULOS_DATOS[code] || code, detail: /\.$/.test(detail) ? detail : `${detail}.`, ...(r.campo ? { field: r.campo } : {}) }], meta: { requestDateTime: lima(reloj.ahora()) } };
}

export async function llamarRS(m, { mtls, tokenTexto, ruta: rutaCompleta, cabeceras, metodo = 'GET' }) {
  const { lista, ok } = comprobador();
  const [ruta, consulta = ''] = rutaCompleta.split('?');
  const q = Object.fromEntries(new URLSearchParams(consulta));
  const url = `${epd(m).api}${ruta}`;
  const peticion = { metodo, url: conDatos(url, q), cabeceras, mtls };
  const e = registro.añadir({ tipo: 'http', de: 'erd', a: 'rs', titulo: `API ${ruta.replace('/v1', '')}`, peticion, respuesta: null, comprobaciones: lista });
  const cerrar = async (r) => {
    // Anexo 12 · IV.7: los errores de las APIs de datos usan la estructura ErrorResponse ({errors[], meta}) del
    // Anexo 2, con códigos en minúsculas; el 401 sin token va sin código ni cuerpo («Bearer»).
    if (r.estado >= 400 && !(r.estado === 401 && !r.cuerpo)) r = { ...r, cuerpo: errorDatos(r) };
    delete r.codigo;
    const codigo = r.cuerpo?.errors?.[0]?.code;
    const autenticar = r.estado === 401 ? (codigo ? `Bearer error="${codigo}"` : 'Bearer') : r.estado === 403 ? 'Bearer error="insufficient_scope"' : null;
    r = await firmada(m, peticion, { ...r, cabeceras: { ...(r.cabeceras || {}), ...(autenticar ? { 'WWW-Authenticate': autenticar } : {}) } });
    e.respuesta = r;
    e.error = r.estado >= 400;
    registro.actualizar(e);
    return r;
  };
  if (!ok('x-fapi-interaction-id presente', 'Cap. 4.2 · Anexo 4 · 4.6', !!cabeceras['x-fapi-interaction-id'])) return cerrar(error(400, 'invalid_request', 'Falta x-fapi-interaction-id'));
  const iniciado = cabeceras['x-sfa-user-initiated'];
  if (!ok(`x-sfa-user-initiated presente (true o false)${iniciado ? `: ${iniciado}` : ''}`, 'Cap. 7.1 · API de Cuentas 4.1', ['true', 'false'].includes(iniciado))) return cerrar(error(400, 'invalid_request', 'Falta x-sfa-user-initiated o no es true ni false'));
  // Cap. 6: el mTLS se exige también ante el RS; un certificado no habilitado no se acepta.
  if (!validarCertificado(m, mtls, ok)) return cerrar(error(401, 'invalid_token', 'Certificado no habilitado en el Directorio'));
  if (!tokenTexto) return cerrar({ estado: 401, cuerpo: '' });
  if (!(await firmaPeticion(m, peticion, ok, `Bearer ${tokenTexto}`))) return cerrar(error(401, 'invalid_signature'));
  const i = introspeccion(m, tokenTexto);
  if (!ok('Token activo y grant en estado Authorised (introspección)', 'Cap. 7.1.1', i.activo)) return cerrar(error(401, 'invalid_token'));
  if (!ok('Huella del certificado mTLS = cnf x5t#S256 del token', 'Cap. 6.2', i.a.cnf === mtls)) return cerrar(error(401, 'invalid_token', 'Token no vinculado al certificado'));
  if (!ok('No es un token de revocación (solo habilita revocar su grant)', 'Cap. 8.5 · 8.7', !i.a.soloGrant)) return cerrar(error(403, 'insufficient_scope', 'Operación no consentida'));
  const regla = RUTAS.find((x) => x.re.test(ruta));
  if (!ok('Ruta del catálogo de APIs', 'Anexo 1 · 4 · Anexo 4 · 4.6', regla)) return cerrar({ estado: 404, cuerpo: '' });
  if (!ok(`Método admitido (GET): ${metodo}`, 'Anexo 4 · 4.6', metodo === 'GET')) return cerrar({ estado: 405, cuerpo: '', cabeceras: { Allow: 'GET' } });
  const acepta = cabeceras.Accept || cabeceras.accept;
  if (!ok(`Accept admite application/json${acepta ? `: ${acepta}` : ''}`, 'Anexo 4 · 4.6', !acepta || /application\/json|\*\/\*/.test(acepta))) return cerrar({ estado: 406, cuerpo: '' });
  const coincidencia = ruta.match(regla.re);
  const ahora = reloj.ahora();
  const g = i.g;
  // Puede haber varios objetos del mismo type: basta con que uno cubra action, recurso y vigencia.
  const conAction = g.ad.filter((o) => o.type === regla.type && o.actions.includes(regla.action));
  if (!ok(`El grant incluye la action ${regla.action}`, 'Anexo 1 · 4', conAction.length)) return cerrar(error(403, 'insufficient_scope', 'Operación no consentida'));
  const conRecurso = regla.recurso ? conAction.filter((o) => o.identifier.includes(coincidencia[regla.recurso])) : conAction;
  if (regla.recurso && !ok('El recurso está entre los identifier consentidos', 'Cap. 7.1.1', conRecurso.length)) return cerrar(error(403, 'insufficient_scope'));
  const vigentes = conRecurso.filter((o) => (!o.validFrom || new Date(o.validFrom) <= ahora) && ahora <= new Date(o.validTo));
  if (!ok('Dentro de la ventana validFrom / validTo', 'Anexo 4 · 4.6', vigentes.length)) return cerrar(error(403, 'insufficient_scope'));
  const c = leerConsultaRS(ruta, COLECCIONES.test(ruta) ? q : {});
  if (c.error && !c.negocio && !ok('Parámetros de consulta válidos (pageSize, cursor y fechas)', 'API de Cuentas 4.4 · 5.4 · Anexo 4 · 4.6', false)) return cerrar(error(400, 'invalid_request', c.error));
  if (c.negocio && !ok('Rango de fechas válido (no invertido, ≤ 36 meses)', 'API de Cuentas 5.4 · Anexo 4 · 4.6', false)) return cerrar(error(422, 'invalid_date_range', c.error));

  const unico = esUnico(g.ad);
  let automatico = null;
  if (unico) {
    // Cap. 8.6: la ventana del acceso único se abre al emitir el access token y dura lo que él.
    if (!g.unico) g.unico = { inicio: ahora, hechas: [] };
    ok(`Consentimiento de un solo uso: access token emitido hace ${Math.round((ahora - g.unico.inicio) / 1000)} s (máximo ${VIDA_ACCESS} s)`, 'Cap. 8.6', true);
  } else if (iniciado === 'false') {
    // Anexo 12 · IV.6: un acceso (el recorrido completo de los endpoints y recursos del objeto) por periodo.
    // Mientras no se completa, la ERD puede repetir consultas hasta 60 min desde su inicio o hasta el fin del periodo.
    automatico = vigentes[0];
    const p = periodoFrecuencia(automatico.frequency, new Date(automatico.validFrom || g.creado).getTime(), ahora);
    const objeto = `${automatico.type}|${automatico.purpose.code}`;
    g.automatico = g.automatico?.objetos ? g.automatico : { objetos: {} };
    let a = g.automatico.objetos[objeto];
    if (!a || a.periodo !== p.inicio) a = g.automatico.objetos[objeto] = { periodo: p.inicio, inicio: ahora, pendientes: recorridoObjeto(automatico), hechas: [] };
    const cierre = Math.min(a.inicio + VENTANA_ACCESO, p.fin);
    const completo = a.pendientes.every((x) => a.hechas.includes(x));
    const periodoTexto = `${lima(p.inicio)} – ${lima(p.fin)}`;
    ok(`Periodo de frequency (${automatico.frequency}) en hora de Lima: ${periodoTexto}`, 'Anexo 12 · IV.6', true);
    if (!ok(completo ? 'El acceso de este periodo ya se completó' : `Acceso del periodo abierto: se pueden repetir consultas hasta ${lima(cierre)}`, 'Cap. 7.1 · Anexo 12 · IV.6', !completo && ahora < cierre)) {
      return cerrar({ estado: 429, codigo: 'frequency_exceeded', cabeceras: { 'Retry-After': String(Math.ceil((p.fin - ahora) / 1000)) } });
    }
  } else {
    ok('Acceso iniciado por el usuario: solo se sujeta a los límites de consumo', 'Cap. 7.1', true);
  }

  const cuerpo = datos(m, g, url, ruta, q, c, [...new Set(vigentes.flatMap((o) => o.identifier))]);
  if (unico) {
    // Una consulta se completa al servir su última página (sin enlace next), con los parámetros que haya elegido
    // la ERD (p. ej., el rango de fechas de los movimientos): el RS avisa al AS.
    if (cuerpo.links?.next) {
      ok('Acceso único: página intermedia; el RS avisará al AS al servir la última', 'Cap. 8.6', true);
    } else {
      const consulta = `${regla.action}|${regla.recurso ? coincidencia[regla.recurso] : '*'}`;
      const r = avisoConsumo(m, g.id, consulta);
      if (r) {
        ok(`Aviso interno RS → AS: consulta ${consulta.replace('|*', '').replace('|', ' de ')} completada (${r.hechas} de ${r.total})`, 'Cap. 8.6', true);
        if (r.completado) ok('Recorrido completado: el AS pasa el grant a Expired y la introspección deja de dar el token por activo; esta respuesta se entrega', 'Cap. 8.6', true);
      }
    }
  } else if (automatico && !cuerpo.links?.next) {
    // La consulta cuenta para el recorrido del acceso automático al servir su última página.
    const a = g.automatico.objetos[`${automatico.type}|${automatico.purpose.code}`];
    const consulta = `${regla.action}|${regla.recurso ? coincidencia[regla.recurso] : '*'}`;
    if (a.pendientes.includes(consulta) && !a.hechas.includes(consulta)) a.hechas.push(consulta);
    const hechas = a.pendientes.filter((x) => a.hechas.includes(x)).length;
    ok(`Acceso automático del periodo: ${hechas} de ${a.pendientes.length} consultas del recorrido${hechas === a.pendientes.length ? ' (completado: la siguiente solicitud automática del periodo recibirá 429)' : ''}`, 'Cap. 7.1 · Anexo 12 · IV.6', true);
  }
  return cerrar({ estado: 200, cuerpo });
}
