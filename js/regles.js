/* =========================================================
   Galsa — Règles de délais de recours (utilisées par calcul.js)

   ⚠️ AUCUN DÉLAI LÉGAL N'EST SAISI ICI VOLONTAIREMENT.
   Toutes les valeurs sont des emplacements vides (null / "")
   à remplir par un avocat (papa), à partir du fichier
   REGLES_A_REMPLIR.md à la racine du projet.

   Tant qu'une règle a delaiJours: null, la page affiche
   « قيد المراجعة القانونية » au lieu d'un résultat.

   Champs de chaque règle :
     matiere       type de dossier (texte affiché dans la liste)
     recours       type de recours (texte affiché dans la liste)
     delaiJours    nombre de jours du délai (null = pas encore renseigné)
     pointDeDepart à partir de quoi le délai court (ex. date du jugement,
                   date de signification…) — texte affiché à l'avocat
     article       référence légale (ex. « مادة … من قانون … »)
     statut        "A_VALIDER_PAR_AVOCAT" tant que la règle n'est pas
                   vérifiée, puis "VALIDE" une fois validée par un avocat

   Les couples matière / recours ci-dessous sont une PROPOSITION de
   liste : papa peut en supprimer, en ajouter ou en renommer.
   ========================================================= */

// Statuts possibles d'une règle
const STATUT_A_VALIDER = 'A_VALIDER_PAR_AVOCAT';
const STATUT_VALIDE = 'VALIDE';

const REGLES = {

  // ---------- Jeu 1 : droit actuellement en vigueur ----------
  actuel: {
    libelle: 'القانون الحالي',
    regles: [
      { matiere: 'جنائي', recours: 'معارضة',              delaiJours: null, pointDeDepart: '', article: '', statut: STATUT_A_VALIDER },
      { matiere: 'جنائي', recours: 'استئناف',             delaiJours: null, pointDeDepart: '', article: '', statut: STATUT_A_VALIDER },
      { matiere: 'جنائي', recours: 'معارضة استئنافية',    delaiJours: null, pointDeDepart: '', article: '', statut: STATUT_A_VALIDER },
      { matiere: 'جنائي', recours: 'نقض',                 delaiJours: null, pointDeDepart: '', article: '', statut: STATUT_A_VALIDER },

      { matiere: 'مدني', recours: 'استئناف',              delaiJours: null, pointDeDepart: '', article: '', statut: STATUT_A_VALIDER },
      { matiere: 'مدني', recours: 'نقض',                  delaiJours: null, pointDeDepart: '', article: '', statut: STATUT_A_VALIDER },
      { matiere: 'مدني', recours: 'التماس إعادة النظر',   delaiJours: null, pointDeDepart: '', article: '', statut: STATUT_A_VALIDER },

      { matiere: 'أحوال شخصية', recours: 'استئناف',       delaiJours: null, pointDeDepart: '', article: '', statut: STATUT_A_VALIDER },
      { matiere: 'أحوال شخصية', recours: 'نقض',           delaiJours: null, pointDeDepart: '', article: '', statut: STATUT_A_VALIDER },

      { matiere: 'تجاري', recours: 'استئناف',             delaiJours: null, pointDeDepart: '', article: '', statut: STATUT_A_VALIDER },
      { matiere: 'تجاري', recours: 'نقض',                 delaiJours: null, pointDeDepart: '', article: '', statut: STATUT_A_VALIDER }
    ]
  },

  // ---------- Jeu 2 : nouveau Code de procédure pénale (octobre 2027) ----------
  // Jeu SÉPARÉ et complet : on ne suppose pas que les règles restent identiques,
  // même pour les matières non pénales. Papa confirmera ce qui change ou non.
  nouveau: {
    libelle: 'قانون الإجراءات الجنائية الجديد (أكتوبر 2027)',
    regles: [
      { matiere: 'جنائي', recours: 'معارضة',              delaiJours: null, pointDeDepart: '', article: '', statut: STATUT_A_VALIDER },
      { matiere: 'جنائي', recours: 'استئناف',             delaiJours: null, pointDeDepart: '', article: '', statut: STATUT_A_VALIDER },
      { matiere: 'جنائي', recours: 'معارضة استئنافية',    delaiJours: null, pointDeDepart: '', article: '', statut: STATUT_A_VALIDER },
      { matiere: 'جنائي', recours: 'نقض',                 delaiJours: null, pointDeDepart: '', article: '', statut: STATUT_A_VALIDER },

      { matiere: 'مدني', recours: 'استئناف',              delaiJours: null, pointDeDepart: '', article: '', statut: STATUT_A_VALIDER },
      { matiere: 'مدني', recours: 'نقض',                  delaiJours: null, pointDeDepart: '', article: '', statut: STATUT_A_VALIDER },
      { matiere: 'مدني', recours: 'التماس إعادة النظر',   delaiJours: null, pointDeDepart: '', article: '', statut: STATUT_A_VALIDER },

      { matiere: 'أحوال شخصية', recours: 'استئناف',       delaiJours: null, pointDeDepart: '', article: '', statut: STATUT_A_VALIDER },
      { matiere: 'أحوال شخصية', recours: 'نقض',           delaiJours: null, pointDeDepart: '', article: '', statut: STATUT_A_VALIDER },

      { matiere: 'تجاري', recours: 'استئناف',             delaiJours: null, pointDeDepart: '', article: '', statut: STATUT_A_VALIDER },
      { matiere: 'تجاري', recours: 'نقض',                 delaiJours: null, pointDeDepart: '', article: '', statut: STATUT_A_VALIDER }
    ]
  }
};

// Jours fériés officiels, au format "aaaa-mm-jj".
// VIDE VOLONTAIREMENT : la liste change chaque année (fêtes religieuses,
// décrets) et doit être fournie / validée par papa.
// Exemple de format : '2027-01-07'
const JOURS_FERIES = [
];
