// Conexión con el banco en la nube (Supabase): sesión anónima protegida con Turnstile,
// llamadas a la Edge Function «banco» y avisos en tiempo real de otros dispositivos.
// Sin configuración o sin conexión, el simulador funciona entero en el navegador.
import { NUBE } from '../config.js';
import { registro } from './registro.js';
import { reloj } from './reloj.js';
import { importarClave } from './cripto.js';
import { restaurar } from './sfa.js';
import { CLAVES_ENTIDAD, kidAS } from './entidades.js';

const SUPABASE_JS = 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/+esm';
const TURNSTILE = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';
const PREFERENCIA = 'fapi-simulador-modo';

export const nube = { activa: false, estado: 'local', motivo: '', clavesAS: null };
let cliente = null;

export const funcion = (ruta = '') => `${NUBE.url}/functions/v1/banco${ruta}`;
export const modoPreferido = () => { try { return localStorage.getItem(PREFERENCIA) || 'nube'; } catch { return 'nube'; } };
export function preferirModo(modo) { try { localStorage.setItem(PREFERENCIA, modo); } catch { /* sin almacenamiento */ } }

function cargarScript(src) {
  return new Promise((ok, ko) => {
    if (document.querySelector(`script[src="${src}"]`)) { ok(); return; }
    const s = Object.assign(document.createElement('script'), { src, async: true });
    s.onload = ok;
    s.onerror = () => ko(new Error('No se pudo cargar Turnstile'));
    document.head.append(s);
  });
}

// Turnstile solo se muestra si Cloudflare necesita interacción; normalmente resuelve solo.
async function resolverCaptcha(contenedor) {
  await cargarScript(TURNSTILE);
  return new Promise((ok, ko) => {
    // Si Turnstile no resuelve ni pide interacción en 12 s, se intenta sin token: Supabase solo lo
    // aceptará si la protección CAPTCHA no está activada; si lo está, el simulador sigue en local.
    const espera = setTimeout(() => ok(null), 12000);
    window.turnstile.render(contenedor, {
      sitekey: NUBE.turnstile, language: 'es', appearance: 'interaction-only',
      'before-interactive-callback': () => clearTimeout(espera),
      callback: (t) => { clearTimeout(espera); ok(t); },
      'error-callback': () => ko(new Error('La verificación de Turnstile falló')),
      'expired-callback': () => ko(new Error('La verificación de Turnstile caducó'))
    });
  });
}

const conLimite = (p, ms, texto) => Promise.race([p, new Promise((_, ko) => setTimeout(() => ko(new Error(texto)), ms))]);

// Prepara la sesión anónima y la clave pública del AS. Si algo falla, el simulador sigue en local.
export async function conectar({ captcha, invitado = false } = {}) {
  if (!NUBE?.url || (!invitado && modoPreferido() === 'local')) {
    Object.assign(nube, { activa: false, estado: 'local', motivo: NUBE?.url ? 'Elegiste el modo local' : 'Sin configuración de Supabase' });
    return nube;
  }
  try {
    nube.estado = 'conectando';
    const { createClient } = await conLimite(import(SUPABASE_JS), 15000, 'No se pudo cargar supabase-js');
    cliente ||= createClient(NUBE.url, NUBE.clave, { auth: { persistSession: true, autoRefreshToken: true, storageKey: 'fapi-simulador-sesion' } });
    let { data: { session } } = await cliente.auth.getSession();
    // Una sesión guardada puede pertenecer a un usuario anónimo ya borrado por la limpieza periódica.
    if (session && (await cliente.auth.getUser()).error) {
      await cliente.auth.signOut({ scope: 'local' });
      session = null;
    }
    if (!session) {
      const captchaToken = await resolverCaptcha(captcha);
      const r = await cliente.auth.signInAnonymously(captchaToken ? { options: { captchaToken } } : {});
      if (r.error) throw r.error;
    }
    const jwks = await conLimite(fetch(funcion('/jwks')).then((r) => r.json()), 15000, 'El banco en la nube no responde');
    // Una clave por entidad: el kid identifica a qué AS pertenece.
    const claves = {};
    for (const c of CLAVES_ENTIDAD) {
      const jwk = jwks.keys.find((k) => k.kid === kidAS(c));
      if (!jwk) throw new Error(`El banco en la nube no publica la clave de ${c}`);
      claves[c] = await importarClave(jwk);
    }
    nube.clavesAS = claves;
    Object.assign(nube, { activa: true, estado: 'nube', motivo: '' });
  } catch (e) {
    Object.assign(nube, { activa: false, estado: 'local', motivo: e.message || String(e) });
  }
  return nube;
}

async function token() {
  const { data: { session } } = await cliente.auth.getSession();
  if (!session) throw new Error('La sesión con el banco en la nube ha caducado. Recarga la página.');
  return session.access_token;
}

export async function peticion(cuerpo) {
  const r = await fetch(funcion(), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', apikey: NUBE.clave, Authorization: `Bearer ${await token()}` },
    body: JSON.stringify(cuerpo)
  });
  const d = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(`Banco en la nube: ${d.error || r.status}`);
  return d;
}

// Lo que el AS anotó en el servidor pasa al registro local (diagrama e inspector).
export function importarEntradas(entradas = []) {
  for (const { id, paso, hora, ...e } of entradas) registro.añadir(e);
}

// Ejecuta una operación del AS o del RS en la nube y refleja su estado en el navegador.
export async function llamar(m, op, args) {
  const d = await peticion({ op, mundo: m.nube.id, args, desfase: reloj.desfase() });
  importarEntradas(d.entradas);
  if (d.estado) restaurar(m, d.estado);
  return d.resultado;
}

// Avisos de lo que hacen otros dispositivos (por ejemplo, la firma de Jorge en su móvil).
// Realtime no reenvía lo que se perdió mientras la conexión estaba caída (pantalla bloqueada, cambio de red,
// pestaña en segundo plano), así que además se leen las acciones pendientes de la tabla: al suscribirse (y al
// volver a hacerlo), al volver la pestaña a primer plano, al recuperar la red y cada 10 s. Cada acción se
// entrega una sola vez, en orden.
export function escucharMundo(id, alRecibir) {
  let ultimo = 0;
  let activo = true;
  const entregar = (fila) => {
    if (!activo || !fila || fila.id <= ultimo) return;
    ultimo = fila.id;
    alRecibir(fila);
  };
  // Si se pide otra lectura mientras hay una en curso, se repite al terminar (la acción nueva puede no estar en ella).
  let leyendo = null;
  let repetir = false;
  const ponerseAlDia = () => {
    if (leyendo) { repetir = true; return leyendo; }
    leyendo = (async () => {
      do {
        repetir = false;
        try {
          const { data } = await cliente.from('acciones').select('*').eq('mundo', id).gt('id', ultimo).order('id');
          (data || []).forEach(entregar);
        } catch { /* sin red: se reintenta en la siguiente ocasión */ }
      } while (repetir && activo);
      leyendo = null;
    })();
    return leyendo;
  };
  const canal = cliente.channel(`mundo-${id}`)
    // El aviso de Realtime solo dispara la lectura: así las acciones llegan completas y en orden aunque
    // alguna anterior se haya perdido (los id son globales, no consecutivos por mundo).
    .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'acciones', filter: `mundo=eq.${id}` }, () => ponerseAlDia())
    .subscribe((estado) => { if (estado === 'SUBSCRIBED') ponerseAlDia(); });
  const alVolver = () => { if (document.visibilityState === 'visible') ponerseAlDia(); };
  document.addEventListener('visibilitychange', alVolver);
  window.addEventListener('online', ponerseAlDia);
  const sondeo = setInterval(ponerseAlDia, 10000);
  return () => {
    activo = false;
    clearInterval(sondeo);
    document.removeEventListener('visibilitychange', alVolver);
    window.removeEventListener('online', ponerseAlDia);
    cliente.removeChannel(canal);
  };
}
