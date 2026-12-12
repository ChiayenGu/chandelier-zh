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
  <a href="README.md">English</a> · <a href="README.uk.md">Українська</a> · <a href="README.zh-CN.md">简体中文</a> · <a href="README.ja.md">日本語</a> · <a href="README.ko.md">한국어</a> · <a href="README.es.md">Español</a> · <a href="README.pt-BR.md">Português</a> · <a href="README.de.md">Deutsch</a> · <b>Français</b>
</p>

<p align="center">
  <a href="#quick-start"><b>Démarrage rapide</b></a> ·
  <a href="#features"><b>Fonctionnalités</b></a> ·
  <a href="#what-you-can-ask"><b>Que demander</b></a> ·
  <a href="#tools"><b>Outils</b></a> ·
  <a href="#how-it-works"><b>Fonctionnement</b></a> ·
  <a href="#status"><b>État</b></a>
</p>

> Traduction du [README](README.md) anglais ; en cas de différence, la version anglaise fait foi. La documentation du
> projet est en anglais.

**Chandelier** est un serveur [MCP](https://modelcontextprotocol.io) qui permet aux agents d'IA (Claude Code, Claude
Desktop, Cursor et autres clients MCP) de travailler dans **Adobe Illustrator** : créer des documents prêts pour
l'impression, les modifier, regarder le résultat et l'exporter. Il garde **une connexion persistante** avec Illustrator :
un appel coûte **~5 ms au lieu de ~330 ms**, et une page entière se construit en **un seul appel**. `scene` transforme
une image en formes vectorielles modifiables (encres, zones, bords partagés lisses ; feuilles et tiges en formes nettes)
en un appel ; nouveau en 0.8 : une vectorisation plus propre des illustrations JPEG, proche de PerfectVector sur son
propre benchmark (98,81 % contre 99,13 % de pixels identiques, avec moins de points d'ancrage). Il y a aussi un
[panneau dans Illustrator](#chandelier-panel-experimental), expérimental, pour discuter avec l'agent de votre sélection.

> *Chandelier* se dit *люстра* (lustre) en ukrainien, et « люстра » est le surnom qu'ont les designers ukrainiens pour
> Illustrator. Un projet suspendu au-dessus d'Illustrator, qui l'éclaire pour les agents d'IA.

<p align="center">
  <img alt="Démo : Claude crée dans Illustrator, via Chandelier, un calendrier mural 2027 de 12 pages, le vérifie, corrige la couleur des titres et exporte un PDF/X-4" src="docs/assets/readme/demo-calendar.gif" width="100%">
</p>

<a id="why"></a>
## Pourquoi

Piloter Illustrator depuis un agent imposait un choix : écrire des fichiers ExtendScript (rapide, mais à l'aveugle et
fastidieux) ou appeler un serveur MCP outil par outil (pratique, mais des centaines d'appels lents). Chandelier fait les
deux : outils typés, lots et scripts complets sur une connexion rapide, plus les fonctions d'impression dont les vrais
travaux ont besoin.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/assets/readme/speed-dark.svg">
  <img alt="Bar charts: overhead per call 150 ms (ExtendScript files), 330 ms (ie3 MCP), 5 ms (Chandelier); design from an image 2.5, 5.0 and 1.2 min; 12-page calendar 2.7, 21.4 and 2.0 min" src="docs/assets/readme/speed-light.svg" width="100%">
</picture>

Mesuré avec de nouveaux agents Claude sur les mêmes travaux (2026-11-22, Illustrator 29.1, Apple M1) :

| Travail | Fichiers ExtendScript | [ie3 MCP](https://github.com/ie3jp/illustrator-mcp-server) | **Chandelier** |
|-----|-------------------:|-----------------------:|---------------:|
| **Recréer un design à partir d'une image** — durée | 2,5 min | 5,0 min | **1,2 min** |
| appels · jetons d'entrée | 16 · 0,81 M | 103 · 3,21 M | **11 · 0,42 M** |
| **Calendrier de 12 pages à partir d'une capture** — durée | 2,7 min | 21,4 min | **2,0 min** |
| appels · jetons d'entrée | 17 · 0,94 M | 365 · 13,3 M | **17 · 0,78 M** |
| **Coût par appel** | ~150 ms | ~330 ms | **~5 ms** |

Tous les fichiers Chandelier ont obtenu 9–10 sur 10 aux grilles de qualité, avec nuances globales, styles de
paragraphe et vrai fond perdu. Méthodes, toutes les exécutions et réserves : [benchmarks](docs/research/benchmarks.md).

<a id="quick-start"></a>
## Démarrage rapide

**Prérequis :** macOS ou Windows 11, Adobe Illustrator 2025 ou plus récent lancé (testé avec 29.1 sur macOS et
2027 / 31.0 sur Windows 11 ARM64), et Node.js 22.15 ou plus récent pour Claude Code et `npx`.

**Claude Code — plugin (recommandé) :** le serveur MCP, une skill Illustrator et les commandes `/ai-preview` et
`/ai-preflight`.

```
/plugin install chandelier --marketplace acidka/chandelier
```

Avec Claude Code antérieur à 2.1.275 : `/plugin marketplace add acidka/chandelier`, puis `/plugin install chandelier@chandelier`.

**Claude Desktop :** téléchargez `chandelier-<version>.mcpb` depuis les [releases](https://github.com/acidka/chandelier/releases)
et ouvrez-le (ou **Settings → Extensions → Install extension**). Il embarque ses dépendances et tourne sur le Node
intégré de Claude Desktop.

**N'importe quel client MCP — serveur seul :**

```sh
claude mcp add chandelier -- npx -y chandelier-mcp            # Claude Code, macOS
claude mcp add chandelier -- cmd /c npx -y chandelier-mcp     # Claude Code, Windows
```

```json
{ "mcpServers": { "chandelier": { "command": "npx", "args": ["-y", "chandelier-mcp"] } } }
```

Sous Windows, utilisez `"command": "cmd", "args": ["/c", "npx", "-y", "chandelier-mcp"]` : Windows n'a que `npx.cmd`.
Le plugin et le paquet Claude Desktop s'en chargent eux-mêmes.

**Codex, Cursor et autres agents :** le serveur seul apporte aussi la skill Illustrator ; l'agent la lit avec
`status {guide: "main"}` ou via les ressources `chandelier://skill/<name>`. Exemple pour Codex :
`codex mcp add chandelier -- npx -y chandelier-mcp`. Pour qu'un agent charge la skill tout seul, copiez-la dans son
dossier de skills avec `npx chandelier-mcp install-skill` (Codex est trouvé automatiquement ; sinon `--dir <dossier>`).

Chandelier figure dans le [MCP Registry](https://registry.modelcontextprotocol.io/v0.1/servers?search=io.github.acidka/chandelier)
officiel sous le nom `io.github.acidka/chandelier`.

Ensuite, demandez quelque chose à votre agent (voir [que demander](#what-you-can-ask)). Autorisations macOS, version de
Node, liste d'outils réduite, journal de débogage, compilation depuis les sources : [Setup notes](README.md#quick-start)
(en anglais).

<a id="features"></a>
## Fonctionnalités

- **Rapide.** Un processus passerelle qui reste ouvert et un runtime d'aide chargé une fois dans Illustrator ; chaque
  appel n'envoie qu'une commande et ses arguments. `batch` exécute jusqu'à 1 000 étapes en un aller-retour.
- **Boucle courte.** Créer le document, un lot de nuances et de styles, un lot de contenu, une vérification
  (`preview {reference, preflight: true}`), une finition (`documents save {export: [...]}`) : environ huit appels à
  Illustrator par page.
- **Toute la puissance quand les outils ne suffisent pas.** `run_script` exécute de l'ExtendScript avec une bibliothèque
  d'aides (`AIA.text`, `AIA.swatch`, `AIA.at(artboard, …)` …), des constructeurs `.jsx` réexécutables avec arguments et
  des recettes prêtes (mois de calendrier, planche d'étiquettes, carte de visite, charte graphique, pastilles de couleur, codes EAN-13 / QR lisibles).
- **Il regarde son travail.** `preview` renvoie l'image d'un plan de travail, d'objets ou d'une zone. Avec une image de
  référence, il indique de combien le contenu est décalé ou mis à l'échelle et liste chaque différence (déplacé et de
  combien, manquant, en trop ou modifié) avec les objets concernés. Il examine aussi lui-même images et PDF (taille,
  zoom avec grille de coordonnées, échantillons de couleur) : pas besoin d'installer des bibliothèques d'image Python.
- **De l'image au vecteur.** `scene` lit une image (ou une partie), trouve ses encres et ses zones, ajuste une seule fois
  chaque bord partagé et construit des formes modifiables empilées, avec nuances globales, en une seule étape
  d'annulation ; retouches (fusionner, recolorer, supprimer, texte, dégradés) et une passe `refine` qui compare le
  résultat à l'image. Sur le
  [benchmark public de PerfectVector](docs/research/benchmarks.md#2k-scene-on-perfectvectors-tracer-benchmark--2026-11-28)
  (8 images, 2026-12-02) : 7 399 points d'ancrage et 98,81 % de pixels identiques en 0.8, contre 19 118 et 96,82 % en
  0.6 (PerfectVector : 7 751, 99,13 %). Pensé pour l'illustration organique ; mises en page et textes restent construits
  à partir de mesures.
- **Prêt pour l'impression.** Documents CMJN avec vrai fond perdu, nuances globales quadri et tons directs, styles de
  paragraphe et de caractère, export PDF/X-4 avec zones de rognage et de fond perdu exactes et profils de sortie
  (FOGRA39, GRACoL…), grossi/maigri automatiques (Trap d'Illustrator) et noir en surimpression, conversion de couleur. `preflight` vérifie l'essentiel (RVB dans du CMJN, polices
  manquantes, texte en excès, filets trop fins, images basse résolution, blanc en surimpression, noir en défonce, bords sans grossi, encrage total, tracés de découpe et formes de finition, petit texte en réserve, zone de sécurité et plis, tons qui ne s'impriment pas…) et peut contrôler des
  règles de marque.
- **Imprimés bien préparés.** Exigences pour 34 produits — cartes de visite, cartes postales, flyers, papier
  à en-tête, brochures, dépliants trois et deux volets, affiches, roll-ups, bâches, calendriers, autocollants, planches
  d'autocollants, étiquettes en rouleau, accroche-portes, chevalets de table, couvertures dos carré collé : format, fond perdu, zone de sécurité, ppi, plis, nombre de pages — et un appel
  qui prépare tout : plans de travail nommés, repères non imprimables (zone de sécurité, plis, dos, zone wire-o,
  œillets, base masquée) et un tracé de découpe `CutContour`, au besoin en contour autour du visuel.
- **Production en série.** `data_merge` remplit un gabarit depuis un CSV ou un JSON (`{{name}}` dans n'importe quel
  texte, photos et couleurs remplacées, parties facultatives) : un plan de travail par ligne, des planches en
  imposition ou un PDF/PNG par ligne. `batch {files}` applique les mêmes étapes à tout un dossier.
  `swatches {recolor}` aligne chaque couleur sur la palette de la marque, y compris depuis une bibliothèque `.ase`.
- **Effets et plus.** Effets dynamiques modifiables (ombre portée, lueur, angles arrondis, flou…), symboles,
  vectorisation d'image.
- **Sûr par conception.** Ne lance jamais Illustrator sans qu'on le demande, ne touche jamais à un document qu'il n'a pas
  créé ou qu'on ne lui a pas demandé de modifier, retire ce qu'un appel raté a créé, relance les erreurs passagères
  d'Illustrator et explique plantages et délais dépassés en termes simples.
- **À vos côtés** *(expérimental, 0.5)*. Le [panneau Chandelier](#chandelier-panel-experimental) met un chat dans
  Illustrator : sélectionnez quelque chose, écrivez « mets ça en rouge », et l'agent change exactement cela.
- **Pensé pour les agents.** Réponses compactes, conventions envoyées une fois dans les instructions du serveur, erreurs
  qui disent quoi faire ensuite et deux prompts prêts : `recreate_design` et `print_export`.

<a id="what-you-can-ask"></a>
## Que demander

> Recrée l'affiche de `poster.png` en document CMJN A3 modifiable avec 3 mm de fond perdu, avec des nuances globales et
> des styles de paragraphe, et exporte un PDF/X-4.

> Prépare une brochure A5 de 16 pages et un autocollant rond découpé avec notre logo, prêts pour l'imprimeur.

> Fais un calendrier mural 2027 : 12 pages A4 à l'italienne, semaine commençant le lundi, numéros de semaine ISO,
> week-ends en rouge.

> Vérifie le document ouvert avant impression, corrige toutes les erreurs et dis-moi ce que tu as changé.

> Remplace partout la couleur de la marque par `cmyk(100, 60, 0, 10)` et exporte un aperçu PNG de chaque plan de travail.

> Crée un certificat pour chaque ligne de `attendees.csv` et exporte un PDF par personne, à son nom.

> Ouvre chaque `.ai` de `~/jobs/spring`, aligne toutes les couleurs sur les nuances de `brand.ase` et enregistre des
> copies dans `~/jobs/out`.

<a id="tools"></a>
## Outils

36 outils (37 avec le panneau : `events`) ; chaque outil qui modifie un document peut aussi être une étape de `batch`.

| Groupe | Outils |
|-------|-------|
| Session et documents | `status` · `configure` · `documents` · `document_info` · `history` |
| Inspecter | `find_items` · `get_items` · `get_tree` · `selection` · `fonts` |
| Créer | `create_text` · `create_shape` · `create_path` · `place` · `scene` (image → formes vectorielles) |
| Modifier | `edit_text` · `modify_items` · `transform_items` · `duplicate_items` · `arrange_items` · `align_items` · `path_ops` · `delete_items` |
| Structure, couleur et effets | `layers` · `artboards` · `swatches` · `styles` · `effects` |
| Construire | `batch` (aussi sur de nombreux fichiers) · `run_script` · `data_merge` · `menu_command` · `symbols` |
| Voir, vérifier, exporter | `preview` · `preflight` · `export` |
| Mode panneau uniquement | `events` — ce que vous sélectionnez et écrivez dans le [panneau](#chandelier-panel-experimental) ; réponses dans le panneau |

Coordonnées dans tous les outils : `[x, y, w, h]` depuis le coin supérieur gauche du plan de travail, y vers le bas,
dans les unités de la session (pt, mm, in ou px). Catalogue complet : [plan § 6](docs/plan.md#6-tool-catalogue) ;
comment les agents doivent les utiliser : [agent guide](docs/agent-guide.md).

<a id="chandelier-panel-experimental"></a>
## Panneau Chandelier (expérimental)

Un panneau dans Illustrator pour que vous et l'agent travailliez côte à côte sur le même document. macOS ; sous
Windows, il faut Illustrator x64.

- **Chat** — écrivez à l'agent depuis Illustrator. Si quelque chose est sélectionné, « mets ça en rouge » désigne la
  sélection : l'agent reçoit les identifiants des objets avec votre message et modifie exactement ceux-là. Il répond
  dans le panneau.
- **Images jointes** — cliquez sur le bouton d’image ou collez une capture d’écran dans le champ de message. Vous pouvez la vérifier avant l’envoi et la retrouver dans l’historique.
- **Codex** — installez Codex CLI puis sélectionnez Codex dans l’onglet État du panneau pour démarrer le pont local. Chaque message du panneau lance une tâche Codex avec la sélection active et l’image jointe. [Configuration](docs/panel-plan.md#codex-bridge).
- **Conversations / langue** — démarrez une autre conversation avec `+` ou reprenez-en une dans **Sessions**. Le panneau parle les neuf langues de ce README : par défaut celle d’Illustrator, à changer dans **État**.
- **Événements** — l'agent voit ce que vous sélectionnez, quel document est au premier plan et quand vous enregistrez,
  et peut vous attendre.
- **Réveil** — avec les [channels](https://code.claude.com/docs/en/channels) de Claude Code, un message dans le panneau
  réveille une session inactive.

Installation et réglages : [README](README.md#chandelier-panel-experimental) (en anglais).

<a id="how-it-works"></a>
## Fonctionnement

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/assets/readme/how-it-works-dark.svg">
  <img alt="How a call travels: AI agent ⇄ MCP ⇄ Chandelier server (Node.js) ⇄ bridge (macOS JXA, Windows COM or the panel's socket) ⇄ Adobe Illustrator with the AIA runtime; previews, differences and preflight results go back to the agent" src="docs/assets/readme/how-it-works-light.svg" width="100%">
</picture>

Chaque appel d'outil devient un Apple event (macOS) ou un appel COM (Windows) qui exécute une commande du runtime ; le
runtime se recharge tout seul quand Illustrator redémarre. En mode panneau, les mêmes commandes passent par le panneau
(~1,6 ms par appel), et le panneau transmet au serveur ce que vous sélectionnez et écrivez. Architecture et choix :
[plan](docs/plan.md).

<a id="status"></a>
## État

Version actuelle : **0.8.8** (2026-12-11) sur macOS et Windows — npm, MCP Registry, plugin Claude Code et paquet Claude
Desktop. Nouveau en 0.8.0 : une vectorisation `scene` plus propre — les franges des JPEG et les encres sombres isolées
se fondent dans leurs voisines, les traits fins et les tiges restent entiers, les petits points (trous, reflets) gardent
leur taille. Benchmark PerfectVector : points d'ancrage 8 324 → 7 399, pixels identiques 98,04 → 98,81 %. Et aussi : exigences et préparation de 28 imprimés
(recette `print-product`). La 0.8.1 ajoute six produits (accroche-portes, chevalets de table, couvertures dos carré collé ; 34 en tout) et corrige ce qu'un test terrain a trouvé : l'export PDF contient tous les plans de travail et `preflight` signale les polices variables. La 0.8.2 corrige la comparaison avec la référence et complète le guide de reconstruction. Avec la 0.8.3, un calendrier avec une couleur par mois garde ces couleurs (recette `calendar-month`). La 0.8.4 ajoute le grossi/maigri : automatique avec le Trap d'Illustrator sur un calque « Traps », noir en surimpression et de nouveaux contrôles `preflight` (noir en défonce, bords sans grossi). La 0.8.5 ajoute d'autres contrôles d'impression (encrage, plaques spéciales, petit texte en réserve, zone de sécurité, trames, tons directs en double, profils d'image, codes-barres), une recette de codes EAN/QR, des repères d'impression, l'imposition en piqûre à cheval et un aperçu des séparations. 0.8.6 apporte des correctifs : `scene` ne perd plus une région impossible à tracer en contour, et la liste d'outils est plus légère. La 0.8.7 apporte un panneau revu (thème clair/sombre, saisie CJK, conversations, images jointes, chinois) et le pont `codex-bridge` vers Codex. La 0.8.8 traduit le panneau en neuf langues, dont le français.

Toutes les versions : [CHANGELOG](CHANGELOG.md) ; la suite : [roadmap](docs/roadmap.md) ; toute la documentation (en
anglais) : [docs](docs/README.md).

<a id="support"></a>
## Contributeurs

Merci à [ChiayenGu](https://github.com/ChiayenGu) pour la refonte du panneau, les conversations, les images jointes, la saisie CJK, le thème
clair/sombre, le chinois simplifié et le pont vers Codex ([#1](https://github.com/acidka/chandelier/pull/1)).

## Soutenir

Chandelier est gratuit et open source, développé sur mon temps libre. S'il vous fait gagner du temps dans Illustrator,
vous pouvez m'offrir un café sur Ko-fi :

<a href="https://ko-fi.com/acidka"><img alt="Support me on Ko-fi" src="https://storage.ko-fi.com/cdn/kofi3.png?v=6" height="40"></a>

<a id="licence"></a>
## Licence

Code : [MIT](LICENSE). Le logo et les images d'en-tête ne sont pas couverts par la licence MIT : voir
[brand](docs/brand.md#licence). Adobe et Illustrator sont des marques d'Adobe Inc. ; ce projet n'est ni affilié à
Adobe ni approuvé par Adobe.
