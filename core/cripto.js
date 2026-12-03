import { bytes, texto, b64url, b64urlBytes, base64, base64Bytes, sha256, aleatorio } from './util.js';
import { reloj } from './reloj.js';

// Solo PS256 y ES256 (Cap. 4.2): RS256, HS256 y none están prohibidos.
const ALGORITMOS = {
  PS256: {
    generar: { name: 'RSA-PSS', modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: 'SHA-256' },
    firmar: { name: 'RSA-PSS', saltLength: 32 }
  },
  ES256: {
    generar: { name: 'ECDSA', namedCurve: 'P-256' },
    firmar: { name: 'ECDSA', hash: 'SHA-256' }
  }
};

export async function generarClaves(alg, kid) {
  const par = await crypto.subtle.generateKey(ALGORITMOS[alg].generar, true, ['sign', 'verify']);
  return { alg, kid, privada: par.privateKey, publica: par.publicKey };
}

// JWK ⇄ clave: el AS vive en el servidor (clave privada en un secreto) y cada lado solo conoce
// la parte pública del otro, como si la leyera del jwks_uri registrado en el Directorio.
const IMPORTAR = {
  PS256: { name: 'RSA-PSS', hash: 'SHA-256' },
  ES256: { name: 'ECDSA', namedCurve: 'P-256' }
};

export async function importarClave(jwk, alg = jwk.alg, kid = jwk.kid) {
  const { d, p, q, dp, dq, qi, key_ops, ext, use, ...publico } = jwk;
  const publica = await crypto.subtle.importKey('jwk', publico, IMPORTAR[alg], true, ['verify']);
  const privada = d ? await crypto.subtle.importKey('jwk', jwk, IMPORTAR[alg], false, ['sign']) : null;
  return { alg, kid, privada, publica };
}

export async function exportarPublica(clave) {
  const { kty, n, e, crv, x, y } = await crypto.subtle.exportKey('jwk', clave.publica);
  return Object.fromEntries(Object.entries({ kty, n, e, crv, x, y, alg: clave.alg, kid: clave.kid, use: 'sig' }).filter(([, v]) => v !== undefined));
}

export async function exportarPrivada(clave) {
  return { ...(await crypto.subtle.exportKey('jwk', clave.privada)), alg: clave.alg, kid: clave.kid };
}

export async function firmarJWT(cabecera, contenido, clave) {
  const cab = { alg: clave.alg, kid: clave.kid, ...cabecera };
  const entrada = `${b64url(JSON.stringify(cab))}.${b64url(JSON.stringify(contenido))}`;
  const firma = await crypto.subtle.sign(ALGORITMOS[clave.alg].firmar, clave.privada, bytes(entrada));
  return `${entrada}.${b64url(new Uint8Array(firma))}`;
}

export function decodificarJWT(token) {
  const [h, p] = String(token).split('.');
  return { cabecera: JSON.parse(texto(b64urlBytes(h))), contenido: JSON.parse(texto(b64urlBytes(p))) };
}

export async function verificarJWT(token, clave) {
  try {
    const [h, p, f] = String(token).split('.');
    const { cabecera, contenido } = decodificarJWT(token);
    if (!f) return { ok: false, motivo: 'Sin firma', cabecera, contenido };
    if (!ALGORITMOS[cabecera.alg]) return { ok: false, motivo: `Algoritmo ${cabecera.alg} no admitido`, cabecera, contenido };
    if (cabecera.kid !== clave.kid) return { ok: false, motivo: 'kid desconocido en el JWKS', cabecera, contenido };
    const ok = await crypto.subtle.verify(ALGORITMOS[clave.alg].firmar, clave.publica, b64urlBytes(f), bytes(`${h}.${p}`));
    return { ok, motivo: ok ? '' : 'Firma no válida', cabecera, contenido };
  } catch {
    return { ok: false, motivo: 'JWT mal formado' };
  }
}

export async function pkce() {
  const verificador = b64url(aleatorio(32));
  return { verificador, reto: b64url(await sha256(verificador)) };
}

export async function huellaCertificado(der) {
  return b64url(await sha256(der));
}

// ---------- Firma de mensajes HTTP (RFC 9421) con Content-Digest (RFC 9530) ----------
// Algoritmo: el JWS de la clave de Firma JWS del participante (PS256 o ES256), según RFC 9421
// §3.3.7. Por eso Signature-Input no lleva «alg»: el verificador lo toma de la JWK (alg) del JWKS.
// Peticiones: tag="fapi-2-request" y cubren @method, @target-uri, authorization (si la hay) y
// content-digest (si hay cuerpo). Respuestas: tag="fapi-2-response" y cubren @status,
// content-digest (si hay cuerpo) y @method;req y @target-uri;req, que las ligan a su petición.
export const TAG_PETICION = 'fapi-2-request';
export const TAG_RESPUESTA = 'fapi-2-response';
const ETIQUETA = 'sig1';
// Frescura: |ahora − created| ≤ 300 s. Simétrica porque firmante y verificador no comparten reloj
// (con el banco en la nube, la ERD firma en el navegador y el AS verifica en el servidor).
const VENTANA = 300;

export const cuerpoTexto = (cuerpo) => (cuerpo == null || cuerpo === '' ? '' : typeof cuerpo === 'string' ? cuerpo : JSON.stringify(cuerpo));
const contentDigest = async (texto) => `sha-256=:${base64(await sha256(texto))}:`;

// Componentes: [identificador serializado, valor], p. ej. ['"@method";req', 'POST'] (RFC 9421 §2.5).
const baseFirma = (componentes, params) => [...componentes.map(([id, v]) => `${id}: ${v}`), `"@signature-params": ${params}`].join('\n');

async function firmar(componentes, tag, clave) {
  const params = `(${componentes.map(([id]) => id).join(' ')});created=${reloj.segundos()};keyid="${clave.kid}";tag="${tag}"`;
  const firma = await crypto.subtle.sign(ALGORITMOS[clave.alg].firmar, clave.privada, bytes(baseFirma(componentes, params)));
  return { 'Signature-Input': `${ETIQUETA}=${params}`, Signature: `${ETIQUETA}=:${base64(new Uint8Array(firma))}:` };
}

export async function firmarPeticion({ metodo, url, cuerpo = '', autorizacion }, clave) {
  const c = [['"@method"', metodo], ['"@target-uri"', url]];
  const cab = {};
  if (autorizacion) c.push(['"authorization"', autorizacion]);
  if (cuerpo) c.push(['"content-digest"', (cab['Content-Digest'] = await contentDigest(cuerpo))]);
  return { ...cab, ...(await firmar(c, TAG_PETICION, clave)) };
}

export async function firmarRespuesta({ estado, cuerpo }, { metodo, url }, clave) {
  const texto = cuerpoTexto(cuerpo);
  const c = [['"@status"', String(estado)]];
  const cab = {};
  if (texto) c.push(['"content-digest"', (cab['Content-Digest'] = await contentDigest(texto))]);
  c.push(['"@method";req', metodo], ['"@target-uri";req', url]);
  return { ...cab, ...(await firmar(c, TAG_RESPUESTA, clave)) };
}

// Diccionario de campos estructurados (RFC 8941 §3.2): etiqueta → valor serializado.
function diccionario(valor) {
  const s = String(valor || '');
  const r = new Map();
  let prof = 0, comillas = false, ini = 0;
  for (let i = 0; i <= s.length; i++) {
    const ch = s[i];
    if (i === s.length || (ch === ',' && !prof && !comillas)) {
      const m = s.slice(ini, i).trim();
      const k = m.indexOf('=');
      if (k > 0) r.set(m.slice(0, k), m.slice(k + 1));
      ini = i + 1;
    } else if (ch === '"' && s[i - 1] !== '\\') comillas = !comillas;
    else if (!comillas && ch === '(') prof++;
    else if (!comillas && ch === ')') prof--;
  }
  return r;
}

// Lista interna de Signature-Input: componentes cubiertos y parámetros (created, keyid, tag…).
function leerEntrada(valor) {
  const m = /^\(([^)]*)\)(.*)$/.exec(valor || '');
  if (!m) return null;
  const componentes = [...m[1].matchAll(/"([^"]+)"((?:;[a-z][a-z0-9_.*-]*(?:=[^\s;]+)?)*)/g)].map((x) => `"${x[1]}"${x[2]}`);
  const params = {};
  for (const p of m[2].matchAll(/;([a-z][a-z0-9_.*-]*)(?:=("(?:[^"\\]|\\.)*"|[^;]*))?/g)) {
    params[p[1]] = p[2] === undefined ? true : p[2].startsWith('"') ? p[2].slice(1, -1) : Number(p[2]);
  }
  return { componentes, params };
}

async function verificar({ cabeceras, valores, exigidos, tag, cuerpo, clave }) {
  const fallo = (motivo) => ({ ok: false, motivo });
  try {
    const entradas = diccionario(cabeceras?.['Signature-Input']);
    const firmas = diccionario(cabeceras?.Signature);
    if (!entradas.size || !firmas.size) return fallo('sin Signature-Input o Signature');
    // Puede haber varias firmas: se verifica la que lleva el tag de este perfil (RFC 9421 §3.2).
    const [etiqueta, e] = [...entradas].map(([k, v]) => [k, leerEntrada(v)]).find(([, x]) => x?.params.tag === tag) || [];
    if (!e) return fallo(`ninguna firma con tag="${tag}"`);
    const firma = /^:([A-Za-z0-9+/]+=*):$/.exec(firmas.get(etiqueta) || '');
    if (!firma) return fallo(`sin Signature para ${etiqueta}`);
    if ('alg' in e.params) return fallo('alg no admitido: el algoritmo lo fija la JWK (RFC 9421 §3.3.7)');
    if (e.params.keyid !== clave.kid) return fallo('keyid desconocido en el JWKS del firmante');
    const ahora = reloj.segundos();
    if (!Number.isInteger(e.params.created)) return fallo('falta created');
    if (Math.abs(ahora - e.params.created) > VENTANA) return fallo(`created fuera de la ventana de ±${VENTANA} s`);
    if (Number.isInteger(e.params.expires) && e.params.expires < ahora) return fallo('firma caducada (expires)');
    const faltan = exigidos.filter((id) => !e.componentes.includes(id));
    if (faltan.length) return fallo(`no cubre ${faltan.join(', ')}`);
    if (cuerpo && cabeceras['Content-Digest'] !== (await contentDigest(cuerpo))) return fallo('Content-Digest no coincide con el cuerpo');
    const componentes = [];
    for (const id of e.componentes) {
      if (!valores.has(id)) return fallo(`componente ${id} sin valor en el mensaje`);
      componentes.push([id, valores.get(id)]);
    }
    const ok = await crypto.subtle.verify(ALGORITMOS[clave.alg].firmar, clave.publica, base64Bytes(firma[1]), bytes(baseFirma(componentes, entradas.get(etiqueta))));
    return ok ? { ok, motivo: '' } : fallo('firma no válida');
  } catch {
    return fallo('cabeceras de firma mal formadas');
  }
}

export function verificarPeticion({ metodo, url, cuerpo = '', autorizacion }, cabeceras, clave) {
  const valores = new Map([['"@method"', metodo], ['"@target-uri"', url]]);
  if (autorizacion) valores.set('"authorization"', autorizacion);
  if (cabeceras?.['Content-Digest']) valores.set('"content-digest"', cabeceras['Content-Digest']);
  const exigidos = [...valores.keys()].filter((id) => id !== '"content-digest"');
  if (cuerpo) exigidos.push('"content-digest"');
  return verificar({ cabeceras, valores, exigidos, tag: TAG_PETICION, cuerpo, clave });
}

export function verificarRespuesta({ estado, cuerpo, cabeceras }, { metodo, url }, clave) {
  const texto = cuerpoTexto(cuerpo);
  const valores = new Map([['"@status"', String(estado)], ['"@method";req', metodo], ['"@target-uri";req', url]]);
  if (cabeceras?.['Content-Digest']) valores.set('"content-digest"', cabeceras['Content-Digest']);
  const exigidos = ['"@status"', '"@method";req', '"@target-uri";req', ...(texto ? ['"content-digest"'] : [])];
  return verificar({ cabeceras, valores, exigidos, tag: TAG_RESPUESTA, cuerpo: texto, clave });
}
