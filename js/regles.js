/* =========================================================
   Galsa — Règles de délais de recours (utilisées par calcul.js)

   ⚠️ Valeurs reprises du tableau fourni par le porteur de projet,
   PAS ENCORE VALIDÉES ligne par ligne par l'avocat (papa) :
   toutes les règles gardent statut: STATUT_A_VALIDER.
   AUCUN délai ne doit être ajouté s'il ne vient pas de ce tableau.
   Les cases vides ('' ou null) restent vides : on n'invente rien.
   Le tableau lisible par l'avocat est REGLES_A_REMPLIR.md.

   Tant qu'une règle a delaiJours: null, la page affiche
   « قيد المراجعة القانونية » au lieu d'un résultat.

   Champs de chaque règle :
     matiere       type de dossier (texte affiché dans la liste)
     recours       type de recours (texte affiché dans la liste)
     delaiJours    nombre de jours du délai (null = pas encore renseigné)
     pointDeDepart à partir de quoi le délai court ('' = non précisé)
     article       référence légale
     notes         remarques affichées sous le résultat (liste de textes)
     depart        le délai peut-il partir d'une notification (إعلان) ?
                   'toujours' : il part TOUJOURS d'une notification
                                (case « الميعاد بيبدأ من الإعلان؟ » cochée d'office)
                   'possible' : selon le cas, l'avocat coche la case
                   'jamais'   : il part du jugement → la case et le délai
                                de distance ne sont jamais proposés
                                (م. 16 و17 مرافعات)
     statut        "A_VALIDER_PAR_AVOCAT" tant que la règle n'est pas
                   vérifiée, puis "VALIDE" une fois validée par un avocat
   ========================================================= */

// Statuts possibles d'une règle
const STATUT_A_VALIDER = 'A_VALIDER_PAR_AVOCAT';
const STATUT_VALIDE = 'VALIDE';

// Points de départ qui reviennent plusieurs fois
const DEPART_JUGEMENT_OU_213 = 'صدور الحكم (أو إعلانه في الحالات المنصوص عليها في م. 213 مرافعات)';

// ---------- Jeu 1 : droit actuellement en vigueur ----------
const REGLES_ACTUELLES = [
  // --- Pénal ---
  { matiere: 'جنائي', recours: 'معارضة', delaiJours: 10,
    pointDeDepart: 'إعلان الحكم الغيابي',
    article: 'م. 398 إجراءات جنائية',
    notes: ['في الجنح والمخالفات'], depart: 'toujours', statut: STATUT_A_VALIDER },
  { matiere: 'جنائي', recours: 'استئناف', delaiJours: 10,
    pointDeDepart: 'صدور الحكم الحضوري، أو انتهاء ميعاد المعارضة، أو الحكم في المعارضة',
    article: 'م. 406 إجراءات جنائية',
    notes: ['للنيابة العامة 30 يومًا، وفي الجنايات 40 يومًا (القانون 1 لسنة 2024)'], depart: 'jamais', statut: STATUT_A_VALIDER },
  { matiere: 'جنائي', recours: 'معارضة استئنافية', delaiJours: 10,
    pointDeDepart: 'إعلان الحكم الاستئنافي الغيابي',
    article: 'م. 418 إجراءات جنائية',
    notes: [], depart: 'toujours', statut: STATUT_A_VALIDER },
  { matiere: 'جنائي', recours: 'نقض', delaiJours: 60,
    pointDeDepart: 'صدور الحكم الحضوري أو انتهاء ميعاد المعارضة',
    article: 'م. 34 ق. 57 لسنة 1959',
    notes: [], depart: 'jamais', statut: STATUT_A_VALIDER },

  // --- Civil ---
  { matiere: 'مدني', recours: 'استئناف', delaiJours: 40,
    pointDeDepart: DEPART_JUGEMENT_OU_213,
    article: 'م. 227، 213 مرافعات',
    notes: ['المستعجل 15 يومًا'], depart: 'possible', statut: STATUT_A_VALIDER },
  { matiere: 'مدني', recours: 'نقض', delaiJours: 60,
    pointDeDepart: DEPART_JUGEMENT_OU_213,
    article: 'م. 252 مرافعات',
    notes: [], depart: 'possible', statut: STATUT_A_VALIDER },
  { matiere: 'مدني', recours: 'التماس إعادة النظر', delaiJours: 40,
    pointDeDepart: 'صدور الحكم أو ظهور سبب الالتماس',
    article: 'م. 242 مرافعات',
    notes: ['يختلف بدء الميعاد حسب سبب الالتماس (م. 241)'], depart: 'jamais', statut: STATUT_A_VALIDER },

  // --- Statut personnel ---
  { matiere: 'أحوال شخصية', recours: 'استئناف', delaiJours: 40,
    pointDeDepart: DEPART_JUGEMENT_OU_213,
    article: 'م. 227 مرافعات + م. 56 ق. 1 لسنة 2000',
    notes: [], depart: 'possible', statut: STATUT_A_VALIDER },
  { matiere: 'أحوال شخصية', recours: 'نقض', delaiJours: 60,
    pointDeDepart: '',
    article: 'م. 252 مرافعات + م. 63 ق. 1 لسنة 2000',
    notes: ['لا يجوز إلا للنائب العام وبشروط'], depart: 'possible', statut: STATUT_A_VALIDER },

  // --- Commercial ---
  { matiere: 'تجاري', recours: 'استئناف', delaiJours: 40,
    pointDeDepart: '',
    article: 'م. 227 مرافعات + ق. 120 لسنة 2008',
    notes: ['المستعجل 15 يومًا'], depart: 'possible', statut: STATUT_A_VALIDER },
  { matiere: 'تجاري', recours: 'نقض', delaiJours: 60,
    pointDeDepart: '',
    article: 'م. 252 مرافعات + م. 12 ق. 120 لسنة 2008',
    notes: [], depart: 'possible', statut: STATUT_A_VALIDER },

  // --- Administratif (مجلس الدولة) ---
  { matiere: 'إداري', recours: 'طعن أمام الإدارية العليا', delaiJours: 60,
    pointDeDepart: 'صدور الحكم',
    article: 'م. 44 ق. 47 لسنة 1972',
    notes: ['مجلس الدولة'], depart: 'jamais', statut: STATUT_A_VALIDER },

  // --- Référé ---
  { matiere: 'مستعجل', recours: 'استئناف', delaiJours: 15,
    pointDeDepart: '',
    article: 'م. 227 مرافعات',
    notes: [], depart: 'possible', statut: STATUT_A_VALIDER }
];

// ---------- Jeu 2 : nouveau Code de procédure pénale (octobre 2027) ----------
// D'après le tableau : MÊMES valeurs que la loi actuelle pour toutes les lignes,
// avec la note « زي القانون الحالي حسب الجدول ». Notes supplémentaires par ligne :
const NOTES_NOUVELLE_LOI = {
  'جنائي|معارضة استئنافية': ['نطاق الجواز ممكن يكون اتغيّر (م. 400-401 من القانون الجديد)، للمراجعة']
};

// Copie indépendante de chaque règle actuelle (le jeu reste séparé :
// papa pourra modifier une ligne de la nouvelle loi sans toucher à l'autre).
const REGLES_NOUVELLES = REGLES_ACTUELLES.map(function (r) {
  const copie = Object.assign({}, r);
  copie.notes = r.notes
    .concat(['زي القانون الحالي حسب الجدول'])
    .concat(NOTES_NOUVELLE_LOI[r.matiere + '|' + r.recours] || []);
  copie.statut = STATUT_A_VALIDER;
  return copie;
});

const REGLES = {
  actuel: {
    libelle: 'القانون الحالي',
    regles: REGLES_ACTUELLES
  },
  nouveau: {
    libelle: 'قانون الإجراءات الجنائية الجديد (أكتوبر 2027)',
    regles: REGLES_NOUVELLES
  }
};

/* ---------------------------------------------------------
   Jours fériés
   ---------------------------------------------------------
   Un jour férié qui tombe le DERNIER jour du délai le reporte au
   premier jour ouvrable suivant ; au milieu du délai, il ne l'allonge pas.
   --------------------------------------------------------- */

// Fixes : chaque année, format "mm-jj"
const JOURS_FERIES_FIXES = [
  { jour: '01-07', nom: 'عيد الميلاد المجيد' },
  { jour: '01-25', nom: 'عيد ثورة 25 يناير وعيد الشرطة' },
  { jour: '04-25', nom: 'عيد تحرير سيناء' },
  { jour: '05-01', nom: 'عيد العمال' },
  { jour: '06-30', nom: 'ذكرى ثورة 30 يونيو' },
  { jour: '07-23', nom: 'عيد ثورة 23 يوليو' },
  { jour: '10-06', nom: 'عيد القوات المسلحة' }
];

// Variables (calendrier hégirien / copte) : dates APPROXIMATIVES,
// fixées chaque année par décision officielle. Format "aaaa-mm-jj".
const MENTION_APPROXIMATIF = 'تقريبي، يتحدد بقرار رسمي';
const JOURS_FERIES_VARIABLES = [
  // ----- 2026 -----
  { date: '2026-03-20', nom: 'عيد الفطر (1 شوال)', mention: MENTION_APPROXIMATIF },
  { date: '2026-03-21', nom: 'عيد الفطر (2 شوال)', mention: MENTION_APPROXIMATIF },
  { date: '2026-03-22', nom: 'عيد الفطر (3 شوال)', mention: MENTION_APPROXIMATIF },
  { date: '2026-04-12', nom: 'عيد القيامة المجيد', mention: MENTION_APPROXIMATIF },
  { date: '2026-04-13', nom: 'شم النسيم', mention: MENTION_APPROXIMATIF },
  { date: '2026-05-26', nom: 'وقفة عرفات (9 ذو الحجة)', mention: MENTION_APPROXIMATIF },
  { date: '2026-05-27', nom: 'عيد الأضحى (10 ذو الحجة)', mention: MENTION_APPROXIMATIF },
  { date: '2026-05-28', nom: 'عيد الأضحى (11 ذو الحجة)', mention: MENTION_APPROXIMATIF },
  { date: '2026-05-29', nom: 'عيد الأضحى (12 ذو الحجة)', mention: MENTION_APPROXIMATIF },
  { date: '2026-06-16', nom: 'رأس السنة الهجرية', mention: MENTION_APPROXIMATIF },
  { date: '2026-08-25', nom: 'المولد النبوي الشريف', mention: MENTION_APPROXIMATIF },
  // ----- 2027 -----
  { date: '2027-03-10', nom: 'عيد الفطر (1 شوال)', mention: MENTION_APPROXIMATIF },
  { date: '2027-03-11', nom: 'عيد الفطر (2 شوال)', mention: MENTION_APPROXIMATIF },
  { date: '2027-03-12', nom: 'عيد الفطر (3 شوال)', mention: MENTION_APPROXIMATIF },
  { date: '2027-05-02', nom: 'عيد القيامة المجيد', mention: MENTION_APPROXIMATIF },
  { date: '2027-05-03', nom: 'شم النسيم', mention: MENTION_APPROXIMATIF },
  { date: '2027-05-16', nom: 'وقفة عرفات (9 ذو الحجة)', mention: MENTION_APPROXIMATIF },
  { date: '2027-05-17', nom: 'عيد الأضحى (10 ذو الحجة)', mention: MENTION_APPROXIMATIF },
  { date: '2027-05-18', nom: 'عيد الأضحى (11 ذو الحجة)', mention: MENTION_APPROXIMATIF },
  { date: '2027-05-19', nom: 'عيد الأضحى (12 ذو الحجة)', mention: MENTION_APPROXIMATIF },
  { date: '2027-06-06', nom: 'رأس السنة الهجرية', mention: MENTION_APPROXIMATIF },
  { date: '2027-08-15', nom: 'المولد النبوي الشريف', mention: MENTION_APPROXIMATIF }
];
