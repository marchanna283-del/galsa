/* =========================================================
   Galsa — Script de la page d'accueil (index.html)
   - Année courante dans le pied de page
   - Formulaire de liste d'attente : validation simple,
     enregistrement dans localStorage, message de remerciement
   Aucune donnée n'est envoyée à un serveur (V0 de démo).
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

    // Enregistrement local (pas de serveur pour l'instant)
    enregistrer({
      nom: nom,
      telephone: tel,
      ville: champVille.value,
      avocats: champTaille.value,
      date: new Date().toISOString()
    });

    // On remercie même si localStorage est indisponible (navigation privée) :
    // c'est une démo, l'important est le parcours utilisateur.
    merciNomEl.textContent = nom;
    form.hidden = true;
    merciEl.hidden = false;
    merciEl.setAttribute('tabindex', '-1');
    merciEl.focus();
  });
})();
