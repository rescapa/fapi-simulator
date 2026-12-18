// Fachada del banco (AS y RS de la EPD): la misma interfaz tanto si el banco corre en el
// navegador (modo local) como en la Edge Function de Supabase (banco en la nube).
import * as S from './sfa.js';
import { nube, peticion, llamar } from './nube.js';
import { importarClave, exportarPublica, exportarPrivada } from './cripto.js';

const OPERACIONES = [
  'par', 'autorizar', 'autenticar', 'decidir', 'token', 'llamarRS', 'consultarGrant', 'revocarGrant', 'listarGrants', 'historialGrant',
  'avisarApoderados', 'autenticarFirmante', 'rechazarFirma', 'caducarConjunta', 'firmar', 'consultarPreGrant', 'metadatos',
  'accederBancaEPD', 'consultarDesdeEPD', 'revocarDesdeEPD', 'sembrarOtrasERD', 'olvidarUltimo', 'elegirEntidad'
];

export const AS = Object.fromEntries(OPERACIONES.map((op) => [
  op, async (m, ...args) => (m.nube ? llamar(m, op, args) : S[op](m, ...args))
]));

// Operaciones que solo existen con el banco en la nube.
export const invitar = (m, sesionId) => llamar(m, 'invitar', [sesionId]);
export const refrescar = (m) => llamar(m, 'estado', []);

// ---------- Claves ----------
// Las de Finanzia (ERD) se conservan en este navegador: así un consentimiento guardado sigue
// ligado al mismo certificado (cnf) aunque se recargue la página. Son ficticias.
const CLAVES_ERD = 'fapi-simulador-erd';
let erd = null;
async function clavesERD() {
  if (erd) return erd;
  try {
    const g = JSON.parse(localStorage.getItem(CLAVES_ERD));
    if (g?.jwk?.kid === S.KID_ERD) erd = { erd: await importarClave(g.jwk), huellaErd: g.huellaErd, huellaOtro: g.huellaOtro };
  } catch { /* se generan de nuevo */ }
  if (!erd) {
    erd = await S.clavesERD();
    try {
      localStorage.setItem(CLAVES_ERD, JSON.stringify({ jwk: await exportarPrivada(erd.erd), huellaErd: erd.huellaErd, huellaOtro: erd.huellaOtro }));
    } catch { /* sin almacenamiento: claves de un solo uso */ }
  }
  return erd;
}

let asLocal = null;

// Crea el mundo de una simulación. Con el banco en la nube, reutiliza la fila anterior
// de la misma pestaña (Reiniciar y Anterior no dejan mundos huérfanos).
export async function nuevoMundo(escenario, opciones = {}, anterior = null) {
  const k = await clavesERD();
  if (!nube.activa) {
    asLocal ||= await S.clavesAS();
    return S.crearMundo(escenario, opciones, { ...k, as: asLocal });
  }
  const m = await S.crearMundo(escenario, opciones, { ...k, as: nube.clavesAS });
  const d = await peticion({
    op: 'crear', mundo: anterior,
    args: { escenario, opciones, erd: await exportarPublica(k.erd), huellaErd: k.huellaErd, huellaOtro: k.huellaOtro }
  });
  m.nube = { id: d.mundo };
  S.restaurar(m, d.estado);
  return m;
}

// ---------- Mis consentimientos (cartera) ----------
// Cada alta (o actuación conjunta) añade uno, en cualquier entidad; ampliar, reemplazar y revocar
// actualizan el suyo. Cada entrada guarda el estado del AS en el que vive su grant: en local, en
// este navegador; en la nube, como copia del mundo en Supabase.
const CARTERA = 'fapi-simulador-cartera';
const MAX_CARTERA = 12;
const modoActual = () => (nube.activa ? 'nube' : 'local');

function leerTodo() {
  try { localStorage.removeItem('fapi-simulador-propio'); } catch { /* versión anterior: un solo consentimiento */ }
  try { return JSON.parse(localStorage.getItem(CARTERA)) || []; } catch { return []; }
}
function escribirTodo(lista) {
  try { localStorage.setItem(CARTERA, JSON.stringify(lista)); return true; } catch { return false; }
}

export function leerCartera() {
  return leerTodo().filter((e) => e.modo === modoActual()).sort((a, b) => b.creado - a.creado);
}

export function vaciarCartera() {
  escribirTodo(leerTodo().filter((e) => e.modo !== modoActual()));
}

const firmaDe = (g, ctx) => `${S.estadoGrant(g)}|${g.historial.length}|${g.id === ctx.tokens?.grantId ? `${ctx.tokens.access}|${ctx.tokens.refresh}` : ''}`;

// nuevo: el grant de ctx.tokens se añade si aún no está (alta). Los demás grants de la cartera que
// existan en este mundo y hayan cambiado se actualizan (por ejemplo, una revocación desde la banca).
export async function guardarEnCartera(m, ctx, { nuevo = false } = {}) {
  const todos = leerTodo();
  const mios = todos.filter((e) => e.modo === modoActual());
  const gid = ctx.tokens?.grantId;
  const cambios = [];
  for (const g of m.as.grants.values()) {
    const e = mios.find((x) => x.id === g.id);
    if (!e && !(nuevo && g.id === gid && ctx.tokens.refresh)) continue;
    const firma = firmaDe(g, ctx);
    if (e?.firma === firma) continue;
    cambios.push({ g, e, firma });
  }
  if (!cambios.length) return null;

  let mundo = null;
  let serial = null;
  if (m.nube) {
    const enUso = mios.map((e) => e.mundo).filter(Boolean);
    mundo = (await llamar(m, 'guardar', [enUso])).guardado;
  } else {
    serial = S.serializar(m);
  }
  for (const { g, e, firma } of cambios) {
    const entrada = {
      ...(e || {}), id: g.id, modo: modoActual(), banco: e?.banco || m.banco, perfil: e?.perfil || S.perfil(m),
      estadoGrant: S.estadoGrant(g), creado: g.creado, validTo: g.validTo, firma, guardado: Date.now(),
      ...(m.nube ? { mundo, serial: undefined } : { serial, mundo: undefined })
    };
    if (g.id === gid) Object.assign(entrada, { tokens: ctx.tokens, seleccion: [...ctx.seleccion] });
    const i = todos.findIndex((x) => x.id === g.id && x.modo === entrada.modo);
    if (i >= 0) todos[i] = entrada;
    else todos.push(entrada);
  }
  // Como mucho MAX_CARTERA por modo: se descartan los más antiguos.
  const actuales = todos.filter((e) => e.modo === modoActual()).sort((a, b) => b.creado - a.creado);
  const sobran = new Set(actuales.slice(MAX_CARTERA).map((e) => e.id));
  escribirTodo(todos.filter((e) => e.modo !== modoActual() || !sobran.has(e.id)));
  return cambios.length;
}

// Restaura el mundo de un consentimiento de la cartera (opciones de gestión desde Finanzia).
export async function partirDePropio(m, p) {
  if (m.nube) await llamar(m, 'copiar', [p.mundo]);
  else S.restaurar(m, structuredClone(p.serial));
}

// Une en este mundo los consentimientos de la cartera (la banca de una entidad).
export async function combinarCartera(m, entradas) {
  if (!entradas.length) return;
  if (m.nube) await llamar(m, 'combinar', [entradas.map((e) => ({ mundo: e.mundo, grantId: e.id }))]);
  else S.combinar(m, entradas.map((e) => ({ estado: e.serial, grantId: e.id })));
}
