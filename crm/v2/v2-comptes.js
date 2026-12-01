/* ════════════════════════════════════════════════════════════════
   CRM V2 · Comptes nommés (20/11/2026)
   Les listes de comptes de JARVIS, d'Escale et d'OPSO, sorties telles quelles de
   v2-boot.js et de v2-app.js (choix de Will, 20/11/2026 : « Les sortir à part »).
   Chargé AVANT v2-boot.js par crm/v2/index.html (JARVIS et Escale) et par
   opso/v2/index.html. Jamais par phirst/v2 : l'app de Phirst ne reçoit ni prénom
   ni adresse de l'équipe.
   01/12/2026 — dépôt public : plus AUCUNE adresse ici (retrait du public, étape 2a).
   Les sept listes d'accès partent vides ; à la connexion, v2-boot.js y ajoute l'adresse
   du compte pour chaque droit que la base lui donne (jarvis_mes_droits, table
   jarvis_droits, modifiée depuis l'écran Admin). Base muette ou hors ligne : la dernière
   réponse gardée sur l'appareil, 3 jours au plus. Qui a quel droit, et pourquoi : dossier
   privé des règles d'accès, hors dépôt. Le verrou réel reste côté Supabase.
   Seule la liste `escale` garde ses prénoms (déjà visibles, choix du 08/10/2026 ; lue
   aussi par decouper_par_commercial.py et generate_marge_clients.py).
   ════════════════════════════════════════════════════════════════ */
window.V2_COMPTES = {
  // 11/09/2026 — ESCALE PHARMA (Chilly-Mazarin, établissement du groupe) a son propre espace
  // (crm/v2/index.html?espace=escale depuis le 24/09) : le responsable Escale et ses quatre commerciaux. Le
  // périmètre, c'est LEURS officines (prénoms exacts des données de ventes).
  // Pas de colonne dédiée dans user_profiles (pas de DDL possible) : un compte
  // Escale se reconnaît à `commercial` ∈ cette liste, ou = 'Escale'.
  escale: ['Guy', 'Tiffany', 'Philippe', 'Germain'],
  // Listes remplies par la base à la connexion (droit en base → clé ci-dessous), pour l'adresse du compte seulement.
  opso: [],                 // droit opso : entrée dans l'espace OPSO (opso/v2)
  planOpso: [],             // droit plan_opso : plan du contrat OPSO 2027 et prévision (verrou serveur jarvis_acces_plan_opso)
  contactsGroupement: [],   // droit contacts_groupement : entrée « Suivi des groupements » du menu du compte
  essentiels: [],           // droit essentiels : entrée dans l'espace Essentiels Pharma (essentiels/v2)
  aporega: [],              // droit aporega : entrée dans l'espace Aporega (aporega/v2)
  tournees: [],             // droit tournees : case « Tournées » de l'accueil (V2.tourneesEquipe)
  tourneesCpr: []           // droit tournees_cpr : l'écran Tournées s'ouvre sur CPR (V2.tourneesCpr)
};
