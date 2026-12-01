/* ════════════════════════════════════════════════════════════════
   CRM V2 · Comptes nommés (20/11/2026)
   Les listes de comptes de JARVIS, d'Escale et d'OPSO, sorties telles quelles de
   v2-boot.js et de v2-app.js (choix de Will, 20/11/2026 : « Les sortir à part »).
   Chargé AVANT v2-boot.js par crm/v2/index.html (JARVIS et Escale) et par
   opso/v2/index.html. Jamais par phirst/v2 : l'app de Phirst ne reçoit ni prénom
   ni adresse de l'équipe.
   Sans ce fichier, le socle lit des listes vides : aucun commercial Escale reconnu,
   personne n'entre dans l'espace OPSO, ni tuile du plan OPSO 2027, Tournées rangées
   dans « En développement ». Le verrou réel reste côté Supabase (jarvis_acces_opso,
   jarvis_acces_plan_opso) : ces listes décident de l'affichage et du renvoi.
   ════════════════════════════════════════════════════════════════ */
window.V2_COMPTES = {
  // 30/11/2026 — Will : Philippine Genevey (Escale Pharma, gère l'IA chez Escale) « doit voir tout comme Alexandre Lovy et aussi comme
  // Pascale Prieto […] un visu global » ; Alexandre Lovy et elle « doivent aussi avoir accès à OPSO Santé » (livraisons, positionnement des
  // pharmacies). Philippine entre dans opso, planOpso, contactsGroupement, essentiels et tournees (comme Pascale) ; Alexandre Lovy dans opso
  // et contactsGroupement (lien OPSO de son menu). Côté serveur : jarvis_acces_opso, _plan_opso, _essentiels, _factures_ops élargis le même jour.
  // 30/11/2026 (après-midi) — Will : « au final elle doit voir escale pas tous les commerciaux dans le detail comme ca » ; choix cliqués :
  // « OPSO Santé seul » en plus d'Escale, et le détail des quatre commerciaux Escale. Philippine ne reste que dans opso et contactsGroupement
  // (lien OPSO de son menu) ; sortie de planOpso, essentiels et tournees. Sa fiche passe à commercial='Escale' (confinée à l'espace Escale).
  // Côté serveur : sortie de jarvis_acces_plan_opso, _essentiels, _factures_ops et des Documents (acces-philippine-escale-seul-2026-11-30.sql).
  // 30/11/2026 — Will : (Vincent Minchella, Pascale, Arthur) « les memes acces que moi par rapports a ces 2 groupements quils voit tout
  // et y accede via jarvis ». Vincent Minchella entre dans opso, planOpso, contactsGroupement, essentiels et tournees ; Arthur dans planOpso ;
  // Pascale dans tournees (case « Tournées » en haut, comme Will). Côté serveur : jarvis_acces_opso, _plan_opso, _essentiels élargis le même jour.
  // 11/09/2026 — ESCALE PHARMA (Chilly-Mazarin, établissement du groupe) a son
  // propre espace (crm/v2/index.html?espace=escale depuis le 24/09) : le responsable Escale et ses quatre commerciaux. Le
  // périmètre, c'est LEURS officines (prénoms exacts des données de ventes).
  // Pas de colonne dédiée dans user_profiles (pas de DDL possible) : un compte
  // Escale se reconnaît à `commercial` ∈ cette liste, ou = 'Escale' (Alexandre).
  escale: ['Guy', 'Tiffany', 'Philippe', 'Germain'],
  // 30/09/2026 — seuls comptes admis dans l'espace OPSO (opso/v2). claude-test = compte des preuves.
  // 01/10/2026 — Will : « Pascale Prieto doit avoir accès à l'app OPSO » (direction régionale).
  // 13/10/2026 — Will : Arthur Le Houerou y entre avec son compte du CRM (même e-mail, même mot de passe).
  // 15/10/2026 — Will : Guy Bourdon y entre aussi, avec son compte du CRM.
  // 03/11/2026 — Will : Alexandre Morel a le même accès que lui, partout.
  // 27/11/2026 — Will : Pauline Guillaumin y entre aussi, « pour suivi » : même accès qu'Arthur et Guy (aussi dans contactsGroupement, plus bas).
  opso: ['adresse-retiree@exemple.invalid', 'adresse-retiree@exemple.invalid', 'adresse-retiree@exemple.invalid', 'pascale.prieto@integralpharma.fr', 'adresse-retiree@exemple.invalid', 'adresse-retiree@exemple.invalid', 'adresse-retiree@exemple.invalid', 'adresse-retiree@exemple.invalid', 'adresse-retiree@exemple.invalid', 'adresse-retiree@exemple.invalid', 'adresse-retiree@exemple.invalid'],
  // 17/11/2026 — Will : « qu'on le voie moi et Pascale sur l'appli OPSO ». Plan du contrat OPSO 2027 (PDF interne) :
  // Will, Pascale, Alexandre (même accès que Will), claude-test (preuves). Ni Emmanuel (OPSO, le client), ni Arthur, ni Guy.
  // Le verrou réel est côté serveur (jarvis_acces_plan_opso, crm/v2/_sql/plan-opso-2027.sql) : cette liste ne fait qu'afficher la tuile.
  // 30/11/2026 — Will : Arthur et Vincent Minchella y entrent aussi (même accès que lui sur OPSO et Essentiels, note en tête de fichier).
  planOpso: ['adresse-retiree@exemple.invalid', 'pascale.prieto@integralpharma.fr', 'adresse-retiree@exemple.invalid', 'adresse-retiree@exemple.invalid', 'adresse-retiree@exemple.invalid', 'adresse-retiree@exemple.invalid'],
  // 26/11/2026 — Will : « pour pascale et moi on doit pouvoir avoir ça pour les suivis groupement genre essentiel, opso etc. et y'a pascale et moi en contact groupement ».
  // Entrée « Groupements » du menu du compte (liens vers Essentiels Pharma et OPSO). Comme planOpso : cette liste ne fait qu'AFFICHER l'entrée ; le vrai verrou
  // est celui de chaque app côté serveur (jarvis_acces_essentiels, jarvis_acces_opso).
  // 26/11/2026 — Will : Alexandre Morel consulte seulement (hors société) : dans la liste d'accès de l'app, pas dans les contacts groupement.
  // 27/11/2026 — Will : Pauline Guillaumin suit OPSO depuis son JARVIS (même accès qu'Arthur et Guy). Le menu « Suivi des groupements » ne lui montre que
  // les apps dont la liste d'accès contient son adresse : OPSO oui, Essentiels Pharma non.
  // 27/11/2026 — Will : « donner aussi l'accès à Arthur sur son JARVIS à OPSO et à Essentiels Pharma » : Arthur Le Houerou voit les deux liens.
  contactsGroupement: ['adresse-retiree@exemple.invalid', 'pascale.prieto@integralpharma.fr', 'adresse-retiree@exemple.invalid', 'adresse-retiree@exemple.invalid', 'adresse-retiree@exemple.invalid', 'adresse-retiree@exemple.invalid', 'adresse-retiree@exemple.invalid'],
  // 26/11/2026 — choix 5 de Will : seuls comptes admis dans l'espace Essentiels Pharma (essentiels/v2) :
  // Will, Pascale, Alexandre (consultation de l'app), claude-test (preuves). Ni Emmanuel (OPSO, le client) ni les commerciaux.
  // Même liste côté serveur : jarvis_acces_essentiels() (étape 3, 26/11/2026). Cette liste décide de l'écran et du renvoi.
  // 27/11/2026 — Will : Arthur Le Houerou y entre aussi (même demande que ci-dessus). Commercial restreint : dans l'espace Essentiels il charge
  // le jeu de ventes « ESSENTIELS » (adhérentes seules, groupements/config/essentiels.js `jeuVentes`), dans le CRM toujours le sien.
  essentiels: ['adresse-retiree@exemple.invalid', 'pascale.prieto@integralpharma.fr', 'adresse-retiree@exemple.invalid', 'adresse-retiree@exemple.invalid', 'adresse-retiree@exemple.invalid', 'adresse-retiree@exemple.invalid'],
  // 01/12/2026 — app « groupement Aporega » (aporega/v2) : règle de Will du 30/11, tout nouvel accès groupement va aussi à Pascale, Vincent et Arthur.
  // Alexandre Morel n'y est PAS : son accès à Essentiels est un choix propre à Essentiels (consultation, 26/11). Pas de verrou serveur : aucun document protégé.
  aporega: ['adresse-retiree@exemple.invalid', 'pascale.prieto@integralpharma.fr', 'adresse-retiree@exemple.invalid', 'adresse-retiree@exemple.invalid', 'adresse-retiree@exemple.invalid'],
  // 10/11/2026 (Will) — équipe OPS : Will, Alexandre Morel (même accès que Will), Arthur Lehouerou, Valérie Morlaix, Karine (KV).
  // Lu par v2-app.js (V2.tourneesEquipe).
  // 27/11/2026 (Will, choix cliqué) — case « Tournées » aussi sur l'accueil de l'équipe CPR : Pauline G., Manon, Ingrid L., Morgane, Aurélie (compte adresse-retiree@exemple.invalid).
  tournees: ['adresse-retiree@exemple.invalid', 'adresse-retiree@exemple.invalid', 'adresse-retiree@exemple.invalid', 'adresse-retiree@exemple.invalid', 'adresse-retiree@exemple.invalid',
    'adresse-retiree@exemple.invalid', 'adresse-retiree@exemple.invalid', 'adresse-retiree@exemple.invalid', 'adresse-retiree@exemple.invalid', 'adresse-retiree@exemple.invalid', 'pascale.prieto@integralpharma.fr', 'adresse-retiree@exemple.invalid'],
  // 27/11/2026 — équipe CPR (Comptoir Pharmaceutique du Rhône) : l'écran Tournées s'ouvre sur CPR au lieu d'OPS (lu par v2-tournees.js, V2.tourneesCpr).
  tourneesCpr: ['adresse-retiree@exemple.invalid', 'adresse-retiree@exemple.invalid', 'adresse-retiree@exemple.invalid', 'adresse-retiree@exemple.invalid', 'adresse-retiree@exemple.invalid']
};
