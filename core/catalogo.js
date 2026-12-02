// Catálogos del Anexo 1 del Perfil FAPI 2.0 Perú (versión 1.0).
export const CUENTAS = 'urn:sfa:pe:accounts:v1';
export const TARJETAS = 'urn:sfa:pe:credit-cards:v1';

export const TYPES = {
  [CUENTAS]: { nombre: 'Cuentas', base: '/accounts/v1', obligatoria: 'ReadAccountList' },
  [TARJETAS]: { nombre: 'Tarjetas de crédito', base: '/credit-card-accounts/v1', obligatoria: 'ReadCreditCardList' }
};

export const ACTIONS = {
  [CUENTAS]: {
    ReadAccountList: 'Listado de cuentas',
    ReadAccountInformation: 'Datos generales de cuentas',
    ReadAccountBalances: 'Saldos',
    ReadAccountTransactions: 'Movimientos',
    ReadOverdraftLimits: 'Límites de sobregiro',
    ReadOverdraftTransactions: 'Movimientos de sobregiro'
  },
  [TARJETAS]: {
    ReadCreditCardList: 'Listado de tus tarjetas',
    ReadCreditCardInformation: 'Datos generales de tus tarjetas',
    ReadCreditCardStatementBalance: 'Saldo del estado de cuenta',
    ReadCreditCardCurrentBalance: 'Saldo actual',
    ReadCreditCardLimits: 'Líneas de crédito aprobadas y disponibles',
    ReadCreditCardTransactions: 'Movimientos'
  }
};

export const FINALIDADES = {
  'BAN-01': { texto: 'Evaluación de elegibilidad, capacidad de pago o riesgo crediticio', meses: 12 },
  'BAN-02': { texto: 'Administración y seguimiento crediticio', meses: 36 },
  'BAN-04': { texto: 'Comparación y oferta de productos bancarios', meses: 120 },
  'BAN-07': { texto: 'Gestión finanzas personales', meses: 120 },
  'BAN-08': { texto: 'Gestión financiera empresarial', meses: 120 },
  'TRV-03': { texto: 'Uso personal del titular', meses: 12 },
  'TRV-04': { texto: 'Verificación de ingresos', meses: 12 },
  'OTR-99': { texto: 'Otra finalidad', meses: 6 }
};

// Endpoints del RS y action que los habilita (Anexo 1, numeral 4).
export const RUTAS = [
  { re: /^\/accounts\/v1\/accounts$/, type: CUENTAS, action: 'ReadAccountList' },
  { re: /^\/accounts\/v1\/accounts\/([^/]+)$/, type: CUENTAS, action: 'ReadAccountInformation', recurso: 1 },
  { re: /^\/accounts\/v1\/accounts\/([^/]+)\/balances$/, type: CUENTAS, action: 'ReadAccountBalances', recurso: 1 },
  { re: /^\/accounts\/v1\/accounts\/([^/]+)\/transactions$/, type: CUENTAS, action: 'ReadAccountTransactions', recurso: 1 },
  { re: /^\/accounts\/v1\/accounts\/([^/]+)\/overdraft-limits$/, type: CUENTAS, action: 'ReadOverdraftLimits', recurso: 1 },
  { re: /^\/credit-card-accounts\/v1\/accounts$/, type: TARJETAS, action: 'ReadCreditCardList' },
  { re: /^\/credit-card-accounts\/v1\/accounts\/([^/]+)\/limits$/, type: TARJETAS, action: 'ReadCreditCardLimits', recurso: 1 }
];

export const ACR = 'urn:sfa:pe:acr:reforzada';

export const AMR = {
  pwd: 'Contraseña',
  swk: 'Clave protegida por software',
  hwk: 'Clave protegida por hardware',
  face: 'Reconocimiento facial',
  mfa: 'Autenticación multifactor'
};

export const etiquetaAction = (type, action) => ACTIONS[type]?.[action] || action;
