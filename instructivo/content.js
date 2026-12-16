/* SmartService · Instructivo de uso. Texts quote the real UI labels (including the ones without accents, as they appear on screen). */
window.SS_GUIDE = {
  meta: {
    title: 'Instructivo de uso',
    subtitle: 'Cómo usar SmartService según tu rol: ciudadano, agente de campo, administrador municipal y soporte técnico.',
    updated: 'Versión para la defensa del TP',
    author: 'Santiago Nahuel Zavatti · Ingeniería en Sistemas Informáticos · UAI'
  },

  roles: [
    { id: 'ciudadano', label: 'Ciudadano', tone: 'public-site', access: 'Sin cuenta · WhatsApp o sitio público', summary: 'Registra reclamos, consulta el estado y confirma o rechaza la solución.' },
    { id: 'agente', label: 'Agente de campo', tone: 'ms-routing', access: 'Rol AGENT · panel “Mis rutas”', summary: 'Recorre la ruta asignada, registra el resultado de cada trabajo y adjunta evidencia.' },
    { id: 'admin', label: 'Administrador municipal', tone: 'admin', access: 'Rol ADMIN · panel completo', summary: 'Gestiona reclamos, arma planes y rutas, revisa resoluciones, configura el municipio y los accesos.' },
    { id: 'soporte', label: 'Soporte técnico', tone: 'ms-audit', access: 'Equipo técnico · entorno local', summary: 'Levanta la infraestructura y los servicios, aplica migraciones y diagnostica problemas.' }
  ],

  circuit: [
    { core: 'CORE 1', title: 'Registrar', text: 'El ciudadano informa el problema por WhatsApp o web. El sistema interpreta, valida la dirección y devuelve un código **REC-…**.', roles: ['ciudadano', 'admin'] },
    { core: 'CORE 2', title: 'Planificar y asignar', text: 'El administrador define planes por área y genera rutas optimizadas que asigna a un agente.', roles: ['admin'] },
    { core: 'CORE 3', title: 'Intervenir y cerrar', text: 'El agente registra el resultado de cada parada. El administrador revisa la resolución, pide otra visita o cierra.', roles: ['agente', 'admin'] },
    { core: 'CORE 4', title: 'Seguir y notificar', text: 'Consultá el estado sin esperar un aviso. Para algunos cambios, el sistema intenta avisarte por WhatsApp si el canal está habilitado.', roles: ['ciudadano'] }
  ],

  sections: [
    /* ------------------------------------------------------------ CIUDADANO */
    {
      id: 'whatsapp-alta', roles: ['ciudadano'], core: 'CORE 1', group: 'Ciudadano',
      title: 'Registrar un reclamo por WhatsApp',
      summary: 'Un asistente conversacional pide los datos que faltan y registra el reclamo cuando tiene todo.',
      where: 'WhatsApp oficial del municipio',
      steps: [
        { title: 'Escribí al número oficial', text: 'Podés saludar o contar el problema directamente. Si saludás, el asistente se presenta: “¡Hola! Soy el asistente de reclamos del municipio.”' },
        { title: 'Mandá los tres datos', text: 'El asistente necesita **qué problema hay**, **la dirección** (calle y altura, o una esquina) y **tu DNI o correo electrónico**. Podés mandarlo todo en un mismo mensaje. Ejemplo: “Luminaria apagada en San Martín 450, DNI 30123456”.' },
        { title: 'Completá lo que te pida', text: 'Si falta algo, te lo pide puntualmente. Por ejemplo: “Para registrarlo solo me falta tu DNI o correo electrónico.” Recuerda lo que ya le diste: “Ya tengo el problema (…) y la dirección (…)”.' },
        { title: 'Recibí el código de seguimiento', text: 'Cuando se registra, responde “¡Listo! Registramos tu reclamo.” con el **Código de seguimiento: REC-…**, el problema y la dirección. Guardá ese código.' }
      ],
      mock: {
        type: 'chat', title: 'Municipio · Asistente de reclamos',
        messages: [
          { side: 'user', text: 'Hola, quiero hacer un reclamo' },
          { side: 'bot', text: '¡Hola! Claro, te ayudo con eso. Para registrar un reclamo, contame qué problema querés reportar, la dirección (calle y altura) y tu DNI o correo electrónico. Podés mandarlo todo en un mismo mensaje.' },
          { side: 'user', text: 'Luminaria apagada en San Martín 450' },
          { side: 'bot', text: 'Gracias. Ya tengo el problema ("Luminaria apagada en San Martín 450") y la dirección ("San Martín 450"). Para registrarlo solo me falta tu DNI o correo electrónico.' },
          { side: 'user', text: 'DNI 30123456' },
          { side: 'bot', text: '¡Listo! Registramos tu reclamo.\n\nCódigo de seguimiento: REC-ABC123\nProblema: Luminaria apagada\nDirección: San Martín 450\n\nCuando haya novedades te avisamos por acá. También podés escribirme ESTADO REC-ABC123 cuando quieras para ver cómo va.' }
        ]
      },
      tips: [
        'Si mandás varios mensajes seguidos, el sistema espera unos segundos y los procesa juntos: no hace falta esperar la respuesta entre uno y otro.',
        'Después de registrar, si escribís de nuevo te ofrece cargar otro reclamo usando los mismos datos de contacto.'
      ],
      warnings: [
        '**Dirección fuera del municipio**: “La dirección que me pasaste parece estar fuera de … ¿Me la pasás de nuevo?”. Sumá calle y altura o una esquina.',
        '**Categoría no habilitada**: “Por ahora no podemos recibir ese tipo de reclamo por este canal.” y lista las categorías disponibles.',
        '**Problema técnico**: “Tengo todos tus datos, pero no pude registrar el reclamo…”. Escribí **listo** en unos minutos y lo reintenta sin volver a pedirte nada.'
      ]
    },
    {
      id: 'web-alta', roles: ['ciudadano'], core: 'CORE 1', group: 'Ciudadano',
      title: 'Registrar un reclamo desde el sitio web',
      summary: 'Formulario público, sin cuenta. Admite evidencias (fotos, video o PDF).',
      where: 'Sitio público · sección “Crear un reclamo”',
      steps: [
        { title: 'Abrí la sección [[Crear un reclamo]]', text: 'Mientras carga se ve “Cargando configuracion municipal...”. Arriba del formulario aparece el municipio (“Municipio: …”) y se habilitan las categorías de ese municipio.' },
        { title: 'Completá el formulario', text: '**Problema** (hasta 1000 caracteres), **Direccion**, **Categoria** (“Selecciona una categoria”) y **Telefono o correo** (lo vas a necesitar para consultar el estado).' },
        { title: 'Adjuntá evidencias (opcional)', text: '**Evidencias (hasta 3 archivos, 5 MB cada uno)**. Formatos: JPG, PNG, WEBP, MP4 o PDF.' },
        { title: 'Enviá', text: 'Presioná [[Enviar reclamo]]. Verás “Validando la direccion y registrando el reclamo...” y luego **Reclamo registrado** con el **Codigo de seguimiento: REC-…**.' }
      ],
      mock: {
        type: 'form', title: 'Crear un reclamo', subtitle: 'Municipio: Funes',
        fields: [
          { label: 'Problema', kind: 'textarea', value: 'Bache profundo frente a la escuela' },
          { label: 'Direccion', value: 'Av. Córdoba 1200' },
          { label: 'Categoria', kind: 'select', value: 'Baches' },
          { label: 'Telefono o correo', value: 'vecina@correo.com' },
          { label: 'Evidencias (hasta 3 archivos, 5 MB cada uno)', kind: 'file', value: 'bache.jpg' }
        ],
        button: 'Enviar reclamo',
        result: { title: 'Reclamo registrado', lines: ['Codigo de seguimiento: REC-7Q2M9K', 'Guarda el codigo para consultar el estado.'] }
      },
      tips: [
        'Con un **teléfono** podés recibir avisos si el cambio de estado admite notificación y WhatsApp está habilitado. Con **solo un correo** no hay envío por correo. En ambos casos podés consultar desde [[Seguimiento de reclamo]].',
        'Para consultar, se usan los mismos dígitos que cargaste acá. Si escribís el teléfono con código de país (+54 9 341 555-1234), también podés consultarlo por WhatsApp con **ESTADO REC-…**.'
      ],
      warnings: [
        '“No hay categorias habilitadas para este municipio.” o “No pudimos cargar la configuracion municipal.”: el municipio no está disponible. Usá [[Reintentar]].',
        '“Adjunta hasta 3 archivos de 5 MB cada uno.”: se superó la cantidad o el tamaño de los archivos.'
      ]
    },
    {
      id: 'seguimiento', roles: ['ciudadano'], core: 'CORE 4', group: 'Ciudadano',
      title: 'Consultar el estado de un reclamo',
      summary: 'Con el código REC-… y el mismo teléfono o correo con el que registraste el reclamo.',
      where: 'Sitio público · “Seguimiento de reclamo” · o WhatsApp',
      steps: [
        { title: 'Desde el sitio: [[Seguimiento de reclamo]]', text: 'Ingresá el **Codigo de seguimiento** (REC-...) y el **Telefono o correo de contacto**, y presioná [[Consultar estado]]. Se muestra **Estado**, **Categoria** y **Ultima actualizacion**. Del teléfono solo cuentan los dígitos, y tienen que coincidir con el final del número guardado. Si registraste el reclamo por WhatsApp, escribilo completo con 549 adelante (por ejemplo, 5493415551234).' },
        { title: 'Desde WhatsApp', text: 'Escribí **ESTADO REC-ABC123**. También sirven **ESTADO ABC123** (sin el prefijo REC-), **SEGUIMIENTO REC-ABC123**, el código solo o una pregunta como “¿cómo va el reclamo REC-ABC123?”. Si no mandás el código, te lo pide; si mandás dos, te pide uno solo. Solo responde por reclamos asociados a tu número.' },
        { title: 'Interpretá el estado', text: 'La tabla de abajo muestra qué significa cada estado y qué podés hacer.' }
      ],
      table: {
        columns: ['Estado', 'Qué significa', 'Qué podés hacer'],
        rows: [
          ['Pendiente', 'Lo recibimos y está esperando que lo asignen al área correspondiente.', 'Volvé a consultar el estado más adelante, aunque no recibas un aviso.'],
          ['En proceso', 'El área responsable ya está trabajando en tu reclamo.', 'Esperar la visita.'],
          ['Resuelto', 'El municipio lo marcó como resuelto.', 'Por WhatsApp: tocar un botón del aviso, o responder **REC-… CONFORME** o **REC-… DISCONFORME: motivo**.'],
          ['Rechazado', 'El municipio no pudo darle curso.', 'Si el problema sigue, registrar un nuevo reclamo con más detalles.'],
          ['Cerrado', 'El circuito terminó.', 'Si el problema volvió, escribir **REC-… REABRIR: motivo** por WhatsApp.']
        ]
      },
      mock: {
        type: 'chat', title: 'Municipio · Asistente de reclamos',
        messages: [
          { side: 'user', text: 'ESTADO REC-ABC123' },
          { side: 'bot', text: 'Reclamo REC-ABC123\nEstado: En proceso\nCategoría: Alumbrado\nÚltima actualización: 14/05/2026\n\nEl área responsable ya está trabajando en tu reclamo.' }
        ]
      },
      warnings: [
        'Web: “No encontramos un reclamo con esos datos o la informacion no coincide.” El código o el contacto no coinciden. Por privacidad no se indica cuál de los dos falla.',
        'Web: “Se alcanzo el limite de consultas. Espera antes de volver a intentar.” Hay un límite de consultas por período.',
        'WhatsApp: “No encontré un reclamo con ese código asociado a este número. Revisá que esté bien escrito y mandámelo de nuevo.” El código no existe o el reclamo es de otro número.',
        'WhatsApp: “Veo más de un código. ¿Cuál querés consultar? Mandame uno solo.” Mandá un código por mensaje.'
      ]
    },
    {
      id: 'respuesta-ciudadano', roles: ['ciudadano'], core: 'CORE 4', group: 'Ciudadano',
      title: 'Recibir avisos y responder cuando se resuelve',
      summary: 'Por defecto se consideran los cambios a **en proceso**, **resuelto**, **cerrado** o **rechazado**, excepto si los provocó tu propia respuesta. Si el reclamo tiene un teléfono y WhatsApp está habilitado, el sistema intenta enviar un aviso; la entrega no está garantizada.',
      where: 'WhatsApp',
      steps: [
        { title: 'Si recibís un aviso por WhatsApp', text: 'El aviso incluye el código y el estado. Según la plantilla configurada, vas a ver botones como [[Confirmar resolución]], [[No se resolvió]] y [[Solicitar reapertura]]. Si no recibís el aviso, consultá el estado desde [[Seguimiento de reclamo]] o con **ESTADO REC-…** por WhatsApp.' },
        { title: 'Si quedó bien', text: 'Tocá [[Confirmar resolución]] o respondé **REC-ABC123 CONFORME**. Respuesta: “¡Gracias por avisarnos! Registramos que el reclamo REC-ABC123 quedó resuelto.” El estado no cambia: el cierre lo hace el municipio.' },
        { title: 'Si el problema sigue', text: 'Tocá [[No se resolvió]] o respondé **REC-ABC123 DISCONFORME: comentario**. Respuesta: “Gracias por contarnos. Registramos que el reclamo REC-ABC123 no quedó resuelto y el municipio va a continuar el seguimiento.” El reclamo vuelve a **en proceso**. Si ya estaba **cerrado**, se toma como pedido de reapertura.' },
        { title: 'Si ya estaba cerrado y volvió a pasar', text: 'Tocá [[Solicitar reapertura]] o escribí **REC-ABC123 REABRIR: comentario**. Respuesta: “Listo, pedimos reabrir el reclamo REC-ABC123. El municipio lo va a volver a revisar y te avisamos por acá.” El reclamo vuelve a **en proceso**.' }
      ],
      mock: {
        type: 'chat', title: 'Municipio · Notificaciones',
        messages: [
          { side: 'bot', text: 'Actualización SmartService: el reclamo REC-ABC123 se encuentra resuelto. Usa los botones para responder.', buttons: ['Confirmar resolución', 'No se resolvió', 'Solicitar reapertura'] },
          { side: 'user', text: 'No se resolvió' },
          { side: 'bot', text: 'Gracias por contarnos. Registramos que el reclamo REC-ABC123 no quedó resuelto y el municipio va a continuar el seguimiento.' }
        ]
      },
      tips: [
        'La respuesta (confirmación, disconformidad o reapertura) queda en el **Historial del reclamo** como “Respuesta del ciudadano” o “Reclamo reabierto”, visible para el municipio.',
        'Por tu propia respuesta no llega otro aviso: la confirmación es el mensaje del asistente.',
        'Al escribir, usá las palabras **CONFORME**, **DISCONFORME** o **REABRIR** junto al código. También se entienden “no estoy conforme” y “no se resolvió”.'
      ],
      warnings: [
        'Si WhatsApp está deshabilitado, el sistema solo registra el aviso internamente. Si el envío falla, se reintenta y puede quedar sin entregar. Que Meta acepte el envío no confirma que haya llegado a tu teléfono.',
        '“No encontré ese reclamo asociado a este número. Revisá el código y probá de nuevo.” Solo se aceptan respuestas desde el número con el que se registró el reclamo.',
        'Reclamos hechos desde el **sitio web**: el aviso puede llegar a tu WhatsApp, pero los botones y los comandos responden “No encontré ese reclamo asociado a este número…”. Por ahora, la respuesta solo funciona para reclamos registrados por WhatsApp.',
        'Si en el sitio web dejaste **solo un correo**, no te llegan avisos: todavía no hay envío por correo. Consultá el estado desde [[Seguimiento de reclamo]].',
        '“Confirmo la resolución del reclamo REC-ABC123” no registra nada: “confirmo” no es “conforme” y se toma como una consulta de estado.',
        '“REC-ABC123 no estoy satisfecho” se registra como **confirmación**. Para avisar que sigue el problema usá **DISCONFORME** o “no se resolvió”.'
      ]
    },

    /* ------------------------------------------------------------ PANEL: ACCESO */
    {
      id: 'acceso-panel', roles: ['agente', 'admin'], group: 'Panel municipal',
      title: 'Ingresar al panel municipal',
      summary: 'El panel es una aplicación web. Lo que ves depende de tu rol y tus permisos.',
      where: 'Panel municipal (admin-dashboard)',
      steps: [
        { title: 'Abrí el panel e ingresá', text: 'Escribí tu correo (por ejemplo, admin@smartservice.com) y tu contraseña, y presioná [[Entrar al panel]]. El acceso usa **cookies seguras**: no se guarda ningún token en el navegador.' },
        { title: 'Tu sesión se renueva sola', text: 'Mientras uses el panel la sesión se mantiene. Si caduca, el panel vuelve al ingreso.' },
        { title: 'Ubicá tus secciones', text: 'El menú lateral muestra solo lo que tu rol permite (tabla de abajo). Arriba tenés el cambio de tema claro u oscuro, [[Exportar reporte]] y cerrar sesión.' }
      ],
      table: {
        columns: ['Rol', 'Secciones visibles', 'Notas'],
        rows: [
          ['**AGENT** (agente de campo)', 'Mis rutas', 'Vista simplificada para el celular: “Panel de agente”.'],
          ['**ADMIN** (administrador)', 'Reclamos · Planes · Rutas · Rutas generadas · Metricas · Usuarios · Roles · Permisos · Municipios · Auditoria', 'Las acciones de ruteo y revisión requieren rol ADMIN y el permiso **MANAGE_RECLAMOS**.'],
          ['**USER**', 'Sin secciones operativas', 'Rol base sin permisos.']
        ]
      },
      mock: {
        type: 'form', title: 'SmartService · Panel municipal', subtitle: 'Acceso por cookies seguras',
        fields: [
          { label: 'Correo', value: 'admin@smartservice.com' },
          { label: 'Contraseña', value: '••••••••••' }
        ],
        button: 'Entrar al panel'
      },
      tips: ['Los usuarios de demostración (admin@demo.com, agente@demo.com, user@demo.com) se crean con el seed de ms-auth. Las contraseñas no se publican en este instructivo: las informa el equipo técnico.']
    },

    /* ------------------------------------------------------------ ADMIN */
    {
      id: 'gestion-reclamos', roles: ['admin'], core: 'CORE 1 · CORE 3', group: 'Administrador',
      title: 'Gestión de reclamos',
      summary: 'Bandeja de todos los reclamos del municipio, con filtros, detalle, evidencias e historial.',
      where: 'Panel › Reclamos · “Gestion de reclamos”', permission: 'VIEW_RECLAMOS para ver · MANAGE_RECLAMOS para editar y operar · DELETE_RECLAMOS para eliminar',
      steps: [
        { title: 'Leé los indicadores', text: 'Arriba se ven **Total (página)**, **Pendientes**, **En proceso** y **Resueltos**.' },
        { title: 'Buscá y filtrá', text: 'Usá “Buscar por código REC- o contactKey...” y los filtros [[Todos los estados]] y [[Todas las categorías]]. El resultado aparece en **Listado de reclamos**, paginado.' },
        { title: 'Revisá posibles duplicados', text: 'Si el sistema detectó reclamos parecidos, muestra “Posibles duplicados: revisar, no se fusionaron”. Usá [[Revisar candidato]]: el sistema **nunca fusiona** reclamos solo.' },
        { title: 'Editá un reclamo', text: 'Con [[Editar]] podés cambiar estado, prioridad (Alta, Media o Baja) y “Notas internas del agente...”. Confirmá con [[Guardar cambios]].' },
        { title: 'Consultá evidencias e historial', text: 'En el detalle están las **Evidencias adjuntas** y el **Historial del reclamo**: Reclamo creado, Cambio de estado, Evidencia adjuntada, Resolución revisada, Nueva visita solicitada, Respuesta del ciudadano, Reclamo cerrado y Reclamo reabierto.' }
      ],
      mock: {
        type: 'panel', title: 'Gestion de reclamos', nav: 'Reclamos',
        kpis: [['Total (página)', '20'], ['Pendientes', '7'], ['En proceso', '9'], ['Resueltos', '4']],
        filters: ['Buscar por código REC- o contactKey...', 'Todos los estados', 'Todas las categorías'],
        columns: ['Código', 'Categoría', 'Estado', 'Prioridad', 'Acciones'],
        rows: [
          ['REC-ABC123', 'Alumbrado', 'resuelto', 'Media', 'Editar · Revisar resolución · Cerrar reclamo'],
          ['REC-7Q2M9K', 'Baches', 'en_proceso', 'Alta', 'Editar · Solicitar nueva visita'],
          ['REC-K4P8TZ', 'Residuos', 'pendiente', 'Baja', 'Editar · Solicitar nueva visita']
        ]
      }
    },
    {
      id: 'planes-ruteo', roles: ['admin'], core: 'CORE 2', group: 'Administrador',
      title: 'Configurar planes de ruteo',
      summary: 'Un plan define qué áreas o categorías atiende, qué agente lo recorre, desde dónde sale y cuántos reclamos acepta.',
      where: 'Panel › Planes · “Ruteo y asignacion · Planes”', permission: 'ADMIN + VIEW_RECLAMOS para ver · MANAGE_RECLAMOS para crear o eliminar',
      steps: [
        { title: 'Abrí [[Planes de ruteo]]', text: 'La tabla muestra Plan, Areas, Usuario, Origen, Limites, Actualizado y Acciones. Buscá con “Nombre del plan o usuario” o con [[Filtrar por area]].' },
        { title: 'Creá un plan con [[Nuevo plan]]', text: 'Completá **Nombre del plan**, **Usuario operativo** (un usuario activo con rol AGENT) y **Areas del plan**.' },
        { title: 'Definí el origen', text: 'Escribí la **Direccion de inicio** para geocodificarla, o cargá **Origen latitud** y **Origen longitud** a mano. La geocodificación necesita la clave de Google Maps del panel.' },
        { title: 'Fijá los límites', text: '**Reclamos por usuario** y **Reclamos por area** (mayores a 0). Guardá con [[Crear plan]]. Para cambiarlo, usá [[Editar plan]].' }
      ],
      mock: {
        type: 'form', title: 'Nuevo plan', subtitle: 'Ruteo y asignacion · Planes',
        fields: [
          { label: 'Nombre del plan', value: 'Alumbrado zona norte' },
          { label: 'Usuario operativo', kind: 'select', value: 'agente@demo.com (AGENT)' },
          { label: 'Direccion de inicio', value: 'Corrientes 1000 (corralón municipal)' },
          { label: 'Origen latitud / longitud', value: '-34.5500 / -58.4500' },
          { label: 'Reclamos por usuario · Reclamos por area', value: '12 · 30' },
          { label: 'Areas del plan', kind: 'select', value: 'Alumbrado' }
        ],
        button: 'Crear plan'
      }
    },
    {
      id: 'generar-rutas', roles: ['admin'], core: 'CORE 2', group: 'Administrador',
      title: 'Generar y confirmar una ruta (asistente de 4 pasos)',
      summary: 'El asistente valida el plan, estima, genera una ruta optimizada (Google o, si no está disponible, un algoritmo local) y la confirma para el agente.',
      where: 'Panel › Rutas · “Generacion de rutas”', permission: 'ADMIN + MANAGE_RECLAMOS',
      steps: [
        { title: '1. Elegir plan', text: 'Elegí el plan. La **Validacion previa** controla las Categorias del plan, el Usuario operativo activo (rol AGENT), los Cupos configurados (mayores a 0), el Origen georreferenciado y las Reglas y zonas disponibles (fallback por defecto).' },
        { title: '2. Cargar reclamos', text: 'Definí el **Maximo de reclamos a evaluar**, el **Estado** y la **Prioridad**. La **Estimacion previa** muestra Reclamos leidos, Candidatos, Asignables y No asignados estimados, Categoria y Consumo estimado. Es una simulación: no modifica nada.' },
        { title: '3. Generar ruta', text: 'Genera el orden de visita. Si Google respondió: “Ruta optimizada generada…”. Si no: “Ruta generada con fallback sin Google…”, ordenada con un algoritmo local. Los reclamos que no entran aparecen con **Causa**, **Cantidad** y **Accion sugerida**.' },
        { title: '4. Revisar y confirmar', text: 'Revisá el mapa y la secuencia. Confirmá para asignarla al agente; el plan pasa por Validado y Despachado. Con [[Ver trazabilidad de la corrida]] ves el motor usado (por ejemplo “Google -> Fallback”).' }
      ],
      mock: {
        type: 'wizard', title: 'Generacion de rutas', steps: ['1. Elegir plan', '2. Cargar reclamos', '3. Generar ruta', '4. Revisar y confirmar'], active: 0,
        checks: [['Categorias del plan', true], ['Usuario operativo activo (rol AGENT)', true], ['Cupos configurados', true], ['Origen georreferenciado', true], ['Reglas y zonas disponibles', 'fallback por defecto']]
      },
      tips: ['Un reclamo ya asignado a una ruta confirmada no se vuelve a ofrecer en otra corrida.', 'Si no hay clave de Google o Google falla, el sistema **igual genera la ruta** con el algoritmo local y lo informa.'],
      warnings: ['Si alguna validación previa falla (por ejemplo, el usuario operativo no tiene rol AGENT), corregí el plan en **Planes** antes de seguir.']
    },
    {
      id: 'rutas-generadas', roles: ['admin'], core: 'CORE 2', group: 'Administrador',
      title: 'Consultar rutas generadas',
      summary: 'Historial de corridas con mapa, secuencia de paradas e historial operativo.',
      where: 'Panel › Rutas generadas', permission: 'ADMIN + VIEW_RECLAMOS',
      steps: [
        { title: 'Filtrá', text: 'Por **Buscar**, **Estado**, **Desde**, **Hasta** y **Asignados min.**' },
        { title: 'Abrí el **Detalle del plan**', text: 'Incluye el **Mapa de la ruta** y la tabla Sec., Reclamo, Categoria, Direccion, Dist. tramo y Dur. tramo.' },
        { title: 'Revisá el **Historial operativo**', text: 'Lista cada acción sobre la corrida (simulación, generación y confirmación, con usuario y fecha). Por ejemplo: “Plan confirmado.”' }
      ]
    },
    {
      id: 'revision-cierre', roles: ['admin'], core: 'CORE 3', group: 'Administrador',
      title: 'Revisar la resolución, pedir otra visita o cerrar',
      summary: 'Cuando el agente marca un trabajo como resuelto, el reclamo pasa a “resuelto” y queda para revisión administrativa. El cierre exige una revisión aprobada.',
      where: 'Panel › Reclamos · acciones del reclamo', permission: 'MANAGE_RECLAMOS',
      steps: [
        { title: 'Ubicá reclamos resueltos', text: 'Filtrá por estado **resuelto**. Solo en ese estado aparecen [[Revisar resolución]] y [[Cerrar reclamo]].' },
        { title: '[[Revisar resolución]]', text: 'Elegí **Aprobada** o **Rechazada** y escribí el motivo en “Motivo o comentario obligatorio”. Presioná [[Confirmar]]. **Aprobada** deja el reclamo en **resuelto**; **Rechazada** lo devuelve a **en_proceso**. Queda en el historial como “Resolución revisada”.' },
        { title: '[[Cerrar reclamo]]', text: 'Cierre administrativo con motivo obligatorio. Solo se acepta si la **última** revisión es **Aprobada**. Pasa a **cerrado**; después solo el ciudadano puede reabrirlo (**REABRIR**), y vuelve a **en_proceso**.' },
        { title: '[[Solicitar nueva visita]]', text: 'Disponible en cualquier estado salvo **cerrado**. Requiere motivo. Registra la solicitud y pasa el reclamo a **en_proceso**, pero **no** lo vuelve a ofrecer en una nueva ruta: la asignación anterior sigue vigente.' }
      ],
      mock: {
        type: 'card', eyebrow: 'REC-ABC123 · resuelto', title: 'Revisar resolución',
        fields: [{ label: '', kind: 'select', value: 'Aprobada' }, { label: '', kind: 'textarea', value: 'Se verificó la evidencia fotográfica: luminaria reparada.' }],
        buttons: ['Confirmar', 'Cancelar']
      },
      table: {
        columns: ['Resultado del agente', 'Efecto sobre el reclamo', 'Qué hace el administrador'],
        rows: [
          ['Resuelto', 'Pasa a **resuelto**; admite aviso según la configuración.', 'Revisar resolución (Aprobada) y después Cerrar reclamo.'],
          ['No resuelto', 'Queda en **en_proceso**; la parada queda visitada.', 'Evaluar el caso. No vuelve solo a otra ruta.'],
          ['Requiere nueva visita', 'Queda en **en_proceso**; la parada queda reprogramada.', 'Hoy no se replanifica automáticamente: la asignación anterior sigue vigente.'],
          ['No corresponde', 'Pasa a **rechazado** y la parada queda omitida; el estado admite aviso según la configuración.', 'El panel no ofrece Revisar ni Cerrar en ese estado.']
        ],
        note: 'El detalle exacto de cada transición está en el relevamiento técnico (CORE 3).'
      },
      warnings: [
        'En la versión actual del panel, [[Confirmar]] en Revisar resolución, Cerrar reclamo y Solicitar nueva visita muestra “Request failed” y **no registra nada**: el gateway tiene esas operaciones, pero al panel le faltan las tres rutas internas que las reenvían.',
        'Si intentás cerrar sin una revisión aprobada, ms-reclamos lo rechaza (409). Hoy ese rechazo llega al panel como un error genérico del gateway (502).'
      ]
    },
    {
      id: 'municipios', roles: ['admin'], group: 'Administrador',
      title: 'Configuración municipal',
      summary: 'Define la identidad, la cobertura geográfica y el catálogo que usan WhatsApp, la web y el ruteo.',
      where: 'Panel › Municipios · “Configuracion municipal”', permission: 'ADMIN',
      steps: [
        { title: 'Identidad', text: '**slug** (por ejemplo, funes), **Nombre** y **Municipio activo**. Un municipio inactivo no recibe reclamos nuevos.' },
        { title: 'Ubicación y cobertura', text: '**País**, **Provincia**, **Ciudad para geocodificación** (debe coincidir con la localidad que devuelve el geocodificador), **Zona horaria**, **Países permitidos** y **Áreas geográficas permitidas**. Con esto se rechazan direcciones fuera del municipio.' },
        { title: 'Catálogo', text: '**Categorías** (con Nombre visible y Prioridad por defecto), **Áreas operativas** y **Barrios**.' },
        { title: 'Reglas municipales', text: 'Objeto JSON con reglas adicionales (por ejemplo, de ruteo). Debe ser JSON válido.' }
      ],
      warnings: ['Si la **Ciudad para geocodificación** no coincide con la que devuelve Google, todas las direcciones se tratan como fuera del área de servicio.']
    },
    {
      id: 'accesos', roles: ['admin'], group: 'Administrador',
      title: 'Usuarios, roles y permisos',
      summary: 'Alta de usuarios internos, asignación del rol AGENT y permisos finos por rol o por usuario.',
      where: 'Panel › Usuarios · Roles · Permisos', permission: 'ADMIN + VIEW_USERS / CREATE_USER / UPDATE_USER / TOGGLE_STATUS_USER / MANAGE_ROLES / MANAGE_PERMISSIONS',
      steps: [
        { title: 'Usuarios', text: 'Buscá por email, nombre o WhatsApp. La tabla muestra Usuario, Area, AGENT, Estado y Acciones. Con [[Asignar AGENT]] o [[Quitar AGENT]] habilitás o quitás el panel de agente.' },
        { title: '[[Nuevo usuario]]', text: 'La contraseña “Debe cumplir política fuerte”. Cargá los identificadores territoriales y de área: limitan qué reclamos puede ver y operar.' },
        { title: 'Roles', text: 'Creá o editá roles y usá **Asignación de roles a usuarios**.' },
        { title: 'Permisos', text: 'Administrá el catálogo, los **Permisos por rol** y los **Permisos directos por usuario**.' }
      ],
      table: {
        columns: ['Rol (seed)', 'Permisos'],
        rows: [
          ['ADMIN', 'Todos: VIEW_RECLAMOS, MANAGE_RECLAMOS, DELETE_RECLAMOS, VIEW_USERS, VIEW_DETAIL_USER, CREATE_USER, UPDATE_USER, DELETE_USER, TOGGLE_STATUS_USER, VIEW_ROLES, MANAGE_ROLES, VIEW_PERMISSIONS, MANAGE_PERMISSIONS'],
          ['AGENT', 'VIEW_RECLAMOS, MANAGE_RECLAMOS'],
          ['USER', 'Ninguno']
        ]
      }
    },
    {
      id: 'auditoria', roles: ['admin'], group: 'Administrador',
      title: 'Registro de auditoría',
      summary: 'Cada acción relevante queda registrada con actor, entidad, municipio y correlación.',
      where: 'Panel › Auditoria · “Registro de auditoria”', permission: 'ADMIN',
      steps: [
        { title: 'Filtrá', text: 'Por **Servicio**, **Nivel**, **Acción**, **Entidad**, **ID de entidad**, **Actor**, **Municipio**, **Correlación**, **Desde** y **Hasta**. Aplicá con [[Aplicar filtros]] o limpiá con [[Limpiar]].' },
        { title: 'Abrí [[Ver detalle]]', text: 'Muestra el evento completo, incluidos IP y User-Agent.' },
        { title: 'Seguí una operación completa', text: 'Copiá el valor de **Correlación** y filtrá por él: vas a ver todos los eventos de esa misma operación en los distintos servicios.' }
      ]
    },
    {
      id: 'metricas', roles: ['admin'], group: 'Administrador',
      title: 'Métricas operativas',
      summary: 'Indicadores de reclamos y de ruteo por municipio y período.',
      where: 'Panel › Metricas · “Metricas operativas”', permission: 'ADMIN',
      steps: [
        { title: 'Elegí el municipio y el período', text: '**Municipio**, **Desde** y **Hasta**, e **Intervalo** (Diario, Semanal o Mensual). Las métricas **nunca combinan municipios**.' },
        { title: 'Refiná', text: 'Por **Área**, **Estado** (Pendiente, En proceso, Resuelto, Rechazado o Cerrado), **Categoría**, **Prioridad** y **Canal** (WhatsApp, Web, Email, Instagram, Facebook, Manual u Otro).' },
        { title: 'Leé el bloque **Ruteo municipal**', text: 'Planes, Rutas, Reclamos asignados, Paradas completadas, Intervenciones y Distancia planificada.' }
      ]
    },

    /* ------------------------------------------------------------ AGENTE */
    {
      id: 'mis-rutas', roles: ['agente'], core: 'CORE 3', group: 'Agente de campo',
      title: 'Ver y comenzar mi ruta',
      summary: 'Vista pensada para el celular. Muestra la ruta asignada, el avance y el próximo trabajo.',
      where: 'Panel › Mis rutas · “Panel de agente”', permission: 'Rol AGENT',
      steps: [
        { title: 'Elegí la **Ruta asignada**', text: 'Si tenés más de una, elegila en el selector. El resumen muestra fecha, nombre, estado (“Por comenzar”, “En curso”, “Completada”), “N de M trabajos registrados · km” y una barra de avance.' },
        { title: 'Revisá el **Primer trabajo**', text: 'Dirección, categoría, prioridad, número de reclamo y “Parada 1 de N”. Con [[Ver ubicacion]] se abre la navegación en Google Maps.' },
        { title: 'Presioná [[Comenzar ruta]]', text: 'La ruta pasa a **En curso** y el bloque cambia a **Trabajo actual**, con el formulario para registrar el resultado.' },
        { title: 'Seguí el **Recorrido**', text: 'La lista de paradas marca la siguiente (“Siguiente trabajo”), las pendientes y las ya registradas con su resultado.' }
      ],
      mock: {
        type: 'card', eyebrow: 'Primer trabajo · Parada 1 de 6', title: 'San Martín 450', badge: 'Por comenzar',
        lines: ['Alumbrado · Prioridad Media', 'Reclamo 3f2a…'], links: ['Ver ubicacion'], buttons: ['Comenzar ruta']
      },
      warnings: ['“No tienes rutas asignadas.”: el administrador todavía no confirmó una ruta para tu usuario.']
    },
    {
      id: 'cerrar-trabajo', roles: ['agente'], core: 'CORE 3', group: 'Agente de campo',
      title: 'Registrar el resultado y adjuntar evidencia',
      summary: 'Cada parada se cierra con un resultado. La evidencia se adjunta sobre el trabajo ya registrado.',
      where: 'Panel › Mis rutas · Trabajo actual', permission: 'Rol AGENT',
      steps: [
        { title: 'Elegí el **Resultado del trabajo**', text: '**Resuelto**, **No resuelto**, **Requiere nueva visita** o **No corresponde**.' },
        { title: 'Escribí **Observaciones** (opcional)', text: 'Hasta 2000 caracteres. Quedan visibles en el recorrido y en el historial.' },
        { title: 'Presioná [[Cerrar trabajo]]', text: 'Aparece “Trabajo registrado.” y pasás al siguiente. Con la última parada: “Ruta completada. Todos los trabajos fueron registrados.”' },
        { title: '[[Adjuntar evidencia]]', text: 'En el **Recorrido**, sobre la parada ya registrada, adjuntá una foto, un video o un PDF (máximo 5 MB). Aparece “Evidencia adjuntada correctamente.”' }
      ],
      mock: {
        type: 'card', eyebrow: 'Trabajo actual · Parada 2 de 6', title: 'Av. Córdoba 1200', badge: 'En curso',
        fields: [{ label: 'Resultado del trabajo', kind: 'select', value: 'Resuelto' }, { label: 'Observaciones · Opcional', kind: 'textarea', value: 'Se reemplazó la lámpara. 0/2000' }],
        buttons: ['Cerrar trabajo']
      },
      warnings: [
        '“La evidencia debe pesar como maximo 5 MB.”',
        '“El trabajo esta guardado en la ruta, pero la sincronizacion del reclamo sigue pendiente.” El trabajo no se perdió: avisá al administrador si el estado del reclamo no se actualiza.',
        '“No se pudo confirmar si el trabajo fue registrado. Actualiza la ruta antes de volver a intentar.” Usá el botón de actualizar rutas antes de reintentar, para no duplicar el registro.'
      ]
    },

    /* ------------------------------------------------------------ SOPORTE */
    {
      id: 'requisitos', roles: ['soporte'], group: 'Soporte técnico',
      title: 'Requisitos y componentes',
      summary: 'Monorepo con un gateway HTTP, microservicios NestJS comunicados por NATS, un panel Next.js y un sitio público estático.',
      where: 'Repositorio smartservice-backend',
      table: {
        columns: ['Componente', 'Carpeta', 'Rol', 'Dependencias'],
        rows: [
          ['Gateway', '`gateway`', 'API HTTP, autenticación, webhooks de WhatsApp, inbound con debounce', 'NATS, Redis, S3 compatible'],
          ['IA conversacional', '`ms-ai`', 'Interpretación con OpenAI, estado de la conversación', 'NATS, OpenAI'],
          ['Geocodificación', '`ms-geo`', 'Valida y normaliza direcciones', 'NATS, Google Geocoding'],
          ['Reclamos', '`ms-reclamos`', 'Alta, estados, historial y evidencias', 'NATS, PostgreSQL :5432'],
          ['Autenticación', '`ms-auth`', 'Usuarios, roles, permisos y JWT', 'NATS, PostgreSQL :5433'],
          ['Ruteo', '`ms-routing`', 'Planes, simulación, generación y confirmación', 'NATS, PostgreSQL :5434, Google Routes (opcional)'],
          ['Notificaciones', '`ms-notifications`', 'Envío por WhatsApp con reintentos', 'NATS, PostgreSQL :5435, Meta Cloud API'],
          ['Auditoría', '`ms-audit`', 'Registro de eventos', 'NATS, PostgreSQL'],
          ['Panel', '`admin-dashboard`', 'Next.js, panel municipal', 'Gateway'],
          ['Sitio público', '`public-site`', 'Alta y seguimiento web', 'Gateway']
        ]
      },
      tips: ['Necesitás Node.js con npm y Docker. El `docker-compose.yml` de la raíz levanta las cuatro bases PostgreSQL; el de `gateway/` levanta **NATS** (`localhost:4222`) y **Redis** (`localhost:6379`).']
    },
    {
      id: 'arranque', roles: ['soporte'], group: 'Soporte técnico',
      title: 'Puesta en marcha local',
      summary: 'Orden recomendado: infraestructura → migraciones → servicios → gateway → clientes.',
      where: 'Terminal, en la raíz del repositorio',
      steps: [
        { title: 'Bases de datos', text: '`docker compose up -d` en la raíz levanta PostgreSQL para reclamos (5432), auth (5433), routing (5434) y notifications (5435). **ms-audit** también usa PostgreSQL pero no tiene contenedor propio: creá una base en una instancia existente (por ejemplo, `docker exec smartservice-postgres-reclamos createdb -U postgres smartservice_audit`) y apuntá su `DATABASE_URL` ahí.' },
        { title: 'NATS y Redis', text: '`cd gateway` y `docker compose up -d`: levanta **Redis** (6379) y **NATS** (4222, con monitoreo en 8222) desde `gateway/docker-compose.yml`.' },
        { title: 'Variables de entorno', text: 'En cada servicio, copiá `.env.example` a `.env` y completá los valores. Las claves (OpenAI, Google, Meta, JWT) **no se versionan**.' },
        { title: 'Migraciones y datos iniciales', text: 'En cada servicio con Prisma: `npm install` y `npx prisma migrate deploy`. En `ms-auth`, `npm run seed` crea permisos, roles (ADMIN, AGENT y USER) y usuarios de demostración.' },
        { title: 'Microservicios', text: 'En cada `ms-*`: `npm run start:dev`.' },
        { title: 'Gateway', text: '`cd gateway` y `npm run start:dev`. Escucha en el puerto 3000 (variable `PORT`).' },
        { title: 'Panel', text: '`cd admin-dashboard` y `npm run dev -- -p 3001` (el 3000 lo usa el gateway). Configurá `SMARTSERVICE_GATEWAY_URL` y `NEXT_PUBLIC_GOOGLE_MAPS_API_KEY`.' },
        { title: 'Sitio público', text: 'Servilo como sitio estático. La URL del gateway se toma del meta `smartservice-gateway-url`; si está vacío, usa `http://localhost:3000` en local (o abierto como archivo) y el mismo origen del sitio en producción.' }
      ]
    },
    {
      id: 'variables', roles: ['soporte'], group: 'Soporte técnico',
      title: 'Variables de entorno principales',
      summary: 'Solo nombres. Los valores son secretos o dependen del entorno.',
      table: {
        columns: ['Servicio', 'Variables'],
        rows: [
          ['gateway', 'PORT, NATS_SERVERS, REDIS_URL, JWT_ACCESS_SECRET, INBOUND_IDEMPOTENCY_TTL_SECONDS, INBOUND_CONTEXT_TTL_SECONDS, INBOUND_MESSAGE_HISTORY_LIMIT, INBOUND_MIN_DEBOUNCE_MS, INBOUND_MIN_DEBOUNCE_WHATSAPP_MS, META_WHATSAPP_WEBHOOK_VERIFY_TOKEN, META_WHATSAPP_APP_SECRET, PUBLIC_MUNICIPALITY_ID, S3_ENDPOINT, S3_REGION, S3_BUCKET, S3_ACCESS_KEY_ID, S3_SECRET_ACCESS_KEY, S3_FORCE_PATH_STYLE'],
          ['ms-ai', 'NATS_SERVERS, OPENAI_API_KEY, OPENAI_MODEL, AI_CONVERSATION_TTL_SECONDS, GEO_ALLOWED_COUNTRIES, GEO_ALLOWED_ADMIN_AREAS'],
          ['ms-geo', 'NATS_SERVERS, GOOGLE_MAPS_API_KEY, GOOGLE_GEOCODING_URL'],
          ['ms-auth', 'NATS_SERVERS, DATABASE_URL, JWT_ACCESS_SECRET, JWT_REFRESH_SECRET, ACCESS_TOKEN_TTL, REFRESH_TOKEN_TTL'],
          ['ms-routing', 'NATS_SERVERS, DATABASE_URL, GOOGLE_MAPS_API_KEY'],
          ['ms-notifications', 'NATS_SERVERS, DATABASE_URL, NOTIFICATION_CHANNELS, NOTIFICATION_STATUSES, NOTIFICATION_MAX_ATTEMPTS, NOTIFICATION_RETRY_BASE_MS, META_API_VERSION, META_WHATSAPP_ACCESS_TOKEN, META_WHATSAPP_PHONE_NUMBER_ID, META_WHATSAPP_TEMPLATE_NAME, META_WHATSAPP_TEMPLATE_LANGUAGE'],
          ['ms-reclamos · ms-audit', 'NATS_SERVERS, DATABASE_URL'],
          ['admin-dashboard', 'SMARTSERVICE_GATEWAY_URL, NEXT_PUBLIC_GOOGLE_MAPS_API_KEY']
        ]
      },
      warnings: ['`JWT_ACCESS_SECRET` debe ser **el mismo** en gateway y ms-auth: el gateway valida los tokens que emite ms-auth.']
    },
    {
      id: 'verificacion', roles: ['soporte'], group: 'Soporte técnico',
      title: 'Verificar que todo funciona',
      summary: 'Recorrido corto para comprobar el circuito de punta a punta.',
      steps: [
        { title: 'Gateway vivo', text: '`GET http://localhost:3000/api` responde (ruta pública). La documentación Swagger está en `http://localhost:3000/api/docs`.' },
        { title: 'Configuración pública', text: '`GET /api/reclamos/public-config` devuelve el municipio y las categorías. Si falla, revisá `PUBLIC_MUNICIPALITY_ID` y la configuración municipal.' },
        { title: 'Alta web', text: 'Registrá un reclamo desde el sitio público y verificá que devuelve un código REC-….' },
        { title: 'Panel', text: 'Ingresá con el administrador del seed y buscá el código en **Reclamos**.' },
        { title: 'Ruta', text: 'Creá un plan, generá una ruta y confirmala. Ingresá con el agente y verificá que la ve en **Mis rutas**.' },
        { title: 'Auditoría', text: 'En **Auditoria**, filtrá por la correlación de la operación y verificá los eventos.' }
      ]
    }
  ],

  troubleshooting: [
    { roles: ['ciudadano'], problem: 'El asistente dice que la dirección está fuera del municipio.', cause: 'La dirección es ambigua o el geocodificador devolvió otra localidad.', fix: 'Agregá altura o una esquina. Si pasa con todas las direcciones, el administrador debe revisar **Ciudad para geocodificación** y las áreas permitidas.' },
    { roles: ['ciudadano'], problem: 'El seguimiento web no encuentra el reclamo.', cause: 'El código o el contacto no coinciden con los del alta. Del teléfono solo cuentan los dígitos, y deben coincidir con el final del número guardado.', fix: 'Usá el mismo teléfono o correo con el que lo registraste. Si fue por WhatsApp, escribí el número completo con 549 adelante (por ejemplo, 5493415551234).' },
    { roles: ['ciudadano'], problem: 'No me llegan avisos de cambio de estado.', cause: 'El reclamo no tiene teléfono, el estado no está habilitado para avisos, el cambio lo provocó tu propia respuesta, WhatsApp no está habilitado o el envío falló.', fix: 'Consultá el estado desde [[Seguimiento de reclamo]] o con **ESTADO REC-…** por WhatsApp.' },
    { roles: ['ciudadano'], problem: 'Toqué un botón del aviso y respondió “No encontré ese reclamo asociado a este número…”.', cause: 'El reclamo se registró desde el sitio web. Las respuestas por WhatsApp solo se aceptan para reclamos registrados por WhatsApp.', fix: 'Consultá el estado desde el sitio. Si el problema volvió, registrá un nuevo reclamo.' },
    { roles: ['agente'], problem: '“No tienes rutas asignadas.”', cause: 'No hay una ruta confirmada para tu usuario, o tu usuario no tiene rol AGENT.', fix: 'Pedile al administrador que confirme la ruta (paso 4) y que verifique tu rol en **Usuarios**.' },
    { roles: ['agente'], problem: 'No puedo adjuntar evidencia.', cause: 'El archivo supera 5 MB, tiene un formato no admitido o el trabajo todavía no se registró.', fix: 'Primero [[Cerrar trabajo]]; después adjuntá JPG, PNG, WEBP, MP4 o PDF de hasta 5 MB.' },
    { roles: ['admin'], problem: 'La ruta se generó “con fallback sin Google”.', cause: 'Falta `GOOGLE_MAPS_API_KEY` en ms-routing o Google no respondió.', fix: 'La ruta es válida (ordenada con el algoritmo local). Para optimizar con Google, configurá la clave.' },
    { roles: ['admin'], problem: 'La “Direccion de inicio” no se geocodifica en el plan.', cause: 'Falta `NEXT_PUBLIC_GOOGLE_MAPS_API_KEY` en el panel.', fix: 'Cargá latitud y longitud a mano, o configurá la clave.' },
    { roles: ['admin'], problem: 'No aparecen las secciones de ruteo.', cause: 'El usuario no tiene rol ADMIN o le falta el permiso.', fix: 'Las rutas requieren ADMIN y MANAGE_RECLAMOS. Revisá **Roles** y **Permisos**.' },
    { roles: ['soporte'], problem: 'El gateway devuelve 503 o timeout al crear reclamos.', cause: 'NATS no está levantado o un microservicio no está conectado.', fix: 'Verificá NATS en `localhost:4222` y que cada `ms-*` esté corriendo con el mismo `NATS_SERVERS`.' },
    { roles: ['soporte'], problem: 'WhatsApp no responde.', cause: 'El webhook no está verificado, la firma no valida o Redis no está disponible.', fix: 'Revisá `META_WHATSAPP_WEBHOOK_VERIFY_TOKEN`, `META_WHATSAPP_APP_SECRET` y `REDIS_URL` en el gateway.' },
    { roles: ['soporte'], problem: 'Login correcto pero todas las llamadas dan 401.', cause: '`JWT_ACCESS_SECRET` distinto entre gateway y ms-auth.', fix: 'Usá el mismo secreto en ambos y reiniciá.' }
  ],

  glossary: [
    ['Reclamo', 'Pedido de un ciudadano sobre un problema en la vía pública. Se identifica con un código **REC-…**.'],
    ['Código de seguimiento', 'Identificador público del reclamo (REC-…). Junto con el contacto, permite consultar el estado.'],
    ['contactKey', 'Contacto normalizado (teléfono o correo) que vincula al ciudadano con sus reclamos.'],
    ['Plan de ruteo', 'Configuración por áreas o categorías: agente, origen y cupos.'],
    ['Corrida', 'Una ejecución de simulación o generación de ruta sobre un plan.'],
    ['Fallback', 'Ordenamiento local que se usa cuando Google no está disponible.'],
    ['Intervención', 'Registro del agente en una parada: resultado, observaciones y evidencias.'],
    ['Revisión de resolución', 'Aprobación o rechazo administrativo de un reclamo resuelto.'],
    ['Disconformidad', 'Respuesta del ciudadano indicando que el problema sigue. Devuelve el reclamo a “en proceso”.'],
    ['Correlación', 'Identificador que acompaña una operación por todos los servicios. Sirve para rastrearla en auditoría.'],
    ['Debounce', 'Espera breve para juntar varios mensajes seguidos del ciudadano antes de responder.']
  ],

  faq: [
    { q: '¿Necesito una cuenta para hacer un reclamo?', a: 'No. Alcanza con WhatsApp o el sitio público. Para el seguimiento web, usá el mismo teléfono o correo del alta.', roles: ['ciudadano'] },
    { q: '¿Puedo mandar fotos?', a: 'Desde el sitio público, sí: hasta 3 archivos de 5 MB (JPG, PNG, WEBP, MP4 o PDF). Por WhatsApp, el asistente solo procesa mensajes de texto y los botones de respuesta: las fotos, audios o ubicaciones no se toman en cuenta.', roles: ['ciudadano'] },
    { q: '¿Qué pasa si respondo DISCONFORME?', a: 'El reclamo vuelve a “en proceso”, queda registrado como respuesta del ciudadano y el municipio continúa el seguimiento. Si el reclamo ya estaba cerrado, se registra como pedido de reapertura.', roles: ['ciudadano', 'admin'] },
    { q: '¿Responder CONFORME cierra el reclamo?', a: 'No. Queda registrado como confirmación en el historial, pero el estado no cambia: el cierre lo hace un administrador.', roles: ['ciudadano', 'admin'] },
    { q: '¿Se fusionan los reclamos duplicados?', a: 'No. El sistema marca posibles duplicados para revisión humana, pero nunca los fusiona solo.', roles: ['admin'] },
    { q: '¿Qué pasa si Google no está disponible al generar una ruta?', a: 'La ruta se genera igual con el algoritmo local (fallback) y el panel lo informa.', roles: ['admin'] },
    { q: '¿Puedo adjuntar evidencia antes de cerrar el trabajo?', a: 'No. La evidencia se adjunta sobre el trabajo ya registrado, desde el recorrido.', roles: ['agente'] },
    { q: '¿Quién puede cerrar un reclamo?', a: 'Un administrador con MANAGE_RECLAMOS, con motivo obligatorio. Si el problema vuelve, el ciudadano puede pedir la reapertura por WhatsApp con **REC-… REABRIR** o el botón [[Solicitar reapertura]].', roles: ['admin', 'ciudadano'] }
  ]
};
