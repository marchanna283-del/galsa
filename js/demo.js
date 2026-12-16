/* =========================================================
   Galsa — Script de la page démo (demo.html)

   1. L'avocat colle un SMS du tribunal (ou une note).
   2. On en extrait par expressions régulières (pas d'IA, pas d'API) :
      numéro d'affaire + année, type d'affaire, tribunal (ou parquet),
      circuit (الدائرة), date de la prochaine audience, décision ;
      pour les SMS du parquet : plaignant, adversaire, accusation,
      numéro de demande ; pour les inscriptions : code de suivi.
   3. Le résultat s'affiche dans un formulaire modifiable.
   4. « أضف للأجندة » enregistre l'audience dans localStorage.
   5. L'agenda est affiché trié par date, avec badges « النهارده » / « بكرة ».
   6. « رول النهارده » : rôle du jour imprimable (CSS @media print dans demo.html).
   7. Aperçus WhatsApp : rappel à l'avocat (veille, 20 h) et message au client.
   8. « امسح بيانات الديمو » : efface les données Galsa, confirmation dans la page.

   Toutes les regex sont regroupées dans la section 2 :
   pour gérer un nouveau format de SMS, c'est là qu'il faut agir,
   puis ajouter un cas dans TESTS_VARIANTES_SMS et lancer galsaTester().
   ========================================================= */

// Exemples = les 3 VRAIS formats de SMS des tribunaux égyptiens, ANONYMISÉS
// (faux noms, faux numéros, faux codes : le dépôt est public, ne jamais y mettre
// de vraies données). Seules les dates sont recalculées chaque jour.
// Jetons de date, pour que la démo reste « vivante » quel que soit le jour :
//   {J+n}        → date du jour + n jours, au format jj/mm/aaaa (chiffres occidentaux)
//   {J+n:ar}     → même chose en chiffres arabes (١٥/٠٣/٢٠٢٦)
//   {J+n:court}  → jour et mois sans zéro initial (1/12/2026), comme le format C
//   ajouter :-   → séparateur « - » au lieu de « / » (ex. {J+0:ar:-})
// « attendu » = ce que l'extraction doit trouver (vérifié par galsaTester()).
// Pour la date attendue, « J+n » = date du jour + n jours.
const EXEMPLES_SMS = [
  {
    // FORMAT A : inscription, tribunal de la famille
    titre: 'إشهاد وفاة ووراثة',
    texte: 'تم قيد اشهاد وفاة ووراثة - قيد رقم 1234/2026/ جدول اشهاد وفاة ووراثة/ محرم بك الجزئية لشئون الأسرة، تاريخ الجلسة {J+1}، لمزيد من التفاصيل بالطلب الخاص بكم ABCD1234XY.',
    attendu: {
      numero: '1234', annee: '2026', nature: 'اشهاد وفاة ووراثة',
      tribunal: 'محرم بك الجزئية لشئون الأسرة', date: 'J+1', codeDemande: 'ABCD1234XY'
    }
  },
  {
    // FORMAT B : inscription, tribunal de la famille
    titre: 'حبس نفقة',
    texte: 'تم قيد حبس نظير متجمد نفقة رقم 5678/2026/ جدول اسرة حبس/المنتزه الجزئية لشئون الأسرة، تاريخ الجلسة {J+12}، لمزيد من التفاصيل بالطلب الخاص بكم EFGH5678ZW.',
    attendu: {
      numero: '5678', annee: '2026', nature: 'حبس نظير متجمد نفقة',
      tribunal: 'المنتزه الجزئية لشئون الأسرة', date: 'J+12', codeDemande: 'EFGH5678ZW'
    }
  },
  {
    // FORMAT C : affaire pénale, parquet
    titre: 'جنحة (نيابة)',
    texte: 'طلب رقم 12345678 قضية رقم 9876/2026/ جنح شاكي/فلان الفلاني ضد/علان العلاني تهمة/اصابة خطا جلسة {J+0:court} نيابة محرم بك الجزئية',
    attendu: {
      numero: '9876', annee: '2026', nature: 'جنح', tribunal: 'نيابة محرم بك الجزئية', date: 'J+0',
      plaignant: 'فلان الفلاني', adversaire: 'علان العلاني', accusation: 'اصابة خطا',
      numeroDemande: '12345678', client: 'فلان الفلاني'
    }
  }
];

// Variantes des mêmes formats (dates fixes) : chiffres arabes, ordre inverse
// « 2026/1234 », espaces irréguliers, « / » entourés d'espaces, virgule latine.
const TESTS_VARIANTES_SMS = [
  {
    nom: 'A en chiffres arabes',
    texte: 'تم قيد اشهاد وفاة ووراثة - قيد رقم ١٢٣٤/٢٠٢٦/ جدول اشهاد وفاة ووراثة/ محرم بك الجزئية لشئون الأسرة، تاريخ الجلسة ٢٥/١١/٢٠٢٦، لمزيد من التفاصيل بالطلب الخاص بكم ABCD1234XY.',
    attendu: {
      numero: '1234', annee: '2026', nature: 'اشهاد وفاة ووراثة',
      tribunal: 'محرم بك الجزئية لشئون الأسرة', date: '2026-11-25', codeDemande: 'ABCD1234XY'
    }
  },
  {
    nom: 'B ordre inverse et espaces irréguliers',
    texte: 'تم  قيد   حبس نظير متجمد نفقة  رقم 2026 / 5678 /جدول اسرة حبس /  المنتزه الجزئية لشئون الأسرة ،تاريخ الجلسة  17/12/2026 ، لمزيد من التفاصيل بالطلب الخاص بكم  EFGH5678ZW .',
    attendu: {
      numero: '5678', annee: '2026', nature: 'حبس نظير متجمد نفقة',
      tribunal: 'المنتزه الجزئية لشئون الأسرة', date: '2026-12-17', codeDemande: 'EFGH5678ZW'
    }
  },
  {
    nom: 'C original (date sans zéros)',
    texte: 'طلب رقم 12345678 قضية رقم 9876/2026/ جنح شاكي/فلان الفلاني ضد/علان العلاني تهمة/اصابة خطا جلسة 1/12/2026 نيابة محرم بك الجزئية',
    attendu: {
      numero: '9876', annee: '2026', nature: 'جنح', tribunal: 'نيابة محرم بك الجزئية', date: '2026-12-01',
      plaignant: 'فلان الفلاني', adversaire: 'علان العلاني', accusation: 'اصابة خطا',
      numeroDemande: '12345678', client: 'فلان الفلاني'
    }
  },
  {
    nom: 'C chiffres arabes, ordre inverse, « / » espacés',
    texte: 'طلب رقم ١٢٣٤٥٦٧٨  قضية رقم ٢٠٢٦/٩٨٧٦ / جنح  شاكي / فلان الفلاني  ضد / علان العلاني تهمة / اصابة خطا  جلسة ١/١٢/٢٠٢٦  نيابة محرم بك الجزئية ',
    attendu: {
      numero: '9876', annee: '2026', nature: 'جنح', tribunal: 'نيابة محرم بك الجزئية', date: '2026-12-01',
      plaignant: 'فلان الفلاني', adversaire: 'علان العلاني', accusation: 'اصابة خطا',
      numeroDemande: '12345678', client: 'فلان الفلاني'
    }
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
      .replace(/[\u200b-\u200f\u202a-\u202e\u2066-\u2069\ufeff]/g, '')  // marques de direction, espaces invisibles
      .replace(/[／∕⁄]/g, '/')           // barres obliques « exotiques » → « / »
      .replace(/\r\n?/g, '\n')
      .replace(/[ \t\u00a0\u2000-\u200a\u202f\u205f\u3000]+/g, ' ');  // espaces multiples ou insécables → un seul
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

  // --- Numéro d'affaire et année, séparés par « / », dans les deux ordres ---
  // SMS réels : « قيد رقم 1234/2026/ جدول », « قضية رقم 9876/2026/ جنح »,
  // mais aussi « رقم 2026/1234 ». Groupes 1 et 2 = les deux nombres ;
  // l'année est celui qui ressemble à ANNEE (4 chiffres commençant par 20).
  // Essayé AVANT MOTIFS_AFFAIRE ; ignoré si aucun des deux n'est une année.
  const MOTIF_AFFAIRE_BARRE = /(?:القضي[ةه]|قضي[ةه]|الدعو[ىي]|دعو[ىي]|قيد|رقم)\s*(?:رقم)?\s*[:\-]?\s*(\d{1,8})\s*\/\s*(\d{1,8})(?![\/\-.]?\d)/;
  const ANNEE = /^20\d{2}$/;

  // --- Numéro d'affaire et année (formats classiques) ---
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
    // SMS d'inscription (formats A et B) : le tribunal suit « جدول .../ »
    // et s'arrête à la virgule arabe « ، » :
    // « جدول اشهاد وفاة ووراثة/ محرم بك الجزئية لشئون الأسرة، »
    /جدول[^\/\n]{0,60}\/\s*([^\n،,؛\/]{2,80}?)\s*(?=[\n،,؛.]|$)/,
    // SMS du parquet (format C) : « ... نيابة محرم بك الجزئية » en fin de message
    // (on exclut « النيابة » grâce au [^lettre] devant)
    /(?:^|[^ء-ي])(نياب[ةه]\s+[^\n،,؛.:\/\d]{2,60}?)(?=\s*(?:[\n،,؛.:\/\d]|$))/,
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

  // --- Type d'affaire (نوع القضية) ---
  // Groupe 1 = le type
  const MOTIFS_NATURE = [
    // Formats A et B : le texte entre « تم قيد » et « رقم »
    // « تم قيد اشهاد وفاة ووراثة - قيد رقم » → « اشهاد وفاة ووراثة »
    // « تم قيد حبس نظير متجمد نفقة رقم »     → « حبس نظير متجمد نفقة »
    /تم\s*قيد\s+([^\n،,؛\d\/]+?)\s*(?:[-–]\s*)?(?:قيد\s*)?رقم/,
    // Format C : le mot (ou les 2 mots) après « رقم 9876/2026/ » → « جنح »
    // (on s'arrête avant « شاكي/ », « ضد/ »… et on ignore « جدول »)
    /(?:رقم|قضي[ةه])\s*\d+\s*\/\s*\d+\s*\/\s*(?!جدول)([ء-ي]+(?:\s+(?!(?:ال)?(?:شاكي|ضد|تهم|متهم|جلس|نياب|محكم|جدول))[ء-ي]+)?)/
  ];

  // --- Parties et accusation (format C, parquet) ---
  // « شاكي/فلان الفلاني ضد/علان العلاني تهمة/اصابة خطا جلسة 1/12/2026 »
  // Chaque valeur s'arrête au mot-clé suivant, à une ponctuation ou à la fin.
  const FIN_VALEUR_PENALE = '(?=\\s*(?:(?:ال)?شاكي[ةه]?|ضد|(?:ال)?تهم[ةه]|ب?جلس[ةه]|نياب[ةه])(?![ء-ي])|\\s*[\\n،,؛\\/\\d]|\\s*$)';
  const MOTIF_PLAIGNANT = new RegExp('(?:^|[^ء-ي])(?:ال)?شاكي[ةه]?\\s*[:\\/]\\s*([^\\n،,؛\\/\\d]+?)' + FIN_VALEUR_PENALE);
  const MOTIF_ADVERSAIRE = new RegExp('(?:^|[^ء-ي])ضد\\s*[:\\/]\\s*([^\\n،,؛\\/\\d]+?)' + FIN_VALEUR_PENALE);
  const MOTIF_ACCUSATION = new RegExp('(?:^|[^ء-ي])(?:ال)?تهم[ةه]\\s*[:\\/]\\s*([^\\n،,؛\\/\\d]+?)' + FIN_VALEUR_PENALE);

  // --- Numéro de demande (« طلب رقم 12345678 », format C) ---
  const MOTIF_NUMERO_DEMANDE = /(?:^|[^ء-ي])طلب\s*رقم\s*[:\-]?\s*(\d{4,12})(?!\d)/;

  // --- Code de suivi de la demande (« بالطلب الخاص بكم ABCD1234XY », formats A et B) ---
  const MOTIFS_CODE_DEMANDE = [
    /(?:الطلب\s+الخاص\s+بكم|كود(?:\s+الطلب)?)\s*[:\-]?\s*([A-Za-z0-9]{6,20})(?![A-Za-z0-9])/,
    // Repli : un mot latin isolé qui mélange lettres et chiffres
    /(?:^|[^A-Za-z0-9])((?=[A-Za-z0-9]*[A-Za-z])(?=[A-Za-z0-9]*\d)[A-Za-z0-9]{6,20})(?![A-Za-z0-9])/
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
    return s.replace(/\s+/g, ' ').replace(/^[\s\-–:،,.\/]+|[\s\-–:،,.\/]+$/g, '');
  }

  // Construit une date ISO (aaaa-mm-jj) si la date existe vraiment, sinon null
  function dateISO(annee, mois, jour) {
    if (annee < 100) annee += 2000;
    const d = new Date(annee, mois - 1, jour);
    if (d.getFullYear() !== annee || d.getMonth() !== mois - 1 || d.getDate() !== jour) return null;
    return annee + '-' + String(mois).padStart(2, '0') + '-' + String(jour).padStart(2, '0');
  }

  function extraireAffaire(texte) {
    // 1. « رقم 1234/2026 » ou « رقم 2026/1234 » : l'année est le nombre en 20xx
    const b = texte.match(MOTIF_AFFAIRE_BARRE);
    if (b) {
      if (ANNEE.test(b[2])) return { numero: b[1], annee: b[2] };
      if (ANNEE.test(b[1])) return { numero: b[2], annee: b[1] };
    }
    // 2. Formats classiques (« رقم 1543 لسنة 2024 »…)
    const m = premierMatch(MOTIFS_AFFAIRE, texte);
    if (!m) return { numero: '', annee: '' };
    // Ordre inverse sans mot-clé (« 2026/1234 ») : on remet l'année à sa place
    if (ANNEE.test(m[1]) && !ANNEE.test(m[2]) && !m[3]) return { numero: m[2], annee: m[1] };
    return { numero: m[1], annee: m[2] + (m[3] ? ' ق' : '') };
  }

  // Renvoie le groupe 1 nettoyé du premier motif qui trouve quelque chose
  function premierGroupe(motifs, texte) {
    const m = premierMatch(motifs, texte);
    return m ? nettoyer(m[1]) : '';
  }

  function extraireNature(texte) {
    return premierGroupe(MOTIFS_NATURE, texte);
  }

  function extraireCodeDemande(texte) {
    return premierGroupe(MOTIFS_CODE_DEMANDE, texte).toUpperCase();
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
    const plaignant = premierGroupe([MOTIF_PLAIGNANT], texte);
    return {
      numero: affaire.numero,
      annee: affaire.annee,
      nature: extraireNature(texte),
      tribunal: extraireTribunal(texte),
      circuit: extraireCircuit(texte),
      date: extraireDate(texte),
      decision: extraireDecision(texte),
      // Format C (parquet) uniquement
      plaignant: plaignant,
      adversaire: premierGroupe([MOTIF_ADVERSAIRE], texte),
      accusation: premierGroupe([MOTIF_ACCUSATION], texte),
      numeroDemande: premierGroupe([MOTIF_NUMERO_DEMANDE], texte),
      // Formats A et B
      codeDemande: extraireCodeDemande(texte),
      // Le plaignant pré-remplit « الموكل » (modifiable dans le formulaire)
      client: plaignant
    };
  }

  // Exposé pour les tests dans la console du navigateur : galsaExtraire('...')
  window.galsaExtraire = extraire;

  /* ---------------------------------------------------------
     4. Exemples : remplacement des jetons {J+n}
     --------------------------------------------------------- */

  // Date du jour + n jours (objet Date local)
  function dansNJours(n) {
    const d = new Date();
    d.setDate(d.getDate() + n);
    return d;
  }

  // Options après « : » (dans n'importe quel ordre) : ar, court, -
  function remplacerJetons(texte) {
    return texte.replace(/\{J\+(\d+)((?::(?:ar|court|-))*)\}/g, function (_, n, options) {
      const opts = options.split(':');
      const d = dansNJours(parseInt(n, 10));
      const sep = opts.indexOf('-') !== -1 ? '-' : '/';
      const court = opts.indexOf('court') !== -1;
      const deux = function (x) { return court ? String(x) : String(x).padStart(2, '0'); };
      const s = deux(d.getDate()) + sep + deux(d.getMonth() + 1) + sep + d.getFullYear();
      return opts.indexOf('ar') !== -1 ? enChiffresArabes(s) : s;
    });
  }

  /* ---------------------------------------------------------
     4 bis. Tests de l'extraction sur les vrais formats de SMS
     ---------------------------------------------------------
     galsaTester() vérifie que chaque exemple (EXEMPLES_SMS) et chaque
     variante (TESTS_VARIANTES_SMS) donne exactement les champs attendus.
     Les champs non cités dans « attendu » doivent être VIDES (sauf circuit
     et décision, absents des SMS réels mais non vérifiés).
     Lancer : console du navigateur → galsaTester(), ou ouvrir demo.html?tests
     --------------------------------------------------------- */

  const CHAMPS_TESTES = ['numero', 'annee', 'nature', 'tribunal', 'date', 'plaignant',
    'adversaire', 'accusation', 'numeroDemande', 'codeDemande', 'client'];

  // « J+n » → date ISO du jour + n jours ; une date ISO reste telle quelle
  function dateAttendue(valeur) {
    const m = /^J\+(\d+)$/.exec(valeur || '');
    if (!m) return valeur || '';
    const d = dansNJours(parseInt(m[1], 10));
    return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
  }

  function tester() {
    const cas = EXEMPLES_SMS.map(function (ex) {
      return { nom: 'Exemple « ' + ex.titre + ' »', texte: remplacerJetons(ex.texte), attendu: ex.attendu };
    }).concat(TESTS_VARIANTES_SMS);

    let echecs = 0;
    cas.forEach(function (c) {
      const r = extraire(c.texte);
      const erreurs = [];
      CHAMPS_TESTES.forEach(function (champ) {
        const attendu = champ === 'date' ? dateAttendue(c.attendu.date) : (c.attendu[champ] || '');
        if (r[champ] !== attendu) erreurs.push(champ + ' : obtenu « ' + r[champ] + ' », attendu « ' + attendu + ' »');
      });
      if (erreurs.length) {
        echecs++;
        console.error('✗ ' + c.nom + '\n  ' + erreurs.join('\n  '));
      } else {
        console.log('✓ ' + c.nom);
      }
    });
    console.log(echecs ? echecs + ' test(s) en échec sur ' + cas.length : 'Tous les tests passent (' + cas.length + ')');
    return echecs === 0;
  }

  window.galsaTester = tester;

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
    blocParties: document.getElementById('bloc-parties'),
    // Champs personnalisés (page الإعدادات, js/base.js) et tableau ordinateur
    champsPerso: document.getElementById('champs-perso-jalsa'),
    filtresPerso: document.getElementById('filtres-perso-jalsat'),
    table: document.getElementById('table-audiences'),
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
    // Notification de test
    btnNotif: document.getElementById('btn-notif'),
    notifStatut: document.getElementById('notif-statut'),
    // Effacement des données
    btnReset: document.getElementById('btn-reset'),
    confirmReset: document.getElementById('confirm-reset'),
    btnResetOui: document.getElementById('btn-reset-oui'),
    btnResetNon: document.getElementById('btn-reset-non'),
    resetOk: document.getElementById('reset-ok')
  };

  // Champs principaux du formulaire : signalés en pointillés s'ils sont vides
  const CHAMPS = ['numero', 'annee', 'tribunal', 'circuit', 'date', 'decision'];
  // Champs complémentaires (selon le format du SMS) : jamais signalés comme manquants
  const CHAMPS_FACULTATIFS = ['nature', 'plaignant', 'adversaire', 'accusation', 'numeroDemande', 'codeDemande', 'client'];
  const CHAMPS_PARTIES = ['plaignant', 'adversaire', 'accusation'];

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
    // Complément : type d'affaire, parties (format C), numéro / code de demande.
    // « الموكل » est pré-rempli par le plaignant quand il existe (modifiable).
    CHAMPS_FACULTATIFS.forEach(function (nom) {
      el.form.elements[nom].value = donnees[nom] || '';
    });
    // Le bloc « أطراف القضية » n'apparaît que si le SMS cite des parties
    el.blocParties.hidden = !CHAMPS_PARTIES.some(function (nom) { return donnees[nom]; });
    el.champsPerso.innerHTML = Galsa.htmlChampsFormulaire('audiences', donnees, 'f-x-');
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
      afficherStatut('partiel', 'طلّعنا جزء من البيانات. ناقص: ' + manquants.join('، ') + '. كمّلها بإيدك.');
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
    if (e.target.classList && CHAMPS.indexOf(e.target.name) !== -1) e.target.classList.toggle('is-missing', !e.target.value);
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
    CHAMPS_FACULTATIFS.forEach(function (nom) { audience[nom] = normaliser(f[nom].value).trim(); });
    audience.codeDemande = audience.codeDemande.toUpperCase();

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

    // Champs personnalisés des جلسات
    const cp = Galsa.lireChampsFormulaire(el.champsPerso, 'audiences', null);
    if (cp.erreur) {
      el.erreurForm.textContent = cp.erreur;
      el.erreurForm.hidden = false;
      cp.focus.focus();
      return;
    }
    if (Object.keys(cp.extra).length) audience.extra = cp.extra;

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

    const lieu = [a.nature, a.tribunal, a.circuit].filter(Boolean).map(enChiffresArabes).join(' · ');
    if (lieu) corps.appendChild(creer('p', 'audience-lieu', lieu));

    // Format C : « فلان ضد علان · اصابة خطا »
    const parties = [a.plaignant, a.adversaire].filter(Boolean).join(' ضد ');
    const penal = [parties, a.accusation ? 'تهمة: ' + a.accusation : ''].filter(Boolean).join(' · ');
    if (penal) corps.appendChild(creer('p', 'audience-client', penal));

    const infos = d.toLocaleDateString('ar-EG', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }) +
      (n > 1 ? ' · ' + texteDelai(n) : '');
    corps.appendChild(creer('p', 'audience-infos', infos));

    if (a.client) corps.appendChild(creer('p', 'audience-client', 'الموكل: ' + a.client));
    if (a.decision) corps.appendChild(creer('p', 'audience-decision', 'القرار: ' + enChiffresArabes(a.decision)));

    // Références de suivi (le code reste en caractères latins)
    const refs = [];
    if (a.numeroDemande) refs.push('رقم الطلب: ' + enChiffresArabes(a.numeroDemande));
    if (a.codeDemande) refs.push('كود الطلب: ' + a.codeDemande);
    if (refs.length) corps.appendChild(creer('p', 'audience-infos', refs.join(' · ')));
    const perso = texteChampsPerso(a);
    if (perso) corps.appendChild(creer('p', 'audience-infos', perso));
    li.appendChild(corps);

    // Suppression : confirmation DANS la page (même style que « امسح بيانات الديمو »),
    // jamais la boîte de dialogue du navigateur
    const suppr = creer('button', 'audience-suppr', '×');
    suppr.type = 'button';
    suppr.setAttribute('aria-label', 'امسح الجلسة');
    suppr.setAttribute('aria-expanded', 'false');
    li.appendChild(suppr);

    const confirmation = creer('div', 'confirm audience-confirm');
    confirmation.hidden = true;
    confirmation.id = 'confirm-' + a.id;
    suppr.setAttribute('aria-controls', confirmation.id);
    confirmation.appendChild(creer('p', null, 'تمسح الجلسة دي من الأجندة؟'));
    const boutons = creer('div', 'confirm-boutons');
    const oui = creer('button', 'btn btn-danger', 'أيوه، امسح');
    const non = creer('button', 'btn btn-outline', 'لأ، رجوع');
    oui.type = non.type = 'button';
    boutons.appendChild(oui);
    boutons.appendChild(non);
    confirmation.appendChild(boutons);
    li.appendChild(confirmation);

    function basculer(ouvrir) {
      // Une seule confirmation ouverte à la fois dans l'agenda
      if (ouvrir) fermerConfirmationsAudiences();
      confirmation.hidden = !ouvrir;
      suppr.setAttribute('aria-expanded', String(ouvrir));
      if (ouvrir) non.focus();   // le choix sans risque reçoit le focus
    }
    suppr.addEventListener('click', function () { basculer(confirmation.hidden); });
    non.addEventListener('click', function () { basculer(false); suppr.focus(); });
    oui.addEventListener('click', function () {
      sauverAudiences(lireAudiences().filter(function (x) { return x.id !== a.id; }));
      afficherAgenda();
    });

    return li;
  }

  // Ferme toutes les confirmations de suppression ouvertes dans l'agenda
  function fermerConfirmationsAudiences() {
    el.liste.querySelectorAll('.audience-confirm').forEach(function (c) { c.hidden = true; });
    el.liste.querySelectorAll('.audience-suppr').forEach(function (b) { b.setAttribute('aria-expanded', 'false'); });
  }

  /* --- Champs personnalisés des جلسات (définis dans الإعدادات) --- */
  let champsPerso = Galsa.lireChamps();
  const filtresPerso = {};   // { idChamp: valeur } (champs « قائمة اختيارات »)

  // « رقم الملف: ١٢ · الخصم: علان » (champs visibles et remplis)
  function texteChampsPerso(a) {
    return Galsa.lignesChamps(a, 'audiences', champsPerso).map(function (l) { return l[0] + ': ' + l[1]; }).join(' · ');
  }

  function remplirFiltresPerso() {
    const listes = Galsa.champsDe('audiences', false, champsPerso).filter(function (c) { return c.type === 'liste'; });
    Object.keys(filtresPerso).forEach(function (id) { if (!listes.some(function (c) { return c.id === id; })) delete filtresPerso[id]; });
    el.filtresPerso.hidden = !listes.length;
    el.filtresPerso.innerHTML = listes.map(function (c) {
      return '<select class="form-control" data-filtre-perso="' + Galsa.echapper(c.id) + '" aria-label="' + Galsa.echapper('اعرض حسب ' + c.nom) + '">' +
        '<option value="">' + Galsa.echapper(c.nom + ': الكل') + '</option>' +
        (c.options || []).map(function (o) { return '<option' + (filtresPerso[c.id] === o ? ' selected' : '') + '>' + Galsa.echapper(o) + '</option>'; }).join('') + '</select>';
    }).join('');
  }
  el.filtresPerso.addEventListener('change', function (e) {
    if (!e.target.dataset.filtrePerso) return;
    filtresPerso[e.target.dataset.filtrePerso] = e.target.value;
    afficherAgenda();
  });
  window.addEventListener('storage', function (e) {
    if (e.key === Galsa.CLE_CHAMPS) { champsPerso = Galsa.lireChamps(); afficherAgenda(); }
  });

  /* --- Ordinateur (plus de 1024 px) : agenda en vrai tableau ---
     Une ligne par جلسة (+ une ligne de confirmation de suppression),
     colonnes des champs personnalisés visibles, en-têtes fixes (CSS). */
  const ECRAN_LARGE = window.matchMedia('(min-width: 1025px)');
  ECRAN_LARGE.addEventListener('change', function () { afficherAgenda(); });

  function htmlLigneTableau(a, idNouveau, colonnes) {
    const e = Galsa.echapper;
    const n = joursRestants(a.date);
    const d = versDate(a.date);
    const badge = n === 0 ? ' <span class="badge badge-today">النهارده</span>' : (n === 1 ? ' <span class="badge badge-tomorrow">بكرة</span>' : '');
    const parties = [a.plaignant, a.adversaire].filter(Boolean).join(' ضد ');
    const refs = [a.numeroDemande ? enChiffresArabes(a.numeroDemande) : '', a.codeDemande || ''].filter(Boolean).join(' · ');
    const cellules = [
      '<strong>' + e(d.toLocaleDateString('ar-EG', { day: 'numeric', month: 'short' })) + '</strong><small class="cell-sous">' + e(d.toLocaleDateString('ar-EG', { weekday: 'long' })) + '</small>' + badge,
      e(libelleAffaire(a)),
      e(a.nature || '-'),
      e(a.tribunal ? enChiffresArabes(a.tribunal) : '-'),
      e(a.circuit ? enChiffresArabes(a.circuit) : '-'),
      e(a.client || '-'),
      e([parties, a.accusation ? 'تهمة: ' + a.accusation : ''].filter(Boolean).join(' · ') || '-'),
      e(a.decision ? enChiffresArabes(a.decision) : '-'),
      e(refs || '-')
    ].concat(colonnes.map(function (c) { return e(Galsa.texteValeurChamp(c, (a.extra || {})[c.id]) || '-'); }));
    return '<tbody data-id="' + e(a.id) + '" class="' + (n < 0 ? 'is-past' : '') + (a.id === idNouveau ? ' is-new' : '') + '">' +
      '<tr>' + cellules.map(function (c) { return '<td>' + c + '</td>'; }).join('') +
      '<td><button type="button" class="audience-suppr" data-action="supprimer" aria-label="امسح الجلسة" aria-expanded="false" aria-controls="confirm-t-' + e(a.id) + '">×</button></td></tr>' +
      '<tr class="ligne-confirm" hidden><td colspan="' + (cellules.length + 1) + '"><div class="confirm" id="confirm-t-' + e(a.id) + '"><p>تمسح الجلسة دي من الأجندة؟</p>' +
      '<div class="confirm-boutons"><button type="button" class="btn btn-danger" data-action="oui">أيوه، امسح</button>' +
      '<button type="button" class="btn btn-outline" data-action="non">لأ، رجوع</button></div></div></td></tr></tbody>';
  }

  function afficherTableau(aVenir, passees, idNouveau) {
    const colonnes = Galsa.champsDe('audiences', false, champsPerso);
    const entetes = ['الميعاد', 'القضية', 'النوع', 'المحكمة', 'الدائرة', 'الموكل', 'الأطراف', 'القرار', 'رقم / كود الطلب']
      .concat(colonnes.map(function (c) { return c.nom; }));
    const nbCol = entetes.length + 1;
    let h = '<thead><tr>' + entetes.map(function (t) { return '<th scope="col">' + Galsa.echapper(t) + '</th>'; }).join('') +
      '<th scope="col"><span class="sr-only">مسح</span></th></tr></thead>';
    h += aVenir.map(function (a) { return htmlLigneTableau(a, idNouveau, colonnes); }).join('');
    if (passees.length) {
      h += '<tbody><tr class="ligne-separateur"><th colspan="' + nbCol + '" scope="rowgroup">جلسات فاتت</th></tr></tbody>';
      h += passees.map(function (a) { return htmlLigneTableau(a, idNouveau, colonnes); }).join('');
    }
    el.table.innerHTML = h;
  }

  el.table.addEventListener('click', function (e) {
    const b = e.target.closest('[data-action]');
    const groupe = b && b.closest('tbody[data-id]');
    if (!groupe) return;
    const ligne = groupe.querySelector('.ligne-confirm');
    const suppr = groupe.querySelector('[data-action="supprimer"]');
    if (b.dataset.action === 'supprimer' || b.dataset.action === 'non') {
      const ouvrir = b.dataset.action === 'supprimer' && ligne.hidden;
      el.table.querySelectorAll('.ligne-confirm').forEach(function (l) { l.hidden = true; });
      el.table.querySelectorAll('[data-action="supprimer"]').forEach(function (x) { x.setAttribute('aria-expanded', 'false'); });
      ligne.hidden = !ouvrir;
      suppr.setAttribute('aria-expanded', String(ouvrir));
      if (ouvrir) groupe.querySelector('[data-action="non"]').focus();
      else suppr.focus();
    } else if (b.dataset.action === 'oui') {
      sauverAudiences(lireAudiences().filter(function (x) { return x.id !== groupe.dataset.id; }));
      afficherAgenda();
    }
  });

  // Affiche l'agenda : audiences à venir (date croissante), puis audiences passées
  function afficherAgenda(listeForcee, idNouveau) {
    const toutes = listeForcee || lireAudiences();
    remplirFiltresPerso();
    const filtre = Object.keys(filtresPerso).some(function (k) { return filtresPerso[k]; });
    const liste = filtre ? toutes.filter(function (a) { return Galsa.correspondFiltresChamps(a, filtresPerso); }) : toutes;
    el.liste.textContent = '';

    const aVenir = liste.filter(function (a) { return joursRestants(a.date) >= 0; })
      .sort(function (x, y) { return x.date.localeCompare(y.date); });
    const passees = liste.filter(function (a) { return joursRestants(a.date) < 0; })
      .sort(function (x, y) { return y.date.localeCompare(x.date); });

    const tableau = ECRAN_LARGE.matches && liste.length > 0;
    el.table.hidden = !tableau;
    el.liste.hidden = tableau;
    if (tableau) {
      afficherTableau(aVenir, passees, idNouveau);
    } else {
      el.table.textContent = '';
      aVenir.forEach(function (a) { el.liste.appendChild(carteAudience(a, idNouveau)); });
      if (passees.length) {
        el.liste.appendChild(creer('li', 'agenda-separateur', 'جلسات فاتت'));
        passees.forEach(function (a) { el.liste.appendChild(carteAudience(a, idNouveau)); });
      }
    }

    el.vide.hidden = liste.length > 0;
    if (!liste.length && toutes.length) el.vide.textContent = 'مفيش جلسات بالاختيار ده.';
    else el.vide.textContent = 'لسه مفيش جلسات. جرّب مثال من فوق وأضفه للأجندة.';
    el.compteur.textContent = liste.length ? enChiffresArabes(aVenir.length) + ' جلسة جاية' : '';

    afficherRole(toutes);
    afficherApercus(toutes.filter(function (a) { return joursRestants(a.date) >= 0; }).sort(function (x, y) { return x.date.localeCompare(y.date); }));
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
    const td = creer('td', classe || null, texte || '-');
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
      o.textContent = 'قضية ' + libelleAffaire(a) + ' · ' +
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
    const lignes = ['بكرة ' + formatLong(jourAudience) + ' عندك جلسة:',
      'قضية ' + libelleAffaire(a) + (a.nature ? ' · ' + a.nature : '')];
    const lieu = [a.tribunal, a.circuit].filter(Boolean).map(enChiffresArabes).join(' · ');
    if (lieu) lignes.push(lieu);
    if (a.client) lignes.push('الموكل: ' + a.client);
    if (a.decision) lignes.push('آخر قرار: ' + enChiffresArabes(a.decision));
    el.waJourAvocat.textContent = libelleVeille;
    remplirBulle(el.waBulleAvocat, 'تذكير من جلسة', lignes.join('\n'), heure);

    // --- Message au client ---
    el.waClientNom.textContent = a.client ? 'إلى: ' + a.client : 'إلى: الموكل';
    el.waJourClient.textContent = libelleVeille;
    remplirBulle(el.waBulleClient, null,
      'موعد جلستك القادمة يوم ' + formatLong(jourAudience) + '\nأُرسلت عبر جلسة', heure);
  }

  el.apercuChoix.addEventListener('change', function () {
    const a = lireAudiences().find(function (x) { return x.id === el.apercuChoix.value; });
    if (a) majApercu(a);
  });

  /* ---------------------------------------------------------
     9 bis. Notification de test (« جرّب التنبيه »)
     ---------------------------------------------------------
     Notification LOCALE affichée par le service worker (sw.js) :
     rien n'est envoyé à un serveur. Sur iPhone, les notifications
     n'existent que dans l'application installée (écran d'accueil).
     --------------------------------------------------------- */

  const TITRE_NOTIFICATION = 'تذكير من جلسة';
  // Exemple utilisé si l'agenda est vide (mêmes données fictives que l'exemple « جنحة »)
  const EXEMPLE_NOTIFICATION = 'مثال: بكرة عندك جلسة\nقضية ٩٨٧٦ لسنة ٢٠٢٦ · نيابة محرم بك الجزئية';

  function afficherStatutNotif(type, message) {
    el.notifStatut.className = 'statut statut-' + type;
    el.notifStatut.textContent = message;
    el.notifStatut.hidden = false;
  }

  // Texte de la notification : prochaine audience de l'agenda, sinon l'exemple
  function texteNotification() {
    const prochaine = lireAudiences()
      .filter(function (a) { return a.date && joursRestants(a.date) >= 0; })
      .sort(function (x, y) { return x.date.localeCompare(y.date); })[0];
    if (!prochaine) return EXEMPLE_NOTIFICATION;
    const n = joursRestants(prochaine.date);
    const quand = n === 0 ? 'النهارده' : n === 1 ? 'بكرة'
      : 'يوم ' + versDate(prochaine.date).toLocaleDateString('ar-EG', { weekday: 'long', day: 'numeric', month: 'long' });
    const lieu = [prochaine.tribunal, prochaine.circuit].filter(Boolean).map(enChiffresArabes).join(' · ');
    return 'عندك جلسة ' + quand + '\nقضية ' + libelleAffaire(prochaine) + (lieu ? ' · ' + lieu : '');
  }

  // Service worker prêt, ou null s'il n'existe pas (file://, navigation privée…)
  // après quelques secondes d'attente (1re visite : il peut être en cours d'installation)
  function serviceWorkerPret() {
    if (!('serviceWorker' in navigator)) return Promise.resolve(null);
    return Promise.race([
      navigator.serviceWorker.ready,
      new Promise(function (ok) { setTimeout(function () { ok(null); }, 4000); })
    ]);
  }

  el.btnNotif.addEventListener('click', function () {
    const pwa = window.galsaPWA || {};

    // Pas de notifications : iPhone non installé, ou navigateur trop ancien
    if (!('Notification' in window) || !('serviceWorker' in navigator)) {
      afficherStatutNotif('partiel', pwa.estIOS
        ? 'على الآيفون، لازم تنزّل التطبيق الأول عشان التنبيهات تشتغل'
        : 'المتصفح ده مش بيدعم التنبيهات.');
      return;
    }

    Promise.resolve(Notification.requestPermission())
      .then(function (permission) {
        if (permission !== 'granted') {
          afficherStatutNotif('partiel', permission === 'denied'
            ? 'التنبيهات مقفولة للموقع ده. افتحها من إعدادات المتصفح وجرّب تاني.'
            : 'محتاجين موافقتك عشان نبعتلك التنبيه. دوس «جرّب التنبيه» تاني ووافق.');
          return null;
        }
        return serviceWorkerPret().then(function (reg) {
          if (!reg) {
            afficherStatutNotif('partiel', 'التنبيهات مش متاحة دلوقتي. افتح الموقع من الإنترنت وجرّب تاني.');
            return null;
          }
          return reg.showNotification(TITRE_NOTIFICATION, {
            body: texteNotification(),
            icon: 'assets/icon-192.png',
            badge: 'assets/icon-192.png',
            lang: 'ar',
            dir: 'rtl',
            tag: 'galsa-test'           // une nouvelle notification remplace la précédente
          }).then(function () {
            afficherStatutNotif('succes', 'اتبعت التنبيه ✓ بص على إشعارات الموبايل.');
          });
        });
      })
      .catch(function () {
        afficherStatutNotif('partiel', 'ما قدرناش نبعت التنبيه. جرّب تاني.');
      });
  });

  /* ---------------------------------------------------------
     10. Effacement des données de démo
     ---------------------------------------------------------
     On supprime uniquement les clés qui commencent par « galsa_ »
     (agenda + liste d'attente) et celles du registre des procurations
     (CLES_REGISTRE, anciennes clés de js/mowakelin.js) + la base IndexedDB
     « galsa » du registre, et non tout
     localStorage : sur GitHub Pages, plusieurs sites partagent le même
     domaine *.github.io. Le choix du thème (galsa-theme) est gardé.
     --------------------------------------------------------- */

  const CLES_REGISTRE = ['galsa-clients', 'galsa-procurations', 'galsa-types-procuration', 'galsa-capacite-classeur', 'galsa-hawafez', 'galsa-bureaux'];

  function effacerDonneesGalsa() {
    try {
      const cles = [];
      for (let i = 0; i < localStorage.length; i++) {
        const cle = localStorage.key(i);
        if (cle && cle.indexOf('galsa_') === 0) cles.push(cle);
      }
      CLES_REGISTRE.forEach(function (cle) { cles.push(cle); });
      cles.forEach(function (cle) { localStorage.removeItem(cle); });
    } catch (e) { /* stockage indisponible : rien à effacer */ }
    // Registre des procurations : base IndexedDB « galsa » (voir js/mowakelin.js)
    try { if (window.indexedDB) indexedDB.deleteDatabase('galsa'); } catch (e) { /* rien à effacer */ }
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

  // demo.html?tests : lance les tests d'extraction (résultat dans la console)
  if (/(?:^\?|&)tests(?:&|=|$)/.test(location.search)) tester();
})();
