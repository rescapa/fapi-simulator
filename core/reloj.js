// Reloj simulado: permite «dejar pasar» tiempo para provocar caducidades sin esperar.
let desfase = 0;

export const reloj = {
  ahora: () => Date.now() + desfase,
  segundos: () => Math.floor((Date.now() + desfase) / 1000),
  avanzar: (segundos) => { desfase += segundos * 1000; },
  reiniciar: () => { desfase = 0; },
  desfase: () => desfase
};
