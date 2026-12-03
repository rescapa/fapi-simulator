// Motor de la simulación: ejecuta pasos y acciones, y permite retroceder rehaciendo el recorrido.
import { registro } from '../core/registro.js';
import { reloj } from '../core/reloj.js';
import { nuevoMundo } from '../core/banco.js';
import { nuevoContexto } from '../core/erd.js';

// Los textos de un paso pueden depender de la simulación (p. ej., el nombre de la entidad elegida).
export const textoDe = (v, ctx) => (typeof v === 'function' ? v(ctx) : v);

export class Simulacion {
  // origen de una opción de gestión: { modo: 'ejemplo' } o { modo: 'mios', cartera } (los creados en el simulador).
  constructor(flujo, escenario, origen = null) {
    this.flujo = flujo;
    this.origen = flujo.previo ? origen : null;
    this.escenario = flujo.escenarios.includes(escenario) ? escenario : 'normal';
    this.historial = [];
  }

  get paso() { return this.flujo.pasos[this.pasoId]; }

  async iniciar() {
    reloj.reiniciar();
    registro.limpiar();
    this.m = await nuevoMundo(this.escenario, this.flujo.opciones || {}, this.m?.nube?.id);
    this.ctx = nuevoContexto(this.m);
    this.ctx.modoOrigen = this.origen?.modo || 'ejemplo';
    this.ctx.cartera = this.origen?.cartera || [];
    this.ctx.propio = null;
    this.historial = [];
    registro.paso('Preparación');
    if (this.flujo.preparar) await this.flujo.preparar(this.ctx);
    await this.entrar(this.flujo.inicio);
  }

  async entrar(id) {
    this.pasoId = id;
    registro.paso(textoDe(this.paso.titulo, this.ctx));
    if (this.paso.entrar) await this.paso.entrar(this.ctx);
  }

  tieneAccion(nombre) { return !!this.paso.acciones?.[nombre]; }

  // remoto: la acción la provoca otro dispositivo (no se puede rehacer al retroceder).
  async ejecutar(nombre, arg, remoto = false) {
    const desde = this.pasoId;
    const primera = registro.todas().length;
    registro.paso(textoDe(this.paso.titulo, this.ctx));
    const siguiente = await this.paso.acciones[nombre](this.ctx, arg);
    this.historial.push({ nombre, arg, desde, hasta: siguiente || desde, remoto });
    if (siguiente && siguiente !== desde) {
      // Los mensajes de la transición pertenecen a la pantalla que producen.
      const titulo = textoDe(this.flujo.pasos[siguiente].titulo, this.ctx);
      registro.todas().slice(primera).forEach((e) => { e.paso = titulo; });
      await this.entrar(siguiente);
    }
  }

  puedeRetroceder() { return !this.historial.some((h) => h.remoto) && this.historial.some((h) => h.desde !== h.hasta); }

  async atras() {
    let i = this.historial.length - 1;
    while (i >= 0 && this.historial[i].desde === this.historial[i].hasta) i--;
    const repetir = i >= 0 ? this.historial.slice(0, i) : [];
    await this.iniciar();
    for (const h of repetir) await this.ejecutar(h.nombre, h.arg);
  }

  posicion() {
    const k = this.flujo.camino.indexOf(this.pasoId);
    return { actual: k >= 0 ? k + 1 : null, total: this.flujo.camino.length };
  }
}
