/* =========================================================
   Galsa — Page « التقارير » (taqarir.html)
   Rapports simples sur une période : جلسات (par محكمة), توكيلات
   (par مكتب / نوع / سنة), المتبقي sur chaque موكل, دفعات et مصروفات.
   Imprimables (CSS print) et exportables en Excel (SheetJS, chargé à la
   demande depuis cdnjs ; sinon fichier CSV qui s'ouvre dans Excel).
   Lecture seule : agenda (localStorage), registre et comptes (IndexedDB).
   ========================================================= */
(function () {
  'use strict';

  const G = window.Galsa;
  const e = G.echapper;
  const TAILLE_LOT = 100;
  const MODE_PERF = /(?:^\?|&)perf(?:&|=|$)/.test(location.search);
  const NOM_BASE = MODE_PERF ? 'galsa-perf' : G.NOM_BASE;

  /* ---------------------------------------------------------
     1. Fonctions pures (testées)
     --------------------------------------------------------- */

  // Périodes toutes faites, par rapport à « aujourd'hui » (AAAA-MM-JJ)
  function periodePreset(nom, jour) {
    const a = +jour.slice(0, 4);
    const m = +jour.slice(5, 7);
    const fin = function (an, mois) { return G.aujourdhui(new Date(an, mois, 0)); };   // dernier jour du mois
    const debut = function (an, mois) { return an + '-' + String(mois).padStart(2, '0') + '-01'; };
    if (nom === 'mois') return { debut: debut(a, m), fin: fin(a, m) };
    if (nom === 'moisPrecedent') { const am = m === 1 ? a - 1 : a; const mm = m === 1 ? 12 : m - 1; return { debut: debut(am, mm), fin: fin(am, mm) }; }
    if (nom === 'annee') return { debut: a + '-01-01', fin: a + '-12-31' };
    if (nom === 'semaine') {
      const d = new Date(a, m - 1, +jour.slice(8, 10));
      const f = new Date(d); f.setDate(f.getDate() + 6);
      return { debut: jour, fin: G.aujourdhui(f) };
    }
    return { debut: '', fin: '' };   // كل الفترات
  }

  // Cellule typée : la page formate (chiffres arabes), l'export garde la valeur brute
  function cel(v, t) { return { v: v == null ? '' : v, t: t || 'texte' }; }

  function libelleAffaire(a) {
    return ((a.nature ? a.nature + ' ' : '') + 'رقم ' + (a.numero || '؟') + (a.annee ? ' لسنة ' + a.annee : '')).trim();
  }

  // جلسات de la période, regroupées par محكمة (la plus chargée d'abord), triées par date
  function rapportJalasat(audiences, debut, fin, champs) {
    const groupes = new Map();
    audiences.forEach(function (a) {
      if (!a || !a.date || !G.dansPeriode(a.date, debut, fin)) return;
      const t = (a.tribunal || '').trim() || 'من غير محكمة';
      if (!groupes.has(t)) groupes.set(t, []);
      groupes.get(t).push(a);
    });
    const liste = Array.from(groupes.entries()).map(function (g) {
      return { groupe: g[0], lignes: g[1].sort(function (x, y) { return x.date.localeCompare(y.date); }) };
    }).sort(function (x, y) { return y.lignes.length - x.lignes.length || x.groupe.localeCompare(y.groupe, 'ar'); });
    champs = champs || [];
    return {
      titre: 'جلسات الفترة حسب المحكمة',
      colonnes: ['المحكمة', 'التاريخ', 'القضية', 'الدائرة', 'الموكل', 'القرار'].concat(champs.map(function (c) { return c.nom; })),
      groupes: liste.map(function (g) {
        return {
          titre: g.groupe, nb: g.lignes.length,
          lignes: g.lignes.map(function (a) {
            return [cel(g.groupe), cel(a.date, 'date'), cel(libelleAffaire(a)), cel(a.circuit), cel(a.client), cel(a.decision)].concat(champs.map(function (c) {
              return cel(a.extra ? a.extra[c.id] : '', c.type === 'date' ? 'date' : (c.type === 'nombre' ? 'nombre' : 'texte'));
            }));
          })
        };
      }),
      resume: [['عدد الجلسات', liste.reduce(function (s, g) { return s + g.lignes.length; }, 0)], ['عدد المحاكم', liste.length]]
    };
  }

  const AXES = { bureau: 'مكتب التوثيق', type: 'نوع التوكيل', annee: 'السنة' };

  // توكيلات par مكتب / نوع / سنة : nombre, ساري, ملغي. La période porte sur la date du توكيل.
  function rapportTawkilat(procurations, axe, debut, fin) {
    const groupes = new Map();
    let total = 0;
    procurations.forEach(function (p) {
      if ((debut || fin) && !G.dansPeriode(p.date, debut, fin)) return;
      let cle = axe === 'annee' ? G.chiffresOccidentaux(p.annee || '') : (p[axe] || '').trim();
      if (!cle) cle = 'من غير ' + AXES[axe];
      let g = groupes.get(cle);
      if (!g) { g = { valeur: cle, total: 0, sari: 0, malghi: 0 }; groupes.set(cle, g); }
      g.total++;
      if (p.annule) g.malghi++; else g.sari++;
      total++;
    });
    const liste = Array.from(groupes.values()).sort(axe === 'annee'
      ? function (x, y) { return String(y.valeur).localeCompare(String(x.valeur)); }
      : function (x, y) { return y.total - x.total || x.valeur.localeCompare(y.valeur, 'ar'); });
    return {
      titre: 'التوكيلات حسب ' + AXES[axe],
      colonnes: [AXES[axe], 'العدد', 'ساري', 'ملغي'],
      lignes: liste.map(function (g) { return [cel(g.valeur, axe === 'annee' ? 'annee' : 'texte'), cel(g.total, 'nombre'), cel(g.sari, 'nombre'), cel(g.malghi, 'nombre')]; }),
      pied: [cel('الإجمالي'), cel(total, 'nombre'), cel(liste.reduce(function (s, g) { return s + g.sari; }, 0), 'nombre'), cel(liste.reduce(function (s, g) { return s + g.malghi; }, 0), 'nombre')],
      resume: [['عدد التوكيلات', total]]
    };
  }

  // المتبقي sur chaque موكل à la fin de la période (écritures jusqu'à cette date)
  function rapportReste(comptes, clientsParId, fin) {
    const retenues = comptes.filter(function (x) { return !fin || (x.date && x.date <= fin); });
    const lignes = [];
    let total = 0;
    G.parClient(retenues).forEach(function (liste, id) {
      const s = G.soldeDe(liste);
      if (!s.reste) return;
      const c = clientsParId.get(id);
      lignes.push({ nom: c ? c.nom : 'موكل اتمسح', s: s });
      total = Math.round((total + s.reste) * 100) / 100;
    });
    lignes.sort(function (x, y) { return y.s.reste - x.s.reste; });
    return {
      titre: 'المتبقي على كل موكل' + (fin ? ' لحد ' + G.dateLisible(fin) : ''),
      colonnes: ['الموكل', 'الأتعاب المتفق عليها', 'المصروفات', 'المدفوع', 'المتبقي'],
      lignes: lignes.map(function (l) { return [cel(l.nom), cel(l.s.atab, 'montant'), cel(l.s.masrouf, 'montant'), cel(l.s.dofaa, 'montant'), cel(l.s.reste, 'montant')]; }),
      pied: [cel('الإجمالي'), cel(''), cel(''), cel(''), cel(total, 'montant')],
      resume: [['عدد الموكلين', lignes.length], ['الإجمالي', G.formatMontant(total)]]
    };
  }

  // دفعات et مصروفات de la période, par date
  function rapportMouvements(comptes, clientsParId, debut, fin) {
    const liste = comptes.filter(function (x) {
      return (x.nature === 'dofaa' || x.nature === 'masrouf') && G.dansPeriode(x.date, debut, fin);
    }).sort(function (x, y) { return String(x.date).localeCompare(String(y.date)); });
    let entrees = 0;
    let sorties = 0;
    liste.forEach(function (x) {
      if (x.nature === 'dofaa') entrees = Math.round((entrees + x.montant) * 100) / 100;
      else sorties = Math.round((sorties + x.montant) * 100) / 100;
    });
    return {
      titre: 'الدفعات والمصروفات',
      colonnes: ['التاريخ', 'الموكل', 'النوع', 'التفاصيل', 'دفعات', 'مصروفات'],
      lignes: liste.map(function (x) {
        const c = clientsParId.get(x.client);
        return [cel(x.date, 'date'), cel(c ? c.nom : 'موكل اتمسح'), cel(x.nature === 'dofaa' ? 'دفعة' : 'مصروف'),
          cel([x.nature === 'dofaa' ? x.mode : x.categorie, x.recu ? 'إيصال ' + x.recu : '', x.notes].filter(Boolean).join(' · ')),
          cel(x.nature === 'dofaa' ? x.montant : '', 'montant'), cel(x.nature === 'masrouf' ? x.montant : '', 'montant')];
      }),
      pied: [cel('الإجمالي'), cel(''), cel(''), cel('الصافي: ' + G.formatMontant(entrees - sorties)), cel(entrees, 'montant'), cel(sorties, 'montant')],
      resume: [['الدفعات', G.formatMontant(entrees)], ['المصروفات', G.formatMontant(sorties)], ['الصافي', G.formatMontant(entrees - sorties)]]
    };
  }

  // Tableau à exporter : en-têtes + lignes (valeurs brutes, dates AAAA-MM-JJ, montants en nombres)
  function tableauExport(r) {
    const lignes = r.groupes ? [].concat.apply([], r.groupes.map(function (g) { return g.lignes; })) : r.lignes;
    const aoa = [r.colonnes].concat(lignes.map(function (l) { return l.map(function (c) { return c.v; }); }));
    if (r.pied) aoa.push(r.pied.map(function (c) { return c.v; }));
    return aoa;
  }

  // Texte d'une cellule à l'écran
  function texteCellule(c) {
    if (c.v === '' || c.v == null) return '';
    if (c.t === 'date') return G.dateLisible(c.v);
    if (c.t === 'montant') return G.formatMontant(c.v);
    if (c.t === 'nombre') return G.nombreLisible(c.v);
    return G.enChiffresArabes(c.v);
  }

  // CSV (secours si SheetJS ne charge pas) : BOM UTF-8 pour qu'Excel lise l'arabe
  function enCSV(aoa) {
    return '﻿' + aoa.map(function (l) {
      return l.map(function (v) {
        const s = String(v == null ? '' : v);
        return /[",\n;]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
      }).join(',');
    }).join('\r\n');
  }

  /* ---------------------------------------------------------
     2. Données
     --------------------------------------------------------- */

  const D = { clients: new Map(), procurations: [], comptes: [], pret: false };

  /* ---------------------------------------------------------
     3. Page
     --------------------------------------------------------- */

  const $ = function (id) { return document.getElementById(id); };
  const el = {
    rapport: $('choix-rapport'), periode: $('choix-periode'), debut: $('date-debut'), fin: $('date-fin'),
    groupeDates: $('groupe-dates'), groupeAxe: $('groupe-axe'), axe: $('choix-axe'),
    titre: $('titre-rapport'), sousTitre: $('sous-titre-rapport'), resume: $('resume-rapport'),
    table: $('table-rapport'), vide: $('vide-rapport'), pied: $('pied-rapport'),
    imprimer: $('btn-imprimer'), excel: $('btn-excel'), statut: $('statut-export'), alerte: $('alerte-stockage'), perf: $('perf')
  };

  let courant = null;
  let lignesAffichees = [];
  let nbAffiche = TAILLE_LOT;

  function periode() {
    if (el.periode.value === 'perso') {
      return { debut: G.lireDateSaisie(el.debut.value) || '', fin: G.lireDateSaisie(el.fin.value) || '' };
    }
    return periodePreset(el.periode.value, G.aujourdhui());
  }

  function texteperiode(p) {
    if (!p.debut && !p.fin) return 'كل الفترات';
    if (p.debut && p.fin) return 'من ' + G.dateLisible(p.debut) + ' لحد ' + G.dateLisible(p.fin);
    return p.debut ? 'من ' + G.dateLisible(p.debut) : 'لحد ' + G.dateLisible(p.fin);
  }

  function calculer() {
    const p = periode();
    const type = el.rapport.value;
    if (type === 'jalasat') return rapportJalasat(G.lireAudiences(), p.debut, p.fin, G.champsDe('audiences', false));
    if (type === 'tawkilat') return rapportTawkilat(D.procurations, el.axe.value, p.debut, p.fin);
    if (type === 'reste') return rapportReste(D.comptes, D.clients, p.fin);
    return rapportMouvements(D.comptes, D.clients, p.debut, p.fin);
  }

  function htmlLigne(l, classe) {
    return '<tr' + (classe ? ' class="' + classe + '"' : '') + '>' + l.map(function (c) {
      return '<td' + (c.t === 'texte' ? '' : ' class="col-nombre"') + '>' + e(texteCellule(c)) + '</td>';
    }).join('') + '</tr>';
  }

  function afficher() {
    const p = periode();
    el.groupeDates.hidden = el.periode.value !== 'perso';
    el.groupeAxe.hidden = el.rapport.value !== 'tawkilat';
    courant = calculer();
    el.titre.textContent = courant.titre;
    el.sousTitre.textContent = el.rapport.value === 'reste' ? (p.fin ? 'الحساب لحد آخر يوم في الفترة' : 'كل الحركات لحد النهارده') : texteperiode(p);
    el.resume.innerHTML = courant.resume.map(function (r) {
      return '<div class="tuile"><span class="tuile-titre">' + e(r[0]) + '</span><strong class="tuile-valeur">' + e(typeof r[1] === 'number' ? G.nombreLisible(r[1]) : r[1]) + '</strong></div>';
    }).join('');
    // Lignes à afficher (rapport par groupes : une ligne d'en-tête par محكمة)
    lignesAffichees = [];
    if (courant.groupes) {
      courant.groupes.forEach(function (g) {
        lignesAffichees.push({ separateur: g.titre + ' (' + G.nombreLisible(g.nb) + (g.nb === 1 ? ' جلسة)' : ' جلسات)') });
        g.lignes.forEach(function (l) { lignesAffichees.push({ cellules: l.slice(1) }); });
      });
    } else {
      courant.lignes.forEach(function (l) { lignesAffichees.push({ cellules: l }); });
    }
    nbAffiche = TAILLE_LOT;
    dessiner();
    el.statut.hidden = true;
  }

  function dessiner() {
    const colonnes = courant.groupes ? courant.colonnes.slice(1) : courant.colonnes;
    const vide = !lignesAffichees.length;
    el.vide.hidden = !vide;
    el.table.hidden = vide;
    el.excel.disabled = vide;
    if (vide) { el.table.innerHTML = ''; el.pied.hidden = true; return; }
    const n = Math.min(nbAffiche, lignesAffichees.length);
    el.table.innerHTML = '<thead><tr>' + colonnes.map(function (c) { return '<th scope="col">' + e(c) + '</th>'; }).join('') + '</tr></thead><tbody>' +
      lignesAffichees.slice(0, n).map(function (l) {
        return l.separateur ? '<tr class="ligne-separateur"><td colspan="' + colonnes.length + '">' + e(l.separateur) + '</td></tr>' : htmlLigne(l.cellules);
      }).join('') + '</tbody>' + (courant.pied && n === lignesAffichees.length ? '<tfoot>' + htmlLigne(courant.pied, 'ligne-total') + '</tfoot>' : '');
    el.pied.hidden = n >= lignesAffichees.length;
    el.pied.querySelector('.lot-compteur').textContent = 'ظاهر ' + G.nombreLisible(n) + ' من ' + G.nombreLisible(lignesAffichees.length) + ' سطر (الطباعة والتصدير فيهم كل السطور)';
    el.pied.querySelector('.lot-plus').textContent = 'عرض الكل';
  }

  el.pied.querySelector('.lot-plus').addEventListener('click', function () { nbAffiche = Infinity; dessiner(); });

  [el.rapport, el.periode, el.axe, el.debut, el.fin].forEach(function (x) { x.addEventListener('change', function () { if (D.pret) afficher(); }); });

  // Impression : toutes les lignes d'abord
  el.imprimer.addEventListener('click', function () {
    if (nbAffiche < lignesAffichees.length) { nbAffiche = Infinity; dessiner(); }
    window.print();
  });
  window.addEventListener('beforeprint', function () {
    if (courant && nbAffiche < lignesAffichees.length) { nbAffiche = Infinity; dessiner(); }
  });

  function nomFichier() {
    return 'galsa-' + el.rapport.value + '-' + G.aujourdhui() ;
  }
  function telecharger(blob, nom) {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url; a.download = nom;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(function () { URL.revokeObjectURL(url); }, 2000);
  }
  function statut(texte, erreur) {
    el.statut.textContent = texte;
    el.statut.classList.toggle('is-erreur', !!erreur);
    el.statut.hidden = false;
  }

  el.excel.addEventListener('click', function () {
    if (!courant) return;
    const aoa = tableauExport(courant);
    el.excel.disabled = true;
    statut('بنجهّز ملف Excel…');
    G.chargerSheetJS().then(function (XLSX) {
      const feuille = XLSX.utils.aoa_to_sheet(aoa);
      feuille['!cols'] = aoa[0].map(function () { return { wch: 20 }; });
      const classeur = XLSX.utils.book_new();
      classeur.Workbook = { Views: [{ RTL: true }] };
      XLSX.utils.book_append_sheet(classeur, feuille, 'تقرير');
      XLSX.writeFile(classeur, nomFichier() + '.xlsx');
      statut('اتنزّل ملف Excel ✓');
    }).catch(function () {
      // Sans connexion ou bibliothèque bloquée : CSV (s'ouvre aussi dans Excel)
      telecharger(new Blob([enCSV(aoa)], { type: 'text/csv;charset=utf-8' }), nomFichier() + '.csv');
      statut('ما قدرناش نحمّل أداة Excel (محتاجة إنترنت أول مرة)، فنزّلنا ملف CSV بيتفتح في Excel.', true);
    }).then(function () { el.excel.disabled = false; });
  });

  /* ---------------------------------------------------------
     4. Chargement
     --------------------------------------------------------- */

  const t0 = performance.now();
  window.galsaPret = G.ouvrirBase(NOM_BASE).then(function (db) {
    return Promise.all([G.lireMagasin(db, 'clients'), G.lireMagasin(db, 'procurations'), G.lireMagasin(db, 'comptes')]).then(function (r) {
      db.close();
      return r;
    });
  }).then(function (r) {
    D.clients = new Map(r[0].map(function (c) { return [c.id, c]; }));
    D.procurations = r[1];
    D.comptes = r[2];
  }).catch(function () {
    el.alerte.hidden = false;
  }).then(function () {
    const t1 = performance.now();
    D.pret = true;
    afficher();
    const t2 = performance.now();
    const main = document.querySelector('main');
    main.removeAttribute('aria-busy');
    main.inert = false;
    if (MODE_PERF) {
      // Chaque rapport sur toute la base
      const temps = {};
      el.periode.value = 'tout';
      ['jalasat', 'tawkilat', 'reste', 'mouvements'].forEach(function (r) {
        el.rapport.value = r;
        const a = performance.now();
        afficher();
        temps[r] = Math.round(performance.now() - a);
      });
      el.rapport.value = 'jalasat'; el.periode.value = 'mois'; afficher();
      window.galsaPerf = Object.assign({ chargement: Math.round(t1 - t0), premier: Math.round(t2 - t1), clients: D.clients.size, procurations: D.procurations.length, comptes: D.comptes.length }, temps);
      el.perf.hidden = false;
      el.perf.textContent = 'قياس (بيانات تجربة): ' + G.nombreLisible(D.clients.size) + ' موكل، ' + G.nombreLisible(D.procurations.length) + ' توكيل، ' +
        G.nombreLisible(D.comptes.length) + ' حركة · التحميل ' + G.nombreLisible(window.galsaPerf.chargement) + ' ms · التوكيلات ' + G.nombreLisible(temps.tawkilat) +
        ' ms · المتبقي ' + G.nombreLisible(temps.reste) + ' ms · الحركات ' + G.nombreLisible(temps.mouvements) + ' ms';
    }
  });

  /* ---------------------------------------------------------
     5. Tests : galsaTesterTaqarir() ou taqarir.html?tests
     --------------------------------------------------------- */

  function tester() {
    const echecs = [];
    let n = 0;
    function verifier(nom, obtenu, attendu) {
      n++;
      if (JSON.stringify(obtenu) !== JSON.stringify(attendu)) echecs.push(nom + ' : obtenu ' + JSON.stringify(obtenu) + ', attendu ' + JSON.stringify(attendu));
    }
    verifier('Période : ce mois', periodePreset('mois', '2026-02-14'), { debut: '2026-02-01', fin: '2026-02-28' });
    verifier('Période : mois précédent (janvier → décembre)', periodePreset('moisPrecedent', '2026-01-10'), { debut: '2025-12-01', fin: '2025-12-31' });
    verifier('Période : année', periodePreset('annee', '2026-07-01'), { debut: '2026-01-01', fin: '2026-12-31' });
    verifier('Période : 7 jours', periodePreset('semaine', '2026-12-28'), { debut: '2026-12-28', fin: '2027-01-03' });
    verifier('Période : tout', periodePreset('tout', '2026-07-01'), { debut: '', fin: '' });

    const A = [
      { tribunal: 'محكمة أ', date: '2026-03-02', numero: '1', annee: '2026', client: 'فلان' },
      { tribunal: 'محكمة ب', date: '2026-03-05', numero: '2', annee: '2026' },
      { tribunal: 'محكمة أ', date: '2026-03-01', numero: '3', annee: '2025', extra: { ch1: 'ملف ٧' } },
      { tribunal: 'محكمة أ', date: '2026-04-01', numero: '4', annee: '2026' },
      { tribunal: '', date: '2026-03-09', numero: '5', annee: '2026' }
    ];
    const rj = rapportJalasat(A, '2026-03-01', '2026-03-31', [{ id: 'ch1', nom: 'رقم الملف', type: 'texte' }]);
    verifier('جلسات : groupes par محكمة (le plus chargé d\'abord)', rj.groupes.map(function (g) { return [g.titre, g.nb]; }), [['محكمة أ', 2], ['محكمة ب', 1], ['من غير محكمة', 1]]);
    verifier('جلسات : triées par date dans le groupe', rj.groupes[0].lignes.map(function (l) { return l[1].v; }), ['2026-03-01', '2026-03-02']);
    verifier('جلسات : total', rj.resume[0][1], 4);
    verifier('جلسات : champ personnalisé en colonne', [rj.colonnes[6], rj.groupes[0].lignes[0][6].v], ['رقم الملف', 'ملف ٧']);
    verifier('جلسات : export (en-tête + 4 lignes)', tableauExport(rj).length, 5);

    const P = [
      { bureau: 'سيدي جابر', type: 'عام قضايا', annee: '2026', date: '2026-01-05' },
      { bureau: 'سيدي جابر', type: 'خاص', annee: '2025', date: '2025-06-01', annule: true },
      { bureau: 'المنشية', type: 'عام قضايا', annee: '٢٠٢٦', date: '2026-02-01' },
      { bureau: '', type: 'عام قضايا', annee: '2024' }
    ];
    const rb = rapportTawkilat(P, 'bureau', '', '');
    verifier('توكيلات par مكتب', rb.lignes.map(function (l) { return [l[0].v, l[1].v, l[2].v, l[3].v]; }), [['سيدي جابر', 2, 1, 1], ['المنشية', 1, 1, 0], ['من غير مكتب التوثيق', 1, 1, 0]]);
    verifier('توكيلات par سنة (chiffres arabes réunis, récente d\'abord)', rapportTawkilat(P, 'annee', '', '').lignes.map(function (l) { return [l[0].v, l[1].v]; }), [['2026', 2], ['2025', 1], ['2024', 1]]);
    verifier('توكيلات par نوع sur une période (sans date = exclue)', rapportTawkilat(P, 'type', '2026-01-01', '2026-12-31').pied[1].v, 2);

    const C = new Map([['c1', { nom: 'فلان' }], ['c2', { nom: 'علان' }], ['c3', { nom: 'ترتان' }]]);
    const M = [
      { client: 'c1', nature: 'atab', montant: 10000, date: '2026-01-10' },
      { client: 'c1', nature: 'dofaa', montant: 4000, date: '2026-02-10', mode: 'نقدي', recu: 1 },
      { client: 'c1', nature: 'masrouf', montant: 500, date: '2026-03-10', categorie: 'رسوم' },
      { client: 'c2', nature: 'atab', montant: 3000, date: '2026-01-01' },
      { client: 'c2', nature: 'dofaa', montant: 3000, date: '2026-03-02', mode: 'تحويل', recu: 2 },
      { client: 'c3', nature: 'atab', montant: 2000, date: '2026-03-20' }
    ];
    const rr = rapportReste(M, C, '');
    verifier('المتبقي : clients soldés exclus, tri décroissant', rr.lignes.map(function (l) { return [l[0].v, l[4].v]; }), [['فلان', 6500], ['ترتان', 2000]]);
    verifier('المتبقي : total', rr.pied[4].v, 8500);
    verifier('المتبقي à une date (avant le 2 mars)', rapportReste(M, C, '2026-02-28').lignes.map(function (l) { return [l[0].v, l[4].v]; }), [['فلان', 6000], ['علان', 3000]]);
    const rm = rapportMouvements(M, C, '2026-03-01', '2026-03-31');
    verifier('دفعات / مصروفات du mois', rm.lignes.map(function (l) { return [l[1].v, l[4].v, l[5].v]; }), [['علان', 3000, ''], ['فلان', '', 500]]);
    verifier('دفعات / مصروفات : totaux', [rm.pied[4].v, rm.pied[5].v], [3000, 500]);
    verifier('Export : montants en nombres', tableauExport(rm)[1][4], 3000);
    verifier('CSV : BOM + guillemets', enCSV([['أ', 'ب,ج']]), '﻿أ,"ب,ج"');
    verifier('Affichage : date et montant en chiffres arabes', [texteCellule(cel('2026-03-02', 'date')), texteCellule(cel(1500, 'montant'))], ['٢/٣/٢٠٢٦', '١٬٥٠٠ ج.م']);

    const message = echecs.length ? echecs.length + ' test(s) en échec sur ' + n + ' :\n' + echecs.join('\n') : 'Tous les tests passent (' + n + ')';
    if (echecs.length) console.error(message); else console.log(message);
    return { total: n, echecs: echecs };
  }
  window.galsaTesterTaqarir = tester;
  if (/(?:^\?|&)tests(?:&|=|$)/.test(location.search)) window.galsaPret.then(tester);
})();
