-- SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
-- SPDX-License-Identifier: AGPL-3.0-only

-- ============================================================
-- VM : web.observatoire_especes_catalogue
-- Catalogue d'espèces GLOBAL du territoire — 1 ligne par cd_ref (taxon valide).
-- Architecture §AD2 — confirmé par le spike data Story 10-1 (2026-06-04,
-- EXPLAIN ANALYZE sur une base réelle, VPN, lecture seule).
--
-- Base NON-CHEVAUCHANTE : construit sur web.observatoire_commune, dont les
-- communes tuilent le territoire (pas de double-comptage cd_ref, contrairement
-- aux VMs chevauchantes commune ∩ znieff ∩ epci). Le grain cd_ref garantit la
-- COHÉRENCE STRICTE avec le KPI « espèces » zone 3 (`total_esp` de
-- home_global_stats, area_type='com') : tous deux = COUNT(DISTINCT cd_ref) sur
-- observatoire_commune. Mesuré au spike : 9549 == 9549 (delta 0).
--
-- Grain : 1 ligne par cd_ref. Volumétrie d'une base réelle : 9 549 lignes (2026-06-04),
-- 11 340 lignes (2026-09-19).
--
-- ── Pourquoi cette VM (décision AD2 figée, spike 10-1) ──────────────────────
--   R1 (cœur GROUP BY cd_ref sur 2M lignes) : cold ~21,8 s / warm ~3,7 s.
--   R1+résolution cd_ref supra : warm ~3,9 s. Trop lent pour un chemin requête
--   (home /especes, fetch unique, NFR2 < 2 s P95) → matérialisation obligatoire.
--   R2 (lookup VM) : < 100 ms — 8,96 ms mesurés en EXPLAIN (ANALYZE, BUFFERS) le
--   2026-09-19 sur 11 340 lignes (636 buffers, PG chaud).
--   ⚠️ Le « payload JSON gzip ~323 Ko » écrit ici datait de 2026-06-04 et est
--   PÉRIMÉ depuis l'enrichissement `lr_*` : mesuré le 2026-09-19, la route rendait
--   5 059 420 octets décodés pour 392 943 en zstd-3. La story B4
--   (`backlog-perf-catalogue-coupe-verticale`) a remplacé la sérialisation par une
--   forme compacte — dictionnaire de 912 lignées + lignes positionnelles :
--   878 251 octets décodés (− 82,6 %) et 245 517 en zstd-3 (− 37,5 %).
--   ⛔ Cette VM n'a PAS changé : la coupe est une sérialisation, pas une requête.
--   → faceting 100 % client-side validé (D6).
--   Grande base `web` : VM = PRÉREQUIS DE DÉPLOIEMENT. Le fallback live GROUP BY
--   (C2) est réservé aux instances mdv (petites bases, sub-seconde) où la VM
--   est absente (42P01 catché côté route 10-5).
--
-- ── Résolution cd_ref par rang supra (livrable bloquant card mise en avant) ──
--   Chaque ligne porte le cd_ref TaxRef du taxon de chaque rang supra
--   (regne/phylum/classe/ordre/famille), pour que la card mise en avant taxon
--   ait un bouton fiche /taxon/[rang]/[cd_ref]. Résolution par lb_nom → cd_ref
--   du TAXON DE RÉFÉRENCE de ce rang : `cd_nom = cd_ref AND id_rang = <code>`
--   (un taxon supra valide est son propre cd_ref). Codes id_rang KD/PH/CL/OR/FM
--   confirmés sur taxonomie.bib_taxref_rangs (spike 9-1 + 10-1).
--
--   ⚠️ NULLIF(col,'') : ~160 cd_ref (~1,7 %) ont un rang supra à CHAÎNE VIDE
--   dans observatoire_commune (taxon non classé à ce rang). Ces nœuds n'ont
--   pas de cd_ref → cd_ref_{rang} reste NULL → card SANS bouton fiche (UX §7,
--   jamais de lien cassé). Taux de résolution mesuré : 100 % sur les vrais
--   nœuds taxonomiques (regne 3/3, phylum 12/13, classe 25/26, ordre 121/122,
--   famille 752/753 — le « manquant » de chaque rang étant la chaîne vide).
--
--   ⚠️ DÉSAMBIGUÏSATION homonymie inter-règne : MIN(cd_ref) déterministe. Au
--   spike, 2 familles homonymes existent en TaxRef (Cepolidae, Smirnovipinidae,
--   id_rang FM, 2 cd_ref chacune) mais ABSENTES du catalogue mesuré → 0 nœud
--   ambigu aujourd'hui. MIN(cd_ref) garantit 1 cd_ref déterministe par nœud si
--   un homonyme apparaissait (NB : ces 2 cas sont same-regne, donc une
--   désambiguïsation par regne ne les départagerait pas — MIN(cd_ref) est le
--   choix sûr et stable au refresh).
--
-- ── Source déjà double-jointée ──────────────────────────────────────────────
--   observatoire_commune applique DÉJÀ la double-jointure TaxRef obligatoire
--   (cd_nom saisi → cd_ref, cf. scripts/create_web_mv.sql) : ses colonnes
--   nom_valide / regne…famille sont celles du taxon de référence. On ne la
--   réapplique donc PAS ici — on agrège directement par cd_ref (déjà résolu).
--
-- ── Lignes Liste Rouge candidates (lr_statuts) — story backlog-statuts-c2 ───
--   La VM ne CHOISIT PLUS le code LR de la pilule : elle remonte les lignes LR
--   CANDIDATES du taxon (jsonb : cd_type_statut, cd_sig, code_statut, rq_statut,
--   cd_doc) et la sélection est faite UNE SEULE FOIS, en TypeScript, par
--   `classifyStatuts` (src/lib/especeStatuts.ts) via `lrCategorieFromBdcRows`.
--   NULL si le taxon n'a aucune ligne LR (~majorité du catalogue) → card SANS
--   badge (UX §5.3). Coût REFRESH inchangé : la sous-requête part toujours de
--   cd_ref (index idx_bst_cd_ref_id_value_text, PREP-1).
--
--   ⚠️ **POURQUOI la colonne `lr_categorie` (un code, choisi ici) a disparu.**
--   La règle « quel statut LR afficher » vivait en TROIS exemplaires : ce fichier,
--   le fallback live de `src/app/api/especes/catalogue/route.ts`, et
--   `classifyStatuts`. Les deux SQL départageaient deux codes de même portée par
--   ORDRE ALPHABÉTIQUE (`v.code_statut`), le TypeScript par GRAVITÉ UICN
--   (`LR_SEVERITY_RANK`, ajouté par D25 sans être porté au SQL). Résultat mesuré
--   sur une base réelle le 2026-08-04 : 256 espèces portent plusieurs codes de même
--   priorité, **111 voyaient la pilule de leur carte contredire le badge de leur
--   propre fiche** — toujours en MINORANT la menace (Butor étoilé : `NA` sur la
--   carte, `VU` sur la fiche). Le commentaire de parité qui vivait ici était une
--   assertion NON EXÉCUTABLE : les deux implémentations étaient testées
--   séparément, chacune verte contre sa propre attente.
--
--   ⛔ **Ne jamais réintroduire ici de tri LR** (`ORDER BY … code_statut … LIMIT 1`),
--   même « pour éviter de transporter des lignes » : le catalogue est lu une fois
--   par session et la pilule est calculée côté serveur. Garde résiduelle :
--   `src/lib/__tests__/lrSelectionSourceUnique.test.ts` (grep auto-découvrant sur
--   `scripts/**` et `src/**`, + parité du fragment SQL avec le fallback live).
--
--   ⚠️ La variable psql `region_cd_sig` (story prep-postepic10-7) a disparu AVEC la
--   sélection : la région de référence du tenant n'est plus une entrée du DDL, elle
--   est un ARGUMENT de `classifyStatuts` (`getRegionRefCdSig()` → `admin_config
--   ['region_ref'].cd_sig`). Un `psql -v region_cd_sig=…` résiduel est désormais
--   INERTE — et c'est voulu : la VM ne peut plus se retrouver figée sur une région
--   différente de celle que sert l'application.
--
-- ── Lot comptage (story backlog-comptage-especes-1-lot-comptage) ─────────────
--   QUATRE colonnes, et `nb_obs` / `nb_communes` restent, avec leur sens d'avant :
--
--   `nb_obs_distinct` (D1) : observations DISTINCTES du taxon, par jointure sur
--       `observatoire_espece_temporel` (clé `cd_ref`). ⛔ `nb_obs` est une somme de
--       RATTACHEMENTS de zone : `SUM(nb_obs) GROUP BY cd_ref` franchit la frontière de zone, donc
--       une observation rattachée à huit communes y compte huit fois (+26,2 % sur une base réelle). La
--       somme sur l'axe TEMPS est exacte : une observation a une seule date, donc une seule ligne
--       par `cd_ref` dans la VM temporelle.
--   `nb_obs_sp`, `nb_communes_sp`, `est_repr` (D2) : repliement des sous-espèces AU BUILD. Le
--       replier à la requête coûtait 8 789 ms contre 99 ms (facteur 89, mesuré sur une base réelle).
--       - `est_repr` marque la ligne UNIQUE qui représente son groupe dans la LISTE. ⛔ Ce
--         n'est PAS un prédicat d'espèce : une non-espèce (`cd_ref_sp` NULL) n'a pas de groupe,
--         elle est SON PROPRE représentant (`est_repr = true`). La laisser à `false` ferait
--         disparaître ses observations du total (T-c). Le nom porte la règle : ne pas le
--         « simplifier » en `est_espece`.
--       - Représentant = règle de 20-2c, `array_agg(cd_ref ORDER BY (cd_ref = cd_ref_sp) DESC,
--         cd_ref ASC)[1]` (M-d : 9 555 comparés, 0 divergent). ⛔ JAMAIS `cd_ref = cd_ref_sp` :
--         ce prédicat fait disparaître les sous-espèces orphelines (espèce parente non observée).
--       - `nb_obs_sp` = somme des `nb_obs_distinct` du groupe (exacte : une observation a un seul
--         `cd_ref`). ⛔ `nb_communes_sp` est un `COUNT(DISTINCT insee)` sur le groupe, JAMAIS une
--         somme ni un maximum : pour Gomphocerippus brunneus l'union vaut 947, la somme 1 045, le
--         maximum 523 (mesuré).
--       - Pour une non-espèce, `nb_obs_sp = nb_obs_distinct` et `nb_communes_sp = nb_communes` :
--         la route lit une seule paire de colonnes quelle que soit la ligne.
--   ⚠️ DÉPENDANCE D'ORDRE : cette VM se construit DEPUIS `observatoire_espece_temporel`, donc
--   celle-ci doit exister et être rafraîchie AVANT (refresh_all_web_mv.sql, import-gbif/vues.sh).
--   Corollaire : `DROP MATERIALIZED VIEW web.observatoire_espece_temporel` échoue désormais tant
--   que cette VM existe (dépendance Postgres) — c'est bruyant, donc voulu.
--   ⛔ ASSERTION DE BUILD en fin de script (D11) : NULL sur `nb_obs_distinct`, non-espèce à
--   `est_repr = false`, groupe sans représentant unique ⇒ `RAISE EXCEPTION`, et le script
--   entier est annulé — ⚠️ sous `psql` SEULEMENT avec `-1`, voir le bloc `ON_ERROR_STOP` ; côté
--   client `pg`, par la transaction implicite.
--
-- ── Colonnes des filtres de l'accueil Espèce (story backlog-filtres-especes-3) ─────────────
--   `regl_statuts` (jsonb : cd_type_statut, label_statut des statuts NON Liste rouge), et les
--   années `premiere_annee` / `derniere_annee` (par ligne) avec `premiere_annee_sp` /
--   `derniere_annee_sp` (par groupe d'espèce replié, même règle que `nb_obs_sp`). La Liste rouge
--   par portée ne demande AUCUNE colonne : elle se calcule depuis `lr_statuts`, par
--   `classifyStatuts` (INV-007). Une VM d'avant la story fait `42703` : la route nomme les
--   colonnes manquantes et masque les filtres (AC6). Rebâtir par scripts/migrate_2026-09_comptage.ts
--   (bascule atomique depuis CE fichier), jamais par un DROP + CREATE en production.
--
-- ⚠️ MULTI-TENANT : VM aggregate NON ajoutée à HEALTH_EXPECTED_VMS (même
-- logique que home_global_stats / observatoire_taxon_rangs : fallback gracieux
-- ⇒ pas de restart-loop Coolify sur une instance où elle est absente). Pour les
-- instances mdv (AuRA), la VM équivalente est créée via mdv-pipeline,
-- OU le fallback live GROUP BY (C2) suffit (petites bases).
--
-- Schéma web (applicatif) — ne modifie pas gn_synthese.* / ref_geo.* / taxonomie.*.
--
-- ============================================================
-- ⚠️⚠️⚠️ AVERTISSEMENT EXÉCUTION ⚠️⚠️⚠️
--
--   PREMIER DÉPLOIEMENT (VM absente) :
--     ✅ Script sûr à exécuter en l'état (`psql -f ...`). DROP IF EXISTS no-op.
--        Déploiement orchestré en Story 10-5 (+ ajout à refresh_all_web_mv.sql).
--
--   REFRESH NOCTURNE (cron prod) :
--     ❌ N'utilise PAS ce fichier. Le refresh nocturne passe par
--        scripts/refresh_all_web_mv.sql (bascule : construite en _new, RENAME en une transaction).
--
--   RE-EXÉCUTION EN PROD (changement de schéma) :
--     ❌ NE JAMAIS réexécuter tel quel — DROP + CREATE prend un ACCESS EXCLUSIVE
--        LOCK et coupe le fetch catalogue de /especes pendant le CREATE+REFRESH.
--        Préférer la bascule atomique (CREATE _new + RENAME) — cf. runbook 01.
-- ============================================================

-- ⚠️ Une seule méta-commande psql, `\set ON_ERROR_STOP on` (lot comptage) : sans elle,
-- `psql` poursuit après l'échec de l'assertion de build et sort en code 0. Les clients `pg`
-- (`scripts/rebuild_vms_cd_ref_sp.ts`, `scripts/migrate_2026-09_comptage.ts`) retirent les
-- lignes `\set` avant d'envoyer le script en UNE requête, donc en transaction implicite : un
-- `RAISE EXCEPTION` y annule aussi tout le script. La région de référence du tenant, elle,
-- n'entre plus dans ce DDL depuis `backlog-statuts-c2`.
-- ⛔ SOUS `psql`, JOUER AVEC `-1` (`--single-transaction`) : sans lui, chaque instruction est
-- validée seule, et quand l'assertion lève, le `DROP` et le `CREATE` sont DÉJÀ validés — la VM
-- fautive reste publiée, l'ancienne est perdue. `ON_ERROR_STOP` arrête `psql`, il n'annule rien
-- (revue adverse, 2026-09-29). Les clients `pg` n'ont pas ce défaut (transaction implicite).
\set ON_ERROR_STOP on
-- ⛔ Sans ces deux lignes, la base coupe le DDL à 60 s (`statement_timeout` hérité) et un plan
-- PostGIS au-dessus du seuil JIT tombe en FATAL si son code compilé est cassé : l'échec est DISCRET, la VM reste
-- dans son ancien état et les routes servent l'ancien comptage (F5).
SET statement_timeout = 0;
SET jit = off;

DROP MATERIALIZED VIEW IF EXISTS web.observatoire_especes_catalogue;

CREATE MATERIALIZED VIEW web.observatoire_especes_catalogue AS
WITH base AS (
  SELECT
      cd_ref,
      -- [20-2b] Espèce repliée (sous-espèce → espèce parente). Le catalogue est au grain
      -- 1 ligne/cd_ref INCLUANT les SSES (dérivé d'observatoire_commune GROUP BY cd_ref) → le
      -- compteur « nb espèces » de la route /enfants doit compter COUNT(DISTINCT cd_ref_sp) pour
      -- ne pas sur-compter SSES + espèce. MAX = neutre (cd_ref_sp fonctionnellement dépendant de cd_ref).
      --
      -- ⚠️ [backlog-comptage-especes-rangs-supra] La colonne est NULLABLE : NULL = « ce
      -- taxon n'est pas une espèce » (genre, famille, ordre…). `MAX` est toujours neutre —
      -- il ignore les NULL, mais comme la valeur est constante par cd_ref, un cd_ref
      -- entièrement NULL ressort NULL, ce qui est exactement voulu. Le catalogue GARDE sa
      -- ligne (elle porte nb_obs et alimente les listes taxonomiques) ; c'est le
      -- consommateur qui ne doit pas la compter comme espèce (helper especeComptable.ts).
      MAX(cd_ref_sp)   AS cd_ref_sp,
      MAX(nom_valide)  AS nom_valide,
      MAX(nom_complet) AS nom_complet,
      MAX(nom_vern)    AS nom_vern,
      MAX(group1_inpn) AS group1_inpn,
      MAX(group2_inpn) AS group2_inpn,
      MAX(regne)       AS regne,
      MAX(phylum)      AS phylum,
      MAX(classe)      AS classe,
      MAX(ordre)       AS ordre,
      MAX(famille)     AS famille,
      -- ⛔ RATTACHEMENTS de zone, pas des observations : la somme franchit la frontière de
      -- zone (voir l'en-tête §Lot comptage). Gardée, avec son sens : c'est la valeur de repli
      -- d'une instance sans `nb_obs_distinct`, jamais la valeur servie.
      SUM(nb_obs)::int           AS nb_obs,
      COUNT(DISTINCT insee)::int AS nb_communes, -- C5 : COUNT(DISTINCT insee), PAS nb_territoires
      -- [backlog-filtres-especes-3, AC3] Empan des observations du taxon. MIN / MAX sont exacts
      -- sur le grain zone (une observation rattachée à huit communes ne déplace aucune borne),
      -- contrairement à une somme.
      MIN(an_obs)::int           AS premiere_annee,
      MAX(an_obs)::int           AS derniere_annee
  FROM web.observatoire_commune
  GROUP BY cd_ref
),
-- D1 — observations DISTINCTES par cd_ref. Somme sur l'axe temps : exacte (une date par
-- observation). ⛔ Jointure en LEFT JOIN plus bas, jamais INNER : un cd_ref absent de la VM
-- temporelle doit ressortir NULL et faire échouer l'assertion de build, pas disparaître.
obs_distinctes AS (
  SELECT cd_ref, SUM(nb_obs_distinct)::bigint AS nb_obs_distinct
    FROM web.observatoire_espece_temporel
   GROUP BY cd_ref
),
-- D2 — un groupe par espèce repliée. Les non-espèces (cd_ref_sp NULL) n'ont pas de groupe :
-- elles sont traitées ligne à ligne dans le SELECT final (elles sont leur propre représentant).
repli AS (
  SELECT b.cd_ref_sp,
         (array_agg(b.cd_ref ORDER BY (b.cd_ref = b.cd_ref_sp) DESC, b.cd_ref ASC))[1] AS repr_cd_ref,
         SUM(o.nb_obs_distinct)::bigint AS nb_obs_sp,
         -- [backlog-filtres-especes-3] Empan du GROUPE : la card repliée compte les observations
         -- des sous-espèces, ses années doivent les couvrir aussi (« non revue depuis » sinon faux).
         MIN(b.premiere_annee)           AS premiere_annee_sp,
         MAX(b.derniere_annee)           AS derniere_annee_sp
    FROM base b
    LEFT JOIN obs_distinctes o ON o.cd_ref = b.cd_ref
   WHERE b.cd_ref_sp IS NOT NULL
   GROUP BY b.cd_ref_sp
),
-- ⛔ L'UNION des communes du groupe, recalculée sur le grain zone : ni une somme, ni un maximum.
communes_repli AS (
  SELECT cd_ref_sp, COUNT(DISTINCT insee)::int AS nb_communes_sp
    FROM web.observatoire_commune
   WHERE cd_ref_sp IS NOT NULL
   GROUP BY cd_ref_sp
)
SELECT
    b.cd_ref,
    b.cd_ref_sp,          -- [20-2b] repli sous-espèce → espèce parente (compteur /enfants)
    b.nom_valide, b.nom_complet, b.nom_vern,
    b.group1_inpn, b.group2_inpn,
    b.regne, b.phylum, b.classe, b.ordre, b.famille,
    -- cd_ref du taxon de référence de chaque rang supra (NULL si rang vide / non classé)
    (SELECT MIN(t.cd_ref) FROM taxonomie.taxref t
       WHERE t.lb_nom = NULLIF(b.regne,'')   AND t.cd_nom = t.cd_ref AND t.id_rang = 'KD') AS cd_ref_regne,
    (SELECT MIN(t.cd_ref) FROM taxonomie.taxref t
       WHERE t.lb_nom = NULLIF(b.phylum,'')  AND t.cd_nom = t.cd_ref AND t.id_rang = 'PH') AS cd_ref_phylum,
    (SELECT MIN(t.cd_ref) FROM taxonomie.taxref t
       WHERE t.lb_nom = NULLIF(b.classe,'')  AND t.cd_nom = t.cd_ref AND t.id_rang = 'CL') AS cd_ref_classe,
    (SELECT MIN(t.cd_ref) FROM taxonomie.taxref t
       WHERE t.lb_nom = NULLIF(b.ordre,'')   AND t.cd_nom = t.cd_ref AND t.id_rang = 'OR') AS cd_ref_ordre,
    (SELECT MIN(t.cd_ref) FROM taxonomie.taxref t
       WHERE t.lb_nom = NULLIF(b.famille,'') AND t.cd_nom = t.cd_ref AND t.id_rang = 'FM') AS cd_ref_famille,
    b.nb_obs,
    b.nb_communes,
    -- Lignes Liste Rouge CANDIDATES (aucune sélection ici — cf. en-tête §lr_statuts).
    -- Le périmètre reproduit EXACTEMENT le prédicat `isLR` de classifyStatuts
    -- (cd_type_statut LIKE 'LR%' OU regroupement_type contenant « rouge », règle SQL
    -- de `docs/sql-geonature.md`) : c'est ce qui rend la pilule et le badge de fiche identiques par
    -- CONSTRUCTION, et non par un commentaire de parité. Aucun filtre sur
    -- code_statut : filtrer ici ce que classifyStatuts ne filtre pas rouvrirait la
    -- divergence par une autre porte. DISTINCT = dédup de v_bdc_status, sans effet
    -- sur le résultat (la sélection est un max, pas un comptage).
    -- ⚠️ `regroupement_type` est PROJETÉ, pas seulement filtré — et c'est la moitié du
    -- contrat. Élargir le WHERE sans transporter la colonne est un NO-OP silencieux :
    -- la ligne remonte, puis `isLR` la REJETTE côté TypeScript (cd_type_statut non-LR%
    -- + regroupement_type vide) et la card perd une pilule que la fiche affiche
    -- (/identite, lui, sélectionne regroupement_type). Toute colonne lue par `isLR`
    -- doit figurer dans cette projection.
    -- ⚠️ FRAGMENT MIROIR de CATALOGUE_FALLBACK_SQL (src/app/api/especes/catalogue/
    -- route.ts) — les deux sont comparés à la virgule près par
    -- src/lib/__tests__/lrSelectionSourceUnique.test.ts. Éditer les DEUX.
    -- INV-007 (énoncé canonique: docs/invariants/README.md)
    -- @invariant:INV-007
    (SELECT jsonb_agg(x)
       FROM (SELECT DISTINCT v.cd_type_statut, v.regroupement_type, v.cd_sig, v.code_statut, v.rq_statut, v.cd_doc
               FROM taxonomie.v_bdc_status v
              WHERE v.cd_ref = b.cd_ref
                AND (upper(v.cd_type_statut) LIKE 'LR%' OR v.regroupement_type ILIKE '%rouge%')) x)
      AS lr_statuts,
    -- [backlog-filtres-especes-3, AC2] Statuts NON Liste rouge : le domaine exact du filtre
    -- réglementaire du territoire (prédicat de `/api/territoires/statuts`, recopié tel quel), le
    -- libellé qu'il filtre et le code du type que liront les raccourcis. Aucune sélection, aucun
    -- tri : le TypeScript dédoublonne et ordonne (`statutsReglementairesDepuisLignes`).
    -- ⚠️ FRAGMENT MIROIR de REGL_STATUTS_SUBQUERY (route catalogue), comparé par
    -- src/lib/especes/__tests__/catalogueRegl.parite.test.ts. Éditer les DEUX. Placé APRÈS
    -- `lr_statuts` : l'extraction du fragment LR d'INV-007 s'arrête au premier `AS lr_statuts`.
    (SELECT jsonb_agg(x)
       FROM (SELECT DISTINCT v.cd_type_statut, v.label_statut
               FROM taxonomie.v_bdc_status v
              WHERE v.cd_ref = b.cd_ref
                AND v.cd_type_statut NOT LIKE 'LR%'
                AND (v.regroupement_type IS NULL OR v.regroupement_type NOT ILIKE '%rouge%')) x)
      AS regl_statuts,
    -- ── Lot comptage (voir l'en-tête) ───────────────────────────────────────────
    o.nb_obs_distinct,
    CASE WHEN b.cd_ref_sp IS NULL THEN o.nb_obs_distinct ELSE r.nb_obs_sp END             AS nb_obs_sp,
    CASE WHEN b.cd_ref_sp IS NULL THEN b.nb_communes ELSE cr.nb_communes_sp END           AS nb_communes_sp,
    -- ⛔ `IS TRUE`, pas `=` nu : un groupe absent ne doit jamais produire un NULL que la route
    -- lirait comme « colonne absente ». Une non-espèce est TOUJOURS son propre représentant.
    (b.cd_ref_sp IS NULL OR (b.cd_ref = r.repr_cd_ref) IS TRUE)                           AS est_repr,
    -- ── Années (backlog-filtres-especes-3, AC3) : par ligne, et par groupe replié comme nb_obs_sp.
    b.premiere_annee,
    b.derniere_annee,
    CASE WHEN b.cd_ref_sp IS NULL THEN b.premiere_annee ELSE r.premiere_annee_sp END      AS premiere_annee_sp,
    CASE WHEN b.cd_ref_sp IS NULL THEN b.derniere_annee ELSE r.derniere_annee_sp END      AS derniere_annee_sp
FROM base b
LEFT JOIN obs_distinctes o  ON o.cd_ref     = b.cd_ref
LEFT JOIN repli r           ON r.cd_ref_sp  = b.cd_ref_sp
LEFT JOIN communes_repli cr ON cr.cd_ref_sp = b.cd_ref_sp;

-- Index UNIQUE sur cd_ref (grain) → permet REFRESH ... CONCURRENTLY + lookup O(log n).
CREATE UNIQUE INDEX idx_observatoire_especes_catalogue_cd_ref
    ON web.observatoire_especes_catalogue (cd_ref);

-- ─── Refresh initial (premier déploiement uniquement) ─────────────────────
REFRESH MATERIALIZED VIEW web.observatoire_especes_catalogue;

-- ─── ⛔ Assertion de build (lot comptage, D11) — BRUYANTE, jamais un avertissement ──────
-- Trois mensonges que la VM pourrait servir sans erreur SQL, et que la route ne verrait qu'en
-- partie : un NULL de comptage (VM temporelle en retard ou absente de la jointure), une
-- non-espèce masquée de la liste (T-c), un groupe sans représentant unique (une espèce qui
-- disparaît, ou deux cards pour la même). Le script échoue ; l'ancienne VM reste en place sous
-- `psql -1` ou un client `pg`, PAS sous un `psql` nu (voir ci-dessus).
DO $assertion$
DECLARE
  n_null    bigint;
  n_nonesp  bigint;
  n_groupes bigint;
BEGIN
  SELECT count(*) FILTER (WHERE nb_obs_distinct IS NULL),
         count(*) FILTER (WHERE cd_ref_sp IS NULL AND NOT est_repr)
    INTO n_null, n_nonesp
    FROM web.observatoire_especes_catalogue;
  SELECT count(*) INTO n_groupes FROM (
    SELECT cd_ref_sp FROM web.observatoire_especes_catalogue
     WHERE cd_ref_sp IS NOT NULL
     GROUP BY cd_ref_sp
    HAVING count(*) FILTER (WHERE est_repr) <> 1) g;
  IF n_null > 0 THEN
    RAISE EXCEPTION 'observatoire_especes_catalogue.nb_obs_distinct : % ligne(s) NULL. observatoire_espece_temporel est absente de la jointure ou en retard : la rafraîchir AVANT ce script.', n_null;
  END IF;
  IF n_nonesp > 0 THEN
    RAISE EXCEPTION 'observatoire_especes_catalogue.est_repr : % non-espèce(s) à false, elles disparaîtraient de la liste (T-c).', n_nonesp;
  END IF;
  IF n_groupes > 0 THEN
    RAISE EXCEPTION 'observatoire_especes_catalogue.est_repr : % groupe(s) sans représentant unique (D2).', n_groupes;
  END IF;
END
$assertion$;

-- ============================================================
-- Regression check (à exécuter post-refresh — cohérence C5 vs KPI zone 3) :
--
--   SELECT
--     (SELECT COUNT(*)               FROM web.observatoire_especes_catalogue) AS catalogue_rows,
--     (SELECT COUNT(DISTINCT cd_ref) FROM web.observatoire_commune)           AS distinct_cd_ref,
--     (SELECT total_esp              FROM web.home_global_stats WHERE area_type='com') AS kpi_zone3;
--   -- attendu : catalogue_rows = distinct_cd_ref = kpi_zone3 (égalité stricte ; 9549 au spike 10-1)
-- ============================================================
