# La couche de diffusion

La couche de diffusion décide, observation par observation, à quel grain une observation peut être
montrée. Toutes les VMs et toutes les routes qui servent de l'observation la lisent : une seule
décision, servie partout. Depuis la story `backlog-sensibilite-4`, **toutes les VMs** la lisent
(statistiques, KPI, listes, totaux de l'accueil, catalogue). Depuis la story `-5a`, les **routes
de lecture fine** (cartes de points, liste « données limitées ») et l'existence d'une fiche la
lisent directement, par un accesseur unique ([plus bas](#lecteurs-fins)). Depuis la story `-5b`,
les **lecteurs agrégés** aussi ([plus bas](#lecteurs-agrégés)) : **plus aucun fichier de
l'application ne lit la source** (INV-012) et l'application peut se connecter avec un compte qui
ne le peut pas ([guide d'installation, étape 12](../installation.md#12-créer-le-compte-de-lapplication)). Une VM la lit à sa construction,
par la bascule décrite plus bas : construire la couche ne change rien à l'écran tant que la
bascule n'a pas été jouée. Une route de lecture fine la lit à chaque requête : la couche absente,
elle rend un 503 nommé.

- SQL : [`scripts/sensibilite/couche_diffusion.sql`](../../scripts/sensibilite/couche_diffusion.sql)
  (le cœur : définitions, idempotent), puis **un** adaptateur,
  [`adaptateur_web.sql`](../../scripts/sensibilite/adaptateur_web.sql) (base GeoNature) ou
  [`adaptateur_mdv.sql`](../../scripts/sensibilite/adaptateur_mdv.sql) (base `mdv-pipeline`), et
  [`scripts/sensibilite/construire_couche.sql`](../../scripts/sensibilite/construire_couche.sql)
  (construction).
- Avant de construire : le pré-vol des sources,
  [`scripts/sensibilite/preflight_sources.ts`](../../scripts/sensibilite/preflight_sources.ts)
  ([plus bas](#avant-de-construire--le-pré-vol-des-sources)).
- Surface lisible par l'application : [`src/lib/sensibilite/coucheDiffusion.ts`](../../src/lib/sensibilite/coucheDiffusion.ts),
  objets nommés par `diffusion(name)` (`src/lib/dbSchema.ts`).
- Correspondance des niveaux SINP vers les grains : [correspondance-sinp.md](correspondance-sinp.md).
- Preuve : la fixture F-diff jouée sur un vrai PostGIS, [harnais-fixture.md](harnais-fixture.md).
- Mesures M1 à M9 : prises sur la base de démo ; celles qui fondent une règle sont citées en
  place (M7, M8, M9).
- Commandes de mise en base : [guide d'installation](../installation.md#14-fabriquer-la-couche-de-diffusion),
  étapes 13 à 15 et « Rafraîchir après un nouvel import ».
- Les VMs qui la lisent, leur bascule et sa sonde : [plus bas](#la-bascule-des-vms) ; preuve sur
  F-diff : `npx tsx scripts/sensibilite/harnais_vms.ts`.

## Deux schémas à noms fixes

| Schéma | Lu par | Objets |
|---|---|---|
| `sensi` | le compte de fabrication seul | entrées (`declaration_source`, `niveau_calcule`, `grain_declare_source`), réglages de l'adaptateur (`grain_unite`, `grille`, `type_zone_publie`), vues de contrat de l'adaptateur, calcul figé (`obs_sensibilite`, `obs_publique`, `obs_zone_exacte`), fonctions |
| `diffusion` | l'application | `obs_diffusion`, `obs_zone_publique`, `unite_zone`, `resume_couche` |

Les noms ne dépendent pas de `DB_SCHEMA` : aucune base ne porte à la fois `web` et `mdv`. Tout
appartient au compte qui joue le fichier, le compte de fabrication
([guide d'installation, étape 12](../installation.md#12-créer-le-compte-de-lapplication)). Le compte de l'application lit
`diffusion` et jamais `sensi`.

## Les objets

| Objet | Nature | Contenu |
|---|---|---|
| `sensi.obs_sensibilite` | table | le calcul, une ligne par observation (non diffusées comprises) : niveaux reçus, déclaration, grain du niveau, plancher, `sensi_grain`, `sensi_origine`, `escalade`, unité, `version_regles`, `date_reference`, `generation`, `calcule_le`. Rien qui localise |
| `sensi.obs_publique` | table | les seules observations diffusées, colonnes de `obs_diffusion`. Géométries, identifiant SINP, identifiant à la source, lieu-dit, altitudes et commentaire seulement au grain `precis` (contrainte de table) |
| `sensi.obs_zone_exacte` | table | les rattachements exacts (`cor_area_synthese`) des observations `precis`, sur les types de `type_zone_publie`, figés dans la même passe |
| `diffusion.obs_diffusion` | vue | la projection publique de `obs_publique`, liste blanche `COLONNES_OBS_DIFFUSION`. Le grain `non_diffuse` n'y entre pas |
| `diffusion.unite_zone` | VM | unité × zone, pour les seules unités utilisées (portées par une observation de `obs_publique`, story 10) : intérieurs qui se coupent sur au moins 1 ha (dilution) ou zone qui couvre l'unité (contenance), colonne `couvre`. Lit `obs_publique`, dont elle dépend : supprimée avant elle à la bascule |
| `diffusion.obs_zone_publique` | vue | l'appartenance publique, `appartenance` = `exacte` (par la géométrie propre) ou `diluee` (par l'unité). `unite_contenue` (story 7) : pour une ligne `diluee`, la zone contient-elle l'unité entière (`unite_zone.couvre`) ? NULL pour `exacte` |
| `diffusion.resume_couche` | table | une ligne par construction : déclarations, comptes par grain et par origine, sources non déclarées |

Les vues sont créées `security_invoker = false` et `security_barrier = false`, explicitement. Le
filtrage est fait dans les tables, pas dans les vues : une vue barrière ne reçoit jamais un
prédicat non « leakproof », ce que sont les opérateurs PostGIS et toute requête bbox y lirait la
table entière.

`obs_zone_publique` reste une vue : la mesure M9 donne une agrégation au grain des VMs 1,1 à 1,4
fois plus lente que l'actuelle, sous le seuil de matérialisation écrit avant la mesure (1,5).

## Un cœur, des adaptateurs

Le cœur (`sensi.construire_couche`) ne lit la source qu'à travers trois vues de contrat :

| Vue | Une ligne par | Colonnes |
|---|---|---|
| `sensi.source_obs` | observation | `id_synthese`, `unique_id_sinp`, `id_source`, `id_obs_source`, `cd_nom`, `cd_ref`, `date_min`, `date_max`, `niveau_source_renseigne`, `niveau_source` (code SINP en texte), `statut_observation`, `statut_validation` (codes), `geom` (SRID de la source, unique par base, métrique ou non : [Surfaces et distances](#surfaces-et-distances)), `geom_point` (4326), `precision_m`, `lieu_dit`, `altitude_min`, `altitude_max`, `commentaire` |
| `sensi.source_obs_zone` | rattachement exact | `id_synthese`, `id_area`, `type_code`, `area_code` |
| `sensi.source_unites` | zone de référence | `id_area`, `type_code`, `area_code`, `geom`, `enable` |

Colonnes, types (`udt_name`) et ordre sont figés par la constante `CONTRAT_ADAPTATEUR`
(`src/lib/sensibilite/coucheDiffusion.ts`), relevée sur l'adaptateur `web`. Le harnais vérifie
que chaque adaptateur la rend exactement. `CREATE OR REPLACE VIEW` refuse un changement de type ou
d'ordre : le contrat ne s'étend qu'en fin de vue.

**Le zonage passe par son contrat** (story `backlog-territoires-1`). Les zones et les liens viennent
du [contrat « zonage »](../zonage/contrat.md) : chaque adaptateur pose six vues, dont cinq dans
son fichier (`sensi.source_obs`, `zonage.source_zone`, `zonage.source_lien`,
`zonage.source_obs_geom`, `sensi.source_unites`, qui relit `zonage.source_zone` et y ajoute
`enable`). La sixième, `sensi.source_obs_zone`, est posée par `scripts/zonage/zonage.sql` sur
`zonage.lien`. Ce que la couche lit ne change pas, ligne pour ligne (preuve : harnais F-diff, modes
`web` et `mdv`).

**Les liens exacts peuvent venir de la fabrication** (story `backlog-territoires-2`). Pour un type
que la source ne rattache pas, `scripts/zonage/calculer_liens.sql` calcule les liens dans
`zonage.lien_calcule`, avec la règle du déclencheur GeoNature et sans écrire dans la source ;
`zonage.lien`, donc `sensi.source_obs_zone`, les sert à la place des liens de la source pour ce type
seulement. La couche n'en sait rien : elle lit toujours `sensi.source_obs_zone`. Profil de
rattachement, couverture publiée (`diffusion.zonage_couverture`) et refus de la construction :
[contrat zonage § Rattachement](../zonage/contrat.md#rattachement).

**Trois fichiers, un seul adaptateur par base** (story 8, D8-1. Story `backlog-territoires-1`,
D1-2). `couche_diffusion.sql` est le cœur et ne nomme aucune source. Il se crée sans adaptateur,
une fonction plpgsql ne résolvant ses relations qu'à l'exécution. On joue toujours le cœur, puis
l'adaptateur de la base, jamais les deux, puis le zonage :

```bash
psql -v ON_ERROR_STOP=1 -X -f couche_diffusion.sql -f adaptateur_web.sql -f ../zonage/zonage.sql   # base GeoNature
psql -v ON_ERROR_STOP=1 -X -f couche_diffusion.sql -f adaptateur_mdv.sql -f ../zonage/zonage.sql   # base mdv-pipeline
```

`construire_couche.sql` vérifie le rattachement (`zonage.verifier_rattachement()`), construit la
couche puis publie le zonage (`zonage.publier()`), dans une seule transaction : un échec de l'un
laisse la couche et le zonage précédents servis.

### Adaptateur `web`

Il pose ses quatre vues sur `gn_synthese`, `ref_geo`, `taxonomie` et `ref_nomenclatures`, noms
GeoNature en dur. C'est le seul fichier de la couche et du zonage qui nomme GeoNature. Les codes de
nomenclature se lisent par le mnémonique de leur type, jamais par un identifiant. Une instance
« GBIF » (données GBIF chargées par le kit d'import dans une base GeoNature) est une base
GeoNature : elle passe par lui.

### Adaptateur `mdv`

Minimal : il ne calcule aucun niveau. Une observation suit la déclaration de sa source et le
plancher `sensi.grain_declare_source`. Il lit le schéma de `mdv-pipeline` (`sql/01_schema.sql`,
commit `9ce7bd2`) et rien de GeoNature : la preuve sur F-diff se joue après la suppression des
schémas GeoNature (`harnais_fixture.ts --adaptateur mdv`).

| Vue | Colonne | Expression `mdv` | Pourquoi |
|---|---|---|---|
| `source_obs` | `id_synthese` | `o.id::integer` | D8-4 : un dépassement lève à la construction, la couche précédente reste servie |
| | `unique_id_sinp` | `NULL::uuid` | D8-7 : pas d'identifiant SINP sur `mdv` |
| | `id_source` | `r.id_source`, `LEFT JOIN sensi.source_mdv r ON r.source = o.source` | D8-2, D8-3 |
| | `id_obs_source` | `o.gbif_id::text` | lien public GBIF, publié au seul grain `precis` |
| | `cd_nom`, `cd_ref` | `o.cd_nom`, `o.cd_ref` | `mdv` stocke déjà le `cd_ref` |
| | `date_min`, `date_max` | `o.date_obs::timestamp` | une date par observation |
| | `niveau_source_renseigne` | `COALESCE(o.is_sensitive, false)` | D8-6 |
| | `niveau_source`, `statut_observation`, `statut_validation` | `NULL::text` | pas de `ref_nomenclatures` |
| | `geom`, `geom_point` | `ST_Transform(o.geom, 2154)`, `o.geom` | D8-5 |
| | `precision_m`, `lieu_dit`, `altitude_min`, `altitude_max`, `commentaire` | `NULL` typés | non conservés par le pipeline (précision 0) |
| `zonage.source_lien` | `id_synthese`, `id_zone`, `code_source`, `code` | `mdv.cor_obs_areas` joint à `mdv.ref_geo`, identifiants en `integer` | lu par `source_obs_zone` à travers `zonage.lien` |
| `zonage.source_zone` | `id_zone`, `code_source`, `code`, `libelle`, `geom`, `provenance` | `mdv.ref_geo`, `ST_Transform(a.geom, 2154)`, `'mdv'` | D8-5 : l'expression de l'index |
| `source_unites` | `id_area`, `type_code`, `area_code`, `geom`, `enable` | `zonage.source_zone`, `true` | `enable` absent de `mdv` |

- **Registre des sources (D8-2).** La déclaration se fait par `id_source` entier, comme sur `web`.
  `mdv` n'a qu'une source en texte (`'GBIF'`) : `sensi.source_mdv (id_source, source,
  inscrite_le)` donne à chaque texte un identifiant, posé par l'adaptateur (`ON CONFLICT DO
  NOTHING`), jamais renuméroté. Un `dense_rank()` dans la vue ferait glisser les identifiants
  quand une source apparaît : la déclaration d'une source passerait à une autre.
- **Source non inscrite (D8-3).** Une observation importée après le dernier passage de
  l'adaptateur a `id_source` NULL : pas de déclaration, donc `non_declaree`, non diffusée. Le
  résumé de la construction la compte sous la clé `non_inscrite`. Rejouer l'adaptateur après
  chaque import, puis déclarer la source.
- **SRID 2154 en dur (D8-5).** Le cœur ne suppose plus de SRID métrique depuis la story
  `backlog-territoires-9` ([Surfaces et distances](#surfaces-et-distances)) ; l'adaptateur garde
  son 2154 tant que `mdv-pipeline` ne charge que la métropole (D9-5). Passer en 4326 natif, et
  retirer l'index ci-dessous, est un changement d'une ligne, porté par la story
  `backlog-territoires-10` si l'instance mondiale est une base `mdv`. L'adaptateur pose l'index
  `ref_geo_geom_2154_idx` sur `ST_Transform(geom, 2154)` :
  il ne sert que si la vue écrit l'expression à l'identique. Le compte qui joue l'adaptateur doit
  posséder `mdv.ref_geo` (sur `mdv`, le compte de `mdv-pipeline` est le compte de fabrication).
- **`is_sensitive = true` ne diffuse jamais (D8-6).** L'adaptateur rend un niveau renseigné sans
  code, que le cœur traite en `code_inconnu`, `non_diffuse`, quelle que soit la déclaration.
  Aujourd'hui sans effet : le pipeline force `false`.
- **Pas de `niveau_calcule` sur `mdv` (D8-7).** Sans identifiant SINP, une source déclarée
  `niveau_calcule` donne `defaut` partout ; le pré-vol l'avertit, rien ne l'empêche (D-R3).
- **Un réimport vide `mdv.observation`** (`TRUNCATE … CASCADE`) et renumérote `id` : les lignes
  de `sensi.grain_declare_source` deviennent orphelines. Le pré-vol les compte.

### Avant de construire : le pré-vol des sources

`npx tsx scripts/sensibilite/preflight_sources.ts --cible-env <fichier>` (lecture seule, code de
retour 0 même avec des sources non déclarées) lit les vues de contrat, donc vaut pour les deux
adaptateurs et liste : les sources sans déclaration avec leur nombre d'observations, les
observations d'une source non inscrite, les déclarations `niveau_calcule` sans identifiant SINP,
les floutages déclarés sans observation. `--inventaire-mdv` relève en plus ce que contient une base
`mdv` (référentiels, grilles, sources, `is_sensitive`, `gbif_id` vides, SRID) et le confronte au
relevé statique du DDL du pipeline. `--sortie <dossier>` écrit le rapport en JSON.

Dans l'admin, la carte « Diffusion de chaque source de données » de l'écran Sécurité lit la
dernière ligne de `diffusion.resume_couche` : par source, sa déclaration ou « Non déclaré » avec
le nombre d'observations non diffusées. Lecture seule, jamais dans `/api/health` (INV-005).

## Les règles

**Le grain du niveau**, dans l'ordre (la première règle qui s'applique gagne) :

1. source sans déclaration : `non_diffuse` (`non_declaree`) ;
2. code de sensibilité hors correspondance : `non_diffuse` (`code_inconnu`) ;
3. source déclarée `niveau_calcule` : le niveau calculé de `sensi.niveau_calcule` (clé
   `unique_id_sinp`), combiné au niveau de la source s'il en a un (le plus large l'emporte). Sans
   ligne de calcul, ou avec une ligne en `defaut` : `non_diffuse` (`defaut`), jamais `0` ;
4. niveau renseigné : son grain par la correspondance (`moteur_base`) ;
5. niveau vide : la déclaration de la source (`ne_pas_diffuser` donne `non_diffuse`,
   `diffuser_au_precis` et `publique_deja_diffusable` donnent `precis`) ;
6. sinon : `non_diffuse` (`defaut`).

**Le plancher** : le floutage déjà fait par la source (`grain_declare_source`) relève le grain,
jamais ne l'abaisse. Une composante vide ne compte pas : aucun `GREATEST` sur une valeur nulle,
aucun repli vers `0`.

**L'unité** : la plus petite cellule du premier grain au moins égal au plancher qui contient la
géométrie élargie de sa précision. Un point se teste par la distance au bord, sans buffer. Le
buffer est réservé aux géométries non ponctuelles. Distance et buffer sont en mètres sur
l'ellipsoïde ([Surfaces et distances](#surfaces-et-distances)). Un point posé sur une frontière n'est contenu
par aucune des deux cellules. Jamais une union de cellules.

⛔ **Active ou non** : `enable` borne l'emprise que l'instance sert, jamais la diffusion. Ni le
choix de l'unité ni `unite_zone` (unités et zones) ne le lisent, comme les liens exacts ne l'ont
jamais lu. Mise en base de la démo, 2026-10-11 : avec ce filtre, une observation sensible hors de
l'emprise de la démo (Nord, Pas-de-Calais) n'avait aucune unité et montait jusqu'à `non_diffuse`,
soit 83 983 des 93 618 sensibles d'un lot régional importé (90 %). Preuve : étape « unités inactives » du
harnais F-diff. Garde statique dans `coucheDiffusion.test.ts`.

**L'escalade** : sans cellule du grain demandé, le grain monte (commune, maille 5 km, maille
10 km, département). Au-delà du département, `non_diffuse`. Une grille absente (pas de mailles
5 km) se traite de la même façon. La colonne `escalade` le dit. L'origine reste celle du niveau.
Mesure M7 sur la démo : 1 585 escalades, dont 815 jusqu'à `non_diffuse`.

**L'appartenance** : `precis` par ses rattachements exacts. `commune`, `maille5`, `maille10` par
dilution (toute zone dont l'intérieur partage au moins 1 ha avec l'unité). `departement` par
contenance (seules les zones qui couvrent le département). `non_diffuse` nulle part. Une grille
plus fine que le grain de l'unité n'est jamais atteinte (une observation de grain `maille10`
n'apparaît pas dans les mailles 5 km).

## Surfaces et distances

Story `backlog-territoires-9` (décisions D9-1 à D9-7, cadrage D-T15). Les géométries du contrat
restent dans le SRID de la source, unique par base, qui n'a pas à être métrique : une base
GeoNature d'outre-mer est en UTM local (2975 à La Réunion, 2972 en Guyane), une base mondiale en
4326. La topologie (`ST_Contains`, `ST_Covers`, `ST_Intersects`, `ST_Touches`) reste en `geometry`
dans ce SRID. Les **grandeurs** se mesurent en mètres sur l'ellipsoïde WGS84 (GeographicLib,
jamais la sphère), par quatre fonctions du cœur, définies dans `couche_diffusion.sql` après le
seuil :

| Fonction | Rend | Sert |
|---|---|---|
| `sensi.geographie(geometry)` | la `geography`, arêtes découpées tous les 1 000 unités du SRID | les trois suivantes. Le bord des unités de la table de passe |
| `sensi.aire_m2(geometry)` | l'aire en m² | `unite_zone`, la part dans l'emprise, la surface de l'emprise |
| `sensi.a_moins_de_m(a, b, d)` | vrai si `a` et `b` sont à moins de `d` mètres (forme `geometry` et forme `geography`) | la distance d'un point au bord de son unité |
| `sensi.tampon_m(geometry, d)` | le tampon de `d` mètres, dans le SRID d'entrée (8 segments par quart de cercle) | la géométrie non ponctuelle élargie de sa précision |

- **Pourquoi pas Lambert 93** : même en métropole, il déforme les aires de 0,1 à 0,5 % (facteur des
  aires de 0,9981 au centre à 1,0046 en Corse) ; une base d'outre-mer ou mondiale n'a pas de SRID
  métrique unique. Sur la fixture F-diff, chaque surface commune de `unite_zone` baisse de 3,5e-4 à
  5,6e-4, à moins de 3e-7 de 1/k² − 1 au centre du morceau ; aucune paire ne franchit 1 ha.
- **Pourquoi découper les arêtes** : une `geography` relie deux sommets par une géodésique, la
  source par une droite de son SRID. Sur une arête de 20 km en Lambert 93, les deux s'écartent de
  0,37 m au milieu : l'aire d'un polygone dépendrait de ses sommets alignés (une zone contenue dans
  l'emprise sortait à 0,999985, une zone de bord à 2,3e-5). Découpées à 1 km, les arêtes restent
  droites dans le SRID de la source à moins d'un millimètre près (aire d'un carré UTM de 10 km à
  2e-9 de l'aire vraie). Une arête courte (commune, observation) n'est pas touchée. Dans un SRID en
  degrés, 1 000 ne découpe rien : la story `backlog-territoires-10` fixe le pas d'une base en 4326.
- **Le seuil de 1 ha** (`sensi.seuil_unite_zone_m2()`) reste 10 000 m², mesurés sur l'ellipsoïde.
- **Une intersection se mesure en deux temps** (D9-3) : l'intersection en `geometry`, puis l'aire de
  son résultat. `ST_Intersection(geography, geography)` passerait par un UTM « au mieux » par paire.
- **Le préfiltre de la recherche de l'unité n'a pas d'unité** (D9-4 a) : `cu.geom ~ g.geom`. Une
  unité retenue contient la géométrie (le point, ou le tampon qui la contient), donc sa boîte
  contient celle de la géométrie : c'est un sur-ensemble exact, quelle que soit la précision. Ne
  jamais le resserrer sans preuve : un préfiltre trop étroit perd une unité sans bruit.
- **La table de passe** (D9-4 b) : les unités candidates (les zones des types de
  `sensi.grain_unite`) sont matérialisées une fois par construction dans `pg_temp.couche_unites`,
  avec leur bord en `geography`, leur aire et un index GiST sur `geom` ; la recherche de l'unité la
  lit. Le tampon d'une observation non ponctuelle se calcule une fois par observation (D9-4 c). La
  vue matérialisée `unite_zone` ne peut pas lire une table temporaire : elle relit
  `sensi.source_unites` et dépend de `sensi.aire_m2` (ne jamais changer sa signature sans supprimer
  la vue d'abord).
- **Une géométrie sans SRID lève** : `ST_Transform` refuse le SRID 0. Ne pas l'avaler par un
  `ST_SetSRID`.
- **Garde** : hors des corps de ces fonctions, ni la couche ni le zonage n'écrivent `ST_Area`,
  `ST_DWithin`, `ST_Buffer` ni `ST_Expand` (`src/lib/sensibilite/__tests__/grandeursSql.ts`, lu par
  `coucheDiffusion.test.ts` et `contratZonage.test.ts`). La justesse se prouve contre pyproj sur le
  harnais F-diff (zones de La Réunion et de Guyane, une distance, un tampon : écart relatif sous
  1e-6) ; le cas CAS-35 prouve le changement d'unité de la distance.

## Le sens de chaque `sensi_origine`

| Origine | Sens | Grain |
|---|---|---|
| `moteur_base` | un moteur de sensibilité a tourné dans la base source | celui du niveau |
| `referentiel` | niveau calculé par le moteur (story 0), règle appliquée | celui du niveau |
| `referentiel_prudent` | niveau calculé, un critère manquait : maximum des règles candidates | celui du niveau |
| `non_sensible` | niveau calculé, aucune règle | `precis` |
| `source` | le floutage déjà fait par la source a relevé le grain | celui du plancher |
| `declaration_ne_pas_diffuser` | niveau vide, la source est déclarée « ne pas diffuser » | `non_diffuse` |
| `declaration_diffuser_au_precis` | niveau vide, la source est déclarée « diffuser au précis » | `precis` |
| `declaration_publique_deja_diffusable` | niveau vide, la source a déjà généralisé ses données | `precis` |
| `non_declaree` | source sans déclaration : rien de la source n'est diffusé | `non_diffuse` |
| `code_inconnu` | code de sensibilité absent de la correspondance | `non_diffuse` |
| `defaut` | aucune règle n'a pu s'appliquer : c'est un bug, chiffré dans `resume_couche` | `non_diffuse` |

Une observation en `defaut` ne bloque pas la construction de la couche (elle y est déjà non
diffusée, le sens prudent). C'est la sonde de bascule des VMs qui refuse de publier une génération
qui en porte, sauf sources acceptées par l'opérateur (voir plus bas).

## Construire, reconstruire

`sensi.construire_couche(date_reference, generation)` : verrou consultatif des données
(`CLE_VERROU_DONNEES`), `jit = off`, construction en `_new`, assertions (aucun grain ni origine
vide, aucune observation non diffusée dans la table publiée, aucune diffusée qui en manque, aucune
diluée sans unité, aucun lien exact hors du grain `precis`), bascule (`RENAME`, vues redéfinies
sur les nouvelles tables, anciennes supprimées). Une assertion en échec laisse la couche
précédente servie. Aucune lecture de l'horloge hors de `calcule_le` : la date de référence est un
paramètre. Rejouer le fichier puis la construction sur les mêmes entrées rend la même couche
(empreinte identique, AC1 du harnais).

Ce qui est figé ne bouge plus : une observation importée après la passe est absente jusqu'à la
construction suivante (fermé par défaut).

## Ce que les VMs lisent

Story `backlog-sensibilite-4`. Aucun script de VM (`scripts/create_web_mv*.sql`) ne nomme
`gn_synthese`, `cor_area_synthese`, `ref_nomenclatures`, `sensi` ni `diffusion.unite_zone` (garde
`src/lib/__tests__/scriptsVmDiffusion.test.ts`, G3 du cadrage).

| VMs | Lisent | Règle |
|---|---|---|
| les six zonales (`observatoire_commune`, `_znieff`, `_ens`, `_protection`, `_epci`, `_mailles`) | `obs_zone_publique` filtrée sur leur type | une ligne par (zone, an, mois, `cd_ref`) comme avant. `nb_obs` compte une observation une fois par zone, exacte ou diluée. `nb_obs_diluees`, la part diluée (≤ `nb_obs`). `nb_obs_signalees`, la part diluée dont l'unité déborde de la zone (≤ `nb_obs_diluees`). `grain_dilue`, le grain le plus fin des diluées (NULL sans dilution). `grains_signales`, masque des grains des seules signalées (`commune` = 1, `maille5` = 2, `maille10` = 4, 0 sans signalée, story `backlog-diffusion-etiquette-compte`). Servies par `territoires/synthese` (story 7). Le grain `departement` n'entre dans aucune (contenance) |
| `observatoire_espece_temporel`, `observatoire_taxon_temporel_distinct` | `obs_diffusion`, plus un `EXISTS` sur `obs_zone_publique` de type `COM` | une observation compte **une** fois, si elle est vue dans au moins une commune (une observation à la maille, diluée dans vingt communes, compte une fois) |
| `observatoire_calendrier_densite` | `obs_diffusion` | toute observation diffusée, ses filtres restent les siens (`date_min` renseignée) |
| `home_global_stats` | `obs_zone_publique` par type, en `COUNT(DISTINCT)` | `total_obs_distinct` compte une observation une fois par type de zone. `total_obs` reste la somme des rattachements |
| `geom_simplified` | `ref_geo` seul | plus aucune observation : le filtre « la zone porte des données » se fait à la lecture, sur la VM zonale (`src/lib/contoursZones.ts`) |
| `taxref_species_map`, `territoire_stats_summary`, `home_commune_stats`, `observatoire_taxon_rangs`, `observatoire_taxon_especes`, `observatoire_especes_catalogue` | d'autres VMs | inchangées. Leurs chiffres bougent par la dilution (`nb_communes`, `nb_zones` augmentent) |

Les VMs gardent la double jointure TaxRef sur le `cd_nom` saisi, que la couche porte. Les statuts
se lisent par leur code (`statut_observation <> 'No'`, `statut_validation NOT IN ('3', '4', '5')`),
toujours avec `IS NULL OR` : un statut non renseigné est conservé.

**Diluée n'est pas signalée** (story `backlog-sensibilite-7`, décision du 2026-10-11).
Une observation diluée dont la zone contient l'unité entière (grain `commune` sur sa commune ou
son EPCI, `maille10` sur sa maille, `maille5` dans une commune qui la contient) est faite dans la
zone, seulement pas localisée finement : elle compte comme observée ici, sans étiquette. Seule
l'unité qui déborde de la zone y rend l'observation « signalée » (`nb_obs_signalees`) : étiquette
de la liste, retirée par le filtre « observées ici seulement ». Les deux comptent dans le compteur
« non localisées précisément » et dans les mois tramés (`nb_obs_diluees`). Lecture côté client :
`src/lib/sensibilite/dilution.ts`.

**Le grain de l'étiquette** (story `backlog-diffusion-etiquette-compte`, 2026-10-13). `grain_dilue`
ne garde que le grain le plus fin de TOUTES les diluées de la ligne, contenues comprises : un taxon
signalé à la maille 5 et à la maille 10 dans le même mois n'y laisse que `maille5` et une commune
contenue cache une maille 10 signalée. L'étiquette lit donc `grains_signales`, OU de bits sur les
seules signalées (même filtre que `nb_obs_signalees`, `IS NOT TRUE`), relu sans perte par un
`bit_or` sur le `GROUP BY` de la route. Une VM construite avant la colonne (`42703`) est lue au
palier précédent : le grain vient alors de `grain_dilue`, en fourchette (« maille 5 ou 10 km »),
jamais plus précis que vrai. La sonde de bascule vérifie `grains_signales` non nul si et seulement
si `nb_obs_signalees` l'est.

**Effets attendus** (mesures du spike de la story 3 sur la base de démo) : `nb_obs` par type
augmente par la dilution (communes +60,8 %, ENS +60,6 %, ZNIEFF +39,9 %, EPCI et RNN +7,1 %, PNR
+2,8 %, mailles −0,1 %). Une espèce entièrement non diffusée sort du catalogue. Les totaux de
l'accueil baissent du volume non diffusé. Ce ne sont pas des régressions : la sonde de la
première bascule borne tout écart aux zones touchées par une observation non servie au précis.

## Lecteurs fins

Story `backlog-sensibilite-5a`. Une route qui sert une observation individuelle ou sa géométrie
(granularité `fine` déclarée à la barrière d'accès) lit les observations par **un seul fichier** :
[`src/lib/sensibilite/lectureObservations.ts`](../../src/lib/sensibilite/lectureObservations.ts),
le seul de `src/` à nommer `diffusion('obs_diffusion')` et `diffusion('obs_zone_publique')` (garde
`src/lib/__tests__/diffusionCablage.test.ts`, G1). Constructeurs SQL purs. L'appelant exécute par
`interrogerCouche`.

| Route | Lit | Sert |
|---|---|---|
| `/api/especes/[cd_ref]/points` | `obs_diffusion`, l'espèce (ou son groupe en `sse=1`), filtres de temps | les seules observations `precis` à point. `meta.nb_non_ponctuelles`, le reste du diffusé aux mêmes filtres |
| `/api/taxons/[rang]/[cd_ref]/points` | idem, sur la colonne du rang | idem (aucun appelant dans l'interface) |
| `/api/territoires/points` | `obs_zone_publique` de la zone (résolue en `id_area` par `ref_geo`), jointe à `obs_diffusion` | les observations rattachées **exactement** à la zone. `meta.non_ponctuelles` : les diluées, ventilées en `[an, mois, cd_ref, n]` (grain des VMs zonales, que la carte filtre côté client), total dans `meta.nb_non_ponctuelles` |
| `/api/especes/[cd_ref]/observations` | `obs_diffusion` | la liste « données limitées », par date seule, sans l'identifiant de l'observation (un rang dans l'ordre servi) : les routes de points servent cet identifiant pour les observations précises, le servir ici relierait une observation diluée à un point. La garde du seuil compte sur la couche ce qu'elle listerait |

Règles communes : seul le grain `precis` se dessine (D-R15. Une observation au grain `commune`,
maille ou `departement` se compte, ne se dessine pas et n'expose rien qui localise). Double
jointure TaxRef sur le `cd_nom` saisi, prédicat sur `tref` et `tref.cd_nom = o.cd_ref` comme
levier de l'index `obs_publique_cd_ref_idx`. Périmètre de règnes appliqué à la lecture, avec la
valeur prévisualisée (D-R16). Aucun filtre de statut : les cartes de points montrent, comme avant,
absences et données invalidées que les VMs excluent. `/api/especes/surcouche`, déclarée `fine`, ne
lit que des VMs (valve `diffusion-exempt`). La tuile des contours (`/api/territoires/tuiles/`)
teste « la zone porte des données » sur la VM zonale (`sqlZonePorteDesDonnees`,
`src/lib/contoursZones.ts`), comme le faisait `/api/territoires/geojson/precise`, supprimée par la
story `backlog-contours-7-retrait`.

**Existence d'une fiche** (B8) : une espèce n'a de fiche que si TaxRef la connaît et si son groupe
(espèce et sous-espèces observées) a au moins une observation diffusée. Un taxon supra, s'il en a
une sur sa colonne de rang. Une espèce entièrement `non_diffuse` rend donc, sur chaque surface,
exactement la réponse d'un `cd_ref` inconnu (détail : [routing-fiches.md](../routing-fiches.md)).
L'autocomplétion ne la propose pas : elle dérive du catalogue, que la story 4 a vidé des espèces
non diffusées (`/api/especes/anciens-noms` ne rend qu'un `cd_ref` du catalogue, statu quo figé
par son test).

**Couche absente** (B7) : `42P01` ou `42501` sur la couche rendent `503
{"error":"diffusion_indisponible"}`, `Cache-Control: no-store`, et un `console.error` qui nomme la
route. La page d'une fiche laisse l'erreur remonter (`error.tsx`). **Jamais de repli vers la
source**, qui rouvrirait la fuite sans bruit, ni de réponse vide, qui ressemblerait à une instance
sans données. Conséquence : une instance servie par `main` doit avoir sa couche construite, sources
déclarées, avant le déploiement de ce code. La condition est écrite au
[guide d'installation](../installation.md#14-fabriquer-la-couche-de-diffusion), étape 14.

Preuve sur F-diff : `npx tsx scripts/sensibilite/harnais_routes.ts` (rouge d'abord sur les routes
d'avant, table route × grain, réponse d'un inconnu, plans). Sur une instance :
`npm run concordance`, paire `D1`.

## Lecteurs agrégés

Story `backlog-sensibilite-5b`. Les routes qui servent des comptes lus en direct dans les
observations (granularité `agregee`) passent par le même accesseur. Elles comptent, elles ne
dessinent rien.

| Route ou module | Lit | Sert |
|---|---|---|
| `/api/territoires/calendar` (`sqlCalendrierZone`) | `obs_zone_publique` de la zone, résolue en `id_area` par `ref_geo` | observations (ou espèces, `COUNT(DISTINCT cd_ref_sp)`) par jour, aux règles des VMs zonales : grain `departement` écarté, mono-mois, statuts lus par code. La somme d'un calendrier égale la VM de sa zone (paire `D3`) |
| `/api/territoires/mailles` (`sqlComptesMaillesZone`, `sqlNonRepresenteesMailles`) | auto-jointure de `obs_zone_publique` : la zone du territoire, les cellules de la grille (`zone_type_code = $3`) | les comptes par maille de la grille servie (`GRILLE_MAILLE_SERVIE`). `meta.nb_non_representees` : les observations non `precis` de la zone sans ligne dans la grille, mêmes filtres (sans affichage avant la story 7). Aucun filtre de statut (statu quo de la carte) |
| `src/lib/fiches/journalierService.ts` (`sqlJournalierCouche`) | `obs_diffusion`, l'espèce ou le taxon supra | le repli de la VM `observatoire_calendrier_densite` quand elle manque, à ses règles (`COUNT(*)`, `date_min IS NOT NULL` seul) |
| `sqlTuileContours` (`src/lib/tuilesContours.ts`) | la VM zonale du type (`sqlZonePorteDesDonnees`, `contoursZones.ts`) | les contours en tuiles de `contours_paliers`, restreints aux zones qui portent des données. Remplace `buildGeomSourceQuery` (`dbSchema.ts`), supprimée avec les routes GeoJSON par la story `backlog-contours-7-retrait` |

**La règle de grille vit dans la couche**, pas dans l'application : `diffusion.unite_zone`
n'atteint jamais une grille plus fine que le grain de l'unité (`commune` et `maille5` : à partir de
M5. `maille10` : à partir de M10. `departement` : aucune grille). Le constructeur des comptes
prend la grille en argument (constante serveur validée par `estCodeGrilleMaille`, toujours en
`$3`) et la règle est prouvée sur F-diff pour chacune des six grilles (harnais des routes, AC3) ;
proposer un choix de grille à l'écran est hors de la série.

**Les grilles comme types de territoire** (story `backlog-territoires-7-grilles`) : la même règle
vaut quand une grille est servie comme type (`m1`, `m2`, `m5`, `m20`, `m50`, VM générique).
**M1 et M2 ne reçoivent aucune observation diluée** : une page M1 compte moins d'observations que
la page M5 qui la contient et l'écran Admin › Types de territoire le dit avant qu'on demande ces
grilles. M5 reçoit les grains `commune` et `maille5`, M20 et M50 aussi `maille10`.

**Couche absente** : même règle que les lecteurs fins (503 nommé, jamais de repli vers la source).
Ces requêtes lisent aussi des objets hors de la couche (`taxref_species_map`, `geom_simplified`) :
`interrogerCouche(…, { requeteMixte: true })` ne reconnaît la couche que si le message PostgreSQL la
nomme et une relation hors couche absente garde son traitement (500. Carte vide de l'INV-005 pour
`geom_simplified`).

**Totaux multi-zones** (INV-013) : un total qui franchit les zones est un compte d'observations
distinctes calculé sur la couche, jamais une somme de VMs zonales (une observation diluée apparaît
dans toutes les zones qui partagent une surface avec son unité). Garde
`src/lib/__tests__/sommesZonesCablage.test.ts`. Preuve sur F-diff (harnais, AC2) et sur une
instance (paire `D2`).

**Barrière** : `src/instrumentation.ts` lit au démarrage si le compte de l'application peut encore
lire la source et l'écrit dans le journal (`[barriere-source]`) si oui. `/api/health` le rapporte
(`barriere_source`), hors score.

## La bascule des VMs

`scripts/refresh_all_web_mv.sql` est le seul point d'entrée du rafraîchissement. Il tient le verrou
des données du début à la fin (la couche ne peut pas être reconstruite pendant), puis :

1. refuse une couche absente ou vide et ouvre une ligne de `web.journal_bascule_vms` (génération
   lue, début) ;
2. construit chaque VM en `<vm>_new`, dans l'ordre de leurs dépendances, chaque `_new` lisant les
   `_new` de ses sources. Ce bloc est **généré** depuis les scripts de création
   (`npx tsx scripts/vms/bascule.ts --ecrire`, garde `basculeVmsCablage.test.ts`) : les scripts
   restent la seule définition de chaque VM ;
3. joue la **sonde** (G7) sur les `_new`, sous le compte de fabrication et écrit chaque contrôle
   au journal ;
4. relit la génération de la couche ; elle doit être la même qu'au début ;
5. bascule toutes les VMs en **une** transaction de `RENAME` (`lock_timeout` de 5 s, trois essais),
   puis supprime les anciennes ; enfin l'assertion de schéma et le contrôle des droits du compte
   application, sur les noms finaux.

Un contrôle en échec arrête le script **avant** le renommage : les VMs servies restent servies,
intactes. Chaque passage est une ligne du journal, avec son verdict : `ok`, `refusee`,
`inconclusive` (passe, à lire), ou rien si le passage a été interrompu avant la sonde.

| Contrôle | Échec si |
|---|---|
| `generation_au_debut`, `generation_avant_renommage` | la couche porte plusieurs générations, aucune, ou a changé pendant le passage |
| `construction` | une `_new` manque |
| `defaut` | la génération porte des observations en `defaut` d'une source que l'opérateur n'a pas acceptée (`-v accepter_defaut_sources=<id,…>`, sens prudent : elles restent non diffusées) |
| `dependances` | une VM du schéma (une `_new`, ou une VM résiduelle hors de la bascule) dépend de `gn_synthese`, `ref_nomenclatures`, `sensi`, ou d'un objet de `diffusion` autre que `obs_diffusion`, `obs_zone_publique` et, nommément, le zonage publié (`zonage_type`, `zonage_zone`, `zonage_couverture`, lus par la VM générique et ses satellites, story `backlog-territoires-4`) (requête sur `pg_depend` / `pg_rewrite`) |
| `droits` | le compte application (`<base>_app`) ne lit pas une `_new`. Rôle absent : `inconclusive`. Son accès à la source est consigné : l'application ne la lit plus (story `-5b`), mais sa connexion sur le compte application se fait instance par instance (changement de `DB_USER` et `DB_PASSWORD`, puis redémarrage) |
| `structure_zonales` | doublon de (zone, an, mois, `cd_ref`) dans une VM zonale (par type pour `observatoire_protection` et la VM générique `observatoire_zonage`), ou `nb_obs_diluees` > `nb_obs` |
| `reconciliation_par_type` | par type de zone : couples (observation, zone) en double dans la couche. `SUM(nb_obs)` de la VM ≠ nombre de couples aux mêmes filtres, hors grain `departement`. Observations distinctes ≠ `total_obs_distinct` de l'accueil. Les types construits par la VM générique s'y ajoutent, lus dans le zonage publié (clé = code source). Une ligne de la VM générique hors de ces types échoue |
| `zonage_generation` | le zonage publié (`diffusion.zonage_type`, `zonage_zone`, `zonage_couverture`) n'est pas de la génération de la couche lue au début du passage (story `backlog-territoires-4`, D4-3) |
| `observations` | diffusées + non diffusées ≠ observations calculées |
| `sentinelles` | pour chaque grain présent en source, sa plus petite observation : absente de la couche, zones publiques différentes de ses liens exacts (`precis`) ou des zones de son unité (les autres grains), mauvaise appartenance, ou commune absente de `observatoire_commune`. Grain absent de la source : `inconclusive` |
| `premiere_bascule` | (tant que les VMs servies ont été construites depuis la source, sans `nb_obs_diluees`) une zone dont les lignes changent n'est touchée par aucune observation non servie au précis : ni ses zones d'origine (`cor_area_synthese`), ni ses zones de dilution. ⚠️ Les VMs servies doivent être fraîches |

`/api/health` affiche la dernière ligne du journal (`bascule_vms` : état, génération, dates,
contrôles non verts), jamais dans son score (INV-005). Après une bascule, `npx tsx
scripts/sonde_privileges.ts` (pas avant : elle échoue tant que des `_new` existent) et
`npm run concordance:conservation`, qui vérifie que la couche conserve la source (diffusées =
source − non diffusées, une fois chacune, mêmes grains que le calcul, liens exacts égaux au calcul
et présents en source).

## Ce que la couche ne fait pas encore

Bilan de la série `backlog-sensibilite` (story 9, 2026-10-11) : une ligne par manque connu du
produit, avec la condition qui le rouvre. Les décisions qui attendent un tiers (licence du moteur,
avis du producteur, courriels) et les gestes restants des stories ne sont pas des manques du
produit : ils vivent dans la story 9. La table de [couverture des critères
négatifs](../invariants/couverture-criteres-diffusion.md) renvoie ici par numéro. Les conditions
rédigées par la story 9 ont été validées en bloc le 2026-10-11.

| # | Ce qui manque | Condition de réouverture | Origine | Porté par |
|---|---|---|---|---|
| 1 | Adaptateur `mdv` complet : calcul du niveau, conformance par sha256, `dataGeneralizations` | un premier gestionnaire `mdv` réel | story 8, D-R23 | `backlog-mdv-pipeline-couche-diffusion` |
| 2 | Unités de diffusion dessinées en polygones sur les cartes de points | un retour de gestionnaire ou de visiteur sur une carte de points vide là où la liste compte des observations | stories 5a et 7 | aucun |
| 3 | Jeton d'embed signé, pour qu'un site tiers intègre un graphique d'une instance à barrière activée | le premier site tiers qui intègre un graphique d'une instance privée | barrière d'accès | aucun (`backlog-embed-sites-autorises` ne le porte pas) |
| 4 | Service PostGIS en CI : le harnais `npm run test:diffusion` ne tourne qu'en local | la suite E2E de CI redevenue verte, puis un service PostgreSQL et PostGIS ajouté au job | story 2, cadrage §15.10 | aucun (`backlog-ci-e2e-suite-verte` ne le porte pas) |
| 5 | Bloc séparé pour les observations diluées dans la liste des espèces | un gestionnaire demande à distinguer les présences diluées de la liste principale | story 7, D-R21 | aucun |
| 6 | Mention « N taxons à l'échelle du département » | un taxon de plus visible au seul département, ou un gestionnaire qui le demande. Mesure de la démo (story 9, 2026-10-12) : **1 taxon** visible au seul département (*Limenitis populi*, 66 observations), 64 taxons avec au moins une observation à ce grain | story 7, D-R21 | aucun |
| 7 | Grain effectif (D-R22) : traiter comme sensibles les grandes géométries libres, pour que l'étiquette « à la maille » ne désigne pas les espèces sensibles. Mesure M8 : 1 423 taxons jamais sensibles portent une grande géométrie, 106 569 observations dont la présence exacte changerait | un producteur demande que les espèces sensibles ne soient plus reconnaissables à leur étiquette, ou la liste des taxons sensibles cesse d'être publique | stories 3, 4, 7 | aucun |
| 8 | Image de partage neutre : aucune image générique du produit et aucune image du tout quand la barrière est activée | une instance à barrière activée dont un lien est partagé sur un réseau social ou une messagerie | barrière d'accès | aucun |
| 9 | Barrière de la source sur `mdv` : la sonde rend `sans_objet`, `mdv.observation` reste lisible par le compte de l'application | avec le n° 1 | story 8 | `backlog-mdv-pipeline-couche-diffusion` |
| 10 | Adaptateur `mdv` en 4326 natif : le cœur ne suppose plus le Lambert 93 depuis la story `backlog-territoires-9`, l'adaptateur garde son 2154 (D9-5) | une base `mdv` hors de la métropole | story 8, D9-5 | `backlog-territoires-10-pays-et-territoires` |
| 11 | Déclaration `mdv` par jeu de données (`dataset_key`) plutôt que par source | avec le n° 1 | story 8 | `backlog-mdv-pipeline-couche-diffusion` |
| 12 | Entrées `mdv.observation` de la matrice des privilèges | avec le n° 1 | story 8 | `backlog-mdv-pipeline-couche-diffusion` |
| 13 | Libellés des sources dans l'écran Sécurité de l'admin (identifiant seul) | un gestionnaire qui déclare plus de cinq sources depuis l'admin | story 8 | aucun |
| 14 | Carte à grille choisie : `geom_simplified` ne porte pas les grilles M1 à M50 | une instance qui charge les grilles M1 à M50 et veut les servir en carte | story 5b | aucun |
| 15 | Sommes multi-zones classées C7 (Q3, repli 42P01, saisonnalité par groupe), que la dilution gonfle davantage. Mesure de la démo (story 5b, 2026-10-12, reprise par la story 9) : repli `42P01` de +17,7 % (Merle noir) à ×20,7 (Grand rhinolophe, 64 667 contre 3 117). Plusieurs lieux +57 %. Saisonnalité par groupe des mammifères de +95 % à +992 %, ×11 en janvier et février (chauves-souris diluées à la maille) | une décision de produit sur ces chiffres. Le repli `42P01` ne se déclenche que sans VM temporelle (aucune ne manque sur la démo) | story 5b, INV-013 | aucun |
| 16 | Le KPI espèces compte des espèces, la liste une ligne par taxon (genres et familles compris) : critère négatif 4 en écart | Q2 à trancher : aligner la liste sur les espèces comptables, ou renommer son en-tête « taxons » | story 7 (Q2) | reporté |
| 17 | Export « répartition par territoire » des fiches sans colonne `grain_diffusion` | pas d'élargissement de la requête cross-VM des fiches sans mesure de son coût | story 7 | reporté |
| 18 | Jour du calendrier non hachuré quand toutes ses observations sont non localisées (dette acceptée) | Nivo ouvre une couche personnalisée au calendrier, ou le calendrier change de moteur | story 7 | reporté |
| 19 | Carte de mailles des fiches sans compteur ni mention (vue par défaut d'une fiche) | la route de mailles des fiches sert `nb_non_representees`. Avant la sortie | story 7 | reporté |
| 20 | Dette de forme des textes de diffusion (textes écrits deux fois, une fonction sans appelant, règle des mois tramés recodée) | la prochaine story qui touche `textesDiffusion.ts` ou `dilution.ts` | story 7 | reporté |
| 21 | SQL des routes `synthese`, `pheno` et `territoires/calendar` sans preuve au harnais de la fixture. Joué sur la démo le 2026-10-12 sous le compte application (story 9, AC2) : 6 réponses 200 non vides. `calendar` concordant avec sa VM (paire D3), `synthese` des EPCI concordante avec la couche (D2 jouée à la main). `pheno` sans comparaison | la prochaine story qui touche l'une des trois routes, ou la fixture (`attendus-routes.json`) | story 7 | reporté |
| 22 | Attribution « producteur » écrite en dur dans la page des mentions légales, pour toutes les instances | la première instance sans producteur tiers, dont la base appartient au gestionnaire | story 7 | reporté |
| 23 | `id_synthese` servi par les routes de points, pour les seules observations précises. La liste « données limitées » le servait pour tous les grains. Elle rend un rang depuis l'audit de sécurité (deuxième passage) : avec le point précis voisin, l'identifiant d'une observation diluée en donnait le lieu | `id_synthese` jugé relié à la source (API synthèse GeoNature authentifiée) | story 5a (B6), audit de sécurité | aucun |
| 24 | Écartés d'office par le cadrage (§14) : mailles hexagonales ou belges, accès authentifié aux données précises, export par niveau, carte de la sensibilité, toute clé de réglage sur la règle, `diffusion_level`, PDF déjà téléchargés (irrécupérables) | décision de produit, aucune condition technique | cadrage §14 | aucun |
| 25 | Barrière d'accès, hors série : CSV de `public/assets/data/` servis hors barrière (clos depuis : retirés de `public/` le 2026-10-20, puis du dépôt). Administrateur sans cookie de site. Outils de diagnostic à l'ancien cookie. Libellé « pages seules » de l'écran Sécurité | une décision de produit sur les deux premiers. Les deux derniers sont des stories ouvertes (verdicts du 2026-10-06) | barrière d'accès | reporté |
| 26 | Aucun test de non-fuite propre aux rendus client (PNG, PDF, embed, partage) : ils lisent les routes prouvées sur la fixture. La paire D1 ne couvre que la fiche espèce | une surface qui lit autre chose que les routes prouvées (nouvelle route, export rendu côté serveur) | story 9, critère négatif 1 | reporté |
| 27 | Critère négatif 6 : aucune observation de niveau 3 n'est posée dans l'ENS jouet, zone témoin du refus de première bascule de `harnais_vms.ts` | `harnais_vms.ts` reçoit une seconde zone témoin, ce qui libère l'ENS pour un cas de niveau 3 | story 9, CAS-34 | reporté |
| 28 | Construction de la couche lente sur un `ref_geo` national **quand beaucoup d'observations sont diluées**. Story `backlog-sensibilite-10` (2026-10-11) : `unite_zone` ne croise plus que les unités utilisées. Sur la copie d'une instance en service (référentiel national, 1,6 million d'observations) sans niveau, la construction complète passe de plus de 2 h 12 à **1 min 26 s**. Pire cas mesuré (niveaux forcés à parts égales, 1,3 million d'observations diluées) : seuils manqués. L'étape 1 (recherche de l'unité de chaque observation) dépasse **1 h 37** et n'a pas fini. `unite_zone` seule s'extrapole à environ 46 min (31 473 unités), environ 21 min avec deux remèdes mesurés équivalents et non appliqués (sans `NOT ST_Touches`, `paires` calculée une fois). Le reste est `ST_Covers` et `ST_Intersection` contre des régions et départements très détaillés | avant de construire la couche d'une instance au référentiel national dont une part importante des observations porte un niveau dilué (aujourd'hui aucune : les instances en service au référentiel national sont toutes sans niveau, D-R30). Story close sur le cas tel quel, pire cas laissé ici (décision du 2026-10-11) | story 9, essai à blanc (AC6). Story 10, mesure du 2026-10-11 | `backlog-sensibilite-10`. Reporté |
| 29 | Les quatre relations que le kit d'import GBIF pose dans le schéma applicatif sont absentes de la matrice des privilèges : la sonde ne peut pas être verte sur une instance GBIF | la première instance GBIF qui bascule sur son compte application. La matrice les nomme sans droit, ou le kit les sort du schéma applicatif | story 9, essai à blanc (AC6) | reporté |
| 30 | Des observations sensibles qu'aucun référentiel de sensibilité ne couvre (hors de France, par exemple en Wallonie) n'ont pas de niveau calculable : une installation qui les porte ne peut pas construire sa couche tant que ce référentiel manque | un référentiel de sensibilité pour ces territoires | décision du 2026-10-11 | aucun |
| 31 | La dilution porte sur le lieu, pas sur la date : une observation diluée garde son jour exact (liste « données limitées », calendriers). Ce que le gestionnaire en retient : pour une espèce dont la date seule est sensible, seul un niveau qui donne `non_diffuse` la retire | une règle de dilution temporelle décidée pour la couche entière : changer la liste seule n'aurait pas de cohérence avec le calendrier, qui compte par jour (décision du 2026-12-08) | audit de sécurité, deuxième passage | reporté |
| 32 | Les zones où apparaît une observation diluée se calculent à partir de sa géométrie précise : dans certains cas, elles en disent un peu plus que le grain annoncé. Ce que le gestionnaire en retient : pour une espèce dont la localisation est critique à ce grain, choisir le grain supérieur | la prochaine story qui touche `unite_zone` | audit de sécurité, deuxième passage | reporté |
| 33 | Le grain servi peut être plus grossier que celui du niveau (escalade) et cette escalade dépend de la position du point : elle en dit un peu sur lui. Même conduite que le n° 32 | avec le n° 32 | audit de sécurité, deuxième passage | reporté |
| 34 | Niveau calculé réappliqué par identifiant à une observation dont le taxon, la date ou la géométrie ont changé depuis le calcul | un changement du schéma `sensi` (empreinte des données dont le niveau est tiré) | audit de sécurité, deuxième passage | reporté |

Le grain effectif (n° 7) est la ligne qui portait seule cette section avant la story 9.
