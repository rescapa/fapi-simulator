// Móvil real de Jorge Paz, segundo apoderado (actuación conjunta, Cap. 8.8).
// Llega aquí con un enlace de un solo uso (#m=<mundo>&t=<invitación>) y firma contra el mismo
// banco en la nube que la simulación de Lucía, que recibe el resultado por Realtime.
import { conectar, peticion, nube } from '../core/nube.js';
import { movil, btn, bloque, permisos, aviso, centro, campo, usarEntidad } from './pantallas.js';
import { TYPES, etiquetaAction } from '../core/catalogo.js';
import { producto } from '../core/sfa.js';
import { fecha, hora, escapar } from '../core/util.js';

const params = new URLSearchParams(location.hash.slice(1));
const mundo = params.get('m');
const invitacion = params.get('t');
const estado = { paso: 'cargando', vista: null, error: '', ocupado: false };
const $ = (s) => document.querySelector(s);

const minus = (s) => s.charAt(0).toLowerCase() + s.slice(1);
const resumenAD = (ad) => ad.map((o) => `${TYPES[o.type].nombre}: ${o.actions.map((a) => minus(etiquetaAction(o.type, a))).join(', ')}`);
const descProducto = (p) => `${p.nombre} ${p.mascara}`;
const fin = (ico, tipo, titulo, texto) => movil({ app: 'epd', titulo: 'Firma de apoderado', cuerpo: centro(ico, tipo, titulo, texto) });

const PANTALLAS = {
  cargando: () => '<div class="movil cargando"><p>Conectando con la entidad…</p></div>',
  aviso: ({ vista }) => movil({
    app: 'bloqueo',
    cuerpo: `<div class="notificacion"><p class="notificacion-cab"><span class="punto"></span>${escapar(vista.entidad.nombre.toUpperCase())}<span class="hace">ahora</span></p>
      <strong>Tu firma es necesaria</strong>
      <p>${escapar(vista.erd)} solicita acceso a datos de ${escapar(vista.empresa)}. ${escapar(vista.firmantes[0].nombre)} ya firmó.</p></div>`,
    pie: btn('Abrir la notificación', 'abrir', { tipo: 'secondary', ico: 'campana' })
  }),
  sca: () => movil({
    app: 'epd', titulo: 'Confirma que eres tú',
    cuerpo: `${campo('Documento', 'DNI · 40112233')}
      ${campo('Clave de internet', '••••••')}
      ${aviso('', 'cara', '', 'Después confirmarás con tu rostro.')}`,
    pie: btn('Verificar con mi rostro', 'autenticar', { ico: 'cara' })
  }),
  revision: ({ vista }) => {
    const ad = vista.authorization_details;
    const inicia = vista.firmantes[0];
    return movil({
      app: 'epd', titulo: 'Firma pendiente', sub: escapar(vista.empresa),
      cuerpo: `${bloque('Solicitado por', `<p>${escapar(inicia.nombre)} · firmó a las ${hora(inicia.hora)}</p>`)}
        ${bloque('Entidad', `<p>${escapar(vista.erd)}</p>`)}
        ${bloque('Finalidad', `<p class="literal">${escapar(ad[0].purpose.detail)}</p>`)}
        ${bloque('Qué datos', permisos(resumenAD(ad)))}
        ${bloque('Productos', permisos((vista.identificadores || []).map((id) => descProducto(producto(id)))))}
        ${bloque('Vigencia', `<p>${fecha(ad[0].validFrom)} – ${fecha(ad[0].validTo)} · semanal</p>`)}
        ${aviso('', 'firma', '', 'Con tu firma se completan 2 de 2.')}`,
      pie: `${btn('Firmar', 'firmar', { ico: 'firma' })}${btn('Rechazar', 'rechazar', { tipo: 'ghost' })}`
    });
  },
  firmado: () => fin('check', 'ok', 'Firma registrada', 'Se han completado las firmas necesarias. Finanzia ya puede acceder a los datos autorizados de la empresa.'),
  rechazado: () => fin('x', 'bad', 'Has rechazado la solicitud', 'La solicitud decae y Finanzia no recibirá ningún dato.'),
  resuelta: () => fin('info', '', 'Esta solicitud ya está resuelta', 'No necesita más firmas. Puedes cerrar esta página.'),
  caducada: () => fin('reloj', 'bad', 'La solicitud ha caducado', 'Se superó el plazo máximo de 24 horas para completar las firmas (Cap. 8.8).'),
  error: ({ error }) => fin('alerta', 'bad', 'No se pudo abrir la solicitud', escapar(error))
};

function pintar() {
  usarEntidad(estado.vista?.entidad);
  $('#movil').innerHTML = PANTALLAS[estado.paso](estado);
  $('#movil').classList.toggle('ocupado', estado.ocupado);
}

const llamar = async (op) => (await peticion({ op, mundo, invitacion })).resultado;

const ACCIONES = {
  abrir: async () => 'sca',
  autenticar: async () => {
    const r = await llamar('firmante:autenticar');
    if (r.resuelta) return 'resuelta';
    if (!r.autenticado) return 'caducada';
    estado.vista = r.vista;
    return 'revision';
  },
  firmar: async () => {
    const r = await llamar('firmante:firmar');
    return r.resuelta ? 'resuelta' : 'firmado';
  },
  rechazar: async () => {
    const r = await llamar('firmante:rechazar');
    return r.resuelta ? 'resuelta' : 'rechazado';
  }
};

document.addEventListener('click', async (ev) => {
  const b = ev.target.closest('[data-accion]');
  if (!b || b.disabled || estado.ocupado || !ACCIONES[b.dataset.accion]) return;
  estado.ocupado = true;
  pintar();
  try {
    estado.paso = await ACCIONES[b.dataset.accion]();
  } catch (e) {
    estado.error = e.message;
    estado.paso = 'error';
  } finally {
    estado.ocupado = false;
    pintar();
  }
});

async function iniciar() {
  if (!mundo || !invitacion) {
    Object.assign(estado, { paso: 'error', error: 'El enlace está incompleto. Vuelve a escanear el código QR.' });
    return pintar();
  }
  await conectar({ captcha: $('#captcha'), invitado: true });
  if (!nube.activa) {
    Object.assign(estado, { paso: 'error', error: `No hay conexión con las entidades en la nube (${nube.motivo}).` });
    return pintar();
  }
  try {
    estado.vista = await llamar('firmante:ver');
    estado.paso = estado.vista.resuelta ? 'resuelta' : estado.vista.ahora > estado.vista.plazo ? 'caducada' : 'aviso';
  } catch (e) {
    Object.assign(estado, { paso: 'error', error: /invitacion|inexistente/.test(e.message) ? 'El enlace ya no es válido.' : e.message });
  }
  pintar();
}

iniciar();
