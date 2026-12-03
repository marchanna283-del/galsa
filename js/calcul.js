/* =========================================================
   Galsa — Script du calculateur de délais (calcul.html)

   Les délais NE SONT PAS définis ici : ils viennent de js/regles.js
   (REGLES, JOURS_FERIES_FIXES, JOURS_FERIES_VARIABLES), chargé avant ce fichier.

   - Si la règle choisie a delaiJours: null → « قيد المراجعة القانونية ».
   - Sinon (règles de calcul, à valider par l'avocat) :
     a) le jour du jugement / de la notification n'est pas compté
        (م. 15 مرافعات، م. 560 إجراءات جنائية) ;
     b) dernier jour un vendredi ou un jour férié → report au premier jour
        ouvrable suivant ; un férié au milieu du délai ne l'allonge pas ;
     c) samedi : report au dimanche, sauf en pénal (pas de report, mais
        alerte « يُفضّل تقديم الطعن قبل السبت احتياطًا ») ;
     d) délai de distance facultatif si le délai part d'une notification :
        1 jour par 50 km (max 4), ou 60 jours si résident à l'étranger ;
        jamais si le délai part du jugement (م. 16 و17 مرافعات).
   - Jours restants en rouge s'il en reste moins de 7.
   - Tests : console → galsaTesterCalcul(), ou calcul.html?tests
   ========================================================= */

(function () {
  'use strict';

  // Seuil d'alerte : en dessous, le nombre de jours restants passe en rouge
  const SEUIL_URGENCE_JOURS = 7;

  /* ---------------------------------------------------------
     1. Outils de dates (toujours en date locale, sans heure)
     --------------------------------------------------------- */

  // "aaaa-mm-jj" → Date locale à minuit
  function versDate(iso) {
    const p = iso.split('-');
    return new Date(+p[0], +p[1] - 1, +p[2]);
  }

  // Date → "aaaa-mm-jj"
  function versISO(d) {
    return d.getFullYear() + '-' +
      String(d.getMonth() + 1).padStart(2, '0') + '-' +
      String(d.getDate()).padStart(2, '0');
  }

  function ajouterJours(d, n) {
    const r = new Date(d.getFullYear(), d.getMonth(), d.getDate());
    r.setDate(r.getDate() + n);
    return r;
  }

  function aujourdhui() {
    const d = new Date();
    return new Date(d.getFullYear(), d.getMonth(), d.getDate());
  }

  // Écart en jours entiers (b - a), insensible aux changements d'heure
  function ecartJours(a, b) {
    return Math.round((b - a) / 86400000);
  }

  function enChiffresArabes(valeur) {
    return String(valeur).replace(/\d/g, function (c) { return '٠١٢٣٤٥٦٧٨٩'[c]; });
  }

  // « ٣ أيام », « ١٥ يوم », « يومين » : accord du nom avec le nombre (arabe égyptien)
  function nbJours(n) {
    if (n === 1) return 'يوم واحد';
    if (n === 2) return 'يومين';
    if (n >= 3 && n <= 10) return enChiffresArabes(n) + ' أيام';
    return enChiffresArabes(n) + ' يوم';
  }

  function formaterDate(d) {
    return d.toLocaleDateString('ar-EG', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
  }

  /* ---------------------------------------------------------
     2. Calcul du délai
     --------------------------------------------------------- */

  const VENDREDI = 5, SAMEDI = 6;   // getDay() : 0 = dimanche … 6 = samedi

  // Matières où le samedi n'entraîne PAS de report (règle c)
  const MATIERES_SANS_REPORT_SAMEDI = ['جنائي'];

  // Délai de distance (règle d, م. 16 و17 مرافعات)
  const KM_PAR_JOUR = 50;
  const MAX_JOURS_DISTANCE = 4;
  const JOURS_RESIDENT_ETRANGER = 60;

  // Jour férié à cette date ? → { nom, approximatif } ou null
  function jourFerie(d) {
    const iso = versISO(d);
    const fixes = (typeof JOURS_FERIES_FIXES !== 'undefined') ? JOURS_FERIES_FIXES : [];
    const variables = (typeof JOURS_FERIES_VARIABLES !== 'undefined') ? JOURS_FERIES_VARIABLES : [];
    const fixe = fixes.find(function (f) { return f.jour === iso.slice(5); });
    if (fixe) return { nom: fixe.nom, approximatif: false };
    const variable = variables.find(function (f) { return f.date === iso; });
    if (variable) return { nom: variable.nom, approximatif: true };
    return null;
  }

  // Nombre de jours de distance à ajouter (règle d).
  // options : { notification: bool, km: nombre, etranger: bool }
  function delaiDistance(regle, options) {
    if (!options || regle.depart === 'jamais') return 0;       // délai à partir du jugement
    const notification = regle.depart === 'toujours' || options.notification;
    if (!notification) return 0;
    if (options.etranger) return JOURS_RESIDENT_ETRANGER;
    const km = Number(options.km) || 0;
    return Math.min(MAX_JOURS_DISTANCE, Math.floor(Math.max(0, km) / KM_PAR_JOUR));
  }

  // Date limite « brute » : point de départ + délai + distance.
  // Règle a : le jour du point de départ n'est PAS compté
  // (jugement le 1er + 10 jours → dernier jour le 11).
  function dateLimiteBrute(depart, delaiJours, joursDistance) {
    return ajouterJours(depart, delaiJours + (joursDistance || 0));
  }

  // Report de la fin de délai (règles b et c). On ne regarde QUE le dernier
  // jour : un férié au milieu du délai ne l'allonge pas.
  // Renvoie { date, reporte, raisons, alerteSamedi, approximatif }
  // (raisons = jours sautés, pour l'affichage).
  function ajusterFinDeDelai(date, matiere) {
    const reportSamedi = MATIERES_SANS_REPORT_SAMEDI.indexOf(matiere) === -1;
    let d = date;
    const raisons = [];
    let approximatif = false;
    // Garde-fou : jamais plus de 30 jours de report
    for (let i = 0; i < 30; i++) {
      const ferie = jourFerie(d);
      const vendredi = d.getDay() === VENDREDI;
      const samedi = d.getDay() === SAMEDI && reportSamedi;
      if (!ferie && !vendredi && !samedi) break;
      if (ferie && ferie.approximatif) approximatif = true;
      raisons.push({ date: d, ferie: ferie });
      d = ajouterJours(d, 1);
    }
    return {
      date: d,
      reporte: raisons.length > 0,
      raisons: raisons,
      // Pénal : le samedi n'est pas reporté, mais on conseille de déposer avant
      alerteSamedi: !reportSamedi && d.getDay() === SAMEDI,
      approximatif: approximatif
    };
  }

  // Calcul complet, sans interface (utilisé par la page et par les tests).
  // p : { jeu, matiere, recours, date (aaaa-mm-jj), notification, km, etranger }
  // Renvoie null si la règle n'existe pas, { revue: true, regle } si son délai
  // n'est pas renseigné, sinon { regle, distance, brute, fin, ... }.
  function calculerDelai(p) {
    const regle = trouverRegle(REGLES[p.jeu], p.matiere, p.recours);
    if (!regle) return null;
    if (regle.delaiJours === null || regle.delaiJours === undefined) return { revue: true, regle: regle };
    const distance = delaiDistance(regle, p);
    const brute = dateLimiteBrute(versDate(p.date), regle.delaiJours, distance);
    const ajuste = ajusterFinDeDelai(brute, regle.matiere);
    return {
      regle: regle,
      distance: distance,
      brute: brute,
      fin: ajuste.date,
      reporte: ajuste.reporte,
      raisons: ajuste.raisons,
      alerteSamedi: ajuste.alerteSamedi,
      approximatif: ajuste.approximatif
    };
  }

  /* ---------------------------------------------------------
     3. Accès aux règles
     --------------------------------------------------------- */

  // Clé du jeu choisi ('actuel' ou 'nouveau') et jeu correspondant
  function jeuEnCours() {
    const choix = document.querySelector('input[name="jeu"]:checked');
    return choix ? choix.value : 'actuel';
  }

  function jeuCourant() {
    return REGLES[jeuEnCours()];
  }

  // Liste des matières du jeu, sans doublon, dans l'ordre du fichier
  function matieres(jeu) {
    const vues = [];
    jeu.regles.forEach(function (r) {
      if (vues.indexOf(r.matiere) === -1) vues.push(r.matiere);
    });
    return vues;
  }

  function recoursPour(jeu, matiere) {
    return jeu.regles.filter(function (r) { return r.matiere === matiere; });
  }

  function trouverRegle(jeu, matiere, recours) {
    if (!jeu) return null;
    return jeu.regles.find(function (r) { return r.matiere === matiere && r.recours === recours; }) || null;
  }

  /* ---------------------------------------------------------
     4. Interface
     --------------------------------------------------------- */

  const el = {
    form: document.getElementById('form-calcul'),
    matiere: document.getElementById('c-matiere'),
    recours: document.getElementById('c-recours'),
    date: document.getElementById('c-date'),
    labelDate: document.getElementById('label-date'),
    aideDepart: document.getElementById('aide-depart'),
    groupeNotification: document.getElementById('groupe-notification'),
    notification: document.getElementById('c-notification'),
    aideNotification: document.getElementById('aide-notification'),
    blocDistance: document.getElementById('bloc-distance'),
    km: document.getElementById('c-km'),
    etranger: document.getElementById('c-etranger'),
    erreur: document.getElementById('erreur-calcul'),
    resultat: document.getElementById('resultat')
  };

  // Remplit une liste déroulante (en gardant la valeur choisie si elle existe encore)
  function remplirSelect(select, valeurs, invite) {
    const precedente = select.value;
    select.textContent = '';
    const vide = document.createElement('option');
    vide.value = '';
    vide.textContent = invite;
    select.appendChild(vide);
    valeurs.forEach(function (v) {
      const o = document.createElement('option');
      o.value = v;
      o.textContent = v;
      select.appendChild(o);
    });
    if (valeurs.indexOf(precedente) !== -1) select.value = precedente;
  }

  function majMatieres() {
    remplirSelect(el.matiere, matieres(jeuCourant()), 'اختار نوع القضية');
    majRecours();
  }

  function majRecours() {
    const liste = el.matiere.value
      ? recoursPour(jeuCourant(), el.matiere.value).map(function (r) { return r.recours; })
      : [];
    remplirSelect(el.recours, liste, el.matiere.value ? 'اختار نوع الطعن' : 'اختار نوع القضية الأول');
    el.recours.disabled = !el.matiere.value;
    majAideDepart();
  }

  // Indique sous le champ date à partir de quoi le délai court (si renseigné)
  function majAideDepart() {
    const r = trouverRegle(jeuCourant(), el.matiere.value, el.recours.value);
    el.aideDepart.textContent = (r && r.pointDeDepart)
      ? 'الميعاد بيبدأ: ' + r.pointDeDepart
      : 'غالبًا تاريخ الحكم، أو تاريخ الإعلان حسب نوع الطعن.';
    majNotification(r);
  }

  // Case « الميعاد بيبدأ من الإعلان؟ » et champs de distance (règle d) :
  //  - 'jamais'   : délai à partir du jugement → rien n'est proposé ;
  //  - 'toujours' : case cochée d'office et verrouillée ;
  //  - sinon      : l'avocat coche s'il y a eu notification.
  function majNotification(regle) {
    const depart = regle ? regle.depart : 'jamais';
    if (depart === 'toujours') {
      el.notification.checked = true;
      el.notification.disabled = true;
      el.aideNotification.textContent = 'الميعاد ده بيبدأ دايمًا من الإعلان.';
    } else {
      if (el.notification.disabled) el.notification.checked = false;   // on sort d'une règle « toujours »
      el.notification.disabled = false;
      el.aideNotification.textContent = 'لو اتعلنت بالحكم، ممكن يتزاد ميعاد مسافة (م. 16 و17 مرافعات).';
    }
    if (depart === 'jamais') el.notification.checked = false;
    el.groupeNotification.hidden = depart === 'jamais';
    const parNotification = depart !== 'jamais' && el.notification.checked;
    el.blocDistance.hidden = !parNotification;
    el.km.disabled = el.etranger.checked;
    el.labelDate.textContent = parNotification ? 'تاريخ الإعلان' : 'تاريخ الحكم';
  }

  // Petit utilitaire de création d'éléments (texte via textContent uniquement)
  function creer(tag, classe, texte) {
    const n = document.createElement(tag);
    if (classe) n.className = classe;
    if (texte !== undefined) n.textContent = texte;
    return n;
  }

  // Ligne « libellé : valeur » dans le détail de la règle
  function ligne(dl, libelle, valeur) {
    dl.appendChild(creer('dt', null, libelle));
    dl.appendChild(creer('dd', null, valeur || '-'));
  }

  // Détail de la règle appliquée (affiché dans tous les cas)
  function detailRegle(regle, jeu) {
    const dl = creer('dl', 'regle-detail');
    ligne(dl, 'القانون', jeu.libelle);
    ligne(dl, 'الميعاد', regle.delaiJours === null ? null : nbJours(regle.delaiJours));
    ligne(dl, 'يبدأ من', regle.pointDeDepart);
    ligne(dl, 'السند القانوني', regle.article);
    if (regle.notes && regle.notes.length) ligne(dl, 'ملاحظات', regle.notes.join(' · '));
    return dl;
  }

  function afficherResultat(noeuds, classe) {
    el.resultat.textContent = '';
    el.resultat.className = 'card resultat ' + (classe || '');
    noeuds.forEach(function (n) { el.resultat.appendChild(n); });
    el.resultat.hidden = false;
  }

  function calculer() {
    el.erreur.hidden = true;
    const jeu = jeuCourant();

    if (!el.matiere.value || !el.recours.value || !el.date.value) {
      el.erreur.textContent = 'اختار نوع القضية ونوع الطعن والتاريخ.';
      el.erreur.hidden = false;
      el.resultat.hidden = true;
      return;
    }

    const regle = trouverRegle(jeu, el.matiere.value, el.recours.value);

    // --- Règle non renseignée : on n'affiche AUCUN résultat ---
    if (!regle || regle.delaiJours === null || regle.delaiJours === undefined) {
      afficherResultat([
        creer('span', 'badge badge-revue', 'قيد المراجعة القانونية'),
        creer('p', 'resultat-titre', el.recours.value + ' · ' + el.matiere.value),
        creer('p', null, 'الميعاد ده لسه بيتراجع من محامي قبل ما نعرضه. مش هنحسبلك رقم غير متأكدين منه.'),
        regle ? detailRegle(regle, jeu) : creer('span')
      ], 'resultat-revue');
      return;
    }

    // --- Règle renseignée : calcul ---
    const r = calculerDelai({
      jeu: jeuEnCours(),
      matiere: el.matiere.value,
      recours: el.recours.value,
      date: el.date.value,
      notification: el.notification.checked,
      km: el.km.value,
      etranger: el.etranger.checked
    });
    const restants = ecartJours(aujourdhui(), r.fin);

    let texteRestant;
    if (restants < 0) texteRestant = 'الميعاد فات من ' + nbJours(-restants);
    else if (restants === 0) texteRestant = 'النهارده آخر يوم';
    else texteRestant = 'فاضل ' + nbJours(restants);

    const urgent = restants < SEUIL_URGENCE_JOURS;

    const noeuds = [
      creer('p', 'resultat-titre', el.recours.value + ' · ' + el.matiere.value),
      creer('p', 'resultat-label', 'آخر يوم للطعن'),
      creer('p', 'resultat-date', formaterDate(r.fin)),
      creer('p', 'resultat-restant' + (urgent ? ' is-urgent' : ''), texteRestant)
    ];

    if (r.alerteSamedi) {
      noeuds.push(creer('p', 'resultat-note is-alerte', 'يُفضّل تقديم الطعن قبل السبت احتياطًا'));
    }
    if (r.distance) {
      noeuds.push(creer('p', 'resultat-note', 'اتزاد ميعاد مسافة ' + nbJours(r.distance) +
        (el.etranger.checked ? ' (مقيم بالخارج، م. 17 مرافعات).' : ' (م. 16 مرافعات).')));
    }
    if (r.reporte) {
      const motifs = r.raisons.map(function (x) {
        return x.ferie
          ? x.ferie.nom + ' ' + formaterDate(x.date) + (x.ferie.approximatif ? ' (تقريبي)' : '')
          : formaterDate(x.date);
      }).join('، ');
      noeuds.push(creer('p', 'resultat-note', 'الميعاد اتمد لأول يوم عمل لأن آخر يوم كان ' + motifs + '.'));
    }
    if (regle.statut !== STATUT_VALIDE) {
      noeuds.push(creer('p', 'resultat-note is-warning', 'القاعدة دي لسه ما اتأكدتش نهائيًا من محامي.'));
    }
    noeuds.push(detailRegle(regle, jeu));
    noeuds.push(creer('p', 'resultat-note resultat-feries', 'الإجازات المتغيرة تقريبية ويتم تأكيدها بقرار رسمي'));

    afficherResultat(noeuds, urgent ? 'resultat-urgent' : '');
  }

  /* ---------------------------------------------------------
     5. Événements
     --------------------------------------------------------- */

  // Changement de jeu de règles (loi actuelle / nouvelle loi)
  document.querySelectorAll('input[name="jeu"]').forEach(function (radio) {
    radio.addEventListener('change', function () {
      majMatieres();
      if (!el.resultat.hidden) calculer();
    });
  });

  el.matiere.addEventListener('change', function () {
    majRecours();
    el.resultat.hidden = true;
  });

  el.recours.addEventListener('change', function () {
    majAideDepart();
    if (!el.resultat.hidden) calculer();
  });

  // Date, notification, distance : recalcul si un résultat est déjà affiché
  [el.date, el.notification, el.km, el.etranger].forEach(function (champ) {
    champ.addEventListener(champ === el.km ? 'input' : 'change', function () {
      if (champ !== el.date) majAideDepart();
      if (!el.resultat.hidden) calculer();
    });
  });

  el.form.addEventListener('submit', function (e) {
    e.preventDefault();
    calculer();
    el.resultat.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  });

  /* ---------------------------------------------------------
     6. Tests des règles de calcul
     ---------------------------------------------------------
     Dates choisies pour tomber sur un vendredi, un samedi (civil et
     pénal), un jour férié fixe ou variable, avec ou sans distance.
     Lancer : console → galsaTesterCalcul(), ou ouvrir calcul.html?tests
     --------------------------------------------------------- */

  const TESTS_CALCUL = [
    { nom: 'Civil, fin un vendredi → dimanche (vendredi + samedi sautés)',
      p: { jeu: 'actuel', matiere: 'مدني', recours: 'استئناف', date: '2026-10-25' }, fin: '2026-12-06' },
    { nom: 'Civil, fin un samedi → dimanche',
      p: { jeu: 'actuel', matiere: 'مدني', recours: 'استئناف', date: '2026-10-26' }, fin: '2026-12-06' },
    { nom: 'Pénal, fin un samedi → pas de report + alerte',
      p: { jeu: 'actuel', matiere: 'جنائي', recours: 'استئناف', date: '2026-11-25' }, fin: '2026-12-05', alerteSamedi: true },
    { nom: 'Pénal, fin un vendredi → samedi + alerte',
      p: { jeu: 'actuel', matiere: 'جنائي', recours: 'معارضة', date: '2026-11-24' }, fin: '2026-12-05', alerteSamedi: true },
    { nom: 'Pénal, fin un jeudi ordinaire → pas de report',
      p: { jeu: 'actuel', matiere: 'جنائي', recours: 'معارضة', date: '2026-11-23' }, fin: '2026-12-03', alerteSamedi: false },
    { nom: 'Férié fixe (7/1, jeudi) en pénal → samedi 9/1 + alerte',
      p: { jeu: 'actuel', matiere: 'جنائي', recours: 'معارضة', date: '2026-12-28' }, fin: '2027-01-09', alerteSamedi: true },
    { nom: 'Férié fixe (25/1, lundi) en civil → mardi 26/1',
      p: { jeu: 'actuel', matiere: 'مدني', recours: 'استئناف', date: '2026-12-16' }, fin: '2027-01-26' },
    { nom: 'Férié au milieu du délai (7/1) → aucun allongement',
      p: { jeu: 'actuel', matiere: 'مدني', recours: 'استئناف', date: '2026-12-19' }, fin: '2027-01-28' },
    { nom: 'Férié variable (Aïd el-Fitr 10-12/3/2027) en civil → dimanche 14/3, approximatif',
      p: { jeu: 'actuel', matiere: 'مدني', recours: 'استئناف', date: '2027-01-29' }, fin: '2027-03-14', approximatif: true },
    { nom: 'Distance 120 km, depuis la notification → +2 jours',
      p: { jeu: 'actuel', matiere: 'مدني', recours: 'استئناف', date: '2026-11-01', notification: true, km: 120 }, fin: '2026-12-13', distance: 2 },
    { nom: 'Distance 400 km → plafonnée à 4 jours',
      p: { jeu: 'actuel', matiere: 'مدني', recours: 'استئناف', date: '2026-11-01', notification: true, km: 400 }, fin: '2026-12-15', distance: 4 },
    { nom: 'Résident à l\'étranger → +60 jours',
      p: { jeu: 'actuel', matiere: 'مدني', recours: 'استئناف', date: '2026-11-01', notification: true, etranger: true }, fin: '2027-02-09', distance: 60 },
    { nom: 'Distance sans notification → ignorée',
      p: { jeu: 'actuel', matiere: 'مدني', recours: 'استئناف', date: '2026-11-01', notification: false, km: 400 }, fin: '2026-12-13', distance: 0 },
    { nom: 'Délai à partir du jugement contradictoire → jamais de distance',
      p: { jeu: 'actuel', matiere: 'جنائي', recours: 'استئناف', date: '2026-11-23', notification: true, km: 400, etranger: true }, fin: '2026-12-03', distance: 0 },
    { nom: 'Opposition pénale (toujours depuis la notification) + 100 km → +2 jours',
      p: { jeu: 'actuel', matiere: 'جنائي', recours: 'معارضة', date: '2026-11-21', km: 100 }, fin: '2026-12-03', distance: 2 },
    { nom: 'Référé 15 jours, fin un samedi → dimanche',
      p: { jeu: 'actuel', matiere: 'مستعجل', recours: 'استئناف', date: '2026-11-20' }, fin: '2026-12-06' },
    { nom: 'Administratif 60 jours, nouvelle loi = mêmes valeurs',
      p: { jeu: 'nouveau', matiere: 'إداري', recours: 'طعن أمام الإدارية العليا', date: '2026-10-01' }, fin: '2026-11-30' }
  ];

  function testerCalcul() {
    let echecs = 0;
    TESTS_CALCUL.forEach(function (t) {
      const r = calculerDelai(t.p);
      const erreurs = [];
      if (!r || r.revue) erreurs.push('aucun calcul');
      else {
        if (versISO(r.fin) !== t.fin) erreurs.push('fin : obtenu ' + versISO(r.fin) + ', attendu ' + t.fin);
        if ('alerteSamedi' in t && r.alerteSamedi !== t.alerteSamedi) erreurs.push('alerte samedi : ' + r.alerteSamedi);
        if ('distance' in t && r.distance !== t.distance) erreurs.push('distance : ' + r.distance);
        if ('approximatif' in t && r.approximatif !== t.approximatif) erreurs.push('approximatif : ' + r.approximatif);
        if (r.regle.statut !== STATUT_A_VALIDER) erreurs.push('statut : ' + r.regle.statut);
      }
      if (erreurs.length) { echecs++; console.error('✗ ' + t.nom + '\n  ' + erreurs.join('\n  ')); }
      else console.log('✓ ' + t.nom);
    });
    console.log(echecs ? echecs + ' test(s) en échec sur ' + TESTS_CALCUL.length : 'Tous les tests passent (' + TESTS_CALCUL.length + ')');
    return echecs === 0;
  }

  window.galsaCalculer = calculerDelai;
  window.galsaTesterCalcul = testerCalcul;

  // Initialisation
  majMatieres();
  if (/(?:^\?|&)tests(?:&|=|$)/.test(location.search)) testerCalcul();
})();
