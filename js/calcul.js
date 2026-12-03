/* =========================================================
   Galsa — Script du calculateur de délais (calcul.html)

   Les délais NE SONT PAS définis ici : ils viennent de js/regles.js
   (REGLES, JOURS_FERIES), chargé avant ce fichier.

   - Si la règle choisie a delaiJours: null → « قيد المراجعة القانونية ».
   - Sinon : date limite = date de départ + délai, puis report si la
     fin tombe un vendredi ou un jour férié (fonction séparée, à valider).
   - Jours restants en rouge s'il en reste moins de 7.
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

  // Date limite « brute » : point de départ + nombre de jours.
  // logique à valider par papa : le jour du point de départ est-il compté ?
  // Ici on NE le compte PAS (départ le 1er + 10 jours = le 11).
  function dateLimiteBrute(depart, delaiJours) {
    return ajouterJours(depart, delaiJours);
  }

  // Report de la fin de délai si elle tombe un vendredi ou un jour férié.
  // logique à valider par papa :
  //   - le vendredi (et seulement le vendredi ?) entraîne-t-il un report ?
  //   - le report se fait-il au premier jour ouvrable suivant ?
  //   - la règle s'applique-t-elle à toutes les matières et à tous les recours ?
  //   - le samedi doit-il aussi être considéré ?
  // Renvoie { date, reporte, raisons } (raisons = jours sautés, pour l'affichage).
  function ajusterFinDeDelai(date) {
    const VENDREDI = 5; // getDay() : 0 = dimanche … 5 = vendredi
    const feries = (typeof JOURS_FERIES !== 'undefined') ? JOURS_FERIES : [];
    let d = date;
    const raisons = [];
    // Garde-fou : jamais plus de 30 jours de report
    for (let i = 0; i < 30; i++) {
      const estVendredi = d.getDay() === VENDREDI;
      const estFerie = feries.indexOf(versISO(d)) !== -1;
      if (!estVendredi && !estFerie) break;
      raisons.push({ date: d, motif: estFerie ? 'إجازة رسمية' : '' });
      d = ajouterJours(d, 1);
    }
    return { date: d, reporte: raisons.length > 0, raisons: raisons };
  }

  /* ---------------------------------------------------------
     3. Accès aux règles
     --------------------------------------------------------- */

  function jeuCourant() {
    const choix = document.querySelector('input[name="jeu"]:checked');
    return REGLES[choix ? choix.value : 'actuel'];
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
    aideDepart: document.getElementById('aide-depart'),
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
    const depart = versDate(el.date.value);
    const brute = dateLimiteBrute(depart, regle.delaiJours);
    const ajuste = ajusterFinDeDelai(brute);
    const restants = ecartJours(aujourdhui(), ajuste.date);

    let texteRestant;
    if (restants < 0) texteRestant = 'الميعاد فات من ' + nbJours(-restants);
    else if (restants === 0) texteRestant = 'النهارده آخر يوم';
    else texteRestant = 'فاضل ' + nbJours(restants);

    const urgent = restants < SEUIL_URGENCE_JOURS;

    const noeuds = [
      creer('p', 'resultat-titre', el.recours.value + ' · ' + el.matiere.value),
      creer('p', 'resultat-label', 'آخر يوم للطعن'),
      creer('p', 'resultat-date', formaterDate(ajuste.date)),
      creer('p', 'resultat-restant' + (urgent ? ' is-urgent' : ''), texteRestant)
    ];

    if (ajuste.reporte) {
      const motifs = ajuste.raisons.map(function (r) { return (r.motif ? r.motif + ' ' : '') + formaterDate(r.date); }).join('، ');
      noeuds.push(creer('p', 'resultat-note', 'الميعاد اتمد لأن آخر يوم كان ' + motifs + '.'));
    }
    if (regle.statut !== STATUT_VALIDE) {
      noeuds.push(creer('p', 'resultat-note is-warning', 'القاعدة دي لسه ما اتأكدتش نهائيًا من محامي.'));
    }
    noeuds.push(detailRegle(regle, jeu));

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

  el.date.addEventListener('change', function () {
    if (!el.resultat.hidden) calculer();
  });

  el.form.addEventListener('submit', function (e) {
    e.preventDefault();
    calculer();
    el.resultat.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  });

  // Initialisation
  majMatieres();
})();
