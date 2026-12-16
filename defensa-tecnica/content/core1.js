/* SmartService · Defensa técnica — CORE 1: alta de reclamos multicanal
   (WhatsApp conversacional, formulario web público y alta administrativa).
   Fuente: trace-core1 + lectura directa del código (líneas verificadas). */
window.SS_TRACE.cores.push({
  id: 'core1',
  number: 1,
  code: 'CORE 1',
  title: 'Alta de reclamos multicanal',
  shortTitle: 'Alta de reclamo',
  tagline: 'Tres puertas de entrada (WhatsApp conversacional, formulario web y alta administrativa) que terminan en **una sola** operación atómica: `reclamos.create`.',
  objective: 'Recorrer paso a paso, con archivo y línea, cómo un mensaje de WhatsApp, un formulario web o una request administrativa se convierte en un reclamo `pendiente` con código de seguimiento: controles de borde, interpretación con IA, catálogo municipal, geocodificación, cobertura, duplicados, persistencia transaccional y respuesta al ciudadano.',
  facts: [
    { label: 'Convergencia', text: 'Los tres caminos envían `reclamos.create` (NATS request/reply) a `ReclamosService.create`.' },
    { label: 'Atomicidad', text: '`Reclamo` + `MensajeHistorial[]` + `HistorialAccion claim.created` en un único `prisma.$transaction`.' },
    { label: 'Código de seguimiento', text: '`REC-` + 6 caracteres base36 del timestamp + 6 aleatorios; hasta 5 reintentos si colisiona.' },
    { label: 'Sin evento de alta', text: 'El alta no publica eventos: la confirmación es la respuesta del canal (WhatsApp o HTTP 201).' },
    { label: 'Servicios', items: ['ciudadano', 'meta', 'public-site', 'gateway', 'redis', 'ms-ai', 'openai', 'ms-auth', 'ms-geo', 'google', 'ms-reclamos', 's3'], chips: true }
  ],
  notes: {
    say: 'El primer requerimiento es el alta de reclamos. Hay tres caminos de entrada, pero los tres convergen en el mismo mensaje NATS y en la misma transacción de ms-reclamos.',
    points: ['WhatsApp es el canal principal: conversacional, con IA y debounce.', 'La web pública es un formulario con evidencias en S3.', 'El alta administrativa es una API protegida con JWT; el panel no tiene formulario de alta.', 'En los tres casos el reclamo nace pendiente y con código REC-.'],
    transition: 'Empiezo por la secuencia completa del canal WhatsApp.'
  },

  sequence: [
    {
      title: 'Alta por WhatsApp, de punta a punta',
      subtitle: 'Desde el mensaje del ciudadano hasta la confirmación con código de seguimiento.',
      note: 'Hacé clic en un mensaje para ir a la fase que lo detalla. Cada handler HTTP y NATS emite además `audit.log`.',
      perSlide: 11,
      source: 'gateway/src/webhooks · gateway/src/inbound · ms-ai/src · ms-geo/src/geo · ms-reclamos/src/reclamos',
      participants: ['ciudadano', 'meta', 'gateway', 'redis', 'ms-ai', 'openai', 'ms-auth', 'ms-geo', 'ms-reclamos'],
      messages: [
        { from: 'ciudadano', to: 'meta', label: 'Mensaje: problema, dirección y DNI o correo', phase: 'c1-webhook' },
        { from: 'meta', to: 'gateway', label: '`POST /api/webhooks/meta/whatsapp` + firma', phase: 'c1-webhook' },
        { from: 'gateway', to: 'gateway', label: 'HMAC', phase: 'c1-webhook' },
        { from: 'gateway', to: 'redis', label: 'Dedup `SET NX` · `INCR`', phase: 'c1-webhook' },
        { from: 'gateway', to: 'redis', label: 'Idempotencia · `LPUSH`', phase: 'c1-inbound' },
        { from: 'gateway', to: 'meta', label: '200 `accepted_buffered`', type: 'reply', phase: 'c1-inbound' },
        { from: 'gateway', to: 'gateway', label: 'Debounce', phase: 'c1-inbound' },
        { from: 'gateway', to: 'ms-ai', label: 'send `ai.process-inbound-message` (10 s)', phase: 'c1-despacho' },
        { from: 'ms-ai', to: 'redis', label: '`GET ms-ai:conversation`', phase: 'c1-despacho' },
        { from: 'ms-ai', to: 'openai', label: '`chat.completions` JSON', phase: 'c1-ia' },
        { from: 'openai', to: 'ms-ai', label: '`{understood, confidence, …}`', type: 'reply', phase: 'c1-ia' },
        { from: 'ms-ai', to: 'ms-auth', label: 'send `municipalities.config.get`', phase: 'c1-borrador' },
        { from: 'ms-ai', to: 'ms-geo', label: 'send `geo.geocode-address` → Google', phase: 'c1-geo' },
        { from: 'ms-ai', to: 'ms-ai', label: 'Cobertura', phase: 'c1-geo' },
        { from: 'ms-ai', to: 'ms-reclamos', label: 'send `reclamos.find-all` ×2', phase: 'c1-duplicados' },
        { from: 'ms-ai', to: 'ms-reclamos', label: 'send `reclamos.create` (10 s)', phase: 'c1-duplicados' },
        { from: 'ms-reclamos', to: 'ms-reclamos', label: '`$transaction`', phase: 'c1-persistencia' },
        { from: 'ms-reclamos', to: 'ms-ai', label: '`{trackingCode, status: created}`', type: 'reply', phase: 'c1-persistencia' },
        { from: 'ms-ai', to: 'redis', label: '`SET` fase `closed`', phase: 'c1-respuesta' },
        { from: 'ms-ai', to: 'gateway', label: '`claim_created` + `assistantMessage`', type: 'reply', phase: 'c1-respuesta' },
        { from: 'gateway', to: 'meta', label: 'Graph API `POST /{phoneNumberId}/messages`', phase: 'c1-respuesta' },
        { from: 'meta', to: 'ciudadano', label: '«¡Listo! Registramos tu reclamo… REC-…»', type: 'reply', phase: 'c1-respuesta' }
      ],
      notes: {
        say: 'Esta es la secuencia completa. Lo importante es que hay dos tiempos: Meta recibe un 200 inmediato y el procesamiento real arranca después del debounce.',
        points: ['El gateway valida firma, deduplica y limita la tasa antes de aceptar.', 'ms-ai orquesta: IA, catálogo, geocodificación, cobertura y duplicados.', 'ms-reclamos es el único que escribe el reclamo.', 'La respuesta vuelve por la Graph API de Meta.'],
        transition: 'Ahora la misma idea en el formulario web.'
      }
    },
    {
      title: 'Alta por la web pública',
      subtitle: 'Formulario multipart con hasta tres evidencias; las validaciones las hace el gateway.',
      note: 'Si `reclamos.create` falla, el gateway borra de S3 las evidencias que ya subió (compensación).',
      source: 'public-site/app.js · gateway/src/reclamos/reclamos.controller.ts · gateway/src/reclamos/reclamos.service.ts · gateway/src/reclamos/evidence-storage.service.ts',
      participants: ['ciudadano', 'public-site', 'gateway', 'redis', 'ms-auth', 'ms-geo', 's3', 'ms-reclamos'],
      messages: [
        { from: 'ciudadano', to: 'public-site', label: 'Abre el formulario', phase: 'c1-web-form' },
        { from: 'public-site', to: 'gateway', label: '`GET /api/reclamos/public-config`', phase: 'c1-web-form' },
        { from: 'gateway', to: 'ms-auth', label: 'send `municipalities.config.get`', phase: 'c1-web-form' },
        { from: 'gateway', to: 'public-site', label: 'Municipio y categorías activas', type: 'reply', phase: 'c1-web-form' },
        { from: 'public-site', to: 'gateway', label: '`POST /api/reclamos/public` multipart', phase: 'c1-web-form' },
        { from: 'gateway', to: 'redis', label: '`INCR` por IP (5/h)', phase: 'c1-web-form' },
        { from: 'gateway', to: 'ms-auth', label: 'Catálogo y categoría habilitada', phase: 'c1-web-form' },
        { from: 'gateway', to: 'ms-geo', label: 'send `geo.geocode-address`', phase: 'c1-web-alta' },
        { from: 'gateway', to: 'gateway', label: 'Cobertura', phase: 'c1-web-alta' },
        { from: 'gateway', to: 's3', label: '`PutObject` evidencias', phase: 'c1-web-alta' },
        { from: 'gateway', to: 'ms-reclamos', label: 'send `reclamos.create`', phase: 'c1-web-alta' },
        { from: 'ms-reclamos', to: 'gateway', label: '`trackingCode`', type: 'reply', phase: 'c1-persistencia' },
        { from: 'gateway', to: 's3', label: 'Si falló: `deleteEvidence`', phase: 'c1-web-alta' },
        { from: 'gateway', to: 'public-site', label: '201 `{status: created, trackingCode}`', type: 'reply', phase: 'c1-web-alta' },
        { from: 'public-site', to: 'ciudadano', label: 'Muestra el código de seguimiento', type: 'reply', phase: 'c1-web-alta' }
      ],
      notes: {
        say: 'En la web no hay IA ni conversación: el formulario ya trae los campos. El gateway hace las mismas validaciones de catálogo y cobertura que ms-ai, y además guarda evidencias.',
        points: ['Rate limit por IP hasheada, que falla cerrado si Redis cae.', 'Las evidencias se suben antes del alta y se borran si el alta falla.', 'La confirmación es la respuesta HTTP 201.'],
        transition: 'Y el tercer camino: el alta administrativa.'
      }
    },
    {
      title: 'Alta administrativa y visualización en el panel',
      subtitle: 'API protegida con JWT; el alcance municipal sale del token. El panel solo lista y muestra.',
      note: 'El panel no tiene formulario de alta: `POST /api/reclamos` se usa desde Swagger o un cliente HTTP.',
      source: 'gateway/src/reclamos/reclamos.controller.ts:44-61 · admin-dashboard/src/components/reclamos-panel.tsx',
      participants: ['operador', 'admin', 'gateway', 'ms-reclamos', 's3'],
      messages: [
        { from: 'operador', to: 'gateway', label: '`POST /api/reclamos` con JWT (Swagger o cliente HTTP)', phase: 'c1-admin' },
        { from: 'gateway', to: 'gateway', label: 'JWT · rol · permiso', phase: 'c1-admin' },
        { from: 'gateway', to: 'gateway', label: '`getTerritorialScope`', phase: 'c1-admin' },
        { from: 'gateway', to: 'ms-reclamos', label: 'send `reclamos.create` con municipio y área del token', phase: 'c1-admin' },
        { from: 'ms-reclamos', to: 'gateway', label: 'Reclamo creado', type: 'reply', phase: 'c1-persistencia' },
        { from: 'gateway', to: 'operador', label: '201', type: 'reply', phase: 'c1-admin' },
        { from: 'admin', to: 'gateway', label: '`GET /api/reclamos` · `/:id` · `/:id/history`', phase: 'c1-admin' },
        { from: 'gateway', to: 's3', label: 'URL firmada 300 s por evidencia', phase: 'c1-admin' },
        { from: 'gateway', to: 'admin', label: 'Detalle, evidencias e historial «Reclamo creado»', type: 'reply', phase: 'c1-admin' }
      ],
      notes: {
        say: 'El alta administrativa no geocodifica ni usa IA: el cliente manda coordenadas y correlationId. El municipio y el área los inyecta el gateway desde el JWT.',
        points: ['Requiere rol ADMIN o AGENT y el permiso MANAGE_RECLAMOS.', 'Mandar municipalityId en el body da 400.', 'El panel muestra el reclamo, las evidencias con URL firmada y el aviso de posibles duplicados.'],
        transition: 'Paso a las fases, empezando por el arranque.'
      }
    }
  ],

  phases: [
    {
      id: 'c1-arranque',
      title: 'Arranque de los servicios y alta del webhook',
      lead: 'Antes del primer mensaje: el gateway conecta NATS y Redis, ms-ai registra estrategias y estados por inyección de dependencias, y Meta verifica el webhook una única vez.',
      source: 'gateway/src/app.module.ts · ms-ai/src/ai-process/ai-process.module.ts · gateway/src/webhooks',
      steps: [
        { title: 'Infraestructura del gateway', service: 'gateway', ref: ['gateway/src/app.module.ts:25-57', 'gateway/src/redis/redis.service.ts:16-33'], sig: "ClientsModule 'NATS_CLIENT' · RedisService (node-redis v5) · APP_GUARD ×3", does: ['Cliente NATS con `NATS_SERVERS`; Redis con `REDIS_URL`, conectado en `onModuleInit`.', 'No hay `ThrottlerModule`: los rate limits son manuales sobre Redis.', '`rawBody: true` (`main.ts:12-14`) deja el cuerpo crudo para el HMAC.'] },
        { title: 'ms-ai: estrategias y estados inyectados', service: 'ms-ai', ref: 'ms-ai/src/ai-process/ai-process.module.ts:43-75', sig: 'INPUT_SECURITY_STRATEGIES · CONVERSATION_STATE_HANDLERS (useFactory)', does: ['Estrategias en orden: `InputLength → PromptInjection → SensitiveAccess → ClaimKeyword`.', 'Estados: `AwaitingIdentityAndClaim`, `CollectingClaimData`, `ClosedConversation`.', 'Si falta `AI_MUNICIPALITY_ID`, avisa que las altas conversacionales quedan bloqueadas (`ai-process.service.ts:30-34`).'] },
        { title: 'ms-geo y ms-reclamos escuchan en NATS', service: 'ms-reclamos', ref: ['ms-geo/src/main.ts:13-24', 'ms-reclamos/src/main.ts:1-25', 'ms-reclamos/src/prisma/prisma.service.ts:12-16'], sig: 'NestFactory.createMicroservice(AppModule, { transport: Transport.NATS })', does: ['Ambos aplican `ValidationPipe({ whitelist, forbidNonWhitelisted, transform })` a cada payload.', 'ms-reclamos usa Prisma 7 con el driver adapter `PrismaPg` y `DATABASE_URL`.'] },
        { title: 'ms-auth expone el catálogo municipal', service: 'ms-auth', ref: 'ms-auth/src/municipalities/municipalities.controller.ts:24-27', sig: "@MessagePattern('municipalities.config.get') get(@Payload() payload)", does: ['Devuelve municipio, categorías con `defaultPriority`, ciudad por defecto, países y provincias permitidos.', 'Es la fuente de verdad de cobertura y prioridad del alta.'] },
        { title: 'Meta verifica el webhook', service: 'meta', ref: 'gateway/src/webhooks/webhooks.controller.ts:28-50', sig: "@Public() @Get('meta/whatsapp') verifyMetaWhatsappWebhook(mode?, verifyToken?, challenge?)", does: ['`GET /api/webhooks/meta/whatsapp?hub.mode=subscribe&hub.verify_token=…&hub.challenge=…`.', '`@Public()` hace que `JwtAuthGuard` lo deje pasar sin token.'] },
        { title: 'Validar el verify token', service: 'gateway', ref: 'gateway/src/webhooks/webhooks.service.ts:52-103', sig: 'verifyMetaWhatsappWebhook(mode?, verifyToken?, challenge?)', does: ['Faltan parámetros → **400**; `mode` distinto de `subscribe`, token sin configurar o distinto → **403**.', 'Si coincide con `META_WHATSAPP_WEBHOOK_VERIFY_TOKEN`, devuelve el `challenge` tal cual.'] }
      ],
      notes: {
        say: 'Antes de recibir un mensaje hay dos cosas: los servicios levantados con sus dependencias y el webhook registrado en Meta, que se verifica una sola vez con un token compartido.',
        points: ['ms-ai recibe sus estrategias y estados por inyección: agregar una validación no toca el servicio.', 'El catálogo de ms-auth define qué categorías se aceptan, con qué prioridad y en qué ciudad.'],
        q: '¿Qué pasa si arranca ms-ai sin AI_MUNICIPALITY_ID?',
        a: 'Arranca, pero lo advierte en el log; cuando una conversación llega al alta, la resolución del municipio falla y el ciudadano recibe el mensaje de error técnico.',
        transition: 'Ahora, qué pasa cuando Meta envía un mensaje.'
      }
    },
    {
      id: 'c1-webhook',
      title: 'Recepción del webhook: cadena de seguridad',
      lead: 'Meta envía cada mensaje por `POST`. Una Cadena de Responsabilidad valida la firma, descarta reintentos y limita la tasa por cuenta antes de extraer los mensajes.',
      source: 'gateway/src/webhooks',
      steps: [
        { title: 'Entrada POST del webhook', service: 'gateway', ref: 'gateway/src/webhooks/webhooks.controller.ts:55-84', sig: "@Public() @Post('meta/whatsapp') @HttpCode(200) receiveMetaWhatsappWebhook(@Req() request, @Body() payload)", does: ['Pasa `request.rawBody` y el header `x-hub-signature-256` al servicio.', 'Responde **200** incluso en duplicados o rate limit; solo la firma produce 403 o 503.'] },
        { title: 'Contexto y ejecución de la cadena', service: 'gateway', ref: 'gateway/src/webhooks/webhooks.service.ts:82-97', sig: 'receiveMetaWhatsappWebhook(payload, rawBody?, signatureHeader?)', does: ['Crea `WebhookContext { rawBody, signatureHeader, stopped: false, extractedMessages: [] }`.', 'Ejecuta `webhookChain.handle(payload, context)` y devuelve `context.result`.'] },
        { title: 'Armado de la cadena', service: 'gateway', ref: ['gateway/src/webhooks/webhooks.service.ts:30-49', 'gateway/src/webhooks/handlers/webhook-handler.interface.ts:5-11'], sig: 'Signature → Duplicate → RateLimit → Dispatch', does: ['Interfaz `WebhookHandler { setNext(handler); handle(payload, context) }`.', 'Dedup 3600 s y 120 webhooks cada 60 s por cuenta, configurables por env.'] },
        { title: 'Firma HMAC-SHA256 del cuerpo crudo', service: 'gateway', ref: 'gateway/src/webhooks/handlers/signature-validation.handler.ts:36-76', sig: 'validateSignature(rawBody?, signatureHeader?)', does: ['Sin `META_WHATSAPP_APP_SECRET` → **503**; sin raw body o sin header → **403**.', 'Compara `sha256=HMAC(rawBody)` con `timingSafeEqual` (resistente a timing attacks).'] },
        { title: 'Deduplicación por wamid', service: 'redis', ref: 'gateway/src/webhooks/handlers/duplicate-message.handler.ts:41-87', sig: "SET gateway:webhook:webhook:dedup:{wamid} '1' NX EX 3600", does: ['Toma `entry[].changes[].value.messages[].id`.', 'Si **todos** ya existían: `stopped = true` y `accepted_duplicate` (200).', 'El segmento `webhook` aparece dos veces en la clave porque el prefijo ya lo incluye.'] },
        { title: 'Rate limit por cuenta WhatsApp Business', service: 'redis', ref: 'gateway/src/webhooks/handlers/rate-limit.handler.ts:40-86', sig: 'INCR gateway:webhook:webhook:ratelimit:{wabaId} · EXPIRE 60', does: ['Más de 120 en 60 s → `rate_limited` con **200**.', 'Como el dedup ya marcó el wamid y Meta no reintenta un 200, ese mensaje se pierde.'] }
      ],
      code: {
        ref: 'gateway/src/webhooks/webhooks.service.ts',
        start: 30,
        hl: [30, 31, 36, 42, 44, 45, 46, 47],
        text: [
          '    const signatureHandler = new SignatureValidationHandler(configService);',
          '    const duplicateHandler = new DuplicateMessageHandler(',
          '      redisService,',
          '      WEBHOOK_KEY_PREFIX,',
          "      this.intFromConfig('WEBHOOK_DEDUP_TTL_SECONDS', 3600),",
          '    );',
          '    const rateLimitHandler = new RateLimitHandler(',
          '      redisService,',
          '      WEBHOOK_KEY_PREFIX,',
          "      this.intFromConfig('WEBHOOK_RATE_LIMIT_MAX', 120),",
          "      this.intFromConfig('WEBHOOK_RATE_LIMIT_WINDOW_SECONDS', 60),",
          '    );',
          '    const dispatchHandler = new DispatchHandler(inboundService, configService);',
          '',
          '    signatureHandler',
          '      .setNext(duplicateHandler)',
          '      .setNext(rateLimitHandler)',
          '      .setNext(dispatchHandler);'
        ].join('\n'),
        caption: 'El orden real es firma → duplicado → rate limit → despacho; agregar un control es insertar un eslabón.'
      },
      notes: {
        say: 'Cada eslabón resuelve una sola preocupación y puede cortar el flujo marcando el contexto como detenido.',
        points: ['La firma garantiza que el request viene de Meta.', 'El dedup absorbe los reintentos de Meta.', 'El rate limit protege de ráfagas por cuenta.'],
        q: '¿Por qué responden 200 aunque sea duplicado?',
        a: 'Porque cualquier otro código haría que Meta reintente. El 200 le confirma la recepción; el procesamiento interno decide qué hacer.',
        transition: 'El último eslabón entrega los mensajes al pipeline inbound.'
      }
    },
    {
      id: 'c1-inbound',
      title: 'Pipeline inbound: normalizar, deduplicar y agrupar',
      lead: 'El despacho mapea el mensaje de Meta a un DTO interno y lo pasa a una segunda cadena (Template Method) que normaliza, aplica idempotencia, guarda contexto y agrupa ráfagas de mensajes.',
      source: 'gateway/src/webhooks/handlers/dispatch.handler.ts · gateway/src/inbound',
      steps: [
        { title: 'Extraer y filtrar mensajes', service: 'gateway', ref: 'gateway/src/webhooks/handlers/dispatch.handler.ts:70-140', sig: 'DispatchHandler.handle(payload, context)', does: ['Sin mensajes de texto (por ejemplo, status updates) → `accepted_ignored`.', 'Con mensajes: `Promise.all(… inboundService.receiveMessage(m))` → `accepted`.'] },
        { title: 'Mapear Meta → CreateInboundMessageDto', service: 'gateway', ref: 'gateway/src/webhooks/handlers/dispatch.handler.ts:142-220', sig: 'mapMetaMessageToInbound(entry, change, message)', does: ['Solo `text` y `button`: imagen, audio o ubicación se descartan con `null`.', '`externalMessageId = wamid`; ventana `debounceMs 2500` y `maxAccumulationMs 8000`. Sin `ValidationPipe`: es una llamada directa.'] },
        { title: 'Cadena inbound con Template Method', service: 'gateway', ref: ['gateway/src/inbound/inbound.service.ts:77-125', 'gateway/src/inbound/handlers/abstract-webhook.handler.ts:17-28'], sig: 'AbstractWebhookHandler.handle(ctx) → process(ctx) → next.handle(ctx)', does: ['Orden: `Sanitize → Idempotency → PersistContext → DebounceDispatch`; cualquiera corta con `ctx.stopProcessing`.', '`POST /api/inbound/messages` con `channel = whatsapp` → 403: WhatsApp solo entra firmado.'] },
        { title: 'Sanitizar y armar el contactKey', service: 'gateway', ref: 'gateway/src/inbound/handlers/sanitize-webhook.handler.ts:30-105', sig: 'sanitizePayload(payload): SanitizedInboundMessage', does: ['Teléfono → solo dígitos; email → minúsculas; debounce efectivo `max(2500, 2000)`.', '`contactKey = canal:tipo:valor`, por ejemplo `whatsapp:phone:5493411234567`.'] },
        { title: 'Idempotencia por mensaje', service: 'redis', ref: 'gateway/src/inbound/handlers/idempotency-webhook.handler.ts:19-61', sig: 'SET gateway:inbound:idempotency:{canal}:{externalMessageId} NX EX 86400', does: ['Segunda barrera, de 24 h, válida para todos los canales.', 'Si ya existe: `accepted_duplicate` y se corta la cadena.'] },
        { title: 'Persistir contexto y buffer', service: 'redis', ref: 'gateway/src/inbound/handlers/persist-context-webhook.handler.ts:30-67', sig: 'MULTI: SET context · LPUSH messages · LTRIM 0 19 · EXPIRE 86400', does: ['Incrementa `messageCount` del contacto.', 'Guarda hasta 20 mensajes con texto, fecha, wamid y metadata.'] },
        { title: 'Debounce en memoria', service: 'gateway', ref: 'gateway/src/inbound/handlers/debounce-dispatch-webhook.handler.ts:13-99', sig: 'scheduleDebounce(payload): void', does: ['Dos `Map` del proceso (`timers`, `windowStartMs`): **no** usa Redis.', 'Cada mensaje reinicia el timer; a los 8 s del primero despacha igual.', 'Devuelve `accepted_buffered`: ahí termina el 200 a Meta.'] }
      ],
      code: {
        ref: 'gateway/src/inbound/handlers/debounce-dispatch-webhook.handler.ts',
        start: 67,
        hl: [68, 71, 75, 76, 80],
        text: [
          '    // El delay efectivo es el mínimo entre debounceMs y el tiempo restante de la ventana.',
          '    let delay = debounceMs;',
          '    if (maxAccumulationMs !== undefined) {',
          '      const remaining = maxAccumulationMs - elapsed;',
          '      delay = Math.min(debounceMs, remaining);',
          '    }',
          '',
          '    // Cancela el timer anterior y crea uno nuevo (patrón debounce clásico).',
          '    this.clearTimer(contactKey);',
          '    const timer = setTimeout(() => {',
          '      this.timers.delete(contactKey);',
          '      this.windowStartMs.delete(contactKey);',
          '      void this.onDispatch(contactKey, payload);',
          '    }, delay);',
          '    this.timers.set(contactKey, timer);'
        ].join('\n'),
        caption: 'Cada mensaje del mismo contacto reinicia el timer; la ventana máxima evita esperar indefinidamente.'
      },
      notes: {
        say: 'El ciudadano suele mandar varios mensajes cortos seguidos. El debounce los junta para interpretarlos una sola vez.',
        points: ['Dos barreras de idempotencia: wamid en el webhook y externalMessageId en el inbound.', 'El contactKey identifica la conversación en todo el sistema.', 'Los timers viven en memoria: con varias réplicas del gateway no se comparten.'],
        q: '¿Por qué no llaman a la IA por cada mensaje?',
        a: 'Por costo y coherencia: cada mensaje reinicia un timer de 2,5 s con tope de 8 s; al vencer se concatenan los textos y se hace una sola interpretación.',
        transition: 'Cuando el timer vence, el gateway arma el lote y lo envía a ms-ai.'
      }
    },
    {
      id: 'c1-despacho',
      title: 'Despacho del lote a ms-ai',
      lead: 'Al vencer el timer, el gateway consolida los mensajes del contacto en un único payload, le asigna el `correlationId` que tendrá el reclamo y lo envía a ms-ai esperando respuesta.',
      source: 'gateway/src/inbound/inbound.service.ts · ms-ai/src/ai-process',
      steps: [
        { title: 'Consolidar el lote', service: 'gateway', ref: 'gateway/src/inbound/inbound.service.ts:170-213', sig: 'consolidateAndDispatch(contactKey, lastPayload)', does: ['`LRANGE` del buffer, orden por `receivedAt` y textos unidos con salto de línea en `consolidatedText`.', 'Nace el `correlationId` (`crypto.randomUUID()`), que será `Reclamo.correlationId` (`@unique`).', '`MULTI`: guarda `gateway:inbound:dispatch:{ck}` y borra el buffer.'] },
        { title: 'Request/reply NATS con 10 s de timeout', service: 'nats', ref: 'gateway/src/inbound/inbound.service.ts:218-272', sig: "firstValueFrom(natsClient.send('ai.process-inbound-message', aiPayload).pipe(timeout(10000)))", does: ['Éxito: `dispatch-result` con `status: success` (24 h).', 'Error o timeout: responde al ciudadano «Tuvimos un problema procesando tu mensaje…».'] },
        { title: 'ms-ai recibe y valida el payload', service: 'ms-ai', ref: ['ms-ai/src/ai-process/ai-process.controller.ts:15-22', 'ms-ai/src/ai-process/dto/ai-inbound-payload.dto.ts:70'], sig: "@MessagePattern('ai.process-inbound-message') processInboundMessage(@Payload() payload: AiInboundPayloadDto)", does: ['`ValidationPipe` sobre `AiInboundPayloadDto` (`correlationId` con `@IsUUID(4)`).', 'El interceptor de auditoría de ms-ai registra `NATS.ai.process-inbound-message.*`.'] },
        { title: 'Cargar el estado conversacional', service: 'redis', ref: ['ms-ai/src/ai-process/ai-process.service.ts:37-44', 'ms-ai/src/ai-process/ai-process.service.ts:145-153'], sig: 'GET ms-ai:conversation:{contactKey}', does: ['Si no existe: `{ phase: awaiting_identity_and_claim, greeted: false, mensajes: [] }`.', 'TTL `AI_CONVERSATION_TTL_SECONDS` (86400 s).'] }
      ],
      code: {
        ref: 'gateway/src/inbound/inbound.service.ts',
        start: 206,
        hl: [207, 209, 212, 220, 222, 223],
        text: [
          '    // Transacción atómica: guarda el payload y limpia el buffer en un solo comando.',
          '    await client',
          '      .multi()',
          '      .set(this.dispatchKey(contactKey), JSON.stringify(aiPayload), {',
          '        EX: this.contextTtlSeconds,',
          '      })',
          '      .del(this.messagesKey(contactKey))',
          '      .exec();',
          '',
          "    let dispatchStatus: 'success' | 'error' = 'success';",
          '    let channelResponse: unknown;',
          '',
          '    try {',
          '      // Envía el lote a ms-ai y espera la respuesta (timeout: 10s).',
          '      const response = await firstValueFrom(',
          '        this.natsClient',
          "          .send('ai.process-inbound-message', aiPayload)",
          '          .pipe(timeout(10000)),',
          '      );'
        ].join('\n'),
        caption: 'Es `send` (request/reply), no un evento: el gateway espera la respuesta conversacional de ms-ai.'
      },
      notes: {
        say: 'Acá el gateway pasa de un mundo asíncrono, el webhook, a una llamada con respuesta, porque necesita el texto que le va a contestar al ciudadano.',
        points: ['El correlationId acompaña todo el alta y queda guardado en el reclamo.', 'Si ms-ai tarda más de 10 s, el ciudadano recibe un mensaje de error genérico.'],
        q: '¿Puede crearse un reclamo aunque el ciudadano reciba el mensaje de error?',
        a: 'Sí. El timeout corta la espera del gateway, no el trabajo de ms-ai: si la cadena interna supera los 10 s, ms-ai puede terminar el alta igual. Es un límite conocido.',
        transition: 'Dentro de ms-ai, lo primero es decidir qué tipo de mensaje es.'
      }
    },
    {
      id: 'c1-estado',
      title: 'Seguimiento o alta, y selección del estado',
      perSlide: 2,
      lead: 'ms-ai primero descarta que sea una consulta de seguimiento; después elige el handler de la fase actual (patrón State) y convierte los rechazos de seguridad en una respuesta para el ciudadano.',
      source: 'ms-ai/src/ai-process/ai-process.service.ts · ms-ai/src/conversation/states',
      steps: [
        { title: '¿Es seguimiento? (no es alta)', service: 'ms-ai', ref: ['ms-ai/src/ai-process/ai-process.service.ts:46-74', 'ms-ai/src/conversation/conversation-state-support.service.ts:146-300'], sig: 'handleCitizenFollowup(payload, state)', does: ['Actúa solo en WhatsApp si el texto trae `REC-…`, `ESTADO …`, `CONFORME`, `DISCONFORME` o `REABRIR` (detalle en CORE 4).', 'En un mensaje de alta devuelve `null` y el flujo sigue.'] },
        { title: 'Elegir el handler de la fase', service: 'ms-ai', ref: 'ms-ai/src/ai-process/ai-process.service.ts:76-108', sig: 'stateHandlers.find(h => h.canHandle(effectiveState.phase))', does: ['Si todavía no saludó, fuerza `awaiting_identity_and_claim`.', '`BadRequestException` → `input_rejected` con su mensaje; otro error se propaga y el gateway usa el fallback.', 'Al final persiste el estado con `SET … EX 86400`.'] },
        { title: 'AwaitingIdentityAndClaimState', service: 'ms-ai', ref: ['ms-ai/src/conversation/states/awaiting-identity-and-claim.state.ts:22-69', 'ms-ai/src/conversation/conversation-state-support.service.ts:545-558'], sig: 'handle(payload, state): Promise<ConversationStateHandlerResult>', does: ['Pasa a `collecting_claim_data` y marca `greeted`.', 'Si el texto ya parece un reclamo (≥ 15 caracteres con problema y dirección, o identidad y uno de ellos), **delega** en la recolección; si no, da la bienvenida.'] },
        { title: 'CollectingClaimDataState: atajos sin IA', service: 'ms-ai', ref: 'ms-ai/src/conversation/states/collecting-claim-data.state.ts:23-66', sig: "makeMensaje('usuario', text) · saludo · cortesía · intención", does: ['Saludo → `greeting_guidance` con el borrador.', 'Cortesía («ok», «gracias») con borrador completo **reintenta el alta**: es el camino del «listo».', 'Solo intención, sin datos → bienvenida.'] }
      ],
      code: {
        ref: 'ms-ai/src/ai-process/ai-process.service.ts',
        start: 87,
        hl: [87, 88, 97, 99, 102, 106],
        text: [
          '    const handler = this.stateHandlers.find((stateHandler) =>',
          '      stateHandler.canHandle(effectiveState.phase),',
          '    );',
          '',
          '    if (!handler) {',
          '      throw new Error(`No hay handler para la fase ${effectiveState.phase}`);',
          '    }',
          '',
          "    let handled: Awaited<ReturnType<ConversationStateHandler['handle']>>;",
          '    try {',
          '      handled = await handler.handle(payload, effectiveState);',
          '    } catch (error: unknown) {',
          '      if (!(error instanceof BadRequestException)) {',
          '        throw error;',
          '      }',
          '      return this.buildInputRejectedResponse(payload, effectiveState, error);',
          '    }',
          '',
          '    const { state, response } = handled;',
          '    await this.saveConversationState(state);'
        ].join('\n'),
        caption: 'Patrón State: la fase guardada en Redis decide qué clase atiende el mensaje.'
      },
      notes: {
        say: 'La conversación tiene tres fases y cada una es una clase. El servicio no tiene un switch: busca el handler que dice poder atender la fase actual.',
        points: ['Los rechazos de seguridad no son errores técnicos: vuelven como respuesta amable.', 'El estado se persiste después de cada mensaje.'],
        q: '¿Qué ventaja tiene State frente a un switch?',
        a: 'Cada fase encapsula su lógica y sus transiciones; agregar una fase es registrar otra clase en CONVERSATION_STATE_HANDLERS.',
        transition: 'Si hace falta interpretar el texto, entra la IA.'
      }
    },
    {
      id: 'c1-ia',
      title: 'Interpretación: seguridad, OpenAI y fallback',
      perSlide: 3,
      lead: 'Antes de llamar a OpenAI, ms-ai aplica rate limit y cuatro estrategias de validación. La respuesta del modelo se valida contra listas blancas y, si algo falla, un parser por regex toma su lugar.',
      source: 'ms-ai/src/ai-process/ai-interpreter.service.ts · ms-ai/src/ai-process/ai-security.service.ts · ms-ai/src/ai-security/strategies',
      steps: [
        { title: 'Rate limit de interpretación', service: 'redis', ref: ['ms-ai/src/ai-process/ai-interpreter.service.ts:68-79', 'ms-ai/src/ai-process/ai-security.service.ts:73-118'], sig: 'parseClaimText(input, clientId = contactKey, { pendingFields })', does: ['`INCR ai:rate_limit:min:{ck}` (100/min) y `ai:rate_limit:hour:{ck}` (1000/h).', 'Excedido → «Recibí muchos mensajes seguidos…».', 'Si Redis falla, **deja pasar** (fail-open).'] },
        { title: 'Validación de entrada (Strategy)', service: 'ms-ai', ref: ['ms-ai/src/ai-process/ai-security.service.ts:51-67', 'ms-ai/src/ai-security/strategies/prompt-injection.strategy.ts:8-40'], sig: 'InputSecurityStrategy.validate(input, clientId?, context?): void', does: ['`InputLength` (> 2000) → `PromptInjection` (19 regex) → `SensitiveAccess` (21 palabras) → `ClaimKeyword` (≤ 20 caracteres sin palabras clave).', 'La primera que falla lanza `BadRequestException` con un mensaje para el ciudadano.'] },
        { title: 'Circuit breaker y llamada a OpenAI', service: 'openai', ref: ['ms-ai/src/ai-process/ai-interpreter.service.ts:86-98', 'ms-ai/src/ai-process/ai-interpreter.service.ts:254-284'], sig: 'callOpenaiWithTimeout(input)', does: ['Sin `OPENAI_API_KEY` o con el circuito abierto → fallback directo.', '`gpt-4o-mini`, `temperature 0`, `response_format: json_object`; el texto va como mensaje `user`, separado del system prompt.', 'El `AbortController` de 30 s no se pasa a `create()`: rige el timeout del SDK.'] },
        { title: 'System prompt y esquema esperado', service: 'ms-ai', ref: 'ms-ai/src/ai-process/ai-interpreter.service.ts:289-341', sig: 'buildSecureSystemPrompt()', does: ['Solo reclamos de servicios públicos; ante manipulación, `understood: false` y `confidence: 0`.', '10 categorías y prioridad `alta|media|baja`; JSON `{understood, confidence, correo, dni, problema, direccion, categoria, prioridad}`.'] },
        { title: 'Validar la respuesta o caer al fallback', service: 'ms-ai', ref: ['ms-ai/src/ai-process/ai-interpreter.service.ts:100-155', 'ms-ai/src/ai-process/ai-security.service.ts:124-184'], sig: 'validateAiResponse(parsed, input) · parseWithFallback(input, context)', does: ['JSON inválido, categoría fuera de lista o sin datos útiles → regex de correo, DNI, calle y altura (`confidence 0.55`).', 'Tres fallos seguidos abren el circuito **5 minutos**; un éxito lo resetea.'] }
      ],
      code: {
        ref: 'ms-ai/src/ai-process/ai-interpreter.service.ts',
        start: 141,
        hl: [143, 149, 150, 154],
        text: [
          '    } catch (error: unknown) {',
          '      // Incrementar contador de fallos',
          '      this.openaiFailureCount++;',
          '      ',
          '      this.logger.warn(',
          '        `Fallo interpretacion con OpenAI | attempt=${this.openaiFailureCount} | …`,',
          '      );',
          '',
          '      if (this.openaiFailureCount >= this.MAX_FAILURES_BEFORE_FALLBACK) {',
          '        this.openaiDisabledUntil = Date.now() + 300000; // 5 minutos',
          "        this.logger.error('Circuit breaker abierto: OpenAI deshabilitado por 5 minutos');",
          '      }',
          '',
          '      return this.parseWithFallback(sanitized, context);',
          '    }'
        ].join('\n'),
        caption: 'Circuit breaker simple: tres fallos desactivan OpenAI cinco minutos y la interpretación sigue por regex.'
      },
      notes: {
        say: 'La IA está rodeada de controles: antes, estrategias de seguridad; durante, un prompt cerrado y salida JSON; después, validación de la respuesta y un fallback que no depende de OpenAI.',
        points: ['El texto del usuario nunca se mezcla con el system prompt.', 'Si OpenAI cae, el alta sigue funcionando con regex.', 'La línea 146 está abreviada en la diapositiva.'],
        q: '¿Cómo se protege la IA del prompt injection?',
        a: 'Cuatro estrategias previas, entre ellas 19 regex de inyección; el texto va como mensaje user separado; temperature 0 con salida JSON, y la respuesta pasa por una lista blanca antes de usarse.',
        transition: 'Con la interpretación, se completa el borrador.'
      }
    },
    {
      id: 'c1-borrador',
      title: 'Borrador completo, municipio y categoría',
      lead: 'El resultado de la IA se fusiona con el borrador guardado. Si falta algo, se pregunta; si está completo, la fachada resuelve el municipio del canal y verifica que la categoría esté habilitada.',
      source: 'ms-ai/src/conversation/states/collecting-claim-data.state.ts · ms-ai/src/conversation/conversation-state-support.service.ts · ms-auth/src/municipalities',
      steps: [
        { title: 'Fusionar el borrador y decidir', service: 'ms-ai', ref: 'ms-ai/src/conversation/states/collecting-claim-data.state.ts:74-121', sig: 'mergedState = { correo: parsed.correo || state.correo, … }', does: ['`understood = false` o `confidence < 0.35` → `needs_rephrase`.', 'Falta identidad (correo **o** DNI), problema o dirección → `missing_required_data`; si no, `createClaim`.'] },
        { title: 'Resolver el municipio del canal', service: 'ms-ai', ref: ['ms-ai/src/conversation/conversation-state-support.service.ts:560-574', 'ms-ai/src/conversation/conversation-state-support.service.ts:840-857'], sig: 'createClaim(payload, state) · resolveClaimMunicipality()', does: ['`AI_MUNICIPALITY_ID` → `municipalities.config.get` (8 s); exige id coincidente e `isActive`.'] },
        { title: 'ms-auth devuelve el catálogo', service: 'ms-auth', ref: 'ms-auth/src/municipalities/municipalities.service.ts:8-39', sig: 'get(id: string)', does: ['`findUnique` con áreas, categorías, barrios y reglas; inexistente → `NotFoundException`.', 'Usa `country`, `allowedCountries`, `allowedAdminAreas`, `defaultCity` y `categories[]`.'] },
        { title: 'Categoría habilitada', service: 'ms-ai', ref: ['ms-ai/src/conversation/conversation-state-support.service.ts:574-590', 'ms-ai/src/conversation/states/collecting-claim-data.state.ts:147-156'], sig: "categoria = state.categoria || 'otros'", does: ['Debe existir en el catálogo con `isActive`.', 'Si no → `category_not_enabled`: lista las categorías activas y **descarta** problema y categoría del borrador.'] }
      ],
      code: {
        ref: 'ms-ai/src/conversation/states/collecting-claim-data.state.ts',
        start: 74,
        hl: [76, 77, 84, 85, 86],
        text: [
          '    const mergedState: ConversationState = {',
          '      ...withUserMessage,',
          '      correo: parsed.correo || state.correo,',
          '      dni: parsed.dni || state.dni,',
          '      problema: parsed.problema || state.problema,',
          '      direccion: parsed.direccion || state.direccion,',
          '      categoria: parsed.categoria || state.categoria,',
          '      prioridad: parsed.prioridad || state.prioridad,',
          '    };',
          '',
          '    const hasIdentity = Boolean(mergedState.correo || mergedState.dni);',
          '    const hasProblema = Boolean(mergedState.problema);',
          '    const hasDireccion = Boolean(mergedState.direccion);'
        ].join('\n'),
        caption: 'Lo nuevo pisa lo guardado solo si vino: el ciudadano puede completar los datos en varios mensajes.'
      },
      notes: {
        say: 'El borrador se construye mensaje a mensaje. Recién cuando hay identidad, problema y dirección se intenta el alta.',
        points: ['La identidad puede ser correo o DNI.', 'El municipio del canal WhatsApp es fijo por configuración.', 'Si la categoría no está habilitada, se le ofrecen las que sí lo están.'],
        q: '¿Qué pasa si el ciudadano manda los datos en tres mensajes?',
        a: 'Cada mensaje se interpreta y se fusiona con el borrador guardado en Redis; el bot pregunta lo que falta hasta tener identidad, problema y dirección.',
        transition: 'Con el borrador completo, falta ubicar la dirección.'
      }
    },
    {
      id: 'c1-geo',
      title: 'Geocodificación y zona de cobertura',
      lead: 'ms-geo solo traduce la dirección a coordenadas con Google. La validación de que el punto pertenece al municipio la hace ms-ai, comparando localidad, país y provincia con el catálogo.',
      source: 'ms-ai/src/conversation/conversation-state-support.service.ts · ms-geo/src/geo',
      steps: [
        { title: 'Pedir la geocodificación', service: 'ms-ai', ref: 'ms-ai/src/conversation/conversation-state-support.service.ts:812-829', sig: "send('geo.geocode-address', { correlationId, address, country, city }).pipe(timeout(10000))", does: ['`city = defaultCity || name` y `country` salen del catálogo municipal.'] },
        { title: 'ms-geo consulta Google Geocoding', service: 'ms-geo', ref: ['ms-geo/src/geo/geo.controller.ts:15-19', 'ms-geo/src/geo/geo.service.ts:36-123'], sig: 'geocodeAddress(payload: GeocodeAddressDto)', does: ['Sin `GOOGLE_MAPS_API_KEY` → `geocode_unavailable`; sin resultados → `geocode_not_found` (lat/lng 0).', 'Primer resultado → `geocode_ok` con `lat`, `lng`, `formattedAddress` y `addressComponents { country, adminArea, locality }`.', '**No valida cobertura**: solo geocodifica.'] },
        { title: 'Validar la zona de servicio en ms-ai', service: 'ms-ai', ref: ['ms-ai/src/conversation/conversation-state-support.service.ts:594-609', 'ms-ai/src/conversation/conversation-state-support.service.ts:859-879'], sig: 'isWithinServiceArea(geocode, municipality): boolean', does: ['Coordenadas válidas y distintas de (0,0); `locality` normalizada igual a la ciudad del municipio.', 'País en `allowedCountries` y, si están configuradas, provincia o localidad en `allowedAdminAreas`.', 'Falla → `address_out_of_service_area` y se borra la dirección del borrador.'] }
      ],
      code: {
        ref: 'ms-ai/src/conversation/conversation-state-support.service.ts',
        start: 868,
        hl: [873, 874, 875, 876],
        text: [
          '    const country = this.normalizeLocation(components.country);',
          '    const locality = this.normalizeLocation(components.locality);',
          '    const adminArea = this.normalizeLocation(components.adminArea);',
          '    const allowedCountries = municipality.allowedCountries.length',
          '      ? municipality.allowedCountries : [municipality.country];',
          '    return Boolean(locality &&',
          '      locality === this.normalizeLocation(municipality.defaultCity || municipality.name) &&',
          '      allowedCountries.some((item) => this.normalizeLocation(item) === country) &&',
          '      (!municipality.allowedAdminAreas.length || municipality.allowedAdminAreas.some(',
          '        (item) => [locality, adminArea].includes(this.normalizeLocation(item)),',
          '      )));'
        ].join('\n'),
        caption: 'La cobertura se decide con datos del catálogo de ms-auth, no con variables de entorno de ms-geo.'
      },
      notes: {
        say: 'Una aclaración importante: ms-geo no decide la cobertura. Devuelve coordenadas y componentes; quien compara contra el municipio es ms-ai, y en la web el gateway con la misma regla.',
        points: ['La normalización quita tildes y pasa a minúsculas.', 'Si Google no encuentra la dirección, el ciudadano recibe el mensaje de fuera de zona.'],
        q: '¿Dónde se valida que la dirección sea del municipio?',
        a: 'En ms-ai (isWithinServiceArea) para WhatsApp y en el gateway para la web. Ambos comparan locality, country y adminArea de Google contra defaultCity, allowedCountries y allowedAdminAreas del catálogo.',
        transition: 'Con la ubicación validada, se buscan duplicados.'
      }
    },
    {
      id: 'c1-duplicados',
      title: 'Posibles duplicados y envío del alta',
      lead: 'Antes de crear, ms-ai busca reclamos abiertos parecidos a menos de 120 m. No bloquea ni fusiona: adjunta los candidatos y envía `reclamos.create` con la prioridad del catálogo.',
      source: 'ms-ai/src/conversation/conversation-state-support.service.ts:612-763',
      steps: [
        { title: 'Detección asistida de duplicados', service: 'ms-ai', ref: ['ms-ai/src/conversation/conversation-state-support.service.ts:662-711', 'ms-ai/src/conversation/conversation-state-support.service.ts:714-763'], sig: 'findPossibleDuplicates({ correlationId, problema, direccion, lat, lng, categoria, municipalityId })', does: ['Dos `reclamos.find-all` en paralelo (`pendiente` y `en_proceso`, hasta 100 cada uno, 4 s).', 'Descarta otra categoría o más de 120 m; puntaje = 55 % proximidad + 45 % similitud de Jaccard; se queda con los 3 mejores.', 'Si la búsqueda falla devuelve `[]` y el alta sigue.'] },
        { title: 'Enviar reclamos.create', service: 'nats', ref: 'ms-ai/src/conversation/conversation-state-support.service.ts:622-659', sig: "send<CreateReclamoResponse>('reclamos.create', {…}).pipe(timeout(10000))", does: ['`direccion = formattedAddress` de Google; `prioridad = category.defaultPriority || media`: la que sugiere la IA **no** se persiste.', 'Lleva la conversación en `mensajes` y los candidatos en `metadata.posiblesDuplicados`.', 'Timeout o error RPC → `claim_creation_failed`.'] }
      ],
      code: {
        ref: 'ms-ai/src/conversation/conversation-state-support.service.ts',
        start: 737,
        hl: [737, 746, 750, 751, 752],
        text: [
          '    if (distanciaMetros > 120) return null;',
          '',
          '    const sameAddress =',
          '      this.normalizeDuplicateText(input.direccion) ===',
          '      this.normalizeDuplicateText(candidate.direccion);',
          '    const textSimilarity = this.textSimilarity(',
          '      input.problema,',
          '      candidate.problema,',
          '    );',
          '    if (!sameAddress && textSimilarity < 0.18 && distanciaMetros > 25) {',
          '      return null;',
          '    }',
          '',
          '    const proximityScore = Math.max(0, 1 - distanciaMetros / 120);',
          '    const similitud = Math.round(',
          '      (proximityScore * 0.55 + textSimilarity * 0.45) * 100,'
        ].join('\n'),
        caption: 'Distancia Haversine y similitud de palabras: el resultado es un aviso para el operador, no una fusión automática.'
      },
      notes: {
        say: 'La detección de duplicados es asistida: el sistema no decide, avisa. El operador ve en el panel «Posibles duplicados: revisar, no se fusionaron».',
        points: ['Solo se buscan reclamos abiertos de la misma categoría y municipio.', 'Al ciudadano no se le informa.', 'La prioridad la define el municipio, no la IA.'],
        q: '¿Quién define la prioridad: la IA o el municipio?',
        a: 'El municipio: MunicipalityCategory.defaultPriority, o media si no está. La sugerencia de la IA solo queda en la respuesta conversacional.',
        transition: 'El mensaje llega a ms-reclamos, que es quien persiste.'
      }
    },
    {
      id: 'c1-persistencia',
      title: 'Persistencia transaccional en ms-reclamos',
      lead: 'ms-reclamos vuelve a validar el DTO, genera el código de seguimiento y crea reclamo, mensajes e historial en una sola transacción; si el código colisiona, reintenta.',
      source: 'ms-reclamos/src/reclamos',
      steps: [
        { title: 'Recibir y validar CreateReclamoDto', service: 'ms-reclamos', ref: ['ms-reclamos/src/reclamos/reclamos.controller.ts:29-35', 'ms-reclamos/src/reclamos/dto/create-reclamo.dto.ts:42-143'], sig: "@MessagePattern('reclamos.create') create(@Payload() payload: CreateReclamoDto)", does: ['UUIDv4, enums de `canal`, `categoria` y `prioridad`, coordenadas válidas, `problema` ≤ 1000.', 'Un DTO inválido llega al emisor como `Internal server error` (no hay `RpcException`).'] },
        { title: 'Preparar el alta', service: 'ms-reclamos', ref: 'ms-reclamos/src/reclamos/reclamos.service.ts:72-112', sig: 'create(payload: CreateReclamoDto): Promise<ReclamoCrudResponse>', does: ['`mensajes` → nested create `{ origen, texto, creadoEn, metadata }`.', 'Responde `{ reclamoId, trackingCode, status: created, createdAt, data }` y `posiblesDuplicados`.'] },
        { title: 'Transacción con reintento por colisión', service: 'postgres', ref: 'ms-reclamos/src/reclamos/reclamos.service.ts:691-752', sig: 'createWithTrackingCode(payload, mensajesCreate)', does: ['Hasta 5 intentos; cada uno abre `prisma.$transaction(async tx => …)`.', '`tx.reclamo.create` (estado por defecto `pendiente`) + `tx.historialAccion.create({ accion: claim.created })`.', 'P2002 sobre el código → reintenta; cualquier otro error se relanza.'] },
        { title: 'Generar el código de seguimiento', service: 'ms-reclamos', ref: 'ms-reclamos/src/reclamos/reclamos.service.ts:822-846', sig: 'generateTrackingCode(): string · isTrackingCodeUniqueViolation(error)', does: ['`REC-` + últimos 6 caracteres base36 de `Date.now()` + 6 aleatorios, en mayúsculas.', 'Un P2002 por `correlationId` repetido **no** se reintenta: se propaga.'] }
      ],
      code: {
        ref: 'ms-reclamos/src/reclamos/reclamos.service.ts',
        start: 725,
        hl: [725, 728, 736, 740, 744],
        text: [
          '          await tx.historialAccion.create({',
          '            data: {',
          '              reclamoId: created.id,',
          "              accion: 'claim.created',",
          "              origen: 'reclamos',",
          '              estadoNuevo: created.estado,',
          '              metadata: { correlationId: payload.correlationId },',
          '            },',
          '          });',
          '',
          '          return created;',
          '        });',
          '',
          '        return reclamo;',
          '      } catch (error: unknown) {',
          '        if (this.isTrackingCodeUniqueViolation(error)) {',
          '          this.logger.warn(',
          '⋮744',
          '          continue;'
        ].join('\n'),
        caption: 'Reclamo e historial dentro del mismo `tx`: si algo falla no queda nada a medias. (Se omite el texto del log de colisión, líneas 742-743.)'
      },
      notes: {
        say: 'Este es el punto de convergencia de los tres canales. Una transacción interactiva de Prisma crea el reclamo con sus mensajes y la primera fila del historial.',
        points: ['El estado inicial sale del default del schema: pendiente.', 'La unicidad del código la garantiza el índice único de PostgreSQL; el servicio solo reintenta.'],
        q: '¿Cómo garantizan que el código sea único?',
        a: 'Con la restricción @unique de codigo_seguimiento. Si PostgreSQL devuelve P2002 sobre esa columna, se genera otro código y se reintenta, hasta cinco veces.',
        transition: 'Queda devolverle la confirmación al ciudadano.'
      }
    },
    {
      id: 'c1-respuesta',
      title: 'Confirmación al ciudadano y trazabilidad',
      perSlide: 2,
      lead: 'ms-ai cierra la conversación y arma el mensaje con el código; el gateway lo envía por la Graph API de Meta. El alta no emite eventos: la trazabilidad queda en el historial y en la auditoría.',
      source: 'ms-ai/src/conversation · gateway/src/inbound · gateway/src/whatsapp · ms-reclamos/src/reclamos',
      steps: [
        { title: 'Sin evento de dominio en el alta', service: 'ms-reclamos', ref: ['ms-reclamos/src/reclamos/reclamos.service.ts:776-810', 'ms-notifications/src/notifications/notifications.controller.ts:10'], sig: "publishStatusChanged → emit('reclamos.v1.status.changed')", does: ['Solo se invoca en cambios de estado (respuesta ciudadana, reapertura, revisión, nueva visita, cierre, update).', '`create()` no emite nada: no hay notificación de alta.'] },
        { title: 'Cerrar la conversación y armar el mensaje', service: 'ms-ai', ref: ['ms-ai/src/conversation/states/collecting-claim-data.state.ts:166-207', 'ms-ai/src/conversation/conversation-messages.ts:111-126'], sig: 'ConversationMessages.claimCreated(trackingCode, { problema, direccion }, channel)', does: ['Estado final `phase: closed` con `lastTrackingCode`; respuesta `status: claim_created`.', 'Un mensaje posterior lo atiende `ClosedConversationState`: saludo o nuevo reclamo conservando correo y DNI.'] },
        { title: 'Enviar la respuesta por WhatsApp', service: 'meta', ref: ['gateway/src/inbound/inbound.service.ts:378-470', 'gateway/src/whatsapp/whatsapp.service.ts:40-98'], sig: 'emitChannelResponse(payload, response) · sendTextMessage({ phoneNumberId, recipientPhone, message })', does: ['Guarda `gateway:inbound:outbound:{ck}` y toma destinatario y `phoneNumberId` del webhook original.', '`POST graph.facebook.com/{META_API_VERSION}/{phoneNumberId}/messages` con `Bearer META_WHATSAPP_ACCESS_TOKEN`.', 'Si falla, devuelve `null` y solo loguea: el ciudadano no recibe nada aunque el reclamo exista.'] },
        { title: 'Auditoría transversal', service: 'ms-audit', ref: ['gateway/src/audit/audit-logging.interceptor.ts:36-139', 'ms-audit/src/audit/audit.controller.ts:13-24'], sig: "emit('audit.log') → @EventPattern('audit.log') handleAuditEvent", does: ['Gateway: `HTTP.POST…webhooks…SUCCESS`; cada microservicio: `NATS.{subject}.SUCCESS|ERROR`.', 'Por el debounce, la auditoría HTTP solo cubre el POST del webhook; los pasos NATS se auditan en cada servicio.'] }
      ],
      code: {
        ref: 'ms-ai/src/conversation/conversation-messages.ts',
        start: 111,
        hl: [117, 123, 125],
        text: [
          '  claimCreated(',
          '    trackingCode: string,',
          '    data: { problema?: string; direccion?: string },',
          '    channel: ChannelType,',
          '  ): string {',
          '    const details = [',
          '      `Código de seguimiento: ${trackingCode}`,',
          "      data.problema ? `Problema: ${data.problema}` : '',",
          "      data.direccion ? `Dirección: ${data.direccion}` : '',",
          '    ].filter(Boolean);',
          '    const followup =',
          '      channel === ChannelType.WHATSAPP',
          '        ? `Cuando haya novedades te avisamos por acá. También podés escribirme ESTADO ${trackingCode} …`',
          "        : 'Guardá el código para consultar cómo avanza.';",
          '    return `¡Listo! Registramos tu reclamo.\\n\\n${details.join(\'\\n\')}\\n\\n${followup}`;'
        ].join('\n'),
        caption: 'El mensaje final ya invita al seguimiento por WhatsApp (CORE 4). Línea 123 abreviada.'
      },
      notes: {
        say: 'El ciudadano recibe el código en el mismo chat. Desde ahí puede consultar el estado escribiendo ESTADO y el código, que es lo que vemos en CORE 4.',
        points: ['No hay evento de alta: las notificaciones solo existen para cambios de estado.', 'La trazabilidad queda en HistorialAccion y en audit.log, ligada por correlationId.'],
        q: '¿Se notifica el alta por otro medio?',
        a: 'No. create() no emite eventos; la confirmación es la respuesta conversacional o el HTTP 201. Las notificaciones de ms-notifications reaccionan solo a reclamos.v1.status.changed.',
        transition: 'Ahora el canal web.'
      }
    },
    {
      id: 'c1-web-form',
      title: 'Web pública: catálogo, formulario y controles de borde',
      lead: 'El sitio público carga el catálogo del municipio, valida archivos en el navegador y envía un multipart. El gateway limita por IP, valida el DTO y verifica la categoría contra el catálogo.',
      source: 'public-site/app.js · gateway/src/reclamos',
      steps: [
        { title: 'Configuración del cliente', service: 'public-site', ref: ['public-site/index.html:111-123', 'public-site/app.js:1-18'], sig: '<meta name="smartservice-gateway-url"> · #public-claim-form', does: ['Campos: `problema` (≤ 1000), `direccion` (≤ 500), `categoria`, `contacto` (≤ 254) y `evidencias`.', 'Sin meta usa `http://localhost:3000` en local o `location.origin`.'] },
        { title: 'Cargar el catálogo público', service: 'gateway', ref: ['public-site/app.js:59-96', 'gateway/src/reclamos/reclamos.controller.ts:86-90', 'gateway/src/reclamos/reclamos.service.ts:233-245'], sig: "@Public() @Get('public-config') getPublicConfiguration()", does: ['Responde `{ municipality: { id, name, city }, categories: [{ code, name }] }` con categorías activas y permitidas para la web.', 'Si falla, el sitio muestra un botón de reintento.'] },
        { title: 'Enviar el formulario', service: 'public-site', ref: 'public-site/app.js:101-146', sig: "fetch(`${gatewayUrl}/api/reclamos/public`, { method: 'POST', body: FormData })", does: ['Valida en el navegador hasta 3 archivos de 5 MB cada uno.'] },
        { title: 'Entrada HTTP, archivos y DTO', service: 'gateway', ref: ['gateway/src/reclamos/reclamos.controller.ts:63-84', 'gateway/src/reclamos/dto/public-claim-submission.dto.ts:9-36'], sig: "@Public() @Post('public') @UseInterceptors(FilesInterceptor('evidencias', 3, { limits: { files: 3, fileSize: 5 MB } }))", does: ['Multer en memoria: más de 5 MB → **413**; más de 3 archivos → **400**.', '`contacto` debe ser correo o teléfono de 8 a 15 dígitos; la web no pide DNI.', 'IP del cliente: `request.ip` (respeta un salto de proxy).'] },
        { title: 'Rate limit por IP (fail-closed)', service: 'redis', ref: 'gateway/src/reclamos/reclamos.service.ts:268-299', sig: 'checkIpRateLimit(purpose, clientIp, maxRequests, windowSeconds)', does: ['`INCR smartservice:public-claims:ratelimit:{sha256(ip)}`: la IP se guarda hasheada; 5 por hora.', 'Excedido → **429**; Redis caído → **503**.'] },
        { title: 'Municipio del canal y categoría', service: 'ms-auth', ref: ['gateway/src/reclamos/reclamos.service.ts:103-112', 'gateway/src/reclamos/reclamos.service.ts:247-266'], sig: "request('municipalities.config.get', { data: { id: PUBLIC_MUNICIPALITY_ID } })", does: ['Municipio inexistente o inactivo → **503** «El municipio del canal web no esta disponible.».', 'Categoría no activa o no permitida en la web → **400**.'] }
      ],
      code: {
        ref: 'gateway/src/reclamos/reclamos.controller.ts',
        start: 63,
        hl: [63, 64, 67, 68, 81],
        text: [
          '  @Public()',
          "  @Post('public')",
          '  @HttpCode(HttpStatus.CREATED)',
          '  @UseInterceptors(',
          "    FilesInterceptor('evidencias', 3, {",
          '      limits: { files: 3, fileSize: 5 * 1024 * 1024 },',
          '    }),',
          '  )',
          '⋮74',
          '  createPublic(',
          '    @Body() payload: PublicClaimSubmissionDto,',
          '    @Req() request: Request,',
          '    @UploadedFiles() evidencias?: EvidenceUploadFile[],',
          '  ) {',
          '    return this.reclamosService.createPublic(',
          '      payload,',
          "      request.ip || request.socket.remoteAddress || 'unknown',",
          '      evidencias ?? [],'
        ].join('\n'),
        caption: 'Endpoint público: sin JWT, con límites de archivos en Multer y validación del DTO global. (Se omite el `@ApiOperation` de las líneas 71-73.)'
      },
      notes: {
        say: 'El canal web confía menos que WhatsApp: no hay firma de Meta. Por eso el primer control es el rate limit por IP, y si Redis no está disponible, el gateway prefiere rechazar.',
        points: ['El navegador valida tamaño y cantidad, pero el servidor lo vuelve a validar.', 'El catálogo del municipio público sale de PUBLIC_MUNICIPALITY_ID.'],
        q: '¿Por qué el rate limit web falla cerrado y el de la IA falla abierto?',
        a: 'El endpoint web es público y anónimo: sin Redis no hay forma de frenar abuso, así que responde 503. En ms-ai el canal ya pasó la firma de Meta y priorizar la atención es más razonable.',
        transition: 'Superados los controles, se geocodifica y se crea.'
      }
    },
    {
      id: 'c1-web-alta',
      title: 'Web pública: geocodificación, evidencias y alta',
      lead: 'El gateway geocodifica, valida la cobertura con la misma regla que ms-ai, sube las evidencias a S3 y envía `reclamos.create`; si el alta falla, borra lo subido.',
      source: 'gateway/src/reclamos/reclamos.service.ts · gateway/src/reclamos/evidence-storage.service.ts',
      steps: [
        { title: 'Geocodificar', service: 'ms-geo', ref: 'gateway/src/reclamos/reclamos.service.ts:114-144', sig: "request('geo.geocode-address', { correlationId, address, city, country })", does: ['El `correlationId` lo genera el gateway (`randomUUID()`).', '`geocode_unavailable` → **503**; otro estado no ok → **400** «No pudimos validar la direccion ingresada.».'] },
        { title: 'Cobertura en el gateway', service: 'gateway', ref: ['gateway/src/reclamos/reclamos.service.ts:146-171', 'gateway/src/reclamos/reclamos.service.ts:301-307'], sig: "normalizeLocation(value) · NFD + toLocaleLowerCase('es-AR')", does: ['Misma regla que ms-ai: localidad, país, provincias configuradas y coordenadas válidas.', 'Fuera de zona → **400** «La direccion no pertenece a la localidad habilitada.».'] },
        { title: 'Normalizar el contacto', service: 'gateway', ref: 'gateway/src/reclamos/reclamos.service.ts:173-177', sig: "isEmail = contacto.includes('@')", does: ['Email en minúsculas o teléfono solo con dígitos.', '`contactKey = web:email:…` o `web:phone:…`.'] },
        { title: 'Subir evidencias a S3', service: 's3', ref: ['gateway/src/reclamos/evidence-storage.service.ts:60-112', 'gateway/src/reclamos/evidence-storage.service.ts:149-235'], sig: 'storeEvidence(municipalityId, correlationId, files): Promise<StoredEvidence[]>', does: ['Tipo por **magic bytes** (PNG, JPEG, WebP, MP4, PDF), no por extensión; nombre normalizado y truncado a 160.', 'Clave `evidencias/{municipalityId}/{correlationId}/{uuid}.{ext}`; sin configuración S3 → **503**.', 'Si una subida falla, borra las anteriores y responde **503**.'] },
        { title: 'Enviar reclamos.create', service: 'nats', ref: ['gateway/src/reclamos/reclamos.service.ts:188-206', 'gateway/src/reclamos/reclamos.service.ts:363-377'], sig: "request('reclamos.create', { canal: 'web', …, metadata: { source: 'public-web', evidencias } })", does: ['`prioridad = category.defaultPriority || media`; `correo` solo si el contacto es email.', 'En ms-reclamos se repite la persistencia transaccional (sin `mensajes`).'] },
        { title: 'Compensación', service: 's3', ref: 'gateway/src/reclamos/reclamos.service.ts:207-218', sig: 'evidenceStorage.deleteEvidence(storedEvidence)', does: ['Si `reclamos.create` falla, borra las evidencias y relanza el error.', 'Si no vuelve `trackingCode`, borra y responde **502**.'] },
        { title: 'Mapear errores RPC a HTTP', service: 'gateway', ref: 'gateway/src/reclamos/reclamos.service.ts:379-410', sig: 'mapRpcError(error): HttpException', does: ['`HttpException` se respeta; un objeto con `statusCode` se convierte; «no se encontr…» → 404.', 'Lo demás → **502**; un timeout produce «Timeout has occurred».'] },
        { title: 'Respuesta y pantalla', service: 'public-site', ref: ['gateway/src/reclamos/reclamos.service.ts:220-225', 'public-site/app.js:121-146'], sig: "201 { status: 'created', trackingCode, createdAt, message }", does: ['El sitio muestra «Reclamo registrado» y el código de seguimiento.', 'El seguimiento posterior es `POST /api/reclamos/seguimiento` (CORE 4).'] }
      ],
      code: {
        ref: 'gateway/src/reclamos/reclamos.service.ts',
        start: 188,
        hl: [189, 199, 204, 207, 208, 214],
        text: [
          '    try {',
          "      claim = await this.request('reclamos.create', {",
          '        correlationId,',
          "        contactKey: `web:${isEmail ? 'email' : 'phone'}:${normalizedContact}`,",
          "        canal: 'web',",
          '⋮199',
          "        prioridad: category.defaultPriority || 'media',",
          '⋮204',
          '          ...(storedEvidence.length > 0 ? { evidencias: storedEvidence } : {}),',
          '        },',
          '      });',
          '    } catch (error: unknown) {',
          '      await this.evidenceStorage.deleteEvidence(storedEvidence);',
          '      throw error;',
          '    }',
          '',
          '    const trackingCode = claim.trackingCode || claim.codigoSeguimiento;',
          '    if (!trackingCode) {',
          '      await this.evidenceStorage.deleteEvidence(storedEvidence);'
        ].join('\n'),
        caption: 'Acción compensatoria (estilo saga): S3 no participa de la transacción, entonces se deshace a mano. (Se omiten correo, problema, dirección, coordenadas, categoría y parte de `metadata`, líneas 193-198 y 200-203.)'
      },
      notes: {
        say: 'La web replica en el gateway las validaciones que en WhatsApp hace ms-ai, y suma las evidencias. Como S3 no es transaccional, si el alta falla se borran los archivos.',
        points: ['El tipo de archivo se detecta por contenido, no por extensión.', 'Las evidencias se descargan después con URL firmada de 300 s.'],
        q: '¿Qué pasa si se sube la evidencia pero falla el alta?',
        a: 'El catch de createPublic llama a deleteEvidence con lo que se subió y relanza el error: no quedan archivos huérfanos en S3.',
        transition: 'Por último, el alta administrativa.'
      }
    },
    {
      id: 'c1-admin',
      title: 'Alta administrativa y visualización en el panel',
      lead: 'Una request con JWT pasa los tres guards; el gateway inyecta municipio y área del token y envía `reclamos.create`. El panel no tiene formulario de alta: lista, muestra detalle, evidencias e historial.',
      source: 'gateway/src/reclamos · gateway/src/common/guards · admin-dashboard/src',
      steps: [
        { title: 'Endpoint protegido', service: 'gateway', ref: ['gateway/src/reclamos/reclamos.controller.ts:44-61', 'gateway/src/auth/jwt.strategy.ts:8-43'], sig: "@Roles('ADMIN', 'AGENT') @Permissions('MANAGE_RECLAMOS') @Post() create(@Body() payload, @Req() request)", does: ['JWT de header Bearer o cookie `access_token`.', 'Rol: alcanza **uno** (403 «Forbidden resource»); permisos: **todos** (403 «No tenés permisos suficientes»).'] },
        { title: 'DTO administrativo', service: 'gateway', ref: 'gateway/src/reclamos/dto/create-reclamo.dto.ts:19-150', sig: 'CreateReclamoDto (gateway)', does: ['Mismos campos que ms-reclamos, **sin** `municipalityId` ni `areaId`: enviarlos da 400.', 'El cliente aporta `lat`, `lng` y `correlationId`; no hay geocodificación, IA, catálogo ni duplicados.'] },
        { title: 'Alcance territorial', service: 'gateway', ref: 'gateway/src/reclamos/reclamos.controller.ts:277-298', sig: 'getTerritorialScope(user: JwtUser)', does: ['ADMIN sin municipio → `{}` y el reclamo queda con `municipalityId = null`.', 'Usuario sin municipio o AGENT sin área → **403**; si no, `{ municipalityId, areaId? }`.'] },
        { title: 'Envío y persistencia', service: 'ms-reclamos', ref: 'gateway/src/reclamos/reclamos.service.ts:45-47', sig: "create(payload) → request('reclamos.create', payload)", does: ['Misma transacción de ms-reclamos; la respuesta vuelve tal cual con **201**.'] },
        { title: 'El panel es solo proxy y visualización', service: 'admin', ref: ['admin-dashboard/src/app/api/reclamos/route.ts:3-9', 'admin-dashboard/src/lib/gateway-auth-proxy.ts:1-70'], sig: 'proxyGatewayAuth(request, /api/reclamos)', does: ['Reenvía GET y POST con cookies a `SMARTSERVICE_GATEWAY_URL`.', 'El servicio del frontend no tiene método `create` ni formulario de alta.'] },
        { title: 'Ver el reclamo recién creado', service: 'admin', ref: ['admin-dashboard/src/components/reclamos-panel.tsx:44-54', 'gateway/src/reclamos/reclamos.service.ts:49-94'], sig: 'GET /api/reclamos · /:id · /:id/history', does: ['Listado de a 20 con `evidenciasCount`; el detalle firma una URL S3 de **300 s** por evidencia.', 'El historial muestra `claim.created` como «Reclamo creado» y, si hay, «Posibles duplicados: revisar, no se fusionaron».'] }
      ],
      code: {
        ref: 'gateway/src/reclamos/reclamos.controller.ts',
        start: 44,
        hl: [44, 45, 46, 57, 58, 59],
        text: [
          "  @Roles('ADMIN', 'AGENT')",
          "  @Permissions('MANAGE_RECLAMOS')",
          '  @Post()',
          '  @HttpCode(HttpStatus.CREATED)',
          "  @ApiOperation({ summary: 'Alta administrativa de reclamo con alcance territorial autenticado' })",
          '  @ApiResponse({',
          '    status: HttpStatus.CREATED,',
          "    description: 'Reclamo creado correctamente',",
          '  })',
          '  create(',
          '    @Body() payload: CreateReclamoDto,',
          '    @Req() request: Request & { user: JwtUser },',
          '  ) {',
          '    return this.reclamosService.create({',
          '      ...payload,',
          '      ...this.getTerritorialScope(request.user),',
          '    });',
          '  }'
        ].join('\n'),
        caption: 'El spread del ámbito va después del payload: el municipio del token pisa cualquier valor del cliente.'
      },
      notes: {
        say: 'El alta administrativa es la más simple: no interpreta ni geocodifica. Lo que importa es que el municipio y el área los impone el token.',
        points: ['La política de acceso se declara con decoradores sobre el endpoint.', 'El panel visualiza; para crear se usa la API.'],
        q: '¿Puede un operador crear un reclamo en otro municipio?',
        a: 'No. El DTO no acepta municipalityId (forbidNonWhitelisted da 400) y el gateway inyecta el del JWT con getTerritorialScope.',
        transition: 'Con los tres caminos recorridos, los contratos.'
      }
    }
  ],

  tables: [
    {
      id: 'canales',
      title: 'Los tres caminos lado a lado',
      subtitle: 'Mismo destino (`reclamos.create`), controles distintos según el canal.',
      columns: ['Aspecto', 'WhatsApp', 'Web pública', 'Alta administrativa'],
      perSlide: 9,
      source: 'trace CORE 1 §2.A, §2.B, §2.C',
      rows: [
        ['Autenticación del origen', 'Firma HMAC de Meta', 'Pública, rate limit 5/h por IP', 'JWT + rol + `MANAGE_RECLAMOS`'],
        ['Interpretación', 'OpenAI + fallback regex', 'Campos del formulario', 'JSON del cliente'],
        ['Identidad', 'Correo o DNI', 'Correo o teléfono', 'La que envíe el cliente'],
        ['Municipio', '`AI_MUNICIPALITY_ID`', '`PUBLIC_MUNICIPALITY_ID`', 'Del JWT'],
        ['Geocodificación y cobertura', 'ms-geo + ms-ai', 'ms-geo + gateway', 'No (lat/lng del cliente)'],
        ['Posibles duplicados', 'Sí, top 3 a ≤ 120 m', 'No', 'No'],
        ['Evidencias', 'No (se descartan imágenes)', 'Hasta 3 en S3', 'No'],
        ['Prioridad', '`defaultPriority` del catálogo', '`defaultPriority` del catálogo', 'La que envíe el cliente'],
        ['Confirmación', 'Mensaje de WhatsApp con código', 'HTTP 201 con código', 'HTTP 201 con el reclamo']
      ],
      notes: { say: 'Esta tabla resume las diferencias. El destino es el mismo, pero cada canal tiene su nivel de confianza y por eso sus propios controles.', points: ['Solo WhatsApp busca duplicados.', 'Solo la web guarda evidencias en el alta.'] }
    },
    {
      id: 'subjects',
      title: 'Subjects NATS del alta',
      subtitle: '`send` espera respuesta con timeout; `emit` es un evento sin respuesta.',
      columns: ['Subject', 'Tipo', 'Emisor', 'Receptor · timeout'],
      mono: [0, 2],
      perSlide: 9,
      source: 'gateway/src/inbound · gateway/src/reclamos · ms-ai/src/conversation · ms-reclamos/src/reclamos',
      rows: [
        ['ai.process-inbound-message', 'send', 'gateway inbound.service.ts:222', 'ms-ai · 10 s'],
        ['municipalities.config.get', 'send', 'ms-ai support:845 · gateway reclamos.service.ts:251', 'ms-auth · 8 s / 10 s'],
        ['geo.geocode-address', 'send', 'ms-ai support:826 · gateway reclamos.service.ts:115', 'ms-geo · 10 s'],
        ['reclamos.find-all', 'send', 'ms-ai support:679 (×2, duplicados)', 'ms-reclamos · 4 s'],
        ['reclamos.create', 'send', 'ms-ai support:624 · gateway reclamos.service.ts:46 y :189', 'ms-reclamos · 10 s'],
        ['reclamos.find-one · reclamos.history', 'send', 'gateway reclamos.service.ts:67 / :328', 'ms-reclamos · 10 s'],
        ['reclamos.whatsapp-tracking · citizen.response · citizen.reopen', 'send', 'ms-ai support:138, 387, 404', 'ms-reclamos · 8 s (CORE 4)'],
        ['audit.log', '**emit**', 'interceptores de gateway y de cada ms', 'ms-audit'],
        ['reclamos.v1.status.changed', '**emit**', 'ms-reclamos reclamos.service.ts:776-810', 'ms-notifications · **no en el alta**']
      ],
      note: 'La documentación describe `ai.process-inbound-message` y `reclamos.create` como pub/sub; en el código son `send` (request/reply).',
      notes: { say: 'Todo el alta es request/reply: cada paso necesita la respuesta del anterior. Los únicos eventos son la auditoría y el cambio de estado, que no ocurre en el alta.', points: ['La suma de timeouts internos de ms-ai puede superar los 10 s del gateway.'] }
    },
    {
      id: 'redis',
      title: 'Claves Redis del alta',
      subtitle: 'Idempotencia, buffer de mensajes, estado conversacional y límites de tasa.',
      columns: ['Clave', 'TTL / límite', 'Propósito'],
      mono: [0],
      perSlide: 7,
      source: 'gateway/src/webhooks/handlers · gateway/src/inbound · ms-ai/src/ai-process · gateway/src/reclamos/reclamos.service.ts',
      rows: [
        ['gateway:webhook:webhook:dedup:{wamid}', '3600 s', 'Reintentos de Meta (`SET NX`)'],
        ['gateway:webhook:webhook:ratelimit:{wabaId}', '60 s · máx 120', 'Rate limit por cuenta WABA'],
        ['gateway:inbound:idempotency:{canal}:{id}', '86400 s', 'Idempotencia por mensaje (`SET NX`)'],
        ['gateway:inbound:context:{ck}', '86400 s', 'Contexto del contacto y `messageCount`'],
        ['gateway:inbound:messages:{ck}', '86400 s · 20 elementos', 'Buffer previo al debounce; se borra al despachar'],
        ['gateway:inbound:dispatch:{ck} · dispatch-result:{ck}', '86400 s', 'Último lote enviado y resultado de ms-ai'],
        ['gateway:inbound:outbound:{ck}', '86400 s', 'Último mensaje saliente'],
        ['ms-ai:conversation:{ck}', '86400 s', 'Fase, borrador y mensajes de la conversación'],
        ['ai:rate_limit:min:{ck} · ai:rate_limit:hour:{ck}', '60 s · 100 / 3600 s · 1000', 'Rate limit de interpretación (fail-open)'],
        ['smartservice:public-claims:ratelimit:{sha256(ip)}', '3600 s · máx 5', 'Alta web (fail-closed)']
      ],
      note: 'El debounce **no** está en Redis: son `Map` en memoria del gateway (`debounce-dispatch-webhook.handler.ts:14-15`).',
      notes: { say: 'Redis sostiene la parte conversacional: deduplicación, buffer y estado. Ningún dato definitivo del reclamo vive en Redis.', points: ['Las IP se guardan hasheadas.', 'El estado de la conversación dura 24 h.'] }
    },
    {
      id: 'modelo',
      title: 'Qué se escribe en PostgreSQL',
      subtitle: 'Tabla `reclamos` y sus hijas en la base `smartservice_reclamos`.',
      columns: ['Campo / tabla', 'Restricción', 'Valor en el alta'],
      mono: [0],
      perSlide: 7,
      source: 'ms-reclamos/prisma/schema.prisma:13-181',
      rows: [
        ['codigoSeguimiento', '`@unique`', '`REC-` + 12 caracteres base36'],
        ['correlationId', '`@unique`', 'UUID del gateway (inbound o web) o del cliente admin'],
        ['contactKey · canal', '`Canal`: whatsapp, web, email, instagram, facebook, manual, other', '`whatsapp:phone:…`, `web:email:…`, `web:phone:…`'],
        ['categoria · prioridad', 'Enums de 10 y 3 valores', 'Catálogo municipal; prioridad `defaultPriority`'],
        ['lat · lng · direccion', 'Float · String', 'Coordenadas y `formattedAddress` de Google'],
        ['municipalityId · areaId', '`String?` · índice compuesto', 'Del catálogo del canal o del JWT'],
        ['estado', '`@default(pendiente)`', '**pendiente**'],
        ['metadata', '`Json?`', 'WhatsApp: geocodificación y `posiblesDuplicados`; web: `source` y `evidencias`'],
        ['historial_acciones', '`onDelete: Cascade`', '1 fila `claim.created`, `origen: reclamos`, `estadoNuevo: pendiente`'],
        ['mensajes_historial', '`origen`: usuario, asistente', 'La conversación de WhatsApp; vacío en web y admin']
      ],
      note: 'No se tocan en el alta: `RevisionResolucion`, `NuevaVisita`, `RespuestaCiudadana`, `Reapertura`.',
      notes: { say: 'Este es el resultado persistido. Tres tablas en una transacción: el reclamo, su historial y, en WhatsApp, la conversación.', points: ['El estado inicial lo fija el schema.', 'La prioridad no la decide la IA.'] }
    },
    {
      id: 'config',
      title: 'Configuración que condiciona el alta',
      subtitle: 'Solo nombres y valores por defecto del código; los secretos no se muestran.',
      columns: ['Variable', 'Por defecto', 'Efecto si falta o cambia'],
      mono: [0],
      perSlide: 7,
      source: 'gateway/src · ms-ai/src · ms-geo/src · .env.example',
      rows: [
        ['META_WHATSAPP_APP_SECRET', '—', 'Sin ella el webhook responde **503**'],
        ['META_WHATSAPP_ACCESS_TOKEN', '—', 'Sin ella no se envían respuestas por WhatsApp'],
        ['META_WHATSAPP_RESPONSE_DEBOUNCE_MS · _MAX_ACCUMULATION_MS', '2500 · 8000', 'Ventana de agrupación de mensajes'],
        ['INBOUND_MIN_DEBOUNCE_MS · _WHATSAPP_MS', '800 · 2000', 'Mínimo de debounce por canal'],
        ['AI_MUNICIPALITY_ID', '—', 'Sin ella las altas por WhatsApp fallan con error técnico'],
        ['PUBLIC_MUNICIPALITY_ID', '—', 'Sin ella la web responde **503**'],
        ['OPENAI_API_KEY · OPENAI_MODEL', '— · gpt-4o-mini', 'Sin clave se usa solo el fallback regex'],
        ['AI_RATE_LIMIT_PER_MIN · _PER_HOUR · AI_MAX_INPUT_LENGTH', '100 · 1000 · 2000', 'Límites de la IA'],
        ['GOOGLE_MAPS_API_KEY', '—', 'Sin ella: `geocode_unavailable`'],
        ['S3_ENDPOINT · S3_REGION · S3_BUCKET · S3_ACCESS_KEY_ID · S3_SECRET_ACCESS_KEY', '—', 'Sin ellas, alta web con archivos → **503**'],
        ['WEBHOOK_DEDUP_TTL_SECONDS · WEBHOOK_RATE_LIMIT_MAX · _WINDOW_SECONDS', '3600 · 120 · 60', 'Dedup y rate limit del webhook']
      ],
      note: '`GEO_ALLOWED_COUNTRIES`, `GEO_ALLOWED_ADMIN_AREAS`, `PUBLIC_MUNICIPALITY_NAME` y `PUBLIC_COUNTRY` existen en archivos de ejemplo pero el código de producción no las usa: la cobertura sale del catálogo.',
      notes: { say: 'Gran parte del comportamiento del alta depende de configuración. Las tres críticas son el secreto de Meta y los dos identificadores de municipio por canal.', points: ['La cobertura no depende de variables de entorno sino del catálogo de ms-auth.'] }
    }
  ],

  stateMachines: [
    {
      id: 'cadena',
      title: 'Las dos cadenas del gateway',
      subtitle: 'Webhook (fila superior) y pipeline inbound (fila media); cada eslabón puede cortar.',
      width: 1000,
      height: 520,
      source: 'gateway/src/webhooks/webhooks.service.ts:30-47 · gateway/src/inbound/inbound.service.ts:77-107',
      nodes: [
        { id: 'meta', label: 'POST de Meta', sub: 'rawBody + firma', x: 110, y: 80, w: 190, tone: 'start' },
        { id: 'sig', label: 'Firma HMAC', sub: 'SignatureValidation', x: 340, y: 80, w: 200 },
        { id: 'dup', label: 'Dedup wamid', sub: 'DuplicateMessage', x: 580, y: 80, w: 200 },
        { id: 'rl', label: 'Rate limit', sub: 'RateLimit · WABA', x: 830, y: 80, w: 200 },
        { id: 'disp', label: 'Dispatch', sub: 'text · button', x: 830, y: 270, w: 200 },
        { id: 'san', label: 'Sanitize', sub: 'contactKey', x: 580, y: 270, w: 200 },
        { id: 'idem', label: 'Idempotency', sub: 'SET NX 24 h', x: 340, y: 270, w: 200 },
        { id: 'pers', label: 'PersistContext', sub: 'MULTI · LPUSH', x: 110, y: 270, w: 200 },
        { id: 'deb', label: 'Debounce', sub: 'Map en memoria', x: 110, y: 450, w: 200 },
        { id: 'ai', label: 'ms-ai', sub: 'ai.process-inbound-message', x: 470, y: 450, w: 260, tone: 'end' },
        { id: 'ok', label: '200 a Meta', sub: 'accepted_buffered', x: 830, y: 450, w: 200, tone: 'end' }
      ],
      edges: [
        { from: 'meta', to: 'sig', label: '' },
        { from: 'sig', to: 'dup', label: '' },
        { from: 'dup', to: 'rl', label: '' },
        { from: 'rl', to: 'disp', label: 'receiveMessage', lx: 70 },
        { from: 'disp', to: 'san', label: '' },
        { from: 'san', to: 'idem', label: '' },
        { from: 'idem', to: 'pers', label: '' },
        { from: 'pers', to: 'deb', label: 'scheduleDebounce', lx: 80 },
        { from: 'deb', to: 'ai', label: 'timer vence' },
        { from: 'deb', to: 'ok', label: 'responde ya', curve: 90, ly: 40, dashed: true }
      ],
      list: [
        { title: 'Firma', text: 'Inválida o ausente → **403**; sin secreto → **503**.', ref: 'gateway/src/webhooks/handlers/signature-validation.handler.ts:44-75' },
        { title: 'Duplicado', text: 'Todos los wamid ya vistos → 200 `accepted_duplicate`.', ref: 'gateway/src/webhooks/handlers/duplicate-message.handler.ts:53-61' },
        { title: 'Rate limit', text: 'Más de 120 en 60 s → 200 `rate_limited`; el mensaje se pierde.', ref: 'gateway/src/webhooks/handlers/rate-limit.handler.ts:46-57' },
        { title: 'Sin texto', text: 'Solo estados o multimedia → 200 `accepted_ignored`.', ref: 'gateway/src/webhooks/handlers/dispatch.handler.ts:83-97' },
        { title: 'Idempotencia', text: 'Mismo `externalMessageId` → 200 `accepted_duplicate`.', ref: 'gateway/src/inbound/handlers/idempotency-webhook.handler.ts:29-39' }
      ],
      notes: { say: 'Este diagrama junta las dos cadenas. Arriba, la del webhook, con controles de seguridad; en el medio, la del inbound, con normalización y agrupación. La respuesta a Meta sale antes de que trabaje ms-ai.', points: ['Ocho eslabones, cada uno con una sola responsabilidad.', 'Las salidas tempranas responden 200 salvo la firma.'] }
    },
    {
      id: 'conversacion',
      title: 'Máquina de estados de la conversación',
      subtitle: 'Tres fases persistidas en Redis; cada respuesta lleva un `status` que explica qué pasó.',
      width: 1000,
      height: 520,
      source: 'ms-ai/src/conversation/states/*.ts · ms-ai/src/ai-process/types/conversation-state.type.ts:7-10',
      nodes: [
        { id: 'ini', label: 'Sin estado', sub: 'buildInitialState', x: 90, y: 410, w: 160, tone: 'start' },
        { id: 'await', label: 'Esperando datos', sub: 'awaiting_identity_and_claim', x: 420, y: 410, w: 240 },
        { id: 'coll', label: 'Recolectando', sub: 'collecting_claim_data', x: 420, y: 150, w: 250 },
        { id: 'rej', label: 'input_rejected', sub: 'misma fase', x: 110, y: 150, w: 190, tone: 'warn' },
        { id: 'create', label: 'createClaim', sub: 'catálogo · geo · duplicados', x: 810, y: 150, w: 250 },
        { id: 'closed', label: 'Cerrada', sub: 'closed · lastTrackingCode', x: 810, y: 410, w: 250, tone: 'end' }
      ],
      edges: [
        { from: 'ini', to: 'await', label: 'primer mensaje', ly: -12 },
        { from: 'await', to: 'coll', label: 'saludo o delega', lx: 80 },
        { from: 'coll', to: 'coll', label: 'faltan datos · reformular' },
        { from: 'coll', to: 'rej', label: 'Strategy', dashed: true, ly: -12 },
        { from: 'coll', to: 'create', label: 'datos completos', ly: -12 },
        { from: 'create', to: 'coll', label: 'zona · categoría · fallo', dashed: true, curve: -80, ly: 44 },
        { from: 'create', to: 'closed', label: 'claim_created', lx: 70 },
        { from: 'closed', to: 'coll', label: 'nuevo reclamo', dashed: true, lx: 20, ly: 20 }
      ],
      list: [
        { title: 'needs_rephrase', text: 'La IA no entendió o `confidence < 0.35`.' },
        { title: 'missing_required_data', text: 'Falta identidad, problema o dirección.' },
        { title: 'category_not_enabled', text: 'Se ofrecen las categorías activas.' },
        { title: 'address_out_of_service_area', text: 'Fuera de la ciudad; se pide otra dirección.' },
        { title: 'claim_creation_failed', text: 'Error técnico; un «listo» reintenta.' },
        { title: 'claim_created', text: 'Código de seguimiento al ciudadano.' }
      ],
      notes: { say: 'La conversación tiene tres fases y varios resultados posibles por mensaje. El borrador sobrevive a los errores: un ciudadano puede corregir la dirección o decir listo para reintentar.', points: ['Los rechazos de seguridad no cambian la fase.', 'Después de un alta, un nuevo mensaje arranca otro borrador conservando correo y DNI.'] }
    }
  ],

  patternsLead: 'Cada patrón tiene una clase concreta en el código: se puede abrir y mostrar.',
  patterns: [
    { name: 'Chain of Responsibility (webhook)', kind: 'Comportamiento', classes: 'SignatureValidationHandler → DuplicateMessageHandler → RateLimitHandler → DispatchHandler', ref: 'gateway/src/webhooks/webhooks.service.ts:30-47', why: 'Cada control de seguridad o de tráfico es independiente y puede cortar con `context.stopped`.' },
    { name: 'Template Method + Chain (inbound)', kind: 'Comportamiento', classes: 'AbstractWebhookHandler.handle() / process() · Sanitize → Idempotency → PersistContext → DebounceDispatch', ref: 'gateway/src/inbound/handlers/abstract-webhook.handler.ts:17-28', why: 'La base fija el encadenamiento y el corte; cada etapa implementa solo su paso.' },
    { name: 'Strategy', kind: 'Comportamiento', classes: 'InputLength · PromptInjection · SensitiveAccess · ClaimKeyword', ref: 'ms-ai/src/ai-process/ai-process.module.ts:43-62', why: 'Reglas de validación intercambiables, inyectadas por DI sin tocar `AiSecurityService`.' },
    { name: 'State', kind: 'Comportamiento', classes: 'AwaitingIdentityAndClaimState · CollectingClaimDataState · ClosedConversationState', ref: 'ms-ai/src/ai-process/ai-process.service.ts:87-97', why: 'El comportamiento depende de la fase persistida en Redis; agregar una fase es registrar una clase.' },
    { name: 'Facade', kind: 'Estructural', classes: 'ConversationStateSupportService', ref: 'ms-ai/src/conversation/conversation-state-support.service.ts:560-659', why: 'Oculta a los estados la orquestación NATS: municipio, geo, duplicados, alta y seguimiento.' },
    { name: 'Circuit Breaker + Fallback', kind: 'Resiliencia', classes: 'AiInterpreterService (openaiFailureCount, openaiDisabledUntil, parseWithFallback)', ref: 'ms-ai/src/ai-process/ai-interpreter.service.ts:141-155', why: 'Si OpenAI falla tres veces, se desactiva cinco minutos y se interpreta por regex.' },
    { name: 'Adapter de proveedores externos', kind: 'Estructural', classes: 'WhatsappService · GeoService · EvidenceStorageService', ref: 'gateway/src/whatsapp/whatsapp.service.ts:40-98', why: 'Graph API, Google y S3 quedan detrás de interfaces propias.' },
    { name: 'Unit of Work', kind: 'Persistencia', classes: 'prisma.$transaction(async tx => …)', ref: 'ms-reclamos/src/reclamos/reclamos.service.ts:699-736', why: 'Reclamo, mensajes e historial se crean de forma atómica.' },
    { name: 'Retry por colisión', kind: 'Resiliencia', classes: 'createWithTrackingCode + isTrackingCodeUniqueViolation', ref: 'ms-reclamos/src/reclamos/reclamos.service.ts:695-751', why: 'Unicidad del código sin coordinación previa: la base detecta el choque y se regenera.' },
    { name: 'Acción compensatoria (saga)', kind: 'Integración', classes: 'EvidenceStorageService.deleteEvidence desde createPublic', ref: 'gateway/src/reclamos/reclamos.service.ts:207-218', why: 'S3 no participa de la transacción: si el alta falla se deshace la subida.' },
    { name: 'Debounce / agregación', kind: 'Integración', classes: 'DebounceDispatchWebhookHandler.scheduleDebounce', ref: 'gateway/src/inbound/handlers/debounce-dispatch-webhook.handler.ts:47-82', why: 'Varios mensajes cortos se interpretan una sola vez.' },
    { name: 'Idempotent Receiver', kind: 'Integración', classes: 'DuplicateMessageHandler · IdempotencyWebhookHandler (SET NX)', ref: 'gateway/src/webhooks/handlers/duplicate-message.handler.ts:42-51', why: 'Meta reintenta entregas: el mismo mensaje no se procesa dos veces.' }
  ],

  errorsLead: 'Qué pasa cuando algo falla en el alta, y qué ve el ciudadano.',
  errors: [
    { when: 'Firma HMAC inválida o ausente', then: '**403** a Meta; no se procesa (Meta reintenta).', ref: 'gateway/src/webhooks/handlers/signature-validation.handler.ts:51-75' },
    { when: 'App secret sin configurar', then: '**503** a Meta.', ref: 'gateway/src/webhooks/handlers/signature-validation.handler.ts:44-49' },
    { when: 'Reintento de Meta (mismo wamid)', then: '200 `accepted_duplicate`; no se reprocesa.', ref: 'gateway/src/webhooks/handlers/duplicate-message.handler.ts:53-61' },
    { when: 'Más de 120 webhooks en 60 s por cuenta', then: '200 `rate_limited`; el mensaje se pierde porque ya quedó marcado en dedup.', ref: 'gateway/src/webhooks/handlers/rate-limit.handler.ts:46-57' },
    { when: 'Imagen, audio o ubicación', then: 'Se descarta; si no hay texto, `accepted_ignored`. El ciudadano no recibe respuesta.', ref: 'gateway/src/webhooks/handlers/dispatch.handler.ts:156-158' },
    { when: 'ms-ai no responde en 10 s o lanza un error técnico', then: '«Tuvimos un problema procesando tu mensaje. Por favor, volve a enviarlo en unos minutos.»', ref: 'gateway/src/inbound/inbound.service.ts:245-272' },
    { when: 'Cadena interna de ms-ai mayor a 10 s', then: 'El ciudadano recibe el mensaje de error, pero ms-ai **puede terminar el alta** igual.', ref: 'gateway/src/inbound/inbound.service.ts:220-224' },
    { when: 'Muchos mensajes (más de 100/min o 1000/h)', then: '`input_rejected`: «Recibí muchos mensajes seguidos. Esperá un minuto…».', ref: 'ms-ai/src/ai-process/ai-interpreter.service.ts:74-79' },
    { when: 'Prompt injection o palabra sensible', then: '«Solicitud rechazada por validación de seguridad.» o «No puedo ayudarte con ese pedido…».', ref: ['ms-ai/src/ai-security/strategies/prompt-injection.strategy.ts:30-40', 'ms-ai/src/ai-security/strategies/sensitive-access.strategy.ts:32-44'] },
    { when: 'OpenAI caído, sin clave o con respuesta incoherente', then: 'Fallback por regex, transparente para el ciudadano; tres fallos abren el circuito 5 min.', ref: 'ms-ai/src/ai-process/ai-interpreter.service.ts:86-155' },
    { when: 'Faltan datos o la IA no entendió', then: '`missing_required_data` o `needs_rephrase`: se pregunta lo que falta y el borrador se conserva.', ref: 'ms-ai/src/conversation/states/collecting-claim-data.state.ts:93-119' },
    { when: 'Municipio del canal ausente o inactivo', then: '`claim_creation_failed`: «Tengo todos tus datos, pero no pude registrar el reclamo… (alcanza con un “listo”)».', ref: 'ms-ai/src/conversation/conversation-state-support.service.ts:840-857' },
    { when: 'Categoría no habilitada', then: '`category_not_enabled`: lista las categorías activas y descarta problema y categoría.', ref: 'ms-ai/src/conversation/conversation-state-support.service.ts:578-590' },
    { when: 'Dirección fuera de la ciudad o no encontrada', then: '`address_out_of_service_area`: pide otra dirección (también si la causa es técnica).', ref: 'ms-ai/src/conversation/conversation-state-support.service.ts:600-609' },
    { when: 'Falla la búsqueda de duplicados', then: 'Se ignora (`[]`) y el alta continúa.', ref: 'ms-ai/src/conversation/conversation-state-support.service.ts:704-711' },
    { when: '`reclamos.create` con timeout o error', then: '`claim_creation_failed`; el borrador queda 24 h y un «listo» reintenta.', ref: 'ms-ai/src/conversation/states/collecting-claim-data.state.ts:158-164' },
    { when: 'Falla el envío por la Graph API', then: 'Solo log: el ciudadano no recibe la confirmación aunque el reclamo exista.', ref: 'gateway/src/whatsapp/whatsapp.service.ts:40-98' },
    { when: 'Web: más de 5 altas por hora o Redis caído', then: '**429** «Se alcanzo el limite…» o **503** «El servicio no esta disponible temporalmente.».', ref: 'gateway/src/reclamos/reclamos.service.ts:284-298' },
    { when: 'Web: archivo grande, de más o de tipo no permitido', then: '**413** / **400** de Multer o **400** «Solo se admiten imagenes JPEG, PNG, WebP o documentos PDF.».', ref: 'gateway/src/reclamos/evidence-storage.service.ts:149-163' },
    { when: 'Web: geocodificación caída, dirección inválida o fuera de zona', then: '**503** o **400** con mensaje específico.', ref: 'gateway/src/reclamos/reclamos.service.ts:134-171' },
    { when: 'Web: S3 sin configurar o caído', then: '**503**; las evidencias ya subidas se borran.', ref: 'gateway/src/reclamos/evidence-storage.service.ts:104-111' },
    { when: 'Error dentro de un microservicio (DTO inválido, base caída)', then: 'Llega como «Internal server error» y el gateway responde **502**.', ref: 'gateway/src/reclamos/reclamos.service.ts:379-410' },
    { when: 'Admin sin rol, sin permiso o con `municipalityId` en el body', then: '**401** / **403** / **400** (`forbidNonWhitelisted`).', ref: ['gateway/src/common/guards/permissions.guard.ts:29-31', 'gateway/src/main.ts:16-22'] }
  ],

  qaPerSlide: 4,
  qa: [
    { q: '¿Cómo saben que el webhook viene de Meta?', a: 'Se recalcula `sha256=HMAC(rawBody, META_WHATSAPP_APP_SECRET)` y se compara con `X-Hub-Signature-256` usando `timingSafeEqual`. Por eso el gateway arranca con `rawBody: true`.', ref: 'gateway/src/webhooks/handlers/signature-validation.handler.ts:63-75' },
    { q: '¿Qué pasa si Meta reenvía el mismo mensaje?', a: 'Dos barreras `SET NX`: dedup por wamid (1 h) e idempotencia por `externalMessageId` (24 h). Se responde 200 `accepted_duplicate` y no se reprocesa.', ref: 'gateway/src/webhooks/handlers/duplicate-message.handler.ts:42-61' },
    { q: '¿Por qué no llaman a la IA por cada mensaje?', a: 'Debounce de 2,5 s con tope de 8 s: los textos se concatenan y se interpreta una vez. Límite: los timers viven en memoria y no se comparten entre réplicas.', ref: 'gateway/src/inbound/handlers/debounce-dispatch-webhook.handler.ts:47-82' },
    { q: '¿Cómo protegen la IA de prompt injection?', a: 'Cuatro estrategias previas (longitud, 19 regex, palabras sensibles, palabras clave), texto como mensaje `user` separado, `temperature 0`, salida JSON y validación por lista blanca.', ref: 'ms-ai/src/ai-process/ai-security.service.ts:51-67' },
    { q: '¿Qué pasa si OpenAI no está disponible?', a: 'Se usa `parseWithFallback` (regex de correo, DNI, calle y altura, más inferencia de categoría). Con tres fallos el circuito queda abierto cinco minutos.', ref: 'ms-ai/src/ai-process/ai-interpreter.service.ts:149-152' },
    { q: '¿Dónde se valida que la dirección sea del municipio?', a: 'No en ms-geo, que solo geocodifica. En ms-ai (`isWithinServiceArea`) para WhatsApp y en el gateway para la web, contra el catálogo de ms-auth.', ref: 'ms-ai/src/conversation/conversation-state-support.service.ts:859-879' },
    { q: '¿Cómo garantizan que el código de seguimiento sea único?', a: '`@unique` en `codigo_seguimiento`; ante P2002 sobre esa columna se regenera, hasta cinco intentos.', ref: 'ms-reclamos/src/reclamos/reclamos.service.ts:695-751' },
    { q: '¿El alta es atómica?', a: 'Sí: reclamo, mensajes e historial en un `prisma.$transaction`. En la web, S3 se compensa borrando las evidencias si el alta falla.', ref: 'ms-reclamos/src/reclamos/reclamos.service.ts:699-736' },
    { q: '¿Quién define la prioridad?', a: 'El municipio: `MunicipalityCategory.defaultPriority`, o `media`. La sugerencia de la IA no se persiste.', ref: 'ms-ai/src/conversation/conversation-state-support.service.ts:635' },
    { q: '¿Detectan duplicados?', a: 'Sí, solo en WhatsApp y sin bloquear: reclamos abiertos de la misma categoría a ≤ 120 m, puntaje 55 % proximidad + 45 % texto, top 3 en `metadata.posiblesDuplicados`.', ref: 'ms-ai/src/conversation/conversation-state-support.service.ts:714-763' },
    { q: '¿Qué recibe el ciudadano si algo falla?', a: 'Siempre un mensaje: el genérico si ms-ai falla o tarda, o «no pude registrar el reclamo… alcanza con un listo», con el borrador conservado 24 h.', ref: 'ms-ai/src/conversation/conversation-messages.ts:107-109' },
    { q: '¿Se emite un evento al crear el reclamo?', a: 'No. `create()` no publica eventos; `reclamos.v1.status.changed` solo sale en cambios de estado posteriores.', ref: 'ms-reclamos/src/reclamos/reclamos.service.ts:776-810' }
  ],

  extra: [
    {
      eyebrow: 'Hallazgos',
      title: 'Límites conocidos del alta (trabajo futuro)',
      paragraphs: [
        '**Timeouts encadenados.** El gateway espera 10 s a ms-ai, pero dentro de ms-ai se suman OpenAI, catálogo (8 s), geocodificación (10 s), duplicados (4 s) y alta (10 s). Si se supera el límite, el ciudadano recibe el mensaje de error aunque el reclamo pueda crearse.',
        '**Debounce en memoria.** Los timers son `Map` del proceso del gateway: con varias réplicas, mensajes del mismo contacto podrían agruparse en instancias distintas.',
        '**Rate limit del webhook después del dedup.** Un mensaje rechazado por tasa ya quedó marcado como visto y Meta recibió 200: no se reintenta y se pierde.',
        '**Errores RPC genéricos.** Las `HttpException` lanzadas dentro de los microservicios llegan al gateway como «Internal server error» (502), porque no se usa `RpcException`.',
        '**Falsos positivos de seguridad.** Algunas regex (`olvid[ae]`, `ignora`) y palabras sensibles (`clave`, `usuario`, `archivo`) pueden bloquear frases legítimas; las regex con flag `g` sobre instancias únicas pueden dar falsos negativos intermitentes por `lastIndex`.',
        '**Fallas técnicas de geocodificación** se informan al ciudadano como «fuera de zona».',
        '**ADMIN sin municipio** puede crear reclamos con `municipalityId = null`.',
        '**`AbortController` de OpenAI** creado pero no conectado a la llamada.'
      ]
    },
    {
      eyebrow: 'Documentación vs. código',
      title: 'Diferencias relevantes',
      paragraphs: [
        'La documentación dice que ms-geo valida la cobertura: en el código la validan ms-ai y el gateway.',
        '`ai.process-inbound-message` y `reclamos.create` figuran como pub/sub: son `send` (request/reply) con timeout de 10 s (no 5 ni 30 s).',
        'El orden documentado de la cadena del webhook es firma → rate limit → duplicado: el real es firma → duplicado → rate limit → despacho.',
        'Prioridades `BAJA/NORMAL/ALTA/URGENTE` y código `REC-2026-000001`: en el código el enum es `alta/media/baja` y el código es `REC-` + 12 caracteres base36.',
        'Se menciona `ioredis`, `ThrottlerModule` y caché Redis en ms-geo: el código usa `redis` (node-redis v5), rate limits manuales y ms-geo no usa Redis.',
        'Fases conversacionales `ready_for_claim/done`: las reales son `awaiting_identity_and_claim`, `collecting_claim_data` y `closed`.',
        'Las evidencias aceptan también MP4 (firma `ftyp`), aunque el mensaje de error no lo menciona.'
      ]
    }
  ]
});
