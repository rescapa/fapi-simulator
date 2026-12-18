// Cliente OAuth de la ERD (Finanzia, ficticia).
import { registro, comprobador } from './registro.js';
import { reloj } from './reloj.js';
import { firmarJWT, verificarJWT, decodificarJWT, pkce, firmarPeticion, verificarRespuesta } from './cripto.js';
import { uuid, aleatorio, b64url, formulario, inicioDelDia, sumarMeses } from './util.js';
import { CUENTAS, TARJETAS, ACR, AMR, DNI } from './catalogo.js';
import { ERD, DIRECTORIO, metadataAS, estadoGrant, epd, perfil } from './sfa.js';
import { entidad, nombreEntidad } from './entidades.js';
import { AS, partirDePropio as copiarPropio } from './banco.js';

export const FINALIDAD = 'Evaluar tu solicitud de préstamo personal con tus saldos, movimientos y líneas de tarjeta.';
const FINALIDAD_CUENTAS = 'Evaluar tu solicitud de préstamo personal con tus saldos y movimientos.';
const FINALIDAD_FINANZAS = 'Mostrarte cada día en Finanzia el saldo de tus cuentas para ayudarte a organizar tus gastos.';
export const SCOPE_ALTA = 'openid offline_access grant_management_query';

const nota = (titulo, texto) => registro.añadir({ tipo: 'nota', de: 'usuario', a: 'usuario', titulo, nota: texto });

// Toda petición de la ERD va firmada (RFC 9421, tag sfa-pe-request) con su clave de Firma JWS. extra: cabeceras
// que también cubre la firma (x-sfa-user-initiated en las APIs de datos).
async function cabeceras(ctx, metodo, url, cuerpo, firmar = true, autorizacion, extra = {}) {
  const base = { 'x-fapi-interaction-id': uuid(), ...extra };
  if (cuerpo) base['Content-Type'] = 'application/x-www-form-urlencoded';
  return firmar ? { ...base, ...(await firmarPeticion({ metodo, url, cuerpo, autorizacion, cabeceras: base }, ctx.m.k.erd)) } : base;
}

// La ERD verifica la firma de la respuesta (tag sfa-pe-response, ligada a su petición con ;req)
// con la clave del jwks_uri de la EPD antes de procesarla; si no verifica, la descarta.
async function recibir(ctx, metodo, url, r) {
  const v = await verificarRespuesta(r, { metodo, url }, ctx.m.directorio[epd(ctx.m).id].clave);
  const e = registro.todas().findLast((x) => x.tipo === 'http' && x.de === 'erd' && x.peticion?.url === url && x.respuesta?.cabeceras?.Signature === r.cabeceras?.Signature);
  if (e) {
    (e.comprobaciones ||= []).push({ texto: `La ERD verifica la firma HTTP de la respuesta (RFC 9421, tag sfa-pe-response) con el JWKS de la EPD${v.ok ? '' : `: ${v.motivo}`}`, ref: 'Cap. 4.2', ok: v.ok });
    if (!v.ok) e.error = true;
    registro.actualizar(e);
  }
  return v.ok ? r : { estado: 502, cuerpo: { error: 'invalid_signature', error_description: `Respuesta descartada: ${v.motivo}` } };
}

export function nuevoContexto(m) {
  return {
    m,
    dni: '45678912',
    seleccion: new Set(entidad(m.banco).preseleccion[perfil(m)]),
    tokens: null
  };
}

// ---------- Elección de la entidad ----------
// La usuaria elige su banco en Finanzia: a partir de aquí todo (Directorio, metadata, AS, RS,
// productos y datos) es el de esa entidad.
export async function elegirEntidad(ctx, clave) {
  const r = await AS.elegirEntidad(ctx.m, clave);
  if (r?.error) throw new Error(`No se pudo elegir la entidad: ${r.error}`);
  ctx.m.banco = clave;
  ctx.seleccion = new Set(entidad(clave).preseleccion[perfil(ctx.m)]);
}

// ---------- Descubrimiento (Cap. 2.4) ----------
export async function descubrir(ctx) {
  const EPD = epd(ctx.m);
  const p = ctx.m.directorio[epd(ctx.m).id];
  registro.añadir({
    tipo: 'http', de: 'erd', a: 'dir', titulo: 'Consulta al Directorio de participantes',
    peticion: { metodo: 'GET', url: `${DIRECTORIO}/participantes/${EPD.id}`, mtls: ctx.m.huellaErd },
    respuesta: { estado: 200, cuerpo: { organization_id: EPD.id, organization_name: nombreEntidad(EPD), roles: p.roles, status: p.estado === 'Habilitado' ? 'Enabled' : p.estado, issuer: p.issuer, metadata: p.metadata, jwks_uri: p.jwksUri } },
    comprobaciones: [{ texto: 'Participante habilitado con rol EPD', ref: 'Cap. 2.3.1', ok: p.estado === 'Habilitado' && p.roles.includes('EPD') }]
  });
  const habilitada = p.estado === 'Habilitado' && p.roles.includes('EPD');
  // Anexo 12 · I.9.1: la respuesta de los metadatos va firmada; la ERD la verifica con el JWKS registrado en el Directorio.
  const r = await recibir(ctx, 'GET', p.metadata, await AS.metadatos(ctx.m, { cabeceras: { 'x-fapi-interaction-id': uuid() } }));
  const meta = r.estado === 200 ? r.cuerpo : {};
  const alias = meta.mtls_endpoint_aliases || {};
  const comprobaciones = [
    { texto: 'issuer de la metadata = issuer registrado en el Directorio', ref: 'Cap. 2.4', ok: meta.issuer === p.issuer },
    { texto: 'mtls_endpoint_aliases con PAR, token y grants: Finanzia usará esos endpoints', ref: 'Cap. 2.4 · RFC 8705 §5', ok: ['pushed_authorization_request_endpoint', 'token_endpoint', 'grant_management_endpoint'].every((k) => alias[k]) },
    { texto: `acr_values_supported incluye ${ACR} y claims_supported incluye acr y amr`, ref: 'Cap. 2.4 · Anexo 1 · 6', ok: !!meta.acr_values_supported?.includes(ACR) && ['acr', 'amr'].every((x) => meta.claims_supported?.includes(x)) },
    { texto: `authorization_details_types_supported: ${(meta.authorization_details_types_supported || []).join(', ')}`, ref: 'Cap. 7 · RFC 9396 §10', ok: !!meta.authorization_details_types_supported?.length }
  ];
  const e = registro.todas().findLast((x) => x.titulo === 'Metadata del AS (RFC 8414)');
  if (e) {
    (e.comprobaciones ||= []).push(...comprobaciones);
    if (!comprobaciones.every((x) => x.ok)) e.error = true;
    registro.actualizar(e);
  }
  if (r.estado !== 200) return false;
  // Una contraparte no habilitada o con metadata incoherente no se usa (Cap. 2.3).
  if (!habilitada || !comprobaciones.every((x) => x.ok)) return false;
  ctx.metadata = meta;
  return true;
}

// Cap. 2.4: los endpoints del AS se toman de su metadata (mtls_endpoint_aliases para los que van por mTLS).
function endpoint(ctx, nombre) {
  const meta = ctx.metadata?.issuer === epd(ctx.m).issuer ? ctx.metadata : metadataAS(ctx.m);
  return nombre === 'authorization_endpoint' ? meta.authorization_endpoint : meta.mtls_endpoint_aliases[nombre];
}

// ---------- RAR ----------
// Finanzia solo pide los types que el AS publica en su metadata (Financiera Inti no emite tarjetas).
export function adAlta(ctx) {
  const tipos = ctx.metadata?.authorization_details_types_supported || epd(ctx.m).tipos;
  const desde = inicioDelDia(reloj.ahora());
  const hasta = sumarMeses(desde, ctx.m.escenario === 'vigencia-excesiva' ? 18 : 6);
  // La finalidad literal describe solo lo que se pide (sin tarjetas si la entidad no las emite).
  const detalle = tipos.includes(TARJETAS) ? FINALIDAD : FINALIDAD_CUENTAS;
  const base = { purpose: { code: 'BAN-01', detail: detalle }, recurringIndicator: true, frequency: 'FREQ=WEEKLY;INTERVAL=1', validFrom: desde, validTo: hasta };
  const ad = [
    { type: CUENTAS, ...base, actions: ['ReadAccountList', 'ReadAccountBalances', 'ReadAccountTransactions'] },
    { type: TARJETAS, ...base, actions: ['ReadCreditCardList', 'ReadCreditCardLimits'] }
  ].filter((o) => tipos.includes(o.type));
  // «Alta con dos finalidades» (Cap. 7.1): un segundo objeto con su propia finalidad, vigencia y frecuencia.
  if (ctx.m.opciones.finalidades === 2) {
    ad.push({
      type: CUENTAS, purpose: { code: 'BAN-07', detail: FINALIDAD_FINANZAS }, recurringIndicator: true, frequency: 'FREQ=DAILY;INTERVAL=1',
      validFrom: desde, validTo: sumarMeses(desde, ctx.m.escenario === 'vigencia-objeto' ? 130 : 24), actions: ['ReadAccountList', 'ReadAccountBalances']
    });
  }
  return ad;
}

// ---------- PAR (Cap. 5) ----------
export async function solicitar(ctx, { accion, grantId, ad, scope }) {
  const ahora = reloj.segundos();
  const { verificador, reto } = await pkce();
  ctx.verificador = verificador;
  ctx.state = b64url(aleatorio(9));
  const r = {
    iss: ERD.clientId, aud: epd(ctx.m).issuer, iat: ahora, nbf: ahora, exp: ahora + 300, jti: uuid(),
    client_id: ERD.clientId, response_type: 'code', response_mode: 'jwt', redirect_uri: ERD.redirectUri,
    scope, code_challenge: reto, code_challenge_method: 'S256', state: ctx.state,
    ...(accion ? { grant_management_action: accion } : {}),
    ...(grantId ? { grant_id: grantId } : {}),
    sfa_user: { documentType: DNI, documentNumber: ctx.dni },
    ...(ad ? { authorization_details: ad } : {})
  };
  const request = await firmarJWT({ typ: 'oauth-authz-req+jwt' }, r, ctx.m.k.erd);
  const cuerpo = { client_id: ERD.clientId, request };
  const url = endpoint(ctx, 'pushed_authorization_request_endpoint');
  const res = await recibir(ctx, 'POST', url, await AS.par(ctx.m, { mtls: ctx.m.huellaErd, cuerpo, cabeceras: await cabeceras(ctx, 'POST', url, formulario(cuerpo)) }));
  ctx.requestUri = res.estado === 201 ? res.cuerpo.request_uri : null;
  return res;
}

export function redirigir(ctx) {
  const url = `${endpoint(ctx, 'authorization_endpoint')}?client_id=${ERD.clientId}&request_uri=${encodeURIComponent(ctx.requestUri)}`;
  registro.añadir({
    tipo: 'http', de: 'erd', a: 'usuario', titulo: `Redirección del navegador a ${epd(ctx.m).nombre}`,
    respuesta: { estado: 303, cabeceras: { Location: url }, cuerpo: '' },
    comprobaciones: [
      { texto: 'La URL solo lleva client_id y request_uri', ref: 'Cap. 5.3', ok: true },
      { texto: 'Ni alcance, ni authorization_details, ni redirect_uri, ni DNI pasan por el navegador', ref: 'Cap. 5.3', ok: true }
    ]
  });
  ctx.urlAutorizacion = url;
  return url;
}

export async function abrirBanco(ctx) {
  const m = ctx.m;
  if (m.escenario === 'uri-caducado') {
    reloj.avanzar(91);
    nota('Pasan 91 s antes de abrir el enlace (reloj simulado)', 'El request_uri vive 90 s desde la respuesta PAR.');
  }
  const r = await AS.autorizar(m, { clientId: ERD.clientId, requestUri: ctx.requestUri });
  if (r.fallo) return r;
  ctx.sesionId = r.sesion.id;
  if (m.escenario === 'uri-reutilizado') {
    nota('El mismo enlace se abre otra vez (por ejemplo, desde el historial)', 'Un request_uri ya consumido no puede reutilizarse.');
    return { ...(await AS.autorizar(m, { clientId: ERD.clientId, requestUri: ctx.requestUri })), reutilizado: true };
  }
  return r;
}

export async function entrarEnBanco(ctx, documento, metodo = 'web') {
  return AS.autenticar(ctx.m, ctx.sesionId, { documento, metodo });
}

export async function aprobar(ctx, aprobado = true) {
  return AS.decidir(ctx.m, ctx.sesionId, { aprobar: aprobado, identificadores: [...ctx.seleccion] });
}

// ---------- JARM (Cap. 4.2) ----------
export async function recibirJARM(ctx, jarm) {
  const { lista, ok } = comprobador();
  const v = await verificarJWT(jarm, ctx.m.directorio[epd(ctx.m).id].clave);
  const c = v.contenido || {};
  ok('Firma del JARM con la clave del jwks_uri del AS', 'Cap. 4.2', v.ok);
  ok('iss = issuer del AS registrado en el Directorio (anti mix-up)', 'RFC 9207 · Cap. 3.3', c.iss === epd(ctx.m).issuer);
  ok('aud = client_id de la ERD', 'Cap. 4.2', c.aud === ERD.clientId);
  ok('exp vigente', 'Cap. 4.2', c.exp > reloj.segundos());
  ok('state coincide con el enviado (integridad de sesión)', 'Cap. 3.2', c.state === ctx.state);
  const pendiente = c.error === 'sfa_authorization_pending';
  if (pendiente) ok('sfa_authorization_pending con sfa_pre_grant_id: faltan firmas; Finanzia consultará GET /pre-grants', 'Anexo 12 · III.4 · III.5', !!c.sfa_pre_grant_id && !c.code);
  const valido = lista.every((x) => x.ok);
  registro.añadir({
    tipo: 'interno', de: 'erd', a: 'erd', titulo: 'La ERD valida la respuesta JARM',
    jwts: [{ etiqueta: 'Respuesta JARM', token: jarm, verificado: v.ok }],
    detalle: c.error ? { error: c.error, error_description: c.error_description, ...(pendiente ? { sfa_pre_grant_id: c.sfa_pre_grant_id } : {}) } : { code: c.code },
    comprobaciones: lista, error: !valido || (!!c.error && !pendiente)
  });
  if (!valido) return { error: 'jarm_invalido' };
  if (pendiente) { ctx.preGrantId = c.sfa_pre_grant_id; return { pendiente: true, preGrantId: c.sfa_pre_grant_id }; }
  return c.error ? { error: c.error, descripcion: c.error_description } : { code: c.code };
}

// ---------- Actuación conjunta: GET /pre-grants/{pre_grant_id} (Anexo 12 · II.9) ----------
// Sobre mTLS y con firma HTTP, sin access token: todavía no hay grant.
export async function consultarPreGrant(ctx, preGrantId = ctx.preGrantId) {
  const url = `${endpoint(ctx, 'sfa_pre_grant_endpoint')}/${preGrantId}?client_id=${encodeURIComponent(ERD.clientId)}`;
  const r = await recibir(ctx, 'GET', url, await AS.consultarPreGrant(ctx.m, { mtls: ctx.m.huellaErd, clientId: ERD.clientId, preGrantId, cabeceras: await cabeceras(ctx, 'GET', url, '') }));
  if (r.estado === 200) ctx.preGrant = r.cuerpo;
  return r;
}

// ---------- Token (Cap. 8.4) ----------
async function validarIdToken(ctx, idToken) {
  const { lista, ok } = comprobador();
  const v = await verificarJWT(idToken, ctx.m.directorio[epd(ctx.m).id].clave);
  const c = v.contenido || {};
  ok('Firma del ID Token con la clave del AS', 'Cap. 4.2', v.ok);
  ok('iss y aud correctos', 'Cap. 4.2 · OIDC Core §3.1.3.7', c.iss === epd(ctx.m).issuer && c.aud === ERD.clientId);
  ok('ID Token no caducado (exp)', 'Cap. 4.2 · OIDC Core §3.1.3.7', Number.isInteger(c.exp) && c.exp > reloj.segundos());
  ok('Sin nonce: Finanzia no lo envió en la solicitud', 'Cap. 4.2', !('nonce' in c));
  ok(`acr = ${ACR}`, 'Cap. 4.2 · Anexo 1 · 6.1', c.acr === ACR);
  ok(`amr presente e incluye mfa: ${(c.amr || []).map((x) => AMR[x] || x).join(', ')}`, 'Cap. 4.2 · Anexo 1 · 6.2', Array.isArray(c.amr) && c.amr.includes('mfa'));
  const valido = lista.every((x) => x.ok);
  registro.añadir({
    tipo: 'interno', de: 'erd', a: 'erd', titulo: 'La ERD valida el ID Token (acr y amr)', jwts: [{ etiqueta: 'ID Token', token: idToken, verificado: v.ok }], comprobaciones: lista, error: !valido,
    ...(valido ? {} : { nota: 'Con un ID Token no válido, Finanzia no considera autenticada a la usuaria ni usa los tokens recibidos (Cap. 4.2).' })
  });
  return valido;
}

export async function canjear(ctx, code, destino = 'tokens') {
  const m = ctx.m;
  if (m.escenario === 'codigo-caducado') {
    reloj.avanzar(61);
    nota('Pasan 61 s antes del canje (reloj simulado)', 'El código de autorización vive 60 s.');
  }
  const verificador = m.escenario === 'pkce-erroneo' ? `${ctx.verificador.slice(0, -6)}XXXXXX` : ctx.verificador;
  const cuerpo = { grant_type: 'authorization_code', code, redirect_uri: ERD.redirectUri, code_verifier: verificador, client_id: ERD.clientId };
  const url = endpoint(ctx, 'token_endpoint');
  const r = await recibir(ctx, 'POST', url, await AS.token(m, { mtls: m.huellaErd, cuerpo, cabeceras: await cabeceras(ctx, 'POST', url, formulario(cuerpo)) }));
  if (r.estado !== 200) return r;
  // El ID Token se valida antes de usar nada de la respuesta (Cap. 4.2).
  if (!(await validarIdToken(ctx, r.cuerpo.id_token))) return { estado: 400, cuerpo: { error: 'invalid_id_token', error_description: 'ID Token no válido: tokens descartados' } };
  if (destino === 'tokens' && ctx.tokens?.refresh && r.cuerpo.refresh_token) ctx.refreshAnterior = ctx.tokens.refresh;
  ctx[destino] = {
    access: r.cuerpo.access_token, id: r.cuerpo.id_token,
    refresh: r.cuerpo.refresh_token, grantId: r.cuerpo.grant_id || ctx.tokens?.grantId
  };
  // La respuesta del token trae el alcance vigente del grant (Cap. 8.4): la ficha de la ERD se actualiza con él.
  if (destino === 'tokens' && r.cuerpo.authorization_details) ctx.consulta = { grant_id: r.cuerpo.grant_id, authorization_details: r.cuerpo.authorization_details };
  return r;
}

export async function renovar(ctx, refresh = ctx.tokens?.refresh) {
  const cuerpo = { grant_type: 'refresh_token', refresh_token: refresh, client_id: ERD.clientId };
  const url = endpoint(ctx, 'token_endpoint');
  const r = await recibir(ctx, 'POST', url, await AS.token(ctx.m, { mtls: ctx.m.huellaErd, cuerpo, cabeceras: await cabeceras(ctx, 'POST', url, formulario(cuerpo)) }));
  // El access token nuevo sustituye al anterior (Cap. 8.6), salvo en la demostración con un refresh antiguo.
  if (r.estado === 200 && refresh === ctx.tokens?.refresh) ctx.tokens.access = r.cuerpo.access_token;
  return r;
}

export function accessVigente(ctx, t = ctx.tokens?.access) {
  try { return !!t && decodificarJWT(t).contenido.exp * 1000 > reloj.ahora(); } catch { return false; }
}

// Antes de llamar al AS o al RS, la ERD renueva el access token si caducó (600 s).
export async function asegurarAccess(ctx) {
  if (accessVigente(ctx) || !ctx.tokens?.refresh) return null;
  nota('El access token de Finanzia ha caducado (600 s)', 'Finanzia lo renueva con el refresh token, sin intervención de la usuaria (Cap. 8.6). El refresh token no rota.');
  return renovar(ctx);
}

// ---------- APIs (Cap. 6.2 y 7.1.1) ----------
// iniciado: x-sfa-user-initiated. En el simulador, Finanzia consulta las APIs porque la usuaria lo pide.
export async function api(ctx, ruta, tokenTexto = ctx.tokens?.access, { iniciado = true } = {}) {
  const m = ctx.m;
  const url = `${epd(ctx.m).api}${ruta}`;
  const mtls = m.escenario === 'cert-distinto' ? m.huellaOtro : m.huellaErd;
  // En el inspector el token se abrevia; la firma cubre la cabecera Authorization completa.
  const cab = {
    Authorization: 'Bearer eyJ…', Accept: 'application/json',
    ...(await cabeceras(ctx, 'GET', url, '', m.escenario !== 'sin-firma-http', tokenTexto && `Bearer ${tokenTexto}`, { 'x-sfa-user-initiated': String(iniciado) }))
  };
  return recibir(ctx, 'GET', url, await AS.llamarRS(m, { mtls, tokenTexto, ruta, cabeceras: cab }));
}

export async function cargarDatos(ctx) {
  const datos = { cuentas: [], tarjetas: [] };
  const lista = await api(ctx, '/accounts/v1/accounts');
  if (lista.estado !== 200) return { error: lista };
  for (const c of lista.cuerpo.data.accounts) {
    const s = await api(ctx, `/accounts/v1/accounts/${c.accountId}/balances`);
    if (s.estado !== 200) return { error: s };
    datos.cuentas.push({ id: c.accountId, saldo: Number(s.cuerpo.data.availableAmount.amount) });
  }
  // Solo se llama a las APIs de lo consentido: la respuesta del token trae el alcance del grant.
  const consentidos = (ctx.consulta?.authorization_details || []).map((o) => o.type);
  const tarjetas = consentidos.includes(TARJETAS) ? await api(ctx, '/credit-card-accounts/v1/accounts') : null;
  if (tarjetas?.estado === 200) {
    for (const t of tarjetas.cuerpo.data) {
      const l = await api(ctx, `/credit-card-accounts/v1/accounts/${t.creditCardAccountId}/limits`);
      if (l.estado === 200) datos.tarjetas.push({ id: t.creditCardAccountId, disponible: Number(l.cuerpo.data.available.amount), linea: Number(l.cuerpo.data.approved.amount) });
    }
  }
  ctx.datos = datos;
  return { datos };
}

// ---------- Grant Management ----------
export function iniciarSesionERD(ctx) {
  registro.añadir({
    tipo: 'usuario', de: 'usuario', a: 'erd', titulo: 'Inicio de sesión en la app de Finanzia',
    detalle: { username: 'lucia.ramos@correo.pe (ficticio)', method: 'face' },
    comprobaciones: [
      { texto: 'Acceso propio de la ERD: no forma parte del perfil FAPI ni se comunica a ninguna entidad', ref: 'Cap. 1.1', ok: true },
      { texto: 'Para consultar el grant no hace falta que la usuaria se autentique ante la entidad', ref: 'Cap. 8.5', ok: true }
    ]
  });
}
// Consulta de un grant concreto: por defecto, el del token; en «Consultar en Finanzia», el elegido en la lista.
export async function consultar(ctx, grantId = ctx.grantVisto || ctx.tokens.grantId) {
  ctx.consultaFallida = null;
  const renovacion = await asegurarAccess(ctx);
  if (renovacion && renovacion.estado !== 200) {
    // Cap. 8.5: un grant fuera de Authorised rechaza la renovación con un error explícito.
    ctx.consultaFallida = renovacion;
    return renovacion;
  }
  ctx.renovado = !!renovacion || ctx.renovado;
  const url = `${endpoint(ctx, 'grant_management_endpoint')}/${grantId}`;
  const cab = await cabeceras(ctx, 'GET', url, '', true, `Bearer ${ctx.tokens.access}`);
  const r = await recibir(ctx, 'GET', url, await AS.consultarGrant(ctx.m, { mtls: ctx.m.huellaErd, tokenTexto: ctx.tokens.access, grantId, cabeceras: cab }));
  if (r.estado === 200) ctx.consulta = r.cuerpo;
  else ctx.consultaFallida = r;
  return r;
}

// ---------- Listado e historial (Cap. 8.5, extensión del SFA) ----------
// Con el access token de cualquiera de sus grants autorizados, Finanzia pide a la EPD los grants que
// la usuaria le ha dado a ella; la EPD no le devuelve los de otras ERD.
const conConsulta = (base, q) => {
  const t = new URLSearchParams(Object.entries(q).filter(([, v]) => v !== undefined)).toString();
  return t ? `${base}?${t}` : base;
};

export async function listar(ctx, consulta = { page: 1, 'page-size': 25 }) {
  ctx.listado = null;
  const renovacion = await asegurarAccess(ctx);
  if (renovacion && renovacion.estado !== 200) return renovacion;
  ctx.renovado = !!renovacion || ctx.renovado;
  const url = conConsulta(endpoint(ctx, 'grant_management_endpoint'), consulta);
  const cab = await cabeceras(ctx, 'GET', url, '', true, `Bearer ${ctx.tokens.access}`);
  const r = await recibir(ctx, 'GET', url, await AS.listarGrants(ctx.m, { mtls: ctx.m.huellaErd, tokenTexto: ctx.tokens.access, consulta, cabeceras: cab }));
  if (r.estado === 200) ctx.listado = r.cuerpo;
  return r;
}

export async function historial(ctx, grantId = ctx.grantVisto, consulta = { page: 1, 'page-size': 25 }) {
  ctx.historial = null;
  const renovacion = await asegurarAccess(ctx);
  if (renovacion && renovacion.estado !== 200) return renovacion;
  const url = conConsulta(`${endpoint(ctx, 'grant_management_endpoint')}/${grantId}/history`, consulta);
  const cab = await cabeceras(ctx, 'GET', url, '', true, `Bearer ${ctx.tokens.access}`);
  const r = await recibir(ctx, 'GET', url, await AS.historialGrant(ctx.m, { mtls: ctx.m.huellaErd, tokenTexto: ctx.tokens.access, grantId, consulta, cabeceras: cab }));
  if (r.estado === 200) ctx.historial = r.cuerpo;
  return r;
}

export async function revocar(ctx) {
  const url = `${endpoint(ctx, 'grant_management_endpoint')}/${ctx.tokens.grantId}`;
  const cab = await cabeceras(ctx, 'DELETE', url, '', true, `Bearer ${ctx.revocacion.access}`);
  return recibir(ctx, 'DELETE', url, await AS.revocarGrant(ctx.m, { mtls: ctx.m.huellaErd, tokenTexto: ctx.revocacion.access, grantId: ctx.tokens.grantId, cabeceras: cab }));
}

// ---------- Precondición: alta silenciosa con los mismos controles ----------
// El alta se ejecuta en el pasado: así el grant, sus tokens y sus plazos tienen la antigüedad real
// de un consentimiento previo y no parecen recién creados.
export const ANTIGUEDAD_DIAS = 40;

export async function sembrar(ctx) {
  const m = ctx.m;
  const escenario = m.escenario;
  m.escenario = 'normal';
  registro.silenciar(true);
  reloj.avanzar(-ANTIGUEDAD_DIAS * 86400);
  try {
    await descubrir(ctx);
    ctx.ad = adAlta(ctx);
    await solicitar(ctx, { accion: 'create', ad: ctx.ad, scope: SCOPE_ALTA });
    await abrirBanco(ctx);
    await entrarEnBanco(ctx, ctx.dni);
    const { jarm } = await aprobar(ctx);
    const { code } = await recibirJARM(ctx, jarm);
    await canjear(ctx, code);
  } finally {
    reloj.avanzar(ANTIGUEDAD_DIAS * 86400);
    registro.silenciar(false);
    m.escenario = escenario;
  }
  // Los plazos de aquella solicitud (request_uri, 20 min, código) ya no pertenecen a esta sección.
  await AS.olvidarUltimo(m);
  ctx.consulta = null;
  const g = m.as.grants.get(ctx.tokens.grantId);
  registro.añadir({
    tipo: 'nota', de: 'erd', a: 'as', titulo: `Precondición: consentimiento autorizado hace ${ANTIGUEDAD_DIAS} días (alta)`,
    detalle: {
      grant_id: g.id, status: estadoGrant(g), created_at: new Date(g.creado).toISOString(), validTo: g.validTo,
      access_token: 'caducado (600 s)', refresh_token: 'vigente hasta validTo', authorization_details: g.ad
    },
    nota: `Para centrarse en este flujo, el alta se ejecutó de forma silenciosa, con los mismos controles reales, hace ${ANTIGUEDAD_DIAS} días. Su access token caducó hace tiempo; Finanzia conserva el refresh token.`
  });
}

// ---------- Precondición alternativa: uno de los consentimientos que la usuaria creó ----------
export async function partirDePropio(ctx) {
  const p = ctx.propio;
  await copiarPropio(ctx.m, p);
  await AS.olvidarUltimo(ctx.m);
  ctx.tokens = structuredClone(p.tokens);
  ctx.seleccion = new Set(p.seleccion);
  ctx.consulta = null;
  const g = ctx.m.as.grants.get(ctx.tokens.grantId);
  registro.añadir({
    tipo: 'nota', de: 'erd', a: 'as', titulo: `Consentimiento elegido: ${epd(ctx.m).nombre}${perfil(ctx.m) === 'empresa' ? ' · Comercial Lima SAC' : ''}`,
    detalle: {
      grant_id: g.id, status: estadoGrant(g), created_at: new Date(g.creado).toISOString(), validTo: g.validTo,
      access_token: accessVigente(ctx) ? 'vigente' : 'caducado (600 s)', authorization_details: g.ad
    },
    nota: 'Es uno de los consentimientos que creaste en el simulador, con los cambios que le hayas hecho después, y no uno de ejemplo.'
  });
}
