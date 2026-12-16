# SmartService · Defensa técnica (Parte 2)

Presentación HTML/CSS/JS con el relevamiento interno de los requerimientos CORE. Para cada CORE recorre el circuito completo en el código: secuencia entre servicios, fases con pasos numerados (con `archivo:línea`), contratos NATS/HTTP, máquinas de estado, patrones, caminos de error y preguntas probables.

Tiene dos vistas del mismo contenido:

| Vista | Archivo | Uso |
|---|---|---|
| Presentación | `index.html` | Diapositivas 16:9 para proyectar. |
| Documento | `relevamiento.html` | Lectura completa, búsqueda, filtros por CORE e impresión en A4. |

## Cómo abrirla

Desde la carpeta `public-site`, con cualquier servidor estático:

```powershell
python -m http.server 8080 --directory public-site
```

Luego abrir `http://localhost:8080/defensa-tecnica/` (presentación) o `http://localhost:8080/defensa-tecnica/relevamiento.html` (documento). También funciona abriendo `index.html` directamente desde el disco.

## Teclas de la presentación

| Tecla | Acción |
|---|---|
| `→` `↓` `Espacio` `Enter` `AvPág` | Siguiente diapositiva |
| `←` `↑` `Retroceso` `RePág` | Anterior |
| `Inicio` / `Fin` | Portada / cierre (antes del apéndice) |
| `1`–`4` | Saltar a cada CORE |
| `T` | Capa transversal (autenticación, alcance, auditoría) |
| `O` | Índice de diapositivas con búsqueda y filtros |
| `N` | Notas del orador |
| `P` | Vista del presentador (ventana aparte, sincronizada) |
| `D` | Abrir la diapositiva actual en el documento |
| `F` | Pantalla completa |
| `B` o `.` | Pantalla en negro |
| `?` | Ayuda |
| `Esc` | Cerrar diálogos |

En el diagrama de secuencia, cada mensaje es un enlace: hacé clic para saltar a la fase que lo implementa.

## Vista del presentador

`P` abre `index.html?presenter=1` en otra ventana. Muestra la diapositiva actual, la siguiente, las notas (qué decir, puntos clave, pregunta probable y transición) y un cronómetro con el ritmo esperado para 30 minutos. Ambas ventanas se sincronizan (BroadcastChannel o `localStorage`).

## Imprimir

- Presentación: `Ctrl+P` imprime una diapositiva por página, horizontal.
- Documento: `Ctrl+P` imprime en A4 vertical, sin la barra lateral.

## Cómo está armada

```
defensa-tecnica/
├── index.html          Presentación
├── relevamiento.html   Documento
├── content/            Datos (lo único que hay que editar para cambiar el contenido)
│   ├── base.js         Portada, servicios, arquitectura
│   ├── core1.js … core4.js
│   ├── transversal.js
│   └── closing.js      Cierre y apéndice (variables de entorno, glosario, archivos, hallazgos)
├── render.js           Genera las diapositivas y los componentes desde los datos
├── app.js              Navegación, notas, presentador, ajuste automático
├── doc.js · doc.css    Vista documento
├── styles.css          Estilos compartidos
└── assets/             Tipografía Inter y logo
```

Si una diapositiva tiene demasiado contenido, el motor reduce la tipografía en hasta tres niveles (`fit-1` a `fit-3`). Las fases largas se dividen solas en varias diapositivas; `perSlide` en una fase fija cuántos pasos entran en la primera.

En los fragmentos de código (`code.text`), cada línea se numera a partir de `code.start`. Una línea que contiene solo `⋮N` se muestra como un salto y hace que la línea siguiente se numere `N`: así se omiten líneas sin desfasar la numeración. Las líneas resaltadas (`code.hl`) usan los números reales del archivo.

Las referencias `archivo:línea` corresponden al estado del repositorio al momento de generar la presentación.
