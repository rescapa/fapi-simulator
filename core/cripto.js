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

// Firma de mensajes HTTP (RFC 9421) con Content-Digest (RFC 9530). Versión simplificada y real.
function baseFirma(metodo, url, digest, params) {
  return `"@method": ${metodo}\n"@target-uri": ${url}\n"content-digest": ${digest}\n"@signature-params": ${params}`;
}

export async function firmarMensaje(metodo, url, cuerpo, clave) {
  const digest = `sha-256=:${base64(await sha256(cuerpo || ''))}:`;
  const params = `("@method" "@target-uri" "content-digest");created=${reloj.segundos()};keyid="${clave.kid}"`;
  const firma = await crypto.subtle.sign(ALGORITMOS[clave.alg].firmar, clave.privada, bytes(baseFirma(metodo, url, digest, params)));
  return {
    'Content-Digest': digest,
    'Signature-Input': `sig1=${params}`,
    Signature: `sig1=:${base64(new Uint8Array(firma))}:`
  };
}

export async function verificarMensaje(metodo, url, cuerpo, cabeceras, clave) {
  try {
    if (!cabeceras?.Signature || !cabeceras['Content-Digest']) return false;
    const digest = `sha-256=:${base64(await sha256(cuerpo || ''))}:`;
    if (digest !== cabeceras['Content-Digest']) return false;
    const params = cabeceras['Signature-Input'].replace(/^sig1=/, '');
    if (!params.includes(`keyid="${clave.kid}"`)) return false;
    const firma = base64Bytes(cabeceras.Signature.replace(/^sig1=:/, '').replace(/:$/, ''));
    return await crypto.subtle.verify(ALGORITMOS[clave.alg].firmar, clave.publica, firma, bytes(baseFirma(metodo, url, digest, params)));
  } catch {
    return false;
  }
}
