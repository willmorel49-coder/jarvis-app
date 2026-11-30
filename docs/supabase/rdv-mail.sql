-- ═══════════════════════════════════════════════════════════════
-- JARVIS · RDV — l'adresse mail professionnelle du commercial (30/11/2026)
--
-- Will, question cliquée le 30/11/2026 : « Oui, l'adresse pro » sur la diapo
-- contact du diaporama de premier rendez-vous. Son compte JARVIS est à une
-- adresse personnelle : l'adresse pro se saisit donc une fois, dans « Mes
-- disponibilités », comme le téléphone et la fonction.
--
-- Une colonne ajoutée hérite des droits et de la règle « user_id = auth.uid() »
-- de la table (rdv.sql) : rien d'autre à ouvrir. Les fonctions publiques de la
-- page de réservation ne renvoient que le prénom et le téléphone (jsonb_build_object) :
-- l'adresse n'en sort pas.
-- Pas de « drop constraint » : la contrainte est posée avec la colonne, une seule fois.
-- ═══════════════════════════════════════════════════════════════

alter table public.rdv_dispo add column if not exists mail text
  constraint rdv_dispo_mail_forme
  check (mail is null or (char_length(mail) between 6 and 120 and mail ~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$'));

-- Contrôle.
select
  exists (select 1 from information_schema.columns
           where table_schema='public' and table_name='rdv_dispo' and column_name='mail') as colonne_posee,
  exists (select 1 from pg_constraint where conname='rdv_dispo_mail_forme') as contrainte_posee,
  has_table_privilege('authenticated', 'public.rdv_dispo', 'UPDATE') as auth_modifie,
  has_table_privilege('anon', 'public.rdv_dispo', 'SELECT') as anon_lit;
