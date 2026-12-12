<h1 align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/assets/brand/hero-dark.svg">
    <img alt="Chandelier — light up Illustrator for AI agents" src="docs/assets/brand/hero-light.svg" width="100%">
  </picture>
</h1>

<p align="center">
  <a href="LICENSE"><img alt="MIT licence" src="https://img.shields.io/badge/licence-MIT-0F1B2D"></a>
  <a href="https://www.npmjs.com/package/chandelier-mcp"><img alt="npm" src="https://img.shields.io/npm/v/chandelier-mcp?color=0F1B2D"></a>
  <img alt="macOS and Windows" src="https://img.shields.io/badge/platform-macOS%20%7C%20Windows-0F1B2D">
  <img alt="Adobe Illustrator 2025+" src="https://img.shields.io/badge/Illustrator-2025%2B-0F1B2D">
  <img alt="MCP server" src="https://img.shields.io/badge/MCP-server-0F1B2D">
  <a href="https://glama.ai/mcp/servers/acidka/chandelier"><img alt="Chandelier MCP server on Glama" src="https://glama.ai/mcp/servers/acidka/chandelier/badges/score.svg"></a>
  <a href="https://mcpservers.org/servers/acidka/chandelier"><img alt="Listed on mcpservers.org" src="https://mcpservers.org/badge.svg"></a>
  <a href="https://ko-fi.com/acidka"><img alt="Support on Ko-fi" src="https://img.shields.io/badge/Ko--fi-support-FF5E5B?logo=kofi&logoColor=white"></a>
</p>

<p align="center">
  <a href="README.md">English</a> · <a href="README.uk.md">Українська</a> · <a href="README.zh-CN.md">简体中文</a> · <a href="README.ja.md">日本語</a> · <a href="README.ko.md">한국어</a> · <b>Español</b> · <a href="README.pt-BR.md">Português</a> · <a href="README.de.md">Deutsch</a> · <a href="README.fr.md">Français</a>
</p>

<p align="center">
  <a href="#quick-start"><b>Inicio rápido</b></a> ·
  <a href="#features"><b>Funciones</b></a> ·
  <a href="#what-you-can-ask"><b>Qué puedes pedir</b></a> ·
  <a href="#tools"><b>Herramientas</b></a> ·
  <a href="#how-it-works"><b>Cómo funciona</b></a> ·
  <a href="#status"><b>Estado</b></a>
</p>

> Traducción del [README](README.md) en inglés; si algo no coincide, vale la versión inglesa. La documentación del
> proyecto está en inglés.

**Chandelier** es un servidor [MCP](https://modelcontextprotocol.io) que permite a los agentes de IA (Claude Code,
Claude Desktop, Cursor y otros clientes MCP) trabajar en **Adobe Illustrator**: crear documentos listos para imprenta,
editarlos, ver el resultado y exportarlo. Mantiene **una conexión persistente** con Illustrator, así que una llamada
cuesta **~5 ms en lugar de ~330 ms**, y una página entera se construye en **una sola llamada**. `scene` convierte una
imagen en formas vectoriales editables (tintas, regiones, bordes compartidos suaves; hojas y tallos como formas
limpias) en una llamada; novedad en 0.8: un calco más limpio de ilustraciones JPEG, cerca de PerfectVector en su propio
benchmark (98,81 % frente a 99,13 % de coincidencia de píxeles, con menos puntos de ancla). También hay un
[panel dentro de Illustrator](#chandelier-panel-experimental), experimental, para hablar con el agente sobre lo que
tienes seleccionado.

> *Chandelier* es *люстра* (lámpara de araña) en ucraniano, y «люстра» es como los diseñadores ucranianos llaman a
> Illustrator. Un proyecto que cuelga sobre Illustrator y lo ilumina para los agentes de IA.

<p align="center">
  <img alt="Demo: Claude crea en Illustrator con Chandelier un calendario de pared 2027 de 12 páginas, lo revisa, corrige el color de los títulos y exporta un PDF/X-4" src="docs/assets/readme/demo-calendar.gif" width="100%">
</p>

<a id="why"></a>
## Por qué

Manejar Illustrator desde un agente obligaba a elegir: escribir archivos ExtendScript (rápido, pero a ciegas y
laborioso) o llamar a un servidor MCP herramienta por herramienta (cómodo, pero cientos de llamadas lentas).
Chandelier es ambas cosas: herramientas tipadas, lotes y scripts completos sobre una conexión rápida, más las funciones
de imprenta que necesitan los trabajos reales.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/assets/readme/speed-dark.svg">
  <img alt="Bar charts: overhead per call 150 ms (ExtendScript files), 330 ms (ie3 MCP), 5 ms (Chandelier); design from an image 2.5, 5.0 and 1.2 min; 12-page calendar 2.7, 21.4 and 2.0 min" src="docs/assets/readme/speed-light.svg" width="100%">
</picture>

Medido con agentes Claude nuevos en los mismos trabajos (2026-11-22, Illustrator 29.1, Apple M1):

| Trabajo | Archivos ExtendScript | [ie3 MCP](https://github.com/ie3jp/illustrator-mcp-server) | **Chandelier** |
|-----|-------------------:|-----------------------:|---------------:|
| **Recrear un diseño a partir de una imagen** — tiempo | 2,5 min | 5,0 min | **1,2 min** |
| llamadas · tokens de entrada | 16 · 0,81 M | 103 · 3,21 M | **11 · 0,42 M** |
| **Calendario de 12 páginas desde una captura** — tiempo | 2,7 min | 21,4 min | **2,0 min** |
| llamadas · tokens de entrada | 17 · 0,94 M | 365 · 13,3 M | **17 · 0,78 M** |
| **Coste por llamada** | ~150 ms | ~330 ms | **~5 ms** |

Todos los archivos de Chandelier obtuvieron 9–10 de 10 en las listas de calidad, con muestras globales, estilos de
párrafo y un sangrado real. Métodos, todas las ejecuciones y salvedades: [benchmarks](docs/research/benchmarks.md).

<a id="quick-start"></a>
## Inicio rápido

**Necesitas:** macOS o Windows 11, Adobe Illustrator 2025 o posterior en ejecución (probado en 29.1 en macOS y
2027 / 31.0 en Windows 11 ARM64), y Node.js 22.15 o posterior para Claude Code y `npx`.

**Claude Code — plugin (recomendado):** el servidor MCP, una skill de Illustrator y los comandos `/ai-preview` y
`/ai-preflight`.

```
/plugin install chandelier --marketplace acidka/chandelier
```

En Claude Code anterior a 2.1.275: `/plugin marketplace add acidka/chandelier` y luego `/plugin install chandelier@chandelier`.

**Claude Desktop:** descarga `chandelier-<version>.mcpb` de las [releases](https://github.com/acidka/chandelier/releases)
y ábrelo (o **Settings → Extensions → Install extension**). Trae sus dependencias y funciona con el Node integrado de
Claude Desktop.

**Cualquier cliente MCP — solo el servidor:**

```sh
claude mcp add chandelier -- npx -y chandelier-mcp            # Claude Code, macOS
claude mcp add chandelier -- cmd /c npx -y chandelier-mcp     # Claude Code, Windows
```

```json
{ "mcpServers": { "chandelier": { "command": "npx", "args": ["-y", "chandelier-mcp"] } } }
```

En Windows usa `"command": "cmd", "args": ["/c", "npx", "-y", "chandelier-mcp"]`: Windows solo tiene `npx.cmd`. El
plugin y el paquete de Claude Desktop ya lo resuelven.

**Codex, Cursor y otros agentes:** el servidor por sí solo también trae la skill de Illustrator; el agente la lee con
`status {guide: "main"}` o como recursos `chandelier://skill/<name>`. Ejemplo con Codex:
`codex mcp add chandelier -- npx -y chandelier-mcp`. Para que el agente cargue la skill solo, cópiala a su carpeta de
skills con `npx chandelier-mcp install-skill` (Codex se detecta solo; para otros, `--dir <carpeta>`).

Chandelier está en el [MCP Registry](https://registry.modelcontextprotocol.io/v0.1/servers?search=io.github.acidka/chandelier)
oficial como `io.github.acidka/chandelier`.

Después, pídele algo a tu agente (mira [qué puedes pedir](#what-you-can-ask)). Permisos de macOS, versión de Node,
lista de herramientas reducida, registro de depuración, compilar desde el código: [Setup notes](README.md#quick-start)
(en inglés).

<a id="features"></a>
## Funciones

- **Rápido.** Un proceso puente de larga duración y un runtime auxiliar cargado una vez en Illustrator; cada llamada
  solo envía un comando y sus argumentos. `batch` ejecuta hasta 1 000 pasos en un solo viaje.
- **Ciclo corto.** Crear el documento, un lote de muestras y estilos, uno de contenido, una revisión
  (`preview {reference, preflight: true}`) y un cierre (`documents save {export: [...]}`): unas ocho llamadas a
  Illustrator por página.
- **Toda la potencia cuando las herramientas no bastan.** `run_script` ejecuta ExtendScript con una biblioteca de
  ayudas (`AIA.text`, `AIA.swatch`, `AIA.at(artboard, …)` …), constructores `.jsx` reutilizables con argumentos y
  recetas listas (mes de calendario, hoja de etiquetas, tarjeta de visita, guía de estilo, muestras de color, códigos EAN-13 / QR escaneables).
- **Revisa su propio trabajo.** `preview` devuelve una imagen de una mesa de trabajo, de objetos o de una zona. Con una
  imagen de referencia, indica cuánto se ha desplazado o escalado el contenido y lista cada diferencia (movido y cuánto,
  ausente, sobrante o cambiado) con sus objetos. También examina imágenes y PDF por sí mismo (tamaño, zoom con
  cuadrícula de coordenadas, muestras de color), así que los agentes no tienen que instalar librerías de imagen de Python.
- **De imagen a vectores.** `scene` lee una imagen (o parte de ella), encuentra sus tintas y regiones, ajusta cada borde
  compartido una sola vez y construye formas editables apiladas con muestras globales en un solo paso de deshacer;
  ediciones (unir, recolorear, eliminar, texto, degradados) y una pasada `refine` que compara el resultado con la imagen.
  En el [benchmark público de PerfectVector](docs/research/benchmarks.md#2k-scene-on-perfectvectors-tracer-benchmark--2026-11-28)
  (8 imágenes, 2026-12-02): 7 399 anclas y 98,81 % de coincidencia en 0.8, desde 19 118 y 96,82 % en 0.6
  (PerfectVector: 7 751, 99,13 %). Pensado para ilustración orgánica; maquetas y textos se siguen construyendo midiendo.
- **Listo para imprenta.** Documentos CMYK con sangrado real, muestras globales de cuatricromía y tintas planas, estilos
  de párrafo y carácter, exportación PDF/X-4 con cajas de corte y sangrado exactas e intents de salida (FOGRA39,
  GRACoL…), reventados automáticos (Trap de Illustrator) y negro en sobreimpresión, conversión de color. `preflight` comprueba lo importante (RGB en CMYK, fuentes ausentes, texto
  desbordado, líneas finas, imágenes de baja resolución, blanco en sobreimpresión, negro calado sobre color, bordes sin reventar, carga total de tinta, troqueles y planchas de acabado, texto calado pequeño, zona segura y pliegues, tramas que no se imprimen…) y puede verificar reglas de marca.
- **Productos de imprenta bien preparados.** Requisitos de 34 productos — tarjetas de visita, postales, flyers, papel
  membretado, folletos, trípticos y dípticos, pósteres, roll-ups, lonas, calendarios, pegatinas, hojas de pegatinas,
  etiquetas en rollo, colgadores de puerta, displays de mesa, cubiertas para encuadernación rústica: formato, sangrado, zona segura, ppi, pliegues, número de páginas — y una llamada que lo prepara:
  mesas de trabajo con nombre, guías no imprimibles (zona segura, pliegues, lomo, zona wire-o, ojales, base oculta) y
  una línea de troquel `CutContour`, también siguiendo el contorno del arte.
- **Producción en serie.** `data_merge` rellena una plantilla desde CSV o JSON (`{{name}}` en cualquier texto, fotos y
  colores intercambiados, partes opcionales): una mesa de trabajo por fila, pliegos con varias copias o un PDF/PNG por
  fila. `batch {files}` aplica los mismos pasos a una carpeta. `swatches {recolor}` ajusta cada color a la paleta de
  marca, también desde una biblioteca `.ase`.
- **Efectos y más.** Efectos vivos y editables (sombra, resplandor, esquinas redondeadas, desenfoque…), símbolos,
  calco de imagen.
- **Seguro por diseño.** Nunca abre Illustrator si no se le pide, nunca toca documentos que no creó o que no se le
  pidió cambiar, elimina lo que creó una llamada fallida, reintenta los errores transitorios de Illustrator y explica
  los cierres y tiempos de espera con palabras sencillas.
- **A tu lado** *(experimental, 0.5)*. El [panel de Chandelier](#chandelier-panel-experimental) pone un chat dentro de
  Illustrator: selecciona algo, escribe «ponlo en rojo» y el agente cambia exactamente eso.
- **Pensado para agentes.** Respuestas compactas, convenciones enviadas una vez en las instrucciones del servidor,
  errores que dicen qué hacer después y dos prompts listos: `recreate_design` y `print_export`.

<a id="what-you-can-ask"></a>
## Qué puedes pedir

> Recrea el póster de `poster.png` como un documento CMYK A3 editable con 3 mm de sangrado, con muestras globales y
> estilos de párrafo, y exporta un PDF/X-4.

> Prepara un folleto A5 de 16 páginas y una pegatina redonda troquelada con nuestro logo, listos para la imprenta.

> Haz un calendario de pared 2027: 12 páginas A4 apaisadas, la semana empieza el lunes, números de semana ISO, fines de
> semana en rojo.

> Revisa el documento abierto para imprenta, corrige todos los errores y dime qué cambiaste.

> Cambia el color de marca en todas partes a `cmyk(100, 60, 0, 10)` y exporta vistas previas PNG de cada mesa de trabajo.

> Haz un certificado por cada fila de `attendees.csv` y exporta un PDF por persona con su nombre.

> Abre cada `.ai` de `~/jobs/spring`, ajusta todos los colores a las muestras de `brand.ase` y guarda copias en `~/jobs/out`.

<a id="tools"></a>
## Herramientas

36 herramientas (37 con el panel: `events`); cada herramienta que cambia un documento puede ser también un paso de `batch`.

| Grupo | Herramientas |
|-------|-------|
| Sesión y documentos | `status` · `configure` · `documents` · `document_info` · `history` |
| Inspeccionar | `find_items` · `get_items` · `get_tree` · `selection` · `fonts` |
| Crear | `create_text` · `create_shape` · `create_path` · `place` · `scene` (imagen → formas vectoriales) |
| Editar | `edit_text` · `modify_items` · `transform_items` · `duplicate_items` · `arrange_items` · `align_items` · `path_ops` · `delete_items` |
| Estructura, color y efectos | `layers` · `artboards` · `swatches` · `styles` · `effects` |
| Construir | `batch` (también sobre muchos archivos) · `run_script` · `data_merge` · `menu_command` · `symbols` |
| Ver, comprobar, exportar | `preview` · `preflight` · `export` |
| Solo en modo panel | `events` — lo que seleccionas y escribes en el [panel](#chandelier-panel-experimental); respuestas en el panel |

Coordenadas en todas las herramientas: `[x, y, w, h]` desde la esquina superior izquierda de la mesa de trabajo, y
hacia abajo, en las unidades de la sesión (pt, mm, in o px). Catálogo completo: [plan § 6](docs/plan.md#6-tool-catalogue);
cómo deben usarlas los agentes: [agent guide](docs/agent-guide.md).

<a id="chandelier-panel-experimental"></a>
## Panel de Chandelier (experimental)

Un panel dentro de Illustrator para que tú y el agente trabajéis en el mismo documento, codo con codo. macOS; en
Windows necesita Illustrator x64.

- **Chat** — escribe al agente desde Illustrator. Con algo seleccionado, «ponlo en rojo» se refiere a la selección: el
  agente recibe los identificadores de los objetos con tu mensaje y cambia exactamente esos. Responde en el panel.
- **Imágenes adjuntas** — pulsa el botón de imagen o pega una captura en el cuadro de mensaje. Puedes verla antes de enviarla y volver a verla en el historial.
- **Codex** — instala Codex CLI y selecciona Codex en la pestaña Estado del panel para iniciar el puente local. Cada mensaje del panel inicia una tarea de Codex con la selección actual y la imagen adjunta. [Configuración](docs/panel-plan.md#codex-bridge).
- **Conversaciones / idioma** — inicia otra conversación con `+` o retoma una anterior en **Historial**. El panel está en los nueve idiomas de este README: por defecto el de Illustrator; se cambia en **Estado**.
- **Eventos** — el agente ve lo que seleccionas, qué documento está delante y cuándo guardas, y puede esperarte.
- **Despertar** — con los [channels](https://code.claude.com/docs/en/channels) de Claude Code, un mensaje en el panel
  despierta una sesión inactiva.

Instalación y configuración: [README](README.md#chandelier-panel-experimental) (en inglés).

<a id="how-it-works"></a>
## Cómo funciona

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/assets/readme/how-it-works-dark.svg">
  <img alt="How a call travels: AI agent ⇄ MCP ⇄ Chandelier server (Node.js) ⇄ bridge (macOS JXA, Windows COM or the panel's socket) ⇄ Adobe Illustrator with the AIA runtime; previews, differences and preflight results go back to the agent" src="docs/assets/readme/how-it-works-light.svg" width="100%">
</picture>

Cada llamada se convierte en un Apple event (macOS) o una llamada COM (Windows) que ejecuta un comando del runtime; el
runtime se recarga solo cuando Illustrator se reinicia. En modo panel los mismos comandos pasan por el panel (~1,6 ms
por llamada), y el panel envía al servidor lo que seleccionas y escribes. Arquitectura y decisiones: [plan](docs/plan.md).

<a id="status"></a>
## Estado

Versión actual: **0.8.8** (2026-12-11) en macOS y Windows — npm, MCP Registry, plugin de Claude Code y paquete de
Claude Desktop. Novedades de 0.8.0: un calco `scene` más limpio — las franjas de halo JPEG y las tintas oscuras sueltas
se funden con sus vecinas, las líneas finas y los tallos quedan enteros y los puntos pequeños (agujeros, brillos)
conservan su tamaño. Benchmark de PerfectVector: anclas 8 324 → 7 399, coincidencia 98,04 → 98,81 %. Además: requisitos y preparación de 28 productos de imprenta
(receta `print-product`). La 0.8.1 añade seis productos (colgadores de puerta, displays de mesa, cubiertas para encuadernación rústica; 34 en total) y corrige lo hallado en una prueba de campo: la exportación PDF incluye todas las mesas de trabajo y `preflight` avisa de las fuentes variables. La 0.8.2 corrige la comparación con la referencia y amplía la guía de recreación. Con la 0.8.3, un calendario con un color por mes conserva esos colores (receta `calendar-month`). La 0.8.4 añade reventados: automáticos con el Trap de Illustrator en una capa «Traps», negro en sobreimpresión y nuevas comprobaciones de `preflight` (negro calado, bordes sin reventar). La 0.8.5 añade más comprobaciones de impresión (carga de tinta, planchas especiales, texto calado pequeño, zona segura, tramas, tintas planas duplicadas, perfiles de imagen, códigos de barras), una receta de códigos EAN/QR, marcas de impresión, imposición para grapado y una vista de separaciones. 0.8.6 trae correcciones: `scene` ya no pierde una región que no puede dibujarse como trazo, y la lista de herramientas es más pequeña. La 0.8.7 trae un panel renovado (tema claro/oscuro, entrada CJK, conversaciones, imágenes adjuntas, chino) y el puente `codex-bridge` a Codex. La 0.8.8 trae el panel en nueve idiomas, español incluido.

Todas las versiones: [CHANGELOG](CHANGELOG.md); lo próximo: [roadmap](docs/roadmap.md); toda la documentación (en
inglés): [docs](docs/README.md).

<a id="support"></a>
## Colaboradores

Gracias a [ChiayenGu](https://github.com/ChiayenGu) por el nuevo diseño del panel, las conversaciones, los adjuntos de imagen, la entrada CJK, el tema
claro/oscuro, el chino simplificado y el puente a Codex ([#1](https://github.com/acidka/chandelier/pull/1)).

## Apoyo

Chandelier es gratuito y de código abierto, hecho en tiempo libre. Si te ahorra tiempo en Illustrator, puedes
invitarme a un café en Ko-fi:

<a href="https://ko-fi.com/acidka"><img alt="Support me on Ko-fi" src="https://storage.ko-fi.com/cdn/kofi3.png?v=6" height="40"></a>

<a id="licence"></a>
## Licencia

Código: [MIT](LICENSE). El logotipo y las imágenes de cabecera no están cubiertos por la licencia MIT: ver
[brand](docs/brand.md#licence). Adobe e Illustrator son marcas de Adobe Inc.; este proyecto no está afiliado ni
respaldado por Adobe.
