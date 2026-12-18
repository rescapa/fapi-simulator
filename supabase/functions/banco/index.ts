// @ts-nocheck
// Entidades (EPD) en la nube: Authorization Server y Resource Server de Banco Andino, Caja Sol y
// Financiera Inti (ficticias).
// Ejecuta el mismo core/sfa.js que el modo local, pero con la clave privada del AS en un secreto
// (AS_JWK) y el estado de cada simulación («mundo») guardado en Postgres.
// Los ficheros de _shared/core los copia supabase/desplegar.mjs desde core/.
import { createClient } from 'npm:@supabase/supabase-js@2';
import * as S from '../_shared/core/sfa.js';
import { registro } from '../_shared/core/registro.js';
import { reloj } from '../_shared/core/reloj.js';
import { importarClave, exportarPublica } from '../_shared/core/cripto.js';
import { aleatorio, b64url, sha256 } from '../_shared/core/util.js';
import { CLAVES_ENTIDAD, entidad } from '../_shared/core/entidades.js';

const secreta = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')
  || Object.values(JSON.parse(Deno.env.get('SUPABASE_SECRET_KEYS') || '{}'))[0];
const db = createClient(Deno.env.get('SUPABASE_URL'), secreta, { auth: { persistSession: false, autoRefreshToken: false } });

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, apikey, content-type, x-client-info',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS'
};
const json = (d, status = 200) => new Response(JSON.stringify(d), { status, headers: { ...CORS, 'Content-Type': 'application/json' } });

class Fallo extends Error {
  constructor(estado, codigo) { super(codigo); this.estado = estado; }
}

const MAX_CUERPO = 256_000;
const MAX_ESTADO = 2_000_000;
const MAX_MUNDOS = 30;
const MAX_DESFASE = 400 * 86400_000;

// Operaciones del propietario: las mismas de core/banco.js.
const PROPIETARIO = new Set([
  'par', 'autorizar', 'autenticar', 'decidir', 'token', 'llamarRS', 'consultarGrant', 'revocarGrant', 'listarGrants', 'historialGrant',
  'avisarApoderados', 'autenticarFirmante', 'rechazarFirma', 'caducarConjunta', 'firmar', 'consultarPreGrant', 'metadatos',
  'accederBancaEPD', 'consultarDesdeEPD', 'revocarDesdeEPD', 'sembrarOtrasERD', 'olvidarUltimo',
  'elegirEntidad', 'estado', 'invitar', 'guardar', 'copiar', 'combinar'
]);
// Operaciones del segundo apoderado desde su propio móvil, con el enlace de invitación.
const FIRMANTE = { nombre: 'Jorge Paz', dni: '40112233' };
const INVITADO = new Set(['firmante:ver', 'firmante:autenticar', 'firmante:firmar', 'firmante:rechazar']);

// AS_JWK: { andino: jwk, sol: jwk, inti: jwk }, una clave privada ES256 por entidad.
let clavesAS = null;
async function as() {
  if (clavesAS) return clavesAS;
  const secretos = JSON.parse(Deno.env.get('AS_JWK'));
  const k = {};
  for (const c of CLAVES_ENTIDAD) {
    if (!secretos[c]) throw new Error(`Falta la clave del AS de ${c} en AS_JWK`);
    k[c] = await importarClave(secretos[c]);
  }
  return (clavesAS = k);
}

async function construir(cfg) {
  return S.crearMundo(cfg.escenario, cfg.opciones, {
    erd: await importarClave(cfg.erd), as: await as(), huellaErd: cfg.huellaErd, huellaOtro: cfg.huellaOtro
  });
}

const HUELLA = /^[A-Za-z0-9_-]{43}$/;

async function crear(uid, anterior, a = {}) {
  const e = a.erd || {};
  const valido = /^[a-z-]{1,40}$/.test(a.escenario || '') && HUELLA.test(a.huellaErd || '') && HUELLA.test(a.huellaOtro || '')
    && e.kty === 'RSA' && e.alg === 'PS256' && e.kid === S.KID_ERD && typeof e.n === 'string' && e.n.length < 1024 && e.e === 'AQAB';
  if (!valido) throw new Fallo(400, 'mundo_no_valido');
  const cfg = {
    escenario: a.escenario, opciones: { conjunta: !!a.opciones?.conjunta },
    erd: { kty: e.kty, n: e.n, e: e.e, alg: e.alg, kid: e.kid },
    huellaErd: a.huellaErd, huellaOtro: a.huellaOtro, desfase: 0
  };
  const m = await construir(cfg);
  const fila = {
    propietario: uid, config: cfg, estado: S.serializar(m), version: 0,
    invitacion: null, invitacion_sesion: null, actualizado: new Date().toISOString()
  };
  let id = null;
  if (anterior) {
    const { data } = await db.from('mundos').update(fila).eq('id', anterior).eq('propietario', uid).select('id');
    id = data?.[0]?.id;
    if (id) await db.from('acciones').delete().eq('mundo', id);
  }
  if (!id) {
    const { data, error } = await db.from('mundos').insert(fila).select('id').single();
    if (error) throw new Fallo(500, error.message);
    id = data.id;
    // Cada sesión conserva como mucho MAX_MUNDOS simulaciones.
    const { data: viejos } = await db.from('mundos').select('id').eq('propietario', uid).is('config->guardado', null)
      .order('actualizado', { ascending: false }).range(MAX_MUNDOS, MAX_MUNDOS + 50);
    if (viejos?.length) await db.from('mundos').delete().in('id', viejos.map((x) => x.id));
  }
  return { mundo: id, estado: fila.estado };
}

// Lo que ve Jorge en su móvil: la misma solicitud que vio Lucía, sin tokens ni códigos.
function vistaFirmante(m, s) {
  if (!s?.conjunta) throw new Fallo(404, 'solicitud_inexistente');
  return {
    erd: 'Finanzia (ficticia)', empresa: 'Comercial Lima SAC (ficticia)',
    entidad: { clave: m.banco, nombre: entidad(m.banco).nombre, ficticio: entidad(m.banco).ficticio },
    authorization_details: s.solicitud.authorization_details, identificadores: s.identificadores,
    firmantes: s.conjunta.firmantes.map(({ nombre, firmo, rechazo, hora, canal }) => ({ nombre, firmo, rechazo, hora, canal })),
    plazo: s.conjunta.plazo, resuelta: !!s.resuelta, ahora: reloj.ahora()
  };
}

async function operar(uid, { op, mundo, args = [], desfase, invitacion }) {
  const invitado = INVITADO.has(op);
  if (!invitado && !PROPIETARIO.has(op)) throw new Fallo(400, 'operacion_desconocida');
  if (!Array.isArray(args)) throw new Fallo(400, 'args_no_valido');

  for (let intento = 0; intento < 3; intento++) {
    const { data: fila } = await db.from('mundos').select('*').eq('id', mundo).maybeSingle();
    if (!fila) throw new Fallo(404, 'mundo_inexistente');
    if (invitado) {
      const ok = fila.invitacion && typeof invitacion === 'string' && b64url(await sha256(invitacion)) === fila.invitacion;
      if (!ok) throw new Fallo(403, 'invitacion_no_valida');
    } else if (fila.propietario !== uid) {
      throw new Fallo(403, 'sin_permiso');
    }

    const cfg = fila.config;
    if (!invitado && Number.isFinite(desfase)) cfg.desfase = Math.max(-MAX_DESFASE, Math.min(MAX_DESFASE, desfase));
    const m = S.restaurar(await construir(cfg), fila.estado);
    reloj.reiniciar();
    reloj.avanzar(cfg.desfase / 1000);
    registro.limpiar();
    registro.silenciar(false);
    registro.paso('');

    const cambios = {};
    let resultado = null;
    let completo = null;
    const sid = fila.invitacion_sesion;
    if (invitado) {
      const s = m.as.sesiones.get(sid);
      if (!s?.conjunta) throw new Fallo(404, 'solicitud_inexistente');
      // Firmar o rechazar exige que Jorge se haya autenticado antes en su móvil (Cap. 8.8).
      if (/firmar|rechazar/.test(op) && !s.resuelta && s.conjunta.autenticado !== FIRMANTE.nombre) throw new Fallo(403, 'firmante_sin_autenticar');
    }
    switch (op) {
      case 'estado':
        return { resultado: null, entradas: [], estado: fila.estado };
      case 'invitar': {
        if (!m.as.sesiones.get(args[0])?.conjunta) throw new Fallo(400, 'sin_actuacion_conjunta');
        const token = b64url(aleatorio(24));
        Object.assign(cambios, { invitacion: b64url(await sha256(token)), invitacion_sesion: args[0] });
        resultado = { invitacion: token };
        break;
      }
      // «Mi consentimiento»: copia del mundo tras el alta, para partir de él en otras opciones.
      case 'guardar': {
        // args[0]: copias que la cartera del navegador sigue usando. Las demás se borran pasada
        // una hora (una simulación en curso puede estar partiendo de ellas).
        const enUso = new Set((Array.isArray(args[0]) ? args[0] : []).filter((x) => typeof x === 'string').slice(0, 50));
        const { data: copia, error } = await db.from('mundos')
          .insert({ propietario: uid, config: { ...cfg, guardado: true }, estado: S.serializar(m), version: 0 }).select('id').single();
        if (error) throw new Fallo(500, error.message);
        const hace1h = new Date(Date.now() - 3600_000).toISOString();
        const { data: viejas } = await db.from('mundos').select('id').eq('propietario', uid).not('config->guardado', 'is', null)
          .lt('actualizado', hace1h).limit(100);
        const borrar = (viejas || []).map((x) => x.id).filter((id) => !enUso.has(id));
        if (borrar.length) await db.from('mundos').delete().in('id', borrar);
        return { resultado: { guardado: copia.id }, entradas: [] };
      }
      case 'copiar': {
        const { data: origen } = await db.from('mundos').select('id, propietario, estado').eq('id', args[0]).maybeSingle();
        if (!origen || origen.propietario !== uid) throw new Fallo(404, 'consentimiento_no_encontrado');
        await db.from('mundos').update({ actualizado: new Date().toISOString() }).eq('id', origen.id);
        S.restaurar(m, origen.estado);
        break;
      }
      // La banca de una entidad: une los grants de varios consentimientos guardados.
      case 'combinar': {
        const lista = (Array.isArray(args[0]) ? args[0] : []).slice(0, 20);
        const ids = lista.map((x) => x?.mundo).filter((x) => typeof x === 'string');
        const { data: filas } = ids.length ? await db.from('mundos').select('id, propietario, estado').in('id', ids).eq('propietario', uid) : { data: [] };
        const porId = new Map((filas || []).map((f) => [f.id, f]));
        resultado = S.combinar(m, lista.filter((x) => porId.has(x.mundo)).map((x) => ({ estado: porId.get(x.mundo).estado, grantId: x.grantId })));
        if (filas?.length) await db.from('mundos').update({ actualizado: new Date().toISOString() }).in('id', filas.map((f) => f.id));
        break;
      }
      case 'firmante:ver':
        return { resultado: vistaFirmante(m, m.as.sesiones.get(sid)) };
      case 'firmante:autenticar': {
        if (m.as.sesiones.get(sid)?.resuelta) { resultado = { resuelta: true }; break; }
        const enPlazo = S.autenticarFirmante(m, sid, FIRMANTE.nombre, FIRMANTE.dni);
        completo = enPlazo ? { autenticado: true } : await S.caducarConjunta(m, sid);
        resultado = { autenticado: enPlazo };
        break;
      }
      case 'firmante:firmar':
        completo = await S.firmar(m, sid, FIRMANTE.nombre);
        resultado = { firmado: !completo.resuelta, completa: completo.preGrant === 'Authorised', resuelta: !!completo.resuelta };
        break;
      case 'firmante:rechazar':
        completo = await S.rechazarFirma(m, sid, FIRMANTE.nombre);
        resultado = { rechazado: !completo.resuelta, resuelta: !!completo.resuelta };
        break;
      default:
        resultado = await S[op](m, ...args);
    }

    const entradas = registro.todas();
    const estado = S.serializar(m);
    if (JSON.stringify(estado).length > MAX_ESTADO) throw new Fallo(413, 'estado_demasiado_grande');
    const { data: guardado } = await db.from('mundos')
      .update({ config: cfg, estado, version: fila.version + 1, actualizado: new Date().toISOString(), ...cambios })
      .eq('id', mundo).eq('version', fila.version).select('id');
    if (!guardado?.length) continue; // Otro dispositivo escribió a la vez: se repite sobre el estado nuevo.

    if (invitado) {
      // Lucía (propietaria) lo recibe por Realtime con el resultado completo (JARM incluido).
      await db.from('acciones').insert({ mundo, propietario: fila.propietario, dispositivo: 'firmante', op, resultado: completo, entradas });
      const s = m.as.sesiones.get(sid);
      return { resultado: { ...resultado, vista: s?.conjunta ? vistaFirmante(m, s) : null } };
    }
    return { resultado, entradas, estado };
  }
  throw new Fallo(409, 'conflicto');
}

// Las simulaciones comparten los módulos core (registro y reloj son únicos): se ejecutan de una en una.
let cola = Promise.resolve();
function enSerie(f) {
  const p = cola.then(f, f);
  cola = p.catch(() => {});
  return p;
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
  const url = new URL(req.url);
  try {
    if (req.method === 'GET' && url.pathname.endsWith('/jwks')) {
      const k = await as();
      return json({ keys: await Promise.all(CLAVES_ENTIDAD.map((c) => exportarPublica(k[c]))) });
    }
    if (req.method === 'GET' && url.pathname.endsWith('/.well-known/openid-configuration')) {
      return json(S.metadataAS({ banco: url.searchParams.get('entidad') || 'andino' }));
    }
    if (req.method !== 'POST') throw new Fallo(405, 'metodo_no_permitido');
    const jwt = (req.headers.get('Authorization') || '').replace(/^Bearer\s+/i, '');
    const { data, error } = await db.auth.getUser(jwt);
    if (error || !data?.user) throw new Fallo(401, 'no_autenticado');
    const texto = await req.text();
    if (texto.length > MAX_CUERPO) throw new Fallo(413, 'peticion_demasiado_grande');
    const cuerpo = JSON.parse(texto);
    if (cuerpo.op === 'crear') return json(await enSerie(() => crear(data.user.id, cuerpo.mundo, cuerpo.args)));
    if (typeof cuerpo.mundo !== 'string') throw new Fallo(400, 'falta_mundo');
    return json(await enSerie(() => operar(data.user.id, cuerpo)));
  } catch (e) {
    if (!(e instanceof Fallo)) console.error(e);
    return json({ error: e instanceof Fallo ? e.message : 'error_interno' }, e instanceof Fallo ? e.estado : 500);
  }
});
