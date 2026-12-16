/* =========================================================
   Galsa — Service worker (application installable, hors connexion)

   Placé à la racine du site : sa portée couvre tout le dossier,
   y compris le sous-dossier /galsa/ de GitHub Pages (chemins relatifs).

   Stratégies :
   - Pages HTML (navigation) : RÉSEAU D'ABORD, pour toujours voir la
     dernière version ; si pas de réseau → copie en cache, sinon l'accueil.
   - CSS, JS, images, manifest, polices, SheetJS (cdnjs), mdb-reader
     (esm.sh / jsDelivr, versions figées) : CACHE D'ABORD
     (rapide, hors connexion) ; s'il manque, on le télécharge et on le garde.
   - Tout le reste (POST vers Formspree, autres sites) : non intercepté.

   ⚠️ À chaque modification d'un fichier du site, INCRÉMENTER VERSION :
   le nouveau cache est créé et les anciens sont supprimés à l'activation.
   ========================================================= */

const VERSION = 'galsa-v8';
const CACHE_SITE = VERSION + '-site';        // fichiers du site, pré-chargés
const CACHE_POLICES = VERSION + '-polices';  // Google Fonts, gardées à la volée
const CACHE_LIBS = VERSION + '-libs';        // SheetJS (cdnjs), mdb-reader + buffer (esm.sh / jsDelivr)

// Fichiers pré-chargés à l'installation (chemins relatifs à sw.js)
const FICHIERS = [
  './',
  'index.html',
  'demo.html',
  'calcul.html',
  'avis.html',
  'mowakelin.html',
  'privacy.html',
  'hesabat.html',
  'taqarir.html',
  'edadat.html',
  'manifest.webmanifest',
  'css/style.css',
  'js/theme.js',
  'js/base.js',
  'js/hesabat.js',
  'js/taqarir.js',
  'js/edadat.js',
  'js/pwa.js',
  'js/index.js',
  'js/demo.js',
  'js/calcul.js',
  'js/regles.js',
  'js/avis.js',
  'js/mowakelin.js',
  'assets/favicon.svg',
  'assets/favicon-32.png',
  'assets/apple-touch-icon.png',
  'assets/icon-192.png',
  'assets/icon-512.png',
  'assets/icon-512-maskable.png'
];

const HOTES_POLICES = ['fonts.googleapis.com', 'fonts.gstatic.com'];

// Bibliothèque d'import Excel (mowakelin.html) : pré-chargée si possible,
// sans bloquer l'installation si cdnjs ne répond pas (gardée au 1er usage sinon)
const URL_SHEETJS = 'https://cdnjs.cloudflare.com/ajax/libs/xlsx/0.18.5/xlsx.full.min.js';
const HOTES_LIBS = ['cdnjs.cloudflare.com', 'esm.sh', 'cdn.jsdelivr.net'];

// Installation : pré-chargement du site, puis activation sans attendre
self.addEventListener('install', function (event) {
  event.waitUntil(
    caches.open(CACHE_SITE)
      .then(function (cache) { return cache.addAll(FICHIERS); })
      .then(function () {
        return caches.open(CACHE_LIBS)
          .then(function (cache) { return cache.add(new Request(URL_SHEETJS, { mode: 'cors' })); })
          .catch(function () { /* hors connexion ou cdnjs indisponible : ce sera au 1er usage */ });
      })
      .then(function () { return self.skipWaiting(); })
  );
});

// Activation : suppression des caches des anciennes versions
self.addEventListener('activate', function (event) {
  event.waitUntil(
    caches.keys()
      .then(function (noms) {
        return Promise.all(noms
          .filter(function (nom) { return nom.indexOf('galsa-') === 0 && nom.indexOf(VERSION + '-') !== 0; })
          .map(function (nom) { return caches.delete(nom); }));
      })
      .then(function () { return self.clients.claim(); })
  );
});

// Réseau d'abord (pages HTML)
function reseauDabord(requete) {
  return fetch(requete)
    .then(function (reponse) {
      if (reponse.ok) {
        const copie = reponse.clone();
        caches.open(CACHE_SITE).then(function (cache) { cache.put(requete, copie); });
      }
      return reponse;
    })
    .catch(function () {
      // Hors connexion : la page en cache (sans tenir compte de ?tests…), sinon l'accueil
      return caches.match(requete, { ignoreSearch: true })
        .then(function (r) { return r || caches.match('index.html'); });
    });
}

// Cache d'abord (CSS, JS, images, polices)
function cacheDabord(requete, nomCache) {
  return caches.match(requete).then(function (enCache) {
    if (enCache) return enCache;
    return fetch(requete).then(function (reponse) {
      // Réponse « opaque » (type opaque, status 0) acceptée pour la feuille Google Fonts
      if (reponse.ok || reponse.type === 'opaque') {
        const copie = reponse.clone();
        caches.open(nomCache).then(function (cache) { cache.put(requete, copie); });
      }
      return reponse;
    });
  });
}

self.addEventListener('fetch', function (event) {
  const requete = event.request;
  if (requete.method !== 'GET') return;            // envois Formspree : jamais interceptés
  const url = new URL(requete.url);

  if (url.origin === self.location.origin) {
    if (requete.mode === 'navigate') event.respondWith(reseauDabord(requete));
    else event.respondWith(cacheDabord(requete, CACHE_SITE));
  } else if (HOTES_POLICES.indexOf(url.hostname) !== -1) {
    event.respondWith(cacheDabord(requete, CACHE_POLICES));
  } else if (HOTES_LIBS.indexOf(url.hostname) !== -1) {
    event.respondWith(cacheDabord(requete, CACHE_LIBS));
  }
  // Autres domaines : comportement normal du navigateur
});

// Clic sur une notification (« جرّب التنبيه » de la démo) : ouvre ou ramène la démo
self.addEventListener('notificationclick', function (event) {
  event.notification.close();
  const cible = new URL('demo.html', self.registration.scope).href;
  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(function (fenetres) {
      for (let i = 0; i < fenetres.length; i++) {
        if (fenetres[i].url.split('?')[0] === cible && 'focus' in fenetres[i]) return fenetres[i].focus();
      }
      return self.clients.openWindow(cible);
    })
  );
});
