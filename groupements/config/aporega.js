/* ════════════════════════════════════════════════════════════════
   Réglage du groupement Aporega — couche « groupement » commune (01/12/2026)
   Will : toute app de groupement = le MÊME code JARVIS (crm/v2), seule la charte change.
   Chargé par aporega/v2/index.html AVANT v2-boot.js, qui le lit (V2.groupement,
   V2.enGroupement(), V2.conditionsCachees(), V2.accesGroupement()).
   Modèle : groupements/config/essentiels.js.
   Ce fichier est public : aucun prix, aucun volume, aucun total. La liste des CIP et les mentions de la société viennent de sources
   publiques (annuaire des officines, fiche Pappers lue le 01/12/2026).
   ════════════════════════════════════════════════════════════════ */
window.V2_GROUPEMENT = {
  id: 'aporega',
  nom: 'Aporega',
  court: 'Aporega',
  // Nom du groupement tel qu'écrit sur chaque ligne du périmètre de l'app (champ `groupement`).
  libelle: 'APOREGA',
  // Clé de la liste des comptes admis dans crm/v2/v2-comptes.js (garde d'écran). Aucun document protégé n'existe pour Aporega :
  // pas de verrou serveur à poser (jarvis_acces_* ne garde que des fichiers, il n'y en a pas ici).
  acces: 'aporega',
  // Will, Pascale et Vincent sont admin et lisent tous les fichiers de ventes. Arthur (commercial restreint) ne verrait que SES ventes :
  // il n'existe pas de jeu de ventes « APOREGA » (aucun découpage fait pour ce groupement).
  jeuVentes: null,
  // L'app est réservée à l'équipe Intégral (M. Humeau n'y a pas accès) : prix nets, marges et abandons de marge restent visibles, comme Essentiels.
  conditionsVisibles: true,
  // Périmètre = les officines que la table de départ de groupement-alias.js (GRP_DEPART, publique) range sous « Aporega » (17 officines, liste Google Maps de Will
  // rapprochée par CIP, 01/12/2026). Même mécanique qu'Essentiels : nom/ville des non clientes lus dans la base nationale publique.
  perimetre: { source: 'alias', valeur: 'Aporega' },
  // Ligne « Suivi des groupements » du menu du compte : posée (comme OPSO et JARVIS). Absent = ligne posée.
  // Offilog : présent (aucune centrale de parapharmacie connue chez Aporega). Absent = Offilog présent.
  offilog: true,
  textes: {
    bordTuile: 'Le chiffre, le mois, ce qu\'elles achètent, la trajectoire',
    bordTuileLong: 'Le chiffre du groupement, le mois, ce que les adhérentes achètent et la trajectoire de l\'année.',
    bordPalette: 'Tableau de bord · chiffre, mois, trajectoire'
  },
  // Fiche « Le groupement » : faits publics de la société (Pappers, SIREN 802 948 612, lue le 01/12/2026). Aucun âge, aucun contact inventé.
  fiche: {
    titre: 'Le groupement',
    tuile: 'La fiche d\'Aporega : la société, ses présidents et les officines que vous suivez, département par département.',
    tuileCourte: 'La société et ses officines',
    palette: 'Le groupement · fiche, présidents, officines',
    ancien: 'Société créée le 11/06/2014 · R.C.S. Angers · SIREN 802 948 612',
    siege: 'Saint-Lambert-la-Potherie (49), depuis le 18/06/2026',
    dirigeants: [
      { nom: 'Lucas Humeau', fn: 'Président depuis le 21/08/2026' },
      { nom: 'Pierre Lambert', fn: 'Ancien président, du 25/06/2020 au 21/08/2026' },
      { nom: 'Denis Macé', fn: 'Ancien président, du 05/04/2017 au 21/09/2020' }
    ],
    activitesTitre: 'La société',
    activites: [
      { t: 'Forme', d: 'SAS à capital variable (minimum 6 000 €)' },
      { t: 'Activité', d: 'Achat d\'ordre et pour le compte de ses associés de médicaments' },
      { t: 'Formation', d: 'Actions de formation, notamment sur le conseil pharmaceutique' },
      { t: 'Siège précédent', d: '2 avenue des Promeniers, Beaucouzé (jusqu\'au 18/06/2026)' }
    ],
    departements: { '49': 'Maine-et-Loire' }
  },
  // Carte « Nos tournées et les adhérentes » : tournées et positions se LISENT dans les fichiers protégés et la base nationale, rien de chiffré ici.
  tournees: {
    titre: 'Nos tournées et les adhérentes',
    lettre: 'A',
    tuile: 'Nos tournées de livraison sur la carte, les adhérentes déjà livrées et, pour les autres, la tournée qui les livrerait avec le détour estimé.',
    tuileCourte: 'La tournée qui les livrerait, le détour',
    palette: 'Nos tournées · adhérentes, tournée qui les livrerait, détour'
  }
};
