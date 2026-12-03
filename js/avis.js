/* =========================================================
   Galsa — Script du questionnaire (avis.html)

   Aucun serveur : à l'envoi, on construit un message texte avec
   les réponses, puis un lien WhatsApp (wa.me) qui le pré-remplit.
   L'avocat n'a plus qu'à appuyer sur « إرسال » dans WhatsApp.
   Rien n'est stocké.
   ========================================================= */

// Numéro WhatsApp qui reçoit les réponses, au format international
// SANS « + » ni espaces (ex. Égypte : 2010XXXXXXXX).
// Laissé VIDE : le lien ouvre alors WhatsApp et l'avocat choisit le
// destinataire. Une fois rempli, le message arrive directement à ce numéro.
const NUMERO_WHATSAPP = '';

(function () {
  'use strict';

  const form = document.getElementById('form-avis');
  const carteForm = document.getElementById('carte-form');
  const erreur = document.getElementById('erreur-avis');
  const merci = document.getElementById('merci');
  const lienWhatsapp = document.getElementById('lien-whatsapp');
  const apercu = document.getElementById('apercu-message');
  const btnCopier = document.getElementById('btn-copier');
  const blocAutre = document.getElementById('bloc-outil-autre');

  // ---------- Utilitaires ----------

  // Chiffres arabes → occidentaux, sans espaces ni tirets (pour le téléphone)
  function normaliserTelephone(v) {
    return v
      .replace(/[٠-٩]/g, function (c) { return String(c.charCodeAt(0) - 0x0660); })
      .replace(/[\s\-]/g, '');
  }

  function enChiffresArabes(v) {
    return String(v).replace(/\d/g, function (c) { return '٠١٢٣٤٥٦٧٨٩'[c]; });
  }

  // Valeur du bouton radio coché d'un groupe ('' si aucun)
  function radio(nom) {
    const coche = form.querySelector('input[name="' + nom + '"]:checked');
    return coche ? coche.value : '';
  }

  // Valeurs des cases cochées d'un groupe
  function cases(nom) {
    return Array.prototype.map.call(
      form.querySelectorAll('input[name="' + nom + '"]:checked'),
      function (c) { return c.value; }
    );
  }

  // ---------- Affichage conditionnel : « حاجة تانية » ----------
  document.getElementById('out-4').addEventListener('change', function (e) {
    blocAutre.hidden = !e.target.checked;
    if (e.target.checked) document.getElementById('outil-autre').focus();
  });

  // Efface les erreurs dès que l'utilisateur répond
  form.addEventListener('change', function (e) {
    const q = e.target.closest('.question');
    if (q) q.classList.remove('has-error');
    erreur.hidden = true;
  });

  // ---------- Validation ----------

  // Questions obligatoires : identifiant du bloc + test de réponse
  const OBLIGATOIRES = [
    { id: 'q-affaires', ok: function () { return !!radio('affaires'); } },
    { id: 'q-outils',   ok: function () { return cases('outils').length > 0; } },
    { id: 'q-rate',     ok: function () { return !!radio('rate'); } },
    { id: 'q-note',     ok: function () { return !!radio('note'); } },
    { id: 'q-prix',     ok: function () { return !!radio('prix'); } }
  ];

  function valider() {
    let premiere = null;
    OBLIGATOIRES.forEach(function (q) {
      const bloc = document.getElementById(q.id);
      const ok = q.ok();
      bloc.classList.toggle('has-error', !ok);
      if (!ok && !premiere) premiere = bloc;
    });
    if (premiere) {
      erreur.textContent = 'من فضلك جاوب على الأسئلة المتعلّمة بالأحمر.';
      erreur.hidden = false;
      premiere.scrollIntoView({ behavior: 'smooth', block: 'center' });
      return false;
    }

    const tel = normaliserTelephone(form.elements.telephone.value);
    if (tel && !/^01[0125]\d{8}$/.test(tel)) {
      erreur.textContent = 'رقم الموبايل لازم يكون ١١ رقم ويبدأ بـ 010 أو 011 أو 012 أو 015، أو سيبه فاضي.';
      erreur.hidden = false;
      form.elements.telephone.focus();
      return false;
    }
    return true;
  }

  // ---------- Construction du message WhatsApp ----------

  function construireMessage() {
    const outils = cases('outils').map(function (o) {
      const autre = form.elements.outilAutre.value.trim();
      return (o === 'حاجة تانية' && autre) ? 'حاجة تانية (' + autre + ')' : o;
    });
    const pourquoi = form.elements.prixPourquoi.value.trim();
    const manque = form.elements.manque.value.trim();
    const tel = normaliserTelephone(form.elements.telephone.value);

    const lignes = [
      'رأيي في جلسة',
      '',
      '١. عدد القضايا: ' + radio('affaires'),
      '٢. بسجّل الجلسات في: ' + outils.join('، '),
      '٣. فاتتني جلسة أو ميعاد قبل كده: ' + radio('rate'),
      '٤. الديمو مفيد: ' + enChiffresArabes(radio('note')) + ' من ٥',
      '٥. أدفع ١٩٩ ج.م في الشهر: ' + radio('prix') + (pourquoi ? ' — ' + pourquoi : ''),
      '٦. الناقص: ' + (manque || '—'),
      '٧. موبايل للتجربة: ' + (tel || '—')
    ];
    return lignes.join('\n');
  }

  // wa.me/<numéro>?text=… si un numéro est configuré, sinon wa.me/?text=…
  function lienWa(message) {
    return 'https://wa.me/' + NUMERO_WHATSAPP + '?text=' + encodeURIComponent(message);
  }

  // ---------- Envoi ----------

  form.addEventListener('submit', function (e) {
    e.preventDefault();
    if (!valider()) return;

    const message = construireMessage();
    lienWhatsapp.href = lienWa(message);
    apercu.textContent = message;
    btnCopier.textContent = 'انسخ الرد';

    carteForm.hidden = true;
    merci.hidden = false;
    merci.focus();
    merci.scrollIntoView({ behavior: 'smooth', block: 'start' });
  });

  // Copie du message (si WhatsApp n'est pas installé, par exemple sur ordinateur)
  btnCopier.addEventListener('click', function () {
    const texte = apercu.textContent;
    function ok() { btnCopier.textContent = 'اتنسخ ✓'; }
    if (navigator.clipboard && window.isSecureContext) {
      navigator.clipboard.writeText(texte).then(ok, function () { copieSecours(texte); ok(); });
    } else {
      copieSecours(texte);
      ok();
    }
  });

  // Copie « à l'ancienne » pour les navigateurs sans API Clipboard
  function copieSecours(texte) {
    const zone = document.createElement('textarea');
    zone.value = texte;
    zone.setAttribute('readonly', '');
    zone.style.position = 'fixed';
    zone.style.opacity = '0';
    document.body.appendChild(zone);
    zone.select();
    try { document.execCommand('copy'); } catch (err) { /* rien de plus à faire */ }
    document.body.removeChild(zone);
  }

  // Retour au formulaire, réponses conservées
  document.getElementById('btn-modifier').addEventListener('click', function () {
    merci.hidden = true;
    carteForm.hidden = false;
    carteForm.scrollIntoView({ behavior: 'smooth', block: 'start' });
  });
})();
