import { icono } from '../assets/mbc-iconos.js';
import { registro } from '../core/registro.js';
import { reloj } from '../core/reloj.js';
import { decodificarJWT } from '../core/cripto.js';
import { estadoGrant } from '../core/sfa.js';
import { escapar, hora, duracion, fecha } from '../core/util.js';
import { FLUJOS, ESCENARIOS, GRUPOS, CONTROLES, ALIAS } from './flujos.js';
import { ANTIGUEDAD_DIAS } from '../core/erd.js';
import { Simulacion, textoDe } from './motor.js';
import { nube, conectar, preferirModo, modoPreferido, escucharMundo, importarEntradas } from '../core/nube.js';
import { refrescar, leerCartera, guardarEnCartera, vaciarCartera } from '../core/banco.js';
import { epd } from '../core/sfa.js';
import { ENTIDADES, entidad as entidadDe } from '../core/entidades.js';
import { usarEntidad } from './pantallas.js';

const CARRILES = [
  { id: 'usuario', nombre: 'Usuario', sub: 'navegador y apps' },
  { id: 'erd', nombre: 'Finanzia', sub: 'ERD · Cliente OAuth' },
  { id: 'as', nombre: 'Banco Andino', sub: 'EPD · Authorization Server' },
  { id: 'rs', nombre: 'Banco Andino', sub: 'EPD · Resource Server' },
  { id: 'dir', nombre: 'Directorio', sub: 'Marco de confianza' }
];
const INDICE = Object.fromEntries(CARRILES.map((c, i) => [c.id, i]));
const ACTOR = {};
// El AS y el RS son los de la entidad elegida en la simulación.
let carrilesDe = '';
function pintarCarriles(nombre = 'Banco Andino') {
  CARRILES[2].nombre = nombre;
  CARRILES[3].nombre = nombre;
  CARRILES.forEach((c) => { ACTOR[c.id] = `${c.nombre} (${c.sub})`; });
  if (carrilesDe === nombre) return;
  carrilesDe = nombre;
  $('#carriles').innerHTML = CARRILES.map((c) => `<div class="carril"><strong>${escapar(c.nombre)}</strong><span>${c.sub}</span></div>`).join('');
}
const ESTADOS_HTTP = { 200: 'OK', 201: 'Created', 202: 'Accepted', 204: 'No Content', 303: 'See Other', 400: 'Bad Request', 401: 'Unauthorized', 403: 'Forbidden', 404: 'Not Found' };

const $ = (s) => document.querySelector(s);
const estado = { flujo: FLUJOS[0], escenario: 'normal', sim: null, sel: null, pestana: 'mensaje', ocupado: false, abiertos: new Set() };

// ---------- Preferencias ----------
const CLAVE = 'fapi-simulador';
function leerPrefs() { try { return JSON.parse(localStorage.getItem(CLAVE)) || {}; } catch { return {}; } }
function guardarPrefs(p) { try { localStorage.setItem(CLAVE, JSON.stringify({ ...leerPrefs(), ...p })); } catch { /* sin almacenamiento */ } }

// ---------- Formato técnico ----------
const corto = (v, n = 90) => (typeof v === 'string' && v.length > n ? `${v.slice(0, n - 30)}…${v.slice(-12)}` : v);

function json(obj) {
  const texto = JSON.stringify(obj, (k, v) => corto(v, 110), 2) ?? '';
  return escapar(texto)
    .replace(/&quot;([^&]+?)&quot;:/g, '<span class="k">"$1"</span>:')
    .replace(/: &quot;(.*?)&quot;/g, ': <span class="s">"$1"</span>')
    .replace(/: (-?\d+(\.\d+)?)/g, ': <span class="n">$1</span>')
    .replace(/: (true|false|null)/g, ': <span class="n">$1</span>');
}

function cuerpo(c) {
  if (c === undefined || c === null || c === '') return '';
  if (typeof c === 'object') return json(c);
  if (/^[\w-]+=/.test(c) && c.includes('&')) {
    return c.split('&').map((par) => {
      const [k, ...v] = par.split('=');
      return `<span class="k">${escapar(k)}</span>=${escapar(corto(decodeURIComponent(v.join('=')), 80))}`;
    }).join('\n&');
  }
  return escapar(corto(c, 400));
}

// Signature-Input y Content-Digest se leen enteros (componentes firmados, created, keyid, tag);
// el resto, como el valor de Signature (bytes en Base64), se abrevia.
const CABECERAS_COMPLETAS = new Set(['signature-input', 'content-digest']);
function cabeceras(c = {}) {
  return Object.entries(c).map(([k, v]) => `<span class="k">${escapar(k)}</span>: ${escapar(CABECERAS_COMPLETAS.has(k.toLowerCase()) ? String(v) : corto(String(v), 96))}`).join('\n');
}

function bloquePeticion(p) {
  const lineas = [`<span class="verbo">${p.metodo}</span>${escapar(p.url)}`];
  if (p.cabeceras && Object.keys(p.cabeceras).length) lineas.push(cabeceras(p.cabeceras));
  if (p.mtls) lineas.push(`<span class="k">[mTLS]</span> ${p.mtls.length > 30 ? `certificado x5t#S256 = ${escapar(p.mtls)}` : escapar(p.mtls)}`);
  const c = cuerpo(p.cuerpo);
  return `<div class="tec"><h3>Petición</h3><pre>${lineas.join('\n')}${c ? `\n\n${c}` : ''}</pre></div>`;
}

function bloqueRespuesta(r) {
  const err = r.estado >= 400;
  const cab = r.cabeceras && Object.keys(r.cabeceras).length ? `\n${cabeceras(r.cabeceras)}` : '';
  const c = cuerpo(r.cuerpo);
  return `<div class="tec"><h3>Respuesta</h3><pre><span class="estado ${err ? 'err' : ''}">${r.estado} ${ESTADOS_HTTP[r.estado] || ''}</span>${cab}${c ? `\n\n${c}` : ''}</pre></div>`;
}

function bloqueJWT(j) {
  let partes;
  try { partes = decodificarJWT(j.token); } catch { partes = null; }
  const sello = j.verificado === undefined ? '' : `<span class="sello ${j.verificado ? 'ok' : 'bad'}">${icono(j.verificado ? 'check' : 'x')}${j.verificado ? 'Firma verificada' : 'Firma no válida'}</span>`;
  return `<div class="tec"><h3>${escapar(j.etiqueta)} ${sello}</h3>
    <pre class="compacto">${escapar(corto(j.token, 120))}</pre>
    ${partes ? `<h4>Cabecera</h4><pre>${json(partes.cabecera)}</pre><h4>Contenido</h4><pre>${json(partes.contenido)}</pre>` : ''}
    ${/^Access token/.test(j.etiqueta) ? `<div class="aviso" role="note">${icono('info')}<p>Formato elegido por el simulador (JWT, RFC 9068). La norma no fija el formato del access token: solo exige que quede ligado al certificado Cliente mTLS mediante el claim cnf (Cap. 6). El RS lo valida por introspección (Cap. 7.1.1).</p></div>` : ''}
  </div>`;
}

// ---------- Diagrama ----------
function filaMensaje(e) {
  const sel = e.id === estado.sel ? ' sel' : '';
  const err = e.esperado ? ' esperado' : e.error ? ' error' : '';
  const cod = e.respuesta?.estado ? ` <span class="cod${e.respuesta.estado >= 400 ? ' err' : ''}">${e.respuesta.estado}</span>` : '';
  const texto = `<span class="msg-txt"><span class="num">${e.id}</span>${escapar(e.titulo)}${cod}</span>`;
  if (e.tipo === 'nota') return `<button type="button" class="msg nota${sel}" data-entrada="${e.id}" style="grid-column:1 / -1">${texto}</button>`;
  const i = INDICE[e.de];
  const j = INDICE[e.a];
  if (i === j) return `<button type="button" class="msg propio ${e.tipo}${err}${sel}" data-entrada="${e.id}" style="grid-column:${i + 1}">${texto}</button>`;
  const desde = Math.min(i, j);
  const n = Math.abs(j - i) + 1;
  return `<button type="button" class="msg ${j > i ? 'der' : 'izq'} ${e.tipo}${err}${sel}" data-entrada="${e.id}" style="grid-column:${desde + 1} / span ${n};--n:${n}">${texto}</button>`;
}

function renderDiagrama() {
  const entradas = registro.todas();
  let html = '';
  let previo = null;
  for (const e of entradas) {
    if (e.paso !== previo) { html += `<div class="sep-paso">${escapar(e.paso)}</div>`; previo = e.paso; }
    html += filaMensaje(e);
  }
  const cuerpoDiag = $('#diagrama');
  cuerpoDiag.innerHTML = html || '<p class="vacio-diag">Aún no hay mensajes. Empieza en el móvil.</p>';
  cuerpoDiag.querySelector('.msg.sel')?.scrollIntoView({ block: 'nearest' });
}

let pendiente = false;
function programar() {
  if (pendiente) return;
  pendiente = true;
  setTimeout(() => { pendiente = false; renderDiagrama(); renderInspector(); }, 16);
}

// ---------- Inspector ----------
function entradaSel() { return registro.todas().find((e) => e.id === estado.sel); }

function renderMensaje() {
  const e = entradaSel();
  if (!e) return '<div class="vacio"><p class="vacio-titulo">Sin mensaje seleccionado</p><p>Pulsa una flecha del diagrama para ver su detalle.</p></div>';
  const fallos = (e.comprobaciones || []).filter((c) => !c.ok).length;
  return `<div class="ins-cab">
      <p class="ins-rotulo">Mensaje ${e.id} · ${escapar(e.paso)} · ${hora(e.hora)}</p>
      <h2>${escapar(e.titulo)}</h2>
      <p class="dim">${escapar(ACTOR[e.de])} → ${escapar(ACTOR[e.a])}</p>
    </div>
    ${e.esperado ? `<div class="aviso ok" role="note">${icono('escudo')}<div><p class="aviso-titulo">Rechazo esperado</p><p>${escapar(e.esperado)}</p></div></div>` : ''}
    ${e.comprobaciones?.length ? `<button type="button" class="resumen-comp ${fallos && !e.esperado ? 'bad' : 'ok'}" data-pestana-ir="comprobaciones">${icono(fallos ? 'alerta' : 'escudo')}${e.comprobaciones.length - fallos} de ${e.comprobaciones.length} comprobaciones superadas</button>` : ''}
    ${e.nota ? `<div class="aviso" role="note">${icono('info')}<p>${escapar(e.nota)}</p></div>` : ''}
    ${e.peticion ? bloquePeticion(e.peticion) : ''}
    ${e.respuesta ? bloqueRespuesta(e.respuesta) : e.peticion ? '<div class="tec"><h3>Respuesta</h3><pre>Esperando…</pre></div>' : ''}
    ${e.detalle ? `<div class="tec"><h3>Detalle</h3><pre>${json(e.detalle)}</pre></div>` : ''}
    ${(e.jwts || []).map(bloqueJWT).join('')}`;
}

function renderComprobaciones() {
  const todas = registro.todas();
  const total = todas.reduce((s, e) => s + (e.comprobaciones?.length || 0), 0);
  const conFallo = todas.filter((e) => !e.esperado && e.comprobaciones?.some((c) => !c.ok));
  const esperados = todas.filter((e) => e.esperado);
  const e = entradaSel();
  const lista = e?.comprobaciones?.length
    ? `<ul class="comprobaciones">${e.comprobaciones.map((c) => `<li class="${c.ok ? 'ok' : 'bad'}">${icono(c.ok ? 'check' : 'x')}<span>${escapar(c.texto)}</span><span class="chip neutral">${escapar(c.ref)}</span></li>`).join('')}</ul>`
    : '<div class="vacio compacto"><p>Este mensaje no tiene comprobaciones.</p></div>';
  return `<div class="ins-cab"><p class="ins-rotulo">${e ? `Mensaje ${e.id}` : 'Sin selección'}</p><h2>${e ? escapar(e.titulo) : 'Comprobaciones'}</h2></div>
    ${lista}
    <div class="card resumen-sim">
      <p class="card-rotulo">En esta simulación</p>
      <p>${total} comprobaciones · ${conFallo.length ? `<strong class="txt-bad">${conFallo.length} ${conFallo.length === 1 ? 'mensaje con fallo' : 'mensajes con fallo'}</strong>` : 'ninguna falla'}</p>
      ${conFallo.map((x) => `<button type="button" class="btn btn-ghost btn-sm" data-entrada="${x.id}">${icono('alerta')}Ver mensaje ${x.id}</button>`).join('')}
      ${esperados.length ? `<p>${esperados.length} ${esperados.length === 1 ? 'rechazo esperado' : 'rechazos esperados'} que demuestran un control:</p>${esperados.map((x) => `<button type="button" class="btn btn-ghost btn-sm" data-entrada="${x.id}">${icono('escudo')}Ver mensaje ${x.id}</button>`).join('')}` : ''}
    </div>`;
}

function reloj_(etiqueta, valor, ref, clase = '') {
  return `<li class="${clase}"><span class="t">${etiqueta}</span><span class="v">${valor}</span><span class="chip neutral">${ref}</span></li>`;
}
const vivo = (hasta) => `<span data-cuenta-atras="${hasta}"></span>`;

function renderEstado() {
  const sim = estado.sim;
  if (!sim?.m) return '';
  const { m, ctx } = sim;
  const u = m.ultimo;
  const gid = ctx.tokens?.grantId || u.codigo?.grantId;
  const g = gid ? m.as.grants.get(gid) : null;
  const est = g ? estadoGrant(g) : null;
  // Solo cuentan los plazos de la solicitud en curso en esta sección (la precondición no deja ninguno).
  const req = u.par;
  const ses = req && u.sesion?.requestUri === req.requestUri ? u.sesion : null;
  const cod = req && u.codigo?.sesion?.requestUri === req.requestUri ? u.codigo : null;
  const enSolicitud = !!req && !g;
  const caja = (id, titulo, sub) => `<div class="estado-caja ${(id === est || (id === 'Solicitud' && enSolicitud && !est)) ? 'actual' : ''}"><strong>${titulo}</strong><span>${sub}</span></div>`;
  const revocacion = req && String(req.solicitud.scope).includes('grant_management_revoke');
  const operacion = g && req && !cod ? (revocacion ? 'revocación' : req.solicitud.grant_management_action) : null;
  const relojes = [];
  if (req) relojes.push(reloj_('request_uri (90 s)', req.consumido ? 'Consumido (un solo uso)' : vivo(req.exp), 'Cap. 5.3', req.consumido ? 'hecho' : ''));
  if (req && ses?.conjunta) {
    const f = ses.conjunta.firmantes.filter((x) => x.firmo).length;
    relojes.push(reloj_('Plazo de la solicitud (20 min)', 'No aplica: actuación conjunta', 'Cap. 8.2', 'hecho'));
    relojes.push(reloj_(`Firmas conjuntas (${f} de 2, 24 h)`, cod ? 'Completadas' : vivo(ses.conjunta.plazo), 'Cap. 8.8', cod ? 'hecho' : ''));
  } else if (req) {
    relojes.push(reloj_('Plazo de la solicitud (20 min)', cod ? 'Completada: código emitido' : vivo(req.creado + 20 * 60_000), 'Cap. 8.2', cod ? 'hecho' : ''));
  }
  if (cod) relojes.push(reloj_('Código de autorización (60 s)', cod.usado ? 'Canjeado (un solo uso)' : vivo(cod.exp), 'Cap. 5.3', cod.usado ? 'hecho' : ''));
  const registroDe = (t) => { try { return t && m.as.access.get(decodificarJWT(t).contenido.jti); } catch { return null; } };
  const at = registroDe(ctx.tokens?.access);
  if (at) {
    const inval = !at.activo ? 'Invalidado por un token posterior' : est && est !== 'Authorised' ? `Rechazado en introspección (grant ${est})` : null;
    relojes.push(reloj_('Access token (600 s)', inval || vivo(at.exp), 'Cap. 8.6', inval ? 'bad' : ''));
  }
  const atr = registroDe(ctx.revocacion?.access);
  if (atr) relojes.push(reloj_('Access token de revocación (600 s, sin refresh)', est === 'Revoked' ? 'Usado en DELETE /grants (solo este grant)' : vivo(atr.exp), 'Cap. 8.7', est === 'Revoked' ? 'hecho' : ''));
  const rt = ctx.tokens?.refresh && m.as.refresh.get(ctx.tokens.refresh);
  if (rt) relojes.push(reloj_('Refresh token (no rota)', rt.activo && est === 'Authorised' ? `Activo hasta ${fecha(g.validTo)}` : `Invalidado por ${rt.motivo || `grant ${est}`}`, 'Cap. 8.6', rt.activo && est === 'Authorised' ? '' : 'bad'));
  const desfase = reloj.desfase();
  const cuando = (ms) => (fecha(ms) === fecha(reloj.ahora()) ? hora(ms) : `${fecha(ms)} · ${hora(ms)}`);
  return `<div class="ins-cab"><p class="ins-rotulo">Ciclo de vida del grant</p><h2>${g ? `${escapar(g.id.slice(0, 18))}…` : 'Sin grant todavía'}</h2></div>
    <div class="maquina">
      ${caja('Solicitud', 'Fase de solicitud', 'sin grant_id')}
      <span class="flecha-estado">${icono('flecha')}</span>
      ${caja('Authorised', 'Authorised', 'único estado con acceso')}
      <span class="flecha-estado">${icono('flecha')}</span>
      <div class="terminales">${caja('Revoked', 'Revoked', 'terminal')}${caja('Expired', 'Expired', 'terminal')}</div>
    </div>
    ${operacion ? `<p class="dim">${icono('info')} Solicitud de ${escapar(operacion)} en curso: no es un estado del grant, que sigue ${escapar(est)} hasta que se emita el código (Cap. 8.3).</p>` : ''}
    <h3 class="subtitulo">Relojes</h3>
    <ul class="relojes">${relojes.join('') || '<li><span class="t">Aún no hay plazos en marcha</span></li>'}</ul>
    ${desfase ? `<p class="dim">${icono('reloj')} Reloj simulado adelantado ${duracion(desfase)}.</p>` : ''}
    ${g ? `<h3 class="subtitulo">Historial del grant</h3><ul class="historial">${g.historial.map((h) => `<li><span>${cuando(h.hora)}</span>${escapar(h.evento)}</li>`).join('')}</ul>
      <details class="metodo" data-abierto="ad"${estado.abiertos.has('ad') ? ' open' : ''}><summary>authorization_details vigentes</summary><div class="metodo-cuerpo"><pre class="claro">${json(g.ad)}</pre></div></details>` : ''}`;
}

function renderInspector() {
  document.querySelectorAll('#pestanas .tab').forEach((t) => t.setAttribute('aria-selected', String(t.dataset.pestana === estado.pestana)));
  const html = estado.pestana === 'mensaje' ? renderMensaje() : estado.pestana === 'comprobaciones' ? renderComprobaciones() : renderEstado();
  $('#inspector').innerHTML = html;
  actualizarCuentas();
}

// ---------- Paso y móvil ----------
function principalDe(sim) {
  const p = sim.paso.principal;
  return typeof p === 'function' ? p(sim.ctx) : p;
}

function htmlMoviles(sim) {
  const p = sim.paso;
  if (!p.pantallaEspera) return p.pantalla(sim.ctx);
  const dispositivos = sim.flujo.dispositivos;
  return Object.keys(dispositivos).map((id) => {
    const activo = id === p.dispositivo;
    return `<div class="dispositivo ${activo ? 'activo' : 'en-espera'}" ${activo ? '' : 'aria-hidden="true"'}>
      <span class="dispositivo-etiqueta">${icono('movil')}${escapar(dispositivos[id])}${activo ? '' : ' · en espera'}</span>
      ${activo ? p.pantalla(sim.ctx) : p.pantallaEspera(sim.ctx)}
    </div>`;
  }).join('');
}

function renderPaso() {
  const { sim } = estado;
  const entidad = epd(sim.m);
  usarEntidad(entidad);
  pintarCarriles(entidad.nombre);
  const p = sim.paso;
  const pos = sim.posicion();
  const alPulsar = textoDe(p.alPulsar, sim.ctx);
  $('#paso-info').innerHTML = `
    <p class="pos">${pos.actual ? `Paso ${pos.actual} de ${pos.total}` : sim.tieneAccion('remoto') ? 'Esperando a otro dispositivo' : 'Fin del recorrido'}</p>
    <p class="quien">${escapar(textoDe(p.quien, sim.ctx))}</p>
    <h2>${escapar(textoDe(p.titulo, sim.ctx))}</h2>
    <p class="func">${escapar(textoDe(p.func, sim.ctx))}</p>
    ${alPulsar ? `<div class="al-pulsar"><p class="etiqueta-paso">${icono('derecha')}Al continuar</p><p>${escapar(alPulsar)}</p></div>` : ''}
    <div class="refs">${(p.refs || []).map((r) => `<span class="chip neutral">${escapar(r)}</span>`).join('')}</div>`;
  $('#movil').innerHTML = htmlMoviles(sim);
  $('#movil').classList.toggle('dos', !!p.pantallaEspera);
  const raiz = $('#movil .dispositivo.activo') || $('#movil');
  const nombre = principalDe(sim);
  const principal = nombre && raiz.querySelector(`[data-accion="${nombre}"]`);
  $('#siguiente').disabled = !principal || principal.disabled;
  $('#atras').disabled = !sim.puedeRetroceder();
  $('#progreso').innerHTML = pos.actual
    ? `<span>Paso ${pos.actual} de ${pos.total}</span><div class="avance-barra"><i style="width:${(pos.actual / pos.total) * 100}%"></i></div>`
    : `<span>${sim.tieneAccion('remoto') ? 'Esperando a otro dispositivo' : 'Fin del recorrido'}</span><div class="avance-barra"><i style="width:100%"></i></div>`;
  actualizarCuentas();
  raiz.querySelector('[data-foco]')?.focus();
  vigilarRemoto();
}

// ---------- Otros dispositivos (banco en la nube) ----------
// Mientras el paso espera a otro móvil (acción «remoto»), se escuchan por Realtime las acciones
// que ese dispositivo hace sobre el mismo mundo.
let escucha = null;
function vigilarRemoto() {
  const sim = estado.sim;
  const id = sim?.m?.nube && sim.tieneAccion('remoto') ? sim.m.nube.id : null;
  if (escucha?.id === id) return;
  escucha?.parar();
  escucha = id ? { id, parar: escucharMundo(id, (fila) => recibirRemoto(sim, fila)) } : null;
}

let colaRemota = Promise.resolve();
function recibirRemoto(sim, fila) {
  colaRemota = colaRemota.then(async () => {
    if (sim !== estado.sim) return;
    while (estado.ocupado) await new Promise((r) => setTimeout(r, 100));
    await conOcupado(async () => {
      importarEntradas(fila.entradas);
      await refrescar(sim.m);
      if ((fila.resultado?.jarm || fila.resultado?.preGrant) && sim.tieneAccion('remoto')) await sim.ejecutar('remoto', fila.resultado, true);
    });
    renderPaso();
    programar();
    guardarSiProcede(sim);
  });
}

function actualizarCuentas() {
  document.querySelectorAll('[data-cuenta-atras]').forEach((el) => {
    const resto = Number(el.dataset.cuentaAtras) - reloj.ahora();
    el.textContent = resto > 0 ? duracion(resto) : 'caducado';
    el.classList.toggle('caducado', resto <= 0);
  });
}

function marcarOcupado() {
  document.body.toggleAttribute('aria-busy', estado.ocupado);
  $('#movil').classList.toggle('ocupado', estado.ocupado);
  ['#siguiente', '#atras', '#reiniciar', '#escenario', '#flujo'].forEach((s) => { if (estado.ocupado) $(s).disabled = true; });
  if (!estado.ocupado) { $('#reiniciar').disabled = false; $('#flujo').disabled = false; $('#escenario').disabled = estado.flujo.escenarios.length < 2; }
}

function mostrarFallo(e) {
  console.error(e);
  $('#paso-info').insertAdjacentHTML('beforeend', `<div class="aviso bad" role="alert">${icono('alerta')}<div><p class="aviso-titulo">Algo falló en la simulación</p><p>Prueba a reiniciar el flujo.</p></div></div>`);
}

// Cuenta las tareas en curso: un arranque que termina no libera la barra si otro sigue preparándose.
let tareas = 0;
async function conOcupado(f) {
  tareas++;
  estado.ocupado = true;
  marcarOcupado();
  try { await f(); } catch (e) { mostrarFallo(e); } finally { tareas--; estado.ocupado = tareas > 0; marcarOcupado(); }
}

// ---------- Portada ----------
// Resumen de «Los míos» con «Vaciar» y su confirmación (la guía no admite confirm() nativo).
function htmlMios(cartera) {
  const porEntidad = Object.values(ENTIDADES).map((e) => [e.nombre, cartera.filter((c) => c.banco === e.clave).length]).filter(([, n]) => n);
  return `<div class="mios">
    <span class="mios-rotulo">${icono('documento')}Tus consentimientos</span>
    ${cartera.length
      ? `<strong>${cartera.length}</strong><span class="dim">${escapar(porEntidad.map(([n, k]) => `${n} (${k})`).join(', '))}</span><button type="button" class="enlace" data-vaciar>Vaciar</button>`
      : '<span class="dim">Ninguno todavía: se crean con un alta o una actuación conjunta.</span>'}
    <div class="confirmar-vaciar" data-vaciar-confirmar hidden>
      <p>¿Borrar los consentimientos que has creado? Los de ejemplo no cambian.</p>
      <button class="btn btn-sm btn-peligro" type="button" data-vaciar-si>Borrar</button>
      <button class="btn btn-sm btn-ghost" type="button" data-vaciar-no>Cancelar</button>
    </div>
  </div>`;
}

const segOrigen = (n) => `<div class="seg" role="radiogroup" aria-label="Consentimientos de partida">
  <button type="button" role="radio" aria-checked="${estado.origen === 'ejemplo'}" data-origen="ejemplo">Ejemplo</button>
  <button type="button" role="radio" aria-checked="${estado.origen === 'mios'}" data-origen="mios">Los míos (${n})</button>
</div>`;

// Demo: en la portada solo se ofrece «Dar un consentimiento»; los demás grupos se muestran pendientes y
// deshabilitados (siguen disponibles desde la barra y por enlace). Para revertir, deja la lista vacía.
const GRUPOS_PENDIENTES = [];
const grupoPendiente = (grupo) => GRUPOS_PENDIENTES.includes(grupo);
const TAG_PENDIENTE = '<span class="tag-pendiente">Pendiente</span>';

function renderPortada() {
  const cartera = leerCartera();
  const errores = (f) => f.escenarios.length - 1;
  const fila = (f) => (grupoPendiente(f.grupo)
    ? `<li><button type="button" class="fila-opcion" disabled>
        <span class="fila-texto"><strong>${escapar(f.nombre)}</strong><span>${escapar(f.resumen)}</span></span>${TAG_PENDIENTE}
      </button></li>`
    : `<li><button type="button" class="fila-opcion" data-ir="${f.id}">
        <span class="fila-texto"><strong>${escapar(f.nombre)}</strong><span>${escapar(f.resumen)}</span></span>
        ${errores(f) ? `<span class="tag-errores">${errores(f)} ${errores(f) === 1 ? 'error' : 'errores'}</span>` : ''}${icono('derecha')}
      </button></li>`);
  const columna = (g) => `<section class="columna${grupoPendiente(g.id) ? ' pendiente' : ''}" aria-labelledby="g-${g.id}">
      <div class="columna-cab"><span class="columna-icono">${icono(g.icono)}</span><div><h2 id="g-${g.id}">${escapar(g.nombre)}${grupoPendiente(g.id) ? ` ${TAG_PENDIENTE}` : ''}</h2><p>${escapar(g.texto)}</p></div></div>
      ${grupoPendiente(g.id) ? '<p class="columna-nota">Disponible próximamente.</p>'
    : g.id === 'alta' ? '<p class="columna-nota">La entidad (banco, caja o financiera) se elige en el primer paso.</p>' : `<div class="columna-partida"><span>Partir de</span>${segOrigen(cartera.length)}</div>`}
      <ul class="filas">${FLUJOS.filter((f) => f.grupo === g.id).map(fila).join('')}</ul>
    </section>`;
  const total = Object.keys(ESCENARIOS).length - 1;
  const grupos = CONTROLES.map((c) => `<div class="errores-grupo"><p class="rotulo-barra">${escapar(c.nombre)}</p>${c.escenarios.map((id) => {
    const e = ESCENARIOS[id];
    const f = FLUJOS.find((x) => x.id === e.flujo);
    return grupoPendiente(f?.grupo)
      ? `<button type="button" class="escenario-ir" disabled><strong>${escapar(e.nombre)} ${TAG_PENDIENTE}</strong><span>${escapar(f?.nombre || '')} · ${escapar(e.esperado)}</span></button>`
      : `<button type="button" class="escenario-ir" data-escenario-ir="${id}"><strong>${escapar(e.nombre)}</strong><span>${escapar(f?.nombre || '')} · ${escapar(e.esperado)}</span></button>`;
  }).join('')}</div>`).join('');
  $('#portada').innerHTML = `<section class="hero">
      <p class="rotulo-barra">Sistema de Finanzas Abiertas del Perú · Perfil de seguridad FAPI 2.0</p>
      <h1>Recorre cada flujo de consentimiento, paso a paso</h1>
      <p class="hero-texto">Elige entre un banco, una caja y una financiera ficticios, cada uno con su propio servidor de autorización y sus datos, y recorre PAR, RAR y Grant Management viendo a la vez el móvil de la usuaria y cada mensaje técnico, con su comprobación y su capítulo. Los consentimientos que crees quedan guardados para consultarlos, ampliarlos o revocarlos después.</p>
      <ol class="como"><li><span>1</span>Elige una opción</li><li><span>2</span>Avanza con «Siguiente»</li><li><span>3</span>Pulsa un mensaje del diagrama para ver su detalle</li></ol>
      ${htmlMios(cartera)}
      <p class="enlace-apis">${icono('llave')}¿Integras una ERD o una EPD? <a href="apis.html">Explora y prueba las APIs</a></p>
    </section>
    <div class="columnas">${GRUPOS.map(columna).join('')}</div>
    <section class="dev" aria-labelledby="dev-titulo">
      <div class="dev-cab"><div><p class="rotulo-barra">Para desarrolladores</p><h2 id="dev-titulo">Prueba las APIs del perfil</h2></div><a class="btn btn-primary btn-sm" href="apis.html">Abrir la consola ${icono('derecha')}</a></div>
      <div class="dev-piezas">
        <div class="dev-pieza"><span class="columna-icono">${icono('pantalla')}</span><div><strong>Consola</strong><p>Los endpoints del AS, del RS y del Directorio como una colección. Invócalos contra el simulador: la consola firma las peticiones y simula el mTLS.</p></div></div>
        <div class="dev-pieza"><span class="columna-icono">${icono('documento')}</span><div><strong>Especificaciones</strong><p>OpenAPI 3.1 de cada API, con el YAML y la documentación interactiva, como en editor.swagger.io.</p></div></div>
        <div class="dev-pieza"><span class="columna-icono">${icono('copiar')}</span><div><strong>Descargas</strong><p>Colección y entorno de Postman de referencia, y los YAML de cada API.</p></div></div>
      </div>
    </section>
    <details class="errores">
      <summary>${icono('laboratorio')}<span><strong>Probar errores</strong><span>${total} escenarios que provocan un fallo y muestran la comprobación que lo detecta</span></span>${icono('derecha')}</summary>
      <div class="errores-rejilla">${grupos}</div>
    </details>`;
}

function mostrarPortada() {
  renderPortada();
  document.body.classList.add('en-portada');
  $('#portada').hidden = false;
  window.scrollTo(0, 0);
}

// Rutas: #inicio (o vacío) es la portada; #flujo/escenario abre el simulador.
function ruta() {
  const [h, e] = location.hash.slice(1).split('/');
  const id = h in ALIAS ? ALIAS[h] : h;
  if (!id || !FLUJOS.some((f) => f.id === id)) return mostrarPortada();
  return arrancar(id, e || 'normal');
}

function ir(id, escenario = 'normal') {
  const destino = `#${id}/${escenario}`;
  if (location.hash === destino) ruta(); else location.hash = destino;
}

// ---------- Flujos y escenarios ----------
function renderFlujos() {
  $('#flujo').innerHTML = GRUPOS.map((g) => `<optgroup label="${escapar(g.nombre)}">${FLUJOS.filter((f) => f.grupo === g.id).map((f) => `<option value="${f.id}"${f.id === estado.flujo.id ? ' selected' : ''}>${escapar(f.nombre)}</option>`).join('')}</optgroup>`).join('');
  $('#grupo').textContent = GRUPOS.find((g) => g.id === estado.flujo.grupo)?.nombre || '';
  const conErrores = estado.flujo.escenarios.length > 1;
  $('#escenario').innerHTML = conErrores
    ? estado.flujo.escenarios.map((id) => `<option value="${id}"${id === estado.escenario ? ' selected' : ''}>${escapar(ESCENARIOS[id].nombre)}</option>`).join('')
    : '<option>Sin errores (esta opción no tiene otros)</option>';
  $('#escenario').disabled = !conErrores;
  const aviso = $('#aviso-escenario');
  aviso.hidden = estado.escenario === 'normal';
  aviso.textContent = aviso.hidden ? '' : `Error: ${ESCENARIOS[estado.escenario].nombre}`;
  // Las opciones de gestión parten de los consentimientos de ejemplo o de los creados en el simulador.
  const cartera = leerCartera();
  if (!['ejemplo', 'mios'].includes(estado.origen)) estado.origen = 'ejemplo';
  $('#ajuste-origen').hidden = !estado.flujo.previo;
  document.querySelectorAll('#ajuste-origen [data-origen]').forEach((b) => {
    b.setAttribute('aria-checked', String(b.dataset.origen === estado.origen));
    if (b.dataset.origen === 'mios') b.textContent = `Los míos (${cartera.length})`;
  });
  const enEntidades = Object.values(ENTIDADES).map((e) => [e.nombre, cartera.filter((c) => c.banco === e.clave).length]).filter(([, n]) => n).map(([n, k]) => `${n} (${k})`).join(', ');
  $('#nota-origen').innerHTML = estado.origen === 'mios'
    ? (cartera.length ? `${escapar(enEntidades)} · <button type="button" class="enlace" data-vaciar>Vaciar</button>` : 'Aún no has creado ninguno: haz antes un alta.')
    : `Uno por entidad, autorizado hace ${ANTIGUEDAD_DIAS} días.`;
  $('#vaciar-confirmar').hidden = true;
  $('#posicion').textContent = estado.flujo.previo
    ? `Partir de: ${estado.origen === 'mios' ? `los míos (${cartera.length})` : 'ejemplo'}`
    : estado.flujo.sub;
}

function origenElegido() {
  if (!estado.flujo.previo) return null;
  return estado.origen === 'mios' ? { modo: 'mios', cartera: leerCartera() } : { modo: 'ejemplo' };
}

// Cada alta añade su consentimiento a «los míos»; las opciones que parten de ellos los actualizan.
// Con el banco en la nube el guardado tarda: la siguiente acción y la siguiente opción lo esperan,
// para no leer una cartera desactualizada ni copiar un mundo que ya se ha reiniciado.
let guardadoPendiente = Promise.resolve();
function guardarSiProcede(sim) {
  const { m, ctx } = sim;
  const alta = sim.flujo.grupo === 'alta';
  if (!alta && ctx.modoOrigen !== 'mios') return guardadoPendiente;
  guardadoPendiente = guardadoPendiente.then(async () => {
    try {
      if (await guardarEnCartera(m, ctx, { nuevo: alta })) renderFlujos();
    } catch (e) {
      console.warn('No se pudo guardar el consentimiento', e);
    }
  });
  return guardadoPendiente;
}

async function arrancar(flujoId, escenario = 'normal') {
  await guardadoPendiente;
  estado.flujo = FLUJOS.find((f) => f.id === flujoId) || FLUJOS[0];
  estado.escenario = estado.flujo.escenarios.includes(escenario) ? escenario : 'normal';
  estado.sel = null;
  history.replaceState(null, '', `#${estado.flujo.id}/${estado.escenario}`);
  document.body.classList.remove('en-portada');
  $('#portada').hidden = true;
  renderFlujos();
  $('#movil').innerHTML = '<div class="movil cargando"><p>Preparando claves y participantes…</p></div>';
  const sim = new Simulacion(estado.flujo, estado.escenario, origenElegido());
  estado.sim = sim;
  await conOcupado(() => sim.iniciar());
  // Si mientras se preparaba se eligió otra opción (lento con las entidades en la nube), este arranque ya no pinta.
  if (estado.sim !== sim) return;
  renderPaso();
  programar();
}

async function accion(nombre, arg) {
  if (estado.ocupado) return;
  if (nombre === 'reiniciar') return arrancar(estado.flujo.id, estado.escenario);
  if (nombre === 'inicio') { location.hash = '#inicio'; return; }
  if (!estado.sim.tieneAccion(nombre)) return;
  await conOcupado(async () => {
    await guardadoPendiente;
    await estado.sim.ejecutar(nombre, arg);
  });
  renderPaso();
  programar();
  guardarSiProcede(estado.sim);
}

// ---------- Eventos ----------
registro.escuchar((e) => { estado.sel = e.id; programar(); });

document.addEventListener('click', (ev) => {
  const a = ev.target.closest('[data-accion]');
  if (a && !a.disabled && !a.closest('.en-espera')) { accion(a.dataset.accion, a.dataset.arg); return; }
  const m = ev.target.closest('[data-entrada]');
  if (m) {
    estado.sel = Number(m.dataset.entrada);
    if (m.closest('#inspector')) estado.pestana = 'mensaje';
    programar();
    return;
  }
  const op = ev.target.closest('[data-ir]');
  if (op) { ir(op.dataset.ir); return; }
  const esc = ev.target.closest('[data-escenario-ir]');
  if (esc) { ir(ESCENARIOS[esc.dataset.escenarioIr].flujo, esc.dataset.escenarioIr); return; }
  const t = ev.target.closest('[data-pestana], [data-pestana-ir]');
  if (t) { estado.pestana = t.dataset.pestana || t.dataset.pestanaIr; guardarPrefs({ pestana: estado.pestana }); renderInspector(); }
});

$('#siguiente').addEventListener('click', () => { const p = principalDe(estado.sim); if (p) accion(p); });
$('#atras').addEventListener('click', () => conOcupado(() => estado.sim.atras()).then(() => { renderPaso(); programar(); }));
$('#reiniciar').addEventListener('click', () => accion('reiniciar'));
$('#inicio').addEventListener('click', () => accion('inicio'));
$('#flujo').addEventListener('change', (e) => ir(e.target.value));
window.addEventListener('hashchange', ruta);
$('#escenario').addEventListener('change', (e) => { abrirAjustes(false); arrancar(estado.flujo.id, e.target.value); });

// ---------- Ajustes, partida y «Vaciar» ----------
const enPortada = () => document.body.classList.contains('en-portada');
function abrirAjustes(abrir) {
  $('#panel-ajustes').hidden = !abrir;
  $('#ajustes').setAttribute('aria-expanded', String(abrir));
}
$('#ajustes').addEventListener('click', () => abrirAjustes($('#panel-ajustes').hidden));
document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !$('#panel-ajustes').hidden) { abrirAjustes(false); $('#ajustes').focus(); } });
document.addEventListener('click', (e) => {
  if (!$('#panel-ajustes').hidden && !e.target.closest('.ajustes')) abrirAjustes(false);
  const o = e.target.closest('[data-origen]');
  if (o && o.dataset.origen !== estado.origen) {
    estado.origen = o.dataset.origen;
    guardarPrefs({ origen: estado.origen });
    if (enPortada()) renderPortada(); else { abrirAjustes(false); arrancar(estado.flujo.id, estado.escenario); }
    return;
  }
  const b = e.target.closest('[data-banco]');
  if (b && (b.dataset.banco === 'nube') !== nube.activa) { preferirModo(b.dataset.banco); location.reload(); return; }
  const contenedor = e.target.closest('.mios, #ajuste-origen');
  const confirmar = contenedor?.querySelector('.confirmar-vaciar');
  if (e.target.closest('[data-vaciar]') && confirmar) { confirmar.hidden = false; confirmar.querySelector('.btn-peligro').focus(); return; }
  if (e.target.closest('[data-vaciar-no], #vaciar-no') && confirmar) { confirmar.hidden = true; return; }
  if (e.target.closest('[data-vaciar-si], #vaciar-si')) {
    vaciarCartera();
    if (enPortada()) renderPortada(); else { abrirAjustes(false); arrancar(estado.flujo.id, estado.escenario); }
  }
});
$('#modo').addEventListener('click', () => {
  const activo = document.body.classList.toggle('presentacion');
  $('#modo').setAttribute('aria-pressed', String(activo));
  guardarPrefs({ presentacion: activo });
});

document.addEventListener('keydown', (e) => {
  if (document.body.classList.contains('en-portada') || e.target.closest('input, select, textarea') || e.altKey || e.ctrlKey || e.metaKey) return;
  if (e.key === 'ArrowRight' && !$('#siguiente').disabled) $('#siguiente').click();
  if (e.key === 'ArrowLeft' && !$('#atras').disabled) $('#atras').click();
});

// El panel «Estado y relojes» se repinta cada segundo: los desplegables recuerdan si estaban abiertos.
$('#inspector').addEventListener('toggle', (ev) => {
  const id = ev.target.dataset?.abierto;
  if (id) ev.target.open ? estado.abiertos.add(id) : estado.abiertos.delete(id);
}, true);

setInterval(() => {
  actualizarCuentas();
  if (estado.pestana === 'estado' && !estado.ocupado) renderInspector();
}, 1000);

// ---------- Inicio ----------
pintarCarriles();
const prefs = leerPrefs();
estado.pestana = prefs.pestana || 'mensaje';
estado.origen = prefs.origen === 'mios' ? 'mios' : 'ejemplo';
if (prefs.presentacion) { document.body.classList.add('presentacion'); $('#modo').setAttribute('aria-pressed', 'true'); }
$('#modo').insertAdjacentHTML('afterbegin', icono('pantalla'));
$('#atras').insertAdjacentHTML('afterbegin', icono('izquierda'));
$('#siguiente').insertAdjacentHTML('beforeend', icono('derecha'));
$('#reiniciar').insertAdjacentHTML('afterbegin', icono('reiniciar'));
$('#inicio').insertAdjacentHTML('afterbegin', icono('izquierda'));
$('#ajustes').insertAdjacentHTML('afterbegin', icono('llave'));
$('#enlace-apis').insertAdjacentHTML('afterbegin', icono('llave'));

// ---------- Banco en la nube o en local ----------
function pintarModo() {
  const b = $('#modo-banco');
  b.hidden = false;
  b.classList.toggle('nube', nube.activa);
  b.innerHTML = `${icono(nube.activa ? 'escudo' : 'movil')}<span>${nube.activa ? 'Entidades en la nube' : 'Entidades en este navegador'}</span>`;
  document.querySelectorAll('[data-banco]').forEach((x) => x.setAttribute('aria-checked', String((x.dataset.banco === 'nube') === nube.activa)));
  b.title = nube.activa
    ? 'El AS y el RS de las tres entidades se ejecutan en una Edge Function de Supabase, con sus claves privadas fuera del navegador. Pulsa para ejecutarlo todo en este navegador.'
    : `Todo se ejecuta en este navegador${nube.motivo ? ` (${nube.motivo})` : ''}. Pulsa para ejecutar las entidades en la nube.`;
}

$('#modo-banco').addEventListener('click', () => {
  preferirModo(nube.activa ? 'local' : 'nube');
  location.reload();
});
$('#usar-local').addEventListener('click', () => { preferirModo('local'); location.reload(); });

async function iniciar() {
  const esperar = modoPreferido() !== 'local';
  document.body.classList.toggle('conectando', esperar);
  $('#conexion').hidden = !esperar;
  await conectar({ captcha: $('#captcha') });
  $('#conexion').hidden = true;
  document.body.classList.remove('conectando');
  pintarModo();
  ruta();
}
iniciar();
