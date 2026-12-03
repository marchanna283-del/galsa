/* =========================================================
   Galsa — Registre des procurations (mowakelin.html)

   1. Données : clients et procurations dans localStorage (clés « galsa- »).
   2. Outils : chiffres arabes / occidentaux, libellés lisibles.
   3. Onglets « التوكيلات » / « الموكلين » / « الحوافظ ».
   4. Formulaire « إضافة توكيل » (ajout et modification), création
      rapide d'un client, types de procuration personnalisés mémorisés.
   5. Liste des procurations : filtre الكل / ساري / ملغي, boutons
      تعديل, « علّم كملغي » / « رجّعه ساري », suppression confirmée
      dans la page (jamais de confirm()).

   Aucune donnée ne quitte le téléphone. Le dépôt est public :
   uniquement des données FICTIVES dans ce fichier.
   ========================================================= */

(function () {
  'use strict';

  /* ---------------------------------------------------------
     1. Stockage localStorage (protégé : navigation privée, etc.)
     ---------------------------------------------------------
     Si une clé est ajoutée ici, l'ajouter aussi à CLES_REGISTRE
     dans js/demo.js (bouton « امسح بيانات الديمو »).
     --------------------------------------------------------- */

  const CLES = {
    clients: 'galsa-clients',              // [{ id, nom, adresse, mobile, carte }]
    procurations: 'galsa-procurations',    // [{ id, numero, lettre, annee, date, type, bureau, clients: [id], hafza, notes, annule }]
    types: 'galsa-types-procuration'       // types personnalisés ajoutés par l'avocat
  };

  function lire(cle, parDefaut) {
    try {
      const valeur = JSON.parse(localStorage.getItem(cle));
      return valeur === null ? parDefaut : valeur;
    } catch (e) {
      return parDefaut;
    }
  }

  function ecrire(cle, valeur) {
    try {
      localStorage.setItem(cle, JSON.stringify(valeur));
      return true;
    } catch (e) {
      return false;
    }
  }

  function lireListe(cle) {
    const liste = lire(cle, []);
    return Array.isArray(liste) ? liste : [];
  }

  const lireClients = function () { return lireListe(CLES.clients); };
  const lireProcurations = function () { return lireListe(CLES.procurations); };
  const sauverClients = function (l) { return ecrire(CLES.clients, l); };
  const sauverProcurations = function (l) { return ecrire(CLES.procurations, l); };

  function nouvelId(prefixe) {
    return prefixe + Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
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

  // Chiffres occidentaux → chiffres arabes (affichage)
  function enChiffresArabes(valeur) {
    return String(valeur).replace(/\d/g, function (d) { return '٠١٢٣٤٥٦٧٨٩'[d]; });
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

  // Noms des clients d'une procuration, dans l'ordre choisi
  function nomsClients(p, clients) {
    return (p.clients || [])
      .map(function (id) { const c = clients.find(function (x) { return x.id === id; }); return c ? c.nom : null; })
      .filter(Boolean);
  }

  // Ligne « عام قضايا · مكتب توثيق ... · الحافظة رقم ٧ · بتاريخ ... »
  // (point médian plutôt que tiret cadratin, règle de la charte)
  function ligneMeta(p) {
    return [p.type, libelleBureau(p.bureau), libelleHafza(p.hafza), p.date ? 'بتاريخ ' + dateLisible(p.date) : '']
      .filter(Boolean).join(' · ');
  }

  // Création d'un élément avec classe et texte (jamais d'innerHTML avec des données saisies)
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
  const AUTRE_TYPE = '__autre';
  const LETTRES = 'أ ب ت ث ج ح خ د ذ ر ز س ش ص ض ط ظ ع غ ف ق ك ل م ن ه و ي'.split(' ');

  const el = {
    btnAjout: document.getElementById('btn-ajout-tawkil'),
    carte: document.getElementById('carte-tawkil'),
    titreForm: document.getElementById('titre-form-tawkil'),
    form: document.getElementById('form-tawkil'),
    lettres: document.getElementById('lettres'),
    type: document.getElementById('t-type'),
    typeAutre: document.getElementById('t-type-autre'),
    choixClients: document.getElementById('choix-clients'),
    choixClientsVide: document.getElementById('choix-clients-vide'),
    btnNouveauClient: document.getElementById('btn-nouveau-client'),
    nouveauClient: document.getElementById('nouveau-client'),
    ncNom: document.getElementById('nc-nom'),
    ncAdresse: document.getElementById('nc-adresse'),
    ncErreur: document.getElementById('nc-erreur'),
    ncAjouter: document.getElementById('nc-ajouter'),
    erreur: document.getElementById('erreur-tawkil'),
    btnSauver: document.getElementById('btn-sauver-tawkil'),
    btnAnnuler: document.getElementById('btn-annuler-tawkil'),
    liste: document.getElementById('liste-tawkilat'),
    vide: document.getElementById('vide-tawkilat'),
    filtres: Array.prototype.slice.call(document.querySelectorAll('[data-filtre]'))
  };

  let idEdition = null;    // id de la procuration en cours de modification (null = ajout)

  LETTRES.forEach(function (l) {
    const o = document.createElement('option');
    o.value = l;
    el.lettres.appendChild(o);
  });

  function tousLesTypes() {
    const perso = lireListe(CLES.types);
    return TYPES_DE_BASE.concat(perso.filter(function (t) { return TYPES_DE_BASE.indexOf(t) === -1; }));
  }

  function remplirTypes(valeur) {
    el.type.textContent = '';
    tousLesTypes().forEach(function (t) { el.type.appendChild(new Option(t, t)); });
    el.type.appendChild(new Option('نوع تاني…', AUTRE_TYPE));
    el.type.value = valeur && tousLesTypes().indexOf(valeur) !== -1 ? valeur : TYPES_DE_BASE[0];
    el.typeAutre.hidden = el.type.value !== AUTRE_TYPE;
  }

  el.type.addEventListener('change', function () {
    el.typeAutre.hidden = el.type.value !== AUTRE_TYPE;
    if (!el.typeAutre.hidden) el.typeAutre.focus();
  });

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
      const texte = creer('span', null, c.nom);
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
    if (ouvrir) el.ncNom.focus();
  }

  el.btnNouveauClient.addEventListener('click', function () { basculerNouveauClient(el.nouveauClient.hidden); });

  el.ncAjouter.addEventListener('click', function () {
    const nom = el.ncNom.value.trim().replace(/\s+/g, ' ');
    const adresse = el.ncAdresse.value.trim();
    [el.ncNom, el.ncAdresse].forEach(function (c) { c.removeAttribute('aria-invalid'); });
    if (!nom || !adresse) {
      const champ = !nom ? el.ncNom : el.ncAdresse;
      champ.setAttribute('aria-invalid', 'true');
      el.ncErreur.textContent = !nom ? 'اكتب اسم الموكل.' : 'اكتب عنوان الموكل.';
      el.ncErreur.hidden = false;
      champ.focus();
      return;
    }
    const client = { id: nouvelId('c'), nom: nom, adresse: adresse, mobile: '', carte: '' };
    const clients = lireClients();
    clients.push(client);
    sauverClients(clients);
    remplirChoixClients(clientsCoches().concat(client.id));
    el.ncNom.value = '';
    el.ncAdresse.value = '';
    basculerNouveauClient(false);
    el.btnNouveauClient.focus();
    rafraichir();
  });

  function ouvrirFormulaire(p) {
    idEdition = p ? p.id : null;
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
      f.bureau.value = p.bureau || '';
      f.hafza.value = enChiffresArabes(p.hafza);
      f.notes.value = p.notes || '';
    } else {
      f.annee.value = enChiffresArabes(new Date().getFullYear());
    }
    remplirTypes(p ? p.type : null);
    remplirChoixClients(p ? p.clients || [] : []);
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
      type: el.type.value === AUTRE_TYPE ? el.typeAutre.value.trim().replace(/\s+/g, ' ') : el.type.value,
      bureau: f.bureau.value.trim().replace(/\s+/g, ' '),
      clients: clientsCoches(),
      hafza: nombreSaisi(f.hafza.value),
      notes: f.notes.value.trim()
    };
    if (!p.numero) return { erreur: 'اكتب رقم التوكيل (أرقام بس).', champ: f.numero };
    if (!lettreValide(p.lettre)) return { erreur: 'اختار حرف التوكيل (حرف عربي واحد).', champ: f.lettre };
    const annee = parseInt(p.annee, 10);
    if (!/^\d{4}$/.test(p.annee) || annee < 1950 || annee > anneeCourante + 1) return { erreur: 'اكتب سنة التوكيل بأربع أرقام (مثال: ٢٠٢٦).', champ: f.annee };
    if (!p.date) return { erreur: 'اختار تاريخ التوكيل.', champ: f.date };
    if (!p.type) return { erreur: 'اكتب نوع التوكيل.', champ: el.typeAutre };
    if (!p.bureau) return { erreur: 'اكتب مكتب التوثيق.', champ: f.bureau };
    if (!p.clients.length) return { erreur: 'اختار موكل واحد على الأقل، أو ضيف موكل جديد.', champ: el.choixClients.querySelector('input') || el.btnNouveauClient };
    if (!p.hafza || p.hafza === '0') return { erreur: 'اكتب رقم الحافظة (أرقام بس).', champ: f.hafza };

    // Même numéro + lettre + année + bureau = déjà enregistrée
    const doublon = lireProcurations().some(function (x) {
      return x.id !== idEdition && x.numero === p.numero && x.lettre === p.lettre && x.annee === p.annee && x.bureau === p.bureau;
    });
    if (doublon) return { erreur: 'التوكيل ده متسجّل قبل كده.', champ: f.numero };
    return { procuration: p };
  }

  // Mémorise un type personnalisé pour les prochaines fois
  function memoriserType(type) {
    if (tousLesTypes().indexOf(type) !== -1) return;
    const perso = lireListe(CLES.types);
    perso.push(type);
    ecrire(CLES.types, perso);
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
    memoriserType(r.procuration.type);

    const liste = lireProcurations();
    let id;
    if (idEdition) {
      id = idEdition;
      const i = liste.findIndex(function (x) { return x.id === idEdition; });
      if (i !== -1) liste[i] = Object.assign({}, liste[i], r.procuration);
    } else {
      id = nouvelId('p');
      liste.push(Object.assign({ id: id, annule: false }, r.procuration));
    }
    if (!sauverProcurations(liste)) {
      el.erreur.textContent = 'ما قدرناش نحفظ على الجهاز ده (ممكن التصفح الخاص).';
      el.erreur.hidden = false;
      return;
    }
    fermerFormulaire();
    // Le filtre doit laisser voir la procuration enregistrée
    const enregistree = liste.find(function (x) { return x.id === id; });
    if (filtre === 'malghi' && !enregistree.annule) filtre = 'tous';
    rafraichir(id);
  });

  /* ---------------------------------------------------------
     5. Liste des procurations
     --------------------------------------------------------- */

  let filtre = 'tous';   // 'tous' | 'sari' (en vigueur) | 'malghi' (annulées)

  // Plus récentes d'abord : année, puis numéro
  function trierProcurations(liste) {
    return liste.slice().sort(function (a, b) {
      return (b.annee - a.annee) || (b.numero - a.numero) || String(a.lettre).localeCompare(String(b.lettre), 'ar');
    });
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
    const liste = lireProcurations().map(function (x) { return x.id === id ? changement(x) : x; });
    sauverProcurations(liste);
  }

  // Carte d'une procuration. options.actions = false : carte en lecture seule (fiche client, classeur)
  function carteProcuration(p, clients, options) {
    options = options || {};
    const li = creer('li', 'tawkil' + (p.annule ? ' is-annule' : '') + (options.nouveau ? ' is-new' : ''));
    li.id = options.prefixeId ? options.prefixeId + p.id : '';

    const entete = creer('div', 'tawkil-entete');
    entete.appendChild(creer('h3', 'tawkil-titre', titreProcuration(p)));
    entete.appendChild(p.annule ? creer('span', 'badge badge-annule', 'ملغي') : creer('span', 'badge', 'ساري'));
    li.appendChild(entete);

    li.appendChild(creer('p', 'tawkil-meta', ligneMeta(p)));

    const noms = nomsClients(p, clients);
    const ligneClients = creer('p', 'tawkil-clients');
    ligneClients.innerHTML = ICONE_PERSONNES;
    ligneClients.appendChild(creer('span', null, noms.length ? noms.join('، ') : 'من غير موكل'));
    li.appendChild(ligneClients);

    if (p.notes) li.appendChild(creer('p', 'tawkil-notes', p.notes));
    if (options.actions === false) return li;

    // Actions : تعديل · علّم كملغي / رجّعه ساري · حذف (avec confirmation dans la page)
    const actions = creer('div', 'tawkil-actions');
    const modifier = creer('button', 'btn-link', 'تعديل');
    const annuler = creer('button', 'btn-link', p.annule ? 'رجّعه ساري' : 'علّم كملغي');
    const suppr = creer('button', 'btn-link btn-link-danger', 'حذف');
    [modifier, annuler, suppr].forEach(function (b) { b.type = 'button'; actions.appendChild(b); });
    li.appendChild(actions);

    const confirmation = creer('div', 'confirm');
    confirmation.hidden = true;
    confirmation.id = 'confirm-' + p.id;
    suppr.setAttribute('aria-expanded', 'false');
    suppr.setAttribute('aria-controls', confirmation.id);
    const question = creer('p');
    question.appendChild(creer('strong', null, 'متأكد؟ '));
    question.appendChild(document.createTextNode('هيتمسح ' + titreProcuration(p) + ' نهائيًا. لو اتلغى، الأحسن تعلّمه كملغي.'));
    confirmation.appendChild(question);
    const boutons = creer('div', 'confirm-boutons');
    const oui = creer('button', 'btn btn-danger', 'أيوه، امسح');
    const non = creer('button', 'btn btn-outline', 'لأ، رجوع');
    oui.type = 'button';
    non.type = 'button';
    boutons.appendChild(oui);
    boutons.appendChild(non);
    confirmation.appendChild(boutons);
    li.appendChild(confirmation);

    modifier.addEventListener('click', function () { ouvrirFormulaire(p); });
    annuler.addEventListener('click', function () {
      modifierProcuration(p.id, basculerAnnulation);
      rafraichir();
      const bouton = document.querySelector('#tawkil-' + p.id + ' .tawkil-actions .btn-link:nth-child(2)');
      if (bouton) bouton.focus();
    });
    function basculer(ouvrir) {
      confirmation.hidden = !ouvrir;
      suppr.setAttribute('aria-expanded', String(ouvrir));
      if (ouvrir) non.focus();
    }
    suppr.addEventListener('click', function () { basculer(confirmation.hidden); });
    non.addEventListener('click', function () { basculer(false); suppr.focus(); });
    oui.addEventListener('click', function () {
      sauverProcurations(lireProcurations().filter(function (x) { return x.id !== p.id; }));
      if (idEdition === p.id) fermerFormulaire();
      rafraichir();
      el.btnAjout.focus();
    });
    return li;
  }

  function afficherProcurations(idNouveau) {
    const toutes = lireProcurations();
    const clients = lireClients();
    const visibles = trierProcurations(filtrer(toutes, filtre));

    el.filtres.forEach(function (b) {
      const f = b.getAttribute('data-filtre');
      b.setAttribute('aria-pressed', String(f === filtre));
      b.querySelector('[data-compte]').textContent = '(' + enChiffresArabes(filtrer(toutes, f).length) + ')';
    });

    el.liste.textContent = '';
    visibles.forEach(function (p) {
      el.liste.appendChild(carteProcuration(p, clients, { prefixeId: 'tawkil-', nouveau: p.id === idNouveau }));
    });
    el.vide.hidden = visibles.length > 0;
    el.vide.textContent = toutes.length
      ? (filtre === 'malghi' ? 'مفيش توكيلات ملغية.' : 'مفيش توكيلات سارية.')
      : 'لسه مفيش توكيلات. اضغط «إضافة توكيل».';

    if (idNouveau) {
      const carte = document.getElementById('tawkil-' + idNouveau);
      if (carte) carte.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
  }

  el.filtres.forEach(function (b) {
    b.addEventListener('click', function () {
      filtre = b.getAttribute('data-filtre');
      afficherProcurations();
    });
  });

  /* ---------------------------------------------------------
     Rafraîchissement général (compteurs des onglets + listes)
     --------------------------------------------------------- */

  function compter(id, n) {
    document.getElementById(id).textContent = n ? ' (' + enChiffresArabes(n) + ')' : '';
  }

  function rafraichir(idNouveau) {
    compter('compte-tawkilat', lireProcurations().length);
    compter('compte-mowakelin', lireClients().length);
    afficherProcurations(idNouveau);
  }

  rafraichir();
})();
