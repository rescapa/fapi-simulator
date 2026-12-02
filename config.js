// Configuración pública del banco en la nube (Supabase). Ninguno de estos valores es secreto:
// la clave publicable y la Site Key de Turnstile están pensadas para ir en el navegador.
// Deja NUBE en null para usar siempre el simulador en local.
export const NUBE = {
  url: 'https://crhkbdrngdorzuixiwba.supabase.co',
  clave: 'sb_publishable_YYLS1uhKU3IedsMBLln3qg_TC1-5ick',
  turnstile: '0x4AAAAAAGcd1T6avUCsU8er'
};
