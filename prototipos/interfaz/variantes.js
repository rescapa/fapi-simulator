// Prototipos de cabecera, portada y barra del simulador. Usan los datos reales de app/flujos.js
// (opciones, pasos, escenarios) y la cartera real de «Los míos» si existe en este navegador.
import { icono } from '../../assets/mbc-iconos.js';
import { FLUJOS, GRUPOS, ESCENARIOS, CONTROLES } from '../../app/flujos.js';
import { ENTIDADES } from '../../core/entidades.js';

const $ = (s) => document.querySelector(s);
const variante = new URLSearchParams(location.search).get('v') || 'portada-a';

const LOGO = '<svg class="p-logo" viewBox="0 0 3860.17 856.07" xmlns="http://www.w3.org/2000/svg" fill="currentColor" role="img" aria-label="MBC"><path d="M418.06 0 626.07 488.07 701.67 492.29 910.14 0 1328.21 0 1328.21 856.07 1100.17 856.07 1100.17 192.01 1048.6 192.48 830.28 684.35 496.03 682.1 280.46 194.49 228.04 192.01 228.04 856.07 0 856.07 0 0 418.06 0Z"></path><path d="M3139.84 201 3860.17 201 3860.17 0 3148.64 0C3148.13 0 3147.62 0.01 3147.11 0.02 2906.1 1.66 2724.88 176.94 2724.88 428.03 2724.88 679.12 2905.48 852.72 3144.730 856.01 3145.07 856.01 3145.42 856.02 3145.76 856.03 3145.9 856.03 3146.05 856.03 3146.19 856.03 3147 856.04 3147.81 856.06 3148.63 856.06L3860.16 856.06 3860.16 655.06 3141.03 655.06C3033.15 651.52 2947.27 567.26 2947.27 428.02 2947.27 288.78 3029.79 204.6 3139.84 200.98Z"></path><path d="M1485.95 0 2304.74 0C2482.07 0 2588.46 94.17 2588.46 231.14 2588.46 311.86 2550.55 384.01 2463.72 407.24L2463.72 426.81C2560.33 441.49 2614.14 508.75 2614.14 618.81 2614.14 765.56 2516.3 856.06 2334.08 856.06L1485.94 856.06 1485.94 0ZM2292.51 335.09C2345.1 335.09 2373.23 305.74 2373.23 259.27 2373.23 212.8 2345.1 183.45 2292.51 183.45L1706.08 183.45 1706.08 335.1 2292.51 335.1ZM2299.84 672.62C2357.32 672.62 2386.67 646.94 2386.67 595.57 2386.67 544.2 2357.32 518.52 2299.84 518.52L1706.08 518.52 1706.08 672.61 2299.84 672.61Z"></path></svg>';

// «Los míos»: la cartera real de este navegador o, si no hay, un ejemplo de 3.
function cartera() {
  try {
    const c = JSON.parse(localStorage.getItem('fapi-simulador-cartera')) || [];
    if (c.length) return c;
  } catch { /* ejemplo */ }
  return [{ banco: 'andino', perfil: 'persona' }, { banco: 'andino', perfil: 'empresa' }, { banco: 'sol', perfil: 'persona' }];
}
const MIOS = cartera();
const porEntidad = Object.values(ENTIDADES).map((e) => ({ e, n: MIOS.filter((c) => c.banco === e.clave).length }));
const resumenMios = porEntidad.filter((x) => x.n).map((x) => `${x.e.nombre} (${x.n})`).join(', ');

const errores = (f) => f.escenarios.filter((x) => x !== 'normal').length;
const segmentado = (nombre, opciones, actual) => `<div class="p-seg" role="radiogroup" aria-label="${nombre}">${opciones.map(([v, t]) => `<button type="button" role="radio" aria-checked="${v === actual}" data-seg="${nombre}" data-valor="${v}">${t}</button>`).join('')}</div>`;
const partida = (actual = 'mios') => segmentado('Partir de', [['ejemplo', 'Ejemplo'], ['mios', `Los míos (${MIOS.length})`]], actual);

// ---------- Cabecera compacta, alineada con el contenido ----------
const cabecera = ({ oscuraAncha = false, medio = '' } = {}) => `
  <header class="p-cab ${oscuraAncha ? 'p-cab-app' : ''}">
    <div class="p-cab-in">
      <a class="p-marca" href="#" aria-label="Inicio">${LOGO}<span class="p-marca-sep"></span><span class="p-marca-txt"><strong>Simulador FAPI 2.0</strong><span>Finanzas abiertas · Perú</span></span></a>
      ${medio}
      <div class="p-cab-acc">
        <span class="p-estado" title="El AS y el RS se ejecutan en Supabase">${icono('escudo')}<span>Banco en la nube</span></span>
        <button type="button" class="p-cab-btn">${icono('pantalla')}<span>Presentación</span></button>
      </div>
    </div>
  </header>`;

const estadoMios = () => `
  <div class="p-mios">
    <span class="p-mios-rot">${icono('documento')}Tus consentimientos</span>
    ${MIOS.length ? `<strong>${MIOS.length}</strong><span class="p-dim">${resumenMios}</span><button type="button" class="p-enlace">Vaciar</button>` : '<span class="p-dim">Ninguno todavía: se crean con un alta</span>'}
  </div>`;

// ---------- Portada A: tres columnas por actor ----------
function portadaA() {
  const columna = (g) => {
    const opciones = FLUJOS.filter((f) => f.grupo === g.id);
    return `<section class="p-col">
      <div class="p-col-cab">
        <span class="p-col-ico">${icono(g.icono)}</span>
        <div><h2>${g.nombre}</h2><p>${g.texto}</p></div>
      </div>
      ${g.id === 'alta' ? '<p class="p-col-nota">Elige banco, caja o financiera en el primer paso.</p>' : `<div class="p-col-partida"><span>Partir de</span>${partida()}</div>`}
      <ul class="p-filas">${opciones.map((f) => `<li><button type="button" class="p-fila">
        <span class="p-fila-txt"><strong>${f.nombre}</strong><span>${f.resumen}</span></span>
        ${errores(f) ? `<span class="p-tag">${errores(f)} ${errores(f) === 1 ? 'error' : 'errores'}</span>` : ''}
        ${icono('derecha')}</button></li>`).join('')}</ul>
    </section>`;
  };
  const total = Object.keys(ESCENARIOS).length - 1;
  return `${cabecera()}
    <main class="p-pagina">
      <section class="p-hero">
        <p class="p-rotulo">Sistema de Finanzas Abiertas del Perú · Perfil de seguridad FAPI 2.0</p>
        <h1>Recorre cada flujo de consentimiento, paso a paso</h1>
        <p class="p-hero-txt">PAR, RAR y Grant Management con un banco, una caja y una financiera ficticios. Verás a la vez el móvil de la usuaria y cada mensaje técnico, con su comprobación y su capítulo.</p>
        <ol class="p-como">
          <li><span>1</span>Elige una opción</li>
          <li><span>2</span>Avanza con «Siguiente»</li>
          <li><span>3</span>Pulsa un mensaje del diagrama para ver su detalle</li>
        </ol>
        ${estadoMios()}
      </section>
      <div class="p-cols">${GRUPOS.map(columna).join('')}</div>
      <details class="p-errores">
        <summary>${icono('laboratorio')}<span><strong>Probar errores</strong><span class="p-dim">${total} escenarios que provocan un fallo y muestran la comprobación que lo detecta</span></span>${icono('derecha')}</summary>
        <div class="p-errores-rejilla">${CONTROLES.map((c) => `<div class="p-error-grupo"><p class="p-rotulo">${c.nombre}</p>${c.escenarios.map((id) => `<button type="button" class="p-error"><strong>${ESCENARIOS[id].nombre}</strong><span>${FLUJOS.find((f) => f.id === ESCENARIOS[id].flujo).nombre} · ${ESCENARIOS[id].esperado}</span></button>`).join('')}</div>`).join('')}</div>
      </details>
    </main>`;
}

// ---------- Portada B: lista a la izquierda y detalle de la opción a la derecha ----------
let elegida = 'alta';
function portadaB() {
  const f = FLUJOS.find((x) => x.id === elegida);
  const g = GRUPOS.find((x) => x.id === f.grupo);
  const pasos = f.camino.map((id) => f.pasos[id].titulo);
  return `${cabecera()}
    <main class="p-pagina">
      <section class="p-hero p-hero-corto">
        <div><h1>Recorre cada flujo de consentimiento, paso a paso</h1>
        <p class="p-hero-txt">Elige una opción para ver qué ocurre en ella antes de empezar.</p></div>
        ${estadoMios()}
      </section>
      <div class="p-maestro">
        <nav class="p-lista" aria-label="Opciones">${GRUPOS.map((gr) => `<p class="p-rotulo">${icono(gr.icono)}${gr.nombre}</p>
          ${FLUJOS.filter((x) => x.grupo === gr.id).map((x) => `<button type="button" class="p-lista-item" aria-current="${x.id === elegida}" data-elegir="${x.id}"><strong>${x.nombre}</strong><span>${x.sub}</span></button>`).join('')}`).join('')}
          <p class="p-rotulo">${icono('laboratorio')}Probar errores</p>
          <button type="button" class="p-lista-item"><strong>${Object.keys(ESCENARIOS).length - 1} escenarios de error</strong><span>Agrupados por control</span></button>
        </nav>
        <article class="p-detalle">
          <p class="p-rotulo">${g.nombre}</p>
          <h2>${f.nombre}</h2>
          <p class="p-detalle-txt">${f.resumen}</p>
          <div class="p-detalle-cols">
            <div>
              <h3>Qué verás · ${pasos.length} pasos</h3>
              <ol class="p-pasos">${pasos.map((t) => `<li>${t}</li>`).join('')}</ol>
            </div>
            <div class="p-detalle-lado">
              ${f.previo ? `<h3>Partir de</h3>${partida()}<p class="p-dim p-chico">${MIOS.length ? `Los míos: ${resumenMios}.` : 'Aún no has creado ninguno.'}</p>` : '<h3>Entidad</h3><p class="p-dim p-chico">Banco Andino, Caja Sol o Financiera Inti: se elige en el primer paso.</p>'}
              <h3>Escenario</h3>
              <div class="p-escenarios">${f.escenarios.map((id, i) => `<label><input type="radio" name="esc" ${i === 0 ? 'checked' : ''}> ${ESCENARIOS[id].nombre}</label>`).join('')}</div>
              <h3>Normativa</h3>
              <div class="p-chips">${f.refs.map((r) => `<span class="chip neutral">${r}</span>`).join('')}</div>
            </div>
          </div>
          <div class="p-detalle-pie"><button type="button" class="btn btn-primary">Empezar ${icono('derecha')}</button></div>
        </article>
      </div>
    </main>`;
}

// ---------- Zona de trabajo del simulador (relleno para ver el espacio que queda) ----------
const zona = () => `
  <section class="p-diagrama">${['Usuario', 'Finanzia', 'Banco Andino · AS', 'Banco Andino · RS', 'Directorio'].map((c) => `<span>${c}</span>`).join('')}</section>
  <section class="p-zona"><div class="p-hueco">Paso actual</div><div class="p-hueco p-hueco-movil">Móvil</div><div class="p-hueco">Inspector técnico</div></section>`;

const FLUJO = FLUJOS.find((f) => f.id === 'ampliar');
const PASO = 3;
const progreso = () => `<div class="p-progreso"><span>Paso ${PASO} de ${FLUJO.camino.length}</span><div class="p-barra-prog"><i style="--avance:${(PASO / FLUJO.camino.length) * 100}%"></i></div></div>`;

// ---------- Simulador A: una fila y «Ajustes» ----------
let ajustesAbiertos = true;
function simuladorA() {
  return `${cabecera()}
    <main class="p-pagina p-pagina-sim">
      <nav class="p-barra">
        <button type="button" class="p-btn-ghost">${icono('izquierda')}Inicio</button>
        <div class="p-opcion"><span class="p-rotulo">${GRUPOS.find((g) => g.id === FLUJO.grupo).nombre}</span><button type="button" class="p-opcion-sel">${FLUJO.nombre}${icono('derecha')}</button></div>
        ${progreso()}
        <div class="p-barra-der">
          <div class="p-ajustes">
            <button type="button" class="p-btn-ghost" data-ajustes aria-expanded="${ajustesAbiertos}">${icono('llave')}Ajustes</button>
            ${ajustesAbiertos ? `<div class="p-pop" role="dialog" aria-label="Ajustes de la simulación">
              <p class="p-rotulo">Partir de</p>${partida()}
              <p class="p-dim p-chico">Los míos: ${resumenMios || 'ninguno'} · <button type="button" class="p-enlace">Vaciar</button></p>
              <p class="p-rotulo">Escenario</p><p class="p-dim p-chico">Esta opción no tiene escenarios de error.</p>
              <p class="p-rotulo">Banco</p>${segmentado('Banco', [['nube', 'En la nube'], ['local', 'En este navegador']], 'nube')}
            </div>` : ''}
          </div>
          <button type="button" class="p-btn-ghost">${icono('izquierda')}Anterior</button>
          <button type="button" class="btn btn-primary btn-sm">Siguiente${icono('derecha')}</button>
          <button type="button" class="p-btn-ghost" aria-label="Reiniciar">${icono('reiniciar')}</button>
        </div>
      </nav>
      ${zona()}
    </main>`;
}

// ---------- Simulador B: la opción en la cabecera y una barra de pasos ----------
function simuladorB() {
  const medio = `<div class="p-miga"><span>${GRUPOS.find((g) => g.id === FLUJO.grupo).nombre}</span>${icono('derecha')}<button type="button">${FLUJO.nombre}${icono('derecha')}</button></div>`;
  return `${cabecera({ oscuraAncha: true, medio })}
    <main class="p-pagina p-pagina-sim">
      <nav class="p-barra p-barra-pasos">
        <ol class="p-stepper">${FLUJO.camino.map((id, i) => `<li class="${i + 1 < PASO ? 'hecho' : i + 1 === PASO ? 'actual' : ''}" title="${FLUJO.pasos[id].titulo}"><span>${i + 1 < PASO ? icono('check') : i + 1}</span><em>${FLUJO.pasos[id].titulo}</em></li>`).join('')}</ol>
        <div class="p-barra-der">
          <button type="button" class="p-btn-ghost">${icono('izquierda')}Anterior</button>
          <button type="button" class="btn btn-primary btn-sm">Siguiente${icono('derecha')}</button>
          <button type="button" class="p-btn-ghost" aria-label="Reiniciar">${icono('reiniciar')}</button>
        </div>
      </nav>
      <div class="p-filtros">
        <button type="button" class="p-filtro"><span>Partir de</span><strong>Los míos (${MIOS.length})</strong>${icono('derecha')}</button>
        <button type="button" class="p-filtro" disabled><span>Escenario</span><strong>Sin errores</strong></button>
        <button type="button" class="p-enlace">Vaciar los míos</button>
      </div>
      ${zona()}
    </main>`;
}

const VARIANTES = { 'portada-a': portadaA, 'portada-b': portadaB, 'simulador-a': simuladorA, 'simulador-b': simuladorB };
function pintar() { $('#raiz').innerHTML = (VARIANTES[variante] || portadaA)(); }

document.addEventListener('click', (ev) => {
  const seg = ev.target.closest('[data-seg]');
  if (seg) seg.parentElement.querySelectorAll('[data-seg]').forEach((b) => b.setAttribute('aria-checked', String(b === seg)));
  const el = ev.target.closest('[data-elegir]');
  if (el) { elegida = el.dataset.elegir; pintar(); }
  if (ev.target.closest('[data-ajustes]')) { ajustesAbiertos = !ajustesAbiertos; pintar(); }
  if (ev.target.closest('a[href="#"]')) ev.preventDefault();
});

pintar();
