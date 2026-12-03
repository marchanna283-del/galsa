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
- **Pas de backend, pas de clé API.** Les données de démo sont stockées dans `localStorage`.
  Exception : deux formulaires envoient leurs données au service externe Formspree
  (https://formspree.io/f/xeagyywr), en `fetch` POST avec `Accept: application/json` :
  la liste d'attente de `index.html` et les suggestions de `avis.html`.
- **Code commenté en français.**
- En CSS, privilégier les propriétés logiques (`margin-inline-start`, `padding-inline`, `inset-inline-end`…)
  plutôt que left/right, pour rester correct en RTL.

## Structure
```
index.html      Page d'accueil / présentation
demo.html       Démo : saisie d'un SMS/note → agenda d'audiences
calcul.html     Calculateur de délais de recours (appel, cassation)
avis.html       Page « اقترح علينا » : formulaire de suggestion envoyé à Formspree
css/style.css   Design system commun (variables, typo, boutons, cartes, formulaires)
js/index.js     Script de index.html (validation + envoi fetch de la liste d'attente vers Formspree)
js/demo.js      Script de demo.html
js/calcul.js    Script de calcul.html
js/avis.js      Script de avis.html (envoi fetch vers Formspree, messages dans la page)
js/regles.js    Règles de délais (chargé avant calcul.js) — AUCUN délai inventé, null = à valider
REGLES_A_REMPLIR.md  Tableau en arabe que papa remplit ; à reporter ensuite dans js/regles.js
assets/         Images, icônes, logo
```
Règle : **un fichier JS par page**, nommé comme la page (exception : `js/regles.js`, données du calculateur).

**Règle absolue (calculateur)** : ne jamais inventer de délai légal. Une règle avec `delaiJours: null`
affiche « قيد المراجعة القانونية ». Seul un avocat remplit les valeurs et passe `statut` à `"VALIDE"`.

## Charte graphique
| Variable CSS        | Valeur    | Usage               |
|---------------------|-----------|---------------------|
| `--color-primary`   | `#1B2A41` | Bleu marine         |
| `--color-accent`    | `#C9A227` | Or                  |
| `--color-bg`        | `#F7F5F0` | Fond de page        |

Composants disponibles dans `css/style.css` : `.container`, `.btn` (`.btn-primary`, `.btn-accent`,
`.btn-outline`, `.btn-block`, `.btn-block-mobile`), `.card` (`.card-title`), `.form-group`, `.form-label`, `.form-control`,
`.form-hint`, `.badge`, `.card-accent`, utilitaires `.ltr` (dates/numéros), `.text-muted`, `.text-center`, `.stack`.

**Design retenu : bleu marine + or (ci-dessus).** Une refonte « SaaS ardoise + accent teal » a été essayée
puis annulée à la demande du porteur de projet (revert des commits d5cc649, e54bc1a, 217f712, 18dee41, 48c9e63).
Ne pas la réappliquer sans demande explicite.

## État d'avancement
- [x] Structure du projet, CLAUDE.md, base de design (`css/style.css`)
- [x] Page d'accueil (`index.html`) — liste d'attente envoyée à Formspree (source principale, arrive par mail ; `_subject` « Galsa : nouvelle inscription liste d'attente », piège `_gotcha`), copie de secours dans localStorage (clé `galsa_waitlist`) seulement après un envoi réussi
- [x] Démo agenda (`demo.html`) — extraction par regex (section 2 de `js/demo.js`), audiences dans localStorage, clé `galsa_audiences`
- [x] Calculateur de délais (`calcul.html`) — squelette prêt, toutes les règles à `null` en attente de papa ; report vendredi / fériés dans `ajusterFinDeDelai` (à valider)
- [x] Page de suggestions (`avis.html`, remplace l'ancien questionnaire WhatsApp) — nom et contact facultatifs, message obligatoire, envoi à Formspree avec champs cachés `_subject` et `_gotcha` (anti-robots) ; lien « اقترح علينا » dans le pied de page des autres pages
