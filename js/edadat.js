/* =========================================================
   Galsa — Page « الإعدادات » (edadat.html)

   1. Nom du cabinet (localStorage « galsa_cabinet ») : en tête des إيصالات.
   2. Champs personnalisés (localStorage « galsa_champs », voir js/base.js) :
      ajouter (nom + type نص / رقم / تاريخ / قائمة اختيارات), renommer,
      modifier les choix d'une liste, masquer / afficher.
      Jamais de suppression : un champ masqué garde ses valeurs dans
      chaque موكل / توكيل / جلسة (objet « extra », clé = id du champ).
   ========================================================= */

(function () {
  'use strict';

  const G = window.Galsa;

  /* --- 1. Nom du cabinet --- */
  const formCabinet = document.getElementById('form-cabinet');
  const champCabinet = document.getElementById('nom-cabinet');
  const okCabinet = document.getElementById('cabinet-ok');
  champCabinet.value = G.lireCabinet();
  formCabinet.addEventListener('submit', function (e) {
    e.preventDefault();
    G.ecrireCabinet(champCabinet.value);
    champCabinet.value = G.lireCabinet();
    okCabinet.hidden = false;
  });
  champCabinet.addEventListener('input', function () { okCabinet.hidden = true; });

  /* --- 2. Champs personnalisés --- */

  // « أ، ب\nج » → ['أ', 'ب', 'ج'] sans doublon (fonction pure)
  function decouperOptions(texte) {
    const vues = new Set();
    return String(texte || '').split(/[\n،,;]/).map(G.textePropre).filter(function (o) {
      const k = G.cleComparaison(o);
      if (!o || vues.has(k)) return false;
      vues.add(k);
      return true;
    });
  }

  // Nom déjà pris pour cette cible (autre champ) ?
  function nomPris(cible, nom, idSauf) {
    const k = G.cleComparaison(nom);
    return G.lireChamps().some(function (c) { return c.cible === cible && c.id !== idSauf && G.cleComparaison(c.nom) === k; });
  }

  const conteneur = document.getElementById('champs');
  let edition = null;   // { id, mode: 'nom' | 'options' }

  function htmlChamp(c) {
    const e = G.echapper;
    let h = '<li class="champ' + (c.masque ? ' is-masque' : '') + '" data-id="' + e(c.id) + '">' +
      '<div class="champ-entete"><span class="champ-nom">' + e(c.nom) + '</span>' +
      '<span class="badge">' + e(G.TYPES_CHAMPS[c.type]) + '</span>' +
      (c.masque ? '<span class="badge badge-masque">مخفي</span>' : '') + '</div>';
    if (c.type === 'liste') h += '<p class="champ-options">الاختيارات: ' + e((c.options || []).join('، ') || 'لسه مفيش') + '</p>';
    if (edition && edition.id === c.id) {
      const opt = edition.mode === 'options';
      h += '<form class="champ-edition" data-form="' + edition.mode + '" novalidate>' +
        '<label class="form-label" for="edit-' + e(c.id) + '">' + (opt ? 'الاختيارات (كل اختيار في سطر أو بينهم «،»)' : 'الاسم الجديد') + '</label>' +
        (opt
          ? '<textarea class="form-control" id="edit-' + e(c.id) + '" rows="4">' + e((c.options || []).join('\n')) + '</textarea>'
          : '<input class="form-control" id="edit-' + e(c.id) + '" type="text" maxlength="60" value="' + e(c.nom) + '">') +
        '<p class="form-error" role="alert" hidden></p>' +
        '<div class="form-boutons"><button type="submit" class="btn btn-primary btn-sm">احفظ</button>' +
        '<button type="button" class="btn btn-outline btn-sm" data-action="fermer">إلغاء</button></div></form>';
    } else {
      h += '<div class="champ-actions">' +
        '<button type="button" class="btn-link" data-action="nom">غيّر الاسم</button>' +
        (c.type === 'liste' ? '<button type="button" class="btn-link" data-action="options">عدّل الاختيارات</button>' : '') +
        '<button type="button" class="btn-link" data-action="masque">' + (c.masque ? 'أظهر الحقل' : 'اخفي الحقل') + '</button></div>';
    }
    return h + '</li>';
  }

  function afficher(focusSel) {
    const tous = G.lireChamps();
    conteneur.innerHTML = Object.keys(G.CIBLES_CHAMPS).map(function (cible) {
      const liste = tous.filter(function (c) { return c.cible === cible; });
      return '<section class="champs-cible" data-cible="' + cible + '" aria-labelledby="titre-' + cible + '">' +
        '<h3 class="champs-titre" id="titre-' + cible + '">حقول ' + G.CIBLES_CHAMPS[cible] + '</h3>' +
        (liste.length ? '<ul class="champs-liste">' + liste.map(htmlChamp).join('') + '</ul>' : '<p class="champs-vide">مفيش حقول إضافية لسه.</p>') +
        '<form class="nouveau-champ" data-nouveau="' + cible + '" novalidate>' +
        '<div class="grille"><div class="form-group"><label class="form-label" for="nom-' + cible + '">اسم الحقل الجديد</label>' +
        '<input class="form-control" id="nom-' + cible + '" name="nom" type="text" maxlength="60" autocomplete="off"></div>' +
        '<div class="form-group"><label class="form-label" for="type-' + cible + '">النوع</label>' +
        '<select class="form-control" id="type-' + cible + '" name="type">' +
        Object.keys(G.TYPES_CHAMPS).map(function (t) { return '<option value="' + t + '">' + G.TYPES_CHAMPS[t] + '</option>'; }).join('') +
        '</select></div></div>' +
        '<div class="form-group" data-options hidden><label class="form-label" for="options-' + cible + '">الاختيارات (كل اختيار في سطر أو بينهم «،»)</label>' +
        '<textarea class="form-control" id="options-' + cible + '" name="options" rows="3"></textarea></div>' +
        '<small class="form-hint">النوع مش بيتغيّر بعد الإضافة.</small>' +
        '<p class="form-error" role="alert" hidden></p>' +
        '<div><button type="submit" class="btn btn-outline btn-block-mobile">+ ضيف الحقل</button></div></form></section>';
    }).join('');
    if (focusSel) {
      const n = conteneur.querySelector(focusSel);
      if (n) n.focus();
    }
  }

  function erreur(form, message, champ) {
    const p = form.querySelector('.form-error');
    p.textContent = message;
    p.hidden = !message;
    if (message && champ) champ.focus();
  }

  // Type « قائمة اختيارات » : le champ des choix apparaît
  conteneur.addEventListener('change', function (e) {
    if (e.target.name !== 'type') return;
    const form = e.target.closest('form');
    form.querySelector('[data-options]').hidden = e.target.value !== 'liste';
  });

  conteneur.addEventListener('submit', function (e) {
    e.preventDefault();
    const form = e.target;
    const tous = G.lireChamps();
    // Nouveau champ
    if (form.dataset.nouveau) {
      const cible = form.dataset.nouveau;
      const nom = G.textePropre(form.elements.nom.value);
      const type = form.elements.type.value;
      const options = decouperOptions(form.elements.options.value);
      if (!nom) return erreur(form, 'اكتب اسم الحقل.', form.elements.nom);
      if (nomPris(cible, nom)) return erreur(form, 'فيه حقل بنفس الاسم ده.', form.elements.nom);
      if (type === 'liste' && !options.length) return erreur(form, 'اكتب اختيار واحد على الأقل.', form.elements.options);
      tous.push({ id: G.nouvelId('ch'), cible: cible, nom: nom, type: type, options: type === 'liste' ? options : [], masque: false });
      G.ecrireChamps(tous);
      afficher('#nom-' + cible);
      return;
    }
    // Renommer / modifier les choix
    const li = form.closest('[data-id]');
    const c = tous.find(function (x) { return x.id === li.dataset.id; });
    if (!c) return;
    const champ = form.querySelector('input, textarea');
    if (form.dataset.form === 'nom') {
      const nom = G.textePropre(champ.value);
      if (!nom) return erreur(form, 'اكتب الاسم.', champ);
      if (nomPris(c.cible, nom, c.id)) return erreur(form, 'فيه حقل بنفس الاسم ده.', champ);
      c.nom = nom;
    } else {
      const options = decouperOptions(champ.value);
      if (!options.length) return erreur(form, 'اكتب اختيار واحد على الأقل.', champ);
      c.options = options;   // une valeur déjà saisie qui n'est plus dans la liste reste gardée
    }
    G.ecrireChamps(tous);
    edition = null;
    afficher('[data-id="' + c.id + '"] [data-action="nom"]');
  });

  conteneur.addEventListener('click', function (e) {
    const b = e.target.closest('[data-action]');
    if (!b) return;
    const li = b.closest('[data-id]');
    const id = li && li.dataset.id;
    const action = b.dataset.action;
    if (action === 'fermer') {
      edition = null;
      afficher('[data-id="' + id + '"] [data-action="nom"]');
    } else if (action === 'nom' || action === 'options') {
      edition = { id: id, mode: action };
      afficher('#edit-' + id);
    } else if (action === 'masque') {
      const tous = G.lireChamps();
      const c = tous.find(function (x) { return x.id === id; });
      if (!c) return;
      c.masque = !c.masque;   // les valeurs ne sont jamais touchées
      G.ecrireChamps(tous);
      afficher('[data-id="' + id + '"] [data-action="masque"]');
    }
  });

  afficher();

  // Tests : edadat.html?tests ou galsaTesterEdadat()
  function tester() {
    const cas = [];
    const v = function (nom, o, a) { cas.push({ nom: nom, ok: JSON.stringify(o) === JSON.stringify(a), o: o, a: a }); };
    v('Choix découpés sans doublon', decouperOptions('ابتدائي، استئناف\nابتدائى ,  نقض'), ['ابتدائي', 'استئناف', 'نقض']);
    let echecs = 0;
    cas.forEach(function (c) {
      if (c.ok) console.log('✓ ' + c.nom);
      else { echecs++; console.error('✗ ' + c.nom + '\n  obtenu ' + JSON.stringify(c.o) + ', attendu ' + JSON.stringify(c.a)); }
    });
    console.log(echecs ? echecs + ' test(s) en échec sur ' + cas.length : 'Tous les tests passent (' + cas.length + ')');
    return echecs === 0;
  }
  window.galsaTesterEdadat = tester;
  if (/[?&]tests\b/.test(location.search)) tester();
})();
