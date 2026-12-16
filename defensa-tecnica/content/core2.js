/* SmartService · Defensa técnica — CORE 2: generar y asignar rutas de trabajo
   (reglas y planes por área, selección, puntaje, asignación greedy, optimización con
   Strategy + fallback, reserva, confirmación y ciclo de vida de la ruta).
   Fuente: trace-core2 + lectura directa del código (líneas verificadas). */
window.SS_TRACE.cores.push({
  id: 'core2',
  number: 2,
  code: 'CORE 2',
  title: 'Generar y asignar rutas',
  shortTitle: 'Rutas',
  tagline: 'El administrador elige un plan por área; ms-routing selecciona, puntúa y reparte los reclamos con cupos y capacidad, Google ordena el recorrido y, al confirmar, el agente ve su ruta.',
  objective: 'Recorrer con archivo y línea todo el circuito de rutas: reglas y planes por área, selección de candidatos desde ms-reclamos, puntaje y asignación greedy, secuencia y optimización (Strategy + fallback), persistencia con reserva e idempotencia, confirmación, consulta e inicio por el agente (patrón State) y cómo viajan los errores por NATS.',
  facts: [
    { label: 'Solo ADMIN planifica', text: 'Simular, generar, confirmar y configurar exigen `ADMIN` + `MANAGE_RECLAMOS`. El municipio sale del JWT, nunca del body.' },
    { label: 'Puntaje', text: '`peso(prioridad) × pesoPrioridad(categoría)`: alta 3, media 2, baja 1. Empate: por id.' },
    { label: 'Tope de 20', text: 'Máximo 20 reclamos por agente (`MAX_CLAIMS_PER_ROUTE`): lo aplican el panel, el DTO y el service.' },
    { label: 'Reservar y confirmar', text: 'Generar guarda el plan `proposed` y **reserva** los reclamos 60 min; confirmar los pasa a `assigned` y recién ahí el agente ve la ruta.' },
    { label: 'Servicios', items: ['operador', 'agente', 'admin', 'gateway', 'ms-routing', 'ms-reclamos', 'google', 'postgres', 'ms-audit'], chips: true }
  ],
  notes: {
    say: 'El segundo requerimiento convierte la bandeja de reclamos en trabajo de campo: qué reclamos atiende cada agente, en qué orden y con qué recorrido. Lo decide un motor determinista en ms-routing; Google solo reordena las paradas.',
    points: ['El administrador elige un plan por área: agente, categorías, origen y cupos.', 'Simular no persiste; generar persiste y reserva.', 'Confirmar publica la ruta al agente.', 'El agente inicia la ruta; las paradas se resuelven en el CORE 3.'],
    transition: 'Empiezo por el circuito de generación.'
  },

  sequence: [
    {
      title: 'Generar una ruta optimizada',
      subtitle: 'Del botón «Generar ruta» al plan `proposed` con reclamos reservados.',
      note: 'Hacé clic en un mensaje para ir a la fase que lo detalla. Antes de generar, el panel ya **simuló** con el mismo payload (sin Google y sin persistir) para estimar la cobertura.',
      perSlide: 9,
      source: 'admin-dashboard/src/components/routing-routes-panel.tsx · gateway/src/routing · ms-routing/src/routing · ms-reclamos/src/reclamos',
      participants: ['operador', 'admin', 'gateway', 'ms-routing', 'ms-reclamos', 'google', 'postgres', 'ms-audit'],
      messages: [
        { from: 'operador', to: 'admin', label: 'Elige el plan por área y toca «Generar ruta»', phase: 'c2-planes-area' },
        { from: 'admin', to: 'admin', label: '`buildPayload`: plan por área → `overrideRules`', phase: 'c2-planes-area' },
        { from: 'admin', to: 'gateway', label: '`POST /api/routing/generate` (BFF, cookie httpOnly)', phase: 'c2-entrada' },
        { from: 'gateway', to: 'gateway', label: 'JWT · `ADMIN` + `MANAGE_RECLAMOS` · `applyTerritorialScope`', phase: 'c2-entrada' },
        { from: 'gateway', to: 'ms-routing', label: 'send `routing.generate` (15 s)', phase: 'c2-generar' },
        { from: 'ms-routing', to: 'postgres', label: 'Idempotencia · `expireStaleReservations`', phase: 'c2-generar' },
        { from: 'ms-routing', to: 'ms-reclamos', label: 'send `reclamos.find-all` (100 por página, 12 s)', phase: 'c2-candidatos' },
        { from: 'ms-reclamos', to: 'ms-routing', label: 'Página de reclamos (`creadoEn desc`)', type: 'reply', phase: 'c2-candidatos' },
        { from: 'ms-routing', to: 'postgres', label: '`getBlockedClaimIds`: `assigned` o `reserved` vigente', phase: 'c2-candidatos' },
        { from: 'ms-routing', to: 'ms-routing', label: 'Puntaje · cupos · greedy · `buildRoute`', phase: 'c2-greedy' },
        { from: 'ms-routing', to: 'google', label: 'Directions `waypoints=optimize:true` (por ruta)', phase: 'c2-optimizacion' },
        { from: 'google', to: 'ms-routing', label: '`waypoint_order` + `legs`', type: 'reply', phase: 'c2-optimizacion' },
        { from: 'ms-routing', to: 'postgres', label: 'TX: plan `proposed` · reservas 60 min · `plan.generated`', phase: 'c2-persistencia' },
        { from: 'ms-routing', to: 'ms-audit', label: 'emit `audit.log` (interceptor)', type: 'async', phase: 'c2-errores-rpc' },
        { from: 'ms-routing', to: 'gateway', label: '`{status: ok, data: {savedPlanId, routes, unassigned, summary}}`', type: 'reply', phase: 'c2-generar' },
        { from: 'gateway', to: 'admin', label: '200', type: 'reply', phase: 'c2-generar' },
        { from: 'admin', to: 'operador', label: 'Paso 4: plan en «borrador» para revisar', type: 'reply', phase: 'c2-generar' }
      ],
      notes: {
        say: 'La generación es una sola llamada request/reply. Adentro, ms-routing trae candidatos de ms-reclamos, los reparte, le pide a Google el orden y guarda todo en una transacción que además reserva los reclamos.',
        points: ['El municipio lo pone el gateway desde el JWT.', 'ms-routing no consulta la base de ms-reclamos: le pregunta por NATS.', 'Si Google falla, el plan se genera igual con el orden local.'],
        transition: 'Después de revisar el borrador, el administrador confirma.'
      }
    },
    {
      title: 'Confirmar el plan',
      subtitle: 'Las reservas pasan a asignaciones y las rutas quedan visibles para los agentes.',
      note: 'Confirmar **no** llama a ms-reclamos: el reclamo sigue `pendiente` hasta que el agente registra la intervención (CORE 3).',
      source: 'admin-dashboard/src/components/routing-routes-panel.tsx · gateway/src/routing/routing.controller.ts · ms-routing/src/routing/routing.service.ts',
      participants: ['operador', 'admin', 'gateway', 'ms-routing', 'postgres'],
      messages: [
        { from: 'operador', to: 'admin', label: 'Revisa el borrador y lo marca «validado»', phase: 'c2-confirmar' },
        { from: 'operador', to: 'admin', label: '«Confirmar plan»', phase: 'c2-confirmar' },
        { from: 'admin', to: 'gateway', label: '`POST /api/routing/plans/:id/confirm`', phase: 'c2-confirmar' },
        { from: 'gateway', to: 'gateway', label: '`ADMIN` + `MANAGE_RECLAMOS` · `ParseUUIDPipe` v4 · `municipalityFor`', phase: 'c2-entrada' },
        { from: 'gateway', to: 'ms-routing', label: 'send `routing.plan.confirm` `{id, municipalityId}`', phase: 'c2-confirmar' },
        { from: 'ms-routing', to: 'postgres', label: '`findUnique {id, municipalityId}`', phase: 'c2-confirmar' },
        { from: 'postgres', to: 'ms-routing', label: 'Plan (o 404 / ya confirmado)', type: 'reply', phase: 'c2-confirmar' },
        { from: 'ms-routing', to: 'postgres', label: 'TX: plan `confirmed` · rutas `assigned` · allocations `assigned` · `plan.confirmed`', phase: 'c2-confirmar' },
        { from: 'ms-routing', to: 'gateway', label: '«Plan confirmado correctamente»', type: 'reply', phase: 'c2-confirmar' },
        { from: 'gateway', to: 'admin', label: '200', type: 'reply', phase: 'c2-confirmar' },
        { from: 'admin', to: 'operador', label: 'Etapa «confirmado»', type: 'reply', phase: 'c2-confirmar' }
      ],
      notes: {
        say: 'Confirmar es el paso que compromete el trabajo: en una transacción, el plan pasa a confirmado y cada reclamo reservado queda asignado a ese plan.',
        points: ['Confirmar dos veces es idempotente: responde «Plan ya estaba confirmado».', 'Las reservas de otros planes sobre los mismos reclamos se liberan.'],
        transition: 'Del lado del agente, la ruta aparece en su panel.'
      }
    },
    {
      title: 'El agente consulta e inicia su ruta',
      subtitle: 'Solo ve rutas de planes confirmados y solo puede pasarlas de `assigned` a `in_progress`.',
      note: 'El `userId` y el municipio salen del JWT: el agente no puede pedir la ruta de otro.',
      perSlide: 8,
      source: 'admin-dashboard/src/components/agent-routes-panel.tsx · gateway/src/routing · ms-routing/src/routing · ms-routing/src/routing/patterns/state',
      participants: ['agente', 'admin', 'gateway', 'ms-routing', 'postgres'],
      messages: [
        { from: 'agente', to: 'admin', label: 'Abre «Mis rutas»', phase: 'c2-agente' },
        { from: 'admin', to: 'gateway', label: '`GET /api/routing/assigned-routes`', phase: 'c2-agente' },
        { from: 'gateway', to: 'gateway', label: '`ADMIN`, `AGENT` u `OFFICIAL` · `userId` del JWT', phase: 'c2-agente' },
        { from: 'gateway', to: 'ms-routing', label: 'send `routing.assigned-routes.list`', phase: 'c2-agente' },
        { from: 'ms-routing', to: 'postgres', label: 'Rutas del `crewId` en planes `confirmed`', phase: 'c2-agente' },
        { from: 'ms-routing', to: 'gateway', label: 'Rutas con paradas ordenadas por `sequence`', type: 'reply', phase: 'c2-agente' },
        { from: 'gateway', to: 'admin', label: '200 (URLs de evidencias firmadas)', type: 'reply', phase: 'c2-agente' },
        { from: 'agente', to: 'admin', label: '«Comenzar ruta»', phase: 'c2-agente' },
        { from: 'admin', to: 'gateway', label: '`PUT /api/routing/routes/status` `{routeId, in_progress}`', phase: 'c2-agente' },
        { from: 'gateway', to: 'ms-routing', label: 'send `routing.route.status.update` + `actorId`, `actorIsAdmin`', phase: 'c2-agente' },
        { from: 'ms-routing', to: 'ms-routing', label: 'Pertenencia · plan confirmado · solo `assigned → in_progress`', phase: 'c2-agente' },
        { from: 'ms-routing', to: 'ms-routing', label: '`RouteLifecycleContext.transition`', phase: 'c2-estado-ruta' },
        { from: 'ms-routing', to: 'postgres', label: 'TX: `update` de la ruta + `route.status_changed`', phase: 'c2-estado-ruta' },
        { from: 'ms-routing', to: 'gateway', label: '«Estado de ruta actualizado»', type: 'reply', phase: 'c2-estado-ruta' },
        { from: 'gateway', to: 'admin', label: '200', type: 'reply', phase: 'c2-estado-ruta' },
        { from: 'admin', to: 'agente', label: 'Ruta en curso y próxima parada', type: 'reply', phase: 'c2-agente' }
      ],
      notes: {
        say: 'El agente ve únicamente lo que se le asignó en un plan confirmado. Iniciar la ruta es la única transición que puede hacer; el resto la hace el CORE 3 al registrar intervenciones.',
        points: ['La pertenencia se valida en ms-routing con el `actorId` del JWT.', 'El cálculo de fechas lo hacen las clases del patrón State.'],
        transition: 'Paso a las fases, empezando por la entrada.'
      }
    }
  ],

  phases: [
    {
      id: 'c2-entrada',
      title: 'Entrada: panel, BFF y gateway',
      perSlide: 3,
      lead: 'El panel Next.js llama a su propia API (`/api/routing/*`), que reenvía la cookie httpOnly al gateway. El gateway autentica, autoriza por rol y permiso, e impone el municipio del JWT antes de enviar el mensaje NATS.',
      source: 'admin-dashboard/src/services/routing.service.ts · admin-dashboard/src/lib · admin-dashboard/src/app/api/routing · gateway/src/routing · gateway/src/app.module.ts',
      steps: [
        { title: 'Servicio del panel', service: 'admin', ref: ['admin-dashboard/src/services/routing.service.ts:8', 'admin-dashboard/src/services/routing.service.ts:317-329'], sig: "routingService.generate(payload: SimulateRoutingPayload) → apiFetch(`${BASE}/generate`, { method: 'POST' })", does: ['`BASE = "/api/routing"`: el navegador nunca llama directo al gateway.', '`simulate` y `generate` envían el mismo payload a rutas distintas.', 'El tipo `SimulateRoutingPayload` (:43-56) no incluye `idempotencyKey`.'] },
        { title: 'Cliente HTTP con refresh', service: 'admin', ref: 'admin-dashboard/src/lib/api-client.ts:37-62', sig: 'apiFetch<T>(url, options) → fetch(url, { credentials: "include" })', does: ['Ante un 401 renueva el token una vez y reintenta; si no puede, va a `/login` con «La sesion expiro».', 'Con `!response.ok` lanza `Error(error?.message || error?.error || "Request failed")`: la UI muestra ese texto.'] },
        { title: 'BFF de Next', service: 'admin', ref: ['admin-dashboard/src/app/api/routing/generate/route.ts:3-5', 'admin-dashboard/src/lib/gateway-auth-proxy.ts:17-75'], sig: 'POST(request) → proxyGatewayAuth(request, "/api/routing/generate", "POST")', does: ['Reenvía la cookie, el `user-agent` y `x-forwarded-for` a `SMARTSERVICE_GATEWAY_URL`.', 'Si el gateway no responde: **502** `GatewayUnavailable` «No se pudo conectar con el servicio…».', 'Una respuesta JSON pasa tal cual, con su código.'] },
        { title: 'Guards globales', service: 'gateway', ref: ['gateway/src/app.module.ts:44-57', 'gateway/src/auth/jwt.strategy.ts:15-25'], sig: 'APP_GUARD: JwtAuthGuard → RolesGuard → PermissionsGuard', does: ['El JWT se lee del header `Bearer` (móvil) o de la cookie httpOnly (web).', 'Sin token o vencido: **401**; rol incorrecto: **403** «Forbidden resource»; sin permiso: **403** «No tenés permisos suficientes».'] },
        { title: 'Endpoint generate', service: 'gateway', ref: 'gateway/src/routing/routing.controller.ts:62-80', sig: "@Roles('ADMIN') @Permissions('MANAGE_RECLAMOS') @Post('generate') generate(@Body() payload: SimulateRoutingDto, @Req() request)", does: ['El `ValidationPipe` global valida `SimulateRoutingDto` con `whitelist` y `forbidNonWhitelisted`.', 'Pasa el payload por `applyTerritorialScope` y lo envía con `routingService.generate`.'] },
        { title: 'Municipio desde el JWT', service: 'gateway', ref: ['gateway/src/routing/routing.controller.ts:317-323', 'gateway/src/routing/routing.controller.ts:325-341'], sig: 'municipalityFor(user): string · applyTerritorialScope(payload, user): SimulateRoutingDto', does: ['Sin municipio válido en el JWT: **403** «El usuario debe tener un municipio configurado para operar rutas».', 'El `municipalityId` del token **pisa** cualquier valor del body.', 'Para un no admin agrega el `areaId` del JWT; hoy el endpoint solo admite ADMIN, así que el área la elige el cliente.'] },
        { title: 'Request/reply con timeout', service: 'gateway', ref: ['gateway/src/routing/routing.service.ts:39-41', 'gateway/src/routing/routing.service.ts:212-226'], sig: "request(pattern, payload) → firstValueFrom(client.send(pattern, payload).pipe(timeout(15000)))", does: ['Todos los subjects de ruteo comparten este método y su timeout de 15 s.', 'Ante un error loguea «Error RPC en patron …» y lo traduce con `mapRpcError` (fase de errores).'] }
      ],
      code: {
        ref: 'gateway/src/routing/routing.controller.ts',
        start: 325,
        hl: [329, 330, 338, 339],
        text: [
          '  private applyTerritorialScope(',
          '    payload: SimulateRoutingDto,',
          '    user: JwtUser,',
          '  ): SimulateRoutingDto {',
          '    const municipalityId = this.municipalityFor(user);',
          "    if (!user.roles.includes('ADMIN') && !user.areaId) {",
          '      throw new ForbiddenException(',
          "        'El usuario no tiene municipio y area operativa configurados',",
          '      );',
          '    }',
          '',
          '    return {',
          '      ...payload,',
          '      municipalityId,',
          "      ...(!user.roles.includes('ADMIN') ? { areaId: user.areaId } : {}),",
          '    };',
          '  }'
        ].join('\n'),
        caption: 'El spread va primero: el `municipalityId` del JWT siempre reemplaza al que pudiera venir en el body.'
      },
      notes: {
        say: 'La entrada tiene tres capas: el BFF de Next que maneja la cookie, los guards globales del gateway y el alcance territorial, que fuerza el municipio del token.',
        points: ['Ningún JavaScript del navegador ve el token.', 'La autorización es declarativa: decoradores por endpoint.', 'El aislamiento municipal empieza acá y se repite en ms-routing.'],
        q: '¿Qué impide que un administrador planifique en otro municipio?',
        a: 'Que el `municipalityId` lo pone el gateway desde el JWT en `applyTerritorialScope`, después del spread del body. Además, ms-routing lo exige con `requireMunicipality` y filtra todas las consultas por ese valor.',
        transition: 'Antes de generar, hacen falta reglas.'
      }
    },
    {
      id: 'c2-reglas',
      title: 'Reglas de ruteo: categorías, cuadrillas y zonas',
      perSlide: 3,
      lead: 'Las reglas definen cupos por categoría, capacidad y categorías de cada agente (cuadrilla), y zonas por bounding box. Se guardan por municipio reemplazando el conjunto completo en una transacción.',
      source: 'gateway/src/routing/routing.controller.ts · ms-routing/src/routing/dto · ms-routing/src/routing/routing.service.ts',
      steps: [
        { title: 'Endpoint de reglas', service: 'gateway', ref: ['gateway/src/routing/routing.controller.ts:82-105', 'ms-routing/src/routing/routing.controller.ts:30-38'], sig: "PUT /api/routing/rules → send('routing.rules.upsert', { ...payload, municipalityId })", does: ['Guardar exige `MANAGE_RECLAMOS`; leer (`GET /rules`), `VIEW_RECLAMOS`.', 'ms-routing llama `upsertRules(payload, payload.municipalityId)`.'] },
        { title: 'Validación de reglas', service: 'ms-routing', ref: ['ms-routing/src/routing/dto/crew-rule.dto.ts:30-64', 'ms-routing/src/routing/dto/category-rule.dto.ts:18-27'], sig: 'CrewRuleDto · CategoryRuleDto', does: ['`maxReclamosDiarios`: entero `@Min(1) @Max(20)`.', '`allowedCategorias`: solo las 10 categorías conocidas (`@IsIn`).', '`cupoDiario` de 1 a 1000; `pesoPrioridad` opcional de 1 a 100.'] },
        { title: 'Normalización', service: 'ms-routing', ref: ['ms-routing/src/routing/routing.service.ts:127-132', 'ms-routing/src/routing/routing.service.ts:134-158'], sig: 'upsertRules(payload: UpsertRoutingRulesDto, scope?: string)', does: ['`requireMunicipality`: sin municipio válido, `ForbiddenException`.', 'El asignado es `crew.userId ?? crew.crewId`; si faltan los dos: 400 «Cada regla de asignacion debe incluir userId o crewId».', 'La capacidad se recorta con `Math.min(…, MAX_CLAIMS_PER_ROUTE)`, que vale 20 (:117).'] },
        { title: 'Reemplazo atómico', service: 'postgres', ref: 'ms-routing/src/routing/routing.service.ts:160-197', sig: 'prisma.$transaction(async (tx) => { deleteMany ×3; createMany ×3 })', does: ['Borra y vuelve a crear categorías, cuadrillas y zonas **del municipio**.', '`pesoPrioridad` vale 1 si no viene (:171).', 'No deja historial en `RoutingActionHistory`.'] },
        { title: 'Lectura', service: 'ms-routing', ref: 'ms-routing/src/routing/routing.service.ts:200-209', sig: 'getRules(scope?: string) → Promise.all([categoryRules, crews, zones])', does: ['Tres consultas en paralelo, filtradas y ordenadas.', 'Se usa en `buildSimulation` solo cuando el payload **no** trae `overrideRules`.'] },
        { title: 'Reglas por defecto del panel', service: 'admin', ref: 'admin-dashboard/src/components/routing-routes-panel.tsx:153-172', sig: 'DEFAULT_RULES · MAX_CLAIMS_PER_ROUTE = 20', does: ['Si el municipio no tiene categorías o zonas, el panel arma reglas base: cupo 20, peso 1 y una zona «zona-norte».', 'El panel replica el tope de 20 del backend.'] }
      ],
      code: {
        ref: 'ms-routing/src/routing/routing.service.ts',
        start: 134,
        hl: [137, 149, 161, 162, 163],
        text: [
          '  async upsertRules(payload: UpsertRoutingRulesDto, scope?: string) {',
          '    const municipalityId = this.requireMunicipality(scope);',
          '    const normalizedCrews = payload.crews.map((crew) => {',
          '      const assigneeId = crew.userId ?? crew.crewId;',
          '      if (!assigneeId) {',
          '⋮149',
          '        maxReclamosDiarios: Math.min(',
          '          crew.maxReclamosDiarios,',
          '          this.MAX_CLAIMS_PER_ROUTE,',
          '        ),',
          '⋮160',
          '    await this.prisma.$transaction(async (tx) => {',
          '      await tx.routingCategoryRule.deleteMany({ where: { municipalityId } });',
          '      await tx.routingCrewRule.deleteMany({ where: { municipalityId } });',
          '      await tx.routingZoneRule.deleteMany({ where: { municipalityId } });'
        ].join('\n'),
        caption: 'Las reglas se reemplazan completas por municipio; el tope de 20 se aplica aunque el DTO ya lo valide.'
      },
      notes: {
        say: 'Las reglas son la configuración del motor. Lo importante es que se guardan por municipio y en una transacción: nunca queda un conjunto a medias.',
        points: ['El asignado es un usuario: `crewId` y `userId` coinciden.', 'El tope de 20 está en tres capas.'],
        q: '¿Por qué borrar y recrear en vez de actualizar?',
        a: 'Porque el panel envía el conjunto completo. Reemplazarlo dentro de una transacción es más simple que calcular diferencias y garantiza que no quedan reglas viejas mezcladas.',
        transition: 'En la práctica, el panel no usa estas reglas: arma las suyas desde el plan por área.'
      }
    },
    {
      id: 'c2-planes-area',
      title: 'Plan por área y armado del payload',
      perSlide: 3,
      lead: 'El plan por área (agente, categorías, origen y cupos) se guarda en ms-routing, pero solo lo interpreta el panel: `buildPayload` lo traduce a `overrideRules`, que el motor usa en lugar de las reglas guardadas.',
      source: 'admin-dashboard/src/components/routing-plans-panel.tsx · admin-dashboard/src/components/routing-routes-panel.tsx · gateway/src/routing/routing.controller.ts · ms-routing/src/routing/routing.service.ts',
      steps: [
        { title: 'Formulario del plan', service: 'admin', ref: 'admin-dashboard/src/components/routing-plans-panel.tsx:240-248', sig: 'Validación: dailyByUser y dailyByCategory entre 1 y 20', does: ['El plan define nombre, agente, categorías, dirección de origen y dos cupos.', 'Fuera de rango, el panel no envía nada.'] },
        { title: 'Geocodificación en el navegador', service: 'google', ref: 'admin-dashboard/src/components/routing-plans-panel.tsx:287-307', sig: 'fetch(maps.googleapis.com/maps/api/geocode/json?address=…&key=[REDACTED])', does: ['Usa `NEXT_PUBLIC_GOOGLE_MAPS_API_KEY`: la clave queda expuesta al cliente y conviene restringirla por dominio.', 'Sin clave: «Falta NEXT_PUBLIC_GOOGLE_MAPS_API_KEY en admin-dashboard.».'] },
        { title: 'Guardar el plan', service: 'ms-routing', ref: ['admin-dashboard/src/components/routing-plans-panel.tsx:264-275', 'gateway/src/routing/routing.controller.ts:152-162', 'ms-routing/src/routing/routing.service.ts:649-668'], sig: "POST /api/routing/area-plans → send('routing.area-plans.save') → saveAreaPlan(payload)", does: ['Si trae `id`, primero verifica con `getAreaPlan` que sea del municipio (si no, 404 «Plan por area no encontrado»).', 'Vuelve a recortar los cupos con `Math.min(…, 20)`.'] },
        { title: 'Reglas desde el plan', service: 'admin', ref: ['admin-dashboard/src/components/routing-routes-panel.tsx:733-758', 'admin-dashboard/src/components/routing-routes-panel.tsx:777-792'], sig: 'buildPayload(plan: RoutingAreaPlan, userId: string): Promise<UpsertRoutingRulesPayload>', does: ['Toma las reglas guardadas como base, o `DEFAULT_RULES` si faltan categorías o zonas.', 'Por cada categoría del plan: `cupoDiario = min(dailyByCategory, 20)` y el peso de la regla base o 1.', 'Sin agente válido o sin categorías, corta con un error en el panel.'] },
        { title: 'Una cuadrilla: el agente', service: 'admin', ref: 'admin-dashboard/src/components/routing-routes-panel.tsx:794-810', sig: 'overrideRules.crews = [{ crewId: user.id, userId: user.id, maxReclamosDiarios, allowedCategorias, allowedZoneIds: [], startLat, startLng }]', does: ['Capacidad `min(dailyByUser, 20)`, categorías del plan y **sin** restricción de zona.', 'El origen del plan es el punto de partida del agente.'] },
        { title: 'Payload final', service: 'admin', ref: ['admin-dashboard/src/components/routing-routes-panel.tsx:1022-1035', 'admin-dashboard/src/components/routing-routes-panel.tsx:2086-2102'], sig: '{ maxFetch, ...buildClaimFilters(plan, status, priority, users), useGoogleOptimization, originLat, originLng, overrideRules }', does: ['Filtros: categorías del plan; estado y prioridad salvo «all» (por defecto, estado `pendiente`).', 'Envía municipio y área del agente; el gateway reemplaza el municipio por el del JWT.'] }
      ],
      code: {
        ref: 'admin-dashboard/src/components/routing-routes-panel.tsx',
        start: 780,
        hl: [782, 783, 802, 804, 805],
        text: [
          '        return {',
          '          categoria,',
          '          cupoDiario: Math.min(plan.dailyByCategory, MAX_CLAIMS_PER_ROUTE),',
          '          pesoPrioridad: sourceRule?.pesoPrioridad ?? 1,',
          '        };',
          '⋮796',
          '      crews: [',
          '        {',
          '          crewId: selectedUser.id,',
          '          userId: selectedUser.id,',
          '          nombre: selectedUser.name || selectedUser.email,',
          '          userName: selectedUser.name || selectedUser.email,',
          '          maxReclamosDiarios: Math.min(plan.dailyByUser, MAX_CLAIMS_PER_ROUTE),',
          '          allowedCategorias: categoryRules.map((rule) => rule.categoria),',
          '          allowedZoneIds: [],',
          '          startLat: plan.originLat,',
          '          startLng: plan.originLng,'
        ].join('\n'),
        caption: 'El plan por área se convierte en reglas ad hoc: una sola cuadrilla, que es el agente elegido.'
      },
      notes: {
        say: 'Acá hay una decisión de diseño importante: el plan por área es una plantilla del panel. El motor no lo lee; recibe reglas ad hoc en `overrideRules`.',
        points: ['Cada corrida es para un agente.', 'El origen se geocodifica una vez, al guardar el plan.', 'Los cupos se recortan a 20 en el panel y en ms-routing.'],
        q: '¿El backend entiende los planes por área?',
        a: 'Los guarda y los aísla por municipio, pero el algoritmo no los lee. El panel los traduce a `overrideRules`; por eso las reglas globales solo se usan si un cliente omite `overrideRules`.',
        transition: 'Con ese payload, el panel primero simula.'
      }
    },
    {
      id: 'c2-simular',
      title: 'Simular: estimar la cobertura sin persistir',
      perSlide: 3,
      lead: 'Simular y generar comparten el mismo motor (`buildSimulation`). La simulación no excluye reclamos bloqueados ni guarda nada; el panel la usa para estimar cobertura y cargar los candidatos.',
      source: 'admin-dashboard/src/components/routing-routes-panel.tsx · gateway/src/routing/routing.controller.ts · ms-routing/src/routing',
      steps: [
        { title: 'Estimar y cargar reclamos', service: 'admin', ref: ['admin-dashboard/src/components/routing-routes-panel.tsx:846-919', 'admin-dashboard/src/components/routing-routes-panel.tsx:921-999'], sig: 'handleEstimateCoverage() · handleLoadClaims()', does: ['Ambos llaman a `simulate` con `useGoogleOptimization: false`, con 2 intentos y 350 ms de espera.', 'Al cargar: etapa «borrador», paso 3 y «Reclamos cargados. Ya puedes generar la ruta optimizada.».'] },
        { title: 'Endpoint simulate', service: 'gateway', ref: ['gateway/src/routing/routing.controller.ts:41-60', 'ms-routing/src/routing/routing.controller.ts:20-23'], sig: "POST /api/routing/simulate → send('routing.simulate') → simulate(payload)", does: ['Mismos guards y alcance territorial que `generate`.', 'ms-routing llama `buildSimulation(payload, false, null)` (`routing.service.ts:241-243`).'] },
        { title: 'Parámetros por defecto', service: 'ms-routing', ref: ['ms-routing/src/routing/routing.service.ts:1131-1141', 'ms-routing/src/routing/dto/simulate-routing.dto.ts:27-31'], sig: 'buildSimulation(payload, forcePersist: boolean, generationRequestId: string | null)', does: ['`maxFetch` 200 por defecto (el DTO acepta de 50 a 5000); fecha de planificación: hoy.', 'Google activado por defecto (`?? true`).', '`persistPlan = forcePersist || payload.persistPlan === true`: un simulate con `persistPlan: true` también guardaría.'] },
        { title: 'Reglas: ad hoc o guardadas', service: 'ms-routing', ref: ['ms-routing/src/routing/routing.service.ts:1143-1151', 'ms-routing/src/routing/routing.service.ts:1449-1465'], sig: 'rules = overrideRules ? toRulesSnapshot(overrideRules) : getRules(municipalityId).data', does: ['El panel siempre envía `overrideRules`.', 'Sin cuadrillas o sin categorías: 400 «No hay reglas de ruteo configuradas (categoryRules/crews)».'] }
      ],
      code: {
        ref: 'ms-routing/src/routing/routing.service.ts',
        start: 1136,
        hl: [1140, 1141, 1143, 1146],
        text: [
          '    const municipalityId = this.requireMunicipality(payload.municipalityId);',
          '    const maxFetch = payload.maxFetch ?? 200;',
          '    const planningDate =',
          '      payload.planningDate ?? new Date().toISOString().slice(0, 10);',
          '    const useGoogleOptimization = payload.useGoogleOptimization ?? true;',
          '    const persistPlan = forcePersist || payload.persistPlan === true;',
          '',
          '    const rules = payload.overrideRules',
          '      ? this.toRulesSnapshot(payload.overrideRules)',
          '      : (await this.getRules(municipalityId)).data;',
          '    if (!rules.crews.length || !rules.categoryRules.length) {',
          '      throw new HttpException(',
          "        'No hay reglas de ruteo configuradas (categoryRules/crews)',",
          '        HttpStatus.BAD_REQUEST,',
          '      );',
          '    }'
        ].join('\n'),
        caption: 'Un único motor: `forcePersist` es lo único que distingue a generar de simular.'
      },
      notes: {
        say: 'La simulación es el mismo algoritmo sin efectos: no reserva, no guarda y no llama a Google desde el panel. Sirve para que el administrador vea cuántos reclamos entrarían antes de comprometerse.',
        points: ['Un solo método para los dos casos evita que diverjan.', 'Las reglas pueden venir en el pedido o de la base.'],
        q: '¿Qué diferencia hay entre simular y generar?',
        a: 'Generar pasa `forcePersist = true`: excluye reclamos ya reservados o asignados, persiste el plan y reserva. Además maneja idempotencia y vence reservas viejas antes de empezar.',
        transition: 'El primer paso del motor es conseguir candidatos.'
      }
    },
    {
      id: 'c2-candidatos',
      title: 'Candidatos: reclamos desde ms-reclamos',
      perSlide: 3,
      lead: 'ms-routing no tiene los reclamos: los pide paginados a ms-reclamos por NATS, con filtros remotos simples, y después vuelve a filtrar en memoria con las listas completas, el municipio y el área. Al generar, descarta los reclamos bloqueados.',
      source: 'ms-routing/src/routing/routing.service.ts · ms-reclamos/src/reclamos',
      steps: [
        { title: 'Filtros efectivos', service: 'ms-routing', ref: 'ms-routing/src/routing/routing.service.ts:1376-1391', sig: 'resolveSelectionFilters(payload, rules)', does: ['Si no vienen categorías, usa las de las reglas.', 'Estados y prioridades quedan como listas; municipio y área del payload.'] },
        { title: 'Filtro remoto', service: 'ms-routing', ref: 'ms-routing/src/routing/routing.service.ts:1393-1409', sig: 'toRemoteClaimFilters(filters)', does: ['`estado`, `categoria` y `prioridad` viajan solo si la lista tiene **un** elemento.', '`municipalityId` siempre; `areaId` si existe.'] },
        { title: 'Paginación por NATS', service: 'ms-routing', ref: 'ms-routing/src/routing/routing.service.ts:1324-1374', sig: 'fetchClaims(filters, maxFetch): Promise<ReclamoItem[]>', does: ['Páginas de hasta 100 hasta llegar a `maxFetch` o a `hasNextPage: false`.', 'Cada página: send `reclamos.find-all` con `sortDirection: -1` y **timeout de 12 s**.', 'Sin dirección, la parada muestra «Sin direccion».'] },
        { title: 'Consulta en ms-reclamos', service: 'ms-reclamos', ref: ['ms-reclamos/src/reclamos/reclamos.controller.ts:37-42', 'ms-reclamos/src/reclamos/reclamos.service.ts:114-135'], sig: "@MessagePattern('reclamos.find-all') findAll(query)", does: ['Filtra en la base por municipio, área, estado, categoría y prioridad.', 'Ordena por `creadoEn` descendente: los más nuevos primero.'] },
        { title: 'Filtro local', service: 'ms-routing', ref: 'ms-routing/src/routing/routing.service.ts:1411-1447', sig: 'matchesSelectionFilters(item, filters): boolean', does: ['Aplica las listas completas de estado, categoría y prioridad.', 'Exige que municipio y área coincidan; un reclamo con municipio `null` se descarta.'] },
        { title: 'Coordenadas y bloqueados', service: 'postgres', ref: ['ms-routing/src/routing/routing.service.ts:1157-1166', 'ms-routing/src/routing/routing.service.ts:1534-1548'], sig: 'blockedClaimIds = forcePersist ? getBlockedClaimIds() : new Set()', does: ['Sin `lat`/`lng` finitos, el reclamo se descarta sin motivo registrado.', 'Al generar se excluyen los reclamos `assigned` o `reserved` con `expiresAt > now`, de **cualquier** plan.'] },
        { title: 'Zona por bounding box', service: 'ms-routing', ref: ['ms-routing/src/routing/routing.service.ts:1168-1176', 'ms-routing/src/routing/routing.service.ts:1864-1886'], sig: 'findZoneForClaim(claim, zones): string | null', does: ['La primera zona cuyo rectángulo `minLat..maxLat × minLng..maxLng` contiene el punto.', 'Solo importa si la cuadrilla tiene `allowedZoneIds`; el plan por área los deja vacíos.'] }
      ],
      code: {
        ref: 'ms-routing/src/routing/routing.service.ts',
        start: 1333,
        hl: [1334, 1337, 1343, 1352],
        text: [
          '    while (claims.length < maxFetch) {',
          '      const limit = Math.min(limitPerPage, maxFetch - claims.length);',
          '      const response = await firstValueFrom(',
          '        this.natsClient',
          "          .send<ReclamosFindAllResponse>('reclamos.find-all', {",
          '            page,',
          '            limit,',
          '            sortDirection: -1,',
          '            ...remoteFilters,',
          '          })',
          '          .pipe(timeout(12000)),',
          '      );',
          '⋮1351',
          '      const items = fetchedItems.filter((item) =>',
          '        this.matchesSelectionFilters(item, filters),',
          '      );'
        ].join('\n'),
        caption: 'Cada microservicio es dueño de sus datos: ms-routing consulta a ms-reclamos por NATS y vuelve a filtrar lo recibido.'
      },
      notes: {
        say: 'La selección tiene doble filtro: uno remoto, para traer menos datos, y uno local, que es el que manda. Al generar se suma un tercero: nada que ya esté reservado o asignado.',
        points: ['Database per service: no hay joins entre bases.', 'El municipio se filtra en ms-reclamos y otra vez en ms-routing.', 'Los reclamos sin coordenadas no pueden rutearse.'],
        q: '¿Por qué filtrar dos veces?',
        a: 'Porque `reclamos.find-all` acepta un solo valor por campo. Con varios estados o categorías, ms-routing trae de más y recorta en memoria; además revalida municipio y área como defensa en profundidad.',
        transition: 'Con los candidatos, el motor decide el orden de atención.'
      }
    },
    {
      id: 'c2-score',
      title: 'Puntaje y orden de atención',
      lead: 'Cada reclamo recibe un puntaje que combina su prioridad con el peso de su categoría. El orden es determinista: puntaje descendente y, ante empate, por id.',
      source: 'ms-routing/src/routing/routing.service.ts',
      steps: [
        { title: 'Mapas de la corrida', service: 'ms-routing', ref: 'ms-routing/src/routing/routing.service.ts:1178-1186', sig: 'categoryQuota · categoryPriorityWeight · categoryConsumption · unassignedByReason', does: ['`categoryQuota` sale de `cupoDiario`; `categoryPriorityWeight`, de `pesoPrioridad ?? 1`.', 'Los consumos arrancan en cero: los cupos valen **por corrida**.'] },
        { title: 'Peso de la prioridad', service: 'ms-routing', ref: 'ms-routing/src/routing/routing.service.ts:1888-1892', sig: 'priorityWeight(priority: ClaimPrioridad): number', does: ['`alta` 3, `media` 2, cualquier otro valor 1.'] },
        { title: 'Puntaje', service: 'ms-routing', ref: 'ms-routing/src/routing/routing.service.ts:1894-1902', sig: 'priorityScore(claim, categoryPriorityWeight): number', does: ['`score = priorityWeight(prioridad) × (peso de la categoría ?? 1)`.', 'Con el peso por defecto, el puntaje va de 1 a 3; con pesos de categoría, hasta 300.'] },
        { title: 'Orden total', service: 'ms-routing', ref: 'ms-routing/src/routing/routing.service.ts:1188-1196', sig: 'prioritizedClaims = [...validClaims].sort((a, b) => pDiff !== 0 ? pDiff : a.id.localeCompare(b.id))', does: ['Mayor puntaje primero.', 'El desempate por id hace que la misma entrada dé siempre el mismo plan.'] }
      ],
      code: {
        ref: 'ms-routing/src/routing/routing.service.ts',
        start: 1888,
        hl: [1889, 1890, 1899, 1900],
        text: [
          '  private priorityWeight(priority: ClaimPrioridad): number {',
          "    if (priority === 'alta') return 3;",
          "    if (priority === 'media') return 2;",
          '    return 1;',
          '  }',
          '',
          '  private priorityScore(',
          "    claim: Pick<ReclamoItem, 'categoria' | 'prioridad'>,",
          '    categoryPriorityWeight: Map<string, number>,',
          '  ): number {',
          '    return (',
          '      this.priorityWeight(claim.prioridad) *',
          '      (categoryPriorityWeight.get(claim.categoria) ?? 1)',
          '    );',
          '  }'
        ].join('\n'),
        caption: 'Fórmula completa del puntaje: dos factores enteros, sin aleatoriedad.'
      },
      notes: {
        say: 'El puntaje es deliberadamente simple y explicable: prioridad por peso de categoría. Si el municipio quiere que el agua pese más que el arbolado, sube el peso de esa categoría.',
        points: ['Determinista: misma entrada, mismo resultado.', 'La antigüedad no entra en la fórmula; solo influye en qué reclamos se traen, porque llegan los más nuevos primero.'],
        q: '¿Cuál es la fórmula exacta?',
        a: '`score = peso(prioridad) × pesoPrioridad(categoría)`, con alta 3, media 2 y baja 1, y peso de categoría de 1 a 100 (1 por defecto). Orden descendente y desempate por id.',
        transition: 'Con el orden, se reparten los reclamos.'
      }
    },
    {
      id: 'c2-greedy',
      title: 'Asignación greedy con cupos y capacidad',
      perSlide: 3,
      lead: 'Recorre los reclamos en orden de puntaje y asigna cada uno a la cuadrilla elegible menos cargada. Si se agotó el cupo de la categoría o ninguna cuadrilla puede tomarlo, queda en `unassigned` con su motivo.',
      source: 'ms-routing/src/routing/routing.service.ts',
      steps: [
        { title: 'Un constructor por cuadrilla', service: 'ms-routing', ref: 'ms-routing/src/routing/routing.service.ts:1198-1202', sig: 'routeBuilders = rules.crews.map((crew) => ({ crew, claims: [] }))', does: ['El plan por área envía una sola cuadrilla: el agente.', 'Con reglas globales puede haber varias y el reparto las equilibra.'] },
        { title: 'Cupo por categoría', service: 'ms-routing', ref: 'ms-routing/src/routing/routing.service.ts:1204-1216', sig: "if (consumed >= quota) pushUnassigned(…, 'category_quota_reached')", does: ['Una categoría sin regla tiene cupo 0 (`?? 0`): todos sus reclamos quedan sin asignar.', 'Como se recorre por puntaje, el cupo lo ocupan primero los reclamos más importantes.'] },
        { title: 'Cuadrillas elegibles', service: 'ms-routing', ref: 'ms-routing/src/routing/routing.service.ts:1218-1230', sig: 'candidates = routeBuilders.filter(categoría ∧ capacidad ∧ zona)', does: ['La categoría tiene que estar en `allowedCategorias`.', 'Tiene que haber lugar: `claims.length < maxReclamosDiarios` (≤ 20).', 'Si la cuadrilla limita zonas, el reclamo tiene que caer en una de ellas.'] },
        { title: 'Sin cuadrilla posible', service: 'ms-routing', ref: 'ms-routing/src/routing/routing.service.ts:1232-1240', sig: "pushUnassigned(…, 'no_eligible_crew')", does: ['El reclamo queda sin asignar y **no** consume cupo de categoría.', 'Solo hay dos motivos: `category_quota_reached` y `no_eligible_crew`.'] },
        { title: 'La menos cargada', service: 'ms-routing', ref: 'ms-routing/src/routing/routing.service.ts:1242-1244', sig: 'candidates.sort((a, b) => a.claims.length - b.claims.length); candidates[0].claims.push(claim)', does: ['Greedy: elige la cuadrilla con menos reclamos; el sort estable desempata por el orden de las reglas.', 'Suma 1 al consumo de la categoría.'] },
        { title: 'Registro de no asignados', service: 'ms-routing', ref: 'ms-routing/src/routing/routing.service.ts:1958-1966', sig: 'pushUnassigned(unassigned, unassignedByReason, reclamoId, reason)', does: ['Guarda el par reclamo–motivo y cuenta por motivo para el resumen.', 'Los reclamos sin coordenadas o bloqueados no llegan acá: no tienen motivo.'] },
        { title: 'Rutas solo con trabajo', service: 'ms-routing', ref: 'ms-routing/src/routing/routing.service.ts:1247-1258', sig: 'routes = routeBuilders.filter((r) => r.claims.length > 0).map((b) => buildRoute(…, payload.originLat, payload.originLng))', does: ['Una cuadrilla sin reclamos no genera ruta.', 'Cada ruta se secuencia por separado.'] }
      ],
      code: {
        ref: 'ms-routing/src/routing/routing.service.ts',
        start: 1219,
        hl: [1220, 1223, 1226, 1227, 1242, 1243],
        text: [
          '      const candidates = routeBuilders.filter((r) => {',
          '        if (!r.crew.allowedCategorias.includes(claim.categoria)) {',
          '          return false;',
          '        }',
          '        if (r.claims.length >= r.crew.maxReclamosDiarios) {',
          '          return false;',
          '        }',
          '        if (r.crew.allowedZoneIds.length > 0) {',
          '          return !!zoneId && r.crew.allowedZoneIds.includes(zoneId);',
          '        }',
          '        return true;',
          '      });',
          '⋮1237',
          "          'no_eligible_crew',",
          '⋮1242',
          '      candidates.sort((a, b) => a.claims.length - b.claims.length);',
          '      candidates[0].claims.push(claim);',
          '      categoryConsumption[claim.categoria] = consumed + 1;'
        ].join('\n'),
        caption: 'Tres condiciones por cuadrilla y una regla de desempate: la que tiene menos trabajo.'
      },
      notes: {
        say: 'El reparto es un algoritmo greedy: no busca el óptimo global, pero es rápido, explicable y respeta tres restricciones duras: cupo por categoría, capacidad por agente y zonas habilitadas.',
        points: ['Cada reclamo que no entra deja su motivo.', 'Los cupos valen por corrida, no por día calendario.', 'Con una sola cuadrilla, el criterio de la menos cargada no cambia nada.'],
        q: '¿Por qué greedy y no un optimizador?',
        a: 'Porque las restricciones son simples y el volumen es chico (20 por agente). Greedy por puntaje garantiza que entren primero los reclamos más importantes y da un resultado reproducible y fácil de explicar al operador.',
        transition: 'Con los reclamos de cada agente, falta el orden de visita.'
      }
    },
    {
      id: 'c2-secuencia',
      title: 'Secuencia local y distancias',
      lead: '`buildRoute` arma la ruta borrador: ordena las paradas por puntaje y estima distancia y duración entre paradas consecutivas con haversine. Es el orden final si Google no se usa o falla.',
      source: 'ms-routing/src/routing/routing.service.ts',
      steps: [
        { title: 'Orden por puntaje', service: 'ms-routing', ref: ['ms-routing/src/routing/routing.service.ts:1467-1485'], sig: 'buildRoute(crew, claims, zoneByClaimId, categoryPriorityWeight, originLat?, originLng?): RouteDraft', does: ['Paradas por puntaje descendente: **no** es vecino más cercano.', 'No se busca un recorrido corto en esta etapa.'] },
        { title: 'Punto de partida', service: 'ms-routing', ref: 'ms-routing/src/routing/routing.service.ts:1487-1488', sig: 'let prevLat = crew.startLat ?? originLat ?? sorted[0].lat', does: ['Primero el origen de la cuadrilla (el del plan), después el del payload y, por último, la primera parada.', 'Como la parada 0 tiene distancia 0, ese valor no se usa: el tramo origen → primera parada no se suma.'] },
        { title: 'Distancia y duración', service: 'ms-routing', ref: ['ms-routing/src/routing/routing.service.ts:1490-1504', 'ms-routing/src/routing/routing.service.ts:1939-1956'], sig: 'haversineKm(lat1, lng1, lat2, lng2) con R = 6371 km', does: ['Distancia en línea recta entre paradas consecutivas.', 'Duración a 30 km/h: `max(1, round(d / 30 × 60))` minutos.', 'Acumula los totales y avanza `prev`.'] },
        { title: 'Parada', service: 'ms-routing', ref: 'ms-routing/src/routing/routing.service.ts:1506-1518', sig: '{ sequence: index + 1, reclamoId, categoria, prioridad, zoneId, lat, lng, direccion, distanceFromPreviousKm, durationFromPreviousMin, createdAt }', does: ['La distancia se redondea a 3 decimales.', 'Copia los datos del reclamo: la ruta no depende de ms-reclamos para mostrarse.'] },
        { title: 'Ruta borrador', service: 'ms-routing', ref: 'ms-routing/src/routing/routing.service.ts:1521-1529', sig: '{ crewId, nombre, assignedClaims, maxReclamosDiarios, totalDistanceKm, totalDurationMin, stops }', does: ['`nombre` vale `crew.nombre ?? crew.crewId`.', 'Todavía no se guardó nada.'] }
      ],
      code: {
        ref: 'ms-routing/src/routing/routing.service.ts',
        start: 1481,
        hl: [1487, 1494, 1495, 1496, 1498],
        text: [
          '    const sorted = [...claims].sort(',
          '      (a, b) =>',
          '        this.priorityScore(b, categoryPriorityWeight) -',
          '        this.priorityScore(a, categoryPriorityWeight),',
          '    );',
          '',
          '    let prevLat = crew.startLat ?? originLat ?? sorted[0].lat;',
          '    let prevLng = crew.startLng ?? originLng ?? sorted[0].lng;',
          '    let totalDistance = 0;',
          '    let totalDuration = 0;',
          '',
          '    const stops = sorted.map((claim, index) => {',
          '      const distance =',
          '        index === 0',
          '          ? 0',
          '          : this.haversineKm(prevLat, prevLng, claim.lat, claim.lng);',
          '      const duration =',
          '        index === 0 ? 0 : Math.max(1, Math.round((distance / 30) * 60));'
        ].join('\n'),
        caption: 'La parada 0 tiene distancia 0, así que el punto de partida calculado en 1487-1488 no entra en los totales.'
      },
      notes: {
        say: 'El orden local es simplemente el del puntaje. Las distancias son una estimación en línea recta y a 30 km/h: alcanzan para comparar planes, no para navegar.',
        points: ['Sin Google, el agente visita primero lo más importante.', 'El tramo desde el origen no se cuenta localmente; con Google sí.'],
        q: '¿El orden local optimiza el recorrido?',
        a: 'No. Ordena por puntaje y calcula distancias haversine. La estrategia local es un no-op; la optimización del recorrido la hace Google con la Directions API.',
        transition: 'Ahí entra el patrón Strategy.'
      }
    },
    {
      id: 'c2-optimizacion',
      title: 'Optimización: Strategy con fallback',
      perSlide: 3,
      lead: 'Si se pidió Google, el contexto de planificación delega en una estrategia compuesta: Google como primaria y la local como respaldo. Cada ruta se optimiza con la Directions API (`optimize:true`); los errores por ruta se absorben y el plan sale igual.',
      source: 'ms-routing/src/routing/patterns/strategy · ms-routing/src/routing/routing.service.ts · admin-dashboard/src/components/routing-routes-panel.tsx',
      steps: [
        { title: 'Solo si se pidió Google', service: 'ms-routing', ref: 'ms-routing/src/routing/routing.service.ts:1260-1275', sig: 'if (useGoogleOptimization) routingPlannerContext.optimize(routes, { useGoogleOptimization, originLat, originLng })', does: ['Sin Google, las rutas quedan con el orden local y los contadores en 0.', 'Por eso la rama local del contexto (`routing-planner.context.ts:32-37`) no se alcanza desde el service.'] },
        { title: 'Contexto que compone', service: 'ms-routing', ref: ['ms-routing/src/routing/patterns/strategy/routing-planner.context.ts:14-43', 'ms-routing/src/routing/routing.module.ts:15-22'], sig: 'new FallbackOptimizationStrategy(this.googleStrategy, this.localStrategy)', does: ['Las dos estrategias llegan por inyección de dependencias.', 'El fallback se arma por composición en el constructor, no con un `if` en el service.'] },
        { title: 'Clave de Google', service: 'ms-routing', ref: ['ms-routing/src/routing/patterns/strategy/google-maps-optimization.strategy.ts:11', 'ms-routing/src/routing/patterns/strategy/google-maps-optimization.strategy.ts:17-19'], sig: "apiKey = process.env.GOOGLE_MAPS_API_KEY ?? ''", does: ['Se lee al construir el provider: cambiarla exige reiniciar.', "Vacía: `Error('GOOGLE_MAPS_API_KEY no configurada')`, que activa el fallback."] },
        { title: 'Una llamada por ruta', service: 'ms-routing', ref: ['ms-routing/src/routing/patterns/strategy/google-maps-optimization.strategy.ts:25-38', 'ms-routing/src/routing/patterns/strategy/google-maps-optimization.strategy.ts:52-54'], sig: 'for (route of routes) try optimizeSingleRoute(…); success++ catch failed++', does: ['El error de una ruta no afecta a las demás: esa queda con el orden local.', 'Con 0 o 1 parada devuelve la ruta tal cual.'] },
        { title: 'Directions API', service: 'google', ref: ['ms-routing/src/routing/patterns/strategy/google-maps-optimization.strategy.ts:56-71'], sig: 'GET …/directions/json?origin=start&destination=start&waypoints=optimize:true|lat,lng|…&mode=driving&key=[REDACTED]', does: ['Origen y destino son el mismo punto: recorrido de ida y vuelta.', '`start` es el origen del payload o, si falta, la primera parada.', '`fetch` sin timeout; un HTTP distinto de 200 es error de esa ruta.'] },
        { title: 'Reordenar con la respuesta', service: 'ms-routing', ref: ['ms-routing/src/routing/patterns/strategy/google-maps-optimization.strategy.ts:84-114'], sig: 'routes[0].waypoint_order → sequence = i + 1 · legs[i] → distancia y duración', does: ['`status` distinto de `OK` o sin rutas: error de esa ruta.', 'Distancia en km y duración en minutos de cada tramo; el último (regreso al origen) se ignora.'] },
        { title: 'Fallback', service: 'ms-routing', ref: 'ms-routing/src/routing/patterns/strategy/fallback-optimization.strategy.ts:9-41', sig: 'FallbackOptimizationStrategy implements RouteOptimizationStrategy', does: ['Misma interfaz que las demás: el service no sabe que hay respaldo.', 'En la práctica solo actúa sin clave, porque Google ya absorbe los errores por ruta.', 'Marca todas las rutas como fallidas en el resumen.'] },
        { title: 'Estrategia local', service: 'ms-routing', ref: 'ms-routing/src/routing/patterns/strategy/local-optimization.strategy.ts:15-21', sig: 'optimize(routes, options) → { routes, optimizedRoutes: 0, failedRoutes: 0 }', does: ['Es un no-op (`void options;`): deja el orden por puntaje.', 'No hay vecino más cercano ni 2-opt en el repositorio.'] },
        { title: 'Segundo fallback en el panel', service: 'admin', ref: ['admin-dashboard/src/components/routing-routes-panel.tsx:1041-1073', 'admin-dashboard/src/components/routing-routes-panel.tsx:1115-1119'], sig: 'runGenerate(true) ×2 → runGenerate(false) ×2', does: ['Si generar con Google falla dos veces (400 ms entre intentos), reintenta dos veces sin Google.', 'Avisa: «Ruta generada con fallback sin Google por un problema transitorio en optimizacion.».'] }
      ],
      code: {
        ref: 'ms-routing/src/routing/patterns/strategy/fallback-optimization.strategy.ts',
        start: 21,
        hl: [22, 29, 33, 36, 37],
        text: [
          '    try {',
          '      const primaryResult = await this.primary.optimize(routes, options);',
          '      return {',
          '        routes: primaryResult.routes,',
          '        optimizedRoutes: primaryResult.optimizedRoutes,',
          '        failedRoutes: primaryResult.failedRoutes,',
          '      };',
          '    } catch (error) {',
          '      this.logger.warn(',
          '        `Fallo estrategia primaria, aplicando fallback local: ${error instanceof Error ? error.message : String(error)}`,',
          '      );',
          '',
          '      const fallbackResult = await this.fallback.optimize(routes, options);',
          '      return {',
          '        routes: fallbackResult.routes,',
          '        optimizedRoutes: 0,',
          '        failedRoutes: routes.length,',
          '      };'
        ].join('\n'),
        caption: 'Un decorador sobre la misma interfaz: si la primaria lanza, responde la de respaldo y lo deja registrado.'
      },
      notes: {
        say: 'Google es una dependencia externa que puede fallar o no estar configurada. Por eso la optimización está detrás de una interfaz, con un respaldo que garantiza que el plan se genere igual.',
        points: ['Strategy separa el qué (planificar) del cómo (optimizar).', 'El fallback es composición, no un `if`.', 'El panel agrega un segundo nivel: reintentar sin Google.'],
        q: '¿Qué pasa si Google falla?',
        a: 'Sin clave, el fallback aplica la estrategia local y marca todas las rutas como fallidas. Si falla una ruta, solo esa queda con el orden local. En los dos casos el plan se genera y el resumen lo indica en `googleOptimization`.',
        transition: 'Ahora, qué agrega generar sobre este motor.'
      }
    },
    {
      id: 'c2-generar',
      title: 'Generar: idempotencia, resumen y respuesta',
      perSlide: 3,
      lead: '`generate` envuelve al motor con dos protecciones: una clave de idempotencia opcional para reintentos y el vencimiento de reservas viejas. Después llama a `buildSimulation` con `forcePersist = true` y devuelve el resumen con el id del plan.',
      source: 'ms-routing/src/routing/routing.service.ts · ms-routing/src/routing/routing.controller.ts · admin-dashboard/src/components/routing-routes-panel.tsx',
      steps: [
        { title: 'Subject', service: 'ms-routing', ref: ['ms-routing/src/routing/routing.controller.ts:25-28', 'ms-routing/src/routing/routing.service.ts:245-247'], sig: "@MessagePattern('routing.generate') generate(payload: SimulateRoutingDto)", does: ['El `ValidationPipe` de ms-routing vuelve a validar el DTO (`main.ts:18-24`).', '`idempotencyKey` es opcional; si falta, vale `null`.'] },
        { title: 'Idempotencia', service: 'postgres', ref: ['ms-routing/src/routing/routing.service.ts:249-266', 'ms-routing/prisma/schema.prisma:128-141'], sig: 'routingGenerationRequest.findUnique({ municipalityId_idempotencyKey })', does: ['`completed` con respuesta: devuelve la respuesta guardada, sin crear otro plan.', '`processing`: 409 «Esta generacion ya esta en proceso. Reintenta en unos segundos.».', 'El panel **no** envía la clave: hoy esta protección no se usa.'] },
        { title: 'Registro en proceso', service: 'postgres', ref: 'ms-routing/src/routing/routing.service.ts:268-275', sig: "routingGenerationRequest.upsert({ status: 'processing' })", does: ['La unicidad `(municipalityId, idempotencyKey)` evita dos registros para la misma clave.'] },
        { title: 'Vencer reservas viejas', service: 'postgres', ref: ['ms-routing/src/routing/routing.service.ts:279', 'ms-routing/src/routing/routing.service.ts:1115-1129'], sig: "expireStaleReservations(): reserved con expiresAt < now → 'available'", does: ['Libera las reservas de planes abandonados antes de buscar candidatos.', 'No hay un job programado: solo ocurre al generar.'] },
        { title: 'Motor con persistencia', service: 'ms-routing', ref: 'ms-routing/src/routing/routing.service.ts:281-285', sig: 'buildSimulation(payload, true, requestRecord?.id ?? null)', does: ['`forcePersist = true`: excluye bloqueados, guarda y reserva.'] },
        { title: 'Resumen', service: 'ms-routing', ref: ['ms-routing/src/routing/routing.service.ts:1277-1294', 'ms-routing/src/routing/routing.service.ts:1313-1321'], sig: '{ status: ok, generatedAt, planningDate, summary, routes, unassigned, savedPlanId }', does: ['`summary`: traídos, candidatos, asignados, no asignados por motivo, consumo de cupos y resultado de Google.', 'Sin candidatos no hay error: responde `ok` y crea un plan vacío.'] },
        { title: 'Cerrar la solicitud', service: 'postgres', ref: 'ms-routing/src/routing/routing.service.ts:287-311', sig: "update({ status: 'completed', response, planId }) · catch → 'failed' y relanza", does: ['Si falla, marca `failed` sin tapar el error original (`.catch(() => {})`).'] },
        { title: 'En el panel', service: 'admin', ref: ['admin-dashboard/src/components/routing-routes-panel.tsx:1001-1020', 'admin-dashboard/src/components/routing-routes-panel.tsx:1075-1078', 'admin-dashboard/src/components/routing-routes-panel.tsx:1127-1130'], sig: 'handleGenerateRoute() → setGeneratedPlan · etapa «borrador» · goToStep(4)', does: ['Valida plan y agente; si se marcó, primero guarda las reglas globales (`upsertRules`).', 'Éxito: «Ruta optimizada generada. Revisa el resultado y confirma si esta correcta.».', 'Error: muestra el mensaje recibido (ver la fase de errores).'] }
      ],
      code: {
        ref: 'ms-routing/src/routing/routing.service.ts',
        start: 254,
        hl: [255, 259, 279, 283],
        text: [
          '      if (existing) {',
          "        if (existing.status === 'completed' && existing.response) {",
          '          this.logger.log(`Idempotency hit: ${idempotencyKey}`);',
          '          return existing.response as object;',
          '        }',
          "        if (existing.status === 'processing') {",
          '          throw new HttpException(',
          "            'Esta generacion ya esta en proceso. Reintenta en unos segundos.',",
          '            HttpStatus.CONFLICT,',
          '          );',
          '        }',
          '⋮279',
          '      await this.expireStaleReservations();',
          '',
          '      const result = await this.buildSimulation(',
          '        payload,',
          '        true,',
          '        requestRecord?.id ?? null,',
          '      );'
        ].join('\n'),
        caption: 'Un reintento con la misma clave recibe la respuesta guardada; uno concurrente recibe 409.'
      },
      notes: {
        say: 'Generar agrega tres cosas al motor: idempotencia para reintentos, limpieza de reservas vencidas y persistencia. La idempotencia está implementada en el backend, aunque hoy el panel no manda la clave.',
        points: ['Sin clave, un doble clic puede crear dos planes; el segundo no tomaría los reclamos ya reservados.', 'La solicitud queda registrada con su estado final.'],
        q: '¿Qué pasa si el usuario hace doble clic en generar?',
        a: 'Con `idempotencyKey`, la segunda llamada recibe la respuesta cacheada o un 409. Sin clave, que es lo que hace hoy el panel, se generan dos planes, pero el segundo excluye los reclamos que reservó el primero.',
        transition: 'El paso más delicado es la persistencia.'
      }
    },
    {
      id: 'c2-persistencia',
      title: 'Persistencia atómica con reserva',
      perSlide: 3,
      lead: 'En una sola transacción se crea el plan con rutas, paradas y no asignados; se verifica que ningún reclamo esté tomado por otro plan; se reservan por 60 minutos y se registra `plan.generated`. Un conflicto revierte todo.',
      source: 'ms-routing/src/routing/routing.service.ts · ms-routing/prisma/schema.prisma',
      steps: [
        { title: 'Cuándo se persiste', service: 'ms-routing', ref: 'ms-routing/src/routing/routing.service.ts:1296-1311', sig: 'if (persistPlan) persistPlanWithReservation(municipalityId, planningDate, summary, routes, unassigned, assignedClaimIds, generationRequestId)', does: ['`assignedClaimIds` son los reclamos de todas las paradas.'] },
        { title: 'Datos de la reserva', service: 'ms-routing', ref: ['ms-routing/src/routing/routing.service.ts:239', 'ms-routing/src/routing/routing.service.ts:1579-1581'], sig: 'expiresAt = now + RESERVATION_TTL_MS (60 × 60 × 1000)', does: ['`reservationToken` = `${Date.now()}-` + 8 caracteres aleatorios.'] },
        { title: 'Plan, rutas y paradas', service: 'postgres', ref: ['ms-routing/src/routing/routing.service.ts:1583-1626', 'ms-routing/prisma/schema.prisma:71-84'], sig: "tx.routingPlan.create({ status: 'proposed', routes: { create: [{ status: 'assigned', stops: { create: [{ status: 'pendiente' }] } }] }, unassigned })", does: ['Una sola escritura anidada crea las cuatro tablas.', 'Rutas y paradas se borran en cascada con el plan.'] },
        { title: 'Chequeo de conflictos', service: 'postgres', ref: 'ms-routing/src/routing/routing.service.ts:1628-1650', sig: "findMany({ claimId in ids, OR: [assigned, reserved con expiresAt > now] })", does: ['Repite, dentro de la transacción, el filtro de bloqueados.', 'Si hay alguno: 409 «N reclamo(s) ya fueron asignados o reservados por otro plan. Regenera la corrida…» y **rollback**.'] },
        { title: 'Reservar', service: 'postgres', ref: ['ms-routing/src/routing/routing.service.ts:1652-1674', 'ms-routing/prisma/schema.prisma:109-126'], sig: "routingClaimAllocation.upsert({ where: { claimId }, create/update: { state: 'reserved', reservedByPlanId, expiresAt } })", does: ['`claimId` es `@unique`: una sola fila por reclamo en todo el sistema.', 'El `update` es incondicional; lo protege el chequeo anterior.'] },
        { title: 'Vincular la solicitud', service: 'postgres', ref: 'ms-routing/src/routing/routing.service.ts:1676-1682', sig: 'routingGenerationRequest.update({ planId })', does: ['Solo si hubo `idempotencyKey`.'] },
        { title: 'Historial', service: 'postgres', ref: ['ms-routing/src/routing/routing.service.ts:1684-1694', 'ms-routing/src/routing/routing.service.ts:1904-1937'], sig: "recordAction(tx, { action: 'plan.generated', planId, newStatus: 'proposed', metadata })", does: ['Metadata: fecha, cantidad de rutas, de asignados y de no asignados.', 'No registra `actorId`: quién generó queda solo en la auditoría del gateway.'] }
      ],
      code: {
        ref: 'ms-routing/src/routing/routing.service.ts',
        start: 1629,
        hl: [1632, 1634, 1637, 1645, 1648],
        text: [
          '      const conflicts = assignedClaimIds.length',
          '        ? await tx.routingClaimAllocation.findMany({',
          '            where: {',
          '              claimId: { in: assignedClaimIds },',
          '              OR: [',
          "                { state: 'assigned' },",
          '                {',
          "                  state: 'reserved',",
          '                  expiresAt: { gt: now },',
          '                },',
          '              ],',
          '⋮1645',
          '      if (conflicts.length > 0) {',
          '        throw new HttpException(',
          '          `${conflicts.length} reclamo(s) ya fueron asignados o reservados por otro plan. Regenera la corrida para obtener candidatos actualizados.`,',
          '          HttpStatus.CONFLICT,',
          '        );'
        ].join('\n'),
        caption: 'El chequeo corre dentro de la transacción, después de crear el plan: si hay conflicto, se revierte también el plan.'
      },
      notes: {
        say: 'La reserva es la pieza que evita que dos planes tomen el mismo reclamo. Se hace en la misma transacción que crea el plan, y si otro plan ganó la carrera, se revierte todo.',
        points: ['Unit of Work: todo o nada.', 'La reserva vence sola a los 60 minutos.', 'No hay bloqueo de filas (`FOR UPDATE`): la unicidad de `claimId` es la última barrera.'],
        q: '¿Cómo evitan que un reclamo quede en dos rutas?',
        a: 'Tres capas: se excluyen los bloqueados al elegir candidatos, se vuelve a chequear dentro de la transacción (409 y rollback) y `claimId` es único en `RoutingClaimAllocation`.',
        transition: 'El plan queda propuesto hasta que el administrador lo confirma.'
      }
    },
    {
      id: 'c2-confirmar',
      title: 'Confirmar el plan',
      perSlide: 3,
      lead: 'Confirmar convierte las reservas en asignaciones definitivas: en una transacción, el plan pasa a `confirmed`, cada reclamo de sus paradas queda `assigned` a ese plan y se liberan las reservas que otros planes tuvieran sobre los mismos reclamos.',
      source: 'admin-dashboard/src/components/routing-routes-panel.tsx · admin-dashboard/src/app/api/routing/plans · gateway/src/routing · ms-routing/src/routing/routing.service.ts',
      steps: [
        { title: 'Validar antes de confirmar', service: 'admin', ref: ['admin-dashboard/src/components/routing-routes-panel.tsx:1144-1169', 'admin-dashboard/src/components/routing-routes-panel.tsx:1195-1221'], sig: 'handleConfirmGeneratedPlan() · handleSetOperationStage(stage)', does: ['Sin plan: «No hay un plan generado para confirmar.»; en «borrador»: «Valida la corrida antes de confirmar el plan.».', 'Las etapas (borrador, validado, confirmado…) son **solo de UI**: no se guardan y no se puede retroceder.'] },
        { title: 'Del panel al gateway', service: 'gateway', ref: ['admin-dashboard/src/services/routing.service.ts:335-342', 'admin-dashboard/src/app/api/routing/plans/[id]/confirm/route.ts:3-9', 'gateway/src/routing/routing.controller.ts:191-201'], sig: "POST /api/routing/plans/:id/confirm → send('routing.plan.confirm', { id, municipalityId })", does: ['`ParseUUIDPipe({ version: \'4\' })`: un id inválido da 400 en el gateway.', 'El municipio sale del JWT (`municipalityFor`).'] },
        { title: 'Buscar y validar', service: 'postgres', ref: 'ms-routing/src/routing/routing.service.ts:496-510', sig: 'confirmPlan(id, scope) → findUnique({ where: { id, municipalityId } })', does: ['Inexistente o de otro municipio: 404 «Plan de ruteo no encontrado».', 'Ya confirmado: `ok` «Plan ya estaba confirmado» (idempotente).'] },
        { title: 'Plan y rutas', service: 'postgres', ref: 'ms-routing/src/routing/routing.service.ts:512-532', sig: "$transaction: plan → 'confirmed' · rutas → 'assigned', assignedAt = now", does: ['Junta los `reclamoId` de todas las paradas.', 'Si no hay ninguno, termina sin historial `plan.confirmed`.'] },
        { title: 'Asignar los reclamos', service: 'postgres', ref: 'ms-routing/src/routing/routing.service.ts:535-554', sig: "routingClaimAllocation.upsert({ where: { claimId }, create/update: { state: 'assigned', assignedPlanId } })", does: ['Limpia los campos de reserva.', 'No revalida que la reserva siga vigente ni que sea de este plan: **sobrescribe**.'] },
        { title: 'Liberar otras reservas', service: 'postgres', ref: 'ms-routing/src/routing/routing.service.ts:556-570', sig: "updateMany({ claimId in ids, state: 'reserved', reservedByPlanId: { not: id } }) → 'available'", does: ['Si otro plan tenía reservados estos reclamos, los suelta.'] },
        { title: 'Historial y respuesta', service: 'ms-routing', ref: ['ms-routing/src/routing/routing.service.ts:572-581', 'admin-dashboard/src/components/routing-routes-panel.tsx:1165-1169'], sig: "recordAction(tx, { action: 'plan.confirmed', previousStatus, newStatus: 'confirmed', metadata: { claimCount } })", does: ['Responde «Plan confirmado correctamente» y el panel pasa a la etapa «confirmado».', 'No llama a ms-reclamos: el reclamo sigue `pendiente` hasta el CORE 3.'] }
      ],
      code: {
        ref: 'ms-routing/src/routing/routing.service.ts',
        start: 535,
        hl: [536, 540, 545],
        text: [
          '      for (const claimId of claimIds) {',
          '        await tx.routingClaimAllocation.upsert({',
          '          where: { claimId },',
          '          create: {',
          '            claimId,',
          "            state: 'assigned',",
          '            assignedPlanId: id,',
          '            assignedAt: now,',
          '          },',
          '          update: {',
          "            state: 'assigned',",
          '            assignedPlanId: id,',
          '            assignedAt: now,',
          '            reservationToken: null,',
          '            reservedByPlanId: null,',
          '            reservedAt: null,',
          '            expiresAt: null,',
          '          },',
          '        });'
        ].join('\n'),
        caption: 'La reserva se convierte en asignación. El `update` no mira el estado anterior: es una brecha conocida.'
      },
      notes: {
        say: 'Confirmar es el compromiso. A partir de acá el reclamo pertenece a este plan y el agente lo ve en su panel.',
        points: ['Transacción única: plan, rutas, asignaciones y liberación de reservas ajenas.', 'Confirmar dos veces no rompe nada.', 'Brecha: no revalida conflictos si la reserva venció.'],
        q: '¿Qué pasa si se confirma un plan cuya reserva ya venció?',
        a: 'Se confirma igual: el upsert pasa los reclamos a `assigned` aunque otro plan los haya tomado en el medio. Es una brecha reconocida; la mejora es exigir `reservedByPlanId = id` y `expiresAt > now` dentro de la transacción.',
        transition: 'Ahora, el lado del agente.'
      }
    },
    {
      id: 'c2-agente',
      title: 'El agente consulta e inicia su ruta',
      perSlide: 3,
      lead: 'El agente pide sus rutas sin parámetros: el gateway usa el `userId` y el municipio del JWT. ms-routing devuelve solo rutas de planes confirmados y, al iniciar, valida pertenencia, estado y rol antes de transicionar.',
      source: 'admin-dashboard/src/components/agent-routes-panel.tsx · admin-dashboard/src/services/routing.service.ts · gateway/src/routing · ms-routing/src/routing/routing.service.ts',
      steps: [
        { title: 'Panel del agente', service: 'admin', ref: ['admin-dashboard/src/components/agent-routes-panel.tsx:35-69', 'admin-dashboard/src/services/routing.service.ts:231-233'], sig: 'routingService.getAssignedRoutes() → GET /api/routing/assigned-routes', does: ['Elige la ruta seleccionada, o la `in_progress`, o la `assigned`, o la primera.', 'Ordena las paradas por `sequence`; la próxima es la primera `pendiente`.'] },
        { title: 'Identidad desde el JWT', service: 'gateway', ref: ['admin-dashboard/src/app/api/routing/assigned-routes/route.ts:3-5', 'gateway/src/routing/routing.controller.ts:215-221'], sig: "@Roles('ADMIN', 'AGENT', 'OFFICIAL') getAssignedRoutes(request) → { userId: request.user.userId, municipalityId }", does: ['Sin `@Permissions`: basta el rol.', 'El agente no puede pedir la ruta de otro usuario.'] },
        { title: 'Solo planes confirmados', service: 'postgres', ref: ['ms-routing/src/routing/routing.service.ts:691-725', 'gateway/src/routing/routing.service.ts:89-93'], sig: "routingRoute.findMany({ crewId, status in [assigned, in_progress, completed], plan: { municipalityId, status: 'confirmed' } })", does: ['Incluye paradas ordenadas con su intervención y evidencias (CORE 3).', 'Orden: fecha de planificación y creación, descendente.', 'A la vuelta, el gateway firma las URLs de las evidencias (`signEvidenceResponse`).'] },
        { title: 'Iniciar la ruta', service: 'admin', ref: ['admin-dashboard/src/components/agent-routes-panel.tsx:75-88', 'admin-dashboard/src/services/routing.service.ts:235-240', 'admin-dashboard/src/app/api/routing/routes/status/route.ts:3-5'], sig: "routingService.startRoute(routeId) → PUT /api/routing/routes/status { routeId, status: 'in_progress' }", does: ['Después recarga las rutas.', 'Error: «No se pudo comenzar la ruta.» o el mensaje recibido.'] },
        { title: 'Actor desde el JWT', service: 'gateway', ref: ['gateway/src/routing/routing.controller.ts:243-263', 'ms-routing/src/routing/dto/update-route-status.dto.ts:6-18'], sig: 'updateRouteStatus({ ...payload, municipalityId, actorId: user.userId, actorIsAdmin })', does: ['El cliente no puede declararse admin: `actorIsAdmin` lo calcula el gateway.', 'El DTO acepta solo los 4 estados y un `routeId` UUID v4.'] },
        { title: 'Ruta del municipio', service: 'postgres', ref: 'ms-routing/src/routing/routing.service.ts:786-801', sig: 'routingRoute.findUnique({ where: { id: routeId, plan: { municipalityId } } })', does: ['Ruta inexistente o de otro municipio: 404 «Ruta no encontrada».'] },
        { title: 'Reglas para no admins', service: 'ms-routing', ref: 'ms-routing/src/routing/routing.service.ts:803-821', sig: 'actorId ≠ crewId → 403 · !admin ∧ ¬(in_progress ∧ assigned ∧ confirmed) → 409', does: ['Ruta ajena: «El actor no pertenece a la ruta indicada».', 'Cualquier otra transición: «Solo puede comenzar una ruta asignada de un plan confirmado».', 'Un ADMIN puede hacer cualquier transición.'] }
      ],
      code: {
        ref: 'ms-routing/src/routing/routing.service.ts',
        start: 803,
        hl: [806, 808, 812, 813, 814, 815, 818],
        text: [
          '    if (',
          '      payload.actorId &&',
          '      !payload.actorIsAdmin &&',
          '      route.crewId !== payload.actorId',
          '    ) {',
          "      throw new ForbiddenException('El actor no pertenece a la ruta indicada');",
          '    }',
          '',
          '    const now = new Date();',
          '    if (!payload.actorIsAdmin && (',
          "      payload.status !== 'in_progress' ||",
          "      route.status !== 'assigned' ||",
          "      route.plan.status !== 'confirmed'",
          '    )) {',
          '      throw new HttpException(',
          "        'Solo puede comenzar una ruta asignada de un plan confirmado',",
          '        HttpStatus.CONFLICT,',
          '      );',
          '    }'
        ].join('\n'),
        caption: 'Las reglas de negocio de quién puede transicionar viven en el service, no en las clases de estado.'
      },
      notes: {
        say: 'Del lado del agente, todo lo que lo identifica viene del token: su id, su municipio y si es admin. Con eso, ms-routing decide si la ruta es suya y si puede iniciarla.',
        points: ['Solo ve rutas de planes confirmados.', 'Solo puede pasar de `assigned` a `in_progress`.', 'El resto de las transiciones las hace el CORE 3 o un admin.'],
        q: '¿Puede un agente iniciar la ruta de otro?',
        a: 'No. El gateway pone su `userId` como `actorId`, y ms-routing compara contra el `crewId` de la ruta: si no coincide, 403 «El actor no pertenece a la ruta indicada».',
        transition: 'La transición en sí la calcula el patrón State.'
      }
    },
    {
      id: 'c2-estado-ruta',
      title: 'Ciclo de vida de la ruta: patrón State',
      lead: 'El contexto obtiene de la factory el objeto del estado actual y le pide la transición. Cada estado calcula `startedAt` y `completedAt`; el service guarda el resultado y el historial en una transacción.',
      source: 'ms-routing/src/routing/patterns/state · ms-routing/src/routing/routing.service.ts',
      steps: [
        { title: 'Contexto', service: 'ms-routing', ref: ['ms-routing/src/routing/routing.service.ts:823-828', 'ms-routing/src/routing/patterns/state/route-lifecycle.context.ts:13-26'], sig: 'transition({ currentStatus, targetStatus, startedAt, now }): RouteStatusUpdate', does: ['`stateFactory.fromStatus(current).transitionTo(target, { now, startedAt })`.'] },
        { title: 'Factory con singletons', service: 'ms-routing', ref: 'ms-routing/src/routing/patterns/state/route-state.factory.ts:11-23', sig: 'fromStatus(status): RouteLifecycleState', does: ['Cuatro instancias creadas una vez y reutilizadas.', 'Un estado desconocido se trata como `cancelled`.'] },
        { title: 'Template Method', service: 'ms-routing', ref: 'ms-routing/src/routing/patterns/state/route-lifecycle.states.ts:8-49', sig: 'abstract class BaseRouteState { transitionTo(); abstract toInProgress(); startedAtOnComplete() }', does: ['`completed` fija `completedAt = now`; `assigned` resetea fechas; `cancelled` fija `completedAt`.', 'Cada subclase define cómo se inicia y su `startedAt` al completar.'] },
        { title: 'Estados concretos', service: 'ms-routing', ref: 'ms-routing/src/routing/patterns/state/route-lifecycle.states.ts:52-107', sig: 'AssignedState · InProgressState · CompletedState · CancelledState', does: ['`assigned → in_progress`: `startedAt = now`.', '`in_progress → in_progress`: conserva `startedAt`.', 'Desde `completed` o `cancelled`, `in_progress` **reabre** con `startedAt = now`.'] },
        { title: 'Guardar con historial', service: 'postgres', ref: 'ms-routing/src/routing/routing.service.ts:830-847', sig: "$transaction: routingRoute.update(data) + recordAction('route.status_changed', previousStatus, newStatus)", does: ['No registra `actorId` en el historial.', 'Responde «Estado de ruta actualizado».'] }
      ],
      code: {
        ref: 'ms-routing/src/routing/patterns/state/route-lifecycle.states.ts',
        start: 15,
        hl: [16, 22, 23, 30],
        text: [
          "    if (target === 'in_progress') {",
          '      return this.toInProgress(context);',
          '    }',
          '',
          "    if (target === 'completed') {",
          '      return {',
          "        status: 'completed',",
          '        startedAt: this.startedAtOnComplete(context),',
          '        completedAt: context.now,',
          '      };',
          '    }',
          '',
          "    if (target === 'assigned') {",
          '      return {',
          "        status: 'assigned',",
          '        startedAt: null,',
          '        completedAt: null,',
          '      };',
          '    }'
        ].join('\n'),
        caption: 'El flujo común es fijo; cada estado concreto solo redefine `toInProgress` y el hook `startedAtOnComplete`.'
      },
      notes: {
        say: 'El patrón State concentra en un lugar cómo cambian las fechas de la ruta según de dónde viene. Las reglas de quién puede transicionar quedan en el service.',
        points: ['State + Template Method + Factory.', 'Las clases no rechazan transiciones: aceptan cualquier destino.', 'El CORE 3 usa el mismo contexto al registrar intervenciones.'],
        q: '¿Por qué State si las clases no prohíben nada?',
        a: 'Porque el cálculo de `startedAt` y `completedAt` depende del estado de origen: por ejemplo, reabrir una ruta completada reinicia `startedAt`. La validación de permisos está en el service; endurecer las clases es una mejora pendiente.',
        transition: 'Por último, qué ve el usuario cuando algo falla.'
      }
    },
    {
      id: 'c2-errores-rpc',
      title: 'Cómo viajan los errores por NATS',
      perSlide: 3,
      lead: 'ms-routing lanza `HttpException` (400, 403, 404, 409), que **no** son `RpcException`. El filtro base de Nest microservices las convierte en `{status: "error", message: "Internal server error"}` y el gateway responde **502**. Lo comprobamos ejecutando el código.',
      source: 'ms-routing/src/main.ts · ms-routing/node_modules/@nestjs/microservices · ms-routing/src/audit · gateway/src/routing/routing.service.ts · admin-dashboard/src/lib',
      steps: [
        { title: 'Excepción en ms-routing', service: 'ms-routing', ref: ['ms-routing/src/routing/routing.service.ts:1146-1151', 'ms-routing/src/routing/routing.service.ts:1645-1649'], sig: 'throw new HttpException(mensaje, HttpStatus.BAD_REQUEST | CONFLICT | …)', does: ['Igual con `NotFound` y `Forbidden`, y con los 400 del `ValidationPipe` de ms-routing.', 'El único `RpcException` del servicio está en el CORE 3 (`:1028`).'] },
        { title: 'Sin filtros propios', service: 'ms-routing', ref: 'ms-routing/src/main.ts:18-24', sig: 'app.useGlobalPipes(new ValidationPipe({ whitelist, forbidNonWhitelisted, transform }))', does: ['No hay `useGlobalFilters` ni `APP_FILTER`: actúa el filtro por defecto de Nest.'] },
        { title: 'Filtro base de Nest', service: 'ms-routing', ref: 'ms-routing/node_modules/@nestjs/microservices/exceptions/base-rpc-exception-filter.js:13-29', sig: 'BaseRpcExceptionFilter.catch(exception) → handleUnknownError → { status: "error", message: "Internal server error" }', does: ['Lo que no es `RpcException` pierde su código y su mensaje.', '`HttpException` extiende `IntrinsicException`: el filtro ni siquiera lo loguea.'] },
        { title: 'Auditoría del error', service: 'ms-audit', ref: 'ms-routing/src/audit/audit-logging.interceptor.ts:27-34', sig: "emit('audit.log', { action: `NATS.${operation}.ERROR`, level: 'ERROR', metadata: { errorCode } })", does: ['El interceptor global (`APP_INTERCEPTOR`) publica cada operación con su resultado y duración.', '`errorCode` es el nombre de la clase, por ejemplo `HttpException`.'] },
        { title: 'Gateway: log y traducción', service: 'gateway', ref: ['gateway/src/routing/routing.service.ts:212-226', 'gateway/src/routing/routing.service.ts:228-258'], sig: 'mapRpcError(error): HttpException', does: ['Loguea «Error RPC en patron …».', 'Un objeto con `statusCode` se respetaría; «no existe» o «no hay» darían 404.', 'Sin código: `BadGatewayException(message)` → **502** «Internal server error».'] },
        { title: 'BFF y cliente', service: 'admin', ref: ['admin-dashboard/src/lib/gateway-auth-proxy.ts:56-75', 'admin-dashboard/src/lib/api-client.ts:59-62'], sig: 'JSON 5xx → pasa tal cual · apiFetch → throw new Error(error?.message)', does: ['La UI muestra «Internal server error».', 'Al generar, el panel lo toma como falla transitoria y reintenta: 4 llamadas con Google, 2 sin Google.'] },
        { title: 'Lo que sí conserva su código', service: 'gateway', ref: ['gateway/src/main.ts:16-22', 'gateway/src/routing/routing.controller.ts:317-341'], sig: '401 · 403 · 400 del ValidationPipe del gateway', does: ['Los errores que nacen en el gateway llegan con su código y su mensaje.', 'Un timeout de NATS (15 s) también termina en 502.'] }
      ],
      code: {
        ref: 'gateway/src/routing/routing.service.ts',
        start: 233,
        hl: [234, 237, 238, 242, 243, 248],
        text: [
          '    if (this.isRecord(error)) {',
          '      const statusCode = this.extractStatusCode(error);',
          '      const message = this.extractMessage(error);',
          '',
          '      if (statusCode) {',
          '        return new HttpException(message, statusCode);',
          '      }',
          '',
          '      if (',
          "        message.toLowerCase().includes('no existe') ||",
          "        message.toLowerCase().includes('no hay')",
          '      ) {',
          '        return new HttpException(message, HttpStatus.NOT_FOUND);',
          '      }',
          '',
          '      return new BadGatewayException(message);'
        ].join('\n'),
        caption: 'El gateway sabe mapear códigos, pero recibe `{status: "error", message: "Internal server error"}`: termina en la línea 248.'
      },
      notes: {
        say: 'Este es un hallazgo del relevamiento, y lo comprobamos ejecutando el código: los errores de negocio de ms-routing llegan al panel como 502 «Internal server error», porque viajan como HttpException y no como RpcException.',
        points: ['Los tests unitarios verifican el código a nivel de service, no extremo a extremo.', 'La corrección es lanzar `RpcException({ statusCode, message })` o agregar un filtro global en ms-routing.', 'El gateway ya está preparado para mapear `statusCode`.'],
        q: '¿Qué ve el usuario si no hay reglas configuradas?',
        a: 'Hoy, «Internal server error» con un 502, aunque ms-routing lanzó un 400 con un mensaje claro. El gateway mapearía bien el código si ms-routing lo enviara dentro de una `RpcException`.',
        transition: 'Paso a las tablas de referencia.'
      }
    }
  ],

  tables: [
    {
      id: 'endpoints',
      title: 'Endpoints del gateway (`/api/routing`)',
      subtitle: 'Todos pasan por `JwtAuthGuard` → `RolesGuard` → `PermissionsGuard`. El municipio siempre sale del JWT.',
      columns: ['Método · ruta', 'Acceso', 'Subject NATS'],
      mono: [0, 2],
      perSlide: 8,
      source: 'gateway/src/routing/routing.controller.ts',
      rows: [
        ['POST /simulate', 'ADMIN + `MANAGE_RECLAMOS` · `applyTerritorialScope` (`:41-60`)', 'routing.simulate'],
        ['POST /generate', 'ADMIN + `MANAGE_RECLAMOS` · `applyTerritorialScope` (`:62-80`)', 'routing.generate'],
        ['PUT /rules', 'ADMIN + `MANAGE_RECLAMOS` (`:82-93`)', 'routing.rules.upsert'],
        ['GET /rules', 'ADMIN + `VIEW_RECLAMOS` (`:95-105`)', 'routing.rules.get'],
        ['GET /area-plans', 'ADMIN + `VIEW_RECLAMOS` (`:107-120`)', 'routing.area-plans.list'],
        ['POST /area-plans', 'ADMIN + `MANAGE_RECLAMOS` (`:152-162`)', 'routing.area-plans.save'],
        ['DELETE /area-plans/:id', 'ADMIN + `MANAGE_RECLAMOS` · UUID v4 (`:164-177`)', 'routing.area-plans.delete'],
        ['GET /plans', 'ADMIN + `VIEW_RECLAMOS` (`:122-135`)', 'routing.plans.list'],
        ['GET /plans/:id', 'ADMIN + `VIEW_RECLAMOS` · UUID v4 (`:179-189`)', 'routing.plan.get'],
        ['POST /plans/:id/confirm', 'ADMIN + `MANAGE_RECLAMOS` · UUID v4 (`:191-201`)', 'routing.plan.confirm'],
        ['DELETE /plans/:id', 'ADMIN + `MANAGE_RECLAMOS` · UUID v4 (`:203-213`)', 'routing.plan.delete'],
        ['GET /metrics', 'ADMIN + `VIEW_RECLAMOS` · usa el `municipalityId` del query si el JWT no trae (`:137-150`)', 'routing.metrics.summary'],
        ['GET /assigned-routes', 'ADMIN, AGENT, OFFICIAL · `userId` del JWT (`:215-221`)', 'routing.assigned-routes.list'],
        ['POST /assigned-route', 'ADMIN, AGENT, OFFICIAL · un no admin solo consulta la suya (`:223-241`)', 'routing.assigned-route.get'],
        ['PUT /routes/status', 'ADMIN, AGENT, OFFICIAL · `actorId` y `actorIsAdmin` del JWT (`:243-263`)', 'routing.route.status.update']
      ],
      note: 'No existe un rol «operador»: el usuario operativo del panel es un usuario con rol `AGENT`. El panel no tiene proxy para `POST /assigned-route`.',
      notes: { say: 'Generar, confirmar y configurar es exclusivo del administrador. El agente tiene tres endpoints, y en todos el gateway le impone su identidad.', points: ['Los `:id` se validan como UUID v4 en el borde.', '`/metrics` es la única excepción al municipio del JWT.'] }
    },
    {
      id: 'subjects',
      title: 'Subjects NATS del CORE 2',
      subtitle: 'Todos son request/reply (`send`) salvo la auditoría, que es un evento (`emit`).',
      columns: ['Subject', 'Productor', 'Consumidor'],
      mono: [0, 1, 2],
      perSlide: 9,
      source: 'gateway/src/routing/routing.service.ts · ms-routing/src/routing/routing.controller.ts · ms-routing/src/routing/routing.service.ts',
      rows: [
        ['routing.simulate · routing.generate', 'gateway routing.service.ts:36 / 40', 'ms-routing controller:20 / 25'],
        ['routing.rules.upsert · routing.rules.get', 'gateway :44 / 48', 'ms-routing :30 / 35'],
        ['routing.area-plans.list · save · delete', 'gateway :60 / 64 / 68', 'ms-routing :65 / 75 / 80'],
        ['routing.area-plans.get', '— (el gateway no lo usa)', 'ms-routing :70'],
        ['routing.plans.list · routing.plan.get', 'gateway :52 / 72', 'ms-routing :45 / 40'],
        ['routing.plan.confirm · routing.plan.delete', 'gateway :76 / 80', 'ms-routing :55 / 60'],
        ['routing.metrics.summary', 'gateway :56', 'ms-routing :50'],
        ['routing.assigned-route.get · assigned-routes.list', 'gateway :85 / 91', 'ms-routing :85 / 90'],
        ['routing.route.status.update', 'gateway :96', 'ms-routing :95'],
        ['reclamos.find-all', 'ms-routing routing.service.ts:1337 (timeout 12 s)', 'ms-reclamos controller:37'],
        ['audit.log (emit)', 'interceptores del gateway (HTTP) y de ms-routing (NATS)', 'ms-audit audit.controller.ts:13'],
        ['reclamos.update', 'ms-routing :1823 · solo CORE 3', 'ms-reclamos controller:102']
      ],
      note: 'El gateway espera cada respuesta 15 s (`timeout(15000)`, `routing.service.ts:218`). Confirmar **no** publica nada hacia ms-reclamos.',
      notes: { say: 'El CORE 2 es casi todo request/reply: el administrador espera el resultado del plan. Lo único asíncrono es la auditoría.', points: ['ms-routing es cliente de ms-reclamos para leer candidatos.', 'Los timeouts encadenados: 12 s por página dentro de 15 s del gateway.'] }
    },
    {
      id: 'modelo',
      title: 'Modelo de datos de ms-routing',
      subtitle: 'PostgreSQL con Prisma. Los estados son strings; los tipos están en `routing.types.ts`.',
      columns: ['Modelo', 'Campos clave', 'Escrito por'],
      mono: [0],
      perSlide: 6,
      source: 'ms-routing/prisma/schema.prisma · ms-routing/src/routing/routing.types.ts',
      rows: [
        ['RoutingCategoryRule', '`categoria`, `cupoDiario`, `pesoPrioridad @default(1)` · `@@unique([municipalityId, categoria])`', '`upsertRules` (reemplazo total)'],
        ['RoutingCrewRule', '`crewId`, `maxReclamosDiarios`, `allowedCategorias[]`, `allowedZoneIds[]`, `startLat/Lng?`', '`upsertRules`'],
        ['RoutingZoneRule', 'PK `key`, `id` funcional, rectángulo `minLat…maxLng` · `@@unique([municipalityId, id])`', '`upsertRules`'],
        ['RoutingAreaPlan', '`userId`, `categorias[]`, `originLat/Lng`, `dailyByUser`, `dailyByCategory`', '`saveAreaPlan`; el algoritmo **no** lo lee'],
        ['RoutingPlan', '`planningDate`, `status` (`proposed` → `confirmed`), `summary Json`', 'generar · confirmar'],
        ['RoutingRoute', '`crewId`, `status @default("assigned")`, `assignedAt`, `startedAt?`, `completedAt?`, totales · Cascade', 'generar · confirmar · State'],
        ['RoutingStop', '`sequence`, `status @default("pendiente")`, `reclamoId`, copia del reclamo, distancia y duración · Cascade', 'generar · CORE 3'],
        ['RoutingUnassigned', '`reclamoId`, `reason` · Cascade', 'generar'],
        ['RoutingClaimAllocation', '`claimId @unique`, `state` (available · reserved · assigned), datos de reserva y asignación · **sin municipio ni FK**', 'generar · confirmar · borrar'],
        ['RoutingGenerationRequest', '`idempotencyKey`, `status` (processing · completed · failed), `response Json?` · `@@unique([municipalityId, idempotencyKey])`', '`generate` con clave'],
        ['RoutingActionHistory', '`action`, ids opcionales, `actorId?`, estados anterior y nuevo, `metadata` · **sin FK**', '`recordAction`']
      ],
      note: '`RoutingIntervention` y `RoutingInterventionEvidence` (`stopId @unique`) pertenecen al CORE 3. La bitácora no tiene FK para sobrevivir al borrado del plan.',
      notes: { say: 'Un plan tiene rutas, una ruta tiene paradas, y todo se borra en cascada. La asignación y la bitácora viven aparte, sin claves foráneas.', points: ['`RoutingClaimAllocation` es la tabla que impide la doble asignación.', 'Las paradas copian los datos del reclamo.'] }
    },
    {
      id: 'formulas',
      title: 'Fórmulas, constantes y motivos',
      subtitle: 'Todos los números que gobiernan el algoritmo, con su línea.',
      columns: ['Concepto', 'Valor exacto', 'Dónde'],
      mono: [2],
      perSlide: 9,
      source: 'ms-routing/src/routing/routing.service.ts · ms-routing/src/routing/dto/simulate-routing.dto.ts',
      rows: [
        ['Peso de prioridad', 'alta 3 · media 2 · baja u otro 1', 'routing.service.ts:1888-1892'],
        ['Puntaje', '`peso(prioridad) × (pesoPrioridad(categoría) ?? 1)`', 'routing.service.ts:1899-1901'],
        ['Orden de candidatos', 'puntaje descendente; empate por `id` (`localeCompare`)', 'routing.service.ts:1188-1196'],
        ['Capacidad por agente', '`MAX_CLAIMS_PER_ROUTE = 20` (tope de `maxReclamosDiarios`)', 'routing.service.ts:117'],
        ['Cupo por categoría', '`cupoDiario`; sin regla vale 0', 'routing.service.ts:1204-1216'],
        ['Candidatos leídos', '`maxFetch` de 50 a 5000 (200 por defecto), 100 por página, `creadoEn` descendente', 'routing.service.ts:1137, :1333-1344'],
        ['Distancia local', 'haversine con R = 6371 km', 'routing.service.ts:1939-1956'],
        ['Duración local', '`max(1, round(d / 30 × 60))` min (30 km/h)', 'routing.service.ts:1497-1498'],
        ['Reserva', '`RESERVATION_TTL_MS = 60 × 60 × 1000` (60 min)', 'routing.service.ts:239'],
        ['Timeouts', '12 s por página de `reclamos.find-all` · 15 s en el gateway', 'routing.service.ts:1343 · gateway :218'],
        ['Motivos de no asignación', '`category_quota_reached` · `no_eligible_crew` (sin coordenadas o bloqueados: sin motivo)', 'routing.service.ts:1213, :1237']
      ],
      notes: { say: 'Si el jurado pregunta por un número, está en esta tabla con su línea.', points: ['Con más candidatos que `maxFetch`, quedan afuera los más viejos.', 'Solo hay dos motivos de no asignación.'] }
    },
    {
      id: 'config',
      title: 'Variables de entorno relevantes',
      subtitle: 'Nombres y uso; los valores se muestran como [REDACTED].',
      columns: ['Servicio', 'Variable', 'Uso'],
      mono: [1],
      perSlide: 10,
      source: 'ms-routing/src · gateway/src · admin-dashboard/src',
      rows: [
        ['ms-routing', 'GOOGLE_MAPS_API_KEY', '[REDACTED] · Directions API; vacía → fallback local. Se lee al construir el provider (`google-maps-optimization.strategy.ts:11`)'],
        ['ms-routing', 'DATABASE_URL', '[REDACTED] · PostgreSQL con `PrismaPg` (`prisma.service.ts:11-17`)'],
        ['ms-routing', 'NATS_SERVERS', 'servidor y cliente NATS; por defecto `nats://localhost:4222` (`main.ts:8-9`)'],
        ['ms-routing', 'NODE_ENV', 'solo para el log de arranque (`main.ts:32`)'],
        ['gateway', 'JWT_ACCESS_SECRET', '[REDACTED] · sin ella, el gateway no arranca (`jwt.strategy.ts:11-12`)'],
        ['gateway', 'NATS_SERVERS · REDIS_URL · PORT', 'transporte, Redis y puerto HTTP (3000 por defecto)'],
        ['admin-dashboard', 'SMARTSERVICE_GATEWAY_URL', 'destino del BFF; por defecto `http://localhost:3000` (`gateway-auth-proxy.ts:1`)'],
        ['admin-dashboard', 'NEXT_PUBLIC_GOOGLE_MAPS_API_KEY', '[REDACTED] · geocodifica el origen del plan **en el navegador**: conviene restringirla por dominio (`routing-plans-panel.tsx:298-307`)'],
        ['ms-reclamos', 'DATABASE_URL · NATS_SERVERS', '[REDACTED] · base de reclamos y transporte']
      ],
      notes: { say: 'La única dependencia externa del CORE 2 es Google, y tiene dos claves: una en el servidor para optimizar y otra pública para geocodificar el origen.', points: ['La clave del servidor nunca llega al navegador.', 'La pública queda expuesta por diseño de Next (`NEXT_PUBLIC_`).'] }
    }
  ],

  stateMachines: [
    {
      id: 'ruta',
      title: 'Ciclo de vida de la ruta',
      subtitle: 'Las flechas punteadas solo las puede hacer un ADMIN: las clases de estado no rechazan ninguna transición.',
      width: 1000,
      height: 520,
      source: 'ms-routing/src/routing/patterns/state/route-lifecycle.states.ts:8-107 · ms-routing/src/routing/routing.service.ts:803-847',
      nodes: [
        { id: 'assigned', label: 'assigned', sub: 'fechas en null', x: 150, y: 150, w: 210, tone: 'start' },
        { id: 'progress', label: 'in_progress', sub: 'startedAt = now', x: 500, y: 150, w: 220 },
        { id: 'completed', label: 'completed', sub: 'completedAt = now', x: 850, y: 150, w: 220, tone: 'end' },
        { id: 'cancelled', label: 'cancelled', sub: 'completedAt = now', x: 500, y: 420, w: 220, tone: 'bad' }
      ],
      edges: [
        { from: 'assigned', to: 'progress', label: 'agente inicia\no 1ª intervención', ly: -70 },
        { from: 'progress', to: 'completed', label: 'sin paradas\npendientes (CORE 3)', ly: -70 },
        { from: 'progress', to: 'assigned', label: 'admin: reset', dashed: true, curve: -80, ly: 22 },
        { from: 'completed', to: 'progress', label: 'admin: reabre', dashed: true, curve: -80, ly: 22 },
        { from: 'progress', to: 'cancelled', label: 'admin: cancela', dashed: true, lx: 74 }
      ],
      list: [
        { title: 'Agente', text: 'Solo `assigned → in_progress`, de su ruta y de un plan confirmado.', ref: 'ms-routing/src/routing/routing.service.ts:803-821' },
        { title: 'CORE 3', text: 'La primera intervención inicia la ruta y la última parada pendiente la completa.', ref: ['ms-routing/src/routing/routing.service.ts:954-966', 'ms-routing/src/routing/routing.service.ts:975-989'] },
        { title: 'ADMIN', text: 'Cualquier origen y destino; reabrir reinicia `startedAt`.', ref: 'ms-routing/src/routing/patterns/state/route-lifecycle.states.ts:81-107' },
        { title: 'Historial', text: '`route.status_changed` con estado anterior y nuevo, sin actor.', ref: 'ms-routing/src/routing/routing.service.ts:830-842' }
      ],
      notes: { say: 'La ruta nace `assigned` al generar el plan. El agente la pasa a `in_progress` y el CORE 3 la completa. Todo lo demás es una corrección administrativa.', points: ['El plan tiene su propio estado: `proposed` → `confirmed`; `cancelled` no se usa.', 'Un estado desconocido se interpreta como `cancelled`.'] }
    },
    {
      id: 'asignacion',
      title: 'Estado de un reclamo frente al ruteo',
      subtitle: '`RoutingClaimAllocation`: una fila por reclamo, derivada del código del service.',
      width: 1000,
      height: 520,
      source: 'ms-routing/src/routing/routing.service.ts:535-616 · :1115-1129 · :1652-1674',
      nodes: [
        { id: 'available', label: 'available', sub: 'libre o sin fila', x: 150, y: 150, w: 210, tone: 'start' },
        { id: 'reserved', label: 'reserved', sub: 'expiresAt = +60 min', x: 500, y: 150, w: 230 },
        { id: 'assigned', label: 'assigned', sub: 'assignedPlanId', x: 850, y: 150, w: 210, tone: 'end' },
        { id: 'orphan', label: 'Huérfana', sub: 'plan borrado', x: 850, y: 420, w: 210, tone: 'bad' }
      ],
      edges: [
        { from: 'available', to: 'reserved', label: 'generate', ly: -14 },
        { from: 'reserved', to: 'assigned', label: 'confirmPlan', ly: -14 },
        { from: 'reserved', to: 'available', label: 'vence · deletePlan · otro confirma', dashed: true, curve: -80, ly: 20, lx: 70 },
        { from: 'available', to: 'assigned', label: 'confirmPlan (upsert sin chequeo)', dashed: true, curve: 280, ly: 32 },
        { from: 'assigned', to: 'orphan', label: 'deletePlan', dashed: true, lx: 58 }
      ],
      list: [
        { title: 'Única', text: '`claimId @unique`: una fila por reclamo en todo el sistema.', ref: 'ms-routing/prisma/schema.prisma:109-126' },
        { title: 'Vencimiento perezoso', text: 'Solo se libera al iniciar otra generación: no hay job.', ref: 'ms-routing/src/routing/routing.service.ts:1115-1129' },
        { title: 'Sin salida de assigned', text: 'Ningún camino lo libera; `releasedAt` nunca se escribe.', ref: 'ms-routing/src/routing/routing.service.ts:584-616' },
        { title: 'Confirmar sobrescribe', text: 'El upsert no mira el estado ni el plan dueño.', ref: 'ms-routing/src/routing/routing.service.ts:535-554' }
      ],
      notes: { say: 'Esta tabla es el candado del CORE 2: un reclamo reservado o asignado no puede entrar en otro plan. Las líneas punteadas son los caminos que conviene endurecer.', points: ['Borrar un plan confirmado deja reclamos bloqueados para siempre.', 'La reserva vencida solo se libera cuando alguien vuelve a generar.'] }
    }
  ],

  patternsLead: 'Patrones con clase concreta en la generación, la optimización y el ciclo de vida de la ruta.',
  patterns: [
    { name: 'Strategy', kind: 'Comportamiento', classes: 'RouteOptimizationStrategy · LocalOptimizationStrategy · GoogleMapsOptimizationStrategy · RoutingPlannerContext', ref: 'ms-routing/src/routing/patterns/strategy/routing-planner.context.ts:10-44', why: 'Cambia el algoritmo de optimización sin tocar el motor; sumar OSRM u OR-Tools es implementar la interfaz.' },
    { name: 'Decorator (fallback)', kind: 'Estructural', classes: 'FallbackOptimizationStrategy(primary, fallback)', ref: 'ms-routing/src/routing/patterns/strategy/fallback-optimization.strategy.ts:9-41', why: 'Envuelve a Google con un plan B detrás de la misma interfaz, sin `if` en el service.' },
    { name: 'State', kind: 'Comportamiento', classes: 'RouteLifecycleState · AssignedState · InProgressState · CompletedState · CancelledState · RouteLifecycleContext', ref: 'ms-routing/src/routing/patterns/state/route-lifecycle.states.ts:8-107', why: 'Cada estado decide cómo calcular `startedAt` y `completedAt` al salir de él.' },
    { name: 'Template Method', kind: 'Comportamiento', classes: 'BaseRouteState.transitionTo · toInProgress (abstracto) · startedAtOnComplete (hook)', ref: 'ms-routing/src/routing/patterns/state/route-lifecycle.states.ts:11-49', why: 'Fija el flujo común y deja a cada subclase solo lo que cambia.' },
    { name: 'Factory + Flyweight', kind: 'Creacional', classes: 'RouteStateFactory.fromStatus', ref: 'ms-routing/src/routing/patterns/state/route-state.factory.ts:11-24', why: 'Mapea el string persistido a un objeto estado reutilizado, sin crear instancias.' },
    { name: 'Unit of Work', kind: 'Persistencia', classes: 'prisma.$transaction (generar, confirmar, cambiar estado, reglas)', ref: 'ms-routing/src/routing/routing.service.ts:1583-1695', why: 'Plan, reserva e historial se confirman juntos; un 409 revierte todo.' },
    { name: 'Idempotency Key', kind: 'Integración', classes: 'RoutingGenerationRequest + @@unique([municipalityId, idempotencyKey])', ref: 'ms-routing/src/routing/routing.service.ts:245-312', why: 'Un reintento con la misma clave recibe la misma respuesta. Hoy el panel no la envía.' },
    { name: 'Lease (reserva con vencimiento)', kind: 'Concurrencia', classes: 'RoutingClaimAllocation reserved + expiresAt + chequeo de conflictos', ref: 'ms-routing/src/routing/routing.service.ts:1628-1674', why: 'Evita que dos planes tomen el mismo reclamo y libera las reservas abandonadas.' },
    { name: 'Snapshot de reglas', kind: 'Comportamiento', classes: 'toRulesSnapshot(overrideRules)', ref: 'ms-routing/src/routing/routing.service.ts:1449-1465', why: 'El plan por área corre con reglas ad hoc sin pisar las globales.' },
    { name: 'API Gateway + BFF', kind: 'Integración', classes: 'RoutingController (gateway) · proxyGatewayAuth (Next)', ref: 'admin-dashboard/src/lib/gateway-auth-proxy.ts:17-76', why: 'Un único punto de entrada; la cookie httpOnly nunca la toca JavaScript.' },
    { name: 'Guards / RBAC', kind: 'Seguridad', classes: 'JwtAuthGuard · RolesGuard · PermissionsGuard · @Roles · @Permissions', ref: 'gateway/src/app.module.ts:46-57', why: 'Autorización declarativa por endpoint, más la identidad impuesta desde el JWT.' },
    { name: 'Dependency Injection', kind: 'Estructural', classes: 'Providers de RoutingModule · @Inject(NATS_CLIENT)', ref: 'ms-routing/src/routing/routing.module.ts:15-22', why: 'Desacopla las estrategias y permite testear con mocks.' },
    { name: 'Interceptor de auditoría', kind: 'Transversal', classes: 'AuditLoggingInterceptor (APP_INTERCEPTOR)', ref: 'ms-routing/src/audit/audit-logging.interceptor.ts:27-34', why: 'Cada subject queda auditado con resultado y duración, sin tocar el negocio.' }
  ],

  errorsLead: 'Qué pasa cuando algo falla. Recordá que los errores de negocio de ms-routing hoy llegan al panel como **502 «Internal server error»**.',
  errors: [
    { when: 'Sin sesión o token vencido', then: '**401**; el cliente intenta refrescar y, si no puede, va a `/login` («La sesion expiro»).', ref: ['gateway/src/auth/jwt.strategy.ts:15-25', 'admin-dashboard/src/lib/api-client.ts:37-56'] },
    { when: 'Rol incorrecto (un AGENT en `/generate`)', then: '**403** «Forbidden resource».', ref: 'gateway/src/common/guards/roles.guard.ts:26' },
    { when: 'Falta `MANAGE_RECLAMOS` o `VIEW_RECLAMOS`', then: '**403** «No tenés permisos suficientes».', ref: 'gateway/src/common/guards/permissions.guard.ts:29-31' },
    { when: 'JWT sin municipio válido', then: '**403** «El usuario debe tener un municipio configurado para operar rutas».', ref: 'gateway/src/routing/routing.controller.ts:317-323' },
    { when: 'Campo no permitido o `:id` que no es UUID v4', then: '**400** de la ValidationPipe o de `ParseUUIDPipe` en el gateway, con su mensaje.', ref: ['gateway/src/main.ts:16-22', 'gateway/src/routing/routing.controller.ts:191-201'] },
    { when: 'Sin reglas configuradas', then: 'ms-routing lanza 400 «No hay reglas de ruteo configuradas (categoryRules/crews)» → **502** «Internal server error».', ref: 'ms-routing/src/routing/routing.service.ts:1146-1151' },
    { when: 'Agente sin `userId` ni `crewId` en las reglas', then: '400 «Cada regla de asignacion debe incluir userId o crewId» → **502**.', ref: 'ms-routing/src/routing/routing.service.ts:138-143' },
    { when: 'Sin candidatos', then: 'No es error: `ok` con `routes: []`. Generar **crea un plan vacío** `proposed`.', ref: 'ms-routing/src/routing/routing.service.ts:1247-1321' },
    { when: 'Cupo de categoría agotado', then: 'El reclamo va a `unassigned` con `category_quota_reached`.', ref: 'ms-routing/src/routing/routing.service.ts:1208-1216' },
    { when: 'Ninguna cuadrilla puede tomarlo', then: '`unassigned` con `no_eligible_crew` (categoría, capacidad o zona).', ref: 'ms-routing/src/routing/routing.service.ts:1232-1240' },
    { when: 'Reclamo sin coordenadas o de otro municipio', then: 'Se descarta en silencio, sin motivo.', ref: ['ms-routing/src/routing/routing.service.ts:1161-1166', 'ms-routing/src/routing/routing.service.ts:1411-1447'] },
    { when: 'Falta `GOOGLE_MAPS_API_KEY`', then: 'Fallback local: orden por puntaje, `failedRoutes = n` y un warning en el log.', ref: ['ms-routing/src/routing/patterns/strategy/google-maps-optimization.strategy.ts:17-19', 'ms-routing/src/routing/patterns/strategy/fallback-optimization.strategy.ts:28-38'] },
    { when: 'Google responde con error en una ruta', then: 'Esa ruta queda con el orden local (`failed++`); el resto se optimiza y la respuesta sigue `ok`.', ref: 'ms-routing/src/routing/patterns/strategy/google-maps-optimization.strategy.ts:25-38' },
    { when: 'Generar falla (UI)', then: 'Dos intentos con Google y dos sin Google, con 400 ms entre intentos; al final muestra el último mensaje.', ref: 'admin-dashboard/src/components/routing-routes-panel.tsx:1041-1073' },
    { when: 'Otro plan reservó los mismos reclamos', then: '409 «N reclamo(s) ya fueron asignados o reservados por otro plan…» + **rollback** → **502**.', ref: 'ms-routing/src/routing/routing.service.ts:1645-1650' },
    { when: 'Misma `idempotencyKey` en curso o ya completada', then: '409 «Esta generacion ya esta en proceso…» (→ 502), o la respuesta guardada.', ref: 'ms-routing/src/routing/routing.service.ts:254-264' },
    { when: 'ms-routing tarda más de 15 s', then: '**502** «Timeout has occurred»; el plan puede quedar guardado igual.', ref: 'gateway/src/routing/routing.service.ts:212-226' },
    { when: 'ms-reclamos tarda más de 12 s', then: '`TimeoutError` en ms-routing → **502**.', ref: 'ms-routing/src/routing/routing.service.ts:1343' },
    { when: 'Plan inexistente o de otro municipio', then: '404 «Plan de ruteo no encontrado» → **502**.', ref: 'ms-routing/src/routing/routing.service.ts:502-507' },
    { when: 'Plan ya confirmado', then: '`ok` «Plan ya estaba confirmado»; en el listado el botón se deshabilita.', ref: ['ms-routing/src/routing/routing.service.ts:508-510', 'admin-dashboard/src/components/routing-generated-panel.tsx:635-639'] },
    { when: 'Confirmar con la reserva vencida o tomada', then: '**No se rechaza**: el upsert pasa a `assigned` y puede pisar a otro plan.', ref: 'ms-routing/src/routing/routing.service.ts:535-554' },
    { when: 'Confirmar un plan vacío', then: 'Queda `confirmed`, sin historial `plan.confirmed`.', ref: 'ms-routing/src/routing/routing.service.ts:526-532' },
    { when: 'Borrar un plan confirmado', then: 'Las asignaciones `assigned` quedan huérfanas y esos reclamos ya no pueden rutearse.', ref: 'ms-routing/src/routing/routing.service.ts:584-616' },
    { when: 'Agente sin ruta', then: 'La lista devuelve `data: []`; la consulta individual, 404 «No se encontro una ruta asignada…».', ref: 'ms-routing/src/routing/routing.service.ts:773-778' },
    { when: 'Agente opera una ruta ajena', then: '403 «El actor no pertenece a la ruta indicada» → **502**.', ref: 'ms-routing/src/routing/routing.service.ts:803-809' },
    { when: 'Agente pide otra transición o el plan no está confirmado', then: '409 «Solo puede comenzar una ruta asignada de un plan confirmado» → **502**.', ref: 'ms-routing/src/routing/routing.service.ts:812-821' },
    { when: 'Gateway caído (visto desde Next)', then: '**502** «No se pudo conectar con el servicio…», `GatewayUnavailable`.', ref: 'admin-dashboard/src/lib/gateway-auth-proxy.ts:47-54' }
  ],

  qaPerSlide: 4,
  qa: [
    { q: '¿Cómo evitan que un reclamo quede en dos rutas?', a: 'Tres capas: se excluyen los reservados y asignados al elegir candidatos, se vuelve a chequear dentro de la transacción (409 y rollback) y `claimId` es único. Límite: no hay `FOR UPDATE` y confirmar no revalida.', ref: 'ms-routing/src/routing/routing.service.ts:1628-1674' },
    { q: '¿Cuál es la fórmula de prioridad?', a: '`peso(prioridad) × pesoPrioridad(categoría)`, con alta 3, media 2 y baja 1; el peso de categoría vale 1 por defecto. Orden descendente y desempate por id.', ref: 'ms-routing/src/routing/routing.service.ts:1888-1902' },
    { q: '¿Cómo respetan los cupos?', a: 'Cupo por categoría (`category_quota_reached`), capacidad por agente con tope 20 y categorías o zonas habilitadas (`no_eligible_crew`). Se aplican por corrida.', ref: 'ms-routing/src/routing/routing.service.ts:1204-1244' },
    { q: '¿Qué algoritmo de optimización usan?', a: 'Con Google, la Directions API con `optimize:true`, ida y vuelta al origen. Sin Google, el orden por puntaje con distancias haversine: la estrategia local es un no-op.', ref: 'ms-routing/src/routing/patterns/strategy/google-maps-optimization.strategy.ts:56-71' },
    { q: '¿Qué pasa si Google falla?', a: 'Sin clave, el fallback aplica la estrategia local y marca todas las rutas como fallidas. Si falla una ruta, solo esa queda sin optimizar. Además, el panel reintenta sin Google.', ref: 'ms-routing/src/routing/patterns/strategy/fallback-optimization.strategy.ts:21-38' },
    { q: '¿Por qué Strategy y no un `if`?', a: 'Separa el qué del cómo, permite sumar proveedores y testear cada estrategia por separado. El fallback es composición: un decorador sobre la misma interfaz.', ref: 'ms-routing/src/routing/patterns/strategy/routing-planner.context.ts:14-22' },
    { q: '¿Cómo garantizan el aislamiento municipal?', a: 'El gateway toma el municipio del JWT, ms-routing lo exige (`requireMunicipality`) y filtra cada consulta Prisma. ms-reclamos filtra en la base y ms-routing vuelve a filtrar en memoria.', ref: 'gateway/src/routing/routing.controller.ts:317-341' },
    { q: '¿Quién genera y quién ve las rutas?', a: 'Generar, confirmar y configurar: ADMIN con `MANAGE_RECLAMOS`. AGENT y OFFICIAL solo ven sus rutas de planes confirmados y pueden iniciarlas.', ref: 'ms-routing/src/routing/routing.service.ts:691-725' },
    { q: '¿Qué es la idempotencia de la generación?', a: 'Con `idempotencyKey`, una segunda llamada recibe la respuesta guardada o un 409 si sigue en proceso. La unicidad es por municipio y clave. Hoy la UI no envía la clave.', ref: 'ms-routing/src/routing/routing.service.ts:245-312' },
    { q: '¿Cómo modelan el ciclo de vida de la ruta?', a: 'Con State: cuatro clases, una factory y un contexto, que calculan `startedAt` y `completedAt`. Quién puede transicionar lo decide el service.', ref: 'ms-routing/src/routing/patterns/state/route-lifecycle.context.ts:13-26' },
    { q: '¿Qué queda registrado?', a: '`RoutingActionHistory` (`plan.generated`, `plan.confirmed`, `route.status_changed`) y el evento `audit.log` de cada request HTTP y cada subject NATS, que consume ms-audit.', ref: 'ms-routing/src/routing/routing.service.ts:87-92' },
    { q: '¿Y si la generación se cae a mitad de camino?', a: 'Todo va en una transacción: no queda nada a medias. Las reservas vencen a los 60 min y la solicitud idempotente queda `failed`.', ref: 'ms-routing/src/routing/routing.service.ts:298-311' }
  ],

  extra: [
    {
      eyebrow: 'Hallazgos',
      title: 'Límites conocidos de la asignación (trabajo futuro)',
      paragraphs: [
        '**Errores de negocio como 502.** ms-routing lanza `HttpException`, que no es `RpcException`: el filtro base de Nest responde «Internal server error» y el gateway, 502. Se corrige con `RpcException({ statusCode, message })` o un filtro global.',
        '**Confirmar no revalida.** El upsert pasa a `assigned` aunque la reserva haya vencido o sea de otro plan.',
        '**Borrar un plan confirmado** deja asignaciones huérfanas: ningún camino libera un reclamo `assigned` y `releasedAt` nunca se escribe.',
        '**Sin bloqueo de filas.** El chequeo de conflictos no usa `FOR UPDATE`; la unicidad de `claimId` es la última barrera.',
        '**La UI no envía `idempotencyKey`**: un doble clic genera dos planes (el segundo, sin los reclamos ya reservados).',
        '**Plan vacío.** Generar sin candidatos crea un plan `proposed` con 0 reclamos.',
        '**`maxFetch` y antigüedad.** Se leen los reclamos más nuevos primero: si hay más que `maxFetch`, quedan afuera los más viejos.',
        '**Primer tramo sin contar.** Localmente no se suma la distancia del origen a la primera parada; con Google sí.',
        '**Transiciones laxas.** Las clases de estado aceptan cualquier destino; la rama local del contexto de planificación no se alcanza desde el service.',
        '**Otros detalles.** `reservationToken` no es un UUID; un `simulate` con `persistPlan: true` persistiría; el estado de plan `cancelled` no se usa.'
      ]
    },
    {
      eyebrow: 'Documentación vs. código',
      title: 'Diferencias relevantes',
      paragraphs: [
        'El instructivo dice que la **confirmación** reserva los reclamos: reserva la **generación** (60 min) y confirmar convierte la reserva en `assigned`.',
        '«Se optimiza localmente»: la estrategia local es un no-op; el orden sin Google es por puntaje.',
        'La auditoría de seguimiento dice que AGENT y OFFICIAL simulan y generan: hoy es **solo ADMIN**.',
        'El instructivo cita `POST /api/routing/assigned-route`: el panel usa `GET /api/routing/assigned-routes`.',
        '«No sobrescribir conflictos» al confirmar: el upsert **sobrescribe**. También se documenta que un id ajeno da 404: en el service es 404, pero llega como 502.',
        'Los diagramas hablan de `Assignee`, `JornadaOperativa` o `RutaTrabajo`: en el código son un `crewId` string y `RoutingPlan`, `RoutingRoute` y `RoutingStop`.',
        'Las etapas validado, despachado y cerrado del panel parecen estados del plan: son **solo de UI** y no se guardan.',
        'Se asume que asignar cambia el reclamo: confirmar no llama a ms-reclamos y el reclamo sigue `pendiente` hasta el CORE 3.',
        '«Trazabilidad completa»: `actorId` no se registra en `plan.generated`, `plan.confirmed` ni `route.status_changed`, y el upsert de reglas y el borrado de planes no dejan historial.',
        'La auditoría dice que `audit.log` no tiene consumidor: ms-audit lo consume con `@EventPattern(\'audit.log\')`.'
      ]
    }
  ]
});
