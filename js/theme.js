/* =========================================================
   Galsa — Thème clair / mode nuit (commun aux 4 pages)
   Chargé dans le <head>, AVANT le CSS : le thème est appliqué
   avant le premier affichage, donc pas de flash blanc.
   - Choix déjà enregistré (localStorage « galsa-theme ») : on l'applique.
   - Sinon : on suit le réglage du téléphone / de l'ordinateur
     (prefers-color-scheme), y compris s'il change en cours de visite.
   - Le bouton #theme-toggle de l'en-tête bascule et enregistre le choix.
   Note : la clé utilise un tiret, elle n'est donc pas effacée par le
   bouton « امسح بيانات الديمو » (qui ne vise que les clés « galsa_… »).
   ========================================================= */

(function () {
  'use strict';

  var CLE = 'galsa-theme';

  // Couleur de la barre du navigateur mobile selon le thème
  var COULEUR_BARRE = { light: '#0f766e', dark: '#0b1220' };

  // Libellé du bouton = action proposée (passer en nuit / passer en jour)
  var LIBELLE = { light: 'الوضع الليلي', dark: 'الوضع النهاري' };

  var racine = document.documentElement;
  var requeteSombre = window.matchMedia ? window.matchMedia('(prefers-color-scheme: dark)') : null;

  // Choix enregistré, ou null (stockage vide, invalide ou inaccessible)
  function lireChoix() {
    try {
      var valeur = localStorage.getItem(CLE);
      return valeur === 'light' || valeur === 'dark' ? valeur : null;
    } catch (e) {
      return null;
    }
  }

  function enregistrerChoix(theme) {
    try {
      localStorage.setItem(CLE, theme);
    } catch (e) {
      // Navigation privée ou stockage bloqué : le thème change quand même pour cette page
    }
  }

  function themeSysteme() {
    return requeteSombre && requeteSombre.matches ? 'dark' : 'light';
  }

  // Met à jour l'icône (via CSS) et le libellé accessible du bouton
  function majBouton(theme) {
    var bouton = document.getElementById('theme-toggle');
    if (bouton) bouton.setAttribute('aria-label', LIBELLE[theme]);
  }

  function appliquer(theme) {
    racine.setAttribute('data-theme', theme);
    var meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute('content', COULEUR_BARRE[theme]);
    majBouton(theme);
  }

  // 1. Tout de suite, avant le chargement du CSS
  appliquer(lireChoix() || themeSysteme());

  // 2. Si la personne n'a rien choisi, on suit les changements du système
  if (requeteSombre) {
    var surChangement = function () {
      if (!lireChoix()) appliquer(themeSysteme());
    };
    if (requeteSombre.addEventListener) requeteSombre.addEventListener('change', surChangement);
    else if (requeteSombre.addListener) requeteSombre.addListener(surChangement); // anciens Safari
  }

  // 3. Bouton de bascule, une fois la page construite
  document.addEventListener('DOMContentLoaded', function () {
    var bouton = document.getElementById('theme-toggle');
    if (!bouton) return;
    majBouton(racine.getAttribute('data-theme'));
    bouton.addEventListener('click', function () {
      var nouveau = racine.getAttribute('data-theme') === 'dark' ? 'light' : 'dark';
      appliquer(nouveau);
      enregistrerChoix(nouveau);
    });
  });
})();
