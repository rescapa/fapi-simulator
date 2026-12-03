// Flujos del simulador con las opciones propuestas en la galería de prototipos.
import * as E from '../core/erd.js';
import { registro } from '../core/registro.js';
import { producto, grantsDePersona, estadoGrant, REGLA_FIRMAS, epd, perfil, ERD } from '../core/sfa.js';
import { ENTIDADES, nombreEntidad, productosDe as productosEntidad } from '../core/entidades.js';
import { AS, invitar, combinarCartera } from '../core/banco.js';
import { nube } from '../core/nube.js';
import { TYPES, etiquetaAction, CUENTAS, FINALIDADES } from '../core/catalogo.js';
import { reloj } from '../core/reloj.js';
import { soles, fecha, hora, sumarMeses, inicioDelDia } from '../core/util.js';
import { movil, btn, fila, casilla, permisos, bloque, aviso, centro, campo, cuentaAtras, hoja, icono } from './pantallas.js';

// ---------- Escenarios inyectables ----------
export const ESCENARIOS = {
  normal: { nombre: 'Sin errores' },
  'uri-caducado': { nombre: 'request_uri caducado (más de 90 s)', flujo: 'alta', esperado: '400 invalid_request_uri · página de error del banco' },
  'uri-reutilizado': { nombre: 'request_uri reutilizado', flujo: 'alta', esperado: '400 invalid_request_uri + evento de seguridad' },
  'dni-distinto': { nombre: 'Entra una persona distinta a la de sfa_user', flujo: 'alta', esperado: '303 access_denied' },
  'fuera-rol': { nombre: 'Cliente sin rol ERD en el Directorio', flujo: 'alta', esperado: '400 unauthorized_client' },
  'vigencia-excesiva': { nombre: 'validTo mayor que la vigencia de BAN-01', flujo: 'alta', esperado: '400 invalid_authorization_details' },
  'pkce-erroneo': { nombre: 'code_verifier erróneo', flujo: 'alta', esperado: '400 invalid_grant' },
  'codigo-caducado': { nombre: 'Código de autorización caducado (más de 60 s)', flujo: 'alta', esperado: '400 invalid_grant' },
  'cert-distinto': { nombre: 'Certificado distinto al ligado al token', flujo: 'alta', esperado: '401 invalid_token' },
  'sin-firma-http': { nombre: 'Petición a la API sin firma HTTP', flujo: 'alta', esperado: '401 invalid_signature' },
  'offline-revoke': { nombre: 'offline_access junto con grant_management_revoke', flujo: 'revocar-erd', esperado: '400 invalid_scope' },
  'firma-rechazada': { nombre: 'Un apoderado rechaza la firma', flujo: 'conjunta', esperado: '303 access_denied · la solicitud decae' },
  'firmas-vencidas': { nombre: 'Firmas conjuntas fuera de plazo (24 h)', flujo: 'conjunta', esperado: '303 access_denied' }
};

// Escenarios de error agrupados por el control que demuestran (portada).
export const CONTROLES = [
  { nombre: 'Solicitud PAR y autorización', escenarios: ['uri-caducado', 'uri-reutilizado', 'fuera-rol', 'vigencia-excesiva'] },
  { nombre: 'Autenticación del usuario', escenarios: ['dni-distinto'] },
  { nombre: 'Canje del código', escenarios: ['pkce-erroneo', 'codigo-caducado'] },
  { nombre: 'Acceso a las APIs', escenarios: ['cert-distinto', 'sin-firma-http'] },
  { nombre: 'Revocación', escenarios: ['offline-revoke'] },
  { nombre: 'Actuación conjunta', escenarios: ['firma-rechazada', 'firmas-vencidas'] }
];

// ---------- Ayudas de contenido ----------
const tecnico = (r) => `${r.estado} ${r.cuerpo?.error || ''}${r.cuerpo?.error_description ? ` · ${r.cuerpo.error_description}` : ''}`;
const minus = (s) => s.charAt(0).toLowerCase() + s.slice(1);

function resumenAD(ad) {
  return ad.map((o) => `${TYPES[o.type].nombre}: ${o.actions.map((a) => minus(etiquetaAction(o.type, a))).join(', ')}`);
}

// Productos de la entidad elegida y del titular (persona o empresa); con ids, solo esos.
function productosDe(ctx, type, ids) {
  return productosEntidad(ctx.m.banco, perfil(ctx.m)).filter((p) => p.type === type && (!ids || ids.includes(p.id)));
}

// Nombre de la entidad elegida y concordancia (el banco / la caja, la financiera).
const B = (ctx) => epd(ctx.m).nombre;
const conectada = (ctx) => (epd(ctx.m).ficticio === 'ficticia' ? 'conectada' : 'conectado');

const descProducto = (p) => `${p.nombre} ${p.mascara}`;

function grantDe(ctx) {
  const g = ctx.m.as.grants.get(ctx.tokens?.grantId);
  if (g) estadoGrant(g);
  return g;
}

const ETIQUETA = { Authorised: '<span class="tag ok">Autorizado</span>', Revoked: '<span class="tag bad">Revocado</span>', Expired: '<span class="tag">Expirado</span>' };
const tagEstado = (est) => ETIQUETA[est] || '';

function errorERD(ctx, titulo, texto, r) {
  ctx.error = { titulo, texto, tecnico: r ? tecnico(r) : '' };
  return 'error-erd';
}

// Marca el último rechazo HTTP como demostración intencionada de un control.
function rechazoEsperado(motivo) {
  const e = [...registro.todas()].reverse().find((x) => x.tipo === 'http' && x.error);
  if (e) { e.esperado = motivo; registro.actualizar(e); }
}

// Tras el JARM: canje, ID Token y primer uso de las APIs.
async function cerrarAutorizacion(ctx, jarm, { destino = 'tokens', despues } = {}) {
  const j = await E.recibirJARM(ctx, jarm);
  if (j.error === 'access_denied') {
    if (/firmas/.test(j.descripcion)) return errorERD(ctx, 'La solicitud caducó', 'No se completaron las firmas necesarias en 24 horas. Puedes iniciarla de nuevo.', { estado: 303, cuerpo: { error: j.error, error_description: j.descripcion } });
    if (/decaída/.test(j.descripcion)) return errorERD(ctx, 'La solicitud caducó', 'Pasaron más de 20 minutos desde que Finanzia la inició. Vuelve a intentarlo.', { estado: 303, cuerpo: { error: j.error, error_description: j.descripcion } });
    if (/apoderado/.test(j.descripcion)) return errorERD(ctx, 'La empresa no autorizó el acceso', 'Uno de los apoderados de Comercial Lima SAC rechazó la solicitud. No se ha compartido ningún dato.', { estado: 303, cuerpo: { error: j.error, error_description: j.descripcion } });
    return 'cancelado';
  }
  if (j.error) return errorERD(ctx, 'No pudimos validar la respuesta del banco', 'Por seguridad no seguimos adelante.', { estado: 303, cuerpo: { error: j.error } });
  const t = await E.canjear(ctx, j.code, destino);
  if (t.estado !== 200) return errorERD(ctx, 'No pudimos completar la conexión', 'El banco no aceptó el cierre de la autorización. No se ha compartido ningún dato.', t);
  return despues(ctx);
}

// ---------- Pasos compartidos ----------
const pasoRedireccion = (siguiente) => ({
  titulo: 'Redirección al banco', quien: 'ERD → AS (PAR, mTLS) · ERD → navegador',
  func: 'El banco ha validado la solicitud PAR firmada (cliente, rol, redirect_uri, authorization_details) y ha devuelto un request_uri de un solo uso que caduca a los 90 s. Finanzia redirige el navegador solo con client_id y request_uri.',
  alPulsar: 'El navegador abre el endpoint de autorización del banco, que consume el request_uri y muestra su acceso.',
  refs: ['Cap. 5.2', 'Cap. 5.3'], principal: 'abrir',
  pantalla: (ctx) => movil({
    app: 'navegador', url: ctx.urlAutorizacion.replace('https://', ''),
    cuerpo: `${centro('banco', '', B(ctx), 'Acceso seguro a tu banco')}
      ${aviso('', 'info', 'Qué viaja por el navegador', 'Solo <strong>client_id</strong> y <strong>request_uri</strong>. Los permisos y tu DNI viajaron antes, firmados, de servidor a servidor.')}
      <p class="dim centrado">El enlace caduca en ${cuentaAtras(ctx.m.ultimo.par?.exp)}</p>`,
    pie: btn(`Abrir ${B(ctx)}`, 'abrir', { ico: 'flecha' })
  }),
  acciones: {
    abrir: async (ctx) => {
      const r = await E.abrirBanco(ctx);
      if (r.fallo) { ctx.fallo = r.fallo; return 'error-banco'; }
      return siguiente;
    }
  }
});

const pasoSCA = (siguiente) => ({
  titulo: 'Autenticación reforzada en el banco', quien: 'Navegador → AS (authorize)',
  func: 'El banco ha comprobado que el request_uri es vigente, de este cliente y no usado, y lo ha consumido: ya no puede reutilizarse. Muestra su propio acceso y pide autenticación reforzada.',
  alPulsar: 'El banco autentica a la persona y comprueba que coincide con el DNI que Finanzia envió en sfa_user. Si no coincide, rechaza sin mostrar el consentimiento.',
  refs: ['Cap. 5.2', 'Cap. 8.2', 'Anexo 1 · 6'], principal: 'autenticar',
  pantalla: (ctx) => movil({
    app: 'epd', titulo: 'Confirma que eres tú',
    cuerpo: `${campo('Documento', `DNI · ${ctx.m.escenario === 'dni-distinto' ? '41234567' : ctx.dni}`)}
      ${campo('Clave de internet', '••••••')}
      ${aviso('', 'cara', '', 'Después confirmarás con tu rostro.')}`,
    pie: btn('Verificar con mi rostro', 'autenticar', { ico: 'cara' })
  }),
  acciones: {
    autenticar: async (ctx) => {
      const r = await E.entrarEnBanco(ctx, ctx.m.escenario === 'dni-distinto' ? '41234567' : ctx.dni);
      if (r.ok) return siguiente;
      await E.recibirJARM(ctx, r.jarm);
      return r.fallo === 'persona'
        ? errorERD(ctx, 'No pudimos conectar tu banco', `La persona que entró en ${B(ctx)} no coincide con tu DNI ••••8912. Entra con tus propias credenciales.`, { estado: 303, cuerpo: { error: 'access_denied', error_description: 'Usuario distinto del esperado' } })
        : errorERD(ctx, 'La solicitud caducó', 'Pasaron más de 20 minutos. Vuelve a intentarlo.', { estado: 303, cuerpo: { error: 'access_denied', error_description: 'Solicitud decaída' } });
    }
  }
});

const pasoErrorERD = {
  titulo: 'Error explicado en la ERD', quien: 'Mensaje que falla (en rojo en el diagrama)', fin: true,
  func: 'Aquí aparece el mensaje rechazado y la comprobación que falla. La ERD explica el problema en lenguaje llano, sin revelar datos de terceros.',
  refs: ['Anexo 4'],
  pantalla: (ctx) => movil({
    titulo: 'Algo no ha ido bien',
    cuerpo: `${centro('alerta', 'bad', ctx.error.titulo, ctx.error.texto)}${ctx.error.tecnico ? `<p class="codigo-error">${ctx.error.tecnico}</p>` : ''}`,
    pie: btn('Volver a empezar', 'reiniciar', { tipo: 'secondary', ico: 'reiniciar' })
  })
};

const pasoErrorBanco = {
  titulo: 'Página de error del banco', quien: 'Navegador → AS (authorize rechazado)', fin: true,
  func: 'Con un request_uri caducado, reutilizado o de otro cliente el AS no puede confiar en el redirect_uri: muestra su propia página y no devuelve a la ERD.',
  refs: ['Cap. 5.2', 'Anexo 4 · 4.3'],
  pantalla: (ctx) => movil({
    app: 'epd', titulo: 'Este enlace ya no es válido',
    cuerpo: centro(ctx.fallo === 'caducado' ? 'reloj' : 'candado', 'bad',
      ctx.fallo === 'caducado' ? 'El enlace caducó por seguridad' : 'Este enlace ya se usó',
      'Vuelve a Finanzia e inténtalo de nuevo. No se ha compartido ningún dato.'),
    pie: btn('Cerrar', 'reiniciar', { tipo: 'secondary' })
  })
};

const pasoCancelado = {
  titulo: 'Operación cancelada', quien: 'ERD', fin: true,
  func: 'Si la persona rechaza o cancela, el AS responde access_denied por JARM y no se crea ni cambia ningún grant.',
  refs: ['Cap. 5.2', 'Anexo 4 · 4.3'],
  pantalla: () => movil({
    titulo: 'Has cancelado',
    cuerpo: centro('info', '', 'No se ha compartido ni cambiado nada', 'Puedes intentarlo de nuevo cuando quieras.'),
    pie: btn('Volver a empezar', 'reiniciar', { tipo: 'secondary', ico: 'reiniciar' })
  })
};

// Ficha del consentimiento en la ERD (opción B de la consulta)
function fichaERD(ctx, { arriba = '', pie = '', extra = '', nuevos = [] } = {}) {
  const g = grantDe(ctx);
  const ad = ctx.consulta?.authorization_details || g.ad;
  const desde = new Date(ad[0].validFrom || g.creado).getTime();
  const hasta = new Date(g.validTo).getTime();
  const avance = Math.min(100, Math.max(2, ((reloj.ahora() - desde) / (hasta - desde)) * 100));
  const estado = tagEstado(g.estado);
  const lineas = ad.flatMap((o) => o.identifier.map((id) => `${descProducto(producto(id))} · ${o.actions.filter((a) => !/List$/.test(a)).map((a) => [minus(etiquetaAction(o.type, a)), nuevos.includes(a)]).map(([t, n]) => (n ? `<strong>${t}</strong>` : t)).join(', ')}`));
  return movil({
    titulo: B(ctx), sub: estado,
    cuerpo: `${arriba}
      <div class="bloque-m barra-vigencia"><h3>Vigencia</h3><div class="progreso"><span style="width:${avance}%"></span></div><div class="linea"><span>${fecha(desde)}</span><span>${fecha(hasta)}</span></div></div>
      ${bloque('Compartes', permisos(lineas))}
      <p class="dim">Consentimiento · ref. ${refCorta(g.id)}</p>`,
    pie, extra
  });
}

// ---------- Precondición de las opciones de gestión ----------
const NOMBRE_ESTADO = { Authorised: 'autorizado', Revoked: 'revocado', Expired: 'expirado' };
const mios = (ctx) => ctx.modoOrigen === 'mios';
const precondicionERD = (ctx) => (mios(ctx)
  ? `Precondición: los consentimientos que ha creado en el simulador (${ctx.cartera.length}), en cualquier entidad y con sus cambios posteriores.`
  : `Precondición: hace ${E.ANTIGUEDAD_DIAS} días autorizó un consentimiento de ejemplo en cada entidad; sus access tokens caducaron hace tiempo y Finanzia conserva los refresh tokens.`);
const PERFIL = { persona: 'Lucía Ramos', empresa: 'Comercial Lima SAC' };

// Consentimientos que Finanzia tiene guardados: los de la cartera o uno de ejemplo por entidad.
// clave: grant_id (cartera) o entidad (ejemplo, que se crea al elegirlo).
function consentimientosFinanzia(ctx) {
  if (mios(ctx)) return ctx.cartera.map((e) => ({ clave: e.id, banco: e.banco, perfil: e.perfil, estado: e.estadoGrant, validTo: e.validTo, productos: e.seleccion || [], creado: e.creado }));
  const validTo = sumarMeses(inicioDelDia(reloj.ahora() - E.ANTIGUEDAD_DIAS * 86400_000), 6);
  const creado = reloj.ahora() - E.ANTIGUEDAD_DIAS * 86400_000;
  return Object.values(ENTIDADES).map((e) => ({ clave: e.clave, banco: e.clave, perfil: 'persona', estado: 'Authorised', validTo, productos: e.preseleccion.persona, creado }));
}

// Productos de un consentimiento en forma corta («Ahorros ••4821, Visa Clásica ••7731»).
// Referencia corta del grant (sus últimos caracteres), para distinguir consentimientos iguales.
const refCorta = (grantId) => String(grantId).slice(-6);
const productosCortos = (ids) => ids.map(producto).filter(Boolean).map((p) => `${p.nombre} ${p.mascara}`).join(', ');

// Deja listo el consentimiento elegido: restaura su mundo (cartera) o crea el de ejemplo.
async function prepararConsentimiento(ctx, clave) {
  if (mios(ctx)) {
    ctx.propio = ctx.cartera.find((e) => e.id === clave);
    await E.partirDePropio(ctx);
  } else {
    await E.elegirEntidad(ctx, clave);
    await E.sembrar(ctx);
  }
  ctx.ad = grantDe(ctx).ad.map(({ identifier, ...o }) => o);
}

// ---------- Pasos compartidos de Finanzia (ERD) ----------
const pasoLoginERD = (siguiente, objetivo) => ({
  titulo: 'Inicio de sesión en Finanzia', quien: 'Usuario · ERD',
  func: (ctx) => `${precondicionERD(ctx)} ${objetivo} Primero, la usuaria inicia sesión en la app de Finanzia: es el acceso propio de la ERD, fuera del perfil FAPI.`,
  alPulsar: 'Finanzia autentica a la usuaria en su app. No se envía nada al banco.',
  refs: ['Cap. 1.1', 'Cap. 8.5'], principal: 'entrar',
  pantalla: () => movil({
    titulo: 'Inicia sesión',
    cuerpo: `${campo('Correo', 'lucia.ramos@correo.pe')}
      ${campo('Contraseña', '••••••••')}
      ${aviso('', 'cara', '', 'También puedes entrar con tu rostro.')}`,
    pie: btn('Entrar con mi rostro', 'entrar', { ico: 'cara' })
  }),
  acciones: { entrar: (ctx) => { E.iniciarSesionERD(ctx); return siguiente; } }
});

// soloActivos: ampliar, reemplazar y revocar solo se ofrecen sobre consentimientos autorizados.
const pasoBancosERD = (siguiente, { soloActivos = false } = {}) => {
  const elegibles = (ctx) => consentimientosFinanzia(ctx).filter((c) => !soloActivos || c.estado === 'Authorised');
  return {
    titulo: 'Mis bancos conectados en Finanzia', quien: 'Usuario · ERD (login propio)',
    func: 'La usuaria ha iniciado sesión en Finanzia. La app lista sus consentimientos a partir de lo que guardó al recibir los tokens de cada entidad: grant_id, alcance y vigencia. Puede tener varios, incluso en la misma entidad (por ejemplo, uno suyo y otro de su empresa). Finanzia solo ve los que le han dado a ella.',
    alPulsar: 'Al abrir uno, Finanzia renueva el access token de esa entidad con su refresh token si ha caducado (600 s) y consulta en su AS el estado actual del grant (GET /grants/{grant_id}).',
    refs: ['Cap. 8.5'], principal: (ctx) => (elegibles(ctx).length ? 'ver' : null),
    pantalla: (ctx) => {
      const lista = consentimientosFinanzia(ctx);
      // Agrupados por entidad: cada fila dice de quién es (Lucía o su empresa) y qué productos comparte.
      const grupos = Object.values(ENTIDADES).map((e) => {
        const suyos = lista.filter((c) => c.banco === e.clave);
        const cab = `<p class="grupo-m">${icono('banco')}<span>${nombreEntidad(e)}</span><em>${suyos.length ? `${suyos.length} ${suyos.length === 1 ? 'consentimiento' : 'consentimientos'}` : 'Sin conectar'}</em></p>`;
        if (!suyos.length) return cab;
        return `${cab}<div class="lista-m">${suyos.map((c) => {
          const datos = {
            ico: c.perfil === 'empresa' ? 'usuarios' : 'cuenta', t: PERFIL[c.perfil],
            s: `${tagEstado(c.estado)} · dado el ${fecha(c.creado)}${mios(ctx) ? `, ${hora(c.creado).slice(0, 5)}` : ''}${c.validTo ? ` · hasta ${fecha(c.validTo)}` : ''}<br>${productosCortos(c.productos)}${mios(ctx) ? ` · ref. ${refCorta(c.clave)}` : ''}`
          };
          return !soloActivos || c.estado === 'Authorised' ? fila({ ...datos, accion: 'ver', arg: c.clave }) : fila({ ...datos, fin: '' });
        }).join('')}</div>`;
      });
      return movil({
        titulo: 'Mis bancos', sub: 'Lucía Ramos',
        cuerpo: `${grupos.join('')}
          ${mios(ctx) && !lista.length ? aviso('warn', 'info', 'Aún no has creado consentimientos', 'Haz antes un alta o una actuación conjunta, o elige «De ejemplo» en la barra.') : ''}
          ${aviso('', 'info', '', 'Finanzia solo ve los consentimientos que le han dado a ella.')}`
      });
    },
    acciones: {
      ver: async (ctx, clave) => {
        const lista = elegibles(ctx);
        const elegido = lista.find((c) => c.clave === clave) || lista[0];
        if (!elegido) return null;
        await prepararConsentimiento(ctx, elegido.clave);
        return siguiente;
      }
    }
  };
};

const funcFicha = (ctx) => `${ctx.renovado ? 'Como su access token había caducado (600 s), Finanzia lo ha renovado con el refresh token. Después ha' : 'Finanzia ha'} consultado el grant por mTLS con su token (scope grant_management_query), sin pedir autenticación a la usuaria ante el banco. Ha recibido estado, alcance y vigencia: nunca datos de las cuentas.`;
const fichaConsultada = (resto) => ({
  titulo: 'Ficha del consentimiento en Finanzia', quien: 'ERD → AS (query, sin el usuario)',
  refs: ['Cap. 8.3', 'Cap. 8.5'],
  entrar: (ctx) => E.consultar(ctx),
  ...resto,
  func: (ctx) => `${funcFicha(ctx)} ${resto.func || ''}`.trim()
});

// ---------- Pasos compartidos de la banca del banco (EPD) ----------
// Cada entidad tiene su banca: la usuaria elige en cuál entra y ve los consentimientos dados en ella.
const pasoEntidadBanca = (siguiente) => ({
  titulo: 'Elige tu banca', quien: 'Usuario',
  func: (ctx) => `La usuaria tiene productos en las tres entidades y una app de banca de cada una. Cada banca solo conoce los consentimientos dados sobre sus propios datos. ${mios(ctx)
    ? 'Se mostrarán los que has creado en el simulador en esa entidad, junto a los de otras apps (ficticias).'
    : 'Cada una tiene un consentimiento de ejemplo con Finanzia, de hace 40 días, y otros con apps ficticias.'}`,
  alPulsar: '«Siguiente» abre la banca de Banco Andino.',
  refs: ['Cap. 8.1', 'Cap. 8.7'], principal: 'elegir',
  pantalla: (ctx) => movil({
    app: 'inicio', titulo: 'Tus apps de banca', sub: 'Lucía Ramos',
    cuerpo: `<div class="lista-m">${Object.values(ENTIDADES).map((e) => {
      // Lo que verá dentro: los de Finanzia (los suyos o el de ejemplo) más los de otras apps ficticias.
      const n = mios(ctx) ? ctx.cartera.filter((c) => c.banco === e.clave).length : 1;
      const finanzia = mios(ctx)
        ? (n ? `${n} ${n === 1 ? 'tuyo' : 'tuyos'} con Finanzia` : 'ninguno tuyo con Finanzia')
        : '1 de ejemplo con Finanzia';
      return fila({ ico: 'banco', t: nombreEntidad(e), s: `${e.tipo} · ${finanzia} + ${OTRAS_APPS} con otras apps`, accion: 'elegir', arg: e.clave });
    }).join('')}</div>`
  }),
  acciones: {
    elegir: async (ctx, clave) => {
      clave = ENTIDADES[clave] ? clave : 'andino';
      await E.elegirEntidad(ctx, clave);
      if (mios(ctx)) {
        const suyos = ctx.cartera.filter((c) => c.banco === clave);
        await combinarCartera(ctx.m, suyos);
        if (suyos[0]) Object.assign(ctx, { tokens: structuredClone(suyos[0].tokens), propio: suyos[0] });
      } else {
        await E.sembrar(ctx);
      }
      await AS.sembrarOtrasERD(ctx.m, ctx.dni);
      return siguiente;
    }
  }
});

const pasoAccesoBanca = (siguiente, objetivo) => ({
  titulo: 'Acceso a la banca móvil', quien: 'Usuario · EPD',
  func: (ctx) => `Precondición: la usuaria ha dado consentimientos sobre sus datos de ${B(ctx)} a varias apps${mios(ctx) ? ', entre ellos los que creaste para Finanzia' : '; el de Finanzia, hace 40 días'}. ${objetivo} La usuaria entra en la banca móvil de ${B(ctx)} con la autenticación reforzada del propio canal.`,
  alPulsar: 'El banco autentica a la usuaria en su canal. No es un flujo OAuth del perfil: no hay PAR ni tokens de Grant Management.',
  refs: ['Cap. 8.7', 'Cap. 8.9'], principal: 'entrar',
  pantalla: (ctx) => movil({
    app: 'epd', titulo: 'Entra en tu banca',
    cuerpo: `${campo('Documento', `DNI · ${ctx.dni}`)}
      ${campo('Clave de internet', '••••••')}
      ${aviso('', 'cara', '', 'Después confirmarás con tu rostro.')}`,
    pie: btn('Entrar con mi rostro', 'entrar', { ico: 'cara' })
  }),
  acciones: { entrar: async (ctx) => ((await AS.accederBancaEPD(ctx.m, ctx.dni)) ? siguiente : null) }
});

const pasoListaBanca = (siguiente, alPulsar) => ({
  titulo: 'Consentimientos en la banca móvil', quien: 'Usuario → banca de la EPD',
  func: 'La usuaria ha entrado en su banca, que lista todos los consentimientos que ha dado sobre sus datos, con cualquier app. Los revocados y expirados se siguen viendo: el registro se conserva (Cap. 8.1). Desde aquí solo se puede consultar y revocar; ampliar o reemplazar solo lo inicia cada ERD.',
  alPulsar, refs: ['Cap. 8.1', 'Cap. 8.3', 'Cap. 8.7'], principal: 'ver',
  pantalla: (ctx) => movil({
    app: 'epd', titulo: 'Finanzas abiertas', sub: 'Quién accede a tus datos',
    cuerpo: `<div class="lista-m">${ordenBanca(grantsDePersona(ctx.m, ctx.dni)).map((g) => {
      const tag = tagEstado(estadoGrant(g));
      // Con varios de la misma app, los productos y el titular los distinguen.
      const ids = g.ad.flatMap((o) => o.identifier);
      return fila({ ico: 'documento', t: `${g.erd}${deEmpresa(g) ? ` · ${PERFIL.empresa}` : ''}`, s: `${tag} · hasta ${fecha(g.validTo)}<br>${FINALIDADES[g.ad[0].purpose.code]?.texto || ''}<br>${productosCortos(ids)} · ref. ${refCorta(g.id)}`, accion: 'ver', arg: g.id });
    }).join('')}</div>`
  }),
  acciones: {
    ver: (ctx, id) => {
      const gs = ordenBanca(grantsDePersona(ctx.m, ctx.dni));
      ctx.grantBanca = id || gs.find(deFinanzia)?.id || gs[0]?.id;
      return ctx.grantBanca ? siguiente : null;
    }
  }
});

const deFinanzia = (g) => g.clientId === ERD.clientId;
const OTRAS_APPS = 3; // los de sembrarOtrasERD: uno autorizado, uno revocado y uno expirado
// Consentimiento sobre productos de la empresa (actuación conjunta), no de Lucía.
const deEmpresa = (g) => g.ad.some((o) => o.identifier.some((id) => productosEntidad(producto(id)?.entidad, 'empresa').some((p) => p.id === id)));
const ORDEN = { Authorised: 0, Revoked: 1, Expired: 2 };
const ordenBanca = (gs) => gs.sort((a, b) => ORDEN[estadoGrant(a)] - ORDEN[estadoGrant(b)] || b.creado - a.creado);

function pantallaDetalleBanca(ctx, { pie = '', extra = '' } = {}) {
  const g = ctx.m.as.grants.get(ctx.grantBanca);
  const est = estadoGrant(g);
  const fin = est !== 'Authorised' ? g.historial.at(-1) : null;
  return movil({
    app: 'epd', titulo: g.erd, sub: `${tagEstado(est)}${deEmpresa(g) ? ` · ${PERFIL.empresa}` : ''}`,
    cuerpo: `${bloque('Finalidad', `<p class="literal">${g.ad[0].purpose.detail}</p>`)}
      ${bloque('Accede a', permisos(resumenAD(g.ad)))}
      ${bloque('Productos', permisos(g.ad.flatMap((o) => o.identifier.map((id) => descProducto(producto(id))))))}
      ${bloque('Vigencia', `<p>Del ${fecha(g.ad[0].validFrom || g.creado)} al ${fecha(g.validTo)}</p>`)}
      <p class="dim">Consentimiento · ref. ${refCorta(g.id)}</p>
      ${fin ? aviso('', est === 'Revoked' ? 'candado' : 'reloj', est === 'Revoked' ? `Revocado el ${fecha(fin.hora)}` : `Expiró el ${fecha(fin.hora)}`, 'Ya no da acceso a tus datos. Se conserva como registro.') : ''}`,
    pie, extra
  });
}

// ---------- 1 · Alta del consentimiento ----------
const EMPRESA = 'Comercial Lima SAC (ficticia)';
const esEmpresa = (ctx) => !!ctx.m.opciones.conjunta;

const pasosAlta = {
  inicio: {
    titulo: 'Inicio en la app de la ERD', quien: 'Usuario · ERD',
    func: 'La usuaria quiere un préstamo en Finanzia y elige su entidad entre las habilitadas en el Directorio: un banco, una caja municipal y una financiera. Cada una tiene su propio AS, sus productos y sus datos. Todavía no se ha enviado ningún mensaje.',
    alPulsar: 'Finanzia consulta en el Directorio la entidad elegida (estado y rol) y la metadata de su AS: comprueba que el issuer coincide y qué tipos de datos publica (authorization_details_types_supported). «Siguiente» elige Banco Andino.',
    refs: ['Cap. 2.3', 'Cap. 2.4'], principal: 'elegir',
    pantalla: (ctx) => movil({
      titulo: 'Conecta tu banco', sub: esEmpresa(ctx) ? `Para evaluar el préstamo de ${EMPRESA}` : 'Para evaluar tu préstamo',
      cuerpo: `<div class="buscador">${icono('buscar')}<span>Busca tu banco</span></div>
        <div class="lista-m">
          ${Object.values(ENTIDADES).map((e) => fila({ ico: 'banco', t: nombreEntidad(e), s: `${e.tipo} · habilitada en el Directorio`, accion: 'elegir', arg: e.clave })).join('')}
        </div>
        ${aviso('', 'escudo', '', 'Solo verás entidades habilitadas por la SBS.')}`
    }),
    acciones: {
      elegir: async (ctx, clave) => {
        await E.elegirEntidad(ctx, ENTIDADES[clave] ? clave : 'andino');
        await E.descubrir(ctx);
        ctx.ad = E.adAlta(ctx);
        return 'resumen';
      }
    }
  },
  resumen: {
    titulo: 'Resumen antes de ir al banco', quien: 'ERD → Directorio · ERD → AS (metadata)',
    func: (ctx) => `Finanzia ya ha comprobado en el Directorio que ${B(ctx)} está habilitada como EPD y que el issuer de su metadata coincide.${epd(ctx.m).tipos.length === 1 ? ` Su AS solo publica el tipo de cuentas (no emite tarjetas), así que Finanzia solo pide eso.` : ''} Antes de redirigir informa qué pedirá, para qué y hasta cuándo.`,
    alPulsar: 'Finanzia envía por mTLS la solicitud PAR firmada, con authorization_details (RAR) y sfa_user. Desde la respuesta corre el reloj de 90 s del request_uri.',
    refs: ['Cap. 2.4', 'Cap. 7.1', 'Cap. 7.2'], principal: 'continuar',
    pantalla: (ctx) => movil({
      titulo: `Vas a continuar en ${B(ctx)}`, sub: esEmpresa(ctx) ? EMPRESA : '',
      cuerpo: `${bloque('Qué datos', permisos(resumenAD(ctx.ad)))}
        ${bloque('Para qué', `<p class="literal">${ctx.ad[0].purpose.detail}</p>`)}
        ${bloque('Hasta cuándo', `<p>Del ${fecha(ctx.ad[0].validFrom)} al ${fecha(ctx.ad[0].validTo)} · cada semana</p>`)}
        ${bloque('Quién debe entrar', esEmpresa(ctx) ? '<p>Lucía Ramos, apoderada · DNI ••••8912</p><p class="dim">El banco puede pedir la firma de otros apoderados.</p>' : '<p>DNI ••••8912</p>')}`,
      pie: btn(`Continuar en ${B(ctx)}`, 'continuar', { ico: 'flecha' })
    }),
    acciones: {
      continuar: async (ctx) => {
        const r = await E.solicitar(ctx, { accion: 'create', ad: ctx.ad, scope: E.SCOPE_ALTA });
        if (r.estado !== 201) return errorERD(ctx, 'No pudimos iniciar la conexión', 'Es un error de integración de Finanzia, no tuyo. No se ha compartido ningún dato.', r);
        E.redirigir(ctx);
        return 'redireccion';
      }
    }
  },
  redireccion: pasoRedireccion('sca'),
  sca: pasoSCA('consentimiento'),
  consentimiento: {
    titulo: 'Consentimiento en el banco', quien: 'Usuario ↔ AS (SCA)',
    func: 'El banco ha verificado la identidad con autenticación reforzada y ha comprobado que coincide con sfa_user. Ahora muestra de forma diferenciada la finalidad literal, los permisos, los productos y la vigencia. Los productos marcados serán los identifier del grant.',
    alPulsar: (ctx) => (esEmpresa(ctx)
      ? 'Autorizar: el banco registra la primera firma y, como la regla exige 2 de 3 apoderados, deja la solicitud pendiente. Todavía no hay grant ni tokens.'
      : 'Autorizar: el banco materializa el grant y responde por JARM. Finanzia valida la respuesta, canjea el código con PKCE y consulta las APIs. Rechazar: access_denied y no se crea nada.'),
    refs: ['Cap. 5.2', 'Cap. 7.1', 'Cap. 7.2', 'Cap. 8.4'], principal: 'autorizar',
    pantalla: (ctx) => movil({
      app: 'epd', titulo: 'Finanzia (ficticia) solicita acceso', sub: esEmpresa(ctx) ? `Productos de ${EMPRESA}` : '',
      cuerpo: `${esEmpresa(ctx) ? aviso('warn', 'usuarios', 'Requiere varias firmas', 'Según los poderes registrados, esta autorización necesita 2 de 3 apoderados.') : ''}
        ${bloque('Finalidad', `<p class="literal">${ctx.ad[0].purpose.detail}</p>`)}
        ${ctx.ad.map((o) => bloque(`${TYPES[o.type].nombre} · ${o.actions.filter((a) => !/List$/.test(a)).map((a) => minus(etiquetaAction(o.type, a))).join(', ')}`,
          `<div class="lista-m">${productosDe(ctx, o.type).map((p) => fila({ ico: o.type === CUENTAS ? 'cuenta' : 'tarjeta', t: descProducto(p), s: p.saldo !== undefined ? soles(p.saldo) : `Línea ${soles(p.linea)}`, accion: 'alternar', arg: p.id, fin: casilla(ctx.seleccion.has(p.id)), marcado: ctx.seleccion.has(p.id) })).join('')}</div>`)).join('')}
        ${bloque('Vigencia', `<p>${fecha(ctx.ad[0].validFrom)} – ${fecha(ctx.ad[0].validTo)} · semanal</p>`)}`,
      pie: `${btn('Autorizar', 'autorizar', { deshabilitado: !ctx.seleccion.size })}${btn('Rechazar', 'rechazar', { tipo: 'ghost' })}`
    }),
    acciones: {
      alternar: (ctx, id) => { ctx.seleccion.has(id) ? ctx.seleccion.delete(id) : ctx.seleccion.add(id); return null; },
      autorizar: async (ctx) => {
        const d = await E.aprobar(ctx, true);
        if (d.pendiente) return 'firmas';
        return cerrarAutorizacion(ctx, d.jarm, { despues: usarDatos });
      },
      rechazar: async (ctx) => { const d = await E.aprobar(ctx, false); await E.recibirJARM(ctx, d.jarm); return 'cancelado'; }
    }
  },
  resultado: {
    titulo: 'Vuelta a Finanzia y primer uso', quien: 'AS → ERD (JARM) · ERD → AS (token) · ERD → RS (APIs)',
    func: 'El banco materializó el grant y respondió por JARM. Finanzia validó firma, iss, aud, exp y state; canjeó el código con PKCE; validó el ID Token (acr y amr) y llamó a las APIs. En cada llamada el RS comprobó la firma HTTP, la introspección, el certificado (cnf) y que el recurso estuviera consentido; cada respuesta del banco iba firmada y Finanzia verificó su firma antes de usarla.',
    refs: ['Cap. 4.2', 'Cap. 6.2', 'Cap. 7.1.1', 'Cap. 8.4'],
    pantalla: (ctx) => {
      const saldo = ctx.datos.cuentas.reduce((s, c) => s + c.saldo, 0);
      const linea = ctx.datos.tarjetas.reduce((s, t) => s + t.disponible, 0);
      const oferta = Math.min(15000, Math.floor(((saldo + linea) * 0.6) / 500) * 500);
      return movil({
        titulo: esEmpresa(ctx) ? 'Evaluación de la empresa' : 'Tu evaluación', sub: `${esEmpresa(ctx) ? `${EMPRESA} · ` : ''}Datos de ${B(ctx)} · ${hora(reloj.ahora())}`,
        cuerpo: `${aviso('ok', 'check', `${B(ctx)} ${conectada(ctx)}`, esEmpresa(ctx) ? 'Autorizado por 2 de 3 apoderados.' : 'Puedes dejar de compartir cuando quieras.')}
          ${bloque('Saldo en cuentas', `<p class="grande">${soles(saldo)}</p><p class="dim">${ctx.datos.cuentas.length} ${ctx.datos.cuentas.length === 1 ? 'cuenta compartida' : 'cuentas compartidas'}</p>`)}
          ${ctx.datos.tarjetas.length ? bloque('Línea de tarjeta disponible', `<p class="grande">${soles(linea)}</p>`) : ''}
          ${aviso('', 'info', `Preaprobado hasta ${soles(oferta)}`, 'Con los datos compartidos (simulación).')}`,
        pie: btn('Volver al inicio', 'inicio', { tipo: 'secondary', ico: 'izquierda' })
      });
    }
  },
  'error-erd': pasoErrorERD,
  'error-banco': pasoErrorBanco,
  cancelado: pasoCancelado
};

async function usarDatos(ctx) {
  const r = await E.cargarDatos(ctx);
  if (r.error) return errorERD(ctx, 'No pudimos leer tus datos', 'El banco rechazó la consulta. Tu consentimiento sigue activo; inténtalo más tarde.', r.error);
  return 'resultado';
}

// ---------- 7 · Actuación conjunta ----------
const JORGE = { nombre: 'Jorge Paz', dni: '40112233' };
const sesionDe = (ctx) => ctx.m.as.sesiones.get(ctx.sesionId);

function pantallaLucia(ctx, pie = '') {
  const s = sesionDe(ctx);
  const f = s.conjunta.firmantes;
  const hechas = f.filter((x) => x.firmo).length;
  const estado = (x) => (x.firmo ? `<span class="tag ok">Firmó · ${x.canal} · ${hora(x.hora)}</span>` : x.rechazo ? '<span class="tag bad">Rechazó</span>' : '<span class="tag warn">Pendiente</span>');
  return movil({
    app: 'epd', titulo: 'Solicitud pendiente de firmas', sub: `${EMPRESA} · ${hechas} de ${REGLA_FIRMAS.requeridas} firmas`,
    cuerpo: `<div class="lista-m">${f.map((x) => fila({ ico: 'usuarios', t: x.nombre, s: estado(x), fin: '' })).join('')}</div>
      ${aviso('', 'reloj', '', `Plazo: ${cuentaAtras(s.conjunta.plazo)}`)}
      ${aviso('', 'info', '', 'Finanzia no recibirá datos hasta que firmen los apoderados necesarios.')}`,
    pie
  });
}

const pantallaJorgeReposo = () => movil({ app: 'bloqueo', cuerpo: '<p class="bloqueo-vacio">Sin notificaciones</p>' });

// Firma desde un móvil real (banco en la nube): enlace de un solo uso para Jorge, con código QR.
const QR = 'https://cdn.jsdelivr.net/npm/qrcode-generator@1.4.4/+esm';
const enlaceFirma = (mundo, token) => `${location.origin}${location.pathname.replace(/[^/]*$/, '')}firma.html#m=${mundo}&t=${token}`;

async function prepararInvitacion(ctx) {
  const r = await invitar(ctx.m, ctx.sesionId);
  ctx.enlace = enlaceFirma(ctx.m.nube.id, r.invitacion);
  try {
    const modulo = await import(QR);
    const qrcode = modulo.default || modulo;
    const qr = qrcode(0, 'M');
    qr.addData(ctx.enlace);
    qr.make();
    ctx.qr = qr.createSvgTag({ cellSize: 4, margin: 2, scalable: true });
  } catch {
    ctx.qr = '';
  }
}

const pantallaQR = (ctx) => movil({
  app: 'bloqueo',
  cuerpo: `<div class="qr-firma">
      <p><strong>Abre este enlace en otro móvil</strong></p>
      ${ctx.qr ? `<div class="qr" role="img" aria-label="Código QR del enlace de firma">${ctx.qr}</div>` : ''}
      <p class="qr-texto">Jorge Paz firmará allí con su propia autenticación. Esta pantalla se actualizará sola.</p>
      <a class="qr-enlace" href="${ctx.enlace}" target="_blank" rel="noopener">Abrir en otra pestaña</a>
    </div>`,
  pie: `${btn('Copiar el enlace', 'copiar', { tipo: 'secondary', ico: 'documento' })}${btn('Simularlo en esta pantalla', 'simular', { tipo: 'ghost' })}`
});

const pasosConjunta = {
  firmas: {
    titulo: 'Solicitud pendiente de firmas', quien: 'Usuario → AS · AS (pendiente)', dispositivo: 'lucia',
    func: 'Lucía Ramos ha aprobado y su firma queda registrada con identidad, momento, canal, acr y amr. La regla es 2 de 3: mientras falten firmas no existe grant ni se emite token. El móvil de Jorge Paz, el otro apoderado, todavía no ha recibido nada.',
    alPulsar: (ctx) => (ctx.m.escenario === 'firmas-vencidas'
      ? 'Pasan 24 h sin más firmas: la solicitud decae y el banco responde access_denied a Finanzia.'
      : 'El banco avisa a los apoderados pendientes por su propio canal (mecanismo no normado).'),
    refs: ['Cap. 8.8'], principal: (ctx) => (ctx.m.escenario === 'firmas-vencidas' ? 'vencer' : 'avisar'),
    pantalla: (ctx) => pantallaLucia(ctx, ctx.m.escenario === 'firmas-vencidas'
      ? btn('Dejar pasar 24 h (reloj simulado)', 'vencer', { tipo: 'secondary', ico: 'reloj' })
      : `${btn('Avisar a los demás apoderados', 'avisar', { tipo: 'secondary', ico: 'campana' })}${ctx.m.nube ? btn('Firmar desde un móvil real', 'movil-real', { tipo: 'ghost', ico: 'movil' }) : ''}`),
    pantallaEspera: pantallaJorgeReposo,
    acciones: {
      avisar: async (ctx) => { await AS.avisarApoderados(ctx.m, ctx.sesionId); return 'jorge-aviso'; },
      'movil-real': async (ctx) => {
        await AS.avisarApoderados(ctx.m, ctx.sesionId);
        await prepararInvitacion(ctx);
        return 'firma-remota';
      },
      vencer: async (ctx) => {
        reloj.avanzar(24 * 3600 + 60);
        registro.añadir({ tipo: 'nota', de: 'usuario', a: 'usuario', titulo: 'Pasan 24 h sin más firmas (reloj simulado)' });
        const r = await AS.caducarConjunta(ctx.m, ctx.sesionId);
        return r.resuelta ? null : cerrarAutorizacion(ctx, r.jarm, { despues: usarDatos });
      }
    }
  },
  'firma-remota': {
    titulo: 'Firma desde un móvil real', quien: 'AS → apoderados · otro dispositivo (Supabase Realtime)', dispositivo: 'jorge',
    func: 'El banco ha avisado a los apoderados pendientes y ha generado un enlace de un solo uso para Jorge Paz. Ábrelo en otro móvil: Jorge se autenticará y firmará allí contra el mismo banco en la nube, y el móvil de Lucía y el diagrama se actualizarán solos.',
    alPulsar: 'Esta pantalla espera a que Jorge firme o rechace desde el otro móvil. Con su firma se alcanzan 2 de 3: el banco materializa el grant y Finanzia recibe el JARM.',
    refs: ['Cap. 8.8'],
    pantalla: pantallaQR,
    pantallaEspera: (ctx) => pantallaLucia(ctx),
    acciones: {
      copiar: async (ctx) => { try { await navigator.clipboard.writeText(ctx.enlace); } catch { /* sin portapapeles */ } return null; },
      simular: () => 'jorge-aviso',
      // La firma (o el rechazo) llega desde el otro dispositivo por Realtime.
      remoto: async (ctx, r) => (r?.jarm ? cerrarAutorizacion(ctx, r.jarm, { despues: usarDatos }) : null)
    }
  },
  'jorge-aviso': {
    titulo: 'Aviso en el móvil de Jorge Paz', quien: 'AS → apoderados (canal del banco)', dispositivo: 'jorge',
    func: (ctx) => `Jorge Paz, el segundo apoderado, recibe en su móvil una notificación de ${B(ctx)}. Lucía espera en el suyo. El perfil no define cómo se avisa a los apoderados: depende de los procedimientos de cada EPD.`,
    alPulsar: (ctx) => `Jorge abre la app de ${B(ctx)} desde la notificación dos horas después (reloj simulado): el plazo de 24 h sigue corriendo.`,
    refs: ['Cap. 8.8'], principal: 'abrir',
    pantalla: (ctx) => movil({
      app: 'bloqueo',
      cuerpo: `<div class="notificacion"><p class="notificacion-cab"><span class="punto"></span>${B(ctx).toUpperCase()}<span class="hace">ahora</span></p>
        <strong>Tu firma es necesaria</strong>
        <p>Finanzia (ficticia) solicita acceso a datos de ${EMPRESA}. Lucía Ramos ya firmó.</p></div>`,
      pie: btn('Abrir la notificación', 'abrir', { tipo: 'secondary', ico: 'campana' })
    }),
    pantallaEspera: (ctx) => pantallaLucia(ctx),
    acciones: {
      abrir: () => {
        reloj.avanzar(2 * 3600);
        registro.añadir({ tipo: 'nota', de: 'usuario', a: 'usuario', titulo: 'Pasan 2 h hasta que Jorge abre la notificación (reloj simulado)', nota: 'Las firmas deben completarse en 24 h desde la primera (Cap. 8.8). El plazo de 20 min no aplica a la actuación conjunta (Cap. 8.2).' });
        return 'jorge-sca';
      }
    }
  },
  'jorge-sca': {
    titulo: 'Jorge Paz se autentica', quien: 'Jorge Paz · app de la EPD', dispositivo: 'jorge',
    func: 'Jorge abre la app de su banco. Para firmar necesita su propia autenticación reforzada, que se guardará como evidencia de su firma.',
    alPulsar: 'El banco comprueba que Jorge es apoderado con poderes vigentes y que la solicitud sigue dentro de las 24 h.',
    refs: ['Cap. 8.8', 'Anexo 1 · 6'], principal: 'autenticar',
    pantalla: () => movil({
      app: 'epd', titulo: 'Confirma que eres tú',
      cuerpo: `${campo('Documento', `DNI · ${JORGE.dni}`)}
        ${campo('Clave de internet', '••••••')}
        ${aviso('', 'cara', '', 'Después confirmarás con tu rostro.')}`,
      pie: btn('Verificar con mi rostro', 'autenticar', { ico: 'cara' })
    }),
    pantallaEspera: (ctx) => pantallaLucia(ctx),
    acciones: {
      autenticar: async (ctx) => {
        if (await AS.autenticarFirmante(ctx.m, ctx.sesionId, JORGE.nombre, JORGE.dni)) return 'jorge-revision';
        const r = await AS.caducarConjunta(ctx.m, ctx.sesionId);
        if (r.resuelta) return null;
        return cerrarAutorizacion(ctx, r.jarm, { despues: usarDatos });
      }
    }
  },
  'jorge-revision': {
    titulo: 'Jorge Paz revisa y firma', quien: 'Jorge Paz ↔ AS (SCA)', dispositivo: 'jorge',
    func: 'Identidad de Jorge verificada con autenticación reforzada. El banco le muestra la misma solicitud que vio Lucía: entidad, finalidad literal, permisos, productos y vigencia, y quién la inició.',
    alPulsar: (ctx) => (ctx.m.escenario === 'firma-rechazada'
      ? 'Rechazar: según la política interna del banco (no normada), la solicitud decae y Finanzia recibe access_denied. No se crea grant.'
      : 'Firmar: se alcanzan 2 de 3 firmas. El banco materializa el grant y responde por JARM; Finanzia canjea el código y consulta las APIs. El ID Token será de Lucía, que inició la solicitud.'),
    refs: ['Cap. 8.8'], principal: (ctx) => (ctx.m.escenario === 'firma-rechazada' ? 'rechazar' : 'firmar'),
    pantalla: (ctx) => {
      const s = sesionDe(ctx);
      const lucia = s.conjunta.firmantes[0];
      return movil({
        app: 'epd', titulo: 'Firma pendiente', sub: EMPRESA,
        cuerpo: `${bloque('Solicitado por', `<p>Lucía Ramos · firmó a las ${hora(lucia.hora)}</p>`)}
          ${bloque('Entidad', '<p>Finanzia (ficticia)</p>')}
          ${bloque('Finalidad', `<p class="literal">${ctx.ad[0].purpose.detail}</p>`)}
          ${bloque('Qué datos', permisos(resumenAD(ctx.ad)))}
          ${bloque('Productos', permisos(s.identificadores.map((id) => descProducto(producto(id)))))}
          ${bloque('Vigencia', `<p>${fecha(ctx.ad[0].validFrom)} – ${fecha(ctx.ad[0].validTo)} · semanal</p>`)}
          ${aviso('', 'firma', '', `Con tu firma se completan ${REGLA_FIRMAS.requeridas} de ${REGLA_FIRMAS.requeridas}.`)}`,
        pie: `${btn('Firmar', 'firmar', { ico: 'firma' })}${btn('Rechazar', 'rechazar', { tipo: 'ghost' })}`
      });
    },
    pantallaEspera: (ctx) => pantallaLucia(ctx),
    acciones: {
      firmar: async (ctx) => {
        const r = await AS.firmar(ctx.m, ctx.sesionId, JORGE.nombre);
        if (r.pendiente || r.resuelta) return null;
        return cerrarAutorizacion(ctx, r.jarm, { despues: usarDatos });
      },
      rechazar: async (ctx) => {
        const r = await AS.rechazarFirma(ctx.m, ctx.sesionId, JORGE.nombre);
        if (r.resuelta) return null;
        return cerrarAutorizacion(ctx, r.jarm, { despues: usarDatos });
      }
    }
  }
};

// ---------- 3 · Ampliar ----------
const NUEVA = 'ReadOverdraftLimits';
const pasosAmpliar = {
  login: pasoLoginERD('bancos', 'Esta vez Finanzia le propondrá compartir un dato más.'),
  bancos: pasoBancosERD('ficha', { soloActivos: true }),
  ficha: fichaConsultada({
    alPulsar: 'Finanzia muestra su propuesta para ampliar el consentimiento.', principal: 'ampliar',
    pantalla: (ctx) => fichaERD(ctx, { pie: btn('Compartir más datos', 'ampliar', { ico: 'mas' }) }),
    acciones: { ampliar: () => 'propuesta' }
  }),
  propuesta: {
    titulo: 'Propuesta de ampliación en Finanzia', quien: 'Usuario · ERD',
    func: 'Finanzia propone añadir «Límites de sobregiro»: lo ya autorizado, la finalidad y la vigencia no cambian.',
    alPulsar: 'Finanzia envía una nueva PAR con grant_management_action = merge y el mismo grant_id. El banco exigirá autenticar de nuevo a la usuaria.',
    refs: ['Cap. 8.5', 'Cap. 8.9'], principal: 'continuar',
    pantalla: (ctx) => movil({
      titulo: 'Añadir un dato más',
      cuerpo: `${bloque('Ya compartes', permisos(ctx.ad[0].actions.map((a) => etiquetaAction(CUENTAS, a))))}
        ${bloque('Nuevo', permisos([[etiquetaAction(CUENTAS, NUEVA), 'nuevo']]))}
        ${aviso('', 'info', '', `Misma finalidad y misma vigencia. ${B(ctx)} te pedirá confirmar de nuevo.`)}`,
      pie: btn(`Confirmar en ${B(ctx)}`, 'continuar', { ico: 'flecha' })
    }),
    acciones: {
      continuar: async (ctx) => {
        ctx.adNuevo = [{ ...ctx.ad[0], actions: [...ctx.ad[0].actions, NUEVA] }];
        const r = await E.solicitar(ctx, { accion: 'merge', grantId: ctx.tokens.grantId, ad: ctx.adNuevo, scope: E.SCOPE_ALTA });
        if (r.estado !== 201) return errorERD(ctx, 'No pudimos iniciar la ampliación', '', r);
        E.redirigir(ctx);
        return 'redireccion';
      }
    }
  },
  redireccion: pasoRedireccion('sca'),
  sca: pasoSCA('confirmar'),
  confirmar: {
    titulo: 'Confirmación en el banco', quien: 'Usuario ↔ AS (SCA)',
    func: 'Identidad verificada de nuevo, como exige toda ampliación. El banco presenta solo lo que se añade; lo ya autorizado aparece plegado y sin cambios.',
    alPulsar: 'Autorizar: el banco amplía el mismo grant y responde por JARM. Finanzia canjea el código, comprueba que el refresh token anterior ya no sirve y consulta los límites de sobregiro.',
    refs: ['Cap. 8.5'], principal: 'autorizar',
    pantalla: (ctx) => {
      const cuentas = productosDe(ctx, CUENTAS, [...ctx.seleccion]);
      return movil({
        app: 'epd', titulo: 'Finanzia quiere ampliar su acceso',
        cuerpo: `${bloque('Se añade', permisos([[`${etiquetaAction(CUENTAS, NUEVA)} · ${cuentas.map(descProducto).join(', ')}`, 'nuevo']]))}
          <details class="metodo"><summary>Ya autorizado (sin cambios)</summary><div class="metodo-cuerpo">${permisos(resumenAD(grantDe(ctx).ad))}</div></details>
          ${bloque('Finalidad', `<p class="literal">${ctx.ad[0].purpose.detail}</p>`)}`,
        pie: `${btn('Autorizar ampliación', 'autorizar')}${btn('Rechazar', 'rechazar', { tipo: 'ghost' })}`
      });
    },
    acciones: {
      autorizar: async (ctx) => {
        const d = await E.aprobar(ctx, true);
        return cerrarAutorizacion(ctx, d.jarm, {
          despues: async (c) => {
            await E.renovar(c, c.refreshAnterior);
            rechazoEsperado('Se intenta renovar con el refresh token anterior: el merge lo invalidó (Cap. 8.5).');
            c.sobregiros = [];
            for (const p of productosDe(c, CUENTAS, [...c.seleccion])) {
              const r = await E.api(c, `/accounts/v1/accounts/${p.id}/overdraft-limits`);
              if (r.estado === 200) c.sobregiros.push({ p, limite: Number(r.cuerpo.data.limit.amount) });
            }
            return 'ampliado';
          }
        });
      },
      rechazar: async (ctx) => { const d = await E.aprobar(ctx, false); await E.recibirJARM(ctx, d.jarm); return 'cancelado'; }
    }
  },
  ampliado: {
    titulo: 'Resultado de la ampliación', quien: 'AS → ERD (JARM) · ERD → AS (token) · ERD → RS',
    func: 'El banco actualizó el grant (merge) manteniendo el grant_id. El nuevo canje invalidó la familia de refresh tokens anterior: el intento de renovación con el antiguo se rechaza. La nueva API de sobregiro ya responde.',
    refs: ['Cap. 8.5', 'Cap. 8.6'],
    pantalla: (ctx) => fichaERD(ctx, {
      nuevos: [NUEVA],
      arriba: `${aviso('ok', 'check', 'Ampliación confirmada', 'Es el mismo consentimiento, con un dato más.')}
        ${ctx.sobregiros.length ? bloque('Límites de sobregiro', permisos(ctx.sobregiros.map((x) => `${descProducto(x.p)}: ${soles(x.limite)}`))) : ''}`,
      pie: btn('Volver al inicio', 'inicio', { tipo: 'secondary', ico: 'izquierda' })
    })
  },
  'error-erd': pasoErrorERD, 'error-banco': pasoErrorBanco, cancelado: pasoCancelado
};

// ---------- 4 · Reemplazar ----------
const ALCANCE_NUEVO = ['ReadAccountList', 'ReadAccountBalances'];
function diferenciaReemplazo(ctx) {
  const actual = grantDe(ctx).ad;
  const items = [];
  for (const o of actual) {
    const nuevo = ctx.adNuevo?.find((n) => n.type === o.type) || (o.type === CUENTAS ? { actions: ALCANCE_NUEVO } : { actions: [] });
    for (const a of o.actions) items.push([`${TYPES[o.type].nombre}: ${minus(etiquetaAction(o.type, a))}`, nuevo.actions.includes(a) ? '' : 'fuera']);
  }
  return items;
}

const pasosReemplazar = {
  login: pasoLoginERD('bancos', 'Esta vez Finanzia le propondrá cambiar lo que comparte.'),
  bancos: pasoBancosERD('ficha', { soloActivos: true }),
  ficha: fichaConsultada({
    alPulsar: 'Finanzia muestra su propuesta para sustituir el alcance del consentimiento.', principal: 'cambiar',
    pantalla: (ctx) => fichaERD(ctx, { pie: btn('Cambiar lo que comparto', 'cambiar', { ico: 'cambio' }) }),
    acciones: { cambiar: () => 'propuesta' }
  }),
  propuesta: {
    titulo: 'Propuesta de cambio en Finanzia', quien: 'Usuario · ERD',
    func: 'Finanzia propone sustituir todo su alcance por solo el listado y los saldos de las cuentas: se retirarían los movimientos y las tarjetas.',
    alPulsar: 'Finanzia envía una nueva PAR con grant_management_action = replace, el mismo grant_id y el alcance completo nuevo. El banco exigirá autenticar de nuevo.',
    refs: ['Cap. 8.5'], principal: 'continuar',
    pantalla: (ctx) => movil({
      titulo: 'Cambiar lo que compartes',
      cuerpo: `${bloque('Quedará así', permisos(diferenciaReemplazo(ctx)))}
        ${aviso('warn', 'alerta', '', 'El nuevo acceso <strong>sustituye</strong> al actual.')}`,
      pie: btn(`Confirmar en ${B(ctx)}`, 'continuar', { ico: 'flecha' })
    }),
    acciones: {
      continuar: async (ctx) => {
        ctx.adNuevo = [{ ...ctx.ad[0], actions: ALCANCE_NUEVO }];
        const r = await E.solicitar(ctx, { accion: 'replace', grantId: ctx.tokens.grantId, ad: ctx.adNuevo, scope: E.SCOPE_ALTA });
        if (r.estado !== 201) return errorERD(ctx, 'No pudimos iniciar el cambio', '', r);
        E.redirigir(ctx);
        return 'redireccion';
      }
    }
  },
  redireccion: pasoRedireccion('sca'),
  sca: pasoSCA('confirmar'),
  confirmar: {
    titulo: 'Lo que entra y lo que sale', quien: 'Usuario ↔ AS (SCA)',
    func: 'Identidad verificada de nuevo. El banco muestra qué se mantiene y qué se retira antes de autorizar. Mismo titular, mismo cliente y mismo grant_id.',
    alPulsar: 'Autorizar: el banco sustituye el alcance del grant y responde por JARM. Finanzia canjea el código y comprueba que pedir movimientos ya da 403.',
    refs: ['Cap. 8.5'], principal: 'autorizar',
    pantalla: (ctx) => movil({
      app: 'epd', titulo: 'Nuevo acceso para Finanzia',
      cuerpo: `${bloque('Quedará así', permisos(diferenciaReemplazo(ctx)))}
        ${aviso('warn', 'alerta', '', 'Este acceso <strong>sustituye</strong> al actual.')}`,
      pie: `${btn('Autorizar el cambio', 'autorizar')}${btn('Mantener el actual', 'rechazar', { tipo: 'ghost' })}`
    }),
    acciones: {
      autorizar: async (ctx) => {
        ctx.seleccion = new Set([...ctx.seleccion].filter((id) => producto(id).type === CUENTAS));
        const d = await E.aprobar(ctx, true);
        return cerrarAutorizacion(ctx, d.jarm, {
          despues: async (c) => {
            // Una cuenta que sigue consentida: el 403 se debe solo a que se retiraron los movimientos.
            const cuenta = [...c.seleccion].find((id) => producto(id)?.type === CUENTAS);
            if (!cuenta) return 'reemplazado';
            c.prueba = await E.api(c, `/accounts/v1/accounts/${cuenta}/transactions`);
            rechazoEsperado('Tras el replace, los movimientos ya no están consentidos: el RS responde 403 (Anexo 4 · 4.6).');
            return 'reemplazado';
          }
        });
      },
      rechazar: async (ctx) => { const d = await E.aprobar(ctx, false); await E.recibirJARM(ctx, d.jarm); return 'cancelado'; }
    }
  },
  reemplazado: {
    titulo: 'Resultado del reemplazo', quien: 'AS → ERD (JARM) · ERD → AS (token) · ERD → RS',
    func: 'El banco sustituyó el alcance del grant (replace) manteniendo el grant_id. Finanzia canjeó el código y comprobó que pedir movimientos ahora devuelve 403 insufficient_scope.',
    refs: ['Cap. 8.5', 'Anexo 4 · 4.6'],
    pantalla: (ctx) => fichaERD(ctx, {
      arriba: `${aviso('ok', 'check', 'Acceso actualizado')}
        ${ctx.prueba?.estado === 403 ? aviso('', 'escudo', 'Comprobado', 'Finanzia ya no puede leer tus movimientos (403).') : ''}`,
      pie: btn('Volver al inicio', 'inicio', { tipo: 'secondary', ico: 'izquierda' })
    })
  },
  'error-erd': pasoErrorERD, 'error-banco': pasoErrorBanco, cancelado: pasoCancelado
};

// ---------- 5 · Revocar desde la ERD ----------
const pasosRevocarERD = {
  login: pasoLoginERD('bancos', 'Esta vez quiere dejar de compartir sus datos con Finanzia.'),
  bancos: pasoBancosERD('ficha', { soloActivos: true }),
  ficha: fichaConsultada({
    func: 'La usuaria decide dejar de compartir. Es irreversible: se confirma en una hoja con el foco en «Cancelar».',
    alPulsar: (ctx) => (ctx.hoja
      ? 'Dejar de compartir: Finanzia envía una PAR con scope grant_management_revoke y el grant_id, sin offline_access ni authorization_details ni grant_management_action.'
      : 'Se abre la hoja de confirmación.'),
    refs: ['Cap. 8.7'], principal: (ctx) => (ctx.hoja ? 'continuar' : 'pedir'),
    pantalla: (ctx) => fichaERD(ctx, {
      pie: btn('Dejar de compartir', 'pedir', { tipo: 'peligro', ico: 'papelera' }),
      extra: ctx.hoja ? hoja('¿Dejar de compartir con Finanzia?', `No se puede deshacer. Tendrás que confirmarlo en ${B(ctx)}.`,
        `${btn('Cancelar', 'cancelar', { tipo: 'secondary', foco: true })}${btn('Dejar de compartir', 'continuar', { tipo: 'peligro' })}`) : ''
    }),
    acciones: {
      pedir: (ctx) => { ctx.hoja = true; return null; },
      cancelar: (ctx) => { ctx.hoja = false; return null; },
      continuar: async (ctx) => {
        ctx.hoja = false;
        const scope = ctx.m.escenario === 'offline-revoke' ? 'openid offline_access grant_management_revoke' : 'openid grant_management_revoke';
        const r = await E.solicitar(ctx, { grantId: ctx.tokens.grantId, scope });
        if (r.estado !== 201) return errorERD(ctx, 'No pudimos iniciar la revocación', 'Es un error de integración de Finanzia. Tu consentimiento sigue igual.', r);
        E.redirigir(ctx);
        return 'redireccion';
      }
    }
  }),
  redireccion: pasoRedireccion('sca'),
  sca: pasoSCA('confirmar'),
  confirmar: {
    titulo: 'Confirmación en el banco', quien: 'Usuario ↔ AS (SCA)',
    func: 'Identidad verificada: toda revocación iniciada en la ERD exige una autenticación específica. El banco muestra el detalle del grant que se va a revocar.',
    alPulsar: 'Confirmar: el banco responde por JARM; Finanzia obtiene un token solo válido para ese grant (sin refresh), llama a DELETE /grants/{id} y prueba el token antiguo. Cancelar: access_denied y el grant sigue igual.',
    refs: ['Cap. 8.7', 'Cap. 8.9'], principal: 'confirmar',
    pantalla: (ctx) => movil({
      app: 'epd', titulo: 'Finanzia dejará de acceder a tus datos',
      cuerpo: `${bloque('Accesos que terminan', permisos(grantDe(ctx).ad.flatMap((o) => o.identifier.map((id) => [`${descProducto(producto(id))}`, 'fuera']))))}
        ${aviso('warn', 'alerta', '', 'Es definitivo. Para volver a compartir habrá que dar un consentimiento nuevo.')}`,
      pie: `${btn('Confirmar revocación', 'confirmar', { tipo: 'peligro' })}${btn('Cancelar', 'cancelar', { tipo: 'ghost' })}`
    }),
    acciones: {
      confirmar: async (ctx) => {
        const d = await E.aprobar(ctx, true);
        return cerrarAutorizacion(ctx, d.jarm, {
          destino: 'revocacion',
          despues: async (c) => {
            c.tiempos = { confirmado: reloj.ahora() };
            const r = await E.revocar(c);
            if (r.estado !== 204) return errorERD(c, 'No pudimos revocar', '', r);
            c.tiempos.evento = reloj.ahora();
            return 'revocado';
          }
        });
      },
      cancelar: async (ctx) => { const d = await E.aprobar(ctx, false); await E.recibirJARM(ctx, d.jarm); return 'sin-cambios'; }
    }
  },
  revocado: {
    titulo: 'Resultado y propagación', quien: 'AS → ERD (JARM) · ERD → AS (token, DELETE) · AS → ERD (evento)',
    func: 'El banco revocó el grant con DELETE /grants/{id} (204) usando un token solo válido para ese grant. Los refresh tokens se anularon al instante y el evento firmado llegó a Finanzia en menos de 5 min.',
    alPulsar: 'Finanzia intenta actualizar la evaluación con el access token que tenía antes de la revocación, para comprobar que ya no sirve.',
    refs: ['Cap. 8.7', 'Cap. 11.3'], principal: 'probar',
    pantalla: (ctx) => movil({
      titulo: 'Revocación completada',
      cuerpo: `<ol class="pasos-m">
          <li class="hecho"><span class="n">${icono('check')}</span><span><strong>Confirmado en ${B(ctx)}</strong><br><span class="s">${hora(ctx.tiempos.confirmado)}</span></span></li>
          <li class="hecho"><span class="n">${icono('check')}</span><span><strong>Accesos anulados</strong><br><span class="s">Al instante</span></span></li>
          <li class="hecho"><span class="n">${icono('check')}</span><span><strong>Participantes avisados</strong><br><span class="s">${hora(ctx.tiempos.evento)} · plazo máximo 5 min</span></span></li>
        </ol>`,
      pie: btn('Actualizar mi evaluación', 'probar', { tipo: 'secondary', ico: 'reiniciar' })
    }),
    acciones: {
      probar: async (ctx) => {
        ctx.prueba = await E.api(ctx, '/accounts/v1/accounts');
        rechazoEsperado('Se usa el access token anterior: la introspección ve el grant revocado y el RS responde 401 (Cap. 8.7).');
        return 'prueba';
      }
    }
  },
  prueba: {
    titulo: 'Acceso tras la revocación', quien: 'ERD → RS (API) · RS → AS (introspección)',
    func: 'Finanzia ha intentado leer las cuentas con el access token anterior. Aunque el token no ha caducado, la introspección indica que su grant está revocado y el RS responde 401 invalid_token: la revocación es efectiva de inmediato.',
    refs: ['Cap. 7.1.1', 'Cap. 8.7', 'Anexo 4 · 4.6'],
    pantalla: (ctx) => movil({
      titulo: 'Tu evaluación',
      cuerpo: `${centro('escudo', '', `Ya no compartes datos de ${B(ctx)}`, 'No podemos actualizar tu evaluación porque revocaste el acceso.')}
        <p class="codigo-error">${ctx.prueba?.estado} ${ctx.prueba?.cuerpo?.error || ''}</p>`,
      pie: `${btn('Volver al inicio', 'inicio', { tipo: 'secondary', ico: 'izquierda' })}${btn('Volver a empezar', 'reiniciar', { tipo: 'ghost', ico: 'reiniciar' })}`
    })
  },
  'sin-cambios': {
    titulo: 'Revocación cancelada', quien: 'Usuario · ERD', fin: true,
    func: 'Si se cancela en el banco, este responde access_denied por JARM y el grant sigue autorizado.',
    refs: ['Cap. 8.7'],
    pantalla: () => movil({ titulo: 'Mis bancos', cuerpo: centro('check', 'ok', 'No se ha cambiado nada', 'Sigues compartiendo tus datos con Finanzia.'), pie: btn('Volver al inicio', 'inicio', { tipo: 'secondary', ico: 'izquierda' }) })
  },
  'error-erd': pasoErrorERD, 'error-banco': pasoErrorBanco, cancelado: pasoCancelado
};

// ---------- 6 · Revocar desde el banco ----------
const pasosRevocarEPD = {
  entidad: pasoEntidadBanca('acceso'),
  acceso: pasoAccesoBanca('banca', 'Esta vez la usuaria quiere dejar de compartir datos con Finanzia desde su banco.'),
  banca: pasoListaBanca('detalle', 'Se abre el detalle del acceso de Finanzia; la banca lo lee de su propio AS.'),
  detalle: {
    titulo: 'Revocar desde el banco', quien: 'Banca EPD → AS (consulta interna)',
    func: 'La banca ha leído el consentimiento en su propio AS por una interfaz interna y muestra finalidad, permisos y productos. La usuaria ya está autenticada en su banca, así que no hace falta PAR.',
    alPulsar: (ctx) => (ctx.hoja
      ? 'Revocar: la banca pide a su propio AS, por una interfaz interna no normada, que revoque el grant. Sin PAR ni token grant_management_revoke. Después el banco avisa a Finanzia con un evento firmado.'
      : 'Se abre la hoja de confirmación.'),
    refs: ['Cap. 8.7', 'Cap. 8.9'], principal: (ctx) => (ctx.hoja ? 'revocar' : 'pedir'),
    entrar: (ctx) => AS.consultarDesdeEPD(ctx.m, ctx.grantBanca),
    pantalla: (ctx) => {
      const g = ctx.m.as.grants.get(ctx.grantBanca);
      const propio = deFinanzia(g) && estadoGrant(g) === 'Authorised';
      return pantallaDetalleBanca(ctx, {
        pie: propio ? btn(`Revocar acceso de ${g.erd}`, 'pedir', { tipo: 'peligro' }) : `${aviso('', 'info', '', estadoGrant(g) === 'Authorised' ? 'En esta demo solo se revoca el acceso de Finanzia.' : 'Este consentimiento ya no está activo.')}${btn('Volver a la lista', 'volver', { tipo: 'secondary' })}`,
        extra: ctx.hoja ? hoja(`¿Revocar el acceso de ${g.erd}?`, 'Dejará de ver tus datos de inmediato.', `${btn('Cancelar', 'cancelar', { tipo: 'secondary', foco: true })}${btn('Revocar', 'revocar', { tipo: 'peligro' })}`) : ''
      });
    },
    acciones: {
      pedir: (ctx) => { ctx.hoja = true; return null; },
      cancelar: (ctx) => { ctx.hoja = false; return null; },
      volver: () => 'banca',
      revocar: async (ctx) => {
        ctx.hoja = false;
        await AS.revocarDesdeEPD(ctx.m, ctx.grantBanca);
        ctx.tiempos = { evento: reloj.ahora() };
        return 'aviso';
      }
    }
  },
  aviso: {
    titulo: 'Aviso en Finanzia', quien: 'Banca EPD → AS (revocación interna) · AS → ERD (webhook)',
    func: 'La banca pidió a su AS, por una interfaz interna, revocar el grant: sin PAR ni token grant_management_revoke, que el perfil solo exige cuando revoca la ERD. El AS lo pasó a Revoked e invalidó la familia de tokens. Después envió a Finanzia un CloudEvent firmado por mTLS; Finanzia lo verificó, respondió 202 y actualizó el estado. El evento solo lleva tipo, identificador, origen y hora.',
    refs: ['Cap. 8.7', 'Cap. 11.1', 'Cap. 11.2', 'Cap. 11.3'],
    pantalla: (ctx) => movil({
      titulo: 'Avisos',
      cuerpo: `${aviso('warn', 'campana', `${B(ctx)} ya no comparte tus datos`, `Lo decidiste desde tu banco. Hoy, ${hora(ctx.tiempos.evento)}.`)}
        <div class="lista-m">${fila({ ico: 'banco', t: B(ctx), s: `<span class="tag bad">${ctx.m.erd.estados[ctx.grantBanca] || 'Revocado'} desde el banco</span>`, fin: '' })}</div>`,
      pie: btn('Volver al inicio', 'inicio', { tipo: 'secondary', ico: 'izquierda' })
    })
  }
};

// ---------- Catálogo de flujos ----------
// Las opciones de gestión no preparan nada al empezar: el consentimiento (de ejemplo o de la cartera)
// se carga cuando la usuaria lo elige en «Mis bancos» (Finanzia) o al elegir su banca (EPD).

// ---------- Consultar en Finanzia ----------
const pasosConsultaERD = {
  login: pasoLoginERD('bancos', 'Quiere ver qué comparte con Finanzia.'),
  bancos: pasoBancosERD('ficha'),
  ficha: fichaConsultada({
    func: 'Finanzia solo ve sus propios consentimientos: los que la usuaria haya dado a otras apps no le constan.',
    alPulsar: 'Consultar de nuevo repite GET /grants/{grant_id}; si el access token ha caducado, Finanzia lo renueva antes.',
    pantalla: (ctx) => fichaERD(ctx, { pie: btn('Consultar de nuevo', 'consultar', { tipo: 'secondary', ico: 'reiniciar' }) }),
    acciones: { consultar: async (ctx) => { await E.consultar(ctx); return null; } }
  })
};

// ---------- Consultar en la banca ----------
const pasosConsultaEPD = {
  entidad: pasoEntidadBanca('acceso'),
  acceso: pasoAccesoBanca('lista', 'Quiere ver a qué apps ha dado acceso a sus datos.'),
  lista: pasoListaBanca('detalle', 'Se abre el detalle del consentimiento elegido; la banca lo lee de su propio AS.'),
  detalle: {
    titulo: 'Detalle del consentimiento en la banca', quien: 'Banca EPD → AS (consulta interna)',
    func: 'La banca ha leído el consentimiento en su propio AS por una interfaz interna (no normada): sin token grant_management_query, porque usa la sesión de su canal. Muestra finalidad, permisos, productos, vigencia y estado.',
    alPulsar: 'Volver a la lista para consultar otro consentimiento.',
    refs: ['Cap. 8.3', 'Cap. 8.7'], principal: 'volver',
    entrar: (ctx) => AS.consultarDesdeEPD(ctx.m, ctx.grantBanca),
    pantalla: (ctx) => pantallaDetalleBanca(ctx, { pie: btn('Volver a la lista', 'volver', { tipo: 'secondary', ico: 'izquierda' }) }),
    acciones: { volver: () => 'lista' }
  }
};

// Grupos de la portada.
export const GRUPOS = [
  { id: 'alta', nombre: 'Dar un consentimiento', texto: 'La usuaria autoriza a Finanzia (ERD) a leer sus datos en su banco, caja o financiera (EPD).', icono: 'firma' },
  { id: 'erd', nombre: 'Gestionar desde Finanzia', texto: 'La app que recibe los datos gestiona sus propios consentimientos con la API de Grant Management.', icono: 'movil' },
  { id: 'epd', nombre: 'Gestionar desde el banco', texto: 'En su banca, la usuaria ve y revoca los consentimientos que ha dado a cualquier app.', icono: 'banco' }
];

export const FLUJOS = [
  {
    id: 'alta', grupo: 'alta', nombre: 'Alta del consentimiento', sub: 'PAR + RAR + SCA + JARM + PKCE · create',
    resumen: 'La usuaria conecta su banco: solicitud PAR firmada, autenticación reforzada, consentimiento, canje del código y primer uso de las APIs.',
    refs: ['Cap. 5', 'Cap. 7', 'Cap. 8.4'],
    escenarios: ['normal', 'uri-caducado', 'uri-reutilizado', 'dni-distinto', 'fuera-rol', 'vigencia-excesiva', 'pkce-erroneo', 'codigo-caducado', 'cert-distinto', 'sin-firma-http'],
    inicio: 'inicio', camino: ['inicio', 'resumen', 'redireccion', 'sca', 'consentimiento', 'resultado'],
    preparar: async (ctx) => { ctx.ad = E.adAlta(ctx); },
    pasos: pasosAlta
  },
  {
    id: 'conjunta', grupo: 'alta', nombre: 'Actuación conjunta', sub: 'Regla N-de-M · plazo de 24 h · dos dispositivos', opciones: { conjunta: true },
    resumen: 'Los productos de una empresa exigen 2 de 3 apoderados: la segunda firma llega horas después, desde otro móvil.',
    refs: ['Cap. 8.2', 'Cap. 8.8'],
    dispositivos: { lucia: 'Móvil de Lucía Ramos', jorge: 'Móvil de Jorge Paz' },
    escenarios: ['normal', 'firma-rechazada', 'firmas-vencidas'], inicio: 'inicio',
    camino: ['inicio', 'resumen', 'redireccion', 'sca', 'consentimiento', 'firmas', 'jorge-aviso', 'jorge-sca', 'jorge-revision', 'resultado'],
    preparar: async (ctx) => { ctx.ad = E.adAlta(ctx); },
    pasos: { ...pasosAlta, ...pasosConjunta }
  },
  {
    id: 'consulta-erd', grupo: 'erd', previo: true, nombre: 'Consultar en Finanzia', sub: 'Grant Management · query',
    resumen: 'Finanzia renueva su token y consulta estado, alcance y vigencia de su consentimiento, sin pedir nada a la usuaria.',
    refs: ['Cap. 8.5', 'Cap. 8.6'],
    escenarios: ['normal'], inicio: 'login', camino: ['login', 'bancos', 'ficha'],
    pasos: pasosConsultaERD
  },
  {
    id: 'ampliar', grupo: 'erd', previo: true, nombre: 'Ampliar', sub: 'Grant Management · merge',
    resumen: 'Finanzia pide un dato más sobre el mismo grant: nueva autenticación y la familia de refresh tokens anterior deja de valer.',
    refs: ['Cap. 8.5'],
    escenarios: ['normal'], inicio: 'login', camino: ['login', 'bancos', 'ficha', 'propuesta', 'redireccion', 'sca', 'confirmar', 'ampliado'], pasos: pasosAmpliar
  },
  {
    id: 'reemplazar', grupo: 'erd', previo: true, nombre: 'Reemplazar', sub: 'Grant Management · replace',
    resumen: 'Finanzia sustituye todo el alcance por otro menor: lo retirado deja de estar accesible al instante (403).',
    refs: ['Cap. 8.5', 'Anexo 4'],
    escenarios: ['normal'], inicio: 'login', camino: ['login', 'bancos', 'ficha', 'propuesta', 'redireccion', 'sca', 'confirmar', 'reemplazado'], pasos: pasosReemplazar
  },
  {
    id: 'revocar-erd', grupo: 'erd', previo: true, nombre: 'Revocar desde Finanzia', sub: 'PAR de revocación · DELETE /grants · evento',
    resumen: 'Solicitud de revocación con autenticación específica, DELETE /grants y prueba de que el token anterior ya no sirve.',
    refs: ['Cap. 8.7', 'Cap. 11'],
    escenarios: ['normal', 'offline-revoke'], inicio: 'login', camino: ['login', 'bancos', 'ficha', 'redireccion', 'sca', 'confirmar', 'revocado', 'prueba'], pasos: pasosRevocarERD
  },
  {
    id: 'consulta-epd', grupo: 'epd', previo: true, nombre: 'Consultar en la banca', sub: 'Canal de la EPD · todas las apps',
    resumen: 'La usuaria entra en su banca y ve los consentimientos dados a todas las apps, también los revocados y expirados.',
    refs: ['Cap. 8.1', 'Cap. 8.3', 'Cap. 8.7'],
    escenarios: ['normal'], inicio: 'entidad', camino: ['entidad', 'acceso', 'lista', 'detalle'],
    pasos: pasosConsultaEPD
  },
  {
    id: 'revocar-epd', grupo: 'epd', previo: true, nombre: 'Revocar desde la banca', sub: 'Canal de la EPD · evento a la ERD',
    resumen: 'La usuaria revoca desde su banco, sin PAR: el grant pasa a Revoked y Finanzia recibe un evento firmado en menos de 5 min.',
    refs: ['Cap. 8.7', 'Cap. 11'],
    escenarios: ['normal'], inicio: 'entidad', camino: ['entidad', 'acceso', 'banca', 'detalle', 'aviso'], pasos: pasosRevocarEPD
  }
];

// Enlaces antiguos (#consulta/…) siguen funcionando.
export const ALIAS = { consulta: 'consulta-erd', errores: null };
