# Le contrat « zonage »

Stories : `backlog-territoires-1-contrat-zonage`,
`backlog-territoires-2-rattachement-fabrication` (§ [Rattachement](#rattachement)),
`backlog-territoires-3-emprise-instance` (§ [L'emprise de l'instance](#lemprise-de-linstance)),
`backlog-territoires-4-vm-generique` (§ [Premier lecteur : la VM générique](#premier-lecteur--la-vm-générique)).
Cadrage : `backlog-territoires-cadrage` (D-T1, D-T4, D-T5, D-T7, D-T14).

- SQL : [`scripts/zonage/zonage.sql`](../../scripts/zonage/zonage.sql), le cœur du zonage ;
  [`scripts/zonage/calculer_liens.sql`](../../scripts/zonage/calculer_liens.sql), le rattachement
  par la fabrication ; [`scripts/zonage/declarer_emprise.sql`](../../scripts/zonage/declarer_emprise.sql),
  l'emprise de l'instance ; les trois vues de source et la table des zones déclarées dans chaque
  adaptateur de la couche
  ([`adaptateur_web.sql`](../../scripts/sensibilite/adaptateur_web.sql),
  [`adaptateur_mdv.sql`](../../scripts/sensibilite/adaptateur_mdv.sql)).
- Constantes : [`src/lib/zonage/contratZonage.ts`](../../src/lib/zonage/contratZonage.ts).
- Preuves : harnais F-diff (`npm run test:diffusion`, étapes de
  [`scripts/zonage/verificationsZonage.ts`](../../scripts/zonage/verificationsZonage.ts) et de
  [`scripts/zonage/verificationsRattachement.ts`](../../scripts/zonage/verificationsRattachement.ts)) et
  gardes vitest [`contratZonage.test.ts`](../../src/lib/zonage/__tests__/contratZonage.test.ts),
  [`calculerLiens.test.ts`](../../src/lib/zonage/__tests__/calculerLiens.test.ts).

## Ce que c'est

Un type de territoire (communes, ZNIEFF, mailles…), ses zones et les liens observation × zone,
décrits sans nommer de source. GeoNature (`ref_geo`, `cor_area_synthese`) et une base `mdv`
(`mdv.ref_geo`, `mdv.cor_obs_areas`) le remplissent comme deux **adaptateurs**. Le cœur du
zonage et, plus tard, le produit ne nomment ni `ref_geo`, ni `id_area`, ni `cor_area_synthese`.

Le contrat est promu depuis la couche de diffusion, pas écrit à côté : la couche lisait déjà ses
liens par une vue de contrat (`sensi.source_obs_zone`). Elle les lit désormais à travers
`zonage.lien`. Rien de ce que montrent les 7 types d'aujourd'hui ne change (D-T7) : seule la
boîte de cadrage de l'emprise lit le zonage publié (story 3). Les 7 types restent servis par leurs
VMs historiques (D-T7), les types nouveaux par la VM générique (story 4).

**`enable` de GeoNature est ignoré et n'est pas affiché** (D-T4) : aucune colonne `enable` dans le
contrat. L'adaptateur `web` le rend encore à la seule vue `sensi.source_unites`, dont le contrat de
couche est inchangé. Le cœur de la couche ne le lit pas.

## Les objets

**Fabrication**, schéma `zonage`, lu par le seul compte de fabrication (comme `sensi`) :

| Objet | Nature | Posé par | Colonnes (`udt_name`), dans l'ordre |
|---|---|---|---|
| `zonage.source_zone` | vue | l'adaptateur | `id_zone` int4, `code_source` text, `code` text, `libelle` text, `geom` geometry (SRID de la source, unique par base. 2154 en `mdv`, D8-5), `provenance` text (`geonature` ou `mdv` ; `declaree` pour les zones de `zonage.zone_declaree`, réunies par `UNION ALL`, story 3) |
| `zonage.zone_declaree` | table | l'adaptateur (bloc identique dans les deux) | `id_zone` int4 **négatif**, `code_source`, `code`, `libelle`, `geom` geometry(MultiPolygon, SRID de la source, que rend `zonage.srid_source()`, posée par chaque adaptateur avant le bloc. Story 9), `declaree_depuis`, `declaree_le`, `declaree_par` (`COLONNES_ZONE_DECLAREE`). Clé étrangère vers `zonage.type` posée par `zonage.sql` (story 3). Une table déjà créée dans un autre SRID lève au passage de l'adaptateur |
| `zonage.source_lien` | vue | l'adaptateur | `id_synthese` int4, `id_zone` int4, `code_source` text, `code` text |
| `zonage.source_obs_geom` | vue | l'adaptateur | `id_synthese` int4, `geom` geometry (SRID de la source). `web` : `synthese.the_geom_local` ; `mdv` : `ST_Transform(geom, 2154)`, index d'expression `observation_geom_2154_idx` (story 2) |
| `zonage.type` | table | `zonage.sql` | `id_type` text PK (`^[a-z][a-z0-9_]*$`), `code_source` text unique, `libelle`, `libelle_singulier`, `famille` (`administratif`, `espaces_naturels`, `grille`, `instance`), `provenance` (`source`, `declaree`) |
| `zonage.profil_rattachement` | table, entrée | l'opérateur | `code_source` PK (FK `zonage.type`), `ajoute_le`, `ajoute_par` (story 2) |
| `zonage.lien_calcule` | table partitionnée (`LIST (code_source)`) | `calculer_liens.sql` | `id_synthese`, `id_zone`, `code_source`, `code`. Une partition `lien_calcule_<type>` par type calculé, clé primaire `(id_synthese, id_zone)` (story 2) |
| `zonage.rattachement` | table | `calculer_liens.sql` | une ligne par type du profil : `code_source`, `provenance` (`source`, `fabrication`), `nb_obs`, `nb_obs_liees`, `nb_obs_sans_lien`, `nb_obs_manquantes`, `nb_liens`, `nb_zones`, `empreinte_obs`, `empreinte_zones`, `duree_s`, `calcule_le` (story 2) |
| `zonage.lien` | vue | `zonage.sql` | `id_synthese`, `id_zone`, `code_source`, `code`, `provenance` : les liens de la source des types non calculés, plus `zonage.lien_calcule` des types en provenance `fabrication` |
| `zonage.empreinte_obs()`, `zonage.empreinte_zones(type)`, `zonage.verifier_rattachement()` | fonctions | `zonage.sql` | la garde du rattachement, appelée en tête de `construire_couche.sql` et rejouée par `zonage.publier()` (story 2) |
| `zonage.designation_emprise(zones)`, `zonage.union_emprise(zones)`, `zonage.declarer_emprise(…)`, `zonage.retirer_emprise()` | fonctions | `zonage.sql` | l'emprise de l'instance, appelées par `declarer_emprise.sql` (story 3) |
| `zonage.publier()` | fonction | `zonage.sql` | publie les trois objets ci-dessous : tables `zonage.publie_*` en `_new`, assertions, bascule, vues redéfinies au même OID |
| `zonage.publie_type`, `zonage.publie_zone`, `zonage.publie_couverture` | tables | `zonage.publier()` | les données publiées, sous les trois vues de `diffusion` (story 4, D4-12). Mêmes colonnes |

**Publié**, schéma `diffusion`, lu par l'application (`OBJETS_DIFFUSION`) :

| Objet | Nature | Colonnes, dans l'ordre |
|---|---|---|
| `diffusion.zonage_type` | vue (story 4) | `id_type`, `code_source`, `libelle`, `libelle_singulier`, `famille`, `provenance`, `nb_zones` (zones publiées), `generation` |
| `diffusion.zonage_zone` | vue (story 4) | `id_zone`, `code_source`, `code`, `libelle`, `geom`, `geom_cadrage`, `provenance`, `generation`, `part_emprise` (story 6 : part de la surface dans l'emprise publiée, de 0 à 1, NULL sans emprise). `surface_m2` reste un nom réservé, sans colonne (D9-6). Lue par la page d'accueil pour la boîte de cadrage de l'emprise (story 3) et par le filtre des zones de l'accueil (story 6) |
| `diffusion.zonage_couverture` | vue (story 4) | `zonage.rattachement` sans ses empreintes, plus `generation` et `a_jour` (`COLONNES_ZONAGE_COUVERTURE`). Vide quand le profil l'est (story 2) |
| `diffusion.zonage_part_hors_liens` | vue (story `backlog-zones-vides-2-communes`, DZV-1) | `code_source`, `code`, `part_emprise` (`COLONNES_ZONAGE_PART_HORS_LIENS`) : la part dans l'emprise des zones de la source **sans lien public**, que l'accueil montre « 0 obs. » en `zones_affichees = referentiel`. Seules les zones dont la boîte rencontre celle de l'emprise ont une ligne (une zone sans ligne est hors de l'emprise). Vide sans emprise publiée. Lue par le filtre des zones vides (`sqlFiltreEmpriseAvecVides`) |
| `diffusion.obs_zone_publique` | vue de la couche, inchangée | le lien publié, `appartenance` = `exacte` ou `diluee` |

**Vues de la couche** : `sensi.source_obs` (adaptateur, inchangée). `sensi.source_obs_zone`, posée
par `zonage.sql`, est `zonage.lien` aux noms de la couche (`id_zone AS id_area`,
`code_source AS type_code`, `code AS area_code`). `sensi.source_unites` est `zonage.source_zone`
plus `enable`. `CONTRAT_ADAPTATEUR` ne change pas.

Colonnes, types et ordre sont figés par `CONTRAT_ZONAGE_SOURCE`, `COLONNES_ZONAGE_TYPE`,
`COLONNES_ZONAGE_ZONE` et `COLONNES_ZONAGE_COUVERTURE`. Le harnais vérifie que chaque adaptateur et la publication les rendent
exactement. `CREATE OR REPLACE VIEW` refuse un changement de type ou d'ordre : un contrat ne
s'étend qu'en fin de vue.

## Les 7 types historiques

Posés par `zonage.sql` (`ON CONFLICT DO NOTHING`), dans le bloc borné `-- types-historiques:debut`
/ `-- types-historiques:fin`, égal tuple pour tuple à `src/lib/territoireConfig.ts` (garde vitest).
Le TS reste la source des libellés des 7 historiques. Un type de la base prend ceux du registre
publié, lus par `getTypesTerritoire` (story `backlog-territoires-5`).

| `id_type` | `code_source` | `libelle` | `libelle_singulier` | `famille` |
|---|---|---|---|---|
| `com` | `COM` | Communes | Commune | `administratif` |
| `znieff` | `ZNIEFF1` | ZNIEFF Type I | ZNIEFF Type I | `espaces_naturels` |
| `ens` | `ENS` | Espaces naturels sensibles | Espace naturel sensible | `espaces_naturels` |
| `pnr` | `PNR` | Parcs naturels régionaux | Parc naturel régional | `espaces_naturels` |
| `rnn` | `RNN` | Réserves naturelles nationales | Réserve naturelle nationale | `espaces_naturels` |
| `epci` | `EPCI` | Intercommunalités | Intercommunalité | `administratif` |
| `mailles` | `M10` (`GRILLE_MAILLE_SERVIE`) | Mailles 10×10 km | Maille 10×10 km | `grille` |

Les familles sont une proposition, ouverte (question 1 de la story).

**Les grilles** (story `backlog-territoires-7-grilles`) : un second bloc borné,
`-- types-grilles:debut` / `-- types-grilles:fin`, juste après, inscrit les cinq autres tailles de
maille quand la source porte au moins deux zones du code (lu par `zonage.source_zone`). Égal tuple
pour tuple à `TYPES_GRILLES` (`src/lib/zonage/contratZonage.ts`), dérivé de `src/lib/grilleMailles.ts` :
identifiant = code en minuscules, libellés tirés du côté, famille `grille`. Inscrite, une grille est
« à construire ». Seul l'opérateur la construit en la mettant au profil.

| `id_type` | `code_source` | `libelle` | `libelle_singulier` |
|---|---|---|---|
| `m1` | `M1` | Mailles 1×1 km | Maille 1×1 km |
| `m2` | `M2` | Mailles 2×2 km | Maille 2×2 km |
| `m5` | `M5` | Mailles 5×5 km | Maille 5×5 km |
| `m20` | `M20` | Mailles 20×20 km | Maille 20×20 km |
| `m50` | `M50` | Mailles 50×50 km | Maille 50×50 km |

**Le catalogue** (story `backlog-territoires-8-types-administratifs`, D8-1) : un troisième bloc borné,
`-- types-catalogue:debut` / `-- types-catalogue:fin`, juste après les grilles, inscrit quatre types
administratifs et de conservation sous la même condition (au moins deux zones du code dans
`zonage.source_zone`, `ON CONFLICT DO NOTHING` sans cible : un type déjà inscrit, même sous un autre
identifiant, garde sa ligne). Égal tuple pour tuple à `TYPES_CATALOGUE` (`contratZonage.ts`). Les quatre
codes sont publiés par la couche (`sensi.type_zone_publie`) : sans cela, `publier()` refuserait toute
construction d'une instance dont la source les porte. Aucun type propre à un tenant (D-T17).

| `id_type` | `code_source` | `libelle` | `libelle_singulier` | `famille` |
|---|---|---|---|---|
| `dep` | `DEP` | Départements | Département | `administratif` |
| `reg` | `REG` | Régions | Région | `administratif` |
| `scot` | `SCOT` | Schémas de cohérence territoriale | Schéma de cohérence territoriale | `administratif` |
| `scen` | `SCEN` | Sites des Conservatoires d’espaces naturels | Site d’un Conservatoire d’espaces naturels | `espaces_naturels` |

**Tout autre type** s'inscrit à la main par l'opérateur ([guide d'installation, « Servir un type de zone
de plus »](../installation.md#servir-un-type-de-zone-de-plus)) et son code doit entrer
dans `sensi.type_zone_publie`. Les grains d'unité de dilution (`departement`) restent exclus des types
`dep` et `reg` comme des sept VMs zonales (D4-9, D8T-7).

## Les décisions

| | Décision |
|---|---|
| D1-1 | **Deux schémas à noms fixes** : `zonage` (fabrication seule) et, pour ce que l'application lira, `diffusion`, à côté du lien publié. Pas de `${DB_SCHEMA}` : un contrat source-neutre y serait écrit deux fois (`web` et `mdv-pipeline`). |
| D1-2 | **Ordre de jeu : cœur de la couche, adaptateur, `zonage.sql`.** L'adaptateur crée le schéma `zonage` et ses deux vues de source. `zonage.sql` pose le registre, `zonage.lien` et `sensi.source_obs_zone`. Une vue ne se crée pas sur une relation absente. |
| D1-3 | **L'identité d'une zone est (code source du type, code).** `id_zone` n'est qu'une clé de jointure, valable dans une génération. Elle vaut `id_area` sur les deux adaptateurs. La colonne `zone_id_area` de la couche n'est pas renommée. |
| D1-4 | **`enable` hors du contrat** (D-T4). L'adaptateur `web` ne le rend qu'à `sensi.source_unites` ; `mdv` rend `true`. |
| D1-5 | **Les zones publiées d'un type sont celles qui portent au moins un lien public** (`exacte` ou `diluee`). Jamais celles des liens de la source : une zone qui ne porte que des observations non diffusées serait publiée « avec des données ». |
| D1-6 | **Registre : les 7 types historiques**, bloc borné comparé à `territoireConfig.ts`. `code_source` est unique. |
| D1-7 | **Publication dans la transaction de la construction de la couche** : `_new`, assertions, `RENAME`. Un échec laisse la couche et le zonage précédents servis. |
| D1-8 | **`surface_m2` et `part_emprise` : noms réservés en fin de `diffusion.zonage_zone`** (réattribués par la story 3, D3-8). La story 6 pose `part_emprise`, calculée par `zonage.publier()` à chaque construction (D6-8, D6-9, [`seuil-emprise.md`](../admin-config/seuil-emprise.md)). `surface_m2`, sans lecteur, reste réservée : la story 9 a passé les surfaces en `geography` sans la poser (D9-6), la story 10 appelle `sensi.aire_m2` sur les parties d'une zone. |
| D1-9 | **`geom_cadrage` égale `geom`**, ce que la route `bbox` calcule aujourd'hui (`ST_Extent` de la géométrie entière). La story 10 la change pour les pays. |

## Jouer et publier

Par le **compte de fabrication** ([guide d'installation, étape 12](../installation.md#12-créer-le-compte-de-lapplication)),
après la couche et son adaptateur, jamais avant :

```bash
psql -v ON_ERROR_STOP=1 -X -f scripts/sensibilite/couche_diffusion.sql \
     -f scripts/sensibilite/adaptateur_web.sql -f scripts/zonage/zonage.sql     # base GeoNature
psql -v ON_ERROR_STOP=1 -X -f scripts/sensibilite/couche_diffusion.sql \
     -f scripts/sensibilite/adaptateur_mdv.sql -f scripts/zonage/zonage.sql     # base mdv-pipeline
```

Idempotent : rejouer les trois fichiers ne touche ni au registre (un type déjà inscrit n'est pas
réécrit) ni à ce qui est publié. La publication se lance avec la couche, par
`scripts/sensibilite/construire_couche.sql`, qui joue dans une seule transaction
`sensi.construire_couche(date)` puis `zonage.publier()` ([guide d'installation, étape 14](../installation.md#14-fabriquer-la-couche-de-diffusion)).

`zonage.publier()` prend le verrou consultatif des données (`CLE_VERROU_DONNEES`),
rejoue la garde du rattachement (`zonage.verifier_rattachement()`, story 2 : un appel direct de
`sensi.construire_couche` puis de `zonage.publier()` ne la contourne pas), lit la génération de
`diffusion.obs_diffusion` (exactement une), puis :

1. refuse si un type du registre n'est pas dans `sensi.type_zone_publie` : il n'aurait aucune zone,
   sans un mot. Le message nomme le type ;
2. relève les zones qui portent un lien public : un parcours lâche de l'index
   `obs_zone_exacte_zone_idx` (une descente par zone, pas un `DISTINCT` sur tous les liens exacts)
   et les zones de dilution de `diffusion.unite_zone` dont l'unité porte une observation publiée ;
3. refuse une zone publiée absente de `zonage.source_zone`, un doublon `(code_source, code)`, une
   zone sans code ou sans géométrie ;
4. bascule `zonage.publie_type`, `zonage.publie_zone` et `zonage.publie_couverture`, toutes trois
   à la génération de la couche et redéfinit sur elles, **au même OID**, les vues
   `diffusion.zonage_type`, `diffusion.zonage_zone` et `diffusion.zonage_couverture`
   (`security_barrier` et `security_invoker` à `false`, explicites). Story 4, D4-12 : la VM
   générique lit ces vues ; des tables renommées puis supprimées feraient échouer le `DROP` dès
   qu'une VM les lit et avec lui toute reconstruction de la couche (mesuré sur F-diff : « cannot
   drop desired object(s) because other objects depend on them »). Au premier passage, les tables
   `diffusion.zonage_*` de la story 1 sont supprimées sans `CASCADE`.

## Ce que le harnais prouve (F-diff, modes `web` et `mdv`)

- les colonnes du contrat et des tables publiées ; les trois fichiers rejoués rendent la même
  empreinte du zonage ;
- la couche ne bouge pas : l'empreinte AC1 de F-diff `web` est celle d'avant la story
  (`d83253ac59da`, relevée le 2026-10-14 au commit `21a0873c`) ; `sensi.source_obs_zone` et
  `sensi.source_unites` rendent ligne pour ligne leurs définitions d'avant ; la recherche d'unité
  garde son index spatial (`index_l_areas_geom` en `web`, `ref_geo_geom_2154_idx` en `mdv`) ;
- les zones publiées de chaque type sont exactement celles de `obs_zone_publique`, avec le code,
  le libellé et la géométrie de la source ;
- en négatif, une commune témoin qui ne porte qu'une observation non diffusée a un lien dans la
  source et n'est pas publiée ;
- aucune colonne `enable` dans le contrat ;
- `construire_couche.sql` joué par `psql` échoue en nommant un type du registre que la couche ne
  publie pas, sans rien changer de servi ; réparé, il publie couche et zonage sur une seule
  génération ;
- après la bascule des VMs, chaque `(code, nom)` des six VMs zonales est une zone publiée de son
  type et le nom est le libellé.

**Écart connu, compté et non corrigé** : la VM des mailles porte le code comme nom
(`scripts/create_web_mv_mailles.sql`), le contrat porte le nom de la source (`area_name`). Sur
F-diff, 8 mailles sur 8 diffèrent (`10kmL93E060N690` contre « Maille 10 km 60-690 »). **Question 3
close par la story 7 (D7-7)** : l'écart est gardé (les VMs historiques restent intactes, D-T7). Sur
une base INPN, le nom est une forme courte du code (une instance en service, 2026-10-15 : `E0095N6845` pour
`5kmL93E0095N6845`, aucune des 767 568 mailles des six grilles n'a un nom égal à son code). À
l'écran, toute grille, `mailles` comprise, se lit de la même façon : la page et son onglet portent
le code (la page d'une grille ne charge pas la liste des zones, D7-3), l'infobulle des contours le
nom de la source (`geom_simplified.area_name`).

## Premier lecteur : la VM générique

Story `backlog-territoires-4-vm-generique`,
cadrage D-T3, D-T5, D-T7. La VM `${DB_SCHEMA}.observatoire_zonage` (`scripts/create_web_mv_zonage.sql`)
lit le zonage publié :

- **les types construits** (D4-2) : `diffusion.zonage_couverture` (une ligne par type du profil)
  joint à `diffusion.zonage_type` sur `code_source`, moins les 7 historiques (bloc
  `zonage-historiques`, égal à `TERRITOIRE_ORDER`) et moins la famille `instance` (D3-1). Jamais
  `zonage.profil_rattachement` : une VM ne lit pas la fabrication ;
- **le libellé et le code de zone** (D4-4) : `diffusion.zonage_zone`, par sa clé `id_zone` (égale à
  `zone_id_area` dans une génération, D1-3). ⛔ Pas par `(code_source, code)` : le planificateur
  joint alors les zones par le seul code source et la bascule passe de 26 s à plus de 25 min sur
  les mailles 5 km d'une instance en service (mesure du 2026-10-15) ;
- **les liens** : `diffusion.obs_zone_publique`, par code source, comme les six zonales.

`type_zone` porte l'`id_type`. Un type du profil absent de `sensi.type_zone_publie` est refusé en
amont, par `zonage.publier()` (D4-3). La sonde de bascule vérifie que le zonage publié est de la
génération de la couche (`zonage_generation`). La même liste des types construits sert
`home_global_stats` (une ligne par type, `0` sans observation) et la sonde. `geom_simplified` et
`territoire_stats_summary` lisent la VM. Détail : [`docs/territoire-config.md`](../territoire-config.md#types-génériques--la-vm-observatoire_zonage).

## Droits

`zonage` n'a aucun droit pour le compte application (`scripts/roles/matrice_privileges.json`,
`"zonage": { "usage": false }`). La sonde vérifie qu'une lecture de chaque relation de `zonage`
est refusée (42501) et que `diffusion.zonage_type`, `diffusion.zonage_zone` et
`diffusion.zonage_couverture` se lisent. Depuis la story 4 ce sont des vues sans `security_invoker` :
le compte application les lit avec les droits de leur propriétaire, sans `USAGE` sur `zonage`.

## Rattachement

Story `backlog-territoires-2-rattachement-fabrication`,
cadrage D-T4, D-T5, D-T6. Procédure : [guide d'installation, « Servir un type de zone de plus »](../installation.md#servir-un-type-de-zone-de-plus).

Sur les bases de démo, seuls `COM` et `M10` (et `PNR` sur l'une d'elles) sont rattachés dans la source ;
`DEP`, `REG`, `M1`, `M2`, `M5`, `M20`, `M50`, `EPCI` y ont des zones et aucun lien. La fabrication
calcule elle-même le rattachement des types que l'instance sert, sans jamais écrire dans la source,
et mesure celui que la source fournit.

### Les décisions

| | Décision |
|---|---|
| D2-1 | **Les liens calculés vivent dans la fabrication** : `zonage.lien_calcule`, une partition par type. `cor_area_synthese` (ou `mdv.cor_obs_areas`) reste ce que la source en a fait. `zonage.lien` réunit les deux provenances. La couche les lit par `sensi.source_obs_zone`. |
| D2-2 | **La règle du déclencheur GeoNature** : intersection et une géométrie non ponctuelle qui ne fait que toucher la zone n'est pas rattachée (un point sur une frontière l'est aux deux zones). **Sans `enable`** (D-T4). **Sans la contenance** des observations floutées du kit GBIF (A4-10) : leurs liens exacts ne sont jamais publiés (`couche_diffusion.sql`, seul le grain `precis` publie ses liens exacts). Géométries au SRID de la source, celui du contrat, aucune reprojection à la volée côté `web`. |
| D2-3 | **Les types servis sont ceux du profil**, `zonage.profil_rattachement`, `COM` compris même quand les communes ne sont pas affichées (huit vues du monde espèce en dépendent). Rempli par l'opérateur. La story 5 y reliera le choix de l'admin. |
| D2-4 | **Une provenance par type, exclusive, fixée au premier passage** : si la source porte au moins un lien du type, `source` (mesurée, jamais complétée, D-T6). Sinon `fabrication` (calculée). Un changement ensuite (un type calculé qui reçoit des liens de source, un type de la source qui n'en porte plus aucun) refuse la passe et la construction de la couche, en nommant le type. |
| D2-5 | **La couverture se mesure pour chaque type du profil** et se publie telle quelle, sans seuil, dans `diffusion.zonage_couverture`. |
| D2-6 | **Une passe par type** (`calculer_liens.sql -v code_source=…`), `CREATE TABLE … AS` au niveau supérieur de psql (seul à obtenir un plan parallèle, jamais `INSERT … SELECT`), réglages de session (`jit = off`, `statement_timeout = 0`, `work_mem = 256MB`), verrou des données, lancée détachée sur le serveur. La partition neuve remplace l'ancienne par `DETACH` / `ATTACH` dans une transaction courte. Ajouter un type ne recalcule pas les autres. |
| D2-7 | **Garde de fraîcheur** : chaque passe relève l'empreinte des observations du contrat (compte, minimum, maximum, somme des identifiants) et, depuis la revue du 2026-10-14, celle des zones du type (identifiant, code, géométrie). La construction refuse un type du profil jamais rattaché et un type `fabrication` dont l'une des deux a changé ou dont les liens calculés ne sont plus là. Un type `source` n'est pas refusé : sa couverture publiée porte `a_jour = false`. **Limite** : une observation déplacée à identifiant constant (édition, validation) n'est pas vue. Relire toutes les géométries à chaque construction a été écarté (coût). Profil vide : la construction ne change pas. |
| D2-8 | **Le kit GBIF reste inchangé** : A4-10 continue d'écrire `cor_area_synthese` pour les types de `TYPES_ZONES`, que la fabrication traite donc en provenance `source` et mesure. Sur les bases du parc, sa règle égale D2-2 (mesure ci-dessous). |

### La couverture, et comment la lire

Une ligne par type du profil (`zonage.rattachement`, publiée dans `diffusion.zonage_couverture`) :

| Colonne | Ce qu'elle compte |
|---|---|
| `nb_obs` | les observations du contrat (`zonage.source_obs_geom`) |
| `nb_obs_liees` | celles qui ont au moins un lien du type |
| `nb_obs_sans_lien` | celles qui n'en ont aucun : hors territoire, ou défaut de la source |
| `nb_obs_manquantes` | parmi elles, celles dont la géométrie rencontre une zone du type selon D2-2 : la règle les rattacherait, la source ne les relie pas |
| `nb_liens`, `nb_zones` | les liens du type et les zones qu'ils touchent |
| `duree_s`, `calcule_le` | la dernière passe |
| `a_jour` | la dernière passe a vu les observations et les zones d'aujourd'hui (calculé à la publication). `false` sur un type `source` après un import tant que sa passe n'est pas rejouée |

Lecture : `nb_obs_sans_lien` seul confond le hors-territoire et le défaut. `nb_obs_manquantes`
les sépare. En provenance `fabrication`, les manquantes valent 0 par construction. En provenance
`source`, elles disent ce que la source ne rattache pas : une zone désactivée (le déclencheur natif
ne rattache pas une zone `enable = false`), une zone posée avant l'import (le déclencheur de
`l_areas` ne rattache que la synthèse présente), une purge volontaire. Aucun seuil : aucune base ne
dit quelle part est normale. Une observation floutée par son producteur se rattache à toutes les
petites zones qu'elle touche. Le résumé de la passe le chiffre (`obs_a_plus_de_25_zones`), sans
effet sur ce qui est servi.

### Les refus

| Où | Quand | Ce que dit le message |
|---|---|---|
| `calculer_liens.sql` | type hors profil, type sans zone dans `zonage.source_zone`, contrat sans observation, code qui ne donne pas un nom de partition sûr | nomme le type |
| `calculer_liens.sql` | la provenance observée diffère de celle du premier passage (D2-4) | nomme le type, dit comment le réinscrire |
| `construire_couche.sql` (`zonage.verifier_rattachement()`) | type du profil jamais rattaché | nomme le type, dit de jouer `calculer_liens.sql` |
| `construire_couche.sql` | type `fabrication` qui porte des liens de source | nomme le type et le nombre de liens. Dit que le réinscrire ferait perdre leurs liens calculés aux autres zones |
| `construire_couche.sql` | type `fabrication` dont les liens calculés ne sont plus là (partition détachée, supprimée) | nomme le type, compare les liens présents à ceux de la dernière passe |
| `construire_couche.sql` | type `source` qui n'a plus aucun lien dans la source | nomme le type |
| `construire_couche.sql` | observations ou zones changées depuis le calcul d'un type `fabrication` (D2-7) | nomme le type, dit de rejouer `calculer_liens.sql` |

Un refus à la construction annule la transaction : la couche et le zonage précédents restent
servis, leur génération inchangée.

### Ce que le harnais prouve (F-diff, modes `web` et `mdv`)

- liens de source `M10` et `EPCI` retirés, profil `COM, M10, EPCI`, une passe par type par `psql` :
  `COM` en `source`, `M10` et `EPCI` en `fabrication`, liens calculés égaux aux liens retirés,
  manquantes 0 ; la couche construite rend l'empreinte AC1 du passage de référence en `web`
  (`d83253ac59da`) et les attendus en `mdv` ; en `mdv`, la passe passe par `observation_geom_2154_idx` ;
- un lien de source `COM` retiré d'une observation ponctuelle intérieure à sa commune : 1 manquante,
  aucun lien ajouté ;
- une zone `M10` passée à `enable = false` (transaction annulée) : la passe rend les mêmes liens ;
- partitions pour `M10` et `EPCI` seulement ; passes refusées sur un type hors profil, sans zone, ou
  sur un contrat sans observation, sans rien toucher ;
- les refus de la construction, état servi intact : observation ajoutée, type jamais rattaché,
  lien de source sur un type calculé, zone `M10` déplacée d'un mètre, partition `EPCI` détachée,
  type `COM` vidé de ses liens de source ; une observation ajoutée puis `M10` et `EPCI` recalculés,
  la construction passe et `COM` porte `a_jour = false` ; profil vidé, liens remis : la
  construction redonne la couche de référence, couverture vide ;
- deux passes `M10` de suite : mêmes liens, une partition, même ligne de couverture.

Vérifié aussi le 2026-10-14 : avec la contrainte `CHECK` posée avant, `ATTACH PARTITION` ne relit
pas la table (`partition constraint for table … is implied by existing constraints`, niveau DEBUG1).

### Mesures sur le parc (2026-10-14, lecture seule)

Deux bases : A, une instance « GBIF » en service, au référentiel national. B, une base régionale
de 5,3 millions d'observations.

- **Base A, la règle D2-2 contre le kit GBIF** : `COM` 1 627 914 liens, `M10` 1 646 343, égaux à
  `cor_area_synthese` dans les deux sens (0 écart) ; calcul seul 25,3 s à froid pour `COM` et 1,9 s
  à cache chaud pour `M10`, à ne pas comparer terme à terme aux 67 s et 43 s du kit, qui écrit dans
  une table indexée. D2-8 tient sur cette base.
- **Base A, un type non rattaché (`M5`, 23 060 zones)** : `Gather`, `Nested Loop` sur les zones,
  `Index Scan` GiST sur la synthèse, sans reprojection ; 2,76 s, 1 644 129 liens, 1,000 lien par
  observation.
- **Base B, couverture des 7 types (tous `source`)** : `COM` 123 857 observations sans lien
  (2,34 %), dont 19 519 manquantes ; `EPCI` 63 300 manquantes, le plus fort écart, sans cause
  établie ; `ENS` 1 331, toutes dans des zones inactives ; `RNN` 0. Le contrôle des manquantes
  coûte 11 à 21 min pour les types qui couvrent peu le territoire (ZNIEFF1, ENS, PNR), mesuré sans
  index en lecture seule.
- **Base A, essai en écriture** :
  à profil vide, la couche construite par les scripts de la branche est identique à la couche
  servie (md5 de `obs_diffusion` et `obs_zone_publique`). Passes complètes, écriture et couverture
  comprises : `COM` 14 s, `M10` 6 s, `EPCI` 6 s (9 823 liens calculés), `M5` 9 s (1 644 129 liens,
  partition de 130 MB). Construction avec ces quatre types : 210 s contre 117 s, le surcoût étant
  les 1,65 million de liens exacts de plus. Retour à profil vide : couche de nouveau identique.
- **Non mesuré** : une passe en écriture au volume de la base B (5,3 millions d'observations),
  reportée après la démo.


## L'emprise de l'instance

Story `backlog-territoires-3`. Cadrage D-T11 (« l'emprise de l'instance est un zonage »). Le
contour du territoire que l'observatoire annonce : quand il est déclaré, l'accueil Territoires
compte les observations qui lui sont rattachées, **une fois chacune, un seul chiffre pour tous les
types** et la carte s'y cadre. Sans emprise, rien ne change, ni chiffre ni cadrage.

### Les décisions

| | Décision |
|---|---|
| D3-1 | L'emprise est l'unique zone (`INSTANCE`, `id_zone` -1) du type `emprise` / `EMPRISE`, famille `instance`, provenance `declaree`, libellé « Territoire de l'observatoire » (`TYPE_EMPRISE`, `ZONE_EMPRISE`). **Le type n'est inscrit que par la déclaration** : posé par le bloc `types-historiques`, il ferait refuser toute construction sur une instance sans emprise. **Un type de famille `instance` n'est jamais proposé** (chevron, admin des types) **ni construit par la VM générique** : règle pour les stories 4 et 5 (D-T10). |
| D3-2 | Les zones déclarées vivent dans `zonage.zone_declaree`, créée à l'identique par les deux adaptateurs et réunie par eux à `zonage.source_zone`. Calcul des liens, empreintes, publication et couche (`sensi.source_unites`, en jointure externe sur `l_areas` côté `web`) la voient sans changer une ligne. Identifiants négatifs : jamais un `id_area`. |
| D3-3 | La déclaration est un geste de fabrication, `declarer_emprise.sql`, depuis des zones de la source nommées par type et codes (`PNR:FR8000012`, `DEP:02,59,60,62,80`, `REG:32`, plusieurs types séparés par `;`). Un contour absent du référentiel doit d'abord y entrer (geste non décrit par le guide d'installation en 0.2.0). **Pas de bande marine** calculée (D-T11). Pas de fichier de géométrie déposé à la main. Le téléversement par l'admin est un epic séparé (D-T19). |
| D3-4 | La répétition à sec dit ce que l'emprise exclut (observations hors d'elle, la mer d'une emprise départementale) avant de la poser. Elle se joue en lecture seule. |
| D3-5 | Les compteurs : `COUNT(DISTINCT id_synthese)` et `COUNT(DISTINCT cd_ref_sp)` sur les liens publics `EMPRISE`, mêmes filtres que `obs_distinctes` de `home_global_stats`, dans la VM `home_emprise` (troisième VM de `create_web_mv_home_aggregates.sql`, une ligne ou aucune). Le périmètre de règnes ne s'y applique pas, comme à `home_global_stats`. |
| D3-6 | Fail-open = statu quo exact : `home_emprise` absente, vide ou nulle, `/api/data/global-stats` joue le chemin d'avant (même SQL, même réponse). `home_emprise` est une VM d'agrégat à repli gracieux (INV-005), jamais dans `HEALTH_EXPECTED_VMS`. |
| D3-7 | La boîte de cadrage est lue côté serveur par `src/app/territoires/page.tsx` (`lireCadrageEmprise`, `src/lib/zonage/cadrageEmprise.ts`) dans `diffusion.zonage_zone` (`geom_cadrage`) et remplace la boîte des zones du type actif au cadrage et aux retours à l'emprise globale, jamais au zoom sur une zone. Une VM ne pouvait pas lire `diffusion.zonage_zone` (sonde `dependances` de la bascule, ouverte nommément au zonage publié par la story 4) : la boîte n'est donc pas dans `home_emprise`. |
| D3-8 | `part_emprise` est posée par la story 6 (seuil), son premier lecteur. `surface_m2` reste réservée (D9-6). |

### Déclarer, rattacher, construire, retirer

Procédure : [guide d'installation, « Déclarer l'emprise de l'installation »](../installation.md#déclarer-lemprise-de-linstallation).
Dans l'ordre : `declarer_emprise.sql` (à sec, puis `-v appliquer=1`), `calculer_liens.sql -v
code_source=EMPRISE`, `construire_couche.sql`, refresh des VMs (`home_emprise`). Rejouée avec les
mêmes zones, la déclaration ne réécrit pas la géométrie (égalité spatiale) : rien à recalculer.
Avec d'autres zones, l'emprise est remplacée, jamais doublée et la construction refuse (« les
zones ont changé depuis le rattachement calculé de EMPRISE ») tant que la passe n'est pas rejouée.
Avant la première passe, elle refuse aussi (« jamais rattaché(s) : EMPRISE »). `-v retirer=1`
défait tout (profil, liens calculés, zone, publication, type). La construction suivante redonne la
couche d'avant.

### Ce que le harnais prouve (F-diff, modes `web` et `mdv`)

Étapes de [`scripts/zonage/verificationsEmprise.ts`](../../scripts/zonage/verificationsEmprise.ts) :
colonnes et contraintes de `zonage.zone_declaree`. Six refus bruyants sans écriture (zones
absentes, entrée mal formée, type inconnu, code introuvable, emprise par elle-même, `appliquer` et
`retirer` ensemble). Répétition à sec en session en lecture seule. Déclaration, rejeu
`inchangee`, refus de construction avant la passe. Liens publics `EMPRISE` égaux à l'attendu
calculé sans la couche (exacts et dilués, une observation liée une fois, unités à cheval sur le
bord comprises). Une emprise déclarée depuis une zone de la source a exactement ses liens publics
(EPCI dans les deux modes, PNR en `web`). Retrait et retour à l'empreinte de référence. La
jointure interne d'avant dans `sensi.source_unites` fait rougir l'égalité (12 liens dilués
manquants). `harnais_vms.ts` : `home_emprise` vide sans emprise, égale au comptage direct avec,
vide après retrait.

### Mesure sur une instance en service (2026-10-15, en écriture, D-T20)

Sur la base A des mesures du rattachement, une instance « GBIF » au référentiel national.
Couche identique à la référence avant la déclaration et après le retrait. Répétitions à sec
`DEP:02,59,60,62,80` (116 796 observations dans l'emprise) et `REG:32` (116 800) en 3 et 5 s ;
passe `EMPRISE` en 5,3 s. Construction 91 s contre 85 s. Liens publics de l'emprise égaux à
ceux de la région 32 (116 800, 0 écart). `home_emprise` 104 355 observations, 45 espèces. À
l'écran, un chiffre pour tous les types et la carte cadrée sur les Hauts-de-France. Non mesurés :
une emprise qui borde la mer, le volume de la base B, un parc naturel régional contre la règle
des 50 %.
