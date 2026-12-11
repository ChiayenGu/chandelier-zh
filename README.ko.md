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
  <a href="README.md">English</a> · <a href="README.uk.md">Українська</a> · <a href="README.zh-CN.md">简体中文</a> · <a href="README.ja.md">日本語</a> · <b>한국어</b> · <a href="README.es.md">Español</a> · <a href="README.pt-BR.md">Português</a> · <a href="README.de.md">Deutsch</a> · <a href="README.fr.md">Français</a>
</p>

<p align="center">
  <a href="#quick-start"><b>빠른 시작</b></a> ·
  <a href="#features"><b>기능</b></a> ·
  <a href="#what-you-can-ask"><b>요청 예시</b></a> ·
  <a href="#tools"><b>도구</b></a> ·
  <a href="#how-it-works"><b>작동 방식</b></a> ·
  <a href="#status"><b>상태</b></a>
</p>

> 영어 [README](README.md)의 번역입니다. 내용이 다르면 영어판이 기준입니다. 프로젝트 문서는 영어로 되어 있습니다.

**Chandelier**는 AI 에이전트(Claude Code, Claude Desktop, Cursor 및 기타 MCP 클라이언트)가 **Adobe Illustrator**에서
작업하게 해 주는 [MCP](https://modelcontextprotocol.io) 서버입니다. 인쇄용 문서를 만들고, 편집하고, 결과를 보고,
내보냅니다. Illustrator와 **하나의 지속 연결**을 유지하므로 호출 한 번에 **약 330 ms가 아니라 약 5 ms**가 걸리고, 한
페이지 전체를 **한 번의 호출**로 만들 수 있습니다. `scene`은 이미지를 한 번의 호출로 편집 가능한 벡터 도형(잉크, 영역,
매끄러운 공유 경계, 잎과 줄기는 깔끔한 도형으로)으로 바꿉니다. 0.8의 새 기능: JPEG 일러스트를 더 깔끔하게 트레이스하며,
PerfectVector 자체 벤치마크에서 그에 근접합니다(픽셀 일치 98.81 % 대 99.13 %, 기준점은 더 적게). 선택한 대상에 대해
에이전트와 대화하는 실험적 [Illustrator 내 패널](#chandelier-panel-experimental)도 있습니다.

> *Chandelier*는 우크라이나어로 *люстра*(샹들리에)이고, 우크라이나 디자이너들은 Illustrator를 「люстра」라고
> 부릅니다. Illustrator 위에 매달려 AI 에이전트를 위해 불을 밝히는 프로젝트입니다.

<p align="center">
  <img alt="데모: Claude가 Chandelier로 Illustrator에서 12페이지 2027년 벽걸이 달력을 만들고, 검토해 제목 색을 고친 뒤 PDF/X-4로 내보냄" src="docs/assets/readme/demo-calendar.gif" width="100%">
</p>

<a id="why"></a>
## 왜 Chandelier인가

예전에는 에이전트로 Illustrator를 다루려면 둘 중 하나를 골라야 했습니다. ExtendScript 파일을 쓰거나(빠르지만 결과가
보이지 않고 번거로움), MCP 서버 도구를 하나씩 호출하거나(편하지만 수백 번의 느린 호출). Chandelier는 둘 다입니다.
타입이 있는 도구, 배치, 완전한 스크립트 실행을 하나의 빠른 연결로 제공하고, 실제 인쇄 작업에 필요한 기능도 갖췄습니다.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/assets/readme/speed-dark.svg">
  <img alt="Bar charts: overhead per call 150 ms (ExtendScript files), 330 ms (ie3 MCP), 5 ms (Chandelier); design from an image 2.5, 5.0 and 1.2 min; 12-page calendar 2.7, 21.4 and 2.0 min" src="docs/assets/readme/speed-light.svg" width="100%">
</picture>

새 Claude 에이전트로 같은 작업을 측정했습니다(2026-11-22, Illustrator 29.1, Apple M1):

| 작업 | ExtendScript 파일 | [ie3 MCP](https://github.com/ie3jp/illustrator-mcp-server) | **Chandelier** |
|-----|-------------------:|-----------------------:|---------------:|
| **이미지로 디자인 재현** — 시간 | 2.5분 | 5.0분 | **1.2분** |
| 도구 호출 · 입력 토큰 | 16 · 0.81 M | 103 · 3.21 M | **11 · 0.42 M** |
| **스크린샷으로 12페이지 달력** — 시간 | 2.7분 | 21.4분 | **2.0분** |
| 도구 호출 · 입력 토큰 | 17 · 0.94 M | 365 · 13.3 M | **17 · 0.78 M** |
| **호출당 오버헤드** | 약 150 ms | 약 330 ms | **약 5 ms** |

모든 Chandelier 파일이 품질 체크리스트에서 10점 만점에 9–10점을 받았고, 전역 견본, 단락 스타일, 실제 재단 여백을
갖췄습니다. 방법, 모든 실행, 주의 사항: [벤치마크](docs/research/benchmarks.md).

<a id="quick-start"></a>
## 빠른 시작

**필요한 것:** macOS 또는 Windows 11, 실행 중인 Adobe Illustrator 2025 이상(macOS의 29.1, Windows 11 ARM64의
2027 / 31.0에서 테스트), Claude Code와 `npx`를 쓸 경우 Node.js 22.15 이상.

**Claude Code — 플러그인(권장):** MCP 서버, Illustrator 스킬, `/ai-preview`와 `/ai-preflight` 명령.

```
/plugin install chandelier --marketplace acidka/chandelier
```

Claude Code 2.1.275 이전 버전: `/plugin marketplace add acidka/chandelier` 후 `/plugin install chandelier@chandelier`.

**Claude Desktop:** [릴리스](https://github.com/acidka/chandelier/releases)에서 `chandelier-<version>.mcpb`를 내려받아
여세요(또는 **Settings → Extensions → Install extension**). 의존성을 모두 포함하며 Claude Desktop 내장 Node에서 실행됩니다.

**모든 MCP 클라이언트 — 서버만:**

```sh
claude mcp add chandelier -- npx -y chandelier-mcp            # Claude Code, macOS
claude mcp add chandelier -- cmd /c npx -y chandelier-mcp     # Claude Code, Windows
```

```json
{ "mcpServers": { "chandelier": { "command": "npx", "args": ["-y", "chandelier-mcp"] } } }
```

Windows에서는 `"command": "cmd", "args": ["/c", "npx", "-y", "chandelier-mcp"]`를 쓰세요. Windows에는 `npx.cmd`만
있습니다. 플러그인과 Claude Desktop 번들은 알아서 처리합니다.

**Codex, Cursor 및 기타 에이전트:** 서버만으로도 Illustrator 스킬이 함께 제공되어, 에이전트가 `status {guide: "main"}`
또는 리소스 `chandelier://skill/<name>`로 읽습니다. Codex 예시: `codex mcp add chandelier -- npx -y chandelier-mcp`.
에이전트가 스킬을 스스로 불러오게 하려면 `npx chandelier-mcp install-skill`로 스킬 폴더에 복사하세요(Codex는 자동,
다른 에이전트는 `--dir <폴더>`).

공식 [MCP Registry](https://registry.modelcontextprotocol.io/v0.1/servers?search=io.github.acidka/chandelier)에도
`io.github.acidka/chandelier`로 등록되어 있습니다.

이제 에이전트에게 요청하세요([요청 예시](#what-you-can-ask) 참고). macOS 권한, Node 버전, 더 작은 도구 목록, 디버그 로그,
소스에서 빌드: [Setup notes](README.md#quick-start)(영어).

<a id="features"></a>
## 기능

- **빠름.** 상주하는 브리지 프로세스와 Illustrator에 한 번만 불러오는 보조 런타임. 호출마다 명령과 인수만 보냅니다.
  `batch`는 한 번의 왕복으로 최대 1 000단계를 실행합니다.
- **짧은 제작 루프.** 문서 생성, 견본과 스타일 배치 하나, 내용 배치 하나, 확인 한 번(`preview {reference, preflight: true}`),
  마무리 한 번(`documents save {export: [...]}`) — 페이지당 Illustrator 호출 약 8번.
- **도구로 부족할 때도 모든 기능.** `run_script`는 보조 라이브러리(`AIA.text`, `AIA.swatch`, `AIA.at(artboard, …)` …)와
  함께 ExtendScript를 실행하고, 인수를 받는 재실행 가능한 `.jsx` 빌더와 준비된 레시피(달력 월, 라벨 시트, 명함, 스타일
  가이드, 컬러 칩, 스캔되는 EAN-13 / QR 코드)도 있습니다.
- **자기 작업을 확인함.** `preview`는 대지, 객체, 영역의 이미지를 돌려줍니다. 참조 이미지를 주면 내용이 얼마나
  이동·확대되었는지 알려 주고, 차이(이동량, 누락, 추가, 변경)를 해당 객체와 함께 나열합니다. 이미지와 PDF 파일도 직접
  살펴보므로(크기, 좌표 격자가 있는 확대, 색상 샘플) 에이전트가 Python 이미지 라이브러리를 설치할 필요가 없습니다.
- **이미지를 벡터로.** `scene`은 이미지(또는 일부)를 읽어 잉크와 영역을 찾고, 공유 경계를 한 번만 맞춘 뒤, 전역 견본을
  쓰는 편집 가능한 도형을 실행 취소 한 단계로 만듭니다. 편집(병합, 색 변경, 삭제, 텍스트, 그레이디언트)과 결과를
  이미지와 비교하는 `refine`도 있습니다.
  [PerfectVector 공개 트레이스 벤치마크](docs/research/benchmarks.md#2k-scene-on-perfectvectors-tracer-benchmark--2026-11-28)
  (이미지 8장, 2026-12-02)에서 0.8은 기준점 7 399개, 픽셀 일치 98.81 %(0.6은 19 118, 96.82 %; PerfectVector는 7 751,
  99.13 %). 유기적인 일러스트용이며, 레이아웃과 글자는 여전히 측정해서 만듭니다.
- **인쇄 준비 완료.** 실제 재단 여백이 있는 CMYK 문서, 전역 프로세스·별색 견본, 단락·문자 스타일, 정확한 재단 상자·
  재단 여백 상자와 출력 의도(FOGRA39, GRACoL…)가 있는 PDF/X-4 내보내기, 자동 트래핑(Illustrator 트랩)과 먹 중복 인쇄, 색상 변환. `preflight`는 중요한
  것(CMYK 속 RGB, 누락 글꼴, 넘친 텍스트, 헤어라인, 저해상도 이미지, 흰색 중복 인쇄, 녹아웃되는 먹, 트랩 없는 경계, 총 잉크량, 칼선과 후가공 판, 작은 반전 글자, 안전 영역과 접지선, 인쇄되지 않는 망점…)을 확인하고 브랜드 규칙도
  검사합니다.
- **인쇄물을 제대로 설정.** 34가지 제품의 사양 — 명함, 엽서, 전단, 레터헤드, 소책자, 3단·2단 접지, 포스터,
  롤업 배너, 현수막, 달력, 스티커, 스티커 시트, 롤 라벨, 도어 행거, 테이블 텐트, 무선 제본 표지: 재단 크기, 재단 여백, 안전 영역, ppi, 접는 선, 페이지 수 —
  그리고 한 번의 호출로 설정: 이름이 붙은 대지, 인쇄되지 않는 안내선(안전 영역, 접는 선, 책등, 와이어 제본 영역,
  아일렛, 숨겨지는 하단)과 `CutContour` 칼선, 원하면 아트 윤곽을 따라.
- **대량 제작.** `data_merge`는 CSV나 JSON으로 템플릿을 채웁니다(모든 텍스트의 `{{name}}`, 사진·색 교체, 선택 요소):
  행마다 대지 하나, 여러 장 배치 시트, 또는 행마다 PDF/PNG. `batch {files}`는 폴더 전체에 같은 단계를 실행합니다.
  `swatches {recolor}`는 모든 색을 브랜드 팔레트(`.ase` 포함)에 맞춥니다.
- **효과 등.** 편집 가능한 라이브 효과(그림자, 광선, 둥근 모서리, 흐림…), 심볼, 이미지 추적.
- **안전한 설계.** 요청 없이 Illustrator를 실행하지 않고, 직접 만들지 않았거나 변경을 요청받지 않은 문서는 건드리지
  않으며, 실패한 호출이 만든 것은 치우고, Illustrator의 일시적 오류는 다시 시도하고, 충돌과 시간 초과를 쉬운 말로
  설명합니다.
- **당신 곁에서** *(실험적, 0.5)*. [Chandelier 패널](#chandelier-panel-experimental)은 Illustrator 안의 채팅입니다.
  무언가를 선택하고 "이걸 빨간색으로"라고 쓰면 에이전트가 바로 그것만 바꿉니다.
- **에이전트 친화적.** 간결한 응답, 서버 지침으로 한 번만 보내는 규칙, 다음에 할 일을 알려 주는 오류, 그리고 준비된
  프롬프트 두 개: `recreate_design`과 `print_export`.

<a id="what-you-can-ask"></a>
## 요청 예시

> `poster.png`의 포스터를 재단 여백 3 mm의 편집 가능한 CMYK A3 문서로, 전역 견본과 단락 스타일을 써서 재현하고
> PDF/X-4로 내보내 줘.

> 16페이지 A5 소책자와 로고가 들어간 원형 도무송 스티커를 인쇄소에 바로 보낼 수 있게 설정해 줘.

> 2027년 벽걸이 달력을 만들어 줘: A4 가로 12페이지, 월요일 시작, ISO 주 번호, 주말은 빨간색.

> 열린 문서를 프리플라이트하고, 오류를 모두 고친 뒤 무엇을 바꿨는지 알려 줘.

> 브랜드 색을 모두 `cmyk(100, 60, 0, 10)`으로 바꾸고 모든 대지의 PNG 미리보기를 내보내 줘.

> `attendees.csv`의 각 행마다 수료증을 만들고 사람마다 이름을 붙인 PDF로 내보내 줘.

> `~/jobs/spring`의 모든 `.ai`를 열어 색을 `brand.ase` 견본에 맞추고 사본을 `~/jobs/out`에 저장해 줘.

<a id="tools"></a>
## 도구

도구 36개(패널 사용 시 `events`를 더해 37개). 문서를 바꾸는 도구는 모두 `batch`의 한 단계로도 쓸 수 있습니다.

| 그룹 | 도구 |
|-------|-------|
| 세션과 문서 | `status` · `configure` · `documents` · `document_info` · `history` |
| 살펴보기 | `find_items` · `get_items` · `get_tree` · `selection` · `fonts` |
| 만들기 | `create_text` · `create_shape` · `create_path` · `place` · `scene`(이미지 → 벡터 도형) |
| 편집 | `edit_text` · `modify_items` · `transform_items` · `duplicate_items` · `arrange_items` · `align_items` · `path_ops` · `delete_items` |
| 구조, 색, 효과 | `layers` · `artboards` · `swatches` · `styles` · `effects` |
| 빌드 | `batch`(여러 파일에도) · `run_script` · `data_merge` · `menu_command` · `symbols` |
| 보기, 확인, 출력 | `preview` · `preflight` · `export` |
| 패널 모드 전용 | `events` — [패널](#chandelier-panel-experimental)에서 선택하고 쓴 내용, 답은 패널에 |

모든 도구의 좌표: `[x, y, w, h]`, 대지 왼쪽 위 기준, y는 아래로, 세션 단위(pt, mm, in, px). 전체 목록:
[plan § 6](docs/plan.md#6-tool-catalogue), 에이전트용 사용법: [agent guide](docs/agent-guide.md).

<a id="chandelier-panel-experimental"></a>
## Chandelier 패널(실험적)

Illustrator 안의 패널로, 당신과 에이전트가 같은 문서를 나란히 작업합니다. macOS 지원, Windows에서는 x64 Illustrator가
필요합니다.

- **채팅** — Illustrator에서 에이전트에게 씁니다. 무언가 선택되어 있으면 "이걸 빨간색으로"는 선택을 뜻하고, 에이전트는
  메시지와 함께 객체 ID를 받아 그것만 바꿉니다. 답은 패널에 나옵니다.
- **이미지 첨부** — 이미지 버튼을 누르거나 입력창에 스크린샷을 붙여 넣으세요. 전송 전에 미리 볼 수 있으며, 보낸 이미지는 대화 기록에 남습니다.
- **Codex** — Codex CLI를 설치하고 `chandelier-mcp codex-bridge`를 실행하세요. 패널에서 보낸 메시지와 함께 현재 선택 항목 및 첨부 이미지가 Codex에 전달됩니다. [설정](docs/panel-plan.md#codex-bridge).
- **대화 / 언어** — `+`를 눌러 새 대화를 시작하거나 **대화**에서 이전 대화를 이어갈 수 있습니다. 패널은 이 README와 같은 9개 언어를 지원하며, 기본값은 Illustrator의 언어입니다(**상태**에서 변경).
- **이벤트** — 에이전트는 무엇을 선택했는지, 어떤 문서가 앞에 있는지, 언제 저장했는지 보고, 당신을 기다릴 수도 있습니다.
- **깨우기** — Claude Code [channels](https://code.claude.com/docs/en/channels)를 쓰면 패널의 메시지가 대기 중인 세션을
  깨웁니다.

설치와 설정: [README](README.md#chandelier-panel-experimental)(영어).

<a id="how-it-works"></a>
## 작동 방식

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/assets/readme/how-it-works-dark.svg">
  <img alt="How a call travels: AI agent ⇄ MCP ⇄ Chandelier server (Node.js) ⇄ bridge (macOS JXA, Windows COM or the panel's socket) ⇄ Adobe Illustrator with the AIA runtime; previews, differences and preflight results go back to the agent" src="docs/assets/readme/how-it-works-light.svg" width="100%">
</picture>

도구 호출 하나는 Apple event(macOS) 또는 COM 호출(Windows) 하나가 되어 런타임 명령 하나를 실행합니다. Illustrator가
다시 시작되면 런타임은 스스로 다시 불러옵니다. 패널 모드에서는 같은 명령이 패널을 거치며(호출당 약 1.6 ms), 패널은
당신의 선택과 입력을 서버로 보냅니다. 아키텍처와 결정: [plan](docs/plan.md).

<a id="status"></a>
## 상태

현재 릴리스: **0.8.8**(2026-12-11), macOS와 Windows — npm, MCP Registry, Claude Code 플러그인, Claude Desktop 번들.
0.8.0의 새 기능: 더 깔끔한 `scene` 트레이스 — JPEG 번짐 띠와 흩어진 어두운 색은 이웃 영역에 녹아들고, 가는 선과
줄기는 끊기지 않으며, 작은 점(구멍, 하이라이트)은 원래 크기로 남습니다. PerfectVector 벤치마크: 기준점 8 324 → 7 399,
일치 98.04 → 98.81 %. 그리고 28가지 인쇄물의 사양과 설정(`print-product` 레시피). 0.8.1은 인쇄물 6가지(도어 행거, 테이블 텐트, 무선 제본 표지; 모두 34가지)를 더하고 현장 테스트에서 찾은 문제를 고쳤습니다: PDF 내보내기에 모든 대지가 들어가고, `preflight`가 가변 글꼴을 경고합니다. 0.8.2는 참조 이미지 비교를 고치고 재현 가이드를 보완했습니다. 0.8.3부터 달마다 색이 다른 달력이 그 색을 유지합니다(`calendar-month` 레시피). 0.8.4는 트래핑을 더합니다: Illustrator 트랩으로 만든 자동 트랩("Traps" 레이어), 먹 중복 인쇄, `preflight`의 새 검사(녹아웃되는 먹, 트랩 없는 경계). 0.8.5는 인쇄 검사를 더합니다(총 잉크량, 특수 판, 작은 반전 글자, 안전 영역, 망점, 중복된 별색, 이미지 프로파일, 바코드). EAN/QR 코드 레시피, 인쇄 마크, 중철 하리꼬미, 색분해 미리보기도. 0.8.6은 수정 릴리스: `scene`에서 선으로 바꿀 수 없는 영역이 더 이상 사라지지 않고, 도구 목록이 작아졌습니다. 0.8.7은 패널을 새로 단장하고(라이트/다크, CJK 입력, 대화, 이미지 첨부, 중국어) Codex 브리지 `codex-bridge`를 더했습니다. 0.8.8에서 패널이 한국어를 포함한 9개 언어를 지원합니다.

모든 릴리스: [CHANGELOG](CHANGELOG.md), 앞으로의 계획: [roadmap](docs/roadmap.md), 전체 문서(영어): [docs](docs/README.md).

<a id="support"></a>
## 기여자

패널 새 디자인, 대화 세션, 이미지 첨부, CJK 입력, 라이트/다크 스킨, 중국어 간체, Codex 브리지([#1](https://github.com/acidka/chandelier/pull/1))를 만들어 준
[ChiayenGu](https://github.com/ChiayenGu)에게 감사드립니다.

## 후원

Chandelier는 무료 오픈 소스이며 여가 시간에 만듭니다. Illustrator 작업 시간을 아껴 줬다면 Ko-fi에서 커피 한 잔
사 주세요:

<a href="https://ko-fi.com/acidka"><img alt="Support me on Ko-fi" src="https://storage.ko-fi.com/cdn/kofi3.png?v=6" height="40"></a>

<a id="licence"></a>
## 라이선스

코드: [MIT](LICENSE). 로고와 히어로 이미지는 MIT 라이선스 대상이 아닙니다: [brand](docs/brand.md#licence) 참고.
Adobe와 Illustrator는 Adobe Inc.의 상표이며, 이 프로젝트는 Adobe와 제휴하거나 승인받지 않았습니다.
