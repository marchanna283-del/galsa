/* =========================================================
   Galsa — Base commune (js/base.js)

   Chargé AVANT le script de la page sur les pages qui lisent le
   registre : mowakelin.html, hesabat.html, taqarir.html, edadat.html
   (et demo.html pour les champs personnalisés des جلسات).

   1. IndexedDB : UNE seule fonction d'ouverture de la base « galsa »
      (version et magasins au même endroit pour toutes les pages).
   2. Outils texte : chiffres arabes / occidentaux, normalisation,
      échappement HTML, dates lisibles.
   3. Montants en ج.م (saisie en chiffres arabes ou occidentaux).
   4. الحسابات : calcul de المتبقي (fonction pure, testée).
   5. Champs personnalisés (إعدادات) : définitions dans localStorage
      « galsa_champs », valeurs dans chaque élément (objet « extra »,
      clé = id du champ). Un champ masqué garde TOUTES ses valeurs.
   6. Réglages simples : nom du cabinet (« galsa_cabinet »).
   7. SheetJS (export Excel), chargé à la demande depuis cdnjs.

   Aucune donnée ne quitte l'appareil.
   ========================================================= */

(function () {
  'use strict';

  /* ---------------------------------------------------------
     1. IndexedDB
     --------------------------------------------------------- */

  const NOM_BASE = 'galsa';
  // v1 : registre ; v2 : pièces jointes ; v3 : الحسابات (magasin « comptes »)
  const VERSION_BASE = 3;
  const MAGASINS_ID = ['clients', 'procurations', 'hawafez', 'pieces', 'fichiers', 'comptes'];

  function ouvrirBase(nom) {
    return new Promise(function (ok, ko) {
      if (!window.indexedDB) { ko(new Error('indexedDB')); return; }
      const req = indexedDB.open(nom || NOM_BASE, VERSION_BASE);
      req.onupgradeneeded = function () {
        const db = req.result;
        MAGASINS_ID.forEach(function (m) { if (!db.objectStoreNames.contains(m)) db.createObjectStore(m, { keyPath: 'id' }); });
        if (!db.objectStoreNames.contains('reglages')) db.createObjectStore('reglages', { keyPath: 'cle' });
      };
      req.onsuccess = function () {
        const db = req.result;
        // Effacement ou mise à jour demandés par une autre page : on libère la base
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

  // Réglages « { cle, valeur } » → objet { cle: valeur }
  function lireReglages(db) {
    return lireMagasin(db, 'reglages').then(function (liste) {
      const r = {};
      liste.forEach(function (x) { r[x.cle] = x.valeur; });
      return r;
    });
  }

  // Écrit / retire des éléments en une transaction
  function ecrire(db, magasin, elements, ids) {
    const tx = db.transaction(magasin, 'readwrite');
    const store = tx.objectStore(magasin);
    (elements || []).forEach(function (e) { store.put(e); });
    (ids || []).forEach(function (id) { store.delete(id); });
    return finTransaction(tx);
  }

  function supprimerBase(nom) {
    return new Promise(function (ok) {
      if (!window.indexedDB) { ok(); return; }
      const req = indexedDB.deleteDatabase(nom);
      req.onsuccess = req.onerror = req.onblocked = function () { ok(); };
    });
  }

  // Ids croissants dans le temps
  let compteurId = 0;
  function nouvelId(prefixe) {
    compteurId = (compteurId + 1) % 1679616;
    return prefixe + Date.now().toString(36) + compteurId.toString(36).padStart(4, '0') + Math.random().toString(36).slice(2, 5);
  }

  /* ---------------------------------------------------------
     2. Outils texte
     --------------------------------------------------------- */

  function chiffresOccidentaux(texte) {
    return String(texte == null ? '' : texte)
      .replace(/[٠-٩]/g, function (c) { return String(c.charCodeAt(0) - 0x0660); })
      .replace(/[۰-۹]/g, function (c) { return String(c.charCodeAt(0) - 0x06F0); });
  }

  function enChiffresArabes(valeur) {
    return String(valeur == null ? '' : valeur).replace(/\d/g, function (d) { return '٠١٢٣٤٥٦٧٨٩'[d]; });
  }

  // 10000 → « ١٠٬٠٠٠ »
  function nombreLisible(n) {
    return enChiffresArabes(String(n).replace(/\B(?=(\d{3})+(?!\d))/g, '٬'));
  }

  // Même normalisation que la recherche du registre
  function normaliser(texte) {
    return chiffresOccidentaux(texte)
      .replace(/[ً-ٰٟ]/g, '')
      .replace(/ـ/g, '')
      .replace(/[أإآٱ]/g, 'ا')
      .replace(/ة/g, 'ه')
      .replace(/ى/g, 'ي')
      .replace(/\s+/g, ' ')
      .trim()
      .toLowerCase();
  }

  // Doublon de liste : même texte sans أ/إ/ا, ة/ه, ى/ي ni espaces
  function cleComparaison(texte) {
    return normaliser(texte).replace(/\s+/g, '');
  }

  function textePropre(texte) {
    return String(texte == null ? '' : texte).trim().replace(/\s+/g, ' ');
  }

  function echapper(texte) {
    return String(texte == null ? '' : texte).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }

  // « 2026-03-15 » → « ١٥/٣/٢٠٢٦ »
  function dateLisible(iso) {
    const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(iso || ''));
    if (!m) return enChiffresArabes(iso || '');
    return enChiffresArabes(+m[3] + '/' + +m[2] + '/' + m[1]);
  }

  // Date du jour « aaaa-mm-jj » (heure locale)
  function aujourdhui(d) {
    d = d || new Date();
    return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
  }

  // Saisie de date : « ١٥/٣/٢٠٢٦ », « 15-3-2026 », « 2026-03-15 » → ISO, '' si vide, false si invalide
  function lireDateSaisie(valeur) {
    const t = chiffresOccidentaux(valeur).trim();
    if (!t) return '';
    const iso = function (a, m, j) {
      const d = new Date(a, m - 1, j);
      return d.getFullYear() === a && d.getMonth() === m - 1 && d.getDate() === j
        ? a + '-' + String(m).padStart(2, '0') + '-' + String(j).padStart(2, '0') : false;
    };
    let m = /^(\d{4})[\/.\-](\d{1,2})[\/.\-](\d{1,2})$/.exec(t);
    if (m) return iso(+m[1], +m[2], +m[3]);
    m = /^(\d{1,2})[\/.\-](\d{1,2})[\/.\-](\d{4})$/.exec(t);
    if (m) return iso(+m[3], +m[2], +m[1]);
    return false;
  }

  /* ---------------------------------------------------------
     3. Montants (ج.م)
     --------------------------------------------------------- */

  // « ١٬٥٠٠ »، « 1,500 ج.م »، « ٢٥٠٫٥ » → nombre (2 décimales max) ; NaN si invalide ou négatif
  function lireMontant(texte) {
    let t = chiffresOccidentaux(texte)
      .replace(/ج\s*\.?\s*م\.?|جنيه(ات)?|جنية|EGP|LE/gi, '')
      .replace(/[\s ]/g, '')
      .replace(/[٬,،']/g, '')          // séparateurs de milliers
      .replace(/٫/g, '.');              // virgule décimale arabe
    if (!/^\d+(\.\d+)?$/.test(t)) return NaN;
    return Math.round(parseFloat(t) * 100) / 100;
  }

  // 1500 → « ١٬٥٠٠ ج.م » ; 250.5 → « ٢٥٠٫٥٠ ج.م »
  function formatMontant(n, sansDevise) {
    const v = Math.round((+n || 0) * 100) / 100;
    const signe = v < 0 ? '-' : '';
    const abs = Math.abs(v);
    const entier = Math.floor(abs);
    const cents = Math.round((abs - entier) * 100);
    const texte = signe + nombreLisible(entier) + (cents ? '٫' + enChiffresArabes(String(cents).padStart(2, '0')) : '');
    return sansDevise ? texte : texte + ' ج.م';
  }

  /* ---------------------------------------------------------
     4. الحسابات : المتبقي
     ---------------------------------------------------------
     Écritures (magasin « comptes ») :
       { id, client, affaire ('' ou id d'audience), nature, montant, date,
         mode (دفعة), categorie (مصروف), notes, recu (n° de reçu) }
     nature : 'atab' (أتعاب متفق عليها), 'dofaa' (دفعة), 'masrouf' (مصروف)
     المتبقي = الأتعاب المتفق عليها + المصروفات − الدفعات
     (les مصروفات avancées par le cabinet sont dues par le موكل).
     --------------------------------------------------------- */

  const NATURES = { atab: 'أتعاب متفق عليها', dofaa: 'دفعة', masrouf: 'مصروف' };

  function soldeDe(ecritures) {
    const s = { atab: 0, dofaa: 0, masrouf: 0, reste: 0, nb: 0 };
    ecritures.forEach(function (e) {
      if (!NATURES[e.nature]) return;
      s[e.nature] = Math.round((s[e.nature] + (+e.montant || 0)) * 100) / 100;
      s.nb++;
    });
    s.reste = Math.round((s.atab + s.masrouf - s.dofaa) * 100) / 100;
    return s;
  }

  // Écritures regroupées par client : Map id → [écritures]
  function parClient(ecritures) {
    const m = new Map();
    ecritures.forEach(function (e) {
      if (!m.has(e.client)) m.set(e.client, []);
      m.get(e.client).push(e);
    });
    return m;
  }

  // Écritures d'une période [debut, fin] (dates ISO incluses ; vide = sans limite)
  function dansPeriode(date, debut, fin) {
    if (!date) return !debut && !fin;
    return (!debut || date >= debut) && (!fin || date <= fin);
  }

  /* ---------------------------------------------------------
     5. Champs personnalisés
     ---------------------------------------------------------
     Définition : { id, cible: 'clients' | 'procurations' | 'audiences',
                    nom, type: 'texte' | 'nombre' | 'date' | 'liste',
                    options: [..], masque: false }
     Valeur : element.extra[id] (texte, nombre, date ISO ou option).
     On ne supprime jamais un champ : on le masque (ses valeurs restent).
     --------------------------------------------------------- */

  const CLE_CHAMPS = 'galsa_champs';
  const TYPES_CHAMPS = { texte: 'نص', nombre: 'رقم', date: 'تاريخ', liste: 'قائمة اختيارات' };
  const CIBLES_CHAMPS = { clients: 'الموكلين', procurations: 'التوكيلات', audiences: 'الجلسات' };

  function lireChamps() {
    try {
      const l = JSON.parse(localStorage.getItem(CLE_CHAMPS) || '[]');
      return Array.isArray(l) ? l.filter(function (c) { return c && c.id && CIBLES_CHAMPS[c.cible] && TYPES_CHAMPS[c.type]; }) : [];
    } catch (e) { return []; }
  }

  function ecrireChamps(liste) {
    try { localStorage.setItem(CLE_CHAMPS, JSON.stringify(liste)); return true; } catch (e) { return false; }
  }

  // Champs d'une cible (visibles seulement, sauf demande)
  function champsDe(cible, avecMasques, liste) {
    return (liste || lireChamps()).filter(function (c) { return c.cible === cible && (avecMasques || !c.masque); });
  }

  // Valeur saisie → valeur stockée (fonction pure, testée)
  // → { valeur, erreur } ; valeur '' = vide
  function lireSaisieChamp(champ, brut) {
    const t = textePropre(brut);
    if (!t) return { valeur: '', erreur: '' };
    if (champ.type === 'nombre') {
      const n = lireMontant(t);
      return isNaN(n) ? { valeur: '', erreur: '«' + champ.nom + '» لازم رقم.' } : { valeur: n, erreur: '' };
    }
    if (champ.type === 'date') {
      const d = lireDateSaisie(t);
      return d === false ? { valeur: '', erreur: '«' + champ.nom + '» لازم تاريخ (يوم/شهر/سنة).' } : { valeur: d, erreur: '' };
    }
    if (champ.type === 'liste') {
      const k = cleComparaison(t);
      const option = (champ.options || []).find(function (o) { return cleComparaison(o) === k; });
      return option ? { valeur: option, erreur: '' } : { valeur: t, erreur: '' };   // valeur ancienne / importée gardée
    }
    return { valeur: t, erreur: '' };
  }

  // Valeur stockée → texte affiché
  function texteValeurChamp(champ, v) {
    if (v === '' || v == null) return '';
    if (champ.type === 'nombre') return formatMontant(v, true);
    if (champ.type === 'date') return dateLisible(v);
    return String(v);
  }

  // Lignes « nom : valeur » d'un élément (champs visibles, non vides)
  function lignesChamps(element, cible, liste) {
    const extra = (element && element.extra) || {};
    return champsDe(cible, false, liste).map(function (c) {
      return [c.nom, texteValeurChamp(c, extra[c.id])];
    }).filter(function (l) { return l[1]; });
  }

  // Texte cherchable (valeurs de TOUS les champs, masqués compris : la donnée existe)
  function texteRechercheChamps(element) {
    const extra = (element && element.extra) || {};
    return Object.keys(extra).map(function (k) {
      const v = extra[k];
      return typeof v === 'number' ? String(v) : (/^\d{4}-\d{2}-\d{2}$/.test(String(v)) ? dateLisible(v) + ' ' + v : String(v));
    }).join(' ');
  }

  // Champs de formulaire (HTML) pour une cible ; prefixe = préfixe des id
  function htmlChampsFormulaire(cible, element, prefixe, liste) {
    const extra = (element && element.extra) || {};
    return champsDe(cible, false, liste).map(function (c) {
      const id = prefixe + c.id;
      const v = extra[c.id];
      let controle;
      if (c.type === 'liste') {
        const options = (c.options || []).slice();
        if (v && options.indexOf(v) === -1) options.push(v);
        controle = '<select class="form-control" id="' + id + '" data-champ="' + echapper(c.id) + '"><option value="">-</option>' +
          options.map(function (o) { return '<option' + (o === v ? ' selected' : '') + '>' + echapper(o) + '</option>'; }).join('') + '</select>';
      } else {
        const valeur = v === '' || v == null ? '' : (c.type === 'date' ? v : (c.type === 'nombre' ? enChiffresArabes(v) : v));
        controle = '<input class="form-control" id="' + id + '" data-champ="' + echapper(c.id) + '"' +
          (c.type === 'date' ? ' type="date"' : ' type="text"' + (c.type === 'nombre' ? ' inputmode="decimal"' : '')) +
          ' value="' + echapper(valeur) + '" autocomplete="off">';
      }
      return '<div class="form-group champ-perso"><label class="form-label" for="' + id + '">' + echapper(c.nom) + '</label>' + controle + '</div>';
    }).join('');
  }

  // Lit les champs d'un conteneur → { extra (complété), erreur, focus }
  // Les valeurs des champs masqués (absents du formulaire) sont GARDÉES.
  function lireChampsFormulaire(conteneur, cible, extraAvant, liste) {
    const extra = Object.assign({}, extraAvant || {});
    const tous = liste || lireChamps();
    let erreur = '';
    let focus = null;
    conteneur.querySelectorAll('[data-champ]').forEach(function (n) {
      const c = tous.find(function (x) { return x.id === n.dataset.champ; });
      if (!c) return;
      const r = lireSaisieChamp(c, n.value);
      if (r.erreur && !erreur) { erreur = r.erreur; focus = n; }
      if (r.valeur === '') delete extra[c.id];
      else extra[c.id] = r.valeur;
    });
    return { extra: extra, erreur: erreur, focus: focus };
  }

  // Filtres « liste » : { idChamp: valeur } → l'élément correspond ?
  function correspondFiltresChamps(element, filtres) {
    const extra = (element && element.extra) || {};
    return Object.keys(filtres).every(function (id) {
      return !filtres[id] || cleComparaison(extra[id]) === cleComparaison(filtres[id]);
    });
  }

  // Valeur exportable (Excel / JSON) d'un champ
  function valeurExport(champ, v) {
    if (v === '' || v == null) return '';
    return champ.type === 'date' ? dateLisible(v).replace(/[٠-٩]/g, function (c) { return String(c.charCodeAt(0) - 0x0660); }) : v;
  }

  /* ---------------------------------------------------------
     6. Réglages simples (localStorage)
     --------------------------------------------------------- */

  const CLE_CABINET = 'galsa_cabinet';
  function lireCabinet() {
    try { return textePropre(localStorage.getItem(CLE_CABINET) || ''); } catch (e) { return ''; }
  }
  function ecrireCabinet(nom) {
    try { localStorage.setItem(CLE_CABINET, textePropre(nom)); return true; } catch (e) { return false; }
  }

  function lireAudiences() {
    try {
      const l = JSON.parse(localStorage.getItem('galsa_audiences') || '[]');
      return Array.isArray(l) ? l : [];
    } catch (e) { return []; }
  }

  /* ---------------------------------------------------------
     7. SheetJS (export Excel des rapports)
     --------------------------------------------------------- */

  const URL_SHEETJS = 'https://cdnjs.cloudflare.com/ajax/libs/xlsx/0.18.5/xlsx.full.min.js';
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

  window.Galsa = {
    NOM_BASE: NOM_BASE, VERSION_BASE: VERSION_BASE,
    ouvrirBase: ouvrirBase, finTransaction: finTransaction, lireMagasin: lireMagasin, lireReglages: lireReglages,
    ecrire: ecrire, supprimerBase: supprimerBase, nouvelId: nouvelId,
    chiffresOccidentaux: chiffresOccidentaux, enChiffresArabes: enChiffresArabes, nombreLisible: nombreLisible,
    normaliser: normaliser, cleComparaison: cleComparaison, textePropre: textePropre, echapper: echapper,
    dateLisible: dateLisible, aujourdhui: aujourdhui, lireDateSaisie: lireDateSaisie,
    lireMontant: lireMontant, formatMontant: formatMontant,
    NATURES: NATURES, soldeDe: soldeDe, parClient: parClient, dansPeriode: dansPeriode,
    CLE_CHAMPS: CLE_CHAMPS, TYPES_CHAMPS: TYPES_CHAMPS, CIBLES_CHAMPS: CIBLES_CHAMPS,
    lireChamps: lireChamps, ecrireChamps: ecrireChamps, champsDe: champsDe, lireSaisieChamp: lireSaisieChamp,
    texteValeurChamp: texteValeurChamp, lignesChamps: lignesChamps, texteRechercheChamps: texteRechercheChamps,
    htmlChampsFormulaire: htmlChampsFormulaire, lireChampsFormulaire: lireChampsFormulaire,
    correspondFiltresChamps: correspondFiltresChamps, valeurExport: valeurExport,
    lireCabinet: lireCabinet, ecrireCabinet: ecrireCabinet, lireAudiences: lireAudiences,
    chargerSheetJS: chargerSheetJS
  };
})();
