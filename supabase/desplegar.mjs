// Despliega el banco en la nube (Edge Function «banco»).
//   node supabase/desplegar.mjs           copia core/ y despliega la función
//   node supabase/desplegar.mjs --clave   además genera una clave ES256 por entidad (AS) y las guarda en el secreto AS_JWK
// Requiere haber iniciado sesión una vez con: npx supabase login
import { cpSync, mkdirSync, rmSync, writeFileSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFileSync } from 'node:child_process';
import { webcrypto } from 'node:crypto';

const PROYECTO = 'crhkbdrngdorzuixiwba';
const ENTIDADES = ['andino', 'sol', 'inti'];
const kidAS = (c) => `sig-as-${c}-2026-11`;
const raiz = join(dirname(fileURLToPath(import.meta.url)), '..');
const npx = process.platform === 'win32' ? 'npx.cmd' : 'npx';
const supabase = (...args) => execFileSync(npx, ['--yes', 'supabase', ...args, `--remote=${PROYECTO}`, '--yes'], { cwd: raiz, stdio: 'inherit', shell: process.platform === 'win32' });

// 1. El mismo dominio que usa el navegador: core/ → supabase/functions/_shared/core/
const destino = join(raiz, 'supabase', 'functions', '_shared', 'core');
rmSync(destino, { recursive: true, force: true });
mkdirSync(destino, { recursive: true });
for (const f of ['sfa.js', 'entidades.js', 'registro.js', 'reloj.js', 'cripto.js', 'util.js', 'catalogo.js']) cpSync(join(raiz, 'core', f), join(destino, f));
console.log('core/ copiado a supabase/functions/_shared/core/');

// 2. Claves privadas de los AS: se generan aquí y van directas al secreto, sin mostrarse.
if (process.argv.includes('--clave')) {
  const jwk = {};
  for (const c of ENTIDADES) {
    const par = await webcrypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']);
    jwk[c] = { ...(await webcrypto.subtle.exportKey('jwk', par.privateKey)), alg: 'ES256', kid: kidAS(c) };
  }
  const dir = mkdtempSync(join(tmpdir(), 'fapi-'));
  const fichero = join(dir, 'secretos.env');
  try {
    writeFileSync(fichero, `AS_JWK=${JSON.stringify(jwk)}\n`, { mode: 0o600 });
    supabase('secrets', 'set', '--env-file', fichero);
    console.log('Secreto AS_JWK guardado.');
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

// 3. Despliegue de la función.
supabase('functions', 'deploy', 'banco', '--no-verify-jwt', '--use-api');
