import { icono } from '../assets/mbc-iconos.js';

// ---------- Datos de demostración (todo ficticio) ----------
const ERD = 'Finanzia';
const EPD = 'Banco Andino';
const FINALIDAD = 'Evaluar tu solicitud de préstamo personal con tus saldos, movimientos y líneas de tarjeta de los últimos 12 meses.';

// ---------- Piezas del móvil ----------
function movil({ app = 'erd', titulo = '', sub = '', cuerpo = '', pie = '', url = '', extra = '' }) {
  const marca = app === 'epd' ? `${EPD} <span class="ficticio">(ficticio)</span>` : `${ERD} <span class="ficticio">(ficticia)</span>`;
  const cab = app === 'navegador'
    ? `<div class="app-cab navegador"><div class="url">${icono('candado')}${url}</div></div>`
    : `<div class="app-cab ${app}"><div class="app-marca"><span class="punto"></span>${marca}</div>${titulo ? `<p class="app-titulo">${titulo}</p>` : ''}${sub ? `<p class="app-sub">${sub}</p>` : ''}</div>`;
  return `<div class="movil" role="img" aria-label="Pantalla de móvil: ${titulo || url}">
    <div class="movil-estado ${app}"><span>9:41</span><span>5G</span></div>
    ${cab}
    <div class="app-cuerpo">${cuerpo}</div>
    ${pie ? `<div class="app-pie">${pie}</div>` : ''}
    ${extra}
  </div>`;
}
const fila = (ico, t, s, fin = icono('derecha')) => `<div class="fila"><span class="ico">${icono(ico)}</span><span><span class="t">${t}</span><br><span class="s">${s}</span></span>${fin}</div>`;
const chk = on => `<span class="check ${on ? 'on' : ''}">${on ? icono('check') : ''}</span>`;
const permisos = (items) => `<ul class="permisos">${items.map(i => {
  const [txt, cls = ''] = Array.isArray(i) ? i : [i];
  const ic = cls === 'nuevo' ? 'mas' : cls === 'fuera' ? 'x' : 'check';
  return `<li class="${cls}">${icono(ic)}${txt}</li>`;
}).join('')}</ul>`;
const btn = (txt, tipo = 'primary', ico = '') => `<button class="btn btn-${tipo}" type="button" tabindex="-1">${ico ? icono(ico) : ''}${txt}</button>`;

// ---------- Piezas técnicas ----------
const json = (obj) => JSON.stringify(obj, null, 2)
  .replace(/&/g, '&amp;').replace(/</g, '&lt;')
  .replace(/"([^"]+)":/g, '<span class="k">"$1"</span>:')
  .replace(/: "([^"]*)"/g, ': <span class="s">"$1"</span>')
  .replace(/: (\d+)/g, ': <span class="n">$1</span>');
const http = (verbo, ruta, cuerpo = '', titulo = 'Petición') => `<div class="tec"><h4>${titulo}</h4><pre><span class="verbo">${verbo}</span>${ruta}${cuerpo ? '\n' + cuerpo : ''}</pre></div>`;
const resp = (codigo, cuerpo = '', err = false, titulo = 'Respuesta') => `<div class="tec"><h4>${titulo}</h4><pre><span class="estado ${err ? 'err' : ''}">${codigo}</span>${cuerpo ? '\n' + cuerpo : ''}</pre></div>`;
const checks = (titulo, items) => `<div class="tec"><h4>${titulo}</h4><ul class="validaciones">${items.map(i => {
  const [txt, ref = '', ok = true] = Array.isArray(i) ? i : [i];
  return `<li class="${ok ? '' : 'no'}">${icono(ok ? 'check' : 'x')}<span>${txt}${ref ? ` <span class="norma">${ref}</span>` : ''}</span></li>`;
}).join('')}</ul></div>`;

const AD_SOLICITUD = [
  { type: 'urn:sfa:pe:accounts:v1', purpose: { code: 'BAN-01', detail: FINALIDAD }, actions: ['ReadAccountList', 'ReadAccountBalances', 'ReadAccountTransactions'], recurringIndicator: true, frequency: 'FREQ=WEEKLY;INTERVAL=1', validFrom: '2026-10-01T00:00:00Z', validTo: '2027-04-01T00:00:00Z' },
  { type: 'urn:sfa:pe:credit-cards:v1', purpose: { code: 'BAN-01', detail: FINALIDAD }, actions: ['ReadCreditCardList', 'ReadCreditCardLimits'], recurringIndicator: true, frequency: 'FREQ=WEEKLY;INTERVAL=1', validTo: '2027-04-01T00:00:00Z' }
];

// ---------- Marco general: armazón y vistas técnicas ----------
const ARMAZONES = [
  { id: 'A', nombre: 'Doble vista', idea: 'Móvil fijo a la izquierda y panel técnico a la derecha con pestañas (Secuencia · HTTP · JWT · Normativa). Controles de paso abajo. Pensado para formación y demos técnicas.',
    maqueta: `<div class="maqueta" style="grid-template-columns:1fr 2fr;grid-template-rows:14px 1fr 16px"><div class="mq-barra" style="grid-column:1/-1">Flujo · Paso 3 de 6</div><div class="mq-movil">Móvil</div><div class="mq-tec">Panel técnico (pestañas)</div><div class="mq-ctrl" style="grid-column:1/-1">Anterior · Reproducir · Siguiente · Escenario</div></div>` },
  { id: 'B', nombre: 'Diagrama vivo', idea: 'Arriba, un diagrama de secuencia con los cinco actores (Usuario, ERD, AS, RS, Directorio) que resalta el mensaje en curso. Abajo, el móvil y el inspector del mensaje. Muestra el «dónde estamos» del protocolo de un vistazo.',
    maqueta: `<div class="maqueta" style="grid-template-columns:1fr 2fr;grid-template-rows:14px 1fr 1.3fr"><div class="mq-barra" style="grid-column:1/-1">Flujo · Paso 3 de 6</div><div class="mq-seq" style="grid-column:1/-1">Secuencia animada: Usuario · ERD · AS · RS · Directorio</div><div class="mq-movil">Móvil</div><div class="mq-tec">Inspector del mensaje</div></div>` },
  { id: 'C', nombre: 'Modo presentación', idea: 'El móvil ocupa el centro, a tamaño grande, para presentar a negocio. Un conmutador «Ver por dentro» despliega el panel técnico desde abajo sin cambiar de página.',
    maqueta: `<div class="maqueta" style="grid-template-columns:1fr 1.2fr 1fr;grid-template-rows:14px 1fr 30%"><div class="mq-barra" style="grid-column:1/-1">Flujo · conmutador «Ver por dentro»</div><div class="mq-ctrl">Pasos</div><div class="mq-movil">Móvil grande</div><div class="mq-ctrl">Notas</div><div class="mq-tec" style="grid-column:1/-1">Panel técnico plegable</div></div>` }
];

const SECUENCIA_PAR = `<div class="secuencia"><div class="carriles">
  ${['Usuario', 'ERD · Cliente', 'EPD · AS', 'EPD · RS', 'Directorio'].map(c => `<div class="carril">${c}</div>`).join('')}
  <div class="mensaje der" style="grid-column:2/4">POST /par · mTLS</div>
  <div class="mensaje izq activo" style="grid-column:2/4">201 request_uri (90 s)</div>
  <div class="mensaje der" style="grid-column:1/3">redirección</div>
  <div class="mensaje der" style="grid-column:1/4">GET /authorize</div>
  <div class="mensaje izq" style="grid-column:1/4">SCA + consentimiento</div>
  <div class="mensaje izq" style="grid-column:2/4">JARM (code + iss)</div>
</div></div>`;

const VISTAS_TEC = [
  { id: 'T1', nombre: 'Secuencia', idea: 'Diagrama de carriles con el mensaje activo resaltado. Responde a «¿quién habla con quién y en qué orden?».', demo: SECUENCIA_PAR },
  { id: 'T2', nombre: 'Inspector HTTP', idea: 'Petición y respuesta reales del paso, con cabeceras FAPI (x-fapi-interaction-id, Signature, Content-Digest) y código de estado.',
    demo: http('POST', 'https://as.banco-andino.pe/par', `<span class="k">x-fapi-interaction-id</span>: 3f8a2c1e-…\n<span class="k">Content-Digest</span>: sha-256=:X48E9q…:\n<span class="k">Signature</span>: sig1=:MEUCIQ…:\n\nclient_id=eb58759b-…&request=eyJhbGciOiJQUzI1NiIs…`) },
  { id: 'T3', nombre: 'JWT decodificado', idea: 'Cabecera y contenido del request object, JARM o ID Token, con cada campo explicado al pasar el ratón y las validaciones a la vista.',
    demo: `<div class="tec"><h4>Request object · cabecera</h4><pre>${json({ alg: 'PS256', kid: 'sig-erd-2026-09', typ: 'oauth-authz-req+jwt' })}</pre><h4>Contenido (extracto)</h4><pre>${json({ response_mode: 'jwt', code_challenge_method: 'S256', grant_management_action: 'create', sfa_user: { documentType: 'DNI', documentNumber: '45678912' } })}</pre></div>` },
  { id: 'T4', nombre: 'Lista de comprobación', idea: 'Qué valida cada actor en este paso, con la referencia al capítulo del perfil. En los escenarios de error, la comprobación que falla se marca en rojo.',
    demo: checks('El AS valida antes de emitir request_uri', [['Certificado mTLS vigente y habilitado en el Directorio', 'Cap. 6.3'], ['Firma PS256/ES256 del request object', 'Cap. 4.2'], ['authorization_details dentro del rol ERD', 'Cap. 5.3'], ['redirect_uri idéntico al registrado en DCR', 'Cap. 5.3'], ['Sin acr_values ni claims', 'Anexo 4 · 4.2'], ['validTo ≤ 12 meses (BAN-01)', 'Anexo 1 · 5']]) },
  { id: 'T5', nombre: 'Estado y relojes', idea: 'Máquina de estados del grant y temporizadores vivos: request_uri 90 s, código 60 s, solicitud 20 min, access token 600 s, firmas conjuntas 24 h.',
    demo: `<div class="card" style="display:grid;gap:var(--e-3)"><div class="dos-col"><span class="tag warn">request_uri · 62 s</span><span class="tag">código · sin emitir</span><span class="tag">solicitud · 18:40 min</span><span class="tag">access token · —</span></div><div class="progreso"><span style="width:69%"></span></div><p class="dim">Fase de solicitud (sin grant_id) → <strong>Authorised</strong> → Revoked / Expired</p></div>` }
];

// ---------- Flujos, pasos y opciones ----------
const FLUJOS = [
  {
    id: 'f1', nombre: 'Alta del consentimiento', sub: 'PAR + RAR + SCA + JARM + PKCE · grant_management_action = create', refs: ['Cap. 4.1', 'Cap. 5', 'Cap. 6', 'Cap. 7', 'Cap. 8.4'],
    pasos: [
      {
        titulo: 'Inicio en la app de la ERD', quien: 'Usuario · ERD · Directorio',
        func: `La usuaria quiere un préstamo en ${ERD} y conecta su banco para que evalúen su solicitud.`,
        opciones: [
          { nombre: 'Elegir banco', idea: 'Lista de entidades habilitadas en el Directorio con buscador. Directo y familiar.',
            movil: movil({ titulo: 'Conecta tu banco', sub: 'Para evaluar tu préstamo', cuerpo: `<div class="campo-m"><div class="valor dim">${icono('buscar').replace('<svg', '<svg style="width:14px;height:14px;vertical-align:-2px"')} Busca tu banco</div></div><div class="lista-m">${fila('banco', `${EPD} (ficticio)`, 'Habilitado en el Directorio')}${fila('banco', 'Caja Sol (ficticia)', 'Habilitada en el Directorio')}${fila('banco', 'Financiera Inti (ficticia)', 'Habilitada en el Directorio')}</div><div class="aviso">${icono('escudo')}<p>Solo verás entidades habilitadas por la SBS.</p></div>` }) },
          { nombre: 'Finalidad primero', idea: 'Explica para qué se usarán los datos antes de elegir banco. Refuerza la obligación de informar la finalidad (7.2).',
            movil: movil({ titulo: 'Evaluamos tu préstamo con tus datos bancarios', cuerpo: `<div class="bloque-m"><h4>Para qué</h4><p class="literal">${FINALIDAD}</p></div><div class="bloque-m"><h4>Qué necesitamos</h4>${permisos(['Listado de cuentas', 'Saldos', 'Movimientos', 'Líneas de crédito de tus tarjetas'])}</div><div class="bloque-m"><h4>Elige tu banco</h4><div style="display:flex;gap:6px;flex-wrap:wrap"><span class="chip">${EPD}</span><span class="chip neutral">Caja Sol</span><span class="chip neutral">Financiera Inti</span></div></div>`, pie: btn('Continuar') }) }
        ],
        tec: [http('GET', 'https://directorio.sfa.gob.pe/participantes/PE-EPD-000045', '', 'Consulta al Directorio'), checks('La ERD valida', [['Participante habilitado con rol EPD', 'Cap. 2.3.1'], ['issuer de la metadata = issuer registrado', 'Cap. 2.4'], ['Usa mtls_endpoint_aliases si existen', 'RFC 8705 §5']])]
      },
      {
        titulo: 'Resumen antes de ir al banco', quien: 'ERD → AS (PAR)',
        func: `${ERD} resume qué pedirá y, en segundo plano, envía la solicitud PAR al banco. El reloj de 90 s del request_uri empieza aquí.`,
        opciones: [
          { nombre: 'Tarjeta resumen', idea: 'Una sola tarjeta con qué, para qué y hasta cuándo. Botón principal con el nombre del banco.',
            movil: movil({ titulo: `Vas a continuar en ${EPD}`, cuerpo: `<div class="bloque-m"><h4>Qué datos</h4>${permisos(['Cuentas: listado, saldos y movimientos', 'Tarjetas: listado y líneas de crédito'])}</div><div class="bloque-m"><h4>Para qué</h4><p class="literal">${FINALIDAD}</p></div><div class="bloque-m"><h4>Hasta cuándo</h4><p>Del 1 oct. 2026 al 1 abr. 2027 · cada semana</p></div><div class="bloque-m"><h4>Quién debe entrar</h4><p>DNI ••••8912</p></div>`, pie: btn(`Continuar en ${EPD}`, 'primary', 'flecha') }) },
          { nombre: 'Tres pasos', idea: 'Explica el viaje completo (tú eliges, el banco confirma, vuelves). Reduce el abandono en la redirección.',
            movil: movil({ titulo: 'Así funciona', cuerpo: `<ol class="pasos-m"><li class="hecho"><span class="n">${icono('check')}</span><span><strong>Eliges qué compartir</strong><br><span class="s">Cuentas y tarjetas, 6 meses</span></span></li><li><span class="n">2</span><span><strong>${EPD} confirma que eres tú</strong><br><span class="s">Con tu clave y tu rostro. Allí eliges las cuentas.</span></span></li><li><span class="n">3</span><span><strong>Vuelves a ${ERD}</strong><br><span class="s">Con tu evaluación lista</span></span></li></ol><details class="metodo"><summary>Ver qué datos pedimos</summary><div class="metodo-cuerpo">${permisos(['Listado de cuentas', 'Saldos', 'Movimientos', 'Líneas de crédito'])}</div></details>`, pie: btn(`Ir a ${EPD}`, 'primary', 'flecha') }) }
        ],
        tec: [http('POST', 'https://as.banco-andino.pe/par  · mTLS (tls_client_auth)', `client_id=eb58759b-…&request=eyJhbGciOiJQUzI1NiIs…\n\n<span class="k">authorization_details[0]</span> = ${json({ type: AD_SOLICITUD[0].type, purpose: { code: 'BAN-01', detail: '…' }, actions: AD_SOLICITUD[0].actions, recurringIndicator: true, frequency: AD_SOLICITUD[0].frequency, validTo: AD_SOLICITUD[0].validTo })}`), resp('201 Created', json({ request_uri: 'urn:ietf:params:oauth:request_uri:3813e966-…', expires_in: 90 }))]
      },
      {
        titulo: 'Redirección al banco', quien: 'Usuario · navegador → AS',
        func: 'El navegador solo lleva client_id y request_uri; nunca los permisos ni el DNI.',
        opciones: [
          { nombre: 'Pantalla puente', idea: 'Transición con los dos logos. Mensaje de confianza y, en pequeño, que solo viaja una referencia.',
            movil: movil({ titulo: 'Conectando', cuerpo: `<div class="centro"><div class="puente"><div class="logo erd">F</div><div class="puntos"><i></i><i></i><i></i></div><div class="logo epd">BA</div></div><p class="grande" style="font-size:var(--t-5)">Te llevamos a ${EPD}</p><p class="dim">Tus datos no salen de ${ERD}: solo enviamos una referencia de un solo uso.</p></div>` }) },
          { nombre: 'Navegador visible', idea: 'Se ve la barra del navegador con la URL real del banco (dominio y candado). Didáctico para mostrar qué viaja por el canal frontal.',
            movil: movil({ app: 'navegador', url: 'as.banco-andino.pe/authorize?client_id=eb58…&request_uri=urn:…3813e966', cuerpo: `<div class="centro"><div class="circulo">${icono('banco')}</div><p class="grande" style="font-size:var(--t-5)">${EPD}</p><p class="dim">Cargando acceso seguro…</p></div><div class="aviso">${icono('info')}<p>En la URL solo van <strong>client_id</strong> y <strong>request_uri</strong>.</p></div>` }) }
        ],
        tec: [http('GET', 'https://as.banco-andino.pe/authorize?client_id=eb58759b-…&request_uri=urn:ietf:params:oauth:request_uri:3813e966-…'), checks('El AS valida', [['request_uri no caducado (≤ 90 s)', 'Cap. 5.3'], ['request_uri de un solo uso: queda consumido', 'Cap. 5.3'], ['request_uri pertenece al mismo client_id', 'Cap. 5.3']])]
      },
      {
        titulo: 'Autenticación reforzada en el banco', quien: 'Usuario ↔ AS (SCA)',
        func: `${EPD} comprueba que quien entra es la persona del DNI que envió ${ERD} (sfa_user).`,
        opciones: [
          { nombre: 'DNI, clave y rostro', idea: 'Formulario clásico de banca web seguido de biometría facial. Muestra explícitamente los factores (amr).',
            movil: movil({ app: 'epd', titulo: 'Confirma que eres tú', cuerpo: `<div class="campo-m"><label>Documento</label><div class="valor">DNI · 45678912</div></div><div class="campo-m"><label>Clave de internet</label><div class="valor">••••••</div></div><div class="aviso">${icono('cara')}<p>Después te pediremos tu rostro.</p></div>`, pie: btn('Verificar con mi rostro', 'primary', 'cara') }) },
          { nombre: 'Aprobación en la app del banco', idea: 'Notificación a la app de banca móvil ya enrolada (posesión + biometría). Menos fricción, más realista en móvil.',
            movil: movil({ app: 'epd', titulo: 'Aprueba en tu app', cuerpo: `<div class="centro"><div class="circulo">${icono('movil')}</div><p><strong>Te hemos enviado una notificación</strong></p><p class="dim">Abre la app de ${EPD} en este teléfono y confirma con tu rostro.</p><div class="progreso" style="width:100%"><span style="width:45%"></span></div><p class="dim">Esperando confirmación…</p></div>`, pie: btn('Usar mi clave', 'ghost') }) }
        ],
        tec: [checks('El AS valida', [['Usuario autenticado = DNI de sfa_user', 'Cap. 5.2'], ['Si no coincide: access_denied, sin mostrar consentimiento', 'Anexo 4 · 4.3'], ['Plazo total ≤ 20 min desde request_uri', 'Cap. 8.2']]), `<div class="tec"><h4>Se reflejará en el ID Token</h4><pre>${json({ acr: 'urn:sfa:pe:acr:reforzada', amr: ['face', 'hwk', 'mfa'] })}</pre></div>`]
      },
      {
        titulo: 'Consentimiento en el banco', quien: 'Usuario ↔ AS',
        func: 'El banco muestra permisos, recursos, vigencia y la finalidad literal; la usuaria elige qué cuentas comparte.',
        opciones: [
          { nombre: 'Todo en una pantalla', idea: 'Secciones por tipo de dato con selección de productos. Rápido, pero denso.',
            movil: movil({ app: 'epd', titulo: `${ERD} (ficticia) solicita acceso`, cuerpo: `<div class="bloque-m"><h4>Finalidad</h4><p class="literal">${FINALIDAD}</p></div><div class="bloque-m"><h4>Cuentas · saldos y movimientos</h4><div class="lista-m">${fila('cuenta', 'Ahorros ••4821', 'S/ 8.210,50', chk(true))}${fila('cuenta', 'Corriente ••1093', 'S/ 4.239,80', chk(true))}${fila('cuenta', 'CTS ••5530', 'S/ 15.002,00', chk(false))}</div></div><div class="bloque-m"><h4>Tarjetas · líneas de crédito</h4><div class="lista-m">${fila('tarjeta', 'Visa ••7731', 'Línea S/ 12.000', chk(true))}</div></div><div class="bloque-m"><h4>Vigencia</h4><p>1 oct. 2026 – 1 abr. 2027 · semanal</p></div>`, pie: `${btn('Autorizar')}${btn('Rechazar', 'ghost')}` }) },
          { nombre: 'Paso a paso', idea: 'Asistente de 4 pasos (finalidad, cuentas, permisos, confirmar). Más claro para perfiles no técnicos.',
            movil: movil({ app: 'epd', titulo: 'Elige las cuentas', sub: 'Paso 2 de 4', cuerpo: `<div class="progreso"><span style="width:50%"></span></div><p class="dim">${ERD} podrá ver saldos y movimientos solo de las que marques.</p><div class="lista-m">${fila('cuenta', 'Ahorros ••4821', 'Soles', chk(true))}${fila('cuenta', 'Corriente ••1093', 'Soles', chk(true))}${fila('cuenta', 'CTS ••5530', 'Soles', chk(false))}</div>`, pie: `${btn('Siguiente')}${btn('Cancelar', 'ghost')}` }) }
        ],
        tec: [checks('El AS', [['Muestra purpose.detail de forma literal', 'Cap. 7.2'], ['Muestra etiquetas, no identificadores técnicos', 'Anexo 1 · 4'], ['Asocia las cuentas elegidas como identifier', 'Cap. 7.1'], ['Crea grant_id solo al aprobar', 'Cap. 8.3']]), resp('303 See Other', `Location: https://app.finanzia.pe/callback?response=eyJhbGciOiJQUzI1NiIs…\n\n<span class="k">JARM decodificado</span>\n${json({ iss: 'https://as.banco-andino.pe', aud: 'eb58759b-…', exp: 1790780580, code: 'SplxlOBeZQQYbYS6WxSbIA', state: 'af0ifjsldkj' })}`, false, 'Respuesta de autorización (JARM)')]
      },
      {
        titulo: `Vuelta a ${ERD} y primer uso`, quien: 'ERD → AS (token) → RS (APIs)',
        func: `${ERD} valida la respuesta, canjea el código con PKCE y consulta las APIs con un token ligado a su certificado.`,
        opciones: [
          { nombre: 'Confirmación', idea: 'Pantalla de éxito con el resumen del consentimiento y su vigencia. Cierra el ciclo de forma explícita.',
            movil: movil({ titulo: 'Banco conectado', cuerpo: `<div class="centro"><div class="circulo ok">${icono('check')}</div><p class="grande" style="font-size:var(--t-5)">${EPD} conectado</p><p class="dim">Puedes dejar de compartir cuando quieras desde «Mis bancos».</p></div><div class="bloque-m"><h4>Compartes</h4>${permisos(['2 cuentas · saldos y movimientos', '1 tarjeta · líneas de crédito'])}<p class="dim">Hasta el 1 abr. 2027 · se actualiza cada semana</p></div>`, pie: btn('Ver mi evaluación') }) },
          { nombre: 'Datos en uso', idea: 'Salta directamente al resultado con los datos ya cargados y su origen visible. Demuestra el valor del consentimiento.',
            movil: movil({ titulo: 'Tu evaluación', sub: `Datos de ${EPD} · hace 1 min`, cuerpo: `<div class="bloque-m"><h4>Saldo en cuentas</h4><p class="grande">S/ 12.450,30</p><p class="dim">2 cuentas compartidas</p></div><div class="bloque-m"><h4>Línea de tarjeta disponible</h4><p class="grande">S/ 9.380,00</p></div><div class="aviso ok">${icono('check')}<div><p class="aviso-titulo">Preaprobado hasta S/ 15.000</p><p>Con los datos compartidos.</p></div></div>`, pie: btn('Ver la oferta') }) }
        ],
        tec: [checks('La ERD valida el JARM', [['Firma con el JWKS del AS (jwks_uri del Directorio)', 'Cap. 4.2'], ['iss = issuer del AS (anti mix-up)', 'RFC 9207'], ['aud = client_id y exp vigente', 'Cap. 4.2']]), http('POST', 'https://as.banco-andino.pe/token · mTLS', 'grant_type=authorization_code&code=SplxlOB…&code_verifier=dBjftJeZ4CVP…'), resp('200 OK', json({ token_type: 'Bearer', expires_in: 600, grant_id: 'grt_7c3e9a1f-…', cnf: { 'x5t#S256': 'bwcK0esc3ACC3DB2Y5_lESsXE8o9ltc05O89jdN-dg2' } }))]
      }
    ]
  },
  {
    id: 'f2', nombre: 'Consulta del consentimiento', sub: 'Grant Management · query · GET /grants/{grant_id}', refs: ['Cap. 8.3', 'Cap. 8.5'],
    pasos: [
      {
        titulo: 'Mis bancos conectados', quien: 'ERD → AS (sin el usuario)',
        func: `${ERD} consulta el estado del grant sin pedir autenticación al usuario. Nunca recibe datos de las cuentas, solo estado, alcance y vigencia.`,
        opciones: [
          { nombre: 'Lista con estado', idea: 'Una fila por consentimiento con su estado (Autorizado, Revocado, Expirado).',
            movil: movil({ titulo: 'Mis bancos', cuerpo: `<div class="lista-m">${fila('banco', EPD, '<span class="tag ok">Autorizado</span> · hasta 1 abr. 2027')}${fila('banco', 'Caja Sol', '<span class="tag bad">Revocado</span> · 12 ago. 2026')}${fila('banco', 'Financiera Inti', '<span class="tag">Expirado</span> · 30 jun. 2026')}</div>`, pie: btn('Conectar otro banco', 'secondary', 'mas') }) },
          { nombre: 'Ficha con vigencia', idea: 'Detalle de un consentimiento con barra de vigencia y acciones (ampliar, cambiar, dejar de compartir).',
            movil: movil({ titulo: EPD, sub: 'Autorizado', cuerpo: `<div class="bloque-m barra-vigencia"><h4>Vigencia</h4><div class="progreso"><span style="width:35%"></span></div><div class="linea"><span>1 oct. 2026</span><span>Quedan 4 meses</span><span>1 abr. 2027</span></div></div><div class="bloque-m"><h4>Compartes</h4>${permisos(['Ahorros ••4821 · saldos y movimientos', 'Corriente ••1093 · saldos y movimientos', 'Visa ••7731 · líneas de crédito'])}</div>`, pie: `${btn('Compartir más datos', 'secondary', 'mas')}${btn('Dejar de compartir', 'ghost', 'papelera')}` }) }
        ],
        tec: [http('GET', 'https://as.banco-andino.pe/grants/grt_7c3e9a1f-… · mTLS', 'Authorization: Bearer … (scope grant_management_query)'), resp('200 OK', json({ status: 'authorised', authorization_details: '[…]', validTo: '2027-04-01T00:00:00Z' }))]
      }
    ]
  },
  {
    id: 'f3', nombre: 'Ampliar el consentimiento', sub: 'grant_management_action = merge · mismo grant_id', refs: ['Cap. 8.5', 'Cap. 8.9'],
    pasos: [
      {
        titulo: `Propuesta de ampliación en ${ERD}`, quien: 'Usuario · ERD → AS (PAR merge)',
        func: `${ERD} pide añadir «Límites de sobregiro». Lo ya autorizado no cambia y la finalidad tampoco.`,
        opciones: [
          { nombre: 'Diferencias', idea: 'Lista de permisos actuales en neutro y el nuevo resaltado. Deja claro qué cambia.',
            movil: movil({ titulo: 'Añadir un dato más', cuerpo: `<div class="bloque-m"><h4>Ya compartes</h4>${permisos(['Listado de cuentas', 'Saldos', 'Movimientos'])}</div><div class="bloque-m"><h4>Nuevo</h4>${permisos([['Límites de sobregiro', 'nuevo']])}</div><div class="aviso">${icono('info')}<p>${EPD} te pedirá confirmar de nuevo.</p></div>`, pie: btn(`Confirmar en ${EPD}`, 'primary', 'flecha') }) },
          { nombre: 'Beneficio primero', idea: 'Parte del beneficio para la usuaria («mejor oferta») y después muestra el permiso adicional.',
            movil: movil({ titulo: 'Mejora tu oferta', cuerpo: `<div class="aviso ok">${icono('check')}<div><p class="aviso-titulo">Hasta S/ 3.000 más</p><p>Si compartes los límites de sobregiro.</p></div></div><div class="bloque-m"><h4>Se añadiría</h4>${permisos([['Límites de sobregiro de tus cuentas', 'nuevo']])}<p class="dim">Misma finalidad y misma vigencia.</p></div>`, pie: `${btn('Añadir y confirmar')}${btn('Ahora no', 'ghost')}` }) }
        ],
        tec: [`<div class="tec"><h4>Request object (extracto)</h4><pre>${json({ grant_management_action: 'merge', grant_id: 'grt_7c3e9a1f-…', scope: 'openid offline_access grant_management_query' })}</pre></div>`, checks('Reglas', [['Requiere nueva autenticación del usuario', 'Cap. 8.5'], ['No puede cambiar purpose ni titular ni cliente', 'Cap. 8.5'], ['Invalida la familia de refresh tokens anterior', 'Cap. 8.5'], ['Solo lo inicia el Cliente OAuth', 'Cap. 8.5']])]
      },
      {
        titulo: 'Confirmación en el banco', quien: 'Usuario ↔ AS',
        func: 'Tras la SCA, el banco presenta solo lo que se añade, con lo ya autorizado plegado.',
        opciones: [
          { nombre: 'Nuevo resaltado', idea: 'Lo nuevo arriba y destacado; lo existente plegado en «Ya autorizado».',
            movil: movil({ app: 'epd', titulo: `${ERD} quiere ampliar su acceso`, cuerpo: `<div class="bloque-m"><h4>Se añade</h4>${permisos([['Límites de sobregiro · Ahorros ••4821, Corriente ••1093', 'nuevo']])}</div><details class="metodo"><summary>Ya autorizado (sin cambios)</summary><div class="metodo-cuerpo">${permisos(['Listado, saldos y movimientos', 'Líneas de crédito de Visa ••7731'])}</div></details>`, pie: `${btn('Autorizar ampliación')}${btn('Rechazar', 'ghost')}` }) },
          { nombre: 'Antes y después', idea: 'Dos columnas compactas con el alcance actual y el resultante.',
            movil: movil({ app: 'epd', titulo: 'Revisa el cambio', cuerpo: `<div class="dos-col"><div class="bloque-m"><h4>Antes</h4>${permisos(['Listado', 'Saldos', 'Movimientos'])}</div><div class="bloque-m"><h4>Después</h4>${permisos(['Listado', 'Saldos', 'Movimientos', ['Sobregiro', 'nuevo']])}</div></div><p class="dim">Vigencia sin cambios: hasta 1 abr. 2027.</p>`, pie: `${btn('Autorizar')}${btn('Rechazar', 'ghost')}` }) }
        ],
        tec: [resp('200 OK', json({ grant_id: 'grt_7c3e9a1f-… (mismo)', refresh_token: 'nuevo · el anterior queda invalidado', expires_in: 600 }), false, 'Nuevo canje en /token')]
      }
    ]
  },
  {
    id: 'f4', nombre: 'Reemplazar el consentimiento', sub: 'grant_management_action = replace', refs: ['Cap. 8.5'],
    pasos: [
      {
        titulo: 'Revisión del nuevo alcance', quien: 'Usuario · ERD → AS (PAR replace) · SCA',
        func: 'Sustituye todo el alcance (por ejemplo, dejar solo cuentas y quitar tarjetas). Requiere autenticación.',
        opciones: [
          { nombre: 'Lo que entra y lo que sale', idea: 'Lista única con permisos que se mantienen, se añaden o se retiran.',
            movil: movil({ app: 'epd', titulo: 'Nuevo acceso para ' + ERD, cuerpo: `<div class="bloque-m"><h4>Quedará así</h4>${permisos(['Cuentas: listado y saldos', ['Cuentas: movimientos', 'fuera'], ['Tarjetas: líneas de crédito', 'fuera']])}</div><div class="aviso warn">${icono('alerta')}<p>Este acceso <strong>sustituye</strong> al actual.</p></div>`, pie: `${btn('Autorizar el cambio')}${btn('Mantener el actual', 'ghost')}` }) },
          { nombre: 'Solo el resultado', idea: 'Muestra únicamente el alcance final, como un consentimiento nuevo, con un aviso de sustitución.',
            movil: movil({ app: 'epd', titulo: `${ERD} actualiza su acceso`, cuerpo: `<div class="aviso">${icono('cambio')}<p>Reemplaza el acceso del 1 oct. 2026.</p></div><div class="bloque-m"><h4>Cuentas</h4>${permisos(['Listado de cuentas', 'Saldos'])}</div><div class="bloque-m"><h4>Vigencia</h4><p>Hasta 1 abr. 2027</p></div>`, pie: `${btn('Autorizar')}${btn('Rechazar', 'ghost')}` }) }
        ],
        tec: [`<div class="tec"><h4>Request object (extracto)</h4><pre>${json({ grant_management_action: 'replace', grant_id: 'grt_7c3e9a1f-…', authorization_details: '[ alcance completo nuevo ]' })}</pre></div>`, checks('Reglas', [['Mismo titular y mismo cliente', 'Cap. 8.5'], ['Puede reducir el alcance', 'Cap. 8.5'], ['No se puede iniciar desde la EPD', 'Cap. 8.5']])]
      }
    ]
  },
  {
    id: 'f5', nombre: `Revocar desde ${ERD}`, sub: 'PAR con grant_management_revoke · DELETE /grants/{id} · evento', refs: ['Cap. 8.7', 'Cap. 11'],
    pasos: [
      {
        titulo: 'Solicitud de revocación', quien: 'Usuario · ERD',
        func: 'La usuaria decide dejar de compartir. Es irreversible: confirmación con el foco en «Cancelar».',
        opciones: [
          { nombre: 'Hoja de confirmación', idea: 'Desde la ficha, una hoja inferior con las consecuencias y botón de peligro.',
            movil: movil({ titulo: EPD, sub: 'Autorizado', cuerpo: `<div class="bloque-m"><h4>Compartes</h4>${permisos(['2 cuentas', '1 tarjeta'])}</div>`, extra: `<div class="velo"></div><div class="hoja"><p><strong>¿Dejar de compartir con ${ERD}?</strong></p><p class="dim">No se puede deshacer. Tendrás que confirmarlo en ${EPD}.</p>${btn('Cancelar', 'secondary')}${btn('Dejar de compartir', 'peligro')}</div>` }) },
          { nombre: 'Consecuencias primero', idea: 'Pantalla completa que explica qué deja de funcionar antes de pedir la confirmación.',
            movil: movil({ titulo: 'Dejar de compartir', cuerpo: `<div class="bloque-m"><h4>Qué pasará</h4>${permisos([['Dejamos de ver tus cuentas y tarjetas', 'fuera'], ['Tu evaluación no se actualizará', 'fuera']])}</div><div class="aviso warn">${icono('alerta')}<p>Es definitivo. Para volver a compartir, conecta de nuevo tu banco.</p></div>`, pie: `${btn('Cancelar', 'secondary')}${btn(`Confirmar en ${EPD}`, 'peligro')}` }) }
        ],
        tec: [`<div class="tec"><h4>Request object (sin authorization_details ni offline_access)</h4><pre>${json({ scope: 'openid grant_management_revoke', grant_id: 'grt_7c3e9a1f-…', sfa_user: { documentType: 'DNI', documentNumber: '45678912' } })}</pre></div>`, checks('El AS rechaza con invalid_scope si…', [['Se combinan offline_access y grant_management_revoke', 'Cap. 8.7']])]
      },
      {
        titulo: 'Resultado y propagación', quien: 'ERD → AS (DELETE) → participantes (evento)',
        func: 'Tras la SCA, la ERD revoca con un token de un solo grant. El banco invalida los tokens y notifica en ≤ 5 min.',
        opciones: [
          { nombre: 'Estado final', idea: 'Confirmación sobria con el nuevo estado y la hora exacta.',
            movil: movil({ titulo: 'Mis bancos', cuerpo: `<div class="centro"><div class="circulo">${icono('check')}</div><p class="grande" style="font-size:var(--t-5)">Has dejado de compartir</p><p class="dim">${EPD} · 1 dic. 2026, 18:12</p></div><div class="lista-m">${fila('banco', EPD, '<span class="tag bad">Revocado</span>')}</div>`, pie: btn('Volver a Mis bancos', 'secondary') }) },
          { nombre: 'Línea de tiempo', idea: 'Muestra cada efecto en orden: revocado en el banco, tokens anulados, aviso a los participantes.',
            movil: movil({ titulo: 'Revocación completada', cuerpo: `<ol class="pasos-m"><li class="hecho"><span class="n">${icono('check')}</span><span><strong>Confirmado en ${EPD}</strong><br><span class="s">18:12:04</span></span></li><li class="hecho"><span class="n">${icono('check')}</span><span><strong>Accesos anulados</strong><br><span class="s">Al instante</span></span></li><li class="hecho"><span class="n">${icono('check')}</span><span><strong>Participantes avisados</strong><br><span class="s">18:12:09 · plazo máx. 5 min</span></span></li></ol>`, pie: btn('Entendido') }) }
        ],
        tec: [http('DELETE', 'https://as.banco-andino.pe/grants/grt_7c3e9a1f-… · mTLS', 'Authorization: Bearer … (grant_management_revoke)'), resp('204 No Content'), `<div class="tec"><h4>Evento (CloudEvents, firmado JWS, mTLS)</h4><pre>${json({ specversion: '1.0', type: 'pe.sfa.grant.revocado', source: 'https://as.banco-andino.pe', time: '2026-12-01T17:12:04Z', data: { grantId: 'grt_7c3e9a1f-…' } })}</pre></div>`]
      }
    ]
  },
  {
    id: 'f6', nombre: `Revocar desde ${EPD}`, sub: 'Canal de la EPD · sin PAR · evento hacia la ERD', refs: ['Cap. 8.7', 'Cap. 11.3'],
    pasos: [
      {
        titulo: 'Accesos concedidos en la banca móvil', quien: 'Usuario · EPD',
        func: 'Desde su banca móvil, la usuaria ve quién accede a sus datos y revoca. Desde aquí solo se consulta y se revoca.',
        opciones: [
          { nombre: 'Por entidad', idea: 'Lista de entidades receptoras con lo que ve cada una.',
            movil: movil({ app: 'epd', titulo: 'Finanzas abiertas', sub: 'Quién accede a tus datos', cuerpo: `<div class="lista-m">${fila('documento', `${ERD} (ficticia)`, 'Evaluación crediticia · hasta 1 abr. 2027')}${fila('documento', 'Ahorra+ (ficticia)', 'Finanzas personales · hasta 2030')}</div>`, pie: btn('Ver accesos anteriores', 'ghost') }) },
          { nombre: 'Por producto', idea: 'Parte de cada cuenta o tarjeta y muestra quién tiene acceso a ella.',
            movil: movil({ app: 'epd', titulo: 'Mis productos', cuerpo: `<div class="bloque-m"><h4>Ahorros ••4821</h4><p>${ERD} · Ahorra+</p></div><div class="bloque-m"><h4>Corriente ••1093</h4><p>${ERD}</p></div><div class="bloque-m"><h4>Visa ••7731</h4><p>${ERD}</p></div>`, pie: btn(`Revocar acceso de ${ERD}`, 'peligro') }) }
        ],
        tec: [checks('Reglas', [['La EPD revoca directamente en su AS (usuario ya autenticado)', 'Cap. 8.7'], ['Opera sobre un único grant', 'Cap. 8.9'], ['Evento a la ERD en ≤ 5 min, sin datos sensibles', 'Cap. 11.3']])]
      },
      {
        titulo: `Aviso en ${ERD}`, quien: 'AS → ERD (webhook)',
        func: `${ERD} recibe el evento, confirma recepción y actualiza el estado sin recibir datos personales.`,
        opciones: [
          { nombre: 'Notificación', idea: 'Aviso dentro de la app con acción para volver a conectar.',
            movil: movil({ titulo: 'Avisos', cuerpo: `<div class="aviso warn">${icono('campana')}<div><p class="aviso-titulo">${EPD} ya no comparte tus datos</p><p>Lo decidiste desde tu banco. Hoy, 18:20.</p></div></div>`, pie: btn('Volver a conectar', 'secondary') }) },
          { nombre: 'Estado en la ficha', idea: 'Sin interrupción: la ficha del banco cambia de estado y explica el origen.',
            movil: movil({ titulo: 'Mis bancos', cuerpo: `<div class="lista-m">${fila('banco', EPD, '<span class="tag bad">Revocado desde el banco</span>')}</div><p class="dim">Tu evaluación usa los últimos datos recibidos hasta el 1 dic. 2026.</p>` }) }
        ],
        tec: [http('POST', 'https://notificaciones.finanzia.pe/eventos · mTLS', `Content-Type: application/cloudevents+json\n${json({ id: '5f3d9c2a-…', type: 'pe.sfa.grant.revocado', time: '2026-12-01T17:20:00Z' })}`), resp('202 Accepted', 'acuse de recibo · reintentos con retroceso exponencial si falta')]
      }
    ]
  },
  {
    id: 'f7', nombre: 'Actuación conjunta', sub: 'Cuentas mancomunadas o empresas · regla N-de-M · 24 h', refs: ['Cap. 8.8'],
    pasos: [
      {
        titulo: 'Esperando firmas', quien: 'Firmantes ↔ AS',
        func: 'Sin todas las firmas no hay grant ni tokens. Si vence el plazo o un firmante pierde poderes, la solicitud decae.',
        opciones: [
          { nombre: 'Progreso y reloj', idea: 'Contador de firmas y tiempo restante, con recordatorio a los demás firmantes.',
            movil: movil({ app: 'epd', titulo: 'Falta una firma', cuerpo: `<div class="centro"><p class="grande">1 de 2</p><div class="progreso" style="width:100%"><span style="width:50%"></span></div><p class="dim">${icono('reloj').replace('<svg', '<svg style="width:14px;height:14px;vertical-align:-2px"')} Quedan 23 h 12 min</p></div><div class="aviso">${icono('info')}<p>${ERD} no recibirá datos hasta que firmen todos.</p></div>`, pie: btn('Recordar al otro firmante', 'secondary', 'campana') }) },
          { nombre: 'Tarjeta por firmante', idea: 'Una fila por firmante con su estado y canal. Útil para empresas con varios apoderados.',
            movil: movil({ app: 'epd', titulo: 'Firmas de Comercial Lima SAC (ficticia)', sub: 'Regla 2 de 3', cuerpo: `<div class="lista-m">${fila('usuarios', 'Lucía Ramos', '<span class="tag ok">Firmó · app · 10:02</span>', '')}${fila('usuarios', 'Jorge Paz', '<span class="tag warn">Pendiente</span>', '')}${fila('usuarios', 'Ana Quispe', '<span class="tag warn">Pendiente</span>', '')}</div><p class="dim">Plazo: hasta mañana 10:02.</p>` }) }
        ],
        tec: [checks('Reglas', [['Mientras falten firmas no existe grant ni token', 'Cap. 8.8'], ['Cada firma: identidad, momento, canal, acr y amr', 'Cap. 8.8'], ['El ID Token es del titular que inició (sfa_user)', 'Cap. 8.8'], ['Cualquier firmante facultado puede revocar todo el grant', 'Cap. 8.8']])]
      }
    ]
  },
  {
    id: 'f8', nombre: 'Escenarios de error', sub: 'Inyectables en cualquier flujo para ver la defensa del perfil', refs: ['Cap. 5.2', 'Anexo 4'],
    pasos: [
      {
        titulo: 'Qué ve la persona cuando algo falla', quien: 'Según el escenario',
        func: 'Errores del endpoint de autorización: si el AS no puede confiar en el redirect_uri, muestra su propia página y no redirige.',
        opciones: [
          { nombre: 'Página de error del banco', idea: 'request_uri caducado o reutilizado: el banco no redirige y explica qué hacer.',
            movil: movil({ app: 'epd', titulo: 'Este enlace ya no es válido', cuerpo: `<div class="centro"><div class="circulo bad">${icono('reloj')}</div><p>El enlace de acceso caducó por seguridad.</p><p class="dim">Vuelve a ${ERD} e inténtalo de nuevo. No se ha compartido ningún dato.</p></div>`, pie: btn('Cerrar', 'secondary') }) },
          { nombre: 'Error explicado en la ERD', idea: 'access_denied por persona distinta al DNI esperado: mensaje llano en la ERD, sin revelar datos.',
            movil: movil({ titulo: 'No pudimos conectar tu banco', cuerpo: `<div class="centro"><div class="circulo bad">${icono('alerta')}</div><p>La persona que entró en ${EPD} no coincide con tu DNI ••••8912.</p><p class="dim">Asegúrate de entrar con tus propias credenciales.</p></div>`, pie: btn('Intentarlo de nuevo') }) }
        ],
        tec: [`<div class="card"><p class="card-rotulo">Catálogo de escenarios inyectables</p><div class="tabla-scroll"><table class="tabla"><thead><tr><th>Escenario</th><th>Respuesta</th></tr></thead><tbody>
          <tr><td>request_uri &gt; 90 s</td><td>400 invalid_request_uri</td></tr>
          <tr><td>request_uri reutilizado</td><td>400 invalid_request_uri + evento</td></tr>
          <tr><td>DNI distinto de sfa_user</td><td>303 access_denied</td></tr>
          <tr><td>Permisos fuera del rol</td><td>400 unauthorized_client</td></tr>
          <tr><td>validTo &gt; vigencia de BAN-01</td><td>400 invalid_authorization_details</td></tr>
          <tr><td>offline_access + revoke</td><td>400 invalid_scope</td></tr>
          <tr><td>code_verifier erróneo</td><td>400 invalid_grant</td></tr>
          <tr><td>Código &gt; 60 s o reutilizado</td><td>400 invalid_grant</td></tr>
          <tr><td>Certificado ≠ cnf del token</td><td>401 invalid_token</td></tr>
          <tr><td>Firma HTTP ausente</td><td>401 invalid_signature</td></tr>
          <tr><td>Token tras revocación</td><td>401 invalid_token</td></tr>
        </tbody></table></div></div>`]
      }
    ]
  }
];

// ---------- Propuestas (recomendación por elección) ----------
const PROPUESTAS = {
  armazon: { rec: 'B', porque: 'Es la única que enseña a la vez el «qué ve la persona» y el «quién habla con quién». Desde ella se puede pasar al modo presentación (C) con un conmutador, sin rehacer nada.' },
  'vista-T1': { rec: true }, 'vista-T2': { rec: true }, 'vista-T4': { rec: true }, 'vista-T5': { rec: true },
  vistas: { porque: 'Propongo T1, T2, T4 y T5. El JWT decodificado (T3) va dentro del inspector HTTP (T2) al pulsar un token, para no duplicar pestañas. T5 es clave: los plazos (90 s, 60 s, 20 min, 600 s, 24 h) son el núcleo didáctico del perfil.' },
  'f1-p1': { rec: 'A', porque: 'Es el patrón que la persona ya conoce. La finalidad se informa de forma completa en el paso siguiente, que es donde el perfil lo exige (antes de redirigir, 7.2).' },
  'f1-p2': { rec: 'A', porque: 'Cubre en una sola tarjeta lo que la ERD debe informar antes de redirigir: qué, para qué (texto literal) y hasta cuándo. Es el momento en que arranca el reloj de 90 s.' },
  'f1-p3': { rec: 'B', porque: 'En un simulador, ver la URL es lo que demuestra el valor de PAR: por el navegador solo viajan client_id y request_uri.' },
  'f1-p4': { rec: 'A', porque: 'Hace visibles el DNI (comprobación de sfa_user) y los factores que acabarán en amr. Permite inyectar el error «persona distinta» de forma natural.' },
  'f1-p5': { rec: 'A', porque: 'Muestra junto lo que el perfil obliga a presentar de forma diferenciada: finalidad, permisos, recursos y vigencia. El paso a paso (B) queda como variante si negocio lo pide.' },
  'f1-p6': { rec: 'B', porque: 'Enlaza con el paso 4 del flujo E2E (consumo de APIs) y deja ver el token ligado al certificado en acción. La confirmación cabe como aviso breve encima.' },
  'f2-p1': { rec: 'B', porque: 'La ficha es el punto de entrada común a ampliar, reemplazar y revocar, y muestra la vigencia, que es lo que devuelve la consulta.' },
  'f3-p1': { rec: 'A', porque: 'Deja claro que lo ya autorizado no cambia (regla de merge) y qué se añade.' },
  'f3-p2': { rec: 'A', porque: 'Coherente con el paso anterior: lo nuevo destacado y lo existente plegado, sin repetir información.' },
  'f4-p1': { rec: 'A', porque: 'Es lo que distingue replace de merge: puede retirar permisos, y la persona debe verlo antes de autorizar.' },
  'f5-p1': { rec: 'A', porque: 'Sigue la guía de estilos: confirmar() en hoja, botón de peligro y foco en «Cancelar».' },
  'f5-p2': { rec: 'B', porque: 'Muestra los tres efectos de la revocación en orden, incluido el plazo de 5 min de la notificación.' },
  'f6-p1': { rec: 'A', porque: 'Cada grant pertenece a una ERD: revocar por entidad es fiel al modelo (un único grant por revocación).' },
  'f6-p2': { rec: 'A', porque: 'Hace visible el evento: es lo que se quiere enseñar en este flujo.' },
  'f7-p1': { rec: 'B', porque: 'Refleja la evidencia por firmante (identidad, momento y canal) y la regla N-de-M. El reloj de 24 h se añade en la cabecera.' },
  'f8-p1': { rec: 'AB', porque: 'No son alternativas: son dos escenarios distintos (error sin redirección en el banco y error devuelto a la ERD). Propongo incluir ambos.' }
};
const esPropuesta = (grupo, letra) => (PROPUESTAS[grupo]?.rec || '').toString().includes(letra);
const marcaPropuesta = `<span class="chip">${icono('check').replace('<svg', '<svg style="width:12px;height:12px"')}Propuesta</span>`;
const porque = (grupo) => PROPUESTAS[grupo]?.porque ? `<p class="porque">${icono('info')}<span><strong>Propuesta:</strong> ${PROPUESTAS[grupo].porque}</span></p>` : '';

// ---------- Render ----------
const CLAVE = 'fapi-prototipos-eleccion';
function leerEleccion() { try { return JSON.parse(localStorage.getItem(CLAVE)) || {}; } catch { return {}; } }
function guardarEleccion(e) { try { localStorage.setItem(CLAVE, JSON.stringify(e)); } catch { /* sin almacenamiento */ } }
let eleccion = leerEleccion();

const LETRAS = ['A', 'B', 'C'];
const elegida = (grupo, letra) => String(eleccion[grupo] || '').includes(letra);
const selector = (grupo, valor) => `<label class="selector"><input type="radio" name="${grupo}" value="${valor}" ${elegida(grupo, valor) ? 'checked' : ''}>Prefiero esta</label>`;

function renderMarco() {
  return `<section class="seccion" id="marco">
    <div class="seccion-cab"><h2>0 · Armazón del simulador</h2><p>Cómo convive la vista funcional (móvil) con la técnica. Se elige una y se aplica a todos los flujos.</p></div>
    ${porque('armazon')}
    <div class="opciones">${ARMAZONES.map(a => `<article class="opcion ${elegida('armazon', a.id) ? 'elegida' : ''} ${esPropuesta('armazon', a.id) ? 'propuesta' : ''}" data-grupo="armazon"><div class="opcion-cab"><strong>${a.id} · ${a.nombre} ${esPropuesta('armazon', a.id) ? marcaPropuesta : ''}</strong>${selector('armazon', a.id)}</div>${a.maqueta}<p class="opcion-idea">${a.idea}</p></article>`).join('')}</div>
    <div class="seccion-cab"><h2>Vistas del panel técnico</h2><p>Pueden convivir como pestañas. Marca las que quieres en la primera versión.</p></div>
    ${porque('vistas')}
    <div class="opciones">${VISTAS_TEC.map(v => `<article class="opcion ${eleccion['vista-' + v.id] ? 'elegida' : ''} ${PROPUESTAS['vista-' + v.id] ? 'propuesta' : ''}" data-grupo="vista-${v.id}"><div class="opcion-cab"><strong>${v.id} · ${v.nombre} ${PROPUESTAS['vista-' + v.id] ? marcaPropuesta : ''}</strong><label class="selector"><input type="checkbox" name="vista-${v.id}" value="si" ${eleccion['vista-' + v.id] ? 'checked' : ''}>Incluir</label></div><div style="width:100%">${v.demo}</div><p class="opcion-idea">${v.idea}</p></article>`).join('')}</div>
  </section>`;
}

function renderFlujo(f, i) {
  return `<section class="seccion" id="${f.id}">
    <div class="seccion-cab"><h2>${i + 1} · ${f.nombre}</h2><p>${f.sub}</p><div class="refs">${f.refs.map(r => `<span class="chip neutral">${r}</span>`).join('')}</div></div>
    ${f.pasos.map((p, j) => {
      const grupo = `${f.id}-p${j + 1}`;
      return `<article class="paso">
        <div class="paso-cab"><span class="paso-num">${j + 1}</span><div><p class="quien">${p.quien}</p><h3>${p.titulo}</h3><p class="paso-func">${p.func}</p></div></div>
        ${porque(grupo)}
        <div class="opciones">${p.opciones.map((o, k) => `<div class="opcion ${elegida(grupo, LETRAS[k]) ? 'elegida' : ''} ${esPropuesta(grupo, LETRAS[k]) ? 'propuesta' : ''}" data-grupo="${grupo}"><div class="opcion-cab"><strong>${LETRAS[k]} · ${o.nombre} ${esPropuesta(grupo, LETRAS[k]) ? marcaPropuesta : ''}</strong>${selector(grupo, LETRAS[k])}</div>${o.movil}<p class="opcion-idea">${o.idea}</p></div>`).join('')}</div>
        <details class="metodo"><summary>Apunte experto · Qué pasa por dentro en este paso</summary><div class="metodo-cuerpo"><div class="tec-paso">${p.tec.join('')}</div></div></details>
      </article>`;
    }).join('')}
  </section>`;
}

function resumenTexto() {
  const lineas = ['Elección de prototipos FAPI 2.0'];
  if (eleccion.armazon) lineas.push(`Armazón: ${eleccion.armazon}`);
  const vistas = VISTAS_TEC.filter(v => eleccion['vista-' + v.id]).map(v => v.id);
  if (vistas.length) lineas.push(`Vistas técnicas: ${vistas.join(', ')}`);
  FLUJOS.forEach(f => f.pasos.forEach((p, j) => {
    const v = eleccion[`${f.id}-p${j + 1}`];
    if (v) lineas.push(`${f.nombre} · Paso ${j + 1} (${p.titulo}): ${v}`);
  }));
  return lineas.join('\n');
}

function totalElegidas() { return Object.values(eleccion).filter(Boolean).length; }

function render() {
  document.getElementById('nav-flujos').innerHTML = `<button class="tab" type="button" data-ir="marco">Armazón</button>` + FLUJOS.map((f, i) => `<button class="tab" type="button" data-ir="${f.id}">${i + 1} · ${f.nombre}</button>`).join('');
  document.getElementById('contenido').innerHTML = renderMarco() + FLUJOS.map(renderFlujo).join('');
  document.getElementById('cuenta-eleccion').textContent = `${totalElegidas()} elecciones`;
}

document.addEventListener('change', (e) => {
  const input = e.target.closest('input[type="radio"], input[type="checkbox"]');
  if (!input) return;
  eleccion[input.name] = input.type === 'checkbox' ? input.checked : input.value;
  guardarEleccion(eleccion);
  document.querySelectorAll(`[data-grupo="${input.name}"]`).forEach(el => {
    const propio = el.querySelector('input');
    el.classList.toggle('elegida', !!propio && propio.checked);
  });
  document.getElementById('cuenta-eleccion').textContent = `${totalElegidas()} elecciones`;
});

document.addEventListener('click', async (e) => {
  const ir = e.target.closest('[data-ir]');
  if (ir) document.getElementById(ir.dataset.ir).scrollIntoView({ behavior: 'smooth' });
  if (e.target.closest('#aplicar-propuestas')) {
    Object.entries(PROPUESTAS).forEach(([grupo, p]) => { if (p.rec) eleccion[grupo] = p.rec; });
    guardarEleccion(eleccion);
    const y = window.scrollY;
    render();
    window.scrollTo(0, y);
  }
  if (e.target.closest('#copiar-eleccion')) {
    const boton = e.target.closest('#copiar-eleccion');
    try { await navigator.clipboard.writeText(resumenTexto()); boton.lastChild.textContent = 'Copiado'; }
    catch { boton.lastChild.textContent = 'No se pudo copiar'; }
    setTimeout(() => { boton.lastChild.textContent = 'Copiar elección'; }, 2000);
  }
});

render();
document.querySelector('#copiar-eleccion').insertAdjacentHTML('afterbegin', icono('copiar'));
