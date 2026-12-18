// Consola de APIs: colección al estilo de Postman que invoca el AS, el RS y el Directorio del
// simulador como lo haría Finanzia (ERD), y especificaciones OpenAPI como en editor.swagger.io.
// Las peticiones son reales dentro del simulador: request object firmado (JAR), firma HTTP
// (RFC 9421) con la clave de Finanzia, mTLS simulado con la huella del certificado y respuestas
// firmadas que la consola verifica.
import { icono } from '../../assets/mbc-iconos.js';
import { conectar, nube, modoPreferido, preferirModo } from '../../core/nube.js';
import { AS, nuevoMundo } from '../../core/banco.js';
import * as S from '../../core/sfa.js';
import { registro } from '../../core/registro.js';
import { firmarJWT, firmarPeticion, verificarRespuesta, decodificarJWT, verificarJWT, pkce, exportarPublica } from '../../core/cripto.js';
import { uuid, b64url, aleatorio, formulario, escapar } from '../../core/util.js';
import { ENTIDADES, productosDe } from '../../core/entidades.js';
import { TYPES, etiquetaAction } from '../../core/catalogo.js';
import { ENDPOINTS, CARPETAS, entorno, resolver, requestObjectAlta, ENTIDADES_CONSOLA } from './catalogo.js';
import { APIS, especificacion } from './openapi.js';
import { coleccion, entornoPostman } from './postman.js';

const $ = (s) => document.querySelector(s);
const st = {
  vista: 'coleccion', entidad: 'andino', m: null, vars: {}, sel: 'as-par', tab: 'cuerpo', tabResp: 'cuerpo',
  edicion: {}, resp: null, ocupado: false, api: 'as', filtro: '', abiertas: new Set(CARPETAS)
};

const ep = (id = st.sel) => ENDPOINTS.find((e) => e.id === id);
const variables = () => ({ ...entorno(st.entidad), ...st.vars });
const met = (m) => `<span class="c-met c-${m.toLowerCase()}">${m}</span>`;
const json = (v) => resaltarJSON(v);

// ---------- Resaltado de sintaxis (colores --code-* de la guía) ----------
function resaltarJSON(v) {
  const t = typeof v === 'string' ? v : JSON.stringify(v, null, 2);
  if (typeof v === 'string' && !/^\s*[[{]/.test(v)) return escapar(t);
  return escapar(t).replace(/(&quot;(?:[^&]|&(?!quot;))*?&quot;)(\s*:)?|\b(true|false|null)\b|-?\b\d+(?:\.\d+)?(?:[eE][+-]?\d+)?\b/g,
    (m, cadena, dosPuntos, literal) => (cadena
      ? (dosPuntos ? `<span class="j-k">${cadena}</span>${dosPuntos}` : `<span class="j-s">${cadena}</span>`)
      : `<span class="${literal ? 'j-b' : 'j-n'}">${m}</span>`));
}

function valorYAML(resto) {
  const v = resto.trim();
  const sp = resto.slice(0, resto.length - resto.trimStart().length);
  if (!v) return escapar(resto);
  if (/^"/.test(v)) return `${sp}<span class="y-s">${escapar(v)}</span>`;
  if (/^(-?\d+(\.\d+)?|true|false|null)$/.test(v)) return `${sp}<span class="y-v">${escapar(v)}</span>`;
  if (['|', '[]', '{}'].includes(v)) return `${sp}<span class="y-p">${escapar(v)}</span>`;
  return `${sp}${escapar(v)}`;
}

// Como en editor.swagger.io: claves, cadenas, números y bloques de texto con su color; las líneas largas se ajustan.
function resaltarYAML(yaml) {
  let bloque = -1;
  return yaml.replace(/\n$/, '').split('\n').map((l, i) => {
    const sangria = l.length - l.trimStart().length;
    let html;
    if (bloque >= 0 && (l.trim() === '' || sangria > bloque)) html = `<span class="y-s">${escapar(l)}</span>`;
    else {
      bloque = -1;
      const m = /^(\s*)(- )?("[^"]*"|[^\s:#"][^:]*?):(?=\s|$)(.*)$/.exec(l);
      if (m) {
        const [, sp, guion = '', k, resto] = m;
        if (resto.trim() === '|') bloque = sangria + guion.length;
        html = `${sp}${guion ? '<span class="y-p">- </span>' : ''}<span class="y-k">${escapar(k)}</span>:${valorYAML(resto)}`;
      } else {
        const g = /^(\s*)- (.*)$/.exec(l);
        html = g ? `${g[1]}<span class="y-p">- </span>${valorYAML(g[2])}` : escapar(l);
      }
    }
    return `<span class="y-l"><span class="y-n">${i + 1}</span><span class="y-c">${html}</span></span>`;
  }).join('');
}

// Edición de cada petición (URL, cuerpo, autorización, firma y certificado), con sus valores por defecto.
function edicion(e = ep()) {
  if (!st.edicion[e.id]) {
    st.edicion[e.id] = {
      url: e.url,
      cuerpo: e.cuerpo === 'request' ? JSON.stringify(requestObjectAlta(), null, 2) : e.cuerpo ? JSON.stringify(e.cuerpo, null, 2) : '',
      autorizacion: e.bearer ? 'Bearer {{access_token}}' : '',
      firmar: !!e.firma, certificado: 'ligado'
    };
  }
  return st.edicion[e.id];
}

// ---------- Ejecución ----------
const faltan = (t) => [...new Set([...String(t).matchAll(/\{\{(\w+)\}\}/g)].map((x) => x[1]))];

async function enviar() {
  const e = ep();
  const ed = edicion(e);
  const v = variables();
  const url = resolver(ed.url, v);
  const autorizacion = ed.autorizacion ? resolver(ed.autorizacion, v) : '';
  const pendientes = [...faltan(url), ...faltan(autorizacion)];
  let cuerpoForm = null;
  if (e.cuerpo && e.cuerpo !== 'request') {
    try { cuerpoForm = JSON.parse(resolver(ed.cuerpo, v)); } catch { return mostrarError('El cuerpo no es un JSON válido.'); }
    pendientes.push(...faltan(JSON.stringify(cuerpoForm)));
  }
  if (pendientes.length) return mostrarError(`Faltan variables: ${[...new Set(pendientes)].map((x) => `{{${x}}}`).join(', ')}. Ejecuta antes la petición que las obtiene.`);

  st.ocupado = true;
  pintar();
  const antes = registro.todas().length;
  const inicio = performance.now();
  const m = st.m;
  const mtls = ed.certificado === 'otro' ? m.huellaOtro : m.huellaErd;
  // La firma cubre x-fapi-interaction-id y, en las APIs de datos, x-sfa-user-initiated (Anexo 12 · I.9 y IV.5).
  const cab = async (cuerpo = '', extra = {}) => {
    const base = { 'x-fapi-interaction-id': uuid(), ...extra };
    return {
      ...base,
      ...(autorizacion ? { Authorization: autorizacion } : {}),
      ...(cuerpo ? { 'Content-Type': 'application/x-www-form-urlencoded' } : {}),
      ...(ed.firmar ? await firmarPeticion({ metodo: e.metodo, url, cuerpo, autorizacion, cabeceras: base }, m.k.erd) : {})
    };
  };
  const token = autorizacion.replace(/^Bearer\s+/i, '');
  const u = new URL(url);
  const consulta = Object.fromEntries(u.searchParams);
  const grantId = (/\/grants\/([^/?]+)/.exec(u.pathname) || [])[1];
  let r;
  let peticion = { metodo: e.metodo, url };
  let extra = {};
  try {
    switch (e.op) {
      case 'directorio': {
        const epd = S.epd(m);
        const p = m.directorio[epd.id];
        r = u.pathname.endsWith(`/${epd.id}`)
          ? { estado: 200, cuerpo: { organization_id: epd.id, organization_name: `${epd.nombre} (${epd.ficticio})`, roles: p.roles, status: p.estado === 'Habilitado' ? 'Enabled' : p.estado, issuer: p.issuer, metadata: p.metadata, jwks_uri: p.jwksUri } }
          : { estado: 404, cuerpo: '' };
        break;
      }
      case 'metadata': { const cabeceras = { 'x-fapi-interaction-id': uuid() }; peticion = { ...peticion, cabeceras }; r = await AS.metadatos(m, { cabeceras }); break; }
      case 'jwks': r = { estado: 200, cuerpo: { keys: [await exportarPublica(m.directorio[S.epd(m).id].clave)] } }; break;
      case 'par': {
        let propio;
        try { propio = JSON.parse(ed.cuerpo); } catch { st.ocupado = false; return mostrarError('El request object no es un JSON válido.'); }
        const { verificador, reto } = await pkce();
        const ahora = Math.floor(Date.now() / 1000);
        const ro = {
          iss: S.ERD.clientId, aud: S.epd(m).issuer, iat: ahora, nbf: ahora, exp: ahora + 300, jti: uuid(), client_id: S.ERD.clientId,
          code_challenge: reto, code_challenge_method: 'S256', state: b64url(aleatorio(9)), ...propio
        };
        const request = await firmarJWT({ typ: 'oauth-authz-req+jwt' }, ro, m.k.erd);
        const cuerpo = { client_id: S.ERD.clientId, request };
        const form = formulario(cuerpo);
        const cabeceras = await cab(form);
        peticion = { ...peticion, cabeceras, cuerpo: form };
        extra = { jwt: { etiqueta: 'Request object (firmado por la consola)', contenido: ro } };
        r = await AS.par(m, { mtls, cuerpo, cabeceras });
        if (r.estado === 201) st.vars.code_verifier = verificador;
        break;
      }
      case 'authorize': r = await autorizar(u); peticion = { metodo: 'GET', url }; break;
      case 'token': {
        const form = formulario(cuerpoForm);
        const cabeceras = await cab(form);
        peticion = { ...peticion, cabeceras, cuerpo: form };
        r = await AS.token(m, { mtls, cuerpo: cuerpoForm, cabeceras });
        break;
      }
      case 'listarGrants': { const cabeceras = await cab(); peticion = { ...peticion, cabeceras }; r = await AS.listarGrants(m, { mtls, tokenTexto: token, consulta, cabeceras }); break; }
      case 'consultarGrant': { const cabeceras = await cab(); peticion = { ...peticion, cabeceras }; r = await AS.consultarGrant(m, { mtls, tokenTexto: token, grantId, cabeceras }); break; }
      case 'historialGrant': { const cabeceras = await cab(); peticion = { ...peticion, cabeceras }; r = await AS.historialGrant(m, { mtls, tokenTexto: token, grantId, consulta, cabeceras }); break; }
      case 'revocarGrant': { const cabeceras = await cab(); peticion = { ...peticion, cabeceras }; r = await AS.revocarGrant(m, { mtls, tokenTexto: token, grantId, cabeceras }); break; }
      case 'llamarRS': {
        const cabeceras = { Accept: 'application/json', ...(await cab('', { 'x-sfa-user-initiated': ed.iniciado || 'true' })) };
        peticion = { ...peticion, cabeceras };
        r = await AS.llamarRS(m, { mtls, tokenTexto: token, ruta: `${u.pathname}${u.search}`, cabeceras });
        break;
      }
      default: r = { estado: 404, cuerpo: '' };
    }
  } catch (err) {
    console.error(err);
    r = { estado: 0, cuerpo: { error: 'error_de_la_consola', error_description: err.message } };
  }
  const ms = Math.round(performance.now() - inicio);
  // La firma de la respuesta solo existe en los endpoints mTLS del AS y del RS.
  const verificacion = r?.cabeceras?.Signature
    ? await verificarRespuesta(r, { metodo: e.metodo, url }, m.directorio[S.epd(m).id].clave)
    : null;
  const comprobaciones = registro.todas().slice(antes).filter((x) => x.comprobaciones?.length).map((x) => ({ titulo: x.titulo, lista: x.comprobaciones }));
  capturar(e, r);
  st.resp = { ...r, peticion, ms, verificacion, comprobaciones, ...extra };
  st.tabResp = 'cuerpo';
  st.ocupado = false;
  pintar();
}

function mostrarError(texto) {
  st.ocupado = false;
  st.resp = { aviso: texto };
  pintar();
}

// Variables que salen de las respuestas.
function capturar(e, r) {
  if (!r) return;
  const c = r.cuerpo || {};
  if (e.op === 'par' && r.estado === 201) st.vars.request_uri = c.request_uri;
  if (e.op === 'authorize' && r.code) st.vars.code = r.code;
  if (e.op === 'token' && r.estado === 200) {
    st.vars.access_token = c.access_token;
    if (c.refresh_token) st.vars.refresh_token = c.refresh_token;
    if (c.grant_id) st.vars.grant_id = c.grant_id;
  }
  if (e.op === 'listarGrants' && r.estado === 200 && !st.vars.grant_id && c.data?.[0]) st.vars.grant_id = c.data[0].grant_id;
  if (e.id === 'rs-ReadAccountList' && r.estado === 200 && c.data?.accounts?.[0]) st.vars.accountId = c.data.accounts[0].accountId;
  if (e.id === 'rs-ReadCreditCardList' && r.estado === 200 && c.data?.[0]) st.vars.creditCardAccountId = c.data[0].creditCardAccountId;
}

// ---------- Autorización: la pantalla del banco en una ventana ----------
async function autorizar(u) {
  const m = st.m;
  const a = await AS.autorizar(m, { clientId: u.searchParams.get('client_id'), requestUri: u.searchParams.get('request_uri') });
  if (a.fallo) return { estado: 400, cuerpo: { error: 'invalid_request_uri' }, nota: 'El AS muestra su propia página de error y no redirige a la ERD (Anexo 4 · 4.3).' };
  const s = a.sesion;
  const sol = s.solicitud;
  const revocacion = String(sol.scope).includes('grant_management_revoke');
  const documento = await ventana('sca', { dni: sol.sfa_user?.documentNumber || '' });
  if (documento === null) return { estado: 0, cuerpo: { aviso: 'Autorización cancelada en la consola.' } };
  const au = await AS.autenticar(m, s.id, { documento, metodo: 'web' });
  if (!au.ok) return jarm(au.jarm, sol);
  const decision = await ventana('consentimiento', { sol, revocacion });
  const d = await AS.decidir(m, s.id, { aprobar: !!decision, identificadores: decision || [] });
  return jarm(d.jarm, sol);
}

async function jarm(token, sol) {
  const c = decodificarJWT(token).contenido;
  const v = await verificarJWT(token, st.m.directorio[S.epd(st.m).id].clave);
  return {
    estado: 303, code: c.code,
    cabeceras: { Location: `${sol.redirect_uri}?response=${token}` },
    cuerpo: { jarm_verificado: v.ok, ...c },
    nota: c.code ? 'La consola recoge el code de la respuesta JARM: queda en {{code}} para el canje.' : `La autorización terminó con ${c.error}.`
  };
}

function ventana(tipo, datos) {
  return new Promise((resolver) => {
    const e = ENTIDADES[st.entidad];
    const dlg = $('#ventana');
    const cerrar = (valor) => { dlg.close(); resolver(valor); };
    if (tipo === 'sca') {
      dlg.innerHTML = `<form method="dialog" class="v-movil">
        <p class="v-marca">${icono('banco')}${escapar(e.nombre)} <span>(${e.ficticio})</span></p>
        <h2>Confirma que eres tú</h2>
        <label class="v-campo">Documento (DNI)<input name="dni" value="${escapar(datos.dni)}" inputmode="numeric"></label>
        <p class="v-nota">Prueba otro DNI (por ejemplo 41234567) para ver el rechazo por sfa_user.</p>
        <div class="v-pie"><button class="btn btn-primary" value="ok">${icono('cara')}Verificar con mi rostro</button><button class="btn btn-ghost" value="cancelar" formnovalidate>Cancelar</button></div>
      </form>`;
      dlg.querySelector('form').addEventListener('submit', (ev) => {
        ev.preventDefault();
        cerrar(ev.submitter?.value === 'ok' ? dlg.querySelector('[name=dni]').value.trim() : null);
      });
    } else {
      const { sol, revocacion } = datos;
      const tipos = (sol.authorization_details || []).map((o) => o.type);
      const productos = productosDe(st.entidad, 'persona').filter((p) => tipos.includes(p.type));
      // Cap. 7.1.1: en una ampliación, lo ya autorizado aparece fijo y lo adicional sin marcar.
      const merge = sol.grant_management_action === 'merge';
      const fijos = merge ? new Set((st.m.as.grants.get(sol.grant_id)?.ad || []).flatMap((o) => o.identifier || [])) : new Set();
      const pre = merge ? fijos : new Set(e.preseleccion.persona);
      dlg.innerHTML = `<form method="dialog" class="v-movil">
        <p class="v-marca">${icono('banco')}${escapar(e.nombre)} <span>(${e.ficticio})</span></p>
        <h2>${revocacion ? 'Finanzia dejará de acceder a tus datos' : 'Finanzia (ficticia) solicita acceso'}</h2>
        ${revocacion ? `<p class="v-nota">Grant ${escapar(sol.grant_id || '')}. Es definitivo.</p>` : (sol.authorization_details || []).map((o) => `<div class="v-bloque"><p class="v-literal">${escapar(o.purpose?.detail || '')}</p>
          <p><strong>${escapar(TYPES[o.type]?.nombre || o.type)}</strong>: ${(o.actions || []).map((x) => escapar(etiquetaAction(o.type, x))).join(', ')}</p>
          <p class="v-nota">Hasta ${escapar(String(o.validTo || '').slice(0, 10))}</p></div>`).join('')}
        ${revocacion ? '' : `<fieldset class="v-productos"><legend>Productos que compartes</legend>${productos.map((p) => `<label><input type="checkbox" name="p" value="${p.id}" ${pre.has(p.id) ? 'checked' : ''} ${fijos.has(p.id) ? 'disabled' : ''}>${escapar(p.nombre)} ${escapar(p.mascara)}${fijos.has(p.id) ? ' · ya autorizado' : ''}</label>`).join('')}</fieldset>`}
        <div class="v-pie"><button class="btn ${revocacion ? 'btn-peligro' : 'btn-primary'}" value="si">${revocacion ? 'Confirmar revocación' : 'Autorizar'}</button><button class="btn btn-ghost" value="no">${revocacion ? 'Cancelar' : 'Rechazar'}</button></div>
      </form>`;
      dlg.querySelector('form').addEventListener('submit', (ev) => {
        ev.preventDefault();
        if (ev.submitter?.value !== 'si') return cerrar(null);
        cerrar(revocacion ? [] : [...new Set([...fijos, ...[...dlg.querySelectorAll('[name=p]:checked')].map((x) => x.value)])]);
      });
    }
    dlg.addEventListener('cancel', () => resolver(null), { once: true });
    dlg.showModal();
  });
}

// ---------- Mundo del simulador ----------
async function nuevaSesion(clave = st.entidad) {
  st.ocupado = true;
  pintar();
  st.m = await nuevoMundo('normal', {}, st.m?.nube?.id);
  await AS.elegirEntidad(st.m, clave);
  st.m.banco = clave;
  st.entidad = clave;
  st.vars = {};
  st.resp = null;
  st.ocupado = false;
  pintar();
}

// ---------- Descargas ----------
function descargar(nombre, texto, tipo) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([texto], { type: tipo }));
  a.download = nombre;
  document.body.append(a);
  a.click();
  setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
}
const DESCARGAS = {
  coleccion: () => descargar('sfa-fapi2.postman_collection.json', JSON.stringify(coleccion(), null, 2), 'application/json'),
  entorno: () => descargar(`sfa-${st.entidad}.postman_environment.json`, JSON.stringify(entornoPostman(st.entidad), null, 2), 'application/json'),
  yaml: () => { const s = especificacion(st.api, st.entidad); descargar(s.archivo, s.yaml, 'application/yaml'); },
  yamls: () => APIS.forEach((a, i) => setTimeout(() => { const s = especificacion(a.id, st.entidad); descargar(s.archivo, s.yaml, 'application/yaml'); }, i * 400))
};

// ---------- Pintado ----------
function barra() {
  return `<div class="c-barra">
    <a href="./" class="c-volver">${icono('izquierda')}Simulador</a>
    <h1>Consola de APIs</h1>
    <div class="c-entorno">
      <label>Entidad <select id="entidad" ${st.ocupado ? 'disabled' : ''}>${ENTIDADES_CONSOLA.map((e) => `<option value="${e.clave}" ${e.clave === st.entidad ? 'selected' : ''}>${escapar(e.nombre)}</option>`).join('')}</select></label>
      <span class="c-chip" title="Cliente OAuth con el que firma la consola">${icono('movil')}Finanzia (ERD)</span>
      <button type="button" class="btn btn-ghost btn-sm" data-accion="reiniciar" ${st.ocupado ? 'disabled' : ''}>${icono('reiniciar')}Nueva sesión</button>
    </div>
    <div class="tabs c-vistas" role="tablist" aria-label="Vista">
      <button class="tab" role="tab" type="button" aria-selected="${st.vista === 'coleccion'}" data-vista="coleccion">Colección</button>
      <button class="tab" role="tab" type="button" aria-selected="${st.vista === 'especificaciones'}" data-vista="especificaciones">Especificaciones</button>
    </div>
  </div>`;
}

function arbol() {
  const f = st.filtro.toLowerCase();
  return `<nav class="c-arbol" aria-label="Colección">
    <div class="c-arbol-cab"><strong>Colección SFA · FAPI 2.0</strong><span class="p-dim">${ENDPOINTS.length} peticiones</span></div>
    <label class="c-buscar">${icono('buscar')}<input id="filtro" type="search" size="1" placeholder="Filtrar peticiones" value="${escapar(st.filtro)}" aria-label="Filtrar peticiones"></label>
    ${CARPETAS.map((c) => {
      const items = ENDPOINTS.filter((e) => e.carpeta === c && (!f || `${e.nombre} ${e.url}`.toLowerCase().includes(f)));
      if (!items.length) return '';
      return `<details ${st.abiertas.has(c) || f ? 'open' : ''} data-carpeta="${escapar(c)}"><summary>${icono('documento')}<span>${escapar(c)}</span><span class="p-dim">${items.length}</span></summary>
        <ul>${items.map((e) => `<li><button type="button" class="c-item ${e.id === st.sel ? 'activo' : ''}" data-sel="${e.id}" aria-current="${e.id === st.sel}">${met(e.metodo)}<span>${escapar(e.nombre)}</span></button></li>`).join('')}</ul></details>`;
    }).join('')}
    <div class="c-arbol-pie">
      <p class="p-rotulo">Descargas (referencia)</p>
      <button type="button" class="btn btn-secondary btn-sm" data-descargar="coleccion">${icono('copiar')}Colección de Postman</button>
      <button type="button" class="btn btn-ghost btn-sm" data-descargar="entorno">Entorno · ${escapar(ENTIDADES[st.entidad].nombre)}</button>
      <button type="button" class="btn btn-ghost btn-sm" data-descargar="yamls">Todos los YAML</button>
    </div>
  </nav>`;
}

function cabecerasPrevias(e, ed) {
  const filas = [['x-fapi-interaction-id', 'nuevo en cada envío', 'auto']];
  if (ed.autorizacion) filas.push(['Authorization', ed.autorizacion, 'edit']);
  if (e.op === 'llamarRS') filas.push(['Accept', 'application/json', 'auto'], ['x-sfa-user-initiated', ed.iniciado || 'true', 'iniciado']);
  if (e.cuerpo) filas.push(['Content-Type', 'application/x-www-form-urlencoded', 'auto']);
  if (ed.firmar) {
    if (e.cuerpo) filas.push(['Content-Digest', 'sha-256=:… del cuerpo:', 'auto']);
    const comps = ['"@method"', '"@target-uri"', '"x-fapi-interaction-id"', ...(e.cuerpo ? ['"content-digest"'] : []), ...(ed.autorizacion ? ['"authorization"'] : []), ...(e.op === 'llamarRS' ? ['"x-sfa-user-initiated"'] : [])].join(' ');
    filas.push(['Signature-Input', `sig1=(${comps});created=…;keyid="${S.KID_ERD}";tag="sfa-pe-request"`, 'auto'], ['Signature', 'sig1=:… (PS256 con la clave de Firma JWS de Finanzia):', 'auto']);
  }
  return filas;
}

function panelPeticion() {
  const e = ep();
  const ed = edicion(e);
  const v = variables();
  const tabs = [['cuerpo', e.cuerpo ? (e.cuerpo === 'request' ? 'Request object' : 'Cuerpo') : null], ['cabeceras', 'Cabeceras'], ['seguridad', 'Firma y mTLS']].filter(([, t]) => t);
  if (!tabs.some(([k]) => k === st.tab)) st.tab = tabs[0][0];
  let contenido = '';
  if (st.tab === 'cuerpo') {
    contenido = `<textarea id="cuerpo" class="c-editor-txt" spellcheck="false" rows="${e.cuerpo === 'request' ? 18 : 8}" aria-label="Cuerpo">${escapar(ed.cuerpo)}</textarea>
      <p class="p-dim c-ayuda">${e.cuerpo === 'request'
        ? 'Claims del request object. La consola añade iss, aud, iat, nbf, exp, jti, client_id, code_challenge (PKCE S256) y state, y lo firma (JAR) con la clave de Finanzia. Puedes cambiar cualquier claim para probar un rechazo.'
        : 'Parámetros del formulario (application/x-www-form-urlencoded). Las {{variables}} se sustituyen al enviar.'}</p>`;
  } else if (st.tab === 'cabeceras') {
    contenido = `<table class="c-tabla"><thead><tr><th>Cabecera</th><th>Valor</th><th></th></tr></thead><tbody>
      ${cabecerasPrevias(e, ed).map(([k, val, t]) => `<tr><td>${k}</td><td>${t === 'edit' ? `<input id="autorizacion" class="c-input" value="${escapar(val)}" aria-label="Authorization">`
        : t === 'iniciado' ? `<select id="iniciado" class="c-input" aria-label="x-sfa-user-initiated"><option value="true" ${val === 'true' ? 'selected' : ''}>true · la pide la usuaria</option><option value="false" ${val === 'false' ? 'selected' : ''}>false · acceso automático (limitado por frequency)</option></select>`
          : `<code>${escapar(val)}</code>`}</td><td><span class="c-chip ${t === 'auto' ? 'c-chip-auto' : ''}">${t === 'auto' ? 'la pone la consola' : 'editable'}</span></td></tr>`).join('')}
    </tbody></table>`;
  } else if (st.tab === 'seguridad') {
    contenido = `<div class="c-seguridad">
      <label class="c-check"><input type="checkbox" id="firmar" ${ed.firmar ? 'checked' : ''} ${e.firma ? '' : 'disabled'}>Firmar la petición (RFC 9421, tag sfa-pe-request)${e.firma ? '' : ' · este endpoint no la usa'}</label>
      <label class="c-check">Certificado mTLS
        <select id="certificado" ${e.mtls ? '' : 'disabled'}><option value="ligado" ${ed.certificado === 'ligado' ? 'selected' : ''}>Finanzia · ligado a los tokens</option><option value="otro" ${ed.certificado === 'otro' ? 'selected' : ''}>Finanzia · otro certificado habilitado</option></select></label>
      <p class="p-dim c-ayuda">mTLS simulado: el AS y el RS comparan la huella SHA-256 del certificado con el Directorio y con el cnf del token. Desactiva la firma o cambia el certificado para ver los rechazos (401 invalid_signature, 401 invalid_token).</p>
    </div>`;
  }
  return `<div class="c-peticion">${met(e.metodo)}<input id="url" class="c-url" value="${escapar(ed.url)}" spellcheck="false" aria-label="URL"><button type="button" class="btn btn-primary btn-sm" data-accion="enviar" ${st.ocupado || !st.m ? 'disabled' : ''}>${st.ocupado ? 'Enviando…' : 'Enviar'}</button></div>
    <p class="c-resuelta">${escapar(resolver(ed.url, v))}</p>
    <div class="tabs c-tabs" role="tablist">${tabs.map(([k, t]) => `<button class="tab" role="tab" type="button" aria-selected="${st.tab === k}" data-tab="${k}">${t}</button>`).join('')}</div>
    <div class="c-tab-cuerpo">${contenido}</div>`;
}

function panelRespuesta() {
  const r = st.resp;
  if (!r) {
    const pasos = [['as-par', 'Solicitud PAR'], ['as-authorize', 'Autorización'], ['as-token-code', 'Canje del código'], ['rs-ReadAccountList', 'Listado de cuentas'], ['gm-listado', 'Listado de grants']];
    return `<div class="c-respuesta c-vacia"><p>${icono('info')}Pulsa «Enviar» (o Ctrl + Intro). Para un recorrido completo, sigue este orden: cada respuesta deja en las variables lo que necesita la siguiente.</p>
      <ol class="c-sugerido">${pasos.map(([id, t], i) => `<li><button type="button" class="c-paso ${id === st.sel ? 'activo' : ''}" data-sel="${id}"><span>${i + 1}</span>${t}</button></li>`).join('')}</ol></div>`;
  }
  if (r.aviso) return `<div class="c-respuesta c-vacia"><p>${icono('alerta')}${escapar(r.aviso)}</p></div>`;
  const ok = r.estado >= 200 && r.estado < 400;
  const total = r.comprobaciones.reduce((n, g) => n + g.lista.length, 0);
  const fallos = r.comprobaciones.reduce((n, g) => n + g.lista.filter((x) => !x.ok).length, 0);
  const tabs = [['cuerpo', 'Cuerpo'], ['cabeceras', `Cabeceras (${Object.keys(r.cabeceras || {}).length})`], ['peticion', 'Petición enviada'], ['comprobaciones', `Comprobaciones de la norma (${total})`]];
  let contenido;
  if (st.tabResp === 'cabeceras') contenido = `<table class="c-tabla"><tbody>${Object.entries(r.cabeceras || {}).map(([k, val]) => `<tr><td>${escapar(k)}</td><td><code>${escapar(val)}</code></td></tr>`).join('') || '<tr><td>Sin cabeceras</td></tr>'}</tbody></table>`;
  else if (st.tabResp === 'peticion') contenido = `<pre class="c-codigo"><span class="j-k">${escapar(`${r.peticion.metodo} ${r.peticion.url}`)}</span>\n${Object.entries(r.peticion.cabeceras || {}).map(([k, val]) => `<span class="j-b">${escapar(k)}</span>: ${escapar(val)}`).join('\n')}${r.peticion.cuerpo ? `\n\n${escapar(r.peticion.cuerpo)}` : ''}</pre>${r.jwt ? `<p class="p-rotulo">${escapar(r.jwt.etiqueta)}</p><pre class="c-codigo">${json(r.jwt.contenido)}</pre>` : ''}`;
  else if (st.tabResp === 'comprobaciones') contenido = r.comprobaciones.length ? r.comprobaciones.map((g) => `<p class="p-rotulo">${escapar(g.titulo)}</p><ul class="c-checks">${g.lista.map((x) => `<li class="${x.ok ? '' : 'mal'}">${icono(x.ok ? 'check' : 'x')}<span>${escapar(x.texto)}</span><em>${escapar(x.ref)}</em></li>`).join('')}</ul>`).join('') : '<p class="p-dim">Este endpoint no registra comprobaciones.</p>';
  else contenido = `<pre class="c-codigo">${r.cuerpo === '' || r.cuerpo === undefined ? '<span class="p-dim">(sin cuerpo)</span>' : json(r.cuerpo)}</pre>${r.nota ? `<p class="c-nota">${icono('info')}${escapar(r.nota)}</p>` : ''}`;
  return `<div class="c-respuesta">
    <div class="c-resp-cab"><strong>Respuesta</strong><span class="c-estado ${ok ? 'ok' : 'mal'}">${r.estado || '—'}</span><span class="p-dim">${r.ms} ms</span>
      ${r.verificacion ? `<span class="c-chip ${r.verificacion.ok ? 'c-chip-ok' : 'c-chip-mal'}">${icono(r.verificacion.ok ? 'escudo' : 'alerta')}${r.verificacion.ok ? 'Firma de la respuesta verificada' : `Firma no válida: ${escapar(r.verificacion.motivo)}`}</span>` : ''}
      ${total ? `<span class="c-chip ${fallos ? 'c-chip-mal' : 'c-chip-ok'}">${fallos ? `${fallos} comprobación${fallos === 1 ? '' : 'es'} fallida${fallos === 1 ? '' : 's'}` : `${total} comprobaciones superadas`}</span>` : ''}</div>
    <div class="tabs c-tabs" role="tablist">${tabs.map(([k, t]) => `<button class="tab" role="tab" type="button" aria-selected="${st.tabResp === k}" data-tabresp="${k}">${t}</button>`).join('')}</div>
    <div class="c-tab-cuerpo">${contenido}</div>
  </div>`;
}

function panelVariables() {
  const v = Object.entries(st.vars).filter(([, x]) => x);
  return `<div class="c-variables"><span class="p-rotulo">Variables</span>${v.length ? v.map(([k, x]) => `<span class="c-var" title="${escapar(x)}"><code>{{${k}}}</code>${escapar(String(x).slice(0, 28))}${String(x).length > 28 ? '…' : ''}</span>`).join('') : '<span class="p-dim">Se rellenan con las respuestas (request_uri, code, access_token, grant_id…).</span>'}</div>`;
}

function selectorMovil() {
  return `<label class="c-selector">Petición <select id="selector">${CARPETAS.map((c) => `<optgroup label="${escapar(c)}">${ENDPOINTS.filter((e) => e.carpeta === c).map((e) => `<option value="${e.id}" ${e.id === st.sel ? 'selected' : ''}>${e.metodo} · ${escapar(e.nombre)}</option>`).join('')}</optgroup>`).join('')}</select></label>`;
}

function vistaColeccion() {
  const e = ep();
  const rasgos = [e.mtls ? ['candado', 'mTLS'] : ['ojo', 'Público'], e.firma ? ['firma', 'Firma HTTP'] : null, e.bearer ? ['llave', 'Access token'] : null, e.op === 'authorize' ? ['movil', 'Navegador de la usuaria'] : null].filter(Boolean);
  return `<div class="c-consola">${arbol()}<section class="c-trabajo" aria-label="Petición">
    ${selectorMovil()}
    <div class="c-cab-peticion">
      <h2 class="c-titulo">${escapar(e.nombre)} <span class="p-dim">${escapar(e.carpeta)}</span></h2>
      <p class="c-desc">${escapar(e.descripcion)}</p>
      <div class="c-rasgos">${rasgos.map(([ico, t]) => `<span class="c-chip">${icono(ico)}${t}</span>`).join('')}</div>
    </div>
    ${panelPeticion()}${panelRespuesta()}${panelVariables()}</section></div>`;
}

function vistaEspecificaciones() {
  const s = especificacion(st.api, st.entidad);
  return `<div class="c-spec-barra">
      <label class="c-sel">API <select id="api">${APIS.map((a) => `<option value="${a.id}" ${a.id === st.api ? 'selected' : ''}>${escapar(a.nombre)}</option>`).join('')}</select></label>
      <span class="p-dim">${escapar(s.archivo)} · OpenAPI 3.1 · ${escapar(ENTIDADES[st.entidad].nombre)}</span>
      <button type="button" class="btn btn-secondary btn-sm" data-descargar="yaml">${icono('copiar')}Descargar YAML</button>
    </div>
    <div class="c-editor">
      <div class="c-yaml" aria-label="Especificación (YAML, solo lectura)"><div class="c-yaml-cab"><span>${escapar(s.archivo)}</span><span>solo lectura</span></div><pre>${resaltarYAML(s.yaml)}</pre></div>
      <div class="c-swagger"><p class="c-nota">${icono('info')}Para invocar los endpoints usa la pestaña Colección: firma las peticiones y simula el mTLS, que desde aquí no es posible.</p><div id="swagger"></div></div>
    </div>`;
}

let swaggerListo = null;
function cargarSwagger() {
  swaggerListo ||= new Promise((ok, ko) => {
    const css = document.createElement('link');
    css.rel = 'stylesheet';
    css.href = 'https://cdn.jsdelivr.net/npm/swagger-ui-dist@5/swagger-ui.css';
    document.head.append(css);
    const js = document.createElement('script');
    js.src = 'https://cdn.jsdelivr.net/npm/swagger-ui-dist@5/swagger-ui-bundle.js';
    js.onload = ok;
    js.onerror = () => ko(new Error('No se pudo cargar Swagger UI'));
    document.head.append(js);
  });
  return swaggerListo;
}

async function pintarSwagger() {
  const nodo = $('#swagger');
  if (!nodo) return;
  try {
    await cargarSwagger();
    window.SwaggerUIBundle({ domNode: nodo, spec: especificacion(st.api, st.entidad).objeto, supportedSubmitMethods: [], docExpansion: 'list', defaultModelsExpandDepth: 0, deepLinking: false });
  } catch {
    nodo.innerHTML = '<p class="p-dim">No se pudo cargar Swagger UI (sin conexión con el CDN). El YAML sigue disponible a la izquierda.</p>';
  }
}

function pintar() {
  $('#consola').innerHTML = `${barra()}${st.vista === 'coleccion' ? vistaColeccion() : vistaEspecificaciones()}`;
  if (st.vista === 'especificaciones') pintarSwagger();
}

// ---------- Eventos ----------
document.addEventListener('click', async (ev) => {
  const t = ev.target.closest('[data-sel],[data-accion],[data-tab],[data-tabresp],[data-vista],[data-descargar]');
  if (!t) return;
  if (t.dataset.sel) { st.sel = t.dataset.sel; st.resp = null; pintar(); }
  else if (t.dataset.tab) { st.tab = t.dataset.tab; pintar(); }
  else if (t.dataset.tabresp) { st.tabResp = t.dataset.tabresp; pintar(); }
  else if (t.dataset.vista) { st.vista = t.dataset.vista; pintar(); }
  else if (t.dataset.descargar) DESCARGAS[t.dataset.descargar]();
  else if (t.dataset.accion === 'enviar') await enviar();
  else if (t.dataset.accion === 'reiniciar') await nuevaSesion();
});
document.addEventListener('toggle', (ev) => {
  const c = ev.target.dataset?.carpeta;
  if (c) ev.target.open ? st.abiertas.add(c) : st.abiertas.delete(c);
}, true);
document.addEventListener('input', (ev) => {
  const ed = edicion();
  if (ev.target.id === 'url') ed.url = ev.target.value;
  if (ev.target.id === 'cuerpo') ed.cuerpo = ev.target.value;
  if (ev.target.id === 'autorizacion') ed.autorizacion = ev.target.value;
  if (ev.target.id === 'filtro') { st.filtro = ev.target.value; const pos = ev.target.selectionStart; pintar(); const f = $('#filtro'); f.focus(); f.setSelectionRange(pos, pos); }
});
document.addEventListener('change', async (ev) => {
  const ed = edicion();
  if (ev.target.id === 'firmar') { ed.firmar = ev.target.checked; pintar(); }
  if (ev.target.id === 'certificado') ed.certificado = ev.target.value;
  if (ev.target.id === 'iniciado') ed.iniciado = ev.target.value;
  if (ev.target.id === 'entidad') await nuevaSesion(ev.target.value);
  if (ev.target.id === 'api') { st.api = ev.target.value; pintar(); }
  if (ev.target.id === 'selector') { st.sel = ev.target.value; st.resp = null; pintar(); }
});
document.addEventListener('keydown', (ev) => {
  if ((ev.ctrlKey || ev.metaKey) && ev.key === 'Enter' && st.vista === 'coleccion' && !st.ocupado) enviar();
});

// ---------- Cabecera y arranque ----------
function pintarModo() {
  const b = $('#modo-banco');
  b.hidden = false;
  b.classList.toggle('nube', nube.activa);
  b.innerHTML = `${icono(nube.activa ? 'escudo' : 'movil')}<span>${nube.activa ? 'Entidades en la nube' : 'Entidades en este navegador'}</span>`;
  b.title = nube.activa ? 'El AS y el RS se ejecutan en una Edge Function de Supabase. Pulsa para ejecutarlo todo en este navegador.' : 'Todo se ejecuta en este navegador. Pulsa para ejecutar las entidades en la nube.';
}
$('#modo-banco').addEventListener('click', () => { preferirModo(nube.activa ? 'local' : 'nube'); location.reload(); });
$('#usar-local').addEventListener('click', () => { preferirModo('local'); location.reload(); });
$('#enlace-apis').insertAdjacentHTML('afterbegin', icono('llave'));

async function iniciar() {
  const esperar = modoPreferido() !== 'local';
  $('#conexion').hidden = !esperar;
  await conectar({ captcha: $('#captcha') });
  $('#conexion').hidden = true;
  pintarModo();
  pintar();
  await nuevaSesion('andino');
}
iniciar();
