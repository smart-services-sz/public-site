/* SmartService · Defensa técnica — capa transversal: arranque, sesión, autorización, ámbito municipal,
   configuración, auditoría, correlación, métricas y endurecimiento. Fuente: trace-transversal + lectura directa. */
window.SS_TRACE.transversal = {
  id: 'transversal',
  code: 'TRANSVERSAL',
  transversal: true,
  title: 'Seguridad, alcance municipal y auditoría',
  shortTitle: 'Transversal',
  tagline: 'Lo que corre en **todas** las requests: JWT en cookie, tres guards globales, el municipio del token que pisa los filtros y un interceptor que audita cada operación.',
  objective: 'Mostrar los mecanismos que comparten los cuatro CORE: cómo se inicia y renueva la sesión, cómo se decide si una request pasa, cómo se aísla cada municipio, cómo se configura el catálogo municipal, cómo se audita y correlaciona cada operación, cómo se calculan las métricas y qué protecciones tiene el borde público.',
  facts: [
    { label: 'Punto de entrada', text: 'Solo el gateway expone HTTP (`/api`, Swagger en `/api/docs`). Los microservicios escuchan en NATS.' },
    { label: 'Sesión', text: 'JWT HS256 de 15 min + refresh de 7 días en cookies `httpOnly`; el refresh se guarda hasheado con bcrypt.' },
    { label: 'Autorización', text: '`JwtAuthGuard` → `RolesGuard` (alcanza **un** rol) → `PermissionsGuard` (exige **todos** los permisos).' },
    { label: 'Aislamiento', text: 'El `municipalityId`/`areaId` del JWT pisa cualquier filtro del cliente; fuera de ámbito, ms-reclamos responde 404.' },
    { label: 'Servicios', items: ['admin', 'gateway', 'ms-auth', 'ms-reclamos', 'ms-routing', 'ms-audit', 'redis'], chips: true }
  ],
  notes: {
    say: 'Antes de cerrar con los CORE, la capa que los sostiene a todos. Son mecanismos que no pertenecen a un requerimiento sino a cada request: autenticación, autorización, alcance municipal y auditoría.',
    points: ['Todo pasa por el gateway: es el único borde HTTP.', 'La autorización vive en el gateway; ms-auth confía en lo que recibe por NATS.', 'Voy a marcar también los límites conocidos: los presento como trabajo futuro.'],
    transition: 'Primero, cómo arranca el gateway y en qué orden se arma la cadena global.'
  },

  sequence: [
    {
      title: 'Login y primera request autenticada',
      subtitle: 'Del formulario del panel a una consulta de reclamos ya acotada al municipio del usuario.',
      note: 'Hacé clic en un mensaje para ir a la fase que lo detalla.',
      source: 'admin-dashboard/src/lib/gateway-auth-proxy.ts · gateway/src/auth/* · ms-auth/src/auth/auth.service.ts · gateway/src/reclamos/reclamos.controller.ts',
      participants: ['operador', 'admin', 'gateway', 'ms-auth', 'ms-reclamos', 'ms-audit', 'postgres'],
      messages: [
        { from: 'operador', to: 'admin', label: 'Email y contraseña en `LoginForm`', phase: 't-login' },
        { from: 'admin', to: 'gateway', label: 'BFF: `POST /api/auth/login` (reenvía cookies, UA y XFF)', phase: 't-login' },
        { from: 'gateway', to: 'ms-auth', label: 'send `auth.login` `{data, context}`', phase: 't-login' },
        { from: 'ms-auth', to: 'postgres', label: 'Usuario activo, bcrypt, roles y permisos', phase: 't-login' },
        { from: 'ms-auth', to: 'postgres', label: 'Guarda `RefreshToken.tokenHash` (+7 días)', phase: 't-login' },
        { from: 'ms-auth', to: 'ms-audit', label: 'emit `audit.log` `LOGIN_SUCCESS`', type: 'async', phase: 't-auditoria' },
        { from: 'ms-auth', to: 'gateway', label: '`{accessToken, refreshToken, user}`', type: 'reply', phase: 't-login' },
        { from: 'gateway', to: 'admin', label: '`Set-Cookie` `access_token` 15 min · `refresh_token` 7 d', type: 'reply', phase: 't-login' },
        { from: 'gateway', to: 'ms-audit', label: 'emit `HTTP.POST.…login.SUCCESS`', type: 'async', phase: 't-auditoria' },
        { from: 'admin', to: 'gateway', label: '`GET /api/reclamos` con la cookie', phase: 't-autorizacion' },
        { from: 'gateway', to: 'gateway', label: 'JWT → roles → permisos', phase: 't-autorizacion' },
        { from: 'gateway', to: 'gateway', label: '`getTerritorialScope(user)`', phase: 't-ambito' },
        { from: 'gateway', to: 'ms-reclamos', label: 'send `reclamos.find-all` `{...query, municipalityId, areaId}`', phase: 't-ambito' },
        { from: 'ms-reclamos', to: 'gateway', label: '`{data, meta}` solo del ámbito', type: 'reply', phase: 't-ambito' }
      ],
      notes: {
        say: 'Este es el recorrido completo de un login y de la primera request protegida. El panel nunca habla directo con el gateway desde el navegador: pasa por su BFF, que reenvía cookies.',
        points: ['ms-auth calcula permisos efectivos y firma el JWT.', 'El gateway guarda los tokens en cookies httpOnly.', 'En la siguiente request el gateway valida el JWT localmente, sin consultar la base.', 'El ámbito municipal sale del token, no del cliente.'],
        transition: 'Ahora la renovación y el cierre de sesión.'
      }
    },
    {
      title: 'Renovación y cierre de la sesión',
      subtitle: 'Refresh silencioso cada 12 minutos o ante un 401, con rotación del refresh token; logout revoca todas las sesiones.',
      note: 'El refresh concurrente se serializa en el cliente con una única promesa.',
      source: 'admin-dashboard/src/components/auth-context.tsx · admin-dashboard/src/lib/api-client.ts · ms-auth/src/auth/*',
      participants: ['admin', 'gateway', 'ms-auth', 'postgres', 'ms-audit'],
      messages: [
        { from: 'admin', to: 'admin', label: 'Cada 720 s, al volver a la pestaña o ante un 401', phase: 't-refresh' },
        { from: 'admin', to: 'gateway', label: '`POST /api/auth/refresh` (cookie `refresh_token`)', phase: 't-refresh' },
        { from: 'gateway', to: 'ms-auth', label: 'send `auth.refresh` `{data:{refreshToken}}`', phase: 't-refresh' },
        { from: 'ms-auth', to: 'ms-auth', label: '`verifyRefreshToken`: firma y vencimiento', phase: 't-refresh' },
        { from: 'ms-auth', to: 'postgres', label: 'Compara contra los hashes no revocados', phase: 't-refresh' },
        { from: 'ms-auth', to: 'postgres', label: 'Recalcula roles y permisos desde la base', phase: 't-rbac' },
        { from: 'ms-auth', to: 'postgres', label: '`revoke(id, newRefreshId)` + `create`', phase: 't-refresh' },
        { from: 'ms-auth', to: 'ms-audit', label: 'emit `TOKEN_REFRESHED`', type: 'async', phase: 't-auditoria' },
        { from: 'ms-auth', to: 'gateway', label: 'Tokens nuevos', type: 'reply', phase: 't-refresh' },
        { from: 'gateway', to: 'admin', label: '`Set-Cookie` rotadas', type: 'reply', phase: 't-refresh' },
        { from: 'admin', to: 'gateway', label: '`POST /api/auth/logout`', phase: 't-refresh' },
        { from: 'gateway', to: 'ms-auth', label: 'send `auth.logout` → `revokeByUser`', phase: 't-refresh' },
        { from: 'gateway', to: 'admin', label: '`clearAuthCookies` · `{success:true}`', type: 'reply', phase: 't-refresh' }
      ],
      notes: {
        say: 'El access token dura 15 minutos y el panel lo renueva cada 12, así el usuario no ve cortes. Cada renovación revoca el refresh usado y crea uno nuevo.',
        points: ['Si el refresh falla, el cliente redirige a /login con “La sesion expiro”.', 'Los roles y permisos se recalculan en cada refresh: un cambio de rol impacta como máximo en 12 minutos.', 'El logout revoca todas las sesiones del usuario, no solo la actual.'],
        transition: 'Paso a las fases, empezando por el arranque del gateway.'
      }
    }
  ],

  phases: [
    {
      id: 't-arranque',
      title: 'Arranque del gateway y cadena global',
      lead: 'Antes de atender una request, `bootstrap()` fija validación, prefijo, cookies y CORS; `AppModule` registra tres guards globales y el interceptor de auditoría.',
      source: 'gateway/src/main.ts · gateway/src/app.module.ts',
      steps: [
        { title: 'Crear la app conservando el cuerpo crudo', service: 'gateway', ref: 'gateway/src/main.ts:12-14', sig: 'NestFactory.create(AppModule, { rawBody: true })', does: ['Guarda los bytes exactos del body en `req.rawBody`.', 'Es requisito del HMAC del webhook de Meta: firmar el JSON re-serializado no coincidiría.'] },
        { title: 'Validación global de DTOs', service: 'gateway', ref: 'gateway/src/main.ts:16-22', sig: 'new ValidationPipe({ whitelist, forbidNonWhitelisted, transform })', does: ['Descarta propiedades no declaradas y responde **400** si llegan campos extra.', '`transform` convierte query strings en números y fechas según el DTO.'] },
        { title: 'Proxy, prefijo, cookies, CORS y Swagger', service: 'gateway', ref: 'gateway/src/main.ts:24-44', sig: "set('trust proxy', 1) · setGlobalPrefix('api') · cookieParser() · enableCors()", does: ['Todas las rutas quedan bajo `/api`; Swagger en `/api/docs`.', '`cookieParser` permite leer `access_token` y `refresh_token`.', '`enableCors()` va **sin opciones**; escucha en `PORT` o 3000.'] },
        { title: 'Registrar los tres guards globales en orden', service: 'gateway', ref: 'gateway/src/app.module.ts:46-57', sig: 'APP_GUARD: JwtAuthGuard → RolesGuard → PermissionsGuard', does: ['Toda ruta exige JWT salvo que tenga `@Public()`.', 'El orden de registro es el orden de ejecución.'] },
        { title: 'Registrar el interceptor de auditoría', service: 'gateway', ref: 'gateway/src/audit/audit-logging.module.ts:19-20', sig: "APP_INTERCEPTOR: AuditLoggingInterceptor · AUDIT_SERVICE_NAME = 'gateway'", does: ['Envuelve cada handler HTTP: corre **después** de los guards.', 'Publica en NATS con `emit`, sin esperar respuesta.'] },
        { title: 'Microservicios solo en NATS', service: 'nats', ref: 'ms-audit/src/main.ts:9-11', sig: 'NestFactory.createMicroservice(AppModule, { transport: Transport.NATS })', does: ['Ningún `ms-*` abre un puerto HTTP: se comunican únicamente por subjects.', 'ms-audit corta el arranque en producción si falta `NATS_SERVERS`.'] }
      ],
      code: {
        ref: 'gateway/src/main.ts',
        start: 12,
        hl: [13, 18, 19, 25, 27],
        text: [
          '  const app = await NestFactory.create(AppModule, {',
          '    rawBody: true,',
          '  });',
          '',
          '  app.useGlobalPipes(',
          '    new ValidationPipe({',
          '      whitelist: true,',
          '      forbidNonWhitelisted: true,',
          '      transform: true,',
          '    }),',
          '  );',
          '',
          '  const expressApp = app.getHttpAdapter().getInstance();',
          "  expressApp.set('trust proxy', 1);",
          '',
          "  app.setGlobalPrefix('api');"
        ].join('\n'),
        caption: '`rawBody` habilita la verificación HMAC; `forbidNonWhitelisted` rechaza campos no declarados.'
      },
      notes: {
        say: 'El arranque deja definida la cadena por la que pasa cualquier request: validación global, tres guards y un interceptor de auditoría.',
        points: ['rawBody es la condición para validar la firma de Meta.', 'Los guards son globales: la excepción es @Public.', 'El interceptor corre después de los guards; eso tiene una consecuencia que vemos en auditoría.'],
        q: '¿Por qué los microservicios no tienen HTTP?',
        a: 'Porque el único borde es el gateway: concentra autenticación, autorización y ámbito. Los ms-* solo reciben mensajes NATS ya autorizados.',
        transition: 'Con la cadena armada, el login.'
      }
    },
    {
      id: 't-login',
      title: 'Login: credenciales, permisos efectivos y cookies',
      lead: 'El panel envía las credenciales a su BFF; el gateway las reenvía por NATS a ms-auth, que valida, calcula permisos, firma los tokens y guarda el refresh hasheado.',
      source: 'admin-dashboard → gateway/src/auth → ms-auth/src/auth',
      steps: [
        { title: 'Formulario de login del panel', service: 'admin', ref: 'admin-dashboard/src/components/login-form.tsx:16-33', sig: 'authService.login({ email, password })', does: ['`services/auth.service.ts:17-26` llama a `apiFetch` con `retryOn401 = false`: un 401 de login no dispara refresh.'] },
        { title: 'BFF de Next.js reenvía al gateway', service: 'admin', ref: 'admin-dashboard/src/lib/gateway-auth-proxy.ts:17-76', sig: "proxyGatewayAuth(request, '/api/auth/login', 'POST')", does: ['Reenvía `cookie`, `user-agent` y `x-forwarded-for`; copia los `set-cookie` de vuelta al navegador.', 'Si el gateway no responde: **502** `GatewayUnavailable`.'] },
        { title: 'Endpoint público de login', service: 'gateway', ref: 'gateway/src/auth/auth.controller.ts:39-57', sig: "@Public() @Post('login') login(@Body() dto: { email; password }, @Res({ passthrough }), @RequestContext())", does: ['El body tiene tipo inline: **no pasa por un DTO validado**.', 'Arma el contexto (IP, user-agent, correlationId) para ms-auth.'] },
        { title: 'Request/response por NATS', service: 'gateway', ref: 'gateway/src/auth/auth.service.ts:19-33', sig: "firstValueFrom(client.send('auth.login', { data, context }))", does: ['Cualquier error se traduce a **401 “Credenciales inválidas”**: no distingue causas hacia afuera.'] },
        { title: 'Handler NATS en ms-auth', service: 'ms-auth', ref: 'ms-auth/src/auth/auth.controller.ts:27-36', sig: "@MessagePattern('auth.login') login(@Payload() payload)", does: ['Desempaqueta `data` y `context.ip` y delega en `AuthService.login`.'] },
        { title: 'Buscar usuario y rechazar inactivos', service: 'ms-auth', ref: 'ms-auth/src/auth/auth.service.ts:62-77', sig: 'prisma.user.findUnique({ where: { email } })', does: ['Si no existe o `isActive = false`: audita `LOGIN_FAILED` (SECURITY) y lanza 401.', 'Mismo mensaje que contraseña incorrecta: **evita enumerar usuarios**.'] },
        { title: 'Comparar la contraseña', service: 'ms-auth', ref: 'ms-auth/src/auth/auth.service.ts:79-96', sig: 'passwordService.compare(password, user.passwordHash)', does: ['bcrypt con costo 12 (`password.service.ts:7`).', 'Si falla: `LOGIN_FAILED` con `reason: Invalid password` y 401.'] },
        { title: 'Roles obligatorios', service: 'ms-auth', ref: 'ms-auth/src/auth/auth.service.ts:98-115', sig: 'prisma.userRole.findMany({ where: { userId }, include: { role: true } })', does: ['Sin nombre configurado: 401. Sin roles: 403 (el gateway lo muestra como 401).'] },
        { title: 'Permisos efectivos sin duplicados', service: 'ms-auth', ref: 'ms-auth/src/auth/auth.service.ts:117-141', sig: 'new Set([...userPerms, ...rolePerms])', does: ['Une permisos directos (`UserPermission`) y los de todos sus roles (`RolePermission`).', 'No existen permisos negativos.'] },
        { title: 'Firmar el access token', service: 'ms-auth', ref: 'ms-auth/src/auth/jwt.service.ts:43-61', sig: 'generateAccessToken(id, name, email, roles, permissions, cargo, legajo, area, municipalityId, areaId)', does: ['HS256 con `JWT_ACCESS_SECRET`, 900 s.', 'Claims: `sub`, `name`, `email`, `roles`, `permissions`, `cargo`, `legajo`, `area`, `municipalityId`, `areaId`.'] },
        { title: 'Firmar y guardar el refresh token', service: 'ms-auth', ref: 'ms-auth/src/auth/refresh-token.service.ts:11-22', sig: 'generateRefreshToken(id, refreshId) · refreshTokenService.create(userId, token, expiresAt)', does: ['`{sub, jti}` con otro secreto, 7 días.', 'En la base solo queda `tokenHash = bcrypt(token, 10)`.'] },
        { title: 'Auditar el éxito y responder', service: 'ms-auth', ref: 'ms-auth/src/auth/auth.service.ts:172-189', sig: "audit.log({ action: 'LOGIN_SUCCESS', level: SECURITY })", does: ['Devuelve `{ accessToken, refreshToken, user: { id, email } }`.'] },
        { title: 'Escribir las cookies de sesión', service: 'gateway', ref: 'gateway/src/auth/utils/set-auth-cookies.ts:4-29', sig: 'setAuthCookies(res, accessToken, refreshToken)', does: ['`access_token` 15 min y `refresh_token` 7 días, ambas `httpOnly`, `path: /`.', '`secure` y `sameSite: none` en producción; `lax` en desarrollo.', 'También devuelve los tokens en el JSON de respuesta.'] }
      ],
      code: {
        ref: 'ms-auth/src/auth/auth.service.ts',
        start: 62,
        hl: [66, 69, 72, 76],
        text: [
          '    const user = await this.prisma.user.findUnique({',
          '      where: { email },',
          '    });',
          '',
          '    if (!user || !user.isActive) {',
          '',
          '      this.audit.log({',
          "        action: 'LOGIN_FAILED',",
          "        entity: 'User',",
          '        ipAddress: ip,',
          '        level: AuditLevel.SECURITY,',
          "        metadata: { email, reason: 'User not found or inactive' },",
          '      });',
          '',
          "      throw new RpcException({ statusCode: 401, message: 'Credenciales inválidas' });",
          '    }'
        ].join('\n'),
        caption: 'Usuario inexistente o inactivo: mismo 401 que una contraseña incorrecta. El `email` de la metadata se redacciona en ms-audit.'
      },
      notes: {
        say: 'El login tiene trece pasos. Lo importante: ms-auth no revela si el usuario existe, calcula permisos efectivos como unión de directos y de rol, y nunca guarda el refresh en claro.',
        points: ['bcrypt costo 12 para contraseñas y 10 para refresh tokens.', 'El JWT lleva municipio y área: de ahí sale el aislamiento.', 'Las cookies son httpOnly; en producción, secure y sameSite none.'],
        q: '¿Qué pasa con fuerza bruta sobre el login?',
        a: 'Hoy se audita cada LOGIN_FAILED con nivel SECURITY, pero no hay lockout ni rate limit en /auth/login. Lo dejo explícito como trabajo futuro.',
        transition: 'Una vez logueado, cómo se mantiene viva la sesión.'
      }
    },
    {
      id: 't-refresh',
      title: 'Sesión: refresh con rotación y logout',
      lead: 'El panel renueva el access token antes de que venza; ms-auth verifica el refresh, lo compara con los hashes vigentes, recalcula permisos y rota el token.',
      source: 'admin-dashboard/src/components/auth-context.tsx · admin-dashboard/src/lib/api-client.ts · ms-auth/src/auth/*',
      steps: [
        { title: 'Refresh proactivo en el cliente', service: 'admin', ref: 'admin-dashboard/src/components/auth-context.tsx:14-70', sig: 'REFRESH_INTERVAL_MS = 720_000 · visibilitychange', does: ['Renueva cada 12 minutos y al volver a la pestaña: el access de 15 min no llega a vencer.'] },
        { title: 'Refresh reactivo ante un 401', service: 'admin', ref: 'admin-dashboard/src/lib/api-client.ts:37-56', sig: 'if (response.status === 401 && retryOn401) refreshPromise ??= refreshToken()', does: ['Una sola promesa de refresh para todas las requests concurrentes; luego reintenta.', 'Si falla: `window.location.href = "/login"` y “La sesion expiro”.'] },
        { title: 'Endpoint público de refresh', service: 'gateway', ref: 'gateway/src/auth/auth.controller.ts:68-83', sig: "@Public() @Post('refresh') refresh(@Req() req, @Res({ passthrough }))", does: ['Lee `req.cookies.refresh_token` y envía `auth.refresh`.', 'Reescribe ambas cookies y devuelve `{ access_token }`.'] },
        { title: 'Verificar firma y buscar el hash', service: 'ms-auth', ref: 'ms-auth/src/auth/refresh-token.service.ts:24-40', sig: 'verifyRefreshToken(token) · validate(userId, plainToken)', does: ['Comprueba firma y `exp` del JWT de refresh.', 'Compara con bcrypt contra cada token **no revocado** del usuario.', 'No hay coincidencia: 401 “Refresh inválido o vencido”.'] },
        { title: 'Rechazar usuarios desactivados', service: 'ms-auth', ref: 'ms-auth/src/auth/auth.service.ts:255-271', sig: 'prisma.user.findUnique({ where: { id: payload.sub } })', does: ['Inactivo o inexistente: audita `REFRESH_FAILED` y responde 401.'] },
        { title: 'Recalcular roles y permisos', service: 'ms-auth', ref: 'ms-auth/src/auth/auth.service.ts:277-309', sig: 'userRole.findMany · userPermission.findMany · rolePermission.findMany', does: ['El nuevo JWT refleja los cambios de RBAC hechos desde el último login.'] },
        { title: 'Rotar el refresh token', service: 'ms-auth', ref: 'ms-auth/src/auth/auth.service.ts:311-354', sig: 'refreshTokenService.revoke(tokenRecord.id, newRefreshId) · create(...)', does: ['Revoca el usado (`revokedAt`, `replacedById`) y crea uno nuevo por 7 días.', 'Audita `TOKEN_REFRESHED`. Las dos escrituras no van en una transacción.'] },
        { title: 'Logout: revocar todo y limpiar cookies', service: 'gateway', ref: 'gateway/src/auth/auth.controller.ts:85-99', sig: "@Public() @Post('logout') → auth.logout → refreshTokenService.revokeByUser(userId)", does: ['ms-auth revoca **todas** las sesiones vigentes del usuario y audita `LOGOUT`.', 'El gateway ejecuta `clearAuthCookies(res)` y responde `{ success: true }`.'] }
      ],
      code: {
        ref: 'ms-auth/src/auth/refresh-token.service.ts',
        start: 24,
        hl: [28, 33, 39],
        text: [
          '  async validate(userId: string, plainToken: string) {',
          '    const tokens = await this.prisma.refreshToken.findMany({',
          '      where: {',
          '        userId,',
          '        revokedAt: null,',
          '      },',
          '    });',
          '',
          '    for (const token of tokens) {',
          '      const match = await bcrypt.compare(plainToken, token.tokenHash);',
          '      if (match) {',
          '        return token;',
          '      }',
          '    }',
          '',
          "    throw new UnauthorizedException('Invalid refresh token');",
          '  }'
        ].join('\n'),
        caption: 'Un refresh ya rotado tiene `revokedAt` y deja de coincidir: no se puede reutilizar. El vencimiento lo controla la firma JWT.'
      },
      notes: {
        say: 'La sesión se mantiene con dos mecanismos en el cliente: un intervalo de 12 minutos y un reintento ante 401. En ms-auth cada refresh revoca el token usado y emite uno nuevo.',
        points: ['El refresh se guarda hasheado: robar la base no entrega sesiones.', 'Un token rotado no vuelve a validar porque tiene revokedAt.', 'El logout revoca todas las sesiones del usuario.'],
        q: '¿Detectan la reutilización de un refresh robado?',
        a: 'Un refresh revocado falla, pero no se revoca la familia completa al detectarlo. Es una mejora identificada.',
        transition: 'Con la sesión resuelta, qué pasa en cada request protegida.'
      }
    },
    {
      id: 't-autorizacion',
      title: 'Autorización en cada request',
      lead: 'Tres guards globales deciden si la request llega al handler. El JWT se valida localmente; roles con lógica OR y permisos con lógica AND.',
      source: 'gateway/src/auth/* · gateway/src/common/guards/* · gateway/src/common/decorators/*',
      steps: [
        { title: 'Saltear rutas públicas', service: 'gateway', ref: 'gateway/src/auth/jwt-auth.guard.ts:6-23', sig: "JwtAuthGuard extends AuthGuard('jwt') · reflector.getAllAndOverride('isPublic')", does: ['Con `@Public()` deja pasar; si no, delega en passport-jwt.', 'Sin token, token inválido o vencido: **401**.'] },
        { title: 'Extraer y verificar el JWT', service: 'gateway', ref: 'gateway/src/auth/jwt.strategy.ts:15-25', sig: 'ExtractJwt.fromExtractors([fromAuthHeaderAsBearerToken(), req => req.cookies.access_token])', does: ['Prueba primero `Authorization: Bearer` (Swagger, móvil) y después la cookie (panel).', '`ignoreExpiration: false` con `JWT_ACCESS_SECRET`.'] },
        { title: 'Construir `req.user` sin ir a la base', service: 'gateway', ref: 'gateway/src/auth/jwt.strategy.ts:28-43', sig: 'validate(payload) → { userId: sub, roles, permissions, municipalityId, areaId, … }', does: ['Todo sale del token: un usuario desactivado conserva acceso hasta 15 minutos.'] },
        { title: 'RolesGuard: alcanza un rol', service: 'gateway', ref: 'gateway/src/common/guards/roles.guard.ts:7-27', sig: 'requiredRoles.some(role => user.roles?.includes(role))', does: ['Sin `@Roles` deja pasar. Si no coincide ninguno: **403** “Forbidden resource”.'] },
        { title: 'PermissionsGuard: exige todos', service: 'gateway', ref: 'gateway/src/common/guards/permissions.guard.ts:14-33', sig: 'required.every(p => userPerms.includes(p))', does: ['`@Roles(\'ADMIN\',\'AGENT\') @Permissions(\'VIEW_RECLAMOS\')` significa (ADMIN **o** AGENT) **y** VIEW_RECLAMOS.', 'Si falta alguno: **403** “No tenés permisos suficientes”.'] },
        { title: 'Inyectar usuario y contexto en el handler', service: 'gateway', ref: 'gateway/src/common/decorators/request-context.decorator.ts:3-26', sig: '@CurrentUser() user: JwtUser · @RequestContext() { ip, userAgent, userId, correlationId }', does: ['La IP es el primer valor de `x-forwarded-for` o `socket.remoteAddress`.', 'El contexto viaja a ms-auth, roles, permisos, configuración y auditoría.'] },
        { title: 'Proteger páginas del panel', service: 'admin', ref: 'admin-dashboard/src/components/private-route.tsx:4-10', sig: 'getServerUser() (lib/auth.server.ts:18-42) → redirect(\'/login\')', does: ['Sin sesión en SSR redirige a `/login`. No hay `middleware.ts` ni refresh en SSR.'] },
        { title: 'Mostrar u ocultar secciones', service: 'admin', ref: 'admin-dashboard/src/components/admin-dashboard.tsx:150-268', sig: 'isAgent · canViewReclamos · canManageAccess', does: ['El AGENT solo ve “Mis rutas”; métricas, auditoría y accesos requieren ADMIN.', 'Es solo UI: **la autorización real la impone el gateway**.'] }
      ],
      code: {
        ref: 'gateway/src/common/guards/permissions.guard.ts',
        start: 14,
        hl: [20, 29, 31],
        text: [
          '  canActivate(context: ExecutionContext): boolean {',
          '    const required = this.reflector.getAllAndOverride<string[]>(',
          '      PERMISSIONS_KEY,',
          '      [context.getHandler(), context.getClass()],',
          '    );',
          '',
          '    if (!required || required.length === 0) return true;',
          '',
          '    const req = context.switchToHttp().getRequest();',
          '    const user = req.user;',
          '',
          '    const userPerms: string[] = Array.isArray(user?.permissions)',
          '      ? user.permissions',
          '      : [];',
          '',
          '    const ok = required.every((p) => userPerms.includes(p));',
          '',
          "    if (!ok) throw new ForbiddenException('No tenés permisos suficientes');"
        ].join('\n'),
        caption: '`every`: todos los permisos declarados. En `RolesGuard` es `some`: alcanza con uno de los roles.'
      },
      notes: {
        say: 'Cada request protegida pasa por tres guards. El primero valida el JWT sin ir a la base; el segundo pide al menos uno de los roles; el tercero exige todos los permisos.',
        points: ['El token se busca primero en el header Bearer y después en la cookie.', 'req.user sale del token: no hay consulta por request.', 'El panel oculta secciones, pero la decisión la toma el gateway.'],
        q: '¿Qué pasa si desactivo un usuario?',
        a: 'Su próximo refresh falla. El access vigente sigue valiendo hasta 15 minutos porque el gateway no consulta la base en cada request.',
        transition: 'Los roles y permisos que evalúan estos guards se administran así.'
      }
    },
    {
      id: 't-rbac',
      title: 'Roles y permisos (RBAC con permisos directos)',
      lead: 'ms-auth es dueño del modelo; el panel lo administra a través del gateway, siempre con rol ADMIN más un permiso específico.',
      source: 'ms-auth/prisma/schema.prisma · ms-auth/src/roles · ms-auth/src/permissions · admin-dashboard/src/components/access-management-panel.tsx',
      steps: [
        { title: 'Modelo N:M con permisos directos', service: 'ms-auth', ref: 'ms-auth/prisma/schema.prisma:135-183', sig: 'Permission · Role · UserRole · RolePermission · UserPermission', does: ['Permisos efectivos = `UserPermission ∪ RolePermission` de sus roles.'] },
        { title: 'Seed de roles y permisos', service: 'ms-auth', ref: 'ms-auth/prisma/seed.ts:15-147', sig: 'roles ADMIN · AGENT · USER · 13 permisos', does: ['ADMIN tiene los 13; AGENT, `VIEW_RECLAMOS` y `MANAGE_RECLAMOS`; USER ninguno.', 'Usuarios demo sin municipio ni área (credenciales [REDACTED]).'] },
        { title: 'Panel de accesos', service: 'admin', ref: 'admin-dashboard/src/components/access-management-panel.tsx:93-668', sig: 'AccessManagementPanel → access-control.service.ts', does: ['CRUD de usuarios, roles y permisos.', '`PUT /api/roles/user/:id {rolesIds}`, `PUT /api/roles/:id/permissions`, `PUT /api/permissions/user/:id`.'] },
        { title: 'Controladores del gateway', service: 'gateway', ref: 'gateway/src/roles/roles.controller.ts:31-135', sig: "@Roles('ADMIN') + @Permissions('VIEW_ROLES' | 'MANAGE_ROLES' | 'VIEW_PERMISSIONS' | 'MANAGE_PERMISSIONS')", does: ['Envían `roles.*`, `user.roles.*`, `role.permissions.*` y `user.permissions.*` con `{ data, context }`.'] },
        { title: 'Reemplazo transaccional de asignaciones', service: 'ms-auth', ref: 'ms-auth/src/roles/roles.service.ts:305-335', sig: 'prisma.$transaction([userRole.deleteMany, userRole.createMany])', does: ['Reemplaza el conjunto completo: no hay estados intermedios.', 'Mismo esquema en `setRolePermissions` y `setUserPermissions`.'] },
        { title: 'Bajas protegidas', service: 'ms-auth', ref: 'ms-auth/src/roles/roles.service.ts:216-247', sig: 'deleteRole(id) · deletePermission(id)', does: ['No borra un rol asignado a usuarios activos ni un permiso en uso.', '`deleteUser` impide el auto-borrado con 400.'] },
        { title: 'Cuándo impacta un cambio', service: 'ms-auth', ref: 'ms-auth/src/auth/auth.service.ts:277-309', sig: 'refresh() recalcula roles y permisos', does: ['Los permisos viajan en el JWT: el cambio rige en el próximo refresh (≤ 12 min) o login.'] }
      ],
      code: {
        ref: 'ms-auth/src/auth/auth.service.ts',
        start: 136,
        hl: [138, 139],
        text: [
          '    const permissions = Array.from(',
          '      new Set([',
          '        ...userPerms.map((row) => row.permission.name),',
          '        ...rolePerms.map((row) => row.permission.name),',
          '      ]),',
          '    );'
        ].join('\n'),
        caption: 'Permisos efectivos: unión sin duplicados de permisos directos y de rol. Se recalculan en login y refresh.'
      },
      notes: {
        say: 'El modelo es RBAC con una extensión: además de los permisos que da el rol, se pueden asignar permisos directos a un usuario. El conjunto efectivo es la unión.',
        points: ['Las asignaciones se reemplazan en una transacción.', 'No se puede borrar un rol en uso.', 'El cambio impacta en el próximo refresh.'],
        q: '¿Qué roles existen?',
        a: 'El seed crea ADMIN, AGENT y USER. “Admin de plataforma” es un ADMIN sin municipio; el rol OFFICIAL aparece en routing pero no tiene seed.',
        transition: 'El otro eje de la autorización: el municipio.'
      }
    },
    {
      id: 't-ambito',
      title: 'Ámbito territorial: un municipio no ve a otro',
      lead: 'El gateway deriva `{municipalityId, areaId}` del JWT y lo **pisa** sobre la query; ms-reclamos y ms-routing filtran con ese ámbito.',
      source: 'gateway/src/reclamos/reclamos.controller.ts · ms-reclamos/src/reclamos/reclamos.service.ts · gateway/src/routing/routing.controller.ts',
      steps: [
        { title: 'Municipio y área en el usuario y el token', service: 'ms-auth', ref: 'ms-auth/prisma/schema.prisma:15-37', sig: 'User.municipalityId? · User.areaId? · @@index([municipalityId, areaId])', does: ['Se copian al JWT y a `req.user`. `Reclamo` tiene los mismos campos e índice.'] },
        { title: 'Calcular el ámbito del usuario', service: 'gateway', ref: 'gateway/src/reclamos/reclamos.controller.ts:277-298', sig: 'getTerritorialScope(user: JwtUser): ReclamoTerritorialScope', does: ['ADMIN sin municipio → `{}` (plataforma, alcance global).', 'Sin municipio → **403**; AGENT sin área → **403**.', 'Si no → `{ municipalityId, areaId? }`.'] },
        { title: 'El token pisa los filtros del cliente', service: 'gateway', ref: 'gateway/src/reclamos/reclamos.controller.ts:270-275', sig: 'applyTerritorialScope(query, user) → { ...query, ...scope }', does: ['Mandar otro `municipalityId` en la query no tiene efecto.', 'Se aplica en listar, ver, historial, revisar, nueva visita, cerrar, editar y borrar.'] },
        { title: 'El ámbito viaja en el payload NATS', service: 'gateway', ref: 'gateway/src/reclamos/reclamos.service.ts:50-360', sig: "send('reclamos.find-one', { id, ...scope }) · send('reclamos.close', { ...payload, ...scope })", does: ['Todas las operaciones sobre reclamos llevan el ámbito ya resuelto.'] },
        { title: 'Filtrar listados en ms-reclamos', service: 'ms-reclamos', ref: 'ms-reclamos/src/reclamos/reclamos.service.ts:114-135', sig: 'findAll(payload) · $transaction([findMany, count])', does: ['`municipalityId: payload.municipalityId || undefined`: en Prisma, `undefined` no filtra (ADMIN de plataforma).'] },
        { title: 'Fuera de ámbito responde 404', service: 'ms-reclamos', ref: 'ms-reclamos/src/reclamos/reclamos.service.ts:754-774', sig: 'findScopedReclamo(id, scope) · territorialScopeWhere(scope)', does: ['`findFirst({ where: { id, ...scope } })`: no revela que el reclamo existe en otro municipio.', 'Se usa antes de revisar, nueva visita, cerrar, editar y borrar.'] },
        { title: 'Ámbito en routing (gateway)', service: 'gateway', ref: 'gateway/src/routing/routing.controller.ts:317-341', sig: 'municipalityFor(user) · applyTerritorialScope(payload, user)', does: ['Rutas exige municipio **incluso al ADMIN**: 403 si no lo tiene.', 'Un no-ADMIN queda forzado a su área y a sus propias rutas (`userId = self`).'] },
        { title: 'Ámbito en ms-routing', service: 'ms-routing', ref: 'ms-routing/src/routing/routing.service.ts:127-132', sig: 'requireMunicipality(value)', does: ['Cada operación valida el municipio; además verifica que el actor pertenezca a la ruta (`:803-809`).'] }
      ],
      code: {
        ref: 'gateway/src/reclamos/reclamos.controller.ts',
        start: 277,
        hl: [278, 282, 288, 295],
        text: [
          '  private getTerritorialScope(user: JwtUser): ReclamoTerritorialScope {',
          "    if (user.roles.includes('ADMIN') && !user.municipalityId) {",
          '      return {};',
          '    }',
          '',
          '    if (!user.municipalityId) {',
          '      throw new ForbiddenException(',
          "        'El usuario no tiene un municipio configurado',",
          '      );',
          '    }',
          '',
          "    if (user.roles.includes('AGENT') && !user.areaId) {",
          '      throw new ForbiddenException(',
          "        'El usuario no tiene un area operativa configurada',",
          '      );',
          '    }',
          '',
          '    return {',
          '      municipalityId: user.municipalityId,',
          '      ...(user.areaId ? { areaId: user.areaId } : {}),',
          '    };'
        ].join('\n'),
        caption: 'Reglas del ámbito: plataforma, municipio obligatorio y área obligatoria para el agente.'
      },
      notes: {
        say: 'El aislamiento municipal se decide en el borde. El gateway toma municipio y área del token y los superpone a la query, así que el cliente no puede pedir datos de otro municipio.',
        points: ['ADMIN sin municipio es el administrador de plataforma.', 'Fuera de ámbito, ms-reclamos responde 404, no 403: no confirma que el reclamo exista.', 'Routing exige municipio siempre.'],
        q: '¿Qué impide que un mensaje NATS interno sin ámbito vea todo?',
        a: 'Nada en ms-reclamos: el aislamiento se garantiza en el gateway, que es el único borde. Los microservicios no son accesibles desde afuera.',
        transition: 'El municipio, además de aislar, se configura.'
      }
    },
    {
      id: 't-config',
      title: 'Configuración municipal',
      lead: 'ms-auth es dueño del catálogo: municipio, áreas, categorías, barrios y reglas. El sitio público lo consume para decidir qué categorías acepta.',
      source: 'admin-dashboard/src/components/municipal-config-panel.tsx · gateway/src/municipal-config · ms-auth/src/municipalities',
      steps: [
        { title: 'Panel de configuración', service: 'admin', ref: 'admin-dashboard/src/components/municipal-config-panel.tsx:28-500', sig: 'municipalConfigService.list(true) · save(toPayload(draft))', does: ['Pestañas General, Categorías, Territorio y Reglas.', 'Avisa si no hay categorías activas: WhatsApp y la web no podrán crear reclamos.'] },
        { title: 'Endpoint del gateway', service: 'gateway', ref: 'gateway/src/municipal-config/municipal-config.controller.ts:11-41', sig: "@Controller('municipalities/config') @Roles('ADMIN')", does: ['`GET` (con `includeInactive`), `GET :id` y `POST`.', 'Sin `@Permissions` ni control de pertenencia al municipio editado.'] },
        { title: 'Validación y envío', service: 'gateway', ref: 'gateway/src/municipal-config/municipal-config.service.ts:13-40', sig: "send('municipalities.config.upsert', { data, context: { ...context, userId } })", does: ['DTO: slug por regex y `defaultPriority` ∈ `alta | media | baja`. Timeout 10 s.'] },
        { title: 'Upsert transaccional en ms-auth', service: 'ms-auth', ref: 'ms-auth/src/municipalities/municipalities.service.ts:41-168', sig: 'prisma.$transaction(async tx => upsert por claves compuestas)', does: ['Áreas por `municipalityId_slug`, reglas por `municipalityId_key`.', 'Los elementos omitidos **se desactivan**, no se borran.'] },
        { title: 'Auditar sin exponer valores', service: 'ms-auth', ref: 'ms-auth/src/municipalities/municipalities.service.ts:170-183', sig: "audit.log({ action: 'MUNICIPAL_CONFIGURATION_SAVED' })", does: ['Metadata con conteos: `areaCount`, `categoryCount`, `neighborhoodCount`, `ruleCount`.'] },
        { title: 'Configuración pública para el sitio', service: 'gateway', ref: 'gateway/src/reclamos/reclamos.service.ts:233-266', sig: "@Public() GET /reclamos/public-config → resolvePublicMunicipality()", does: ['Lee `PUBLIC_MUNICIPALITY_ID` y pide `municipalities.config.get`.', 'Municipio inexistente o inactivo: **503**. Devuelve solo categorías activas.'] },
        { title: 'El alta pública respeta el catálogo', service: 'gateway', ref: 'gateway/src/reclamos/reclamos.service.ts:103-112', sig: 'createPublic(dto) → categoría habilitada', does: ['Categoría deshabilitada: 400 “La categoria no esta habilitada para este municipio.”'] }
      ],
      notes: {
        say: 'La configuración municipal define qué puede reclamar el ciudadano. El panel la guarda en una transacción y el sitio público la lee sin autenticación, solo las categorías activas.',
        points: ['Desactivar en lugar de borrar conserva la historia.', 'La auditoría guarda conteos, no valores.', 'El endpoint exige ADMIN pero no valida el municipio editado: lo marco como mejora.'],
        transition: 'Cada una de estas operaciones queda auditada. Veamos cómo.'
      }
    },
    {
      id: 't-auditoria',
      title: 'Auditoría transversal',
      lead: 'Un interceptor en el gateway y otro en cada microservicio emiten `audit.log`; ms-audit valida, redacciona, limita y guarda de forma idempotente.',
      source: 'gateway/src/audit · ms-*/src/audit/audit-logging.interceptor.ts · ms-audit/src/audit',
      steps: [
        { title: 'Interceptor HTTP del gateway', service: 'gateway', ref: 'gateway/src/audit/audit-logging.interceptor.ts:35-78', sig: 'intercept(context, next) → tap(publish SUCCESS) · catchError(publish ERROR)', does: ['Acción `HTTP.<MÉTODO>.<ruta>.SUCCESS|ERROR`; actor y municipio del JWT.', 'No incluye body, query, headers, IP ni user-agent.'] },
        { title: 'Publicar el evento', service: 'gateway', ref: 'gateway/src/audit/audit-logging.interceptor.ts:80-116', sig: "natsClient.emit('audit.log', { eventId: randomUUID(), level, metadata })", does: ['`ERROR` si ≥ 500, `WARNING` en 4xx, `INFO` en éxito.', 'Metadata: `transport`, `outcome`, `statusCode`, `durationMs`, `errorCode`.'] },
        { title: 'Interceptor NATS en cada microservicio', service: 'ms-reclamos', ref: 'ms-reclamos/src/audit/audit-logging.interceptor.ts:14-34', sig: "action = `NATS.${subject}.SUCCESS|ERROR` · finalize(publish)", does: ['Seis interceptores casi idénticos (auth, reclamos, routing, geo, notifications, ai).', 'Toman actor, municipio y correlationId del payload; no copian contenido.'] },
        { title: 'Eventos de negocio de ms-auth', service: 'ms-auth', ref: 'ms-auth/src/utils/audit.publisher.ts:19-45', sig: "AuditPublisher.log(options) → emit('audit.log', event)", does: ['`LOGIN_*`, `TOKEN_REFRESHED`, `LOGOUT`, `REFRESH_FAILED` (SECURITY) y cambios de RBAC.', 'Sin `SERVICE_NAME` en el entorno quedan como `unknown-service`.'] },
        { title: 'Consumidor en ms-audit', service: 'ms-audit', ref: 'ms-audit/src/audit/audit.controller.ts:13-24', sig: "@EventPattern('audit.log') handleAuditEvent(@Payload() event: AuditEventDto)", does: ['`ValidationPipe` contra `AuditEventDto` (longitudes, UUID, enum de nivel, fecha ISO).', 'Si falla, registra el error con el correlationId, sin el payload.'] },
        { title: 'Redacción y límite de tamaño', service: 'ms-audit', ref: 'ms-audit/src/audit/audit.service.ts:7-31', sig: 'sanitizeMetadata(value, depth) · metadataLimitBytes = 32 * 1024', does: ['Reemplaza por `[REDACTED]` claves como password, token, email, phone, dni, address, text o prompt.', 'Metadata mayor a 32 KB: el evento se rechaza.'] },
        { title: 'Persistencia idempotente', service: 'ms-audit', ref: 'ms-audit/src/audit/audit.service.ts:49-56', sig: 'auditLog.upsert({ where: { eventId }, create: data, update: {} })', does: ['Un reenvío del mismo `eventId` no duplica.', '`AuditLog` con 8 índices (fecha, servicio, acción, entidad, actor, municipio, entidad-id, correlación).'] },
        { title: 'Consulta paginada', service: 'gateway', ref: 'gateway/src/audit/audit.controller.ts:11-29', sig: "@Controller('audit/logs') @Roles('ADMIN') → send('audit.get.logs')", does: ['Un ADMIN con municipio queda forzado a su municipio.', 'ms-audit filtra por igualdad, rango de fechas, orden `createdAt desc`, hasta 100 por página.'] },
        { title: 'Panel de auditoría', service: 'admin', ref: 'admin-dashboard/src/components/audit-logs-panel.tsx:61-132', sig: 'auditService.list({ ...filters, page, limit })', does: ['Filtros por servicio, actor, acción, nivel, entidad, municipio, correlación y fechas.'] }
      ],
      code: {
        ref: 'ms-audit/src/audit/audit.service.ts',
        start: 10,
        hl: [18],
        text: [
          'function sanitizeMetadata(value: unknown, depth = 0): unknown {',
          "  if (depth > 8) return '[MAX_DEPTH]';",
          '  if (Array.isArray(value)) return value.map((item) => sanitizeMetadata(item, depth + 1));',
          "  if (!value || typeof value !== 'object') return value;",
          '',
          '  return Object.fromEntries(',
          '    Object.entries(value).map(([key, item]) => [',
          '      key,',
          "      secretKey.test(key) ? '[REDACTED]' : sanitizeMetadata(item, depth + 1),",
          '    ]),',
          '  );',
          '}'
        ].join('\n'),
        caption: 'Redacción recursiva por nombre de clave, hasta profundidad 8, antes de guardar.'
      },
      notes: {
        say: 'La auditoría es transversal porque no la escribe cada caso de uso: la produce un interceptor. El gateway audita cada request HTTP y cada microservicio audita cada mensaje NATS que procesa.',
        points: ['Se publica con emit: auditar nunca bloquea la operación.', 'ms-audit redacciona datos sensibles y es idempotente por eventId.', 'Límite: los 401 y 403 de los guards no se auditan porque el interceptor corre después.'],
        q: '¿Qué pasa si ms-audit está caído?',
        a: 'audit.log viaja por NATS core, fire-and-forget: el evento se pierde y la operación sigue. Para garantizar entrega haría falta JetStream u outbox.',
        transition: 'Para unir eventos de distintos servicios está el correlation id.'
      }
    },
    {
      id: 't-correlacion',
      title: 'Correlation id: hasta dónde llega',
      lead: 'El gateway valida o genera un UUID v4 por request y lo devuelve en `x-correlation-id`. Viaja en `context` a ms-auth y ms-audit; en reclamos y routing la cadena se corta.',
      source: 'gateway/src/audit/audit-logging.interceptor.ts · gateway/src/common/decorators/request-context.decorator.ts',
      steps: [
        { title: 'Validar o generar el id', service: 'gateway', ref: 'gateway/src/audit/audit-logging.interceptor.ts:118-123', sig: 'correlationId(header) → UUID v4 válido o randomUUID()', does: ['Un valor que no es UUID v4 se reemplaza: no se confía en texto arbitrario.'] },
        { title: 'Guardarlo y devolverlo', service: 'gateway', ref: 'gateway/src/audit/audit-logging.interceptor.ts:46-47', sig: "request.correlationId = id · response.setHeader('x-correlation-id', id)", does: ['El cliente puede citar el id de su request al reportar un problema.'] },
        { title: 'Pasarlo al contexto', service: 'gateway', ref: 'gateway/src/common/decorators/request-context.decorator.ts:24', sig: "correlationId: request.correlationId ?? headers['x-correlation-id']", does: ['Viaja como `context.correlationId` en `auth.*`, `users.*`, `roles.*`, permisos, `municipalities.config.*` y `audit.get.logs`.'] },
        { title: 'Leerlo en el microservicio', service: 'ms-reclamos', ref: 'ms-reclamos/src/audit/audit-logging.interceptor.ts:21', sig: 'data.correlationId ?? context.correlationId ?? payload.correlationId ?? randomUUID()', does: ['Si no llega, el interceptor genera uno nuevo.'] },
        { title: 'Dónde se corta', service: 'gateway', ref: 'gateway/src/reclamos/reclamos.service.ts:50-360', sig: "send('reclamos.find-all', query) — sin context", does: ['Las llamadas a ms-reclamos y ms-routing no llevan el id del request: una acción queda con dos ids.', 'El proxy del panel tampoco reenvía `x-correlation-id`.'] },
        { title: 'Correlación ligada al reclamo', service: 'ms-reclamos', ref: 'ms-reclamos/src/reclamos/reclamos.service.ts:776-805', sig: "emit('reclamos.v1.status.changed', { correlationId: reclamo.correlationId, idempotencyKey })", does: ['El ciclo de vida usa el `correlationId` **persistido** del reclamo (único).', '`idempotencyKey = ${id}:${actualizadoEn}:${estado}`.'] },
        { title: 'Correlación del canal entrante', service: 'gateway', ref: 'gateway/src/inbound/inbound.service.ts:194-227', sig: "correlationId: crypto.randomUUID() → send('ai.process-inbound-message')", does: ['Cada lote de mensajes del ciudadano tiene su propio id hacia ms-ai.'] }
      ],
      code: {
        ref: 'gateway/src/audit/audit-logging.interceptor.ts',
        start: 35,
        hl: [40, 46, 47],
        text: [
          '  intercept(context: ExecutionContext, next: CallHandler) {',
          "    if (context.getType() !== 'http') return next.handle();",
          '',
          '    const request = context.switchToHttp().getRequest<AuditRequest>();',
          '    const response = context.switchToHttp().getResponse<Response>();',
          "    const correlationId = this.correlationId(request.headers['x-correlation-id']);",
          '    const startedAt = Date.now();',
          '    const route = this.routeName(request);',
          '    const actionPrefix = `HTTP.${request.method}.${route}`.slice(0, 96);',
          '    const entityId = request.params?.id ?? request.params?.reclamoId ?? request.params?.planId;',
          '',
          '    request.correlationId = correlationId;',
          "    response.setHeader('x-correlation-id', correlationId);"
        ].join('\n'),
        caption: 'El mismo interceptor que audita es el que fija el correlation id del request.'
      },
      notes: {
        say: 'El correlation id permite unir en la auditoría todo lo que generó una request. Hoy llega completo a autenticación y administración; en reclamos y routing cada servicio genera el suyo.',
        points: ['Se acepta un id externo solo si es UUID v4.', 'El ciclo de vida del reclamo usa su correlationId persistido.', 'Propagarlo a reclamos y routing es un cambio acotado: agregar context al payload.'],
        transition: 'Otro consumidor transversal del ámbito municipal: las métricas.'
      }
    },
    {
      id: 't-metricas',
      title: 'Métricas municipales',
      lead: 'Dos fuentes, reclamos y rutas, siempre con un municipio resuelto. Devuelven solo agregados: conteos, tasas, tiempos y series.',
      source: 'admin-dashboard/src/components/reclamos-metrics-panel.tsx · gateway · ms-reclamos · ms-routing',
      steps: [
        { title: 'Panel de métricas', service: 'admin', ref: 'admin-dashboard/src/components/reclamos-metrics-panel.tsx:106-217', sig: 'getReclamoMetrics(...) ‖ getRoutingMetrics(...)', does: ['Pide ambas en paralelo. ADMIN de plataforma elige municipio; el municipal lo ve fijo.'] },
        { title: 'Ámbito para métricas de reclamos', service: 'gateway', ref: 'gateway/src/reclamos/reclamos.controller.ts:187-203', sig: "@Roles('ADMIN','AGENT') @Permissions('VIEW_RECLAMOS') @Get('metrics')", does: ['Solo un ADMIN sin municipio puede elegirlo por query.', 'Sin municipio: 403 “Debe asignarse un municipio antes de consultar metricas”.'] },
        { title: 'Validar el rango', service: 'ms-reclamos', ref: 'ms-reclamos/src/reclamos/reclamos.service.ts:167-190', sig: 'getMetrics(dto: ReclamoMetricsDto)', does: ['`municipalityId` obligatorio; por defecto últimos 30 días.', '`from ≥ to` o más de 366 días: 400.'] },
        { title: 'Calcular agregados', service: 'ms-reclamos', ref: 'ms-reclamos/src/reclamos/reclamos.service.ts:190-265', sig: 'groupBy · $queryRaw date_trunc · percentile_cont(0.5)', does: ['Por estado, categoría, prioridad, canal y área; variación contra el período anterior.', 'Tiempo promedio y mediana de resolución en horas.'] },
        { title: 'Métricas de rutas', service: 'gateway', ref: 'gateway/src/routing/routing.controller.ts:137-150', sig: "@Roles('ADMIN') @Permissions('VIEW_RECLAMOS') @Get('metrics')", does: ['Municipio del token o de la query; si falta: 403.'] },
        { title: 'Calcular agregados de rutas', service: 'ms-routing', ref: 'ms-routing/src/routing/routing.service.ts:407-488', sig: 'getMetrics(dto) → groupBy plan · ruta · parada · intervención', does: ['Tasas de rutas y paradas completadas, distancia, duración y evidencias.', 'Sin dimensión de área.'] }
      ],
      notes: {
        say: 'Las métricas no devuelven filas: solo agregados por municipio. El municipio sale del token, salvo para el administrador de plataforma, que elige cuál mirar.',
        points: ['Se comparan contra el período anterior de igual longitud.', 'La mediana usa percentile_cont en PostgreSQL.', 'Rutas no tiene dimensión de área.'],
        transition: 'Por último, las defensas del borde público.'
      }
    },
    {
      id: 't-endurecimiento',
      title: 'Endurecimiento del borde público',
      lead: 'Los únicos caminos sin JWT son el webhook de Meta, el alta y seguimiento web y la configuración pública. Cada uno tiene su defensa.',
      source: 'gateway/src/webhooks · gateway/src/reclamos/reclamos.service.ts · gateway/src/inbound · ms-ai/src/ai-security',
      steps: [
        { title: 'Firma HMAC del webhook', service: 'gateway', ref: 'gateway/src/webhooks/handlers/signature-validation.handler.ts:39-76', sig: 'validateSignature(rawBody?: Buffer, signatureHeader?: string): void', does: ['HMAC-SHA256 del body crudo con el App Secret contra `X-Hub-Signature-256`.', 'Comparación en tiempo constante. Sin secreto: 503; firma ausente o inválida: 403.'] },
        { title: 'Deduplicar y limitar el webhook', service: 'redis', ref: 'gateway/src/webhooks/webhooks.service.ts:30-49', sig: 'signature.setNext(duplicate).setNext(rateLimit).setNext(dispatch)', does: ['`SET NX EX` por `messageId` (1 h).', '120 eventos por 60 s por cuenta WABA; al exceder responde 200 `rate_limited` para que Meta no reintente.'] },
        { title: 'Rate limit de endpoints públicos', service: 'redis', ref: 'gateway/src/reclamos/reclamos.service.ts:268-299', sig: 'checkIpRateLimit(purpose, clientIp, maxRequests, windowSeconds)', does: ['Clave con la IP **hasheada** (sha256). Alta: 5 por hora; seguimiento: 10 por 15 min.', 'Excedido: 429. Redis caído: **503** (falla cerrado).'] },
        { title: 'Sanear e idempotencia del inbound', service: 'gateway', ref: 'gateway/src/inbound/inbound.service.ts:83-106', sig: 'Sanitize → Idempotency → PersistContext → DebounceDispatch', does: ['Normaliza texto y contacto; `SET NX EX` por canal y `externalMessageId`.', '`POST /inbound/messages` rechaza WhatsApp con 403: solo entra por el webhook firmado.'] },
        { title: 'Estrategias de seguridad de la IA', service: 'ms-ai', ref: 'ms-ai/src/ai-process/ai-process.module.ts:36-60', sig: 'INPUT_SECURITY_STRATEGIES = [InputLength, PromptInjection, SensitiveAccess, ClaimKeyword]', does: ['Longitud máxima 2000, 19 patrones de prompt injection y palabras sensibles.', 'Rechazo: 400 “Solicitud rechazada por validación de seguridad.”'] },
        { title: 'Rate limit de la IA', service: 'ms-ai', ref: 'ms-ai/src/ai-process/ai-security.service.ts:73-122', sig: 'checkRateLimit(clientId) → ai:rate_limit:min / :hour', does: ['100 por minuto y 1000 por hora. Si Redis falla **deja pasar** (falla abierto).'] },
        { title: 'Secretos fuera del código', service: 'gateway', ref: 'ms-auth/src/auth/jwt.service.ts:15-24', sig: 'process.env.JWT_ACCESS_SECRET · JWT_REFRESH_SECRET (valores [REDACTED])', does: ['Gateway y ms-auth no arrancan si faltan los secretos JWT.', 'Contraseñas bcrypt 12; refresh tokens bcrypt 10.'] }
      ],
      code: {
        ref: 'gateway/src/webhooks/handlers/signature-validation.handler.ts',
        start: 63,
        hl: [63, 72, 74],
        text: [
          '    const expectedSignature = `sha256=${createHmac(\'sha256\', appSecret)',
          '      .update(rawBody)',
          "      .digest('hex')}`;",
          '',
          "    const provided = Buffer.from(signatureHeader, 'utf8');",
          "    const expected = Buffer.from(expectedSignature, 'utf8');",
          '',
          '    if (',
          '      provided.length !== expected.length ||',
          '      !timingSafeEqual(provided, expected)',
          '    ) {',
          "      throw new ForbiddenException('Firma X-Hub-Signature-256 inválida');",
          '    }'
        ].join('\n'),
        caption: '`timingSafeEqual` evita filtrar la firma por diferencias de tiempo de comparación.'
      },
      notes: {
        say: 'El borde público tiene una defensa por camino: firma HMAC en el webhook, deduplicación y rate limit en Redis, rate limit por IP hasheada en la web y estrategias de seguridad en la IA.',
        points: ['El rate limit público falla cerrado; el de la IA, abierto.', 'Responder 200 a Meta al limitar evita reintentos en cascada.', 'No hay rate limit en el login ni CORS restrictivo: trabajo futuro.'],
        q: '¿Cómo saben que el webhook viene de Meta?',
        a: 'Calculamos HMAC-SHA256 del body crudo con el App Secret y lo comparamos en tiempo constante con X-Hub-Signature-256.',
        transition: 'Cierro la capa con los contratos y estados.'
      }
    }
  ],

  tables: [
    {
      id: 'subjects',
      title: 'Subjects NATS transversales',
      subtitle: '`send` espera respuesta; `emit` es un evento sin respuesta.',
      columns: ['Subject', 'Tipo', 'Emisor', 'Receptor'],
      mono: [0, 2, 3],
      perSlide: 9,
      source: 'gateway/src/*/*.service.ts · ms-auth · ms-audit · ms-reclamos',
      rows: [
        ['auth.login · auth.refresh · auth.logout', 'send', 'gateway auth.service.ts:25/50/63', 'ms-auth auth.controller.ts:27/38/48'],
        ['auth.register', 'send', 'gateway auth.service.ts:40', 'ms-auth auth.controller.ts:16'],
        ['users.get.all · users.get.id · users.create · users.update · users.delete · users.toggle.status', 'send', 'gateway auth.service.ts:80-159', 'ms-auth auth.controller.ts:62-134'],
        ['roles.* · user.roles.get/set · role.permissions.get/set', 'send', 'gateway roles.service.ts:20-155', 'ms-auth roles.controller.ts:10-85'],
        ['permissions.all · permission.* · user.permissions.get/set', 'send', 'gateway permissions.service.ts:23-136', 'ms-auth permissions.controller.ts:10-72'],
        ['municipalities.config.list · .get · .upsert', 'send', 'gateway municipal-config.service.ts:13/24/32', 'ms-auth municipalities.controller.ts:19/24/29'],
        ['audit.log', '**emit**', 'gateway + 6 ms (interceptores) · ms-auth audit.publisher.ts:43', 'ms-audit audit.controller.ts:13'],
        ['audit.get.logs', 'send', 'gateway audit.service.ts:14', 'ms-audit audit.controller.ts:26'],
        ['reclamos.metrics.summary', 'send', 'gateway reclamos.service.ts:63', 'ms-reclamos reclamos.controller.ts:45'],
        ['routing.metrics.summary', 'send', 'gateway routing.service.ts:56', 'ms-routing routing.controller.ts'],
        ['reclamos.find-all · find-one · history · update · remove', 'send', 'gateway reclamos.service.ts:50-360', 'ms-reclamos reclamos.controller.ts:37-108'],
        ['reclamos.v1.status.changed', '**emit**', 'ms-reclamos reclamos.service.ts:802', 'ms-notifications']
      ],
      note: 'No existen `auth.validate-token` ni `auth.refresh-token`: el JWT se valida localmente en el gateway.',
      notes: { say: 'Estos son los subjects que usa la capa transversal. Todo lo administrativo es send con {data, context}; la auditoría y el cambio de estado son emit.', points: ['audit.log tiene siete emisores y un único consumidor.', 'El JWT no se valida por NATS.'] }
    },
    {
      id: 'permisos',
      title: 'Permisos del seed y endpoints que los exigen',
      subtitle: 'ADMIN tiene los trece; AGENT solo ver y gestionar reclamos; USER ninguno.',
      columns: ['Permiso', 'ADMIN', 'AGENT', 'Endpoints'],
      mono: [0],
      perSlide: 7,
      source: 'ms-auth/prisma/seed.ts:15-147 · gateway/src/**/*.controller.ts',
      rows: [
        ['VIEW_RECLAMOS', '✔', '✔', '`GET /reclamos`, `/:id`, `/:id/history`, `/reclamos/metrics`, `/routing/rules`, `/routing/metrics`, planes'],
        ['MANAGE_RECLAMOS', '✔', '✔', '`POST /reclamos`, `PATCH /:id`, revisión, nueva visita, cierre; simular, generar y confirmar rutas'],
        ['DELETE_RECLAMOS', '✔', '—', '`DELETE /reclamos/:id`'],
        ['VIEW_USERS · VIEW_DETAIL_USER', '✔', '—', '`GET /auth/users`, `GET /auth/users/:id`'],
        ['CREATE_USER · UPDATE_USER · DELETE_USER · TOGGLE_STATUS_USER', '✔', '—', 'Alta, edición, baja y activación de usuarios'],
        ['VIEW_ROLES · MANAGE_ROLES', '✔', '—', '`GET /roles`, `POST /roles`, `GET|PUT /roles/user/:id`'],
        ['VIEW_PERMISSIONS · MANAGE_PERMISSIONS', '✔', '—', '`GET|PUT /roles/:id/permissions`, `/permissions…`']
      ],
      note: 'Con rol pero sin permiso: `GET /audit/logs`, `/municipalities/config` y `GET /inbound/messages/context` (solo ADMIN). `OFFICIAL` aparece en routing pero no tiene seed.',
      notes: { say: 'El seed define tres roles y trece permisos. El agente solo puede ver y gestionar reclamos.', points: ['Las rutas de auditoría y configuración piden solo el rol ADMIN.'] }
    },
    {
      id: 'alcance',
      title: 'Qué ve cada perfil',
      subtitle: 'El mismo rol cambia de alcance según tenga o no municipio y área en su usuario.',
      columns: ['Perfil', 'Reclamos', 'Rutas', 'Métricas', 'Auditoría'],
      perSlide: 6,
      source: 'gateway/src/reclamos/reclamos.controller.ts:270-298 · gateway/src/routing/routing.controller.ts:317-341 · gateway/src/audit/audit.controller.ts:24-26',
      rows: [
        ['ADMIN sin municipio (plataforma)', 'Global; puede filtrar por query', '403: necesita municipio', 'Elige el municipio', 'Todo'],
        ['ADMIN con municipio', 'Su municipio', 'Su municipio', 'Su municipio', 'Forzada a su municipio'],
        ['AGENT', 'Municipio **y** área obligatorios', 'Su área; solo sus rutas', '403 en rutas', '403'],
        ['Ciudadano (web pública)', 'Municipio = `PUBLIC_MUNICIPALITY_ID`', '—', '—', '—']
      ],
      notes: { say: 'Esta tabla resume el aislamiento: el alcance depende del rol y de si el usuario tiene municipio y área asignados.', points: ['El ADMIN de plataforma no opera rutas sin elegir municipio.'] }
    },
    {
      id: 'redis',
      title: 'Usos de Redis',
      subtitle: 'Dos clientes: gateway y ms-ai. Persistencia AOF en el compose.',
      columns: ['Prefijo de clave', 'Servicio', 'Uso', 'Límite / TTL'],
      mono: [0],
      source: 'gateway/src/webhooks · gateway/src/inbound · gateway/src/reclamos/reclamos.service.ts:268-299 · ms-ai/src/ai-process/ai-security.service.ts',
      rows: [
        ['gateway:webhook:webhook:dedup:<wamid>', 'gateway', 'Deduplicación del webhook de Meta', '`WEBHOOK_DEDUP_TTL_SECONDS` (3600)'],
        ['gateway:webhook:webhook:ratelimit:<wabaId>', 'gateway', 'Rate limit por cuenta WABA', '120 / 60 s'],
        ['gateway:inbound:idempotency:<canal>:<id>', 'gateway', 'Idempotencia del canal entrante', '`INBOUND_IDEMPOTENCY_TTL_SECONDS`'],
        ['gateway:inbound:*', 'gateway', 'Contexto, historial y debounce de mensajes', 'TTL `INBOUND_*`'],
        ['smartservice:public-claims:ratelimit:<sha256(ip)>', 'gateway', 'Alta pública', '5 / 3600 s · 503 si Redis cae'],
        ['smartservice:public-tracking:ratelimit:<sha256(ip)>', 'gateway', 'Seguimiento público', '10 / 900 s · 503 si Redis cae'],
        ['ms-ai:conversation:*', 'ms-ai', 'Estado de la conversación', '`AI_CONVERSATION_TTL_SECONDS`'],
        ['ai:rate_limit:min: · ai:rate_limit:hour:', 'ms-ai', 'Rate limit de IA', '100 / min · 1000 / h · falla abierto']
      ],
      notes: { say: 'Redis tiene usos acotados: idempotencia, debounce, estado de conversación y límites de tasa. No guarda datos de negocio definitivos.', points: ['Las IP se guardan hasheadas.'] }
    }
  ],

  stateMachines: [
    {
      id: 'pipeline',
      title: 'Recorrido de una request protegida',
      subtitle: 'Cada caja puede cortar la request; el interceptor envuelve solo lo que pasó los guards.',
      width: 1000,
      height: 520,
      source: 'gateway/src/app.module.ts:46-57 · gateway/src/audit/audit-logging.interceptor.ts:35-78',
      nodes: [
        { id: 'req', label: 'Request HTTP', sub: '/api/…', x: 400, y: 70, w: 200, tone: 'start' },
        { id: 'jwt', label: 'JwtAuthGuard', sub: '@Public o JWT válido', x: 400, y: 200, w: 230 },
        { id: 'roles', label: 'RolesGuard', sub: 'some(rol)', x: 400, y: 330, w: 200 },
        { id: 'perms', label: 'PermissionsGuard', sub: 'every(permiso)', x: 400, y: 460, w: 210 },
        { id: 'audit', label: 'AuditLoggingInterceptor', sub: 'correlationId · emit audit.log', x: 790, y: 460, w: 270 },
        { id: 'handler', label: 'Handler + ámbito', sub: 'getTerritorialScope → NATS', x: 790, y: 330, w: 250 },
        { id: 'ok', label: 'Respuesta', sub: 'x-correlation-id', x: 790, y: 200, w: 200, tone: 'end' },
        { id: 'e401', label: '401', sub: 'sin auditar', x: 100, y: 200, tone: 'bad', w: 150 },
        { id: 'e403', label: '403', sub: 'sin auditar', x: 100, y: 395, tone: 'bad', w: 150 }
      ],
      edges: [
        { from: 'req', to: 'jwt', label: 'entra', lx: 40 },
        { from: 'jwt', to: 'roles', label: 'req.user', lx: 50 },
        { from: 'roles', to: 'perms', label: 'algún rol', lx: 54 },
        { from: 'perms', to: 'audit', label: 'todos los permisos', ly: -12 },
        { from: 'audit', to: 'handler', label: 'next.handle()', lx: 64 },
        { from: 'handler', to: 'ok', label: 'tap → SUCCESS', lx: 68 },
        { from: 'jwt', to: 'e401', label: 'sin token\no vencido', dashed: true, ly: -14 },
        { from: 'roles', to: 'e403', label: 'ningún rol', dashed: true, ly: -14 },
        { from: 'perms', to: 'e403', label: 'falta permiso', dashed: true, ly: 26 }
      ],
      notes: { say: 'Este diagrama ordena lo que vimos: tres guards en serie y recién después el interceptor. Por eso los rechazos de autorización no quedan auditados.', points: ['401 lo produce passport-jwt.', '403 lo producen RolesGuard y PermissionsGuard.', 'El handler aplica el ámbito antes de llamar por NATS.'] }
    },
    {
      id: 'sesion',
      title: 'Ciclo de vida de la sesión',
      subtitle: 'Access de 15 minutos, refresh de 7 días con rotación y revocación total en logout.',
      width: 1000,
      height: 520,
      source: 'ms-auth/src/auth/auth.service.ts · ms-auth/src/auth/refresh-token.service.ts · admin-dashboard/src/lib/api-client.ts',
      nodes: [
        { id: 'anon', label: 'Sin sesión', sub: '/login', x: 120, y: 260, tone: 'start' },
        { id: 'activa', label: 'Sesión activa', sub: 'access 15 min · refresh 7 d', x: 430, y: 120, w: 250 },
        { id: 'vencido', label: 'Access vencido', sub: '401 del gateway', x: 820, y: 120, w: 210 },
        { id: 'rotado', label: 'Refresh rotado', sub: 'revokedAt + nuevo hash', x: 820, y: 390, w: 230 },
        { id: 'revocada', label: 'Sesiones revocadas', sub: 'revokeByUser', x: 430, y: 400, tone: 'bad', w: 230 }
      ],
      edges: [
        { from: 'anon', to: 'activa', label: 'login OK' },
        { from: 'activa', to: 'vencido', label: 'pasan 15 min' },
        { from: 'vencido', to: 'rotado', label: 'POST /auth/refresh', lx: 80 },
        { from: 'activa', to: 'rotado', label: 'refresh cada 720 s', curve: 60, lx: -40, ly: 30 },
        { from: 'rotado', to: 'activa', label: 'Set-Cookie nuevas', curve: 60, lx: 50, ly: -20 },
        { from: 'activa', to: 'revocada', label: 'logout', lx: 34, ly: 70 },
        { from: 'revocada', to: 'anon', label: 'clearAuthCookies' },
        { from: 'vencido', to: 'anon', label: 'refresh inválido → /login', dashed: true, curve: -120, ly: -10 }
      ],
      notes: { say: 'El refresh proactivo hace que en la práctica el usuario pase de sesión activa a refresh rotado sin ver el 401.', points: ['Un refresh revocado no vuelve a validar.', 'El logout revoca todas las sesiones del usuario.'] }
    }
  ],

  patternsLead: 'Los patrones de la capa transversal están en clases concretas: se pueden abrir y mostrar.',
  patterns: [
    { name: 'API Gateway + BFF', kind: 'Arquitectura', classes: 'gateway Nest · proxyGatewayAuth (Next.js)', ref: 'admin-dashboard/src/lib/gateway-auth-proxy.ts:17', why: 'Un solo borde HTTP concentra seguridad; el BFF mantiene las cookies en el dominio del panel.' },
    { name: 'Chain of Responsibility', kind: 'Comportamiento', classes: 'JwtAuthGuard → RolesGuard → PermissionsGuard', ref: 'gateway/src/app.module.ts:46-57', why: 'Cada guard decide si corta o deja pasar; el orden de registro es el de ejecución.' },
    { name: 'Chain of Responsibility (webhook)', kind: 'Comportamiento', classes: 'SignatureValidation → DuplicateMessage → RateLimit → Dispatch', ref: 'gateway/src/webhooks/webhooks.service.ts:30-49', why: 'Agregar una validación es insertar un eslabón con `setNext`.' },
    { name: 'Template Method', kind: 'Comportamiento', classes: 'AbstractWebhookHandler.setNext() / handle()', ref: 'gateway/src/inbound/handlers/abstract-webhook.handler.ts:6-11', why: 'La base fija el encadenamiento; cada handler del inbound implementa su paso.' },
    { name: 'Strategy', kind: 'Comportamiento', classes: 'JwtStrategy · InputSecurityStrategy (4 implementaciones)', ref: 'ms-ai/src/ai-process/ai-process.module.ts:36-60', why: 'Passport elige cómo autenticar; ms-ai aplica una lista inyectable de validaciones de entrada.' },
    { name: 'Interceptor (AOP)', kind: 'Estructural', classes: 'AuditLoggingInterceptor (HTTP y NATS)', ref: 'gateway/src/audit/audit-logging.interceptor.ts:35', why: 'La auditoría no se escribe en cada caso de uso: envuelve todos los handlers.' },
    { name: 'Decorator (metadata)', kind: 'Estructural', classes: '@Public · @Roles · @Permissions · @CurrentUser · @RequestContext', ref: 'gateway/src/common/decorators/roles.decorator.ts:3-5', why: 'La política de acceso se declara junto al endpoint y la leen los guards con `Reflector`.' },
    { name: 'Publish/Subscribe', kind: 'Integración', classes: "emit('audit.log') → @EventPattern('audit.log')", ref: 'ms-audit/src/audit/audit.controller.ts:13', why: 'Siete emisores y un consumidor desacoplados: auditar no bloquea la operación.' },
    { name: 'Idempotent Consumer', kind: 'Integración', classes: 'auditLog.upsert({ where: { eventId } }) · SET NX EX', ref: 'ms-audit/src/audit/audit.service.ts:49-56', why: 'Un reenvío no duplica auditoría ni procesa dos veces un mensaje de WhatsApp.' },
    { name: 'Database per service', kind: 'Arquitectura', classes: 'smartservice_auth · _reclamos · _routing · _notifications · _audit', ref: 'docker-compose.yml:1-78', why: 'Ningún servicio lee la base de otro: todo cruza por NATS.' },
    { name: 'Unit of Work', kind: 'Persistencia', classes: 'prisma.$transaction([deleteMany, createMany])', ref: 'ms-auth/src/roles/roles.service.ts:326-335', why: 'Las asignaciones de roles y permisos se reemplazan de forma atómica.' },
    { name: 'Rate limiter (ventana fija)', kind: 'Resiliencia', classes: 'checkIpRateLimit · RateLimitHandler · checkRateLimit', ref: 'gateway/src/reclamos/reclamos.service.ts:268-299', why: '`INCR` + `EXPIRE` en Redis; el público falla cerrado y la IA falla abierto.' }
  ],

  errorsLead: 'Cómo responde la capa transversal cuando algo falla, y qué ve el usuario.',
  errors: [
    { when: 'Email inexistente, usuario inactivo o contraseña incorrecta', then: '**401 “Credenciales inválidas”** en los tres casos; se audita `LOGIN_FAILED` (SECURITY).', ref: 'ms-auth/src/auth/auth.service.ts:66-96' },
    { when: 'Usuario sin roles', then: 'ms-auth lanza 403; el gateway lo muestra como **401**.', ref: 'gateway/src/auth/auth.service.ts:30-31' },
    { when: 'Sin token, token inválido o access vencido', then: '**401** de passport-jwt; el panel intenta un refresh y reintenta.', ref: 'admin-dashboard/src/lib/api-client.ts:37-51' },
    { when: 'Refresh vencido, inválido o ya rotado', then: '**401 “Refresh inválido o vencido”**; el panel va a `/login` con “La sesion expiro”.', ref: 'gateway/src/auth/auth.service.ts:55-56' },
    { when: 'Refresh de un usuario desactivado', then: '**401** y auditoría `REFRESH_FAILED`.', ref: 'ms-auth/src/auth/auth.service.ts:259-271' },
    { when: 'Rol insuficiente', then: '**403 “Forbidden resource”** (no se audita).', ref: 'gateway/src/common/guards/roles.guard.ts:26' },
    { when: 'Falta un permiso', then: '**403 “No tenés permisos suficientes”** (no se audita).', ref: 'gateway/src/common/guards/permissions.guard.ts:31' },
    { when: 'Operador sin municipio o agente sin área', then: '**403** “El usuario no tiene un municipio configurado” / “…area operativa configurada”.', ref: 'gateway/src/reclamos/reclamos.controller.ts:282-291' },
    { when: 'Operar rutas sin municipio (incluso ADMIN)', then: '**403** “El usuario debe tener un municipio configurado para operar rutas”.', ref: 'gateway/src/routing/routing.controller.ts:317-323' },
    { when: 'Reclamo de otro municipio o área', then: '**404**: no revela que existe.', ref: 'ms-reclamos/src/reclamos/reclamos.service.ts:754-765' },
    { when: 'Campos extra en el body', then: '**400** por `forbidNonWhitelisted`.', ref: 'gateway/src/main.ts:16-22' },
    { when: 'Rate limit público excedido', then: '**429** “Se alcanzo el limite de solicitudes…”.', ref: 'gateway/src/reclamos/reclamos.service.ts:283-287' },
    { when: 'Redis caído en endpoints públicos', then: '**503**: falla cerrado.', ref: 'gateway/src/reclamos/reclamos.service.ts:289-297' },
    { when: 'Firma del webhook ausente o inválida / secreto no configurado', then: '**403** / **503**.', ref: 'gateway/src/webhooks/handlers/signature-validation.handler.ts:44-75' },
    { when: 'Rate limit del webhook', then: '**200** con `rate_limited`: Meta no reintenta.', ref: 'gateway/src/webhooks/handlers/rate-limit.handler.ts:48' },
    { when: 'Municipio público no configurado o inactivo', then: '**503** en `public-config` y en el alta web.', ref: 'gateway/src/reclamos/reclamos.service.ts:247-266' },
    { when: 'Gateway inaccesible desde el panel', then: '**502 GatewayUnavailable** desde el BFF.', ref: 'admin-dashboard/src/lib/gateway-auth-proxy.ts:47-54' },
    { when: 'Sin sesión al cargar el panel', then: 'Redirección SSR a `/login`.', ref: 'admin-dashboard/src/components/private-route.tsx:4-10' },
    { when: 'Metadata de auditoría mayor a 32 KB', then: 'ms-audit descarta el evento y registra el error; el emisor no se entera.', ref: 'ms-audit/src/audit/audit.service.ts:29-31' }
  ],

  qaPerSlide: 4,
  qa: [
    { q: '¿Dónde se guarda la sesión?', a: 'En cookies `httpOnly` `access_token` (15 min) y `refresh_token` (7 días). En la base solo queda el hash bcrypt del refresh.', ref: 'gateway/src/auth/utils/set-auth-cookies.ts:4-29' },
    { q: '¿Qué contiene el JWT?', a: '`sub`, `name`, `email`, `roles`, `permissions`, `cargo`, `legajo`, `area`, `municipalityId`, `areaId`. HS256, 900 s.', ref: 'ms-auth/src/auth/jwt.service.ts:43-61' },
    { q: '¿Cómo se calculan los permisos efectivos?', a: 'Unión sin duplicados de permisos directos y de todos los roles del usuario; se recalcula en login y refresh.', ref: 'ms-auth/src/auth/auth.service.ts:136-141' },
    { q: '¿Cómo se combinan roles y permisos en una ruta?', a: 'RolesGuard pide **alguno** de los roles; PermissionsGuard pide **todos** los permisos. Ambos deben cumplirse.', ref: 'gateway/src/common/guards/permissions.guard.ts:29' },
    { q: '¿Qué pasa si desactivo un usuario o le quito un rol?', a: 'El próximo refresh falla o trae los permisos nuevos. El access vigente vale hasta 15 minutos.', ref: 'gateway/src/auth/jwt.strategy.ts:28-43' },
    { q: '¿Cómo evitan que un municipio vea datos de otro?', a: 'El gateway superpone municipio y área del JWT a la query; ms-reclamos filtra y responde 404 fuera de ámbito.', ref: 'gateway/src/reclamos/reclamos.controller.ts:270-298' },
    { q: '¿Cómo funciona la rotación del refresh?', a: 'Se verifica la firma, se compara con los hashes no revocados, se revoca el usado y se crea uno nuevo.', ref: 'ms-auth/src/auth/auth.service.ts:311-354' },
    { q: '¿Qué se audita?', a: 'Cada request HTTP y cada mensaje NATS, más eventos de seguridad de ms-auth. Sin body; ms-audit redacciona y es idempotente.', ref: 'ms-audit/src/audit/audit.service.ts:27-62' },
    { q: '¿Cómo correlacionan una operación?', a: 'Con `x-correlation-id` (UUID v4). Llega a ms-auth y ms-audit; en reclamos y routing hoy se genera uno nuevo por servicio.', ref: 'gateway/src/audit/audit-logging.interceptor.ts:40-47' },
    { q: '¿Cómo validan el webhook de Meta?', a: 'HMAC-SHA256 del body crudo con el App Secret contra `X-Hub-Signature-256`, en tiempo constante.', ref: 'gateway/src/webhooks/handlers/signature-validation.handler.ts:63-75' },
    { q: '¿Tienen protección contra fuerza bruta?', a: 'Parcial: rate limit por IP hasheada en alta y seguimiento web, y en IA. En login solo se audita `LOGIN_FAILED`.', ref: 'gateway/src/reclamos/reclamos.service.ts:268-299' },
    { q: '¿Por qué un BFF en Next.js?', a: 'El navegador habla con su mismo origen y las cookies `httpOnly` quedan en el dominio del panel; simplifica CORS.', ref: 'admin-dashboard/src/lib/gateway-auth-proxy.ts:17-76' }
  ],

  extra: [
    {
      eyebrow: 'Trabajo futuro',
      title: 'Límites conocidos de la capa transversal',
      paragraphs: [
        '**CORS y cabeceras:** `enableCors()` va sin opciones y no hay `helmet`. Restringir orígenes y agregar cabeceras de seguridad es un cambio en `gateway/src/main.ts`.',
        '**Swagger público:** `/api/docs` se publica siempre, sin condicionar a `NODE_ENV`, y el `example` de `hub.verify_token` (`webhooks.controller.ts:33-37`) coincide con el token configurado ([REDACTED]). La firma HMAC sigue protegiendo los POST, pero conviene un ejemplo ficticio y rotar el token.',
        '**Login:** sin rate limit, lockout ni DTO validado en `POST /auth/login` y `/auth/register`. Los tokens también se devuelven en el JSON, además de las cookies.',
        '**Revocación inmediata:** el JWT no se revalida contra la base; hay una ventana de hasta 15 minutos tras un logout, una baja o un cambio de rol.',
        '**Refresh:** no hay detección de reutilización ni revocación de la familia; la rotación hace dos escrituras sin transacción.',
        '**Auditoría:** los 401 y 403 de los guards no se auditan; `audit.log` viaja por NATS core sin garantía de entrega; los eventos de ms-auth quedan como `unknown-service` y sin municipio.',
        '**Correlación:** el `x-correlation-id` no llega a ms-reclamos ni ms-routing, y el proxy del panel no lo reenvía.',
        '**Configuración municipal:** exige ADMIN pero no valida que el municipio editado sea el del usuario.',
        '**Datos demo:** credenciales del compose y del seed en el repositorio ([REDACTED]); `getAllUsers` devuelve `passwordHash`.'
      ]
    }
  ]
};
