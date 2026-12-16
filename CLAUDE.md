# Galsa (جلسة) — Contexte projet

## Le produit
Galsa est un futur SaaS pour les **avocats égyptiens** : ils transfèrent les SMS du tribunal
ou leurs notes, et l'outil :
- gère automatiquement leur **agenda d'audiences** ;
- leur envoie des **rappels** ;
- calcule les **délais de recours** (appel, cassation).

## Phase actuelle : V0 de démonstration
On construit UNIQUEMENT une V0 de démo, qui sera examinée par un avocat à Alexandrie
(le père du porteur de projet) et montrée à des confrères. Priorité : clarté, crédibilité,
fluidité sur téléphone. Pas de fonctionnalités "réelles" côté serveur.

## Contraintes techniques (non négociables)
- **HTML / CSS / JavaScript vanilla** uniquement : aucun framework, aucun build, aucune dépendance npm.
- **Site statique**, hébergeable gratuitement sur **GitHub Pages** (chemins relatifs uniquement).
- Interface **100 % en arabe**, en **RTL** : `<html lang="ar" dir="rtl">` sur chaque page.
- Police **Cairo** via Google Fonts.
- **Mobile-first** : concevoir d'abord pour téléphone, puis élargir avec des media queries `min-width`.
- **Pas de backend, pas de clé API.** Les données de démo restent sur l'appareil : `localStorage` (agenda `galsa_audiences`, thème, copie de la liste d'attente,
  champs personnalisés `galsa_champs`, nom du cabinet `galsa_cabinet`) et **IndexedDB** (base `galsa`, **version 3, ouverte UNIQUEMENT par `Galsa.ouvrirBase`
  de `js/base.js`**) : registre de `mowakelin.html` (clients, procurations, classeurs, listes de choix, capacité, pièces jointes PDF / photos dans les magasins
  `pieces` (métadonnées) et `fichiers` (Blob)) et comptes de `hesabat.html` (magasin `comptes`, listes `modesPaiement` / `categoriesDepenses` dans `reglages`).
  Exception : deux formulaires envoient leurs données au service externe Formspree
  (https://formspree.io/f/xeagyywr), en `fetch` POST avec `Accept: application/json` :
  la liste d'attente de `index.html` et les suggestions de `avis.html`.
- **Seules bibliothèques externes** (chargées à la demande, fichiers lus dans le navigateur, jamais envoyés, gardées par
  le service worker `CACHE_LIBS`) : SheetJS (`xlsx` 0.18.5) depuis cdnjs.cloudflare.com au premier import Excel de
  `mowakelin.html` ; `mdb-reader` 3.2.2 + polyfill `buffer` 6.0.3 (import dynamique ESM, esm.sh puis cdn.jsdelivr.net
  en secours, `SOURCES_MDB`) au premier import Access (.accdb / .mdb). Pas d'autre dépendance.
- **Code commenté en français.**
- En CSS, privilégier les propriétés logiques (`margin-inline-start`, `padding-inline`, `inset-inline-end`…)
  plutôt que left/right, pour rester correct en RTL.

## Structure
```
index.html      Page d'accueil / présentation
demo.html       Démo : saisie d'un SMS/note → agenda d'audiences
calcul.html     Calculateur de délais de recours (appel, cassation)
mowakelin.html  Registre « الموكلين والتوكيلات » : onglets التوكيلات / الموكلين / الحوافظ
hesabat.html    Page « الحسابات » : أتعاب / دفعات / مصروفات par موكل (et par قضية de l'agenda), المتبقي, إيصال imprimable, résumé du mois
taqarir.html    Page « التقارير » : rapports sur une période (جلسات par محكمة, توكيلات par مكتب / نوع / سنة, المتبقي, دفعات et مصروفات), impression + Excel
edadat.html     Page « الإعدادات » : nom du cabinet (en tête des إيصالات) + champs personnalisés (موكلين / توكيلات / جلسات)
avis.html       Page « اقترح علينا » : formulaire de suggestion envoyé à Formspree
privacy.html    Page « سياسة الخصوصية » (brouillon, bandeau « مسودة، قيد المراجعة القانونية »)
css/style.css   Design system commun (variables, typo, boutons, cartes, formulaires)
js/index.js     Script de index.html (validation + envoi fetch de la liste d'attente vers Formspree)
js/demo.js      Script de demo.html
js/calcul.js    Script de calcul.html
js/mowakelin.js Script de mowakelin.html (stockage IndexedDB, procurations, listes de choix type / bureau / وكيل / صفة, clients, classeurs, pièces jointes, recherche indexée, listes par lots, import Excel / Access / collage, exemples, export, tests, mesure ?perf)
js/base.js      Commun aux pages « application » (chargé AVANT le script de la page) : `window.Galsa` = IndexedDB (v3), texte / dates,
                montants (`lireMontant` chiffres arabes ou occidentaux, `formatMontant` « ١٬٥٠٠ ج.م »), `soldeDe` (المتبقي = أتعاب + مصروفات − دفعات),
                champs personnalisés (définitions, saisie, formulaire, filtres, recherche, export), nom du cabinet, chargement de SheetJS
js/hesabat.js   Script de hesabat.html ; js/taqarir.js Script de taqarir.html ; js/edadat.js Script de edadat.html
js/avis.js      Script de avis.html (envoi fetch vers Formspree, messages dans la page)
js/theme.js     Thème clair / mode nuit, commun aux 9 pages (chargé dans le <head> AVANT le CSS)
js/pwa.js       Commun aux 9 pages (<head>, defer) : enregistre sw.js + boutons « نزّل التطبيق » ([data-install]) + guide iPhone
manifest.webmanifest  Application installable (ar, rtl, standalone, start_url/scope relatifs « ./ »)
sw.js           Service worker : hors connexion (réseau d'abord pour les pages, cache d'abord pour CSS/JS/images/polices)
js/regles.js    Règles de délais (chargé avant calcul.js) — AUCUN délai inventé, null = à valider
REGLES_A_REMPLIR.md  Tableau en arabe que papa remplit ; à reporter ensuite dans js/regles.js
assets/         Images, icônes, logo ; og.png = image d'aperçu des liens partagés (1200x630) ;
                icon-192.png, icon-512.png, icon-512-maskable.png = icônes de l'application (depuis favicon.svg)
```
**Pas de boîte de dialogue du navigateur** : jamais d'`alert()`, `confirm()` ni `prompt()` ; les confirmations
se font dans la page (classe `.confirm` de demo.html, boutons « أيوه، امسح » / « لأ، رجوع »).

**`<head>` de chaque page** : `<title>`, `<meta name="description">` (textes repris de la page), Open Graph
(`og:title`, `og:description`, `og:type` website, `og:locale` ar_EG, `og:url`, `og:image` en URL absolue
`https://marchanna283-del.github.io/galsa/...`, `og:image:width/height`) et `twitter:card` summary_large_image,
puis les 3 favicons, `<link rel="manifest">`, `apple-mobile-web-app-capable`, `mobile-web-app-capable`,
`apple-mobile-web-app-title` (« جلسة »), puis `js/theme.js` et `js/pwa.js` (defer). Toute nouvelle page reprend
ce bloc, le bouton `.install-btn` de l'en-tête et le lien « الخصوصية » du pied de page, et s'ajoute à `FICHIERS` dans sw.js.

**Service worker** : à CHAQUE modification d'un fichier du site, incrémenter `VERSION` dans `sw.js`
(actuellement `galsa-v8` → `galsa-v9`…), sinon les téléphones gardent l'ancienne version des CSS/JS en cache.
Les envois Formspree (POST) ne passent jamais par le cache. Les service workers ne marchent pas en `file://` :
tester avec un petit serveur local dans un sous-dossier `/galsa/`.

**Confidentialité** : `privacy.html` décrit UNIQUEMENT ce que fait le code. Tout nouveau stockage local,
champ de formulaire ou service externe doit y être ajouté.

Règle : **un fichier JS par page**, nommé comme la page (exceptions : `js/regles.js`, données du calculateur, `js/theme.js` / `js/pwa.js`, communs à toutes les pages, et `js/base.js`, commun aux pages qui lisent IndexedDB ou les champs personnalisés : demo, mowakelin, hesabat, taqarir, edadat).

**Menus** : en-tête (`.site-nav`, ordinateur ≥ 900 px) : الرئيسية، الديمو، الموكلين، الحسابات، التقارير، حاسبة الطعن، اقترح علينا ; pied de page : les mêmes + الإعدادات.
Pages « application » (`<body class="app">` : demo, mowakelin, hesabat, taqarir, calcul, edadat) : au-delà de 1024 px, menu latéral `.app-menu` à droite (RTL,
sous l'en-tête) à la place de `.site-nav`, contenu décalé (`--menu-largeur`), `main.bureau-large` jusqu'à 1320 px. Le générateur des menus est hors dépôt :
toute nouvelle page reprend à la main le bloc `.app-menu` d'une page existante.

**Règle absolue (calculateur)** : ne jamais inventer de délai légal. Les délais saisis viennent UNIQUEMENT du tableau fourni (voir `REGLES_A_REMPLIR.md`) ; une règle ne passe à `"VALIDE"` que lorsque l'avocat a coché « ✓ متأكد ». Une règle avec `delaiJours: null`
affiche « قيد المراجعة القانونية ». Seul un avocat remplit les valeurs et passe `statut` à `"VALIDE"`.

## Charte graphique
**Design officiel : le design teal ci-dessous** (validé par le porteur de projet ; l'ancien design bleu marine / or est abandonné).

Style SaaS épuré : neutres ardoise très clairs, **UN SEUL accent teal** (aucune deuxième couleur d'accent :
plus de bleu marine ni d'or). Rouge réservé aux alertes métier (délai < 7 jours, erreurs).

| Variable CSS             | Valeur    | Usage                                   |
|--------------------------|-----------|-----------------------------------------|
| `--color-bg`             | `#f8fafc` | Fond de page                            |
| `--color-surface`        | `#ffffff` | Panneaux, cartes, sections              |
| `--color-text`           | `#475569` | Texte courant                           |
| `--color-text-muted`     | `#64748b` | Texte secondaire                        |
| `--color-heading`        | `#0f172a` | Titres                                  |
| `--color-border`         | `#e2e8f0` | Bordures                                |
| `--color-border-input`   | `#cbd5e1` | Bordures des champs                     |
| `--color-accent`         | `#0f766e` | Accent unique (logo, boutons, liens)    |
| `--color-accent-hover`   | `#115e59` | Survol                                  |
| `--color-accent-soft(-2)`| `#f0fdfa` / `#ccfbf1` | Fonds doux                  |
| `--color-glow(-2)`       | `#5eead4` / `#2dd4bf` | Lueur et ligne dégradée (section phare de l'accueil UNIQUEMENT) |
| `--color-danger`         | `#dc2626` | Alertes métier                          |

**Mode nuit** : palette sous `[data-theme="dark"]` (dans `@media screen`, donc l'impression reste noir sur blanc),
en redéfinissant les mêmes variables : fond `#0b1220`, cartes `#111827`, cartes en relief `#1f2937`
(`--color-surface-raised`), titres `#f1f5f9`, texte `#cbd5e1`, secondaire `#94a3b8`, bordures `#1f2937` / `#334155`,
accent `#2dd4bf` (liens, badges), boutons `--color-primary` `#14b8a6` texte `#042f2e` survol `#2dd4bf`, rouge `#f87171`.
Toute nouvelle couleur doit passer par une variable (jamais de `#fff` ou de couleur en dur), et tout texte
doit garder un contraste d'au moins 4.5:1 dans les deux thèmes.
Choix du thème : `localStorage` clé `galsa-theme` (`light` / `dark`), sinon `prefers-color-scheme` ;
bouton lune / soleil `#theme-toggle` dans `.header-actions` de l'en-tête ; `theme-color` `#0f766e` (clair) / `#0b1220` (nuit).

Typographie : `"Cairo", "Inter", sans-serif` (Inter pour `.ltr`, chiffres et latin), graisses 400 à 800,
titres en 800, rendu antialiased. **Pas d'interlettrage sur l'arabe** (casse la liaison des lettres).
Coins `0.75rem`, champs et boutons de 48px, focus = bordure teal + halo `0 0 0 4px rgba(15,118,110,0.12)`.
Pas de tiret cadratin (—) dans les textes visibles.

Mise en page commune : en-tête collant `.site-header` (logo `.brand`, nav `.site-nav` cachée sur mobile,
bouton « جرّب الديمو »), bande de contexte `.page-band` (`.eyebrow` + h1 + `.page-band-lead`),
pied de page fin `.site-footer`. Conteneur `.container` (max 1152px, marges 24px), variantes
`.container-narrow` (720px) et `.container-xs` (600px).

Composants dans `css/style.css` : `.btn` (`.btn-primary` = `.btn-accent`, `.btn-outline`, `.btn-danger`,
`.btn-sm`, `.btn-link`, `.btn-block`, `.btn-block-mobile`), `.card` (`.card-title`, `.card-accent`),
`.form-group`, `.form-label`, `.form-control`, `.input-icon`, `.form-hint`, `.form-error`, `.badge`,
`.eyebrow`, `.icon` (SVG inline façon Phosphor), `.icon-tile`, utilitaires `.ltr`, `.text-muted`,
`.text-center`, `.text-accent`, `.page-note`, `.stack`.

## État d'avancement
- [x] Structure du projet, CLAUDE.md, base de design (`css/style.css`)
- [x] Page d'accueil (`index.html`) — liste d'attente envoyée à Formspree (source principale, arrive par mail ; `_subject` « Galsa : nouvelle inscription liste d'attente », piège `_gotcha`), copie de secours dans localStorage (clé `galsa_waitlist`) seulement après un envoi réussi
- [x] Démo agenda (`demo.html`) — extraction par regex (section 2 de `js/demo.js`), audiences dans localStorage, clé `galsa_audiences`
- [x] Vrais SMS (`js/demo.js`) — les 3 exemples sont les 3 vrais formats anonymisés (A : إشهاد وفاة ووراثة, B : حبس نفقة, C : جنح / نيابة), dates recalculées chaque jour (jetons `{J+n}`, `{J+n:court}`) ; extraction de : numéro/année (aussi « 2026/1234 »), type d'affaire (`nature`), tribunal (« جدول .../ » ou « نيابة ... »), date, plaignant / adversaire / accusation (bloc « أطراف القضية » affiché seulement s'il y a des parties), `numeroDemande` (« رقم الطلب »), `codeDemande` (« كود الطلب »), plaignant → « الموكل ». Tests : `galsaTester()` dans la console ou `demo.html?tests` (exemples + `TESTS_VARIANTES_SMS` : chiffres arabes, ordre inverse, espaces irréguliers). **Jamais de vrais noms ni numéros dans le dépôt (public).**
- [x] Calculateur de délais (`calcul.html`) — règles remplies depuis le tableau du porteur de projet (13 lignes : جنائي، مدني، أحوال شخصية، تجاري، إداري، مستعجل ; nouvelle loi = mêmes valeurs + notes), **toutes encore `A_VALIDER_PAR_AVOCAT`** ; champ `notes` et champ `depart` (`toujours` / `possible` / `jamais` : départ par notification) ; calcul : jour de départ non compté, report vendredi / férié du dernier jour, samedi reporté au dimanche sauf en pénal (alerte « يُفضّل تقديم الطعن قبل السبت احتياطًا »), délai de distance (case « الميعاد بيبدأ من الإعلان؟ », 1 j / 50 km max 4, 60 j à l'étranger, jamais si départ du jugement) ; fériés fixes + variables 2026-2027 approximatifs (`JOURS_FERIES_FIXES`, `JOURS_FERIES_VARIABLES`) ; tests : `galsaTesterCalcul()` ou `calcul.html?tests` (17 cas) ; `REGLES_A_REMPLIR.md` montre les valeurs avec une colonne « ✓ متأكد » à cocher par l'avocat
- [x] Page de suggestions (`avis.html`, remplace l'ancien questionnaire WhatsApp) — nom et contact facultatifs, message obligatoire, envoi à Formspree avec champs cachés `_subject` et `_gotcha` (anti-robots) ; lien « اقترح علينا » dans le pied de page des autres pages
- [x] Favicon (`assets/favicon.svg`, `favicon-32.png`, `apple-touch-icon.png`)
- [x] Mode nuit (`js/theme.js` + variables `[data-theme="dark"]`), testé sur les 5 pages en 375 et 1280 px
- [x] Finitions (mission 6) : suppression d'une audience confirmée dans la page (plus de `confirm()`) ; `assets/og.png` + balises Open Graph / Twitter sur les 5 pages ; `privacy.html` (localStorage : agenda `galsa_audiences`, thème `galsa-theme`, copie `galsa_waitlist` ; Formspree : nom, téléphone, ville, nombre d'avocats / nom, contact, suggestion, + `_subject` et `_gotcha` ; Google Fonts ; GitHub Pages ; ni cookies ni suivi) ; page de confidentialité réduite au minimum (petit titre, petit bandeau brouillon, 5 phrases) ; lien discret `.lien-discret` « الخصوصية » (petit, gris) dans la ligne de mentions du pied de page et sous les deux formulaires (`.form-confidentialite`) ; relecture 5 pages × 375/1280 px × clair/nuit : pas de défilement horizontal, pas d'erreur console, liens internes et favicons OK, tests SMS (7) et calculateur (17) verts
- [x] Application installable (PWA) : manifest + icônes 192 / 512 / 512 maskable, `sw.js` (version `galsa-v1`, site lisible hors connexion), bouton « نزّل التطبيق » dans l'en-tête (icône seule sur mobile) et sur l'accueil : installation native via `beforeinstallprompt` sur Android / Chrome, guide en 3 étapes dans la page sur iPhone, caché si déjà installée ou si l'installation est impossible ; bouton « جرّب التنبيه » dans la démo (notification locale via le service worker, prochaine audience ou exemple ; message iPhone si l'application n'est pas installée) ; tarifs : rappel gratuit « على الموبايل (إشعار من التطبيق) », plus aucun rappel par e-mail sur le site
- [x] Registre des procurations (`mowakelin.html` + `js/mowakelin.js`, lien « الموكلين » dans la nav et le pied de page de toutes les pages) :
  - **Procurations** (magasin IndexedDB `procurations`, ex-clé `galsa-procurations`) : رقم (chiffres), الحرف (une lettre arabe, liste ou saisie), السنة, التاريخ, النوع, مكتب التوثيق, un ou plusieurs clients (création rapide dans le formulaire), الحافظة (liste des classeurs + « + حافظة جديدة » sur place), « الرقم جوه الحافظة » (`p.serie`), ملاحظات ; cartes « توكيل رقم … حرف … لسنة … » + ligne « type · مكتب توثيق … · الحافظة رقم ٧، رقم ٢٣ » (point médian, pas de tiret cadratin)
  - **Listes de choix** (النوع : base عام قضايا / خاص / عام + `galsa-types-procuration` ; مكتب التوثيق : `galsa-bureaux`) : menu déroulant + « أخرى… » qui ouvre un champ ; la nouvelle valeur est ajoutée définitivement et sélectionnée ; doublon = même texte sans أ/إ/ا, ة/ه, ى/ي ni espaces (`cleComparaison`), et pour les bureaux « مكتب توثيق X » = « X » (`cleBureau`) : l'orthographe déjà enregistrée est reprise ; migration (`assurerListes` via `assurerCoherence()` : au chargement, après les exemples et après un import) des types et bureaux déjà utilisés ; l'import ajoute aussi les siens ; « تعديل قوايم الاختيار » en bas de l'onglet التوكيلات : supprimer une valeur ajoutée seulement si aucune procuration ne l'utilise (types de base non supprimables)
  - **Numéro dans le classeur** (`p.serie`, رقم مسلسل) : rempli avec le premier numéro libre du classeur (trous comblés), modifiable, de 1 à la capacité du classeur, unique dans le classeur (message dans la page) ; un classeur plein n'a plus de numéro libre (on choisit le classeur suggéré) ; la capacité d'un classeur (ou la capacité globale) ne peut pas descendre sous un numéro utilisé ; détail du classeur trié par numéro + « الأرقام الفاضية » ; recherche « ٧/٢٣ » ou « حافظة ٧ رقم ٢٣ » (`requetePlace`, sinon recherche normale) ; migration (`migrerSeries`) : numéro automatique dans l'ordre d'ajout pour les procurations qui n'en ont pas (exemples, import sans colonne) ; تعديل, « علّم كملغي » / « رجّعه ساري » (annulée = grisée par les couleurs, badge « ملغي »), suppression confirmée dans la page ; filtre الكل / ساري / ملغي ; doublon refusé (numéro + lettre + année + bureau)
  - **Clients** (magasin `clients`, ex-clé `galsa-clients`) : الاسم, العنوان (obligatoires), الموبايل, الرقم القومي (14 chiffres ; libellé renommé depuis « رقم البطاقة », le champ des données reste `carte`, l'ancien en-tête d'import reste reconnu) facultatifs ; identifiés par un id interne, **homonymes permis** : à la création d'un nom existant, bloc « فيه موكل بنفس الاسم » avec « ده نفس الموكل » (ouvre / coche l'existant) ou « موكل تاني » ; partout le nom est suivi de la carte ou du téléphone (`libelleClient`) ; fiche = ses procurations + audiences de `galsa_audiences` dont « الموكل » = son nom (comparaison normalisée), avec la mention « ممكن تكون لموكل تاني بنفس الاسم » s'il a des homonymes ; supprimer un client le retire des procurations
  - **Classeurs** (magasin `hawafez`, ex-clé `galsa-hawafez` : `{ id, numero (unique), capacite (null = capacité globale, réglage `capacite`, ex-clé `galsa-capacite-classeur`, 100 par défaut), nom }`) : « + حافظة جديدة », modifier (une renumérotation déplace ses procurations), supprimer seulement si vide (sinon message dans la page) ; les vides s'affichent (« ٠ / ١٠٠ ») ; une procuration pointe vers son classeur par `p.hafza` (= numéro) ; migration automatique (`migrerHawafez` / `assurerHawafez` via `assurerCoherence()`) : tout numéro utilisé devient un classeur (anciennes données, exemples, import) ; « ٨٧ / ١٢٠ » + barre, « الحافظة قربت تتملى » dès 90 %, « الحافظة اتملت » à 100 %, selon la capacité PROPRE du classeur ; les annulées comptent ; classeur plein → avertissement + prochain classeur libre après lui (ou un nouveau numéro à créer), sans bloquer
  - **Recherche** unique (nom, numéro (début), lettre, année, classeur, bureau, type) : tous les mots doivent correspondre, chiffres arabes / occidentaux, أ/إ/آ = ا, ة = ه, ى = ي, mots ignorés (توكيل، رقم، حرف، لسنة، الحافظة…), « 1234/إ/2026 » découpé
  - **Import Excel / CSV** (« استورد ملف », colonne « الرقم جوه الحافظة / مسلسل / رقم المسلسل » comprise : numéro pris ou > capacité = ligne en erreur) : .xlsx / .xls via SheetJS, .csv lu directement (UTF-8, sinon windows-1256) ; colonnes reconnues (`SYNONYMES` exacts puis `MOTS_CLES`, arabe et anglais), sinon devinées d'après le contenu (`devinerColonnes`) ; une ligne = client seul ou client + procuration ; écran de vérification : compteurs, aperçu des 10 premières lignes avec une liste déroulante par colonne (ou « تجاهل العمود »), lignes en erreur en rouge avec la raison, doublons (procuration numéro + lettre + année + bureau ; client même nom + même carte / téléphone, ou même nom sans carte ni téléphone des deux côtés) avec « تجاهل » / « ضيف برضه » ; même procuration sur plusieurs lignes = une procuration à plusieurs clients ; classeurs inconnus créés ; résumé « اتضاف … موكل و… توكيل » ; « نزّل النموذج » = `galsa-namouzag.xlsx` (en-têtes arabes + 2 lignes fictives)
  - **Coller une liste** (« الصق قايمة ») : séparateur détecté (tabulation > « ، » > « , » > « ; » > « - » entouré d'espaces > « - », texte entre guillemets ignoré), en-têtes utilisés si reconnus, sinon colonnes devinées ; même écran de vérification
  - **Démo** : « حمّل أمثلة » (3 clients فلان / علان / ترتان, 6 procurations fictives en classeurs 1 et 2, une annulée, une à 2 clients, sans doublon si recliqué), « صدّر بياناتك » (JSON : agenda, clients, procurations, types, bureaux, capacité, classeurs), « امسح بيانات الديمو » sur cette page et dans la démo (clés `galsa_*` + `CLES_REGISTRE` (anciennes clés) + base IndexedDB `galsa`, le thème est gardé)
  - Tests : `galsaTesterMowakelin()` ou `mowakelin.html?tests` (200 cas, dont asynchrones, le résultat arrive après une fraction de seconde : recherche, capacité globale et par classeur, migration, homonymes, reconnaissance des colonnes, chiffres arabes, dates Excel, doublons, collage, listes de choix sans doublon, numéro dans le classeur, import avec numéro, **grande échelle** : migration localStorage → IndexedDB sans perte (faux stockage + base `galsa-test-migration`, contenu comparé, clés effacées, agenda gardé), recherche hors des 50 affichés, pagination, debounce, index après ajout / suppression / renommage) ; `privacy.html` mentionne « والموكلين والتوكيلات » (« على جهازك بس », vrai aussi pour IndexedDB) et la lecture locale des fichiers importés (SheetJS depuis cdnjs) ; `sw.js` en `galsa-v7`
- [x] **Performance à grande échelle** (`mowakelin.html`, objectif : fluide avec 10 000 clients et 30 000 procurations) :
  - **Stockage IndexedDB** (couche maison, section 1 de `js/mowakelin.js`) : base `galsa` v1, magasins `clients`, `procurations`, `hawafez` (clé `id`) et `reglages` (clé `cle` : `types`, `bureaux`, `capacite`) ; la mémoire (`D`, + `D.parId` Map) est la source de lecture ; chaque changement écrit UN élément (`mettreElement`, `retirerElement`, `ecrireReglage`), file regroupée en une transaction (`attendreEcritures()`) ; `surChangement` prévient l'index et les tables ; sans IndexedDB : anciennes données montrées, alerte `#alerte-stockage` ; **migration** (`migrerDepuisLocalStorage`) au premier chargement : copie des anciennes clés `galsa-clients`, `galsa-procurations`, `galsa-hawafez`, `galsa-types-procuration`, `galsa-bureaux`, `galsa-capacite-classeur`, relecture et vérification de chaque id, puis SEULEMENT ensuite effacement des clés ; l'agenda `galsa_audiences` reste dans localStorage ; « امسح بيانات الديمو » (ici et dans `js/demo.js`) supprime aussi la base `galsa` ; la page reste `inert` / `aria-busy` jusqu'à `window.galsaPret`
  - **Lots de 50** (`TAILLE_LOT`) dans les 3 onglets et les résultats : compteur « ظاهر ٥٠ من ١٠٬٠٠٠ » + « عرض المزيد (٥٠) » (`majPied`, pieds `#pied-tawkilat`, `#pied-mowakelin`, `#pied-hawafez`, `#pied-resultats`) ; HTML construit en une chaîne par lot (`echapper()` obligatoire), délégation d'événements (`data-action`) ; la flèche « روح لآخر القايمة » va au bas de ce qui est affiché ; procuration enregistrée ou choisie dans la recherche montrée en tête (`epingle`) ; contenu d'un classeur construit seulement à l'ouverture
  - **Recherche sur toute la base** : index en mémoire (`creerIndex` / `majIndex` / `rechercherIndex`, textes déjà normalisés, cache `normaliseCache`) construit juste après le premier affichage, tenu à jour à chaque ajout / modification / suppression (renommage d'un client = ses procurations réindexées) ; un nombre d'au moins 4 chiffres trouve aussi un client par le début de sa carte ou de son téléphone ; lancée 300 ms après la dernière frappe (`retarder`, `DELAI_RECHERCHE`), Échap ou champ vidé = immédiat ; « لقينا ٣٢٠ نتيجة (… موكل و… توكيل) »
  - **Tables de correspondance** (`LIENS`, mises à jour élément par élément) : client → procurations, classeur → procurations et numéros pris, nom normalisé → clients (homonymes), nom → audiences, clé numéro|lettre|année|bureau → procurations (doublons), nombre d'annulées, ordres de tri gardés (un élément changé est réinséré par dichotomie) ; les fonctions pures (`compterParHafza`, `seriesPrises`, `procurationsDuClient`, `clientsDuMemeNom`…) utilisent les tables quand on leur passe `D.procurations` / `D.clients`, sinon parcourent la liste (tests)
  - **Import par paquets** de 500 lignes (`parPaquets`, `analyserImportParPaquets`) pour l'analyse et pour l'écriture, avec la barre `#progression-import` (« بنراجع / بنضيف … من … سطر ») et les boutons désactivés ; doublons et numéros pris détectés par tables (Set / Map), plus de boucles imbriquées
  - **Mesure** : `mowakelin.html?perf` (caché) → « ولّد البيانات وقيس » écrit 10 000 clients et 30 000 procurations FICTIFS dans la base séparée `galsa-perf` (la vraie base et l'agenda ne sont pas touchés, « امسح بيانات الديمو » caché), recharge et affiche : chargement, index, première recherche, ajout, ouverture d'un classeur, import de 10 000 lignes (aussi dans `window.galsaPerf`) ; « امسح بيانات التجربة » supprime `galsa-perf`. Mesuré dans le bac à sable (Chromium, sans ralentissement / CPU x4) : chargement ≈ 1,25 s / 2,4 s, première recherche (4 000 résultats) ≈ 10 ms / 30 ms, ajout ≈ 20 ms / 80 à 180 ms, ouverture d'un classeur ≈ 3 ms / 20 ms, import 10 000 lignes ≈ 0,7 s / 3,5 s ; la lecture IndexedDB de 30 000 procurations prend à elle seule ≈ 0,75 à 1 s
  - Test de l'import en local : cdnjs peut être bloqué dans le bac à sable ; servir le même `xlsx.full.min.js` 0.18.5 (paquet npm `xlsx`) via `page.route` de Playwright
- [x] **Mission 12 (demandes de l'avocat, registre Access du cabinet)** (`mowakelin.html`) :
  - **Choix du موكل dans le formulaire** par une barre de recherche (`chercherClients` sur l'index, 150 ms de délai, 30 résultats max `LIMITE_CHOIX` + « فيه … نتيجة »), chaque résultat avec الرقم القومي / الموبايل / العنوان (`detailsClient`) ; موكلين choisis en liste (`clientsChoisis`) avec retrait et un champ libre « الصفة » par lien (`p.sifatClients = { idClient: 'وصي على قاصر' }`, affiché « (…) » après le nom)
  - **Nouveaux champs du توكيل** : `p.wokala` (tableau, liste mémorisée `wokala` dans `reglages`, « أخرى… », plusieurs), `p.sifa` (base « عن نفسه » / « بصفته » + liste `sifat`), `p.nosakh` (1 par défaut, 1 à 999) ; ligne « الوكيل: … · الصفة: … · عدد النسخ: … » sur la carte ; filtres « كل الوكلاء » / « كل الصفات » (`filtrerChamps`, la صفة d'un lien compte) ; dans la recherche, l'export (avec un objet `champs` qui décrit les clés) et le modèle à télécharger ; exemples fictifs avec وكلاء inventés
  - **Import** : en-têtes Access reconnus (مسلسل، الموكل، الوكيل، رقم التوكيل، حرف، السنة، مكتب التوثيق، نوع التوكيل، النسخ، عن نفسه/بصفته ; case Oui/Non : coché = عن نفسه) ; « الوكيل » découpé sur ، , ; + (`decouperWokala`) ; même توكيل sur plusieurs lignes = plusieurs موكلين (وكلاء réunis, صفة différente → `sifatClients`) ; **sans رقم الحافظة plus d'erreur** : rangement automatique (`placerSansHafza`, à partir du dernier classeur, capacité respectée), un « مسلسل » sans classeur passe dans les notes ; nouvelles valeurs ajoutées aux listes
  - **Fichiers Access** (.accdb / .mdb) lus par mdb-reader (`chargerMdbReader`, `decrireBaseAccess`, `meilleureTableAccess`, `lignesTableAccess`) : choix de la table si plusieurs (`#choix-table-access`, la plus probable présélectionnée), fichier « front-end » (tables liées seulement) → message qui nomme le fichier de données (MSysObjects, Type 6) ; dates → AAAA-MM-JJ (UTC) ; guide `<details class="guide-access">` « من Access لـ Excel » en secours. **Testé seulement avec des copies locales des bibliothèques** (`page.route`, bundle esbuild de mdb-reader 3.2.2 + buffer) : les CDN esm.sh / jsDelivr sont bloqués dans le bac à sable, leur build navigateur reste à vérifier sur un vrai téléphone. Faux fichiers de test générés avec Jackcess (noms inventés), hors dépôt
  - **Pièces jointes** (section 6 bis de `js/mowakelin.js`) : bouton « إرفاق ملف » / « الملفات (n) » sur chaque carte de توكيل et section « الملفات المرفقة » dans la fiche du موكل ; PDF ou photo, plusieurs à la fois, limite 10 Mo par fichier (`LIMITE_PIECE`, après réduction), photos > 1 Mo réduites en JPEG 0,8, 2000 px max (`compresserImage`) ; افتح (onglet ouvert avant la lecture pour éviter le blocage ; PDF téléchargé sous son nom sur téléphone), اطبع (cadre caché sur ordinateur, ouverture sur téléphone), امسح (confirmation dans la page) ; espace utilisé affiché (`#espace-fichiers` + `navigator.storage.estimate`) ; supprimer un توكيل / موكل supprime ses pièces ; « امسح بيانات الديمو » les vide ; non exportées dans le JSON ; `privacy.html` : « الملفات اللي بترفقها … بتفضل على جهازك بس » + mdb-reader depuis esm.sh / jsDelivr
  - Mesure `?perf` après la mission : chargement ≈ 1,3 s / 2,0 s (CPU x4), première recherche 7 ms / 48 ms, ajout 44 ms / 189 ms, import 10 000 lignes ≈ 0,75 s / 4,2 s
- [x] **Mission 13 (inspirée des logiciels concurrents)** :
  - **Ordinateur (> 1024 px)** : menu latéral à droite, registre (توكيلات : un `<tbody data-id>` par توكيل = ligne + ligne de détail pièces / confirmation ; موكلين) et agenda de la démo en vrais tableaux `.tableau-bureau` (plus de colonnes, champs personnalisés en colonnes, en-têtes `position: sticky` sous l'en-tête du site), choix au rendu par `matchMedia('(min-width: 1025px)')` ; mobile inchangé (cartes). PWA installable sur ordinateur vérifiée dans Chromium (`Page.getInstallabilityErrors` vide) ; ligne « على الموبايل، أو على الكمبيوتر من Chrome أو Edge » dans le bouton d'installation de l'accueil, même texte dans le `title` du bouton de l'en-tête
  - **Champs personnalisés** (`edadat.html`, `galsa_champs` : `{ id, cible: clients | procurations | audiences, nom, type: texte | nombre | date | liste, options, masque }`, valeurs dans `element.extra[id]`) : ajouter, renommer, modifier les choix, masquer / réafficher ; **jamais supprimés, et un champ masqué garde ses valeurs** (`lireChampsFormulaire` part des valeurs existantes) ; le type ne change pas après la création ; présents dans les formulaires, cartes, fiche du موكل, tableaux ordinateur, recherche (index), filtres (« قائمة اختيارات »), export JSON (`champs_personnalises`), import (colonne reconnue par son nom exact, dates Excel comprises), modèle à télécharger, rapport جلسات
  - **الحسابات** (`hesabat.html`) : écritures `{ id, client, nature: atab | dofaa | masrouf, montant, date, mode, categorie, affaire, affaireLibelle, notes, recu }` ; **المتبقي = أتعاب متفق عليها + مصروفات − دفعات** (négatif = payé en trop, à valider avec l'avocat) ; طريقة الدفع (نقدي / تحويل / InstaPay + « أخرى… » mémorisée) et نوع المصروف (رسوم / إعلانات / صور / انتقالات + « أخرى… ») ; قضية facultative = affaire de l'agenda dont « الموكل » = le nom (clé numéro/année/tribunal), sous-totaux par قضية ; recherche dans tous les clients, soldes par lots de 50 (tableau sur ordinateur) ; **إيصال** : numéro donné au premier enregistrement d’une دفعة, nom du cabinet de `edadat.html` (rien si vide), date, client, montant, طريقة الدفع, objet, ligne de signature, **aucune mention légale** ; impression A5 du reçu seul ; résumé du mois (دفعات par طريقة, مصروفات par نوع, صافي, أتعاب du mois, المتبقي total) ; « حمّل أمثلة » (3 clients fictifs, 2 affaires ajoutées à l'agenda, 11 écritures « (مثال) », pas de doublon si recliqué)
  - **التقارير** (`taqarir.html`, lecture seule) : périodes الشهر ده / اللي فات / ٧ أيام / السنة / الكل / dates libres ; جلسات par محكمة (+ colonnes des champs perso), توكيلات par مكتب / نوع / سنة (période = date du توكيل, sans date = seulement « كل الفترات »), المتبقي à la fin de la période, دفعات et مصروفات ; 100 lignes affichées puis « عرض الكل » (toutes à l'impression) ; Excel via SheetJS (feuille RTL, valeurs brutes), sinon CSV UTF-8 avec BOM
  - Tests : `mowakelin.html?tests` 217 (dont 17 champs personnalisés), `hesabat.html?tests` 33 (`galsaTesterHesabat`), `taqarir.html?tests` 21 (`galsaTesterTaqarir`), `edadat.html?tests` 1, démo 7, calculateur 17
  - `?perf` sur `hesabat.html` et `taqarir.html` : lisent la base `galsa-perf` du registre (générée par `mowakelin.html?perf`, qui contient 20 000 clients / 40 000 توكيلات après sa mesure d'import), `hesabat` y ajoute 3 حركات fictives par client. Mesuré (Chromium bac à sable, normal / CPU x4) : الحسابات chargement ≈ 2,0 s / 2,7 s, affichage 50 ms / 250 ms, recherche 46 ms / 186 ms, ajout d'une دفعة 27 ms / 116 ms ; التقارير chargement ≈ 3,1 s / 3,4 s (lecture IndexedDB), chaque rapport ≤ 82 ms / 280 ms
  - `sw.js` en `galsa-v8` (3 pages + 4 scripts ajoutés) ; `privacy.html` : الحسابات et الإعدادات restent sur l'appareil, Excel des rapports fait sur l'appareil
