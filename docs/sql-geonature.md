# SQL GeoNature : invariants de l'observatoire

Guide de référence interne. Uniquement des règles et extraits tirés du code existant.

---

## Grain commun des vues matérialisées

**`(code_zone × an_obs × mois_obs × cd_ref)`** — identique pour toutes les VMs.

Colonnes communes : `code_zone`, `nom_zone`, `an_obs`, `mois_obs`, `cd_ref`, `nom_valide`, `nom_complet`, `nom_vern`, `group1_inpn`, `group2_inpn`, `ordre`, `famille`, `classe`, `phylum`, `regne`, `nb_obs`.

---

## Double jointure taxref obligatoire

**Règle :** ne jamais joindre `taxonomie.taxref` une seule fois sur `s.cd_nom`. Un `cd_nom` saisi peut être un synonyme (sans `cd_ref` = `cd_nom`), auquel cas les colonnes taxonomiques (`lb_nom`, `group2_inpn`, etc.) seraient vides.

```sql
-- t  : résout le cd_nom saisi (peut être un synonyme)
-- tref : remonte au taxon de référence (cd_nom = cd_ref), toujours renseigné
JOIN taxonomie.taxref t
    ON  t.cd_nom = s.cd_nom
JOIN taxonomie.taxref tref
    ON  tref.cd_nom = t.cd_ref

-- GROUP BY sur tref.cd_nom (clef primaire du taxon de référence)
GROUP BY
    a.area_code, a.area_name,
    EXTRACT(YEAR FROM s.date_min)::smallint,
    EXTRACT(MONTH FROM s.date_min)::smallint,
    tref.cd_nom

-- SELECT les colonnes taxonomiques directement depuis tref
-- (pas de MAX(CASE WHEN ...) nécessaire)
SELECT
    tref.cd_nom        AS cd_ref,
    tref.lb_nom        AS nom_valide,
    tref.group2_inpn   AS group2_inpn,
    ...
```

**Interdit** : `taxonomie.find_cdref()` dans les VMs — surcoût ×1,5 sur le REFRESH.

---

## `cd_ref` vs `cd_nom` — règle absolue

- **`cd_ref`** — toujours utiliser pour les regroupements taxonomiques (colonne `cd_ref` de la VM)
- **`cd_nom`** — jamais utiliser directement pour grouper ; c'est le taxon saisi qui peut être un synonyme

```sql
-- BON — requête sur VM
SELECT cd_ref, SUM(nb_obs) FROM web.observatoire_commune WHERE insee = $1 GROUP BY cd_ref

-- MAUVAIS (et refusé au compte application, qui ne lit pas la source : INV-012)
SELECT cd_nom, COUNT(*) FROM gn_synthese.synthese GROUP BY cd_nom
```

---

## Ce que lit une VM, et ses filtres obligatoires

Une VM lit la **couche de diffusion**, jamais `gn_synthese` (story `backlog-sensibilite-4`, garde
`src/lib/__tests__/scriptsVmDiffusion.test.ts`) : `diffusion.obs_zone_publique` pour une VM au grain
zone, `diffusion.obs_diffusion` pour une VM sans zone. Règles et bascule :
[la couche de diffusion](diffusion/couche.md#ce-que-les-vms-lisent). Dans le `WHERE` de toute VM
territoire (voir `scripts/create_web_mv.sql`) :

```sql
-- 1. Le type de zone de la VM
z.zone_type_code = 'COM'

-- 2. Le grain `departement` (contenance) n'entre dans aucune VM zonale
AND z.sensi_grain <> 'departement'

-- 3. Filtre mono-mois : exclut les obs historiques à l'année entière
AND date_trunc('month', z.date_min) = date_trunc('month', z.date_max)

-- 4. Absences et statuts invalides, douteux ou non évaluables, lus par leur CODE.
--    ⚠️ `IS NULL OR` obligatoire : un `<>` nu exclut les statuts non renseignés et vide la VM
--    en silence (constaté sur une instance en service, 2026-09-08).
AND (z.statut_observation IS NULL OR z.statut_observation <> 'No')
AND (z.statut_validation IS NULL OR z.statut_validation NOT IN ('3', '4', '5'))
```

La double jointure TaxRef se fait sur `z.cd_nom`, le `cd_nom` saisi que la couche garde.

---

## Résolution de VM via `getTerritoireConfig` — règle anti-injection

**Requêtes paramétrées obligatoires.** Toute valeur passe en paramètre positionnel (`$1`, `$2`…), jamais par concaténation ni interpolation de chaînes, même validée : code de zone, liste de `cd_ref`, coordonnées de tuile, règnes. Seuls des **identifiants SQL constants côté serveur** (nom de VM, de colonne, alias, issus d'une liste blanche) s'interpolent, parce que PostgreSQL ne paramètre pas les identifiants.

**Jamais** interpoler le paramètre HTTP `?type=` directement dans une requête SQL.

Les routes `/api/territoires/*` et `/api/data/global-stats` résolvent par
`resolveTerritoireConfig(type)` (`src/lib/territoireConfigServeur.ts`, story
`backlog-territoires-4-vm-generique`) : les 7 types historiques à l'identique de
`getTerritoireConfig`, sans requête. Un type générique par la carte des types construits, servi
par la VM `observatoire_zonage`. Pour un type générique, `typeVal` (l'`id_type`) et `areaTypeCode`
(le code source) viennent de la base : ce sont des **valeurs**, toujours en `$N`, jamais
interpolées, même validées. `vm`, `codeCol`, `nomCol` et `typeCol` restent des constantes serveur.

```ts
// BON — src/app/api/territoires/synthese/route.ts
const config = await resolveTerritoireConfig(type)  // historiques, ou carte des types construits
if (!config) return NextResponse.json({ error: 'Type non supporté' }, { status: 400 })

// config.vm, config.codeCol, config.typeCol = identifiants SQL constants côté serveur
// (TERRITOIRE_CONFIG, ou la config constante d'un type générique) → peuvent être interpolés
const typeFilter = config.typeVal ? ` AND ${config.typeCol} = $2` : ''
const result = await pool.query(`
  SELECT ${config.codeCol} AS code_zone, ...
  FROM ${config.vm}
  WHERE ${config.codeCol} = $1${typeFilter}
`, config.typeVal ? [code, config.typeVal] : [code])

// MAUVAIS — injection possible
const vm = `web.observatoire_${type}`  // type vient de searchParams
await pool.query(`SELECT * FROM ${vm} WHERE ...`)
```

---

### Rappel

- **Résolution de VM via whitelist** — pour les routes `/api/territoires/*`, utiliser `getTerritoireConfig(type)` de `src/lib/territoireConfig.ts` pour obtenir `config.vm` et `config.codeCol`. Ces valeurs sont des constantes serveur statiques (jamais des entrées utilisateur) et peuvent être interpolées dans les template literals SQL. Ne jamais interpoler directement le paramètre HTTP `?type=` dans une requête SQL.

## `typeVal` en paramètre positionnel

Pour les VMs partagées (ex: `observatoire_protection` pour PNR et RNN), la valeur discriminante `typeVal` est une **valeur SQL** et doit passer en `$N` :

```ts
// typeCol = 'type_zone' (nom de colonne → interpolé car non paramétrable en PG)
// typeVal = 'PNR'       (valeur SQL → paramètre positionnel)
const typeFilter = config.typeVal ? ` AND ${config.typeCol} = $2` : ''
const params = config.typeVal ? [code, config.typeVal] : [code]
```

---

## Index recommandés pour une nouvelle VM

```sql
-- Index unique (requis pour REFRESH MATERIALIZED VIEW CONCURRENTLY)
CREATE UNIQUE INDEX idx_{type}_pk
    ON web.observatoire_{type} (code_zone, an_obs, mois_obs, cd_ref);

-- Index de recherche courants (préfixe idx_{type}_*)
CREATE INDEX idx_{type}_code_zone ON web.observatoire_{type} (code_zone);
CREATE INDEX idx_{type}_cd_ref    ON web.observatoire_{type} (cd_ref);
CREATE INDEX idx_{type}_an_obs    ON web.observatoire_{type} (an_obs);
CREATE INDEX idx_{type}_mois_obs  ON web.observatoire_{type} (mois_obs);

-- Index composite (filtre code_zone + an_obs — cas fréquent)
CREATE INDEX idx_{type}_code_an ON web.observatoire_{type} (code_zone, an_obs);
```

Index supplémentaires de performance (sur `web.observatoire_commune`) :

```sql
-- Dans scripts/add_indexes.sql
CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_obs_commune_insee_cdref
  ON web.observatoire_commune(insee, cd_ref);

CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_l_areas_area_code
  ON ref_geo.l_areas(area_code);
```

---

## Paramètre `?code=` obligatoire

Une route qui lit une zone rend 400 sans `code`, avant toute requête et filtre par égalité :

```sql
WHERE ${config.codeCol} = $1
```

Jusqu'au 2026-10-20, le code était optionnel (`($1::text IS NULL OR ${config.codeCol} = $1)`) : sans lui, la route lisait toute la VM du type sous un cache public de 24 h. Détail : [data-loading.md](data-loading.md#code-obligatoire).

---

## Filtre statuts Liste Rouge

```sql
-- Filtrer les statuts LR depuis taxonomie.v_bdc_status
WHERE cd_type_statut LIKE 'LR%'
   OR regroupement_type ILIKE '%rouge%'
```

---

## ⛔ `taxonomie.bdc_statut` est VIDE, et ce n'est pas un défaut d'import

**Toute requête de statut part de `bdc_statut_taxons`, jamais de `bdc_statut`.**

La table `taxonomie.bdc_statut` porte **zéro ligne** et c'est son état normal. Vérifié le 2026-09-22 sur deux bases GeoNature en service, distinctes : `0` de part et d'autre. Ce n'est donc pas une particularité d'une instance, c'est le modèle de données de GeoNature.

Le modèle réel vit dans **six** tables. Celle qui porte les statuts par taxon est `bdc_statut_taxons`, keyée `cd_ref`. Les cinq autres la qualifient :

| Table | Rôle |
|---|---|
| `bdc_statut_taxons` | **le porteur** : un statut par `cd_ref` |
| `bdc_statut_cor_text_values` | le lien texte ↔ valeur |
| `bdc_statut_text` | le texte réglementaire (porte `enable`) |
| `bdc_statut_values` | la valeur du statut (`code_statut`, `label_statut`) |
| `bdc_statut_type` | le type (`LRN`, `PN`, `DH`…), sa thématique et son regroupement |
| `bdc_statut_cor_text_area` | la portée géographique du texte |

⚠️ **Les volumes ne sont volontairement pas écrits ici** : ils vieillissent à chaque version de TaxRef et un chiffre périmé dans un guide est plus nuisible qu'un chiffre absent. Pour les connaître, compter.

**Le produit, lui, ne lit aucune de ces six tables directement : il lit la vue `taxonomie.v_bdc_status`**, qui les joint et filtre sur `bdc_statut_text.enable = true`. Elle ne référence `bdc_statut` nulle part — c'est pourquoi tout fonctionne alors que la table est vide.

> **Le piège que ce paragraphe existe pour tuer** : ouvrir `bdc_statut`, y trouver zéro ligne et conclure « cette base n'a pas de statuts ». On relance alors une copie qui n'avait rien raté, ou pire, on livre une instance en croyant que la donnée n'existe pas. Elle existe, sous un autre nom.

---

## ⛔ Les rangs de TaxRef ont des trous, et le trou change de place avec le règne

**Ne jamais déduire d'un règne le comportement d'un autre. Avant tout correctif de complétude taxonomique, mesurer sur le règne visé.**

Un taxon valide peut n'avoir ni phylum, ni classe, ni ordre, ni famille : TaxRef ne dénormalise pas tous ses rangs. Le trou n'est pas une propriété du référentiel, c'est une propriété du **couple (règne, rang)** : chez les plantes il porte sur le phylum, chez les champignons sur la classe, chez les archées et les virus sur la famille. Une règle calibrée sur Animalia, où tout est presque plein, est fausse ailleurs.

Mesure du **2026-09-25** sur une base GeoNature en service (schéma `taxonomie` copié d'une autre base), **TaxRef v18** (version lue dans `taxonomie.referentiel_version`). Pourcentage de taxons valides dont le rang est renseigné :

| Règne | Taxons valides | phylum | classe | ordre | famille |
|---|---:|---:|---:|---:|---:|
| Animalia | 195 995 | 100,0 % | 98,6 % | 98,5 % | 98,8 % |
| **Plantae** | 49 500 | **10,8 %** | 100,0 % | 99,8 % | 99,3 % |
| **Fungi** | 38 337 | 100,0 % | **73,4 %** | 89,7 % | 89,9 % |
| Chromista | 11 973 | 99,9 % | 98,9 % | 96,3 % | 94,3 % |
| Bacteria | 2 903 | 99,9 % | 97,5 % | 97,7 % | 93,4 % |
| Protozoa | 1 610 | 98,4 % | 96,8 % | 93,5 % | 88,0 % |
| Archaea | 33 | 97,0 % | 87,9 % | 75,8 % | **60,6 %** |
| *(règne `NULL`)* | 26 | 0 % | 0 % | 0 % | 0 % |
| Orthornavirae | 23 | 95,7 % | 87,0 % | 73,9 % | **56,5 %** |

La requête qui le produit (préfixer `SET jit = off;` sur un serveur où le bitcode PostGIS est cassé, par principe) :

```sql
SELECT regne, count(*) AS taxons,
       round(100.0 * count(phylum) / count(*), 1) AS phylum,
       round(100.0 * count(classe) / count(*), 1) AS classe,
       round(100.0 * count(ordre)  / count(*), 1) AS ordre,
       round(100.0 * count(famille)/ count(*), 1) AS famille
FROM taxonomie.taxref
WHERE cd_nom = cd_ref
GROUP BY regne ORDER BY taxons DESC;
```

⚠️ `count(col)` compte les valeurs non `NULL`. La mesure n'est juste que parce que TaxRef encode un rang absent par `NULL` et **jamais par une chaîne vide** (vérifié le même jour : zéro chaîne vide ou blanche sur les cinq colonnes). Si une version future changeait d'encodage, une chaîne vide serait comptée comme renseignée et le trou disparaîtrait du tableau sans bruit : rejouer le contrôle avec `count(*) FILTER (WHERE btrim(coalesce(col,'x')) = '')`.

⚠️ Les chiffres sont ceux d'**une** base, pas du « TaxRef » en général : deux bases GeoNature peuvent porter deux états de TaxRef et le tableau publié au cadrage du lot GBIF (2026-09-13) était celui d'une autre base (≈ 301 250 taxons valides contre 300 400 ici). Les pourcentages en diffèrent d'un dixième de point au plus. Les règnes à trou sont les mêmes. Pour une autre base, **re-mesurer**.

Deux exemples rendent la règle concrète :

- **Plantae : le phylum manque aux plantes terrestres et il est renseigné pour les algues.** 44 149 taxons sans phylum contre 5 351 avec. Ventilé par `group1_inpn` : Trachéophytes 0 %, Bryophytes 0 %, Algues 100 %. Les phylums présents sont ceux des algues (`Rhodophyta`, `Charophyta`, `Chlorophyta`…) ; les plantes terrestres sont rangées sous la classe `Equisetopsida` (44 145 des 44 149 taxons sans phylum), sans phylum. C'est un choix de TaxRef, pas un oubli et il ne se comblera pas.
- **Reptiles : AUCUNE classe, sur tout le sous-arbre.** 1 032 taxons valides de `group2_inpn = 'Reptiles'`, **zéro** avec une classe (`Reptilia` est paraphylétique et TaxRef ne le retient pas comme rang), là où Amphibiens, Oiseaux et Mammifères sont renseignés à 100 %. ⛔ Le tableau par règne ne le montre pas : Animalia affiche 98,6 % de classes. **Le trou n'est pas statistique, il est binaire** et une règle calibrée par règne ne peut structurellement pas le voir. Pour un sous-arbre, mesurer sur le sous-arbre (`group2_inpn`, qui n'est jamais `NULL`).

⚠️ Chez Fungi, le maillon manque **au milieu** de la chaîne : *Abrothallus acetabuli* porte un phylum (`Ascomycota`), un ordre et une famille, mais pas de classe. Un code qui remonte la lignée ne doit donc pas s'arrêter au premier `NULL`.

---

## Schémas GeoNature — rappel

| Schéma | Usage dans l'observatoire |
|---|---|
| `web` | VMs applicatives — source principale des stats |
| `gn_synthese.synthese` | Lue par la couche de diffusion seule, sous le compte de fabrication. Jamais par l'application (story `backlog-sensibilite-5b`, INV-012) |
| `gn_synthese.cor_area_synthese` | Rattachements exacts, lus par la couche de diffusion seule (`scripts/sensibilite/couche_diffusion.sql`) |
| `diffusion` | La couche de diffusion : ce que les VMs lisent (`obs_zone_publique`, `obs_diffusion`) et toute lecture d'observations de l'application, par l'accesseur `src/lib/sensibilite/lectureObservations.ts` : lecteurs fins (points, liste « données limitées », existence d'une fiche) et agrégés (calendrier d'une zone, comptes de mailles par grille, journalier de repli) |
| `ref_geo.l_areas` | Géométries et codes zones |
| `ref_geo.bib_areas_types` | Types de zones (filtrage `bat.type_code`) |
| `taxonomie.taxref` | Référentiel taxonomique (double jointure) |
| `taxonomie.v_bdc_status` | Statuts réglementaires et listes rouges |

## Grain commun des VMs : la colonne `cd_ref_sp`

> **`cd_ref_sp`** (story 20-2 / ADR-20-04, **amendé par `backlog-comptage-especes-rangs-supra`**) : repli infra-spécifique → espèce parente, lu **directement** dans `taxref_species_map` — **sans `COALESCE`**. Fonctionnellement dépendant de `cd_ref` (jointure 1:1, grain inchangé).
>
> ⚠️ **La colonne est NULLABLE et `NULL` veut dire « ce taxon n'est PAS une espèce »** (genre, famille, ordre… : absents de la map car leur remontée TaxRef n'atteint aucun rang terminal). Le `COALESCE(…, cd_ref)` d'origine les repliait sur eux-mêmes et **baptisait espèce tout ce qui n'en est pas une** : sur une instance en service, 9 381 affichés pour 7 921 espèces réelles (**+18,4 %**), propagé aux 7 types, à l'accueil, aux fiches, aux exports et aux PDF. Frontière « espèce » = rangs terminaux **`ES` + `AGES`**, décidée **une seule fois** dans `scripts/create_web_taxref_species_map.sql` (jamais déduite d'un tenant : sur une base flore les agrégats botaniques pèsent lourd).
>
> ⚠️ **Corollaire SQL : ne toucher à AUCUN comptage.** `COUNT(DISTINCT cd_ref_sp)` ignore nativement les `NULL` ⇒ `home_global_stats`, `home_commune_stats`, `territoire_stats_summary`, `observatoire_taxon_rangs`, `observatoire_taxon_especes` se corrigent au refresh **sans modification**. Y ajouter un `COALESCE` ou un `FILTER` rétablirait le sur-comptage, silencieusement. `SUM(nb_obs)` est intouché : un taxon au genre **garde ses observations et sa ligne** (42 300 obs sur cette même instance).
>
> ⚠️ **Corollaire JS — le piège et il est muet** : en JavaScript `??` ne distingue pas `undefined` (feed sans la colonne ⇒ repli gracieux légitime) de `null` (pas une espèce). Écrire `r.cd_ref_sp ?? r.cd_ref` recompte les genres. L'erreur inverse affiche **0 espèce** à un tenant dont la VM est en retard. Passage obligé : [`src/lib/especeComptable.ts`](../src/lib/especeComptable.ts) (`especeKey`/`especeKeyFeed`/`especeKeyNum`/`addEspece*`/`compteEspeces*`, primitive `cleEspece`). Une **garde statique** (`src/lib/__tests__/especeComptable.test.ts`) interdit le motif dans tout `src/**`. Valve `espece-key-exempt: <raison>` bornée à la ligne. **Les LISTES d'espèces excluent aussi les non-espèces** (`SQL_EST_ESPECE` côté serveur) : une liste de 12 lignes sous un compteur à 11 rejouerait le même mensonge un cran plus bas.
>
> Le « nombre d'espèces » compte donc `COUNT(DISTINCT cd_ref_sp)` (une sous-espèce et son espèce ne comptent plus pour deux) — précalc (`home_global_stats`/`territoire_stats_summary`), routes live territoire et sélecteurs client (`Set<cd_ref_sp>`, feed `'Cd Ref Sp'`). L'**attribution de statut** par espèce (menacées/protégées, tri UICN) reste sur le `cd_ref` réel (stories 20-4/20-5). Chaîne **fiche taxon** **câblée (20-2b)** : VM KPI rang `observatoire_taxon_rangs`, builders `buildTaxonKpiSql`/`buildTaxonAnnuelSql`/`buildTaxonDecouvertesSql`, feed grain-ligne `ObservationFiltrableRow.cd_ref_sp`, sélecteurs de comptage cross-filter (`taxonKpiFromRows`, scatter/radar richesse, richesse annuelle, découvertes, fraîcheur, sankey/bump/chord via représentant), cubes statuts/structure (repli dégradé volume) et compteur d'enfants de l'arbre (`observatoire_especes_catalogue.cd_ref_sp` + route `/enfants`). L'**affichage** des listes d'espèces descendantes (`buildTaxonEspecesSql`, `especesFromRows`, `topEspecesFromRows`/`swarmEspecesFromRows` + `*FromStructure`) est **câblé (20-2c)** : repli sur `cd_ref_sp` via **taxon représentatif** (helpers partagés `buildFicheSpeciesRepr`/`foldEspecesByRepr` client, `array_agg(cd_ref ORDER BY (cd_ref = cd_ref_sp) DESC, cd_ref ASC)[1]` serveur — byte-identiques. Tie-break d'ordre sur `cd_ref_sp` = lynchpin de parité cold↔filtré 18-37/18-56), miroir fiche de 20-3. Le statut d'affichage est porté par le représentant (cd_ref réel). `statutsFromRows` reste keyé `cd_ref` (attribution de statut, inchangé). `ListePatrimoniale` non repliée (backlog **20-9**).
