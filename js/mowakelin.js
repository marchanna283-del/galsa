/* =========================================================
   Galsa — Registre des procurations (mowakelin.html)

   1. Onglets « التوكيلات » / « الموكلين » / « الحوافظ ».

   Aucune donnée ne quitte le téléphone : tout est dans localStorage.
   ========================================================= */

(function () {
  'use strict';

  /* ---------------------------------------------------------
     1. Onglets (motif ARIA « tabs » : flèches, Début, Fin)
     --------------------------------------------------------- */

  const onglets = Array.prototype.slice.call(document.querySelectorAll('[role="tab"]'));

  function activerOnglet(onglet, donnerFocus) {
    onglets.forEach(function (o) {
      const actif = o === onglet;
      o.setAttribute('aria-selected', String(actif));
      o.tabIndex = actif ? 0 : -1;
      document.getElementById(o.getAttribute('aria-controls')).hidden = !actif;
    });
    if (donnerFocus) onglet.focus();
  }

  onglets.forEach(function (onglet, i) {
    onglet.addEventListener('click', function () { activerOnglet(onglet, false); });
    onglet.addEventListener('keydown', function (e) {
      // En RTL, la flèche gauche mène à l'onglet suivant
      let cible = null;
      if (e.key === 'ArrowLeft') cible = onglets[(i + 1) % onglets.length];
      else if (e.key === 'ArrowRight') cible = onglets[(i - 1 + onglets.length) % onglets.length];
      else if (e.key === 'Home') cible = onglets[0];
      else if (e.key === 'End') cible = onglets[onglets.length - 1];
      if (cible) { e.preventDefault(); activerOnglet(cible, true); }
    });
  });
})();
