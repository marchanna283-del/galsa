/* =========================================================
   Galsa — Page « الحسابات » (hesabat.html)
   Suivi de l'argent par موكل (et, si on veut, par قضية de l'agenda) :
   أتعاب متفق عليها، دفعات، مصروفات → المتبقي calculé tout seul.
   Données : magasin IndexedDB « comptes » de la base « galsa » (js/base.js) ;
   listes mémorisées « modesPaiement » et « categoriesDepenses » dans « reglages ».
   Les clients sont ceux du registre (magasin « clients »), lus seulement.
   Aucune boîte de dialogue du navigateur : confirmations dans la page.
   ========================================================= */
(function () {
  'use strict';

  const G = window.Galsa;
  const e = G.echapper;
  const TAILLE_LOT = 50;
  const MODE_PERF = /(?:^\?|&)perf(?:&|=|$)/.test(location.search);
  const NOM_BASE = MODE_PERF ? 'galsa-perf' : G.NOM_BASE;

  /* ---------------------------------------------------------
     1. Fonctions pures (testées)
     --------------------------------------------------------- */

  // Valeurs de base des listes (non supprimables) ; « أخرى… » ajoute une valeur mémorisée
  const MODES_BASE = ['نقدي', 'تحويل', 'InstaPay'];
  const CATEGORIES_BASE = ['رسوم', 'إعلانات', 'صور', 'انتقالات'];

  // Liste de choix sans doublon (même texte sans أ/إ/ا, ة/ه, ى/ي, espaces)
  function ajouterValeur(liste, valeur) {
    const v = G.textePropre(valeur);
    if (!v) return { liste: liste, valeur: '' };
    const cle = G.cleComparaison(v);
    const existante = liste.find(function (x) { return G.cleComparaison(x) === cle; });
    if (existante) return { liste: liste, valeur: existante };
    return { liste: liste.concat([v]), valeur: v };
  }

  // Une affaire de l'agenda : clé stable « numéro/année/tribunal » (plusieurs audiences = une affaire)
  function cleAffaire(a) {
    return [G.chiffresOccidentaux(a.numero || ''), G.chiffresOccidentaux(a.annee || ''), G.cleComparaison(a.tribunal || '')].join('/');
  }
  function libelleAffaire(a) {
    return ((a.nature ? a.nature + ' ' : '') + 'رقم ' + G.enChiffresArabes(a.numero || '؟') +
      (a.annee ? ' لسنة ' + G.enChiffresArabes(a.annee) : '') + (a.tribunal ? ' · ' + a.tribunal : '')).trim();
  }

  // Affaires de l'agenda dont « الموكل » = le nom du client (comparaison normalisée)
  function affairesDuClient(nom, audiences) {
    const n = G.normaliser(nom);
    const vues = new Map();
    if (!n) return [];
    audiences.forEach(function (a) {
      if (!a || !a.client || G.normaliser(a.client) !== n) return;
      const cle = cleAffaire(a);
      if (!vues.has(cle)) vues.set(cle, { cle: cle, libelle: libelleAffaire(a) });
    });
    return Array.from(vues.values());
  }

  // Sous-totaux par affaire : [{ cle, libelle, solde }] ; '' = « من غير قضية »
  function sousTotauxParAffaire(ecritures) {
    const groupes = new Map();
    ecritures.forEach(function (x) {
      const cle = x.affaire || '';
      if (!groupes.has(cle)) groupes.set(cle, { cle: cle, libelle: cle ? (x.affaireLibelle || cle) : 'من غير قضية محددة', liste: [] });
      groupes.get(cle).liste.push(x);
    });
    return Array.from(groupes.values()).map(function (g) {
      return { cle: g.cle, libelle: g.libelle, solde: G.soldeDe(g.liste) };
    }).sort(function (a, b) { return (a.cle === '') - (b.cle === '') || a.libelle.localeCompare(b.libelle, 'ar'); });
  }

  // Résumé d'un mois « AAAA-MM » : entrées (دفعات), sorties (مصروفات), أتعاب conclus, nombre de reçus
  function resumeMois(ecritures, mois) {
    const r = { dofaa: 0, masrouf: 0, atab: 0, nbDofaa: 0, nbMasrouf: 0, parMode: {}, parCategorie: {} };
    ecritures.forEach(function (x) {
      if (!x.date || x.date.slice(0, 7) !== mois || !G.NATURES[x.nature]) return;
      const m = +x.montant || 0;
      r[x.nature] = Math.round((r[x.nature] + m) * 100) / 100;
      if (x.nature === 'dofaa') {
        r.nbDofaa++;
        const k = x.mode || 'من غير طريقة';
        r.parMode[k] = Math.round(((r.parMode[k] || 0) + m) * 100) / 100;
      } else if (x.nature === 'masrouf') {
        r.nbMasrouf++;
        const k = x.categorie || 'أخرى';
        r.parCategorie[k] = Math.round(((r.parCategorie[k] || 0) + m) * 100) / 100;
      }
    });
    r.net = Math.round((r.dofaa - r.masrouf) * 100) / 100;
    return r;
  }

  // Prochain numéro de إيصال : le plus grand déjà donné + 1
  function prochainNumeroRecu(ecritures) {
    let max = 0;
    ecritures.forEach(function (x) { if (x.recu > max) max = x.recu; });
    return max + 1;
  }

  // Soldes de tous les clients qui ont des écritures, le plus grand المتبقي d'abord
  function soldesClients(ecritures) {
    const groupes = G.parClient(ecritures);
    const liste = [];
    groupes.forEach(function (lignes, id) {
      const s = G.soldeDe(lignes);
      s.dernier = lignes.reduce(function (m, x) { return x.date > m ? x.date : m; }, '');
      liste.push({ id: id, solde: s });
    });
    return liste.sort(function (a, b) { return b.solde.reste - a.solde.reste || (b.solde.dernier > a.solde.dernier ? 1 : -1); });
  }

  // Vérifie une saisie : { ecriture } ou { erreur, champ }
  function validerSaisie(s) {
    if (!G.NATURES[s.nature]) return { erreur: 'اختار نوع الحركة.', champ: 'nature' };
    const montant = G.lireMontant(s.montant);
    if (!String(s.montant || '').trim()) return { erreur: 'اكتب المبلغ.', champ: 'montant' };
    if (isNaN(montant) || montant <= 0) return { erreur: 'المبلغ لازم يكون رقم أكبر من صفر (مثال: ١٥٠٠ أو 1,500).', champ: 'montant' };
    const date = G.lireDateSaisie(s.date);
    if (!date) return { erreur: 'اختار التاريخ.', champ: 'date' };
    return {
      ecriture: {
        nature: s.nature, montant: montant, date: date,
        mode: s.nature === 'dofaa' ? G.textePropre(s.mode) : '',
        categorie: s.nature === 'masrouf' ? G.textePropre(s.categorie) : '',
        affaire: s.affaire || '', affaireLibelle: s.affaire ? (s.affaireLibelle || '') : '',
        notes: G.textePropre(s.notes)
      }
    };
  }

  /* ---------------------------------------------------------
     2. État et stockage
     --------------------------------------------------------- */

  const D = { db: null, clients: [], parId: new Map(), comptes: [], modes: [], categories: [] };
  let triNoms = null;   // [{ c, n }] : noms normalisés pour la recherche, construits à la demande

  function index() {
    D.parId = new Map(D.clients.map(function (c) { return [c.id, c]; }));
    triNoms = null;
  }

  function sauver(elements, ids) {
    if (!D.db) return Promise.resolve();
    return G.ecrire(D.db, 'comptes', elements, ids).catch(function () { montrerAlerte(); });
  }
  function sauverReglage(cle, valeur) {
    if (!D.db) return Promise.resolve();
    return G.ecrire(D.db, 'reglages', [{ cle: cle, valeur: valeur }]).catch(function () { montrerAlerte(); });
  }
  function montrerAlerte() { document.getElementById('alerte-stockage').hidden = false; }

  function libelleClient(c) {
    if (!c) return 'موكل اتمسح';
    const plus = c.carte ? ' · ' + G.enChiffresArabes(c.carte) : (c.mobile ? ' · ' + G.enChiffresArabes(c.mobile) : '');
    return c.nom + plus;
  }

  function ecrituresDe(idClient) {
    return D.comptes.filter(function (x) { return x.client === idClient; });
  }

  /* ---------------------------------------------------------
     3. Éléments de la page
     --------------------------------------------------------- */

  const $ = function (id) { return document.getElementById(id); };
  const el = {
    mois: $('mois'), resume: $('resume'),
    recherche: $('recherche-client'), soldes: $('liste-soldes'), table: $('table-soldes'),
    pied: $('pied-soldes'), vide: $('vide-soldes'), titreListe: $('titre-liste'),
    vueListe: $('vue-liste'), fiche: $('fiche'), ficheNom: $('fiche-nom'), ficheInfos: $('fiche-infos'),
    ficheSolde: $('fiche-solde'), affaires: $('fiche-affaires'), historique: $('historique'), videHist: $('vide-historique'),
    filtreAffaire: $('filtre-affaire'), retour: $('btn-retour'),
    btnAjout: $('btn-ajout'), carteForm: $('carte-form'), form: $('form-compte'), titreForm: $('titre-form'),
    erreur: $('erreur-compte'), btnAnnuler: $('btn-annuler'), btnSauver: $('btn-sauver'),
    groupeMode: $('groupe-mode'), groupeCategorie: $('groupe-categorie'), groupeAutreMode: $('groupe-autre-mode'), groupeAutreCat: $('groupe-autre-categorie'),
    recu: $('recu'), recuContenu: $('recu-contenu'), recuImprimer: $('recu-imprimer'), recuFermer: $('recu-fermer'), recuAvis: $('recu-avis'),
    btnExemples: $('btn-exemples'), statutExemples: $('statut-exemples'), perf: $('perf')
  };
  const f = el.form.elements;

  /* ---------------------------------------------------------
     4. Résumé du mois
     --------------------------------------------------------- */

  function moisCourant() { return G.aujourdhui().slice(0, 7); }

  function tuile(titre, valeur, note, classe) {
    return '<div class="tuile' + (classe ? ' ' + classe : '') + '"><span class="tuile-titre">' + e(titre) + '</span>' +
      '<strong class="tuile-valeur">' + e(valeur) + '</strong>' + (note ? '<small>' + e(note) + '</small>' : '') + '</div>';
  }

  function afficherResume() {
    const mois = el.mois.value || moisCourant();
    const r = resumeMois(D.comptes, mois);
    const total = soldesClients(D.comptes).reduce(function (s, x) { return s + (x.solde.reste > 0 ? x.solde.reste : 0); }, 0);
    const modes = Object.keys(r.parMode).map(function (k) { return k + ': ' + G.formatMontant(r.parMode[k]); }).join(' · ');
    const cats = Object.keys(r.parCategorie).map(function (k) { return k + ': ' + G.formatMontant(r.parCategorie[k]); }).join(' · ');
    el.resume.innerHTML =
      tuile('الدفعات اللي اتحصّلت', G.formatMontant(r.dofaa), G.enChiffresArabes(r.nbDofaa) + ' دفعة' + (modes ? ' · ' + modes : '')) +
      tuile('المصروفات', G.formatMontant(r.masrouf), G.enChiffresArabes(r.nbMasrouf) + ' مصروف' + (cats ? ' · ' + cats : '')) +
      tuile('الصافي (دفعات ناقص مصروفات)', G.formatMontant(r.net), '', r.net < 0 ? 'is-negatif' : '') +
      tuile('أتعاب اتفقنا عليها الشهر ده', G.formatMontant(r.atab), '') +
      tuile('المتبقي على كل الموكلين (النهارده)', G.formatMontant(total), 'مش مرتبط بالشهر', 'is-accent');
  }

  /* ---------------------------------------------------------
     5. Liste des soldes (lots de 50 ; tableau sur ordinateur)
     --------------------------------------------------------- */

  const ECRAN_LARGE = window.matchMedia('(min-width: 1025px)');
  let ordre = [];        // [{ id, solde }] en cours d'affichage
  let affiches = TAILLE_LOT;
  let minuterie = null;

  function chercherClients(requete) {
    const mots = G.normaliser(requete).split(/\s+/).filter(Boolean);
    if (!triNoms) triNoms = D.clients.map(function (c) { return { c: c, n: G.normaliser(c.nom + ' ' + (c.carte || '') + ' ' + (c.mobile || '')) }; });
    return triNoms.filter(function (x) { return mots.every(function (m) { return x.n.indexOf(m) !== -1; }); }).map(function (x) { return x.c; });
  }

  function construireOrdre() {
    const requete = el.recherche.value.trim();
    const soldes = soldesClients(D.comptes);
    if (!requete) {
      el.titreListe.textContent = 'المتبقي على الموكلين';
      return soldes;
    }
    // Recherche dans TOUS les clients du registre (même sans حسابات)
    const parId = new Map(soldes.map(function (s) { return [s.id, s]; }));
    el.titreListe.textContent = 'نتيجة البحث';
    return chercherClients(requete).map(function (c) {
      return parId.get(c.id) || { id: c.id, solde: G.soldeDe([]) };
    });
  }

  function htmlCarteSolde(x) {
    const c = D.parId.get(x.id);
    const s = x.solde;
    return '<li><button type="button" class="solde-item" data-id="' + e(x.id) + '">' +
      '<span class="solde-texte"><strong>' + e(libelleClient(c)) + '</strong>' +
      '<small>' + (s.nb ? 'الأتعاب ' + e(G.formatMontant(s.atab)) + ' · المدفوع ' + e(G.formatMontant(s.dofaa)) : 'لسه مفيش حسابات') + '</small></span>' +
      '<span class="solde-reste' + (s.reste > 0 ? ' is-du' : '') + '">' + (s.nb ? e(G.formatMontant(s.reste)) : '') + '</span></button></li>';
  }

  function htmlLigneSolde(x) {
    const c = D.parId.get(x.id);
    const s = x.solde;
    return '<tbody data-id="' + e(x.id) + '"><tr>' +
      '<td><button type="button" class="lien-ligne solde-item" data-id="' + e(x.id) + '">' + e(libelleClient(c)) + '</button></td>' +
      '<td class="col-nombre">' + e(G.formatMontant(s.atab)) + '</td>' +
      '<td class="col-nombre">' + e(G.formatMontant(s.dofaa)) + '</td>' +
      '<td class="col-nombre">' + e(G.formatMontant(s.masrouf)) + '</td>' +
      '<td class="col-nombre"><strong class="' + (s.reste > 0 ? 'texte-du' : '') + '">' + e(G.formatMontant(s.reste)) + '</strong></td>' +
      '<td class="col-nombre">' + e(s.dernier ? G.dateLisible(s.dernier) : '') + '</td></tr></tbody>';
  }

  const ENTETE_SOLDES = '<thead><tr><th scope="col">الموكل</th><th scope="col">الأتعاب المتفق عليها</th><th scope="col">المدفوع</th>' +
    '<th scope="col">المصروفات</th><th scope="col">المتبقي</th><th scope="col">آخر حركة</th></tr></thead>';

  function majPied(n) {
    el.pied.hidden = ordre.length === 0;
    el.pied.querySelector('.lot-compteur').textContent = 'ظاهر ' + G.nombreLisible(n) + ' من ' + G.nombreLisible(ordre.length);
    const reste = Math.min(TAILLE_LOT, ordre.length - n);
    const plus = el.pied.querySelector('.lot-plus');
    plus.hidden = reste <= 0;
    plus.textContent = 'عرض المزيد (' + G.enChiffresArabes(reste) + ')';
  }

  function afficherSoldes() {
    ordre = construireOrdre();
    const n = Math.min(affiches, ordre.length);
    const large = ECRAN_LARGE.matches;
    const lot = ordre.slice(0, n);
    el.soldes.innerHTML = large ? '' : lot.map(htmlCarteSolde).join('');
    el.table.innerHTML = large && n ? ENTETE_SOLDES + lot.map(htmlLigneSolde).join('') : '';
    el.soldes.hidden = large;
    el.table.hidden = !large || !n;
    majPied(n);
    el.vide.hidden = ordre.length > 0;
    el.vide.textContent = el.recherche.value.trim()
      ? 'مفيش موكل بالاسم ده. ضيفه الأول من صفحة الموكلين والتوكيلات.'
      : (D.clients.length ? 'لسه مفيش حسابات. دوّر على موكل وافتح صفحته عشان تضيف أتعاب أو دفعة.' : 'لسه مفيش موكلين. ضيفهم من صفحة الموكلين والتوكيلات، أو اضغط «حمّل أمثلة» تحت.');
  }

  el.pied.querySelector('.lot-plus').addEventListener('click', function () {
    const large = !el.table.hidden;
    const debut = large ? el.table.tBodies.length : el.soldes.children.length;
    const fin = Math.min(debut + TAILLE_LOT, ordre.length);
    (large ? el.table : el.soldes).insertAdjacentHTML('beforeend', ordre.slice(debut, fin).map(large ? htmlLigneSolde : htmlCarteSolde).join(''));
    affiches = fin;
    majPied(fin);
  });

  el.recherche.addEventListener('input', function () {
    clearTimeout(minuterie);
    const vide = !el.recherche.value.trim();
    minuterie = setTimeout(function () { affiches = TAILLE_LOT; afficherSoldes(); }, vide ? 0 : 250);
  });
  el.recherche.addEventListener('keydown', function (ev) {
    if (ev.key === 'Escape') { el.recherche.value = ''; affiches = TAILLE_LOT; afficherSoldes(); }
  });

  function surClicSolde(ev) {
    const b = ev.target.closest('.solde-item');
    if (b) ouvrirFiche(b.dataset.id);
  }
  el.soldes.addEventListener('click', surClicSolde);
  el.table.addEventListener('click', surClicSolde);
  ECRAN_LARGE.addEventListener('change', function () { if (D.pret) afficherSoldes(); });

  /* ---------------------------------------------------------
     6. Fiche d'un موكل : solde, sous-totaux par قضية, historique
     --------------------------------------------------------- */

  let idFiche = null;
  let idEdition = null;
  let affairesFiche = [];

  function ouvrirFiche(id) {
    idFiche = id;
    fermerFormulaire();
    el.filtreAffaire.value = '';
    remplirFiche();
    el.vueListe.hidden = true;
    el.fiche.hidden = false;
    el.fiche.scrollIntoView({ behavior: 'smooth', block: 'start' });
    el.fiche.focus({ preventScroll: true });
  }

  function fermerFiche() {
    const id = idFiche;
    idFiche = null;
    fermerFormulaire();
    el.fiche.hidden = true;
    el.vueListe.hidden = false;
    afficherSoldes();
    const b = document.querySelector('.solde-item[data-id="' + CSS.escape(id || '') + '"]');
    if (b) b.focus();
  }
  el.retour.addEventListener('click', fermerFiche);

  function libelleNature(x) {
    if (x.nature === 'dofaa') return 'دفعة' + (x.mode ? ' (' + x.mode + ')' : '');
    if (x.nature === 'masrouf') return 'مصروف' + (x.categorie ? ': ' + x.categorie : '');
    return 'أتعاب متفق عليها';
  }

  function remplirFiche() {
    const c = D.parId.get(idFiche);
    const toutes = ecrituresDe(idFiche);
    el.ficheNom.textContent = c ? c.nom : 'موكل اتمسح من السجل';
    el.ficheInfos.textContent = c ? [c.carte ? 'الرقم القومي ' + G.enChiffresArabes(c.carte) : '', c.mobile ? 'موبايل ' + G.enChiffresArabes(c.mobile) : '', c.adresse].filter(Boolean).join(' · ') : '';

    // Affaires : celles de l'agenda (par le nom) + celles déjà utilisées dans les écritures
    affairesFiche = c ? affairesDuClient(c.nom, G.lireAudiences()) : [];
    toutes.forEach(function (x) {
      if (x.affaire && !affairesFiche.some(function (a) { return a.cle === x.affaire; })) affairesFiche.push({ cle: x.affaire, libelle: x.affaireLibelle || x.affaire });
    });
    const choix = el.filtreAffaire.value;
    el.filtreAffaire.innerHTML = '<option value="">كل القضايا</option>' + affairesFiche.map(function (a) {
      return '<option value="' + e(a.cle) + '">' + e(a.libelle) + '</option>';
    }).join('') + (affairesFiche.length ? '<option value="-">من غير قضية محددة</option>' : '');
    el.filtreAffaire.value = choix && (choix === '-' || affairesFiche.some(function (a) { return a.cle === choix; })) ? choix : '';
    el.filtreAffaire.hidden = !affairesFiche.length;
    f.affaire.innerHTML = '<option value="">من غير قضية محددة</option>' + affairesFiche.map(function (a) {
      return '<option value="' + e(a.cle) + '">' + e(a.libelle) + '</option>';
    }).join('');
    $('groupe-affaire').hidden = !affairesFiche.length;

    const filtre = el.filtreAffaire.value;
    const lignes = toutes.filter(function (x) {
      return !filtre || (filtre === '-' ? !x.affaire : x.affaire === filtre);
    });
    const s = G.soldeDe(lignes);
    el.ficheSolde.innerHTML =
      tuile('الأتعاب المتفق عليها', G.formatMontant(s.atab)) +
      tuile('المدفوع', G.formatMontant(s.dofaa)) +
      tuile('المصروفات', G.formatMontant(s.masrouf), 'بتتضاف على الموكل') +
      tuile('المتبقي', G.formatMontant(s.reste), s.reste < 0 ? 'دافع زيادة' : 'أتعاب + مصروفات − مدفوع', s.reste > 0 ? 'is-du' : 'is-accent');

    // Sous-totaux par affaire (seulement s'il y en a plusieurs)
    const sous = sousTotauxParAffaire(toutes);
    el.affaires.hidden = filtre !== '' || sous.length < 2;
    el.affaires.querySelector('tbody').innerHTML = sous.map(function (g) {
      return '<tr><td>' + e(g.libelle) + '</td><td class="col-nombre">' + e(G.formatMontant(g.solde.atab)) + '</td><td class="col-nombre">' +
        e(G.formatMontant(g.solde.dofaa)) + '</td><td class="col-nombre">' + e(G.formatMontant(g.solde.masrouf)) + '</td><td class="col-nombre"><strong>' +
        e(G.formatMontant(g.solde.reste)) + '</strong></td></tr>';
    }).join('');

    // Historique, le plus récent d'abord
    lignes.sort(function (a, b) { return String(b.date).localeCompare(String(a.date)) || String(b.id).localeCompare(String(a.id)); });
    el.historique.innerHTML = lignes.map(htmlEcriture).join('');
    el.videHist.hidden = lignes.length > 0;
  }

  el.filtreAffaire.addEventListener('change', remplirFiche);

  function htmlEcriture(x) {
    const idConfirm = 'conf-' + e(x.id);
    const signe = x.nature === 'dofaa' ? 'is-entree' : (x.nature === 'masrouf' ? 'is-sortie' : '');
    return '<li class="ecriture ' + signe + '" data-id="' + e(x.id) + '">' +
      '<div class="ecriture-ligne"><span class="ecriture-date">' + e(G.dateLisible(x.date)) + '</span>' +
      '<span class="ecriture-nature">' + e(libelleNature(x)) + (x.recu ? ' · إيصال رقم ' + G.enChiffresArabes(x.recu) : '') + '</span>' +
      '<strong class="ecriture-montant">' + e(G.formatMontant(x.montant)) + '</strong></div>' +
      (x.affaire ? '<p class="ecriture-detail">' + e(x.affaireLibelle || x.affaire) + '</p>' : '') +
      (x.notes ? '<p class="ecriture-detail">' + e(x.notes) + '</p>' : '') +
      '<div class="ecriture-actions">' +
      (x.nature === 'dofaa' ? '<button type="button" class="btn-link" data-action="recu">إيصال</button>' : '') +
      '<button type="button" class="btn-link" data-action="modifier">تعديل</button>' +
      '<button type="button" class="btn-link btn-link-danger" data-action="supprimer" aria-expanded="false" aria-controls="' + idConfirm + '">حذف</button></div>' +
      '<div class="confirm" id="' + idConfirm + '" hidden><p><strong>متأكد؟ </strong>' + e('هتتمسح ' + libelleNature(x) + ' بمبلغ ' + G.formatMontant(x.montant) + '.') + '</p>' +
      '<div class="confirm-boutons"><button type="button" class="btn btn-danger" data-action="oui">أيوه، امسح</button>' +
      '<button type="button" class="btn btn-outline" data-action="non">لأ، رجوع</button></div></div></li>';
  }

  el.historique.addEventListener('click', function (ev) {
    const b = ev.target.closest('[data-action]');
    const li = b && b.closest('li[data-id]');
    if (!li) return;
    const x = D.comptes.find(function (y) { return y.id === li.dataset.id; });
    if (!x) return;
    const action = b.dataset.action;
    const conf = li.querySelector('.confirm');
    const suppr = li.querySelector('[data-action="supprimer"]');
    if (action === 'recu') afficherRecu(x);
    else if (action === 'modifier') ouvrirFormulaire(x);
    else if (action === 'supprimer' || action === 'non') {
      const ouvrir = action === 'supprimer' && conf.hidden;
      conf.hidden = !ouvrir;
      suppr.setAttribute('aria-expanded', String(ouvrir));
      if (ouvrir) li.querySelector('[data-action="non"]').focus(); else suppr.focus();
    } else if (action === 'oui') {
      D.comptes = D.comptes.filter(function (y) { return y !== x; });
      sauver([], [x.id]);
      if (idEdition === x.id) fermerFormulaire();
      toutRafraichir();
      el.btnAjout.focus();
    }
  });

  /* ---------------------------------------------------------
     7. Formulaire : أتعاب / دفعة / مصروف
     --------------------------------------------------------- */

  function remplirSelect(select, base, ajoutees, valeur) {
    const toutes = base.concat(ajoutees.filter(function (v) { return base.indexOf(v) === -1; }));
    if (valeur && toutes.indexOf(valeur) === -1) toutes.push(valeur);
    select.innerHTML = toutes.map(function (v) { return '<option>' + e(v) + '</option>'; }).join('') + '<option value="__autre">أخرى…</option>';
    select.value = valeur || toutes[0];
  }

  function majChampsNature() {
    const n = f.nature.value;
    el.groupeMode.hidden = n !== 'dofaa';
    el.groupeCategorie.hidden = n !== 'masrouf';
    el.groupeAutreMode.hidden = n !== 'dofaa' || f.mode.value !== '__autre';
    el.groupeAutreCat.hidden = n !== 'masrouf' || f.categorie.value !== '__autre';
  }
  el.form.addEventListener('change', function (ev) {
    if (['nature', 'mode', 'categorie'].indexOf(ev.target.name) === -1) return;
    majChampsNature();
    if (ev.target.value === '__autre') (ev.target.name === 'mode' ? f.autreMode : f.autreCategorie).focus();
  });

  function ouvrirFormulaire(x) {
    idEdition = x ? x.id : null;
    el.form.reset();
    el.erreur.hidden = true;
    el.titreForm.textContent = x ? 'تعديل الحركة' : 'حركة جديدة';
    el.btnSauver.textContent = x ? 'احفظ التعديل' : 'احفظ';
    remplirSelect(f.mode, MODES_BASE, D.modes, x && x.mode);
    remplirSelect(f.categorie, CATEGORIES_BASE, D.categories, x && x.categorie);
    f.nature.value = x ? x.nature : (ecrituresDe(idFiche).some(function (y) { return y.nature === 'atab'; }) ? 'dofaa' : 'atab');
    f.montant.value = x ? G.formatMontant(x.montant, true) : '';
    f.date.value = x ? x.date : G.aujourdhui();
    f.affaire.value = x ? (x.affaire || '') : (el.filtreAffaire.value && el.filtreAffaire.value !== '-' ? el.filtreAffaire.value : '');
    f.notes.value = x ? (x.notes || '') : '';
    majChampsNature();
    el.carteForm.hidden = false;
    el.btnAjout.setAttribute('aria-expanded', 'true');
    el.carteForm.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    f.montant.focus({ preventScroll: true });
  }

  function fermerFormulaire() {
    idEdition = null;
    el.carteForm.hidden = true;
    el.btnAjout.setAttribute('aria-expanded', 'false');
  }

  el.btnAjout.addEventListener('click', function () {
    if (el.carteForm.hidden || idEdition) ouvrirFormulaire(null); else fermerFormulaire();
  });
  el.btnAnnuler.addEventListener('click', function () { fermerFormulaire(); el.btnAjout.focus(); });

  // Valeur d'une liste, avec « أخرى… » mémorisée définitivement
  function valeurListe(select, champAutre, cleReglage, base) {
    if (select.value !== '__autre') return select.value;
    const r = ajouterValeur(base.concat(D[cleReglage]), champAutre.value);
    if (!r.valeur) return null;
    if (base.indexOf(r.valeur) === -1 && D[cleReglage].indexOf(r.valeur) === -1) {
      D[cleReglage] = D[cleReglage].concat([r.valeur]);
      sauverReglage(cleReglage === 'modes' ? 'modesPaiement' : 'categoriesDepenses', D[cleReglage]);
    }
    return r.valeur;
  }

  function erreurForm(texte, champ) {
    el.erreur.textContent = texte;
    el.erreur.hidden = false;
    if (champ && f[champ]) { f[champ].setAttribute('aria-invalid', 'true'); f[champ].focus(); }
  }

  el.form.addEventListener('submit', function (ev) {
    ev.preventDefault();
    el.form.querySelectorAll('[aria-invalid]').forEach(function (x) { x.removeAttribute('aria-invalid'); });
    let mode = '';
    let categorie = '';
    if (f.nature.value === 'dofaa') {
      mode = valeurListe(f.mode, f.autreMode, 'modes', MODES_BASE);
      if (mode === null) return erreurForm('اكتب طريقة الدفع.', 'autreMode');
    } else if (f.nature.value === 'masrouf') {
      categorie = valeurListe(f.categorie, f.autreCategorie, 'categories', CATEGORIES_BASE);
      if (categorie === null) return erreurForm('اكتب نوع المصروف.', 'autreCategorie');
    }
    const affaire = f.affaire.value;
    const a = affairesFiche.find(function (x) { return x.cle === affaire; });
    const v = validerSaisie({
      nature: f.nature.value, montant: f.montant.value, date: f.date.value, mode: mode, categorie: categorie,
      affaire: affaire, affaireLibelle: a ? a.libelle : '', notes: f.notes.value
    });
    if (v.erreur) return erreurForm(v.erreur, v.champ);
    const avant = idEdition && D.comptes.find(function (x) { return x.id === idEdition; });
    const x = Object.assign({}, avant || { id: G.nouvelId('m'), client: idFiche, cree: Date.now() }, v.ecriture);
    // Numéro de إيصال donné une seule fois, à la première دفعة enregistrée
    if (x.nature === 'dofaa' && !x.recu) x.recu = prochainNumeroRecu(D.comptes);
    if (avant) D.comptes[D.comptes.indexOf(avant)] = x; else D.comptes.push(x);
    sauver([x]);
    fermerFormulaire();
    toutRafraichir();
    const li = el.historique.querySelector('li[data-id="' + CSS.escape(x.id) + '"]');
    if (li) { li.classList.add('is-new'); li.querySelector('button').focus(); }
  });

  /* ---------------------------------------------------------
     8. إيصال imprimable (sans aucune mention légale)
     --------------------------------------------------------- */

  let dernierBoutonRecu = null;

  function htmlRecu(x, client, cabinet) {
    const lignes = [
      ['رقم الإيصال', G.enChiffresArabes(x.recu || '')],
      ['التاريخ', G.dateLisible(x.date)],
      ['استلمنا من', client ? client.nom : ''],
      ['مبلغ وقدره', G.formatMontant(x.montant)],
      ['طريقة الدفع', x.mode || ''],
      ['وده عن', [x.affaireLibelle, x.notes].filter(Boolean).join(' · ') || 'أتعاب']
    ];
    return (cabinet ? '<p class="recu-cabinet">' + e(cabinet) + '</p>' : '') +
      '<h2 class="recu-titre">إيصال استلام نقدية</h2>' +
      '<dl class="recu-lignes">' + lignes.map(function (l) { return '<dt>' + e(l[0]) + '</dt><dd>' + e(l[1]) + '</dd>'; }).join('') + '</dl>' +
      '<div class="recu-signature"><span>توقيع المستلم</span><span class="recu-trait"></span></div>';
  }

  function afficherRecu(x) {
    dernierBoutonRecu = document.activeElement;
    const cabinet = G.lireCabinet();
    el.recuContenu.innerHTML = htmlRecu(x, D.parId.get(x.client), cabinet);
    el.recuAvis.hidden = !!cabinet;
    el.recu.hidden = false;
    document.body.classList.add('avec-recu');
    el.recu.scrollIntoView({ behavior: 'smooth', block: 'start' });
    el.recuImprimer.focus({ preventScroll: true });
  }
  function fermerRecu() {
    el.recu.hidden = true;
    document.body.classList.remove('avec-recu');
    if (dernierBoutonRecu && document.contains(dernierBoutonRecu)) dernierBoutonRecu.focus();
  }
  el.recuImprimer.addEventListener('click', function () { window.print(); });
  el.recuFermer.addEventListener('click', fermerRecu);

  /* ---------------------------------------------------------
     9. Exemples fictifs (noms inventés uniquement)
     --------------------------------------------------------- */

  const EXEMPLES_CLIENTS = [
    { nom: 'فلان الفلاني', adresse: 'شارع ١٠، سموحة، الإسكندرية' },
    { nom: 'علان العلاني', adresse: 'شارع ٢٥، ميامي، الإسكندرية' },
    { nom: 'ترتان الترتاني', adresse: 'شارع ٧، محرم بك، الإسكندرية' }
  ];
  // Affaires fictives ajoutées à l'agenda si elles n'y sont pas (dans 5 et 12 jours)
  function exemplesAudiences() {
    const j = function (n) { const d = new Date(); d.setDate(d.getDate() + n); return G.aujourdhui(d); };
    return [
      { numero: '4521', annee: '2026', nature: 'جنح', tribunal: 'محكمة جنح سيدي جابر', circuit: 'الدائرة ٣', date: j(5), decision: '', client: 'فلان الفلاني' },
      { numero: '318', annee: '2026', nature: 'مدني', tribunal: 'محكمة الإسكندرية الابتدائية', circuit: '٥ مدني', date: j(12), decision: '', client: 'علان العلاني' }
    ];
  }

  function jourDuMois(n) { return moisCourant() + '-' + String(Math.min(n, 28)).padStart(2, '0'); }
  function moisPrecedent(n) {
    const d = new Date(); d.setDate(1); d.setMonth(d.getMonth() - 1);
    return G.aujourdhui(d).slice(0, 8) + String(n).padStart(2, '0');
  }

  function chargerExemples() {
    const nouveauxClients = [];
    const ids = EXEMPLES_CLIENTS.map(function (ex) {
      let c = D.clients.find(function (x) { return G.normaliser(x.nom) === G.normaliser(ex.nom); });
      if (!c) {
        c = { id: G.nouvelId('c'), nom: ex.nom, adresse: ex.adresse, mobile: '', carte: '' };
        D.clients.push(c);
        nouveauxClients.push(c);
      }
      return c.id;
    });
    // Agenda : deux affaires fictives (si absentes)
    const agenda = G.lireAudiences();
    exemplesAudiences().forEach(function (a) {
      if (agenda.some(function (x) { return cleAffaire(x) === cleAffaire(a); })) return;
      agenda.push(Object.assign({ id: G.nouvelId('a') }, a));
    });
    try { localStorage.setItem('galsa_audiences', JSON.stringify(agenda)); } catch (err) { /* stockage plein : sans agenda */ }
    const aff = exemplesAudiences().map(function (a) { return { cle: cleAffaire(a), libelle: libelleAffaire(a) }; });

    // Pas deux fois les mêmes exemples : on repère la note « (مثال) »
    if (D.comptes.some(function (x) { return /\(مثال\)/.test(x.notes || ''); })) return { clients: nouveauxClients.length, comptes: 0 };
    const modeles = [
      [0, 'atab', 15000, moisPrecedent(3), {}, aff[0]],
      [0, 'dofaa', 5000, moisPrecedent(3), { mode: 'نقدي' }, aff[0]],
      [0, 'masrouf', 350, moisPrecedent(10), { categorie: 'رسوم' }, aff[0]],
      [0, 'dofaa', 4000, jourDuMois(2), { mode: 'InstaPay' }, aff[0]],
      [0, 'masrouf', 120, jourDuMois(4), { categorie: 'صور' }, null],
      [1, 'atab', 8000, moisPrecedent(15), {}, aff[1]],
      [1, 'dofaa', 8000, jourDuMois(6), { mode: 'تحويل' }, aff[1]],
      [1, 'masrouf', 200, jourDuMois(7), { categorie: 'انتقالات' }, aff[1]],
      [2, 'atab', 6000, jourDuMois(1), {}, null],
      [2, 'dofaa', 2500, jourDuMois(3), { mode: 'نقدي' }, null],
      [2, 'masrouf', 450, jourDuMois(5), { categorie: 'إعلانات' }, null]
    ];
    const nouvelles = modeles.map(function (m) {
      const x = Object.assign({
        id: G.nouvelId('m'), client: ids[m[0]], nature: m[1], montant: m[2], date: m[3], mode: '', categorie: '',
        affaire: m[5] ? m[5].cle : '', affaireLibelle: m[5] ? m[5].libelle : '', notes: '(مثال)', cree: Date.now()
      }, m[4]);
      if (x.nature === 'dofaa') x.recu = prochainNumeroRecu(D.comptes);
      D.comptes.push(x);
      return x;
    });
    if (D.db && nouveauxClients.length) G.ecrire(D.db, 'clients', nouveauxClients).catch(montrerAlerte);
    sauver(nouvelles);
    return { clients: nouveauxClients.length, comptes: nouvelles.length };
  }

  el.btnExemples.addEventListener('click', function () {
    const r = chargerExemples();
    index();
    toutRafraichir();
    el.statutExemples.hidden = false;
    el.statutExemples.textContent = r.comptes
      ? 'اتضافت الأمثلة ✓ ' + G.enChiffresArabes(r.comptes) + ' حركة' + (r.clients ? ' و' + G.enChiffresArabes(r.clients) + ' موكلين' : '') + '.'
      : 'الأمثلة موجودة من قبل.';
  });

  /* ---------------------------------------------------------
     10. Chargement
     --------------------------------------------------------- */

  function toutRafraichir() {
    afficherResume();
    if (idFiche) remplirFiche(); else afficherSoldes();
  }

  el.mois.value = moisCourant();
  el.mois.addEventListener('change', afficherResume);

  // Mesure ?perf : base de test « galsa-perf » (10 000 clients du registre) + 30 000 حركات fictives
  function genererComptesPerf() {
    const liste = [];
    const natures = ['atab', 'dofaa', 'dofaa', 'masrouf'];
    let recu = 0;
    D.clients.forEach(function (c, i) {
      for (let k = 0; k < 3; k++) {
        const n = natures[(i + k) % 4];
        const d = new Date(2026, (i + k) % 12, 1 + (i % 27));
        liste.push({ id: 'mp' + i + '-' + k, client: c.id, nature: n, montant: 100 * (1 + (i * 7 + k) % 50), date: G.aujourdhui(d),
          mode: n === 'dofaa' ? 'نقدي' : '', categorie: n === 'masrouf' ? 'رسوم' : '', affaire: '', notes: '', recu: n === 'dofaa' ? ++recu : undefined });
      }
    });
    return liste;
  }

  const t0 = performance.now();
  window.galsaPret = G.ouvrirBase(NOM_BASE).then(function (db) {
    D.db = db;
    return Promise.all([G.lireMagasin(db, 'clients'), G.lireMagasin(db, 'comptes'), G.lireReglages(db)]);
  }).then(function (r) {
    D.clients = r[0];
    D.comptes = r[1];
    D.modes = Array.isArray(r[2].modesPaiement) ? r[2].modesPaiement : [];
    D.categories = Array.isArray(r[2].categoriesDepenses) ? r[2].categoriesDepenses : [];
    if (MODE_PERF && D.clients.length && !D.comptes.length) {
      D.comptes = genererComptesPerf();
      return sauver(D.comptes);
    }
  }).catch(function () {
    montrerAlerte();
  }).then(function () {
    const t1 = performance.now();
    index();
    D.pret = true;
    toutRafraichir();
    const t2 = performance.now();
    document.querySelector('main').removeAttribute('aria-busy');
    document.querySelector('main').inert = false;
    if (MODE_PERF) {
      const t3 = performance.now();
      el.recherche.value = 'ا';
      afficherSoldes();
      const t4 = performance.now();
      el.recherche.value = '';
      afficherSoldes();
      window.galsaPerf = { chargement: Math.round(t1 - t0), affichage: Math.round(t2 - t1), recherche: Math.round(t4 - t3), clients: D.clients.length, comptes: D.comptes.length };
      el.perf.hidden = false;
      el.perf.textContent = 'قياس (بيانات تجربة): ' + G.nombreLisible(D.clients.length) + ' موكل و' + G.nombreLisible(D.comptes.length) +
        ' حركة · التحميل ' + G.nombreLisible(window.galsaPerf.chargement) + ' ms · العرض ' + G.nombreLisible(window.galsaPerf.affichage) +
        ' ms · البحث ' + G.nombreLisible(window.galsaPerf.recherche) + ' ms' + (D.clients.length ? '' : ' (افتح mowakelin.html?perf الأول عشان تولّد البيانات)');
    }
  });

  /* ---------------------------------------------------------
     11. Tests : galsaTesterHesabat() ou hesabat.html?tests
     --------------------------------------------------------- */

  function tester() {
    const echecs = [];
    let n = 0;
    function verifier(nom, obtenu, attendu) {
      n++;
      if (JSON.stringify(obtenu) !== JSON.stringify(attendu)) echecs.push(nom + ' : obtenu ' + JSON.stringify(obtenu) + ', attendu ' + JSON.stringify(attendu));
    }
    // المتبقي = أتعاب + مصروفات − دفعات
    const E = [
      { client: 'c1', nature: 'atab', montant: 10000, date: '2026-03-01', affaire: 'x' },
      { client: 'c1', nature: 'dofaa', montant: 3000, date: '2026-03-05', mode: 'نقدي', affaire: 'x', recu: 1 },
      { client: 'c1', nature: 'masrouf', montant: 250.5, date: '2026-03-07', categorie: 'رسوم' },
      { client: 'c1', nature: 'dofaa', montant: 2000, date: '2026-04-02', mode: 'InstaPay', recu: 4 },
      { client: 'c2', nature: 'atab', montant: 5000, date: '2026-04-01' },
      { client: 'c2', nature: 'dofaa', montant: 6000, date: '2026-04-03', mode: 'تحويل', recu: 2 }
    ];
    const s1 = G.soldeDe(E.filter(function (x) { return x.client === 'c1'; }));
    verifier('Solde c1 : المتبقي', s1.reste, 5250.5);
    verifier('Solde c1 : totaux', [s1.atab, s1.dofaa, s1.masrouf, s1.nb], [10000, 5000, 250.5, 4]);
    verifier('Solde c2 : payé en trop (négatif)', G.soldeDe(E.filter(function (x) { return x.client === 'c2'; })).reste, -1000);
    verifier('Solde vide', G.soldeDe([]).reste, 0);
    verifier('Nature inconnue ignorée', G.soldeDe([{ nature: 'autre', montant: 50 }]).nb, 0);
    verifier('Centimes sans erreur d\'arrondi', G.soldeDe([{ nature: 'atab', montant: 0.1 }, { nature: 'atab', montant: 0.2 }]).reste, 0.3);
    verifier('Soldes triés (plus grand المتبقي d\'abord)', soldesClients(E).map(function (x) { return x.id; }), ['c1', 'c2']);
    verifier('Sous-totaux par affaire', sousTotauxParAffaire(E.filter(function (x) { return x.client === 'c1'; })).map(function (g) { return [g.cle, g.solde.reste]; }), [['x', 7000], ['', -1749.5]]);
    const r = resumeMois(E, '2026-03');
    verifier('Résumé du mois : دفعات / مصروفات / أتعاب / صافي', [r.dofaa, r.masrouf, r.atab, r.net], [3000, 250.5, 10000, 2749.5]);
    verifier('Résumé du mois : par طريقة الدفع', r.parMode, { 'نقدي': 3000 });
    verifier('Résumé d\'un mois vide', resumeMois(E, '2025-01').dofaa, 0);
    verifier('Prochain numéro de إيصال', prochainNumeroRecu(E), 5);
    verifier('Premier إيصال', prochainNumeroRecu([]), 1);
    // Montants : chiffres arabes ou occidentaux
    verifier('Montant arabe ١٥٠٠', G.lireMontant('١٥٠٠'), 1500);
    verifier('Montant avec milliers ١٬٥٠٠ ج.م', G.lireMontant('١٬٥٠٠ ج.م'), 1500);
    verifier('Montant 1,250.75', G.lireMontant('1,250.75'), 1250.75);
    verifier('Montant décimal arabe ٢٥٠٫٥', G.lireMontant('٢٥٠٫٥'), 250.5);
    verifier('Montant « 300 جنيه »', G.lireMontant('300 جنيه'), 300);
    verifier('Montant invalide', isNaN(G.lireMontant('مية')), true);
    verifier('Affichage ١٬٥٠٠ ج.م', G.formatMontant(1500), '١٬٥٠٠ ج.م');
    verifier('Affichage avec piastres', G.formatMontant(250.5), '٢٥٠٫٥٠ ج.م');
    verifier('Affichage négatif', G.formatMontant(-1000), '-١٬٠٠٠ ج.م');
    // Saisie
    verifier('Saisie sans montant refusée', validerSaisie({ nature: 'dofaa', montant: '', date: '2026-03-01' }).champ, 'montant');
    verifier('Saisie montant nul refusée', validerSaisie({ nature: 'dofaa', montant: '0', date: '2026-03-01' }).champ, 'montant');
    verifier('Saisie sans date refusée', validerSaisie({ nature: 'atab', montant: '100', date: '' }).champ, 'date');
    const v = validerSaisie({ nature: 'masrouf', montant: '٣٥٠', date: '2026-03-01', mode: 'نقدي', categorie: 'رسوم', notes: '  ' });
    verifier('Saisie مصروف : mode ignoré, catégorie gardée', [v.ecriture.montant, v.ecriture.mode, v.ecriture.categorie, v.ecriture.notes], [350, '', 'رسوم', '']);
    // Listes mémorisées sans doublon
    verifier('« instapay » = « InstaPay » (pas de doublon)', ajouterValeur(MODES_BASE, ' instapay ').valeur.toLowerCase(), 'instapay');
    verifier('Nouvelle طريقة دفع ajoutée', ajouterValeur(MODES_BASE, 'فودافون كاش').liste.length, 4);
    verifier('« اعلانات » = « إعلانات »', ajouterValeur(CATEGORIES_BASE, 'اعلانات').valeur, 'إعلانات');
    // Affaires de l'agenda par le nom du موكل
    const A = [
      { numero: '12', annee: '2026', tribunal: 'محكمة أ', client: 'فلان الفلانى' },
      { numero: '١٢', annee: '2026', tribunal: 'محكمة ا', client: 'فلان الفلاني' },
      { numero: '7', annee: '2025', tribunal: 'محكمة ب', client: 'علان' }
    ];
    verifier('Affaires du client (même affaire = une seule)', affairesDuClient('فلان الفلاني', A).length, 1);
    verifier('Affaires d\'un autre client', affairesDuClient('علان', A).map(function (a) { return a.cle; }), ['7/2025/محكمهب']);
    // Reçu : aucune mention légale, nom du cabinet repris
    const h = htmlRecu({ recu: 3, date: '2026-03-05', montant: 1500, mode: 'نقدي' }, { nom: 'فلان الفلاني' }, 'مكتب تجربة');
    verifier('Reçu : cabinet, client, montant', [h.indexOf('مكتب تجربة') !== -1, h.indexOf('فلان الفلاني') !== -1, h.indexOf('١٬٥٠٠ ج.م') !== -1], [true, true, true]);
    verifier('Reçu : pas de tiret cadratin', h.indexOf('—'), -1);

    const message = echecs.length ? echecs.length + ' test(s) en échec sur ' + n + ' :\n' + echecs.join('\n') : 'Tous les tests passent (' + n + ')';
    if (echecs.length) console.error(message); else console.log(message);
    return { total: n, echecs: echecs };
  }
  window.galsaTesterHesabat = tester;
  if (/(?:^\?|&)tests(?:&|=|$)/.test(location.search)) window.galsaPret.then(tester);
})();
