/* =========================================================
   Galsa — Script de la page « اقترح علينا » (avis.html)

   Envoie le formulaire à Formspree en JavaScript (fetch POST,
   en-tête Accept: application/json) pour rester sur la page,
   puis affiche une confirmation ou une erreur dans la page.
   L'adresse Formspree est lue dans l'attribut action du formulaire.
   ========================================================= */

(function () {
  'use strict';

  const form = document.getElementById('form-avis');
  const carteForm = document.getElementById('carte-form');
  const champMessage = document.getElementById('message');
  const erreur = document.getElementById('erreur-avis');
  const bouton = document.getElementById('btn-envoyer');
  const merci = document.getElementById('merci');

  function afficherErreur(texte) {
    erreur.textContent = texte;
    erreur.hidden = false;
  }

  // Dès que l'utilisateur écrit, on retire l'état d'erreur
  champMessage.addEventListener('input', function () {
    champMessage.removeAttribute('aria-invalid');
    erreur.hidden = true;
  });

  // Bouton désactivé pendant l'envoi, pour éviter les doubles envois
  function enCours(actif) {
    bouton.disabled = actif;
    bouton.textContent = actif ? 'جاري الإرسال…' : 'ابعت';
  }

  form.addEventListener('submit', function (e) {
    e.preventDefault();
    erreur.hidden = true;

    // Seul le message est obligatoire
    if (!champMessage.value.trim()) {
      champMessage.setAttribute('aria-invalid', 'true');
      afficherErreur('اكتب اقتراحك الأول.');
      champMessage.focus();
      return;
    }

    enCours(true);

    fetch(form.action, {
      method: 'POST',
      body: new FormData(form),
      headers: { 'Accept': 'application/json' }
    })
      .then(function (reponse) {
        if (reponse.ok) {
          // Succès : on remplace le formulaire par la confirmation
          form.reset();
          carteForm.hidden = true;
          merci.hidden = false;
          merci.focus();
          return;
        }
        // Erreur renvoyée par Formspree (ex. formulaire non activé, limite atteinte)
        afficherErreur('حصلت مشكلة وما قدرناش نبعت اقتراحك. جرّب تاني بعد شوية.');
      })
      .catch(function () {
        // Pas de réseau ou serveur injoignable
        afficherErreur('مفيش اتصال بالإنترنت أو الخدمة مش متاحة دلوقتي. اتأكد من النت وجرّب تاني.');
      })
      .finally(function () {
        enCours(false);
      });
  });
})();
