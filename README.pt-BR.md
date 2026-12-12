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
  <a href="README.md">English</a> · <a href="README.uk.md">Українська</a> · <a href="README.zh-CN.md">简体中文</a> · <a href="README.ja.md">日本語</a> · <a href="README.ko.md">한국어</a> · <a href="README.es.md">Español</a> · <b>Português</b> · <a href="README.de.md">Deutsch</a> · <a href="README.fr.md">Français</a>
</p>

<p align="center">
  <a href="#quick-start"><b>Início rápido</b></a> ·
  <a href="#features"><b>Recursos</b></a> ·
  <a href="#what-you-can-ask"><b>O que pedir</b></a> ·
  <a href="#tools"><b>Ferramentas</b></a> ·
  <a href="#how-it-works"><b>Como funciona</b></a> ·
  <a href="#status"><b>Status</b></a>
</p>

> Tradução do [README](README.md) em inglês; se algo divergir, vale a versão em inglês. A documentação do projeto
> está em inglês.

**Chandelier** é um servidor [MCP](https://modelcontextprotocol.io) que permite que agentes de IA (Claude Code, Claude
Desktop, Cursor e outros clientes MCP) trabalhem no **Adobe Illustrator**: criar documentos prontos para gráfica,
editá-los, ver o resultado e exportar. Ele mantém **uma conexão persistente** com o Illustrator, então uma chamada custa
**~5 ms em vez de ~330 ms**, e uma página inteira é montada em **uma chamada**. `scene` transforma uma imagem em formas
vetoriais editáveis (tintas, regiões, bordas compartilhadas suaves; folhas e caules como formas limpas) em uma chamada;
novidade na 0.8: vetorização mais limpa de ilustrações JPEG, perto do PerfectVector no próprio benchmark dele (98,81 %
contra 99,13 % de correspondência de pixels, com menos pontos de ancoragem). Há também um
[painel dentro do Illustrator](#chandelier-panel-experimental), experimental, para conversar com o agente sobre o que
está selecionado.

> *Chandelier* é *люстра* (lustre) em ucraniano, e «люстра» é como os designers ucranianos chamam o Illustrator. Um
> projeto que fica pendurado sobre o Illustrator e o ilumina para agentes de IA.

<p align="center">
  <img alt="Demo: o Claude cria no Illustrator, via Chandelier, um calendário de parede 2027 de 12 páginas, confere, corrige a cor dos títulos e exporta um PDF/X-4" src="docs/assets/readme/demo-calendar.gif" width="100%">
</p>

<a id="why"></a>
## Por quê

Controlar o Illustrator a partir de um agente exigia escolher: escrever arquivos ExtendScript (rápido, mas às cegas e
trabalhoso) ou chamar um servidor MCP ferramenta por ferramenta (prático, mas centenas de chamadas lentas). O
Chandelier é as duas coisas: ferramentas tipadas, lotes e scripts completos em uma conexão rápida, além dos recursos de
impressão que os trabalhos reais exigem.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/assets/readme/speed-dark.svg">
  <img alt="Bar charts: overhead per call 150 ms (ExtendScript files), 330 ms (ie3 MCP), 5 ms (Chandelier); design from an image 2.5, 5.0 and 1.2 min; 12-page calendar 2.7, 21.4 and 2.0 min" src="docs/assets/readme/speed-light.svg" width="100%">
</picture>

Medido com agentes Claude novos nas mesmas tarefas (2026-11-22, Illustrator 29.1, Apple M1):

| Tarefa | Arquivos ExtendScript | [ie3 MCP](https://github.com/ie3jp/illustrator-mcp-server) | **Chandelier** |
|-----|-------------------:|-----------------------:|---------------:|
| **Recriar um design a partir de uma imagem** — tempo | 2,5 min | 5,0 min | **1,2 min** |
| chamadas · tokens de entrada | 16 · 0,81 M | 103 · 3,21 M | **11 · 0,42 M** |
| **Calendário de 12 páginas a partir de um print** — tempo | 2,7 min | 21,4 min | **2,0 min** |
| chamadas · tokens de entrada | 17 · 0,94 M | 365 · 13,3 M | **17 · 0,78 M** |
| **Custo por chamada** | ~150 ms | ~330 ms | **~5 ms** |

Todos os arquivos do Chandelier tiraram 9–10 de 10 nos checklists de qualidade, com amostras globais, estilos de
parágrafo e sangria de verdade. Métodos, todas as execuções e ressalvas: [benchmarks](docs/research/benchmarks.md).

<a id="quick-start"></a>
## Início rápido

**Requisitos:** macOS ou Windows 11, Adobe Illustrator 2025 ou mais recente aberto (testado no 29.1 no macOS e no
2027 / 31.0 no Windows 11 ARM64), e Node.js 22.15 ou mais recente para Claude Code e `npx`.

**Claude Code — plugin (recomendado):** o servidor MCP, uma skill de Illustrator e os comandos `/ai-preview` e
`/ai-preflight`.

```
/plugin install chandelier --marketplace acidka/chandelier
```

No Claude Code anterior ao 2.1.275: `/plugin marketplace add acidka/chandelier` e depois `/plugin install chandelier@chandelier`.

**Claude Desktop:** baixe `chandelier-<version>.mcpb` das [releases](https://github.com/acidka/chandelier/releases) e
abra o arquivo (ou **Settings → Extensions → Install extension**). Ele traz as próprias dependências e roda no Node
embutido do Claude Desktop.

**Qualquer cliente MCP — só o servidor:**

```sh
claude mcp add chandelier -- npx -y chandelier-mcp            # Claude Code, macOS
claude mcp add chandelier -- cmd /c npx -y chandelier-mcp     # Claude Code, Windows
```

```json
{ "mcpServers": { "chandelier": { "command": "npx", "args": ["-y", "chandelier-mcp"] } } }
```

No Windows use `"command": "cmd", "args": ["/c", "npx", "-y", "chandelier-mcp"]`: o Windows só tem `npx.cmd`. O plugin
e o pacote do Claude Desktop já cuidam disso.

**Codex, Cursor e outros agentes:** o servidor sozinho também traz a skill de Illustrator; o agente a lê com
`status {guide: "main"}` ou como recursos `chandelier://skill/<name>`. Exemplo no Codex:
`codex mcp add chandelier -- npx -y chandelier-mcp`. Para o agente carregar a skill sozinho, copie-a para a pasta de
skills com `npx chandelier-mcp install-skill` (o Codex é encontrado automaticamente; para outros, `--dir <pasta>`).

O Chandelier está no [MCP Registry](https://registry.modelcontextprotocol.io/v0.1/servers?search=io.github.acidka/chandelier)
oficial como `io.github.acidka/chandelier`.

Depois, peça algo ao seu agente (veja [o que pedir](#what-you-can-ask)). Permissões do macOS, versão do Node, lista
menor de ferramentas, log de depuração, build a partir do código: [Setup notes](README.md#quick-start) (em inglês).

<a id="features"></a>
## Recursos

- **Rápido.** Um processo-ponte de longa duração e um runtime auxiliar carregado uma vez no Illustrator; cada chamada
  envia só um comando e seus argumentos. `batch` executa até 1 000 passos em uma ida e volta.
- **Ciclo curto.** Criar o documento, um lote de amostras e estilos, um de conteúdo, uma verificação
  (`preview {reference, preflight: true}`) e um fechamento (`documents save {export: [...]}`): cerca de oito chamadas
  ao Illustrator por página.
- **Poder total quando as ferramentas não bastam.** `run_script` roda ExtendScript com uma biblioteca de apoio
  (`AIA.text`, `AIA.swatch`, `AIA.at(artboard, …)` …), construtores `.jsx` reutilizáveis com argumentos e receitas
  prontas (mês de calendário, folha de etiquetas, cartão de visita, guia de estilo, amostras de cor, códigos EAN-13 / QR legíveis).
- **Confere o próprio trabalho.** `preview` devolve a imagem de uma prancheta, de objetos ou de uma área. Com uma imagem
  de referência, informa quanto o conteúdo foi deslocado ou escalado e lista cada diferença (movido e quanto, faltando,
  sobrando ou alterado) com os objetos. Também examina imagens e PDFs sozinho (tamanho, zoom com grade de coordenadas,
  amostras de cor), então os agentes não precisam instalar bibliotecas de imagem em Python.
- **De imagem para vetor.** `scene` lê uma imagem (ou parte dela), encontra tintas e regiões, ajusta cada borda
  compartilhada uma única vez e monta formas editáveis empilhadas com amostras globais em um só passo de desfazer;
  edições (mesclar, recolorir, remover, texto, degradês) e uma passada `refine` que compara o resultado com a imagem. No
  [benchmark público do PerfectVector](docs/research/benchmarks.md#2k-scene-on-perfectvectors-tracer-benchmark--2026-11-28)
  (8 imagens, 2026-12-02): 7 399 âncoras e 98,81 % de correspondência na 0.8, contra 19 118 e 96,82 % na 0.6
  (PerfectVector: 7 751, 99,13 %). Feito para ilustração orgânica; layouts e textos continuam sendo montados por medição.
- **Pronto para gráfica.** Documentos CMYK com sangria real, amostras globais de escala e cores especiais, estilos de
  parágrafo e caractere, exportação PDF/X-4 com caixas de corte e sangria exatas e output intents (FOGRA39, GRACoL…),
  trapping automático (Trap do Illustrator) e preto em sobreimpressão, conversão de cor. `preflight` verifica o que importa (RGB em CMYK, fontes faltando, texto estourado, linhas
  finíssimas, imagens em baixa resolução, branco em sobreimpressão, preto vazando a cor, bordas sem trapping, carga total de tinta, facas e chapas de acabamento, texto vazado pequeno, área segura e dobras, retículas que não imprimem…) e pode checar regras de marca.
- **Produtos gráficos preparados do jeito certo.** Requisitos de 34 produtos — cartões de visita, postais, flyers,
  papel timbrado, livretos, folders de três e duas dobras, pôsteres, banners roll-up, lonas, calendários, adesivos,
  cartelas de adesivos, etiquetas em rolo, tags de porta, displays de mesa, capas para lombada quadrada: formato, sangria, área de segurança, ppi, dobras, número de páginas — e uma
  chamada que prepara tudo: pranchetas nomeadas, guias que não imprimem (área de segurança, dobras, lombada, área do
  wire-o, ilhoses, base oculta) e uma linha de corte `CutContour`, também seguindo o contorno da arte.
- **Produção em série.** `data_merge` preenche um modelo a partir de CSV ou JSON (`{{name}}` em qualquer texto, fotos e
  cores trocadas, partes opcionais): uma prancheta por linha, folhas com várias cópias ou um PDF/PNG por linha.
  `batch {files}` aplica os mesmos passos a uma pasta. `swatches {recolor}` ajusta cada cor à paleta da marca, também a
  partir de uma biblioteca `.ase`.
- **Efeitos e mais.** Efeitos vivos e editáveis (sombra, brilho, cantos arredondados, desfoque…), símbolos, traçado de
  imagem.
- **Seguro por padrão.** Nunca abre o Illustrator sem ser pedido, nunca mexe em documentos que não criou ou que não pediram
  para alterar, remove o que uma chamada com falha criou, repete erros temporários do Illustrator e explica travamentos e
  tempos esgotados em palavras simples.
- **Ao seu lado** *(experimental, 0.5)*. O [painel do Chandelier](#chandelier-panel-experimental) coloca um chat dentro
  do Illustrator: selecione algo, escreva «deixe isto vermelho» e o agente muda exatamente isso.
- **Feito para agentes.** Respostas compactas, convenções enviadas uma vez nas instruções do servidor, erros que dizem
  o que fazer em seguida e dois prompts prontos: `recreate_design` e `print_export`.

<a id="what-you-can-ask"></a>
## O que pedir

> Recrie o pôster de `poster.png` como um documento CMYK A3 editável com 3 mm de sangria, usando amostras globais e
> estilos de parágrafo, e exporte um PDF/X-4.

> Prepare um livreto A5 de 16 páginas e um adesivo redondo com corte especial para o nosso logo, prontos para a gráfica.

> Faça um calendário de parede de 2027: 12 páginas A4 na horizontal, semana começando na segunda, números de semana
> ISO, fins de semana em vermelho.

> Faça o preflight do documento aberto, corrija todos os erros e me diga o que mudou.

> Troque a cor da marca em todo lugar para `cmyk(100, 60, 0, 10)` e exporte prévias PNG de cada prancheta.

> Faça um certificado para cada linha de `attendees.csv` e exporte um PDF por pessoa, com o nome dela.

> Abra cada `.ai` em `~/jobs/spring`, ajuste todas as cores às amostras de `brand.ase` e salve cópias em `~/jobs/out`.

<a id="tools"></a>
## Ferramentas

36 ferramentas (37 com o painel: `events`); toda ferramenta que altera um documento também pode ser um passo de `batch`.

| Grupo | Ferramentas |
|-------|-------|
| Sessão e documentos | `status` · `configure` · `documents` · `document_info` · `history` |
| Inspecionar | `find_items` · `get_items` · `get_tree` · `selection` · `fonts` |
| Criar | `create_text` · `create_shape` · `create_path` · `place` · `scene` (imagem → formas vetoriais) |
| Editar | `edit_text` · `modify_items` · `transform_items` · `duplicate_items` · `arrange_items` · `align_items` · `path_ops` · `delete_items` |
| Estrutura, cor e efeitos | `layers` · `artboards` · `swatches` · `styles` · `effects` |
| Montar | `batch` (também em muitos arquivos) · `run_script` · `data_merge` · `menu_command` · `symbols` |
| Ver, verificar, exportar | `preview` · `preflight` · `export` |
| Só no modo painel | `events` — o que você seleciona e escreve no [painel](#chandelier-panel-experimental); respostas no painel |

Coordenadas em todas as ferramentas: `[x, y, w, h]` a partir do canto superior esquerdo da prancheta, y para baixo, nas
unidades da sessão (pt, mm, in ou px). Catálogo completo: [plan § 6](docs/plan.md#6-tool-catalogue); como os agentes
devem usá-las: [agent guide](docs/agent-guide.md).

<a id="chandelier-panel-experimental"></a>
## Painel do Chandelier (experimental)

Um painel dentro do Illustrator, para você e o agente trabalharem no mesmo documento lado a lado. macOS; no Windows
precisa do Illustrator x64.

- **Chat** — escreva para o agente de dentro do Illustrator. Com algo selecionado, «deixe isto vermelho» se refere à
  seleção: o agente recebe os IDs dos objetos com a mensagem e muda exatamente esses. Ele responde no painel.
- **Imagens anexadas** — clique no botão de imagem ou cole uma captura de tela no campo de mensagem. Você pode ver a imagem antes de enviá-la e revê-la no histórico.
- **Codex** — instale o Codex CLI e selecione Codex na aba Status do painel para iniciar a ponte local. Cada mensagem do painel inicia uma tarefa do Codex com a seleção atual e a imagem anexada. [Configuração](docs/panel-plan.md#codex-bridge).
- **Conversas / idioma** — use `+` para iniciar outra conversa ou **Histórico** para retomar uma anterior. O painel fala os nove idiomas deste README: por padrão o do Illustrator; troque em **Status**.
- **Eventos** — o agente vê o que você seleciona, qual documento está na frente e quando você salva, e pode esperar por você.
- **Despertar** — com os [channels](https://code.claude.com/docs/en/channels) do Claude Code, uma mensagem no painel
  acorda uma sessão ociosa.

Instalação e configuração: [README](README.md#chandelier-panel-experimental) (em inglês).

<a id="how-it-works"></a>
## Como funciona

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/assets/readme/how-it-works-dark.svg">
  <img alt="How a call travels: AI agent ⇄ MCP ⇄ Chandelier server (Node.js) ⇄ bridge (macOS JXA, Windows COM or the panel's socket) ⇄ Adobe Illustrator with the AIA runtime; previews, differences and preflight results go back to the agent" src="docs/assets/readme/how-it-works-light.svg" width="100%">
</picture>

Cada chamada vira um Apple event (macOS) ou uma chamada COM (Windows) que executa um comando do runtime; o runtime se
recarrega sozinho quando o Illustrator reinicia. No modo painel os mesmos comandos passam pelo painel (~1,6 ms por
chamada), e o painel envia ao servidor o que você seleciona e escreve. Arquitetura e decisões: [plan](docs/plan.md).

<a id="status"></a>
## Status

Versão atual: **0.8.8** (2026-12-11) no macOS e no Windows — npm, MCP Registry, plugin do Claude Code e pacote do
Claude Desktop. Novidades da 0.8.0: vetorização `scene` mais limpa — faixas de halo JPEG e tintas escuras soltas se
fundem às vizinhas, linhas finas e caules ficam inteiros e pontos pequenos (furos, brilhos) mantêm o tamanho. Benchmark
do PerfectVector: âncoras 8 324 → 7 399, correspondência 98,04 → 98,81 %. E ainda: requisitos e preparação de 28 produtos gráficos
(receita `print-product`). A 0.8.1 traz seis produtos novos (tags de porta, displays de mesa, capas para lombada quadrada; 34 no total) e corrige o que um teste de campo encontrou: a exportação PDF inclui todas as pranchetas e o `preflight` avisa sobre fontes variáveis. A 0.8.2 corrige a comparação com a referência e amplia o guia de recriação. Na 0.8.3, um calendário com uma cor por mês mantém essas cores (receita `calendar-month`). A 0.8.4 traz trapping: automático com o Trap do Illustrator numa camada "Traps", preto em sobreimpressão e novas verificações do `preflight` (preto vazando a cor, bordas sem trapping). A 0.8.5 traz mais verificações de impressão (carga de tinta, chapas especiais, texto vazado pequeno, área de segurança, retículas, cores especiais duplicadas, perfis de imagem, códigos de barras), uma receita de códigos EAN/QR, marcas de impressão, imposição para grampo a cavalo e uma visualização das separações. 0.8.6 traz correções: `scene` não perde mais uma região que não pode virar contorno, e a lista de ferramentas ficou menor. A 0.8.7 traz um painel renovado (tema claro/escuro, entrada CJK, conversas, imagens anexas, chinês) e a ponte `codex-bridge` para o Codex. A 0.8.8 traz o painel em nove idiomas, incluindo português.

Todas as versões: [CHANGELOG](CHANGELOG.md); próximos passos: [roadmap](docs/roadmap.md); toda a documentação (em
inglês): [docs](docs/README.md).

<a id="support"></a>
## Colaboradores

Obrigado a [ChiayenGu](https://github.com/ChiayenGu) pelo novo visual do painel, conversas, anexos de imagem, entrada CJK, tema claro/escuro, chinês
simplificado e a ponte para o Codex ([#1](https://github.com/acidka/chandelier/pull/1)).

## Apoio

O Chandelier é gratuito e de código aberto, feito no tempo livre. Se ele economiza seu tempo no Illustrator, você pode
me pagar um café no Ko-fi:

<a href="https://ko-fi.com/acidka"><img alt="Support me on Ko-fi" src="https://storage.ko-fi.com/cdn/kofi3.png?v=6" height="40"></a>

<a id="licence"></a>
## Licença

Código: [MIT](LICENSE). O logotipo e as imagens de capa não são cobertos pela licença MIT: veja
[brand](docs/brand.md#licence). Adobe e Illustrator são marcas da Adobe Inc.; este projeto não é afiliado nem endossado
pela Adobe.
