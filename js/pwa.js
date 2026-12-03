/* =========================================================
   Galsa — Application installable (commun à toutes les pages)
   Chargé dans le <head> avec « defer ».

   1. Enregistre le service worker sw.js (hors connexion).
      Chemin relatif : fonctionne dans le sous-dossier /galsa/.
      Ignoré en file:// (ouverture du fichier en local), où les
      service workers n'existent pas.
   ========================================================= */

(function () {
  'use strict';

  /* ---------------------------------------------------------
     1. Service worker
     --------------------------------------------------------- */
  if ('serviceWorker' in navigator && /^https?:$/.test(location.protocol)) {
    window.addEventListener('load', function () {
      navigator.serviceWorker.register('sw.js').catch(function () {
        // Échec (navigation privée, stockage bloqué…) : le site marche quand même en ligne
      });
    });
  }
})();
