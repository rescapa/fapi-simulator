// Galería de prototipos de interfaz: cada variante en un iframe al ancho elegido, escalado para caber.
const $ = (s) => document.querySelector(s);

const PIEZAS = [
  {
    id: 'portada', titulo: 'Cabecera y portada', alto: 1150,
    variantes: [
      {
        id: 'portada-a', nombre: 'A · Tres columnas por actor',
        resuelve: [
          'Cabecera de una línea, alineada con el contenido: el logo y el título ya no se van a los bordes en 2560 px.',
          'Entrada que explica qué es y cómo se usa en tres pasos, con el estado de «Tus consentimientos».',
          'Una columna por actor (dar, gestionar desde Finanzia, gestionar desde el banco), sin huecos a ningún ancho.',
          '«Partir de: Ejemplo | Los míos» se elige en la propia columna, antes de entrar.',
          '«Probar errores» queda plegado debajo y no ocupa media página.'
        ],
        cuidado: ['Las descripciones se recortan a dos líneas para que las filas sean compactas.']
      },
      {
        id: 'portada-b', nombre: 'B · Lista y detalle',
        resuelve: [
          'Misma cabecera compacta.',
          'A la izquierda, todas las opciones agrupadas; a la derecha, el detalle de la elegida: los pasos que verás, la normativa, el escenario y desde qué consentimientos parte.',
          'Se entiende qué hace cada opción antes de empezar, y «Empezar» lleva al simulador ya configurado.'
        ],
        cuidado: ['Un clic más para entrar (elegir y después Empezar).', 'En móvil la lista y el detalle se apilan.']
      }
    ]
  },
  {
    id: 'simulador', titulo: 'Barra del simulador', alto: 900,
    variantes: [
      {
        id: 'simulador-a', nombre: 'A · Una fila y «Ajustes»',
        resuelve: [
          'Cabecera compacta y una sola barra: Inicio, opción, progreso y Anterior / Siguiente / Reiniciar a la misma altura.',
          'Escenario, «Partir de», «Vaciar los míos» y el modo del banco pasan a un panel «Ajustes»: la barra solo tiene lo que se usa a cada paso.',
          'Libera unos 150 px para el diagrama y el móvil.'
        ],
        cuidado: ['Escenario y partida quedan a un clic, menos visibles que hoy.']
      },
      {
        id: 'simulador-b', nombre: 'B · Opción en la cabecera y barra de pasos',
        resuelve: [
          'La opción actual va en la cabecera, como una miga de pan con selector.',
          'La barra muestra todos los pasos del recorrido con su nombre: se ve dónde estás y qué queda.',
          'Escenario y partida se ven siempre como chips, debajo, con el valor actual.'
        ],
        cuidado: ['Ocupa una fila más que la A (los chips).', 'Con muchos pasos, los nombres se acortan con puntos suspensivos.']
      }
    ]
  }
];

const ANCHOS = [['Móvil', 390], ['Portátil', 1440], ['Grande', 1920], ['Muy grande', 2560]];
const CLAVE = 'fapi-prototipos-interfaz';
const estado = { ancho: 1440, activa: { portada: 'portada-a', simulador: 'simulador-a' }, eleccion: {} };
try { Object.assign(estado.eleccion, JSON.parse(localStorage.getItem(CLAVE)) || {}); } catch { /* sin almacenamiento */ }

function pintar() {
  $('#galeria').innerHTML = PIEZAS.map((p) => {
    const v = p.variantes.find((x) => x.id === estado.activa[p.id]);
    return `<section class="g-pieza" data-pieza="${p.id}">
      <div class="g-cab">
        <h2>${p.titulo}</h2>
        <div class="tabs" role="tablist">${p.variantes.map((x) => `<button class="tab" type="button" role="tab" aria-selected="${x.id === v.id}" data-variante="${x.id}">${x.nombre}${estado.eleccion[p.id] === x.id ? ' ✓' : ''}</button>`).join('')}</div>
        <div class="g-anchos" role="group" aria-label="Ancho de pantalla">${ANCHOS.map(([n, w]) => `<button type="button" aria-pressed="${w === estado.ancho}" data-ancho="${w}">${n} <span>${w}</span></button>`).join('')}</div>
      </div>
      <div class="g-cuerpo">
        <div class="g-marco" data-alto="${p.alto}"><iframe title="${v.nombre}" src="interfaz/variante.html?v=${v.id}" width="${estado.ancho}" height="${p.alto}"></iframe></div>
        <aside class="g-notas">
          <h3>Qué resuelve</h3><ul>${v.resuelve.map((t) => `<li>${t}</li>`).join('')}</ul>
          <h3>A tener en cuenta</h3><ul class="g-cuidado">${v.cuidado.map((t) => `<li>${t}</li>`).join('')}</ul>
          <button type="button" class="btn ${estado.eleccion[p.id] === v.id ? 'btn-secondary' : 'btn-primary'} btn-sm" data-elegir="${p.id}:${v.id}">${estado.eleccion[p.id] === v.id ? 'Elegida' : 'Me quedo con esta'}</button>
        </aside>
      </div>
    </section>`;
  }).join('');
  escalar();
  const e = PIEZAS.map((p) => estado.eleccion[p.id] && p.variantes.find((x) => x.id === estado.eleccion[p.id]).nombre).filter(Boolean);
  $('#eleccion').textContent = e.length ? `Elegidas: ${e.join(' · ')}` : 'Sin elegir';
}

// El iframe se dibuja al ancho real elegido y se reduce con transform para caber en la columna.
function escalar() {
  document.querySelectorAll('.g-marco').forEach((m) => {
    const f = m.querySelector('iframe');
    const alto = Number(m.dataset.alto);
    const k = Math.min(1, m.clientWidth / estado.ancho);
    f.style.transform = `scale(${k})`;
    f.style.left = `${Math.max(0, (m.clientWidth - estado.ancho) / 2)}px`;
    m.style.height = `${alto * k}px`;
  });
}

document.addEventListener('click', (ev) => {
  const t = ev.target.closest('[data-variante]');
  if (t) { estado.activa[t.closest('[data-pieza]').dataset.pieza] = t.dataset.variante; pintar(); return; }
  const a = ev.target.closest('[data-ancho]');
  if (a) { estado.ancho = Number(a.dataset.ancho); pintar(); return; }
  const el = ev.target.closest('[data-elegir]');
  if (el) {
    const [pieza, v] = el.dataset.elegir.split(':');
    estado.eleccion[pieza] = v;
    try { localStorage.setItem(CLAVE, JSON.stringify(estado.eleccion)); } catch { /* sin almacenamiento */ }
    pintar();
  }
});
$('#copiar').addEventListener('click', async () => {
  try { await navigator.clipboard.writeText($('#eleccion').textContent); $('#copiar').textContent = 'Copiada'; } catch { /* sin portapapeles */ }
});
window.addEventListener('resize', escalar);
pintar();
