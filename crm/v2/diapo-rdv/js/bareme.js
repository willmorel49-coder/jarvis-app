/* Barème de la marge du grossiste-répartiteur (arrêté du 4 août 1987, annexe I-1) et sa modification au 20 janvier 2027
   (arrêté du 3 août 2026, JO du 11 août 2026). Notre abandon de marge = part × marge. Tous les montants des diapos
   « tranches » sont calculés à partir d'ici : rien n'est écrit en dur ailleurs. Lu aussi par _travail/importer_listing.py. */
window.BAREME = {
  "texte": "Arrêté du 3 août 2026, publié au Journal officiel le 11 août 2026",
  "bascule": "2027-01-20",
  "basculeTexte": "20 janvier 2027",
  "part": 0.60,
  "taux": 0.0693,
  "seuil": 468.97,
  "avant": { "plancher": 0.30, "froid": 0.63 },
  "apres": { "plancher": 0.22, "froid": 0.80 }
};
