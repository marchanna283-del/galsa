/* =========================================================
   Galsa — Application installable (commun à toutes les pages)
   Chargé dans le <head> avec « defer ».

   1. Enregistre le service worker sw.js (hors connexion).
      Chemin relatif : fonctionne dans le sous-dossier /galsa/.
      Ignoré en file:// (ouverture du fichier en local), où les
      service workers n'existent pas.
   2. Boutons « نزّل التطبيق » (tous les éléments [data-install]) :
      - Android / Chrome : installation native (beforeinstallprompt) ;
      - iPhone / iPad : petit guide en 3 étapes DANS la page ;
      - cachés si l'application est déjà installée (mode standalone)
        ou si le navigateur ne permet pas l'installation.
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

  /* ---------------------------------------------------------
     2. Installation
     --------------------------------------------------------- */
  const boutons = document.querySelectorAll('[data-install]');
  const requeteStandalone = window.matchMedia ? window.matchMedia('(display-mode: standalone)') : null;

  // Application déjà ouverte depuis l'écran d'accueil ?
  function estInstallee() {
    return (requeteStandalone && requeteStandalone.matches) || window.navigator.standalone === true;
  }

  // iPhone, iPod, iPad (l'iPad récent se présente comme un Mac tactile)
  const estIOS = /iphone|ipad|ipod/i.test(navigator.userAgent) ||
    (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);

  // Lu par demo.js (bouton « جرّب التنبيه ») pour adapter son message
  window.galsaPWA = { estIOS: estIOS, estInstallee: estInstallee };

  let invite = null;          // événement beforeinstallprompt mis de côté
  let guide = null;           // panneau du guide iPhone (créé à la demande)
  let dernierBouton = null;   // pour rendre le focus à la fermeture du guide

  function afficherBoutons(visible) {
    boutons.forEach(function (b) { b.hidden = !visible; });
  }

  function creer(tag, classe, texte) {
    const n = document.createElement(tag);
    if (classe) n.className = classe;
    if (texte !== undefined) n.textContent = texte;
    return n;
  }

  // Guide iPhone : construit une seule fois, inséré à la fin de la page
  function construireGuide() {
    guide = creer('div', 'install-guide');
    guide.setAttribute('role', 'dialog');
    guide.setAttribute('aria-labelledby', 'install-guide-titre');
    guide.tabIndex = -1;
    guide.hidden = true;

    const titre = creer('h2', null, 'نزّل جلسة على الآيفون');
    titre.id = 'install-guide-titre';
    guide.appendChild(titre);

    const etapes = creer('ol');
    etapes.appendChild(creer('li', null, 'افتح الموقع من Safari'));
    const partage = creer('li', null, 'دوس على زرار المشاركة ');
    // Icône « partager » d'iOS (carré + flèche vers le haut)
    partage.insertAdjacentHTML('beforeend', '<svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3.5v11M8 7.5l4-4 4 4"/><path d="M8.5 10.5H6.5a1 1 0 0 0-1 1v8a1 1 0 0 0 1 1h11a1 1 0 0 0 1-1v-8a1 1 0 0 0-1-1h-2"/></svg>');
    etapes.appendChild(partage);
    etapes.appendChild(creer('li', null, 'اختار «إضافة إلى الشاشة الرئيسية»'));
    guide.appendChild(etapes);

    const fermer = creer('button', 'btn btn-primary btn-block', 'تمام');
    fermer.type = 'button';
    fermer.addEventListener('click', fermerGuide);
    guide.appendChild(fermer);

    guide.addEventListener('keydown', function (e) {
      if (e.key === 'Escape') fermerGuide();
    });
    document.body.appendChild(guide);
  }

  function ouvrirGuide() {
    if (!guide) construireGuide();
    guide.hidden = false;
    guide.focus();
  }

  function fermerGuide() {
    if (!guide || guide.hidden) return;
    guide.hidden = true;
    if (dernierBouton && !dernierBouton.hidden) dernierBouton.focus();
  }

  if (boutons.length && !estInstallee()) {
    // iPhone : pas d'installation automatique, le guide est toujours proposé
    if (estIOS) afficherBoutons(true);

    // Android / Chrome : le navigateur signale que l'installation est possible
    window.addEventListener('beforeinstallprompt', function (e) {
      e.preventDefault();       // on remplace la petite barre de Chrome par nos boutons
      invite = e;
      afficherBoutons(true);
    });

    boutons.forEach(function (b) {
      b.addEventListener('click', function () {
        dernierBouton = b;
        if (invite) {
          invite.prompt();
          invite.userChoice.finally(function () {
            // L'invitation ne sert qu'une fois ; Chrome en renverra une si besoin
            invite = null;
            afficherBoutons(estIOS);
          });
        } else if (estIOS) {
          ouvrirGuide();
        }
      });
    });
  }

  // Installée pendant la visite, ou ouverte en mode application : plus de boutons
  window.addEventListener('appinstalled', function () {
    invite = null;
    afficherBoutons(false);
    fermerGuide();
  });
  if (requeteStandalone && requeteStandalone.addEventListener) {
    requeteStandalone.addEventListener('change', function () {
      if (estInstallee()) afficherBoutons(false);
    });
  }
})();
