/* SmartService · Defensa técnica. Base data: meta, service palette, architecture, closing and appendix.
   The core files (core1.js … transversal.js) push into SS_TRACE.cores / set SS_TRACE.transversal. */
window.SS_TRACE = {
  meta: {
    title: 'Relevamiento interno de los requerimientos CORE',
    subtitle: 'Cómo recorre el código cada requerimiento: del mensaje del ciudadano a la ruta, la intervención, el cierre y la notificación. Paso por paso, con archivo y línea.',
    kicker: 'SmartService · Parte 2 · Defensa técnica',
    author: 'Santiago Nahuel Zavatti',
    career: 'Ingeniería en Sistemas Informáticos · UAI',
    date: 'Defensa del trabajo final',
    durationMinutes: 30,
    tags: [
      { label: 'NestJS', tone: 'gateway' },
      { label: 'NATS', tone: 'nats' },
      { label: 'Prisma + PostgreSQL', tone: 'postgres' },
      { label: 'Redis', tone: 'redis' },
      { label: 'Next.js', tone: 'admin' }
    ],
    docLead: 'Documento de apoyo a la defensa técnica. Recorre, para cada requerimiento CORE, todo el circuito en el código: quién recibe la solicitud, qué valida, qué mensajes NATS publica, qué persiste, qué estados cambia y qué devuelve. Cada paso cita archivo y línea del repositorio para poder abrirlo durante la defensa.',
    notes: {
      say: 'En la Parte 1 mostré el problema y el negocio. En esta parte abro el código: para cada requerimiento CORE voy a mostrar el circuito completo, paso por paso, con el archivo y la línea donde ocurre.',
      points: ['Cuatro requerimientos CORE más los mecanismos transversales (autenticación, alcance municipal, auditoría).', 'Cada paso tiene una referencia `archivo:línea` verificable.', 'La tecla D abre el mismo contenido en formato documento.'],
      transition: 'Primero, el mapa de lo que vamos a recorrer.'
    },
    agendaNotes: {
      say: 'Estos son los cuatro requerimientos CORE y la capa transversal. Los recorro en el orden en que vive un reclamo: se registra, se planifica, se interviene y se notifica.',
      points: ['Las tarjetas muestran fases y pasos trazados de cada circuito.', 'Con las teclas 1 a 4 salto a cada CORE y con T a la capa transversal.'],
      transition: 'Antes de entrar, la arquitectura sobre la que corre todo.'
    },
    legendNotes: {
      say: 'Todos los circuitos se leen igual: primero el diagrama de secuencia entre servicios, después las fases con pasos numerados. Cada paso dice en qué servicio corre, en qué archivo y línea, con qué firma y qué hace.',
      points: ['Flecha llena: `send`, request/response por NATS.', 'Flecha punteada: `emit`, evento asíncrono sin respuesta.', 'Los colores identifican el servicio.'],
      transition: 'Arranco con el CORE 1: el alta del reclamo.'
    },
    legendStep: {
      title: 'Traducir el botón de WhatsApp a un comando',
      service: 'gateway',
      ref: 'gateway/src/webhooks/handlers/dispatch.handler.ts:201',
      sig: 'DispatchHandler.mapQuickReplyPayload(payload?: string): string | undefined',
      does: [
        'Valida el payload con `/^smartservice\\|(REC-[A-Z0-9]+)\\|(confirm|disagree|reopen)$/i`.',
        'Traduce `confirm`, `disagree` y `reopen` a `CONFORME`, `DISCONFORME` y `REABRIR`.',
        'Devuelve `"REC-… COMANDO"`: el botón y el texto escrito siguen el mismo camino.'
      ]
    },
    legendCallouts: [
      { title: 'Número de paso', text: 'Correlativo dentro del CORE: permite decir “paso 23” y que el tribunal lo encuentre.' },
      { title: 'Servicio', text: 'El color y la etiqueta indican qué proceso ejecuta el paso.' },
      { title: 'Referencia', text: '`archivo:línea` del repositorio. Se puede abrir en vivo durante la defensa.' },
      { title: 'Firma y efectos', text: 'Firma real del método y lo que hace: validaciones, mensajes NATS, persistencia y respuesta.' }
    ]
  },

  services: {
    ciudadano: { label: 'Ciudadano', tone: 'actor' },
    agente: { label: 'Agente de campo', tone: 'actor' },
    operador: { label: 'Administrador', tone: 'actor' },
    meta: { label: 'Meta WhatsApp', tone: 'ext' },
    'public-site': { label: 'Sitio público', tone: 'public-site', legend: true },
    admin: { label: 'Panel Next.js', tone: 'admin', legend: true },
    gateway: { label: 'Gateway', tone: 'gateway', legend: true },
    redis: { label: 'Redis', tone: 'redis', legend: true },
    nats: { label: 'NATS', tone: 'nats', legend: true },
    'ms-ai': { label: 'ms-ai', tone: 'ms-ai', legend: true },
    'ms-geo': { label: 'ms-geo', tone: 'ms-geo', legend: true },
    'ms-reclamos': { label: 'ms-reclamos', tone: 'ms-reclamos', legend: true },
    'ms-routing': { label: 'ms-routing', tone: 'ms-routing', legend: true },
    'ms-auth': { label: 'ms-auth', tone: 'ms-auth', legend: true },
    'ms-notifications': { label: 'ms-notifications', tone: 'ms-notifications', legend: true },
    'ms-audit': { label: 'ms-audit', tone: 'ms-audit', legend: true },
    postgres: { label: 'PostgreSQL', tone: 'postgres', legend: true },
    openai: { label: 'OpenAI', tone: 'ext' },
    google: { label: 'Google Maps', tone: 'ext' },
    s3: { label: 'Almacenamiento S3', tone: 'ext' },
    ext: { label: 'Servicio externo', tone: 'ext', legend: true }
  },

  architecture: {
    title: 'Arquitectura en ejecución',
    subtitle: 'Un único punto de entrada HTTP. Detrás, microservicios NestJS que solo se hablan por NATS y cada uno con su base.',
    source: 'gateway/src/main.ts · */src/main.ts · docker-compose.yml',
    bus: 'request/response con send · eventos con emit',
    clients: [
      { key: 'meta', title: 'WhatsApp (Meta Cloud API)', text: 'El ciudadano conversa con el asistente. Meta llama al webhook del gateway.' },
      { key: 'public-site', title: 'Sitio público', text: 'HTML estático: alta web con evidencias y seguimiento por código + contacto.' },
      { key: 'admin', title: 'Panel municipal (Next.js)', text: 'Administrador y agente. Habla con el gateway con cookies seguras.' }
    ],
    edge: [
      { key: 'redis', title: 'Redis', text: 'Dedup e idempotencia del webhook, buffer de mensajes, estado de la conversación y rate limits.' },
      { key: 'gateway', title: 'Gateway HTTP', main: true, text: 'Único punto de entrada: JWT, roles y permisos, webhook de Meta, debounce de mensajes entrantes, alta y seguimiento públicos y subida de evidencias.', tags: ['REST', 'Webhooks', 'Guards', 'Multer'] },
      { key: 's3', title: 'Almacenamiento S3', text: 'Evidencias privadas; se descargan con URL firmada de 300 s.' }
    ],
    services: [
      { key: 'ms-ai', text: 'Conversación: interpreta el mensaje, guarda el estado y decide qué falta.', ext: 'OpenAI · Redis (estado y rate limit)' },
      { key: 'ms-geo', text: 'Geocodifica y valida la dirección.', ext: 'Google Geocoding' },
      { key: 'ms-reclamos', text: 'Reclamos, estados, historial y evidencias.', db: 'PostgreSQL :5432' },
      { key: 'ms-auth', text: 'Usuarios, roles, permisos y tokens.', db: 'PostgreSQL :5433' },
      { key: 'ms-routing', text: 'Planes, simulación, generación y confirmación de rutas.', ext: 'Google Routes (opcional)', db: 'PostgreSQL :5434' },
      { key: 'ms-notifications', text: 'Envío por WhatsApp con reintentos.', ext: 'Meta Cloud API', db: 'PostgreSQL :5435' },
      { key: 'ms-audit', text: 'Registro de eventos de auditoría con correlación.', db: 'PostgreSQL' }
    ],
    notes: {
      say: 'Hay un solo punto de entrada HTTP, el gateway. Los microservicios no exponen HTTP: escuchan en NATS. El gateway usa `send` cuando necesita respuesta y `emit` cuando solo avisa. Cada servicio con estado tiene su propia base.',
      points: ['El gateway concentra la seguridad: JWT, roles, permisos y alcance municipal.', 'Redis: el gateway lo usa para el debounce y la idempotencia de los mensajes entrantes; ms-ai, para el estado de la conversación y el rate limit.', 'Las dependencias externas (OpenAI, Google, Meta) están aisladas en un servicio cada una.'],
      transition: 'Con esta foto, veamos cómo se lee cada circuito.'
    }
  },

  cores: []
};
