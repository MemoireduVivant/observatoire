# Zones montrées autour du territoire (`seuil_emprise`)

> Story `backlog-territoires-6-seuil-et-exceptions`. Les méta-patrons communs à toutes les clés sont écrits une fois dans [l'anatomie d'une clé `admin_config`](README.md). Cette page ne garde que ce qui est propre à la clé.

Quelles **zones l'accueil Territoire dessine et propose** autour du territoire de l'instance. Une commune voisine qui affleure le territoire ne doit pas être montrée. Une réserve littorale dont la moitié est en mer doit l'être. Clé `admin_config['seuil_emprise'] = { seuil_pct, toujours, jamais }`, réglée depuis Territoires › Carte d'accueil (`/admin/territoires/carte-accueil`), carte « Zones montrées autour du territoire ». **Le réglage choisit les zones affichées, jamais un chiffre** : il ne change aucun compteur et ne retire aucune observation.

La clé n'a d'effet qu'une fois une **emprise** publiée, c'est-à-dire le contour de l'instance déclaré par la fabrication (`scripts/zonage/declarer_emprise.sql`, story `backlog-territoires-3`, [guide d'installation](../installation.md#déclarer-lemprise-de-linstallation)). Sans emprise publiée, rien ne change.

## La part dans l'emprise, précalculée

`diffusion.zonage_zone.part_emprise` : surface commune de la zone et de l'emprise, divisée par la surface de la zone, de 0 à 1, en mètres sur l'ellipsoïde comme la couche (`sensi.aire_m2`, story `backlog-territoires-9`. Le sens n'a pas changé, [Surfaces et distances](../diffusion/couche.md#surfaces-et-distances)). Elle est calculée par `zonage.publier()`, donc **à chaque construction de la couche**, pour toutes les zones publiées (celles qui portent un lien public, D1-5 : la liste vient des rattachements). Sans emprise publiée : `NULL` partout.

- Un contact par une arête vaut **0** ; une zone contenue vaut **1** ; une part à moins de 1e-9 de l'une ou l'autre borne y est arrondie (bruit de la somme). La surface de la zone se mesure sur la même découpe que sa part commune (la part commune, plus ce qui reste de la zone hors des morceaux de l'emprise qu'elle rencontre) : sur l'ellipsoïde, l'aire d'un polygone dépend de ses sommets et une zone contenue mesurée entière sortait à 0,99999938 (fixture F-diff).
- L'emprise est subdivisée (`ST_Subdivide`, 256 sommets par morceau) ; une zone dont la boîte ne rencontre pas celle de l'emprise vaut 0 sans calcul ; les autres passent par `zonage.part_emprise_zone`, qui somme les surfaces communes avec les morceaux. Une géométrie que GEOS refuse est reprise par `ST_MakeValid`, puis rend `NULL` (part inconnue, zone montrée) plutôt que d'annuler la construction.
- Changer le seuil filtre à la lecture : aucune VM n'est recalculée. Un seuil par famille, plus tard, lira la même colonne sans recalcul.
- `surface_m2`, nom réservé à côté, n'est pas posée : rien ne la lit (D6-8). Voir [le contrat zonage](../zonage/contrat.md).

## Forme

- `seuil_pct` : entier de 0 à 100. **0 (défaut) : « dès qu'elle déborde »**, une zone est montrée dès que sa part est strictement positive.
- `toujours`, `jamais` : listes de zones `{ type, code }`, 500 au plus chacune. `type` est l'identifiant d'un type servi (`com`, `mailles`, `m5`…), jamais `emprise` ; `code` le code de la zone dans le contrat.
- **Refusé à l'écriture (422)** : un seuil hors 0 à 100 ou non entier, un type mal formé ou `emprise`, un code vide, une liste trop longue, **une zone posée dans les deux listes**. Schéma Zod `.strict()`.
- L'existence de la zone n'est pas contrôlée : une zone disparue s'affiche « zone introuvable » à l'écran et reste en base (normaliser à la lecture, ne jamais réparer).

## Règle de lecture (D6-2)

Dans cet ordre : zone dans `jamais` ⇒ cachée. Dans `toujours` ⇒ montrée. Part inconnue (`NULL`, ou zone sans ligne publiée) ⇒ montrée. Sinon montrée si `part > 0` **et** `part × 100 ≥ seuil_pct`. Une zone posée dans les deux listes en `psql` est cachée : dans le doute, on ne montre pas une zone que l'admin a nommée pour la cacher.

## Résolveurs

- **Noyau pur, sans `pool`** : [`src/lib/seuilEmpriseCore.ts`](../../src/lib/seuilEmpriseCore.ts). `resolveSeuilEmprise(raw)`, `zoneAffichee(zone, reglage)`, `exceptionsDuType`, `exceptionsEnConflit` (le refus d'écriture), `empreinteSeuilEmprise` (la clé de cache), `paramsZonesAccueil` (les paramètres des loaders), `sanitizeStoredSeuilEmprise` (ce que l'écran re-poste).
- **Lecteur serveur** : [`src/lib/seuilEmprise.ts`](../../src/lib/seuilEmprise.ts). `getSeuilEmprise(apercu?)` (résolu ; la valeur prévisualisée arrive en argument, tirée de `getSeuilEmprisePrevisualise()`, jamais lue sous le cache de module), `getSeuilEmpriseStored()` (brut, pour l'écran), `lireEtatEmprise()` (emprise publiée, colonne présente), `filtreAccueilDeRequete(params)` (le point d'entrée des routes), `sqlFiltreEmprise` (le fragment SQL). Cache de module TTL 30 s, vidé à l'écriture.
- **Aperçu de l'écran** : [`src/lib/seuilEmpriseApercu.ts`](../../src/lib/seuilEmpriseApercu.ts) (`apercuType`, pur), sur ce que rend `GET /api/admin/zones-emprise?type=&codes=` : le nombre de zones par genre de part, toutes les zones de bord, les 50 zones à part nulle les plus observées et les zones nommées en exception. Le compte est exact sans envoyer 31 000 communes. Les zones comptées sont celles que la liste de l'accueil propose (jointure sur `territoire_stats_summary`), pas toutes les zones publiées du contrat.

Clé **server-only** (absente de `PUBLIC_CONFIG_KEYS`), **prévisualisable** en bac à sable.

## Repli, deux étages (D6-3)

1. **Sans emprise publiée**, sans la colonne `part_emprise` (couche construite avant la story), ou état illisible : aucun filtre. SQL, URLs et entrées de cache **identiques à avant la story**. C'est le cas de toute instance vierge et de l'E2E.
2. **Avec une emprise** : valeur illisible ou base indisponible ⇒ défaut de la clé, « dès qu'elle déborde », sans exception.

Écart à l'anatomie, nommé : le défaut **rompt le statu quo**, mais seulement après un geste de fabrication (déclarer l'emprise, puis construire la couche). Un repli sur « tout montrer » avec une emprise ferait réapparaître les voisines au premier hoquet de base.

## Surfaces touchées (D6-4)

Seules les surfaces de l'accueil Territoire passent `?accueil=1` (avec l'empreinte `se=`) et seule cette requête est filtrée :

| Surface | Route | Loader |
|---|---|---|
| contours de tous les types | `/api/territoires/tuiles/{z}/{x}/{y}/` (VM `contours_paliers`) | gabarit `gabaritTuiles` (`src/lib/carte/contoursTuiles.ts`), source vectorielle de la carte d'accueil (`Map.tsx`) |
| liste et recherche | `/api/territoires/stats` | `loadTerritoireStats` (`Sidebar`) |

Depuis la story `backlog-contours-7-retrait`, la tuile est la seule route de contours : les trois routes GeoJSON que ce tableau listait (`/api/communes/geojson`, `/api/territoires/geojson`, `/api/territoires/geojson/precise` et leurs chargeurs `loadCommunesGeoJSON`, `loadTerritoireGeoJSON`, `usePreciseGeojson`) sont supprimées. Les tests du filtre d'emprise vivent sur la tuile (`territoires-seuil-emprise.test.ts`, D7-6). La table des tuiles (`/tuiles/table/`) ne filtre pas : elle sert le dictionnaire de toutes les zones du type, la tuile fait le tri.

Ne changent pas : les compteurs de l'accueil (sur l'emprise, story 3), les pages de zone (une zone cachée garde sa page, ouverte par un lien), le choroplèthe en tant que valeurs (ses classes sont calculées sur la liste entière), la comparaison, le filtre par lieu de l'accueil Espèce, l'export de carte et les exports. Le filtre ne cache que sur une ligne publiée qui le dit : une zone sans ligne dans `diffusion.zonage_zone` reste montrée. **Sauf quand l'accueil montre aussi les zones sans observation** ([`zones_affichees = referentiel`](zones-affichees.md)) : la part d'une zone vide se lit alors dans `diffusion.zonage_part_hors_liens` et une zone sans aucune ligne est cachée (`sqlFiltreEmpriseAvecVides`).

## Cache : un changement se voit au rechargement suivant (D6-7)

La page d'accueil passe l'empreinte du réglage effectif à la liste et au gabarit des tuiles, qui la portent dans l'URL. `CACHE_TUILES` et `CACHE_AGGREGATES` nomment `accueil` et `se` dans leur `netlify-vary` (`CACHE_GEOMETRIES` les nommait pour les routes GeoJSON. Il ne sert plus que `/bbox/`, `query=type|code`, depuis la story `backlog-contours-7-retrait`). Deux réglages ne partagent donc jamais une entrée de cache. La route **ne croit jamais l'empreinte de l'URL** : elle relit le réglage, puis, si l'empreinte diffère (cache de module en retard sur une autre instance du serveur), le relit sans cache et répond `private, no-store` si l'écart demeure. Sous aperçu du bac à sable : `private, no-store`, comme toute route qui lit un aperçu.

## `zones_affichees` ne borne pas le territoire (D6-6, sans objet)

La règle de bascule D6-6 (écrite ici le 2026-10-15) passait l'axe « borner par un territoire » du mode `departements` de `zones_affichees` à l'emprise et au seuil. **Le mode `departements` a été retiré avant livraison** (décision du 2026-10-17, story `backlog-zones-vides-1-reglage`) : `zones_affichees` ne dit plus que si l'accueil montre aussi les zones sans observation et le bornage reste à cette clé-ci. Une valeur `departements` posée en psql se lit au statu quo. Le critère du point intérieur, qui a supprimé la RNN Baie de Somme le 2026-09-02 (ci-dessous), n'est donc jamais posé. Voir [zones-affichees.md](zones-affichees.md).

## Le précédent du 2026-09-02, et ce qu'en tire la règle

Le bornage hors territoire d'une instance régionale (Hauts-de-France) a été fait à la main, en base (104 915 liens retirés). Trois critères avaient été mesurés : « la zone touche la région » laissait le Grand Reims et le Pays Rethélois (part 0,000, contact par une arête). « le centre de la zone est dans la région » supprimait la RNN Baie de Somme (94 515 observations) et 32 ZNIEFF littorales, la région s'arrêtant au trait de côte. « le centre est dans un département étranger », retenu, masquait encore 111 138 observations de la vue mailles. D'où la part de surface : une arête vaut 0, une zone à moitié marine garde sa moitié terrestre.

## Mesuré sur une base nationale (2026-10-15)

Emprise `REG:32` (Hauts-de-France) sur une base nationale (1,6 million d'observations).

| Type | Zones publiées | Contenues | De bord | Part nulle | Gardées à 0 % | à 1 % | à 10 % | à 50 % |
|---|---|---|---|---|---|---|---|---|
| Communes | 31 015 | 2 732 | 335 | 27 948 | 3 067 | 2 972 | 2 972 | 2 972 |
| Mailles 10 km | 5 998 | 267 | 112 | 5 619 | 379 | 368 | 356 | 320 |

- **Les communes de bord à moins de 1 %** (95) sont des filets : deux tracés de la même frontière qui ne coïncident pas au mètre près (Champagne-sur-Oise : 0,0007 %). Aucune commune entre 1 et 50 %. Le défaut « dès qu'elle déborde » les garde ; un seuil de 1 % les retire.
- **Coût** : le calcul seul, 3,6 s pour 37 014 zones (emprise de 62 762 sommets en 581 morceaux) ; construction avec l'emprise 110 s, contre 92 s sans le même jour.

## Le seuil compte aussi pour la proposabilité d'un type (D8T-3)

Avec une emprise publiée, l'écran Types de territoire compte les zones que le visiteur verrait avec ce réglage (seuil et exceptions), pas les zones de la VM ([`territories-config.md`](territories-config.md)). Une zone montrée : le type se propose avec un avertissement et n'est pas allumé d'office (D8T-8). Aucune : il n'est pas proposable. Changer le seuil peut donc changer ce que dit l'écran des types, au rechargement suivant : l'écriture de la clé vide aussi le cache des types.

Mesuré sur la même base nationale le 2026-10-16 (story `backlog-territoires-8`), emprise `REG:32` :

| Type | Zones de la VM | Montrées à 0 % | à 1 % | à 10 % | à 50 % |
|---|---|---|---|---|---|
| Départements | 96 | 11 | 5 | 5 | 5 |
| Régions | 13 | 1 | 1 | 1 | 1 |

Au défaut, six départements voisins (08, 27, 51, 76, 77, 95) restent montrés pour une écharde de 4e-6 à 4e-5 de leur surface : les contours des départements et de la région ne coïncident pas au trait. **Un seuil de 1 % les retire** (décision pour ce cas, D8T-4) et ne garde que 02, 59, 60, 62 et 80, eux-mêmes à 0,99997 de part et non 1, pour la même raison.

## Restes à mesurer (hors base nationale, D-T20)

- **Instance régionale (Hauts-de-France)** : la mer (la RNN Baie de Somme et les ZNIEFF littorales doivent garder leur part terrestre), le Grand Reims et le Pays Rethélois (part 0 attendue), avec l'emprise des cinq départements puis de la région.
- **Instance d'un parc naturel régional** (emprise = le parc) : au seuil 0, les 169 communes peuplées restent ; au seuil 50, le même compte, ou l'écart expliqué. La purge du 2026-10-11, qui n'a gardé en base que les communes recouvrant le parc à 50 % ou plus de leur surface, reste en place.
- **La même base régionale** : durée du calcul sur le volume (COM 3 787 zones rattachées, M1 33 713).
- **Instance régionale, départements** : les 17 départements rattachés (02, 59, 60, 62, 80 et 12 voisins de bord) contre les cinq attendus, au défaut et à 1 % (story `backlog-territoires-8`).
