// Registro de todo lo que ocurre entre actores: alimenta el diagrama y el inspector.
// Entrada: { id, paso, tipo: 'http'|'usuario'|'interno'|'evento'|'nota', de, a, titulo,
//            peticion?, respuesta?, detalle?, jwts?, comprobaciones?, error?, nota?, hora }
import { reloj } from './reloj.js';

const oyentes = new Set();
let entradas = [];
let silencio = false;
let pasoActual = '';

export const registro = {
  añadir(e) {
    if (silencio) return e;
    e.id = entradas.length + 1;
    e.paso = pasoActual;
    e.hora = reloj.ahora();
    entradas.push(e);
    oyentes.forEach((f) => f(e));
    return e;
  },
  actualizar(e) {
    if (!silencio) oyentes.forEach((f) => f(e));
  },
  todas: () => entradas,
  limpiar() { entradas = []; },
  silenciar(v) { silencio = v; },
  paso(titulo) { pasoActual = titulo; },
  escuchar(f) { oyentes.add(f); }
};

// Ayuda para acumular comprobaciones con su referencia normativa.
export function comprobador() {
  const lista = [];
  const ok = (texto, ref, condicion) => {
    lista.push({ texto, ref, ok: !!condicion });
    return !!condicion;
  };
  return { lista, ok };
}
