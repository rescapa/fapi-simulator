// Piezas de las pantallas del móvil (ERD, EPD y navegador).
import { icono } from '../assets/mbc-iconos.js';
import { escapar } from '../core/util.js';

export { icono };

// Entidad (EPD) cuya app se muestra en las pantallas del banco: la elegida en la simulación.
let entidadActual = { clave: 'andino', nombre: 'Banco Andino', ficticio: 'ficticio' };
export function usarEntidad(e) { if (e) entidadActual = e; }

export function movil({ app = 'erd', titulo = '', sub = '', cuerpo = '', pie = '', url = '', extra = '' }) {
  if (app === 'bloqueo') {
    return `<div class="movil" data-app="bloqueo">
      <div class="movil-estado bloqueo"><span></span><span>5G</span></div>
      <div class="bloqueo-reloj"><p class="bloqueo-hora">9:41</p><p class="bloqueo-fecha">martes, 1 de diciembre</p></div>
      <div class="app-cuerpo">${cuerpo}</div>
      ${pie ? `<div class="app-pie bloqueo">${pie}</div>` : ''}
    </div>`;
  }
  const marca = app === 'epd'
    ? `${escapar(entidadActual.nombre)} <span class="ficticio">(${escapar(entidadActual.ficticio)})</span>`
    : 'Finanzia <span class="ficticio">(ficticia)</span>';
  const cab = app === 'inicio'
    ? `<div class="app-cab erd">${titulo ? `<h2 class="app-titulo">${titulo}</h2>` : ''}${sub ? `<p class="app-sub">${sub}</p>` : ''}</div>`
    : app === 'navegador'
    ? `<div class="app-cab navegador"><div class="url">${icono('candado')}<span>${escapar(url)}</span></div></div>`
    : `<div class="app-cab ${app}"><div class="app-marca"><span class="punto"></span>${marca}</div>${titulo ? `<h2 class="app-titulo">${titulo}</h2>` : ''}${sub ? `<p class="app-sub">${sub}</p>` : ''}</div>`;
  return `<div class="movil" data-app="${app}" data-entidad="${entidadActual.clave}">
    <div class="movil-estado ${app === 'inicio' ? 'erd' : app}"><span>9:41</span><span>5G</span></div>
    ${cab}
    <div class="app-cuerpo">${cuerpo}</div>
    ${pie ? `<div class="app-pie">${pie}</div>` : ''}
    ${extra}
  </div>`;
}

export function btn(texto, accion, { tipo = 'primary', ico = '', arg = '', foco = false, deshabilitado = false } = {}) {
  return `<button class="btn btn-${tipo}" type="button" data-accion="${accion}" data-arg="${escapar(arg)}"${foco ? ' data-foco' : ''}${deshabilitado ? ' disabled' : ''}>${ico ? icono(ico) : ''}${texto}</button>`;
}

export function fila({ ico, t, s = '', fin, accion, arg = '', marcado }) {
  const final = fin ?? (accion ? icono('derecha') : '');
  const interior = `<span class="ico">${icono(ico)}</span><span><span class="t">${t}</span>${s ? `<br><span class="s">${s}</span>` : ''}</span>${final}`;
  if (!accion) return `<div class="fila">${interior}</div>`;
  const rol = marcado === undefined ? '' : ` role="checkbox" aria-checked="${marcado}"`;
  return `<button type="button" class="fila fila-btn" data-accion="${accion}" data-arg="${escapar(arg)}"${rol}>${interior}</button>`;
}

export const casilla = (on) => `<span class="check ${on ? 'on' : ''}">${on ? icono('check') : ''}</span>`;

export function permisos(items) {
  return `<ul class="permisos">${items.map((i) => {
    const [txt, cls = ''] = Array.isArray(i) ? i : [i];
    const ic = cls === 'nuevo' ? 'mas' : cls === 'fuera' ? 'x' : 'check';
    return `<li class="${cls}">${icono(ic)}<span>${txt}</span></li>`;
  }).join('')}</ul>`;
}

export const bloque = (titulo, contenido) => `<div class="bloque-m"><h3>${titulo}</h3>${contenido}</div>`;

export const aviso = (tipo, ico, titulo, texto = '') =>
  `<div class="aviso ${tipo}" role="status">${icono(ico)}<div>${titulo ? `<p class="aviso-titulo">${titulo}</p>` : ''}${texto ? `<p>${texto}</p>` : ''}</div></div>`;

export const centro = (ico, tipo, titulo, texto = '') =>
  `<div class="centro"><div class="circulo ${tipo}">${icono(ico)}</div><p class="grande">${titulo}</p>${texto ? `<p class="dim">${texto}</p>` : ''}</div>`;

export const campo = (etiqueta, valor) => `<div class="campo-m"><span class="etiqueta">${etiqueta}</span><div class="valor">${valor}</div></div>`;

export const cuentaAtras = (hastaMs, prefijo = '') => `<span data-cuenta-atras="${hastaMs}" data-prefijo="${escapar(prefijo)}"></span>`;

export function hoja(titulo, texto, botones) {
  return `<div class="velo"></div><div class="hoja" role="dialog" aria-modal="true" aria-label="${escapar(titulo)}"><p><strong>${titulo}</strong></p><p class="dim">${texto}</p>${botones}</div>`;
}
