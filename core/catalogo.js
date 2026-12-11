// Catálogos del Anexo 1 del Perfil FAPI 2.0 Perú (versión 1.0).
export const CUENTAS = 'urn:sfa:pe:accounts:v1';
export const TARJETAS = 'urn:sfa:pe:credit-cards:v1';

export const TYPES = {
  [CUENTAS]: { nombre: 'Cuentas', base: '/accounts/v1', obligatoria: 'ReadAccountList' },
  [TARJETAS]: { nombre: 'Tarjetas de crédito', base: '/credit-card-accounts/v1', obligatoria: 'ReadCreditCardList' }
};

export const ACTIONS = {
  [CUENTAS]: {
    ReadAccountList: 'Listado de Cuentas',
    ReadAccountInformation: 'Datos generales de cuentas',
    ReadAccountBalances: 'Saldos',
    ReadAccountTransactions: 'Movimientos',
    ReadOverdraftLimits: 'Límites de sobregiro',
    ReadOverdraftTransactions: 'Movimientos de sobregiro'
  },
  [TARJETAS]: {
    ReadCreditCardList: 'Listado de tarjetas',
    ReadCreditCardInformation: 'Datos generales de tarjetas',
    ReadCreditCardStatementBalance: 'Saldo del estado de cuenta',
    ReadCreditCardCurrentBalance: 'Saldo actual',
    ReadCreditCardLimits: 'Líneas de crédito aprobadas y disponibles',
    ReadCreditCardTransactions: 'Movimientos'
  }
};

// Anexo 1, numeral 5: catálogo completo de finalidades con su vigencia máxima (10 años = 120 meses).
export const FINALIDADES = {
  'BAN-01': { texto: 'Evaluación de elegibilidad, capacidad de pago o riesgo crediticio', meses: 12 },
  'BAN-02': { texto: 'Administración y seguimiento crediticio', meses: 36 },
  'BAN-03': { texto: 'Gestión de Cobranzas', meses: 12 },
  'BAN-04': { texto: 'Comparación y oferta de productos bancarios', meses: 120 },
  'BAN-05': { texto: 'Apertura de cuenta o vinculación', meses: 6 },
  'BAN-06': { texto: 'Verificación de titularidad de cuenta', meses: 1 },
  'BAN-07': { texto: 'Gestión de finanzas personales', meses: 120 },
  'BAN-08': { texto: 'Gestión financiera empresarial', meses: 120 },
  'BAN-09': { texto: 'Asesoría de inversiones o gestión patrimonial', meses: 120 },
  'BAN-10': { texto: 'Portabilidad Crediticia', meses: 1 },
  'BAN-11': { texto: 'Cierre de cuentas', meses: 1 },
  'TRV-01': { texto: 'Verificación de identidad', meses: 6 },
  'TRV-02': { texto: 'Prevención de fraude', meses: 120 },
  'TRV-03': { texto: 'Uso personal del titular', meses: 12 },
  'TRV-04': { texto: 'Verificación de ingresos', meses: 12 },
  'OTR-99': { texto: 'Otra finalidad', meses: 6 },
  'SEG-01': { texto: 'Cotización y comparación de seguros', meses: 120 },
  'SEG-02': { texto: 'Suscripción en seguros generales', meses: 36 },
  'SEG-03': { texto: 'Suscripción en seguros de personas', meses: 36 },
  'SEG-04': { texto: 'Verificación de póliza para endoso', meses: 6 },
  'SEG-05': { texto: 'Renovación o traslado de póliza', meses: 1 },
  'SEG-06': { texto: 'Agregación de pólizas', meses: 120 },
  'SEG-07': { texto: 'Atención de siniestros', meses: 12 },
  'SEG-08': { texto: 'Asesoría de corredor de seguros', meses: 120 },
  'PRV-01': { texto: 'Proyección de pensión', meses: 6 },
  'PRV-02': { texto: 'Comparación de AFP', meses: 120 },
  'PRV-03': { texto: 'Modalidades de pensión', meses: 12 },
  'PRV-04': { texto: 'Retiros de fondos', meses: 12 },
  'PRV-05': { texto: 'Uso del fondo para vivienda', meses: 1 },
  'PRV-06': { texto: 'Ahorro previsional voluntario', meses: 120 },
  'PRV-07': { texto: 'Consolidación previsional', meses: 120 },
  'PRV-08': { texto: 'Traspaso de AFP', meses: 3 }
};

// Anexo 1, numeral 7: tipos de documento admitidos en sfa_user.documentType.
export const DOCUMENTOS = {
  '01': 'Documento Nacional de Identidad (DNI)',
  '02': 'Carné de extranjería',
  '05': 'Pasaporte',
  '06': 'Registro Único de Contribuyentes (RUC)',
  '07': 'Carné de identidad emitido por el Ministerio de Relaciones Exteriores',
  '08': 'Carné de Permiso Temporal de Permanencia (CPTP)',
  '09': 'Permiso Temporal de Permanencia (PTP)'
};
export const DNI = '01';

// Cap. 11: tipo del Security Event Token de la revocación de un grant. El perfil solo publica como
// ejemplo urn:sfa:pe:events:participant-status-changed; este nombre lo elige el simulador.
export const EVENTO_REVOCACION = 'urn:sfa:pe:events:grant-revoked';

// Endpoints del RS y action que los habilita (Anexo 1, numeral 4).
export const RUTAS = [
  { re: /^\/accounts\/v1\/accounts$/, type: CUENTAS, action: 'ReadAccountList' },
  { re: /^\/accounts\/v1\/accounts\/([^/]+)$/, type: CUENTAS, action: 'ReadAccountInformation', recurso: 1 },
  { re: /^\/accounts\/v1\/accounts\/([^/]+)\/balances$/, type: CUENTAS, action: 'ReadAccountBalances', recurso: 1 },
  { re: /^\/accounts\/v1\/accounts\/([^/]+)\/transactions$/, type: CUENTAS, action: 'ReadAccountTransactions', recurso: 1 },
  { re: /^\/accounts\/v1\/accounts\/([^/]+)\/overdraft-limits$/, type: CUENTAS, action: 'ReadOverdraftLimits', recurso: 1 },
  { re: /^\/accounts\/v1\/accounts\/([^/]+)\/overdraft-transactions$/, type: CUENTAS, action: 'ReadOverdraftTransactions', recurso: 1 },
  { re: /^\/credit-card-accounts\/v1\/accounts$/, type: TARJETAS, action: 'ReadCreditCardList' },
  { re: /^\/credit-card-accounts\/v1\/accounts\/([^/]+)$/, type: TARJETAS, action: 'ReadCreditCardInformation', recurso: 1 },
  { re: /^\/credit-card-accounts\/v1\/accounts\/([^/]+)\/statement-balance$/, type: TARJETAS, action: 'ReadCreditCardStatementBalance', recurso: 1 },
  { re: /^\/credit-card-accounts\/v1\/accounts\/([^/]+)\/current-balance$/, type: TARJETAS, action: 'ReadCreditCardCurrentBalance', recurso: 1 },
  { re: /^\/credit-card-accounts\/v1\/accounts\/([^/]+)\/limits$/, type: TARJETAS, action: 'ReadCreditCardLimits', recurso: 1 },
  { re: /^\/credit-card-accounts\/v1\/accounts\/([^/]+)\/transactions$/, type: TARJETAS, action: 'ReadCreditCardTransactions', recurso: 1 }
];

export const ACR = 'urn:sfa:pe:acr:reforzada';

export const AMR = {
  pwd: 'Contraseña',
  swk: 'Prueba de posesión de una clave protegida por software',
  face: 'Reconocimiento facial',
  mfa: 'Autenticación multifactor'
};

export const etiquetaAction = (type, action) => ACTIONS[type]?.[action] || action;
