/* SmartService · Defensa técnica — cierre de la exposición y apéndice de referencias rápidas
   (variables de entorno por servicio, glosario, índice de archivos y hallazgos consolidados).
   Las variables se listan solo por nombre, leídas del código; los valores nunca se publican. */
window.SS_TRACE.closing = {
  title: 'Cierre',
  claim: 'Cuatro circuitos, **un solo borde**, y cada paso se puede abrir en el código.',
  points: [
    { title: 'CORE 1 · Alta', text: 'WhatsApp, web y alta administrativa convergen en `reclamos.create`: reclamo, mensajes e historial en **una** transacción.', ref: 'ms-reclamos/src/reclamos/reclamos.service.ts:695-751' },
    { title: 'CORE 2 · Rutas', text: 'Solo ADMIN planifica. ms-routing puntúa y reparte con cupos, **reserva** 60 min y al confirmar el agente ve su ruta.', ref: 'ms-routing/src/routing/routing.service.ts:1583-1695' },
    { title: 'CORE 3 · Intervención', text: 'Orden + compare-and-set: una parada se registra **una** vez. Después se sincroniza el reclamo; el cierre exige revisión aprobada.', ref: 'ms-routing/src/routing/routing.service.ts:881-952' },
    { title: 'CORE 4 · Seguimiento', text: 'Consulta con dos factores, respuestas sin IA y aviso por evento **después** del commit, con idempotencia y reintentos.', ref: 'ms-reclamos/src/reclamos/reclamos.service.ts:776-810' },
    { title: 'Transversal', text: 'JWT en cookie `httpOnly`, tres guards globales y el municipio del token que pisa los filtros. Cada operación se audita.', ref: 'gateway/src/app.module.ts:46-57' },
    { title: 'Trabajo futuro', text: '`RpcException` para no enmascarar errores como 502, outbox para eventos, matriz de transiciones y los tres proxies del panel.', ref: 'gateway/src/reclamos/reclamos.service.ts:379-410' }
  ],
  notes: {
    say: 'Para cerrar: los cuatro requerimientos corren sobre la misma arquitectura. Hay un único borde HTTP que concentra la seguridad, los microservicios se hablan solo por NATS y cada uno es dueño de su base. Cada paso que mostré tiene archivo y línea.',
    points: [
      'Convergencia: tres canales, una sola operación de alta.',
      'Concurrencia resuelta en la base: reserva con vencimiento, compare-and-set y claves de idempotencia.',
      'Consistencia entre servicios sin 2PC: primero se confirma localmente y después se sincroniza; los límites están identificados.',
      'Los hallazgos no son sorpresas: están en el apéndice con su corrección propuesta.'
    ],
    transition: 'Quedo a disposición para preguntas. En el apéndice están las respuestas cortas por CORE y las referencias rápidas.'
  }
};

window.SS_TRACE.appendix = [
  {
    id: 'ap-variables',
    title: 'Variables de entorno por servicio',
    subtitle: 'Solo nombres, leídos del código (`process.env` y `ConfigService`). Los valores nunca se publican.',
    columns: ['Servicio', 'Variables (solo nombres)', 'Qué controla'],
    mono: [1],
    perSlide: 6,
    source: '*/src/**/*.ts · admin-dashboard/src/**/*.tsx',
    rows: [
      ['Gateway · base', 'PORT · NODE_ENV · NATS_SERVERS · REDIS_URL · JWT_ACCESS_SECRET', 'Puerto HTTP (3000 por defecto), bus, Redis y verificación del JWT. Con `NODE_ENV=production` las cookies pasan a `secure` y `sameSite: none`.'],
      ['Gateway · webhook de Meta', 'META_WHATSAPP_APP_SECRET (o META_APP_SECRET) · META_WHATSAPP_WEBHOOK_VERIFY_TOKEN (o WHATSAPP_WEBHOOK_VERIFY_TOKEN) · WEBHOOK_DEDUP_TTL_SECONDS · WEBHOOK_RATE_LIMIT_MAX · WEBHOOK_RATE_LIMIT_WINDOW_SECONDS', 'Firma HMAC (sin secreto, **503**), handshake de verificación (sin token, **403**), dedup y rate limit.'],
      ['Gateway · respuestas por WhatsApp', 'META_WHATSAPP_ACCESS_TOKEN · META_API_VERSION · META_WHATSAPP_RESPONSE_DEBOUNCE_MS · META_WHATSAPP_RESPONSE_DELAY_MS · META_WHATSAPP_RESPONSE_MAX_ACCUMULATION_MS', 'Envío de texto por la Graph API y ventana de agrupación de mensajes.'],
      ['Gateway · inbound', 'INBOUND_MIN_DEBOUNCE_MS · INBOUND_MIN_DEBOUNCE_WHATSAPP_MS · INBOUND_IDEMPOTENCY_TTL_SECONDS · INBOUND_CONTEXT_TTL_SECONDS · INBOUND_MESSAGE_HISTORY_LIMIT', 'Debounce mínimo por canal (800 · 2000 ms), idempotencia y contexto (86400 s) e historial (20 mensajes).'],
      ['Gateway · web y evidencias', 'PUBLIC_MUNICIPALITY_ID · S3_ENDPOINT · S3_REGION · S3_BUCKET · S3_ACCESS_KEY_ID · S3_SECRET_ACCESS_KEY · S3_FORCE_PATH_STYLE', 'Municipio del sitio público (sin él, **503**) y almacenamiento de evidencias: sin S3, subir o firmar evidencias da **503**.'],
      ['ms-ai', 'NATS_SERVERS · REDIS_URL · OPENAI_API_KEY · OPENAI_MODEL · AI_MUNICIPALITY_ID · AI_RATE_LIMIT_PER_MIN · AI_RATE_LIMIT_PER_HOUR · AI_MAX_INPUT_LENGTH · AI_CONVERSATION_TTL_SECONDS', 'Intérprete (sin clave, solo regex), municipio del canal WhatsApp, límites y vida de la conversación.'],
      ['ms-auth', 'DATABASE_URL · NATS_SERVERS · JWT_ACCESS_SECRET · JWT_REFRESH_SECRET · ACCESS_TOKEN_TTL · REFRESH_TOKEN_TTL · SERVICE_NAME', 'Firma y vida de los tokens: sin secreto o TTL el servicio **no arranca**. `SERVICE_NAME` solo nombra sus eventos de auditoría.'],
      ['ms-geo', 'NATS_SERVERS · GOOGLE_MAPS_API_KEY · GOOGLE_GEOCODING_URL', 'Geocodificación. Sin clave responde `geocode_unavailable` con coordenadas en cero, sin lanzar error.'],
      ['ms-routing', 'DATABASE_URL · NATS_SERVERS · GOOGLE_MAPS_API_KEY', 'Base de rutas y optimización con Google; sin clave la estrategia falla y entra el fallback local.'],
      ['ms-reclamos · ms-audit', 'DATABASE_URL · NATS_SERVERS', 'Cada uno con su propia base PostgreSQL.'],
      ['ms-notifications', 'DATABASE_URL · NATS_SERVERS · NOTIFICATION_CHANNELS · NOTIFICATION_STATUSES · NOTIFICATION_MAX_ATTEMPTS · NOTIFICATION_RETRY_BASE_MS · META_WHATSAPP_ACCESS_TOKEN · META_WHATSAPP_PHONE_NUMBER_ID · META_WHATSAPP_TEMPLATE_NAME · META_WHATSAPP_TEMPLATE_LANGUAGE · META_API_VERSION', 'Canales y estados que se notifican, reintentos (3 intentos, base de 500 ms) y plantilla de WhatsApp.'],
      ['Panel Next.js', 'SMARTSERVICE_GATEWAY_URL · NEXT_PUBLIC_GOOGLE_MAPS_API_KEY', 'URL del gateway para el BFF (`http://localhost:3000` por defecto) y mapa en el navegador. El prefijo `NEXT_PUBLIC_` la expone al cliente por diseño.']
    ],
    note: 'Los defaults citados salen del código. Las variables que figuran en los `.env.example` pero el código no lee no se listan.',
    notes: { say: 'Este es el mapa de configuración, solo con nombres. Sirve para responder qué pasa si falta una variable: en la mayoría de los casos el servicio degrada con un 503 o un fallback en lugar de caerse.', points: ['ms-auth es el único que no arranca sin sus secretos y TTL.', 'Google y OpenAI tienen modo degradado.'] }
  },
  {
    id: 'ap-glosario',
    title: 'Glosario',
    subtitle: 'Términos que aparecen en las fases, con el sentido que tienen en SmartService.',
    columns: ['Término', 'Qué significa en SmartService'],
    perSlide: 9,
    rows: [
      ['`send` · `emit`', 'Las dos formas de hablar por NATS: `send` es request/reply (espera respuesta, con timeout); `emit` es un evento sin respuesta.'],
      ['Alcance municipal', 'El `municipalityId` (y el `areaId`) del JWT pisa cualquier filtro del cliente. Fuera de ámbito, ms-reclamos responde 404.'],
      ['Debounce', 'El gateway agrupa los mensajes seguidos de un mismo contacto y llama a ms-ai una sola vez por lote.'],
      ['Idempotencia', 'Repetir una entrada produce un solo efecto: dedup del webhook, `idempotencyKey` de los planes y de las notificaciones.'],
      ['Compare-and-set (CAS)', '`updateMany` con `where status: pendiente` y `count === 1`: de dos registros simultáneos de la misma parada, gana uno solo.'],
      ['Reserva (lease)', 'Generar un plan marca sus reclamos `reserved` con `expiresAt` a 60 min; confirmar los pasa a `assigned`.'],
      ['Falla parcial', 'La intervención quedó confirmada en ms-routing pero `reclamos.update` falló: responde 502 con mensaje y no hay reintento automático.'],
      ['Outbox (no implementado)', 'Guardar el evento en la misma transacción y publicarlo después. Hoy los eventos y la sincronización se envían tras el commit.'],
      ['`HttpException` vs. `RpcException`', 'Lanzar `HttpException` dentro de un microservicio hace que el gateway reciba «Internal server error» y responda 502; `RpcException` conservaría el código.'],
      ['Código de seguimiento', '`REC-` + 12 caracteres base36 (6 del timestamp y 6 aleatorios). Si colisiona, se regenera hasta 5 veces.'],
      ['`contactKey`', 'Identificador del contacto de WhatsApp tomado del webhook firmado; el ciudadano no lo escribe.'],
      ['Magic bytes', 'Los primeros bytes del archivo determinan el tipo real: PNG, JPEG, WEBP, PDF y cualquier contenedor `ftyp` como MP4.'],
      ['URL firmada', 'Enlace temporal de S3 (300 s) que el gateway genera al leer una evidencia; la base guarda solo la `objectKey`.'],
      ['`HistorialAccion`', 'Historial append-only del reclamo en ms-reclamos: origen, actor, estado anterior y nuevo, motivo y referencia.'],
      ['`RoutingActionHistory`', 'Historial de ms-routing: generación y confirmación de planes, cambios de estado de ruta, intervenciones y evidencias.'],
      ['`audit.log`', 'Evento que emite el interceptor de auditoría de cada servicio y consume ms-audit con `@EventPattern`.'],
      ['BFF del panel', 'Los route handlers de Next reenvían la cookie `httpOnly` al gateway; el JavaScript del navegador nunca toca el token.'],
      ['Strategy · State · Chain', 'Los tres patrones que más se repiten: canales y optimizadores intercambiables, estados de ruta y conversación, y cadenas de handlers y guards.']
    ],
    notes: { say: 'Glosario para responder con precisión si el jurado pregunta por un término.', points: ['CAS, reserva e idempotencia son las tres defensas de concurrencia.', 'Falla parcial y outbox explican por qué hay 502 con mensaje.'] }
  },
  {
    id: 'ap-archivos',
    title: 'Dónde está cada cosa',
    subtitle: 'Índice para abrir el código durante la defensa.',
    columns: ['Tema', 'Archivo', 'CORE'],
    mono: [1],
    perSlide: 10,
    rows: [
      ['Arranque, `ValidationPipe`, CORS y Swagger', 'gateway/src/main.ts:12-44', 'Transversal'],
      ['Guards globales en orden', 'gateway/src/app.module.ts:46-57', 'Transversal'],
      ['Extracción y validación del JWT', 'gateway/src/auth/jwt.strategy.ts:15-43', 'Transversal'],
      ['Cadena del webhook de Meta', 'gateway/src/webhooks/webhooks.service.ts:30-47', 'CORE 1 · 4'],
      ['Cadena inbound y debounce', 'gateway/src/inbound/inbound.service.ts:74-98', 'CORE 1'],
      ['Fases de la conversación (State)', 'ms-ai/src/ai-process/ai-process.service.ts:87-97', 'CORE 1'],
      ['Alta transaccional y código de seguimiento', 'ms-reclamos/src/reclamos/reclamos.service.ts:695-751', 'CORE 1'],
      ['Traducción de errores RPC a HTTP', 'gateway/src/reclamos/reclamos.service.ts:363-410', 'Todos'],
      ['Generación del plan (Unit of Work)', 'ms-routing/src/routing/routing.service.ts:1583-1695', 'CORE 2'],
      ['Estrategias de optimización', 'ms-routing/src/routing/patterns/strategy/routing-planner.context.ts:10-44', 'CORE 2'],
      ['Estados de la ruta (State)', 'ms-routing/src/routing/patterns/state/route-lifecycle.states.ts:8-107', 'CORE 2 · 3'],
      ['Registro de la intervención', 'ms-routing/src/routing/routing.service.ts:881-952', 'CORE 3'],
      ['Evidencias en S3', 'gateway/src/reclamos/evidence-storage.service.ts:174-235', 'CORE 1 · 3'],
      ['Revisión, nueva visita y cierre', 'ms-reclamos/src/reclamos/reclamos.service.ts:482-603', 'CORE 3'],
      ['Evento de cambio de estado', 'ms-reclamos/src/reclamos/reclamos.service.ts:776-810', 'CORE 4'],
      ['Consumidor de notificaciones', 'ms-notifications/src/notifications/notifications.service.ts:41-50', 'CORE 4'],
      ['Política de reintentos', 'ms-notifications/src/notifications/retry-policy.ts:5-15', 'CORE 4'],
      ['Consumidor de auditoría', 'ms-audit/src/audit/audit.controller.ts:13', 'Transversal'],
      ['Proxy BFF del panel', 'admin-dashboard/src/lib/gateway-auth-proxy.ts:17-76', 'Todos']
    ],
    notes: { say: 'Si piden ver el código, este índice lleva al archivo y la línea exactos.', points: ['Los cuatro archivos más consultados: main.ts, app.module.ts, routing.service.ts y reclamos.service.ts.'] }
  },
  {
    id: 'ap-hallazgos',
    title: 'Hallazgos consolidados y corrección propuesta',
    subtitle: 'Límites que encontré al trazar el código. Los presento como trabajo futuro, con el cambio concreto.',
    columns: ['Hallazgo', 'Dónde', 'Corrección propuesta'],
    mono: [1],
    perSlide: 8,
    rows: [
      ['Los errores de negocio de los microservicios (`HttpException`) llegan como **502** «Internal server error».', 'gateway/src/reclamos/reclamos.service.ts:379-410', '`RpcException({ statusCode, message })` o un filtro RPC global en cada microservicio.'],
      ['Sin outbox: `reclamos.update` y `status.changed` se envían después del commit. Si fallan, quedan desincronizados o sin aviso.', 'ms-reclamos/src/reclamos/reclamos.service.ts:776-810', 'Outbox transaccional con un relay que reintente la publicación.'],
      ['El panel no tiene proxies Next para revisión, nueva visita y cierre: la acción da 404 y se ve «Request failed».', 'admin-dashboard/src/app/api/reclamos/[id]/history/route.ts:3-9', 'Tres `route.ts` como el del historial.'],
      ['`PATCH /api/reclamos/:id` acepta `estado: cerrado` sin revisión y confía en el `actorId`/`origen` del body.', 'gateway/src/reclamos/reclamos.controller.ts:226-247', 'Matriz de transiciones en ms-reclamos y actor tomado del JWT.'],
      ['Una nueva visita no vuelve a planificarse: la asignación sigue `assigned`.', 'ms-routing/src/routing/routing.service.ts:1156-1166', 'Liberar la asignación al pedir la nueva visita.'],
      ['Confirmar un plan no revalida la reserva y borrar un plan confirmado deja asignaciones huérfanas.', 'ms-routing/src/routing/routing.service.ts:535-554', 'Validar plan dueño y `expiresAt` al confirmar; liberar al borrar.'],
      ['El panel no envía `idempotencyKey`: un doble clic genera dos planes.', 'ms-routing/src/routing/routing.service.ts:245-312', 'Generar la clave en el panel por cada intento de generación.'],
      ['Debounce en memoria del proceso: con varias réplicas del gateway, un mismo contacto puede agruparse en instancias distintas.', 'gateway/src/inbound/handlers/debounce-dispatch-webhook.handler.ts:47-82', 'Llevar los timers a Redis o fijar el contacto a una réplica.'],
      ['El rate limit del webhook corre después del dedup: un mensaje rechazado ya quedó como visto y se pierde.', 'gateway/src/webhooks/webhooks.service.ts:30-47', 'Rate limit antes del dedup, o no marcar el mensaje rechazado.'],
      ['Reintentos de notificación en memoria y sin queue groups: un reinicio deja `pending` y varias réplicas reciben el mismo evento.', 'ms-notifications/src/notifications/retry-policy.ts:5-15', 'Reintentos persistidos (job) y `queue` de NATS en el consumidor.'],
      ['El JWT no se revalida contra la base: tras una baja o un cambio de rol hay hasta 15 min de acceso.', 'gateway/src/auth/jwt.strategy.ts:28-43', 'Versión de sesión o lista de revocación en Redis.'],
      ['Login sin rate limit ni DTO validado; `enableCors()` sin opciones y sin `helmet`.', 'gateway/src/auth/auth.controller.ts:39-57', 'Throttling por IP y cuenta, DTO, orígenes permitidos y cabeceras de seguridad.'],
      ['Swagger se publica siempre en `/api/docs` y el `example` de `hub.verify_token` coincide con el token configurado.', 'gateway/src/webhooks/webhooks.controller.ts:33-37', 'Ejemplo ficticio, rotar el token y condicionar Swagger al entorno.'],
      ['Cualquier contenedor `ftyp` (MOV, HEIC, 3GP) se acepta como MP4.', 'gateway/src/reclamos/evidence-storage.service.ts:174-203', 'Validar la marca del `ftyp` (`isom`, `mp41`, `mp42`…).'],
      ['El `x-correlation-id` no llega a ms-reclamos ni ms-routing, y el proxy del panel no lo reenvía.', 'gateway/src/common/decorators/request-context.decorator.ts:24', 'Propagar el contexto en todos los `send` y en el BFF.']
    ],
    note: 'Ninguno impide demostrar los circuitos; los tres primeros son los de mayor impacto.',
    notes: { say: 'Al trazar el código encontré estos límites. No los oculto: cada uno tiene ubicación exacta y una corrección concreta.', points: ['Primero: la traducción de errores, que hoy convierte un 409 en 502.', 'Segundo: el outbox, para no depender de que NATS esté disponible en el momento.', 'Tercero: los proxies faltantes del panel, que son tres archivos.'] }
  }
];
