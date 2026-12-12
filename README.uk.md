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
  <a href="README.md">English</a> · <b>Українська</b> · <a href="README.zh-CN.md">简体中文</a> · <a href="README.ja.md">日本語</a> · <a href="README.ko.md">한국어</a> · <a href="README.es.md">Español</a> · <a href="README.pt-BR.md">Português</a> · <a href="README.de.md">Deutsch</a> · <a href="README.fr.md">Français</a>
</p>

<p align="center">
  <a href="#quick-start"><b>Швидкий старт</b></a> ·
  <a href="#features"><b>Можливості</b></a> ·
  <a href="#what-you-can-ask"><b>Що можна попросити</b></a> ·
  <a href="#tools"><b>Інструменти</b></a> ·
  <a href="#how-it-works"><b>Як це працює</b></a> ·
  <a href="#status"><b>Статус</b></a>
</p>

> Переклад англійського [README](README.md); якщо щось розходиться, правильна англійська версія. Документація
> проєкту — англійською.

**Chandelier** — це [MCP](https://modelcontextprotocol.io)-сервер, через який ШІ-агенти (Claude Code, Claude Desktop,
Cursor та інші MCP-клієнти) працюють в **Adobe Illustrator**: створюють готові до друку документи, редагують їх,
дивляться на результат і експортують. Він тримає **одне постійне з'єднання** з Illustrator, тож виклик коштує
**~5 мс замість ~330 мс**, а цілу сторінку можна зібрати **одним викликом**. `scene` перетворює зображення на
редаговані векторні форми (фарби, області, гладкі спільні краї; листя й стебла — чистими фігурами) за один виклик;
нове у 0.8: чистіше векторизування JPEG-ілюстрацій, близько до PerfectVector на його власному бенчмарку (98,81 % проти
99,13 % збігу пікселів, з меншою кількістю опорних точок). Також є експериментальна
[панель усередині Illustrator](#chandelier-panel-experimental), де ви пишете агенту про виділене.

> *Chandelier* українською — *люстра*, а «люстра» — так українські дизайнери називають Illustrator. Проєкт, що висить
> над Illustrator і вмикає в ньому світло для ШІ-агентів.

<p align="center">
  <img alt="Демо: Claude будує 12-сторінковий настінний календар на 2027 рік в Illustrator через Chandelier, перевіряє його, виправляє кольори заголовків і експортує PDF/X-4" src="docs/assets/readme/demo-calendar.gif" width="100%">
</p>

<a id="why"></a>
## Навіщо

Керувати Illustrator з агента раніше означало вибір: писати файли ExtendScript (швидко, але наосліп і копітко) або
викликати MCP-сервер інструмент за інструментом (зручно, але сотні повільних викликів). Chandelier — і те, і те:
типізовані інструменти, пакети й повноцінні скрипти через одне швидке з'єднання, плюс друкарські функції, яких
потребують реальні замовлення.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/assets/readme/speed-dark.svg">
  <img alt="Bar charts: overhead per call 150 ms (ExtendScript files), 330 ms (ie3 MCP), 5 ms (Chandelier); design from an image 2.5, 5.0 and 1.2 min; 12-page calendar 2.7, 21.4 and 2.0 min" src="docs/assets/readme/speed-light.svg" width="100%">
</picture>

Виміряно новими агентами Claude на однакових завданнях (2026-11-22, Illustrator 29.1, Apple M1):

| Завдання | Файли ExtendScript | [ie3 MCP](https://github.com/ie3jp/illustrator-mcp-server) | **Chandelier** |
|-----|-------------------:|-----------------------:|---------------:|
| **Відтворити дизайн із зображення** — час | 2,5 хв | 5,0 хв | **1,2 хв** |
| виклики · вхідні токени | 16 · 0,81 M | 103 · 3,21 M | **11 · 0,42 M** |
| **Календар на 12 сторінок зі скриншота** — час | 2,7 хв | 21,4 хв | **2,0 хв** |
| виклики · вхідні токени | 17 · 0,94 M | 365 · 13,3 M | **17 · 0,78 M** |
| **Накладні витрати на виклик** | ~150 мс | ~330 мс | **~5 мс** |

Усі файли Chandelier отримали 9–10 з 10 за чек-листами якості: глобальні зразки, стилі абзаців і справжній виліт.
Методи, усі прогони й застереження: [бенчмарки](docs/research/benchmarks.md).

<a id="quick-start"></a>
## Швидкий старт

**Потрібно:** macOS або Windows 11, запущений Adobe Illustrator 2025 чи новіший (перевірено на 29.1 у macOS і
2027 / 31.0 у Windows 11 ARM64), а для Claude Code та `npx` — Node.js 22.15 чи новіший.

**Claude Code — плагін (рекомендовано):** MCP-сервер, навичка для Illustrator і команди `/ai-preview` та `/ai-preflight`.

```
/plugin install chandelier --marketplace acidka/chandelier
```

У Claude Code, старішому за 2.1.275: `/plugin marketplace add acidka/chandelier`, потім `/plugin install chandelier@chandelier`.

**Claude Desktop:** завантажте `chandelier-<version>.mcpb` з [релізів](https://github.com/acidka/chandelier/releases)
і відкрийте його (або **Settings → Extensions → Install extension**). Він має всі залежності й працює на вбудованому
Node у Claude Desktop.

**Будь-який MCP-клієнт — лише сервер:**

```sh
claude mcp add chandelier -- npx -y chandelier-mcp            # Claude Code, macOS
claude mcp add chandelier -- cmd /c npx -y chandelier-mcp     # Claude Code, Windows
```

```json
{ "mcpServers": { "chandelier": { "command": "npx", "args": ["-y", "chandelier-mcp"] } } }
```

У Windows використовуйте `"command": "cmd", "args": ["/c", "npx", "-y", "chandelier-mcp"]`: у Windows є лише
`npx.cmd`. Плагін і пакет для Claude Desktop враховують це самі.

**Codex, Cursor та інші агенти:** сам сервер теж приносить навичку для Illustrator — агент читає її через
`status {guide: "main"}` або як ресурси `chandelier://skill/<name>`. Приклад для Codex:
`codex mcp add chandelier -- npx -y chandelier-mcp`. Щоб агент сам підхопив навичку, скопіюйте її в його теку навичок:
`npx chandelier-mcp install-skill` (Codex знаходиться автоматично; для інших — `--dir <тека навичок>`).

Chandelier є в офіційному [MCP Registry](https://registry.modelcontextprotocol.io/v0.1/servers?search=io.github.acidka/chandelier)
як `io.github.acidka/chandelier`.

Далі попросіть агента щось зробити (див. [що можна попросити](#what-you-can-ask)). Дозволи macOS, версія Node,
менший список інструментів, журнал налагодження, збірка з вихідного коду: [Setup notes](README.md#quick-start)
(англійською).

<a id="features"></a>
## Можливості

- **Швидко.** Один довгоживучий процес-міст і допоміжне середовище, завантажене в Illustrator один раз; кожен виклик
  надсилає лише команду та її аргументи. `batch` виконує до 1 000 кроків за один обмін.
- **Короткий цикл збирання.** Створити документ, один пакет для зразків і стилів, один для вмісту, одна перевірка
  (`preview {reference, preflight: true}`), одне завершення (`documents save {export: [...]}`) — близько восьми
  викликів Illustrator на сторінку.
- **Уся потужність, коли інструментів замало.** `run_script` виконує ExtendScript із бібліотекою помічників
  (`AIA.text`, `AIA.swatch`, `AIA.at(artboard, …)` …), повторювані `.jsx`-збирачі з аргументами й готові рецепти
  (місяць календаря, аркуш етикеток, візитка, стайлгайд, колірні плашки, EAN-13 / QR-коди, що скануються).
- **Дивиться на свою роботу.** `preview` повертає зображення монтажної області, об'єктів чи ділянки. З еталонним
  зображенням повідомляє, наскільки зсунуто чи масштабовано вміст, і перелічує кожну відмінність — зсунуте (на скільки),
  відсутнє, зайве чи змінене — з відповідними об'єктами. Сам дивиться на зображення й PDF (розмір, збільшення з сіткою
  координат, зразки кольору), тож агентам не треба ставити бібліотеки Python для зображень.
- **Зображення у вектор.** `scene` читає зображення (або його частину), знаходить фарби й області, один раз підганяє
  кожен спільний край і будує редаговані форми з глобальними зразками за один крок скасування; правки (злиття,
  перефарбування, видалення, текст, градієнти) і прохід `refine`, що порівнює результат із зображенням. На
  [публічному бенчмарку PerfectVector](docs/research/benchmarks.md#2k-scene-on-perfectvectors-tracer-benchmark--2026-11-28)
  (8 зображень, 2026-12-02): 7 399 опорних точок і 98,81 % збігу пікселів у 0.8, з 19 118 і 96,82 % у 0.6
  (PerfectVector: 7 751, 99,13 %). Для органічних ілюстрацій; макети й текст і далі будуються за вимірами.
- **Готово до друку.** CMYK-документи зі справжнім вильотом, глобальні тріадні й плашкові зразки, стилі абзаців і
  символів, експорт PDF/X-4 з точними обрізним і вильотним полями та output intent (FOGRA39, GRACoL…), автоматичний
  треппінг (Trap з Illustrator) і чорний з overprint, конвертація кольорів. `preflight` перевіряє те, що важливо (RGB у CMYK, відсутні шрифти, текст, що не вміщається,
  надтонкі лінії, зображення з низькою роздільністю, overprint білого, чорний, що вибиває колір, межі без треппінгу, сумарна кількість фарби, висічка й форми оздоблення, дрібний виворіт, безпечна зона й фальци, растр, що не друкується…), і вміє перевіряти правила бренду.
- **Друкована продукція, налаштована правильно.** Вимоги для 34 виробів — візитки, листівки, флаєри, бланки,
  буклети, євробуклети й двосгини, постери, roll-up, банери, календарі, наліпки, аркуші наліпок, рулонні етикетки, дверні хенгери, настільні тенти, обкладинки для клейового скріплення:
  формат, виліт, безпечна зона, ppi, згини, кількість сторінок — і один виклик, що все налаштовує: названі монтажні
  області, недрукувані напрямні (безпечна зона, згини, корінець, зона wire-o, люверси, прихована основа) і лінія
  висічки `CutContour`, за бажання — контур навколо зображення.
- **Тиражні задачі.** `data_merge` заповнює шаблон із CSV чи JSON (`{{name}}` у будь-якому тексті, заміна фото,
  кольорів, необов'язкові частини): монтажна область на рядок, аркуші n-up або PDF/PNG на рядок. `batch {files}`
  виконує ті самі кроки для цілої теки. `swatches {recolor}` приводить кожен колір до палітри бренду, зокрема з `.ase`.
- **Ефекти та інше.** Живі редаговані ефекти (тінь, світіння, заокруглення кутів, розтушовування, розмиття…),
  символи, трасування зображень.
- **Безпечно.** Ніколи не запускає Illustrator без прохання, не чіпає документи, які не створював і які не просили
  змінити, прибирає те, що створив невдалий виклик, повторює тимчасові помилки Illustrator і простими словами пояснює
  збої й тайм-аути.
- **Поруч із вами** *(експериментально, 0.5)*. [Панель Chandelier](#chandelier-panel-experimental) — це чат усередині
  Illustrator: виділіть щось, напишіть «зроби це червоним», і агент змінить саме це.
- **Зручно для агентів.** Компактні відповіді, домовленості, надіслані один раз в інструкціях сервера, помилки, що
  кажуть, що робити далі, і два готові промпти: `recreate_design` і `print_export`.

<a id="what-you-can-ask"></a>
## Що можна попросити

> Відтвори постер із `poster.png` як редагований CMYK-документ A3 з вильотом 3 мм, із глобальними зразками й стилями
> абзаців, і експортуй PDF/X-4.

> Підготуй буклет A5 на 16 сторінок і круглу висічну наліпку з нашим логотипом, готові для друкарні.

> Зроби настінний календар на 2027 рік: 12 альбомних сторінок A4, тиждень з понеділка, номери тижнів ISO, вихідні червоним.

> Перевір відкритий документ перед друком, виправ усі помилки й скажи, що змінив.

> Заміни фірмовий колір усюди на `cmyk(100, 60, 0, 10)` і експортуй PNG-прев'ю кожної монтажної області.

> Зроби сертифікат для кожного рядка `attendees.csv` і експортуй по PDF на людину з її ім'ям у назві.

> Відкрий кожен `.ai` у `~/jobs/spring`, приведи всі кольори до зразків із `brand.ase` і збережи копії в `~/jobs/out`.

<a id="tools"></a>
## Інструменти

36 інструментів (37 з панеллю: `events`); кожен інструмент, що змінює документ, може бути кроком у `batch`.

| Група | Інструменти |
|-------|-------|
| Сесія й документи | `status` · `configure` · `documents` · `document_info` · `history` |
| Огляд | `find_items` · `get_items` · `get_tree` · `selection` · `fonts` |
| Створення | `create_text` · `create_shape` · `create_path` · `place` · `scene` (зображення → векторні форми) |
| Редагування | `edit_text` · `modify_items` · `transform_items` · `duplicate_items` · `arrange_items` · `align_items` · `path_ops` · `delete_items` |
| Структура, колір, ефекти | `layers` · `artboards` · `swatches` · `styles` · `effects` |
| Збирання | `batch` (також для багатьох файлів) · `run_script` · `data_merge` · `menu_command` · `symbols` |
| Огляд, перевірка, вивід | `preview` · `preflight` · `export` |
| Лише в режимі панелі | `events` — що ви виділяєте й пишете в [панелі](#chandelier-panel-experimental); відповіді в панелі |

Координати в усіх інструментах: `[x, y, w, h]` від верхнього лівого кута монтажної області, y вниз, в одиницях сесії
(pt, mm, in або px). Повний каталог: [plan § 6](docs/plan.md#6-tool-catalogue); як агентам ними користуватися:
[agent guide](docs/agent-guide.md).

<a id="chandelier-panel-experimental"></a>
## Панель Chandelier (експериментально)

Панель усередині Illustrator, щоб ви з агентом працювали над одним документом пліч-о-пліч. macOS; у Windows потрібен
x64 Illustrator.

- **Чат** — пишіть агенту з Illustrator. Якщо щось виділено, «зроби це червоним» стосується виділення: агент отримує
  ідентифікатори об'єктів разом із повідомленням і змінює саме їх. Відповідає в панелі.
- **Вкладені зображення** — натисніть кнопку зображення або вставте знімок екрана в поле повідомлення. Зображення можна переглянути перед надсиланням і знайти в історії розмови.
- **Codex** — встановіть Codex CLI та виберіть Codex на вкладці «Статус» панелі, щоб запустити локальний міст. Повідомлення з панелі запускає завдання Codex із поточним виділенням і вкладеним зображенням. [Налаштування](docs/panel-plan.md#codex-bridge).
- **Розмови / мова** — натисніть `+`, щоб почати нову розмову, або відкрийте **Розмови**, щоб продовжити попередню. Панель має дев'ять мов, як і цей README: за замовчуванням мова Illustrator, змінити її можна в **Стан**.
- **Події** — агент бачить, що ви виділяєте, який документ відкрито й коли ви зберігаєте, і може чекати на вас.
- **Пробудження** — з [каналами](https://code.claude.com/docs/en/channels) Claude Code повідомлення в панелі будить
  сесію, що простоює.

Встановлення та налаштування: [README](README.md#chandelier-panel-experimental) (англійською).

<a id="how-it-works"></a>
## Як це працює

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/assets/readme/how-it-works-dark.svg">
  <img alt="How a call travels: AI agent ⇄ MCP ⇄ Chandelier server (Node.js) ⇄ bridge (macOS JXA, Windows COM or the panel's socket) ⇄ Adobe Illustrator with the AIA runtime; previews, differences and preflight results go back to the agent" src="docs/assets/readme/how-it-works-light.svg" width="100%">
</picture>

Кожен виклик інструмента стає одною Apple event (macOS) чи COM-викликом (Windows), що виконує одну команду середовища;
середовище перезавантажується саме після перезапуску Illustrator. У режимі панелі ті самі команди йдуть через панель
(~1,6 мс на виклик), а панель передає серверу те, що ви виділяєте й пишете. Архітектура й рішення: [plan](docs/plan.md).

<a id="status"></a>
## Статус

Поточний реліз: **0.8.8** (2026-12-11) для macOS і Windows — npm, MCP Registry, плагін Claude Code і пакет Claude Desktop.
Нове у 0.8.0: чистіше векторизування `scene` — смужки JPEG-ореолу й випадкові темні фарби розчиняються в сусідах,
тонкі лінії та стебла лишаються цілими, дрібні точки (отвори, відблиски) зберігаються у своєму розмірі. Бенчмарк
PerfectVector: опорних точок 8 324 → 7 399, збіг 98,04 → 98,81 %. Також нове: вимоги й налаштування для 28 видів друкованої
продукції (рецепт `print-product`). У 0.8.1 — ще шість видів продукції (дверні хенгери, настільні тенти, обкладинки для клейового скріплення; разом 34) і виправлення після польового тесту: експорт PDF містить усі монтажні області, `preflight` попереджає про змінні шрифти. 0.8.2 — виправлення порівняння з еталоном і доповнення посібника з відтворення. 0.8.3: календар із власним кольором для кожного місяця зберігає ці кольори (рецепт `calendar-month`). 0.8.4 додає треппінг: автоматичний, через Trap з Illustrator, на шарі «Traps», чорний з overprint і нові перевірки `preflight` (чорний, що вибиває колір, межі без треппінгу). 0.8.5 додає ще перевірки для друку (сума фарб, спецформи, дрібний вивороток, безпечне поле, растрові відтінки, дублі пантонів, профілі зображень, штрихкоди), рецепт кодів EAN/QR, друкарські мітки, спуск смуг для скріплення скобою і перегляд окремих фарб. 0.8.6 — виправлення: `scene` більше не губить область, яку не вдалося перетворити на обведення, і менший список інструментів. 0.8.7 — оновлена панель (світла й темна теми, введення CJK, розмови, вкладені зображення, китайська) і міст до Codex `codex-bridge`. 0.8.8 — панель дев'ятьма мовами, зокрема українською.

Усі релізи: [CHANGELOG](CHANGELOG.md); що далі: [roadmap](docs/roadmap.md); уся документація (англійською):
[docs](docs/README.md).

<a id="support"></a>
## Учасники

Дякуємо [ChiayenGu](https://github.com/ChiayenGu) за новий вигляд панелі, розмови, вкладені зображення, введення CJK, світлу й темну
теми, спрощену китайську та міст до Codex ([#1](https://github.com/acidka/chandelier/pull/1)).

## Підтримка

Chandelier безкоштовний і відкритий, зроблений у вільний час. Якщо він заощаджує вам час в Illustrator, можна
пригостити мене кавою на Ko-fi:

<a href="https://ko-fi.com/acidka"><img alt="Support me on Ko-fi" src="https://storage.ko-fi.com/cdn/kofi3.png?v=6" height="40"></a>

<a id="licence"></a>
## Ліцензія

Код: [MIT](LICENSE). Логотип і hero-зображення не підпадають під MIT: див. [brand](docs/brand.md#licence).
Adobe та Illustrator — торговельні марки Adobe Inc.; проєкт не пов'язаний з Adobe і не схвалений нею.
