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
- **Code commenté en français.**
- En CSS, privilégier les propriétés logiques (`margin-inline-start`, `padding-inline`, `inset-inline-end`…)
  plutôt que left/right, pour rester correct en RTL.

## Structure
```
index.html      Page d'accueil / présentation
demo.html       Démo : saisie d'un SMS/note → agenda d'audiences
calcul.html     Calculateur de délais de recours (appel, cassation)
css/style.css   Design system commun (variables, typo, boutons, cartes, formulaires)
js/index.js     Script de index.html
js/demo.js      Script de demo.html
js/calcul.js    Script de calcul.html
assets/         Images, icônes, logo
```
Règle : **un fichier JS par page**, nommé comme la page.

## Charte graphique
| Variable CSS        | Valeur    | Usage               |
|---------------------|-----------|---------------------|
| `--color-primary`   | `#1B2A41` | Bleu marine         |
| `--color-accent`    | `#C9A227` | Or                  |
| `--color-bg`        | `#F7F5F0` | Fond de page        |

Composants disponibles dans `css/style.css` : `.container`, `.btn` (`.btn-primary`, `.btn-accent`,
`.btn-outline`, `.btn-block`, `.btn-block-mobile`), `.card` (`.card-title`), `.form-group`, `.form-label`, `.form-control`,
`.form-hint`, `.badge`, `.card-accent`, utilitaires `.ltr` (dates/numéros), `.text-muted`, `.text-center`, `.stack`.

## État d'avancement
- [x] Structure du projet, CLAUDE.md, base de design (`css/style.css`)
- [x] Page d'accueil (`index.html`) — liste d'attente stockée dans localStorage, clé `galsa_waitlist`
- [x] Démo agenda (`demo.html`) — extraction par regex (section 2 de `js/demo.js`), audiences dans localStorage, clé `galsa_audiences`
- [ ] Calculateur de délais (`calcul.html`)
