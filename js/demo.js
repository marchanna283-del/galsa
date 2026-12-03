/* =========================================================
   Galsa — Script de la page démo (demo.html)

   1. L'avocat colle un SMS du tribunal (ou une note).
   2. On en extrait par expressions régulières (pas d'IA, pas d'API) :
      numéro d'affaire + année, tribunal, circuit (الدائرة),
      date de la prochaine audience, décision.
   3. Le résultat s'affiche dans un formulaire modifiable.
   4. « أضف للأجندة » enregistre l'audience dans localStorage.
   5. L'agenda est affiché trié par date, avec badges « النهارده » / « بكرة ».
   6. « رول النهارده » : rôle du jour imprimable (CSS @media print dans demo.html).
   7. Aperçus WhatsApp : rappel à l'avocat (veille, 20 h) et message au client.
   8. « امسح بيانات الديمو » : efface les données Galsa, confirmation dans la page.

   Toutes les regex sont regroupées dans la section 2 :
   pour gérer un nouveau format de SMS, c'est là qu'il faut agir.
   ========================================================= */

// À REMPLACER par de vrais SMS anonymisés fournis par papa
// Jetons facultatifs pour que la démo reste « vivante » quel que soit le jour :
//   {J+n}      → date du jour + n jours, au format jj/mm/aaaa (chiffres occidentaux)
//   {J+n:ar}   → même chose en chiffres arabes (١٥/٠٣/٢٠٢٦)
//   ajouter :- → séparateur « - » au lieu de « / » (ex. {J+0:ar:-})
// Les vrais SMS peuvent garder leurs dates fixes, sans jeton.
const EXEMPLES_SMS = [
  {
    titre: 'تأجيل للإعلان',
    texte: 'محكمة الإسكندرية الابتدائية\nالدائرة ١٢ مدني كلي\nالقضية رقم ١٥٤٣ لسنة ٢٠٢٤\nقررت المحكمة تأجيل الدعوى لجلسة {J+1:ar} للإعلان'
  },
  {
    titre: 'حجز للحكم',
    texte: 'محكمة أسرة المنتزه - الدائرة 3: تم حجز الدعوى رقم 872 لسنة 2025 للحكم بجلسة {J+12}'
  },
  {
    titre: 'ملاحظة سريعة',
    texte: 'قضية ٤٥٦/٢٠٢٥ جنح سيدي جابر، اتأجلت ل {J+0:ar:-} لسماع الشهود'
  }
];

(function () {
  'use strict';

  /* ---------------------------------------------------------
     1. Normalisation du texte
     --------------------------------------------------------- */

  // Convertit les chiffres arabes-indiens (٠-٩) et persans (۰-۹) en chiffres
  // occidentaux, retire le tatweel (ـ) et les signes diacritiques (tachkil).
  // Toutes les regex travaillent sur ce texte normalisé.
  function normaliser(texte) {
    return texte
      .replace(/[٠-٩]/g, function (c) { return String(c.charCodeAt(0) - 0x0660); })
      .replace(/[۰-۹]/g, function (c) { return String(c.charCodeAt(0) - 0x06F0); })
      .replace(/ـ/g, '')                 // tatweel
      .replace(/[ً-ْ]/g, '')        // diacritiques
      .replace(/\r\n?/g, '\n')
      .replace(/[ \t ]+/g, ' ');         // espaces multiples → un seul
  }

  // Affiche des chiffres occidentaux en chiffres arabes (pour l'interface)
  function enChiffresArabes(valeur) {
    return String(valeur).replace(/\d/g, function (d) { return '٠١٢٣٤٥٦٧٨٩'[d]; });
  }

  /* ---------------------------------------------------------
     2. Expressions régulières d'extraction
     ---------------------------------------------------------
     Chaque liste est essayée DANS L'ORDRE : le premier motif qui
     trouve quelque chose gagne. Mettre les motifs les plus précis
     en premier, les plus généraux en dernier.
     [ء-ي] = une lettre arabe.
     --------------------------------------------------------- */

  // --- Numéro d'affaire et année ---
  // Groupe 1 = numéro, groupe 2 = année, groupe 3 (facultatif) = « ق » (année judiciaire)
  const MOTIFS_AFFAIRE = [
    // « القضية رقم 1543 لسنة 2024 », « الدعوى 872 لسنة 2025 », « استئناف 3321/2023 », « طعن رقم 55 لسنة 79 ق »
    /(?:القضي[ةه]|قضي[ةه]|الدعو[ىي]|دعو[ىي]|الاستئناف|استئناف|الطعن|طعن|الجنح[ةه]|جنح[ةه]|رقم)\s*(?:رقم)?\s*[:\-]?\s*(\d{1,7})\s*(?:لسن[ةه]|سن[ةه]|س\s|\/)\s*(\d{2,4})(?![\/\-.]?\d)(\s*ق(?![ء-ي]))?/,
    // « 1543 لسنة 2024 » sans mot-clé devant
    /(?:^|[^\d])(\d{1,7})\s*لسن[ةه]\s*(\d{2,4})(?!\d)(\s*ق(?![ء-ي]))?/,
    // « 1543/2024 » tout seul (on évite les dates jj/mm/aaaa)
    /(?:^|[^\d\/\-.])(\d{1,6})\/(\d{4})(?![\/\-.]?\d)/
  ];

  // --- Tribunal ---
  // Groupe 1 = nom du tribunal
  const MOTIFS_TRIBUNAL = [
    // « محكمة الإسكندرية الابتدائية » : de « محكمة » jusqu'à une ponctuation,
    // un chiffre, un retour à la ligne ou un mot qui commence autre chose.
    // (On exclut « المحكمة » grâce au [^lettre] devant.)
    /(?:^|[^ء-ي])(محكم[ةه]\s+[^\n،,.:;\-\d]{2,50}?)(?=\s*[\n،,.:;\-\d]|\s*$|\s+(?:الدائر|دائر[ةه]|جلس|بجلس|لجلس|القضي|قضي[ةه]|الدعو|دعو[ىي]|رقم|قرر|تأج|تاج|اتأج|حجز|للحكم|تم|د\s))/,
    // Notes abrégées : « جنح سيدي جابر », « أسرة المنتزه », « مستأنف شرق »
    // (2 mots max, d'au moins 2 lettres : on ne prend pas l'abréviation « د » du circuit)
    /(?:^|[^ء-ي])((?:جنح|جنايات|أسر[ةه]|اسر[ةه]|مستأنف|مستانف)\s+[^\s،,.:;\-\n\d]{2,}(?:\s+[^\s،,.:;\-\n\d]{2,})?)/
  ];

  // --- Circuit (الدائرة) ---
  // Groupe 1 = ce qui suit « الدائرة » (ex. « 12 مدني كلي »)
  const MOTIFS_CIRCUIT = [
    // « الدائرة 12 مدني كلي », « دائرة رقم 5 »
    /(?:^|[^ء-ي])(?:الدائر[ةه]|دائر[ةه])\s*(?:رقم\s*)?([^\n،,.:;\-]{1,30}?)(?=\s*[\n،,.:;\-]|\s*$|\s+(?:جلس|بجلس|لجلس|القضي|قضي|الدعو|دعو|رقم|محكم|تأج|تاج|قرر|حجز|تم)|\s*\d{1,2}[\/\-.]\d)/,
    // Abréviation d'avocat : « د 7 تجاري », « د. 3 »
    /(?:^|\s)د\.?\s*(\d{1,3}(?:\s+[^\s\d،,.:;\-\n]+)?)/
  ];

  // --- Dates ---
  // jj/mm/aaaa, jj-mm-aaaa, jj.mm.aaaa (année sur 2 ou 4 chiffres),
  // ou aaaa/mm/jj. Groupe 1 = caractère qui précède (ignoré).
  const MOTIF_DATE = /(^|[^\d])(\d{1,4})\s?[\/\-.]\s?(\d{1,2})\s?[\/\-.]\s?(\d{2,4})(?!\d)/g;

  // Mots qui, juste AVANT une date, indiquent la prochaine audience :
  // « لجلسة 15/03 », « إلى جلسة », « الموافق », « ل 15/03 »…
  const INDICES_PROCHAINE_AUDIENCE = /(?:جلس|إلى|الى|الموافق|موعد|ليوم)[^\n]*$|(?:^|\s)ل\s*$/;

  // --- Décision ---
  // Essayées dans l'ordre. « complement » (facultatif) cherche un détail
  // dans les 80 caractères qui suivent le mot trouvé (ex. le motif du renvoi).
  const MOTIFS_DECISION = [
    { libelle: 'حجز للحكم', re: /حجز[ء-ي]*[^.\n]{0,60}?لل?حكم|محجوز[ء-ي]*\s*لل?حكم/ },
    { libelle: 'مد أجل الحكم', re: /مد\s*(?:أجل|اجل)\s*(?:النطق\s*)?(?:بال|لل|ال)?حكم/ },
    { libelle: 'شطب', re: /شطب/ },
    {
      libelle: 'إحالة',
      re: /(?:^|[^ء-ي])(?:إحال[ةه]|احال[ةه]|أحيلت|احيلت|أحيل|احيل)/,
      complement: /^\s*(?:الدعو[ىي]\s*)?(لل?[ء-ي]+|إلى\s+[^\s.،,\n]+)/   // « للخبراء »
    },
    {
      libelle: 'حكم',
      re: /صدر\s*(?:ال)?حكم|حكمت\s*المحكم[ةه]|قضت\s*المحكم[ةه]|(?:^|\s)(?:ال)?حكم\s*:/,
      complement: /(ب(?!تاريخ|جلس)[ء-ي]+(?:\s+[^\s.،,\n\d]+){0,3})/      // « برفض الاستئناف »
    },
    {
      libelle: 'تأجيل',
      re: /تأجيل|تاجيل|اتأجل|اتاجل|تأجل|تاجل|أجلت|اجلت|مؤجل|مأجل/,
      complement: /(لل?(?:إعلان|اعلان|اطلاع|إطلاع|مستندات|مذكرات|خبير|ضم|سداد)[ء-ي]*(?:\s+و[ء-ي]+)?|لسماع\s+[^\s.،,\n]+|لتقديم\s+[^\s.،,\n]+|لإعادة\s+[^\s.،,\n]+|لاعادة\s+[^\s.،,\n]+)/
    }
  ];

  /* ---------------------------------------------------------
     3. Fonctions d'extraction
     --------------------------------------------------------- */

  // Renvoie le premier résultat (objet match) parmi une liste de motifs
  function premierMatch(motifs, texte) {
    for (let i = 0; i < motifs.length; i++) {
      const m = texte.match(motifs[i]);
      if (m) return m;
    }
    return null;
  }

  // Nettoie un libellé extrait : espaces en trop, ponctuation en bout de chaîne
  function nettoyer(s) {
    return s.replace(/\s+/g, ' ').replace(/^[\s\-–:،,.]+|[\s\-–:،,.]+$/g, '');
  }

  // Construit une date ISO (aaaa-mm-jj) si la date existe vraiment, sinon null
  function dateISO(annee, mois, jour) {
    if (annee < 100) annee += 2000;
    const d = new Date(annee, mois - 1, jour);
    if (d.getFullYear() !== annee || d.getMonth() !== mois - 1 || d.getDate() !== jour) return null;
    return annee + '-' + String(mois).padStart(2, '0') + '-' + String(jour).padStart(2, '0');
  }

  function extraireAffaire(texte) {
    const m = premierMatch(MOTIFS_AFFAIRE, texte);
    if (!m) return { numero: '', annee: '' };
    return { numero: m[1], annee: m[2] + (m[3] ? ' ق' : '') };
  }

  function extraireTribunal(texte) {
    const m = premierMatch(MOTIFS_TRIBUNAL, texte);
    return m ? nettoyer(m[1]) : '';
  }

  function extraireCircuit(texte) {
    const m = premierMatch(MOTIFS_CIRCUIT, texte);
    return m ? 'الدائرة ' + nettoyer(m[1]) : '';
  }

  // Trouve toutes les dates valides, puis choisit la prochaine audience :
  // - de préférence une date précédée d'un indice (« لجلسة », « إلى »…) ;
  // - s'il y en a plusieurs, la plus tardive (« تأجلت من جلسة X إلى جلسة Y » → Y) ;
  // - sans indice, la date la plus tardive du texte.
  function extraireDate(texte) {
    const candidates = [];
    let m;
    MOTIF_DATE.lastIndex = 0;
    while ((m = MOTIF_DATE.exec(texte)) !== null) {
      const a = parseInt(m[2], 10), b = parseInt(m[3], 10), c = parseInt(m[4], 10);
      const iso = m[2].length === 4 ? dateISO(a, b, c) : dateISO(c, b, a);
      if (!iso) continue;
      const position = m.index + m[1].length;
      const avant = texte.slice(Math.max(0, position - 25), position);
      candidates.push({ iso: iso, prioritaire: INDICES_PROCHAINE_AUDIENCE.test(avant) });
    }
    if (!candidates.length) return '';
    const prioritaires = candidates.filter(function (x) { return x.prioritaire; });
    const liste = prioritaires.length ? prioritaires : candidates;
    // Les dates ISO se comparent correctement comme des chaînes
    return liste.map(function (x) { return x.iso; }).sort().pop();
  }

  function extraireDecision(texte) {
    for (let i = 0; i < MOTIFS_DECISION.length; i++) {
      const motif = MOTIFS_DECISION[i];
      const m = texte.match(motif.re);
      if (!m) continue;
      let libelle = motif.libelle;
      if (motif.complement) {
        const fin = m.index + m[0].length;
        const suite = texte.slice(fin, fin + 80).match(motif.complement);
        if (suite) libelle += ' ' + nettoyer(suite[1]);
      }
      return libelle;
    }
    return '';
  }

  // Point d'entrée : texte brut → objet audience (champs vides si non trouvés)
  function extraire(texteBrut) {
    const texte = normaliser(texteBrut);
    const affaire = extraireAffaire(texte);
    return {
      numero: affaire.numero,
      annee: affaire.annee,
      tribunal: extraireTribunal(texte),
      circuit: extraireCircuit(texte),
      date: extraireDate(texte),
      decision: extraireDecision(texte)
    };
  }

  // Exposé pour les tests dans la console du navigateur : galsaExtraire('...')
  window.galsaExtraire = extraire;

  /* ---------------------------------------------------------
     4. Exemples : remplacement des jetons {J+n}
     --------------------------------------------------------- */

  function remplacerJetons(texte) {
    return texte.replace(/\{J\+(\d+)(:ar)?(:-)?\}/g, function (_, n, ar, tiret) {
      const d = new Date();
      d.setDate(d.getDate() + parseInt(n, 10));
      const sep = tiret ? '-' : '/';
      const s = String(d.getDate()).padStart(2, '0') + sep +
                String(d.getMonth() + 1).padStart(2, '0') + sep + d.getFullYear();
      return ar ? enChiffresArabes(s) : s;
    });
  }

  /* ---------------------------------------------------------
     5. Stockage localStorage (protégé : navigation privée, etc.)
     --------------------------------------------------------- */

  const CLE_STOCKAGE = 'galsa_audiences';

  function lireAudiences() {
    try {
      const liste = JSON.parse(localStorage.getItem(CLE_STOCKAGE) || '[]');
      return Array.isArray(liste) ? liste : [];
    } catch (e) {
      return [];
    }
  }

  function sauverAudiences(liste) {
    try {
      localStorage.setItem(CLE_STOCKAGE, JSON.stringify(liste));
      return true;
    } catch (e) {
      return false;
    }
  }

  /* ---------------------------------------------------------
     6. Dates : aujourd'hui / demain / dans n jours
     --------------------------------------------------------- */

  // Convertit "aaaa-mm-jj" en Date locale (minuit), sans décalage de fuseau
  function versDate(iso) {
    const p = iso.split('-');
    return new Date(+p[0], +p[1] - 1, +p[2]);
  }

  // Nombre de jours entre aujourd'hui et la date (0 = aujourd'hui, 1 = demain, <0 = passée)
  function joursRestants(iso) {
    const aujourdhui = new Date();
    aujourdhui.setHours(0, 0, 0, 0);
    return Math.round((versDate(iso) - aujourdhui) / 86400000);
  }

  function texteDelai(n) {
    if (n === 2) return 'بعد يومين';
    if (n >= 3 && n <= 10) return 'بعد ' + enChiffresArabes(n) + ' أيام';
    return 'بعد ' + enChiffresArabes(n) + ' يوم';
  }

  /* ---------------------------------------------------------
     7. Interface
     --------------------------------------------------------- */

  const el = {
    exemples: document.getElementById('exemples'),
    sms: document.getElementById('sms'),
    btnExtraire: document.getElementById('btn-extraire'),
    btnManuel: document.getElementById('btn-manuel'),
    statut: document.getElementById('statut'),
    carte: document.getElementById('carte-resultat'),
    form: document.getElementById('form-audience'),
    erreurForm: document.getElementById('erreur-form'),
    btnAnnuler: document.getElementById('btn-annuler'),
    liste: document.getElementById('liste-audiences'),
    vide: document.getElementById('agenda-vide'),
    compteur: document.getElementById('compteur'),
    // Rôle du jour
    btnRole: document.getElementById('btn-role'),
    role: document.getElementById('role'),
    roleTitre: document.getElementById('role-titre'),
    roleVide: document.getElementById('role-vide'),
    roleTable: document.getElementById('role-table'),
    roleCorps: document.getElementById('role-corps'),
    btnImprimer: document.getElementById('btn-imprimer'),
    // Aperçus WhatsApp
    apercuVide: document.getElementById('apercu-vide'),
    apercuContenu: document.getElementById('apercu-contenu'),
    apercuChoix: document.getElementById('apercu-choix'),
    waJourAvocat: document.getElementById('wa-jour-avocat'),
    waBulleAvocat: document.getElementById('wa-bulle-avocat'),
    waJourClient: document.getElementById('wa-jour-client'),
    waBulleClient: document.getElementById('wa-bulle-client'),
    waClientNom: document.getElementById('wa-client-nom'),
    // Effacement des données
    btnReset: document.getElementById('btn-reset'),
    confirmReset: document.getElementById('confirm-reset'),
    btnResetOui: document.getElementById('btn-reset-oui'),
    btnResetNon: document.getElementById('btn-reset-non'),
    resetOk: document.getElementById('reset-ok')
  };

  // Champs du formulaire, dans le même ordre que l'objet renvoyé par extraire()
  const CHAMPS = ['numero', 'annee', 'tribunal', 'circuit', 'date', 'decision'];

  // Affiche un message d'état (type : 'succes' | 'partiel' | 'echec')
  function afficherStatut(type, message) {
    el.statut.className = 'statut statut-' + type;
    el.statut.textContent = message;
    el.statut.hidden = false;
  }

  // Boutons d'exemples, générés à partir du tableau EXEMPLES_SMS
  EXEMPLES_SMS.forEach(function (ex) {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'chip';
    b.textContent = ex.titre;
    b.addEventListener('click', function () {
      el.sms.value = remplacerJetons(ex.texte);
      el.statut.hidden = true;
      el.sms.focus();
    });
    el.exemples.appendChild(b);
  });

  // Remplit le formulaire et signale visuellement les champs vides
  function remplirFormulaire(donnees) {
    CHAMPS.forEach(function (nom) {
      const champ = el.form.elements[nom];
      champ.value = donnees[nom] || '';
      champ.classList.toggle('is-missing', !champ.value);
    });
    // Le client n'apparaît pas dans les SMS du tribunal : saisie manuelle, sans signalement
    el.form.elements.client.value = donnees.client || '';
    el.erreurForm.hidden = true;
    el.carte.hidden = false;
  }

  // Bouton « استخرج البيانات »
  el.btnExtraire.addEventListener('click', function () {
    const texte = el.sms.value.trim();
    if (!texte) {
      afficherStatut('echec', 'الصق رسالة المحكمة أو اكتب ملاحظتك الأول.');
      el.sms.focus();
      return;
    }

    const r = extraire(texte);
    remplirFormulaire(r);

    // Les 3 informations essentielles pour l'agenda
    const manquants = [];
    if (!r.numero) manquants.push('رقم القضية');
    if (!r.tribunal) manquants.push('المحكمة');
    if (!r.date) manquants.push('تاريخ الجلسة');

    const rienTrouve = CHAMPS.every(function (nom) { return !r[nom]; });

    if (rienTrouve) {
      afficherStatut('echec', 'ما قدرناش نطلّع بيانات من الرسالة دي. املأ الخانات بإيدك تحت، وابعتلنا شكل الرسالة عشان نضيفه.');
    } else if (manquants.length) {
      afficherStatut('partiel', 'طلّعنا جزء من البيانات. ناقص: ' + manquants.join('، ') + ' — كمّلها بإيدك.');
    } else {
      afficherStatut('succes', 'تمام! طلّعنا البيانات. راجعها وعدّل لو محتاج، وبعدين أضفها للأجندة.');
    }

    el.carte.scrollIntoView({ behavior: 'smooth', block: 'start' });
  });

  // Bouton « أدخل البيانات بإيدك » : formulaire vide
  el.btnManuel.addEventListener('click', function () {
    remplirFormulaire({});
    el.statut.hidden = true;
    el.form.elements.numero.focus();
  });

  // Dès qu'un champ est rempli, il n'est plus signalé comme manquant
  el.form.addEventListener('input', function (e) {
    if (e.target.classList && e.target.name !== 'client') e.target.classList.toggle('is-missing', !e.target.value);
    el.erreurForm.hidden = true;
  });

  el.btnAnnuler.addEventListener('click', function () {
    el.carte.hidden = true;
  });

  // Bouton « أضف للأجندة »
  el.form.addEventListener('submit', function (e) {
    e.preventDefault();
    const f = el.form.elements;
    const audience = {};
    CHAMPS.forEach(function (nom) { audience[nom] = normaliser(f[nom].value).trim(); });
    audience.client = f.client.value.trim();

    if (!audience.numero) {
      el.erreurForm.textContent = 'اكتب رقم القضية.';
      el.erreurForm.hidden = false;
      f.numero.focus();
      return;
    }
    if (!audience.date) {
      el.erreurForm.textContent = 'اختار تاريخ الجلسة.';
      el.erreurForm.hidden = false;
      f.date.focus();
      return;
    }

    audience.id = Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
    audience.ajouteLe = new Date().toISOString();

    const liste = lireAudiences();
    liste.push(audience);
    const ok = sauverAudiences(liste);

    el.carte.hidden = true;
    el.sms.value = '';
    afficherStatut(ok ? 'succes' : 'partiel', ok
      ? 'اتضافت الجلسة للأجندة ✓'
      : 'اتضافت الجلسة، بس المتصفح مش بيسمح بالحفظ (ممكن تكون في وضع التصفح الخفي)، فهتختفي لما تقفل الصفحة.');

    // Si le stockage a échoué, on garde quand même l'affichage en mémoire
    afficherAgenda(ok ? null : liste, audience.id);
    document.getElementById('agenda').scrollIntoView({ behavior: 'smooth', block: 'start' });
  });

  // Crée un élément HTML avec classe et texte (toujours via textContent : pas d'injection)
  function creer(tag, classe, texte) {
    const n = document.createElement(tag);
    if (classe) n.className = classe;
    if (texte !== undefined) n.textContent = texte;
    return n;
  }

  // Construit la carte d'une audience dans l'agenda
  function carteAudience(a, idNouveau) {
    const n = joursRestants(a.date);
    const d = versDate(a.date);

    const li = creer('li', 'audience' + (n < 0 ? ' is-past' : '') + (a.id === idNouveau ? ' is-new' : ''));

    // Bloc date (jour + mois)
    const bloc = creer('div', 'audience-date');
    bloc.appendChild(creer('span', 'audience-jour', d.toLocaleDateString('ar-EG', { day: 'numeric' })));
    bloc.appendChild(creer('span', 'audience-mois', d.toLocaleDateString('ar-EG', { month: 'short' })));
    li.appendChild(bloc);

    // Contenu
    const corps = creer('div', 'audience-corps');
    const entete = creer('div', 'audience-entete');
    entete.appendChild(creer('strong', null,
      'قضية ' + enChiffresArabes(a.numero) + (a.annee ? ' لسنة ' + enChiffresArabes(a.annee) : '')));
    if (n === 0) entete.appendChild(creer('span', 'badge badge-today', 'النهارده'));
    else if (n === 1) entete.appendChild(creer('span', 'badge badge-tomorrow', 'بكرة'));
    else if (n < 0) entete.appendChild(creer('span', 'badge badge-past', 'فاتت'));
    corps.appendChild(entete);

    const lieu = [a.tribunal, a.circuit].filter(Boolean).map(enChiffresArabes).join(' · ');
    if (lieu) corps.appendChild(creer('p', 'audience-lieu', lieu));

    const infos = d.toLocaleDateString('ar-EG', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }) +
      (n > 1 ? ' — ' + texteDelai(n) : '');
    corps.appendChild(creer('p', 'audience-infos', infos));

    if (a.client) corps.appendChild(creer('p', 'audience-client', 'الموكل: ' + a.client));
    if (a.decision) corps.appendChild(creer('p', 'audience-decision', 'القرار: ' + enChiffresArabes(a.decision)));
    li.appendChild(corps);

    // Suppression
    const suppr = creer('button', 'audience-suppr', '×');
    suppr.type = 'button';
    suppr.setAttribute('aria-label', 'امسح الجلسة');
    suppr.addEventListener('click', function () {
      if (!confirm('تمسح الجلسة دي من الأجندة؟')) return;
      sauverAudiences(lireAudiences().filter(function (x) { return x.id !== a.id; }));
      afficherAgenda();
    });
    li.appendChild(suppr);

    return li;
  }

  // Affiche l'agenda : audiences à venir (date croissante), puis audiences passées
  function afficherAgenda(listeForcee, idNouveau) {
    const liste = listeForcee || lireAudiences();
    el.liste.textContent = '';

    const aVenir = liste.filter(function (a) { return joursRestants(a.date) >= 0; })
      .sort(function (x, y) { return x.date.localeCompare(y.date); });
    const passees = liste.filter(function (a) { return joursRestants(a.date) < 0; })
      .sort(function (x, y) { return y.date.localeCompare(x.date); });

    aVenir.forEach(function (a) { el.liste.appendChild(carteAudience(a, idNouveau)); });
    if (passees.length) {
      el.liste.appendChild(creer('li', 'agenda-separateur', 'جلسات فاتت'));
      passees.forEach(function (a) { el.liste.appendChild(carteAudience(a, idNouveau)); });
    }

    el.vide.hidden = liste.length > 0;
    el.compteur.textContent = liste.length ? enChiffresArabes(aVenir.length) + ' جلسة جاية' : '';

    afficherRole(liste);
    afficherApercus(aVenir);
  }

  /* ---------------------------------------------------------
     8. Rôle du jour (« رول النهارده »)
     --------------------------------------------------------- */

  // Libellé du numéro d'affaire : « ١٥٤٣ لسنة ٢٠٢٤ »
  function libelleAffaire(a) {
    return enChiffresArabes(a.numero) + (a.annee ? ' لسنة ' + enChiffresArabes(a.annee) : '');
  }

  // Cellule de tableau ; data-label sert à l'affichage en blocs sur mobile
  function cellule(texte, etiquette, classe) {
    const td = creer('td', classe || null, texte || '—');
    if (etiquette) td.setAttribute('data-label', etiquette);
    return td;
  }

  // Remplit le rôle avec les audiences du jour, triées par tribunal puis circuit
  // (l'ordre dans lequel l'avocat passe d'une salle à l'autre).
  function afficherRole(liste) {
    const duJour = liste
      .filter(function (a) { return joursRestants(a.date) === 0; })
      .sort(function (x, y) {
        return (x.tribunal || '').localeCompare(y.tribunal || '', 'ar') ||
               (x.circuit || '').localeCompare(y.circuit || '', 'ar');
      });

    el.roleTitre.textContent = 'يوم ' + new Date().toLocaleDateString('ar-EG',
      { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
    el.roleCorps.textContent = '';
    duJour.forEach(function (a, i) {
      const tr = document.createElement('tr');
      tr.appendChild(cellule(enChiffresArabes(i + 1), null, 'role-num'));
      tr.appendChild(cellule(libelleAffaire(a), 'رقم القضية'));
      tr.appendChild(cellule(a.tribunal, 'المحكمة'));
      tr.appendChild(cellule(a.circuit ? enChiffresArabes(a.circuit) : '', 'الدائرة'));
      tr.appendChild(cellule(a.client, 'الموكل'));
      el.roleCorps.appendChild(tr);
    });
    el.roleVide.hidden = duJour.length > 0;
    el.roleTable.hidden = duJour.length === 0;
  }

  el.btnRole.addEventListener('click', function () {
    const ouvrir = el.role.hidden;
    el.role.hidden = !ouvrir;
    el.btnRole.setAttribute('aria-expanded', String(ouvrir));
    if (ouvrir) el.role.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  });

  // L'impression n'affiche que le rôle (voir @media print dans demo.html)
  el.btnImprimer.addEventListener('click', function () {
    window.print();
  });

  /* ---------------------------------------------------------
     9. Aperçus WhatsApp (maquettes : aucun message n'est envoyé)
     --------------------------------------------------------- */

  function formatLong(d) {
    return d.toLocaleDateString('ar-EG', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
  }

  // Contenu d'une bulle : titre en gras (facultatif), texte, heure
  function remplirBulle(bulle, titre, texte, heure) {
    bulle.textContent = '';
    if (titre) bulle.appendChild(creer('strong', null, titre));
    bulle.appendChild(creer('p', null, texte));
    bulle.appendChild(creer('span', 'wa-heure', heure));
  }

  // Remplit la liste des audiences à venir et affiche l'aperçu de celle choisie
  function afficherApercus(aVenir) {
    el.apercuVide.hidden = aVenir.length > 0;
    el.apercuContenu.hidden = aVenir.length === 0;
    if (!aVenir.length) return;

    const precedent = el.apercuChoix.value;
    el.apercuChoix.textContent = '';
    aVenir.forEach(function (a) {
      const o = document.createElement('option');
      o.value = a.id;
      o.textContent = 'قضية ' + libelleAffaire(a) + ' — ' +
        versDate(a.date).toLocaleDateString('ar-EG', { day: 'numeric', month: 'long' });
      el.apercuChoix.appendChild(o);
    });
    if (aVenir.some(function (a) { return a.id === precedent; })) el.apercuChoix.value = precedent;

    const a = aVenir.find(function (x) { return x.id === el.apercuChoix.value; }) || aVenir[0];
    majApercu(a);
  }

  function majApercu(a) {
    const jourAudience = versDate(a.date);
    const veille = new Date(jourAudience.getFullYear(), jourAudience.getMonth(), jourAudience.getDate() - 1);
    const heure = '٨:٠٠ م';  // rappel envoyé la veille à 20 h
    const libelleVeille = veille.toLocaleDateString('ar-EG', { weekday: 'long', day: 'numeric', month: 'long' });

    // --- Message à l'avocat ---
    const lignes = ['بكرة ' + formatLong(jourAudience) + ' عندك جلسة:', 'قضية ' + libelleAffaire(a)];
    const lieu = [a.tribunal, a.circuit].filter(Boolean).map(enChiffresArabes).join(' — ');
    if (lieu) lignes.push(lieu);
    if (a.client) lignes.push('الموكل: ' + a.client);
    if (a.decision) lignes.push('آخر قرار: ' + enChiffresArabes(a.decision));
    el.waJourAvocat.textContent = libelleVeille;
    remplirBulle(el.waBulleAvocat, 'تذكير من جلسة', lignes.join('\n'), heure);

    // --- Message au client ---
    el.waClientNom.textContent = a.client ? 'إلى: ' + a.client : 'إلى: الموكل';
    el.waJourClient.textContent = libelleVeille;
    remplirBulle(el.waBulleClient, null,
      'موعد جلستك القادمة يوم ' + formatLong(jourAudience) + ' — أُرسلت عبر جلسة', heure);
  }

  el.apercuChoix.addEventListener('change', function () {
    const a = lireAudiences().find(function (x) { return x.id === el.apercuChoix.value; });
    if (a) majApercu(a);
  });

  /* ---------------------------------------------------------
     10. Effacement des données de démo
     ---------------------------------------------------------
     On supprime uniquement les clés qui commencent par « galsa_ »
     (agenda + liste d'attente) et non tout localStorage : sur GitHub
     Pages, plusieurs sites partagent le même domaine *.github.io.
     --------------------------------------------------------- */

  function effacerDonneesGalsa() {
    try {
      const cles = [];
      for (let i = 0; i < localStorage.length; i++) {
        const cle = localStorage.key(i);
        if (cle && cle.indexOf('galsa_') === 0) cles.push(cle);
      }
      cles.forEach(function (cle) { localStorage.removeItem(cle); });
    } catch (e) { /* stockage indisponible : rien à effacer */ }
  }

  function basculerConfirmation(ouvrir) {
    el.confirmReset.hidden = !ouvrir;
    el.btnReset.setAttribute('aria-expanded', String(ouvrir));
    if (ouvrir) {
      el.resetOk.hidden = true;
      el.btnResetNon.focus();   // le choix sans risque reçoit le focus
    }
  }

  el.btnReset.addEventListener('click', function () { basculerConfirmation(el.confirmReset.hidden); });
  el.btnResetNon.addEventListener('click', function () { basculerConfirmation(false); el.btnReset.focus(); });

  el.btnResetOui.addEventListener('click', function () {
    effacerDonneesGalsa();
    basculerConfirmation(false);
    el.carte.hidden = true;
    el.statut.hidden = true;
    el.role.hidden = true;
    el.btnRole.setAttribute('aria-expanded', 'false');
    afficherAgenda();
    el.resetOk.hidden = false;
  });

  afficherAgenda();
})();
