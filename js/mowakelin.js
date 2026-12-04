/* =========================================================
   Galsa — Registre des procurations (mowakelin.html)

   1. Données : IndexedDB (base « galsa »), copie en mémoire ; migration
      depuis les anciennes clés localStorage « galsa- ».
   2. Outils : chiffres arabes / occidentaux, libellés lisibles.
   3. Onglets « التوكيلات » / « الموكلين » / « الحوافظ ».
   4. Formulaire « إضافة توكيل » (ajout et modification), création
      rapide d'un client, types de procuration personnalisés mémorisés.
   5. Liste des procurations : filtre الكل / ساري / ملغي, boutons
      تعديل, « علّم كملغي » / « رجّعه ساري », suppression confirmée
      dans la page (jamais de confirm()).
   6. Clients : fiche (الاسم، العنوان، الموبايل، رقم البطاقة) avec ses
      procurations et ses audiences de l'agenda de la démo (champ الموكل).
      Homonymes permis (client = id interne) : nom suivi de la carte ou du
      téléphone partout, choix « ده نفس الموكل » / « موكل تاني ».
   7. Classeurs (الحوافظ) : capacité réglable (100 par défaut), remplissage,
      alertes à 90 % et 100 %, classeur suivant suggéré s'il est plein.
      Classeurs = entités (numéro unique, capacité propre, nom), création
      sur place depuis le formulaire, migration des numéros déjà utilisés.
   8. Recherche unique (nom, numéro, lettre, année, classeur, bureau),
      chiffres arabes ou occidentaux, sans tenir compte de أ/إ/ا, ة/ه, ى/ي.
   9. Démo : « حمّل أمثلة » (données FICTIVES), « صدّر بياناتك » (JSON),
      « امسح بيانات الديمو » (même effacement que demo.html).
  10. Tests : console → galsaTesterMowakelin(), ou mowakelin.html?tests
  11. Import Excel / CSV (SheetJS depuis cdnjs) : colonnes reconnues,
      écran de vérification, doublons, modèle .xlsx à télécharger.
  12. Coller une liste (tabulations, CSV, « - », « , », « ، »).
  13. Grande échelle : listes par lots de 50, index de recherche et tables
      de correspondance en mémoire ; mesure cachée : mowakelin.html?perf.

   Aucune donnée ne quitte le téléphone. Le dépôt est public :
   uniquement des données FICTIVES dans ce fichier.
   ========================================================= */

(function () {
  'use strict';

  /* ---------------------------------------------------------
     1. Stockage : IndexedDB (base « galsa »), copie en mémoire
     ---------------------------------------------------------
     - Au chargement, tout est lu UNE fois dans IndexedDB vers la mémoire (D).
       Ensuite la page lit la mémoire (rapide, synchrone).
     - Chaque modification met à jour la mémoire puis écrit SEULEMENT
       l'élément modifié dans IndexedDB (jamais toute la base). Les écritures
       d'un même instant partent dans une seule transaction.
     - Migration : les anciennes clés localStorage (CLES) sont copiées dans
       IndexedDB, les nombres vérifiés, et seulement ensuite effacées.
     - L'agenda de la démo (galsa_audiences) reste dans localStorage.
     Si une clé localStorage est ajoutée, l'ajouter aussi à CLES_REGISTRE
     dans js/demo.js (bouton « امسح بيانات الديمو », qui efface aussi la base).
     --------------------------------------------------------- */

  // Anciennes clés localStorage (lues seulement pour la migration)
  const CLES = {
    clients: 'galsa-clients',              // [{ id, nom, adresse, mobile, carte }]
    procurations: 'galsa-procurations',    // [{ id, numero, lettre, annee, date, type, bureau, clients: [id], hafza, serie, notes, annule }]
    types: 'galsa-types-procuration',      // types personnalisés ajoutés par l'avocat
    bureaux: 'galsa-bureaux',              // bureaux de notariat saisis (liste de choix)
    capacite: 'galsa-capacite-classeur',   // capacité globale (classeurs sans capacité propre)
    hawafez: 'galsa-hawafez'               // [{ id, numero, capacite (null = globale), nom }]
  };

  const NOM_BASE = 'galsa';
  const VERSION_BASE = 1;
  const MAGASINS = ['clients', 'procurations', 'hawafez'];   // un élément = un enregistrement (clé : id)
  // + magasin « reglages » : { cle: 'types' | 'bureaux' | 'capacite', valeur }

  // Mémoire : listes dans l'ordre d'ajout + accès par id
  const D = {
    clients: [], procurations: [], hawafez: [],
    types: [], bureaux: [], capacite: null,
    parId: { clients: new Map(), procurations: new Map(), hawafez: new Map() },
    base: null,          // IDBDatabase (null : pas d'IndexedDB, mémoire seule)
    erreurEcriture: false
  };

  // Lecture localStorage protégée (agenda de la démo, migration)
  function lire(cle, parDefaut, stockage) {
    try {
      const valeur = JSON.parse((stockage || localStorage).getItem(cle));
      return valeur === null ? parDefaut : valeur;
    } catch (e) {
      return parDefaut;
    }
  }

  function lireListe(cle, stockage) {
    const liste = lire(cle, [], stockage);
    return Array.isArray(liste) ? liste : [];
  }

  /* --- IndexedDB : petites fonctions maison (promesses) --- */

  function ouvrirBase(nom) {
    return new Promise(function (ok, ko) {
      if (!window.indexedDB) { ko(new Error('indexedDB')); return; }
      const req = indexedDB.open(nom, VERSION_BASE);
      req.onupgradeneeded = function () {
        const db = req.result;
        MAGASINS.forEach(function (m) { if (!db.objectStoreNames.contains(m)) db.createObjectStore(m, { keyPath: 'id' }); });
        if (!db.objectStoreNames.contains('reglages')) db.createObjectStore('reglages', { keyPath: 'cle' });
      };
      req.onsuccess = function () {
        const db = req.result;
        // Effacement demandé par une autre page (demo.html) : on libère la base
        db.onversionchange = function () { db.close(); };
        ok(db);
      };
      req.onerror = function () { ko(req.error); };
      req.onblocked = function () { ko(new Error('bloquée')); };
    });
  }

  function finTransaction(tx) {
    return new Promise(function (ok, ko) {
      tx.oncomplete = function () { ok(); };
      tx.onerror = function () { ko(tx.error); };
      tx.onabort = function () { ko(tx.error || new Error('abandon')); };
    });
  }

  function lireMagasin(db, magasin) {
    return new Promise(function (ok, ko) {
      const req = db.transaction(magasin, 'readonly').objectStore(magasin).getAll();
      req.onsuccess = function () { ok(req.result || []); };
      req.onerror = function () { ko(req.error); };
    });
  }

  function compterMagasin(db, magasin) {
    return new Promise(function (ok, ko) {
      const req = db.transaction(magasin, 'readonly').objectStore(magasin).count();
      req.onsuccess = function () { ok(req.result); };
      req.onerror = function () { ko(req.error); };
    });
  }

  function supprimerBase(nom) {
    return new Promise(function (ok) {
      if (!window.indexedDB) { ok(); return; }
      const req = indexedDB.deleteDatabase(nom);
      req.onsuccess = req.onerror = req.onblocked = function () { ok(); };
    });
  }

  /* --- File d'écriture : un élément modifié = une opération --- */

  let fileEcriture = [];
  let ecritures = Promise.resolve();   // dernière transaction (pour attendreEcritures)

  function planifier(op) {
    if (!D.base) return;
    if (!fileEcriture.length) queueMicrotask(viderFile);
    fileEcriture.push(op);
  }

  function viderFile() {
    const ops = fileEcriture;
    fileEcriture = [];
    if (!ops.length || !D.base) return;
    const tx = D.base.transaction(MAGASINS.concat('reglages'), 'readwrite');
    ops.forEach(function (op) {
      const store = tx.objectStore(op.magasin);
      if (op.type === 'mettre') store.put(op.valeur);
      else if (op.type === 'retirer') store.delete(op.id);
      else if (op.type === 'vider') store.clear();
    });
    ecritures = ecritures.then(function () { return finTransaction(tx); }).catch(function () {
      D.erreurEcriture = true;
      afficherAlerteStockage();
    });
  }

  // Promesse résolue quand toutes les écritures sont sur le disque
  function attendreEcritures() {
    viderFile();
    return ecritures;
  }

  /* --- Accès en mémoire (lecture seule : ne jamais modifier ces tableaux) --- */

  const lireClients = function () { return D.clients; };
  const lireProcurations = function () { return D.procurations; };
  const lireHawafez = function () { return D.hawafez; };
  const trouverParId = function (magasin, id) { return D.parId[magasin].get(id) || null; };

  // Écouteurs appelés à chaque changement (index de recherche, tables de liens)
  const surChangement = [];
  function signaler(magasin, ancien, nouveau) {
    surChangement.forEach(function (f) { f(magasin, ancien, nouveau); });
  }

  // Ajoute ou remplace un élément (même id) ; retourne l'élément
  function mettreElement(magasin, obj) {
    const ancien = D.parId[magasin].get(obj.id) || null;
    if (ancien) D[magasin][D[magasin].indexOf(ancien)] = obj;
    else D[magasin].push(obj);
    D.parId[magasin].set(obj.id, obj);
    planifier({ type: 'mettre', magasin: magasin, valeur: obj });
    signaler(magasin, ancien, obj);
    return obj;
  }

  function mettreElements(magasin, objs) {
    objs.forEach(function (o) { mettreElement(magasin, o); });
  }

  function retirerElement(magasin, id) {
    const ancien = D.parId[magasin].get(id);
    if (!ancien) return;
    D[magasin].splice(D[magasin].indexOf(ancien), 1);
    D.parId[magasin].delete(id);
    planifier({ type: 'retirer', magasin: magasin, id: id });
    signaler(magasin, ancien, null);
  }

  // Réglages (petites valeurs) : types, bureaux, capacité
  function ecrireReglage(cle, valeur) {
    D[cle] = valeur;
    planifier({ type: 'mettre', magasin: 'reglages', valeur: { cle: cle, valeur: valeur } });
    signaler('reglages', null, null);
    return true;
  }

  // Remplit la mémoire (chargement, effacement, base de test)
  function chargerMemoire(donnees) {
    MAGASINS.forEach(function (m) {
      D[m] = (donnees[m] || []).slice();
      D.parId[m] = new Map(D[m].map(function (x) { return [x.id, x]; }));
    });
    D.types = donnees.types || [];
    D.bureaux = donnees.bureaux || [];
    D.capacite = donnees.capacite == null ? null : donnees.capacite;
    signaler('tout', null, null);
  }

  // Efface clients, procurations, classeurs et réglages (mémoire + base)
  function viderRegistre() {
    MAGASINS.concat('reglages').forEach(function (m) { planifier({ type: 'vider', magasin: m }); });
    chargerMemoire({});
  }

  /* --- Migration localStorage → IndexedDB (testée, aucune perte) ---
     1. lit les anciennes clés ; 2. les écrit dans la base (une transaction) ;
     3. relit les nombres dans la base ; 4. si tout est là, efface les clés.
     En cas d'écart ou d'erreur : les clés restent (on réessaiera). */
  function migrerDepuisLocalStorage(db, stockage) {
    stockage = stockage || localStorage;
    let presentes = [];
    try { presentes = Object.keys(CLES).filter(function (k) { return stockage.getItem(CLES[k]) !== null; }); } catch (e) { presentes = []; }
    if (!presentes.length) return Promise.resolve({ migre: false });

    const anciens = {};
    MAGASINS.forEach(function (m) {
      // Ids uniques (une ancienne donnée sans id en reçoit un)
      const parId = new Map();
      lireListe(CLES[m], stockage).forEach(function (x) {
        if (!x || typeof x !== 'object') return;
        const o = x.id ? x : Object.assign({ id: nouvelId(m.charAt(0)) }, x);
        parId.set(o.id, o);
      });
      anciens[m] = Array.from(parId.values());
    });
    const types = lireListe(CLES.types, stockage);
    const bureaux = lireListe(CLES.bureaux, stockage);
    const capacite = lire(CLES.capacite, null, stockage);

    // Ce qui est déjà dans la base (migration interrompue) n'est pas écrasé
    return Promise.all(MAGASINS.map(function (m) { return compterMagasin(db, m); })).then(function (avant) {
      const tx = db.transaction(MAGASINS.concat('reglages'), 'readwrite');
      MAGASINS.forEach(function (m) {
        const store = tx.objectStore(m);
        anciens[m].forEach(function (x) { store.put(x); });
      });
      const r = tx.objectStore('reglages');
      if (types.length) r.put({ cle: 'types', valeur: types });
      if (bureaux.length) r.put({ cle: 'bureaux', valeur: bureaux });
      if (capacite != null) r.put({ cle: 'capacite', valeur: capacite });
      return finTransaction(tx).then(function () {
        return Promise.all(MAGASINS.map(function (m) { return lireMagasin(db, m); }));
      }).then(function (relus) {
        // Vérification : chaque ancien id est bien dans la base
        const ok = MAGASINS.every(function (m, i) {
          const ids = new Set(relus[i].map(function (x) { return x.id; }));
          return relus[i].length >= anciens[m].length && anciens[m].every(function (x) { return ids.has(x.id); });
        });
        const bilan = { migre: ok, clients: anciens.clients.length, procurations: anciens.procurations.length, hawafez: anciens.hawafez.length, dejaLa: avant };
        if (ok) presentes.forEach(function (k) { try { stockage.removeItem(CLES[k]); } catch (e) { /* rien */ } });
        return bilan;
      });
    });
  }

  // Ouvre la base, migre si besoin, charge tout en mémoire
  function chargerBase(nom, stockage) {
    return ouvrirBase(nom).then(function (db) {
      D.base = db;
      return migrerDepuisLocalStorage(db, stockage).then(function () {
        return Promise.all(MAGASINS.concat('reglages').map(function (m) { return lireMagasin(db, m); }));
      }).then(function (r) {
        const reglages = {};
        r[3].forEach(function (x) { reglages[x.cle] = x.valeur; });
        chargerMemoire({ clients: r[0], procurations: r[1], hawafez: r[2], types: reglages.types, bureaux: reglages.bureaux, capacite: reglages.capacite });
      });
    }).catch(function () {
      // Pas d'IndexedDB : on montre les anciennes données sans rien effacer
      D.base = null;
      chargerMemoire({
        clients: lireListe(CLES.clients, stockage), procurations: lireListe(CLES.procurations, stockage), hawafez: lireListe(CLES.hawafez, stockage),
        types: lireListe(CLES.types, stockage), bureaux: lireListe(CLES.bureaux, stockage), capacite: lire(CLES.capacite, null, stockage)
      });
      D.erreurEcriture = true;
    });
  }

  // Ids croissants dans le temps (l'ordre des clés = l'ordre d'ajout)
  let compteurId = 0;
  function nouvelId(prefixe) {
    compteurId = (compteurId + 1) % 1679616;
    return prefixe + Date.now().toString(36) + compteurId.toString(36).padStart(4, '0') + Math.random().toString(36).slice(2, 5);
  }

  /* ---------------------------------------------------------
     2. Outils : chiffres et libellés
     --------------------------------------------------------- */

  // Chiffres arabes-indiens (٠-٩) et persans (۰-۹) → chiffres occidentaux
  function chiffresOccidentaux(texte) {
    return String(texte == null ? '' : texte)
      .replace(/[٠-٩]/g, function (c) { return String(c.charCodeAt(0) - 0x0660); })
      .replace(/[۰-۹]/g, function (c) { return String(c.charCodeAt(0) - 0x06F0); });
  }

  // Texte comparable : chiffres occidentaux, sans tachkil ni tatweel,
  // أ/إ/آ/ٱ → ا, ة → ه, ى → ي, espaces simples, minuscules (latin)
  function normaliserTexte(texte) {
    return chiffresOccidentaux(texte)
      .replace(/[\u064B-\u065F\u0670]/g, '')     // tachkil
      .replace(/\u0640/g, '')                      // tatweel
      .replace(/[أإآٱ]/g, 'ا')
      .replace(/ة/g, 'ه')
      .replace(/ى/g, 'ي')
      .replace(/\s+/g, ' ')
      .trim()
      .toLowerCase();
  }

  // Chiffres occidentaux → chiffres arabes (affichage)
  function enChiffresArabes(valeur) {
    return String(valeur).replace(/\d/g, function (d) { return '٠١٢٣٤٥٦٧٨٩'[d]; });
  }

  // Chiffres seuls, zéros initiaux gardés (téléphone, carte d'identité)
  function chiffresSeuls(valeur) {
    return chiffresOccidentaux(valeur).replace(/\D/g, '');
  }

  // Champ « chiffres uniquement » : on retire tout le reste (espaces, lettres…)
  function nombreSaisi(valeur) {
    return chiffresOccidentaux(valeur).replace(/\D/g, '').replace(/^0+(?=\d)/, '');
  }

  // « 2026-12-03 » → « ٣/١٢/٢٠٢٦ »
  function dateLisible(iso) {
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso || '');
    if (!m) return '';
    return enChiffresArabes(parseInt(m[3], 10) + '/' + parseInt(m[2], 10) + '/' + m[1]);
  }

  // « توكيل رقم ١٢٣٤ حرف أ لسنة ٢٠٢٦ »
  function titreProcuration(p) {
    return 'توكيل رقم ' + enChiffresArabes(p.numero) + ' حرف ' + p.lettre + ' لسنة ' + enChiffresArabes(p.annee);
  }

  // « سيدي جابر » → « مكتب توثيق سيدي جابر » ; un nom déjà complet reste tel quel
  function libelleBureau(bureau) {
    const b = String(bureau || '').trim();
    if (!b) return '';
    return /^مكتب/.test(b) ? b : 'مكتب توثيق ' + b;
  }

  function libelleHafza(numero) {
    return 'الحافظة رقم ' + enChiffresArabes(numero);
  }

  // « الحافظة رقم ٧، رقم ٢٣ » : le classeur et la place de la procuration dedans
  function libellePlace(p) {
    return libelleHafza(p.hafza) + (p.serie ? '، رقم ' + enChiffresArabes(p.serie) : '');
  }

  // Client par id : table de la base si on passe la liste de la base, sinon recherche (tests)
  function clientParId(id, clients) {
    if (clients === D.clients) return D.parId.clients.get(id) || null;
    return clients.find(function (x) { return x.id === id; }) || null;
  }

  // Noms des clients d'une procuration, dans l'ordre choisi
  function nomsClients(p, clients) {
    return (p.clients || [])
      .map(function (id) { const c = clientParId(id, clients); return c ? c.nom : null; })
      .filter(Boolean);
  }

  // Texte saisi → HTML sûr (les listes sont construites en une chaîne par lot)
  function echapper(texte) {
    return String(texte == null ? '' : texte).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }

  // 10000 → « ١٠٬٠٠٠ » (séparateur de milliers arabe)
  function nombreLisible(n) {
    return enChiffresArabes(String(n).replace(/\B(?=(\d{3})+(?!\d))/g, '٬'));
  }

  // « فلان الفلاني · بطاقة ٢٩٠… » ou « فلان الفلاني · ٠١٠… » : distingue les homonymes
  function libelleClient(c) {
    if (c.carte) return c.nom + ' · بطاقة ' + enChiffresArabes(c.carte);
    if (c.mobile) return c.nom + ' · ' + enChiffresArabes(c.mobile);
    return c.nom;
  }

  // Libellés des clients d'une procuration (affichage)
  function libellesClients(p, clients) {
    return (p.clients || [])
      .map(function (id) { return clientParId(id, clients); })
      .filter(Boolean)
      .map(libelleClient);
  }

  // Ligne « عام قضايا · مكتب توثيق ... · الحافظة رقم ٧ · بتاريخ ... »
  // (point médian plutôt que tiret cadratin, règle de la charte)
  function ligneMeta(p) {
    return [p.type, libelleBureau(p.bureau), libellePlace(p), p.date ? 'بتاريخ ' + dateLisible(p.date) : '']
      .filter(Boolean).join(' · ');
  }

  // Création d'un élément avec classe et texte (innerHTML seulement avec echapper())
  function creer(tag, classe, texte) {
    const e = document.createElement(tag);
    if (classe) e.className = classe;
    if (texte != null) e.textContent = texte;
    return e;
  }

  const ICONE_PERSONNES = '<svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><circle cx="9" cy="8" r="3.5"/><path d="M2.5 20a6.5 6.5 0 0 1 13 0"/><path d="M16 4.8a3.5 3.5 0 0 1 0 6.4M18.5 14.2a6.5 6.5 0 0 1 3 5.8"/></svg>';

  /* ---------------------------------------------------------
     3. Onglets (motif ARIA « tabs » : flèches, Début, Fin)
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
    majDefile();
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

  /* ---------------------------------------------------------
     4. Formulaire « إضافة توكيل »
     --------------------------------------------------------- */

  const TYPES_DE_BASE = ['عام قضايا', 'خاص', 'عام'];
  const LETTRES = 'أ ب ت ث ج ح خ د ذ ر ز س ش ص ض ط ظ ع غ ف ق ك ل م ن ه و ي'.split(' ');

  const el = {
    btnAjout: document.getElementById('btn-ajout-tawkil'),
    carte: document.getElementById('carte-tawkil'),
    titreForm: document.getElementById('titre-form-tawkil'),
    form: document.getElementById('form-tawkil'),
    lettres: document.getElementById('lettres'),
    type: document.getElementById('t-type'),
    choixClients: document.getElementById('choix-clients'),
    choixClientsVide: document.getElementById('choix-clients-vide'),
    btnNouveauClient: document.getElementById('btn-nouveau-client'),
    nouveauClient: document.getElementById('nouveau-client'),
    ncNom: document.getElementById('nc-nom'),
    ncAdresse: document.getElementById('nc-adresse'),
    ncMobile: document.getElementById('nc-mobile'),
    ncCarte: document.getElementById('nc-carte'),
    ncErreur: document.getElementById('nc-erreur'),
    ncHomonyme: document.getElementById('nc-homonyme'),
    ncAjouter: document.getElementById('nc-ajouter'),
    erreur: document.getElementById('erreur-tawkil'),
    hafza: document.getElementById('t-hafza'),
    serie: document.getElementById('t-serie'),
    serieAide: document.getElementById('t-serie-aide'),
    avert: document.getElementById('avert-hafza'),
    avertTexte: document.getElementById('avert-hafza-texte'),
    btnSuggeree: document.getElementById('btn-hafza-suggeree'),
    nouvelleHafza: document.getElementById('nouvelle-hafza'),
    nhNumero: document.getElementById('nh-numero'),
    nhCapacite: document.getElementById('nh-capacite'),
    nhNom: document.getElementById('nh-nom'),
    nhErreur: document.getElementById('nh-erreur'),
    nhAjouter: document.getElementById('nh-ajouter'),
    nhAnnuler: document.getElementById('nh-annuler'),
    btnSauver: document.getElementById('btn-sauver-tawkil'),
    btnAnnuler: document.getElementById('btn-annuler-tawkil'),
    liste: document.getElementById('liste-tawkilat'),
    pied: document.getElementById('pied-tawkilat'),
    vide: document.getElementById('vide-tawkilat'),
    filtres: Array.prototype.slice.call(document.querySelectorAll('[data-filtre]'))
  };

  let idEdition = null;    // id de la procuration en cours de modification (null = ajout)
  let placeOrigine = null; // { hafza, serie } de la procuration modifiée (pour la remettre)

  LETTRES.forEach(function (l) {
    const o = document.createElement('option');
    o.value = l;
    el.lettres.appendChild(o);
  });

  /* --- Listes de choix : نوع التوكيل et مكتب التوثيق ---
     Valeurs de base + valeurs ajoutées par l'avocat (réglages « types » / « bureaux »).
     « أخرى… » ouvre un champ : la nouvelle valeur est ajoutée pour
     toujours à la liste, sans doublon, puis sélectionnée.
     Doublon = même texte sans tenir compte de أ/إ/ا, ة/ه, ى/ي ni des espaces. */

  // Clé de comparaison des listes de choix
  function cleComparaison(texte) {
    return normaliseCache(texte).replace(/\s+/g, '');
  }

  // Normalisation gardée en mémoire : un même texte (nom, bureau, type) n'est
  // normalisé qu'une fois (index de recherche, tables, listes de choix)
  const cacheNormalise = new Map();
  function normaliseCache(texte) {
    const t = String(texte == null ? '' : texte);
    let n = cacheNormalise.get(t);
    if (n === undefined) {
      n = normaliserTexte(t);
      if (cacheNormalise.size > 200000) cacheNormalise.clear();
      cacheNormalise.set(t, n);
    }
    return n;
  }

  function textePropre(texte) {
    return String(texte == null ? '' : texte).trim().replace(/\s+/g, ' ');
  }

  // Ajoute une valeur sans doublon (fonction pure, testée)
  // → { liste, valeur (orthographe déjà enregistrée si doublon), ajoute }
  function ajouterSansDoublon(liste, valeur, cleFn) {
    const v = textePropre(valeur);
    const k = cleFn(v);
    const existant = liste.find(function (x) { return cleFn(x) === k; });
    if (existant) return { liste: liste, valeur: existant, ajoute: false };
    return { liste: liste.concat(v), valeur: v, ajoute: true };
  }

  // Migration (fonction pure, testée) : valeurs utilisées par les procurations
  // ajoutées à la liste personnelle si elles n'y sont pas (ni dans la base)
  function migrerListe(perso, base, procurations, champ, cleFn) {
    let tout = base.slice();
    perso.forEach(function (v) { tout = ajouterSansDoublon(tout, v, cleFn).liste; });
    const ajouts = [];
    const vues = new Set();   // chaque valeur brute n'est examinée qu'une fois
    procurations.forEach(function (p) {
      if (vues.has(p[champ])) return;
      vues.add(p[champ]);
      if (!textePropre(p[champ])) return;
      const r = ajouterSansDoublon(tout, p[champ], cleFn);
      if (r.ajoute) { tout = r.liste; ajouts.push(r.valeur); }
    });
    return { liste: perso.concat(ajouts), ajoutes: ajouts.length };
  }

  // Nombre de procurations qui utilisent une valeur
  function usageValeur(valeur, procurations, champ, cleFn) {
    return usagesListe(procurations, champ, cleFn).get(cleFn(valeur)) || 0;
  }

  // Nombre d'usages de toutes les valeurs en un passage : Map clé → nombre
  // (chaque valeur brute n'est normalisée qu'une fois)
  function usagesListe(procurations, champ, cleFn) {
    const brutes = new Map();
    procurations.forEach(function (p) { const v = p[champ]; brutes.set(v, (brutes.get(v) || 0) + 1); });
    const usages = new Map();
    brutes.forEach(function (n, v) {
      if (!textePropre(v)) return;
      const k = cleFn(v);
      usages.set(k, (usages.get(k) || 0) + n);
    });
    return usages;
  }

  const AUTRE = '__autre';
  const LISTES = {
    type: { cle: 'types', base: TYPES_DE_BASE, champ: 'type', cleFn: cleComparaison, vide: null },
    // « سيدي جابر » = « مكتب توثيق سيدي جابر » (comparés avec le libellé complet)
    bureau: { cle: 'bureaux', base: [], champ: 'bureau', cleFn: cleBureau, vide: 'اختار المكتب' }
  };

  const cacheCleBureau = new Map();   // peu de bureaux différents : clé calculée une fois
  function cleBureau(bureau) {
    let k = cacheCleBureau.get(bureau);
    if (k === undefined) {
      k = cleComparaison(libelleBureau(bureau));
      if (cacheCleBureau.size > 50000) cacheCleBureau.clear();
      cacheCleBureau.set(bureau, k);
    }
    return k;
  }

  // Base + valeurs ajoutées, sans doublon, dans l'ordre d'ajout
  function valeursListe(nom) {
    const L = LISTES[nom];
    let tout = L.base.slice();
    D[L.cle].forEach(function (v) { if (textePropre(v)) tout = ajouterSansDoublon(tout, v, L.cleFn).liste; });
    return tout;
  }

  // Mémorise une valeur ; retourne l'orthographe enregistrée (existante si doublon)
  function memoriser(nom, valeur) {
    const L = LISTES[nom];
    if (!textePropre(valeur)) return '';
    const r = ajouterSansDoublon(valeursListe(nom), valeur, L.cleFn);
    if (r.ajoute) ecrireReglage(L.cle, D[L.cle].concat(r.valeur));
    return r.valeur;
  }

  function memoriserType(type) { return memoriser('type', type); }
  function memoriserBureau(bureau) { return memoriser('bureau', bureau); }

  // Valeurs utilisées par d'anciennes procurations : ajoutées aux listes
  function assurerListes() {
    const procurations = lireProcurations();
    Object.keys(LISTES).forEach(function (nom) {
      const L = LISTES[nom];
      const r = migrerListe(D[L.cle], L.base, procurations, L.champ, L.cleFn);
      if (r.ajoutes) ecrireReglage(L.cle, r.liste);
    });
  }

  // Liste déroulante + champ « أخرى… » d'une liste de choix
  function controleListe(nom, prefixe) {
    const L = LISTES[nom];
    const c = {
      select: document.getElementById(prefixe),
      zone: document.getElementById(prefixe + '-zone'),
      champ: document.getElementById(prefixe + '-autre'),
      bouton: document.getElementById(prefixe + '-ajouter'),
      message: document.getElementById(prefixe + '-message')
    };

    function message(texte, erreur) {
      c.message.textContent = texte;
      c.message.classList.toggle('is-erreur', !!erreur);
      c.message.hidden = !texte;
    }

    function basculerZone(ouvrir) {
      c.zone.hidden = !ouvrir;
      if (ouvrir) { c.champ.value = ''; c.champ.focus(); }
    }

    // valeur : à sélectionner (équivalente acceptée) ; absente de la liste = gardée quand même
    c.remplir = function (valeur) {
      const valeurs = valeursListe(nom);
      c.select.textContent = '';
      if (L.vide) c.select.appendChild(new Option(L.vide, ''));
      valeurs.forEach(function (v) { c.select.appendChild(new Option(v, v)); });
      let choisie = L.vide ? '' : valeurs[0];
      if (textePropre(valeur)) {
        const k = L.cleFn(valeur);
        choisie = valeurs.find(function (v) { return L.cleFn(v) === k; });
        if (!choisie) {
          choisie = textePropre(valeur);
          c.select.appendChild(new Option(choisie, choisie));
        }
      }
      c.select.appendChild(new Option('أخرى…', AUTRE));
      c.select.value = choisie;
      basculerZone(false);
      message('');
    };

    // Valeur choisie (texte du champ si « أخرى… »)
    c.valeur = function () {
      return c.select.value === AUTRE ? textePropre(c.champ.value) : c.select.value;
    };

    c.ajouter = function () {
      const v = textePropre(c.champ.value);
      if (!v) { message('اكتب الاسم الأول.', true); c.champ.focus(); return; }
      const avant = valeursListe(nom).length;
      const enregistree = memoriser(nom, v);
      c.remplir(enregistree);
      message(valeursListe(nom).length > avant
        ? 'اتضاف «' + enregistree + '» للقايمة ✓'
        : '«' + enregistree + '» موجود في القايمة، اخترناه.');
      c.select.focus();
      afficherListes();
    };

    c.select.addEventListener('change', function () {
      message('');
      basculerZone(c.select.value === AUTRE);
    });
    c.bouton.addEventListener('click', c.ajouter);
    c.champ.addEventListener('keydown', function (e) {
      if (e.key === 'Enter') { e.preventDefault(); c.ajouter(); }
    });
    return c;
  }

  const choixType = controleListe('type', 't-type');
  const choixBureau = controleListe('bureau', 't-bureau');
  const CONTROLES = { type: choixType, bureau: choixBureau };

  /* Réglage des listes : supprimer une valeur ajoutée par erreur,
     seulement si aucune procuration ne l'utilise (valeurs de base gardées) */
  const elListes = {
    bouton: document.getElementById('btn-listes'),
    carte: document.getElementById('carte-listes'),
    statut: document.getElementById('listes-statut')
  };

  elListes.bouton.addEventListener('click', function () {
    const ouvrir = elListes.carte.hidden;
    elListes.carte.hidden = !ouvrir;
    elListes.bouton.setAttribute('aria-expanded', String(ouvrir));
    elListes.statut.hidden = true;
  });

  function supprimerDeListe(nom, valeur) {
    const L = LISTES[nom];
    ecrireReglage(L.cle, D[L.cle].filter(function (v) { return v !== valeur; }));
  }

  function afficherListes() {
    const procurations = lireProcurations();
    Object.keys(LISTES).forEach(function (nom) {
      const L = LISTES[nom];
      const ul = document.getElementById('valeurs-' + nom);
      if (!ul) return;
      const usages = usagesListe(procurations, L.champ, L.cleFn);
      ul.textContent = '';
      const perso = D[L.cle];
      valeursListe(nom).forEach(function (v) {
        const li = document.createElement('li');
        li.appendChild(creer('span', null, v));
        const n = usages.get(L.cleFn(v)) || 0;
        if (L.base.indexOf(v) !== -1) {
          li.appendChild(creer('span', 'valeur-info', 'أساسي'));
        } else if (n) {
          li.appendChild(creer('span', 'valeur-info', n === 2 ? 'في توكيلين' : 'في ' + enChiffresArabes(n) + (n === 1 ? ' توكيل' : ' توكيلات')));
        } else if (perso.indexOf(v) !== -1) {
          const b = creer('button', 'btn-link btn-link-danger', 'امسح');
          b.type = 'button';
          b.setAttribute('aria-label', 'امسح «' + v + '» من القايمة');
          b.addEventListener('click', function () {
            supprimerDeListe(nom, v);
            afficherListes();
            // Formulaire ouvert : la liste déroulante suit (sauf saisie « أخرى… » en cours)
            const ctrl = CONTROLES[nom];
            if (ctrl && ctrl.select.value !== AUTRE) ctrl.remplir(ctrl.select.value === v ? null : ctrl.select.value);
            elListes.statut.textContent = 'اتمسح «' + v + '» من القايمة ✓';
            elListes.statut.hidden = false;
            elListes.bouton.focus();
          });
          li.appendChild(b);
        }
        ul.appendChild(li);
      });
    });
  }

  // Cases à cocher des clients (ceux déjà cochés restent cochés)
  function remplirChoixClients(cochés) {
    const clients = lireClients().slice().sort(function (a, b) { return a.nom.localeCompare(b.nom, 'ar'); });
    el.choixClients.textContent = '';
    clients.forEach(function (c) {
      const label = creer('label', 'case');
      const box = document.createElement('input');
      box.type = 'checkbox';
      box.name = 'clients';
      box.value = c.id;
      box.checked = cochés.indexOf(c.id) !== -1;
      label.appendChild(box);
      const texte = creer('span', null, libelleClient(c));
      if (c.adresse) { texte.appendChild(document.createTextNode(' ')); texte.appendChild(creer('small', null, c.adresse)); }
      label.appendChild(texte);
      el.choixClients.appendChild(label);
    });
    el.choixClientsVide.hidden = clients.length > 0;
  }

  function clientsCoches() {
    return Array.prototype.slice.call(el.choixClients.querySelectorAll('input:checked')).map(function (b) { return b.value; });
  }

  // Création rapide d'un client depuis le formulaire
  function basculerNouveauClient(ouvrir) {
    el.nouveauClient.hidden = !ouvrir;
    el.btnNouveauClient.setAttribute('aria-expanded', String(ouvrir));
    el.ncErreur.hidden = true;
    el.ncHomonyme.hidden = true;
    if (ouvrir) el.ncNom.focus();
  }

  el.btnNouveauClient.addEventListener('click', function () { basculerNouveauClient(el.nouveauClient.hidden); });

  function creerClientRapide() {
    const client = {
      id: nouvelId('c'),
      nom: el.ncNom.value.trim().replace(/\s+/g, ' '),
      adresse: el.ncAdresse.value.trim(),
      mobile: chiffresSeuls(el.ncMobile.value),
      carte: chiffresSeuls(el.ncCarte.value)
    };
    mettreElement('clients', client);
    cocherClient(client.id);
  }

  // Coche un client (nouveau ou existant) et referme la création rapide
  function cocherClient(id) {
    remplirChoixClients(clientsCoches().concat(id));
    [el.ncNom, el.ncAdresse, el.ncMobile, el.ncCarte].forEach(function (c) { c.value = ''; });
    basculerNouveauClient(false);
    el.btnNouveauClient.focus();
    rafraichir();
  }

  el.ncAjouter.addEventListener('click', function () {
    const nom = el.ncNom.value.trim().replace(/\s+/g, ' ');
    const adresse = el.ncAdresse.value.trim();
    const champs = { nom: el.ncNom, adresse: el.ncAdresse, mobile: el.ncMobile, carte: el.ncCarte };
    Object.keys(champs).forEach(function (k) { champs[k].removeAttribute('aria-invalid'); });
    el.ncHomonyme.hidden = true;
    let r = null;
    if (!nom) r = { erreur: 'اكتب اسم الموكل.', champ: 'nom' };
    else if (!adresse) r = { erreur: 'اكتب عنوان الموكل.', champ: 'adresse' };
    else r = erreurIdentifiants(el.ncMobile.value, el.ncCarte.value);
    if (r) {
      champs[r.champ].setAttribute('aria-invalid', 'true');
      el.ncErreur.textContent = r.erreur;
      el.ncErreur.hidden = false;
      champs[r.champ].focus();
      return;
    }
    el.ncErreur.hidden = true;
    const homonymes = clientsDuMemeNom(nom, lireClients(), null);
    if (homonymes.length) {
      afficherHomonymes(el.ncHomonyme, homonymes, function (c) { cocherClient(c.id); }, creerClientRapide);
      return;
    }
    creerClientRapide();
  });

  function ouvrirFormulaire(p) {
    idEdition = p ? p.id : null;
    placeOrigine = p ? { hafza: p.hafza, serie: p.serie || '' } : null;
    el.form.reset();
    el.titreForm.textContent = p ? 'تعديل التوكيل' : 'إضافة توكيل';
    el.btnSauver.textContent = p ? 'احفظ التعديل' : 'احفظ التوكيل';
    el.erreur.hidden = true;
    el.form.querySelectorAll('[aria-invalid]').forEach(function (c) { c.removeAttribute('aria-invalid'); });
    basculerNouveauClient(false);

    const f = el.form.elements;
    if (p) {
      f.numero.value = enChiffresArabes(p.numero);
      f.lettre.value = p.lettre;
      f.annee.value = enChiffresArabes(p.annee);
      f.date.value = p.date || '';
      f.notes.value = p.notes || '';
    } else {
      f.annee.value = enChiffresArabes(new Date().getFullYear());
    }
    choixType.remplir(p ? p.type : null);
    choixBureau.remplir(p ? p.bureau : null);
    remplirChoixClients(p ? p.clients || [] : []);
    remplirSelectHafza(p ? p.hafza : undefined);
    verifierHafza();
    el.carte.hidden = false;
    el.btnAjout.setAttribute('aria-expanded', 'true');
    el.carte.scrollIntoView({ behavior: 'smooth', block: 'start' });
    f.numero.focus({ preventScroll: true });
  }

  function fermerFormulaire() {
    idEdition = null;
    el.carte.hidden = true;
    el.btnAjout.setAttribute('aria-expanded', 'false');
  }

  el.btnAjout.addEventListener('click', function () {
    if (el.carte.hidden || idEdition) ouvrirFormulaire(null);
    else fermerFormulaire();
  });
  el.btnAnnuler.addEventListener('click', function () { fermerFormulaire(); el.btnAjout.focus(); });

  // Lettre saisie : une seule lettre arabe (أ et إ et آ acceptées)
  function lettreValide(l) {
    return /^[ء-ي]$/.test(l);
  }

  // Lecture + validation. Retourne { procuration } ou { erreur, champ }
  function lireFormulaire() {
    const f = el.form.elements;
    const anneeCourante = new Date().getFullYear();
    const p = {
      numero: nombreSaisi(f.numero.value),
      lettre: f.lettre.value.trim(),
      annee: nombreSaisi(f.annee.value),
      date: f.date.value,
      type: choixType.valeur(),
      bureau: choixBureau.valeur(),
      clients: clientsCoches(),
      hafza: el.hafza.value === NOUVELLE_HAFZA ? '' : el.hafza.value,
      serie: nombreSaisi(f.serie.value),
      notes: f.notes.value.trim()
    };
    if (!p.numero) return { erreur: 'اكتب رقم التوكيل (أرقام بس).', champ: f.numero };
    if (!lettreValide(p.lettre)) return { erreur: 'اختار حرف التوكيل (حرف عربي واحد).', champ: f.lettre };
    const annee = parseInt(p.annee, 10);
    if (!/^\d{4}$/.test(p.annee) || annee < 1950 || annee > anneeCourante + 1) return { erreur: 'اكتب سنة التوكيل بأربع أرقام (مثال: ٢٠٢٦).', champ: f.annee };
    if (!p.date) return { erreur: 'اختار تاريخ التوكيل.', champ: f.date };
    if (!p.type) return { erreur: 'اكتب نوع التوكيل.', champ: choixType.select.value === AUTRE ? choixType.champ : el.type };
    if (!p.bureau) return { erreur: 'اختار مكتب التوثيق، أو اختار «أخرى…» واكتبه.', champ: choixBureau.select.value === AUTRE ? choixBureau.champ : choixBureau.select };
    if (!p.clients.length) return { erreur: 'اختار موكل واحد على الأقل، أو ضيف موكل جديد.', champ: el.choixClients.querySelector('input') || el.btnNouveauClient };
    if (!p.hafza) return { erreur: 'اختار الحافظة، أو اعمل حافظة جديدة.', champ: el.hafza };
    if (f.serie.value.trim() && !/^[0-9٠-٩۰-۹\s]+$/.test(f.serie.value.trim())) return { erreur: 'اكتب الرقم جوه الحافظة بالأرقام بس.', champ: f.serie };
    const erreurPlace = erreurSerie(p.serie, p.hafza, lireProcurations(), capaciteDe(trouverHafza(p.hafza, lireHawafez()), lireCapacite()), idEdition);
    if (erreurPlace) return { erreur: erreurPlace, champ: f.serie };

    // Même numéro + lettre + année + bureau = déjà enregistrée
    if (procurationDoublon(p, idEdition)) return { erreur: 'التوكيل ده متسجّل قبل كده.', champ: f.numero };
    return { procuration: p };
  }

  el.form.addEventListener('submit', function (e) {
    e.preventDefault();
    el.form.querySelectorAll('[aria-invalid]').forEach(function (c) { c.removeAttribute('aria-invalid'); });
    const r = lireFormulaire();
    if (r.erreur) {
      el.erreur.textContent = r.erreur;
      el.erreur.hidden = false;
      if (r.champ.classList.contains('form-control')) r.champ.setAttribute('aria-invalid', 'true');
      r.champ.focus();
      return;
    }
    el.erreur.hidden = true;
    // Nouveau type saisi dans « أخرى… » : ajouté à la liste (orthographe existante si doublon)
    r.procuration.type = memoriserType(r.procuration.type);
    r.procuration.bureau = memoriserBureau(r.procuration.bureau);

    // Une seule procuration écrite (ajout ou modification)
    const ancienne = idEdition ? trouverParId('procurations', idEdition) : null;
    const id = ancienne ? ancienne.id : nouvelId('p');
    const enregistree = mettreElement('procurations', ancienne
      ? Object.assign({}, ancienne, r.procuration)
      : Object.assign({ id: id, annule: false }, r.procuration));
    fermerFormulaire();
    // Le filtre doit laisser voir la procuration enregistrée
    if (filtre === 'malghi' && !enregistree.annule) filtre = 'tous';
    rafraichir(id);
  });

  /* ---------------------------------------------------------
     5. Liste des procurations
     --------------------------------------------------------- */

  let filtre = 'tous';   // 'tous' | 'sari' (en vigueur) | 'malghi' (annulées)

  // Plus récentes d'abord : année, puis numéro
  function comparerProcurations(a, b) {
    return (b.annee - a.annee) || (b.numero - a.numero) || String(a.lettre).localeCompare(String(b.lettre), 'ar');
  }
  function trierProcurations(liste) {
    return liste.slice().sort(comparerProcurations);
  }

  function filtrer(liste, f) {
    if (f === 'sari') return liste.filter(function (p) { return !p.annule; });
    if (f === 'malghi') return liste.filter(function (p) { return p.annule; });
    return liste;
  }

  // Bascule ساري ↔ ملغي (fonction pure, testée)
  function basculerAnnulation(p) {
    return Object.assign({}, p, { annule: !p.annule });
  }

  function modifierProcuration(id, changement) {
    const p = trouverParId('procurations', id);
    if (p) mettreElement('procurations', changement(p));
  }

  // Carte d'une procuration en HTML (données échappées).
  // options.actions = false : lecture seule (fiche client, classeur) ; les boutons
  // portent data-action, gérés par UN écouteur sur la liste (délégation)
  function htmlProcuration(p, clients, options) {
    options = options || {};
    const noms = libellesClients(p, clients);
    let h = '<li class="tawkil' + (p.annule ? ' is-annule' : '') + (options.nouveau ? ' is-new' : '') + '"' +
      (options.prefixeId ? ' id="' + options.prefixeId + echapper(p.id) + '"' : '') + ' data-id="' + echapper(p.id) + '">' +
      '<div class="tawkil-entete"><h3 class="tawkil-titre">' + echapper(titreProcuration(p)) + '</h3>' +
      (p.annule ? '<span class="badge badge-annule">ملغي</span>' : '<span class="badge">ساري</span>') + '</div>' +
      '<p class="tawkil-meta">' + echapper(ligneMeta(p)) + '</p>' +
      '<p class="tawkil-clients">' + ICONE_PERSONNES + '<span>' + echapper(noms.length ? noms.join('، ') : 'من غير موكل') + '</span></p>' +
      (p.notes ? '<p class="tawkil-notes">' + echapper(p.notes) + '</p>' : '');
    if (options.actions !== false) {
      const idConfirm = 'confirm-' + echapper(p.id);
      h += '<div class="tawkil-actions">' +
        '<button type="button" class="btn-link" data-action="modifier">تعديل</button>' +
        '<button type="button" class="btn-link" data-action="annuler">' + (p.annule ? 'رجّعه ساري' : 'علّم كملغي') + '</button>' +
        '<button type="button" class="btn-link btn-link-danger" data-action="supprimer" aria-expanded="false" aria-controls="' + idConfirm + '">حذف</button></div>' +
        '<div class="confirm" id="' + idConfirm + '" hidden><p><strong>متأكد؟ </strong>' +
        echapper('هيتمسح ' + titreProcuration(p) + ' نهائيًا. لو اتلغى، الأحسن تعلّمه كملغي.') + '</p>' +
        '<div class="confirm-boutons"><button type="button" class="btn btn-danger" data-action="oui">أيوه، امسح</button>' +
        '<button type="button" class="btn btn-outline" data-action="non">لأ، رجوع</button></div></div>';
    }
    return h + '</li>';
  }

  // Délégation : un seul écouteur pour toutes les cartes de la liste
  el.liste.addEventListener('click', function (e) {
    const bouton = e.target.closest('[data-action]');
    const carte = bouton && bouton.closest('li[data-id]');
    if (!carte) return;
    const p = trouverParId('procurations', carte.dataset.id);
    if (!p) return;
    const action = bouton.dataset.action;
    const confirmation = carte.querySelector('.confirm');
    const suppr = carte.querySelector('[data-action="supprimer"]');
    if (action === 'modifier') ouvrirFormulaire(p);
    else if (action === 'annuler') {
      modifierProcuration(p.id, basculerAnnulation);
      rafraichir();
      const b = document.querySelector('#tawkil-' + CSS.escape(p.id) + ' [data-action="annuler"]');
      if (b) b.focus();
    } else if (action === 'supprimer' || action === 'non') {
      const ouvrir = action === 'supprimer' && confirmation.hidden;
      confirmation.hidden = !ouvrir;
      suppr.setAttribute('aria-expanded', String(ouvrir));
      if (ouvrir) carte.querySelector('[data-action="non"]').focus();
      else if (action === 'non') suppr.focus();
    } else if (action === 'oui') {
      retirerElement('procurations', p.id);
      if (idEdition === p.id) fermerFormulaire();
      if (epingle === p.id) epingle = null;
      rafraichir();
      el.btnAjout.focus();
    }
  });

  /* --- Affichage par lots de 50 (les 3 onglets et la recherche) ---
     Un lot = une chaîne HTML insérée en une fois ; « عرض المزيد » ajoute
     le lot suivant sans reconstruire ce qui est déjà affiché. */
  const TAILLE_LOT = 50;

  // Compteur « ظاهر ٥٠ من ١٠٬٠٠٠ » + bouton « عرض المزيد (٥٠) »
  function majPied(pied, visibles, total, prefixe) {
    if (!pied) return;
    pied.hidden = total === 0;
    pied.querySelector('.lot-compteur').textContent = (prefixe || 'ظاهر ') + nombreLisible(visibles) + ' من ' + nombreLisible(total);
    const plus = pied.querySelector('.lot-plus');
    const reste = Math.min(TAILLE_LOT, total - visibles);
    plus.hidden = reste <= 0;
    plus.textContent = 'عرض المزيد (' + enChiffresArabes(reste) + ')';
  }

  // Nombre d'éléments affichés par liste (gardé quand la liste est rafraîchie)
  const affiches = { tawkilat: TAILLE_LOT, mowakelin: TAILLE_LOT, hawafez: TAILLE_LOT, recherche: TAILLE_LOT };
  let epingle = null;          // procuration montrée en tête (enregistrée ou choisie dans la recherche)
  let ordreProcurations = [];  // liste filtrée et triée en cours d'affichage

  function listeProcurationsAffichee() {
    if (!LIENS.triProcurations) { LIENS.triProcurations = trierProcurations(lireProcurations()); LIENS.retouchesTri = 0; }
    const triees = filtrer(LIENS.triProcurations, filtre);
    if (!epingle) return triees;
    const p = trouverParId('procurations', epingle);
    if (!p || triees.indexOf(p) === -1) return triees;
    return [p].concat(triees.filter(function (x) { return x !== p; }));
  }

  function afficherProcurations(idNouveau) {
    const toutes = lireProcurations();
    const clients = lireClients();
    if (idNouveau) epingle = idNouveau;
    ordreProcurations = listeProcurationsAffichee();

    el.filtres.forEach(function (b) {
      const f = b.getAttribute('data-filtre');
      b.setAttribute('aria-pressed', String(f === filtre));
      // Compteurs par les tables (pas de filtrage de toute la base)
      const n = f === 'sari' ? toutes.length - LIENS.annulees : (f === 'malghi' ? LIENS.annulees : toutes.length);
      b.querySelector('[data-compte]').textContent = '(' + nombreLisible(n) + ')';
    });

    const n = Math.min(affiches.tawkilat, ordreProcurations.length);
    el.liste.innerHTML = ordreProcurations.slice(0, n).map(function (p) {
      return htmlProcuration(p, clients, { prefixeId: 'tawkil-', nouveau: p.id === idNouveau });
    }).join('');
    majPied(el.pied, n, ordreProcurations.length);
    el.vide.hidden = ordreProcurations.length > 0;
    el.vide.textContent = toutes.length
      ? (filtre === 'malghi' ? 'مفيش توكيلات ملغية.' : 'مفيش توكيلات سارية.')
      : 'لسه مفيش توكيلات. اضغط «إضافة توكيل».';

    if (idNouveau) {
      const carte = document.getElementById('tawkil-' + idNouveau);
      if (carte) carte.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
  }

  // « عرض المزيد » : le lot suivant, ajouté en une fois
  function lotSuivantProcurations() {
    const clients = lireClients();
    const debut = el.liste.children.length;
    const fin = Math.min(debut + TAILLE_LOT, ordreProcurations.length);
    el.liste.insertAdjacentHTML('beforeend', ordreProcurations.slice(debut, fin).map(function (p) {
      return htmlProcuration(p, clients, { prefixeId: 'tawkil-' });
    }).join(''));
    affiches.tawkilat = fin;
    majPied(el.pied, fin, ordreProcurations.length);
  }

  el.filtres.forEach(function (b) {
    b.addEventListener('click', function () {
      filtre = b.getAttribute('data-filtre');
      affiches.tawkilat = TAILLE_LOT;
      epingle = null;
      afficherProcurations();
    });
  });


  /* ---------------------------------------------------------
     6. Clients : liste, formulaire, fiche
     --------------------------------------------------------- */

  const CLE_AGENDA = 'galsa_audiences';   // agenda de la démo (js/demo.js)

  const ec = {
    btnAjout: document.getElementById('btn-ajout-client'),
    carte: document.getElementById('carte-client'),
    titreForm: document.getElementById('titre-form-client'),
    form: document.getElementById('form-client'),
    erreur: document.getElementById('erreur-client'),
    homonyme: document.getElementById('homonyme-client'),
    btnSauver: document.getElementById('btn-sauver-client'),
    btnAnnuler: document.getElementById('btn-annuler-client'),
    vue: document.getElementById('vue-clients'),
    liste: document.getElementById('liste-mowakelin'),
    pied: document.getElementById('pied-mowakelin'),
    vide: document.getElementById('vide-mowakelin'),
    fiche: document.getElementById('fiche-client'),
    retour: document.getElementById('btn-retour-clients'),
    nom: document.getElementById('fiche-nom'),
    infos: document.getElementById('fiche-infos'),
    modifier: document.getElementById('fiche-modifier'),
    supprimer: document.getElementById('fiche-supprimer'),
    confirm: document.getElementById('fiche-confirm'),
    confirmTexte: document.getElementById('fiche-confirm-texte'),
    oui: document.getElementById('fiche-oui'),
    non: document.getElementById('fiche-non'),
    nbTawkilat: document.getElementById('fiche-nb-tawkilat'),
    videTawkilat: document.getElementById('fiche-vide-tawkilat'),
    tawkilat: document.getElementById('fiche-tawkilat'),
    nbJalasat: document.getElementById('fiche-nb-jalasat'),
    videJalasat: document.getElementById('fiche-vide-jalasat'),
    jalasat: document.getElementById('fiche-jalasat')
  };

  let idClientEdition = null;   // client en cours de modification
  let forcerHomonyme = false;   // « موكل تاني » choisi : créer malgré le même nom
  let idFiche = null;           // client dont la fiche est ouverte

  // Clients portant le même nom (comparaison normalisée) : homonymes possibles
  function clientsDuMemeNom(nom, clients, idExclu) {
    const n = normaliserTexte(nom);
    if (clients === D.clients) {
      const ids = LIENS.parNom.get(n);
      const liste = [];
      if (ids) ids.forEach(function (id) { if (id !== idExclu) liste.push(D.parId.clients.get(id)); });
      return liste.filter(Boolean);
    }
    return clients.filter(function (c) { return c.id !== idExclu && normaliserTexte(c.nom) === n; });
  }

  // Bloc « فيه موكل بنفس الاسم » : un bouton « ده نفس الموكل » par homonyme
  // + « موكل تاني » (créer quand même)
  function afficherHomonymes(bloc, homonymes, surMeme, surAutre) {
    bloc.textContent = '';
    bloc.appendChild(creer('p', null, homonymes.length > 1 ? 'فيه ' + enChiffresArabes(homonymes.length) + ' موكلين بنفس الاسم.' : 'فيه موكل بنفس الاسم.'));
    const choix = creer('div', 'homonyme-choix');
    homonymes.forEach(function (c) {
      const b = creer('button', 'btn btn-outline btn-sm', 'ده نفس الموكل: ' + libelleClient(c) + (c.adresse ? ' · ' + c.adresse : ''));
      b.type = 'button';
      b.addEventListener('click', function () { bloc.hidden = true; surMeme(c); });
      choix.appendChild(b);
    });
    const autre = creer('button', 'btn btn-primary btn-sm', 'موكل تاني (ضيفه برضه)');
    autre.type = 'button';
    autre.addEventListener('click', function () { bloc.hidden = true; surAutre(); });
    choix.appendChild(autre);
    bloc.appendChild(choix);
    bloc.hidden = false;
    choix.querySelector('button').focus();
  }

  // Téléphone / carte facultatifs : message d'erreur ou ''
  function erreurIdentifiants(mobileBrut, carteBrut) {
    const mobile = chiffresSeuls(mobileBrut);
    const carte = chiffresSeuls(carteBrut);
    if (String(mobileBrut).trim() && (mobile.length < 7 || mobile.length > 15)) return { erreur: 'رقم الموبايل مش مظبوط (أرقام بس).', champ: 'mobile' };
    if (String(carteBrut).trim() && carte.length !== 14) return { erreur: 'الرقم القومي ١٤ رقم.', champ: 'carte' };
    return null;
  }

  // Procurations où figure le client
  function procurationsDuClient(idClient, procurations) {
    if (procurations === D.procurations) return idsVersProcurations(LIENS.parClient.get(idClient));
    return procurations.filter(function (p) { return (p.clients || []).indexOf(idClient) !== -1; });
  }

  // Audiences de l'agenda dont le champ « الموكل » correspond au nom du client
  // (comparaison normalisée : أ/إ/ا, ة/ه, ى/ي, chiffres, espaces)
  function audiencesDuClient(nom, audiences) {
    const n = normaliserTexte(nom);
    if (!n) return [];
    return audiences.filter(function (a) { return a && a.client && normaliserTexte(a.client) === n; });
  }

  function lireAudiences() {
    return lireListe(CLE_AGENDA);
  }

  /* Formulaire client */
  function ouvrirFormulaireClient(c) {
    idClientEdition = c ? c.id : null;
    ec.form.reset();
    ec.titreForm.textContent = c ? 'تعديل بيانات الموكل' : 'إضافة موكل';
    ec.btnSauver.textContent = c ? 'احفظ التعديل' : 'احفظ الموكل';
    ec.erreur.hidden = true;
    ec.homonyme.hidden = true;
    forcerHomonyme = false;
    ec.form.querySelectorAll('[aria-invalid]').forEach(function (x) { x.removeAttribute('aria-invalid'); });
    if (c) {
      const f = ec.form.elements;
      f.nom.value = c.nom;
      f.adresse.value = c.adresse || '';
      f.mobile.value = c.mobile || '';
      f.carte.value = c.carte || '';
    }
    ec.carte.hidden = false;
    ec.btnAjout.setAttribute('aria-expanded', 'true');
    ec.carte.scrollIntoView({ behavior: 'smooth', block: 'start' });
    ec.form.elements.nom.focus({ preventScroll: true });
  }

  function fermerFormulaireClient() {
    idClientEdition = null;
    ec.carte.hidden = true;
    ec.btnAjout.setAttribute('aria-expanded', 'false');
  }

  ec.btnAjout.addEventListener('click', function () {
    if (ec.carte.hidden || idClientEdition) ouvrirFormulaireClient(null);
    else fermerFormulaireClient();
  });
  ec.btnAnnuler.addEventListener('click', function () { fermerFormulaireClient(); ec.btnAjout.focus(); });

  function lireFormulaireClient() {
    const f = ec.form.elements;
    const c = {
      nom: f.nom.value.trim().replace(/\s+/g, ' '),
      adresse: f.adresse.value.trim().replace(/\s+/g, ' '),
      mobile: chiffresSeuls(f.mobile.value),
      carte: chiffresSeuls(f.carte.value)
    };
    if (!c.nom) return { erreur: 'اكتب اسم الموكل.', champ: f.nom };
    if (!c.adresse) return { erreur: 'اكتب عنوان الموكل.', champ: f.adresse };
    const ident = erreurIdentifiants(f.mobile.value, f.carte.value);
    if (ident) return { erreur: ident.erreur, champ: f[ident.champ] };
    return { client: c };
  }

  ec.form.addEventListener('submit', function (e) {
    e.preventDefault();
    ec.form.querySelectorAll('[aria-invalid]').forEach(function (x) { x.removeAttribute('aria-invalid'); });
    const r = lireFormulaireClient();
    if (r.erreur) {
      ec.erreur.textContent = r.erreur;
      ec.erreur.hidden = false;
      r.champ.setAttribute('aria-invalid', 'true');
      r.champ.focus();
      return;
    }
    ec.erreur.hidden = true;
    const clients = lireClients();
    // Nouveau client au nom déjà connu : on demande avant de créer
    const homonymes = idClientEdition ? [] : clientsDuMemeNom(r.client.nom, clients, null);
    if (homonymes.length && !forcerHomonyme) {
      afficherHomonymes(ec.homonyme, homonymes,
        function (c) { fermerFormulaireClient(); ouvrirFiche(c.id); },
        function () { forcerHomonyme = true; ec.form.requestSubmit(); });
      return;
    }
    forcerHomonyme = false;
    const ancien = idClientEdition ? trouverParId('clients', idClientEdition) : null;
    const id = ancien ? ancien.id : nouvelId('c');
    mettreElement('clients', ancien ? Object.assign({}, ancien, r.client) : Object.assign({ id: id }, r.client));
    fermerFormulaireClient();
    rafraichir();
    ouvrirFiche(id);
  });

  /* Liste des clients : triée par nom (Intl.Collator, rapide), par lots de 50 */
  const triArabe = new Intl.Collator('ar').compare;
  let ordreClients = [];

  // Nombre de procurations par client, calculé en un passage
  function comptesParClient(procurations) {
    const comptes = new Map();
    procurations.forEach(function (p) {
      (p.clients || []).forEach(function (id) { comptes.set(id, (comptes.get(id) || 0) + 1); });
    });
    return comptes;
  }

  function htmlClient(c, n) {
    const infos = [c.adresse, n ? enChiffresArabes(n) + (n === 1 ? ' توكيل' : ' توكيلات') : 'من غير توكيلات'].filter(Boolean).join(' · ');
    return '<li><button type="button" class="client-item" data-id="' + echapper(c.id) + '">' +
      '<span class="client-initiale" aria-hidden="true">' + echapper(c.nom.charAt(0)) + '</span>' +
      '<span class="client-texte"><strong>' + echapper(libelleClient(c)) + '</strong><small>' + echapper(infos) + '</small></span>' +
      '<span class="client-chevron" aria-hidden="true">‹</span></button></li>';
  }

  function lotClients(debut, fin) {
    return ordreClients.slice(debut, fin).map(function (c) { return htmlClient(c, nbProcurationsClient(c.id)); }).join('');
  }

  function afficherClients() {
    if (!LIENS.triClients) { LIENS.triClients = lireClients().slice().sort(comparerClients); LIENS.retouchesTri = 0; }
    ordreClients = LIENS.triClients;
    const n = Math.min(affiches.mowakelin, ordreClients.length);
    ec.liste.innerHTML = lotClients(0, n);
    majPied(ec.pied, n, ordreClients.length);
    ec.vide.hidden = ordreClients.length > 0;
  }

  function lotSuivantClients() {
    const debut = ec.liste.children.length;
    const fin = Math.min(debut + TAILLE_LOT, ordreClients.length);
    ec.liste.insertAdjacentHTML('beforeend', lotClients(debut, fin));
    affiches.mowakelin = fin;
    majPied(ec.pied, fin, ordreClients.length);
  }

  // Délégation : un seul écouteur pour toute la liste
  ec.liste.addEventListener('click', function (e) {
    const b = e.target.closest('.client-item');
    if (b) ouvrirFiche(b.dataset.id);
  });

  /* Fiche client */
  function ligneAudience(a, homonyme) {
    const li = creer('li', 'jalsa');
    const aujourdhui = new Date();
    const isoJour = aujourdhui.getFullYear() + '-' + String(aujourdhui.getMonth() + 1).padStart(2, '0') + '-' + String(aujourdhui.getDate()).padStart(2, '0');
    if (a.date && a.date < isoJour) li.classList.add('is-past');
    li.appendChild(creer('span', 'jalsa-date', a.date ? dateLisible(a.date) : 'من غير تاريخ'));
    const p = creer('p', 'jalsa-texte');
    const affaire = (a.nature ? a.nature + ' ' : '') + 'رقم ' + enChiffresArabes(a.numero || '؟') + (a.annee ? ' لسنة ' + enChiffresArabes(a.annee) : '');
    p.appendChild(creer('strong', null, affaire));
    const suite = [a.tribunal, a.circuit, a.decision].filter(Boolean).join(' · ');
    if (suite) { p.appendChild(document.createElement('br')); p.appendChild(document.createTextNode(enChiffresArabes(suite))); }
    // Lien par le nom seulement : prévenir s'il y a des homonymes
    if (homonyme) p.appendChild(creer('small', 'jalsa-mention', 'ممكن تكون لموكل تاني بنفس الاسم'));
    li.appendChild(p);
    return li;
  }

  function remplirFiche() {
    const c = lireClients().find(function (x) { return x.id === idFiche; });
    if (!c) { fermerFiche(); return; }
    ec.nom.textContent = c.nom;
    ec.infos.textContent = '';
    [['العنوان', c.adresse], ['الموبايل', c.mobile], ['رقم البطاقة', c.carte]].forEach(function (ligne) {
      if (!ligne[1]) return;
      ec.infos.appendChild(creer('dt', null, ligne[0]));
      const dd = creer('dd');
      // Numéros : isolés en LTR mais alignés à droite comme le reste
      dd.appendChild(ligne[0] === 'العنوان' ? document.createTextNode(ligne[1]) : creer('bdi', 'ltr', ligne[1]));
      ec.infos.appendChild(dd);
    });

    const clients = lireClients();
    const siens = trierProcurations(procurationsDuClient(c.id, lireProcurations()));
    ec.tawkilat.textContent = '';
    ec.tawkilat.innerHTML = siens.map(function (p) { return htmlProcuration(p, clients, { actions: false }); }).join('');
    ec.nbTawkilat.textContent = '(' + enChiffresArabes(siens.length) + ')';
    ec.videTawkilat.hidden = siens.length > 0;

    const audiences = audiencesDuNom(c.nom).sort(function (x, y) { return String(y.date).localeCompare(String(x.date)); });
    ec.jalasat.textContent = '';
    const homonyme = clientsDuMemeNom(c.nom, clients, c.id).length > 0;
    audiences.forEach(function (a) { ec.jalasat.appendChild(ligneAudience(a, homonyme)); });
    ec.nbJalasat.textContent = '(' + enChiffresArabes(audiences.length) + ')';
    ec.videJalasat.hidden = audiences.length > 0;

    ec.confirmTexte.textContent = 'هيتمسح ' + c.nom + ' من الموكلين' +
      (siens.length ? '، واسمه هيتشال من ' + enChiffresArabes(siens.length) + (siens.length === 1 ? ' توكيل.' : ' توكيلات.') : '.');
  }

  function ouvrirFiche(id) {
    idFiche = id;
    basculerConfirmFiche(false);
    activerOnglet(document.getElementById('onglet-mowakelin'), false);
    remplirFiche();
    ec.vue.hidden = true;
    ec.fiche.hidden = false;
    ec.fiche.scrollIntoView({ behavior: 'smooth', block: 'start' });
    ec.fiche.focus({ preventScroll: true });
  }

  function fermerFiche() {
    idFiche = null;
    ec.fiche.hidden = true;
    ec.vue.hidden = false;
  }

  function basculerConfirmFiche(ouvrir) {
    ec.confirm.hidden = !ouvrir;
    ec.supprimer.setAttribute('aria-expanded', String(ouvrir));
    if (ouvrir) ec.non.focus();
  }

  ec.retour.addEventListener('click', function () {
    const id = idFiche;
    fermerFiche();
    const bouton = ec.liste.querySelector('[data-id="' + id + '"]');
    if (bouton) bouton.focus();
  });
  ec.modifier.addEventListener('click', function () {
    const c = lireClients().find(function (x) { return x.id === idFiche; });
    if (c) ouvrirFormulaireClient(c);
  });
  ec.supprimer.addEventListener('click', function () { basculerConfirmFiche(ec.confirm.hidden); });
  ec.non.addEventListener('click', function () { basculerConfirmFiche(false); ec.supprimer.focus(); });
  ec.oui.addEventListener('click', function () {
    const id = idFiche;
    // Le client est retiré de SES procurations (seules elles sont réécrites) ; les procurations restent
    procurationsDuClient(id, lireProcurations()).forEach(function (p) {
      mettreElement('procurations', Object.assign({}, p, { clients: p.clients.filter(function (x) { return x !== id; }) }));
    });
    retirerElement('clients', id);
    if (idClientEdition === id) fermerFormulaireClient();
    fermerFiche();
    rafraichir();
    ec.btnAjout.focus();
  });


  /* ---------------------------------------------------------
     7. Classeurs (الحوافظ)
     ---------------------------------------------------------
     Les classeurs sont une liste stockée (galsa-hawafez) :
       { id, numero: "7", capacite: 120 | null, nom: "توكيلات ٢٠٢٦" }
     capacite null = la capacité globale (galsa-capacite-classeur).
     Une procuration pointe vers son classeur par son numéro (p.hafza).
     Une procuration annulée reste rangée dans son classeur :
     elle compte dans le remplissage.
     --------------------------------------------------------- */

  const CAPACITE_PAR_DEFAUT = 100;
  const SEUIL_PRESQUE_PLEIN = 0.9;
  const NOUVELLE_HAFZA = '__nouvelle';

  function lireCapacite() {
    const n = parseInt(D.capacite == null ? CAPACITE_PAR_DEFAUT : D.capacite, 10);
    return n > 0 ? n : CAPACITE_PAR_DEFAUT;
  }


  function trierHawafez(liste) {
    return liste.slice().sort(function (a, b) { return a.numero - b.numero; });
  }

  function trouverHafza(numero, hawafez) {
    return hawafez.find(function (h) { return h.numero === String(numero); }) || null;
  }

  // Capacité propre du classeur, sinon la capacité globale
  function capaciteDe(h, capaciteGlobale) {
    return h && h.capacite > 0 ? h.capacite : capaciteGlobale;
  }

  // Migration (fonction pure, testée) : chaque numéro utilisé par une
  // procuration devient un classeur s'il n'existe pas encore.
  function migrerHawafez(hawafez, procurations) {
    const liste = hawafez.slice();
    const connus = new Set(hawafez.map(function (h) { return h.numero; }));
    let ajoutes = 0;
    procurations.forEach(function (p) {
      if (!p.hafza || connus.has(String(p.hafza))) return;
      connus.add(String(p.hafza));
      liste.push({ id: nouvelId('h'), numero: String(p.hafza), capacite: null, nom: '' });
      ajoutes++;
    });
    return { hawafez: liste, ajoutes: ajoutes };
  }

  // Appliquée au chargement et après les ajouts en nombre (import, exemples) :
  // seuls les classeurs créés et les procurations numérotées sont écrits
  function assurerHawafez() {
    const r = migrerHawafez(lireHawafez(), lireProcurations());
    if (r.ajoutes) mettreElements('hawafez', r.hawafez.slice(lireHawafez().length));
    const s = migrerSeries(lireProcurations(), lireHawafez(), lireCapacite());
    if (s.ajoutes) mettreElements('procurations', s.modifiees);
  }

  // Crée un classeur s'il n'existe pas ; retourne le classeur
  function creerHafza(numero, capacite, nom) {
    const existant = trouverHafza(numero, lireHawafez());
    if (existant) return existant;
    return mettreElement('hawafez', { id: nouvelId('h'), numero: String(numero), capacite: capacite || null, nom: nom || '' });
  }

  // { "7": 87, "8": 3 } (idExclu : la procuration en cours de modification)
  function compterParHafza(procurations, idExclu) {
    const comptes = {};
    if (procurations === D.procurations) {
      LIENS.parHafza.forEach(function (h, k) { comptes[k] = h.ids.size - (h.ids.has(idExclu) ? 1 : 0); });
      return comptes;
    }
    procurations.forEach(function (p) {
      if (p.id === idExclu || !p.hafza) return;
      comptes[p.hafza] = (comptes[p.hafza] || 0) + 1;
    });
    return comptes;
  }

  // État d'un classeur : 'ok', 'presque' (≥ 90 %) ou 'plein' (≥ 100 %)
  function etatHafza(nombre, capacite) {
    const ratio = capacite > 0 ? nombre / capacite : 1;
    return {
      pourcent: Math.min(100, Math.round(ratio * 100)),
      niveau: ratio >= 1 ? 'plein' : (ratio >= SEUIL_PRESQUE_PLEIN ? 'presque' : 'ok')
    };
  }

  // Premier classeur existant après « numero » qui a encore de la place
  // (selon SA capacité) ; s'il n'y en a pas : un nouveau numéro à créer.
  // Retourne { numero: "8", existe: true | false }
  function prochaineHafzaLibre(numero, procurations, hawafez, capaciteGlobale, idExclu) {
    const comptes = compterParHafza(procurations, idExclu);
    const n = parseInt(numero, 10);
    const libre = trierHawafez(hawafez).find(function (h) {
      return parseInt(h.numero, 10) > n && (comptes[h.numero] || 0) < capaciteDe(h, capaciteGlobale);
    });
    if (libre) return { numero: libre.numero, existe: true };
    const max = hawafez.reduce(function (m, h) { return Math.max(m, parseInt(h.numero, 10) || 0); }, n);
    return { numero: String(max + 1), existe: false };
  }

  /* --- Numéro de la procuration dans son classeur (p.serie, « رقم مسلسل ») ---
     De 1 à la capacité du classeur, unique dans le classeur. */

  // { "23": procuration } des numéros déjà pris dans un classeur
  function seriesPrises(numeroHafza, procurations, idExclu) {
    const prises = {};
    if (procurations === D.procurations) {
      const h = LIENS.parHafza.get(String(numeroHafza));
      if (h) h.series.forEach(function (p, serie) { if (p.id !== idExclu) prises[serie] = p; });
      return prises;
    }
    procurations.forEach(function (p) {
      if (p.id !== idExclu && p.hafza === String(numeroHafza) && p.serie) prises[p.serie] = p;
    });
    return prises;
  }

  // Numéros libres de 1 à la capacité (fonction pure, testée)
  function numerosLibres(numeroHafza, procurations, capacite, idExclu) {
    const prises = seriesPrises(numeroHafza, procurations, idExclu);
    const libres = [];
    for (let n = 1; n <= capacite; n++) if (!prises[n]) libres.push(n);
    return libres;
  }

  // Premier numéro libre (texte), '' si le classeur est plein (fonction pure, testée)
  function prochainSerieLibre(numeroHafza, procurations, capacite, idExclu) {
    const prises = seriesPrises(numeroHafza, procurations, idExclu);
    for (let n = 1; n <= capacite; n++) if (!prises[n]) return String(n);
    return '';
  }

  // Plus grand numéro utilisé dans un classeur (0 si aucun)
  function serieMax(numeroHafza, procurations) {
    if (procurations === D.procurations) {
      const h = LIENS.parHafza.get(String(numeroHafza));
      let m = 0;
      if (h) h.series.forEach(function (p, serie) { m = Math.max(m, parseInt(serie, 10) || 0); });
      return m;
    }
    return procurations.reduce(function (m, p) {
      return p.hafza === String(numeroHafza) ? Math.max(m, parseInt(p.serie, 10) || 0) : m;
    }, 0);
  }

  // Contrôle d'un numéro saisi (fonction pure, testée) : '' si correct, sinon le message
  function erreurSerie(serie, numeroHafza, procurations, capacite, idExclu) {
    const libre = prochainSerieLibre(numeroHafza, procurations, capacite, idExclu);
    if (!serie || serie === '0') {
      return libre
        ? 'اكتب الرقم جوه الحافظة (أول رقم فاضي: ' + enChiffresArabes(libre) + ').'
        : libelleHafza(numeroHafza) + ' اتملت، مفيش رقم فاضي جواها. اختار حافظة تانية.';
    }
    if (parseInt(serie, 10) > capacite) {
      return libelleHafza(numeroHafza) + ' سعتها ' + enChiffresArabes(capacite) +
        ': الرقم جوه الحافظة لازم من ١ لـ ' + enChiffresArabes(capacite) + '.';
    }
    const occupe = seriesPrises(numeroHafza, procurations, idExclu)[serie];
    if (occupe) {
      return 'الرقم ' + enChiffresArabes(serie) + ' في ' + libelleHafza(numeroHafza) + ' متاخد لـ ' + titreProcuration(occupe) + '.' +
        (libre ? ' أول رقم فاضي: ' + enChiffresArabes(libre) + '.' : '');
    }
    return '';
  }

  // Migration (fonction pure, testée) : les procurations sans numéro reçoivent
  // le premier numéro libre de leur classeur, dans l'ordre d'ajout.
  // Un classeur déjà trop plein continue après sa capacité (rien n'est perdu).
  // Linéaire (tables des numéros pris) ; seules les procurations numérotées sont copiées
  // → { procurations, ajoutes, modifiees }
  function migrerSeries(procurations, hawafez, capaciteGlobale) {
    const prises = {};      // classeur → Set des numéros pris
    const maxi = {};        // classeur → plus grand numéro
    const curseur = {};     // classeur → premier numéro à essayer
    const capacites = {};
    hawafez.forEach(function (h) { capacites[h.numero] = capaciteDe(h, capaciteGlobale); });
    procurations.forEach(function (p) {
      if (!p.hafza || !p.serie) return;
      (prises[p.hafza] = prises[p.hafza] || new Set()).add(String(p.serie));
      maxi[p.hafza] = Math.max(maxi[p.hafza] || 0, parseInt(p.serie, 10) || 0);
    });
    const liste = procurations.slice();
    const modifiees = [];
    liste.forEach(function (p, i) {
      if (!p.hafza || p.serie) return;
      const set = prises[p.hafza] = prises[p.hafza] || new Set();
      const capacite = capacites[p.hafza] || capaciteGlobale;
      let n = curseur[p.hafza] || 1;
      while (set.has(String(n))) n++;
      curseur[p.hafza] = n;
      // Classeur trop plein : on continue après le plus grand numéro (rien n'est perdu)
      if (n > capacite) n = (maxi[p.hafza] || 0) + 1;
      set.add(String(n));
      maxi[p.hafza] = Math.max(maxi[p.hafza] || 0, n);
      liste[i] = Object.assign({}, p, { serie: String(n) });
      modifiees.push(liste[i]);
    });
    return { procurations: liste, ajoutes: modifiees.length, modifiees: modifiees };
  }

  // « ٣، ٥، من ١٢ لـ ١٠٠ » (plages de numéros consécutifs)
  function texteNumeros(numeros) {
    const morceaux = [];
    let i = 0;
    while (i < numeros.length) {
      let j = i;
      while (j + 1 < numeros.length && numeros[j + 1] === numeros[j] + 1) j++;
      if (j - i >= 2) morceaux.push('من ' + enChiffresArabes(numeros[i]) + ' لـ ' + enChiffresArabes(numeros[j]));
      else for (let k = i; k <= j; k++) morceaux.push(enChiffresArabes(numeros[k]));
      i = j + 1;
    }
    return morceaux.join('، ');
  }

  function texteEtat(niveau) {
    if (niveau === 'plein') return 'الحافظة اتملت';
    if (niveau === 'presque') return 'الحافظة قربت تتملى';
    return '';
  }

  // « ٨٧ / ١٢٠ »
  function texteRemplissage(nombre, capacite) {
    return enChiffresArabes(nombre) + ' / ' + enChiffresArabes(capacite);
  }

  // Lecture d'une capacité saisie : '' = globale (null), sinon entier > 0, sinon false
  function capaciteSaisie(valeur) {
    const brut = String(valeur || '').trim();
    if (!brut) return null;
    if (!/^[0-9٠-٩۰-۹]+$/.test(brut)) return false;
    const n = parseInt(nombreSaisi(brut), 10);
    return n > 0 ? n : false;
  }

  /* Liste déroulante des classeurs dans le formulaire de procuration */
  function remplirSelectHafza(valeur) {
    const hawafez = trierHawafez(lireHawafez());
    const comptes = compterParHafza(lireProcurations(), idEdition);
    const globale = lireCapacite();
    el.hafza.textContent = '';
    el.hafza.appendChild(new Option('اختار الحافظة', ''));
    hawafez.forEach(function (h) {
      const texte = libelleHafza(h.numero) + (h.nom ? ' · ' + h.nom : '') + ' (' + texteRemplissage(comptes[h.numero] || 0, capaciteDe(h, globale)) + ')';
      el.hafza.appendChild(new Option(texte, h.numero));
    });
    el.hafza.appendChild(new Option('+ حافظة جديدة', NOUVELLE_HAFZA));
    if (valeur === undefined) {
      // Nouvelle procuration : le dernier classeur qui a encore de la place
      const ouvert = hawafez.slice().reverse().find(function (h) { return (comptes[h.numero] || 0) < capaciteDe(h, globale); });
      valeur = ouvert ? ouvert.numero : '';
    }
    el.hafza.value = trouverHafza(valeur, hawafez) ? String(valeur) : '';
    basculerNouvelleHafza(false);
  }

  /* Avertissement dans le formulaire (sans bloquer l'enregistrement) */
  // Numéro dans le classeur : premier libre (ou celui d'origine en modification)
  function remplirSerie() {
    const numero = el.hafza.value;
    el.serie.removeAttribute('aria-invalid');
    if (!numero || numero === NOUVELLE_HAFZA) {
      el.serie.value = '';
      el.serieAide.textContent = 'اختار الحافظة الأول.';
      return;
    }
    const capacite = capaciteDe(trouverHafza(numero, lireHawafez()), lireCapacite());
    const libre = prochainSerieLibre(numero, lireProcurations(), capacite, idEdition);
    const garde = placeOrigine && placeOrigine.hafza === numero && placeOrigine.serie;
    el.serie.value = enChiffresArabes(garde ? placeOrigine.serie : libre);
    el.serieAide.textContent = 'من ١ لـ ' + enChiffresArabes(capacite) + ' · ' +
      (libre ? 'أول رقم فاضي: ' + enChiffresArabes(libre) : 'مفيش رقم فاضي');
  }

  function verifierHafza() {
    const numero = el.hafza.value;
    el.avert.hidden = true;
    el.btnSuggeree.hidden = true;
    remplirSerie();
    if (!numero || numero === NOUVELLE_HAFZA) return;
    const globale = lireCapacite();
    const hawafez = lireHawafez();
    const capacite = capaciteDe(trouverHafza(numero, hawafez), globale);
    const procurations = lireProcurations();
    const deja = compterParHafza(procurations, idEdition)[numero] || 0;
    const etat = etatHafza(deja, capacite);
    if (etat.niveau === 'ok') return;
    const compte = '(' + texteRemplissage(deja, capacite) + ')';
    el.avert.classList.toggle('is-plein', etat.niveau === 'plein');
    if (etat.niveau === 'plein') {
      const suivante = prochaineHafzaLibre(numero, procurations, hawafez, globale, idEdition);
      el.avertTexte.textContent = libelleHafza(numero) + ' اتملت ' + compte + '. ' +
        (suivante.existe ? 'أقرب حافظة فيها مكان: رقم ' : 'مفيش حافظة بعدها فيها مكان، ممكن تعمل حافظة رقم ') +
        enChiffresArabes(suivante.numero) + '.';
      el.btnSuggeree.textContent = (suivante.existe ? 'استخدم الحافظة رقم ' : 'اعمل الحافظة رقم ') + enChiffresArabes(suivante.numero);
      el.btnSuggeree.dataset.numero = suivante.numero;
      el.btnSuggeree.hidden = false;
    } else {
      el.avertTexte.textContent = libelleHafza(numero) + ' قربت تتملى ' + compte + '.';
    }
    el.avert.hidden = false;
  }

  function basculerNouvelleHafza(ouvrir) {
    el.nouvelleHafza.hidden = !ouvrir;
    el.nhErreur.hidden = true;
    if (ouvrir) {
      const max = lireHawafez().reduce(function (m, h) { return Math.max(m, parseInt(h.numero, 10) || 0); }, 0);
      el.nhNumero.value = enChiffresArabes(max + 1);
      el.nhCapacite.value = '';
      el.nhCapacite.placeholder = enChiffresArabes(lireCapacite()) + ' (السعة العامة)';
      el.nhNom.value = '';
      el.nhNumero.focus();
    }
  }

  el.hafza.addEventListener('change', function () {
    basculerNouvelleHafza(el.hafza.value === NOUVELLE_HAFZA);
    verifierHafza();
  });
  el.btnSuggeree.addEventListener('click', function () {
    const numero = el.btnSuggeree.dataset.numero;
    creerHafza(numero, null, '');   // sans effet si le classeur existe déjà
    remplirSelectHafza(numero);
    verifierHafza();
    el.hafza.focus();
    rafraichir();
  });
  el.nhAnnuler.addEventListener('click', function () {
    remplirSelectHafza();
    verifierHafza();
    el.hafza.focus();
  });
  el.nhAjouter.addEventListener('click', function () {
    const numero = nombreSaisi(el.nhNumero.value);
    const capacite = capaciteSaisie(el.nhCapacite.value);
    let erreur = '';
    let champ = null;
    if (!numero || numero === '0' || !/^[0-9٠-٩۰-۹\s]+$/.test(el.nhNumero.value.trim())) { erreur = 'اكتب رقم الحافظة (أرقام بس).'; champ = el.nhNumero; }
    else if (trouverHafza(numero, lireHawafez())) { erreur = 'الحافظة رقم ' + enChiffresArabes(numero) + ' موجودة بالفعل، اختارها من القايمة.'; champ = el.nhNumero; }
    else if (capacite === false) { erreur = 'اكتب السعة بالأرقام بس، أو سيبها فاضية.'; champ = el.nhCapacite; }
    [el.nhNumero, el.nhCapacite].forEach(function (c) { c.removeAttribute('aria-invalid'); });
    if (erreur) {
      el.nhErreur.textContent = erreur;
      el.nhErreur.hidden = false;
      champ.setAttribute('aria-invalid', 'true');
      champ.focus();
      return;
    }
    creerHafza(numero, capacite, el.nhNom.value.trim());
    remplirSelectHafza(numero);
    verifierHafza();
    el.hafza.focus();
    rafraichir();
  });

  /* Réglage de la capacité globale + formulaire classeur */
  const eh = {
    form: document.getElementById('form-capacite'),
    champ: document.getElementById('capacite'),
    erreur: document.getElementById('erreur-capacite'),
    ok: document.getElementById('capacite-ok'),
    liste: document.getElementById('liste-hawafez'),
    pied: document.getElementById('pied-hawafez'),
    vide: document.getElementById('vide-hawafez'),
    btnAjout: document.getElementById('btn-ajout-hafza'),
    carte: document.getElementById('carte-hafza'),
    titreForm: document.getElementById('titre-form-hafza'),
    formHafza: document.getElementById('form-hafza'),
    aideCapacite: document.getElementById('h-capacite-aide'),
    erreurHafza: document.getElementById('erreur-hafza'),
    btnSauver: document.getElementById('btn-sauver-hafza'),
    btnAnnuler: document.getElementById('btn-annuler-hafza')
  };
  const ouverts = {};          // classeurs dépliés : { "7": true }
  let idHafzaEdition = null;   // classeur en cours de modification

  eh.champ.value = enChiffresArabes(lireCapacite());
  eh.champ.addEventListener('input', function () { eh.ok.hidden = true; });

  eh.form.addEventListener('submit', function (e) {
    e.preventDefault();
    const n = capaciteSaisie(eh.champ.value);
    eh.ok.hidden = true;
    if (!n) {
      eh.erreur.textContent = 'اكتب السعة بالأرقام بس (مثال: ١٠٠).';
      eh.erreur.hidden = false;
      eh.champ.setAttribute('aria-invalid', 'true');
      eh.champ.focus();
      return;
    }
    // Pas en dessous d'un numéro déjà utilisé dans un classeur sans capacité propre
    const procurations = lireProcurations();
    const max = lireHawafez().filter(function (h) { return !h.capacite; })
      .reduce(function (m, h) { return Math.max(m, serieMax(h.numero, procurations)); }, 0);
    if (n < max) {
      eh.erreur.textContent = 'فيه توكيل رقمه ' + enChiffresArabes(max) + ' جوه حافظة. السعة لازم ' + enChiffresArabes(max) + ' أو أكتر.';
      eh.erreur.hidden = false;
      eh.champ.setAttribute('aria-invalid', 'true');
      eh.champ.focus();
      return;
    }
    eh.erreur.hidden = true;
    eh.champ.removeAttribute('aria-invalid');
    ecrireReglage('capacite', n);
    eh.champ.value = enChiffresArabes(n);
    eh.ok.hidden = false;
    rafraichir();
  });

  function ouvrirFormulaireHafza(h) {
    idHafzaEdition = h ? h.id : null;
    eh.formHafza.reset();
    eh.titreForm.textContent = h ? 'تعديل ' + libelleHafza(h.numero) : 'حافظة جديدة';
    eh.btnSauver.textContent = h ? 'احفظ التعديل' : 'احفظ الحافظة';
    eh.erreurHafza.hidden = true;
    eh.formHafza.querySelectorAll('[aria-invalid]').forEach(function (x) { x.removeAttribute('aria-invalid'); });
    const f = eh.formHafza.elements;
    const globale = lireCapacite();
    if (h) {
      f.numero.value = enChiffresArabes(h.numero);
      f.capacite.value = h.capacite ? enChiffresArabes(h.capacite) : '';
      f.nom.value = h.nom || '';
    } else {
      const max = lireHawafez().reduce(function (m, x) { return Math.max(m, parseInt(x.numero, 10) || 0); }, 0);
      f.numero.value = enChiffresArabes(max + 1);
    }
    f.capacite.placeholder = enChiffresArabes(globale);
    eh.aideCapacite.textContent = 'سيبها فاضية تاخد السعة العامة (' + enChiffresArabes(globale) + ').';
    eh.carte.hidden = false;
    eh.btnAjout.setAttribute('aria-expanded', 'true');
    eh.carte.scrollIntoView({ behavior: 'smooth', block: 'start' });
    f.numero.focus({ preventScroll: true });
  }

  function fermerFormulaireHafza() {
    idHafzaEdition = null;
    eh.carte.hidden = true;
    eh.btnAjout.setAttribute('aria-expanded', 'false');
  }

  eh.btnAjout.addEventListener('click', function () {
    if (eh.carte.hidden || idHafzaEdition) ouvrirFormulaireHafza(null);
    else fermerFormulaireHafza();
  });
  eh.btnAnnuler.addEventListener('click', function () { fermerFormulaireHafza(); eh.btnAjout.focus(); });

  eh.formHafza.addEventListener('submit', function (e) {
    e.preventDefault();
    const f = eh.formHafza.elements;
    const numero = nombreSaisi(f.numero.value);
    const capacite = capaciteSaisie(f.capacite.value);
    const hawafez = lireHawafez();
    const autre = trouverHafza(numero, hawafez);
    let erreur = '';
    let champ = null;
    if (!numero || numero === '0' || !/^[0-9٠-٩۰-۹\s]+$/.test(f.numero.value.trim())) { erreur = 'اكتب رقم الحافظة (أرقام بس).'; champ = f.numero; }
    else if (autre && autre.id !== idHafzaEdition) { erreur = 'فيه حافظة بنفس الرقم.'; champ = f.numero; }
    else if (capacite === false) { erreur = 'اكتب السعة بالأرقام بس، أو سيبها فاضية.'; champ = f.capacite; }
    else if (idHafzaEdition) {
      // La capacité ne peut pas descendre sous un numéro déjà utilisé dans ce classeur
      const ancien = hawafez.find(function (h) { return h.id === idHafzaEdition; });
      const max = serieMax(ancien.numero, lireProcurations());
      if ((capacite || lireCapacite()) < max) {
        erreur = 'فيه توكيل رقمه ' + enChiffresArabes(max) + ' جوه الحافظة دي. السعة لازم ' + enChiffresArabes(max) + ' أو أكتر.';
        champ = f.capacite;
      }
    }
    eh.formHafza.querySelectorAll('[aria-invalid]').forEach(function (x) { x.removeAttribute('aria-invalid'); });
    if (erreur) {
      eh.erreurHafza.textContent = erreur;
      eh.erreurHafza.hidden = false;
      champ.setAttribute('aria-invalid', 'true');
      champ.focus();
      return;
    }
    const valeurs = { numero: numero, capacite: capacite, nom: f.nom.value.trim().replace(/\s+/g, ' ') };
    if (idHafzaEdition) {
      const h = trouverParId('hawafez', idHafzaEdition);
      const ancien = h.numero;
      mettreElement('hawafez', Object.assign({}, h, valeurs));
      // Renumérotation : les procurations suivent leur classeur (seules elles sont réécrites)
      if (ancien !== numero) {
        procurationsDuHafza(ancien).forEach(function (p) {
          mettreElement('procurations', Object.assign({}, p, { hafza: numero }));
        });
        if (ouverts[ancien]) { ouverts[numero] = true; delete ouverts[ancien]; }
      }
    } else {
      mettreElement('hawafez', Object.assign({ id: nouvelId('h') }, valeurs));
    }
    fermerFormulaireHafza();
    rafraichir();
    const bouton = eh.liste.querySelector('[data-numero="' + numero + '"]');
    if (bouton) { bouton.scrollIntoView({ behavior: 'smooth', block: 'center' }); bouton.focus({ preventScroll: true }); }
  });

  /* Liste de tous les classeurs (vides compris), triés par numéro, par lots de 50.
     Le contenu d'un classeur (ses procurations) n'est construit qu'à l'ouverture. */
  let ordreHawafez = [];

  function htmlHafza(h, nombre, globale) {
    const numero = h.numero;
    const capacite = capaciteDe(h, globale);
    const etat = etatHafza(nombre, capacite);
    const id = echapper(h.id);
    const ouvert = !!ouverts[numero];
    return '<li class="hafza is-' + etat.niveau + '" data-id="' + id + '">' +
      '<button type="button" class="hafza-bouton" data-action="basculer" data-numero="' + echapper(numero) + '" aria-expanded="' + ouvert + '" aria-controls="hafza-' + id + '">' +
      '<span class="hafza-ligne"><span class="hafza-titre">' + echapper(libelleHafza(numero)) + '<span class="hafza-chevron" aria-hidden="true">‹</span></span>' +
      // « ٨٧ / ١٢٠ » : nombre de procurations / capacité du classeur
      '<bdi class="hafza-compte">' + echapper(texteRemplissage(nombre, capacite)) + '</bdi></span>' +
      (h.nom ? '<span class="hafza-nom">' + echapper(h.nom) + '</span>' : '') +
      '<span class="barre" aria-hidden="true"><span style="width:' + etat.pourcent + '%"></span></span>' +
      '<span class="hafza-etat">' + echapper((texteEtat(etat.niveau) || (nombre ? 'مليانة ' + enChiffresArabes(etat.pourcent) + '٪' : 'فاضية')) +
        (h.capacite ? ' · سعة خاصة' : '')) + '</span></button>' +
      '<div class="tawkil-actions hafza-actions"><button type="button" class="btn-link" data-action="modifier">تعديل</button>' +
      '<button type="button" class="btn-link btn-link-danger" data-action="supprimer">حذف</button></div>' +
      '<p class="hafza-message" role="status" hidden></p>' +
      '<div class="confirm" hidden><p><strong>متأكد؟ </strong>' + echapper('هتتمسح ' + libelleHafza(numero) + ' (فاضية).') + '</p>' +
      '<div class="confirm-boutons"><button type="button" class="btn btn-danger" data-action="oui">أيوه، امسح</button>' +
      '<button type="button" class="btn btn-outline" data-action="non">لأ، رجوع</button></div></div>' +
      '<ul class="liste hafza-contenu" id="hafza-' + id + '"' + (ouvert ? '>' + htmlContenuHafza(h) : ' hidden>') + '</ul></li>';
  }

  function procurationsDuHafza(numero) {
    const h = LIENS.parHafza.get(String(numero));
    return idsVersProcurations(h && h.ids);
  }

  // Numéros libres, puis les procurations du classeur dans l'ordre de leur numéro
  function htmlContenuHafza(h) {
    const procurations = lireProcurations();
    const capacite = capaciteDe(h, lireCapacite());
    const libres = numerosLibres(h.numero, procurations, capacite, null);
    const clients = lireClients();
    return '<li class="hafza-libres"><strong>الأرقام الفاضية: </strong>' + echapper(libres.length ? texteNumeros(libres) : 'مفيش، الحافظة اتملت.') + '</li>' +
      procurationsDuHafza(h.numero)
        .sort(function (a, b) { return (parseInt(a.serie, 10) || 0) - (parseInt(b.serie, 10) || 0); })
        .map(function (p) { return htmlProcuration(p, clients, { actions: false }); }).join('');
  }

  function lotHawafez(debut, fin) {
    const comptes = compterParHafza(lireProcurations(), null);
    const globale = lireCapacite();
    return ordreHawafez.slice(debut, fin).map(function (h) { return htmlHafza(h, comptes[h.numero] || 0, globale); }).join('');
  }

  function afficherHawafez() {
    ordreHawafez = trierHawafez(lireHawafez());
    const n = Math.min(affiches.hawafez, ordreHawafez.length);
    eh.liste.innerHTML = lotHawafez(0, n);
    majPied(eh.pied, n, ordreHawafez.length);
    eh.vide.hidden = ordreHawafez.length > 0;
    compter('compte-hawafez', ordreHawafez.length);
  }

  function lotSuivantHawafez() {
    const debut = eh.liste.children.length;
    const fin = Math.min(debut + TAILLE_LOT, ordreHawafez.length);
    eh.liste.insertAdjacentHTML('beforeend', lotHawafez(debut, fin));
    affiches.hawafez = fin;
    majPied(eh.pied, fin, ordreHawafez.length);
  }

  // Délégation : un seul écouteur pour tous les classeurs
  eh.liste.addEventListener('click', function (e) {
    const bouton = e.target.closest('[data-action]');
    const li = bouton && bouton.closest('li.hafza');
    if (!li) return;
    const h = trouverParId('hawafez', li.dataset.id);
    if (!h) return;
    const action = bouton.dataset.action;
    const contenu = li.querySelector('.hafza-contenu');
    const confirmation = li.querySelector('.confirm');
    const message = li.querySelector('.hafza-message');
    if (action === 'basculer') {
      ouverts[h.numero] = !ouverts[h.numero];
      bouton.setAttribute('aria-expanded', String(ouverts[h.numero]));
      if (ouverts[h.numero]) contenu.innerHTML = htmlContenuHafza(h);   // construit à l'ouverture
      contenu.hidden = !ouverts[h.numero];
    } else if (action === 'modifier') {
      ouvrirFormulaireHafza(h);
    } else if (action === 'supprimer') {
      const nombre = compterParHafza(lireProcurations(), null)[h.numero] || 0;
      if (nombre) {
        // Classeur non vide : pas de suppression, explication dans la page
        message.textContent = 'مينفعش تمسح ' + libelleHafza(h.numero) + ' وفيها ' + enChiffresArabes(nombre) +
          (nombre === 1 ? ' توكيل' : ' توكيلات') + '. انقلهم لحافظة تانية الأول.';
        message.hidden = false;
        return;
      }
      confirmation.hidden = !confirmation.hidden;
      if (!confirmation.hidden) li.querySelector('[data-action="non"]').focus();
    } else if (action === 'non') {
      confirmation.hidden = true;
      li.querySelector('[data-action="supprimer"]').focus();
    } else if (action === 'oui') {
      retirerElement('hawafez', h.id);
      if (idHafzaEdition === h.id) fermerFormulaireHafza();
      rafraichir();
      eh.btnAjout.focus();
    }
  });


  /* ---------------------------------------------------------
     8. Recherche
     ---------------------------------------------------------
     Chaque mot de la recherche doit correspondre (ET) :
     - nombre    → début du numéro de procuration, année, ou classeur exact ;
     - une lettre → la lettre de la procuration (أ = ا = إ) ;
     - un mot    → contenu dans un nom de client, le bureau ou le type.
     « ١٢٣٤أ » et « 1234/أ/2026 » sont découpés en mots.
     --------------------------------------------------------- */

  const MOTS_IGNORES = ['توكيل', 'رقم', 'حرف', 'لسنه', 'سنه', 'الحافظه', 'حافظه', 'في', 'مكتب', 'توثيق'];

  function motsRecherche(requete) {
    return normaliserTexte(requete)
      .replace(/(\d)(\D)/g, '$1 $2')
      .replace(/(\D)(\d)/g, '$1 $2')
      .split(/[\s\/\\\-_.،,؛:()«»"']+/)
      .filter(function (m) { return m && MOTS_IGNORES.indexOf(m) === -1; });
  }

  /* --- Tables de correspondance (liens), calculées une fois ---
     Mises à jour élément par élément (surChangement) au lieu de parcourir
     toute la base à chaque affichage :
       parClient : id client → Set des ids de ses procurations
       parHafza  : numéro de classeur → { ids: Set, series: Map numéro → procuration }
       parNom    : nom normalisé → Set des ids de clients (homonymes)
       parCle    : numéro|lettre|année|bureau → Set des ids (doublons)
       audiences : nom normalisé → audiences de l'agenda (calculé à la demande)
     + nombre d'annulées et ordres de tri gardés jusqu'au prochain changement. */
  const LIENS = {
    parClient: new Map(), parHafza: new Map(), parNom: new Map(), parCle: new Map(),
    audiences: null, annulees: 0, triProcurations: null, triClients: null, retouchesTri: 0
  };

  // Ordre de tri gardé : un élément changé est retiré puis réinséré à sa place
  // (recherche dichotomique) au lieu de tout retrier. Après beaucoup de
  // changements d'un coup (import), on laisse le prochain affichage retrier.
  function retoucherTri(cle, comparer, ancien, nouveau) {
    const t = LIENS[cle];
    if (!t) return;
    if (++LIENS.retouchesTri > 300) { LIENS.triProcurations = null; LIENS.triClients = null; return; }
    if (ancien) { const i = t.indexOf(ancien); if (i !== -1) t.splice(i, 1); }
    if (!nouveau) return;
    let bas = 0;
    let haut = t.length;
    while (bas < haut) {
      const milieu = (bas + haut) >> 1;
      if (comparer(t[milieu], nouveau) <= 0) bas = milieu + 1; else haut = milieu;
    }
    t.splice(bas, 0, nouveau);
  }
  function comparerClients(a, b) { return triArabe(a.nom, b.nom); }

  function ajouterDans(table, cle, id) {
    let e = table.get(cle);
    if (!e) { e = new Set(); table.set(cle, e); }
    e.add(id);
  }
  function retirerDe(table, cle, id) {
    const e = table.get(cle);
    if (!e) return;
    e.delete(id);
    if (!e.size) table.delete(cle);
  }

  function lierProcuration(p, ajout) {
    (p.clients || []).forEach(function (id) { (ajout ? ajouterDans : retirerDe)(LIENS.parClient, id, p.id); });
    (ajout ? ajouterDans : retirerDe)(LIENS.parCle, cleProcuration(p), p.id);
    if (p.annule) LIENS.annulees += ajout ? 1 : -1;
    if (!p.hafza) return;
    const k = String(p.hafza);
    let h = LIENS.parHafza.get(k);
    if (!h) {
      if (!ajout) return;
      h = { ids: new Set(), series: new Map() };
      LIENS.parHafza.set(k, h);
    }
    if (ajout) {
      h.ids.add(p.id);
      if (p.serie) h.series.set(String(p.serie), p);
    } else {
      h.ids.delete(p.id);
      if (p.serie && h.series.get(String(p.serie)) === p) {
        h.series.delete(String(p.serie));
        // Autre procuration au même numéro (anciennes données) : elle reprend la place
        h.ids.forEach(function (id) { const x = D.parId.procurations.get(id); if (x && String(x.serie) === String(p.serie)) h.series.set(String(p.serie), x); });
      }
      if (!h.ids.size) LIENS.parHafza.delete(k);
    }
  }

  function lierClient(c, ajout) {
    (ajout ? ajouterDans : retirerDe)(LIENS.parNom, normaliseCache(c.nom), c.id);
  }

  surChangement.push(function (magasin, ancien, nouveau) {
    if (magasin === 'tout') {
      LIENS.parClient = new Map(); LIENS.parHafza = new Map(); LIENS.parNom = new Map(); LIENS.parCle = new Map();
      LIENS.annulees = 0;
      D.procurations.forEach(function (p) { lierProcuration(p, true); });
      D.clients.forEach(function (c) { lierClient(c, true); });
      LIENS.audiences = null; LIENS.triProcurations = null; LIENS.triClients = null;
    } else if (magasin === 'procurations') {
      if (ancien) lierProcuration(ancien, false);
      if (nouveau) lierProcuration(nouveau, true);
      retoucherTri('triProcurations', comparerProcurations, ancien, nouveau);
    } else if (magasin === 'clients') {
      if (ancien) lierClient(ancien, false);
      if (nouveau) lierClient(nouveau, true);
      retoucherTri('triClients', comparerClients, ancien, nouveau);
    }
  });

  function idsVersProcurations(ids) {
    const liste = [];
    if (ids) ids.forEach(function (id) { const p = D.parId.procurations.get(id); if (p) liste.push(p); });
    return liste;
  }

  // Nombre de procurations d'un client (table)
  function nbProcurationsClient(id) {
    const e = LIENS.parClient.get(id);
    return e ? e.size : 0;
  }

  // Audiences de l'agenda d'un nom (table construite une fois par chargement)
  function audiencesDuNom(nom) {
    if (!LIENS.audiences) {
      LIENS.audiences = new Map();
      lireAudiences().forEach(function (a) {
        if (!a || !a.client) return;
        const n = normaliserTexte(a.client);
        if (!LIENS.audiences.has(n)) LIENS.audiences.set(n, []);
        LIENS.audiences.get(n).push(a);
      });
    }
    return (LIENS.audiences.get(normaliserTexte(nom)) || []).slice();
  }

  // Procuration déjà enregistrée (numéro + lettre + année + bureau), sauf idExclu
  function procurationDoublon(p, idExclu) {
    const e = LIENS.parCle.get(cleProcuration(p));
    if (!e) return false;
    for (const id of e) if (id !== idExclu) return true;
    return false;
  }

  /* --- Index de recherche en mémoire ---
     Une entrée par procuration et par client, textes DÉJÀ normalisés
     (chiffres arabes / occidentaux, أ/إ/ا, ة/ه, ى/ي, espaces) : la recherche
     ne normalise plus rien, elle compare. Construit au chargement, mis à
     jour à chaque ajout / modification / suppression (surChangement). */


  function entreeProcuration(p, nomsN) {
    return {
      p: p,
      numero: String(p.numero || ''), annee: String(p.annee || ''), hafza: String(p.hafza || ''), serie: String(p.serie || ''),
      lettre: normaliseCache(p.lettre),
      // noms des clients | bureau | type (le séparateur n'apparaît jamais dans un mot cherché)
      texte: nomsN.join('|') + '|' + normaliseCache(p.bureau) + '|' + normaliseCache(p.type)
    };
  }

  // Client : nom normalisé + carte et téléphone en chiffres occidentaux
  function entreeClient(c, nomN) {
    return { c: c, nom: nomN, carte: c.carte ? chiffresOccidentaux(c.carte).replace(/\D/g, '') : '', mobile: c.mobile ? chiffresOccidentaux(c.mobile).replace(/\D/g, '') : '' };
  }

  // Index complet (fonction pure, testée) : { procurations: Map id → entrée, clients: Map id → entrée }
  function creerIndex(procurations, clients) {
    const noms = new Map();
    const indexClients = new Map();
    clients.forEach(function (c) {
      const n = normaliseCache(c.nom);
      noms.set(c.id, n);
      indexClients.set(c.id, entreeClient(c, n));
    });
    const indexProcurations = new Map();
    procurations.forEach(function (p) {
      indexProcurations.set(p.id, entreeProcuration(p, (p.clients || []).map(function (id) { return noms.get(id); }).filter(Boolean)));
    });
    return { procurations: indexProcurations, clients: indexClients };
  }

  function nomsIndexes(p, index) {
    return (p.clients || []).map(function (id) { const e = index.clients.get(id); return e ? e.nom : null; }).filter(Boolean);
  }

  // Mise à jour d'un élément (fonction pure sur l'index, testée)
  function majIndex(index, magasin, ancien, nouveau) {
    if (magasin === 'procurations') {
      if (ancien) index.procurations.delete(ancien.id);
      if (nouveau) index.procurations.set(nouveau.id, entreeProcuration(nouveau, nomsIndexes(nouveau, index)));
    } else if (magasin === 'clients') {
      if (ancien) index.clients.delete(ancien.id);
      if (nouveau) index.clients.set(nouveau.id, entreeClient(nouveau, normaliseCache(nouveau.nom)));
      // Nom changé ou client supprimé : ses procurations sont réindexées
      // (nouveau client : aucune procuration ne pointe encore vers lui)
      if (ancien && (!nouveau || ancien.nom !== nouveau.nom)) {
        const id = ancien.id;
        index.procurations.forEach(function (e) {
          if ((e.p.clients || []).indexOf(id) !== -1) index.procurations.set(e.p.id, entreeProcuration(e.p, nomsIndexes(e.p, index)));
        });
      }
    }
  }

  // Construit après le premier affichage (ou à la première recherche) pour
  // ne pas retarder le chargement ; ensuite tenu à jour élément par élément
  let INDEX = null;
  function indexRecherche() {
    if (!INDEX) INDEX = creerIndex(D.procurations, D.clients);
    return INDEX;
  }
  surChangement.push(function (magasin, ancien, nouveau) {
    if (magasin === 'tout') INDEX = null;
    else if (INDEX) majIndex(INDEX, magasin, ancien, nouveau);
  });

  function motCorrespond(mot, e) {
    if (/^\d+$/.test(mot)) return e.numero.indexOf(mot) === 0 || e.annee === mot || e.hafza === mot || e.serie === mot;
    if (mot.length === 1) return e.lettre === mot;
    return e.texte.indexOf(mot) !== -1;
  }

  // « ٧/٢٣ », « حافظة ٧ رقم ٢٣ », « الحافظة ٧، رقم ٢٣ » → { hafza: '7', serie: '23' }
  function requetePlace(requete) {
    const t = normaliserTexte(requete);
    const m = /^(?:ال)?(?:حافظه\s*)?(?:رقم\s*)?(\d+)\s*\/\s*(\d+)$/.exec(t) ||
      /^(?:ال)?حافظه\s*(?:رقم\s*)?(\d+)\s*[،,]?\s*(?:رقم|مسلسل)\s*(\d+)$/.exec(t);
    return m ? { hafza: String(parseInt(m[1], 10)), serie: String(parseInt(m[2], 10)) } : null;
  }

  // Recherche dans un index (fonction pure, testée) : TOUTE la base, pas seulement l'affiché
  // → { procurations: [...] (triées), clients: [...] }
  function rechercherIndex(requete, index) {
    // Place exacte dans un classeur (sinon recherche normale, ex. « 1234/2026 »)
    const place = requetePlace(requete);
    if (place) {
      const exactes = [];
      index.procurations.forEach(function (e) { if (e.hafza === place.hafza && e.serie === place.serie) exactes.push(e.p); });
      if (exactes.length) return { procurations: exactes, clients: [] };
    }
    const mots = motsRecherche(requete);
    if (!mots.length) return { procurations: [], clients: [] };
    const trouvees = [];
    index.procurations.forEach(function (e) {
      if (mots.every(function (m) { return motCorrespond(m, e); })) trouvees.push(e.p);
    });
    // Clients : nom ; un nombre d'au moins 4 chiffres peut aussi être le début de la carte ou du téléphone
    const clientsTrouves = [];
    index.clients.forEach(function (e) {
      const ok = mots.every(function (m) {
        if (/^\d+$/.test(m)) return e.nom.indexOf(m) !== -1 || (m.length >= 4 && (e.carte.indexOf(m) === 0 || e.mobile.indexOf(m) === 0));
        if (m.length === 1) return e.nom === m || e.nom.indexOf(m) === 0 || e.nom.indexOf(' ' + m) !== -1;
        return e.nom.indexOf(m) !== -1;
      });
      if (ok) clientsTrouves.push(e.c);
    });
    return { procurations: trierProcurations(trouvees), clients: clientsTrouves };
  }

  // Même recherche sur des listes (tests) : index construit pour l'occasion
  function rechercher(requete, procurations, clients) {
    return rechercherIndex(requete, creerIndex(procurations, clients));
  }

  // « توكيل رقم ١٢٣٤ حرف أ لسنة ٢٠٢٦، في الحافظة رقم ٧ »
  function phraseResultat(p) {
    return titreProcuration(p) + '، في ' + libellePlace(p);
  }

  const er = {
    champ: document.getElementById('recherche'),
    bloc: document.getElementById('resultats'),
    resume: document.getElementById('resultats-resume'),
    liste: document.getElementById('liste-resultats'),
    pied: document.getElementById('pied-resultats')
  };

  // Ouvre l'onglet des procurations et montre la carte
  function montrerProcuration(id) {
    activerOnglet(document.getElementById('onglet-tawkilat'), false);
    filtre = 'tous';
    epingle = id;   // montrée en tête, même si elle est loin dans la liste
    afficherProcurations();
    const carte = document.getElementById('tawkil-' + id);
    if (!carte) return;
    carte.classList.remove('is-new');
    void carte.offsetWidth;   // relance l'animation
    carte.classList.add('is-new');
    carte.scrollIntoView({ behavior: 'smooth', block: 'center' });
    const bouton = carte.querySelector('.tawkil-actions .btn-link');
    if (bouton) bouton.focus({ preventScroll: true });
  }

  // Résultats (clients puis procurations), affichés par lots de 50
  let resultats = [];
  let derniereRequete = '';

  function htmlResultat(r, clients) {
    if (r.type === 'client') {
      const c = r.el;
      const n = nbProcurationsClient(c.id);
      return '<li><button type="button" class="resultat" data-type="client" data-id="' + echapper(c.id) + '">' +
        '<strong>' + echapper('موكل: ' + libelleClient(c)) + '</strong>' +
        echapper([c.adresse, enChiffresArabes(n) + (n === 1 ? ' توكيل' : ' توكيلات')].filter(Boolean).join(' · ')) + '</button></li>';
    }
    const p = r.el;
    return '<li><button type="button" class="resultat' + (p.annule ? ' is-annule' : '') + '" data-type="procuration" data-id="' + echapper(p.id) + '">' +
      '<strong>' + echapper(phraseResultat(p)) + (p.annule ? '<span class="badge badge-annule">ملغي</span>' : '') + '</strong>' +
      echapper([libellesClients(p, clients).join('، '), libelleBureau(p.bureau)].filter(Boolean).join(' · ')) + '</button></li>';
  }

  function lotResultats(debut, fin) {
    const clients = lireClients();
    return resultats.slice(debut, fin).map(function (r) { return htmlResultat(r, clients); }).join('');
  }

  function afficherRecherche() {
    const requete = er.champ.value.trim();
    if (!requete) { er.bloc.hidden = true; er.liste.textContent = ''; resultats = []; derniereRequete = ''; return; }
    const r = rechercherIndex(requete, indexRecherche());
    resultats = r.clients.map(function (c) { return { type: 'client', el: c }; })
      .concat(r.procurations.map(function (p) { return { type: 'procuration', el: p }; }));
    // Nouvelle recherche : premier lot ; même recherche (données modifiées) : on garde ce qui était affiché
    if (requete !== derniereRequete) affiches.recherche = TAILLE_LOT;
    derniereRequete = requete;
    const n = Math.min(affiches.recherche, resultats.length);
    er.liste.innerHTML = lotResultats(0, n);
    majPied(er.pied, n, resultats.length);
    const total = resultats.length;
    er.resume.textContent = total
      ? (total === 1 ? 'لقينا نتيجة واحدة' : 'لقينا ' + nombreLisible(total) + ' نتيجة' +
        ' (' + [r.clients.length ? nombreLisible(r.clients.length) + ' موكل' : '', r.procurations.length ? nombreLisible(r.procurations.length) + ' توكيل' : ''].filter(Boolean).join(' و') + ')')
      : 'مفيش نتيجة لـ «' + requete + '».';
    er.bloc.hidden = false;
  }

  function lotSuivantResultats() {
    const debut = er.liste.children.length;
    const fin = Math.min(debut + TAILLE_LOT, resultats.length);
    er.liste.insertAdjacentHTML('beforeend', lotResultats(debut, fin));
    affiches.recherche = fin;
    majPied(er.pied, fin, resultats.length);
  }

  // Délégation : un seul écouteur pour tous les résultats
  er.liste.addEventListener('click', function (e) {
    const b = e.target.closest('.resultat');
    if (!b) return;
    if (b.dataset.type === 'client') ouvrirFiche(b.dataset.id);
    else montrerProcuration(b.dataset.id);
  });
  er.pied.querySelector('.lot-plus').addEventListener('click', lotSuivantResultats);

  // Recherche lancée 300 ms après la dernière frappe (fonction testée)
  const DELAI_RECHERCHE = 300;
  function retarder(fonction, delai) {
    let minuteur = null;
    const f = function () {
      clearTimeout(minuteur);
      minuteur = setTimeout(function () { minuteur = null; fonction(); }, delai);
    };
    f.annuler = function () { clearTimeout(minuteur); minuteur = null; };
    return f;
  }
  const rechercheRetardee = retarder(afficherRecherche, DELAI_RECHERCHE);

  er.champ.addEventListener('input', function () {
    // Champ vidé : on efface tout de suite
    if (!er.champ.value.trim()) { rechercheRetardee.annuler(); afficherRecherche(); }
    else rechercheRetardee();
  });
  er.champ.addEventListener('keydown', function (e) {
    if (e.key === 'Escape') { er.champ.value = ''; rechercheRetardee.annuler(); afficherRecherche(); }
  });


  /* ---------------------------------------------------------
     9. Outils de démo : exemples, export, effacement
     --------------------------------------------------------- */

  // Exemples 100 % FICTIFS (noms « فلان / علان / ترتان », numéros inventés) :
  // le dépôt est public, jamais de vraies données ici.
  const EXEMPLES_CLIENTS = [
    { cle: 'f', nom: 'فلان الفلاني', adresse: 'شارع ١٠، سموحة، الإسكندرية' },
    { cle: 'a', nom: 'علان العلاني', adresse: 'شارع ٢٥، ميامي، الإسكندرية' },
    { cle: 't', nom: 'ترتان الترتاني', adresse: 'شارع ٧، محرم بك، الإسكندرية' }
  ];
  // 6 procurations dans 2 classeurs (1 et 2) : une annulée, une à 2 clients
  const EXEMPLES_PROCURATIONS = [
    { numero: '1001', lettre: 'أ', annee: '2026', date: '2026-01-12', type: 'عام قضايا', bureau: 'سيدي جابر', clients: ['f'], hafza: '1', notes: '', annule: false },
    { numero: '1002', lettre: 'أ', annee: '2026', date: '2026-01-12', type: 'عام قضايا', bureau: 'سيدي جابر', clients: ['f', 'a'], hafza: '1', notes: 'توكيل مشترك (مثال)', annule: false },
    { numero: '457', lettre: 'ب', annee: '2025', date: '2025-06-03', type: 'خاص', bureau: 'المنشية', clients: ['a'], hafza: '1', notes: '', annule: false },
    { numero: '2310', lettre: 'ج', annee: '2026', date: '2026-03-22', type: 'عام', bureau: 'محرم بك', clients: ['t'], hafza: '2', notes: '', annule: false },
    { numero: '88', lettre: 'د', annee: '2024', date: '2024-11-30', type: 'عام قضايا', bureau: 'المنشية', clients: ['t'], hafza: '2', notes: 'اتلغى (مثال)', annule: true },
    { numero: '3105', lettre: 'أ', annee: '2026', date: '2026-05-18', type: 'عام قضايا', bureau: 'سيدي جابر', clients: ['a'], hafza: '2', notes: '', annule: false }
  ];

  // Ajoute les exemples sans doublon (client de même nom réutilisé, procuration déjà là ignorée)
  function chargerExemples() {
    const clients = lireClients();
    const procurations = lireProcurations();
    const ids = {};
    let nbClients = 0;
    let nbProcurations = 0;
    EXEMPLES_CLIENTS.forEach(function (ex) {
      let c = clients.find(function (x) { return normaliserTexte(x.nom) === normaliserTexte(ex.nom); });
      if (!c) {
        c = mettreElement('clients', { id: nouvelId('c'), nom: ex.nom, adresse: ex.adresse, mobile: '', carte: '' });
        nbClients++;
      }
      ids[ex.cle] = c.id;
    });
    EXEMPLES_PROCURATIONS.forEach(function (ex) {
      if (procurationDoublon(ex, null)) return;
      mettreElement('procurations', Object.assign({}, ex, { id: nouvelId('p'), clients: ex.clients.map(function (k) { return ids[k]; }) }));
      nbProcurations++;
    });
    assurerCoherence();
    return { clients: nbClients, procurations: nbProcurations };
  }

  // Toutes les données Galsa du téléphone, dans un seul objet
  function donneesExport() {
    return {
      application: 'Galsa',
      format: 1,
      exporte_le: new Date().toISOString(),
      agenda: lireAudiences(),
      clients: lireClients(),
      procurations: lireProcurations(),
      types_procuration: D.types,
      bureaux: D.bureaux,
      capacite_classeur: lireCapacite(),
      classeurs: lireHawafez()
    };
  }

  const eo = {
    exemples: document.getElementById('btn-exemples'),
    exporter: document.getElementById('btn-exporter'),
    statut: document.getElementById('statut-outils'),
    reset: document.getElementById('btn-reset'),
    confirm: document.getElementById('confirm-reset'),
    oui: document.getElementById('btn-reset-oui'),
    non: document.getElementById('btn-reset-non')
  };

  function statutOutils(message) {
    eo.statut.textContent = message;
    eo.statut.hidden = false;
  }

  eo.exemples.addEventListener('click', function () {
    const n = chargerExemples();
    rafraichir();
    statutOutils(n.clients || n.procurations
      ? 'اتضافت الأمثلة ✓ ' + enChiffresArabes(n.clients) + ' موكلين و' + enChiffresArabes(n.procurations) + ' توكيلات.'
      : 'الأمثلة موجودة بالفعل.');
  });

  eo.exporter.addEventListener('click', function () {
    const d = new Date();
    const jour = d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
    const blob = new Blob([JSON.stringify(donneesExport(), null, 2)], { type: 'application/json' });
    const lien = document.createElement('a');
    lien.href = URL.createObjectURL(blob);
    lien.download = 'galsa-' + jour + '.json';
    document.body.appendChild(lien);
    lien.click();
    lien.remove();
    setTimeout(function () { URL.revokeObjectURL(lien.href); }, 1000);
    statutOutils('اتنزّل الملف ✓ ' + lien.download);
  });

  // Effacement : clés « galsa_ » (agenda, liste d'attente), anciennes clés du
  // registre, et le registre dans IndexedDB. Le thème (galsa-theme) est gardé.
  // Même effacement dans js/demo.js.
  function effacerDonneesGalsa() {
    try {
      const cles = [];
      for (let i = 0; i < localStorage.length; i++) {
        const cle = localStorage.key(i);
        if (cle && cle.indexOf('galsa_') === 0) cles.push(cle);
      }
      Object.keys(CLES).forEach(function (k) { cles.push(CLES[k]); });
      cles.forEach(function (cle) { localStorage.removeItem(cle); });
    } catch (e) { /* stockage indisponible : rien à effacer */ }
    viderRegistre();
  }

  function basculerConfirmReset(ouvrir) {
    eo.confirm.hidden = !ouvrir;
    eo.reset.setAttribute('aria-expanded', String(ouvrir));
    if (ouvrir) { eo.statut.hidden = true; eo.non.focus(); }
  }

  eo.reset.addEventListener('click', function () { basculerConfirmReset(eo.confirm.hidden); });
  eo.non.addEventListener('click', function () { basculerConfirmReset(false); eo.reset.focus(); });
  eo.oui.addEventListener('click', function () {
    effacerDonneesGalsa();
    basculerConfirmReset(false);
    fermerFormulaire();
    fermerFormulaireClient();
    fermerFiche();
    eh.champ.value = enChiffresArabes(lireCapacite());
    rafraichir();
    statutOutils('اتمسحت بيانات الديمو ✓');
  });


  /* ---------------------------------------------------------
     11. Import Excel / CSV (et liste collée, section 12)
     ---------------------------------------------------------
     Tout se passe dans le navigateur : le fichier n'est envoyé nulle part.
     - .xlsx / .xls : bibliothèque SheetJS, chargée depuis cdnjs au premier
       usage (puis gardée par le service worker pour le hors connexion).
     - .csv : lu directement (UTF-8, sinon windows-1256 pour l'arabe d'Excel).
     Étapes : lignes brutes → colonnes reconnues → analyse (erreurs,
     doublons) → écran de vérification → import.
     Une ligne = un client seul, ou un client + une procuration.
     --------------------------------------------------------- */

  const URL_SHEETJS = 'https://cdnjs.cloudflare.com/ajax/libs/xlsx/0.18.5/xlsx.full.min.js';

  // Champs reconnus, dans l'ordre du modèle .xlsx
  const CHAMPS_IMPORT = [
    { cle: 'nom', libelle: 'اسم الموكل' },
    { cle: 'adresse', libelle: 'العنوان' },
    { cle: 'mobile', libelle: 'الموبايل' },
    { cle: 'carte', libelle: 'رقم البطاقة' },
    { cle: 'numero', libelle: 'رقم التوكيل' },
    { cle: 'lettre', libelle: 'الحرف' },
    { cle: 'annee', libelle: 'السنة' },
    { cle: 'date', libelle: 'تاريخ التوكيل' },
    { cle: 'type', libelle: 'نوع التوكيل' },
    { cle: 'bureau', libelle: 'مكتب التوثيق' },
    { cle: 'hafza', libelle: 'رقم الحافظة' },
    { cle: 'serie', libelle: 'الرقم جوه الحافظة' },
    { cle: 'notes', libelle: 'ملاحظات' }
  ];
  const CHAMPS_PROCURATION = ['numero', 'lettre', 'annee', 'date', 'type', 'bureau', 'hafza', 'serie'];

  // En-têtes connus (arabe, variantes, anglais) : comparés après normaliserTexte
  const SYNONYMES = {
    nom: ['اسم', 'الاسم', 'اسم الموكل', 'الموكل', 'موكل', 'الموكلين', 'اسم العميل', 'العميل', 'name', 'client', 'client name', 'full name'],
    adresse: ['العنوان', 'عنوان', 'عنوان الموكل', 'address'],
    mobile: ['موبايل', 'الموبايل', 'تليفون', 'التليفون', 'الهاتف', 'هاتف', 'محمول', 'المحمول', 'رقم الموبايل', 'رقم التليفون', 'رقم الهاتف', 'phone', 'mobile', 'tel', 'telephone', 'phone number'],
    carte: ['رقم البطاقة', 'البطاقة', 'بطاقة', 'الرقم القومي', 'رقم قومي', 'national id', 'id', 'id number', 'id card'],
    numero: ['رقم التوكيل', 'التوكيل', 'توكيل', 'poa', 'poa number', 'number', 'no'],
    lettre: ['الحرف', 'حرف', 'حرف التوكيل', 'letter'],
    annee: ['السنة', 'سنة', 'سنة التوكيل', 'year'],
    date: ['تاريخ التوكيل', 'التاريخ', 'تاريخ', 'date'],
    type: ['نوع التوكيل', 'النوع', 'نوع', 'type'],
    bureau: ['مكتب التوثيق', 'المكتب', 'مكتب', 'الشهر العقاري', 'شهر عقاري', 'مكتب الشهر العقاري', 'office', 'notary', 'notary office'],
    hafza: ['الحافظة', 'رقم الحافظة', 'حافظة', 'الملف', 'ملف', 'رقم الملف', 'folder', 'binder', 'file'],
    serie: ['الرقم جوه الحافظة', 'رقم جوه الحافظة', 'الرقم داخل الحافظة', 'الرقم في الحافظة', 'مسلسل', 'المسلسل', 'رقم مسلسل', 'رقم المسلسل', 'م', 'serial', 'serial number'],
    notes: ['ملاحظات', 'ملاحظة', 'notes', 'note', 'remarks']
  };
  // Si l'en-tête n'est pas exact : mots-clés, testés dans cet ordre
  // (ex. « نوع التوكيل » doit donner le type avant « توكيل » → numéro)
  const MOTS_CLES = [
    ['serie', ['مسلسل', 'جوه', 'داخل الحافظ', 'serial']],
    ['hafza', ['حافظه', 'ملف', 'folder', 'binder']],
    ['carte', ['بطاقه', 'قومي', 'national']],
    ['date', ['تاريخ', 'date']],
    ['type', ['نوع', 'type']],
    ['bureau', ['مكتب', 'شهر عقاري', 'توثيق', 'office', 'notary']],
    ['mobile', ['موبايل', 'تليفون', 'هاتف', 'محمول', 'phone', 'mobile']],
    ['adresse', ['عنوان', 'address']],
    ['lettre', ['حرف', 'letter']],
    ['annee', ['سنه', 'year']],
    ['notes', ['ملاحظ', 'note', 'remark']],
    ['numero', ['توكيل', 'poa']],
    ['nom', ['اسم', 'موكل', 'عميل', 'name', 'client']]
  ];
  const SYNONYMES_NORMALISES = {};
  Object.keys(SYNONYMES).forEach(function (cle) {
    SYNONYMES[cle].forEach(function (s) { SYNONYMES_NORMALISES[normaliserTexte(s)] = cle; });
  });

  // « اسم الموكل » → 'nom' ; inconnu → null (fonction pure, testée)
  function reconnaitreColonne(entete) {
    const n = normaliserTexte(entete).replace(/[_\-.:#*()\[\]]/g, ' ').replace(/\s+/g, ' ').trim();
    if (!n) return null;
    if (SYNONYMES_NORMALISES[n]) return SYNONYMES_NORMALISES[n];
    for (let i = 0; i < MOTS_CLES.length; i++) {
      if (MOTS_CLES[i][1].some(function (m) { return n.indexOf(m) !== -1; })) return MOTS_CLES[i][0];
    }
    return null;
  }

  // Correspondance d'une ligne d'en-têtes ; un champ n'est attribué qu'une fois
  function correspondanceEntetes(entetes) {
    const pris = {};
    return entetes.map(function (e) {
      const champ = reconnaitreColonne(e);
      if (!champ || pris[champ]) return null;
      pris[champ] = true;
      return champ;
    });
  }

  // La première ligne ressemble-t-elle à des en-têtes ?
  function ressembleEntetes(ligne) {
    const reconnus = ligne.filter(function (c) { return reconnaitreColonne(c); }).length;
    const nonVides = ligne.filter(function (c) { return String(c == null ? '' : c).trim(); }).length;
    return reconnus >= 2 || (reconnus >= 1 && nonVides === 1);
  }

  // Sans en-têtes : on devine chaque colonne d'après son contenu
  function devinerColonnes(lignes) {
    const nbCols = lignes.reduce(function (m, l) { return Math.max(m, l.length); }, 0);
    const pris = {};
    const resultat = [];
    let textes = 0;
    let nombres = 0;
    for (let col = 0; col < nbCols; col++) {
      const valeurs = lignes.slice(0, 30).map(function (l) { return chiffresOccidentaux(String(l[col] == null ? '' : l[col]).trim()); })
        .filter(Boolean);
      const tous = function (re) { return valeurs.length > 0 && valeurs.every(function (v) { return re.test(v); }); };
      let champ = null;
      if (!valeurs.length) champ = null;
      else if (tous(/^\d{14}$/)) champ = 'carte';
      else if (tous(/^(\+?20|0)?1\d{9}$/)) champ = 'mobile';
      else if (tous(/^(\d{1,2}[\/.\-]\d{1,2}[\/.\-]\d{4}|\d{4}[\/.\-]\d{1,2}[\/.\-]\d{1,2})$/)) champ = 'date';
      else if (tous(/^(19|20)\d{2}$/)) champ = 'annee';
      else if (tous(/^(حرف\s*)?[ء-ي]$/)) champ = 'lettre';
      else if (tous(/^\d+$/)) { champ = ['numero', 'hafza', 'serie'][nombres] || null; nombres++; }
      else if (valeurs.every(function (v) { return TYPES_DE_BASE.indexOf(v) !== -1; })) champ = 'type';
      else { champ = ['nom', 'adresse'][textes] || null; textes++; }
      if (champ && pris[champ]) champ = null;
      if (champ) pris[champ] = true;
      resultat.push(champ);
    }
    return resultat;
  }

  // Date d'Excel ou texte → « aaaa-mm-jj » ; '' si vide ; false si illisible
  function lireDate(valeur) {
    if (valeur == null || valeur === '') return '';
    const deux = function (n) { return String(n).padStart(2, '0'); };
    const iso = function (a, m, j) {
      const d = new Date(a, m - 1, j);
      return d.getFullYear() === a && d.getMonth() === m - 1 && d.getDate() === j ? a + '-' + deux(m) + '-' + deux(j) : false;
    };
    if (typeof valeur === 'number') {
      // Numéro de série Excel (jours depuis le 30/12/1899)
      if (valeur < 1000 || valeur > 80000) return false;
      const d = new Date(Date.UTC(1899, 11, 30) + Math.round(valeur) * 86400000);
      return iso(d.getUTCFullYear(), d.getUTCMonth() + 1, d.getUTCDate());
    }
    const t = chiffresOccidentaux(String(valeur)).trim();
    let m = /^(\d{4})[\/.\-](\d{1,2})[\/.\-](\d{1,2})/.exec(t);
    if (m) return iso(+m[1], +m[2], +m[3]);
    m = /^(\d{1,2})[\/.\-](\d{1,2})[\/.\-](\d{4})$/.exec(t);   // jj/mm/aaaa (usage égyptien)
    if (m) return iso(+m[3], +m[2], +m[1]);
    if (/^\d{5}$/.test(t)) return lireDate(+t);
    return false;
  }

  // Téléphone lu dans Excel comme nombre : le 0 initial a disparu
  function mobileImporte(valeur) {
    let m = chiffresSeuls(valeur);
    if (/^1\d{9}$/.test(m)) m = '0' + m;
    if (/^20(1\d{9})$/.test(m)) m = '0' + m.slice(2);
    return m;
  }

  function cleProcuration(p) {
    return [p.numero, p.lettre, p.annee, p.bureau ? cleBureau(p.bureau) : ''].join('|');
  }

  // Doublon de client : même nom ET même carte ou même téléphone
  // (ou, si aucun des deux n'a ni carte ni téléphone, le même nom seul)
  // parNom (facultatif) : Map nom normalisé → clients, pour ne pas reparcourir la liste
  function clientExistant(c, clients, parNom) {
    const n = normaliserTexte(c.nom);
    const candidats = parNom ? (parNom.get(n) || []) : clients;
    return candidats.find(function (x) {
      if (normaliserTexte(x.nom) !== n) return false;
      if (c.carte && x.carte) return c.carte === x.carte;
      if (c.mobile && x.mobile) return c.mobile === x.mobile;
      return !c.carte && !c.mobile && !x.carte && !x.mobile;
    }) || null;
  }

  // Analyse (fonction pure, testée) : lignes de données + correspondance
  // → { lignes: [...], nbClients, nbProcurations, nbErreurs, nbDoublons }
  // existants = { clients, procurations, hawafez?, capacite? }
  function analyserImport(lignes, correspondance, existants) {
    const analyse = debutAnalyse(correspondance, existants);
    lignes.forEach(analyse.ligne);
    return analyse.resultat;
  }

  // Même analyse par paquets (gros fichiers) : l'écran reste fluide entre deux
  // paquets et progres(fait, total) fait avancer la barre → Promise du résultat
  const PAQUET_IMPORT = 500;
  function analyserImportParPaquets(lignes, correspondance, existants, progres) {
    const analyse = debutAnalyse(correspondance, existants);
    return parPaquets(lignes, analyse.ligne, progres).then(function () { return analyse.resultat; });
  }

  // Applique traiter(élément, index) par paquets de 500, en rendant la main au
  // navigateur entre deux paquets (barre de progression, défilement…)
  function parPaquets(liste, traiter, progres) {
    return new Promise(function (ok) {
      let i = 0;
      (function paquet() {
        const fin = Math.min(i + PAQUET_IMPORT, liste.length);
        for (; i < fin; i++) traiter(liste[i], i);
        if (progres) progres(i, liste.length);
        if (i < liste.length) setTimeout(paquet, 0);
        else ok();
      })();
    });
  }

  // État d'une analyse en cours : ligne(ligne, index) ajoute une ligne au résultat
  function debutAnalyse(correspondance, existants) {
    const anneeMax = new Date().getFullYear() + 1;
    const vusClients = {};
    const vusProcurations = {};
    const hawafez = existants.hawafez || [];
    const capaciteGlobale = existants.capacite || CAPACITE_PAR_DEFAUT;
    const placesFichier = {};   // « 7|23 » déjà pris par une ligne précédente du fichier
    // Tables construites une fois (pas de boucle sur l'existant à chaque ligne)
    const clesExistantes = new Set();
    const placesExistantes = new Set();
    existants.procurations.forEach(function (x) {
      clesExistantes.add(cleProcuration(x));
      if (x.serie && x.hafza) placesExistantes.add(x.hafza + '|' + x.serie);
    });
    const clientsParNom = new Map();
    existants.clients.forEach(function (x) {
      const n = normaliseCache(x.nom);
      if (!clientsParNom.has(n)) clientsParNom.set(n, []);
      clientsParNom.get(n).push(x);
    });
    const hawafezParNumero = new Map(hawafez.map(function (h) { return [String(h.numero), h]; }));
    const resultat = { lignes: [], nbClients: 0, nbProcurations: 0, nbErreurs: 0, nbDoublons: 0 };

    function ligne(ligne, index) {
      const v = {};
      correspondance.forEach(function (champ, col) {
        if (!champ) return;
        const brut = ligne[col];
        v[champ] = champ === 'date' && typeof brut === 'number' ? brut : String(brut == null ? '' : brut).replace(/\s+/g, ' ').trim();
      });
      const vide = Object.keys(v).every(function (k) { return v[k] === ''; });
      const r = { index: index, cellules: ligne, vide: vide, erreurs: [], client: null, procuration: null, doublonClient: null, doublonProcuration: false, fusion: false };
      resultat.lignes.push(r);
      if (vide) return;

      // Client
      const client = { nom: v.nom || '', adresse: v.adresse || '', mobile: mobileImporte(v.mobile || ''), carte: chiffresSeuls(v.carte || '') };
      if (!client.nom) r.erreurs.push('اسم الموكل ناقص');
      if (v.carte && client.carte.length !== 14) r.erreurs.push('رقم البطاقة لازم ١٤ رقم');
      if (v.mobile && (client.mobile.length < 7 || client.mobile.length > 15)) r.erreurs.push('رقم الموبايل مش مظبوط');

      // Procuration (si au moins une colonne de procuration est remplie)
      if (CHAMPS_PROCURATION.some(function (k) { return v[k] !== undefined && v[k] !== ''; })) {
        const date = lireDate(v.date);
        const p = {
          numero: nombreSaisi(v.numero || ''),
          lettre: String(v.lettre || '').replace(/^حرف\s*/, '').trim(),
          annee: nombreSaisi(v.annee || ''),
          date: date || '',
          type: v.type || '',
          bureau: v.bureau || '',
          hafza: nombreSaisi(v.hafza || ''),
          serie: nombreSaisi(v.serie || ''),
          notes: v.notes || ''
        };
        if (!p.numero || !/^[0-9٠-٩\s]+$/.test(String(v.numero))) r.erreurs.push('رقم التوكيل ناقص أو مش أرقام');
        if (!lettreValide(p.lettre)) r.erreurs.push('الحرف لازم حرف عربي واحد');
        if (!/^\d{4}$/.test(p.annee) || +p.annee < 1950 || +p.annee > anneeMax) r.erreurs.push('السنة لازم ٤ أرقام');
        if (!p.hafza || p.hafza === '0') r.erreurs.push('رقم الحافظة ناقص');
        if (date === false) r.erreurs.push('التاريخ مش مفهوم');
        if (v.serie && (!/^[0-9٠-٩\s]+$/.test(String(v.serie)) || p.serie === '0')) r.erreurs.push('الرقم جوه الحافظة لازم أرقام');
        else if (p.serie && p.hafza) {
          const capacite = capaciteDe(hawafezParNumero.get(p.hafza) || null, capaciteGlobale);
          if (+p.serie > capacite) r.erreurs.push('الرقم جوه الحافظة أكبر من سعتها (' + enChiffresArabes(capacite) + ')');
        }
        r.procuration = p;
      }
      // Numéro dans le classeur déjà pris (procuration existante ou ligne précédente du fichier),
      // sauf si c'est la même procuration (doublon ou client de plus)
      if (r.procuration && !r.erreurs.length && r.procuration.serie) {
        const cleP = cleProcuration(r.procuration);
        const memeProcuration = vusProcurations[cleP] || clesExistantes.has(cleP);
        const place = r.procuration.hafza + '|' + r.procuration.serie;
        if (!memeProcuration && (placesFichier[place] || placesExistantes.has(place))) {
          r.erreurs.push('الرقم ' + enChiffresArabes(r.procuration.serie) + ' متاخد في ' + libelleHafza(r.procuration.hafza));
        }
      }
      r.client = client;
      if (r.erreurs.length) { resultat.nbErreurs++; return; }

      // Client : une seule fois par fichier (même nom + même carte / téléphone)
      const cleClient = normaliserTexte(client.nom) + '|' + (client.carte || client.mobile);
      r.cleClient = cleClient;
      if (!vusClients[cleClient]) {
        vusClients[cleClient] = true;
        const existant = clientExistant(client, existants.clients, clientsParNom);
        if (existant) { r.doublonClient = existant.id; resultat.nbDoublons++; }
        else resultat.nbClients++;
      }

      // Procuration : répétée dans le fichier = même procuration, un client de plus
      if (r.procuration) {
        const cle = cleProcuration(r.procuration);
        if (vusProcurations[cle]) {
          r.fusion = true;
        } else {
          const deja = clesExistantes.has(cle);
          vusProcurations[cle] = true;
          if (r.procuration.serie) placesFichier[r.procuration.hafza + '|' + r.procuration.serie] = true;
          if (deja) {
            r.doublonProcuration = true;
            resultat.nbDoublons++;
          } else {
            resultat.nbProcurations++;
          }
        }
      }
    }
    return { ligne: ligne, resultat: resultat };
  }

  // Applique l'analyse (fonction pure, testée) → nouvelles listes + compteurs.
  // choix = 'ignorer' (les doublons ne sont pas ajoutés) ou 'ajouter'
  // nouveauxClients / nouvellesProcurations : les seuls éléments à écrire
  function appliquerImport(analyse, choix, existants) {
    const clients = [];
    const procurations = [];
    // Numéros déjà pris « classeur|numéro » (table, pas de boucle par ligne)
    const places = new Set();
    existants.procurations.forEach(function (p) { if (p.serie) places.add(p.hafza + '|' + p.serie); });
    const idsClients = {};
    const parCle = {};
    let ajoutClients = 0;
    let ajoutProcurations = 0;
    analyse.lignes.forEach(function (r) {
      if (r.vide || r.erreurs.length) return;
      if (!idsClients[r.cleClient]) {
        if (r.doublonClient && choix === 'ignorer') {
          idsClients[r.cleClient] = r.doublonClient;
        } else {
          const c = Object.assign({ id: nouvelId('c') }, r.client);
          clients.push(c);
          idsClients[r.cleClient] = c.id;
          ajoutClients++;
        }
      }
      const idClient = idsClients[r.cleClient];
      if (!r.procuration) return;
      const cle = cleProcuration(r.procuration);
      if (parCle[cle]) {
        if (parCle[cle].clients.indexOf(idClient) === -1) parCle[cle].clients.push(idClient);
        return;
      }
      if (r.doublonProcuration && choix === 'ignorer') return;
      const p = Object.assign({ id: nouvelId('p'), annule: false }, r.procuration, { clients: [idClient] });
      // Numéro déjà pris dans le classeur (doublon ajouté quand même) : un numéro libre sera donné
      if (p.serie && places.has(p.hafza + '|' + p.serie)) p.serie = '';
      if (p.serie) places.add(p.hafza + '|' + p.serie);
      procurations.push(p);
      parCle[cle] = p;
      ajoutProcurations++;
    });
    return {
      clients: existants.clients.concat(clients), procurations: existants.procurations.concat(procurations),
      nouveauxClients: clients, nouvellesProcurations: procurations,
      ajoutClients: ajoutClients, ajoutProcurations: ajoutProcurations
    };
  }

  // CSV (ou autre séparateur) avec guillemets « "..." » → tableau de lignes
  function decouperDelimite(texte, sep) {
    const lignes = [];
    let ligne = [];
    let cellule = '';
    let guillemets = false;
    for (let i = 0; i < texte.length; i++) {
      const c = texte[i];
      if (guillemets) {
        if (c === '"' && texte[i + 1] === '"') { cellule += '"'; i++; }
        else if (c === '"') guillemets = false;
        else cellule += c;
      } else if (c === '"' && cellule.trim() === '') {
        guillemets = true;
        cellule = '';
      } else if (texte.substr(i, sep.length) === sep) {
        ligne.push(cellule.trim());
        cellule = '';
        i += sep.length - 1;
      } else if (c === '\n' || c === '\r') {
        if (c === '\r' && texte[i + 1] === '\n') i++;
        ligne.push(cellule.trim());
        lignes.push(ligne);
        ligne = [];
        cellule = '';
      } else {
        cellule += c;
      }
    }
    if (cellule !== '' || ligne.length) { ligne.push(cellule.trim()); lignes.push(ligne); }
    return lignes;
  }

  // Retire les lignes entièrement vides
  function lignesNonVides(lignes) {
    return lignes.filter(function (l) { return l.some(function (c) { return String(c == null ? '' : c).trim() !== ''; }); });
  }

  /* --- Interface --- */

  const ei = {
    btnImporter: document.getElementById('btn-importer'),
    fichier: document.getElementById('fichier-import'),
    btnModele: document.getElementById('btn-modele'),
    statut: document.getElementById('statut-import'),
    verif: document.getElementById('verif'),
    source: document.getElementById('verif-source'),
    resume: document.getElementById('verif-resume'),
    tableau: document.getElementById('verif-tableau'),
    erreurs: document.getElementById('verif-erreurs'),
    doublons: document.getElementById('verif-doublons'),
    doublonsTitre: document.getElementById('verif-doublons-titre'),
    doublonsListe: document.getElementById('verif-doublons-liste'),
    valider: document.getElementById('btn-valider-import'),
    annuler: document.getElementById('btn-annuler-import'),
    progression: document.getElementById('progression-import'),
    progressionTexte: document.getElementById('progression-import-texte'),
    progressionBarre: document.getElementById('progression-import-barre')
  };

  // Barre de progression des gros imports (analyse puis écriture)
  function montrerProgression(texte, fait, total) {
    const pourcent = total ? Math.round(fait / total * 100) : 0;
    ei.progression.hidden = false;
    ei.progressionTexte.textContent = texte + ' ' + nombreLisible(fait) + ' من ' + nombreLisible(total) + ' سطر';
    ei.progressionBarre.style.width = pourcent + '%';
    ei.progression.setAttribute('aria-valuenow', String(pourcent));
  }
  function cacherProgression() { ei.progression.hidden = true; }
  // Pendant un traitement : boutons de l'import désactivés
  function importOccupe(occupe) {
    [ei.btnImporter, document.getElementById('btn-coller'), document.getElementById('btn-analyser-colle'), ei.valider, ei.annuler].forEach(function (b) {
      if (b) b.disabled = occupe;
    });
    ei.verif.setAttribute('aria-busy', String(occupe));
  }

  // Import en cours : { source, entetes, donnees, correspondance, decalage, analyse }
  let importEnCours = null;

  function statutImport(message, erreur) {
    ei.statut.textContent = message;
    ei.statut.classList.toggle('is-erreur', !!erreur);
    ei.statut.hidden = false;
  }

  // Charge SheetJS une seule fois (cdnjs ; ensuite depuis le cache du service worker)
  let promesseSheetJS = null;
  function chargerSheetJS() {
    if (window.XLSX) return Promise.resolve(window.XLSX);
    if (promesseSheetJS) return promesseSheetJS;
    promesseSheetJS = new Promise(function (ok, ko) {
      const script = document.createElement('script');
      script.src = URL_SHEETJS;
      script.crossOrigin = 'anonymous';
      script.onload = function () { window.XLSX ? ok(window.XLSX) : ko(new Error('XLSX')); };
      script.onerror = function () { promesseSheetJS = null; script.remove(); ko(new Error('réseau')); };
      document.head.appendChild(script);
    });
    return promesseSheetJS;
  }

  // Prépare l'écran de vérification à partir de lignes brutes
  function preparerVerification(lignesBrutes, source) {
    const lignes = lignesNonVides(lignesBrutes);
    if (!lignes.length) {
      statutImport('مفيش بيانات في ' + source + '.', true);
      return;
    }
    const avecEntetes = ressembleEntetes(lignes[0]);
    const donnees = avecEntetes ? lignes.slice(1) : lignes;
    const nbCols = lignes.reduce(function (m, l) { return Math.max(m, l.length); }, 0);
    const entetes = [];
    for (let i = 0; i < nbCols; i++) entetes.push(avecEntetes ? String(lignes[0][i] == null ? '' : lignes[0][i]) : 'عمود ' + enChiffresArabes(i + 1));
    const correspondance = avecEntetes ? correspondanceEntetes(entetes) : devinerColonnes(donnees);
    importEnCours = { source: source, avecEntetes: avecEntetes, entetes: entetes, donnees: donnees, correspondance: correspondance };
    ei.statut.hidden = true;
    ei.verif.hidden = true;
    return analyserEtAfficher().then(function (ok) {
      if (!ok) return;
      ei.verif.hidden = false;
      ei.verif.scrollIntoView({ behavior: 'smooth', block: 'start' });
      ei.verif.focus({ preventScroll: true });
    });
  }

  // Analyse par paquets avec la barre de progression, puis écran de vérification.
  // Une nouvelle analyse (colonne changée) remplace celle en cours → Promise(true si affichée)
  let numeroAnalyse = 0;
  function analyserEtAfficher() {
    const imp = importEnCours;
    const numero = ++numeroAnalyse;
    const existants = { clients: lireClients(), procurations: lireProcurations(), hawafez: lireHawafez(), capacite: lireCapacite() };
    importOccupe(true);
    return analyserImportParPaquets(imp.donnees, imp.correspondance, existants, function (fait, total) {
      if (total > PAQUET_IMPORT) montrerProgression('بنراجع', fait, total);
    }).then(function (analyse) {
      if (numero !== numeroAnalyse || importEnCours !== imp) return false;   // remplacée ou annulée
      importOccupe(false);
      cacherProgression();
      imp.analyse = analyse;
      afficherVerification();
      return true;
    });
  }

  function puce(texte, classe) {
    const li = creer('li', classe || null, texte);
    ei.resume.appendChild(li);
  }

  // Valeur affichée dans l'aperçu (dates Excel lisibles)
  function celluleAffichee(valeur, champ) {
    if (champ === 'date') {
      const d = lireDate(valeur);
      if (d) return dateLisible(d);
    }
    return String(valeur == null ? '' : valeur);
  }

  // Écran de vérification (l'analyse est déjà faite : importEnCours.analyse)
  function afficherVerification() {
    const imp = importEnCours;
    const a = imp.analyse;
    const decalage = imp.avecEntetes ? 2 : 1;   // numéro de ligne dans le fichier

    ei.source.textContent = imp.source + ' · ' + enChiffresArabes(imp.donnees.length) + ' سطر' +
      (imp.avecEntetes ? '' : ' (من غير عناوين للعواميد: راجع العواميد كويس)');
    ei.resume.textContent = '';
    puce(nombreLisible(a.nbClients) + ' موكل جديد');
    puce(nombreLisible(a.nbProcurations) + ' توكيل جديد');
    if (a.nbDoublons) puce(nombreLisible(a.nbDoublons) + ' مكرر', 'is-neutre');
    if (a.nbErreurs) puce(nombreLisible(a.nbErreurs) + ' سطر فيه أخطاء', 'is-erreur');

    // Tableau d'aperçu : une liste déroulante par colonne + 10 premières lignes
    ei.tableau.textContent = '';
    const thead = document.createElement('thead');
    const tr = document.createElement('tr');
    tr.appendChild(creer('th', null, 'سطر'));
    imp.entetes.forEach(function (entete, col) {
      const th = document.createElement('th');
      const select = creer('select', 'form-control');
      select.setAttribute('aria-label', 'العمود ' + enChiffresArabes(col + 1) + (imp.avecEntetes ? ' «' + entete + '»' : ''));
      select.appendChild(new Option('تجاهل العمود', ''));
      CHAMPS_IMPORT.forEach(function (c) { select.appendChild(new Option(c.libelle, c.cle)); });
      select.value = imp.correspondance[col] || '';
      select.addEventListener('change', function () {
        const champ = select.value || null;
        // Un champ ne peut venir que d'une colonne
        if (champ) imp.correspondance = imp.correspondance.map(function (x) { return x === champ ? null : x; });
        imp.correspondance[col] = champ;
        analyserEtAfficher().then(function (ok) {
          const meme = ok && ei.tableau.querySelectorAll('select')[col];
          if (meme) meme.focus();
        });
      });
      th.appendChild(select);
      if (imp.avecEntetes) th.appendChild(creer('span', 'verif-entete', entete || '(فاضي)'));
      tr.appendChild(th);
    });
    tr.appendChild(creer('th', null, 'ملاحظة'));
    thead.appendChild(tr);
    ei.tableau.appendChild(thead);

    const tbody = document.createElement('tbody');
    a.lignes.slice(0, 10).forEach(function (r) {
      const ligne = creer('tr', r.erreurs.length ? 'is-erreur' : null);
      ligne.appendChild(creer('td', 'verif-num', enChiffresArabes(r.index + decalage)));
      imp.entetes.forEach(function (_, col) {
        const champ = imp.correspondance[col];
        ligne.appendChild(creer('td', champ ? null : 'colonne-ignoree', celluleAffichee(r.cellules[col], champ)));
      });
      let raison = '';
      if (r.erreurs.length) raison = r.erreurs.join('، ');
      else if (r.doublonProcuration) raison = 'التوكيل موجود قبل كده';
      else if (r.doublonClient) raison = 'الموكل موجود قبل كده';
      else if (r.fusion) raison = 'موكل تاني لنفس التوكيل';
      else if (!r.vide) raison = r.procuration ? 'موكل + توكيل' : 'موكل بس';
      ligne.appendChild(creer('td', 'verif-raison', raison));
      tbody.appendChild(ligne);
    });
    ei.tableau.appendChild(tbody);

    // Toutes les lignes en erreur (elles ne seront pas importées)
    const enErreur = a.lignes.filter(function (r) { return r.erreurs.length; });
    ei.erreurs.textContent = '';
    ei.erreurs.hidden = !enErreur.length;
    if (enErreur.length) {
      ei.erreurs.appendChild(creer('h4', 'verif-titre', 'أسطر فيها أخطاء (مش هتتضاف)'));
      const ul = creer('ul', 'verif-liste');
      enErreur.slice(0, 30).forEach(function (r) {
        ul.appendChild(creer('li', null, 'سطر ' + enChiffresArabes(r.index + decalage) + ': ' + r.erreurs.join('، ')));
      });
      if (enErreur.length > 30) ul.appendChild(creer('li', null, 'و' + enChiffresArabes(enErreur.length - 30) + ' أسطر تانية.'));
      ei.erreurs.appendChild(ul);
    }

    // Doublons, avec le choix « تجاهل » / « ضيف برضه »
    const doublons = a.lignes.filter(function (r) { return !r.erreurs.length && (r.doublonProcuration || (r.doublonClient && !r.fusion)); });
    ei.doublons.hidden = !a.nbDoublons;
    ei.doublonsTitre.textContent = enChiffresArabes(a.nbDoublons) + ' مكرر: موجودين قبل كده عندك';
    ei.doublonsListe.textContent = '';
    doublons.slice(0, 10).forEach(function (r) {
      const texte = r.doublonProcuration
        ? titreProcuration(r.procuration) + (r.procuration.bureau ? ' · ' + libelleBureau(r.procuration.bureau) : '')
        : 'الموكل ' + libelleClient(r.client);
      ei.doublonsListe.appendChild(creer('li', null, 'سطر ' + enChiffresArabes(r.index + decalage) + ': ' + texte));
    });
    if (doublons.length > 10) ei.doublonsListe.appendChild(creer('li', null, 'و' + enChiffresArabes(doublons.length - 10) + ' تانيين.'));

    const rien = !a.nbClients && !a.nbProcurations && !a.nbDoublons;
    ei.valider.disabled = rien;
  }

  function fermerVerification() {
    importEnCours = null;
    numeroAnalyse++;
    importOccupe(false);
    cacherProgression();
    ei.verif.hidden = true;
  }

  ei.annuler.addEventListener('click', function () {
    fermerVerification();
    ei.btnImporter.focus();
  });

  ei.valider.addEventListener('click', function () {
    if (!importEnCours) return;
    const imp = importEnCours;
    const choix = (ei.doublons.querySelector('input:checked') || {}).value || 'ignorer';
    const existants = { clients: lireClients(), procurations: lireProcurations(), hawafez: lireHawafez(), capacite: lireCapacite() };
    const r = appliquerImport(imp.analyse, choix, existants);
    // Seuls les nouveaux éléments sont écrits, par paquets (barre de progression)
    const aEcrire = r.nouveauxClients.map(function (c) { return ['clients', c]; })
      .concat(r.nouvellesProcurations.map(function (p) { return ['procurations', p]; }));
    importOccupe(true);
    parPaquets(aEcrire, function (e) {
      // Nouveaux types et bureaux du fichier : ajoutés à leurs listes (orthographe existante si doublon)
      if (e[0] === 'procurations') {
        if (e[1].type) e[1].type = memoriserType(e[1].type);
        if (e[1].bureau) e[1].bureau = memoriserBureau(e[1].bureau);
      }
      mettreElement(e[0], e[1]);
    }, function (fait, total) {
      if (total > PAQUET_IMPORT) montrerProgression('بنضيف', fait, total);
    }).then(function () {
      assurerCoherence();   // classeurs inconnus créés, listes de choix complétées
      const erreurs = imp.analyse.nbErreurs;
      if (imp.source === 'القايمة الملصوقة') document.getElementById('texte-colle').value = '';
      fermerVerification();
      rafraichir();
      statutImport('اتضاف ' + nombreLisible(r.ajoutClients) + ' موكل و' + nombreLisible(r.ajoutProcurations) + ' توكيل ✓' +
        (erreurs ? ' (' + nombreLisible(erreurs) + ' سطر فيه أخطاء ما اتضافش)' : ''));
      ei.statut.scrollIntoView({ behavior: 'smooth', block: 'center' });
    });
  });

  // Lecture du fichier choisi
  function lireFichier(fichier) {
    const nom = fichier.name || 'الملف';
    const extension = (nom.split('.').pop() || '').toLowerCase();
    if (extension === 'csv' || extension === 'txt') {
      return fichier.arrayBuffer().then(function (buffer) {
        let texte = new TextDecoder('utf-8').decode(buffer);
        // Excel enregistre souvent l'arabe en windows-1256
        if (texte.indexOf('�') !== -1) {
          try { texte = new TextDecoder('windows-1256').decode(buffer); } catch (e) { /* on garde l'UTF-8 */ }
        }
        texte = texte.replace(/^﻿/, '');
        const premiere = texte.split(/\r?\n/)[0] || '';
        const sep = premiere.indexOf(';') !== -1 && premiere.indexOf(',') === -1 ? ';' : (premiere.indexOf('\t') !== -1 ? '\t' : ',');
        preparerVerification(decouperDelimite(texte, sep), nom);
      });
    }
    if (extension !== 'xlsx' && extension !== 'xls') {
      statutImport('الملف لازم يكون Excel (xlsx أو xls) أو CSV.', true);
      return Promise.resolve();
    }
    statutImport('بنقرا الملف…');
    return Promise.all([chargerSheetJS(), fichier.arrayBuffer()]).then(function (r) {
      const XLSX = r[0];
      const classeur = XLSX.read(r[1], { type: 'array' });
      const feuille = classeur.Sheets[classeur.SheetNames[0]];
      // raw : nombres et numéros de série des dates gardés tels quels (lus par lireDate)
      const lignes = XLSX.utils.sheet_to_json(feuille, { header: 1, raw: true, defval: '' });
      preparerVerification(lignes, nom);
    });
  }

  ei.btnImporter.addEventListener('click', function () {
    ei.fichier.value = '';
    ei.fichier.click();
  });

  ei.fichier.addEventListener('change', function () {
    const fichier = ei.fichier.files && ei.fichier.files[0];
    if (!fichier) return;
    lireFichier(fichier).catch(function (e) {
      statutImport(e && e.message === 'réseau'
        ? 'محتاجين نت أول مرة عشان نقرا ملفات Excel. جرّب تاني، أو احفظ الملف CSV.'
        : 'ما قدرناش نقرا الملف ده. اتأكد إنه Excel أو CSV.', true);
    });
  });

  // Modèle .xlsx vide avec les bons en-têtes + 2 lignes d'exemple FICTIVES
  ei.btnModele.addEventListener('click', function () {
    statutImport('بنجهّز النموذج…');
    chargerSheetJS().then(function (XLSX) {
      const lignes = [
        CHAMPS_IMPORT.map(function (c) { return c.libelle; }),
        ['فلان الفلاني', 'شارع ١٠، سموحة، الإسكندرية', '01000000000', '', '1001', 'أ', '2026', '12/01/2026', 'عام قضايا', 'سيدي جابر', '1', '1', 'مثال، امسح السطر ده'],
        ['علان العلاني', 'شارع ٢٥، ميامي، الإسكندرية', '', '', '457', 'ب', '2025', '03/06/2025', 'خاص', 'المنشية', '1', '2', 'مثال، امسح السطر ده']
      ];
      const feuille = XLSX.utils.aoa_to_sheet(lignes);
      feuille['!cols'] = CHAMPS_IMPORT.map(function (c) { return { wch: c.cle === 'adresse' || c.cle === 'notes' ? 28 : 16 }; });
      const classeur = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(classeur, feuille, 'التوكيلات');
      classeur.Workbook = { Views: [{ RTL: true }] };   // feuille de droite à gauche
      XLSX.writeFile(classeur, 'galsa-namouzag.xlsx');
      statutImport('اتنزّل النموذج ✓ املاه واستورده.');
    }).catch(function () {
      statutImport('محتاجين نت عشان نجهّز النموذج. جرّب تاني.', true);
    });
  });


  /* ---------------------------------------------------------
     12. Coller une liste (copiée depuis Excel, CSV, ou texte)
     ---------------------------------------------------------
     Séparateur détecté : tabulation (Excel) > « ، » > « , » > « ; »
     > « - » entouré d'espaces > « - ». Ensuite : même vérification
     que l'import de fichier (en-têtes reconnus ou colonnes devinées).
     --------------------------------------------------------- */

  const SEPARATEURS = ['\t', '،', ',', ';', ' - ', '-'];

  // Séparateur présent sur le plus de lignes (fonction pure, testée) ; null = une seule colonne
  function detecterSeparateur(texte) {
    // Le texte entre guillemets (« "شارع ١، سموحة" ») ne compte pas
    const lignes = texte.split(/\r?\n/).filter(function (l) { return l.trim(); })
      .map(function (l) { return l.replace(/"[^"]*"/g, ''); });
    if (!lignes.length) return null;
    let meilleur = null;
    let score = 0;
    SEPARATEURS.forEach(function (sep) {
      const n = lignes.filter(function (l) { return l.indexOf(sep) !== -1; }).length;
      if (n > score) { meilleur = sep; score = n; }
    });
    // Au moins la moitié des lignes doivent l'utiliser
    return score >= Math.ceil(lignes.length / 2) ? meilleur : null;
  }

  // Texte collé → lignes de cellules (fonction pure, testée)
  function decouperCollage(texte) {
    const propre = String(texte || '').replace(/^﻿/, '').replace(/ /g, ' ');
    const sep = detecterSeparateur(propre);
    if (!sep) return propre.split(/\r?\n/).map(function (l) { return [l.trim()]; });
    return decouperDelimite(propre, sep);
  }

  const ek = {
    bouton: document.getElementById('btn-coller'),
    zone: document.getElementById('zone-coller'),
    texte: document.getElementById('texte-colle'),
    erreur: document.getElementById('erreur-colle'),
    analyser: document.getElementById('btn-analyser-colle'),
    annuler: document.getElementById('btn-annuler-colle')
  };

  function basculerCollage(ouvrir) {
    ek.zone.hidden = !ouvrir;
    ek.bouton.setAttribute('aria-expanded', String(ouvrir));
    ek.erreur.hidden = true;
    if (ouvrir) { fermerVerification(); ek.texte.focus(); }
  }

  ek.bouton.addEventListener('click', function () { basculerCollage(ek.zone.hidden); });
  ek.annuler.addEventListener('click', function () { basculerCollage(false); ek.bouton.focus(); });
  ek.analyser.addEventListener('click', function () {
    const lignes = lignesNonVides(decouperCollage(ek.texte.value));
    if (!lignes.length) {
      ek.erreur.textContent = 'الصق القايمة الأول.';
      ek.erreur.hidden = false;
      ek.texte.focus();
      return;
    }
    ek.erreur.hidden = true;
    ek.zone.hidden = true;
    ek.bouton.setAttribute('aria-expanded', 'false');
    preparerVerification(lignes, 'القايمة الملصوقة');
  });

  /* ---------------------------------------------------------
     10. Tests (fonctions pures, sans toucher au localStorage)
     ---------------------------------------------------------
     Lancer : console → galsaTesterMowakelin(), ou mowakelin.html?tests
     --------------------------------------------------------- */

  function tester() {
    const C = [
      { id: 'c1', nom: 'فلان الفلاني', adresse: 'سموحة' },
      { id: 'c2', nom: 'علان العلاني', adresse: 'ميامي' },
      { id: 'c3', nom: 'ترتان الترتاني', adresse: 'محرم بك' }
    ];
    const P = [
      { id: 'p1', numero: '1234', lettre: 'أ', annee: '2026', type: 'عام قضايا', bureau: 'سيدي جابر', clients: ['c1', 'c2'], hafza: '7', annule: false },
      { id: 'p2', numero: '88', lettre: 'ب', annee: '2025', type: 'خاص', bureau: 'المنشية', clients: ['c3'], hafza: '8', annule: true },
      { id: 'p3', numero: '5000', lettre: 'إ', annee: '2024', type: 'عام', bureau: 'محرم بك', clients: ['c3'], hafza: '7', annule: false }
    ];
    const ids = function (r) { return r.procurations.map(function (p) { return p.id; }).join(','); };
    const cas = [];
    function verifier(nom, obtenu, attendu) {
      cas.push({ nom: nom, ok: JSON.stringify(obtenu) === JSON.stringify(attendu), obtenu: obtenu, attendu: attendu });
    }

    // Recherche : chiffres arabes / occidentaux, variantes de lettres
    verifier('Recherche « ١٢٣٤ » (chiffres arabes)', ids(rechercher('١٢٣٤', P, C)), 'p1');
    verifier('Recherche « 1234 » (chiffres occidentaux)', ids(rechercher('1234', P, C)), 'p1');
    verifier('Recherche « 1234/إ/2026 » (إ = أ)', ids(rechercher('1234/إ/2026', P, C)), 'p1');
    verifier('Recherche « توكيل رقم ١٢٣٤ حرف ا لسنة ٢٠٢٦ »', ids(rechercher('توكيل رقم ١٢٣٤ حرف ا لسنة ٢٠٢٦', P, C)), 'p1');
    verifier('Recherche lettre « ا » (أ et إ)', ids(rechercher('حرف ا', P, C)), 'p1,p3');
    verifier('Recherche « الفلانى » (ى = ي)', ids(rechercher('الفلانى', P, C)), 'p1');
    verifier('Recherche « منشيه » (ة = ه)', ids(rechercher('منشيه', P, C)), 'p2');
    verifier('Recherche année « ٢٠٢٥ »', ids(rechercher('٢٠٢٥', P, C)), 'p2');
    verifier('Recherche classeur « الحافظة ٧ »', ids(rechercher('الحافظة ٧', P, C)), 'p1,p3');
    verifier('Recherche nom + année « ترتان 2024 »', ids(rechercher('ترتان 2024', P, C)), 'p3');
    verifier('Recherche sans résultat « 999 »', ids(rechercher('999', P, C)), '');
    verifier('Recherche client « علان »', rechercher('علان', P, C).clients.map(function (c) { return c.id; }), ['c2']);

    // Capacité des classeurs
    verifier('Classeur 89/100 = ok', etatHafza(89, 100).niveau, 'ok');
    verifier('Classeur 90/100 = presque plein', etatHafza(90, 100).niveau, 'presque');
    verifier('Classeur 108/120 = presque plein (90 %)', etatHafza(108, 120).niveau, 'presque');
    verifier('Classeur 100/100 = plein', etatHafza(100, 100).niveau, 'plein');
    verifier('Classeur 101/100 : barre bloquée à 100 %', etatHafza(101, 100).pourcent, 100);
    verifier('Comptage par classeur (annulées comprises)', compterParHafza(P, null), { 7: 2, 8: 1 });
    const H = [{ id: 'h7', numero: '7', capacite: null, nom: '' }, { id: 'h8', numero: '8', capacite: null, nom: '' }];
    verifier('Capacité 1 : classeurs 7 et 8 pleins → nouveau classeur 9', prochaineHafzaLibre('7', P, H, 1, null), { numero: '9', existe: false });
    verifier('Classeur suivant libre après 7 (capacité 2) → 8', prochaineHafzaLibre('7', P, H, 2, null), { numero: '8', existe: true });
    verifier('Procuration en modification exclue du comptage', compterParHafza(P, 'p1')['7'], 1);

    // Procuration à plusieurs clients
    verifier('Noms des 2 clients de p1', nomsClients(P[0], C), ['فلان الفلاني', 'علان العلاني']);
    verifier('p1 sur la fiche de فلان', procurationsDuClient('c1', P).map(function (p) { return p.id; }), ['p1']);
    verifier('p1 sur la fiche de علان', procurationsDuClient('c2', P).map(function (p) { return p.id; }), ['p1']);
    verifier('Recherche « فلان » trouve p1', ids(rechercher('فلان', P, C)), 'p1');

    // Annulation
    const annulee = basculerAnnulation(P[0]);
    verifier('Annulation : ساري → ملغي', annulee.annule, true);
    verifier('Annulation : la procuration d\'origine n\'est pas modifiée', P[0].annule, false);
    verifier('Annulation : ملغي → ساري', basculerAnnulation(annulee).annule, false);
    verifier('Filtre ساري', filtrer(P, 'sari').map(function (p) { return p.id; }), ['p1', 'p3']);
    verifier('Filtre ملغي', filtrer(P, 'malghi').map(function (p) { return p.id; }), ['p2']);

    // Capacité propre à chaque classeur
    verifier('Capacité propre du classeur', capaciteDe({ numero: '7', capacite: 3 }, 100), 3);
    verifier('Classeur sans capacité propre = capacité globale', capaciteDe({ numero: '7', capacite: null }, 100), 100);
    const H2 = [{ id: 'a', numero: '7', capacite: 2, nom: '' }, { id: 'b', numero: '8', capacite: 1, nom: '' }, { id: 'c', numero: '9', capacite: null, nom: '' }];
    verifier('7 (2/2) et 8 (1/1) pleins → suggestion 9 (vide, capacité globale)', prochaineHafzaLibre('7', P, H2, 100, null), { numero: '9', existe: true });
    verifier('Même classeurs, 8 en capacité 5 → suggestion 8', prochaineHafzaLibre('7', P, [H2[0], { id: 'b', numero: '8', capacite: 5 }], 100, null), { numero: '8', existe: true });
    verifier('État selon la capacité propre (2 sur 2 = plein)', etatHafza(compterParHafza(P, null)['7'], capaciteDe(H2[0], 100)).niveau, 'plein');

    // Migration des classeurs
    const migration = migrerHawafez([{ id: 'x', numero: '7', capacite: 50, nom: 'قديمة' }], P);
    verifier('Migration : numéro 8 utilisé → classeur créé', migration.hawafez.map(function (h) { return h.numero; }), ['7', '8']);
    verifier('Migration : classeur existant gardé tel quel', migration.hawafez[0].capacite, 50);
    verifier('Migration : relancée, rien de plus', migrerHawafez(migration.hawafez, P).ajoutes, 0);

    // Homonymes
    const C2 = C.concat([{ id: 'c4', nom: 'فلان الفلانى', adresse: 'العطارين', carte: '29001010123456', mobile: '' }]);
    verifier('Homonymes trouvés malgré ى / ي', clientsDuMemeNom('فلان الفلاني', C2, 'c1').map(function (c) { return c.id; }), ['c4']);
    verifier('Libellé : nom + carte', libelleClient(C2[3]), 'فلان الفلانى · بطاقة ٢٩٠٠١٠١٠١٢٣٤٥٦');
    verifier('Libellé : nom + téléphone', libelleClient({ nom: 'علان', mobile: '01000000001' }), 'علان · ٠١٠٠٠٠٠٠٠٠١');

    // Reconnaissance des colonnes (arabe, variantes, anglais)
    const entetes = { 'اسم الموكل': 'nom', 'الاسم': 'nom', 'الموكل': 'nom', 'Name': 'nom', 'العنوان': 'adresse', 'Address': 'adresse',
      'تليفون': 'mobile', 'الهاتف': 'mobile', 'Phone': 'mobile', 'رقم البطاقة': 'carte', 'الرقم القومي': 'carte',
      'رقم التوكيل': 'numero', 'التوكيل': 'numero', 'الحرف': 'lettre', 'سنة': 'annee', 'السنه': 'annee', 'تاريخ التوكيل': 'date',
      'التاريخ': 'date', 'نوع التوكيل': 'type', 'النوع': 'type', 'مكتب التوثيق': 'bureau', 'المكتب': 'bureau', 'الشهر العقاري': 'bureau',
      'الحافظة': 'hafza', 'رقم الحافظة': 'hafza', 'الملف': 'hafza', 'ملاحظات': 'notes', 'رقم الموبايل (اختياري)': 'mobile', 'لون': null };
    Object.keys(entetes).forEach(function (e) { verifier('Colonne « ' + e + ' »', reconnaitreColonne(e), entetes[e]); });
    verifier('Deux colonnes « الاسم » : la 2e ignorée', correspondanceEntetes(['الاسم', 'العنوان', 'الاسم']), ['nom', 'adresse', null]);
    verifier('Ligne d\'en-têtes reconnue', ressembleEntetes(['الاسم', 'رقم التوكيل', 'x']), true);
    verifier('Ligne de données ≠ en-têtes', ressembleEntetes(['فلان الفلاني', '1001', 'أ']), false);
    verifier('Colonnes devinées sans en-têtes', devinerColonnes([['فلان الفلاني', 'سموحة', '1001', 'أ', '2026', '1'], ['علان العلاني', 'ميامي', '2002', 'ب', '2025', '2']]),
      ['nom', 'adresse', 'numero', 'lettre', 'annee', 'hafza']);

    // Chiffres arabes, dates, téléphones
    const corr = ['nom', 'adresse', 'mobile', 'carte', 'numero', 'lettre', 'annee', 'date', 'type', 'bureau', 'hafza', 'notes'];
    const vide = { clients: [], procurations: [] };
    const a1 = analyserImport([['ترتان الترتاني', '', '', '', '١٢٣٤', 'حرف ب', '٢٠٢٦', '١٢/٠١/٢٠٢٦', 'خاص', 'المنشية', '٧', '']], corr, vide);
    verifier('Import : chiffres arabes → numéro, année, classeur', [a1.lignes[0].procuration.numero, a1.lignes[0].procuration.annee, a1.lignes[0].procuration.hafza, a1.lignes[0].procuration.lettre], ['1234', '2026', '7', 'ب']);
    verifier('Import : date jj/mm/aaaa en chiffres arabes', a1.lignes[0].procuration.date, '2026-01-12');
    verifier('Date Excel (numéro de série)', lireDate(46023), '2026-01-01');
    verifier('Date impossible refusée', lireDate('31/02/2026'), false);
    verifier('Téléphone lu comme nombre : 0 rajouté', mobileImporte(1000000001), '01000000001');
    const a2 = analyserImport([['', '', '', '', '77', 'ج', '2026', '', '', '', '3', ''], ['زيد', '', '', '123', '', '', '', '', '', '', '', '']], corr, vide);
    verifier('Import : lignes en erreur avec la raison', a2.lignes.map(function (r) { return r.erreurs; }), [['اسم الموكل ناقص'], ['رقم البطاقة لازم ١٤ رقم']]);

    // Doublons
    const existants = { clients: C2, procurations: P };
    const a3 = analyserImport([
      ['فلان الفلاني', '', '', '29001010123456', '1234', 'أ', '2026', '', '', 'سيدي جابر', '7', ''],   // client c4 + p1 déjà là
      ['فلان الفلاني', '', '', '29009999999999', '', '', '', '', '', '', '', ''],                       // homonyme, autre carte
      ['علان العلاني', '', '', '', '', '', '', '', '', '', '', '']                                       // même nom, sans carte ni téléphone
    ], corr, existants);
    verifier('Doublon : procuration numéro + lettre + année + bureau', a3.lignes[0].doublonProcuration, true);
    verifier('Doublon : client même nom + même carte', a3.lignes[0].doublonClient, 'c4');
    verifier('Pas doublon : même nom, autre carte (homonyme)', a3.lignes[1].doublonClient, null);
    verifier('Doublon : même nom, sans carte ni téléphone des deux côtés', a3.lignes[2].doublonClient, 'c2');
    verifier('Choix « تجاهل » : rien ajouté sauf l\'homonyme', [appliquerImport(a3, 'ignorer', existants).ajoutClients, appliquerImport(a3, 'ignorer', existants).ajoutProcurations], [1, 0]);
    verifier('Choix « ضيف برضه » : tout ajouté', [appliquerImport(a3, 'ajouter', existants).ajoutClients, appliquerImport(a3, 'ajouter', existants).ajoutProcurations], [3, 1]);
    const a4 = analyserImport([['فلان', '', '', '', '9', 'د', '2026', '', '', '', '4', ''], ['علان', '', '', '', '9', 'د', '2026', '', '', '', '4', '']], corr, vide);
    const r4 = appliquerImport(a4, 'ignorer', vide);
    verifier('Même procuration sur 2 lignes → 1 procuration à 2 clients', [r4.ajoutProcurations, r4.procurations[0].clients.length], [1, 2]);

    // Liste collée
    verifier('Collage Excel (tabulations)', decouperCollage('الاسم\tرقم التوكيل\nفلان الفلاني\t١٢٣٤'), [['الاسم', 'رقم التوكيل'], ['فلان الفلاني', '١٢٣٤']]);
    verifier('Collage « - » avec espaces : la date garde ses tirets', decouperCollage('فلان - 2026-01-05 - 7'), [['فلان', '2026-01-05', '7']]);
    verifier('Collage « ، »', decouperCollage('ترتان الترتاني، محرم بك'), [['ترتان الترتاني', 'محرم بك']]);
    verifier('Collage CSV avec guillemets', decouperCollage('"شارع ١، سموحة",فلان'), [['شارع ١، سموحة', 'فلان']]);
    verifier('Collage d\'une seule colonne', decouperCollage('فلان\nعلان'), [['فلان'], ['علان']]);

    // Libellés et audiences
    verifier('Libellé lisible', phraseResultat(P[0]), 'توكيل رقم ١٢٣٤ حرف أ لسنة ٢٠٢٦، في الحافظة رقم ٧');
    verifier('Audience de l\'agenda reliée au client (ى / ي, espaces)', audiencesDuClient('فلان الفلاني', [{ client: ' فلان  الفلانى ' }, { client: 'علان' }]).length, 1);

    // Listes de choix : type et bureau ajoutés sans doublon
    const lt = ajouterSansDoublon(TYPES_DE_BASE, 'بيع  وشراء', cleComparaison);
    verifier('Nouveau type ajouté à la liste', [lt.ajoute, lt.liste.length, lt.valeur], [true, 4, 'بيع وشراء']);
    verifier('Type en double (espaces) : non ajouté, orthographe existante', ajouterSansDoublon(TYPES_DE_BASE, 'عام  قضايا', cleComparaison), { liste: TYPES_DE_BASE, valeur: 'عام قضايا', ajoute: false });
    verifier('Type en double (أ/ا, ة/ه, ى/ي)', ajouterSansDoublon(['توكيل إدارة أملاك'], 'توكيل اداره املاك', cleComparaison).ajoute, false);
    verifier('Nouveau bureau ajouté', ajouterSansDoublon(['سيدي جابر'], 'العطارين', cleBureau).liste, ['سيدي جابر', 'العطارين']);
    verifier('Bureau en double : « مكتب توثيق سيدى جابر » = « سيدي جابر »', ajouterSansDoublon(['سيدي جابر'], 'مكتب توثيق  سيدى جابر', cleBureau).valeur, 'سيدي جابر');
    verifier('Migration des bureaux des procurations existantes', migrerListe([], [], P, 'bureau', cleBureau), { liste: ['سيدي جابر', 'المنشية', 'محرم بك'], ajoutes: 3 });
    verifier('Migration des bureaux : relancée, rien de plus', migrerListe(['سيدي جابر', 'المنشيه', 'محرم بك'], [], P, 'bureau', cleBureau).ajoutes, 0);
    verifier('Migration des types : types de base non recopiés', migrerListe([], TYPES_DE_BASE, P, 'type', cleComparaison).ajoutes, 0);
    verifier('Usage d\'un bureau (pas supprimable)', usageValeur('مكتب توثيق محرم بك', P, 'bureau', cleBureau), 1);
    verifier('Bureau inutilisé (supprimable)', usageValeur('العطارين', P, 'bureau', cleBureau), 0);

    // Numéro dans le classeur
    const PS = [
      { id: 's1', numero: '1', lettre: 'أ', annee: '2026', hafza: '7', serie: '1' },
      { id: 's2', numero: '2', lettre: 'أ', annee: '2026', hafza: '7', serie: '2' },
      { id: 's3', numero: '3', lettre: 'أ', annee: '2026', hafza: '7', serie: '4' },
      { id: 's4', numero: '4', lettre: 'أ', annee: '2026', hafza: '8', serie: '1' }
    ];
    verifier('Numéro auto = premier libre du classeur (trou comblé)', prochainSerieLibre('7', PS, 100, null), '3');
    verifier('Numéro auto dans un classeur vide', prochainSerieLibre('9', PS, 100, null), '1');
    verifier('Classeur plein : pas de numéro libre', prochainSerieLibre('7', PS, 2, null), '');
    verifier('Numéros libres du classeur', texteNumeros(numerosLibres('7', PS, 10, null)), '٣، من ٥ لـ ١٠');
    verifier('Doublon de numéro refusé', erreurSerie('2', '7', PS, 100, null).indexOf('متاخد') !== -1, true);
    verifier('Même numéro dans un autre classeur accepté', erreurSerie('2', '8', PS, 100, null), '');
    verifier('La procuration modifiée garde son numéro', erreurSerie('2', '7', PS, 100, 's2'), '');
    verifier('Dépassement de capacité refusé', erreurSerie('101', '7', PS, 100, null).indexOf('سعتها') !== -1, true);
    verifier('Numéro = capacité accepté', erreurSerie('100', '7', PS, 100, null), '');
    const ms = migrerSeries([
      { id: 'm1', hafza: '7', serie: '' }, { id: 'm2', hafza: '7', serie: '2' }, { id: 'm3', hafza: '7' }, { id: 'm4', hafza: '8' }, { id: 'm5', hafza: '7' }
    ], [{ id: 'h', numero: '7', capacite: 3, nom: '' }], 100);
    verifier('Migration des numéros dans l\'ordre d\'ajout', ms.procurations.map(function (p) { return p.serie; }), ['1', '2', '3', '1', '4']);
    verifier('Migration des numéros : relancée, rien de plus', migrerSeries(ms.procurations, [], 100).ajoutes, 0);
    verifier('Recherche « ٧/٢٣ » = classeur 7, numéro 23', requetePlace('٧/٢٣'), { hafza: '7', serie: '23' });
    verifier('Recherche « حافظة ٧ رقم ٢٣ »', requetePlace('حافظة ٧ رقم ٢٣'), { hafza: '7', serie: '23' });
    verifier('Recherche « الحافظة رقم ٧، رقم ٢٣ »', requetePlace('الحافظة رقم ٧، رقم ٢٣'), { hafza: '7', serie: '23' });
    verifier('« 1234/إ/2026 » n\'est pas une place', requetePlace('1234/إ/2026'), null);
    verifier('Recherche « ٧/٤ » trouve la procuration', ids(rechercher('٧/٤', PS, [])), 's3');
    verifier('Recherche « 1234/2026 » sans place : recherche normale', ids(rechercher('1234/2026', P, C)), 'p1');
    verifier('Libellé « الحافظة رقم ٧، رقم ٤ »', libellePlace(PS[2]), 'الحافظة رقم ٧، رقم ٤');

    // Import : colonne du numéro dans le classeur
    ['الرقم جوه الحافظة', 'مسلسل', 'رقم المسلسل', 'المسلسل', 'م', 'Serial'].forEach(function (e) { verifier('Colonne « ' + e + ' »', reconnaitreColonne(e), 'serie'); });
    verifier('« رقم الحافظة » reste le classeur', reconnaitreColonne('رقم الحافظة'), 'hafza');
    const corrS = ['nom', 'numero', 'lettre', 'annee', 'hafza', 'serie'];
    const exS = { clients: [], procurations: PS, hawafez: [{ id: 'h', numero: '7', capacite: 50, nom: '' }], capacite: 100 };
    const a5 = analyserImport([
      ['فلان', '10', 'ب', '2026', '٧', '٣'],     // libre → ok
      ['علان', '11', 'ب', '2026', '7', '2'],     // pris par s2
      ['ترتان', '12', 'ب', '2026', '7', '60'],   // > capacité 50
      ['زيد', '13', 'ب', '2026', '7', '3'],      // pris par la 1re ligne du fichier
      ['عمرو', '10', 'ب', '2026', '7', '3'],     // même procuration que la 1re ligne : client de plus
      ['بكر', '14', 'ب', '2026', '9', '']        // sans numéro : donné par la migration
    ], corrS, exS);
    verifier('Import : numéro en chiffres arabes lu', a5.lignes[0].procuration.serie, '3');
    verifier('Import : erreurs de numéro (pris, capacité, pris dans le fichier)', a5.lignes.map(function (r) { return r.erreurs.length; }), [0, 1, 1, 1, 0, 0]);
    verifier('Import : compteurs', [a5.nbProcurations, a5.nbErreurs], [2, 3]);
    const r5 = appliquerImport(a5, 'ignorer', exS);
    verifier('Import : numéros après migration', migrerSeries(r5.procurations, exS.hawafez, 100).procurations.slice(4).map(function (p) { return p.hafza + '/' + p.serie + '/' + p.clients.length; }), ['7/3/2', '9/1/1']);

    // --- Grande échelle : recherche hors des 50 affichés, pagination, index ---
    const CG = [];
    const PG = [];
    for (let i = 0; i < 300; i++) {
      CG.push({ id: 'g' + i, nom: 'زيد تجربة ' + (i === 237 ? 'الأخير' : String(i)), adresse: '' });
      PG.push({ id: 'q' + i, numero: String(70000 + i), lettre: 'م', annee: '2020', type: 'خاص', bureau: 'محطة الرمل', clients: ['g' + i], hafza: '40', serie: String(i + 1), annule: false });
    }
    const IG = creerIndex(PG, CG);
    verifier('Recherche : client hors des 50 affichés (237e sur 300)', rechercherIndex('الاخير', IG).clients.map(function (c) { return c.id; }), ['g237']);
    verifier('Recherche : sa procuration aussi', ids(rechercherIndex('الأخير', IG)), 'q237');
    verifier('Recherche : toute la base (300 résultats, pas 50)', rechercherIndex('محطه الرمل', IG).procurations.length, 300);

    const piedTest = document.createElement('div');
    piedTest.innerHTML = '<p class="lot-compteur"></p><button class="lot-plus"></button>';
    majPied(piedTest, 50, 10000);
    verifier('Pagination : premier lot', [piedTest.querySelector('.lot-compteur').textContent, piedTest.querySelector('.lot-plus').textContent, piedTest.querySelector('.lot-plus').hidden],
      ['ظاهر ٥٠ من ١٠٬٠٠٠', 'عرض المزيد (٥٠)', false]);
    majPied(piedTest, 9980, 10000);
    verifier('Pagination : dernier lot incomplet', piedTest.querySelector('.lot-plus').textContent, 'عرض المزيد (٢٠)');
    majPied(piedTest, 10000, 10000);
    verifier('Pagination : tout affiché, bouton caché', piedTest.querySelector('.lot-plus').hidden, true);
    majPied(piedTest, 0, 0);
    verifier('Pagination : liste vide, pied caché', piedTest.hidden, true);
    majPied(piedTest, 50, 320, 'لقينا ');
    verifier('Pagination : préfixe des résultats', piedTest.querySelector('.lot-compteur').textContent, 'لقينا ٥٠ من ٣٢٠');

    const IM = creerIndex(P, C);
    majIndex(IM, 'procurations', null, { id: 'p9', numero: '4321', lettre: 'ج', annee: '2026', type: 'خاص', bureau: 'العطارين', clients: ['c2'], hafza: '9', annule: false });
    verifier('Index : procuration ajoutée trouvée', ids(rechercherIndex('4321', IM)), 'p9');
    verifier('Index : ajoutée trouvée par le nom de son client (triées)', ids(rechercherIndex('علان', IM)), 'p9,p1');
    majIndex(IM, 'procurations', IM.procurations.get('p9').p, null);
    verifier('Index : procuration supprimée plus trouvée', ids(rechercherIndex('4321', IM)), '');
    majIndex(IM, 'clients', null, { id: 'c7', nom: 'عمرو العمراوي', adresse: '' });
    verifier('Index : client ajouté trouvé', rechercherIndex('عمراوى', IM).clients.map(function (c) { return c.id; }), ['c7']);
    majIndex(IM, 'clients', C[2], Object.assign({}, C[2], { nom: 'بكر البكري' }));
    verifier('Index : client renommé, ses procurations suivent', ids(rechercherIndex('البكري', IM)), 'p2,p3');
    verifier('Index : ancien nom oublié', ids(rechercherIndex('ترتان', IM)), '');
    majIndex(IM, 'clients', IM.clients.get('c7').c, null);
    verifier('Index : client supprimé plus trouvé', rechercherIndex('عمراوي', IM).clients.length, 0);
    verifier('Import par tables : doublon détecté sur 300 procurations', analyserImport([['زيد', '', '', '', '70005', 'م', '2020', '', '', 'محطة الرمل', '40', '']], corr, { clients: CG, procurations: PG }).nbDoublons, 1);

    // --- Tests asynchrones : debounce, migration localStorage → IndexedDB ---
    function attendre(ms) { return new Promise(function (ok) { setTimeout(ok, ms); }); }
    let appels = 0;
    const f = retarder(function () { appels++; }, 40);
    f(); f(); f();
    const testDebounce = attendre(15).then(function () {
      verifier('Debounce : rien avant le délai', appels, 0);
      f();   // nouvelle frappe : le délai repart
      return attendre(25);
    }).then(function () {
      verifier('Debounce : le délai repart à chaque frappe', appels, 0);
      return attendre(60);
    }).then(function () {
      verifier('Debounce : une seule recherche après la dernière frappe', appels, 1);
      verifier('Délai de recherche = 300 ms', DELAI_RECHERCHE, 300);
    });

    // Faux stockage (anciennes clés), base de test séparée : la vraie base n'est pas touchée
    function fauxStockage(valeurs) {
      const m = new Map(Object.keys(valeurs).map(function (k) { return [k, valeurs[k]]; }));
      return {
        getItem: function (k) { return m.has(k) ? m.get(k) : null; },
        setItem: function (k, v) { m.set(k, String(v)); },
        removeItem: function (k) { m.delete(k); },
        cles: function () { return Array.from(m.keys()).sort(); }
      };
    }
    const BASE_TEST = 'galsa-test-migration';
    const anciensClients = [];
    const anciennesProcurations = [];
    for (let i = 0; i < 120; i++) anciensClients.push({ id: 'm' + i, nom: 'علان تجربة ' + i, adresse: 'شارع ' + i, mobile: '', carte: '' });
    for (let i = 0; i < 250; i++) anciennesProcurations.push({ id: 'n' + i, numero: String(900 + i), lettre: 'ر', annee: '2019', type: 'عام', bureau: 'المنشية', clients: ['m' + (i % 120)], hafza: String(1 + Math.floor(i / 100)), serie: String(1 + i % 100), annule: i % 7 === 0 });
    const faux = fauxStockage({
      'galsa-clients': JSON.stringify(anciensClients),
      'galsa-procurations': JSON.stringify(anciennesProcurations),
      'galsa-hawafez': JSON.stringify([{ id: 'h1', numero: '1', capacite: null, nom: '' }, { id: 'h2', numero: '2', capacite: 150, nom: 'دولاب' }, { id: 'h3', numero: '3', capacite: null, nom: '' }]),
      'galsa-types-procuration': JSON.stringify(['توكيل بيع']),
      'galsa-bureaux': JSON.stringify(['المنشية']),
      'galsa-capacite-classeur': JSON.stringify(120),
      'galsa_audiences': JSON.stringify([{ client: 'علان تجربة 1' }])
    });
    let dbTest = null;
    const testMigration = supprimerBase(BASE_TEST).then(function () { return ouvrirBase(BASE_TEST); }).then(function (db) {
      dbTest = db;
      return migrerDepuisLocalStorage(db, faux);
    }).then(function (r) {
      verifier('Migration : nombres vérifiés', [r.migre, r.clients, r.procurations, r.hawafez], [true, 120, 250, 3]);
      return Promise.all(MAGASINS.concat('reglages').map(function (m) { return lireMagasin(dbTest, m); }));
    }).then(function (lus) {
      verifier('Migration : aucun client perdu (contenu identique)', JSON.stringify(lus[0].slice().sort(function (a, b) { return +a.id.slice(1) - +b.id.slice(1); })), JSON.stringify(anciensClients));
      verifier('Migration : aucune procuration perdue (contenu identique)', JSON.stringify(lus[1].slice().sort(function (a, b) { return +a.id.slice(1) - +b.id.slice(1); })), JSON.stringify(anciennesProcurations));
      verifier('Migration : classeurs (capacité propre gardée)', lus[2].map(function (h) { return h.numero + ':' + h.capacite; }).sort(), ['1:null', '2:150', '3:null']);
      const reglages = {};
      lus[3].forEach(function (x) { reglages[x.cle] = x.valeur; });
      verifier('Migration : types, bureaux, capacité', [reglages.types, reglages.bureaux, reglages.capacite], [['توكيل بيع'], ['المنشية'], 120]);
      verifier('Migration : anciennes clés effacées, agenda gardé', faux.cles(), ['galsa_audiences']);
      return migrerDepuisLocalStorage(dbTest, faux);
    }).then(function (r) {
      verifier('Migration : rien à refaire au chargement suivant', r.migre, false);
      dbTest.close();
      return supprimerBase(BASE_TEST);
    }).catch(function (e) {
      verifier('Migration : IndexedDB disponible', String(e), 'ok');
    });

    return Promise.all([testDebounce, testMigration]).then(function () {
      let echecs = 0;
      cas.forEach(function (c) {
        if (c.ok) console.log('✓ ' + c.nom);
        else { echecs++; console.error('✗ ' + c.nom + '\n  obtenu ' + JSON.stringify(c.obtenu) + ', attendu ' + JSON.stringify(c.attendu)); }
      });
      console.log(echecs ? echecs + ' test(s) en échec sur ' + cas.length : 'Tous les tests passent (' + cas.length + ')');
      return echecs === 0;
    });
  }

  window.galsaTesterMowakelin = tester;

  /* ---------------------------------------------------------
     Rafraîchissement général (compteurs des onglets + listes)
     --------------------------------------------------------- */

  function compter(id, n) {
    document.getElementById(id).textContent = n ? ' (' + nombreLisible(n) + ')' : '';
  }

  // Classeurs, numéros dans les classeurs, listes de choix : au chargement
  // et après les ajouts en nombre (import, exemples)
  function assurerCoherence() {
    assurerHawafez();
    assurerListes();
  }

  // Message si la base ne peut pas enregistrer (navigation privée, espace plein…)
  function afficherAlerteStockage() {
    const alerte = document.getElementById('alerte-stockage');
    if (alerte) alerte.hidden = false;
  }

  function rafraichir(idNouveau) {
    compter('compte-tawkilat', lireProcurations().length);
    compter('compte-mowakelin', lireClients().length);
    afficherProcurations(idNouveau);
    afficherClients();
    if (idFiche) remplirFiche();
    afficherHawafez();
    afficherListes();
    afficherRecherche();
  }

  /* ---------------------------------------------------------
     Défilement rapide : « روح لآخر القايمة » / « ارجع لفوق »
     ---------------------------------------------------------
     Affichés seulement si la liste de l'onglet actif est plus haute
     que l'écran ; la flèche du bas disparaît en bas de la liste,
     celle du haut quand la barre de recherche est déjà visible.
     --------------------------------------------------------- */

  const ed = {
    haut: document.getElementById('defile-haut'),
    bas: document.getElementById('defile-bas'),
    recherche: document.querySelector('.recherche')
  };
  const MARGE_BAS = 96;   // la fin de la liste reste au-dessus des boutons flottants

  // Liste de l'onglet actif (fiche du client si elle est ouverte)
  function listeActive() {
    const panneau = document.querySelector('[role="tabpanel"]:not([hidden])');
    if (!panneau) return null;
    if (panneau.id === 'panneau-mowakelin') {
      const fiche = document.getElementById('fiche-client');
      return fiche.hidden ? document.getElementById('liste-mowakelin') : fiche;
    }
    return panneau.id === 'panneau-hawafez' ? document.getElementById('liste-hawafez') : document.getElementById('liste-tawkilat');
  }

  // Bas de ce qui est affiché : le pied « عرض المزيد » s'il est visible, sinon la liste
  function basAffiche(liste) {
    const pied = liste.nextElementSibling;
    return pied && pied.classList.contains('lot-pied') && !pied.hidden ? pied : liste;
  }

  function majDefile() {
    const liste = listeActive();
    const longue = !!liste && liste.offsetHeight > window.innerHeight;
    const hauteurEntete = (document.querySelector('.site-header') || {}).offsetHeight || 0;
    ed.bas.hidden = !longue || basAffiche(liste).getBoundingClientRect().bottom <= window.innerHeight - MARGE_BAS + 8;
    ed.haut.hidden = !longue || ed.recherche.getBoundingClientRect().top >= hauteurEntete - 2;
    // Jamais par-dessus le bouton « + إضافة … » de l'onglet actif : la flèche qui le chevauche se cache un instant
    const panneau = document.querySelector('[role="tabpanel"]:not([hidden])');
    const ajout = panneau && panneau.querySelector('.panneau-entete .btn');
    if (!ajout) return;
    const a = ajout.getBoundingClientRect();
    [ed.bas, ed.haut].forEach(function (b) {
      if (b.hidden) return;
      const r = b.getBoundingClientRect();
      if (r.left < a.right && r.right > a.left && r.top < a.bottom && r.bottom > a.top) b.hidden = true;
    });
  }

  function douceur() {
    return window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth';
  }

  ed.bas.addEventListener('click', function () {
    const liste = listeActive();
    if (!liste) return;
    window.scrollTo({ top: window.scrollY + basAffiche(liste).getBoundingClientRect().bottom - window.innerHeight + MARGE_BAS, behavior: douceur() });
  });
  ed.haut.addEventListener('click', function () {
    // Sous l'en-tête (scroll-padding-top) ; pas de focus sur le champ : le clavier du téléphone s'ouvrirait
    ed.recherche.scrollIntoView({ behavior: douceur(), block: 'start' });
  });

  let majPrevue = false;
  function majDefilePlusTard() {
    if (majPrevue) return;
    majPrevue = true;
    requestAnimationFrame(function () { majPrevue = false; majDefile(); });
  }
  window.addEventListener('scroll', majDefilePlusTard, { passive: true });
  window.addEventListener('resize', majDefilePlusTard);
  // Formulaires ouverts, classeurs dépliés, fiche client… : la hauteur change
  if (window.ResizeObserver) new ResizeObserver(majDefilePlusTard).observe(document.querySelector('main'));

  // « عرض المزيد (٥٠) » des 3 onglets
  el.pied.querySelector('.lot-plus').addEventListener('click', lotSuivantProcurations);
  ec.pied.querySelector('.lot-plus').addEventListener('click', lotSuivantClients);
  eh.pied.querySelector('.lot-plus').addEventListener('click', lotSuivantHawafez);

  // Chargement : la page reste inactive (inert) le temps de lire la base
  const principal = document.querySelector('main');
  principal.inert = true;
  principal.setAttribute('aria-busy', 'true');
  /* ---------------------------------------------------------
     13. Mesure de la vitesse (mowakelin.html?perf, caché)
     ---------------------------------------------------------
     « ولّد البيانات وقيس » : 10 000 clients et 30 000 procurations FICTIFS
     écrits dans une base de test séparée (« galsa-perf »), puis la page est
     rechargée sur cette base et mesure : chargement, première recherche, ajout
     d'une procuration, ouverture d'un classeur, import de 10 000 lignes.
     Résultats dans la page et dans window.galsaPerf. */
  const MODE_PERF = /(?:^\?|&)perf(?:&|=|$)/.test(location.search);
  const NOM_BASE_PERF = 'galsa-perf';
  const CLE_PERF = 'galsa-perf-mesurer';   // sessionStorage : mesurer après le rechargement
  const CIBLES_PERF = { chargement: 1500, recherche: 200, ajout: 100 };
  const PRENOMS_PERF = ['فلان', 'علان', 'ترتان', 'زيد', 'عمرو', 'بكر', 'خالد', 'سعيد', 'كريم', 'هاني'];

  // Données fictives écrites directement dans la base de test (une transaction)
  function genererPerf(db, nbClients, nbProcurations) {
    const tx = db.transaction(MAGASINS.concat('reglages'), 'readwrite');
    MAGASINS.concat('reglages').forEach(function (m) { tx.objectStore(m).clear(); });
    for (let i = 0; i < nbClients; i++) {
      tx.objectStore('clients').put({ id: 'c' + String(i).padStart(6, '0'), nom: PRENOMS_PERF[i % 10] + ' تجربة ' + i, adresse: 'شارع ' + (i % 90), mobile: '', carte: '' });
    }
    for (let i = 0; i < nbProcurations; i++) {
      tx.objectStore('procurations').put({
        id: 'p' + String(i).padStart(6, '0'), numero: String(10000 + i), lettre: LETTRES[i % LETTRES.length], annee: String(2010 + i % 16),
        date: '2025-01-01', type: TYPES_DE_BASE[i % TYPES_DE_BASE.length], bureau: 'مكتب توثيق تجربة ' + (i % 20),
        clients: ['c' + String(i % nbClients).padStart(6, '0')], hafza: String(1 + Math.floor(i / 100)), serie: String(1 + i % 100),
        notes: '', annule: i % 50 === 0
      });
    }
    for (let h = 1; h <= Math.ceil(nbProcurations / 100); h++) tx.objectStore('hawafez').put({ id: 'h' + String(h).padStart(5, '0'), numero: String(h), capacite: null, nom: '' });
    return finTransaction(tx);
  }

  function lireSession(cle) { try { return sessionStorage.getItem(cle); } catch (e) { return null; } }
  function ecrireSession(cle, valeur) {
    try { if (valeur === null) sessionStorage.removeItem(cle); else sessionStorage.setItem(cle, valeur); } catch (e) { /* mode privé */ }
  }

  const ep = {
    bloc: document.getElementById('perf'),
    bouton: document.getElementById('btn-perf'),
    effacer: document.getElementById('btn-perf-effacer'),
    statut: document.getElementById('perf-statut'),
    tableau: document.getElementById('perf-tableau')
  };

  function statutPerf(texte) {
    ep.statut.textContent = texte;
    ep.statut.hidden = !texte;
  }

  // Une image affichée : le navigateur a fini de dessiner
  function apresAffichage() {
    return new Promise(function (ok) { requestAnimationFrame(function () { setTimeout(ok, 0); }); });
  }

  function chrono(fonction) {
    const t = performance.now();
    fonction();
    return performance.now() - t;
  }

  // Les cinq mesures, sur la base de test chargée → { cle: millisecondes }
  function mesurerPerf(chargement) {
    const temps = { chargement: chargement };
    // Index de recherche : construit juste après le premier affichage (chronométré à part)
    INDEX = null;
    temps.index = chrono(indexRecherche);
    // Première recherche (sans le délai de frappe de 300 ms) : recherche + premier lot affiché
    er.champ.value = 'كريم';   // 1 000 clients et 3 000 procurations à trouver
    temps.recherche = chrono(afficherRecherche);
    temps.resultats = resultats.length;
    er.champ.value = '';
    afficherRecherche();
    // Ajout d'une procuration (même chemin que le formulaire) + rafraîchissement
    const hafza = prochaineHafzaLibre('0', lireProcurations(), lireHawafez(), lireCapacite(), null);
    temps.ajout = chrono(function () {
      const p = { id: nouvelId('p'), numero: '999001', lettre: 'ق', annee: '2026', date: '2026-01-01', type: memoriserType('خاص'),
        bureau: memoriserBureau('مكتب توثيق تجربة 1'), clients: ['c000001'], hafza: hafza.numero,
        serie: prochainSerieLibre(hafza.numero, lireProcurations(), lireCapacite(), null), notes: '', annule: false };
      if (!procurationDoublon(p, null)) mettreElement('procurations', p);
      rafraichir(p.id);
    });
    // Ouverture d'un classeur plein (100 procurations)
    activerOnglet(document.getElementById('onglet-hawafez'), false);
    const bouton = eh.liste.querySelector('.hafza-bouton');
    temps.classeur = bouton ? chrono(function () { bouton.click(); }) : 0;
    if (bouton && bouton.getAttribute('aria-expanded') === 'true') bouton.click();
    activerOnglet(document.getElementById('onglet-tawkilat'), false);
    // Import de 10 000 lignes : analyse par paquets + écriture par paquets
    const lignes = [];
    for (let i = 0; i < 10000; i++) lignes.push(['مستورد تجربة ' + i, 'شارع ' + (i % 40), '', '', String(800000 + i), 'ب', '2024', '', 'خاص', 'مكتب توثيق تجربة 3', String(1000 + Math.floor(i / 100)), '']);
    const corr = ['nom', 'adresse', 'mobile', 'carte', 'numero', 'lettre', 'annee', 'date', 'type', 'bureau', 'hafza', 'notes'];
    const t0 = performance.now();
    const existants = { clients: lireClients(), procurations: lireProcurations(), hawafez: lireHawafez(), capacite: lireCapacite() };
    return analyserImportParPaquets(lignes, corr, existants, null).then(function (analyse) {
      temps.importAnalyse = performance.now() - t0;
      const r = appliquerImport(analyse, 'ignorer', existants);
      const aEcrire = r.nouveauxClients.map(function (c) { return ['clients', c]; })
        .concat(r.nouvellesProcurations.map(function (p) { return ['procurations', p]; }));
      return parPaquets(aEcrire, function (e) { mettreElement(e[0], e[1]); }, null);
    }).then(function () {
      assurerCoherence();
      rafraichir();
      temps.import = performance.now() - t0;
      return attendreEcritures();
    }).then(function () { return temps; });
  }

  function afficherPerf(temps) {
    const lignes = [
      ['تحميل الصفحة (١٠٬٠٠٠ موكل، ٣٠٬٠٠٠ توكيل)', temps.chargement, CIBLES_PERF.chargement],
      ['تجهيز فهرس البحث (بعد ما الصفحة تظهر)', temps.index, null],
      ['أول بحث (' + nombreLisible(temps.resultats) + ' نتيجة)', temps.recherche, CIBLES_PERF.recherche],
      ['إضافة توكيل', temps.ajout, CIBLES_PERF.ajout],
      ['فتح حافظة (١٠٠ توكيل)', temps.classeur, null],
      ['استيراد ١٠٬٠٠٠ سطر (منهم مراجعة ' + nombreLisible(Math.round(temps.importAnalyse)) + ' مللي ثانية)', temps.import, null]
    ];
    ep.tableau.innerHTML = '<thead><tr><th>القياس</th><th>الوقت</th><th>الهدف</th></tr></thead><tbody>' +
      lignes.map(function (l) {
        const ok = l[2] === null || l[1] < l[2];
        return '<tr><td>' + echapper(l[0]) + '</td><td class="' + (ok ? 'is-ok' : 'is-lent') + '"><bdi>' +
          echapper(nombreLisible(Math.round(l[1])) + ' مللي ثانية') + '</bdi></td><td>' +
          echapper(l[2] === null ? '-' : 'أقل من ' + nombreLisible(l[2])) + '</td></tr>';
      }).join('') + '</tbody>';
    ep.tableau.hidden = false;
  }

  function demarrerPerf() {
    ep.bloc.hidden = false;
    // Pas d'effacement des vraies données (agenda) depuis la page de mesure
    const reset = document.getElementById('btn-reset');
    if (reset) reset.hidden = true;
    // Chargement : du début de la navigation à la première image affichée
    return apresAffichage().then(function () {
      const chargement = performance.now();
      if (lireSession(CLE_PERF) !== 'oui') {
        statutPerf(lireProcurations().length ? 'القاعدة التجريبية فيها ' + nombreLisible(lireProcurations().length) + ' توكيل.' : '');
        return null;
      }
      ecrireSession(CLE_PERF, null);
      statutPerf('بنقيس…');
      return mesurerPerf(chargement).then(function (temps) {
        window.galsaPerf = temps;
        afficherPerf(temps);
        statutPerf('خلص القياس ✓ (القاعدة التجريبية بقى فيها ' + nombreLisible(lireProcurations().length) + ' توكيل)');
        console.log('galsaPerf', JSON.stringify(temps));
        return temps;
      });
    });
  }

  if (MODE_PERF) {
    ep.bouton.addEventListener('click', function () {
      ep.bouton.disabled = true;
      statutPerf('بنولّد ١٠٬٠٠٠ موكل و٣٠٬٠٠٠ توكيل…');
      attendreEcritures().then(function () {
        return genererPerf(D.base, 10000, 30000);
      }).then(function () {
        ecrireSession(CLE_PERF, 'oui');
        location.reload();
      }).catch(function () {
        ep.bouton.disabled = false;
        statutPerf('ما قدرناش نعمل القاعدة التجريبية على الجهاز ده.');
      });
    });
    ep.effacer.addEventListener('click', function () {
      if (D.base) D.base.close();
      D.base = null;
      supprimerBase(NOM_BASE_PERF).then(function () { location.reload(); });
    });
  }

  // ?perf : base de test séparée (jamais la vraie), sans reprise des anciennes clés
  const stockageVide = { getItem: function () { return null; }, removeItem: function () {} };
  window.galsaPret = chargerBase(MODE_PERF ? NOM_BASE_PERF : NOM_BASE, MODE_PERF ? stockageVide : undefined).then(function () {
    assurerCoherence();
    eh.champ.value = enChiffresArabes(lireCapacite());
    principal.inert = false;
    principal.removeAttribute('aria-busy');
    if (D.erreurEcriture) afficherAlerteStockage();
    rafraichir();
    majDefile();
    // Index de recherche préparé juste après le premier affichage
    setTimeout(indexRecherche, 50);
    if (MODE_PERF) return demarrerPerf();
  });

  // mowakelin.html?tests : lance les tests (résultat dans la console)
  if (/(?:^\?|&)tests(?:&|=|$)/.test(location.search)) window.galsaPret.then(tester);
})();
