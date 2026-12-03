/* =========================================================
   Galsa — Script de la page d'accueil (index.html)
   - Année courante dans le pied de page
   - Formulaire de liste d'attente : validation, envoi à Formspree
     (source principale : l'inscription arrive par mail), copie de
     secours dans localStorage, message de remerciement ou d'erreur.
   ========================================================= */

(function () {
  'use strict';

  // Clé localStorage où l'on garde les inscriptions (tableau d'objets)
  var STORAGE_KEY = 'galsa_waitlist';

  // ---------- Année dans le pied de page ----------
  var yearEl = document.getElementById('year');
  if (yearEl) {
    yearEl.textContent = new Date().getFullYear();
  }

  // ---------- Utilitaires localStorage (protégés par try/catch) ----------

  // Lit la liste des inscrits ; renvoie [] si vide ou inaccessible
  function lireListe() {
    try {
      var brut = localStorage.getItem(STORAGE_KEY);
      var liste = brut ? JSON.parse(brut) : [];
      return Array.isArray(liste) ? liste : [];
    } catch (e) {
      return [];
    }
  }

  // Ajoute une inscription ; renvoie false si le stockage échoue
  function enregistrer(inscription) {
    try {
      var liste = lireListe();
      liste.push(inscription);
      localStorage.setItem(STORAGE_KEY, JSON.stringify(liste));
      return true;
    } catch (e) {
      return false;
    }
  }

  // Convertit les chiffres arabes-indiens (٠١٢…) en chiffres latins,
  // puis retire espaces et tirets : "٠١٠ ١٢٣٤-٥٦٧٨" → "01012345678"
  function normaliserTelephone(valeur) {
    return valeur
      .replace(/[٠-٩]/g, function (c) { return String(c.charCodeAt(0) - 0x0660); })
      .replace(/[\s\-]/g, '');
  }

  // Numéro mobile égyptien : 11 chiffres commençant par 010, 011, 012 ou 015
  function telephoneValide(tel) {
    return /^01[0125]\d{8}$/.test(tel);
  }

  // ---------- Formulaire de liste d'attente ----------
  var form = document.getElementById('waitlist-form');
  if (!form) return;

  var erreurEl = document.getElementById('wl-error');
  var merciEl = document.getElementById('wl-thanks');
  var merciNomEl = document.getElementById('wl-thanks-name');
  var bouton = document.getElementById('wl-submit');
  var TEXTE_BOUTON = bouton.textContent;

  // Bouton désactivé pendant l'envoi, pour éviter les doubles inscriptions
  function enCours(actif) {
    bouton.disabled = actif;
    bouton.textContent = actif ? 'جاري الإرسال...' : TEXTE_BOUTON;
  }

  // Affiche un message d'erreur et met le focus sur le champ concerné
  function afficherErreur(message, champ) {
    erreurEl.textContent = message;
    erreurEl.hidden = false;
    if (champ) {
      champ.setAttribute('aria-invalid', 'true');
      champ.focus();
    }
  }

  // Efface l'état d'erreur dès que l'utilisateur corrige un champ
  form.addEventListener('input', function (e) {
    e.target.removeAttribute('aria-invalid');
    erreurEl.hidden = true;
  });

  form.addEventListener('submit', function (e) {
    e.preventDefault();

    var champNom = form.elements.name;
    var champTel = form.elements.phone;
    var champVille = form.elements.city;
    var champTaille = form.elements.lawyers;

    var nom = champNom.value.trim();
    var tel = normaliserTelephone(champTel.value);

    // Validation, champ par champ, dans l'ordre d'affichage
    if (nom.length < 2) {
      return afficherErreur('من فضلك اكتب اسمك.', champNom);
    }
    if (!telephoneValide(tel)) {
      return afficherErreur('رقم الموبايل لازم يكون ١١ رقم ويبدأ بـ 010 أو 011 أو 012 أو 015.', champTel);
    }
    if (!champVille.value) {
      return afficherErreur('من فضلك اختار المدينة.', champVille);
    }
    if (!champTaille.value) {
      return afficherErreur('من فضلك اختار عدد المحامين في المكتب.', champTaille);
    }

    // Données envoyées à Formspree : on part des champs du formulaire
    // (dont _subject et _gotcha), puis on envoie les valeurs nettoyées
    // et le libellé lisible du nombre d'avocats (« من ٢ لـ ٥ » plutôt que « 2-5 »).
    var donnees = new FormData(form);
    donnees.set('name', nom);
    donnees.set('phone', tel);
    donnees.set('lawyers', champTaille.options[champTaille.selectedIndex].text);

    erreurEl.hidden = true;
    enCours(true);

    fetch(form.action, {
      method: 'POST',
      body: donnees,
      headers: { 'Accept': 'application/json' }
    })
      .then(function (reponse) {
        if (!reponse.ok) {
          // Erreur renvoyée par Formspree (formulaire non activé, limite atteinte…)
          afficherErreur('حصلت مشكلة وما قدرناش نسجّلك. جرّب تاني بعد شوية.');
          return;
        }

        // Copie locale de secours (Formspree reste la source principale)
        enregistrer({
          nom: nom,
          telephone: tel,
          ville: champVille.value,
          avocats: champTaille.value,
          date: new Date().toISOString()
        });

        merciNomEl.textContent = nom;
        form.hidden = true;
        merciEl.hidden = false;
        merciEl.setAttribute('tabindex', '-1');
        merciEl.focus();
      })
      .catch(function () {
        // Pas de réseau ou service injoignable : le formulaire reste rempli pour réessayer
        afficherErreur('مفيش اتصال بالإنترنت أو الخدمة مش متاحة دلوقتي. اتأكد من النت وجرّب تاني.');
      })
      .finally(function () {
        enCours(false);
      });
  });
})();
