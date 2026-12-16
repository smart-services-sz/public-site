/* SmartService · Defensa técnica — CORE 4: seguimiento y comunicación con el ciudadano
   (consulta web, consulta y respuestas por WhatsApp, notificaciones de cambio de estado).
   Fuente: trace-core4 + lectura directa del código (líneas verificadas). */
window.SS_TRACE.cores.push({
  id: 'core4',
  number: 4,
  code: 'CORE 4',
  title: 'Seguimiento y comunicación con el ciudadano',
  shortTitle: 'Seguimiento',
  tagline: 'El ciudadano consulta su reclamo por la web o por WhatsApp, responde si quedó resuelto y recibe una plantilla de WhatsApp en cada cambio de estado.',
  objective: 'Recorrer con archivo y línea los cuatro circuitos del seguimiento: la consulta web con dos factores y rate limit, la consulta y las respuestas por WhatsApp (detectadas sin IA, antes de la máquina de estados), la persistencia de la respuesta ciudadana y la notificación asíncrona por evento NATS con idempotencia, canal intercambiable y reintentos.',
  facts: [
    { label: 'Dos factores', text: 'Web: código **y** correo o teléfono. WhatsApp: código y el `contactKey` del webhook firmado; el ciudadano no lo escribe.' },
    { label: 'Proyección mínima', text: 'Solo código, estado, categoría y fecha (`select`). Código inexistente o ajeno → el mismo `not_found`.' },
    { label: 'Sin IA', text: 'Consultas y respuestas se detectan con regex en ms-ai **antes** de la máquina de estados y de OpenAI.' },
    { label: 'Evento después del commit', text: '`reclamos.v1.status.changed` se emite tras la transacción; si falla, solo se loguea.' },
    { label: 'Servicios', items: ['ciudadano', 'public-site', 'meta', 'gateway', 'redis', 'ms-ai', 'ms-reclamos', 'postgres', 'ms-notifications', 'admin', 'ms-audit'], chips: true }
  ],
  notes: {
    say: 'El cuarto requerimiento cierra el ciclo con el ciudadano: puede saber en qué estado está su reclamo, decir si quedó bien o no, y el municipio le avisa cada cambio sin que tenga que preguntar.',
    points: ['Hay dos canales de consulta con controles distintos: web pública y WhatsApp.', 'Las respuestas del ciudadano usan botones de la plantilla o comandos de texto.', 'La notificación es asíncrona: un evento NATS que consume ms-notifications.', 'El panel muestra respuestas y reaperturas en el historial.'],
    transition: 'Empiezo por la consulta web.'
  },

  sequence: [
    {
      title: 'Consulta de estado por la web pública',
      subtitle: 'Formulario de seguimiento con código y contacto; el gateway limita la tasa y ms-reclamos proyecta.',
      note: 'Hacé clic en un mensaje para ir a la fase que lo detalla. Un código inexistente y uno de otra persona dan **la misma** respuesta.',
      source: 'public-site/app.js · gateway/src/reclamos · ms-reclamos/src/reclamos',
      participants: ['ciudadano', 'public-site', 'gateway', 'redis', 'ms-reclamos', 'postgres'],
      messages: [
        { from: 'ciudadano', to: 'public-site', label: 'Código `REC-…` + correo o teléfono', phase: 'c4-web-entrada' },
        { from: 'public-site', to: 'gateway', label: '`POST /api/reclamos/seguimiento`', phase: 'c4-web-entrada' },
        { from: 'gateway', to: 'gateway', label: '`@Public` · `PublicTrackingDto`', phase: 'c4-web-entrada' },
        { from: 'gateway', to: 'redis', label: '`INCR` por IP hasheada (10 / 15 min)', phase: 'c4-web-rate' },
        { from: 'redis', to: 'gateway', label: 'Contador', type: 'reply', phase: 'c4-web-rate' },
        { from: 'gateway', to: 'public-site', label: 'Si supera: **429**', type: 'reply', phase: 'c4-web-rate' },
        { from: 'gateway', to: 'ms-reclamos', label: 'send `reclamos.public-tracking` (10 s)', phase: 'c4-web-rate' },
        { from: 'ms-reclamos', to: 'ms-reclamos', label: 'Normaliza el contacto', phase: 'c4-web-consulta' },
        { from: 'ms-reclamos', to: 'postgres', label: '`findFirst` código + contacto, `select` de 4 campos', phase: 'c4-web-consulta' },
        { from: 'postgres', to: 'ms-reclamos', label: 'Reclamo o `null`', type: 'reply', phase: 'c4-web-consulta' },
        { from: 'ms-reclamos', to: 'gateway', label: '`{status: ok | not_found, data}`', type: 'reply', phase: 'c4-web-consulta' },
        { from: 'gateway', to: 'public-site', label: '200 con la proyección', type: 'reply', phase: 'c4-web-consulta' },
        { from: 'public-site', to: 'ciudadano', label: 'Estado, categoría y última actualización', type: 'reply', phase: 'c4-web-consulta' }
      ],
      notes: {
        say: 'La consulta web es pública, así que tiene tres defensas: dos factores, límite de tasa por IP y una respuesta idéntica cuando no hay coincidencia.',
        points: ['La IP nunca se guarda en claro: se hashea con SHA-256.', 'ms-reclamos vuelve a validar el DTO porque cada microservicio tiene su ValidationPipe.', 'El front traduce `not_found` a un mensaje único.'],
        transition: 'Ahora la misma consulta por WhatsApp, y una respuesta con botón.'
      }
    },
    {
      title: 'WhatsApp: consulta de estado y respuesta con botón',
      subtitle: 'Arriba, «ESTADO REC-…»; abajo, el ciudadano toca «No se resolvió» en la plantilla.',
      note: 'Si la respuesta cambia el estado, ms-reclamos publica el evento con rol `CITIZEN` y ms-notifications **no** manda plantilla: la confirmación ya llegó por el chat.',
      perSlide: 12,
      source: 'gateway/src/webhooks · gateway/src/inbound · ms-ai/src/ai-process · ms-ai/src/conversation · ms-reclamos/src/reclamos',
      participants: ['ciudadano', 'meta', 'gateway', 'redis', 'ms-ai', 'ms-reclamos', 'postgres'],
      messages: [
        { from: 'ciudadano', to: 'meta', label: '«ESTADO REC-…»', phase: 'c4-wa-entrada' },
        { from: 'meta', to: 'gateway', label: '`POST /api/webhooks/meta/whatsapp` + firma', phase: 'c4-wa-entrada' },
        { from: 'gateway', to: 'redis', label: 'Dedup · rate limit · idempotencia · buffer', phase: 'c4-wa-entrada' },
        { from: 'gateway', to: 'ms-ai', label: 'send `ai.process-inbound-message` (10 s)', phase: 'c4-wa-entrada' },
        { from: 'ms-ai', to: 'redis', label: '`GET ms-ai:conversation:{ck}`', phase: 'c4-wa-intercepcion' },
        { from: 'ms-ai', to: 'ms-ai', label: '`handleCitizenFollowup` (regex, sin IA)', phase: 'c4-wa-intercepcion' },
        { from: 'ms-ai', to: 'ms-reclamos', label: 'send `reclamos.whatsapp-tracking` (8 s)', phase: 'c4-wa-consulta' },
        { from: 'ms-reclamos', to: 'postgres', label: '`findFirst` código + `contactKey in […]`', phase: 'c4-wa-consulta' },
        { from: 'ms-reclamos', to: 'ms-ai', label: '`{status: ok, data}`', type: 'reply', phase: 'c4-wa-consulta' },
        { from: 'ms-ai', to: 'redis', label: '`SET` estado (misma fase)', phase: 'c4-wa-intercepcion' },
        { from: 'ms-ai', to: 'gateway', label: '`tracking_found` + `assistantMessage`', type: 'reply', phase: 'c4-wa-consulta' },
        { from: 'gateway', to: 'meta', label: 'Graph API, mensaje de texto', phase: 'c4-wa-consulta' },
        { from: 'meta', to: 'ciudadano', label: '«Reclamo REC-… · Estado: Resuelto…»', type: 'reply', phase: 'c4-wa-consulta' },
        { from: 'ciudadano', to: 'meta', label: 'Toca «No se resolvió» en la plantilla', phase: 'c4-quick-reply' },
        { from: 'meta', to: 'gateway', label: '`type: button` · `smartservice|REC-…|disagree`', phase: 'c4-quick-reply' },
        { from: 'gateway', to: 'gateway', label: '`mapQuickReplyPayload` → «REC-… DISCONFORME»', phase: 'c4-quick-reply' },
        { from: 'gateway', to: 'ms-ai', label: 'send `ai.process-inbound-message`', phase: 'c4-quick-reply' },
        { from: 'ms-ai', to: 'ms-reclamos', label: 'Prevalidación `whatsapp-tracking`', phase: 'c4-respuesta' },
        { from: 'ms-ai', to: 'ms-reclamos', label: 'send `reclamos.citizen.response` (8 s)', phase: 'c4-respuesta' },
        { from: 'ms-reclamos', to: 'postgres', label: '`$transaction`: respuesta + estado + historial', phase: 'c4-persistencia' },
        { from: 'ms-reclamos', to: 'ms-ai', label: '`{status: ok, data}`', type: 'reply', phase: 'c4-persistencia' },
        { from: 'ms-ai', to: 'gateway', label: '`citizen_response_recorded`', type: 'reply', phase: 'c4-respuesta' },
        { from: 'gateway', to: 'meta', label: 'Graph API, mensaje de texto', phase: 'c4-respuesta' },
        { from: 'meta', to: 'ciudadano', label: '«Gracias por contarnos. Registramos que… no quedó resuelto…»', type: 'reply', phase: 'c4-respuesta' }
      ],
      notes: {
        say: 'En WhatsApp la entrada es la misma cadena del CORE 1. La diferencia está en ms-ai: antes de mirar la fase de la conversación, intercepta consultas y respuestas con expresiones regulares.',
        points: ['El contacto lo garantiza la firma HMAC de Meta.', 'La consulta no cambia la fase de la conversación.', 'Los botones viajan como payload `smartservice|código|acción` y el gateway los traduce a comandos de texto.'],
        transition: 'Y el tercer circuito: el aviso cuando cambia el estado.'
      }
    },
    {
      title: 'Notificación de cambio de estado',
      subtitle: 'El operador cambia el estado; el ciudadano recibe una plantilla con botones, sin que ms-reclamos espere.',
      note: 'ms-reclamos y ms-notifications usan bases distintas (`smartservice_reclamos` y la propia de notificaciones); aquí se dibujan como un solo participante.',
      source: 'admin-dashboard · gateway/src/reclamos · ms-reclamos/src/reclamos/reclamos.service.ts · ms-notifications/src/notifications',
      participants: ['operador', 'admin', 'gateway', 'ms-reclamos', 'postgres', 'ms-notifications', 'meta', 'ciudadano'],
      messages: [
        { from: 'operador', to: 'admin', label: 'Cambia el estado (p. ej. `resuelto`)', phase: 'c4-evento' },
        { from: 'admin', to: 'gateway', label: '`PATCH /api/reclamos/:id` con JWT', phase: 'c4-evento' },
        { from: 'gateway', to: 'ms-reclamos', label: 'send `reclamos.update`', phase: 'c4-evento' },
        { from: 'ms-reclamos', to: 'postgres', label: 'TX: `update` + `claim.status_changed`', phase: 'c4-evento' },
        { from: 'ms-reclamos', to: 'ms-notifications', label: 'emit `reclamos.v1.status.changed`', type: 'async', phase: 'c4-evento' },
        { from: 'ms-reclamos', to: 'gateway', label: 'Reclamo actualizado', type: 'reply', phase: 'c4-evento' },
        { from: 'gateway', to: 'admin', label: '200', type: 'reply', phase: 'c4-evento' },
        { from: 'ms-notifications', to: 'ms-notifications', label: 'Filtros: estado · actor `CITIZEN` · destinatario', phase: 'c4-notif-filtros' },
        { from: 'ms-notifications', to: 'postgres', label: '`findUnique` idempotencyKey · `create` pending', phase: 'c4-notif-filtros' },
        { from: 'ms-notifications', to: 'ms-notifications', label: '`selectChannel` → WhatsApp', phase: 'c4-notif-canal' },
        { from: 'ms-notifications', to: 'meta', label: 'Graph API: plantilla + 3 quick replies', phase: 'c4-notif-canal' },
        { from: 'meta', to: 'ms-notifications', label: '`messages[0].id` (wamid)', type: 'reply', phase: 'c4-notif-canal' },
        { from: 'ms-notifications', to: 'postgres', label: 'TX: intento `sent` + notificación `sent`', phase: 'c4-notif-reintentos' },
        { from: 'meta', to: 'ciudadano', label: '«…el reclamo REC-… se encuentra resuelto…» + botones', type: 'reply', phase: 'c4-notif-canal' }
      ],
      notes: {
        say: 'El cambio de estado se guarda primero y recién después se emite el evento. El operador recibe su 200 sin esperar a Meta; la entrega es problema de ms-notifications.',
        points: ['`emit` no espera respuesta: es Publish/Subscribe.', 'ms-notifications es idempotente por `idempotencyKey`.', 'Si Meta falla, reintenta con backoff y deja registro de cada intento.'],
        transition: 'Paso a las fases, empezando por la entrada web.'
      }
    }
  ],

  phases: [
    {
      id: 'c4-web-entrada',
      title: 'Consulta web: del formulario al endpoint público',
      perSlide: 3,
      lead: 'El sitio público es HTML estático. El formulario envía código y contacto al gateway, que deja pasar la ruta sin JWT gracias a `@Public()` y valida el cuerpo con el `ValidationPipe` global.',
      source: 'public-site/index.html · public-site/app.js · gateway/src/main.ts · gateway/src/app.module.ts · gateway/src/reclamos',
      steps: [
        { title: 'URL del gateway', service: 'public-site', ref: ['public-site/app.js:1-18', 'public-site/index.html:6'], sig: "siteConfig.gatewayUrl = meta 'smartservice-gateway-url' || localhost:3000 || window.location.origin", does: ['La meta `smartservice-gateway-url` (vacía por defecto) permite apuntar a otro host sin recompilar.', 'En `localhost` o `file:` usa `http://localhost:3000`; publicado, el mismo origen.'] },
        { title: 'Formulario de seguimiento', service: 'public-site', ref: ['public-site/index.html:139-149', 'public-site/app.js:166-185'], sig: "trackingForm.addEventListener('submit', async (event) => …)", does: ['Dos campos obligatorios: código (`maxlength 32`) y teléfono o correo (`maxlength 254`).', 'Pasa el código a mayúsculas en el navegador (:175) y envía `{codigoSeguimiento, contacto}`.'] },
        { title: 'Arranque del gateway', service: 'gateway', ref: ['gateway/src/main.ts:12-27', 'gateway/src/main.ts:38'], sig: "NestFactory.create(AppModule, { rawBody: true }) · ValidationPipe global · trust proxy 1 · prefijo 'api'", does: ['`ValidationPipe({ whitelist, forbidNonWhitelisted, transform })`: un campo extra da **400**.', '`trust proxy 1`: `request.ip` es la IP real detrás del proxy, base del rate limit.', '`enableCors()` permite el `fetch` desde el sitio público.'] },
        { title: 'Guards globales y @Public', service: 'gateway', ref: ['gateway/src/app.module.ts:44-57', 'gateway/src/auth/decorators/public.decorator.ts:3-4', 'gateway/src/auth/jwt-auth.guard.ts:11-21'], sig: 'APP_GUARD: JwtAuthGuard → RolesGuard → PermissionsGuard', does: ['`@Public()` fija la metadata `isPublic`; `JwtAuthGuard` la lee con `Reflector` y deja pasar sin token.', 'Sin `@Roles` ni `@Permissions`, los otros dos guards devuelven `true` (`roles.guard.ts:15-16`, `permissions.guard.ts:20`).'] },
        { title: 'Endpoint de seguimiento', service: 'gateway', ref: 'gateway/src/reclamos/reclamos.controller.ts:92-106', sig: "@Public() @Post('seguimiento') @HttpCode(200) getPublicTracking(@Body() payload: PublicTrackingDto, @Req() request)", does: ['`@HttpCode(OK)`: es un POST que responde **200**, no 201.', "Pasa al servicio `request.ip || request.socket.remoteAddress || 'unknown'`."] },
        { title: 'DTO público', service: 'gateway', ref: 'gateway/src/reclamos/dto/public-tracking.dto.ts:3-18', sig: 'PublicTrackingDto { codigoSeguimiento; contacto }', does: ['Código: `^REC-[A-Z0-9]+$` sin distinguir mayúsculas, máx. 32; si no, **400** «codigo de seguimiento no valido».', 'Contacto: un correo, o un teléfono de 8 a 15 dígitos con `+`, espacios, guiones o paréntesis; máx. 254.'] }
      ],
      code: {
        ref: 'public-site/app.js',
        start: 175,
        hl: [175, 176, 181, 184],
        text: [
          '    const code = trackingCode.value.trim().toUpperCase();',
          '    const contact = trackingContact.value.trim();',
          "    trackingMessage.textContent = 'Consultando estado...';",
          '    trackingResult.hidden = true;',
          '',
          '    try {',
          '      const response = await fetch(`${siteConfig.gatewayUrl}/api/reclamos/seguimiento`, {',
          "        method: 'POST',",
          "        headers: { 'Content-Type': 'application/json' },",
          '        body: JSON.stringify({ codigoSeguimiento: code, contacto: contact }),',
          '      });',
          '      if (response.status === 429) {',
          "        throw new Error('Se alcanzo el limite de consultas. Espera antes de volver a intentar.');",
          '      }'
        ].join('\n'),
        caption: 'El código se normaliza en el navegador y el 429 se traduce a un mensaje propio antes de leer el cuerpo.'
      },
      notes: {
        say: 'La consulta arranca en el sitio público. Es una ruta sin autenticación, así que todo el control está en el gateway: validación estricta del cuerpo y, en la fase siguiente, límite de tasa.',
        points: ['La ruta es pública por un decorador, no por excepción en el guard.', 'El DTO valida formato; la coincidencia real la decide ms-reclamos.'],
        q: '¿Por qué es POST si solo consulta?',
        a: 'Porque el contacto es un dato personal: en el cuerpo no queda en la URL, en el historial del navegador ni en los logs de acceso. Por eso el endpoint fija `@HttpCode(200)`.',
        transition: 'Antes de consultar, el gateway cuenta la petición.'
      }
    },
    {
      id: 'c4-web-rate',
      title: 'Consulta web: límite por IP y request/reply',
      lead: 'Antes de tocar NATS, el gateway cuenta las consultas por IP hasheada en Redis. Si Redis no responde, corta (falla cerrada). Después envía `reclamos.public-tracking` y traduce los errores RPC a HTTP.',
      source: 'gateway/src/reclamos/reclamos.service.ts',
      steps: [
        { title: 'Orden: límite y después consulta', service: 'gateway', ref: 'gateway/src/reclamos/reclamos.service.ts:228-231', sig: 'getPublicTracking(payload: PublicTrackingDto, clientIp: string)', does: ["`checkIpRateLimit('public-tracking', clientIp, 10, 900)`: 10 consultas cada 15 min.", 'Después reenvía el DTO tal cual a `reclamos.public-tracking`.'] },
        { title: 'Clave hasheada y ventana fija', service: 'redis', ref: 'gateway/src/reclamos/reclamos.service.ts:268-288', sig: 'checkIpRateLimit(purpose, clientIp, maxRequests, windowSeconds): Promise<void>', does: ['Clave `smartservice:public-tracking:ratelimit:{sha256(ip)}`: la IP no se guarda en claro.', '`INCR`, y `EXPIRE 900` solo si `count === 1`; la consulta 11 da **429** «Se alcanzo el limite de solicitudes…».', 'Los límites están fijos en el código, no en variables de entorno.'] },
        { title: 'Falla cerrada', service: 'gateway', ref: 'gateway/src/reclamos/reclamos.service.ts:289-297', sig: 'catch (error) → HttpException 503', does: ['Si Redis falla: **503** «El servicio no esta disponible temporalmente.».', 'Un 429 propio se vuelve a lanzar sin convertirse en 503.', 'Se prefiere cortar la consulta pública antes que dejarla sin límite.'] },
        { title: 'Request/reply y errores', service: 'gateway', ref: 'gateway/src/reclamos/reclamos.service.ts:363-410', sig: 'request<T>(pattern, payload) · mapRpcError(error): HttpException', does: ['`natsClient.send(pattern, payload).pipe(timeout(10000))` con `firstValueFrom`.', 'Error con `statusCode` → ese código; mensaje con «no se encontr» → 404; el resto → **502**.'] }
      ],
      code: {
        ref: 'gateway/src/reclamos/reclamos.service.ts',
        start: 229,
        hl: [229, 274, 279, 280, 283, 286],
        text: [
          "    await this.checkIpRateLimit('public-tracking', clientIp, 10, 900);",
          "    return this.request('reclamos.public-tracking', payload);",
          '⋮274',
          "    const clientHash = createHash('sha256').update(clientIp).digest('hex');",
          '    const key = `smartservice:${purpose}:ratelimit:${clientHash}`;',
          '',
          '    try {',
          '      const redis = this.redisService.getClient();',
          '      const count = await redis.incr(key);',
          '      if (count === 1) {',
          '        await redis.expire(key, windowSeconds);',
          '      }',
          '      if (count > maxRequests) {',
          '        throw new HttpException(',
          "          'Se alcanzo el limite de solicitudes. Intenta nuevamente mas tarde.',",
          '          HttpStatus.TOO_MANY_REQUESTS,',
          '        );',
          '      }'
        ].join('\n'),
        caption: 'Las consultas que superan el límite nunca llegan a ms-reclamos; la misma función protege el alta web (5 por hora).'
      },
      notes: {
        say: 'El límite por IP es la defensa contra fuerza bruta: aunque alguien adivine el formato del código, no puede probar combinaciones a escala.',
        points: ['La IP se hashea con SHA-256 antes de usarla como clave.', 'Es una ventana fija: el contador vence 15 minutos después de la primera consulta.', 'Si Redis cae, el servicio público responde 503.'],
        q: '¿Por qué falla cerrado y no abierto?',
        a: 'Porque la consulta es pública y sin autenticación: sin límite, quedaría expuesta a enumeración. En cambio, el límite de la IA en ms-ai falla abierto, porque ahí el riesgo es solo de costo.',
        transition: 'Ahora, qué hace ms-reclamos con la consulta.'
      }
    },
    {
      id: 'c4-web-consulta',
      title: 'Consulta web: dos factores y proyección mínima',
      perSlide: 2,
      lead: 'ms-reclamos vuelve a validar el DTO, normaliza el contacto y busca un reclamo que coincida en código **y** contacto. El `select` limita la respuesta a cuatro campos, y cualquier falta de coincidencia da la misma respuesta.',
      source: 'ms-reclamos/src/main.ts · ms-reclamos/src/reclamos · public-site/app.js',
      steps: [
        { title: 'Recepción y revalidación', service: 'ms-reclamos', ref: ['ms-reclamos/src/main.ts:11-27', 'ms-reclamos/src/reclamos/reclamos.controller.ts:56-59', 'ms-reclamos/src/reclamos/dto/public-tracking.dto.ts:3-21'], sig: "@MessagePattern('reclamos.public-tracking') publicTracking(@Payload() payload: PublicTrackingDto)", does: ['Microservicio NATS con su propio `ValidationPipe` global y las mismas reglas de código y contacto.', 'Defensa en profundidad: también valida si alguien publica directo en NATS.'] },
        { title: 'Normalización del contacto', service: 'ms-reclamos', ref: 'ms-reclamos/src/reclamos/reclamos.service.ts:322-339', sig: 'publicTracking(payload: PublicTrackingDto)', does: ['Con `@`: correo en minúsculas; coincide con `correo` o con el final de `contactKey`.', "Sin `@`: solo dígitos y `contactKey endsWith ':dígitos'`. Hay que escribir el número completo como se guardó (WhatsApp guarda `549…`).", 'El código **no** se pasa a mayúsculas acá; lo hace el front.'] },
        { title: 'Proyección y anti-enumeración', service: 'postgres', ref: 'ms-reclamos/src/reclamos/reclamos.service.ts:351-375', sig: 'findPublicTracking(where): { status, data }', does: ['`findFirst` con `select` de 4 columnas: DNI, correo, dirección y observaciones no salen de la base.', 'Sin coincidencia → `{status: not_found, data: null}`, exista o no el código.', 'Con coincidencia → `{trackingCode, status, category, updatedAt}` (ISO).'] },
        { title: 'Resultado en pantalla', service: 'public-site', ref: 'public-site/app.js:186-211', sig: 'response.status · body.status · trackingResult.replaceChildren(…)', does: ['Otro error HTTP (p. ej. 400) → «No se pudo validar la consulta. Verifica los datos ingresados.».', '`not_found` → «No encontramos un reclamo con esos datos o la informacion no coincide.».', 'Arma el resultado con `textContent` (sin inyección de HTML); estado y categoría salen como el enum crudo.'] }
      ],
      code: {
        ref: 'ms-reclamos/src/reclamos/reclamos.service.ts',
        start: 323,
        hl: [323, 324, 327, 336, 337, 355, 363],
        text: [
          '    const contacto = payload.contacto.trim();',
          "    const isEmail = contacto.includes('@');",
          '    const normalizedContact = isEmail',
          '      ? contacto.toLowerCase()',
          "      : contacto.replace(/\\D/g, '');",
          '⋮335',
          '    return this.findPublicTracking({',
          '      codigoSeguimiento: payload.codigoSeguimiento,',
          '      OR: contactMatches,',
          '⋮354',
          '      select: {',
          '        codigoSeguimiento: true,',
          '        estado: true,',
          '        categoria: true,',
          '        actualizadoEn: true,',
          '⋮362',
          '    if (!reclamo) {',
          "      return { status: 'not_found' as const, data: null };"
        ].join('\n'),
        caption: 'Dos factores en el `where`, proyección en el `select` y una única respuesta negativa.'
      },
      notes: {
        say: 'Acá están las dos garantías de privacidad: hay que conocer código y contacto, y aunque coincidan solo se devuelven cuatro campos. El filtro está en la consulta SQL, no en la serialización.',
        points: ['Un código inexistente y uno ajeno son indistinguibles.', 'Con teléfono, la coincidencia es por sufijo de dígitos del `contactKey`.'],
        q: '¿Cómo evitan que alguien recorra códigos para ver reclamos ajenos?',
        a: 'Dos factores, respuesta idéntica sin coincidencia, 10 consultas cada 15 min por IP y un código con 6 caracteres aleatorios en base36.',
        transition: 'Paso a WhatsApp, que entra por la misma cadena del alta.'
      }
    },
    {
      id: 'c4-wa-entrada',
      title: 'WhatsApp: entrada por el webhook (igual que el CORE 1)',
      lead: 'Una consulta por WhatsApp atraviesa exactamente la misma cadena que un alta: firma, deduplicación, rate limit, despacho, pipeline inbound y debounce. Lo que importa acá es que el `contactKey` lo construye el gateway a partir del número que firma Meta.',
      source: 'gateway/src/webhooks · gateway/src/inbound',
      steps: [
        { title: 'Webhook verificado', service: 'meta', ref: 'gateway/src/webhooks/webhooks.controller.ts:28-53', sig: "@Public() @Get('meta/whatsapp') verifyMetaWhatsappWebhook(mode?, verifyToken?, challenge?)", does: ['Verificación única contra `META_WHATSAPP_WEBHOOK_VERIFY_TOKEN`; devuelve el `challenge`.'] },
        { title: 'POST y cadena del webhook', service: 'gateway', ref: ['gateway/src/webhooks/webhooks.controller.ts:55-84', 'gateway/src/webhooks/webhooks.service.ts:30-47'], sig: 'Signature → Duplicate → RateLimit → Dispatch', does: ['Responde **200** aunque sea duplicado o exceda la tasa, para que Meta no reintente.'] },
        { title: 'Firma, dedup y rate limit', service: 'gateway', ref: ['gateway/src/webhooks/handlers/signature-validation.handler.ts:36-76', 'gateway/src/webhooks/handlers/duplicate-message.handler.ts:41-87', 'gateway/src/webhooks/handlers/rate-limit.handler.ts:40-86'], sig: 'timingSafeEqual(sha256=HMAC(rawBody)) · SET NX EX 3600 · INCR 120/60 s', does: ['La firma HMAC garantiza que el número del remitente lo puso Meta: **es el segundo factor**.', 'No hay un límite específico de intentos de código por contacto; solo este, por cuenta WABA.'] },
        { title: 'Despacho: texto o botón', service: 'gateway', ref: 'gateway/src/webhooks/handlers/dispatch.handler.ts:142-160', sig: 'mapMetaMessageToInbound(entry, change, message): CreateInboundMessageDto | null', does: ['`text` → `text.body.trim()`; `button` → `mapQuickReplyPayload` (ver la fase de botones).', 'Otro tipo, o un botón con payload desconocido → `null`: se ignora.'] },
        { title: 'Pipeline inbound y contactKey', service: 'redis', ref: ['gateway/src/inbound/inbound.service.ts:83-107', 'gateway/src/inbound/handlers/sanitize-webhook.handler.ts:30-105'], sig: 'Sanitize → Idempotency → PersistContext → DebounceDispatch', does: ['`contactKey = whatsapp:phone:{dígitos}` a partir de `message.from`.', 'Idempotencia 24 h, buffer en Redis y debounce de 2,5 s con tope de 8 s.'] },
        { title: 'Consolidar y enviar a ms-ai', service: 'gateway', ref: 'gateway/src/inbound/inbound.service.ts:170-272', sig: 'consolidateAndDispatch(contactKey, lastPayload): Promise<void>', does: ['Ordena el buffer, une los textos con salto de línea y genera `correlationId = randomUUID()`.', 'send `ai.process-inbound-message` (10 s); si falla o vence: `ms_ai_error` + `AI_ERROR_FALLBACK_MESSAGE`.'] }
      ],
      notes: {
        say: 'No repito el detalle del CORE 1: la consulta usa la misma entrada. Lo nuevo es que en WhatsApp el segundo factor no lo escribe el ciudadano; lo garantiza la firma de Meta.',
        points: ['Un botón de la plantilla llega como `type: button`, no como texto.', 'Varios mensajes seguidos se consolidan en un solo `consolidatedText`.'],
        q: 'En WhatsApp, ¿cómo saben que quien pregunta es el dueño del reclamo?',
        a: 'El `contactKey` sale del campo `from` de un webhook firmado con HMAC; ms-reclamos exige código y ese `contactKey` (o `web:phone` con el mismo número).',
        transition: 'El lote llega a ms-ai, que lo intercepta antes de la conversación.'
      }
    },
    {
      id: 'c4-wa-intercepcion',
      title: 'ms-ai: intercepción antes de la máquina de estados',
      perSlide: 2,
      lead: 'Antes de elegir el estado de la conversación, ms-ai prueba si el mensaje es una consulta o una respuesta ciudadana. La detección es determinista (regex): no pasa por las estrategias de seguridad ni por OpenAI.',
      source: 'ms-ai/src/ai-process · ms-ai/src/conversation/conversation-state-support.service.ts',
      steps: [
        { title: 'Controlador y DTO', service: 'ms-ai', ref: ['ms-ai/src/ai-process/ai-process.controller.ts:15-22', 'ms-ai/src/ai-process/dto/ai-inbound-payload.dto.ts:69-109'], sig: "@MessagePattern('ai.process-inbound-message') processInboundMessage(@Payload() payload: AiInboundPayloadDto)", does: ['`correlationId` UUID v4, `contactKey`, `channel` (enum), `consolidatedText` no vacío y `messages[]` anidados.', 'Delega directo en `AiProcessService.processInboundMessage`.'] },
        { title: 'Intercepción', service: 'ms-ai', ref: 'ms-ai/src/ai-process/ai-process.service.ts:37-74', sig: 'support.handleCitizenFollowup(payload, currentState.awaitingTrackingCode)', does: ['Lee el estado de Redis (o arma uno inicial) y **primero** prueba seguimiento y respuestas.', 'Si hay resultado: guarda el estado sin tocar `phase` y responde; no se ejecuta ningún estado ni OpenAI.', 'Solo las respuestas ciudadanas se agregan a `mensajes` (tope 40); las consultas no.'] },
        { title: 'Detección del código', service: 'ms-ai', ref: ['ms-ai/src/conversation/conversation-state-support.service.ts:84-87', 'ms-ai/src/conversation/conversation-state-support.service.ts:146-175'], sig: 'TRACKING_CODE_PATTERN · BARE_CODE_AFTER_COMMAND_PATTERN · BARE_CODE_REPLY_PATTERN', does: ['Solo canal WhatsApp (:150). Junta los `REC-…` del texto en mayúsculas, de hasta 32 caracteres.', 'Acepta un código sin prefijo después de ESTADO, o como respuesta si se lo pidió, y le agrega `REC-`.', 'Calcula `isTrackingRequest`, `isTrackingReply` y `startsWithCitizenCommand`.'] },
        { title: '¿Es seguimiento?', service: 'ms-ai', ref: ['ms-ai/src/conversation/conversation-state-support.service.ts:241-266', 'ms-ai/src/conversation/conversation-state-support.service.ts:320-340'], sig: 'isTrackingRequest(text): boolean', does: ['Normaliza (minúsculas, sin tildes) y reconoce «estado», «/seguimiento», «cómo va mi reclamo», «novedades del reclamo»…', 'Si nada aplica → `null`: el mensaje sigue a la máquina de estados (puede ser un alta).', 'Sin código o con varios → `tracking_code_required` y `awaitingTrackingCode: true`.'] }
      ],
      code: {
        ref: 'ms-ai/src/ai-process/ai-process.service.ts',
        start: 46,
        hl: [46, 48, 50, 54, 56, 65, 70],
        text: [
          '    const citizenFollowup = await this.support.handleCitizenFollowup(',
          '      payload,',
          '      currentState.awaitingTrackingCode,',
          '    );',
          '    if (citizenFollowup) {',
          '      const { awaitingTrackingCode, assistantMessage } = citizenFollowup;',
          '      const state: ConversationState = {',
          '        ...currentState,',
          '        awaitingTrackingCode: awaitingTrackingCode || undefined,',
          '        // Las consultas de estado no forman parte del historial del reclamo en borrador.',
          '        ...(awaitingTrackingCode === undefined && {',
          '⋮63',
          '        updatedAt: new Date().toISOString(),',
          '      };',
          '      await this.saveConversationState(state);',
          '⋮69',
          '        status: citizenFollowup.status,',
          '        shouldAskAgain: awaitingTrackingCode === true,'
        ].join('\n'),
        caption: 'La intercepción ocurre antes de elegir el handler de la fase; el estado se guarda sin cambiar `phase`.'
      },
      notes: {
        say: 'Este es el punto clave del canal: el seguimiento no depende de la IA. Si el texto trae un código y una intención clara, se resuelve con reglas y la conversación queda donde estaba.',
        points: ['Un ciudadano a mitad de un alta puede consultar otro reclamo sin perder el borrador.', '`awaitingTrackingCode` hace que el mensaje siguiente se lea como código.', 'Si no es seguimiento, devuelve `null` y sigue el flujo normal.'],
        q: '¿Usan IA para detectar el seguimiento?',
        a: 'No. Son expresiones regulares en `ConversationStateSupportService`, evaluadas antes de los estados y de OpenAI. La IA solo interpreta los datos de un alta.',
        transition: 'Si es una consulta, ms-reclamos la resuelve con el contactKey.'
      }
    },
    {
      id: 'c4-wa-consulta',
      title: 'WhatsApp: consulta con el contactKey del webhook',
      perSlide: 2,
      lead: 'Con un solo código y la intención de consultar, ms-ai pide el estado a ms-reclamos usando el `contactKey` del webhook. ms-ai arma el texto y el gateway lo envía por la Graph API.',
      source: 'ms-ai/src/conversation/conversation-state-support.service.ts · ms-reclamos/src/reclamos · gateway/src/inbound · gateway/src/whatsapp',
      steps: [
        { title: 'Pedido a ms-reclamos', service: 'ms-ai', ref: 'ms-ai/src/conversation/conversation-state-support.service.ts:124-144', sig: "getWhatsAppTracking(codigoSeguimiento, contactKey) → send('reclamos.whatsapp-tracking').pipe(timeout(8000))", does: ['Payload `{codigoSeguimiento, contactKey}`: el contacto es el del webhook, no un dato tipeado.', 'Si ms-reclamos falla o tarda más de 8 s, el error sube y el gateway contesta con el mensaje genérico.'] },
        { title: 'DTO y búsqueda', service: 'ms-reclamos', ref: ['ms-reclamos/src/reclamos/dto/public-tracking.dto.ts:23-29', 'ms-reclamos/src/reclamos/reclamos.service.ts:341-349'], sig: 'whatsappTracking(payload: WhatsappTrackingDto)', does: ['`contactKey` debe cumplir `^whatsapp:phone:\\d{8,15}$`.', 'Código en mayúsculas y `contactKey in [whatsapp:phone:N, web:phone:N]`: también encuentra reclamos web hechos con ese número.', 'Reutiliza `findPublicTracking`: misma proyección y mismo `not_found`.'] },
        { title: 'Texto de respuesta', service: 'ms-ai', ref: ['ms-ai/src/conversation/conversation-state-support.service.ts:268-318', 'ms-ai/src/conversation/conversation-state-support.service.ts:368-377'], sig: 'publicStatusLabel(status) · publicCategoryLabel(category) · publicStatusNextStep(status, code)', does: ['`not_found` → «No encontré un reclamo con ese código asociado a este número…» y vuelve a esperar un código.', 'Encontrado → código, estado y categoría legibles, y la fecha en dd/mm/aaaa con hora de Buenos Aires.', 'Agrega el paso siguiente: en `resuelto` sugiere `CONFORME` o `DISCONFORME`; en `cerrado`, `REABRIR`.'] },
        { title: 'Salida por la Graph API', service: 'gateway', ref: ['gateway/src/inbound/inbound.service.ts:378-470', 'gateway/src/whatsapp/whatsapp.service.ts:40-98'], sig: 'emitChannelResponse(payload, response) → whatsappService.sendTextMessage({ phoneNumberId, recipientPhone, message })', does: ['Guarda el último saliente en `gateway:inbound:outbound:{ck}`; el teléfono sale del `contactKey` y el `phoneNumberId`, del webhook.', '`POST graph.facebook.com/{v}/{phoneNumberId}/messages`, tipo `text`. Si falla, loguea y devuelve `null`: **sin reintento**.'] }
      ],
      code: {
        ref: 'ms-reclamos/src/reclamos/reclamos.service.ts',
        start: 341,
        hl: [341, 342, 344, 346],
        text: [
          '  async whatsappTracking(payload: WhatsappTrackingDto) {',
          "    const phone = payload.contactKey.slice('whatsapp:phone:'.length);",
          '    return this.findPublicTracking({',
          '      codigoSeguimiento: payload.codigoSeguimiento.toUpperCase(),',
          '      contactKey: {',
          '        in: [payload.contactKey, `web:phone:${phone}`],',
          '      },',
          '    });',
          '  }'
        ].join('\n'),
        caption: 'El teléfono sale del `contactKey` canónico; la búsqueda acepta también los reclamos web hechos con ese número.'
      },
      notes: {
        say: 'La consulta por WhatsApp reutiliza la proyección de la web. Cambia el segundo factor: en vez de un contacto tipeado, el contactKey del webhook firmado.',
        points: ['El texto lo arma ms-ai, no ms-reclamos.', 'El mensaje sugiere el comando siguiente según el estado.'],
        q: '¿Qué datos ve el ciudadano?',
        a: 'Código, estado y categoría con etiquetas legibles, la fecha de la última actualización y el paso siguiente. Nunca DNI, correo, dirección ni observaciones.',
        transition: 'Esos comandos también llegan como botones.'
      }
    },
    {
      id: 'c4-quick-reply',
      title: 'Botones de la plantilla: de payload a comando',
      perSlide: 2,
      lead: 'La plantilla de notificación trae tres botones quick reply. Meta devuelve el toque como un mensaje `type: button` con el payload que armó ms-notifications; el gateway lo valida y lo convierte en el mismo comando que el ciudadano podría escribir.',
      source: 'ms-notifications/src/notifications/whatsapp-channel.strategy.ts · gateway/src/webhooks/handlers/dispatch.handler.ts · ms-ai/src/conversation',
      steps: [
        { title: 'Payloads en la plantilla', service: 'ms-notifications', ref: 'ms-notifications/src/notifications/whatsapp-channel.strategy.ts:45-77', sig: 'components: body {{1}} {{2}} + button quick_reply index 0 · 1 · 2', does: ['Index 0 `smartservice|REC-…|confirm`, 1 `…|disagree`, 2 `…|reopen`.', 'Los títulos visibles («Confirmar resolución», «No se resolvió», «Solicitar reapertura») son de la plantilla aprobada en Meta (`ms-notifications/README.md:26`); el código solo adjunta los payloads.'] },
        { title: 'Mapeo en el gateway', service: 'gateway', ref: ['gateway/src/webhooks/handlers/dispatch.handler.ts:147-150', 'gateway/src/webhooks/handlers/dispatch.handler.ts:201-213'], sig: 'mapQuickReplyPayload(payload?: string): string | undefined', does: ['Solo acepta `smartservice|REC-…|confirm|disagree|reopen`; otro payload da `undefined` y el mensaje se descarta.', 'Lo traduce a `REC-… CONFORME`, `DISCONFORME` o `REABRIR`; desde ahí sigue como texto.'] },
        { title: 'Alternativa escrita', service: 'ciudadano', ref: 'ms-ai/src/conversation/conversation-state-support.service.ts:307-318', sig: 'publicStatusNextStep(status, code)', does: ['Se puede escribir `REC-… CONFORME`, `REC-… DISCONFORME: sigue roto` o `REC-… REABRIR`.', 'La consulta de estado sugiere el comando según el estado del reclamo.'] },
        { title: 'Detección del comando', service: 'ms-ai', ref: ['ms-ai/src/conversation/conversation-state-support.service.ts:172-181', 'ms-ai/src/conversation/conversation-state-support.service.ts:342-354'], sig: 'startsWithCitizenCommand · isCitizenResponseRequest(text) · citizenResponseType(text)', does: ['Es respuesta si aparece conforme, disconforme, satisfecho/a, «no se resolvió» o reabrir.', 'Es `disconforme` si dice disconforme, «no estoy conforme», «no se resolvió» o reabrir; si no, `confirmada`.', '«No estoy satisfecho» queda como `confirmada`: «satisfecho» activa la rama, pero no está en la regex de disconformidad.'] }
      ],
      code: {
        ref: 'gateway/src/webhooks/handlers/dispatch.handler.ts',
        start: 147,
        hl: [148, 149, 203, 205, 212],
        text: [
          '    const messageText =',
          "      message.type === 'button'",
          '        ? this.mapQuickReplyPayload(message.button?.payload)',
          '        : message.text?.body?.trim();',
          '⋮201',
          '  private mapQuickReplyPayload(payload?: string): string | undefined {',
          '    const match = payload?.match(',
          '      /^smartservice\\|(REC-[A-Z0-9]+)\\|(confirm|disagree|reopen)$/i,',
          '    );',
          '    if (!match) return undefined;',
          '',
          '    const commands: Record<string, string> = {',
          "      confirm: 'CONFORME',",
          "      disagree: 'DISCONFORME',",
          "      reopen: 'REABRIR',",
          '    };',
          '    return `${match[1].toUpperCase()} ${commands[match[2].toLowerCase()]}`;',
          '  }'
        ].join('\n'),
        caption: 'El botón termina convertido en texto: ms-ai procesa igual un toque que un comando escrito.'
      },
      notes: {
        say: 'Los botones evitan que el ciudadano tipee el código. El payload va y vuelve por Meta, y el gateway solo acepta el formato exacto.',
        points: ['Un único camino de procesamiento para botón y texto.', 'El payload no es secreto: lleva el código que el ciudadano ya conoce, y el contactKey sigue saliendo del webhook firmado.'],
        q: '¿Cómo responde el ciudadano sin tipear el código?',
        a: 'Con los quick replies de la plantilla, cuyos payloads son `smartservice|REC-X|confirm|disagree|reopen`; el gateway los traduce a `REC-X CONFORME`, `DISCONFORME` o `REABRIR`.',
        transition: 'Con el comando detectado, ms-ai registra la respuesta.'
      }
    },
    {
      id: 'c4-respuesta',
      title: 'Respuesta ciudadana: prevalidación, tipo y reapertura',
      perSlide: 2,
      lead: 'Si el mensaje trae un código y un comando, ms-ai confirma primero que el reclamo es de ese número, después decide si es una respuesta o una reapertura y llama al subject que corresponde.',
      source: 'ms-ai/src/conversation/conversation-state-support.service.ts',
      steps: [
        { title: 'Condición de entrada', service: 'ms-ai', ref: 'ms-ai/src/conversation/conversation-state-support.service.ts:177-181', sig: 'trackingCode && (startsWithCitizenCommand || (!isTrackingRequest && !isTrackingReply)) && isCitizenResponseRequest(text)', does: ['Necesita un código. Si el texto también parece una consulta, solo cuenta como respuesta cuando empieza con el comando.', '«Confirmo la resolución del reclamo REC-X» **no** entra: «confirmo» no es «conforme» y termina como consulta de estado.'] },
        { title: 'Prevalidación de pertenencia', service: 'ms-reclamos', ref: 'ms-ai/src/conversation/conversation-state-support.service.ts:182-192', sig: 'getWhatsAppTracking(trackingCode, payload.contactKey)', does: ['Misma consulta `reclamos.whatsapp-tracking`: confirma código + número y trae el estado actual.', 'Si no coincide → `citizen_response_not_found`: «No encontré ese reclamo asociado a este número…».'] },
        { title: '¿Respuesta o reapertura?', service: 'ms-ai', ref: ['ms-ai/src/conversation/conversation-state-support.service.ts:194-217', 'ms-ai/src/conversation/conversation-state-support.service.ts:397-411'], sig: "shouldReopen = /\\breabrir\\b/i.test(text) || (type === 'disconforme' && status === 'cerrado')", does: ['REABRIR, o disconformidad sobre un `cerrado` → send `reclamos.citizen.reopen` (8 s), con el comentario como motivo.', '`claim_reopened`: «Listo, pedimos reabrir el reclamo… te avisamos por acá.».', 'Sobre un `cerrado` se registra **solo** la reapertura, no `citizen.response`.'] },
        { title: 'Registrar la respuesta', service: 'ms-ai', ref: ['ms-ai/src/conversation/conversation-state-support.service.ts:219-238', 'ms-ai/src/conversation/conversation-state-support.service.ts:356-366', 'ms-ai/src/conversation/conversation-state-support.service.ts:379-395'], sig: 'submitCitizenResponse(trackingCode, type, contactKey, comentario?)', does: ['send `reclamos.citizen.response` (8 s) con `{trackingCode, tipo, contactKey, comentario}`.', 'El comentario es el texto sin código ni comando: `REC-X DISCONFORME: sigue roto` → «sigue roto».', '`citizen_response_recorded`: «¡Gracias por avisarnos!…» o «Gracias por contarnos…».'] }
      ],
      code: {
        ref: 'ms-ai/src/conversation/conversation-state-support.service.ts',
        start: 177,
        hl: [179, 180, 194, 196, 197, 199, 219],
        text: [
          '    if (',
          '      trackingCode &&',
          '      (startsWithCitizenCommand || (!isTrackingRequest && !isTrackingReply)) &&',
          '      this.isCitizenResponseRequest(text)',
          '⋮194',
          '      const type = this.citizenResponseType(text);',
          '      const shouldReopen =',
          '        /\\breabrir\\b/i.test(text) ||',
          "        (type === 'disconforme' && tracking.data.status === 'cerrado');",
          '      if (shouldReopen) {',
          '        const response = await this.reopenCitizen(',
          '⋮219',
          '      const response = await this.submitCitizenResponse(',
          '        trackingCode,',
          '        type,',
          '        payload.contactKey,',
          '        this.extractCitizenComment(text, trackingCode),',
          '      );'
        ].join('\n'),
        caption: 'La prevalidación y la decisión de reabrir usan el estado real del reclamo, leído de ms-reclamos.'
      },
      notes: {
        say: 'ms-ai no confía en el código del mensaje: primero le pregunta a ms-reclamos si ese código es de este número. Recién después registra.',
        points: ['La reapertura tiene su propio subject.', 'No hay validación de estado: se puede confirmar un reclamo que todavía está pendiente.'],
        q: '¿Qué pasa cuando el ciudadano dice que no se resolvió?',
        a: 'Se guarda `RespuestaCiudadana(disconforme)`, el reclamo pasa a `en_proceso` y queda el historial `citizen.response`, todo en una transacción. Si estaba `cerrado`, se reabre: `Reapertura` + `claim.reopened`.',
        transition: 'Veamos esa transacción en ms-reclamos.'
      }
    },
    {
      id: 'c4-persistencia',
      title: 'ms-reclamos: respuesta y reapertura atómicas',
      perSlide: 2,
      lead: 'ms-reclamos busca el reclamo con el `contactKey` exacto, guarda la respuesta, ajusta el estado y escribe el historial en una sola transacción. Solo publica el evento si el estado cambió, y lo marca como iniciado por el ciudadano.',
      source: 'ms-reclamos/src/reclamos · ms-notifications/src/notifications/notifications.service.ts',
      steps: [
        { title: 'DTO y búsqueda exacta', service: 'ms-reclamos', ref: ['ms-reclamos/src/reclamos/reclamos.controller.ts:66-69', 'ms-reclamos/src/reclamos/dto/citizen-response.dto.ts:3-23', 'ms-reclamos/src/reclamos/reclamos.service.ts:377-389'], sig: 'citizenResponse(payload: CitizenResponseDto)', does: ['`tipo` ∈ {confirmada, disconforme}; `comentario` ≤ 2000; `contactKey` solo `@IsString`.', 'Sin `reclamoId` ni `trackingCode` → `not_found`. Busca por `contactKey` **exacto** + id o código.', 'Un reclamo web (`web:phone:`) pasa la prevalidación, pero acá da `not_found`.'] },
        { title: 'Transacción', service: 'postgres', ref: 'ms-reclamos/src/reclamos/reclamos.service.ts:391-417', sig: 'prisma.$transaction(async (tx) => …)', does: ['`RespuestaCiudadana.create({ tipo, comentario, contactKey })`.', '`disconforme` → `estado: en_proceso`; `confirmada` → `{}`: **no cierra** el reclamo.', '`HistorialAccion` `citizen.response`, `origen: citizen`, estados anterior y nuevo, `referenciaId` y `metadata.tipo`.'] },
        { title: 'Reapertura', service: 'postgres', ref: ['ms-reclamos/src/reclamos/reclamos.service.ts:466-480', 'ms-reclamos/src/reclamos/reclamos.service.ts:424-464', 'ms-reclamos/src/reclamos/dto/citizen-reopen.dto.ts:3-13'], sig: "citizenReopen(payload) → reopen({ reclamoId, motivo }, ['CITIZEN'])", does: ['Busca por código + `contactKey` exacto y delega en `reopen`.', 'TX: `Reapertura`, `estado: en_proceso` e historial `claim.reopened` con `origen: citizen` fijo (:446).', 'No valida el estado previo: reabre desde cualquier estado.'] },
        { title: 'Publicar como ciudadano', service: 'ms-reclamos', ref: ['ms-reclamos/src/reclamos/reclamos.service.ts:418-421', 'ms-notifications/src/notifications/notifications.service.ts:32-34'], sig: "publishStatusChanged(result.reclamo, undefined, ['CITIZEN'])", does: ['Solo si cambió el estado: una confirmación no publica nada.', 'ms-notifications lo descarta con `citizen_initiated_update`: el ciudadano ya tuvo la respuesta en el chat.'] }
      ],
      code: {
        ref: 'ms-reclamos/src/reclamos/reclamos.service.ts',
        start: 381,
        hl: [383, 391, 392, 402, 407, 408, 418, 419],
        text: [
          '    const reclamo = await this.prisma.reclamo.findFirst({',
          '      where: {',
          '        contactKey: payload.contactKey,',
          '⋮391',
          '    const result = await this.prisma.$transaction(async (tx) => {',
          '      const response = await tx.respuestaCiudadana.create({',
          '⋮400',
          '      const updated = await tx.reclamo.update({',
          '        where: { id: reclamo.id },',
          "        data: payload.tipo === 'disconforme' ? { estado: 'en_proceso' } : {},",
          '      });',
          '      await tx.historialAccion.create({',
          '⋮407',
          "          accion: 'citizen.response',",
          "          origen: 'citizen',",
          '⋮418',
          '    if (result.reclamo.estado !== reclamo.estado) {',
          "      await this.publishStatusChanged(result.reclamo, undefined, ['CITIZEN']);"
        ].join('\n'),
        caption: 'Respuesta, estado e historial se confirman juntos; el evento sale después del commit y solo si cambió el estado.'
      },
      notes: {
        say: 'Esta es la única escritura del circuito ciudadano. Todo pasa en una transacción, y el evento se publica fuera de ella, con el rol del ciudadano para que no se le mande una plantilla redundante.',
        points: ['Confirmar no cierra el reclamo: el cierre es del operador (CORE 3).', 'La disconformidad vuelve el reclamo a `en_proceso`.'],
        q: '¿Por qué no recibe una plantilla cuando él mismo responde?',
        a: 'Porque el evento lleva `roles: [CITIZEN]` y ms-notifications lo omite (`citizen_initiated_update`). La confirmación ya llegó en la misma conversación.',
        transition: 'Ahora el evento en general: quién lo dispara y qué lleva.'
      }
    },
    {
      id: 'c4-evento',
      title: 'Evento de cambio de estado: cuándo y con qué contrato',
      perSlide: 2,
      lead: 'Toda transición de estado de un reclamo publica `reclamos.v1.status.changed`. El evento se arma con los datos ya confirmados y una `idempotencyKey` determinista; se emite sin esperar respuesta y, si NATS falla, solo se loguea.',
      source: 'ms-reclamos/src/reclamos/reclamos.service.ts · ms-reclamos/src/reclamos/events/claim-status-changed.event.ts',
      steps: [
        { title: 'Seis disparadores', service: 'ms-reclamos', ref: ['ms-reclamos/src/reclamos/reclamos.service.ts:653-655', 'ms-reclamos/src/reclamos/reclamos.service.ts:516-518', 'ms-reclamos/src/reclamos/reclamos.service.ts:599-601'], sig: 'if (estadoNuevo !== estadoAnterior) await this.publishStatusChanged(reclamo, actorId?, actorRoles?)', does: ['`update` con cambio de `estado` (:653-655), también cuando lo llama ms-routing.', 'Revisión rechazada → `en_proceso` (:516-518); nueva visita → `en_proceso` (:557-559); cierre → `cerrado` (:599-601).', 'Disconformidad (:418-420) y reapertura (:456-462), con rol `CITIZEN`.'] },
        { title: 'Persistir y después publicar', service: 'postgres', ref: ['ms-reclamos/src/reclamos/reclamos.service.ts:571-576', 'ms-reclamos/src/reclamos/reclamos.service.ts:578-601'], sig: 'await prisma.$transaction(…) → publishStatusChanged(…)', does: ['Cada transición hace su `$transaction` y recién después publica.', 'El cierre exige una revisión `aprobada`; si no, **409** y no hay evento.', 'Una revisión aprobada no cambia el estado, así que no notifica.'] },
        { title: 'Envelope versionado', service: 'ms-reclamos', ref: ['ms-reclamos/src/reclamos/reclamos.service.ts:776-797', 'ms-reclamos/src/reclamos/reclamos.service.ts:812-820', 'ms-reclamos/src/reclamos/events/claim-status-changed.event.ts:1-14'], sig: "ClaimStatusChangedEvent { version: '1', correlationId, idempotencyKey, occurredAt, producer, actor, claimId, trackingCode, newStatus, recipient* }", does: ['`idempotencyKey = {id}:{actualizadoEn ISO}:{estado}`: el mismo cambio siempre da la misma clave.', '`recipientPhone` solo si el `contactKey` es `whatsapp:phone:` o `web:phone:`; `recipientEmail` es el `correo`.', 'No viajan DNI, dirección ni descripción del problema.'] },
        { title: 'emit sin respuesta', service: 'nats', ref: 'ms-reclamos/src/reclamos/reclamos.service.ts:799-809', sig: "natsClient.emit('reclamos.v1.status.changed', event).pipe(timeout(5000))", does: ['`emit` es Publish/Subscribe: no espera a ms-notifications; el timeout cubre solo la publicación.', 'Si falla: `logger.error` y sigue. El cambio ya está guardado y **no hay outbox** ni reintento.', 'Sin queue groups: con varias réplicas de ms-notifications, cada una recibiría el evento.'] }
      ],
      code: {
        ref: 'ms-reclamos/src/reclamos/reclamos.service.ts',
        start: 782,
        hl: [782, 784, 788, 789, 794, 796, 802, 803],
        text: [
          "      version: '1',",
          '      correlationId: reclamo.correlationId,',
          '      idempotencyKey: `${reclamo.id}:${reclamo.actualizadoEn.toISOString()}:${reclamo.estado}`,',
          '⋮787',
          '      actor: {',
          '        ...(actorId ? { id: actorId } : {}),',
          '        ...(actorRoles.length ? { roles: actorRoles } : {}),',
          '⋮794',
          '      newStatus: reclamo.estado,',
          '      recipientEmail: reclamo.correo ?? undefined,',
          '      recipientPhone: this.extractContactPhone(reclamo.contactKey),',
          '⋮801',
          '        this.natsClient',
          "          .emit('reclamos.v1.status.changed', event)",
          '          .pipe(timeout(5000)),',
          '      );',
          '    } catch (error: unknown) {',
          '      this.logger.error('
        ].join('\n'),
        caption: 'Contrato versionado con clave de idempotencia determinista; la publicación no bloquea ni revierte el cambio.'
      },
      notes: {
        say: 'El evento es el punto de desacople: ms-reclamos no sabe quién notifica ni por qué canal. Publica un sobre versionado y sigue.',
        points: ['La clave de idempotencia permite al consumidor descartar repeticiones.', 'El actor viaja en el evento para no avisarle al propio ciudadano.', 'El alta no publica: el primer evento es el primer cambio de estado.'],
        q: '¿Qué pasa si NATS no está disponible al publicar?',
        a: 'El cambio ya quedó confirmado en la base: la publicación falla, se loguea y no se reintenta. Es un límite conocido; la solución sería un outbox transaccional.',
        transition: 'Del otro lado, ms-notifications consume el evento.'
      }
    },
    {
      id: 'c4-notif-filtros',
      title: 'ms-notifications: consumo y filtros antes de enviar',
      perSlide: 2,
      lead: 'ms-notifications es un microservicio NATS puro, sin HTTP. Valida el evento contra su propio DTO y aplica cuatro filtros en orden: estado comunicable, actor ciudadano, destinatario e idempotencia. Recién después crea la notificación `pending`.',
      source: 'ms-notifications/src/main.ts · ms-notifications/src/notifications',
      steps: [
        { title: 'Consumo y validación', service: 'ms-notifications', ref: ['ms-notifications/src/main.ts:9-25', 'ms-notifications/src/notifications/notifications.controller.ts:10-13', 'ms-notifications/src/notifications/dto/claim-status-changed.event.ts:20-60'], sig: "@EventPattern('reclamos.v1.status.changed') handleClaimStatusChanged(@Payload() event)", does: ['`ValidationPipe` con `whitelist` + `forbidNonWhitelisted`: un campo de más rechaza el evento entero.', '`actor.id`, `correlationId` y `claimId` deben ser UUID v4; un `actor.id` que no lo sea hace que el evento se descarte.', 'Es un evento: no hay respuesta para el productor, y un rechazo solo queda en el log.'] },
        { title: '1 · Estado comunicable', service: 'ms-notifications', ref: 'ms-notifications/src/notifications/notifications.service.ts:21-30', sig: 'NOTIFICATION_STATUSES || "en_proceso,resuelto,cerrado,rechazado"', does: ['Lista configurable por variable; por defecto, cuatro estados.', 'Otro estado (p. ej. `pendiente`) → `skipped` `status_not_communicable`, sin tocar la base.'] },
        { title: '2 · Actor y 3 · destinatario', service: 'ms-notifications', ref: 'ms-notifications/src/notifications/notifications.service.ts:32-39', sig: 'event.actor.roles?.includes("CITIZEN") · recipient = recipientPhone || recipientEmail', does: ['Si el cambio lo hizo el ciudadano → `citizen_initiated_update`.', 'El teléfono tiene prioridad sobre el correo. Sin ninguno → `no_recipient`.', 'Los `skipped` no dejan registro en la base.'] },
        { title: '4 · Idempotencia y alta', service: 'postgres', ref: 'ms-notifications/src/notifications/notifications.service.ts:41-65', sig: 'notification.findUnique({ where: { idempotencyKey } }) → create({ … }) // status: pending', does: ['Ya `sent` → devuelve `{status: sent, idempotent: true}` sin reenviar.', 'Si no existe, crea `Notification` (`pending`) con canal, destinatario y mensaje; si existía y no estaba `sent`, la reutiliza.', '`idempotencyKey` es la PK: dos copias del mismo evento comparten registro.'] }
      ],
      code: {
        ref: 'ms-notifications/src/notifications/notifications.service.ts',
        start: 21,
        hl: [28, 32, 36, 37, 41, 44],
        text: [
          '    const communicableStatuses = (',
          '      process.env.NOTIFICATION_STATUSES || "en_proceso,resuelto,cerrado,rechazado"',
          '⋮28',
          '    if (!communicableStatuses.includes(event.newStatus)) {',
          '      return { status: "skipped", reason: "status_not_communicable" };',
          '⋮32',
          '    if (event.actor.roles?.includes("CITIZEN")) {',
          '      return { status: "skipped", reason: "citizen_initiated_update" };',
          '⋮36',
          '    const recipient = event.recipientPhone || event.recipientEmail;',
          '    if (!recipient) {',
          '      return { status: "skipped", reason: "no_recipient" };',
          '⋮41',
          '    const existing = await this.prisma.notification.findUnique({',
          '      where: { idempotencyKey: event.idempotencyKey },',
          '    });',
          '    if (existing?.status === "sent") {'
        ].join('\n'),
        caption: 'Cuatro guardas baratas antes de escribir en la base o llamar a Meta.'
      },
      notes: {
        say: 'El consumidor protege al ciudadano de mensajes de más: solo estados que importan, nunca un eco de lo que él mismo hizo, y nunca dos veces la misma notificación.',
        points: ['La idempotencia es del consumidor: no depende de que NATS entregue una sola vez.', 'Los estados comunicables se configuran sin tocar código.'],
        q: '¿Qué evita que el ciudadano reciba dos veces la misma notificación?',
        a: 'La `idempotencyKey` determinista del productor es la PK de `Notification`. Si llega repetida y ya estaba `sent`, se devuelve el resultado sin reenviar.',
        transition: 'Pasados los filtros, se elige el canal.'
      }
    },
    {
      id: 'c4-notif-canal',
      title: 'Elección de canal y plantilla de WhatsApp',
      perSlide: 2,
      lead: 'El canal se elige con el patrón Strategy: WhatsApp si hay teléfono y el canal está habilitado; si no, Log. Fuera de la ventana de 24 h, Meta solo acepta plantillas aprobadas, así que el texto interno se descompone en los parámetros de la plantilla.',
      source: 'ms-notifications/src/notifications',
      steps: [
        { title: 'selectChannel', service: 'ms-notifications', ref: ['ms-notifications/src/notifications/notifications.service.ts:122-131', 'ms-notifications/src/notifications/channel.strategy.ts:1-4'], sig: 'selectChannel(event): NotificationChannelStrategy // NOTIFICATION_CHANNELS || "whatsapp,log"', does: ['`recipientPhone` + `whatsapp` habilitado → `WhatsappChannelStrategy`; cualquier otro caso → `LogChannelStrategy`.', 'Las dos implementan `{ channel; send(recipient, message) }`.', 'No existe un canal de email: un reclamo con solo correo va a Log.'] },
        { title: 'Mensaje público', service: 'ms-notifications', ref: 'ms-notifications/src/notifications/notifications.service.ts:133-141', sig: 'publicMessage(event): string', does: ['«Actualización SmartService: el reclamo REC-… se encuentra {estado}. Usa los botones para responder.»', 'Solo código y estado legible: no viaja ningún dato personal.'] },
        { title: 'Plantilla Meta', service: 'meta', ref: 'ms-notifications/src/notifications/whatsapp-channel.strategy.ts:13-101', sig: 'send(recipient, message) → axios.post(graph.facebook.com/{v}/{phoneNumberId}/messages, { type: "template" })', does: ['Sin token o `phoneNumberId` → error. Sin `META_WHATSAPP_TEMPLATE_NAME` → error. Idioma por defecto `es_AR`.', 'Una regex extrae código y estado del mensaje público; si no coincide, error: los dos textos están acoplados.', 'Body `{{1}}` código, `{{2}}` estado, más 3 quick replies. **Sin timeout** en axios. Devuelve el `id` de Meta como `providerId`.'] },
        { title: 'Canal Log', service: 'ms-notifications', ref: 'ms-notifications/src/notifications/log-channel.strategy.ts:5-13', sig: "send() → logger.log('[NOTIFICATION] simulated delivery | recipient=[REDACTED] | content=[REDACTED]')", does: ['Simula la entrega sin exponer destinatario ni contenido, y devuelve `providerId: log-{timestamp}`.', 'La notificación queda `sent` aunque **nadie recibió nada**: por ejemplo, en un reclamo web con solo correo.'] }
      ],
      code: {
        ref: 'ms-notifications/src/notifications/whatsapp-channel.strategy.ts',
        start: 15,
        hl: [15, 21, 24, 41, 42, 47, 52],
        text: [
          '    if (!token || !phoneNumberId)',
          '      throw new Error("Meta WhatsApp channel is not configured");',
          '⋮21',
          '    if (!templateName)',
          '      throw new Error("META_WHATSAPP_TEMPLATE_NAME is not configured");',
          '⋮24',
          '    const [trackingCode, status] = this.extractTemplateParameters(message);',
          '⋮39',
          '              type: "body",',
          '              parameters: [',
          '                { type: "text", text: trackingCode },',
          '                { type: "text", text: status },',
          '⋮47',
          '              sub_type: "quick_reply",',
          '              index: "0",',
          '⋮52',
          '                  payload: `smartservice|${trackingCode}|confirm`,'
        ].join('\n'),
        caption: 'Un error de configuración es una excepción dentro de `send()`: cuenta como intento fallido y entra en los reintentos.'
      },
      notes: {
        say: 'Strategy permite cambiar el canal sin tocar el flujo. La plantilla es una restricción de Meta: no se puede iniciar una conversación con texto libre.',
        points: ['El payload del botón cierra el circuito con el webhook (fase de botones).', 'Log sirve para desarrollo, pero en producción marca `sent` sin entregar.'],
        q: '¿Por qué una plantilla y no un mensaje de texto?',
        a: 'Porque la notificación casi siempre llega fuera de la ventana de 24 h, y ahí Meta solo acepta plantillas aprobadas. Además, la plantilla trae los botones de respuesta.',
        transition: '¿Y si Meta falla?'
      }
    },
    {
      id: 'c4-notif-reintentos',
      title: 'Reintentos con backoff y registro de cada intento',
      lead: 'Cada intento queda registrado en `NotificationAttempt`. El éxito se guarda en una transacción junto con el estado `sent`; cada fallo espera un backoff exponencial y, si se agotan los intentos, la notificación queda `failed`.',
      source: 'ms-notifications/src/notifications/notifications.service.ts · ms-notifications/src/notifications/retry-policy.ts',
      steps: [
        { title: 'Política', service: 'ms-notifications', ref: 'ms-notifications/src/notifications/retry-policy.ts:5-15', sig: 'maxAttempts() = max(1, NOTIFICATION_MAX_ATTEMPTS || 3) · delayMs(n) = base · 2^(n−1), base = NOTIFICATION_RETRY_BASE_MS || 500', does: ['Por defecto, 3 intentos con esperas de 500 ms y 1000 ms.', 'Se configura por variables, sin cambiar código.'] },
        { title: 'Intento exitoso', service: 'postgres', ref: 'ms-notifications/src/notifications/notifications.service.ts:70-91', sig: 'prisma.$transaction([notificationAttempt.create({ status: "sent", providerId }), notification.update({ status: "sent", attempts })])', does: ['El intento y el estado final se guardan juntos.', 'Devuelve `{status: sent, attempts}`.'] },
        { title: 'Intento fallido', service: 'postgres', ref: 'ms-notifications/src/notifications/notifications.service.ts:92-105', sig: 'notificationAttempt.create({ status: "failed", errorMessage }) → delay(delayMs(attempt))', does: ['Guarda el mensaje de error de cada intento.', 'Espera solo si quedan intentos; el reintento ocurre **en memoria**, dentro del mismo handler.'] },
        { title: 'Agotado', service: 'ms-notifications', ref: 'ms-notifications/src/notifications/notifications.service.ts:108-119', sig: 'notification.update({ status: "failed", attempts: maxAttempts, lastError })', does: ['`failed` con el último error y un `logger.error` con la clave.', 'No hay cola de reintentos ni DLQ: si el proceso se reinicia en medio de los intentos, la notificación queda `pending`.'] }
      ],
      code: {
        ref: 'ms-notifications/src/notifications/notifications.service.ts',
        start: 67,
        hl: [67, 70, 72, 73, 84, 92, 94, 102, 103, 110],
        text: [
          '    const maxAttempts = this.retryPolicy.maxAttempts();',
          '⋮70',
          '    for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {',
          '      try {',
          '        const result = await channel.send(recipient, message);',
          '        await this.prisma.$transaction([',
          '⋮84',
          '            data: { status: "sent", attempts: attempt, lastError: null },',
          '⋮92',
          '      } catch (error: unknown) {',
          '        lastError = error instanceof Error ? error.message : String(error);',
          '        await this.prisma.notificationAttempt.create({',
          '⋮102',
          '        if (attempt < maxAttempts) {',
          '          await this.delay(this.retryPolicy.delayMs(attempt));',
          '⋮110',
          '      data: { status: "failed", attempts: maxAttempts, lastError },'
        ].join('\n'),
        caption: 'Cada intento deja una fila; el estado final es `sent` o `failed`, nunca se pierde en silencio.'
      },
      notes: {
        say: 'La notificación tiene trazabilidad completa: se sabe cuántos intentos hubo, cuándo y con qué error. La resiliencia es simple: reintentos en memoria con backoff exponencial.',
        points: ['El reclamo nunca se ve afectado por un fallo de notificación.', 'Mejora posible: cola persistente o JetStream para reintentos entre reinicios.'],
        q: '¿Qué pasa si Meta está caído?',
        a: 'Tres intentos con 500 ms y 1000 ms de espera, cada uno registrado en `NotificationAttempt`, y la notificación queda `failed`. El reclamo ya cambió de estado: el fallo es aislado.',
        transition: 'Cierre del circuito: qué pasa con la conversación después del alta.'
      }
    },
    {
      id: 'c4-conversacion',
      title: 'Ciclo de la conversación después del reclamo',
      perSlide: 3,
      lead: 'Cuando se crea el reclamo, la conversación pasa a la fase `closed`. Desde ahí, el handler de esa fase decide entre arrancar un reclamo nuevo, contestar una cortesía o recordar cómo consultar el estado.',
      source: 'ms-ai/src/conversation · ms-ai/src/ai-process',
      steps: [
        { title: 'Fin del alta', service: 'ms-ai', ref: ['ms-ai/src/conversation/states/collecting-claim-data.state.ts:167-176', 'ms-ai/src/conversation/conversation-messages.ts:111-126'], sig: "{ ...mergedState, phase: 'closed', lastTrackingCode: reclamo.trackingCode }", does: ['Guarda el último código en el estado de Redis.', 'En WhatsApp: «Cuando haya novedades te avisamos por acá. También podés escribirme ESTADO REC-… …».'] },
        { title: 'Handler por fase', service: 'ms-ai', ref: ['ms-ai/src/ai-process/ai-process.module.ts:63-75', 'ms-ai/src/ai-process/ai-process.service.ts:76-93'], sig: 'CONVERSATION_STATE_HANDLERS = [awaiting, collecting, closed] · find(h => h.canHandle(phase))', does: ['Patrón State: cada fase es una clase con `canHandle` y `handle`.', 'Las consultas y respuestas ciudadanas se interceptan **antes** (fase de intercepción) y no cambian la fase.'] },
        { title: 'Reglas de closed', service: 'ms-ai', ref: 'ms-ai/src/conversation/states/closed-conversation.state.ts:26-82', sig: 'handle(payload, state): Promise<ConversationStateHandlerResult>', does: ['Saludo → borrador nuevo + `closedGreeting`; solo intención → `closedRestart`.', '«otro reclamo» o un mensaje que ya trae datos → pasa directo a `CollectingClaimDataState`.', 'Cortesía → «¡De nada!…»; cualquier otra cosa → `closedHelp`, sin cambiar la fase.'] },
        { title: 'Borrador nuevo', service: 'redis', ref: 'ms-ai/src/conversation/states/closed-conversation.state.ts:108-124', sig: 'newDraft(payload, state, mensajes): ConversationState', does: ['Conserva solo `correo`, `dni` y `lastTrackingCode`; pone `phase: collecting_claim_data` y `greeted: true`.', 'No repregunta la identidad: «Uso los mismos datos de contacto de la vez anterior».'] },
        { title: 'Pistas de seguimiento', service: 'ms-ai', ref: ['ms-ai/src/conversation/conversation-messages.ts:12-21', 'ms-ai/src/conversation/conversation-messages.ts:128-162'], sig: 'WHATSAPP_TRACKING_HINT · closedGreeting · closedHelp', does: ['La bienvenida de WhatsApp sugiere `ESTADO REC-ABC123`.', '`closedHelp`: «Tu reclamo REC-… ya está registrado. Para ver cómo va, escribí ESTADO REC-….».'] },
        { title: '«Menú rápido»', service: 'meta', ref: ['ms-notifications/src/notifications/whatsapp-channel.strategy.ts:45-77', 'gateway/src/webhooks/handlers/dispatch.handler.ts:201-213'], sig: 'quick_reply index 0 · 1 · 2', does: ['Lo que la documentación llama «menú rápido» son los 3 quick replies de la plantilla.', 'No existe un menú de texto ni mensajes `interactive` (list o button) en gateway, ms-ai o ms-reclamos.'] }
      ],
      code: {
        ref: 'ms-ai/src/conversation/states/closed-conversation.state.ts',
        start: 32,
        hl: [32, 41, 51, 52, 55, 58],
        text: [
          '    if (this.support.isGreetingMessage(text)) {',
          '⋮36',
          "        'conversation_reopened_by_greeting',",
          '⋮41',
          '    if (this.support.isClaimIntentOnly(text)) {',
          '⋮45',
          "        'conversation_restarted',",
          '⋮50',
          '    if (',
          '      this.support.shouldRestartAfterClosure(text) ||',
          '      this.support.looksLikeClaimContent(text)',
          '    ) {',
          '      // El mensaje ya trae un reclamo nuevo: se procesa sin pedir los datos otra vez.',
          '      return this.collectingState.handle(payload, this.newDraft(payload, state, []));',
          '⋮58',
          '    const assistantMessage = this.support.isCourtesyMessage(text)',
          '      ? ConversationMessages.closedCourtesy()',
          '      : ConversationMessages.closedHelp(state, payload.channel);'
        ].join('\n'),
        caption: 'El estado `closed` no es un callejón sin salida: decide si arranca otro reclamo o solo orienta.'
      },
      notes: {
        say: 'Después del alta, la conversación no termina: queda en closed, recuerda el último código y deja hacer un reclamo nuevo sin volver a pedir la identidad.',
        points: ['El patrón State aísla las reglas de cada fase.', 'La consulta y la respuesta ciudadana funcionan en cualquier fase porque se interceptan antes.'],
        q: '¿Qué pasa si después del reclamo el ciudadano escribe «gracias»?',
        a: '`isCourtesyMessage` → «¡De nada! Si necesitás algo más, escribime por acá.», estado `conversation_closed_no_action`, y la fase sigue en `closed`.',
        transition: 'Del lado municipal, todo esto se ve en el historial.'
      }
    },
    {
      id: 'c4-panel',
      title: 'Visibilidad interna: historial del reclamo',
      lead: 'Lo que hizo el ciudadano queda en `HistorialAccion` y se ve en el detalle del reclamo del panel. Las notificaciones y sus intentos, en cambio, viven solo en la base de ms-notifications.',
      source: 'gateway/src/reclamos · ms-reclamos/src/reclamos · admin-dashboard/src',
      steps: [
        { title: 'Endpoint de historial', service: 'gateway', ref: ['gateway/src/reclamos/reclamos.controller.ts:126-140', 'gateway/src/reclamos/reclamos.service.ts:330'], sig: "@Roles('ADMIN','AGENT') @Permissions('VIEW_RECLAMOS') GET /api/reclamos/:id/history", does: ['`ParseUUIDPipe` v4 y alcance territorial del usuario.', 'send `reclamos.history` con `{id, ...scope}`.'] },
        { title: 'Consulta en ms-reclamos', service: 'postgres', ref: ['ms-reclamos/src/reclamos/reclamos.controller.ts:81-85', 'ms-reclamos/src/reclamos/reclamos.service.ts:303-320'], sig: 'getHistory(id, scope)', does: ['Verifica que el reclamo esté en el alcance; si no, `NotFoundException`.', '`historialAccion.findMany` ordenado por `creadoEn` ascendente.'] },
        { title: 'Proxy del dashboard', service: 'admin', ref: ['admin-dashboard/src/app/api/reclamos/[id]/history/route.ts:3-9', 'admin-dashboard/src/services/reclamos.service.ts:130-136'], sig: 'GET /api/reclamos/[id]/history → proxyGatewayAuth(…)', does: ['El route handler de Next reenvía las cookies de sesión al gateway (`admin-dashboard/src/lib/gateway-auth-proxy.ts:17-42`).', '`reclamosService.getHistory(id)` se pide junto con el detalle, con `Promise.all` (`reclamos-panel.tsx:235-237`).'] },
        { title: 'Etiquetas y actor', service: 'admin', ref: ['admin-dashboard/src/components/reclamos-panel.tsx:44-61', 'admin-dashboard/src/components/reclamos-panel.tsx:639-663'], sig: 'HISTORY_ACTION_LABELS · historyActionLabel(entry)', does: ['`citizen.response` → «Respuesta del ciudadano»; `claim.reopened` → «Reclamo reabierto».', 'Actor «Ciudadano» si `origen === citizen`; muestra estado anterior → nuevo, `metadata.tipo` y el motivo.'] },
        { title: 'Sin vista de entregas', service: 'ms-notifications', ref: 'ms-notifications/src/notifications/notifications.controller.ts:10-13', sig: "único handler: @EventPattern('reclamos.v1.status.changed')", does: ['No hay endpoint ni pantalla para `Notification` o `NotificationAttempt`.', 'Saber si una plantilla llegó requiere consultar esa base directamente.'] },
        { title: 'Auditoría técnica', service: 'ms-audit', ref: ['ms-notifications/src/audit/audit-logging.module.ts:8', 'ms-audit/src/audit/audit.controller.ts:13'], sig: "APP_INTERCEPTOR AuditLoggingInterceptor → emit('audit.log')", does: ['Cada handler NATS emite `audit.log` con servicio, acción, resultado y duración.', 'Es auditoría técnica, no el historial de negocio del reclamo.'] }
      ],
      notes: {
        say: 'El municipio ve en el historial cada respuesta y cada reapertura del ciudadano, con su actor. Lo que no ve es el detalle de entrega de las notificaciones.',
        points: ['El historial es la fuente de verdad del negocio; la auditoría es técnica.', 'La reapertura de origen administrativo también figuraría como «Ciudadano» (`origen` fijo).'],
        q: '¿Dónde ve el operador que el ciudadano respondió?',
        a: 'En el detalle del reclamo, sección «Historial del reclamo»: «Respuesta del ciudadano», actor «Ciudadano», el cambio de estado y el tipo de respuesta.',
        transition: 'Resumen de contratos y datos.'
      }
    }
  ],
  tables: [
    {
      id: 'endpoints',
      title: 'Endpoints del gateway que intervienen',
      subtitle: 'Entradas públicas del ciudadano y comandos del operador que disparan notificaciones.',
      columns: ['Método · ruta', 'Acceso', 'Destino'],
      mono: [0],
      perSlide: 9,
      source: 'gateway/src/reclamos/reclamos.controller.ts · gateway/src/webhooks/webhooks.controller.ts · gateway/src/inbound/inbound.controller.ts',
      rows: [
        ['POST /api/reclamos/seguimiento', '`@Public` · 10 consultas cada 15 min por IP (`reclamos.controller.ts:92-106`)', '`reclamos.public-tracking`'],
        ['GET /api/webhooks/meta/whatsapp', '`@Public` · verify token (`webhooks.controller.ts:28-53`)', 'Verificación de Meta'],
        ['POST /api/webhooks/meta/whatsapp', '`@Public` · HMAC `X-Hub-Signature-256` (`:55-84`)', '`ai.process-inbound-message`, después del debounce'],
        ['POST /api/inbound/messages', '`@Public` · 202 · **rechaza** `whatsapp` con 403 (`inbound.controller.ts:29-51`)', '`ai.process-inbound-message`'],
        ['GET /api/reclamos/:id/history', 'JWT ADMIN/AGENT + `VIEW_RECLAMOS` (`:126-140`)', '`reclamos.history`'],
        ['PATCH /api/reclamos/:id', 'JWT ADMIN/AGENT + `MANAGE_RECLAMOS` (`:226-247`)', '`reclamos.update` → evento si cambia `estado`'],
        ['POST /api/reclamos/:id/resolution-review', 'JWT ADMIN/AGENT + `MANAGE_RECLAMOS` (`:142-155`)', '`reclamos.resolution.review` → evento si es `rechazada`'],
        ['POST /api/reclamos/:id/new-visit', 'JWT ADMIN/AGENT + `MANAGE_RECLAMOS` (`:157-170`)', '`reclamos.new-visit.request` → evento'],
        ['POST /api/reclamos/:id/close', 'JWT ADMIN/AGENT + `MANAGE_RECLAMOS` (`:172-185`)', '`reclamos.close` → evento (409 sin revisión aprobada)']
      ],
      note: 'Salidas hacia Meta (no son endpoints del gateway): `POST graph.facebook.com/{v}/{phoneNumberId}/messages`, como texto desde el gateway y como plantilla desde ms-notifications.',
      notes: { say: 'El ciudadano entra por dos puertas públicas: el formulario de seguimiento y el webhook. Todo lo que notifica lo dispara el operador desde endpoints protegidos.', points: ['No hay endpoint para reabrir desde el panel.', 'El inbound genérico no acepta WhatsApp: solo entra por el webhook firmado.'] }
    },
    {
      id: 'subjects',
      title: 'Subjects NATS del seguimiento y la notificación',
      subtitle: '`send` espera respuesta con timeout; `emit` es un evento sin respuesta.',
      columns: ['Subject', 'Tipo', 'Emisor', 'Receptor'],
      mono: [0, 2, 3],
      perSlide: 10,
      source: 'gateway/src · ms-ai/src/conversation · ms-reclamos/src/reclamos/reclamos.controller.ts · ms-notifications/src/notifications',
      rows: [
        ['reclamos.public-tracking', 'send · 10 s', 'gateway reclamos.service.ts:230', 'ms-reclamos controller:56'],
        ['ai.process-inbound-message', 'send · 10 s', 'gateway inbound.service.ts:222', 'ms-ai ai-process.controller.ts:15'],
        ['reclamos.whatsapp-tracking', 'send · 8 s', 'ms-ai support:138', 'ms-reclamos controller:61'],
        ['reclamos.citizen.response', 'send · 8 s', 'ms-ai support:387', 'ms-reclamos controller:66'],
        ['reclamos.citizen.reopen', 'send · 8 s', 'ms-ai support:404', 'ms-reclamos controller:76'],
        ['reclamos.reopen', 'send', '— (sin productor; solo specs)', 'ms-reclamos controller:71'],
        ['reclamos.history', 'send · 10 s', 'gateway reclamos.service.ts:330', 'ms-reclamos controller:81'],
        ['reclamos.update', 'send', 'gateway reclamos.service.ts:356 · ms-routing routing.service.ts:1823', 'ms-reclamos controller:102'],
        ['reclamos.resolution.review · new-visit.request · close', 'send · 10 s', 'gateway reclamos.service.ts:337 / 344 / 348', 'ms-reclamos controller:87 / 92 / 97'],
        ['reclamos.v1.status.changed', '**emit · 5 s**', 'ms-reclamos reclamos.service.ts:802', 'ms-notifications controller:10']
      ],
      note: 'Ningún servicio configura *queue groups*: con varias réplicas de ms-notifications, cada una recibiría el evento. La idempotencia lo mitiga en parte.',
      notes: { say: 'La consulta y la respuesta son request/reply porque el ciudadano espera la contestación. La notificación es un evento porque nadie la espera.', points: ['Los timeouts de 8 s de ms-ai entran dentro de los 10 s del gateway.'] }
    },
    {
      id: 'visibilidad',
      title: 'Qué datos ve el ciudadano en cada canal',
      subtitle: 'La proyección se aplica en la consulta a la base (`select`), no al serializar.',
      columns: ['Campo de Reclamo', 'Web', 'WhatsApp', 'Notificación'],
      perSlide: 12,
      source: 'ms-reclamos/src/reclamos/reclamos.service.ts:351-375 · ms-ai/src/conversation/conversation-state-support.service.ts:280-318 · ms-notifications/src/notifications/notifications.service.ts:133-141',
      rows: [
        ['`codigoSeguimiento`', '✅ `trackingCode`', '✅', '✅ `{{1}}`'],
        ['`estado`', '✅ valor crudo (`en_proceso`)', '✅ etiqueta + paso siguiente', '✅ etiqueta `{{2}}`'],
        ['`categoria`', '✅ valor crudo', '✅ etiqueta', '❌'],
        ['`actualizadoEn`', '✅ `toLocaleString(es-AR)`', '✅ dd/mm/aaaa', '❌'],
        ['`id` (UUID interno)', '❌', '❌', '❌ (solo `claimId` en el evento)'],
        ['`correlationId`, `contactKey`, `canal`', '❌', '❌', '❌'],
        ['`correo`, `dni`', '❌', '❌', '❌ (`recipientEmail` solo en el evento)'],
        ['`problema`, `direccion`, `lat`, `lng`', '❌', '❌', '❌'],
        ['`prioridad`, `municipalityId`, `areaId`', '❌', '❌', '❌'],
        ['`observaciones`, `metadata`', '❌', '❌', '❌'],
        ['`creadoEn`, `resolvedAt`', '❌', '❌', '❌'],
        ['Historial, respuestas, reaperturas, evidencias', '❌', '❌', '❌']
      ],
      notes: { say: 'El ciudadano ve cuatro datos: código, estado, categoría y fecha. Todo lo demás, incluidos sus propios datos personales, queda adentro.', points: ['La web muestra valores crudos; WhatsApp, etiquetas legibles.'] }
    },
    {
      id: 'comandos',
      title: 'Qué hace cada mensaje del ciudadano',
      subtitle: 'Reglas deterministas de `ConversationStateSupportService`: no interviene la IA.',
      columns: ['Mensaje', 'Resultado', 'Efecto'],
      perSlide: 6,
      source: 'ms-ai/src/conversation/conversation-state-support.service.ts:146-366',
      rows: [
        ['`ESTADO REC-X` · `ESTADO X` (sin prefijo) · «¿cómo va REC-X?»', '`tracking_found` / `tracking_not_found`', 'Solo lectura; no cambia la fase'],
        ['«quiero consultar mi reclamo» (sin código)', '`tracking_code_required`', '`awaitingTrackingCode: true`: el siguiente mensaje se lee como código'],
        ['`REC-X REC-Y` (dos códigos)', '`tracking_code_required`', 'Pide un solo código'],
        ['Botón «Confirmar resolución» · `REC-X CONFORME`', '`citizen_response_recorded`', '`RespuestaCiudadana(confirmada)`; **no** cambia el estado'],
        ['Botón «No se resolvió» · `REC-X DISCONFORME: motivo`', '`citizen_response_recorded`', '`disconforme` → `en_proceso`; evento con `CITIZEN`'],
        ['`REC-X DISCONFORME` con el reclamo `cerrado`', '`claim_reopened`', 'Solo `Reapertura` + `claim.reopened`'],
        ['Botón «Solicitar reapertura» · `REC-X REABRIR`', '`claim_reopened`', '`Reapertura` → `en_proceso`, desde cualquier estado'],
        ['`REC-X no estoy satisfecho`', '`citizen_response_recorded`', '⚠️ Se registra como `confirmada`'],
        ['«Confirmo la resolución del reclamo REC-X»', '`tracking_found`', '⚠️ «confirmo» no es «conforme»: queda como consulta'],
        ['Comando sobre un reclamo creado por la web', '`citizen_response_not_found`', '⚠️ La consulta acepta `web:phone`, la respuesta exige el `contactKey` exacto'],
        ['Cualquier otro texto', '`null`', 'Sigue a la máquina de estados (puede iniciar un reclamo)']
      ],
      notes: { say: 'Esta tabla es el contrato conversacional del CORE 4. Los tres casos marcados son límites reales que encontramos al trazar las regex.', points: ['Los botones producen exactamente los comandos escritos.', 'Ninguna respuesta valida el estado previo del reclamo.'] }
    },
    {
      id: 'modelo',
      title: 'Modelo de datos involucrado',
      subtitle: 'Dos bases (`ms-reclamos` y `ms-notifications`) y estado efímero en Redis.',
      columns: ['Tabla / clave', 'Campos clave', 'Escrita por'],
      mono: [0],
      perSlide: 9,
      source: 'ms-reclamos/prisma/schema.prisma · ms-notifications/prisma/schema.prisma · gateway/src · ms-ai/src/ai-process',
      rows: [
        ['Reclamo', '`codigoSeguimiento @unique`, `contactKey` (índice), `estado`, `correo?`, `actualizadoEn @updatedAt`', 'Cambios de estado (operador, routing, ciudadano)'],
        ['HistorialAccion', '`accion`, `origen`, `actorId?`, estados anterior y nuevo, `motivo?`, `referenciaId?`, `metadata?`', 'Cada transición, en la misma TX'],
        ['RespuestaCiudadana', '`tipo` (`confirmada` | `disconforme`), `comentario?`, `contactKey?`', '`citizenResponse`'],
        ['Reapertura', '`motivo`, `actorId?`', '`reopen` (vía `citizenReopen`)'],
        ['RevisionResolucion · NuevaVisita', '`resultado` · motivo de la visita', 'Operador (CORE 3); el cierre exige `aprobada`'],
        ['Notification', '`idempotencyKey @id`, `claimId`, `channel`, `recipient`, `message`, `status` (pending · sent · failed), `attempts`, `lastError?`', 'ms-notifications'],
        ['NotificationAttempt', '`attemptNumber`, `status`, `providerId?` (wamid), `errorMessage?`, `@@unique([notificationId, attemptNumber])`', 'Un registro por intento'],
        ['smartservice:public-tracking:ratelimit:{sha256(ip)}', 'Contador · TTL 900 s · máximo 10', 'gateway (falla cerrada: 503)'],
        ['ms-ai:conversation:{contactKey}', '`phase`, `lastTrackingCode`, `awaitingTrackingCode`, `mensajes` · TTL 86400 s', 'ms-ai']
      ],
      notes: { say: 'El negocio vive en la base de ms-reclamos; la entrega, en la de ms-notifications. Redis solo guarda el límite de consultas y la conversación.', points: ['`Notification` usa la clave de idempotencia como PK.', 'El historial guarda cada respuesta con su origen.'] }
    },
    {
      id: 'config',
      title: 'Configuración relevante',
      subtitle: 'Nombres de variables y valores por defecto; los secretos se muestran como [REDACTED].',
      columns: ['Servicio', 'Variable', 'Valor por defecto / uso'],
      mono: [1],
      perSlide: 9,
      source: 'ms-notifications/src/notifications · gateway/src/whatsapp/whatsapp.service.ts · ms-ai/src/ai-process',
      rows: [
        ['ms-notifications', 'NOTIFICATION_STATUSES', '`en_proceso,resuelto,cerrado,rechazado`'],
        ['ms-notifications', 'NOTIFICATION_CHANNELS', '`whatsapp,log` (el orden no importa: `includes`)'],
        ['ms-notifications', 'NOTIFICATION_MAX_ATTEMPTS · NOTIFICATION_RETRY_BASE_MS', '3 · 500 ms'],
        ['ms-notifications', 'META_WHATSAPP_TEMPLATE_NAME · _LANGUAGE', '**obligatoria** (`.env.example`: `smartservice_claim_status_v2`) · `es_AR`'],
        ['ms-notifications', 'META_WHATSAPP_ACCESS_TOKEN · META_WHATSAPP_PHONE_NUMBER_ID', '[REDACTED] · sin ellos, cada intento falla'],
        ['gateway', 'META_WHATSAPP_ACCESS_TOKEN · META_API_VERSION', '[REDACTED] (respuestas por chat) · `v25.0`'],
        ['gateway', 'META_WHATSAPP_APP_SECRET · META_WHATSAPP_WEBHOOK_VERIFY_TOKEN', '[REDACTED] · firma HMAC y verificación del webhook'],
        ['ms-ai', 'AI_CONVERSATION_TTL_SECONDS', '86400'],
        ['gateway', 'Límite de consultas públicas', 'Fijo en el código: 10 cada 900 s, sin variable']
      ],
      note: 'ms-notifications solo tiene `.env.example`. En el entorno local revisado, `META_WHATSAPP_ACCESS_TOKEN` no figura en `gateway/.env`.',
      notes: { say: 'Casi todo el comportamiento de la notificación se ajusta por variables: qué estados, qué canal y cuántos reintentos.', points: ['Sin nombre de plantilla, la notificación falla: no hay valor por defecto.'] }
    }
  ],

  stateMachines: [
    {
      id: 'respuesta',
      title: 'Decisión ante un mensaje de WhatsApp',
      subtitle: 'Intercepción determinista antes de la máquina de estados y de OpenAI.',
      width: 1000,
      height: 520,
      source: 'ms-ai/src/conversation/conversation-state-support.service.ts:146-300 · ms-ai/src/ai-process/ai-process.service.ts:37-74',
      nodes: [
        { id: 'in', label: 'Mensaje WhatsApp', sub: 'handleCitizenFollowup', x: 100, y: 80, w: 190, tone: 'start' },
        { id: 'cmd', label: '¿Código + comando?', sub: 'isCitizenResponseRequest', x: 365, y: 80, w: 230 },
        { id: 'pre', label: 'Prevalidación', sub: 'whatsapp-tracking', x: 630, y: 80, w: 180 },
        { id: 'nf', label: 'not_found', sub: 'inexistente o ajeno', x: 885, y: 80, w: 180, tone: 'warn' },
        { id: 'reop', label: '¿Reabrir?', sub: 'REABRIR o cerrado', x: 630, y: 250, w: 200 },
        { id: 'reopen', label: 'citizen.reopen', sub: 'claim_reopened', x: 885, y: 250, w: 180, tone: 'end' },
        { id: 'resp', label: 'citizen.response', sub: 'citizen_response_recorded', x: 630, y: 420, w: 250, tone: 'end' },
        { id: 'trk', label: '¿Consulta?', sub: 'isTrackingRequest', x: 365, y: 250, w: 200 },
        { id: 'nul', label: 'null', sub: 'sigue el flujo normal', x: 100, y: 250, w: 190, tone: 'warn' },
        { id: 'code', label: '¿Un solo código?', sub: 'tracking_code_required', x: 365, y: 420, w: 240 },
        { id: 'found', label: 'Consulta', sub: 'whatsapp-tracking', x: 100, y: 420, w: 180, tone: 'end' }
      ],
      edges: [
        { from: 'in', to: 'cmd', label: '' },
        { from: 'cmd', to: 'pre', label: 'sí', ly: -12 },
        { from: 'pre', to: 'nf', label: 'no', dashed: true, ly: -12 },
        { from: 'pre', to: 'reop', label: 'ok', lx: 22 },
        { from: 'reop', to: 'reopen', label: 'sí', ly: -12 },
        { from: 'reop', to: 'resp', label: 'no', lx: 22 },
        { from: 'cmd', to: 'trk', label: 'no', lx: 22 },
        { from: 'trk', to: 'nul', label: 'no', dashed: true, ly: -12 },
        { from: 'trk', to: 'code', label: 'sí', lx: 22 },
        { from: 'code', to: 'found', label: 'sí', ly: -12 }
      ],
      list: [
        { title: 'Sin IA', text: 'Todo se decide con regex antes de OpenAI y de los estados.', ref: 'ms-ai/src/ai-process/ai-process.service.ts:37-74' },
        { title: 'awaitingTrackingCode', text: 'Si falta el código, el siguiente mensaje se interpreta como código.', ref: 'ms-ai/src/conversation/conversation-state-support.service.ts:257-279' },
        { title: 'Misma fase', text: 'La intercepción guarda el estado sin cambiar `phase`.' },
        { title: 'Anti-enumeración', text: 'Código inexistente o de otro número: el mismo mensaje.' }
      ],
      notes: { say: 'Antes de pasar a la IA, ms-ai se pregunta si el mensaje es una respuesta o una consulta. Si no es ninguna de las dos, devuelve null y la conversación sigue normalmente.', points: ['La prevalidación protege la escritura: primero se confirma la pertenencia.', 'Una reapertura y una respuesta son caminos distintos.'] }
    },
    {
      id: 'notificacion',
      title: 'Ciclo de vida de una notificación',
      subtitle: 'De `reclamos.v1.status.changed` a `sent` o `failed`.',
      width: 1000,
      height: 520,
      source: 'ms-notifications/src/notifications/notifications.service.ts:20-120 · ms-notifications/src/notifications/retry-policy.ts:5-15',
      nodes: [
        { id: 'ev', label: 'Evento', sub: 'status.changed', x: 110, y: 90, w: 190, tone: 'start' },
        { id: 'fil', label: 'Filtros', sub: 'estado · actor · destinatario', x: 360, y: 90, w: 240 },
        { id: 'skip', label: 'skipped', sub: 'sin registro', x: 360, y: 270, w: 190, tone: 'warn' },
        { id: 'idem', label: '¿Ya enviada?', sub: 'findUnique(idempotencyKey)', x: 640, y: 90, w: 240 },
        { id: 'dup', label: 'sent', sub: 'idempotent: true', x: 890, y: 90, w: 170, tone: 'end' },
        { id: 'pend', label: 'pending', sub: 'Notification.create', x: 640, y: 270, w: 210 },
        { id: 'send', label: 'Intento n', sub: 'channel.send()', x: 640, y: 440, w: 200 },
        { id: 'wait', label: 'Backoff', sub: '500 · 1000 ms', x: 890, y: 270, w: 170 },
        { id: 'sent', label: 'sent', sub: 'TX intento + estado', x: 890, y: 440, w: 170, tone: 'end' },
        { id: 'failed', label: 'failed', sub: 'lastError · logger.error', x: 360, y: 440, w: 220, tone: 'warn' }
      ],
      edges: [
        { from: 'ev', to: 'fil', label: '' },
        { from: 'fil', to: 'skip', label: 'no pasa', dashed: true, lx: 46 },
        { from: 'fil', to: 'idem', label: 'pasa', ly: -12 },
        { from: 'idem', to: 'dup', label: 'sí', ly: -12 },
        { from: 'idem', to: 'pend', label: 'no', lx: 22 },
        { from: 'pend', to: 'send', label: '' },
        { from: 'send', to: 'sent', label: 'ok', ly: -12 },
        { from: 'send', to: 'wait', label: 'error', dashed: true, curve: 40 },
        { from: 'wait', to: 'send', label: 'reintento', curve: 40 },
        { from: 'send', to: 'failed', label: 'agotado', dashed: true, ly: -12 }
      ],
      list: [
        { title: 'Idempotencia', text: '`idempotencyKey` es la PK: un evento repetido no se reenvía.', ref: 'ms-notifications/src/notifications/notifications.service.ts:41-50' },
        { title: 'Reintentos en memoria', text: '3 intentos por defecto; no sobreviven a un reinicio.', ref: 'ms-notifications/src/notifications/retry-policy.ts:5-15' },
        { title: 'Independencia', text: 'Un fallo de entrega no revierte el cambio de estado del reclamo.' },
        { title: 'Log', text: 'Sin teléfono o sin WhatsApp habilitado: entrega simulada, `sent`.', ref: 'ms-notifications/src/notifications/log-channel.strategy.ts:9-12' }
      ],
      notes: { say: 'Cada notificación termina en uno de tres finales: omitida, enviada o fallida. Y se puede reconstruir intento por intento.', points: ['Los `skipped` no dejan registro en la base de ms-notifications.'] }
    }
  ],

  patternsLead: 'Patrones con clase concreta en el circuito de seguimiento y notificación.',
  patterns: [
    { name: 'Event-Driven / Publish-Subscribe', kind: 'Integración', classes: 'publishStatusChanged → @EventPattern(reclamos.v1.status.changed)', ref: 'ms-reclamos/src/reclamos/reclamos.service.ts:776-810', why: 'El dominio no conoce la entrega: publica un sobre versionado (`version: 1`) y ms-notifications decide.' },
    { name: 'Idempotent Consumer', kind: 'Integración', classes: 'Notification.idempotencyKey (PK) + findUnique', ref: 'ms-notifications/src/notifications/notifications.service.ts:41-50', why: 'Un mismo cambio de estado nunca se notifica dos veces.' },
    { name: 'Strategy (canal)', kind: 'Comportamiento', classes: 'NotificationChannelStrategy · WhatsappChannelStrategy · LogChannelStrategy', ref: 'ms-notifications/src/notifications/notifications.service.ts:122-131', why: 'Agregar email o SMS no modifica el orquestador (abierto/cerrado).' },
    { name: 'Retry con backoff exponencial', kind: 'Resiliencia', classes: 'RetryPolicy.maxAttempts() · delayMs(n)', ref: 'ms-notifications/src/notifications/retry-policy.ts:5-15', why: 'Tolera fallas transitorias de Meta sin saturar la API.' },
    { name: 'State', kind: 'Comportamiento', classes: 'AwaitingIdentityAndClaimState · CollectingClaimDataState · ClosedConversationState', ref: 'ms-ai/src/ai-process/ai-process.module.ts:63-75', why: 'Después del alta la fase `closed` decide si reinicia u orienta.' },
    { name: 'Interceptor previo (short-circuit)', kind: 'Comportamiento', classes: 'AiProcessService → handleCitizenFollowup', ref: 'ms-ai/src/ai-process/ai-process.service.ts:37-74', why: 'Consultas y respuestas se resuelven con reglas antes de la IA: rápido, barato y determinista.' },
    { name: 'Chain of Responsibility (webhook)', kind: 'Comportamiento', classes: 'SignatureValidation → DuplicateMessage → RateLimit → Dispatch', ref: 'gateway/src/webhooks/webhooks.service.ts:23-50', why: 'La firma garantiza que el `contactKey` es del remitente real.' },
    { name: 'Adapter', kind: 'Estructural', classes: 'WhatsappChannelStrategy (plantilla) · WhatsappService (texto)', ref: 'gateway/src/whatsapp/whatsapp.service.ts:40-98', why: 'La Graph API de Meta queda detrás de interfaces propias.' },
    { name: 'Unit of Work', kind: 'Persistencia', classes: 'prisma.$transaction (respuesta, reapertura, intento)', ref: 'ms-reclamos/src/reclamos/reclamos.service.ts:391-417', why: 'Respuesta, estado e historial se confirman juntos.' },
    { name: 'API Gateway + Request/Reply', kind: 'Integración', classes: 'ReclamosService.request + mapRpcError', ref: 'gateway/src/reclamos/reclamos.service.ts:363-410', why: 'Punto único con guards, rate limit y traducción de errores RPC a HTTP.' },
    { name: 'DTO de proyección', kind: 'Seguridad', classes: 'findPublicTracking (select)', ref: 'ms-reclamos/src/reclamos/reclamos.service.ts:351-375', why: 'Los datos privados no salen de la base hacia la consulta pública.' },
    { name: 'Interceptor de auditoría', kind: 'Transversal', classes: 'AuditLoggingInterceptor', ref: 'ms-notifications/src/audit/audit-logging.module.ts:8', why: 'Trazabilidad técnica sin contaminar la lógica de negocio.' }
  ],

  errorsLead: 'Qué pasa cuando algo falla en la consulta, la respuesta o la notificación.',
  errors: [
    { when: 'Web: código con formato inválido', then: '**400** por ValidationPipe; el front muestra «No se pudo validar la consulta. Verifica los datos ingresados.».', ref: ['gateway/src/reclamos/dto/public-tracking.dto.ts:7', 'public-site/app.js:190-192'] },
    { when: 'Web: código inexistente o de otro contacto', then: 'HTTP 200 `not_found` en ambos casos; «No encontramos un reclamo con esos datos o la informacion no coincide.».', ref: ['ms-reclamos/src/reclamos/reclamos.service.ts:362-364', 'public-site/app.js:195-197'] },
    { when: 'Web: teléfono escrito distinto al guardado', then: 'Compara con `endsWith(:dígitos)`: un reclamo de WhatsApp guarda `549…` y escribir solo `341…` no coincide.', ref: 'ms-reclamos/src/reclamos/reclamos.service.ts:327-333' },
    { when: 'Web: más de 10 consultas en 15 min por IP', then: '**429** y el front muestra su texto de límite.', ref: 'gateway/src/reclamos/reclamos.service.ts:283-288' },
    { when: 'Web: Redis caído', then: '**503**: el límite falla cerrado.', ref: 'gateway/src/reclamos/reclamos.service.ts:289-297' },
    { when: 'ms-reclamos no responde', then: 'Timeout de 10 s → **502** en la web; en WhatsApp, el mensaje genérico de error.', ref: 'gateway/src/reclamos/reclamos.service.ts:369-404' },
    { when: 'WhatsApp: sin código o con varios', then: '`tracking_code_required` y `awaitingTrackingCode: true`.', ref: 'ms-ai/src/conversation/conversation-state-support.service.ts:257-266' },
    { when: 'WhatsApp: código inexistente o de otro número', then: '`tracking_not_found` con un mensaje idéntico en ambos casos (anti-enumeración).', ref: 'ms-ai/src/conversation/conversation-state-support.service.ts:268-279' },
    { when: 'WhatsApp: texto sin intención de seguimiento', then: '`null`: sigue el flujo normal y puede interpretarse como un reclamo nuevo.', ref: 'ms-ai/src/conversation/conversation-state-support.service.ts:248-255' },
    { when: '`contactKey` fuera del formato de `WhatsappTrackingDto`', then: 'Error RPC de validación; el gateway envía el mensaje genérico de error.', ref: ['ms-reclamos/src/reclamos/dto/public-tracking.dto.ts:23-29', 'gateway/src/inbound/inbound.service.ts:245-272'] },
    { when: 'Respuesta sobre un reclamo creado por la web', then: 'La prevalidación pasa, pero la escritura exige `contactKey` exacto → «No encontré ese reclamo asociado a este número…».', ref: ['ms-reclamos/src/reclamos/reclamos.service.ts:381-389', 'ms-reclamos/src/reclamos/reclamos.service.ts:466-480'] },
    { when: 'Respuesta en cualquier estado', then: 'Sin validación: `confirmada` no cambia nada; `disconforme` pasa incluso `pendiente` a `en_proceso`; `REABRIR` reabre desde cualquier estado.', ref: 'ms-reclamos/src/reclamos/reclamos.service.ts:377-464' },
    { when: '«Confirmo la resolución del reclamo REC-X»', then: 'No es comando: termina como consulta de estado y no registra nada.', ref: 'ms-ai/src/conversation/conversation-state-support.service.ts:342-346' },
    { when: '«REC-X no estoy satisfecho»', then: 'Entra a la rama de respuesta, pero se clasifica `confirmada` (falso positivo).', ref: 'ms-ai/src/conversation/conversation-state-support.service.ts:342-354' },
    { when: 'Cambio iniciado por el ciudadano', then: 'Evento con `roles: [CITIZEN]` → `citizen_initiated_update`; la confirmación ya llegó por el chat.', ref: 'ms-notifications/src/notifications/notifications.service.ts:32-34' },
    { when: 'Estado no comunicable o sin destinatario', then: '`skipped` (`status_not_communicable` o `no_recipient`), sin registro.', ref: 'ms-notifications/src/notifications/notifications.service.ts:28-39' },
    { when: 'Reclamo con solo correo', then: 'Canal Log: queda `sent` aunque **no se entrega nada**.', ref: ['ms-notifications/src/notifications/notifications.service.ts:122-131', 'ms-notifications/src/notifications/log-channel.strategy.ts:9-12'] },
    { when: 'Credenciales de Meta o plantilla sin configurar', then: '`send()` lanza; cada intento queda `failed` y al final la notificación es `failed`.', ref: 'ms-notifications/src/notifications/whatsapp-channel.strategy.ts:15-22' },
    { when: 'Meta rechaza la plantilla o el token venció', then: 'axios 4xx → intento fallido con `errorMessage`, backoff y reintento. El reclamo no se revierte.', ref: 'ms-notifications/src/notifications/notifications.service.ts:92-105' },
    { when: 'Reintentos agotados', then: '`failed` con `attempts` y `lastError`, más `logger.error`.', ref: 'ms-notifications/src/notifications/notifications.service.ts:108-119' },
    { when: 'Mensaje público y regex de plantilla desalineados', then: '`extractTemplateParameters` lanza: todos los intentos fallan.', ref: 'ms-notifications/src/notifications/whatsapp-channel.strategy.ts:88-101' },
    { when: 'Fallo al publicar en NATS', then: 'Solo `logger.error`: el cambio ya está guardado y no se reintenta (no hay outbox).', ref: 'ms-reclamos/src/reclamos/reclamos.service.ts:805-809' },
    { when: 'Evento con `actor.id` que no es UUID', then: 'ms-notifications lo rechaza en el ValidationPipe y no persiste nada. ms-routing envía `actorId ?? performedBy`.', ref: ['ms-notifications/src/notifications/dto/claim-status-changed.event.ts:10-18', 'ms-routing/src/routing/routing.service.ts:1829'] },
    { when: 'Reprocesar una clave que quedó `failed`', then: 'Reutiliza la notificación, pero `attemptNumber = 1` choca con `@@unique`. Hoy es teórico: no hay reentrega.', ref: 'ms-notifications/src/notifications/notifications.service.ts:54-101' },
    { when: 'Falla la respuesta por chat (gateway → Meta)', then: 'Solo log, **sin reintento**. El token vencido se detecta al arrancar con `GET /me`.', ref: 'gateway/src/whatsapp/whatsapp.service.ts:40-131' },
    { when: 'Botón con payload desconocido, audio o imagen', then: 'Sin texto mapeable: se descarta y Meta recibe `accepted_ignored`.', ref: 'gateway/src/webhooks/handlers/dispatch.handler.ts:147-159' },
    { when: 'Cierre sin revisión aprobada', then: '**409** «El reclamo requiere una revision de resolucion aprobada antes del cierre»: no hay evento.', ref: 'ms-reclamos/src/reclamos/reclamos.service.ts:571-576' }
  ],

  qaPerSlide: 4,
  qa: [
    { q: '¿Cómo evitan que alguien recorra códigos para ver reclamos ajenos?', a: 'Dos factores (código + contacto), respuesta idéntica sin importar la causa del fallo, 10 consultas cada 15 min por IP y un código con 6 caracteres aleatorios en base36.', ref: 'ms-reclamos/src/reclamos/reclamos.service.ts:322-375' },
    { q: '¿Qué datos ve el ciudadano?', a: 'Código, estado, categoría y fecha de actualización, proyectados con `select` en la base. Nunca DNI, correo, dirección ni observaciones.', ref: 'ms-reclamos/src/reclamos/reclamos.service.ts:351-375' },
    { q: 'En WhatsApp, ¿cómo saben que el que pregunta es el dueño?', a: 'El `contactKey` sale del número que manda Meta en un webhook firmado con HMAC; el ciudadano no lo escribe. ms-reclamos exige código + ese `contactKey`.', ref: 'ms-reclamos/src/reclamos/reclamos.service.ts:341-349' },
    { q: '¿Usan IA para detectar el seguimiento?', a: 'No. Son regex deterministas, evaluadas antes de los estados y de OpenAI. La IA solo interpreta los datos del alta.', ref: 'ms-ai/src/ai-process/ai-process.service.ts:37-74' },
    { q: '¿Qué pasa si Meta falla al notificar?', a: 'Tres intentos con 500 y 1000 ms de espera, cada uno en `NotificationAttempt`; al final, `failed` con `lastError`. El reclamo no se revierte porque el evento sale después del commit.', ref: 'ms-notifications/src/notifications/notifications.service.ts:67-119' },
    { q: '¿Cómo evitan notificaciones duplicadas?', a: '`idempotencyKey = id:actualizadoEn:estado` es la PK de `Notification`: si ya está `sent`, no se reenvía. Además, el gateway deduplica los webhooks por `wamid`.', ref: 'ms-notifications/src/notifications/notifications.service.ts:41-50' },
    { q: '¿Dónde está el patrón Strategy y por qué?', a: '`NotificationChannelStrategy` con WhatsApp y Log, elegidas en `selectChannel`. Permite sumar email o SMS sin tocar el orquestador.', ref: 'ms-notifications/src/notifications/notifications.service.ts:122-131' },
    { q: '¿Y el patrón State?', a: '`ConversationStateHandler` con tres fases persistidas en Redis. Después del alta la fase es `closed` y `ClosedConversationState` decide si reinicia.', ref: 'ms-ai/src/ai-process/ai-process.module.ts:63-75' },
    { q: '¿Qué pasa cuando el ciudadano dice que no se resolvió?', a: '`RespuestaCiudadana(disconforme)`, estado `en_proceso` e historial `citizen.response` en una TX. Si estaba `cerrado`, se reabre con `Reapertura` + `claim.reopened`.', ref: 'ms-reclamos/src/reclamos/reclamos.service.ts:391-417' },
    { q: '¿Por qué no recibe una plantilla cuando él mismo responde?', a: 'El evento lleva `roles: [CITIZEN]` y ms-notifications lo omite. La confirmación llega en la misma conversación.', ref: 'ms-notifications/src/notifications/notifications.service.ts:32-34' },
    { q: '¿Cómo responde sin tipear el código?', a: 'Con los quick replies de la plantilla: `smartservice|REC-X|confirm|disagree|reopen`. El gateway los traduce a `REC-X CONFORME`, `DISCONFORME` o `REABRIR`.', ref: 'gateway/src/webhooks/handlers/dispatch.handler.ts:201-213' },
    { q: '¿Cómo ve el municipio las respuestas y reaperturas?', a: '`GET /api/reclamos/:id/history` (ADMIN/AGENT); el panel muestra «Respuesta del ciudadano» y «Reclamo reabierto», con actor «Ciudadano».', ref: 'admin-dashboard/src/components/reclamos-panel.tsx:44-61' }
  ],

  extra: [
    {
      eyebrow: 'Hallazgos',
      title: 'Límites conocidos del seguimiento (trabajo futuro)',
      paragraphs: [
        '**Sin outbox.** El evento se publica después del commit; si NATS falla, solo queda el log y el ciudadano no se entera del cambio.',
        '**Reintentos en memoria.** Un reinicio de ms-notifications en medio de los intentos deja la notificación `pending` para siempre. Tampoco hay timeout en las llamadas axios a Meta.',
        '**Sin queue groups.** Con varias réplicas de ms-notifications, todas reciben el evento; la idempotencia evita la mayoría de los duplicados, pero el `findUnique` + `create` no es atómico.',
        '**Solo correo = sin notificación real.** No existe canal de email: esos reclamos pasan por Log y quedan `sent`.',
        '**Reclamos web y WhatsApp.** Un reclamo creado por la web con teléfono recibe la plantilla y puede consultarse por WhatsApp, pero sus botones terminan en `not_found` porque la escritura exige el `contactKey` exacto.',
        '**Sin validación de estado** en las respuestas y reaperturas ciudadanas.',
        '**Regex de comandos.** «no estoy satisfecho» se registra como conformidad; «confirmo» no se reconoce.',
        '**`origen: citizen` fijo** en `reopen`: una reapertura administrativa se vería como del ciudadano (hoy `reclamos.reopen` no tiene productor).',
        '**`actor.id` no UUID** (ms-routing envía `actorId ?? performedBy`): el evento se descarta en la validación de ms-notifications.',
        '**Respuestas por chat sin reintento**, y sin pantalla para ver el estado de entrega de las notificaciones.'
      ]
    },
    {
      eyebrow: 'Documentación vs. código',
      title: 'Diferencias relevantes',
      paragraphs: [
        'El instructivo de CORE 4 describe la plantilla `smartservice_claim_status` con «Consulta el detalle en nuestros canales oficiales»: el nombre sale de `META_WHATSAPP_TEMPLATE_NAME` (`smartservice_claim_status_v2` en `.env.example`) y el cuerpo es «…se encuentra {{2}}. Usa los botones para responder.», con 3 botones.',
        'El instructivo dice «ingresá el código»: la web exige código **y** teléfono o correo.',
        'El ejemplo «Confirmo la resolución del reclamo REC-ABC123» no se detecta como confirmación.',
        'Ante una disconformidad sobre un reclamo cerrado, la documentación espera `citizen.response` y `claim.reopened`: se registra **solo** `claim.reopened`.',
        '`IMPLEMENTACION_06` y `_07` hablan de una plantilla de cinco parámetros y de `reclamos.public-tracking` desde ms-ai: hoy son 2 parámetros + 3 quick replies y `reclamos.whatsapp-tracking`.',
        '`IMPLEMENTACION_06` dice que la conversación «vuelve a `closed`»: la intercepción no modifica `phase`.',
        '`008_MS_NOTIFICATIONS.md` usa `idempotencyKey: claim-id-status`: la real es `{id}:{actualizadoEn}:{estado}`. Además, omite las variables de plantilla, que son obligatorias.',
        'El «menú rápido» de `IMPLEMENTACION_08` son los quick replies de la plantilla: no hay menú de texto ni mensajes `interactive`.',
        '`IMPLEMENTACION_02` dice que el código se normaliza: en la web lo pasa a mayúsculas el front; `publicTracking` no lo hace y `whatsappTracking` sí.',
        'La auditoría de CU-009-003 menciona «límites de intentos»: en WhatsApp no hay límite de códigos por `contactKey`, solo el rate limit global del webhook (120 cada 60 s por cuenta WABA).'
      ]
    }
  ]
});
