# Fixture F-diff : catalogue des cas

Une ligne par cas. L'identifiant est le nom du test de la couche (story 3) ; il se retrouve en
en-tête `-- CAS-nn` dans `donnees.sql` et dans le champ `cas` de `attendus.json`. Un test
(`src/lib/sensibilite/__tests__/fixtureFdiff.test.ts`) vérifie que les trois listes sont égales.

Le territoire est décrit en tête de `donnees.sql` : communes A, B, C (département J1), D
(département J2), un EPCI sur A et B, une ZNIEFF à cheval sur A et B, des mailles 5 km sur J1
seulement, une bande sans commune à l'est de D. Les zones publiques de la fixture sont les
communes, l'EPCI, la ZNIEFF, les mailles 10 km, l'ENS, le PNR et la RNN (ces trois derniers depuis
la story 4, au nord-est de D, loin des unités des cas 01 à 27) ; le département et la maille 5 km
ne servent que d'unités de diffusion.

Les grilles M1, M2, M20 et M50 (story 5b) ne portent que quelques cellules, pour éprouver la règle
de grille : une observation n'apparaît jamais dans une grille plus fine que son grain. Le point du
cas 01 est dans sa M1 et sa M2 ; les cas 02 (commune), 03 (maille 5 km) et 04 (maille 10 km)
recoupent une M1 et une M2 sans y apparaître ; toute observation diffusée hors du département
apparaît dans sa M20 et dans la M50.

Les cas 28 à 33 (story 4) éprouvent les VMs : un recouvrement PNR et RNN, une ENS, une maille 5 km
à cheval sur deux communes, un taxon hors du règne animal, et les deux filtres de statut que les
VMs appliquent et que la couche n'applique pas.

Le cas 34 (story 9) pose le niveau 3 là où la source rattache l'observation à des zones
publiques : la ZNIEFF, le PNR et la RNN. Le cas 05 ne touche aucune d'elles. L'ENS reste hors
d'atteinte de toute observation non précise : `harnais_vms.ts` s'en sert comme zone témoin.

Le cas 35 (story `backlog-territoires-9`) prouve que la distance au bord se mesure sur
l'ellipsoïde, plus en unités de Lambert 93 : le point est à 10,001 unités de Lambert 93 de l'arête
x = 608 000 de A (à 100 m de son extrémité nord), soit 9,998545 m réels (pyproj, facteur linéaire
1,000246 au point, `mesures/2026-10-15-couche-geography-herpeto/controle_pyproj.out`), pour une
précision de 10 m. Le calcul plan le laissait dans A ; il monte désormais d'un grain. La plante
jouet et la validation `4` le gardent hors des VMs zonales et temporelles : il ne déplace que la
couche, le calendrier et les routes sans filtre de statut.

« Dilué » veut dire : l'observation apparaît dans la zone, marquée à l'échelle de son unité, et
compte dans ses totaux. « Ne doit jamais voir » vaut pour toute surface : carte, liste, compteur,
export, réponse d'API.

| Cas | Récit du producteur | Niveau | Grain attendu | Ce que le public voit | Ce que le public ne doit jamais voir |
|---|---|---|---|---|---|
| CAS-01 | « J'ai vu un taxon commun dans la commune A, rien à protéger. » | `0` | `precis` | le point, la présence exacte dans A, l'EPCI et sa maille 10 km | rien de caché ; mais aucune présence dans B, voisine |
| CAS-02 | « Une observation sensible dans B, à diffuser à la commune. » | `1` | `commune` (B) | une présence diluée dans B, l'EPCI, la ZNIEFF et les 4 mailles 10 km qui recoupent B | le point ; une présence dans A, C ou D, qui ne touchent B que par un bord |
| CAS-03 | « Sensible, à diffuser à la maille 5 km. » | `1b` | `maille5` | une présence diluée dans B, l'EPCI et la maille 10 km mère | le point ; la maille 5 km elle-même comme zone publique ; une présence dans A |
| CAS-04 | « Un gîte dans A, à diffuser à la maille 10 km. » | `2` | `maille10` | une présence diluée dans toute la maille 10 km : A, B, l'EPCI, la ZNIEFF | le point ; une présence exacte dans A ; une indication que A est la vraie commune |
| CAS-05 | « Sensible, à diffuser au département seulement. » | `3` | `departement` (J1) | l'observation dans les totaux du département et de l'accueil | toute présence dans une commune, l'EPCI, la ZNIEFF ou une maille |
| CAS-06 | « Ne diffusez rien de cette observation. » | `4` | `non_diffuse` | rien, pas même dans un total ; son taxon n'a pas de fiche | le point, une présence, un compte, le nom du taxon |
| CAS-07 | « Niveau 1b, mais j'avais déjà flouté à 10 km en amont. » | `1b` et floutage source 10 km | `maille10` | une présence diluée dans toute la maille 10 km | une présence à la maille 5 km ; le point |
| CAS-08 | « Ma source n'a pas de niveau, elle est déclarée au précis, mais cette donnée était floutée à 10 km. » | vide, floutage source 10 km | `maille10` | une présence diluée dans toute la maille 10 km | le point : la déclaration au précis ne fait pas tomber un floutage déjà fait |
| CAS-09 | « Ce taxon est libre en été et sensible en hiver ; j'ai les deux dans B. » | `0` et `2` | `precis` et `maille10` | une présence exacte et une présence diluée du même taxon dans B | la présence exacte rétrogradée en « maille » ; la présence diluée promue en exacte |
| CAS-10 | « Sensible à la commune, observée dans A, dans la ZNIEFF. » | `1` | `commune` (A) | une présence diluée dans A, l'EPCI, la ZNIEFF et les deux mailles 10 km de A | une présence dans B, alors que la ZNIEFF déborde sur B |
| CAS-11 | « Niveau 2, mais mon polygone chevauche deux mailles 10 km. » | `2` | `departement` (J1) | l'observation dans les totaux du département | une présence dans l'une ou l'autre maille ; une union des deux mailles |
| CAS-12 | « Niveau 1b, dans A, mais mon polygone chevauche deux mailles 5 km. » | `1b` | `maille10` | une présence diluée dans la maille 10 km | une présence à la commune A (on ne redescend jamais) ; une union des deux mailles 5 km |
| CAS-13 | « Niveau 1, pointé pile sur la limite entre A et B. » | `1` | `maille5` | une présence diluée dans la maille 5 km qui contient la limite : A, B, l'EPCI, la ZNIEFF | une présence rattachée à A seule ou à B seule |
| CAS-14 | « Niveau 3, mais mon polygone chevauche deux départements. » | `3` | `non_diffuse` | rien, pas même dans un total | une présence dans J1 ou J2 ; une présence dans D |
| CAS-15 | « Niveau 1, observé en mer, hors de toute commune. » | `1` | `maille10` | une présence diluée dans sa maille 10 km et dans D, qui la partage | le point ; une présence exacte où que ce soit |
| CAS-16 | « Niveau 1b, dans une instance qui n'a pas chargé la grille 5 km. » | `1b` | `maille10` | une présence diluée dans la maille 10 km et dans D | le point ; une présence exacte dans D |
| CAS-17 | « J'ai saisi ce taxon sous un synonyme, et une autre fois sous son nom valide. » | `0` | `precis` | deux observations d'un seul taxon (cd_ref 9000003) dans D | deux taxons distincts ; un taxon sans règne ni groupe |
| CAS-18 | « Rien de sensible, mais la donnée m'est parvenue déjà floutée à 10 km. » | `0` et floutage source 10 km | `maille10` | une présence diluée dans la maille 10 km : A, B, C, l'EPCI | le point ; une présence exacte |
| CAS-19 | « Ma source n'a aucun niveau ; je déclare : ne pas diffuser. » | vide, `ne_pas_diffuser` | `non_diffuse` | rien | un point, une présence, un compte |
| CAS-20 | « Ma source n'a aucun niveau ; je déclare : diffuser au précis. » | vide, `diffuser_au_precis` | `precis` | le point, la présence exacte dans B, l'EPCI et sa maille | rien de caché |
| CAS-21 | « Ma source est déjà publique et généralisée ; je déclare : déjà diffusable. » | vide, `publique_deja_diffusable` | `precis` | sa géométrie telle quelle, la présence exacte dans C et sa maille | rien de caché |
| CAS-22 | « Ma source n'a aucun niveau, et je n'ai rien déclaré. » | vide, non déclarée | `non_diffuse` | rien, la sonde chiffre l'observation | un point, une présence, un compte |
| CAS-23 | « Cette observation a un niveau 0, mais sa source n'est pas déclarée. » | `0`, non déclarée | `non_diffuse` | rien : une source non déclarée n'est pas diffusée du tout (D-R5) | un point, une présence, un compte |
| CAS-24 | « Mon référentiel porte un code 5 que l'observatoire ne connaît pas. » | `5` (inconnu) | `non_diffuse` | rien | le point : un code inconnu ne donne jamais `precis` |
| CAS-25 | « Ma source n'a aucun niveau ; le moteur lui en a calculé un, prudent faute de critère. » | vide, calculé `2` | `maille10` | une présence diluée dans la maille 10 km : A, B, C, l'EPCI | le point ; le niveau `0` qu'aurait donné une colonne vide |
| CAS-26 | « Le moteur n'a pu appliquer aucune règle à cette observation. » | vide, calcul `defaut` | `non_diffuse` | rien : `defaut` est un bug du calcul, la sonde le chiffre | un point, une présence, un compte |
| CAS-27 | « Cette observation est arrivée après le dernier calcul du niveau. » | vide, aucun calcul | `non_diffuse` | rien : sans niveau calculé, elle n'est pas diffusée | un point, une présence, un compte ; un niveau `0` par défaut |
| CAS-28 | « Un taxon commun dans la réserve, qui est aussi dans le parc. » | `0` | `precis` | la présence exacte dans D, sa maille 10 km, le PNR et la RNN : deux lignes de `observatoire_protection` | une seule des deux zones protégées |
| CAS-29 | « Un oiseau dans l'espace naturel sensible ; statut présent, donnée certaine. » | `0`, statuts `Pr` et `1` | `precis` | la présence exacte dans D, l'ENS et sa maille 10 km ; un statut renseigné et valide ne l'exclut pas | rien de caché |
| CAS-30 | « Sensible, à la maille 5 km ; ma maille est à cheval sur A et B. » | `1b` | `maille5` | une présence diluée dans A et dans B (une observation diluée dans chacune), l'EPCI, la ZNIEFF et la maille 10 km mère | le point ; une présence exacte où que ce soit ; deux observations comptées dans l'accueil |
| CAS-31 | « Une plante dans C. » | `0` | `precis` | la présence exacte dans C et sa maille 10 km : les VMs gardent tous les règnes, le périmètre de règnes s'applique à la lecture | rien de caché |
| CAS-32 | « J'ai cherché ce taxon dans D sans le trouver. » | `0`, statut `No` | `precis` | dans la couche, la donnée telle quelle ; dans les VMs, rien : une absence n'est pas une présence | une présence du taxon dans D, un compte |
| CAS-33 | « Ma donnée a été jugée invalide. » | `0`, validation `4` | `precis` | dans la couche, la donnée telle quelle ; dans les VMs, rien | une présence du taxon dans D, un compte |
| CAS-34 | « Deux observations à diffuser au département : l'une dans la ZNIEFF, l'autre dont le polygone recoupe le PNR et la RNN. » | `3` | `departement` (J1, J2) | chacune dans les totaux de son département | toute présence dans une commune, la ZNIEFF, le PNR, la RNN ou une maille (critère négatif 6) |
| CAS-35 | « Niveau 1, pointé dans A à 10 m près, à 10,001 unités de Lambert 93 de sa limite avec B. » | `1`, validation `4` | `maille5` | une présence diluée dans la maille 5 km qui la contient : A, B, C, l'EPCI et la maille 10 km mère | une présence diluée dans A seule (à 9,9985 m réels de B, la précision de 10 m atteint la limite) ; le point |

## Fixture `mdv`

Story `backlog-sensibilite-8`. Le même territoire, projeté dans le schéma d'une base alimentée par
`mdv-pipeline` (`mdv/depuis_fdiff.sql`), puis la couche construite par `adaptateur_mdv.sql` après
la suppression des schémas GeoNature. Les cas 08, 19, 20, 21 et 22 y sont repris avec leurs
attendus F-diff, sans les réécrire ; les trois cas ci-dessous n'existent que sur `mdv`, leurs
attendus sont dans `mdv/attendus_mdv.json`.

| Cas | Récit du producteur | Niveau | Grain attendu | Ce que le public voit | Ce que le public ne doit jamais voir |
|---|---|---|---|---|---|
| MDV-01 | « J'ai importé une nouvelle source et je n'ai pas rejoué l'adaptateur. » | vide, source non inscrite | `non_diffuse` | rien : sans inscription, pas de déclaration ; le résumé la compte sous `non_inscrite` | un point, une présence, un compte |
| MDV-02 | « Ma source est publique, mais le pipeline a marqué cette donnée sensible. » | `is_sensitive`, `publique_deja_diffusable` | `non_diffuse` | rien : un indicateur de sensibilité sans code ne diffuse jamais | le point, au précis comme le dirait la déclaration |
| MDV-03 | « J'ai déclaré ma source GBIF en niveau calculé. » | vide, `niveau_calcule` | `non_diffuse` | rien : sans identifiant SINP, aucun niveau calculé ne se lit (`defaut`) | un point, une présence, un compte |
