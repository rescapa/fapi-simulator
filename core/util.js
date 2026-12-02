const codificador = new TextEncoder();
const decodificador = new TextDecoder();

export const bytes = (d) => (typeof d === 'string' ? codificador.encode(d) : d);
export const texto = (b) => decodificador.decode(b);

function binario(b) {
  let s = '';
  for (const x of b) s += String.fromCharCode(x);
  return s;
}

export const base64 = (d) => btoa(binario(bytes(d)));
export const b64url = (d) => base64(d).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');

export function b64urlBytes(s) {
  const b = atob(s.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((s.length + 3) % 4));
  return Uint8Array.from(b, (c) => c.charCodeAt(0));
}

export const base64Bytes = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));

export async function sha256(d) {
  return new Uint8Array(await crypto.subtle.digest('SHA-256', bytes(d)));
}

export const aleatorio = (n) => crypto.getRandomValues(new Uint8Array(n));
export const uuid = () => crypto.randomUUID();

export const escapar = (s) => String(s ?? '')
  .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

export function soles(n) {
  const [entero, decimal] = Math.abs(n).toFixed(2).split('.');
  return `${n < 0 ? '-' : ''}S/ ${entero.replace(/\B(?=(\d{3})+(?!\d))/g, '.')},${decimal}`;
}

const MESES = ['ene.', 'feb.', 'mar.', 'abr.', 'may.', 'jun.', 'jul.', 'ago.', 'sept.', 'oct.', 'nov.', 'dic.'];
export function fecha(iso) {
  const f = new Date(iso);
  return `${f.getUTCDate()} ${MESES[f.getUTCMonth()]} ${f.getUTCFullYear()}`;
}

export function hora(ms) {
  return new Date(ms).toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit', second: '2-digit' });
}

export function sumarMeses(iso, meses) {
  const f = new Date(iso);
  f.setUTCMonth(f.getUTCMonth() + meses);
  return f.toISOString().replace('.000Z', 'Z');
}

export function inicioDelDia(ms) {
  const f = new Date(ms);
  f.setUTCHours(0, 0, 0, 0);
  return f.toISOString().replace('.000Z', 'Z');
}

export function duracion(ms) {
  if (ms <= 0) return '0 s';
  const s = Math.ceil(ms / 1000);
  if (s < 60) return `${s} s`;
  if (s < 3600) return `${Math.floor(s / 60)} min ${String(s % 60).padStart(2, '0')} s`;
  return `${Math.floor(s / 3600)} h ${String(Math.floor((s % 3600) / 60)).padStart(2, '0')} min`;
}

export const formulario = (obj) => Object.entries(obj).map(([k, v]) => `${k}=${encodeURIComponent(v)}`).join('&');
