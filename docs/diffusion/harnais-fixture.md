# Le harnais de la fixture F-diff

La couche de diffusion (série `backlog-sensibilite`) se prouve sur une fixture écrite à la main,
jouée par un vrai PostGIS. Aucune CI ne monte PostGIS et le harnais ne suppose pas Docker sur le
poste : il tourne dans une base dédiée, `sensi_fixture`, sur un serveur PostgreSQL et PostGIS joint
par un tunnel SSH. Le harnais des VMs a besoin de `psql`
sur le poste (il joue la bascule comme sur une instance).

## Ce que contient la fixture

`scripts/sensibilite/fixture/` :

| Fichier | Rôle |
|---|---|
| `schema_min.sql` | le sous-ensemble des tables GeoNature que lisent la couche et les VMs d'avant la couche, mêmes noms et mêmes types que la base de démo (rangs de `taxref` compris), la fonction `get_id_nomenclature` et la vue `v_bdc_status`, vide. Plus un schéma `fixture` pour ce que GeoNature ne porte pas (déclarations par source, floutage déjà fait par la source, date de référence) |
| `donnees.sql` | un territoire jouet en Lambert 93 (communes, EPCI, ZNIEFF, ENS, PNR et RNN qui se recouvrent, mailles 5 et 10 km et depuis la story 5b quelques cellules M1, M2, M20 et M50 pour la règle de grille) et 38 observations, un en-tête `-- CAS-nn` par cas (35 cas). Coordonnées en mètres entiers, sauf l'exception nommée de CAS-35 (607 989,999 : la distance au bord doit tomber dans une fenêtre de 2,5 mm, story `backlog-territoires-9`) |
| `attendus.json` | pour chaque observation : grain, unité, zones publiques où elle apparaît, compte ou non. Et, entrée `vms`, les lignes de chaque VM (story 4). **Écrits à la main**, jamais générés en exécutant la couche ou les VMs |
| `catalogue-des-cas.md` | une ligne par cas : récit du producteur, ce que le public voit, ce qu'il ne doit jamais voir |
| `SHA256SUMS` | l'empreinte des quatre fichiers ci-dessus |

Changer un attendu est un geste délibéré : modifier le fichier, puis réécrire l'empreinte
(`npx tsx scripts/sensibilite/empreinteFixture.ts --ecrire`). Le test
`src/lib/sensibilite/__tests__/fixtureFdiff.test.ts` rougit sinon. Il vérifie aussi que les cas
du SQL, du catalogue et des attendus sont les mêmes.

## Jouer le harnais

Tunnel SSH ouvert (port local 15432), mot de passe dans `.env.sensi-harnais.local`
(`SENSI_HARNAIS_PASSWORD=…`, ignoré par git, **jamais dans `.env.local`**).

```
npx tsx scripts/sensibilite/harnais_fixture.ts --fixture-seule   # la fixture et ses relations géométriques
npx tsx scripts/sensibilite/harnais_fixture.ts                   # la couche contre les attendus
npx tsx scripts/sensibilite/harnais_fixture.ts --adaptateur mdv  # la même, sur une base mdv (story 8)
npx tsx scripts/sensibilite/harnais_vms.ts                     # les VMs et leur bascule (story 4)
npx tsx scripts/sensibilite/harnais_routes.ts                  # les routes de la couche (stories 5a et 5b)
npm run test:diffusion                                          # F-diff web et mdv, VMs, routes, rôles
```

Options : `--connexion postgresql://sensi_harnais@127.0.0.1:15432` (sans mot de passe),
`--base sensi_fixture`, `--env <fichier du mot de passe>`.

À chaque passage : `SET jit = off`, création des schémas GeoNature depuis les fichiers du dépôt
lus sur place, vérifications, suppression des schémas dans `finally`. Le harnais refuse une base
dont le nom n'est pas `sensi_fixture[_suffixe]` et refuse de supprimer des schémas qu'il n'a pas
posés (marqueur : `fixture.parametres`). Les restes d'un passage interrompu sont supprimés au
passage suivant.

## Le mode complet : la couche contre les attendus

Story `backlog-sensibilite-3`. Le harnais joue le cœur `couche_diffusion.sql` et
`adaptateur_web.sql` tels qu'écrits, lance le pré-vol des sources (story 8 : il doit voir la
source 15, non déclarée et rien d'autre), copie les
entrées de la fixture (déclarations, niveaux calculés, floutage fait par la source) dans `sensi`,
construit la couche à la date de référence de la fixture, puis vérifie : chaque observation contre
ses attendus (grain, unité, origine, escalade, diffusée ou non, zones publiques et appartenance),
l'empreinte de la correspondance, les colonnes publiées, l'absence de fuite, l'index spatial d'une
requête bbox, l'idempotence (fichier rejoué, couche reconstruite, même empreinte), le refus d'une
construction sans date (couche précédente intacte) et l'absence d'une observation arrivée après
la passe. Le comparateur est testé sans base (`comparaisonCouche.test.ts`). Les trois vues de
l'adaptateur doivent rendre exactement `CONTRAT_ADAPTATEUR`.

`diffusion.unite_zone` ne croise que les unités portées par une observation publiée (story
`backlog-sensibilite-10`). Deux contrôles, dans les deux modes : aucune ligne dont l'unité n'est
portée par une observation de `sensi.obs_publique` et deux unités sans observation diluée
(commune `J0003`, maille `10kmL93E061N691`) absentes de la vue, ce qui prouve que le contrôle n'est
pas vide. Puis un **oracle** : l'ancienne définition (croisement complet, recopiée dans le harnais
sous `UNITE_ZONE_REFERENCE` et jamais relue dans le fichier SQL), restreinte aux unités utilisées,
comparée ligne à ligne à la vue (unité, grain, type et code de zone, `couvre`, surface arrondie).

**Unités inactives** (mode `web`, 2026-10-11) : dans une transaction annulée, les six zones que
touche CAS-04 (son département, A, B, l'EPCI, la ZNIEFF, sa maille 10 km) passent à
`enable = false`, la couche est reconstruite et CAS-04 doit garder son grain `maille10`, son unité
et ses zones de dilution publiques. Puis la couche servie et `ref_geo` sont relus intacts.
`enable` borne l'emprise servie, jamais la diffusion ([la couche](couche.md)).
Retirer la restriction fait rougir les trois (vérifié le 2026-10-11 : 230 lignes au lieu de 92,
138 écarts). Un remède de performance qui change une ligne fait rougir l'oracle. L'empreinte
d'idempotence change de valeur avec la restriction, mais reste égale entre deux constructions.

**Surfaces et distances sur l'ellipsoïde** (story `backlog-territoires-9`,
`scripts/sensibilite/verificationsGrandeurs.ts`) : `sensi.aire_m2` sur deux carrés de 10 km, l'un à
La Réunion (2975), l'autre en Guyane (2972), contre l'aire géodésique de pyproj (GeographicLib,
arêtes découpées à 1 km comme `sensi.geographie`), écart relatif au plus 1e-6, avec à côté l'écart
qu'aurait laissé `ST_Area` dans le SRID UTM puis en Lambert 93. `sensi.a_moins_de_m` faux juste
en deçà et vrai juste au-delà d'une distance géodésique de pyproj. L'aire de `sensi.tampon_m` d'un
point contre le 32-gone de pyproj. Une géométrie sans SRID lève. Les références, calculées par
un script de contrôle pyproj gardé hors du dépôt, sont écrites dans `verificationsGrandeurs.ts`
(pyproj n'est pas une dépendance du produit). Puis le **plan** de la recherche de l'unité, dans les
deux modes : la table de passe et la recherche sont relues dans `couche_diffusion.sql` entre leurs
marqueurs (`table-de-passe`, `recherche-unite`) et `EXPLAIN` (sous `enable_seqscan = off`) doit
passer par `couche_unites_geom_idx` avec l'opérateur `~`. Le cas CAS-35 prouve, dans les attendus,
que la distance au bord se mesure en mètres réels : à 10,001 unités de Lambert 93 de B, soit
9,9985 m, le point de précision 10 m monte à la maille 5 km.

## Le mode `mdv` : la même couche, par l'adaptateur `mdv`

Story `backlog-sensibilite-8`. `--adaptateur mdv` joue F-diff, puis `fixture/mdv/schema_mdv.sql`
(le DDL de `mdv-pipeline`, recopié) et `fixture/mdv/depuis_fdiff.sql` (projection des zones et
des cas 08, 19 à 22, plus les cas propres à `mdv`), **supprime les schémas GeoNature**, puis joue
le cœur et `adaptateur_mdv.sql`, un import tardif (`fixture/mdv/import_tardif.sql`, cas MDV-01 :
source non inscrite), copie les déclarations par le registre `sensi.source_mdv` et construit. Il
vérifie : le contrat. Le pré-vol (source non déclarée, source non inscrite, `niveau_calcule` sans
identifiant SINP, deux floutages orphelins) et l'inventaire de la base. Chaque observation contre
les attendus F-diff des cas repris et `fixture/mdv/attendus_mdv.json` (MDV-01 à MDV-03, écrits à
la main). Le résumé (`sources_non_declarees` porte `non_inscrite`). L'absence de fuite. Un SRID
unique, celui de la source (2154 pour cet adaptateur, D8-5. La couche n'exige plus qu'il soit
métrique, story `backlog-territoires-9`). Le plan de la recherche de l'unité. Les contrôles de `unite_zone` (unités utilisées, oracle). L'index d'expression. Le registre rejoué sans renumérotation, couche servie
intacte. Les deux modes ne se jouent jamais sur la même base dans un même passage : un seul
adaptateur par base.

Verrou : les trois harnais (F-diff, rôles, F-calc) prennent le verrou consultatif
`CLE_VERROU_HARNAIS` à la connexion et attendent qu'il se libère : deux passages simultanés sur
`sensi_fixture` se détruiraient (chacun supprime les schémas de l'autre).

## Le harnais des VMs

```
npx tsx scripts/sensibilite/harnais_vms.ts
```

Story `backlog-sensibilite-4`. Même base, mêmes options, `psql` lancé avec le mot de passe en
variable d'environnement. Sur la fixture et sa couche, il prouve, contre les lignes de VM écrites à
la main (`attendus.json`, entrée `vms`, comparateur testé sans base : `comparaisonVms.test.ts`) :

1. **AC0, rouge d'abord** : les VMs d'avant la couche (scripts du commit `COMMIT_VMS_SOURCE`, lus
   par `git show`, construites depuis la source) diffèrent de l'oracle. Sinon F-diff ne porte aucun
   cas sensible et le harnais s'arrête ;
2. la bascule de `scripts/refresh_all_web_mv.sql`, jouée par `psql` : refusée sur les
   observations en `defaut` sans option, refusée quand une zone non touchée change à la première
   bascule (AC3), puis acceptée avec `-v accepter_defaut_sources=16` ; contrôles de la sonde,
   dépendances (AC1), VMs égales à l'oracle (AC4) ; la couche reconstruite sous les VMs (AC1b) ;
   refusée quand la génération change avant le renommage (A5), sur une VM qui compte le grain
   `departement`, sur un doublon de grain ; à chaque refus, les VMs servies intactes (empreinte) ;
   une ligne de journal par passage ;
3. la conservation de la couche (`npm run concordance:conservation`, même code), verte, puis rouge
   sur une couche abîmée ;
4. les scripts de création joués tels quels, le chemin de l'installation ([guide d'installation](../installation.md)), contre l'oracle.

Le rôle `sensi_fixture_app` n'existe pas pendant ce harnais : le contrôle des droits de la sonde
rend `inconclusive`. Le bloc des droits de fin de refresh est prouvé par le harnais des rôles.

## Le harnais des routes

```
npx tsx scripts/sensibilite/harnais_routes.ts
```

Story `backlog-sensibilite-5a`. Même base, mêmes options, même verrou. Il appelle les **vrais
handlers** des routes (`GET(new Request(url), { params })`) sur `sensi_fixture`, à travers
`src/lib/db.ts` (variables `DB_*` posées avant tout import), contre des attendus écrits à la main
(`fixture/attendus-routes.json`, tenus égaux à `attendus.json` par
`src/lib/sensibilite/__tests__/attendusRoutes.test.ts` et couverts par `SHA256SUMS`) :

1. **AC0, rouge d'abord** : les routes d'avant (fichiers du commit `COMMIT_ROUTES_SOURCE`, lus par
   `git show`, écrits le temps du passage dans `scripts/sensibilite/.routes-avant-*`, ignoré par
   git) lisent la source et DOIVENT différer des attendus. Le 2026-10-10 : 92 écarts (9000004
   dessine l'observation 6 `non_diffuse`, la commune C dessine 5, 6, 15, 24 à 29…) ;
2. **AC3** : la table route × grain (points d'espèce avec et sans filtres de temps, points d'un
   règne et d'une famille, liste « données limitées », points de dix-sept zones avec la ventilation
   des non ponctuelles), zéro écart ;
3. **AC4** : 9000004 (seule observation `non_diffuse`) et 9000099 (absent de TaxRef) rendent la même
   réponse, octet pour octet hors `Date`, sur `getEspeceIdentite`, `/identite`, `/gpkg`, `/points`,
   `/observations` ; même preuve pour une famille entièrement non diffusée et une famille jamais
   observée ;
4. **AC8** : `EXPLAIN` de chaque requête de l'accesseur sous `enable_seqscan = off`, dans une
   transaction annulée qui ajoute un volume synthétique (200 000 observations d'autres taxons) et
   les deux index de TaxRef d'une base GeoNature : `obs_publique_cd_ref_idx` par taxon,
   `obs_zone_exacte_zone_idx` et `unite_zone_zone_idx` par zone, aucun parcours séquentiel de la
   couche.

Story `backlog-sensibilite-5b`, à la suite, sur la même fixture (les VMs de l'ensemble construites
par leurs scripts, comme au provisionnement) :

5. **AC0 (5b), rouge d'abord** : le calendrier et les mailles du commit `COMMIT_AVANT_5B` (route et
   modules de `src/lib/` où vivait le SQL, imports réécrits vers leurs copies) lisent la source et
   DOIVENT différer des attendus. Le 2026-10-10 : 31 écarts ;
6. **AC3 (5b)** : le calendrier (métriques `obs` et `especes`) de onze zones, la carte de mailles de
   neuf territoires (`meta.nb_non_representees` compris) et le constructeur des comptes pour
   **chacune des six grilles** sur deux communes, zéro écart ;
7. **AC1** : la somme du calendrier de chaque zone égale `SUM(nb_obs)` de sa VM zonale ;
8. **AC2** (INV-013) : accueil, page EPCI, KPI des fiches espèce (chemin froid et filtré) et taxon,
   catalogue comptent CAS-30 et les observations `maille10` diluées une fois ; preuve de mutation
   par le repli `42P01` (la VM temporelle renommée le temps d'un appel) et mesure de la famille
   « plusieurs lieux » (Q3) ;
9. **C4** : couche absente ⇒ 503 nommé sur le calendrier et les mailles ; `geom_simplified` absente ⇒
   carte vide (INV-005) ; `taxref_species_map` absente ⇒ 500 ;
10. le journalier de repli (VM `calendrier_densite` retirée) : celui d'avant diffère, le livré égale
   les attendus ;
11. **AC4** : `EXPLAIN` des requêtes migrées sous `enable_seqscan = off`, même volume synthétique.

Deux doublures seulement, posées avant tout import de `src/` : `next/headers` (en-têtes vides,
donc aucun aperçu) et `next/cache` (`unstable_cache` appelle la fonction). Le harnais ajoute, dans
sa session, quatre taxons supra (`taxons_du_harnais` des attendus), la famille de 9000004, la
colonne `lb_auteur` et une `v_bdc_status` complète et vide. Aucune observation.

## Le harnais des rôles

```
npx tsx scripts/roles/harnais_roles.ts
```

Story `backlog-sensibilite-6a`. Même base, mêmes options. Sur la fixture F-diff, il pose des objets
applicatifs témoins (`scripts/roles/fixture/objets_applicatifs.sql` : schémas `web`, `sensi`,
`diffusion`), construit la vraie couche de diffusion, crée le compte application `sensi_fixture_app` depuis la
matrice des droits, puis prouve la barrière par la sonde de privilèges, y compris après une
reconstruction de la couche (objets possédés par le compte de fabrication, droits par défaut). `sensi_harnais` y tient le rôle du compte de
fabrication. Les deux harnais suppriment au nettoyage les schémas `web`, `diffusion` et `sensi` en
plus des schémas GeoNature. Le rôle `sensi_fixture_app` est supprimé à la fin du passage. Détail
et trace : [guide d'installation, étape 12](../installation.md#12-créer-le-compte-de-lapplication).

## Le harnais du calcul (F-calc)

```
npx tsx scripts/sensibilite/harnais_calcul.ts [--nettoyer-restes]
```

Story `backlog-sensibilite-0`. Même base, mêmes options, sa propre fixture
(`scripts/sensibilite/fixture-calc/`). Il installe le moteur de sensibilité
(`scripts/sensibilite/moteur/gn_sensitivity.sql`, dont l'en-tête dit l'origine) avec le vrai script d'installation, depuis un référentiel jouet sous forme portable, vérifie le
refus d'un module natif, puis calcule le niveau de chaque observation avec le vrai SQL et le
compare aux attendus (niveau strict, niveau prudent, origine). Il enchaîne la preuve du lot B :
couche définie, niveau écrit par `ecrire_niveau.ts` (répétition, écriture, rejeu), couche
construite et chaque observation comparée à son grain, son origine et son escalade. Il supprime
aussi `gn_sensitivity` au nettoyage. Catalogue des cas :
`scripts/sensibilite/fixture-calc/catalogue-des-cas.md`.

## Contrôle de dérive

```
npx tsx scripts/sensibilite/derive_schema_min.ts   # lecture seule, base de .env.local
npx tsx scripts/sensibilite/derive_schema_min.ts --schema fixture-calc/schema_calc.sql
```

Chaque colonne du schéma minimal (`schema_min.sql` par défaut, celui de F-calc avec `--schema`)
doit exister sur la base de démo avec le même type. Le SRID d'une géométrie est relu par
`Find_SRID`. À rejouer après une montée de version de GeoNature.

## Créer la base et le rôle (une fois, par superutilisateur)

Accord préalable requis : c'est une écriture sur le serveur.

1. Mot de passe généré localement, rangé dans `.env.sensi-harnais.local`, puis
   `scripts/sensibilite/creer_base_harnais.sql` passé par l'entrée standard (jamais dans la ligne
   de commande) :

   ```
   { printf "\\set mdp '%s'\n" "$SENSI_HARNAIS_PASSWORD"; cat scripts/sensibilite/creer_base_harnais.sql; } \
     | ssh root@<serveur> 'sudo -u postgres psql -v ON_ERROR_STOP=1 -X'
   ```

   Rôle `sensi_harnais` (`LOGIN CREATEROLE NOCREATEDB`), base `sensi_fixture` qui lui appartient,
   `jit = off` sur la base, PostGIS installé.

2. Dans `pg_hba.conf`, avant la ligne générique `host all all 127.0.0.1/32`, après sauvegarde,
   puis `SELECT pg_reload_conf()`. Le tunnel arrive par `::1` : la ligne IPv6 est nécessaire.

   ```
   host    sensi_fixture   sensi_harnais   127.0.0.1/32            scram-sha-256
   host    sensi_fixture   sensi_harnais   ::1/128                 scram-sha-256
   host    all             sensi_harnais   all                     reject
   ```

Vérifier : le rôle se connecte à `sensi_fixture` et se fait refuser sur toute autre base.
