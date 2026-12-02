// Entidades proveedoras de datos (EPD) habilitadas en el Directorio, con sus productos.
// Todas ficticias. Cada una tiene su propio AS (issuer, claves y sub por titular) y su RS.
// Los identificadores de producto son únicos entre entidades.
import { CUENTAS, TARJETAS } from './catalogo.js';

const movs = (...m) => m.map(([date, description, amount]) => ({ date, description, amount: amount.toFixed(2) }));

export const ENTIDADES = {
  andino: {
    clave: 'andino', id: 'PE-EPD-000045', nombre: 'Banco Andino', ficticio: 'ficticio', tipo: 'Banco',
    dominio: 'banco-andino.pe', color: 'var(--data-1)',
    tipos: [CUENTAS, TARJETAS],
    productos: {
      persona: [
        { id: 'ACC-4821', type: CUENTAS, nombre: 'Ahorros', mascara: '••4821', saldo: 8210.5, sobregiro: 0,
          movimientos: movs(['2026-11-28', 'Pago de haberes', 3500], ['2026-11-29', 'Supermercado Plaza', -184.3], ['2026-11-30', 'Transferencia a Ana', -250]) },
        { id: 'ACC-1093', type: CUENTAS, nombre: 'Corriente', mascara: '••1093', saldo: 4239.8, sobregiro: 2000,
          movimientos: movs(['2026-11-25', 'Alquiler departamento', -1800], ['2026-11-27', 'Recibo de luz', -142.6]) },
        { id: 'ACC-5530', type: CUENTAS, nombre: 'CTS', mascara: '••5530', saldo: 15002, sobregiro: 0,
          movimientos: movs(['2026-11-15', 'Depósito CTS', 2850]) },
        { id: 'CC-7731', type: TARJETAS, nombre: 'Visa Clásica', mascara: '••7731', linea: 12000, disponible: 9380 }
      ],
      empresa: [
        { id: 'ACC-6610', type: CUENTAS, nombre: 'Corriente empresarial', mascara: '••6610', saldo: 48250, sobregiro: 20000,
          movimientos: movs(['2026-11-26', 'Cobro factura F001-2291', 12400], ['2026-11-28', 'Pago a proveedores', -8930.4]) },
        { id: 'ACC-6622', type: CUENTAS, nombre: 'Recaudadora', mascara: '••6622', saldo: 12940.35, sobregiro: 0,
          movimientos: movs(['2026-11-29', 'Abonos POS', 3120.75]) },
        { id: 'CC-6690', type: TARJETAS, nombre: 'Visa Empresarial', mascara: '••6690', linea: 30000, disponible: 21450 }
      ]
    },
    preseleccion: { persona: ['ACC-4821', 'ACC-1093', 'CC-7731'], empresa: ['ACC-6610', 'CC-6690'] },
    subs: { 45678912: '8f3a2c1e-5b7d-4e9a-b1c3-6d2e4f8a0b9c', 40112233: '5c2e8a1d-7f3b-4d6e-9a0c-1b2d3e4f5a6b', 41234567: '1d7e9b40-2c6a-4f1e-9a3b-7c5d8e2f0a61' }
  },
  sol: {
    clave: 'sol', id: 'PE-EPD-000067', nombre: 'Caja Sol', ficticio: 'ficticia', tipo: 'Caja municipal',
    dominio: 'cajasol.pe', color: 'var(--data-4)',
    tipos: [CUENTAS, TARJETAS],
    productos: {
      persona: [
        { id: 'ACC-2210', type: CUENTAS, nombre: 'Ahorro Sol', mascara: '••2210', saldo: 3120.4, sobregiro: 0,
          movimientos: movs(['2026-11-27', 'Depósito en agencia', 600], ['2026-11-30', 'Pago de celular', -59.9]) },
        { id: 'ACC-2245', type: CUENTAS, nombre: 'Depósito a plazo', mascara: '••2245', saldo: 10000, sobregiro: 0,
          movimientos: movs(['2026-11-01', 'Intereses del mes', 41.67]) },
        { id: 'ACC-2290', type: CUENTAS, nombre: 'CTS', mascara: '••2290', saldo: 6870.15, sobregiro: 0,
          movimientos: movs(['2026-11-15', 'Depósito CTS', 1420]) },
        { id: 'CC-2207', type: TARJETAS, nombre: 'Mastercard Sol', mascara: '••2207', linea: 6000, disponible: 4120 }
      ],
      empresa: [
        { id: 'ACC-2301', type: CUENTAS, nombre: 'Corriente MYPE', mascara: '••2301', saldo: 18430, sobregiro: 5000,
          movimientos: movs(['2026-11-24', 'Venta al por mayor', 5600], ['2026-11-28', 'Planilla noviembre', -9200]) },
        { id: 'CC-2333', type: TARJETAS, nombre: 'Mastercard Negocios', mascara: '••2333', linea: 10000, disponible: 8800 }
      ]
    },
    preseleccion: { persona: ['ACC-2210', 'ACC-2245', 'CC-2207'], empresa: ['ACC-2301', 'CC-2333'] },
    subs: { 45678912: 'c41e7a02-93d5-4b8f-a6e1-0f2d9c3b7a58', 40112233: '7e90b3c4-1a2f-4d58-8c6e-5b4a3f2e1d0c', 41234567: 'a3b2c1d0-e9f8-4a7b-8c6d-5e4f3a2b1c0d' }
  },
  inti: {
    clave: 'inti', id: 'PE-EPD-000089', nombre: 'Financiera Inti', ficticio: 'ficticia', tipo: 'Financiera',
    dominio: 'financierainti.pe', color: 'var(--data-3)',
    // No emite tarjetas: su AS solo publica el type de cuentas y Finanzia adapta la solicitud.
    tipos: [CUENTAS],
    productos: {
      persona: [
        { id: 'ACC-7781', type: CUENTAS, nombre: 'Ahorro Inti', mascara: '••7781', saldo: 1540, sobregiro: 0,
          movimientos: movs(['2026-11-20', 'Desembolso de microcrédito', 2500], ['2026-11-26', 'Cuota de microcrédito', -412.3]) },
        { id: 'ACC-7790', type: CUENTAS, nombre: 'CTS', mascara: '••7790', saldo: 9320.6, sobregiro: 0,
          movimientos: movs(['2026-11-15', 'Depósito CTS', 1980]) }
      ],
      empresa: [
        { id: 'ACC-7802', type: CUENTAS, nombre: 'Cuenta negocio', mascara: '••7802', saldo: 7215.9, sobregiro: 1500,
          movimientos: movs(['2026-11-25', 'Cobro de clientes', 2310], ['2026-11-29', 'Compra de mercadería', -1875.5]) }
      ]
    },
    preseleccion: { persona: ['ACC-7781'], empresa: ['ACC-7802'] },
    subs: { 45678912: '2b8d4f60-71a3-4c95-be07-d1e3f5a7c9b2', 40112233: '9d1c3e5f-2a4b-4c6d-8e0f-1a2b3c4d5e6f', 41234567: 'f0e1d2c3-b4a5-4968-8776-655443322110' }
  }
};

export const CLAVES_ENTIDAD = Object.keys(ENTIDADES);
export const entidad = (clave) => ENTIDADES[clave] || ENTIDADES.andino;
export const nombreEntidad = (e) => `${e.nombre} (${e.ficticio})`;

// URL de cada entidad (issuer del AS, alias mTLS, API del RS y JWKS).
export const urls = (e) => ({
  issuer: `https://as.${e.dominio}`,
  mtls: `https://mtls.as.${e.dominio}`,
  api: `https://api.${e.dominio}`,
  jwksUri: `https://as.${e.dominio}/jwks.json`
});

export const kidAS = (clave) => `sig-as-${clave}-2026-11`;

const TODOS = Object.values(ENTIDADES).flatMap((e) => [...e.productos.persona, ...e.productos.empresa].map((p) => ({ ...p, entidad: e.clave })));
export const producto = (id) => TODOS.find((p) => p.id === id);
export const productosDe = (clave, perfil = 'persona') => entidad(clave).productos[perfil];
