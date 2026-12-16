/* SmartService · Defensa técnica — CORE 3: registrar intervenciones y cerrar reclamos
   (panel del agente, registro con concurrencia optimista, avance de la ruta, sincronización
   con ms-reclamos, evidencia en S3, historial, revisión, nueva visita, cierre y reapertura).
   Fuente: trace-core3 + lectura directa del código (líneas verificadas). */
window.SS_TRACE.cores.push({
  id: 'core3',
  number: 3,
  code: 'CORE 3',
  title: 'Registrar intervenciones y cerrar reclamos',
  shortTitle: 'Intervenciones',
  tagline: 'El agente cierra cada parada en orden; ms-routing la registra sin pisadas y sincroniza el reclamo. La evidencia va a S3; el cierre exige revisión aprobada.',
  objective: 'Recorrer con archivo y línea todo el circuito del CORE 3: el panel del agente, la entrada al gateway, las precondiciones y la transacción con concurrencia optimista en ms-routing, el avance automático de la ruta, la sincronización con ms-reclamos y su falla parcial, la evidencia en S3 (validación, compensación y URL firmada), el historial, la revisión, la nueva visita, el cierre, el atajo del PATCH, la reapertura y cómo viajan los errores.',
  facts: [
    { label: 'Un trabajo por vez', text: 'Solo la **próxima** parada pendiente de una ruta `in_progress`: orden + compare-and-set en ms-routing.' },
    { label: 'Dos bases, sin 2PC', text: 'Se confirma en ms-routing y **después** se sincroniza con `reclamos.update`; si falla, queda guardada y da 502.' },
    { label: 'Evidencia por referencia', text: 'Magic bytes y S3 en el gateway; ms-routing guarda solo la `objectKey` (URL firmada de 300 s).' },
    { label: 'Cierre con revisión', text: '`reclamos.close` exige la **última** revisión `aprobada`; el PATCH genérico la saltea.' },
    { label: 'Servicios', items: ['agente', 'operador', 'admin', 'gateway', 'ms-routing', 'ms-reclamos', 's3', 'postgres', 'ms-notifications', 'ms-audit'], chips: true }
  ],
  notes: {
    say: 'El tercer requerimiento cierra el circuito operativo: el agente registra en campo qué hizo en cada parada y adjunta evidencia; del lado administrativo se revisa la resolución y se cierra el reclamo. Intervienen dos microservicios con bases separadas que se sincronizan por NATS.',
    points: ['La parada y la intervención viven en ms-routing; el estado del reclamo, en ms-reclamos.', 'Concurrencia optimista: una parada se registra una sola vez.', 'La evidencia va a S3 y por el bus solo viaja su clave.', 'El cierre formal exige una revisión aprobada.'],
    transition: 'Empiezo por la secuencia completa del registro.'
  },

  sequence: [
    {
      title: 'Registrar una intervención',
      subtitle: 'De «Cerrar trabajo» a la parada terminada, el reclamo actualizado y el aviso al ciudadano.',
      note: 'Hacé clic en un mensaje para ir a la fase que lo detalla. La sincronización con ms-reclamos (mensaje 9) ocurre **después** de confirmar la transacción de ms-routing.',
      perSlide: 8,
      source: 'admin-dashboard/src/components/agent-routes-panel.tsx · gateway/src/routing · ms-routing/src/routing · ms-reclamos/src/reclamos · ms-notifications',
      participants: ['agente', 'admin', 'gateway', 'ms-routing', 'postgres', 'ms-reclamos', 'ms-notifications', 'ms-audit'],
      messages: [
        { from: 'agente', to: 'admin', label: 'Elige el resultado y toca «Cerrar trabajo»', phase: 'c3-cerrar-trabajo' },
        { from: 'admin', to: 'gateway', label: '`POST /api/routing/interventions` (BFF, cookie httpOnly)', phase: 'c3-cerrar-trabajo' },
        { from: 'gateway', to: 'gateway', label: 'JWT · `ADMIN`, `AGENT` u `OFFICIAL` · actor y municipio del JWT', phase: 'c3-entrada' },
        { from: 'gateway', to: 'ms-routing', label: 'send `routing.intervention.register` (15 s)', phase: 'c3-entrada' },
        { from: 'ms-routing', to: 'postgres', label: '`findUnique` de la parada con su ruta y plan', phase: 'c3-precondiciones' },
        { from: 'ms-routing', to: 'ms-routing', label: 'Pertenencia · ruta `in_progress` · parada `pendiente`', phase: 'c3-precondiciones' },
        { from: 'ms-routing', to: 'postgres', label: 'TX: orden · CAS `updateMany` · upsert de la intervención', phase: 'c3-transaccion' },
        { from: 'ms-routing', to: 'postgres', label: 'Sin pendientes → ruta `completed` · `intervention.registered`', phase: 'c3-ciclo-ruta' },
        { from: 'ms-routing', to: 'ms-reclamos', label: 'send `reclamos.update` `{estado, observaciones, origen: routing}` (12 s)', phase: 'c3-sincronizacion' },
        { from: 'ms-reclamos', to: 'postgres', label: 'TX: `reclamo.update` + `HistorialAccion`', phase: 'c3-reclamo-update' },
        { from: 'ms-reclamos', to: 'ms-notifications', label: 'emit `reclamos.v1.status.changed` (si cambió el estado)', type: 'async', phase: 'c3-evento' },
        { from: 'ms-reclamos', to: 'ms-routing', label: '«Reclamo actualizado correctamente»', type: 'reply', phase: 'c3-reclamo-update' },
        { from: 'ms-routing', to: 'ms-audit', label: 'emit `audit.log` (interceptor)', type: 'async', phase: 'c3-errores-rpc' },
        { from: 'ms-routing', to: 'gateway', label: '«Intervencion registrada correctamente» (o 502 «…fallo la sincronizacion del reclamo.»)', type: 'reply', phase: 'c3-respuesta' },
        { from: 'gateway', to: 'admin', label: '200', type: 'reply', phase: 'c3-respuesta' },
        { from: 'admin', to: 'agente', label: '«Trabajo registrado.» y pasa a la próxima parada', type: 'reply', phase: 'c3-cerrar-trabajo' }
      ],
      notes: {
        say: 'Un solo clic dispara dos transacciones en dos bases distintas. Primero ms-routing confirma la parada y la intervención; después le pide a ms-reclamos que cambie el estado del reclamo, y ms-reclamos publica el evento que termina en una notificación.',
        points: ['La identidad del agente la pone el gateway desde el JWT.', 'Si ms-reclamos falla, la intervención no se revierte: el panel lo detecta y lo avisa.', 'La auditoría y la notificación son eventos asíncronos.'],
        transition: 'La segunda secuencia es la evidencia.'
      }
    },
    {
      title: 'Adjuntar evidencia',
      subtitle: 'El archivo va a S3 a través del gateway; ms-routing guarda solo la clave.',
      note: 'El gateway autoriza **antes** de subir. Si falla el registro en ms-routing, borra el objeto de S3 (compensación).',
      perSlide: 8,
      source: 'admin-dashboard/src/components/agent-routes-panel.tsx · gateway/src/routing · gateway/src/reclamos/evidence-storage.service.ts · ms-routing/src/routing',
      participants: ['agente', 'admin', 'gateway', 's3', 'ms-routing', 'postgres', 'ms-reclamos'],
      messages: [
        { from: 'agente', to: 'admin', label: 'Elige un archivo en una parada ya registrada', phase: 'c3-evidencia-entrada' },
        { from: 'admin', to: 'admin', label: '≤ 5 MB · `FormData` con `interventionId` y `evidencia`', phase: 'c3-evidencia-entrada' },
        { from: 'admin', to: 'gateway', label: '`POST /api/routing/interventions/evidence` (multipart, BFF)', phase: 'c3-evidencia-entrada' },
        { from: 'gateway', to: 'gateway', label: 'Multer: 1 archivo ≤ 5 MB · DTO · municipio del JWT', phase: 'c3-evidencia-entrada' },
        { from: 'gateway', to: 'ms-routing', label: 'Si no es ADMIN: send `routing.assigned-routes.list`', phase: 'c3-evidencia-entrada' },
        { from: 'ms-routing', to: 'gateway', label: 'Rutas del agente → ¿la intervención es suya?', type: 'reply', phase: 'c3-evidencia-entrada' },
        { from: 'gateway', to: 'gateway', label: '`validateFile`: tamaño y magic bytes', phase: 'c3-evidencia-archivo' },
        { from: 'gateway', to: 's3', label: '`PutObject` `evidencias/{municipio}/{intervención}/{uuid}.{ext}`', phase: 'c3-evidencia-archivo' },
        { from: 'gateway', to: 'ms-routing', label: 'send `routing.intervention.evidence.attach` `{objectKey, tipo, …}`', phase: 'c3-evidencia-registro' },
        { from: 'ms-routing', to: 'postgres', label: 'TX: evidencia (`urlArchivo` = objectKey) + `evidence.attached`', phase: 'c3-evidencia-registro' },
        { from: 'ms-routing', to: 'ms-reclamos', label: 'send `reclamos.update` (solo `observaciones`)', phase: 'c3-evidencia-registro' },
        { from: 'ms-reclamos', to: 'ms-routing', label: '`claim.updated` · sin evento', type: 'reply', phase: 'c3-evidencia-registro' },
        { from: 'ms-routing', to: 'gateway', label: '«Evidencia adjuntada correctamente»', type: 'reply', phase: 'c3-evidencia-registro' },
        { from: 'gateway', to: 's3', label: 'Si el RPC falló: `DeleteObject` (compensación)', phase: 'c3-evidencia-registro' },
        { from: 'gateway', to: 'admin', label: '200 con la URL firmada (300 s)', type: 'reply', phase: 'c3-evidencia-descarga' },
        { from: 'admin', to: 'agente', label: '«Evidencia adjuntada correctamente.» y recarga la ruta', type: 'reply', phase: 'c3-evidencia-descarga' }
      ],
      notes: {
        say: 'La evidencia no viaja por NATS ni se guarda en la base: el gateway la valida, la sube a un bucket privado y le pasa a ms-routing solo la clave del objeto.',
        points: ['El tipo real del archivo se detecta por sus primeros bytes.', 'Si ms-routing rechaza, el gateway borra lo que subió.', 'Para mostrarla, el gateway firma una URL que vence a los 5 minutos.'],
        transition: 'La tercera secuencia es la parte administrativa.'
      }
    },
    {
      title: 'Revisar la resolución y cerrar',
      subtitle: 'Historial, revisión, nueva visita y cierre condicionado, en ms-reclamos.',
      note: 'Hoy el panel **no tiene** route handlers de Next para revisión, nueva visita ni cierre: el mensaje 7 termina en 404. Los mensajes 8 a 16 muestran el circuito del backend, que sí existe.',
      perSlide: 8,
      source: 'admin-dashboard/src/components/reclamos-panel.tsx · admin-dashboard/src/app/api/reclamos · gateway/src/reclamos · ms-reclamos/src/reclamos',
      participants: ['operador', 'admin', 'gateway', 'ms-reclamos', 'postgres', 'ms-notifications'],
      messages: [
        { from: 'operador', to: 'admin', label: 'Abre el detalle de un reclamo', phase: 'c3-historial' },
        { from: 'admin', to: 'gateway', label: '`GET /api/reclamos/:id/history` (BFF)', phase: 'c3-historial' },
        { from: 'gateway', to: 'ms-reclamos', label: 'send `reclamos.history` + alcance del JWT (10 s)', phase: 'c3-historial' },
        { from: 'ms-reclamos', to: 'gateway', label: '`HistorialAccion` por `creadoEn` ascendente', type: 'reply', phase: 'c3-historial' },
        { from: 'gateway', to: 'admin', label: '200 · línea de tiempo', type: 'reply', phase: 'c3-historial' },
        { from: 'operador', to: 'admin', label: '«Revisar resolución»: aprobada o rechazada + nota', phase: 'c3-acciones-ui' },
        { from: 'admin', to: 'admin', label: '`POST /api/reclamos/:id/resolution-review` → **404 de Next**', phase: 'c3-acciones-ui' },
        { from: 'admin', to: 'gateway', label: 'Con el proxy (hoy falta): el mismo POST con la cookie', phase: 'c3-revision' },
        { from: 'gateway', to: 'ms-reclamos', label: 'send `reclamos.resolution.review` + `actorId` del JWT', phase: 'c3-revision' },
        { from: 'ms-reclamos', to: 'postgres', label: 'TX: `RevisionResolucion` · `rechazada` → `en_proceso` · `resolution.reviewed`', phase: 'c3-revision' },
        { from: 'ms-reclamos', to: 'ms-notifications', label: 'emit `reclamos.v1.status.changed` (solo si cambió)', type: 'async', phase: 'c3-evento' },
        { from: 'operador', to: 'admin', label: '«Cerrar reclamo» + motivo', phase: 'c3-acciones-ui' },
        { from: 'gateway', to: 'ms-reclamos', label: 'send `reclamos.close`', phase: 'c3-cierre' },
        { from: 'ms-reclamos', to: 'postgres', label: '¿Última revisión `aprobada`? → TX `cerrado` + `claim.closed`', phase: 'c3-cierre' },
        { from: 'ms-reclamos', to: 'ms-notifications', label: 'emit `reclamos.v1.status.changed` (`cerrado`)', type: 'async', phase: 'c3-evento' },
        { from: 'ms-reclamos', to: 'gateway', label: '`ok`, o 409 que llega como 502', type: 'reply', phase: 'c3-errores-rpc' }
      ],
      notes: {
        say: 'La parte administrativa vive entera en ms-reclamos: se lee el historial, se registra una revisión y, solo si la última revisión fue aprobada, se cierra. Tengo que ser honesto con un hallazgo: en el panel faltan los proxies de Next para estas tres acciones, así que hoy fallan con 404.',
        points: ['El backend está completo y probado a nivel de service.', 'El cierre por `reclamos.close` exige la revisión aprobada.', 'Agregar tres route handlers de Next lo conecta.'],
        transition: 'Paso a las fases, empezando por el panel del agente.'
      }
    }
  ],

  phases: [
    {
      id: 'c3-panel',
      title: 'El panel del agente',
      perSlide: 3,
      lead: 'Solo un usuario con rol `AGENT` y sin `ADMIN` ve `AgentRoutesPanel`. El panel carga sus rutas, elige la activa y muestra un único «trabajo actual»: la próxima parada pendiente. La carga y el inicio de la ruta se detallan en el CORE 2.',
      source: 'admin-dashboard/src/components/admin-dashboard.tsx · admin-dashboard/src/components/agent-routes-panel.tsx',
      steps: [
        { title: 'Quién ve el panel', service: 'admin', ref: ['admin-dashboard/src/components/admin-dashboard.tsx:154-155', 'admin-dashboard/src/components/admin-dashboard.tsx:200-202'], sig: 'isAgent = hasRole("AGENT") && !hasRole("ADMIN") → <AgentRoutesPanel />', does: ['Un AGENT puro ve solo «Mis rutas»: `canViewReclamos = !isAgent && …` le oculta la bandeja.', 'ADMIN y OFFICIAL nunca ven este panel, aunque el gateway les permite operar rutas.'] },
        { title: 'Carga de rutas', service: 'admin', ref: 'admin-dashboard/src/components/agent-routes-panel.tsx:35-62', sig: 'loadRoute() → routingService.getAssignedRoutes() → setRoutes · setRequiresRefresh(false)', does: ['`GET /api/routing/assigned-routes`: solo rutas propias de planes confirmados (ver `c2-agente`).', 'Las URLs de las evidencias ya llegan firmadas por el gateway.'] },
        { title: 'Ruta y trabajo actual', service: 'admin', ref: ['admin-dashboard/src/components/agent-routes-panel.tsx:64-70', 'admin-dashboard/src/components/agent-routes-panel.tsx:214-229'], sig: 'route = seleccionada ?? in_progress ?? assigned ?? routes[0] · nextStop = primera "pendiente"', does: ['Ordena las paradas por `sequence`; `finished` cuenta las que no están `pendiente`.', 'Muestra «Primer trabajo» o «Trabajo actual», «Parada N de M», la dirección y un enlace a Google Maps.'] },
        { title: 'Comenzar ruta', service: 'admin', ref: ['admin-dashboard/src/components/agent-routes-panel.tsx:75-88', 'admin-dashboard/src/components/agent-routes-panel.tsx:230-233'], sig: 'startRoute() → routingService.startRoute(route.id) → loadRoute()', does: ['Con la ruta `assigned` el botón es «Comenzar ruta»; con `in_progress` aparece el formulario.', 'La transición `assigned → in_progress` está en el CORE 2 (`c2-agente`, `c2-estado-ruta`).'] }
      ],
      code: {
        ref: 'admin-dashboard/src/components/agent-routes-panel.tsx',
        start: 64,
        hl: [65, 66, 69, 81],
        text: [
          '  const route = routes.find((item) => item.id === selectedRouteId)',
          '    ?? routes.find((item) => item.status === "in_progress")',
          '    ?? routes.find((item) => item.status === "assigned")',
          '    ?? routes[0];',
          '  const stops = route ? [...route.stops].sort((first, second) => first.sequence - second.sequence) : [];',
          '  const nextStop = stops.find((stop) => stop.status === "pendiente");',
          '  const finished = stops.filter((stop) => stop.status !== "pendiente").length;',
          '⋮75',
          '  async function startRoute() {',
          '    if (!route || busy) return;',
          '    setBusy(true);',
          '    setError("");',
          '    setNotice("");',
          '    try {',
          '      await routingService.startRoute(route.id);',
          '      await loadRoute();'
        ].join('\n'),
        caption: 'Sin selección, el panel prioriza la ruta en curso. `nextStop` es la primera parada pendiente y es la única que se puede cerrar.'
      },
      notes: {
        say: 'El panel del agente es deliberadamente simple: una ruta, un trabajo actual y un botón. No hay forma de elegir otra parada desde la interfaz.',
        points: ['La separación por rol es de interfaz: el backend vuelve a validar todo.', 'El orden de las paradas es el que calculó el CORE 2.'],
        q: '¿Un administrador puede registrar intervenciones desde el panel?',
        a: 'Desde la interfaz no: `AgentRoutesPanel` solo se muestra a un AGENT sin ADMIN. El gateway sí le permite a ADMIN y OFFICIAL llamar al endpoint, y para ADMIN ms-routing saltea los chequeos de orden y de concurrencia.',
        transition: 'Veamos qué pasa al tocar «Cerrar trabajo».'
      }
    },
    {
      id: 'c3-cerrar-trabajo',
      title: 'Cerrar trabajo: formulario y llamada',
      perSlide: 3,
      lead: 'Con la ruta en curso, el agente elige uno de cuatro resultados y escribe una observación opcional. El panel envía solo `routeId`, `stopId`, `result` y `observation`: la identidad la agrega el gateway.',
      source: 'admin-dashboard/src/components/agent-routes-panel.tsx · admin-dashboard/src/services/routing.service.ts · admin-dashboard/src/app/api/routing/interventions · admin-dashboard/src/lib',
      steps: [
        { title: 'Formulario', service: 'admin', ref: ['admin-dashboard/src/components/agent-routes-panel.tsx:235-249', 'admin-dashboard/src/components/agent-routes-panel.tsx:9-14'], sig: '<select> resultLabels · <textarea maxLength={2000}> · «Cerrar trabajo»', does: ['Cuatro resultados: «Resuelto», «No resuelto», «Requiere nueva visita» y «No corresponde».', 'El contador muestra `n/2000`; el botón se deshabilita con `busy`, `loading` o `requiresRefresh`.'] },
        { title: 'Guarda del panel', service: 'admin', ref: 'admin-dashboard/src/components/agent-routes-panel.tsx:90-101', sig: 'finishStop(): if (!route || !nextStop || route.status !== "in_progress" || busy || requiresRefresh) return', does: ['Solo se cierra `nextStop`; la UI no permite elegir otra parada.', 'La observación se recorta y, si queda vacía, viaja como `undefined`.'] },
        { title: 'Servicio cliente', service: 'admin', ref: 'admin-dashboard/src/services/routing.service.ts:242-252', sig: "registerIntervention({ routeId, stopId, result, observation? }) → apiFetch(`${BASE}/interventions`, { method: 'POST' })", does: ['`BASE = "/api/routing"`: el navegador habla solo con Next.', 'Ante un 401, `apiFetch` refresca el token una vez y reintenta.'] },
        { title: 'BFF de Next', service: 'admin', ref: ['admin-dashboard/src/app/api/routing/interventions/route.ts:3-5', 'admin-dashboard/src/lib/gateway-auth-proxy.ts:17-76'], sig: 'POST(request) → proxyGatewayAuth(request, "/api/routing/interventions", "POST")', does: ['Reenvía la cookie httpOnly al gateway.', 'Si el gateway no responde: **502** «No se pudo conectar con el servicio…».'] },
        { title: 'Éxito', service: 'admin', ref: 'admin-dashboard/src/components/agent-routes-panel.tsx:102-107', sig: 'setRequiresRefresh(true) → limpia el formulario → setNotice(…) → loadRoute()', does: ['Aviso «Trabajo registrado.» o, si era la última parada, «Ruta completada. Todos los trabajos fueron registrados.»', 'Al recargar, `loadRoute` libera `requiresRefresh` y la próxima parada pasa a ser el trabajo actual.'] }
      ],
      code: {
        ref: 'admin-dashboard/src/components/agent-routes-panel.tsx',
        start: 90,
        hl: [91, 96, 97, 98, 99, 100, 102, 106],
        text: [
          '  async function finishStop() {',
          '    if (!route || !nextStop || route.status !== "in_progress" || busy || requiresRefresh) return;',
          '    setBusy(true);',
          '    setError("");',
          '    setNotice("");',
          '    try {',
          '      await routingService.registerIntervention({',
          '        routeId: route.id,',
          '        stopId: nextStop.id,',
          '        result,',
          '        observation: observation.trim() || undefined,',
          '      });',
          '      setRequiresRefresh(true);',
          '      setObservation("");',
          '      setResult("resuelto");',
          '      setSelectedRouteId(route.id);',
          '      setNotice(finished + 1 === stops.length ? "Ruta completada. Todos los trabajos fueron registrados." : "Trabajo registrado.");',
          '      await loadRoute();'
        ].join('\n'),
        caption: 'El body no lleva `actorId` ni `performedBy`: si los mandara, el gateway los pisaría con los del JWT.'
      },
      notes: {
        say: 'El formulario es mínimo a propósito. Lo importante es lo que no manda: quién es el agente. Eso lo decide el servidor.',
        points: ['El panel se bloquea con `requiresRefresh` hasta releer la ruta.', 'El límite de 2000 caracteres se repite en el gateway y en ms-routing.'],
        q: '¿Qué pasa si el agente toca dos veces «Cerrar trabajo»?',
        a: 'El botón se deshabilita con `busy` y `requiresRefresh`. Si igual llegaran dos requests, el compare-and-set de ms-routing deja pasar uno solo: el otro recibe 409 «El trabajo ya fue registrado».',
        transition: 'El request llega al gateway.'
      }
    },
    {
      id: 'c3-entrada',
      title: 'Entrada al gateway',
      perSlide: 3,
      lead: 'El gateway autentica, exige uno de tres roles y valida el DTO. Después reemplaza la identidad: `performedBy`, `actorId` y `actorIsAdmin` salen del JWT, igual que el municipio.',
      source: 'gateway/src/app.module.ts · gateway/src/routing/routing.controller.ts · gateway/src/routing/dto/register-intervention.dto.ts · gateway/src/routing/routing.service.ts',
      steps: [
        { title: 'Guards globales', service: 'gateway', ref: 'gateway/src/app.module.ts:46-57', sig: 'APP_GUARD: JwtAuthGuard → RolesGuard → PermissionsGuard', does: ['Sin token o vencido: **401**. Rol fuera de la lista: **403** «Forbidden resource».', 'Este endpoint no declara `@Permissions`: alcanza con el rol.'] },
        { title: 'Endpoint', service: 'gateway', ref: 'gateway/src/routing/routing.controller.ts:265-287', sig: "@Roles('ADMIN', 'AGENT', 'OFFICIAL') @Post('interventions') @HttpCode(HttpStatus.OK) registerIntervention(@Body() payload: RegisterInterventionDto, @Req() request)", does: ['Responde 200 (no 201) por el `@HttpCode`.'] },
        { title: 'DTO del gateway', service: 'gateway', ref: ['gateway/src/routing/dto/register-intervention.dto.ts:11-55', 'gateway/src/main.ts:16-22'], sig: "routeId, stopId: @IsUUID('4') · result: @IsIn([4 valores]) · observation?: @MaxLength(2000)", does: ['El `ValidationPipe` global usa `whitelist` y `forbidNonWhitelisted`: un campo desconocido es **400**.', 'Acepta `performedBy`, `actorId` y `actorIsAdmin` opcionales, pero el controller los pisa.'] },
        { title: 'Identidad y municipio', service: 'gateway', ref: ['gateway/src/routing/routing.controller.ts:280-286', 'gateway/src/routing/routing.controller.ts:317-323'], sig: "{ ...payload, municipalityId: municipalityFor(user), performedBy: userId, actorId: userId, actorIsAdmin: roles.includes('ADMIN') }", does: ['El spread va primero: lo que mande el cliente se reemplaza.', 'Sin municipio válido: **403** «El usuario debe tener un municipio configurado para operar rutas».'] },
        { title: 'Request/reply', service: 'gateway', ref: ['gateway/src/routing/routing.service.ts:99-101', 'gateway/src/routing/routing.service.ts:212-226'], sig: "request('routing.intervention.register', payload) → send(…).pipe(timeout(15000))", does: ['Si ms-routing no responde en 15 s: **502** «Timeout has occurred».', 'Los errores pasan por `mapRpcError` (fase de errores).'] }
      ],
      code: {
        ref: 'gateway/src/routing/routing.controller.ts',
        start: 276,
        hl: [282, 283, 284, 285],
        text: [
          '  registerIntervention(',
          '    @Body() payload: RegisterInterventionDto,',
          '    @Req() request: Request & { user: JwtUser },',
          '  ) {',
          '    return this.routingService.registerIntervention({',
          '      ...payload,',
          '      municipalityId: this.municipalityFor(request.user),',
          '      performedBy: request.user.userId,',
          '      actorId: request.user.userId,',
          "      actorIsAdmin: request.user.roles.includes('ADMIN'),",
          '    });',
          '  }'
        ].join('\n'),
        caption: 'Las cuatro líneas resaltadas son la defensa contra la suplantación: el cliente no puede elegir quién ejecutó el trabajo.'
      },
      notes: {
        say: 'En el gateway pasan dos cosas: se valida la forma del pedido y se impone la identidad. Así ms-routing puede confiar en `actorId`.',
        points: ['La validación se repite en ms-routing (defensa en profundidad).', 'El municipio del JWT aísla los datos entre municipios.'],
        q: '¿Qué pasa si el agente manda un `actorId` de otro agente?',
        a: 'El DTO lo acepta como campo opcional, pero el controller lo reemplaza con `request.user.userId` después del spread. ms-routing compara ese valor con el `crewId` de la ruta.',
        transition: 'El mensaje llega a ms-routing.'
      }
    },
    {
      id: 'c3-precondiciones',
      title: 'ms-routing: precondiciones',
      perSlide: 3,
      lead: 'ms-routing vuelve a validar el DTO, busca la parada dentro del municipio y aplica cuatro chequeos antes de tocar nada: que exista, que sea de esa ruta, que el actor sea el dueño y que la ruta esté en curso con la parada pendiente.',
      source: 'ms-routing/src/routing/routing.controller.ts · ms-routing/src/main.ts · ms-routing/src/routing/dto/register-intervention.dto.ts · ms-routing/src/routing/routing.service.ts',
      steps: [
        { title: 'Handler NATS', service: 'ms-routing', ref: ['ms-routing/src/routing/routing.controller.ts:100-103', 'ms-routing/src/main.ts:18-24'], sig: "@MessagePattern('routing.intervention.register') registerIntervention(@Payload() payload: RegisterInterventionDto)", does: ['`ValidationPipe` propio con `whitelist`, `forbidNonWhitelisted` y `transform`.'] },
        { title: 'DTO interno', service: 'ms-routing', ref: 'ms-routing/src/routing/dto/register-intervention.dto.ts:12-42', sig: 'RegisterInterventionDto extends RoutingMunicipalityScopeDto', does: ['Mismas reglas que el gateway: UUID v4, `@IsIn` de los cuatro resultados y `@MaxLength(2000)`.', 'Agrega el municipio y los campos de actor que pone el gateway.'] },
        { title: 'Municipio y búsqueda', service: 'ms-routing', ref: ['ms-routing/src/routing/routing.service.ts:127-132', 'ms-routing/src/routing/routing.service.ts:850-857'], sig: 'routingStop.findUnique({ where: { id: stopId, route: { plan: { municipalityId } } }, include: { route: { include: { plan } } } })', does: ['`requireMunicipality`: sin municipio válido, `ForbiddenException`.', 'Una parada de otro municipio no se encuentra.'] },
        { title: 'Existe y es de la ruta', service: 'ms-routing', ref: ['ms-routing/src/routing/routing.service.ts:859-864', 'ms-routing/src/routing/routing.service.ts:866-871'], sig: 'if (!stop) 404 · if (stop.routeId !== payload.routeId) 400', does: ['404 «Punto de ruta no encontrado».', '400 «El punto indicado no pertenece a la ruta».'] },
        { title: 'Dueño, ruta en curso y parada pendiente', service: 'ms-routing', ref: ['ms-routing/src/routing/routing.service.ts:873-879', 'ms-routing/src/routing/routing.service.ts:881-890'], sig: 'crewId === actorId · route.status === "in_progress" · plan.status === "confirmed" · stop.status === "pendiente"', does: ['403 «El actor no pertenece a la ruta indicada».', '409 «Debe comenzar la ruta y seleccionar un trabajo pendiente».', 'Los dos chequeos se saltean si `actorIsAdmin`. Todos estos códigos llegan al panel como **502** (fase de errores).'] }
      ],
      code: {
        ref: 'ms-routing/src/routing/routing.service.ts',
        start: 873,
        hl: [876, 878, 881, 882, 883, 884, 887],
        text: [
          '    if (',
          '      payload.actorId &&',
          '      !payload.actorIsAdmin &&',
          '      stop.route.crewId !== payload.actorId',
          '    ) {',
          "      throw new ForbiddenException('El actor no pertenece a la ruta indicada');",
          '    }',
          '',
          '    if (!payload.actorIsAdmin && (',
          "      stop.route.status !== 'in_progress' ||",
          "      stop.route.plan.status !== 'confirmed' ||",
          "      stop.status !== 'pendiente'",
          '    )) {',
          '      throw new HttpException(',
          "        'Debe comenzar la ruta y seleccionar un trabajo pendiente',",
          '        HttpStatus.CONFLICT,',
          '      );',
          '    }'
        ].join('\n'),
        caption: 'Estas reglas viven en el service, no en las clases del patrón State. Para un ADMIN no se aplica ninguna de las dos.'
      },
      notes: {
        say: 'Antes de abrir la transacción, ms-routing descarta todo lo que no tiene sentido: una parada de otro municipio, de otra ruta, de otro agente o de una ruta que no empezó.',
        points: ['El aislamiento municipal se repite en la consulta.', 'La pertenencia se valida con el `actorId` que impuso el gateway.'],
        q: '¿Por qué validan también el plan confirmado?',
        a: 'Porque una ruta de un plan `proposed` no es visible para el agente y no debería ejecutarse. La condición `stop.route.plan.status !== "confirmed"` lo impide aunque alguien conozca los ids.',
        transition: 'Con la parada validada, se calcula a qué estados va.'
      }
    },
    {
      id: 'c3-mapeo',
      title: 'Mapeo del resultado',
      perSlide: 3,
      lead: 'Antes de la transacción se calculan dos destinos a partir de `result`: el estado de la parada en ms-routing y el estado del reclamo en ms-reclamos. Son dos funciones puras.',
      source: 'ms-routing/src/routing/routing.service.ts',
      steps: [
        { title: 'Dos destinos', service: 'ms-routing', ref: 'ms-routing/src/routing/routing.service.ts:892-896', sig: 'nextStopStatus = resolveStopStatusByIntervention(result) · nextClaimStatus = resolveClaimStatusByIntervention(result)', does: ['También fija `now`, que se usa como `visitedAt` y `performedAt`.'] },
        { title: 'Estado de la parada', service: 'ms-routing', ref: 'ms-routing/src/routing/routing.service.ts:1771-1787', sig: 'resolveStopStatusByIntervention(result): RoutingStopStatus', does: ['`no_corresponde` → `omitido`; `requiere_nueva_visita` → `reprogramado`.', '`resuelto` y `no_resuelto` → `visitado`.'] },
        { title: 'Estado del reclamo', service: 'ms-routing', ref: 'ms-routing/src/routing/routing.service.ts:1789-1801', sig: "resolveClaimStatusByIntervention(result): 'pendiente' | 'en_proceso' | 'resuelto' | 'rechazado' | 'cerrado'", does: ['`resuelto` → `resuelto`; `no_corresponde` → `rechazado`; el resto → `en_proceso`.', '`no_resuelto` deja la parada `visitado` (terminada) y el reclamo `en_proceso`: no vuelve a esa ruta.'] }
      ],
      code: {
        ref: 'ms-routing/src/routing/routing.service.ts',
        start: 1778,
        hl: [1778, 1779, 1782, 1783, 1792, 1793, 1796, 1797, 1800],
        text: [
          "    if (result === 'no_corresponde') {",
          "      return 'omitido';",
          '    }',
          '',
          "    if (result === 'requiere_nueva_visita') {",
          "      return 'reprogramado';",
          '    }',
          '',
          "    return 'visitado';",
          '⋮1792',
          "    if (result === 'resuelto') {",
          "      return 'resuelto';",
          '    }',
          '',
          "    if (result === 'no_corresponde') {",
          "      return 'rechazado';",
          '    }',
          '',
          "    return 'en_proceso';"
        ].join('\n'),
        caption: 'Arriba, la parada (`resolveStopStatusByIntervention`); abajo, el reclamo (`resolveClaimStatusByIntervention`). La tabla completa está en las referencias.'
      },
      notes: {
        say: 'El resultado de campo se traduce a dos vocabularios distintos: el de la ruta y el del reclamo. Esa traducción está en un solo lugar.',
        points: ['Ninguna parada vuelve a `pendiente`.', '`reprogramado` y `omitido` cuentan como terminadas para completar la ruta.'],
        q: '¿Qué diferencia hay entre «No resuelto» y «Requiere nueva visita»?',
        a: 'Para el reclamo, ninguna: los dos lo dejan `en_proceso`. Cambia el estado de la parada: `visitado` en un caso y `reprogramado` en el otro. Ninguno de los dos vuelve a planificar el reclamo automáticamente.',
        transition: 'Ahora sí, la transacción.'
      }
    },
    {
      id: 'c3-transaccion',
      title: 'Transacción: orden, compare-and-set y upsert',
      perSlide: 3,
      lead: 'Todo lo de ms-routing ocurre en una `prisma.$transaction`. Para un agente se verifica el orden y se «reclama» la parada con un compare-and-set: `updateMany` solo cambia la fila si sigue `pendiente`.',
      source: 'ms-routing/src/routing/routing.service.ts · ms-routing/prisma/schema.prisma',
      steps: [
        { title: 'Unit of Work', service: 'ms-routing', ref: 'ms-routing/src/routing/routing.service.ts:898', sig: 'prisma.$transaction(async (tx) => { … })', does: ['Parada, intervención, ruta e historial se confirman juntos o no se confirma nada.'] },
        { title: 'Orden de las paradas', service: 'ms-routing', ref: 'ms-routing/src/routing/routing.service.ts:899-912', sig: "tx.routingStop.count({ where: { routeId, status: 'pendiente', sequence: { lt: stop.sequence } } })", does: ['Si queda alguna anterior pendiente: 409 «Debe cerrar los trabajos anteriores en orden».', 'Solo para no admin.'] },
        { title: 'Compare-and-set', service: 'ms-routing', ref: ['ms-routing/src/routing/routing.service.ts:913-919', 'ms-routing/prisma/schema.prisma:187-204'], sig: "tx.routingStop.updateMany({ where: { id, status: 'pendiente' }, data: { status, visitedAt } }) → count !== 1 ⇒ 409", does: ['Si otro request ganó, `count` es 0: 409 «El trabajo ya fue registrado» y rollback.', 'Respaldo en la base: `RoutingIntervention.stopId @unique`.'] },
        { title: 'Upsert de la intervención', service: 'ms-routing', ref: 'ms-routing/src/routing/routing.service.ts:922-944', sig: 'tx.routingIntervention.upsert({ where: { stopId }, create: {…}, update: { result, observation, performedBy, performedAt } })', does: ['Un ADMIN no pasa por el CAS: el upsert **sobrescribe** una intervención existente.', 'Devuelve la intervención con sus evidencias.'] },
        { title: 'Estado de la parada', service: 'ms-routing', ref: 'ms-routing/src/routing/routing.service.ts:946-952', sig: 'tx.routingStop.update({ where: { id: stopId }, data: { status: nextStopStatus, visitedAt: now } })', does: ['Se ejecuta para todos: para un agente repite lo que ya hizo el CAS; para un ADMIN es la única escritura.'] }
      ],
      code: {
        ref: 'ms-routing/src/routing/routing.service.ts',
        start: 900,
        hl: [903, 904, 907, 909, 913, 914, 915, 917, 918],
        text: [
          '        const earlierPendingStops = await tx.routingStop.count({',
          '          where: {',
          '            routeId: stop.routeId,',
          "            status: 'pendiente',",
          '            sequence: { lt: stop.sequence },',
          '          },',
          '        });',
          '        if (earlierPendingStops > 0) {',
          '          throw new HttpException(',
          "            'Debe cerrar los trabajos anteriores en orden',",
          '            HttpStatus.CONFLICT,',
          '          );',
          '        }',
          '        const claimed = await tx.routingStop.updateMany({',
          "          where: { id: stop.id, status: 'pendiente' },",
          '          data: { status: nextStopStatus, visitedAt: now },',
          '        });',
          '        if (claimed.count !== 1) {',
          "          throw new HttpException('El trabajo ya fue registrado', HttpStatus.CONFLICT);"
        ].join('\n'),
        caption: 'El `where` incluye el estado esperado: es concurrencia optimista sin bloquear filas. Dos registros simultáneos no pueden ganar los dos.'
      },
      notes: {
        say: 'Este es el corazón técnico del CORE 3. La parada se reclama con un compare-and-set: la actualización solo afecta la fila si todavía está pendiente, y si no afectó exactamente una, se revierte todo.',
        points: ['No hace falta `SELECT … FOR UPDATE`.', 'El orden se verifica dentro de la misma transacción.', 'Para ADMIN el modelo es «última escritura gana».'],
        q: '¿Qué pasa si dos agentes registran la misma parada al mismo tiempo?',
        a: 'Los dos pasan las precondiciones, pero dentro de la transacción solo uno obtiene `count === 1` en el `updateMany`. El otro recibe 409 «El trabajo ya fue registrado» y su transacción se revierte. Además, `stopId` es único en `RoutingIntervention`.',
        transition: 'En la misma transacción, la ruta puede avanzar sola.'
      }
    },
    {
      id: 'c3-ciclo-ruta',
      title: 'La ruta avanza sola',
      perSlide: 3,
      lead: 'Dentro de la misma transacción, ms-routing ajusta la ruta con el patrón State del CORE 2: la inicia si un ADMIN registra sobre una ruta `assigned` y la completa cuando no quedan paradas pendientes. Al final escribe el historial.',
      source: 'ms-routing/src/routing/routing.service.ts · ms-routing/src/routing/patterns/state',
      steps: [
        { title: 'Inicio implícito', service: 'ms-routing', ref: 'ms-routing/src/routing/routing.service.ts:954-966', sig: "if (stop.route.status === 'assigned') routeLifecycleContext.transition({ targetStatus: 'in_progress' })", does: ['Solo se alcanza con un ADMIN: a un agente ya se le exigió `in_progress`.'] },
        { title: 'Paradas pendientes', service: 'ms-routing', ref: 'ms-routing/src/routing/routing.service.ts:968-973', sig: "tx.routingStop.count({ where: { routeId, status: 'pendiente' } })", does: ['`reprogramado` y `omitido` cuentan como terminadas.'] },
        { title: 'Completado automático', service: 'ms-routing', ref: ['ms-routing/src/routing/routing.service.ts:975-995', 'ms-routing/src/routing/patterns/state/route-lifecycle.context.ts:13-26'], sig: "routeLifecycleContext.transition({ currentStatus, targetStatus: 'completed', startedAt, now }) → tx.routingRoute.update", does: ['Sin pendientes, la ruta pasa a `completed` y el estado calcula `completedAt`.', 'Ni el inicio implícito ni el completado escriben `route.status_changed`.'] },
        { title: 'Historial de routing', service: 'ms-routing', ref: ['ms-routing/src/routing/routing.service.ts:997-1011', 'ms-routing/src/routing/routing.service.ts:1904-1937'], sig: "recordAction(tx, { action: 'intervention.registered', routeId, stopId, interventionId, reclamoId, actorId: performedBy, previousStatus, newStatus, reason, metadata: { result, claimStatus } })", does: ['No lleva `planId`, y `getPlan` filtra el historial por `planId` (`:346-348`): ningún endpoint lo muestra.'] }
      ],
      code: {
        ref: 'ms-routing/src/routing/routing.service.ts',
        start: 968,
        hl: [975, 986, 993],
        text: [
          '      const pendingStops = await tx.routingStop.count({',
          '        where: {',
          '          routeId: stop.routeId,',
          "          status: 'pendiente',",
          '        },',
          '      });',
          '',
          '      if (pendingStops === 0) {',
          '⋮986',
          "          targetStatus: 'completed',",
          '          startedAt: effectiveStartedAt,',
          '          now,',
          '        });',
          '',
          '        await tx.routingRoute.update({',
          '          where: { id: stop.routeId },',
          '          data: completedTransition,',
          '        });'
        ].join('\n'),
        caption: 'La última parada terminada completa la ruta en la misma transacción: no hay un botón «Finalizar ruta».'
      },
      notes: {
        say: 'El agente nunca cierra la ruta a mano: se completa sola con la última parada. Reutilizamos el contexto de estados del CORE 2 para calcular las fechas.',
        points: ['El conteo se hace dentro de la transacción, así que ve la parada recién cerrada.', 'El historial de routing queda escrito pero hoy no es consultable.'],
        q: '¿Una ruta con todas las paradas reprogramadas queda completada?',
        a: 'Sí. El conteo solo busca paradas `pendiente`; `reprogramado` y `omitido` cuentan como terminadas, así que la ruta pasa a `completed` aunque no se haya resuelto ningún reclamo.',
        transition: 'Con la transacción confirmada, falta avisarle a ms-reclamos.'
      }
    },
    {
      id: 'c3-sincronizacion',
      title: 'Sincronización con ms-reclamos',
      perSlide: 3,
      lead: 'Ya confirmada la transacción local, ms-routing le pide a ms-reclamos que actualice el reclamo. Es request/reply por NATS, sin transacción distribuida: si falla, lo local ya quedó.',
      source: 'ms-routing/src/routing/routing.service.ts · ms-reclamos/src/reclamos/dto/update-reclamo.dto.ts',
      steps: [
        { title: 'Después del commit', service: 'ms-routing', ref: 'ms-routing/src/routing/routing.service.ts:1016-1022', sig: 'try { await syncClaimFromIntervention(stop.reclamoId, nextClaimStatus, payload, intervention.id) } catch …', does: ['Está fuera de `$transaction`: un error acá no revierte la intervención.'] },
        { title: 'Texto de la observación', service: 'ms-routing', ref: 'ms-routing/src/routing/routing.service.ts:1803-1819', sig: "observationText = ['Intervencion de ruta: …', 'Detalle: …', 'Ejecutado por: …'].filter(Boolean).join(' | ')", does: ['Arma el texto que se guarda en `Reclamo.observaciones`.', '«Ejecutado por» es el `userId` (un UUID), no el nombre del agente.'] },
        { title: 'Comando reclamos.update', service: 'ms-routing', ref: 'ms-routing/src/routing/routing.service.ts:1821-1835', sig: "natsClient.send('reclamos.update', { id, municipalityId, data: { estado, observaciones, actorId, origen: 'routing', referenciaId } }).pipe(timeout(12000))", does: ['`referenciaId` es el id de la intervención: enlaza los dos historiales.', 'Espera 12 s, dentro de los 15 s que espera el gateway.'] },
        { title: 'Límite de 2000 caracteres', service: 'ms-reclamos', ref: ['ms-reclamos/src/reclamos/dto/update-reclamo.dto.ts:74-77', 'ms-routing/src/routing/dto/register-intervention.dto.ts:26-29'], sig: '@MaxLength(2000) observaciones (ms-reclamos) · @MaxLength(2000) observation (ms-routing)', does: ['El prefijo suma unos 96 a 109 caracteres: una observación de más de ~1890 pasa en ms-routing pero falla en ms-reclamos.', 'Resultado: intervención guardada y 502 de sincronización.'] }
      ],
      code: {
        ref: 'ms-routing/src/routing/routing.service.ts',
        start: 1809,
        hl: [1810, 1823, 1827, 1828, 1830, 1831, 1834],
        text: [
          '    const observationText = [',
          '      `Intervencion de ruta: ${payload.result}`,',
          '      payload.observation?.trim()',
          '        ? `Detalle: ${payload.observation.trim()}`',
          '⋮1821',
          '    await firstValueFrom(',
          '      this.natsClient',
          "        .send('reclamos.update', {",
          '          id: reclamoId,',
          '          municipalityId: this.requireMunicipality(payload.municipalityId),',
          '          data: {',
          '            estado,',
          '            observaciones: observationText,',
          '            actorId: payload.actorId ?? payload.performedBy,',
          "            origen: 'routing',",
          '            referenciaId: interventionId,',
          '          },',
          '        })',
          '        .pipe(timeout(12000)),'
        ].join('\n'),
        caption: 'ms-routing no escribe en la base de reclamos: le manda un comando a su dueño, ms-reclamos, con `origen` y `referenciaId` para la trazabilidad.'
      },
      notes: {
        say: 'Cada microservicio es dueño de sus datos. ms-routing no toca la tabla de reclamos: le pide a ms-reclamos el cambio, con un origen y una referencia que permiten rastrearlo.',
        points: ['No hay 2PC ni saga completa.', 'El reintento no es automático: lo veremos en la falla parcial.'],
        q: '¿Por qué no usan una transacción distribuida?',
        a: 'Porque cada servicio tiene su propia base y el bus es request/reply. Elegimos consistencia eventual: primero se guarda lo de campo, que es lo que no se puede perder. La mejora natural es un outbox con reintentos.',
        transition: 'Del otro lado, ms-reclamos.'
      }
    },
    {
      id: 'c3-reclamo-update',
      title: 'ms-reclamos aplica el cambio',
      perSlide: 3,
      lead: '`reclamos.update` es el mismo comando que usa el PATCH del panel. Busca el reclamo dentro del municipio, actualiza estado y observaciones, deja una entrada en `HistorialAccion` y, solo si cambió el estado, publica el evento.',
      source: 'ms-reclamos/src/reclamos/reclamos.controller.ts · ms-reclamos/src/main.ts · ms-reclamos/src/reclamos/dto/update-reclamo.dto.ts · ms-reclamos/src/reclamos/reclamos.service.ts',
      steps: [
        { title: 'Handler y validación', service: 'ms-reclamos', ref: ['ms-reclamos/src/reclamos/reclamos.controller.ts:102-106', 'ms-reclamos/src/main.ts:21-27', 'ms-reclamos/src/reclamos/dto/update-reclamo.dto.ts:96-105'], sig: "@MessagePattern('reclamos.update') update(@Payload() payload: UpdateReclamoCommandDto)", does: ['`ValidationPipe` con `whitelist`, `forbidNonWhitelisted` y `transform`.', '`estado` con `@IsIn` de cinco valores; `observaciones` hasta 2000 caracteres; `actorId`, `origen` y `referenciaId` como strings.'] },
        { title: 'Reclamo dentro del alcance', service: 'ms-reclamos', ref: ['ms-reclamos/src/reclamos/reclamos.service.ts:605-610', 'ms-reclamos/src/reclamos/reclamos.service.ts:754-774'], sig: 'findScopedReclamo(id, scope) → reclamo.findFirst({ where: { id, municipalityId, areaId } })', does: ['ms-routing manda el municipio de la ruta: un reclamo de otro municipio da 404 «No se encontró reclamo con id=…».', '`territorialScopeWhere` usa `|| undefined`: un alcance vacío no filtra.'] },
        { title: 'Fecha de resolución', service: 'ms-reclamos', ref: 'ms-reclamos/src/reclamos/reclamos.service.ts:612-617', sig: "resolvedAt = estado === 'resuelto' ? new Date() : (estado !== undefined ? null : undefined)", does: ['Pasar a `resuelto` fija la fecha; cualquier otro estado la limpia.'] },
        { title: 'Transacción', service: 'ms-reclamos', ref: ['ms-reclamos/src/reclamos/reclamos.service.ts:619-651', 'ms-reclamos/src/reclamos/reclamos.service.ts:636-648'], sig: "tx.reclamo.update(…) + tx.historialAccion.create({ accion: estado ? 'claim.status_changed' : 'claim.updated', origen: origen ?? 'reclamos', actorId, motivo: observaciones, referenciaId })", does: ['`observaciones` se **reemplaza** en cada update (`:630`): el rastro completo queda en el historial.', 'Con `origen: routing` y `referenciaId` = id de la intervención, la entrada enlaza con ms-routing.'] },
        { title: 'Evento y respuesta', service: 'ms-reclamos', ref: ['ms-reclamos/src/reclamos/reclamos.service.ts:653-659'], sig: 'if (data.estado && data.estado !== existing.estado) publishStatusChanged(reclamo, actorId)', does: ['Si el estado no cambió, por ejemplo un `en_proceso` que vuelve a `en_proceso`, no hay evento.', 'Responde «Reclamo actualizado correctamente».'] }
      ],
      code: {
        ref: 'ms-reclamos/src/reclamos/reclamos.service.ts',
        start: 612,
        hl: [613, 614, 639, 640, 641, 653, 654],
        text: [
          '    let resolvedAt: Date | null | undefined;',
          "    if (data.estado === 'resuelto') {",
          '      resolvedAt = new Date();',
          '    } else if (data.estado !== undefined) {',
          '      resolvedAt = null;',
          '    }',
          '⋮636',
          '      await tx.historialAccion.create({',
          '        data: {',
          '          reclamoId: id,',
          "          accion: data.estado ? 'claim.status_changed' : 'claim.updated',",
          "          origen: data.origen ?? 'reclamos',",
          '          actorId: data.actorId,',
          '⋮653',
          '    if (data.estado && data.estado !== existing.estado) {',
          '      await this.publishStatusChanged(reclamo, data.actorId);',
          '    }'
        ].join('\n'),
        caption: 'Cada cambio deja su entrada en `HistorialAccion` con origen y actor. El evento solo sale si el estado realmente cambió.'
      },
      notes: {
        say: 'ms-reclamos no sabe nada de rutas: recibe un comando genérico de actualización con un origen. Así el historial del reclamo muestra que el cambio vino de una intervención de campo.',
        points: ['El historial es append-only; `observaciones` guarda solo el último texto.', 'El evento depende de un cambio real de estado.'],
        q: '¿Dónde se ve que el cambio lo hizo el agente?',
        a: 'En `HistorialAccion`: `origen = routing`, `actorId` = id del agente y `referenciaId` = id de la intervención. El panel muestra el `actorId` como actor.',
        transition: 'Veamos el evento que sale de acá.'
      }
    },
    {
      id: 'c3-evento',
      title: 'Evento de estado y notificación',
      perSlide: 3,
      lead: 'ms-reclamos publica `reclamos.v1.status.changed` con un sobre versionado e idempotente. ms-notifications lo consume, filtra los estados que se comunican y lo envía con reintentos. Es asíncrono: no frena el registro.',
      source: 'ms-reclamos/src/reclamos/reclamos.service.ts · ms-notifications/src/notifications',
      steps: [
        { title: 'Sobre del evento', service: 'ms-reclamos', ref: 'ms-reclamos/src/reclamos/reclamos.service.ts:776-797', sig: "{ version: '1', correlationId, idempotencyKey: `${id}:${actualizadoEn}:${estado}`, occurredAt, producer: 'ms-reclamos', actor: { id, roles }, claimId, trackingCode, newStatus, recipientEmail, recipientPhone }", does: ['La clave de idempotencia identifica un cambio concreto de estado.', 'El teléfono sale del `contactKey` del ciudadano.'] },
        { title: 'Emit con timeout', service: 'ms-reclamos', ref: 'ms-reclamos/src/reclamos/reclamos.service.ts:799-809', sig: "natsClient.emit('reclamos.v1.status.changed', event).pipe(timeout(5000))", does: ['Si falla, solo se registra en el log: el reclamo ya se actualizó y no hay reintento del lado productor.'] },
        { title: 'Filtros del consumidor', service: 'ms-notifications', ref: ['ms-notifications/src/notifications/notifications.controller.ts:10-13', 'ms-notifications/src/notifications/notifications.service.ts:20-39'], sig: "@EventPattern('reclamos.v1.status.changed') → NOTIFICATION_STATUSES (default 'en_proceso,resuelto,cerrado,rechazado')", does: ['Omite `pendiente`, los cambios que inició el ciudadano (`roles` incluye `CITIZEN`) y los reclamos sin destinatario.'] },
        { title: 'Idempotencia', service: 'ms-notifications', ref: 'ms-notifications/src/notifications/notifications.service.ts:41-65', sig: 'notification.findUnique({ where: { idempotencyKey } }) → si status === "sent", no reenvía', does: ['Un evento duplicado no genera un segundo mensaje.'] },
        { title: 'Envío con reintentos', service: 'ms-notifications', ref: ['ms-notifications/src/notifications/notifications.service.ts:67-120', 'ms-notifications/src/notifications/notifications.service.ts:122-131'], sig: 'for attempt ≤ maxAttempts: channel.send(…) → NotificationAttempt · selectChannel: whatsapp si hay teléfono, si no log', does: ['Cada intento queda registrado; al agotarlos, `status: failed` con `lastError`.'] },
        { title: 'Cuándo no hay evento', service: 'ms-reclamos', ref: ['ms-reclamos/src/reclamos/reclamos.service.ts:516-518', 'ms-reclamos/src/reclamos/reclamos.service.ts:653-655'], sig: 'publishStatusChanged solo si cambió el estado', does: ['Una revisión **aprobada** no cambia el estado: no se notifica.', 'Adjuntar evidencia actualiza solo observaciones: tampoco se notifica.'] }
      ],
      notes: {
        say: 'La notificación al ciudadano está desacoplada: ms-reclamos emite un evento y sigue. ms-notifications decide si corresponde avisar, evita duplicados con la clave de idempotencia y reintenta.',
        points: ['Patrón Observer / publish-subscribe sobre NATS.', 'Strategy para el canal: WhatsApp o log.'],
        q: '¿Qué pasa si NATS pierde el evento?',
        a: 'El reclamo queda actualizado igual y el error se registra en el log de ms-reclamos, pero no hay outbox ni reintento del productor: ese aviso se pierde. Los reintentos de ms-notifications cubren solo las fallas del canal de envío.',
        transition: 'Volvamos a ms-routing: qué responde.'
      }
    },
    {
      id: 'c3-respuesta',
      title: 'Respuesta y falla parcial',
      perSlide: 3,
      lead: 'Si todo salió bien, ms-routing responde `ok` con la intervención. Si falló la sincronización, la intervención ya está confirmada: responde 502 con un mensaje que lo dice. No hay outbox ni reintento automático.',
      source: 'ms-routing/src/routing/routing.service.ts · ms-routing/src/audit/audit-logging.interceptor.ts · gateway/src/routing/routing.service.ts',
      steps: [
        { title: 'Caso feliz', service: 'ms-routing', ref: 'ms-routing/src/routing/routing.service.ts:1038-1042', sig: "{ status: 'ok', message: 'Intervencion registrada correctamente', data: intervention }", does: ['El gateway devuelve 200 y el panel recarga la ruta.'] },
        { title: 'Falla de sincronización', service: 'ms-routing', ref: 'ms-routing/src/routing/routing.service.ts:1023-1036', sig: 'catch → logger.error(…) → throw new RpcException({ statusCode: 502, message, interventionSaved: true, interventionId, routeId, stopId })', does: ['El log deja los tres ids para reconciliar a mano.', 'Es `RpcException`: el filtro de Nest la deja pasar con su `statusCode`.'] },
        { title: 'Qué llega al navegador', service: 'gateway', ref: 'gateway/src/routing/routing.service.ts:228-249', sig: 'mapRpcError: statusCode → new HttpException(message, statusCode)', does: ['Llega 502 con «El trabajo fue registrado, pero fallo la sincronizacion del reclamo.»', '`interventionSaved` y los ids no salen del gateway: el panel se guía por el texto del mensaje.'] },
        { title: 'Auditoría', service: 'ms-audit', ref: 'ms-routing/src/audit/audit-logging.interceptor.ts:14-35', sig: "emit('audit.log', { action: `NATS.${subject}.${SUCCESS|ERROR}`, entity: 'Intervention', performedBy, durationMs, … })", does: ['El interceptor audita cada mensaje NATS, haya salido bien o mal.'] },
        { title: 'Sin reintento', service: 'ms-routing', ref: ['ms-routing/src/routing/routing.service.ts:881-890', 'ms-routing/src/routing/routing.service.ts:913-919'], sig: 'reintentar → la parada ya no está «pendiente» → 409', does: ['Volver a enviar no resincroniza: da 409, que llega como 502 «Internal server error».', 'El reclamo queda desfasado hasta que alguien lo actualice desde la bandeja.'] }
      ],
      code: {
        ref: 'ms-routing/src/routing/routing.service.ts',
        start: 1016,
        hl: [1028, 1029, 1030, 1031, 1032],
        text: [
          '    try {',
          '      await this.syncClaimFromIntervention(',
          '⋮1023',
          '    } catch (error: unknown) {',
          '      this.logger.error(',
          '        `Intervencion ${intervention.id} guardada en ruta ${stop.routeId}; fallo la sincronizacion del reclamo ${stop.reclamoId}`,',
          '        error instanceof Error ? error.stack : JSON.stringify(error),',
          '      );',
          '      throw new RpcException({',
          '        statusCode: HttpStatus.BAD_GATEWAY,',
          "        message: 'El trabajo fue registrado, pero fallo la sincronizacion del reclamo.',",
          '        interventionSaved: true,',
          '        interventionId: intervention.id,',
          '        routeId: stop.routeId,',
          '        stopId: stop.id,',
          '      });',
          '    }'
        ].join('\n'),
        caption: 'Falla parcial explícita: el trabajo de campo no se pierde y el error dice exactamente qué quedó pendiente.'
      },
      notes: {
        say: 'Diseñamos la falla parcial a propósito. Entre perder el trabajo del agente y dejar el reclamo desfasado, preferimos lo segundo, y lo hacemos visible.',
        points: ['Es la única excepción del flujo que conserva su código HTTP.', 'La mejora pendiente es un outbox con reintentos.'],
        q: '¿Cómo se resincroniza un reclamo que quedó desfasado?',
        a: 'Hoy, a mano: un operador lo actualiza desde la bandeja, y el log de ms-routing tiene los ids. Reintentar desde el panel da 409 porque la parada ya no está pendiente. Un outbox con un worker de reintentos lo resolvería.',
        transition: 'Del lado del panel, así se recupera.'
      }
    },
    {
      id: 'c3-recuperacion',
      title: 'El panel se recupera',
      perSlide: 3,
      lead: 'Ante cualquier error, el panel no asume nada: bloquea el formulario, relee las rutas y mira si la parada quedó registrada. Así distingue tres casos: guardado y sincronizado, guardado sin sincronizar, o no guardado.',
      source: 'admin-dashboard/src/components/agent-routes-panel.tsx',
      steps: [
        { title: 'Bloqueo inmediato', service: 'admin', ref: 'admin-dashboard/src/components/agent-routes-panel.tsx:108-110', sig: 'catch (cause) → message = cause.message ?? "No se pudo registrar el trabajo." → setRequiresRefresh(true)', does: ['Con `requiresRefresh`, «Cerrar trabajo» queda deshabilitado.'] },
        { title: 'Relectura', service: 'admin', ref: 'admin-dashboard/src/components/agent-routes-panel.tsx:111-118', sig: 'getAssignedRoutes() → setRoutes → setRequiresRefresh(false) → busca la parada', does: ['Si la parada ya no está `pendiente` y tiene intervención, el trabajo quedó guardado.'] },
        { title: 'Guardado', service: 'admin', ref: 'admin-dashboard/src/components/agent-routes-panel.tsx:119-123', sig: 'setNotice("El trabajo ya figura registrado. Se actualizo la ruta tras un error de respuesta.")', does: ['Si era la última, el aviso menciona que la ruta quedó completada.'] },
        { title: 'Guardado sin sincronizar', service: 'admin', ref: 'admin-dashboard/src/components/agent-routes-panel.tsx:124-126', sig: 'message.includes("fallo la sincronizacion del reclamo") → setError(…)', does: ['Muestra «El trabajo esta guardado en la ruta, pero la sincronizacion del reclamo sigue pendiente.»'] },
        { title: 'No guardado', service: 'admin', ref: 'admin-dashboard/src/components/agent-routes-panel.tsx:127-129', sig: 'else setError(message)', does: ['La parada sigue pendiente y el agente puede volver a intentarlo.'] },
        { title: 'Sin confirmación', service: 'admin', ref: ['admin-dashboard/src/components/agent-routes-panel.tsx:130-135', 'admin-dashboard/src/components/agent-routes-panel.tsx:172-174'], sig: 'catch → setError(`${message} No se pudo confirmar si el trabajo fue registrado. Actualiza la ruta antes de volver a intentar.`)', does: ['`requiresRefresh` queda en `true` hasta tocar «Actualizar rutas».', 'Evita un doble registro a ciegas.'] }
      ],
      code: {
        ref: 'admin-dashboard/src/components/agent-routes-panel.tsx',
        start: 109,
        hl: [110, 112, 118, 124, 125],
        text: [
          '      const message = cause instanceof Error ? cause.message : "No se pudo registrar el trabajo.";',
          '      setRequiresRefresh(true);',
          '      try {',
          '        const response = await routingService.getAssignedRoutes();',
          '        setRoutes(response.data);',
          '        setSelectedRouteId(route.id);',
          '        setRequiresRefresh(false);',
          '        const refreshedRoute = response.data.find((item) => item.id === route.id);',
          '        const refreshedStop = refreshedRoute?.stops.find((stop) => stop.id === nextStop.id);',
          '        if (refreshedStop && refreshedStop.status !== "pendiente" && refreshedStop.intervention) {',
          '          setObservation("");',
          '          setResult("resuelto");',
          '          setNotice(refreshedRoute?.status === "completed"',
          '            ? "Ruta completada. El ultimo trabajo ya figura registrado; se recupero el estado tras un error de respuesta."',
          '            : "El trabajo ya figura registrado. Se actualizo la ruta tras un error de respuesta.");',
          '          if (message.includes("fallo la sincronizacion del reclamo")) {',
          '            setError("El trabajo esta guardado en la ruta, pero la sincronizacion del reclamo sigue pendiente.");',
          '          }'
        ].join('\n'),
        caption: 'El servidor es la fuente de verdad: ante un error, el panel relee el estado en lugar de suponer qué pasó.'
      },
      notes: {
        say: 'Un error de red no significa que el registro falló: puede haberse guardado y perderse la respuesta. Por eso el panel siempre relee antes de dejar reintentar.',
        points: ['Cubre timeouts, caídas del BFF y la falla parcial.', 'La detección de la falla parcial depende del texto del mensaje.'],
        q: '¿Por qué no reintentan automáticamente?',
        a: 'Porque el registro no es idempotente para el agente: un segundo envío sobre una parada ya registrada da 409. Primero se relee el estado y, si la parada sigue pendiente, el agente decide reintentar.',
        transition: 'Segunda operación: la evidencia.'
      }
    },
    {
      id: 'c3-evidencia-entrada',
      title: 'Evidencia: entrada y pertenencia',
      perSlide: 3,
      lead: 'La evidencia se adjunta a una intervención ya registrada. El panel manda un multipart; el gateway limita el archivo con Multer, toma la identidad del JWT y, si no es ADMIN, verifica que la intervención sea de una ruta del agente **antes** de subir nada.',
      source: 'admin-dashboard/src/components/agent-routes-panel.tsx · admin-dashboard/src/services/routing.service.ts · admin-dashboard/src/app/api/routing/interventions/evidence · gateway/src/routing',
      steps: [
        { title: 'Selector de archivo', service: 'admin', ref: ['admin-dashboard/src/components/agent-routes-panel.tsx:284-304', 'admin-dashboard/src/components/agent-routes-panel.tsx:138-153'], sig: 'accept="image/jpeg,image/png,image/webp,video/mp4,application/pdf" → attachEvidence(stopId, interventionId, file)', does: ['Solo aparece si la parada tiene `intervention.id`.', 'Más de 5 MB: «La evidencia debe pesar como maximo 5 MB.» sin llamar al servidor.'] },
        { title: 'Multipart', service: 'admin', ref: ['admin-dashboard/src/services/routing.service.ts:254-267', 'admin-dashboard/src/lib/api-client.ts:25-29'], sig: 'FormData { interventionId, evidencia, descripcion? } → POST /api/routing/interventions/evidence', does: ['`apiFetch` no fija `Content-Type` con `FormData`: el navegador pone el boundary.'] },
        { title: 'BFF binario', service: 'admin', ref: ['admin-dashboard/src/app/api/routing/interventions/evidence/route.ts:3-9', 'admin-dashboard/src/lib/gateway-auth-proxy.ts:22-29'], sig: 'proxyGatewayAuth(…, "POST") → request.arrayBuffer()', does: ['Reenvía el cuerpo como bytes, con su `Content-Type` original.'] },
        { title: 'Endpoint y Multer', service: 'gateway', ref: ['gateway/src/routing/routing.controller.ts:289-315', 'gateway/src/routing/dto/attach-intervention-evidence.dto.ts:4-14'], sig: "@UseInterceptors(FilesInterceptor('evidencia', 1, { limits: { files: 1, fileSize: 5 * 1024 * 1024 } }))", does: ['Sin archivo: 400 «Debe adjuntar un archivo de evidencia.»', 'Actor `{ actorId, actorIsAdmin, municipalityId }` desde el JWT.'] },
        { title: 'Pertenencia previa', service: 'gateway', ref: 'gateway/src/routing/routing.service.ts:103-130', sig: "si no es ADMIN: request('routing.assigned-routes.list', { userId, municipalityId }) → ¿alguna parada tiene esa intervención?", does: ['Sin municipio: 403 «El usuario no tiene un municipio configurado para adjuntar evidencia.»', 'Si no es suya: 403 «La intervencion no pertenece a una ruta asignada al usuario.»'] }
      ],
      code: {
        ref: 'gateway/src/routing/routing.service.ts',
        start: 112,
        hl: [112, 119, 120, 121, 124, 126],
        text: [
          '    if (!actor.actorIsAdmin) {',
          '      const assigned = await this.request<{',
          '        data?: Array<{',
          '          stops?: Array<{',
          '            intervention?: { id: string } | null;',
          '          }>;',
          '        }>;',
          "      }>('routing.assigned-routes.list', { userId: actor.actorId, municipalityId });",
          '      const ownsIntervention = (assigned.data ?? []).some((route) =>',
          '        (route.stops ?? []).some(',
          '          (stop) => stop.intervention?.id === payload.interventionId,',
          '        ),',
          '      );',
          '      if (!ownsIntervention) {',
          '        throw new ForbiddenException(',
          "          'La intervencion no pertenece a una ruta asignada al usuario.',",
          '        );',
          '      }',
          '    }'
        ].join('\n'),
        caption: 'El gateway autoriza antes de subir a S3: un agente no puede llenar el bucket con archivos de intervenciones ajenas.'
      },
      notes: {
        say: 'Antes de tocar el almacenamiento, el gateway confirma que la intervención es del agente. Reutiliza la misma consulta de «mis rutas».',
        points: ['ms-routing vuelve a validar la pertenencia después.', 'El límite de 5 MB está en la UI, en Multer y en el storage.'],
        q: '¿Por qué validar la pertenencia en el gateway si ms-routing también la valida?',
        a: 'Para no subir a S3 un archivo que después se rechazaría. Sin el chequeo previo, un request ajeno subiría el objeto y recién la compensación lo borraría.',
        transition: 'Ahora, el archivo en sí.'
      }
    },
    {
      id: 'c3-evidencia-archivo',
      title: 'Evidencia: validación y subida a S3',
      perSlide: 3,
      lead: '`EvidenceStorageService` no confía en la extensión ni en el `Content-Type` del navegador: detecta el tipo real por los primeros bytes, normaliza el nombre y sube el objeto a un bucket privado con una clave que arma él mismo.',
      source: 'gateway/src/reclamos/evidence-storage.service.ts · gateway/src/routing/routing.service.ts',
      steps: [
        { title: 'Almacenamiento configurado', service: 'gateway', ref: ['gateway/src/reclamos/evidence-storage.service.ts:60-71', 'gateway/src/reclamos/evidence-storage.service.ts:205-235'], sig: 'storeEvidence(municipalityId, interventionId, files) → getStorage()', does: ['Más de 3 archivos: 400.', 'Si falta alguna variable `S3_*`: 503 «El almacenamiento de evidencias no esta configurado.»'] },
        { title: 'Validación del archivo', service: 'gateway', ref: 'gateway/src/reclamos/evidence-storage.service.ts:149-172', sig: 'validateFile(file) → { buffer, contentType, extension, nombreArchivo }', does: ['Vacío o de más de 5 MB: 400. Tipo desconocido: 400 «Solo se admiten imagenes JPEG, PNG, WebP o documentos PDF.»', 'Nombre: NFKC, `[\\r\\n"\\\\/]` → `_`, hasta 160 caracteres.'] },
        { title: 'Magic bytes', service: 'gateway', ref: 'gateway/src/reclamos/evidence-storage.service.ts:174-203', sig: 'detectFileType(buffer): PNG · JPEG FF D8 FF · RIFF…WEBP · …ftyp → mp4 · %PDF-', does: ['Cualquier contenedor `ftyp` (MOV, HEIC, 3GP) entra como `video/mp4`, aunque el mensaje de error no menciona video.'] },
        { title: 'Clave y PutObject', service: 's3', ref: 'gateway/src/reclamos/evidence-storage.service.ts:76-92', sig: 'Key = evidencias/{municipalityId}/{interventionId}/{uuid}.{ext} · PutObject({ ContentType: detectado, Metadata: { correlationid } })', does: ['El nombre del usuario nunca forma parte de la clave.'] },
        { title: 'Falla de subida', service: 'gateway', ref: 'gateway/src/reclamos/evidence-storage.service.ts:104-111', sig: 'catch → deleteEvidence(stored) → 503 «El almacenamiento de evidencias no esta disponible.»', does: ['Las `HttpException` de validación se relanzan tal cual.'] },
        { title: 'Tipo de evidencia', service: 'gateway', ref: 'gateway/src/routing/routing.service.ts:159-165', sig: "evidenceType(contentType): 'image/' → imagen · 'video/' → video · resto → documento", does: ['Es el `tipo` que valida el DTO de ms-routing.'] }
      ],
      code: {
        ref: 'gateway/src/reclamos/evidence-storage.service.ts',
        start: 183,
        hl: [183, 188, 195, 197, 199],
        text: [
          '    if (buffer.length >= 3 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {',
          "      return { contentType: 'image/jpeg', extension: 'jpg' };",
          '    }',
          '    if (',
          '      buffer.length >= 12 &&',
          "      buffer.toString('ascii', 0, 4) === 'RIFF' &&",
          "      buffer.toString('ascii', 8, 12) === 'WEBP'",
          '    ) {',
          "      return { contentType: 'image/webp', extension: 'webp' };",
          '    }',
          '    if (',
          '      buffer.length >= 12 &&',
          "      buffer.toString('ascii', 4, 8) === 'ftyp'",
          '    ) {',
          "      return { contentType: 'video/mp4', extension: 'mp4' };",
          '    }',
          "    if (buffer.length >= 5 && buffer.toString('ascii', 0, 5) === '%PDF-') {",
          "      return { contentType: 'application/pdf', extension: 'pdf' };",
          '    }'
        ].join('\n'),
        caption: 'El tipo se decide por el contenido, no por el nombre: un `.exe` renombrado a `.jpg` se rechaza.'
      },
      notes: {
        say: 'La validación por magic bytes evita que se suba un ejecutable disfrazado. Además, la clave del objeto la genera el gateway, así que no hay path traversal posible.',
        points: ['Bucket privado: no hay URLs públicas.', 'Sin variables S3 en el `.env` local, la subida devuelve 503.'],
        q: '¿Qué pasa si suben un video MOV?',
        a: 'Se acepta: el detector solo busca `ftyp` en los bytes 4 a 8, así que MOV, HEIC o 3GP entran como `video/mp4` con extensión `mp4`. Es un hallazgo: el mensaje de error dice que solo se admiten imágenes y PDF.',
        transition: 'Con el objeto en S3, se registra la referencia.'
      }
    },
    {
      id: 'c3-evidencia-registro',
      title: 'Evidencia: referencia y compensación',
      perSlide: 3,
      lead: 'El gateway le manda a ms-routing solo los metadatos y la `objectKey`. ms-routing vuelve a validar la pertenencia, guarda la referencia con su historial y agrega una línea a las observaciones del reclamo. Si algo falla, el gateway borra el objeto.',
      source: 'gateway/src/routing/routing.service.ts · ms-routing/src/routing',
      steps: [
        { title: 'Comando attach', service: 'gateway', ref: ['gateway/src/routing/routing.service.ts:137-151', 'ms-routing/src/routing/routing.controller.ts:105-110'], sig: "send('routing.intervention.evidence.attach', { interventionId, tipo, nombreArchivo, objectKey, descripcion, actorId, actorIsAdmin, municipalityId })", does: ['El archivo no viaja por NATS.'] },
        { title: 'DTO de ms-routing', service: 'ms-routing', ref: 'ms-routing/src/routing/dto/attach-intervention-evidence.dto.ts:13-42', sig: "tipo @IsIn(['imagen','video','documento']) · nombreArchivo ≤ 255 · objectKey @Matches(/^evidencias\\/…\\.(?:jpg|png|webp|mp4|pdf)$/i)", does: ['Solo acepta claves con el formato que genera el gateway, no URLs arbitrarias.'] },
        { title: 'Intervención y dueño', service: 'ms-routing', ref: 'ms-routing/src/routing/routing.service.ts:1045-1073', sig: 'routingIntervention.findUnique(… municipalityId …) → 404 · crewId !== actorId → 403', does: ['404 «Intervencion no encontrada»; 403 «El actor no pertenece a la ruta de la intervencion».'] },
        { title: 'Transacción', service: 'ms-routing', ref: 'ms-routing/src/routing/routing.service.ts:1075-1099', sig: "tx.routingInterventionEvidence.create({ urlArchivo: objectKey, … }) + recordAction('evidence.attached')", does: ['`urlArchivo` guarda la clave, no una URL. No hay límite de evidencias por intervención.', 'El historial no registra `actorId`.'] },
        { title: 'Observación del reclamo', service: 'ms-routing', ref: ['ms-routing/src/routing/routing.service.ts:1101-1106', 'ms-routing/src/routing/routing.service.ts:1838-1862'], sig: "send('reclamos.update', { data: { observaciones: 'Evidencia adjuntada (tipo) - nombre - ISO', origen: 'routing', referenciaId: evidenceId } })", does: ['Sin `estado`: ms-reclamos escribe `claim.updated` y no publica evento.', 'No está en try/catch.'] },
        { title: 'Compensación', service: 'gateway', ref: ['gateway/src/routing/routing.service.ts:153-156', 'gateway/src/reclamos/evidence-storage.service.ts:133-147'], sig: 'catch → deleteEvidence([stored]) (Promise.allSettled) → throw', does: ['Si falló el 403 o la transacción, no queda nada.', 'Si falló **solo** la observación, la fila ya está confirmada y queda apuntando a un objeto borrado.'] }
      ],
      code: {
        ref: 'ms-routing/src/routing/routing.service.ts',
        start: 1075,
        hl: [1081, 1101],
        text: [
          '    const evidence = await this.prisma.$transaction(async (tx) => {',
          '      const createdEvidence = await tx.routingInterventionEvidence.create({',
          '        data: {',
          '          interventionId: payload.interventionId,',
          '          tipo: payload.tipo,',
          '          nombreArchivo: payload.nombreArchivo,',
          '          urlArchivo: payload.objectKey,',
          '          descripcion: payload.descripcion,',
          '        },',
          '      });',
          '⋮1101',
          '    await this.syncClaimEvidenceObservation(',
          '      intervention.reclamoId,',
          '      payload,',
          '      evidence.createdAt,',
          '      evidence.id,',
          '    );'
        ].join('\n'),
        caption: 'La sincronización de la evidencia está después de la transacción y sin try/catch: es el origen del registro huérfano.'
      },
      notes: {
        say: 'Acá hay una compensación clásica: si ms-routing rechaza, el gateway borra lo que subió. Hay un caso borde que no cubre: si falla solo la sincronización con ms-reclamos, la fila queda y el objeto se borra.',
        points: ['Compensación al estilo saga, en un solo paso.', 'La referencia en la base es la clave del objeto.'],
        q: '¿Qué pasa si ms-reclamos está caído cuando adjuntan evidencia?',
        a: 'ms-routing ya confirmó la fila de evidencia y después falla `reclamos.update`. El error vuelve al gateway, que borra el objeto de S3. Resultado: una fila que apunta a un objeto inexistente. La corrección es envolver la sincronización igual que en el registro, o borrar la fila en la compensación.',
        transition: 'Por último, cómo se lee la evidencia.'
      }
    },
    {
      id: 'c3-evidencia-descarga',
      title: 'Evidencia: lectura con URL firmada',
      perSlide: 3,
      lead: 'Nadie recibe la clave cruda. Antes de devolver una respuesta con evidencias, el gateway recorre el objeto y reemplaza cada `urlArchivo` por una URL firmada que vence a los 300 segundos.',
      source: 'gateway/src/routing/routing.service.ts · gateway/src/reclamos/evidence-storage.service.ts · admin-dashboard/src/components/agent-routes-panel.tsx',
      steps: [
        { title: 'Firma recursiva', service: 'gateway', ref: ['gateway/src/routing/routing.service.ts:152', 'gateway/src/routing/routing.service.ts:167-192'], sig: 'signEvidenceResponse(value): recorre arrays y objetos', does: ['Se aplica a la respuesta del attach y a las de «mis rutas».'] },
        { title: 'Solo claves propias', service: 'gateway', ref: 'gateway/src/routing/routing.service.ts:194-210', sig: "signEvidenceItem: urlArchivo.startsWith('evidencias/') → createDownloadUrl", does: ['Un valor que no tenga el prefijo se deja como está.'] },
        { title: 'URL prefirmada', service: 's3', ref: 'gateway/src/reclamos/evidence-storage.service.ts:114-131', sig: 'getSignedUrl(client, new GetObjectCommand({ Key, ResponseContentDisposition: attachment }), { expiresIn: 300 })', does: ['Rechaza claves sin prefijo o con `..`.', 'Fuerza la descarga con el nombre normalizado.'] },
        { title: 'Lectura de rutas', service: 'gateway', ref: 'gateway/src/routing/routing.service.ts:83-93', sig: 'getAssignedRoute(s) → signEvidenceResponse(…)', does: ['Sin S3 configurado, `getStorage` da 503: en cuanto hay una evidencia, «mis rutas» también responde 503.'] },
        { title: 'Enlaces en el panel', service: 'admin', ref: ['admin-dashboard/src/components/agent-routes-panel.tsx:274-283', 'admin-dashboard/src/components/agent-routes-panel.tsx:152-153'], sig: '<a href={evidence.urlArchivo}> · «Evidencia adjuntada correctamente.» → loadRoute()', does: ['Cada recarga genera URLs nuevas; un enlace viejo vence a los 5 minutos.'] }
      ],
      code: {
        ref: 'gateway/src/reclamos/evidence-storage.service.ts',
        start: 114,
        hl: [118, 119, 127, 129],
        text: [
          '  async createDownloadUrl(',
          "    evidence: Pick<StoredEvidence, 'objectKey' | 'nombreArchivo'>,",
          '  ): Promise<string> {',
          '    const { client, bucket } = this.getStorage();',
          "    if (!evidence.objectKey.startsWith('evidencias/') || evidence.objectKey.includes('..')) {",
          "      throw new BadRequestException('La referencia de evidencia no es valida.');",
          '    }',
          '',
          '    return getSignedUrl(',
          '      client,',
          '      new GetObjectCommand({',
          '        Bucket: bucket,',
          '        Key: evidence.objectKey,',
          '        ResponseContentDisposition: `attachment; filename="${evidence.nombreArchivo}"`,',
          '      }),',
          '      { expiresIn: this.signedUrlTtlSeconds },',
          '    );',
          '  }'
        ].join('\n'),
        caption: '`signedUrlTtlSeconds = 300` (`:48`). El bucket sigue privado y cada acceso es temporal.'
      },
      notes: {
        say: 'La evidencia se guarda por referencia y se lee por URL firmada. Así el bucket nunca es público y un enlace filtrado deja de servir en cinco minutos.',
        points: ['La firma se hace en el gateway, que tiene las credenciales.', 'ms-routing nunca conoce URLs.'],
        q: '¿Por qué no guardar la URL directamente?',
        a: 'Porque una URL firmada vence y una pública expondría el bucket. Guardamos la clave estable y firmamos en cada lectura.',
        transition: 'Pasamos al lado administrativo: el historial.'
      }
    },
    {
      id: 'c3-historial',
      title: 'Historial del reclamo',
      perSlide: 3,
      lead: 'El operador abre el detalle y el panel pide, en paralelo, el reclamo y su historial. El historial es la tabla append-only `HistorialAccion` de ms-reclamos, ordenada por fecha. Esta es la única de las acciones administrativas con proxy de Next.',
      source: 'admin-dashboard/src/components/reclamos-panel.tsx · admin-dashboard/src/app/api/reclamos/[id]/history · gateway/src/reclamos · ms-reclamos/src/reclamos',
      steps: [
        { title: 'Detalle', service: 'admin', ref: ['admin-dashboard/src/components/reclamos-panel.tsx:231-249', 'admin-dashboard/src/services/reclamos.service.ts:130-136'], sig: 'handleViewDetails(id) → Promise.all([getReclamoById(id), getHistory(id)])', does: ['Si falla: «No se pudo cargar el detalle.» o el mensaje del servidor.'] },
        { title: 'BFF', service: 'admin', ref: 'admin-dashboard/src/app/api/reclamos/[id]/history/route.ts:3-9', sig: 'GET → proxyGatewayAuth(request, `/api/reclamos/${id}/history`, "GET")', does: ['Existe y reenvía la cookie.'] },
        { title: 'Gateway', service: 'gateway', ref: ['gateway/src/reclamos/reclamos.controller.ts:126-140', 'gateway/src/reclamos/reclamos.controller.ts:277-298', 'gateway/src/reclamos/reclamos.service.ts:329-331'], sig: "@Roles('ADMIN','AGENT') @Permissions('VIEW_RECLAMOS') · ParseUUIDPipe v4 → send('reclamos.history', { id, ...scope })", does: ['`getTerritorialScope`: un ADMIN sin municipio ve todo; un usuario sin municipio o un AGENT sin área reciben 403.', 'Timeout de 10 s (`reclamos.service.ts:369`).'] },
        { title: 'ms-reclamos', service: 'ms-reclamos', ref: ['ms-reclamos/src/reclamos/reclamos.controller.ts:81-85', 'ms-reclamos/src/reclamos/reclamos.service.ts:303-320'], sig: "getHistory(id, scope) → historialAccion.findMany({ where: { reclamoId }, orderBy: { creadoEn: 'asc' } })", does: ['Fuera del alcance: `NotFoundException` «No se encontró reclamo con id=…».'] },
        { title: 'Render', service: 'admin', ref: ['admin-dashboard/src/components/reclamos-panel.tsx:44-54', 'admin-dashboard/src/components/reclamos-panel.tsx:639-671'], sig: 'HISTORY_ACTION_LABELS[accion] · Actor: origen === "citizen" ? "Ciudadano" : actorId || origen', does: ['Muestra fecha `es-AR`, estado anterior → nuevo, la respuesta del ciudadano y el motivo.', 'El actor aparece como UUID: no se resuelve el nombre.'] },
        { title: 'Lo que no se ve', service: 'ms-routing', ref: 'ms-routing/src/routing/routing.service.ts:346-348', sig: 'getPlan → routingActionHistory.findMany({ where: { planId } })', does: ['`intervention.registered` y `evidence.attached` no llevan `planId`: el historial de routing no lo expone ningún endpoint.'] }
      ],
      notes: {
        say: 'El historial del reclamo es la trazabilidad que ve el operador: quién hizo qué, desde dónde y con qué estado. Las acciones de campo aparecen ahí porque ms-routing escribe por medio de `reclamos.update`.',
        points: ['Append-only: nunca se edita ni se borra una entrada.', 'El historial propio de ms-routing queda escrito, pero hoy no se consulta.'],
        q: '¿Se puede reconstruir qué pasó con un reclamo?',
        a: 'Sí, desde `HistorialAccion`: cada creación, cambio de estado, revisión, nueva visita, cierre, reapertura y respuesta del ciudadano deja una entrada con origen, actor y estados. El detalle fino de la ruta está en `RoutingActionHistory`, que hoy solo se consulta en la base.',
        transition: 'Las acciones del operador.'
      }
    },
    {
      id: 'c3-acciones-ui',
      title: 'Acciones del operador en la bandeja',
      perSlide: 3,
      lead: 'Con permiso de gestión, cada tarjeta ofrece «Revisar resolución» y «Cerrar reclamo» si está `resuelto`, y «Solicitar nueva visita» si no está `cerrado`. Las tres abren un panel con nota obligatoria. **Hoy fallan antes de llegar al gateway.**',
      source: 'admin-dashboard/src/components/reclamos-panel.tsx · admin-dashboard/src/services/reclamos.service.ts · admin-dashboard/src/app/api/reclamos · admin-dashboard/src/lib/api-client.ts',
      steps: [
        { title: 'Quién puede', service: 'admin', ref: ['admin-dashboard/src/components/reclamos-panel.tsx:65', 'admin-dashboard/src/components/admin-dashboard.tsx:155'], sig: 'canManage = hasPermission("MANAGE_RECLAMOS") || hasRole("ADMIN")', does: ['Un OFFICIAL con `VIEW_RECLAMOS` ve la bandeja; con `MANAGE_RECLAMOS` vería los botones, pero el gateway solo admite `ADMIN` y `AGENT`: 403.'] },
        { title: 'Botones', service: 'admin', ref: 'admin-dashboard/src/components/reclamos-panel.tsx:496-523', sig: 'estado === "resuelto" → «Revisar resolución» · «Cerrar reclamo» · estado !== "cerrado" → «Solicitar nueva visita»', does: ['La UI sugiere el orden, pero el backend no exige el estado actual.'] },
        { title: 'Panel inline', service: 'admin', ref: ['admin-dashboard/src/components/reclamos-panel.tsx:526-575', 'admin-dashboard/src/components/reclamos-panel.tsx:251-255'], sig: '<select aprobada|rechazada> · <textarea placeholder="Motivo o comentario obligatorio"> · «Confirmar»', does: ['Arranca en `aprobada`; «Confirmar» se deshabilita con la nota vacía.'] },
        { title: 'Envío', service: 'admin', ref: ['admin-dashboard/src/components/reclamos-panel.tsx:262-299', 'admin-dashboard/src/services/reclamos.service.ts:138-163'], sig: 'POST /api/reclamos/:id/resolution-review { resultado, comentario } · /new-visit { motivo } · /close { motivo }', does: ['Avisos de éxito: «Revisión de resolución registrada.», «Nueva visita solicitada.», «Reclamo cerrado administrativamente.»', 'La UI nunca manda `programadaEn`.'] },
        { title: 'Falta el proxy', service: 'admin', ref: ['admin-dashboard/src/app/api/reclamos/[id]/route.ts:1-17', 'admin-dashboard/src/lib/api-client.ts:59-62'], sig: 'app/api/reclamos/[id]/ solo tiene route.ts (GET/PATCH/DELETE) y history/route.ts', does: ['Next responde **404** con HTML; `response.json()` falla y `apiFetch` lanza «Request failed».', 'El panel muestra «Request failed»: el pedido nunca llega al gateway.'] }
      ],
      notes: {
        say: 'Acá tengo que marcar un hallazgo concreto: la interfaz y el backend de estas tres acciones existen, pero falta la pieza del medio, los route handlers de Next. Con tres archivos de cinco líneas, como el de historial, queda conectado.',
        points: ['El backend se puede probar directo contra el gateway.', 'Es un problema de integración, no de diseño.'],
        q: '¿Entonces hoy no se puede cerrar un reclamo?',
        a: 'Desde la bandeja, por «Cerrar reclamo», no: Next devuelve 404. Sí se puede llamar al gateway directamente, y el formulario de edición permite poner `cerrado` con el PATCH, que sí tiene proxy pero saltea la revisión.',
        transition: 'Veamos el backend de cada acción, empezando por la revisión.'
      }
    },
    {
      id: 'c3-revision',
      title: 'Revisión de la resolución',
      perSlide: 3,
      lead: 'La revisión registra un veredicto sobre el trabajo: `aprobada` o `rechazada`. Si se rechaza, el reclamo vuelve a `en_proceso`; si se aprueba, el estado no cambia, pero queda la revisión que habilita el cierre.',
      source: 'gateway/src/reclamos · ms-reclamos/src/reclamos',
      steps: [
        { title: 'Gateway', service: 'gateway', ref: ['gateway/src/reclamos/reclamos.controller.ts:142-155', 'gateway/src/reclamos/reclamos.service.ts:333-338'], sig: "@Roles('ADMIN','AGENT') @Permissions('MANAGE_RECLAMOS') · @Body() data: Omit<ReviewResolutionDto, 'reclamoId' | 'actorId'>", does: ['Arma `{ ...data, reclamoId: id, actorId: userId }` + alcance → `reclamos.resolution.review`.', '`Omit<>` es `Object` en runtime: el `ValidationPipe` del gateway **no valida** el body.'] },
        { title: 'DTO de ms-reclamos', service: 'ms-reclamos', ref: ['ms-reclamos/src/reclamos/reclamos.controller.ts:87-90', 'ms-reclamos/src/reclamos/dto/review-resolution.dto.ts:4-18'], sig: "reclamoId @IsUUID('4') · resultado @IsIn(['aprobada','rechazada']) · comentario? ≤ 2000 · actorId @IsUUID('4')", does: ['La validación real ocurre acá.'] },
        { title: 'Transacción', service: 'ms-reclamos', ref: 'ms-reclamos/src/reclamos/reclamos.service.ts:482-515', sig: "findScopedReclamo → tx.revisionResolucion.create · reclamo.update(rechazada ? { estado: 'en_proceso' } : {}) · historial 'resolution.reviewed'", does: ['El historial lleva `referenciaId` = id de la revisión y `metadata: { resultado }`.'] },
        { title: 'Evento condicional', service: 'ms-reclamos', ref: 'ms-reclamos/src/reclamos/reclamos.service.ts:516-519', sig: 'if (result.reclamo.estado !== reclamo.estado) publishStatusChanged(…)', does: ['Solo la rechazada notifica (`en_proceso`).'] },
        { title: 'Sin matriz de transiciones', service: 'ms-reclamos', ref: 'ms-reclamos/src/reclamos/reclamos.service.ts:482-497', sig: 'no consulta el estado actual', does: ['Se puede revisar un reclamo en cualquier estado: una rechazada sobre uno `cerrado` lo reabre.'] }
      ],
      code: {
        ref: 'ms-reclamos/src/reclamos/reclamos.service.ts',
        start: 485,
        hl: [486, 497, 516, 517],
        text: [
          '    const result = await this.prisma.$transaction(async (tx) => {',
          '      const review = await tx.revisionResolucion.create({',
          '        data: {',
          '          reclamoId: payload.reclamoId,',
          '          resultado: payload.resultado,',
          '          actorId: payload.actorId,',
          '          comentario: payload.comentario,',
          '        },',
          '      });',
          '',
          '      const updated = await tx.reclamo.update({',
          '        where: { id: payload.reclamoId },',
          "        data: payload.resultado === 'rechazada' ? { estado: 'en_proceso' } : {},",
          '      });',
          '⋮516',
          '    if (result.reclamo.estado !== reclamo.estado) {',
          '      await this.publishStatusChanged(result.reclamo, payload.actorId);',
          '    }'
        ].join('\n'),
        caption: 'La revisión es una entidad propia (`RevisionResolucion`): no se pisa, se acumula. El cierre consulta la más reciente.'
      },
      notes: {
        say: 'Separamos «el agente dice que lo resolvió» de «el municipio lo da por bueno». La revisión es ese segundo paso y queda guardada como entidad.',
        points: ['Una rechazada devuelve el reclamo a trabajo.', 'Una aprobada no cambia el estado: habilita el cierre.'],
        q: '¿Por qué la aprobada no pasa el reclamo a cerrado?',
        a: 'Porque revisar y cerrar son dos decisiones distintas, con motivo propio cada una. El cierre verifica que la última revisión sea aprobada y enlaza las dos en el historial con `referenciaId`.',
        transition: 'Si hace falta volver, nueva visita.'
      }
    },
    {
      id: 'c3-nueva-visita',
      title: 'Nueva visita',
      perSlide: 3,
      lead: 'Solicitar una nueva visita crea un registro `NuevaVisita` y devuelve el reclamo a `en_proceso`. Lo que **no** hace es volver a ponerlo a disposición de la planificación: su asignación en ms-routing sigue `assigned`.',
      source: 'gateway/src/reclamos · ms-reclamos/src/reclamos · ms-routing/src/routing/routing.service.ts',
      steps: [
        { title: 'Gateway', service: 'gateway', ref: ['gateway/src/reclamos/reclamos.controller.ts:157-170', 'gateway/src/reclamos/reclamos.service.ts:340-345'], sig: "POST /api/reclamos/:id/new-visit → send('reclamos.new-visit.request', { ...data, reclamoId, actorId, ...scope })", does: ['Mismos roles, permiso y `Omit<>` sin validar que la revisión.'] },
        { title: 'DTO', service: 'ms-reclamos', ref: ['ms-reclamos/src/reclamos/reclamos.controller.ts:92-95', 'ms-reclamos/src/reclamos/dto/request-new-visit.dto.ts:10-24'], sig: "motivo ≤ 2000 · programadaEn? @IsDateString · actorId @IsUUID('4')", does: ['`motivo` no tiene `@IsNotEmpty`: la nota obligatoria la exige solo la UI.'] },
        { title: 'Transacción', service: 'ms-reclamos', ref: 'ms-reclamos/src/reclamos/reclamos.service.ts:522-561', sig: "tx.nuevaVisita.create({ reclamoId, actorId, motivo, programadaEn }) · reclamo → 'en_proceso' · historial 'new_visit.requested'", does: ['`NuevaVisita.estado` arranca en «solicitada» y ningún código lo cambia.', 'Se permite en cualquier estado, incluso `cerrado` (vía API).'] },
        { title: 'La asignación sigue tomada', service: 'ms-routing', ref: ['ms-routing/src/routing/routing.service.ts:534-554', 'ms-routing/src/routing/routing.service.ts:597-608'], sig: "confirmPlan → routingClaimAllocation.upsert({ state: 'assigned' }) · deletePlan solo libera 'reserved'", does: ['Ningún código devuelve un `assigned` a `available`.'] },
        { title: 'Excluido al generar', service: 'ms-routing', ref: ['ms-routing/src/routing/routing.service.ts:1156-1166', 'ms-routing/src/routing/routing.service.ts:1534-1548'], sig: 'forcePersist ? getBlockedClaimIds() : new Set()', does: ['Aparece en las simulaciones, pero ningún plan generado lo vuelve a incluir.'] }
      ],
      code: {
        ref: 'ms-routing/src/routing/routing.service.ts',
        start: 1534,
        hl: [1538, 1546],
        text: [
          '  private async getBlockedClaimIds(): Promise<Set<string>> {',
          '    const rows = await this.prisma.routingClaimAllocation.findMany({',
          '      where: {',
          '        OR: [',
          "          { state: 'assigned' },",
          '          {',
          "            state: 'reserved',",
          '            expiresAt: { gt: new Date() },',
          '          },',
          '        ],',
          '      },',
          '      select: { claimId: true },',
          '    });',
          '    return new Set(rows.map((r) => r.claimId));',
          '  }'
        ].join('\n'),
        caption: 'Un reclamo con asignación `assigned` queda bloqueado para siempre: «replanificable» no se cumple con el código actual.'
      },
      notes: {
        say: 'La nueva visita queda registrada y el reclamo vuelve a trabajo, pero honestamente el circuito no se cierra: ms-routing no se entera y sigue considerándolo asignado.',
        points: ['Falta liberar la asignación ante `requiere_nueva_visita` o `new_visit.requested`.', 'También vale para una reapertura.'],
        q: '¿Un reclamo con nueva visita entra en el próximo plan?',
        a: 'No. Queda `en_proceso` y se ve en las simulaciones, pero `getBlockedClaimIds` lo excluye al generar porque su `RoutingClaimAllocation` sigue `assigned`. Liberarla es trabajo pendiente.',
        transition: 'El cierre.'
      }
    },
    {
      id: 'c3-cierre',
      title: 'Cierre condicionado',
      perSlide: 3,
      lead: '`reclamos.close` es la única puerta «formal» a `cerrado`: busca la revisión más reciente y, si no existe o no es `aprobada`, responde 409. Si pasa, cierra y enlaza el cierre con esa revisión.',
      source: 'gateway/src/reclamos · ms-reclamos/src/reclamos',
      steps: [
        { title: 'Gateway', service: 'gateway', ref: ['gateway/src/reclamos/reclamos.controller.ts:172-185', 'gateway/src/reclamos/reclamos.service.ts:347-349'], sig: "POST /api/reclamos/:id/close → send('reclamos.close', { motivo, reclamoId, actorId, ...scope })", does: ['`ADMIN` o `AGENT` con `MANAGE_RECLAMOS`.'] },
        { title: 'DTO', service: 'ms-reclamos', ref: ['ms-reclamos/src/reclamos/reclamos.controller.ts:97-100', 'ms-reclamos/src/reclamos/dto/close-reclamo.dto.ts:4-14'], sig: "reclamoId @IsUUID('4') · motivo ≤ 2000 · actorId @IsUUID('4')", does: [] },
        { title: 'Regla de la revisión', service: 'ms-reclamos', ref: 'ms-reclamos/src/reclamos/reclamos.service.ts:563-576', sig: "revisionResolucion.findFirst({ where: { reclamoId }, orderBy: { creadaEn: 'desc' } }) → resultado !== 'aprobada' ⇒ 409", does: ['409 «El reclamo requiere una revision de resolucion aprobada antes del cierre».'] },
        { title: 'Transacción', service: 'ms-reclamos', ref: 'ms-reclamos/src/reclamos/reclamos.service.ts:578-598', sig: "tx.reclamo.update({ estado: 'cerrado' }) + historial 'claim.closed' (referenciaId: latestReview.id)", does: ['El cierre queda enlazado con la revisión que lo habilitó.'] },
        { title: 'Evento', service: 'ms-notifications', ref: 'ms-reclamos/src/reclamos/reclamos.service.ts:599-601', sig: 'publishStatusChanged → newStatus: cerrado', does: ['`cerrado` está entre los estados que se notifican por defecto.'] },
        { title: 'Lo que no verifica', service: 'ms-reclamos', ref: 'ms-reclamos/src/reclamos/reclamos.service.ts:563-576', sig: 'no consulta el estado actual', does: ['Aprobada → nueva visita (`en_proceso`) → cerrar se permite: la última revisión sigue siendo la aprobada.'] }
      ],
      code: {
        ref: 'ms-reclamos/src/reclamos/reclamos.service.ts',
        start: 566,
        hl: [571, 573, 581],
        text: [
          '    const latestReview = await this.prisma.revisionResolucion.findFirst({',
          '      where: { reclamoId: payload.reclamoId },',
          "      orderBy: { creadaEn: 'desc' },",
          '    });',
          '',
          "    if (!latestReview || latestReview.resultado !== 'aprobada') {",
          '      throw new HttpException(',
          "        'El reclamo requiere una revision de resolucion aprobada antes del cierre',",
          '        HttpStatus.CONFLICT,',
          '      );',
          '    }',
          '',
          '    const updated = await this.prisma.$transaction(async (tx) => {',
          '      const updated = await tx.reclamo.update({',
          '        where: { id: payload.reclamoId },',
          "        data: { estado: 'cerrado' },",
          '      });'
        ].join('\n'),
        caption: 'Mira la **última** revisión: una aprobada seguida de una rechazada impide el cierre.'
      },
      notes: {
        say: 'El cierre administrativo tiene una regla de negocio explícita: sin una revisión aprobada, no se cierra. Y queda enlazado a esa revisión en el historial.',
        points: ['Regla del lado del dueño de los datos, no de la UI.', 'El 409 llega al cliente como 502 (fase de errores).'],
        q: '¿Qué pasa si se intenta cerrar sin revisión?',
        a: 'ms-reclamos lanza 409 con el mensaje de la regla. Como es una `HttpException` dentro de un microservicio, el filtro de Nest la convierte en «Internal server error» y el gateway responde 502. La regla funciona; el mensaje se pierde.',
        transition: 'Hay un atajo que saltea esta regla.'
      }
    },
    {
      id: 'c3-bypass',
      title: 'El atajo del PATCH',
      perSlide: 3,
      lead: 'El formulario de edición genérico de la bandeja ofrece **todos** los estados, incluido `cerrado`, y usa `PATCH /api/reclamos/:id`, que sí tiene proxy. Termina en el mismo `reclamos.update` y no consulta ninguna revisión.',
      source: 'admin-dashboard/src/components/reclamos-panel.tsx · admin-dashboard/src/app/api/reclamos/[id] · gateway/src/reclamos · ms-reclamos/src/reclamos',
      steps: [
        { title: 'Formulario de edición', service: 'admin', ref: ['admin-dashboard/src/components/reclamos-panel.tsx:19', 'admin-dashboard/src/components/reclamos-panel.tsx:689-707'], sig: 'ALL_ESTADOS = Object.keys(ESTADO_LABELS) → <select> con los cinco estados', does: ['La UI no restringe a qué estado se puede pasar.'] },
        { title: 'Guardar', service: 'admin', ref: ['admin-dashboard/src/components/reclamos-panel.tsx:196-216', 'admin-dashboard/src/app/api/reclamos/[id]/route.ts:11-17'], sig: 'handleSave → updateReclamo(id, { estado, prioridad, observaciones }) → PATCH (proxy existente)', does: ['No manda `actorId`: el historial queda sin actor y el panel muestra «Actor: reclamos».', '`observaciones` reemplaza la última línea que escribió routing.'] },
        { title: 'Gateway', service: 'gateway', ref: ['gateway/src/reclamos/reclamos.controller.ts:226-247', 'gateway/src/reclamos/dto/update-reclamo.dto.ts:104-114', 'gateway/src/reclamos/reclamos.service.ts:351-357'], sig: "update(id, data: UpdateReclamoDto, scope) → send('reclamos.update', { id, data, ...scope })", does: ['Acá sí hay un DTO real que se valida.', 'Acepta `actorId`, `origen` y `referenciaId` del cliente y **no los pisa**.'] },
        { title: 'ms-reclamos', service: 'ms-reclamos', ref: 'ms-reclamos/src/reclamos/reclamos.service.ts:605-674', sig: "update: sin consultar RevisionResolucion → historial 'claim.status_changed'", does: ['Pasa a `cerrado` sin revisión; el historial dice `claim.status_changed`, no `claim.closed`.', 'Un cliente podría escribir un `actorId` u `origen` arbitrarios en el historial.'] }
      ],
      code: {
        ref: 'ms-reclamos/src/reclamos/dto/update-reclamo.dto.ts',
        start: 68,
        hl: [69, 72, 85, 89, 93],
        text: [
          '  @IsOptional()',
          "  @IsIn(['pendiente', 'en_proceso', 'resuelto', 'rechazado', 'cerrado'], {",
          "    message: 'estado no valido',",
          '  })',
          "  estado?: 'pendiente' | 'en_proceso' | 'resuelto' | 'rechazado' | 'cerrado';",
          '⋮83',
          '  @IsOptional()',
          '  @IsString()',
          '  actorId?: string;',
          '',
          '  @IsOptional()',
          '  @IsString()',
          '  origen?: string;',
          '',
          '  @IsOptional()',
          '  @IsString()',
          '  referenciaId?: string;'
        ].join('\n'),
        caption: 'El mismo comando sirve a ms-routing (que necesita `origen` y `referenciaId`) y al PATCH del panel: por eso acepta cualquier estado y cualquier origen.'
      },
      notes: {
        say: 'Hay dos caminos a `cerrado`: el formal, con revisión, y el PATCH genérico, sin ella. Es una deuda que reconocemos; la corrección es que el PATCH no acepte `cerrado` o que delegue en `close`.',
        points: ['El gateway debería imponer `actorId` también en el PATCH.', 'Una matriz de transiciones en ms-reclamos cerraría ambos huecos.'],
        q: '¿Se puede cerrar un reclamo sin revisión?',
        a: 'Sí, por el PATCH: el formulario de edición permite elegir `cerrado` y `reclamos.update` no consulta revisiones. Queda registrado como `claim.status_changed` con origen `reclamos`.',
        transition: 'Y si hay que reabrir.'
      }
    },
    {
      id: 'c3-reapertura',
      title: 'Reapertura y respuesta del ciudadano',
      perSlide: 3,
      lead: 'Un reclamo vuelve a `en_proceso` por tres caminos: el ciudadano disconforme, el ciudadano que pide reabrir (los dos por WhatsApp, vía ms-ai) y `reclamos.reopen`, que existe en ms-reclamos pero no tiene endpoint.',
      source: 'ms-reclamos/src/reclamos · ms-ai/src/conversation/conversation-state-support.service.ts · ms-notifications',
      steps: [
        { title: 'reclamos.reopen', service: 'ms-reclamos', ref: ['ms-reclamos/src/reclamos/reclamos.controller.ts:71-74', 'ms-reclamos/src/reclamos/dto/reopen-reclamo.dto.ts:3-14'], sig: 'reopen(payload: ReopenReclamoDto, actorRoles = [])', does: ['No hay endpoint en el gateway ni botón en la UI: solo lo invoca `citizenReopen`.', 'El DTO no hereda el alcance territorial y `actorId` es opcional.'] },
        { title: 'Transacción', service: 'ms-reclamos', ref: 'ms-reclamos/src/reclamos/reclamos.service.ts:424-464', sig: "findUnique (sin alcance) → tx.reapertura.create · reclamo → 'en_proceso' · historial 'claim.reopened'", does: ['404 «Reclamo no encontrado».', '`origen: \'citizen\'` está fijo en el código, aunque lo invocara un administrador.'] },
        { title: 'Ciudadano: respuesta', service: 'ms-ai', ref: ['ms-ai/src/conversation/conversation-state-support.service.ts:387', 'ms-reclamos/src/reclamos/reclamos.controller.ts:66-69', 'ms-reclamos/src/reclamos/reclamos.service.ts:377-422'], sig: "send('reclamos.citizen.response', { tipo: 'confirmada' | 'disconforme', … })", does: ['`disconforme` pasa el reclamo a `en_proceso` (`:402`); queda el historial `citizen.response`.'] },
        { title: 'Ciudadano: reapertura', service: 'ms-ai', ref: ['ms-ai/src/conversation/conversation-state-support.service.ts:404', 'ms-reclamos/src/reclamos/reclamos.service.ts:466-480'], sig: "send('reclamos.citizen.reopen') → citizenReopen → reopen({ reclamoId, motivo }, ['CITIZEN'])", does: ['Busca el reclamo por `trackingCode` + `contactKey`; si no lo encuentra, `not_found`.'] },
        { title: 'Sin aviso al ciudadano', service: 'ms-notifications', ref: 'ms-notifications/src/notifications/notifications.service.ts:32-34', sig: "event.actor.roles?.includes('CITIZEN') → skipped", does: ['El ciudadano no recibe un aviso del cambio que él mismo pidió.'] }
      ],
      code: {
        ref: 'ms-reclamos/src/reclamos/reclamos.service.ts',
        start: 424,
        hl: [425, 440, 446],
        text: [
          '  async reopen(payload: ReopenReclamoDto, actorRoles: string[] = []) {',
          '    const reclamo = await this.prisma.reclamo.findUnique({',
          '      where: { id: payload.reclamoId },',
          '    });',
          "    if (!reclamo) throw new NotFoundException('Reclamo no encontrado');",
          '⋮438',
          '      const updated = await tx.reclamo.update({',
          '        where: { id: reclamo.id },',
          "        data: { estado: 'en_proceso' },",
          '      });',
          '      await tx.historialAccion.create({',
          '        data: {',
          '          reclamoId: reclamo.id,',
          "          accion: 'claim.reopened',",
          "          origen: 'citizen',",
          '          actorId: payload.actorId,'
        ].join('\n'),
        caption: '`findUnique` sin alcance y `origen` fijo: pensado para el ciudadano. Exponerlo a operadores requeriría scope y origen variable.'
      },
      notes: {
        say: 'La reapertura hoy es un camino del ciudadano: si está disconforme o pide reabrir por WhatsApp, el reclamo vuelve a trabajo. Existe el handler genérico, pero no está expuesto.',
        points: ['El evento lleva `roles: [CITIZEN]` y no genera un aviso redundante.', 'La reapertura tampoco libera la asignación en ms-routing.'],
        q: '¿Un operador puede reabrir un reclamo cerrado?',
        a: 'No hay un botón ni un endpoint de reapertura. En la práctica se puede con una revisión rechazada o una nueva visita (vía API), o con el PATCH, porque ninguna de esas operaciones verifica el estado actual.',
        transition: 'Cierro con cómo viajan los errores.'
      }
    },
    {
      id: 'c3-errores-rpc',
      title: 'Cómo viajan los errores',
      perSlide: 3,
      lead: 'Los microservicios lanzan `HttpException` con códigos precisos (400, 403, 404, 409), pero por NATS solo sobrevive una `RpcException`. El resto llega al gateway como «Internal server error» y se responde 502.',
      source: 'ms-reclamos/node_modules/@nestjs/microservices/exceptions/base-rpc-exception-filter.js · gateway/src/routing/routing.service.ts · gateway/src/reclamos/reclamos.service.ts',
      steps: [
        { title: 'Filtro RPC de Nest', service: 'ms-reclamos', ref: 'ms-reclamos/node_modules/@nestjs/microservices/exceptions/base-rpc-exception-filter.js:13-29', sig: "!(exception instanceof RpcException) → { status: 'error', message: 'Internal server error' }", does: ['Ni ms-routing ni ms-reclamos registran un filtro global: aplica el de Nest (v11.1.19).', 'La única `RpcException` de los dos servicios es la de la falla de sincronización (`ms-routing … routing.service.ts:1028`).'] },
        { title: 'Gateway → routing', service: 'gateway', ref: 'gateway/src/routing/routing.service.ts:228-258', sig: "mapRpcError: statusCode → HttpException · 'no existe' | 'no hay' → 404 · resto → 502", does: ['El 409 «El trabajo ya fue registrado» llega como 502 «Internal server error».'] },
        { title: 'Gateway → reclamos', service: 'gateway', ref: 'gateway/src/reclamos/reclamos.service.ts:379-410', sig: "mapRpcError: statusCode → HttpException · 'no se encontr' → 404 · resto → 502", does: ['El 409 del cierre y el 404 de un reclamo inexistente también llegan como 502.'] },
        { title: 'Timeouts', service: 'gateway', ref: ['gateway/src/routing/routing.service.ts:218', 'gateway/src/reclamos/reclamos.service.ts:369', 'ms-routing/src/routing/routing.service.ts:1834', 'ms-reclamos/src/reclamos/reclamos.service.ts:803'], sig: 'gateway → routing 15 s · gateway → reclamos 10 s · routing → reclamos 12 s · emit 5 s', does: ['12 s < 15 s: la sincronización vence antes que la espera del gateway.'] },
        { title: 'Auditoría del error', service: 'ms-audit', ref: 'ms-routing/src/audit/audit-logging.interceptor.ts:27-29', sig: "catchError → outcome = 'error', errorCode = error.name → emit('audit.log', level: 'ERROR')", does: ['El código original se pierde en la respuesta, pero el nombre de la excepción queda en la auditoría.'] }
      ],
      code: {
        ref: 'gateway/src/reclamos/reclamos.service.ts',
        start: 379,
        hl: [388, 389, 392, 393, 396],
        text: [
          '  private mapRpcError(error: unknown): HttpException {',
          '    if (error instanceof HttpException) {',
          '      return error;',
          '    }',
          '',
          '    if (this.isRecord(error)) {',
          '      const statusCode = this.extractStatusCode(error);',
          '      const message = this.extractMessage(error);',
          '',
          '      if (statusCode) {',
          '        return new HttpException(message, statusCode);',
          '      }',
          '',
          "      if (message.toLowerCase().includes('no se encontr')) {",
          '        return new HttpException(message, HttpStatus.NOT_FOUND);',
          '      }',
          '',
          '      return new BadGatewayException(message);',
          '    }'
        ].join('\n'),
        caption: 'Con `{ status, message: "Internal server error" }` no hay `statusCode` ni texto reconocible: termina en `BadGatewayException`.'
      },
      notes: {
        say: 'Este es el hallazgo transversal más importante: las reglas funcionan, pero sus códigos HTTP no llegan al cliente. Lo verificamos ejecutando el filtro de Nest.',
        points: ['La corrección es un filtro global que convierta `HttpException` en `RpcException` con `statusCode`.', 'La falla de sincronización ya lo hace bien.'],
        q: '¿Por qué el cliente ve 502 cuando el error es del usuario?',
        a: 'Porque en un microservicio Nest solo serializa la `RpcException`; cualquier otra excepción se reemplaza por «Internal server error». El gateway no encuentra `statusCode` y responde 502. Un filtro global en cada microservicio lo resolvería.',
        transition: 'Paso a las referencias: endpoints, subjects y modelo.'
      }
    }
  ],

  tables: [
    {
      id: 'endpoints',
      title: 'Endpoints del CORE 3',
      subtitle: 'Todos pasan por `JwtAuthGuard` → `RolesGuard` → `PermissionsGuard`. El actor y el municipio salen del JWT.',
      columns: ['Método · ruta', 'Acceso', 'Subject NATS', 'Proxy Next'],
      mono: [0, 2],
      perSlide: 6,
      source: 'gateway/src/routing/routing.controller.ts · gateway/src/reclamos/reclamos.controller.ts · admin-dashboard/src/app/api',
      rows: [
        ['POST /api/routing/interventions', 'ADMIN, AGENT, OFFICIAL · `actorId`, `actorIsAdmin` y `performedBy` del JWT (`:265-287`)', 'routing.intervention.register', 'sí'],
        ['POST /api/routing/interventions/evidence', 'ADMIN, AGENT, OFFICIAL · multipart `evidencia`, 1 archivo ≤ 5 MB (`:289-315`)', 'routing.assigned-routes.list → routing.intervention.evidence.attach', 'sí'],
        ['GET /api/routing/assigned-routes', 'ADMIN, AGENT, OFFICIAL · `userId` del JWT; firma las evidencias (`:215-221`)', 'routing.assigned-routes.list', 'sí'],
        ['PUT /api/routing/routes/status', 'ADMIN, AGENT, OFFICIAL · el agente solo puede iniciar (`:243-263`)', 'routing.route.status.update', 'sí'],
        ['GET /api/reclamos/:id/history', 'ADMIN, AGENT + `VIEW_RECLAMOS` · UUID v4 y alcance territorial (`:126-140`)', 'reclamos.history', 'sí'],
        ['POST /api/reclamos/:id/resolution-review', 'ADMIN, AGENT + `MANAGE_RECLAMOS` · body `Omit<…>` sin validar en el gateway (`:142-155`)', 'reclamos.resolution.review', '**no**'],
        ['POST /api/reclamos/:id/new-visit', 'ADMIN, AGENT + `MANAGE_RECLAMOS` · ídem (`:157-170`)', 'reclamos.new-visit.request', '**no**'],
        ['POST /api/reclamos/:id/close', 'ADMIN, AGENT + `MANAGE_RECLAMOS` · ídem (`:172-185`)', 'reclamos.close', '**no**'],
        ['PATCH /api/reclamos/:id', 'ADMIN, AGENT + `MANAGE_RECLAMOS` · `UpdateReclamoDto` con `estado`, `actorId` y `origen` del cliente (`:226-247`)', 'reclamos.update', 'sí'],
        ['— reapertura administrativa', 'No hay endpoint ni UI', 'reclamos.reopen (solo en ms-reclamos)', '—'],
        ['— respuesta del ciudadano', 'Por WhatsApp, a través de ms-ai', 'reclamos.citizen.response · reclamos.citizen.reopen', '—']
      ],
      note: 'Sin proxy en Next, la llamada del panel da 404 y la UI muestra «Request failed». `OFFICIAL` opera rutas, pero no puede revisar, pedir nueva visita ni cerrar.',
      notes: { say: 'El agente usa cuatro endpoints de routing, y en todos el gateway le impone su identidad. Revisión, nueva visita y cierre están en el gateway, pero les falta el route handler de Next.', points: ['La evidencia hace dos llamadas NATS: primero comprueba que la intervención sea del usuario.', 'El PATCH genérico es el único que acepta un `estado` arbitrario.'] }
    },
    {
      id: 'subjects',
      title: 'Subjects NATS del CORE 3',
      subtitle: 'Request/reply (`send`) para los comandos; eventos (`emit`) para la notificación y la auditoría.',
      columns: ['Subject', 'Tipo', 'Productor', 'Consumidor'],
      mono: [0, 2, 3],
      perSlide: 7,
      source: 'gateway/src/routing/routing.service.ts · gateway/src/reclamos/reclamos.service.ts · ms-routing/src/routing · ms-reclamos/src/reclamos · ms-notifications · ms-audit',
      rows: [
        ['routing.intervention.register', 'send · 15 s', 'gateway routing.service.ts:100', 'ms-routing controller:100'],
        ['routing.intervention.evidence.attach', 'send · 15 s', 'gateway routing.service.ts:140', 'ms-routing controller:105'],
        ['routing.assigned-routes.list', 'send · 15 s', 'gateway :91 · :119 (chequeo de la evidencia)', 'ms-routing controller:90'],
        ['routing.route.status.update', 'send · 15 s', 'gateway :96', 'ms-routing controller:95'],
        ['reclamos.update', 'send · 12 s / 10 s', 'ms-routing routing.service.ts:1823 · :1850 · gateway reclamos.service.ts:356', 'ms-reclamos controller:102'],
        ['reclamos.history', 'send · 10 s', 'gateway reclamos.service.ts:330', 'ms-reclamos controller:81'],
        ['reclamos.resolution.review', 'send · 10 s', 'gateway reclamos.service.ts:337', 'ms-reclamos controller:87'],
        ['reclamos.new-visit.request', 'send · 10 s', 'gateway reclamos.service.ts:344', 'ms-reclamos controller:92'],
        ['reclamos.close', 'send · 10 s', 'gateway reclamos.service.ts:348', 'ms-reclamos controller:97'],
        ['reclamos.reopen', 'send', '— (ninguno)', 'ms-reclamos controller:71'],
        ['reclamos.citizen.response · citizen.reopen', 'send', 'ms-ai conversation-state-support.service.ts:387 / :404', 'ms-reclamos controller:66 / :76'],
        ['reclamos.v1.status.changed', '**emit** · 5 s', 'ms-reclamos reclamos.service.ts:802', 'ms-notifications controller:10'],
        ['audit.log', '**emit**', 'interceptores del gateway, ms-routing y ms-reclamos', 'ms-audit audit.controller.ts:13']
      ],
      note: 'Timeouts: 15 s del gateway a ms-routing (`routing.service.ts:218`), 10 s del gateway a ms-reclamos (`reclamos.service.ts:369`), 12 s de ms-routing a ms-reclamos y 5 s para publicar el evento (`reclamos.service.ts:803`).',
      notes: { say: 'ms-routing es cliente de ms-reclamos: le manda el comando `reclamos.update` dos veces, una por la intervención y otra por la evidencia. Lo único asíncrono es la notificación y la auditoría.', points: ['`reclamos.reopen` tiene consumidor, pero nadie lo produce.', 'El ciudadano entra por ms-ai, no por el gateway HTTP.'] }
    },
    {
      id: 'mapeo',
      title: 'Resultado de la intervención → parada → reclamo',
      subtitle: 'Dos funciones puras en ms-routing traducen el `result` del agente.',
      columns: ['result', 'Parada', 'Reclamo', 'Historial del reclamo', 'resolvedAt'],
      mono: [0, 1, 2],
      perSlide: 5,
      source: 'ms-routing/src/routing/routing.service.ts:1771-1801 · ms-reclamos/src/reclamos/reclamos.service.ts:612-659',
      rows: [
        ['resuelto', 'visitado', 'resuelto', '`claim.status_changed` · `origen: routing` · `referenciaId` = intervención', '`new Date()`'],
        ['no_resuelto', 'visitado', 'en_proceso', 'ídem', '`null`'],
        ['requiere_nueva_visita', 'reprogramado', 'en_proceso', 'ídem', '`null`'],
        ['no_corresponde', 'omitido', 'rechazado', 'ídem', '`null`'],
        ['(evidencia)', 'sin cambio', 'sin cambio: solo observaciones', '`claim.updated` · `referenciaId` = evidencia', 'sin cambio']
      ],
      note: 'Si el estado no cambia (por ejemplo `en_proceso → en_proceso`), igual se escribe `claim.status_changed`, pero no se emite el evento. La ruta pasa a `completed` cuando no queda ninguna parada `pendiente`, aunque las demás estén `reprogramado` u `omitido`.',
      notes: { say: 'Esta tabla resume el CORE 3: lo que elige el agente define el estado de la parada en ms-routing y el del reclamo en ms-reclamos.', points: ['`no_resuelto` deja la parada `visitado`: se fue, pero no se resolvió.', '`resolvedAt` solo se fija con `resuelto` y se limpia con cualquier otro estado.'] }
    },
    {
      id: 'operaciones',
      title: 'Quién fija cada estado del reclamo',
      subtitle: 'No hay matriz de transiciones: cada operación fija el destino sin mirar el origen.',
      columns: ['Operación', 'Destino', 'Precondición real', 'Dónde'],
      mono: [3],
      perSlide: 6,
      source: 'ms-reclamos/src/reclamos/reclamos.service.ts · ms-reclamos/src/reclamos/dto/update-reclamo.dto.ts',
      rows: [
        ['Intervención `resuelto`', '`resuelto`', 'ninguna sobre el estado previo', 'reclamos.service.ts:605-674'],
        ['Intervención `no_resuelto` o `requiere_nueva_visita`', '`en_proceso`', 'ninguna', 'reclamos.service.ts:605-674'],
        ['Intervención `no_corresponde`', '`rechazado`', 'ninguna', 'reclamos.service.ts:605-674'],
        ['Revisión `aprobada`', 'sin cambio', 'ninguna (no exige `resuelto`)', 'reclamos.service.ts:482-519'],
        ['Revisión `rechazada`', '`en_proceso`', 'ninguna: también desde `cerrado`', 'reclamos.service.ts:495-498'],
        ['Nueva visita', '`en_proceso`', 'ninguna', 'reclamos.service.ts:537-540'],
        ['Cierre', '`cerrado`', 'la **última** revisión es `aprobada`', 'reclamos.service.ts:566-582'],
        ['Reapertura (`reopen` · `citizen.reopen`)', '`en_proceso`', 'que el reclamo exista', 'reclamos.service.ts:428-441'],
        ['Respuesta ciudadana `disconforme`', '`en_proceso`', '`contactKey` + id o código de seguimiento', 'reclamos.service.ts:400-403'],
        ['Respuesta ciudadana `confirmada`', 'sin cambio', 'ídem', 'reclamos.service.ts:402'],
        ['`PATCH /api/reclamos/:id`', '**cualquiera de los 5**', 'ninguna; solo `@IsIn` sobre el valor', 'update-reclamo.dto.ts:69-72']
      ],
      notes: { say: 'Si el jurado pregunta qué impide pasar de cerrado a pendiente, la respuesta honesta es: solo el cierre tiene una regla. El resto de las operaciones fija su destino sin validar el origen.', points: ['La regla de cierre mira solo la última revisión.', 'El PATCH puede escribir `cerrado` sin revisión.'] }
    },
    {
      id: 'modelo',
      title: 'Modelo de datos del CORE 3',
      subtitle: 'Tres bases separadas: ms-routing, ms-reclamos y ms-notifications. No hay claves foráneas entre servicios.',
      columns: ['Modelo', 'Campos clave', 'Escrito por'],
      mono: [0],
      perSlide: 7,
      source: 'ms-routing/prisma/schema.prisma · ms-reclamos/prisma/schema.prisma · ms-notifications/prisma/schema.prisma',
      rows: [
        ['RoutingRoute', '`crewId` (= `userId` del agente), `status @default("assigned")`, `startedAt?`, `completedAt?`', 'inicio implícito y autocompletado'],
        ['RoutingStop', '`sequence`, `status @default("pendiente")`, `visitedAt?`, `reclamoId`', 'CAS `updateMany` + `update`'],
        ['RoutingIntervention', '`stopId @unique`, `reclamoId`, `result`, `observation?`, `performedBy?`, `performedAt`', '`upsert` en la transacción'],
        ['RoutingInterventionEvidence', '`tipo`, `nombreArchivo`, `urlArchivo` (**guarda la `objectKey`**), `descripcion?`', '`attachInterventionEvidence`'],
        ['RoutingActionHistory', '`action`, ids opcionales, `actorId?`, estados, `metadata` · **sin FK**', '`recordAction`'],
        ['RoutingClaimAllocation', '`claimId @unique`, `state`: queda `assigned` después de la intervención', 'CORE 2 (confirmar)'],
        ['Reclamo', '`estado ReclamoEstado @default(pendiente)`, `observaciones?` (se **sobrescribe**), `resolvedAt?`', '`update` y las operaciones de cierre'],
        ['HistorialAccion', '`accion`, `origen`, `actorId?`, `estadoAnterior?`, `estadoNuevo?`, `motivo?`, `referenciaId?` · **append-only**', 'cada operación, en su transacción'],
        ['RevisionResolucion', '`resultado` (`aprobada` · `rechazada`), `actorId?`, `comentario?`, `creadaEn`', '`reviewResolution`'],
        ['NuevaVisita', '`motivo`, `programadaEn?`, `estado @default("solicitada")`, que **nunca cambia**', '`requestNewVisit`'],
        ['Reapertura · RespuestaCiudadana', '`motivo`, `actorId?` · `tipo` (`confirmada` · `disconforme`), `comentario?`', '`reopen`, `citizenReopen` · `citizenResponse`'],
        ['Notification', '`idempotencyKey @id`, `claimId`, `channel`, `status` (`pending` · `sent` · `failed`), `attempts`, `lastError?`', 'consumidor de `status.changed`'],
        ['NotificationAttempt', '`attemptNumber`, `status`, `providerId?`, `errorMessage?` · `@@unique([notificationId, attemptNumber])`', 'bucle de reintentos']
      ],
      note: 'Todas las relaciones hijas de ms-routing usan `onDelete: Cascade`: borrar un plan borra las intervenciones y las evidencias, pero no los objetos en S3. «ClaimActionHistory» es solo el nombre de una migración; el modelo es `HistorialAccion`.',
      notes: { say: 'La intervención y su evidencia viven en ms-routing; el estado del reclamo y su historial, en ms-reclamos. Lo único que las une es el `reclamoId` y el `referenciaId` del historial.', points: ['`stopId @unique` garantiza una intervención por parada.', 'El historial del reclamo solo hace `create`.'] }
    },
    {
      id: 'config',
      title: 'Variables de entorno relevantes',
      subtitle: 'Nombres y uso; los valores se muestran como [REDACTED].',
      columns: ['Servicio', 'Variable', 'Uso'],
      mono: [1],
      perSlide: 10,
      source: 'gateway/src/reclamos/evidence-storage.service.ts · ms-notifications/src/notifications · admin-dashboard/src/lib',
      rows: [
        ['gateway', 'S3_ENDPOINT · S3_REGION · S3_BUCKET', '[REDACTED] · destino de las evidencias (`evidence-storage.service.ts:206-208`)'],
        ['gateway', 'S3_ACCESS_KEY_ID · S3_SECRET_ACCESS_KEY', '[REDACTED] · si falta alguna de las cinco: **503** «El almacenamiento de evidencias no esta configurado.» (`:209-219`)'],
        ['gateway', 'S3_FORCE_PATH_STYLE', '`true` para MinIO u otro servicio compatible (`:227-228`)'],
        ['gateway', 'JWT_ACCESS_SECRET', '[REDACTED] · de ahí salen el actor, los roles y el municipio'],
        ['ms-routing · ms-reclamos', 'DATABASE_URL · NATS_SERVERS', '[REDACTED] · dos bases separadas y el bus'],
        ['ms-notifications', 'NOTIFICATION_STATUSES', 'estados que se avisan; por defecto `en_proceso,resuelto,cerrado,rechazado` (`notifications.service.ts:22`)'],
        ['ms-notifications', 'NOTIFICATION_CHANNELS', 'orden de canales; por defecto `whatsapp,log` (`:125`)'],
        ['ms-notifications', 'NOTIFICATION_MAX_ATTEMPTS · NOTIFICATION_RETRY_BASE_MS', '3 intentos y espera `base × 2^(n-1)` con base 500 ms (`retry-policy.ts:5-15`)'],
        ['ms-notifications', 'META_WHATSAPP_*', '[REDACTED] · token, número y plantilla de WhatsApp (`whatsapp-channel.strategy.ts:13-26`)'],
        ['admin-dashboard', 'SMARTSERVICE_GATEWAY_URL', 'destino del BFF (`gateway-auth-proxy.ts:1`)']
      ],
      note: 'En el `.env` local del gateway no hay claves `S3_*` (solo en `.env.example`): sin ellas falla la subida y también `GET assigned-routes` cuando hay evidencias para firmar.',
      notes: { say: 'El CORE 3 depende de dos configuraciones externas: S3 para la evidencia y WhatsApp para el aviso. Sin S3, el agente no puede adjuntar evidencia; sin WhatsApp, la estrategia cae al canal log.', points: ['Las credenciales de S3 nunca llegan al navegador.', 'La URL de lectura es firmada y vence a los 300 s.'] }
    }
  ],

  stateMachines: [
    {
      id: 'parada',
      title: 'Estado de la parada al registrar la intervención',
      subtitle: '`RoutingStop.status`: el agente solo puede mover una parada `pendiente`, en orden y una sola vez.',
      width: 1000,
      height: 520,
      source: 'ms-routing/src/routing/routing.service.ts:881-952 · :1771-1787',
      nodes: [
        { id: 'pendiente', label: 'pendiente', sub: 'al generar el plan', x: 150, y: 260, w: 210, tone: 'start' },
        { id: 'visitado', label: 'visitado', sub: 'visitedAt = now', x: 690, y: 100, w: 210, tone: 'end' },
        { id: 'reprogramado', label: 'reprogramado', sub: 'visitedAt = now', x: 690, y: 260, w: 210 },
        { id: 'omitido', label: 'omitido', sub: 'visitedAt = now', x: 690, y: 420, w: 210, tone: 'bad' }
      ],
      edges: [
        { from: 'pendiente', to: 'visitado', label: 'resuelto · no_resuelto', lx: -40, ly: -22 },
        { from: 'pendiente', to: 'reprogramado', label: 'requiere_nueva_visita', ly: -10 },
        { from: 'pendiente', to: 'omitido', label: 'no_corresponde', lx: -40, ly: 30 },
        { from: 'visitado', to: 'omitido', label: 'ADMIN re-registra\n(upsert, cualquier\nresultado)', dashed: true, curve: -220, lx: 45 }
      ],
      list: [
        { title: 'Orden y CAS', text: 'Para un no admin: ninguna parada anterior pendiente y `updateMany where { status: pendiente }` con `count === 1`.', ref: 'ms-routing/src/routing/routing.service.ts:899-919' },
        { title: 'Mapeo', text: '`resolveStopStatusByIntervention` traduce el `result` del agente.', ref: 'ms-routing/src/routing/routing.service.ts:1771-1787' },
        { title: 'Fin de la ruta', text: 'Sin paradas `pendiente`, la ruta pasa a `completed`: `reprogramado` y `omitido` cuentan como terminadas.', ref: 'ms-routing/src/routing/routing.service.ts:975-995' },
        { title: 'ADMIN', text: 'Sin orden ni CAS: el `upsert` pisa la intervención y vuelve a sincronizar el reclamo.', ref: 'ms-routing/src/routing/routing.service.ts:922-944' }
      ],
      notes: { say: 'La parada tiene un solo movimiento para el agente: de pendiente a uno de tres estados finales. El compare-and-set garantiza que ese movimiento ocurra una sola vez.', points: ['La línea punteada es la corrección administrativa: no deja rastro de la intervención anterior, salvo en el historial de routing.', '`visitedAt` se escribe en los tres casos.'] }
    },
    {
      id: 'reclamo',
      title: 'Ciclo de vida del reclamo en el CORE 3',
      subtitle: '`Reclamo.estado` en ms-reclamos. Solo el cierre tiene una precondición; la línea punteada es el atajo del PATCH.',
      width: 1000,
      height: 520,
      source: 'ms-reclamos/src/reclamos/reclamos.service.ts:377-674 · ms-reclamos/prisma/schema.prisma:23-29',
      nodes: [
        { id: 'pendiente', label: 'pendiente', sub: 'al crearse', x: 130, y: 260, w: 180, tone: 'start' },
        { id: 'resuelto', label: 'resuelto', sub: 'resolvedAt = now', x: 500, y: 110, w: 200 },
        { id: 'en_proceso', label: 'en_proceso', sub: 'resolvedAt = null', x: 500, y: 410, w: 200 },
        { id: 'cerrado', label: 'cerrado', sub: 'exige revisión aprobada', x: 870, y: 110, w: 230, tone: 'end' },
        { id: 'rechazado', label: 'rechazado', sub: 'no_corresponde', x: 870, y: 410, w: 200, tone: 'bad' }
      ],
      edges: [
        { from: 'pendiente', to: 'resuelto', label: 'intervención\nresuelto', lx: -34, ly: -22 },
        { from: 'pendiente', to: 'en_proceso', label: 'no_resuelto ·\nrequiere_nueva_visita', lx: -40, ly: 30 },
        { from: 'en_proceso', to: 'resuelto', label: 'intervención\nresuelto', curve: 60, lx: 58 },
        { from: 'resuelto', to: 'en_proceso', label: 'revisión rechazada ·\nnueva visita ·\ndisconforme', curve: 60, lx: -78 },
        { from: 'resuelto', to: 'cerrado', label: 'cierre:\nrevisión aprobada', ly: -40 },
        { from: 'cerrado', to: 'en_proceso', label: 'reapertura ·\nrevisión rechazada', lx: 72, ly: 28 },
        { from: 'en_proceso', to: 'rechazado', label: 'no_corresponde\n(desde cualquier estado)', ly: 28 },
        { from: 'rechazado', to: 'cerrado', label: 'PATCH estado\n(sin revisión)', dashed: true, lx: 64 }
      ],
      list: [
        { title: 'Sin matriz', text: 'Cada operación fija el destino sin mirar el origen; el `@IsIn` solo valida el valor.', ref: 'ms-reclamos/src/reclamos/reclamos.service.ts:605-674' },
        { title: 'Cierre', text: 'La **última** `RevisionResolucion` tiene que ser `aprobada`; si no, 409.', ref: 'ms-reclamos/src/reclamos/reclamos.service.ts:563-576' },
        { title: 'Atajo', text: '`PATCH /api/reclamos/:id` acepta `estado: cerrado` desde cualquier estado.', ref: 'gateway/src/reclamos/reclamos.controller.ts:226-247' },
        { title: 'Reapertura', text: '`reclamos.reopen` no tiene endpoint; el ciudadano reabre por WhatsApp con `citizen.reopen`.', ref: 'ms-reclamos/src/reclamos/reclamos.service.ts:424-480' }
      ],
      notes: { say: 'El camino feliz es pendiente, resuelto y cerrado con una revisión aprobada. Si la revisión se rechaza o el ciudadano no está conforme, vuelve a en_proceso y espera otra intervención.', points: ['Una revisión aprobada no cambia el estado: habilita el cierre.', 'No hay transición inválida: cualquier operación puede ejecutarse en cualquier estado, salvo el cierre.'] }
    }
  ],

  patternsLead: 'Patrones con código concreto en el registro, la sincronización entre servicios, la evidencia y el cierre.',
  patterns: [
    { name: 'Concurrencia optimista (compare-and-set)', kind: 'Concurrencia', classes: "routingStop.updateMany({ where: { id, status: 'pendiente' } }) + count !== 1", ref: 'ms-routing/src/routing/routing.service.ts:913-919', why: 'De dos registros simultáneos de la misma parada, solo uno gana; el otro recibe 409, sin bloquear filas.' },
    { name: 'Unit of Work', kind: 'Persistencia', classes: 'prisma.$transaction en ms-routing (parada, intervención, ruta, historial) y en ms-reclamos (estado + historial)', ref: 'ms-routing/src/routing/routing.service.ts:898', why: 'Todo lo de un servicio se confirma junto o se revierte; un 409 adentro deshace la parada.' },
    { name: 'State + Template Method', kind: 'Comportamiento', classes: 'RouteLifecycleContext · BaseRouteState (reutilizados del CORE 2)', ref: 'ms-routing/src/routing/patterns/state/route-lifecycle.context.ts:13-26', why: 'El autocompletado de la ruta calcula `completedAt` con el mismo contexto que el inicio manual.' },
    { name: 'Command por mensaje', kind: 'Integración', classes: 'reclamos.update { estado, observaciones, actorId, origen, referenciaId }', ref: 'ms-routing/src/routing/routing.service.ts:1821-1835', why: 'ms-routing no toca la base de reclamos: le envía un comando y ms-reclamos aplica sus reglas y su historial.' },
    { name: 'Publish/Subscribe con evento versionado', kind: 'Integración', classes: "emit('reclamos.v1.status.changed') · @EventPattern", ref: 'ms-reclamos/src/reclamos/reclamos.service.ts:776-797', why: 'Las notificaciones se desacoplan del dominio; el `v1` del subject permite versionar el contrato.' },
    { name: 'Strategy (canal)', kind: 'Comportamiento', classes: 'selectChannel · WhatsApp · Log', ref: 'ms-notifications/src/notifications/notifications.service.ts:122-131', why: 'El canal se elige por configuración, con el log como respaldo, sin tocar el consumidor.' },
    { name: 'Consumidor idempotente + Retry', kind: 'Resiliencia', classes: 'Notification.idempotencyKey @id · RetryPolicy · NotificationAttempt', ref: 'ms-notifications/src/notifications/notifications.service.ts:41-65', why: 'Una reentrega del evento no duplica el aviso; los fallos se reintentan con espera exponencial.' },
    { name: 'Acción compensatoria', kind: 'Resiliencia', classes: 'deleteEvidence([stored]) si falla el RPC', ref: 'gateway/src/routing/routing.service.ts:153-156', why: 'Evita objetos huérfanos en S3. No hay compensación equivalente para la sincronización del reclamo.' },
    { name: 'Claim-check (referencia + URL firmada)', kind: 'Integración', classes: 'S3 · objectKey · getSignedUrl (300 s)', ref: 'gateway/src/reclamos/evidence-storage.service.ts:114-131', why: 'Ni el bus ni la base transportan binarios, y el bucket queda privado.' },
    { name: 'Validación por contenido', kind: 'Seguridad', classes: 'detectFileType (magic bytes JPEG, PNG, WebP, ftyp, %PDF-)', ref: 'gateway/src/reclamos/evidence-storage.service.ts:174-203', why: 'No confía en el MIME ni en la extensión que manda el cliente.' },
    { name: 'API Gateway + BFF', kind: 'Integración', classes: 'RoutingController · ReclamosController · proxyGatewayAuth', ref: 'admin-dashboard/src/lib/gateway-auth-proxy.ts:17-76', why: 'Punto único de autenticación con cookie httpOnly. Sin su route handler, revisión, nueva visita y cierre no llegan.' },
    { name: 'Guards en cadena (RBAC)', kind: 'Seguridad', classes: 'JwtAuthGuard → RolesGuard → PermissionsGuard', ref: 'gateway/src/app.module.ts:46-57', why: 'Autorización declarativa; el actor y el municipio se imponen desde el JWT, no desde el body.' },
    { name: 'Request/Reply sobre NATS', kind: 'Integración', classes: 'ClientProxy.send + timeout + mapRpcError', ref: 'gateway/src/routing/routing.service.ts:212-226', why: 'El agente espera el resultado; el timeout evita colgar el request y lo convierte en 502.' },
    { name: 'Interceptor de auditoría', kind: 'Transversal', classes: 'AuditLoggingInterceptor (SUCCESS / ERROR)', ref: 'ms-routing/src/audit/audit-logging.interceptor.ts:14-35', why: 'Cada subject queda auditado con su resultado, sin tocar el negocio.' },
    { name: 'DTO + ValidationPipe (defensa en profundidad)', kind: 'Seguridad', classes: 'DTOs con class-validator en el gateway y en el microservicio', ref: 'ms-routing/src/routing/dto/register-intervention.dto.ts:12-42', why: 'El contrato se valida dos veces; en revisión, nueva visita y cierre, solo en ms-reclamos por el `Omit<>`.' },
    { name: 'Historial append-only', kind: 'Trazabilidad', classes: 'HistorialAccion · RoutingActionHistory (solo create)', ref: 'ms-routing/src/routing/routing.service.ts:1904-1937', why: 'Cada cambio deja quién, cuándo, desde y hacia qué estado, y la referencia a la intervención o la evidencia.' },
    { name: 'Falla parcial explícita', kind: 'Resiliencia', classes: 'RpcException({ statusCode: 502, interventionSaved: true })', ref: 'ms-routing/src/routing/routing.service.ts:1023-1036', why: 'Sin 2PC, el sistema dice la verdad: el trabajo quedó guardado y lo que falló fue la sincronización.' }
  ],

  errorsLead: 'Qué pasa cuando algo falla. Igual que en el CORE 2, los errores de negocio de los microservicios llegan como **502 «Internal server error»**; la única excepción es la falla de sincronización, que conserva su mensaje.',
  errors: [
    { when: 'Sin sesión o token vencido', then: '**401**; el cliente intenta refrescar una vez y, si no puede, va a `/login`.', ref: ['gateway/src/auth/jwt.strategy.ts:15-25', 'admin-dashboard/src/lib/api-client.ts:37-56'] },
    { when: 'Rol o permiso insuficiente', then: '**403** «Forbidden resource» (rol) o «No tenés permisos suficientes» (permiso). `OFFICIAL` no puede revisar, pedir nueva visita ni cerrar.', ref: ['gateway/src/common/guards/roles.guard.ts:26', 'gateway/src/common/guards/permissions.guard.ts:29-31'] },
    { when: 'Usuario sin municipio o AGENT sin área', then: '**403** «El usuario debe tener un municipio configurado para operar rutas», «El usuario no tiene un municipio configurado» o «…un area operativa configurada».', ref: ['gateway/src/routing/routing.controller.ts:317-323', 'gateway/src/reclamos/reclamos.controller.ts:277-298'] },
    { when: '`result` fuera del enum, campo extra o `:id` que no es UUID v4', then: '**400** de la ValidationPipe o de `ParseUUIDPipe` en el gateway, con su mensaje.', ref: ['gateway/src/main.ts:16-22', 'gateway/src/routing/dto/register-intervention.dto.ts:11-55'] },
    { when: 'Municipio inválido en ms-routing', then: '403 «Debe indicar un municipio valido para operar rutas» → **502**.', ref: 'ms-routing/src/routing/routing.service.ts:127-132' },
    { when: 'Parada inexistente', then: '404 «Punto de ruta no encontrado» → **502**.', ref: 'ms-routing/src/routing/routing.service.ts:859-864' },
    { when: 'La parada no es de esa ruta', then: '400 «El punto indicado no pertenece a la ruta» → **502**.', ref: 'ms-routing/src/routing/routing.service.ts:866-871' },
    { when: 'El agente opera una ruta ajena', then: '403 «El actor no pertenece a la ruta indicada» → **502**.', ref: 'ms-routing/src/routing/routing.service.ts:873-879' },
    { when: 'Ruta sin iniciar, plan sin confirmar o parada no pendiente', then: '409 «Debe comenzar la ruta y seleccionar un trabajo pendiente» → **502**.', ref: 'ms-routing/src/routing/routing.service.ts:881-890' },
    { when: 'Salto de orden', then: '409 «Debe cerrar los trabajos anteriores en orden» → **502**, con rollback.', ref: 'ms-routing/src/routing/routing.service.ts:899-912' },
    { when: 'Dos registros simultáneos de la misma parada', then: 'El CAS le deja `count = 0` al segundo: 409 «El trabajo ya fue registrado» → **502**, con rollback.', ref: 'ms-routing/src/routing/routing.service.ts:913-919' },
    { when: 'Un ADMIN registra sobre una parada ya registrada', then: 'No es error: sin orden ni CAS, el `upsert` **sobrescribe** la intervención y vuelve a sincronizar el reclamo.', ref: 'ms-routing/src/routing/routing.service.ts:922-944' },
    { when: 'ms-reclamos falla o tarda más de 12 s', then: '**502** «El trabajo fue registrado, pero fallo la sincronizacion del reclamo.»; la intervención queda guardada y el panel lo avisa.', ref: ['ms-routing/src/routing/routing.service.ts:1023-1036', 'admin-dashboard/src/components/agent-routes-panel.tsx:124-126'] },
    { when: 'El agente reintenta después de la falla parcial', then: 'La parada ya no está `pendiente`: 409 → **502**. No hay outbox ni reintento automático.', ref: 'ms-routing/src/routing/routing.service.ts:881-890' },
    { when: 'Observación de más de ~1890 caracteres', then: 'Pasa el `@MaxLength(2000)` de routing, pero el texto sincronizado suma unos 109 caracteres y supera el límite de ms-reclamos: falla parcial (502).', ref: ['ms-routing/src/routing/routing.service.ts:1803-1819', 'ms-reclamos/src/reclamos/dto/update-reclamo.dto.ts:74-77'] },
    { when: 'Falla al publicar `status.changed`', then: 'El cambio de estado se mantiene y solo queda un log: no hay outbox.', ref: 'ms-reclamos/src/reclamos/reclamos.service.ts:799-809' },
    { when: 'El estado no cambia (`en_proceso → en_proceso`)', then: 'Se registra `claim.status_changed`, pero no se emite el evento.', ref: 'ms-reclamos/src/reclamos/reclamos.service.ts:653-655' },
    { when: 'Estado no comunicable o cambio iniciado por el ciudadano', then: 'ms-notifications lo descarta: filtro de `NOTIFICATION_STATUSES` y omisión de `CITIZEN`.', ref: 'ms-notifications/src/notifications/notifications.service.ts:20-39' },
    { when: 'Falta el archivo de evidencia', then: '**400** «Debe adjuntar un archivo de evidencia.»', ref: 'gateway/src/routing/routing.controller.ts:289-315' },
    { when: 'Archivo de más de 5 MB', then: 'El panel lo frena antes («La evidencia debe pesar como maximo 5 MB.»); en el gateway corta Multer y el servicio vuelve a validar (400).', ref: ['admin-dashboard/src/components/agent-routes-panel.tsx:138-153', 'gateway/src/reclamos/evidence-storage.service.ts:149-172'] },
    { when: 'Archivo vacío o de un tipo no permitido', then: '**400** «El archivo de evidencia esta vacio o invalido.» o «Solo se admiten imagenes JPEG, PNG, WebP o documentos PDF.»', ref: 'gateway/src/reclamos/evidence-storage.service.ts:149-172' },
    { when: 'HEIC, MOV o 3GP', then: 'Tienen `ftyp` en el offset 4: se aceptan como `video/mp4`, aunque el mensaje de error no menciona MP4.', ref: 'gateway/src/reclamos/evidence-storage.service.ts:174-203' },
    { when: 'Evidencia para una intervención ajena', then: '**403** «La intervencion no pertenece a una ruta asignada al usuario.»; no se sube nada a S3.', ref: 'gateway/src/routing/routing.service.ts:103-130' },
    { when: 'S3 sin configurar o caído', then: '**503** «El almacenamiento de evidencias no esta configurado.» o «…no esta disponible.». Sin configuración también falla `GET assigned-routes` si hay evidencias para firmar.', ref: ['gateway/src/reclamos/evidence-storage.service.ts:205-235', 'gateway/src/reclamos/evidence-storage.service.ts:104-111'] },
    { when: 'ms-routing rechaza la evidencia', then: '404 «Intervencion no encontrada» o 403 «El actor no pertenece a la ruta de la intervencion» → **502**, y el gateway borra el objeto de S3.', ref: ['ms-routing/src/routing/routing.service.ts:1045-1073', 'gateway/src/routing/routing.service.ts:153-156'] },
    { when: 'Falla la sincronización de la evidencia', then: '**502** sin compensación en la base: la fila queda confirmada, el gateway borra el objeto de S3 y la evidencia queda **huérfana**.', ref: 'ms-routing/src/routing/routing.service.ts:1101-1106' },
    { when: 'Clave de evidencia manipulada', then: '**400** «La referencia de evidencia no es valida.» al firmar; ms-routing además exige el regex de `objectKey`.', ref: ['gateway/src/reclamos/evidence-storage.service.ts:114-131', 'ms-routing/src/routing/dto/attach-intervention-evidence.dto.ts:13-42'] },
    { when: 'Revisión, nueva visita o cierre desde el panel', then: 'No hay route handler en Next: **404** y la UI muestra «Request failed».', ref: ['admin-dashboard/src/lib/api-client.ts:59-62', 'admin-dashboard/src/components/reclamos-panel.tsx:262-299'] },
    { when: 'Cerrar sin revisión aprobada', then: '409 «El reclamo requiere una revision de resolucion aprobada antes del cierre» → **502** «Internal server error».', ref: 'ms-reclamos/src/reclamos/reclamos.service.ts:563-576' },
    { when: '`resultado` inválido o campo extra en revisión, nueva visita o cierre', then: 'El gateway no valida el `Omit<…>`; ms-reclamos responde 400 por `forbidNonWhitelisted` → **502**.', ref: ['gateway/src/reclamos/reclamos.controller.ts:142-155', 'ms-reclamos/src/main.ts:21-27'] },
    { when: 'Reclamo inexistente', then: '404 «No se encontró reclamo con id=…» → **502**: el mensaje genérico ya no contiene «no se encontr».', ref: ['ms-reclamos/src/reclamos/reclamos.service.ts:303-320', 'gateway/src/reclamos/reclamos.service.ts:379-410'] },
    { when: 'Cerrar con `PATCH estado: cerrado`', then: 'No es error: el PATCH **saltea** la regla de la revisión aprobada y acepta el `actorId` y el `origen` que manda el cliente.', ref: ['gateway/src/reclamos/reclamos.controller.ts:226-247', 'admin-dashboard/src/components/reclamos-panel.tsx:689-707'] },
    { when: 'Reapertura administrativa', then: 'No hay endpoint: `reclamos.reopen` solo se alcanza por NATS y registra `origen: citizen` fijo.', ref: 'ms-reclamos/src/reclamos/reclamos.service.ts:424-464' },
    { when: 'ms-routing o ms-reclamos no responden a tiempo', then: '**502** «Timeout has occurred» (15 s y 10 s). En la intervención, el trabajo puede haber quedado registrado igual.', ref: ['gateway/src/routing/routing.service.ts:212-226', 'gateway/src/reclamos/reclamos.service.ts:369'] },
    { when: 'Gateway caído (visto desde Next)', then: '**502** «No se pudo conectar con el servicio…», `GatewayUnavailable`.', ref: 'admin-dashboard/src/lib/gateway-auth-proxy.ts:47-54' }
  ],

  qaPerSlide: 4,
  qa: [
    { q: '¿Cómo evitan que un agente opere rutas ajenas?', a: 'El gateway sobrescribe `actorId`, `actorIsAdmin` y `performedBy` con los datos del JWT, después del spread del body. ms-routing compara `route.crewId` con el actor y responde 403. Para la evidencia, el gateway además verifica la pertenencia antes de subir a S3.', ref: 'gateway/src/routing/routing.controller.ts:280-286' },
    { q: '¿Qué pasa si dos registros de la misma parada llegan a la vez?', a: 'Concurrencia optimista: `updateMany where { id, status: pendiente }` dentro de la transacción. Solo uno obtiene `count === 1`; el otro recibe 409 y se revierte. Además, `stopId` es único en `RoutingIntervention`.', ref: 'ms-routing/src/routing/routing.service.ts:913-919' },
    { q: '¿Y si ms-reclamos está caído?', a: 'La transacción de ms-routing ya se confirmó y no se revierte. ms-routing lanza una `RpcException` 502 con un mensaje explícito y el panel avisa que el trabajo quedó guardado. No hay outbox ni reintento: la consistencia se recupera a mano.', ref: 'ms-routing/src/routing/routing.service.ts:1023-1036' },
    { q: '¿Las transacciones abarcan los dos servicios?', a: 'No. Cada servicio usa su `prisma.$transaction` local; entre servicios hay request/reply por NATS, sin 2PC ni saga completa. Solo la evidencia tiene una compensación explícita: el borrado en S3.', ref: 'ms-routing/src/routing/routing.service.ts:898' },
    { q: '¿Cómo validan que un archivo no sea malicioso?', a: 'Por magic bytes, sin confiar en el MIME ni en la extensión, con 5 MB como máximo en el panel, en Multer y en el servicio. El nombre se sanea, la clave es un UUID aleatorio, el bucket es privado y la lectura usa una URL firmada de 300 s.', ref: 'gateway/src/reclamos/evidence-storage.service.ts:174-203' },
    { q: '¿Por qué suben por el gateway y no con una URL prefirmada?', a: 'Para autorizar antes de subir, validar el contenido real y compensar con `DeleteObject` si falla la persistencia. El costo es que el binario pasa por la memoria del gateway, con un tope de 5 MB.', ref: 'gateway/src/routing/routing.service.ts:153-156' },
    { q: '¿Qué diferencia hay entre `resuelto` y `cerrado`?', a: '`resuelto` lo fija el resultado de campo a través de `reclamos.update`. `cerrado` es una decisión administrativa que exige que la **última** revisión sea `aprobada`, y queda en el historial como `claim.closed`.', ref: 'ms-reclamos/src/reclamos/reclamos.service.ts:563-576' },
    { q: '¿Se puede cerrar sin revisión?', a: 'Por `reclamos.close`, no. Por `PATCH /api/reclamos/:id` con `estado: cerrado`, sí: el PATCH no aplica la regla y la UI de edición lo permite. Es el primer atajo que conviene cerrar.', ref: 'gateway/src/reclamos/reclamos.controller.ts:226-247' },
    { q: '¿Cómo se entera el ciudadano?', a: 'ms-reclamos emite `reclamos.v1.status.changed` con `idempotencyKey`. ms-notifications filtra los estados comunicables, omite los cambios del propio ciudadano, no duplica avisos y reintenta. El canal es WhatsApp o log, por estrategia.', ref: 'ms-reclamos/src/reclamos/reclamos.service.ts:776-797' },
    { q: '¿Una nueva visita vuelve a planificarse sola?', a: 'No. El reclamo pasa a `en_proceso` y se crea `NuevaVisita`, pero la asignación sigue `assigned` y la generación de planes la excluye. Liberarla es trabajo pendiente.', ref: 'ms-routing/src/routing/routing.service.ts:1156-1166' },
    { q: '¿Cómo se audita todo esto?', a: 'En tres niveles: el evento `audit.log` de los interceptores, `RoutingActionHistory` para ruta, intervención y evidencia, y `HistorialAccion` append-only, con origen, actor, estados, motivo y referencia.', ref: 'ms-routing/src/audit/audit-logging.interceptor.ts:14-35' },
    { q: '¿Funcionan hoy la revisión, la nueva visita y el cierre?', a: 'El backend sí: gateway, NATS y ms-reclamos están implementados. El panel no, porque faltan los route handlers de Next: la llamada da 404 y se ve «Request failed». La corrección son tres `route.ts` como el del historial.', ref: 'admin-dashboard/src/app/api/reclamos/[id]/history/route.ts:3-9' }
  ],

  extra: [
    {
      eyebrow: 'Hallazgos',
      title: 'Límites conocidos del CORE 3 (trabajo futuro)',
      paragraphs: [
        '**Sin proxy para revisión, nueva visita y cierre.** El gateway y ms-reclamos los implementan, pero en `admin-dashboard/src/app/api/reclamos/[id]/` solo existen `route.ts` e `history/`: desde el panel, la llamada da 404 y se ve «Request failed».',
        '**Falla parcial sin outbox.** Si `reclamos.update` falla, la intervención queda confirmada y el reclamo no cambia; un reintento da 409 (→ 502). La observación de más de ~1890 caracteres provoca esa misma falla.',
        '**Evidencia huérfana.** Si falla la sincronización de la evidencia, no hay try/catch: la fila queda en la base y el gateway borra el objeto de S3.',
        '**Errores de negocio como 502.** Las `HttpException` de ms-routing y ms-reclamos llegan como «Internal server error». Solo la falla de sincronización usa `RpcException` y conserva su mensaje, aunque el gateway descarta `interventionSaved`.',
        '**El PATCH saltea el cierre.** `PATCH /api/reclamos/:id` acepta `estado: cerrado` sin revisión, y el `actorId`, el `origen` y el `referenciaId` que manda el cliente.',
        '**Sin matriz de transiciones.** Una revisión rechazada o una nueva visita también reabren un reclamo `cerrado`; la revisión aprobada no exige `resuelto` y no publica evento.',
        '**Nueva visita sin replanificación.** La asignación sigue `assigned`, la generación la excluye y `NuevaVisita.estado` nunca pasa de `solicitada`. La UI tampoco envía `programadaEn`.',
        '**Reapertura sin endpoint.** `reclamos.reopen` no tiene productor, no aplica alcance territorial y registra `origen: citizen` fijo.',
        '**Trazabilidad incompleta en routing.** Las acciones del CORE 3 no llevan `planId` y ningún endpoint las expone; el inicio implícito y el autocompletado no dejan historial, y `evidence.attached` no registra `actorId`.',
        '**Otros detalles.** `observaciones` se sobrescribe en cada sincronización; cualquier `ftyp` pasa como MP4; sin S3 configurado también falla `GET assigned-routes`; solo un AGENT puro ve el panel del agente.'
      ]
    },
    {
      eyebrow: 'Documentación vs. código',
      title: 'Diferencias relevantes',
      paragraphs: [
        'La auditoría de seguimiento da por **completada** la UI de revisión, nueva visita y cierre: existe, pero no está conectada por falta del proxy de Next.',
        '«Transiciones inválidas rechazadas y registradas»: el patrón State no rechaza nada y no se registran rechazos; solo hay una regla en el service para el no admin.',
        '«La ruta inicia una vez y registra actor y fecha»: registra `startedAt`, pero `route.status_changed` no guarda `actorId`.',
        '«Una intervención duplicada no altera el resultado»: es cierto para el agente (CAS); un ADMIN la sobrescribe con el `upsert`.',
        '«`requiere_nueva_visita` deja el reclamo activo y **replanificable**»: queda activo, pero la asignación sigue bloqueada.',
        'CU-008-009 a 011 figuran como faltantes: **está desactualizado**; existen `RevisionResolucion`, `NuevaVisita`, `HistorialAccion` y el cierre condicionado.',
        '«No cierra sin revisión obligatoria»: `reclamos.close` lo cumple, pero el PATCH genérico no.',
        'El instructivo distingue «Revisor autorizado» y «Responsable administrativo»: en el código ambos son `ADMIN` o `AGENT` con `MANAGE_RECLAMOS`.',
        '«Hasta un archivo de 5 MB por intervención»: es un archivo **por request**, sin límite por intervención. «Solo JPEG, PNG, WebP y PDF»: también se acepta MP4.',
        '«Evidencia: `evidence.attached`» en el historial del reclamo: ahí queda como `claim.updated`; `evidence.attached` está solo en `RoutingActionHistory`.',
        'Nomenclatura: el campo de la intervención es `result` (en inglés); `resultado` es el de la revisión. «ClaimActionHistory» es solo el nombre de una migración.'
      ]
    }
  ]
});
