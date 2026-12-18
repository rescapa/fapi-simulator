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
  'uri-caducado': { nombre: 'request_uri caducado (más de 90 s)', flujo: 'alta', esperado: '400 invalid_request_uri · página de error de la entidad' },
  'uri-reutilizado': { nombre: 'request_uri reutilizado', flujo: 'alta', esperado: '400 invalid_request_uri + evento de seguridad' },
  'dni-distinto': { nombre: 'Entra una persona distinta a la de sfa_user', flujo: 'alta', esperado: '303 access_denied' },
  'fuera-rol': { nombre: 'Cliente sin rol ERD en el Directorio', flujo: 'alta', esperado: '400 unauthorized_client' },
  'vigencia-excesiva': { nombre: 'validTo mayor que la vigencia de BAN-01', flujo: 'alta', esperado: '400 invalid_authorization_details' },
  'pkce-erroneo': { nombre: 'code_verifier erróneo', flujo: 'alta', esperado: '400 invalid_grant' },
  'codigo-caducado': { nombre: 'Código de autorización caducado (más de 60 s)', flujo: 'alta', esperado: '400 invalid_grant' },
  'cert-distinto': { nombre: 'Certificado distinto al ligado al token', flujo: 'alta', esperado: '401 invalid_token' },
  'sin-firma-http': { nombre: 'Petición a la API sin firma HTTP', flujo: 'alta', esperado: '401 invalid_signature' },
  'vigencia-objeto': { nombre: 'Una de las finalidades con validTo mayor que su vigencia máxima', flujo: 'dos-finalidades', esperado: '400 invalid_authorization_details' },
  'offline-revoke': { nombre: 'offline_access junto con grant_management_revoke', flujo: 'revocar-erd', esperado: '400 invalid_scope' },
  'firma-rechazada': { nombre: 'Un apoderado rechaza la firma', flujo: 'conjunta', esperado: 'GET /pre-grants → Rejected · sin grant' },
  'firmas-vencidas': { nombre: 'Firmas conjuntas fuera de plazo (24 h)', flujo: 'conjunta', esperado: 'GET /pre-grants → Expired · sin grant' }
};

// Escenarios de error agrupados por el control que demuestran (portada).
export const CONTROLES = [
  { nombre: 'Solicitud PAR y autorización', escenarios: ['uri-caducado', 'uri-reutilizado', 'fuera-rol', 'vigencia-excesiva', 'vigencia-objeto'] },
  { nombre: 'Autenticación del usuario', escenarios: ['dni-distinto'] },
  { nombre: 'Canje del código', escenarios: ['pkce-erroneo', 'codigo-caducado'] },
  { nombre: 'Acceso a las APIs', escenarios: ['cert-distinto', 'sin-firma-http'] },
  { nombre: 'Revocación', escenarios: ['offline-revoke'] },
  { nombre: 'Actuación conjunta', escenarios: ['firma-rechazada', 'firmas-vencidas'] }
];

// ---------- Ayudas de contenido ----------
// Código y descripción del error: formato OAuth (AS) o ErrorResponse de las APIs de datos (Anexo 12 · IV.7).
const codigoError = (c) => c?.error || c?.errors?.[0]?.code || '';
const tecnico = (r) => { const d = r.cuerpo?.error_description || r.cuerpo?.errors?.[0]?.detail; return `${r.estado} ${codigoError(r.cuerpo)}${d ? ` · ${d}` : ''}`; };
const minus = (s) => s.charAt(0).toLowerCase() + s.slice(1);

function resumenAD(ad) {
  return ad.map((o) => `${TYPES[o.type].nombre}: ${o.actions.map((a) => minus(etiquetaAction(o.type, a))).join(', ')}`);
}

// ---------- Varias finalidades (Cap. 7.1) ----------
// Cada objeto de authorization_details tiene su finalidad, sus permisos, sus productos, su vigencia y
// su frecuencia. Los que comparten finalidad, vigencia y frecuencia se agrupan: con una sola finalidad
// las pantallas se ven como siempre.
const FRECUENCIA = { DAILY: 'cada día', WEEKLY: 'cada semana', MONTHLY: 'cada mes', YEARLY: 'cada año' };
const frecuencia = (o) => (o.recurringIndicator === false ? 'una sola vez' : FRECUENCIA[/FREQ=(\w+)/.exec(o.frequency || '')?.[1]] || 'periódicamente');
function porFinalidad(ad) {
  const grupos = new Map();
  for (const o of ad) {
    const k = JSON.stringify([o.purpose.code, o.purpose.detail, o.validFrom || null, o.validTo, frecuencia(o)]);
    if (!grupos.has(k)) grupos.set(k, { purpose: o.purpose, validFrom: o.validFrom, validTo: o.validTo, frecuencia: frecuencia(o), objetos: [] });
    grupos.get(k).objetos.push(o);
  }
  return [...grupos.values()];
}
const variasFinalidades = (ad) => porFinalidad(ad).length > 1;
const vigencia = (gr, creado) => `Del ${fecha(gr.validFrom || creado)} al ${fecha(gr.validTo)} · ${gr.frecuencia}`;
// Un bloque por finalidad: texto literal, permisos (y productos, si ya hay identifier), vigencia y frecuencia.
function bloquesFinalidad(ad, { titulo = 'Finalidad', creado, conProductos = false } = {}) {
  return porFinalidad(ad).map((gr, i) => bloque(`${titulo} ${i + 1} · ${gr.purpose.code}`, `
    <p class="literal">${gr.purpose.detail}</p>
    ${permisos(gr.objetos.map((o) => `${TYPES[o.type].nombre}: ${o.actions.map((a) => minus(etiquetaAction(o.type, a))).join(', ')}${conProductos && o.identifier?.length ? ` · ${productosCortos(o.identifier)}` : ''}`))}
    <p class="dim">${vigencia(gr, creado)}</p>`)).join('');
}
const textoFinalidades = (ad) => [...new Set(ad.map((o) => FINALIDADES[o.purpose.code]?.texto).filter(Boolean))].join(' · ');

// Productos de la entidad elegida y del titular (persona o empresa); con ids, solo esos.
function productosDe(ctx, type, ids) {
  return productosEntidad(ctx.m.banco, perfil(ctx.m)).filter((p) => p.type === type && (!ids || ids.includes(p.id)));
}

// Nombre de la entidad elegida y concordancia (el banco / la caja, la financiera).
const B = (ctx) => epd(ctx.m).nombre;
const conectada = (ctx) => (epd(ctx.m).ficticio === 'ficticia' ? 'conectada' : 'conectado');

const descProducto = (p) => `${p.nombre} ${p.mascara}`;

function grantDe(ctx) {
  const g = ctx.m.as.grants.get(ctx.grantVisto || ctx.tokens?.grantId);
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
  // Anexo 12 · II.9: faltan firmas. Finanzia guarda el sfa_pre_grant_id y consulta el estado de la solicitud.
  if (j.pendiente) {
    const r = await consultarEstado(ctx);
    if (r.estado !== 200) return errorERD(ctx, 'No pudimos consultar la solicitud', `${B(ctx)} no respondió a la consulta del estado. Inténtalo más tarde.`, r);
    return 'firmas';
  }
  if (j.error === 'access_denied') {
    if (/firmas/.test(j.descripcion)) return errorERD(ctx, 'La solicitud caducó', 'No se completaron las firmas necesarias en 24 horas. Puedes iniciarla de nuevo.', { estado: 303, cuerpo: { error: j.error, error_description: j.descripcion } });
    if (/decaída/.test(j.descripcion)) return errorERD(ctx, 'La solicitud caducó', 'Pasaron más de 20 minutos desde que Finanzia la inició. Vuelve a intentarlo.', { estado: 303, cuerpo: { error: j.error, error_description: j.descripcion } });
    if (/poderes/.test(j.descripcion)) return errorERD(ctx, 'La solicitud decayó', 'Uno de los apoderados ya no tiene poderes vigentes. No se ha compartido ningún dato.', { estado: 303, cuerpo: { error: j.error, error_description: j.descripcion } });
    if (/apoderado/.test(j.descripcion)) return errorERD(ctx, 'La empresa no autorizó el acceso', 'Uno de los apoderados de Comercial Lima SAC rechazó la solicitud. No se ha compartido ningún dato.', { estado: 303, cuerpo: { error: j.error, error_description: j.descripcion } });
    return 'cancelado';
  }
  if (j.error) return errorERD(ctx, `No pudimos validar la respuesta de ${B(ctx)}`, 'Por seguridad no seguimos adelante. No se ha compartido ningún dato.', { estado: 303, cuerpo: { error: j.error } });
  const t = await E.canjear(ctx, j.code, destino);
  if (t.estado !== 200) return errorERD(ctx, 'No pudimos completar la conexión', `${B(ctx)} no aceptó el cierre de la autorización. No se ha compartido ningún dato.`, t);
  return despues(ctx);
}

// ---------- Pasos compartidos ----------
const pasoRedireccion = (siguiente) => ({
  titulo: (ctx) => `Redirección a ${B(ctx)}`, quien: 'ERD → AS (PAR, mTLS) · ERD → navegador',
  func: (ctx) => `El AS de ${B(ctx)} ha validado la solicitud PAR (cliente, rol, redirect_uri y authorization_details, además de la firma del request object y la firma HTTP) y ha devuelto un request_uri de un solo uso que caduca a los 90 s. Finanzia redirige el navegador solo con client_id y request_uri.`,
  alPulsar: (ctx) => `El navegador abre el endpoint de autorización de ${B(ctx)}, que consume el request_uri y muestra su pantalla de acceso.`,
  refs: ['Cap. 5.2', 'Cap. 5.3'], principal: 'abrir',
  pantalla: (ctx) => movil({
    app: 'navegador', url: ctx.urlAutorizacion.replace('https://', ''),
    cuerpo: `${centro('banco', '', B(ctx), 'Acceso seguro a tu entidad')}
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
  titulo: (ctx) => `Autenticación reforzada en ${B(ctx)}`, quien: 'Navegador → AS (authorize)',
  func: (ctx) => `${B(ctx)} ha comprobado que el request_uri está vigente, es de este cliente y no se ha usado, y lo ha consumido: ya no sirve una segunda vez. Ahora muestra su propia pantalla de acceso y pide autenticación reforzada.`,
  alPulsar: (ctx) => `${B(ctx)} autentica a la persona y comprueba que es la del DNI que Finanzia envió en sfa_user. Si no lo es, rechaza la solicitud sin llegar a mostrar el consentimiento.`,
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
        ? errorERD(ctx, `No pudimos conectar ${B(ctx)}`, `La persona que entró en ${B(ctx)} no es la del DNI ••••8912. Entra con tus propias credenciales.`, { estado: 303, cuerpo: { error: 'access_denied', error_description: 'Usuario distinto del esperado' } })
        : errorERD(ctx, 'La solicitud caducó', 'Pasaron más de 20 minutos. Vuelve a intentarlo.', { estado: 303, cuerpo: { error: 'access_denied', error_description: 'Solicitud decaída' } });
    }
  }
});

const pasoErrorERD = {
  titulo: 'Error explicado en la ERD', quien: 'Mensaje que falla (en rojo en el diagrama)', fin: true,
  func: 'El diagrama marca en rojo el mensaje rechazado; al pulsarlo se ve la comprobación que falló. En el móvil, Finanzia explica el problema en lenguaje llano, sin revelar datos de terceros.',
  refs: ['Anexo 4'],
  pantalla: (ctx) => movil({
    titulo: 'Algo no ha ido bien',
    cuerpo: `${centro('alerta', 'bad', ctx.error.titulo, ctx.error.texto)}${ctx.error.tecnico ? `<p class="codigo-error">${ctx.error.tecnico}</p>` : ''}`,
    pie: btn('Volver a empezar', 'reiniciar', { tipo: 'secondary', ico: 'reiniciar' })
  })
};

const pasoErrorBanco = {
  titulo: (ctx) => `Página de error de ${B(ctx)}`, quien: 'Navegador → AS (authorize rechazado)', fin: true,
  func: (ctx) => `Con un request_uri caducado, ya usado o de otro cliente, el AS de ${B(ctx)} no puede fiarse del redirect_uri: muestra su propia página de error y no devuelve a la usuaria a Finanzia.`,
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
  func: 'Si la persona rechaza o cancela, el AS responde access_denied por JARM y no se crea ni se modifica ningún grant.',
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
  const desde = Math.min(...ad.map((o) => new Date(o.validFrom || g.creado).getTime()));
  const hasta = new Date(g.validTo).getTime();
  const avance = Math.min(100, Math.max(2, ((reloj.ahora() - desde) / (hasta - desde)) * 100));
  const estado = tagEstado(g.estado);
  const codigo = (o) => (variasFinalidades(ad) ? ` (${o.purpose.code})` : '');
  const lineas = ad.flatMap((o) => o.identifier.map((id) => `${descProducto(producto(id))}${codigo(o)} · ${o.actions.map((a) => [minus(etiquetaAction(o.type, a)), nuevos.includes(a)]).map(([t, n]) => (n ? `<strong>${t}</strong>` : t)).join(', ')}`));
  return movil({
    titulo: B(ctx), sub: estado,
    cuerpo: `${arriba}
      <div class="bloque-m barra-vigencia"><h3>Vigencia</h3><div class="progreso"><span style="width:${avance}%"></span></div><div class="linea"><span>${fecha(desde)}</span><span>${fecha(hasta)}</span></div></div>
      ${bloque('Compartes', permisos(lineas))}
      ${variasFinalidades(ad) ? bloquesFinalidad(ad, { creado: g.creado }) : ''}
      <p class="dim">Consentimiento · ref. ${refCorta(g.id)}</p>`,
    pie, extra
  });
}

// ---------- Precondición de las opciones de gestión ----------
const NOMBRE_ESTADO = { Authorised: 'autorizado', Revoked: 'revocado', Expired: 'expirado' };
const mios = (ctx) => ctx.modoOrigen === 'mios';
const precondicionERD = (ctx) => (mios(ctx)
  ? `Precondición: los ${ctx.cartera.length} consentimientos creados en el simulador («Los míos»), en cualquier entidad y con los cambios hechos después.`
  : `Precondición: hace ${E.ANTIGUEDAD_DIAS} días la usuaria dio a Finanzia un consentimiento de ejemplo en cada entidad. Sus access tokens caducaron hace tiempo; Finanzia conserva los refresh tokens.`);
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
  func: (ctx) => `${precondicionERD(ctx)} ${objetivo} Primero inicia sesión en la app de Finanzia: es el acceso propio de la ERD y queda fuera del perfil FAPI.`,
  alPulsar: 'Finanzia autentica a la usuaria en su app. Todavía no se envía nada a ninguna entidad.',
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
    titulo: 'Entidades conectadas en Finanzia', quien: 'Usuario · ERD (login propio)',
    func: 'Finanzia lista los consentimientos de la usuaria con lo que guardó al recibir los tokens de cada entidad: grant_id, alcance y vigencia. Puede haber varios, incluso en la misma entidad (por ejemplo, uno suyo y otro de su empresa). Finanzia solo ve los que le han dado a ella.',
    alPulsar: 'Al abrir uno, Finanzia renueva el access token de esa entidad con el refresh token si ha caducado (600 s) y consulta el estado actual del grant en su AS (GET /grants/{grant_id}).',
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
        titulo: 'Entidades conectadas', sub: 'Lucía Ramos',
        cuerpo: `${grupos.join('')}
          ${mios(ctx) && !lista.length ? aviso('warn', 'info', 'Aún no has creado consentimientos', 'Haz antes un alta o una actuación conjunta, o elige «De ejemplo» en Ajustes.') : ''}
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

const funcFicha = (ctx) => (ctx.consultaFallida
  ? `Finanzia no ha podido consultar el grant: ${ctx.consultaFallida.estado} ${ctx.consultaFallida.cuerpo?.error || ''}. Un grant fuera de Authorised rechaza la renovación y la consulta (Cap. 8.5); la ficha muestra el último estado que Finanzia conoce.`
  : `${ctx.renovado ? 'Como su access token había caducado (600 s), Finanzia lo ha renovado con el refresh token. Después ha' : 'Finanzia ha'} consultado el grant por mTLS con su token (scope grant_management_query), sin pedir a la usuaria que se autentique ante ${B(ctx)}. Recibe estado, alcance y vigencia, nunca datos de las cuentas.`);
const fichaConsultada = (resto) => ({
  titulo: 'Ficha del consentimiento en Finanzia', quien: 'ERD → AS (query, sin el usuario)',
  refs: ['Cap. 8.3', 'Cap. 8.5'],
  entrar: (ctx) => E.consultar(ctx),
  ...resto,
  func: (ctx) => `${funcFicha(ctx)} ${(typeof resto.func === 'function' ? resto.func(ctx) : resto.func) || ''}`.trim()
});

// ---------- Pasos compartidos de la banca del banco (EPD) ----------
// Cada entidad tiene su banca: la usuaria elige en cuál entra y ve los consentimientos dados en ella.
const pasoEntidadBanca = (siguiente) => ({
  titulo: 'Elige tu banca', quien: 'Usuario',
  func: (ctx) => `La usuaria tiene productos en las tres entidades y la app de banca de cada una. Cada banca solo conoce los consentimientos dados sobre sus propios datos. ${mios(ctx)
    ? 'Verás los que has creado en el simulador en esa entidad, junto a los de otras apps ficticias.'
    : `En cada una hay un consentimiento de ejemplo con Finanzia, de hace ${E.ANTIGUEDAD_DIAS} días, y otros con apps ficticias.`}`,
  alPulsar: 'Pulsa una entidad en el móvil para entrar en su banca. «Siguiente» entra en la de Banco Andino.',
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
  func: (ctx) => `Precondición: la usuaria ha dado a varias apps consentimientos sobre sus datos de ${B(ctx)}${mios(ctx) ? ', entre ellos los que creaste para Finanzia' : `; el de Finanzia, hace ${E.ANTIGUEDAD_DIAS} días`}. ${objetivo} Entra en la banca móvil de ${B(ctx)} con la autenticación reforzada del propio canal.`,
  alPulsar: (ctx) => `${B(ctx)} autentica a la usuaria en su canal. No es un flujo OAuth del perfil: no hay PAR ni tokens de Grant Management.`,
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
  func: (ctx) => `La banca de ${B(ctx)} lista todos los consentimientos que la usuaria ha dado sobre sus datos, a cualquier app. Los revocados y expirados siguen apareciendo porque el registro se conserva (Cap. 8.1). Desde aquí solo se consulta y se revoca: ampliar o reemplazar lo inicia siempre la ERD.`,
  alPulsar, refs: ['Cap. 8.1', 'Cap. 8.3', 'Cap. 8.7'], principal: 'ver',
  pantalla: (ctx) => movil({
    app: 'epd', titulo: 'Finanzas abiertas', sub: 'Quién accede a tus datos',
    cuerpo: `<div class="lista-m">${ordenBanca(grantsDePersona(ctx.m, ctx.dni)).map((g) => {
      const tag = tagEstado(estadoGrant(g));
      // Con varios de la misma app, los productos y el titular los distinguen.
      const ids = g.ad.flatMap((o) => o.identifier);
      return fila({ ico: 'documento', t: `${g.erd}${deEmpresa(g) ? ` · ${PERFIL.empresa}` : ''}`, s: `${tag} · hasta ${fecha(g.validTo)}<br>${textoFinalidades(g.ad)}<br>${productosCortos([...new Set(ids)])} · ref. ${refCorta(g.id)}`, accion: 'ver', arg: g.id });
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
    cuerpo: `${variasFinalidades(g.ad) ? bloquesFinalidad(g.ad, { creado: g.creado, conProductos: true }) : `${bloque('Finalidad', `<p class="literal">${g.ad[0].purpose.detail}</p>`)}
      ${bloque('Accede a', permisos(resumenAD(g.ad)))}
      ${bloque('Productos', permisos(g.ad.flatMap((o) => o.identifier.map((id) => descProducto(producto(id))))))}
      ${bloque('Vigencia', `<p>Del ${fecha(g.ad[0].validFrom || g.creado)} al ${fecha(g.validTo)}</p>`)}`}
      <p class="dim">Consentimiento · ref. ${refCorta(g.id)}</p>
      ${fin ? aviso('', est === 'Revoked' ? 'candado' : 'reloj', est === 'Revoked' ? `Revocado el ${fecha(fin.hora)}` : `Expiró el ${fecha(fin.hora)}`, 'Ya no da acceso a tus datos. Se conserva como registro.') : ''}`,
    pie, extra
  });
}

// ---------- 1 · Alta del consentimiento ----------
const selectorProductos = (ctx, type) => `<div class="lista-m">${productosDe(ctx, type).map((p) => fila({ ico: type === CUENTAS ? 'cuenta' : 'tarjeta', t: descProducto(p), s: p.saldo !== undefined ? soles(p.saldo) : `Línea ${soles(p.linea)}`, accion: 'alternar', arg: p.id, fin: casilla(ctx.seleccion.has(p.id)), marcado: ctx.seleccion.has(p.id) })).join('')}</div>`;

const EMPRESA = 'Comercial Lima SAC (ficticia)';
const esEmpresa = (ctx) => !!ctx.m.opciones.conjunta;

const pasosAlta = {
  inicio: {
    titulo: 'Inicio en la app de la ERD', quien: 'Usuario · ERD',
    func: (ctx) => `${esEmpresa(ctx) ? `Lucía Ramos, apoderada de ${EMPRESA}, pide un préstamo para la empresa` : `La usuaria pide un préstamo${ctx.m.opciones.finalidades === 2 ? ' y, además, que Finanzia le ayude a organizar sus gastos' : ''}`} en Finanzia y elige la entidad donde tiene sus productos, entre las habilitadas en el Directorio: un banco, una caja municipal y una financiera. Cada una tiene su propio AS, sus productos y sus datos. Todavía no se ha enviado ningún mensaje.`,
    alPulsar: 'Pulsa una entidad en el móvil. Finanzia consulta en el Directorio su estado y su rol, y en la metadata de su AS comprueba el issuer y los tipos de datos que publica (authorization_details_types_supported). «Siguiente» elige Banco Andino.',
    refs: ['Cap. 2.3', 'Cap. 2.4'], principal: 'elegir',
    pantalla: (ctx) => movil({
      titulo: 'Conecta tu entidad', sub: esEmpresa(ctx) ? `Para evaluar el préstamo de ${EMPRESA}` : 'Para evaluar tu préstamo',
      cuerpo: `<div class="buscador">${icono('buscar')}<span>Busca tu banco, caja o financiera</span></div>
        <div class="lista-m">
          ${Object.values(ENTIDADES).map((e) => fila({ ico: 'banco', t: nombreEntidad(e), s: `${e.tipo} · habilitada en el Directorio`, accion: 'elegir', arg: e.clave })).join('')}
        </div>
        ${aviso('', 'escudo', '', 'Solo verás entidades habilitadas por la SBS.')}`
    }),
    acciones: {
      elegir: async (ctx, clave) => {
        await E.elegirEntidad(ctx, ENTIDADES[clave] ? clave : 'andino');
        if (!(await E.descubrir(ctx))) return errorERD(ctx, `No podemos conectar con ${B(ctx)}`, 'La entidad no está habilitada o su configuración no es válida. No se ha enviado ningún dato.');
        ctx.ad = E.adAlta(ctx);
        return 'resumen';
      }
    }
  },
  resumen: {
    titulo: (ctx) => `Resumen antes de ir a ${B(ctx)}`, quien: 'ERD → Directorio · ERD → AS (metadata)',
    func: (ctx) => `Finanzia ha comprobado en el Directorio que ${B(ctx)} está habilitada como EPD y que el issuer de su metadata coincide.${epd(ctx.m).tipos.length === 1 ? ' Su AS solo publica el tipo de cuentas (no emite tarjetas), así que Finanzia solo pide cuentas.' : ''}${variasFinalidades(ctx.ad) ? ` Pide ${porFinalidad(ctx.ad).length} finalidades en una sola solicitud: cada objeto de authorization_details lleva su finalidad, sus permisos, su vigencia y su frecuencia.` : ''} Antes de redirigir, explica qué pedirá, para qué y hasta cuándo.`,
    alPulsar: (ctx) => `Finanzia envía por mTLS al AS de ${B(ctx)} la solicitud PAR firmada, con authorization_details (RAR) y sfa_user. Con la respuesta empiezan a contar los 90 s del request_uri.`,
    refs: ['Cap. 2.4', 'Cap. 7.1', 'Cap. 7.2'], principal: 'continuar',
    pantalla: (ctx) => movil({
      titulo: `Vas a continuar en ${B(ctx)}`, sub: esEmpresa(ctx) ? EMPRESA : '',
      cuerpo: `${variasFinalidades(ctx.ad) ? bloquesFinalidad(ctx.ad, { titulo: 'Para qué' }) : `${bloque('Qué datos', permisos(resumenAD(ctx.ad)))}
        ${bloque('Para qué', `<p class="literal">${ctx.ad[0].purpose.detail}</p>`)}
        ${bloque('Hasta cuándo', `<p>Del ${fecha(ctx.ad[0].validFrom)} al ${fecha(ctx.ad[0].validTo)} · ${frecuencia(ctx.ad[0])}</p>`)}`}
        ${bloque('Quién debe entrar', esEmpresa(ctx) ? '<p>Lucía Ramos, apoderada · DNI ••••8912</p><p class="dim">${B(ctx)} puede pedir la firma de otros apoderados.</p>' : '<p>DNI ••••8912</p>')}`,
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
    titulo: (ctx) => `Consentimiento en ${B(ctx)}`, quien: 'Usuario ↔ AS (SCA)',
    func: (ctx) => `${B(ctx)} ha verificado la identidad con autenticación reforzada y ha comprobado que es la persona de sfa_user. Ahora muestra por separado la finalidad literal, los permisos, los productos y la vigencia. Los productos marcados serán los identifier del grant.`,
    alPulsar: (ctx) => (esEmpresa(ctx)
      ? `Autorizar: ${B(ctx)} registra la primera firma y, como la regla exige 2 de 3 apoderados, responde ya a Finanzia por JARM con sfa_authorization_pending y un sfa_pre_grant_id. No hay código, ni grant, ni tokens.`
      : `Autorizar: ${B(ctx)} crea el grant y responde por JARM; Finanzia valida la respuesta, canjea el código con PKCE y consulta las APIs. Rechazar: responde access_denied y no se crea nada.`),
    refs: ['Cap. 5.2', 'Cap. 7.1', 'Cap. 7.2', 'Cap. 8.4'], principal: 'autorizar',
    pantalla: (ctx) => movil({
      app: 'epd', titulo: 'Finanzia (ficticia) solicita acceso', sub: esEmpresa(ctx) ? `Productos de ${EMPRESA}` : '',
      cuerpo: `${esEmpresa(ctx) ? aviso('warn', 'usuarios', 'Requiere varias firmas', 'Según los poderes registrados, esta autorización necesita 2 de 3 apoderados.') : ''}
        ${variasFinalidades(ctx.ad)
    ? `${bloquesFinalidad(ctx.ad)}
        ${[...new Set(ctx.ad.map((o) => o.type))].map((t) => bloque(`Productos · ${TYPES[t].nombre}`, selectorProductos(ctx, t))).join('')}
        ${aviso('', 'info', '', 'Los productos marcados se comparten con cada finalidad que pide ese tipo de datos.')}`
    : `${bloque('Finalidad', `<p class="literal">${ctx.ad[0].purpose.detail}</p>`)}
        ${ctx.ad.map((o) => bloque(`${TYPES[o.type].nombre} · ${o.actions.map((a) => minus(etiquetaAction(o.type, a))).join(', ')}`, selectorProductos(ctx, o.type))).join('')}
        ${bloque('Vigencia', `<p>${fecha(ctx.ad[0].validFrom)} – ${fecha(ctx.ad[0].validTo)} · ${frecuencia(ctx.ad[0])}</p>`)}`}`,
      pie: `${btn('Autorizar', 'autorizar', { deshabilitado: !ctx.seleccion.size })}${btn('Rechazar', 'rechazar', { tipo: 'ghost' })}`
    }),
    acciones: {
      alternar: (ctx, id) => { ctx.seleccion.has(id) ? ctx.seleccion.delete(id) : ctx.seleccion.add(id); return null; },
      autorizar: async (ctx) => {
        const d = await E.aprobar(ctx, true);
        return cerrarAutorizacion(ctx, d.jarm, { despues: usarDatos });
      },
      rechazar: async (ctx) => { const d = await E.aprobar(ctx, false); await E.recibirJARM(ctx, d.jarm); return 'cancelado'; }
    }
  },
  resultado: {
    titulo: 'Vuelta a Finanzia y primer uso', quien: 'AS → ERD (JARM) · ERD → AS (token) · ERD → RS (APIs)',
    func: (ctx) => `${esEmpresa(ctx) ? `Finanzia obtuvo el código en GET /pre-grants y lo canjeó con PKCE; ${B(ctx)} creó el grant en ese momento (Anexo 12 · II.9.1). Finanzia validó` : `${B(ctx)} creó el grant y respondió por JARM. Finanzia validó la firma, iss, aud, exp y state; canjeó el código con PKCE,`} ${esEmpresa(ctx) ? 'el ID Token (acr y amr), que es de Lucía,' : 'validó el ID Token (acr y amr)'} y llamó a las APIs. En cada llamada, el RS comprobó la firma HTTP, la introspección, el certificado (cnf) y que el recurso estuviera consentido. Todas las respuestas de ${B(ctx)} iban firmadas y Finanzia verificó cada firma antes de usar los datos.${variasFinalidades(ctx.ad) ? ` El grant tiene ${porFinalidad(ctx.ad).length} finalidades, cada una con su vigencia: vence el ${fecha(grantDe(ctx)?.validTo)}, con la más larga, y el RS comprueba en cada llamada la ventana del objeto que la cubre (Cap. 8.2).` : ''}`,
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
  if (r.error) return errorERD(ctx, 'No pudimos leer tus datos', `${B(ctx)} rechazó la consulta. Tu consentimiento sigue activo; inténtalo más tarde.`, r.error);
  return 'resultado';
}

// ---------- 7 · Actuación conjunta ----------
const JORGE = { nombre: 'Jorge Paz', dni: '40112233' };
const sesionDe = (ctx) => ctx.m.as.sesiones.get(ctx.sesionId);

// Lucía ya ha vuelto a Finanzia: solo conoce el estado de la solicitud que le da GET /pre-grants, que no
// identifica a los firmantes ni dice cuántas firmas faltan (Anexo 12 · II.9.3).
const ESTADO_PRE_GRANT = {
  AwaitingAuthorisation: ['warn', 'Faltan firmas'], Authorised: ['ok', 'Firmas completas'], Rejected: ['bad', 'Rechazada'], Expired: ['bad', 'Caducada']
};
// Finanzia guarda la hora de cada consulta: la pantalla muestra cuándo preguntó, no la hora actual.
async function consultarEstado(ctx) {
  const r = await E.consultarPreGrant(ctx);
  if (r.estado === 200) ctx.preGrantConsultado = reloj.ahora();
  return r;
}

// porConsultar: el paso en que Finanzia debe volver a preguntar. La entidad no le avisa cuando los
// apoderados firman o rechazan, así que el estado mostrado es el de la consulta anterior.
function pantallaLucia(ctx, pie = '', { porConsultar = false } = {}) {
  const pg = ctx.preGrant || {};
  const [tono, texto] = ESTADO_PRE_GRANT[pg.status] || ['warn', 'Pendiente'];
  const anterior = porConsultar && pg.status === 'AwaitingAuthorisation';
  return movil({
    titulo: 'Solicitud en curso', sub: `${EMPRESA} · ${B(ctx)}`,
    cuerpo: `${anterior
      ? aviso('', 'reiniciar', 'Estado sin actualizar', `${B(ctx)} no avisa a Finanzia cuando los apoderados firman o rechazan. Pulsa «Consultar el estado» para preguntarle.`)
      : aviso('warn', 'usuarios', 'Faltan firmas de la empresa', `${B(ctx)} pide la firma de más apoderados. Finanzia no sabe quiénes ni cuántos faltan.`)}
      ${bloque(anterior ? 'Estado en la consulta anterior' : 'Estado según la última consulta', `<p><span class="tag ${tono}">${texto}</span> · ${pg.status || ''}</p><p class="dim">Consultado a las ${hora(ctx.preGrantConsultado ?? reloj.ahora())}</p>`)}
      ${pg.status === 'AwaitingAuthorisation' ? aviso('', 'reloj', '', `Plazo de firmas: ${cuentaAtras(new Date(pg.expires_at).getTime())}`) : ''}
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
    titulo: 'Solicitud pendiente de firmas', quien: 'AS → ERD (JARM sfa_authorization_pending) · ERD → AS (GET /pre-grants)', dispositivo: 'lucia',
    func: (ctx) => `Lucía Ramos ha autorizado y su firma queda registrada con identidad, momento, canal, acr y amr. La regla es 2 de 3: ${B(ctx)} respondió por JARM con sfa_authorization_pending y el sfa_pre_grant_id, sin código. Finanzia consultó GET /pre-grants (mTLS, firma HTTP, sin access token): AwaitingAuthorisation. No hay grant ni token. Jorge Paz, otro de los apoderados, todavía no ha recibido nada en su móvil.`,
    alPulsar: (ctx) => (ctx.m.escenario === 'firmas-vencidas'
      ? `Pasan 24 h sin más firmas: la solicitud decae y el pre-grant pasa a Expired.`
      : `${B(ctx)} avisa a los apoderados pendientes por su propio canal (el perfil no lo regula).`),
    refs: ['Cap. 8.8', 'Anexo 12 · II.9'], principal: (ctx) => (ctx.m.escenario === 'firmas-vencidas' ? 'vencer' : 'avisar'),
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
        await AS.caducarConjunta(ctx.m, ctx.sesionId);
        return 'consulta-firmas';
      }
    }
  },
  'firma-remota': {
    titulo: 'Firma desde un móvil real', quien: 'AS → apoderados · otro dispositivo (Supabase Realtime)', dispositivo: 'jorge',
    func: (ctx) => `${B(ctx)} ha avisado a los apoderados pendientes y ha generado un enlace de un solo uso para Jorge Paz. Ábrelo en otro móvil: Jorge se autenticará y firmará allí contra la misma entidad en la nube, y el móvil de Lucía y el diagrama se actualizarán solos.`,
    alPulsar: (ctx) => `Esta pantalla espera a que Jorge firme o rechace desde el otro móvil. Con su firma se alcanzan 2 de 3 y el pre-grant pasa a Authorised: Finanzia lo sabrá al consultar /pre-grants.`,
    refs: ['Cap. 8.8'],
    pantalla: pantallaQR,
    pantallaEspera: (ctx) => pantallaLucia(ctx),
    acciones: {
      copiar: async (ctx) => { try { await navigator.clipboard.writeText(ctx.enlace); } catch { /* sin portapapeles */ } return null; },
      simular: () => 'jorge-aviso',
      // La firma (o el rechazo) llega desde el otro dispositivo por Realtime.
      remoto: async (ctx, r) => (r?.preGrant ? 'consulta-firmas' : null)
    }
  },
  'jorge-aviso': {
    titulo: 'Aviso en el móvil de Jorge Paz', quien: 'AS → apoderados (canal propio de la EPD)', dispositivo: 'jorge',
    func: (ctx) => `Jorge Paz, otro de los apoderados, recibe una notificación de ${B(ctx)} en su móvil, mientras Lucía espera en el suyo. El perfil no define cómo se avisa a los apoderados: depende de los procedimientos de cada EPD.`,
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
        registro.añadir({ tipo: 'nota', de: 'usuario', a: 'usuario', titulo: 'Pasan 2 h hasta que Jorge abre la notificación (reloj simulado)', nota: 'Las firmas deben completarse en un plazo máximo de 24 h (Cap. 8.8); el simulador las cuenta desde la primera firma. El plazo de 20 min no aplica a la actuación conjunta (Cap. 8.2).' });
        return 'jorge-sca';
      }
    }
  },
  'jorge-sca': {
    titulo: 'Jorge Paz se autentica', quien: 'Jorge Paz · app de la EPD', dispositivo: 'jorge',
    func: (ctx) => `Jorge abre la app de ${B(ctx)}. Para firmar necesita su propia autenticación reforzada, que queda guardada como evidencia de su firma.`,
    alPulsar: (ctx) => `${B(ctx)} comprueba que Jorge es apoderado con poderes vigentes y que la solicitud sigue dentro de las 24 h.`,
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
        return r.resuelta ? null : 'consulta-firmas';
      }
    }
  },
  'jorge-revision': {
    titulo: 'Jorge Paz revisa y firma', quien: 'Jorge Paz ↔ AS (SCA)', dispositivo: 'jorge',
    func: (ctx) => `Jorge ya se ha autenticado con autenticación reforzada. ${B(ctx)} le muestra la misma solicitud que vio Lucía (quién pide el acceso, finalidad literal, permisos, productos y vigencia) y quién la inició.`,
    alPulsar: (ctx) => (ctx.m.escenario === 'firma-rechazada'
      ? `Rechazar: según la política interna de ${B(ctx)} (el perfil no la regula), la solicitud decae y el pre-grant pasa a Rejected. No se crea ningún grant.`
      : `Firmar: se alcanzan 2 de 3 firmas y el pre-grant pasa a Authorised. Todavía no hay grant: ${B(ctx)} lo creará cuando Finanzia canjee el código que obtenga de /pre-grants.`),
    refs: ['Cap. 8.8'], principal: (ctx) => (ctx.m.escenario === 'firma-rechazada' ? 'rechazar' : 'firmar'),
    pantalla: (ctx) => {
      const s = sesionDe(ctx);
      const lucia = s.conjunta.firmantes[0];
      return movil({
        app: 'epd', titulo: 'Firma pendiente', sub: EMPRESA,
        cuerpo: `${bloque('Solicitado por', `<p>Lucía Ramos · firmó a las ${hora(lucia.hora)}</p>`)}
          ${bloque('Entidad', '<p>Finanzia (ficticia)</p>')}
          ${variasFinalidades(ctx.ad) ? bloquesFinalidad(ctx.ad) : `${bloque('Finalidad', `<p class="literal">${ctx.ad[0].purpose.detail}</p>`)}
          ${bloque('Qué datos', permisos(resumenAD(ctx.ad)))}`}
          ${bloque('Productos', permisos(s.identificadores.map((id) => descProducto(producto(id)))))}
          ${variasFinalidades(ctx.ad) ? '' : bloque('Vigencia', `<p>${fecha(ctx.ad[0].validFrom)} – ${fecha(ctx.ad[0].validTo)} · ${frecuencia(ctx.ad[0])}</p>`)}
          ${aviso('', 'firma', '', `Con tu firma se completan ${REGLA_FIRMAS.requeridas} de ${REGLA_FIRMAS.requeridas}.`)}`,
        pie: `${btn('Firmar', 'firmar', { ico: 'firma' })}${btn('Rechazar', 'rechazar', { tipo: 'ghost' })}`
      });
    },
    pantallaEspera: (ctx) => pantallaLucia(ctx),
    acciones: {
      firmar: async (ctx) => {
        const r = await AS.firmar(ctx.m, ctx.sesionId, JORGE.nombre);
        return r.preGrant ? 'consulta-firmas' : null;
      },
      rechazar: async (ctx) => {
        const r = await AS.rechazarFirma(ctx.m, ctx.sesionId, JORGE.nombre);
        return r.preGrant ? 'consulta-firmas' : null;
      }
    }
  },
  'consulta-firmas': {
    titulo: 'Finanzia consulta el resultado', quien: 'ERD → AS (GET /pre-grants, mTLS) · ERD → AS (token)', dispositivo: 'lucia',
    func: (ctx) => `Finanzia vuelve a consultar GET /pre-grants/{pre_grant_id}?client_id=… (no más de una vez por minuto). La respuesta solo da el estado y, si las firmas están completas, un código de un solo uso de 60 s: nunca quién firmó ni cuántas firmas faltan.`,
    alPulsar: (ctx) => ({
      'firma-rechazada': 'Finanzia recibe Rejected: informa a Lucía de que la empresa no autorizó el acceso. No hay grant.',
      'firmas-vencidas': 'Finanzia recibe Expired: la solicitud caducó y habría que iniciar otra. No hay grant.'
    }[ctx.m.escenario] || `Finanzia recibe Authorised con el código y lo canjea con el code_verifier y el redirect_uri de la solicitud original. En ese momento ${B(ctx)} crea el grant y le asigna el grant_id. El ID Token es de Lucía, que inició la solicitud.`),
    refs: ['Cap. 8.8', 'Anexo 12 · II.9'], principal: 'consultar',
    pantalla: (ctx) => pantallaLucia(ctx, btn('Consultar el estado', 'consultar', { ico: 'reiniciar' }), { porConsultar: true }),
    pantallaEspera: pantallaJorgeReposo,
    acciones: {
      consultar: async (ctx) => {
        const r = await consultarEstado(ctx);
        if (r.estado !== 200) return errorERD(ctx, 'No pudimos consultar la solicitud', `${B(ctx)} no respondió a la consulta del estado. Inténtalo más tarde.`, r);
        const { status, code } = r.cuerpo;
        if (status === 'Rejected') return errorERD(ctx, 'La empresa no autorizó el acceso', `Uno de los apoderados de ${EMPRESA} rechazó la solicitud. No se ha compartido ningún dato.`, r);
        if (status === 'Expired') return errorERD(ctx, 'La solicitud caducó', 'No se completaron las firmas necesarias a tiempo. Puedes iniciarla de nuevo.', r);
        if (status !== 'Authorised' || !code) return null;
        const t = await E.canjear(ctx, code);
        if (t.estado !== 200) return errorERD(ctx, 'No pudimos completar la conexión', `${B(ctx)} no aceptó el canje del código. No se ha compartido ningún dato.`, t);
        return usarDatos(ctx);
      }
    }
  }
};

// ---------- 3 · Ampliar ----------
const NUEVA = 'ReadOverdraftLimits';
// Recursos ya autorizados en el grant (de cualquier type).
const autorizados = (ctx) => [...new Set((grantDe(ctx)?.ad || []).flatMap((o) => o.identifier || []))];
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
    func: 'Finanzia propone añadir «Límites de sobregiro». Lo ya autorizado, la finalidad y la vigencia no cambian.',
    alPulsar: (ctx) => `Finanzia envía una nueva PAR con grant_management_action = merge y el mismo grant_id. ${B(ctx)} pedirá a la usuaria que se autentique de nuevo.`,
    refs: ['Cap. 8.5', 'Cap. 8.9'], principal: 'continuar',
    pantalla: (ctx) => movil({
      titulo: 'Añadir un dato más',
      cuerpo: `${bloque(variasFinalidades(ctx.ad) ? `Ya compartes para ${ctx.ad[0].purpose.code}` : 'Ya compartes', permisos(ctx.ad[0].actions.map((a) => etiquetaAction(CUENTAS, a))))}
        ${bloque('Nuevo', permisos([[etiquetaAction(CUENTAS, NUEVA), 'nuevo']]))}
        ${aviso('', 'info', '', `Misma finalidad y misma vigencia. ${B(ctx)} te pedirá confirmar de nuevo.`)}`,
      pie: btn(`Confirmar en ${B(ctx)}`, 'continuar', { ico: 'flecha' })
    }),
    acciones: {
      continuar: async (ctx) => {
        ctx.adNuevo = [{ ...ctx.ad[0], actions: [...ctx.ad[0].actions, NUEVA] }];
        // Cap. 7.1.1: en la ampliación, lo ya autorizado queda fijo y lo adicional empieza sin marcar.
        ctx.seleccion = new Set(autorizados(ctx));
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
    titulo: (ctx) => `Confirmación en ${B(ctx)}`, quien: 'Usuario ↔ AS (SCA)',
    func: (ctx) => `La usuaria se ha autenticado de nuevo, como exige toda ampliación. ${B(ctx)} destaca lo que se añade. Las cuentas ya autorizadas aparecen como tales y no se pueden retirar; las demás se ofrecen sin marcar. Retirar una cuenta solo es posible con un reemplazo.`,
    alPulsar: (ctx) => `Autorizar: ${B(ctx)} amplía el mismo grant y responde por JARM. Finanzia canjea el código, comprueba que el refresh token anterior ya no sirve y consulta los límites de sobregiro.`,
    refs: ['Cap. 7.1.1', 'Cap. 8.5'], principal: 'autorizar',
    pantalla: (ctx) => {
      const cuentas = productosDe(ctx, CUENTAS, [...ctx.seleccion]);
      const fijas = autorizados(ctx);
      const filas = productosDe(ctx, CUENTAS).map((p) => (fijas.includes(p.id)
        ? fila({ ico: 'cuenta', t: descProducto(p), s: 'Ya autorizada · no se puede retirar aquí', fin: casilla(true) })
        : fila({ ico: 'cuenta', t: descProducto(p), s: 'Adicional disponible', accion: 'alternar', arg: p.id, fin: casilla(ctx.seleccion.has(p.id)), marcado: ctx.seleccion.has(p.id) }))).join('');
      return movil({
        app: 'epd', titulo: 'Finanzia quiere ampliar su acceso',
        cuerpo: `${bloque('Se añade', permisos([[`${etiquetaAction(CUENTAS, NUEVA)} · ${cuentas.map(descProducto).join(', ')}`, 'nuevo']]))}
          ${bloque('Cuentas', `<div class="lista-m">${filas}</div>`)}
          <details class="metodo"><summary>Ya autorizado (sin cambios)</summary><div class="metodo-cuerpo">${permisos(resumenAD(grantDe(ctx).ad))}</div></details>
          ${bloque('Finalidad', `<p class="literal">${ctx.ad[0].purpose.detail}</p>`)}`,
        pie: `${btn('Autorizar ampliación', 'autorizar')}${btn('Rechazar', 'rechazar', { tipo: 'ghost' })}`
      });
    },
    acciones: {
      alternar: (ctx, id) => {
        if (autorizados(ctx).includes(id)) return null;
        ctx.seleccion.has(id) ? ctx.seleccion.delete(id) : ctx.seleccion.add(id);
        return null;
      },
      autorizar: async (ctx) => {
        const d = await E.aprobar(ctx, true);
        return cerrarAutorizacion(ctx, d.jarm, {
          despues: async (c) => {
            await E.renovar(c, c.refreshAnterior);
            rechazoEsperado('Se intenta renovar con el refresh token anterior: el merge lo invalidó (Cap. 8.5).');
            c.sobregiros = [];
            for (const p of productosDe(c, CUENTAS, [...c.seleccion])) {
              const r = await E.api(c, `/accounts/v1/accounts/${p.id}/overdraft-limits`);
              if (r.estado === 200) c.sobregiros.push({ p, limite: Number(r.cuerpo.data.creditLine?.amount || 0) });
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
    func: (ctx) => `${B(ctx)} amplió el grant (merge) sin cambiar el grant_id. Al aprobarse, la operación invalidó los tokens anteriores, así que renovar con el refresh token antiguo se rechaza. La API de sobregiro ya responde.`,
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
    func: 'Finanzia propone sustituir todo su alcance por el listado y los saldos de las cuentas: dejaría de recibir los movimientos y, si las hay, las tarjetas.',
    alPulsar: (ctx) => `Finanzia envía una nueva PAR con grant_management_action = replace, el mismo grant_id y el alcance nuevo completo. ${B(ctx)} pedirá a la usuaria que se autentique de nuevo.`,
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
    func: (ctx) => `La usuaria se ha autenticado de nuevo. Antes de autorizar, ${B(ctx)} muestra qué se mantiene y qué se retira. El titular, el cliente y el grant_id son los mismos.`,
    alPulsar: (ctx) => `Autorizar: ${B(ctx)} sustituye el alcance del grant y responde por JARM. Finanzia canjea el código y comprueba que pedir los movimientos ya devuelve 403.`,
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
    func: (ctx) => `${B(ctx)} sustituyó el alcance del grant (replace) sin cambiar el grant_id. Finanzia canjeó el código y comprobó que pedir los movimientos ahora devuelve 403 insufficient_scope.`,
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
    func: 'La usuaria decide dejar de compartir. Como no se puede deshacer, se confirma en una hoja con el foco en «Cancelar».',
    alPulsar: (ctx) => (ctx.hoja
      ? 'Dejar de compartir: Finanzia envía una PAR con scope grant_management_revoke y el grant_id, sin offline_access, authorization_details ni grant_management_action.'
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
    titulo: (ctx) => `Confirmación en ${B(ctx)}`, quien: 'Usuario ↔ AS (SCA)',
    func: (ctx) => `La usuaria se ha autenticado: toda revocación iniciada en la ERD exige una autenticación específica. ${B(ctx)} muestra qué accesos terminarán.`,
    alPulsar: (ctx) => `Confirmar: ${B(ctx)} responde por JARM; Finanzia obtiene un token válido solo para ese grant (sin refresh token), llama a DELETE /grants/{id} y prueba el token antiguo. Cancelar: responde access_denied y el grant sigue igual.`,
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
    func: (ctx) => `Finanzia llamó a DELETE /grants/{id} con el token válido solo para ese grant y ${B(ctx)} respondió 204: el grant está revocado. Los refresh tokens se anularon al instante y el evento de seguridad (SET firmado, entregado por push) llegó a Finanzia dentro del plazo de 5 min.`,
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
    func: 'Finanzia intenta leer las cuentas con el access token anterior. Aunque el token no ha caducado, la introspección indica que su grant está revocado y el RS responde 401 invalid_token: la revocación surte efecto de inmediato.',
    refs: ['Cap. 7.1.1', 'Cap. 8.7', 'Anexo 4 · 4.6'],
    pantalla: (ctx) => movil({
      titulo: 'Tu evaluación',
      cuerpo: `${centro('escudo', '', `Ya no compartes datos de ${B(ctx)}`, 'No podemos actualizar tu evaluación porque revocaste el acceso.')}
        <p class="codigo-error">${ctx.prueba?.estado} ${codigoError(ctx.prueba?.cuerpo)}</p>`,
      pie: `${btn('Volver al inicio', 'inicio', { tipo: 'secondary', ico: 'izquierda' })}${btn('Volver a empezar', 'reiniciar', { tipo: 'ghost', ico: 'reiniciar' })}`
    })
  },
  'sin-cambios': {
    titulo: 'Revocación cancelada', quien: 'Usuario · ERD', fin: true,
    func: (ctx) => `Si la usuaria cancela en ${B(ctx)}, la entidad responde access_denied por JARM y el grant sigue autorizado.`,
    refs: ['Cap. 8.7'],
    pantalla: () => movil({ titulo: 'Entidades conectadas', cuerpo: centro('check', 'ok', 'No se ha cambiado nada', 'Sigues compartiendo tus datos con Finanzia.'), pie: btn('Volver al inicio', 'inicio', { tipo: 'secondary', ico: 'izquierda' }) })
  },
  'error-erd': pasoErrorERD, 'error-banco': pasoErrorBanco, cancelado: pasoCancelado
};

// ---------- 6 · Revocar desde la banca ----------
const pasosRevocarEPD = {
  entidad: pasoEntidadBanca('acceso'),
  acceso: pasoAccesoBanca('banca', 'Esta vez quiere dejar de compartir datos con Finanzia desde su banca.'),
  banca: pasoListaBanca('detalle', 'Se abre el detalle del acceso de Finanzia; la banca lo lee de su propio AS.'),
  detalle: {
    titulo: 'Revocar desde la banca', quien: 'Banca EPD → AS (consulta interna)',
    func: 'La banca ha leído el consentimiento en su propio AS por una interfaz interna y muestra finalidad, permisos y productos. La usuaria ya está autenticada en su banca, así que no hace falta PAR.',
    alPulsar: (ctx) => (ctx.hoja
      ? `Revocar: la banca pide a su propio AS, por una interfaz interna que el perfil no regula, que revoque el grant, sin PAR ni token grant_management_revoke. Después ${B(ctx)} avisa a Finanzia con un Security Event Token firmado (RFC 8417), entregado por push.`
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
    titulo: 'Aviso en Finanzia', quien: 'Banca EPD → AS (revocación interna) · AS → ERD (SET por push)',
    func: (ctx) => `La banca pidió a su AS, por una interfaz interna, que revocara el grant, sin PAR ni token grant_management_revoke: el perfil solo los exige cuando revoca la ERD. El AS de ${B(ctx)} lo pasó a Revoked e invalidó la familia de tokens. Después envió a Finanzia, por push sobre mTLS, un Security Event Token (RFC 8417, Shared Signals) firmado; Finanzia lo verificó, respondió con un 202 firmado y actualizó el estado. El SET solo lleva el tipo de evento, el identificador opaco del grant, el emisor y la hora.`,
    refs: ['Cap. 8.7', 'Cap. 11.1', 'Cap. 11.2', 'Cap. 11.3'],
    pantalla: (ctx) => movil({
      titulo: 'Avisos',
      cuerpo: `${aviso('warn', 'campana', `${B(ctx)} ya no comparte tus datos`, `Lo decidiste desde la banca de ${B(ctx)}. Hoy, ${hora(ctx.tiempos.evento)}.`)}
        <div class="lista-m">${fila({ ico: 'banco', t: B(ctx), s: `<span class="tag bad">${ctx.m.erd.estados[ctx.grantBanca] || 'Revocado'} desde la banca</span>`, fin: '' })}</div>`,
      pie: btn('Volver al inicio', 'inicio', { tipo: 'secondary', ico: 'izquierda' })
    })
  }
};

// ---------- Catálogo de flujos ----------
// Las opciones de gestión no preparan nada al empezar: el consentimiento (de ejemplo o de la cartera)
// se carga cuando la usuaria lo elige en «Entidades conectadas» (Finanzia) o al elegir su banca (EPD).

// ---------- Consultar en Finanzia: listado, consulta e historial (Cap. 8.1 y 8.5) ----------
// La lista no sale del registro de Finanzia: se la pide a la EPD, que custodia los grants de la usuaria
// y solo le devuelve los suyos. Finanzia necesita para ello el token de algún consentimiento autorizado.
const EVENTO = { created: ['Creado', 'firma'], merged: ['Ampliado', 'mas'], replaced: ['Reemplazado', 'cambio'], revoked: ['Revocado', 'candado'], expired: ['Expirado', 'reloj'] };
const canalTexto = (ctx, canal) => ({ ERD: 'desde Finanzia', EPD: `desde la banca de ${B(ctx)}`, AS: 'al vencer su vigencia' }[canal] || '');

const pasosConsultaERD = {
  login: pasoLoginERD('entidades', 'Quiere ver qué comparte con Finanzia.'),
  entidades: {
    titulo: 'Entidades conectadas en Finanzia', quien: 'Usuario · ERD (login propio)',
    func: 'Finanzia sabe con qué entidades está conectada porque guardó los tokens de cada consentimiento. Pero la lista de consentimientos no sale de su registro: se la pide a cada entidad (EPD), que es quien custodia los grants de la usuaria (Cap. 8.1).',
    alPulsar: 'Al elegir una entidad, Finanzia pide a su AS la lista de grants (GET /grants) con el access token de cualquiera de sus consentimientos autorizados en ella; si ha caducado, antes lo renueva con el refresh token.',
    refs: ['Cap. 8.1', 'Cap. 8.5'], principal: 'elegir',
    pantalla: (ctx) => movil({
      titulo: 'Entidades conectadas', sub: 'Lucía Ramos',
      cuerpo: `<div class="lista-m">${Object.values(ENTIDADES).map((e) => {
        if (!mios(ctx)) return fila({ ico: 'banco', t: nombreEntidad(e), s: `${e.tipo} · 1 consentimiento de ejemplo`, accion: 'elegir', arg: e.clave });
        const suyos = ctx.cartera.filter((c) => c.banco === e.clave);
        const activos = suyos.filter((c) => c.estadoGrant === 'Authorised').length;
        return suyos.length
          ? fila({ ico: 'banco', t: nombreEntidad(e), s: `${e.tipo} · ${activos} ${activos === 1 ? 'autorizado' : 'autorizados'} de ${suyos.length}`, accion: 'elegir', arg: e.clave })
          : fila({ ico: 'banco', t: nombreEntidad(e), s: `${e.tipo} · sin conectar`, fin: '' });
      }).join('')}</div>
        ${mios(ctx) && !ctx.cartera.length ? aviso('warn', 'info', 'Aún no has creado consentimientos', 'Haz antes un alta o una actuación conjunta, o elige «Ejemplo» en Ajustes.') : ''}
        ${aviso('', 'info', '', 'El detalle de cada consentimiento lo da la entidad, no la app.')}`
    }),
    acciones: {
      elegir: async (ctx, clave) => {
        clave = ENTIDADES[clave] ? clave : (mios(ctx) ? ctx.cartera[0]?.banco : null) || 'andino';
        await E.elegirEntidad(ctx, clave);
        Object.assign(ctx, { grantVisto: null, sinToken: false, listado: null, historial: null });
        if (mios(ctx)) {
          const suyos = ctx.cartera.filter((c) => c.banco === clave);
          if (!suyos.length) return null;
          // La EPD custodia todos los consentimientos dados en ella: se reúnen en su AS.
          await combinarCartera(ctx.m, suyos);
          const vivo = suyos.find((c) => c.estadoGrant === 'Authorised' && c.tokens?.refresh);
          if (vivo) Object.assign(ctx, { tokens: structuredClone(vivo.tokens), propio: vivo, seleccion: new Set(vivo.seleccion || []) });
          else ctx.sinToken = true;
        } else {
          await E.sembrar(ctx);
        }
        // También custodia los que la usuaria dio a otras apps: la EPD no se los devuelve a Finanzia.
        await AS.sembrarOtrasERD(ctx.m, ctx.dni);
        return 'lista';
      }
    }
  },
  lista: {
    titulo: (ctx) => `Consentimientos en ${B(ctx)}`, quien: 'ERD → AS (GET /grants, sin el usuario)',
    entrar: async (ctx) => { if (!ctx.sinToken) await E.listar(ctx); },
    func: (ctx) => (ctx.sinToken
      ? `Finanzia no tiene ningún consentimiento autorizado en ${B(ctx)}: sin un access token no puede pedir la lista (Cap. 8.5). Para volver a consultar necesitaría un consentimiento nuevo.`
      : ctx.listado
        ? `${ctx.renovado ? 'Finanzia ha renovado su access token con el refresh token y ha' : 'Finanzia ha'} pedido la lista con GET /grants. ${B(ctx)} custodia los consentimientos que la usuaria ha dado a cualquier app (Cap. 8.1), pero solo le devuelve los de Finanzia: el usuario y el cliente salen del access token, así que los ${OTRAS_APPS} de otras apps no aparecen. La respuesta va paginada (page y page-size) con links y meta: ${ctx.listado.meta.totalRecords} en ${ctx.listado.meta.totalPages} ${ctx.listado.meta.totalPages === 1 ? 'página' : 'páginas'}. Es un resumen de cada consentimiento (estado y fechas), sin su alcance: los permisos y productos se ven al consultarlo.`
        : 'Finanzia no ha podido obtener la lista de consentimientos.'),
    alPulsar: 'Al abrir uno, Finanzia lo consulta (GET /grants/{grant_id}) con el mismo access token.',
    refs: ['Cap. 8.1', 'Cap. 8.5', 'Anexo 4 · 4.5'], principal: (ctx) => (ctx.listado?.data.length ? 'ver' : null),
    pantalla: (ctx) => movil({
      titulo: B(ctx), sub: 'Tus consentimientos con Finanzia',
      cuerpo: ctx.listado
        ? `<div class="lista-m">${ctx.listado.data.map((x) => fila({
          ico: 'documento', t: `Consentimiento · ref. ${refCorta(x.grant_id)}`,
          s: `${tagEstado(x.status)} · dado el ${fecha(x.created_at)}<br>hasta ${fecha(x.validTo)}`,
          accion: 'ver', arg: x.grant_id
        })).join('')}</div>
          <p class="dim">${ctx.listado.meta.totalRecords} en total · página 1 de ${ctx.listado.meta.totalPages}</p>`
        : aviso('warn', 'info', ctx.sinToken ? 'Sin consentimientos vigentes' : 'No se pudo obtener la lista', ctx.sinToken ? `Finanzia no puede consultar ${B(ctx)} sin un consentimiento autorizado.` : '')
    }),
    acciones: {
      ver: (ctx, id) => {
        const datos = ctx.listado?.data || [];
        ctx.grantVisto = (datos.find((x) => x.grant_id === id) || datos[0])?.grant_id || null;
        return ctx.grantVisto ? 'ficha' : null;
      }
    }
  },
  ficha: fichaConsultada({
    func: (ctx) => (ctx.grantVisto && ctx.grantVisto !== ctx.tokens?.grantId ? 'El token es de otro de sus consentimientos: el AS comprueba que el grant consultado también es de Finanzia y de esta usuaria.' : ''),
    alPulsar: 'Ver historial pide a la entidad los eventos de este grant (GET /grants/{grant_id}/history).',
    principal: 'historial',
    pantalla: (ctx) => fichaERD(ctx, { pie: `${btn('Ver historial', 'historial', { ico: 'reloj' })}${btn('Volver a la lista', 'volver', { tipo: 'ghost', ico: 'izquierda' })}` }),
    acciones: { historial: () => 'historial', volver: () => 'lista' }
  }),
  historial: {
    titulo: 'Historial del consentimiento', quien: 'ERD → AS (GET /grants/{grant_id}/history)',
    entrar: (ctx) => E.historial(ctx),
    func: (ctx) => (ctx.historial
      ? `La entidad devuelve, paginados y en orden cronológico, los ${ctx.historial.meta.totalRecords} eventos del grant, cada uno con su tipo, su hora y el canal en que se produjo (Cap. 8.5). Sirven para auditar el consentimiento, también los cambios hechos desde la banca.`
      : 'Finanzia no ha podido obtener el historial.'),
    alPulsar: 'Vuelve a la lista de consentimientos de esta entidad.',
    refs: ['Cap. 8.1', 'Cap. 8.5'], principal: 'volver',
    pantalla: (ctx) => movil({
      titulo: 'Historial', sub: `${B(ctx)} · ref. ${refCorta(ctx.grantVisto)}`,
      cuerpo: ctx.historial
        ? `<ol class="pasos-m">${ctx.historial.data.map((ev) => {
          const [nombre, ico] = EVENTO[ev.type] || [ev.type, 'check'];
          return `<li class="hecho"><span class="n">${icono(ico)}</span><span><strong>${nombre} ${canalTexto(ctx, ev.channel)}</strong><br><span class="s">${fecha(ev.time)} · ${hora(new Date(ev.time).getTime())}</span></span></li>`;
        }).join('')}</ol>`
        : aviso('warn', 'info', 'No se pudo obtener el historial'),
      pie: btn('Volver a la lista', 'volver', { tipo: 'secondary', ico: 'izquierda' })
    }),
    acciones: { volver: () => 'lista' }
  },
  'error-erd': pasoErrorERD
};

// ---------- Consultar en la banca ----------
const pasosConsultaEPD = {
  entidad: pasoEntidadBanca('acceso'),
  acceso: pasoAccesoBanca('lista', 'Quiere ver a qué apps ha dado acceso a sus datos.'),
  lista: pasoListaBanca('detalle', 'Se abre el detalle del consentimiento elegido; la banca lo lee de su propio AS.'),
  detalle: {
    titulo: 'Detalle del consentimiento en la banca', quien: 'Banca EPD → AS (consulta interna)',
    func: 'La banca ha leído el consentimiento en su propio AS por una interfaz interna que el perfil no regula. No necesita token grant_management_query porque usa la sesión de su canal. Muestra finalidad, permisos, productos, vigencia y estado.',
    alPulsar: 'Vuelve a la lista para consultar otro consentimiento.',
    refs: ['Cap. 8.3', 'Cap. 8.7'], principal: 'volver',
    entrar: (ctx) => AS.consultarDesdeEPD(ctx.m, ctx.grantBanca),
    pantalla: (ctx) => pantallaDetalleBanca(ctx, { pie: btn('Volver a la lista', 'volver', { tipo: 'secondary', ico: 'izquierda' }) }),
    acciones: { volver: () => 'lista' }
  }
};

// Grupos de la portada.
export const GRUPOS = [
  { id: 'alta', nombre: 'Dar un consentimiento', texto: 'La usuaria autoriza a Finanzia (ERD) a leer sus datos de su banco, caja o financiera (EPD).', icono: 'firma' },
  { id: 'erd', nombre: 'Gestionar desde Finanzia', texto: 'La app que recibe los datos gestiona sus propios consentimientos con la API de Grant Management.', icono: 'movil' },
  { id: 'epd', nombre: 'Gestionar desde la banca', texto: 'En la banca de su entidad, la usuaria ve y revoca los consentimientos que ha dado a cualquier app.', icono: 'banco' }
];

export const FLUJOS = [
  {
    id: 'alta', grupo: 'alta', nombre: 'Alta del consentimiento', sub: 'PAR + RAR + SCA + JARM + PKCE · create',
    resumen: 'La usuaria conecta su banco, caja o financiera: solicitud PAR firmada, autenticación reforzada, consentimiento, canje del código y primer uso de las APIs.',
    refs: ['Cap. 5', 'Cap. 7', 'Cap. 8.4'],
    escenarios: ['normal', 'uri-caducado', 'uri-reutilizado', 'dni-distinto', 'fuera-rol', 'vigencia-excesiva', 'pkce-erroneo', 'codigo-caducado', 'cert-distinto', 'sin-firma-http'],
    inicio: 'inicio', camino: ['inicio', 'resumen', 'redireccion', 'sca', 'consentimiento', 'resultado'],
    preparar: async (ctx) => { ctx.ad = E.adAlta(ctx); },
    pasos: pasosAlta
  },
  {
    id: 'dos-finalidades', grupo: 'alta', nombre: 'Alta con dos finalidades', sub: 'RAR con varios objetos · finalidad y vigencia por objeto', opciones: { finalidades: 2 },
    resumen: 'Finanzia pide en una sola solicitud dos finalidades, cada una con sus datos, su vigencia y su frecuencia; el grant vence con la más larga.',
    refs: ['Cap. 7.1', 'Cap. 7.2', 'Cap. 8.2'],
    escenarios: ['normal', 'vigencia-objeto'],
    inicio: 'inicio', camino: ['inicio', 'resumen', 'redireccion', 'sca', 'consentimiento', 'resultado'],
    preparar: async (ctx) => { ctx.ad = E.adAlta(ctx); },
    pasos: pasosAlta
  },
  {
    id: 'conjunta', grupo: 'alta', nombre: 'Actuación conjunta', sub: 'Regla N-de-M · plazo de 24 h · dos dispositivos', opciones: { conjunta: true },
    resumen: 'Los productos de una empresa exigen la firma de 2 de sus 3 apoderados: la segunda llega horas después, desde otro móvil.',
    refs: ['Cap. 8.2', 'Cap. 8.8'],
    dispositivos: { lucia: 'Móvil de Lucía Ramos', jorge: 'Móvil de Jorge Paz' },
    escenarios: ['normal', 'firma-rechazada', 'firmas-vencidas'], inicio: 'inicio',
    camino: ['inicio', 'resumen', 'redireccion', 'sca', 'consentimiento', 'firmas', 'jorge-aviso', 'jorge-sca', 'jorge-revision', 'consulta-firmas', 'resultado'],
    preparar: async (ctx) => { ctx.ad = E.adAlta(ctx); },
    pasos: { ...pasosAlta, ...pasosConjunta }
  },
  {
    id: 'consulta-erd', grupo: 'erd', previo: true, nombre: 'Consultar en Finanzia', sub: 'Grant Management · listado, query e historial',
    resumen: 'Finanzia pide a la entidad la lista de sus consentimientos (GET /grants, paginada), consulta uno y su historial, sin pedir nada a la usuaria.',
    refs: ['Cap. 8.1', 'Cap. 8.5', 'Cap. 8.6'],
    escenarios: ['normal'], inicio: 'login', camino: ['login', 'entidades', 'lista', 'ficha', 'historial'],
    pasos: pasosConsultaERD
  },
  {
    id: 'ampliar', grupo: 'erd', previo: true, nombre: 'Ampliar', sub: 'Grant Management · merge',
    resumen: 'Finanzia pide un dato más sobre el mismo grant: la usuaria vuelve a autenticarse y los refresh tokens anteriores dejan de valer.',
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
    resumen: 'Solicitud de revocación con autenticación específica, DELETE /grants y comprobación de que el token anterior ya no sirve.',
    refs: ['Cap. 8.7', 'Cap. 11'],
    escenarios: ['normal', 'offline-revoke'], inicio: 'login', camino: ['login', 'bancos', 'ficha', 'redireccion', 'sca', 'confirmar', 'revocado', 'prueba'], pasos: pasosRevocarERD
  },
  {
    id: 'consulta-epd', grupo: 'epd', previo: true, nombre: 'Consultar en la banca', sub: 'Canal de la EPD · todas las apps',
    resumen: 'La usuaria entra en la banca de su entidad y ve los consentimientos dados a todas las apps, también los revocados y expirados.',
    refs: ['Cap. 8.1', 'Cap. 8.3', 'Cap. 8.7'],
    escenarios: ['normal'], inicio: 'entidad', camino: ['entidad', 'acceso', 'lista', 'detalle'],
    pasos: pasosConsultaEPD
  },
  {
    id: 'revocar-epd', grupo: 'epd', previo: true, nombre: 'Revocar desde la banca', sub: 'Canal de la EPD · evento a la ERD',
    resumen: 'La usuaria revoca desde la banca de su entidad, sin PAR: el grant pasa a Revoked y Finanzia recibe un evento de seguridad (SET) en menos de 5 min.',
    refs: ['Cap. 8.7', 'Cap. 11'],
    escenarios: ['normal'], inicio: 'entidad', camino: ['entidad', 'acceso', 'banca', 'detalle', 'aviso'], pasos: pasosRevocarEPD
  }
];

// Enlaces antiguos (#consulta/…) siguen funcionando.
export const ALIAS = { consulta: 'consulta-erd', errores: null };
