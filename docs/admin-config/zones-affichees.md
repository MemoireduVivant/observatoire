# Zones sans observation (`zones_affichees`)

> Story `backlog-zones-vides-1-reglage`, série `backlog-zones-vides`. Les méta-patrons communs à toutes les clés sont écrits une fois dans [l'anatomie d'une clé `admin_config`](README.md). Cette page ne garde que ce qui est propre à la clé.

L'accueil Territoire montre-t-il aussi les **zones du territoire où rien n'a été observé** ? Clé `admin_config['zones_affichees'] = { mode }`, réglée depuis Territoires › Carte d'accueil (`/admin/territoires/carte-accueil`), carte « Zones sans observation ». **Défaut : les zones observées seules, aucune ligne DB requise.** Une instance sans réglage se comporte comme avant la série.

Origine : sur l'instance d'un atlas national, Warluzel, Sombrin, Saulty, Fosseux et Barly (62) n'avaient ni contour ni carte de liste et la recherche « warluzel » ne rendait rien. Elles sont au référentiel et n'ont aucune observation : aucune donnée n'est perdue, l'accueil ne montre que les zones observées. Décision du 2026-10-07, sur ce constat : « on dirait qu'il y a un trou dans la donnée ».

## Forme

- `mode` : `observees` (défaut, statu quo) ou `referentiel` (toutes les zones du référentiel de l'instance, celles sans observation marquées « 0 obs. 0 esp. », sans fiche).
- **Refusé à l'écriture (422)** : tout autre mode, tout autre membre. Schéma Zod `.strict()`.
- Repli : statu quo `observees` sur une valeur absente, illisible ou un mode inconnu (un membre inconnu à côté d'un mode lisible est ignoré).

## Elle ne borne pas le territoire

Le cadrage du 2026-10-07 prévoyait un troisième mode, `departements` : les zones dont le point intérieur tombe dans des départements listés. **Retiré par décision du 2026-10-17**, avant toute livraison :

- le bornage est celui de l'emprise et du seuil de surface ([`seuil_emprise`](seuil-emprise.md)), livrés depuis par la série `backlog-territoires` ;
- le point intérieur est le critère qui a fait tomber la RNN Baie de Somme le 2026-09-02 (la région s'arrête au trait de côte) ;
- la règle de bascule entre `departements` et `seuil_emprise` (D6-6) n'a plus d'objet.

Une valeur `departements` posée en psql se lit donc au statu quo et l'écran la relit au défaut (l'assainisseur l'écarte). **Aucune zone n'est retenue par son point intérieur** : la règle que la story `backlog-zones-vides-3-autres-types` devait écrire ici pour les zones à cheval sur deux départements (son AC4) n'a plus d'objet. Une ZNIEFF ou un PNR à cheval sur la limite de l'emprise suit la règle de `seuil_emprise` (sa part), comme une zone observée.

Ce qui en découle (tenu par la story `backlog-zones-vides-2-communes`) :

- **avec une emprise publiée**, une zone sans observation n'est montrée que si `seuil_emprise` la montre. Une telle zone n'a pas de ligne dans `diffusion.zonage_zone` (la liste vient des rattachements, D1-5) : sa part se calcule dans `zonage.publier()`, à chaque construction de la couche et se lit dans `diffusion.zonage_part_hors_liens` (DZV-1, [contrat zonage](../zonage/contrat.md)). Seules les zones dont la boîte rencontre celle de l'emprise y ont une ligne : **une zone vide sans ligne est cachée**, c'est l'écart à la règle de `seuil_emprise` (« part inconnue ⇒ montrée »), sans lequel, sur une base régionale des Hauts-de-France, les 3 044 communes hors région de son référentiel apparaîtraient. Le filtre est `sqlFiltreEmpriseAvecVides` (`src/lib/seuilEmprise.ts`) ;
- **sans emprise**, `referentiel` montre tout le référentiel : la France entière sur l'instance d'un parc naturel régional (34 839 communes pour 392 observées). L'écran l'annonce avant d'enregistrer.

| Base | Communes au référentiel | Communes observées | Écart si `referentiel` sans emprise |
|---|---:|---:|---|
| base d'un atlas national | 34 839 | 30 230 | aucun : le territoire est la France |
| base régionale (Hauts-de-France) | 6 831 | 3 787 | 3 044 hors Hauts-de-France |
| base d'un parc naturel régional | 34 839 | 392 | la France entière |

Mesures du 2026-10-07. `l_areas.enable` ne sert pas de périmètre : sur la base régionale, 2 470 communes sont à `true` pour 3 787 observées. Ne pas confondre non plus avec la clé `perimetre` (sculptage de l'Epic 21), qu'aucun code de `src/` ne lit.

## Résolveurs

- **Noyau pur, sans `pool`** : [`src/lib/zonesAffichees.ts`](../../src/lib/zonesAffichees.ts). `resolveZonesAffichees(stocke)`, `ZONES_AFFICHEES_DEFAUT`, `ZONES_AFFICHEES_MODES`, `sanitizeStoredZonesAffichees` (ce que l'écran re-poste).
- **Lecteur serveur** : [`src/lib/zonesAfficheesServeur.ts`](../../src/lib/zonesAfficheesServeur.ts). `getZonesAffichees()` (résolu) et `getZonesAfficheesStored()` (brut, `null` si jamais réglé, pour l'écran). Cache de module TTL 30 s, vidé par `invalidateZonesAfficheesCache()` dans `invaliderApresEcriture`.
- **Schéma `mdv`** : `getZonesAffichees()` rend `observees` sans lire la base. La série ne touchait pas la branche `client_perimeter` de `buildGeomSourceQuery` (retirée avec les routes GeoJSON par la story `backlog-contours-7-retrait`) et aucune instance en service n'est en `mdv`. L'écran le dit et grise le choix.

## Server-only, refusée au preview

Dans `ALLOWED_API_KEYS` et `CLES_REGLAGES_SERVEUR`, **absente de `PUBLIC_CONFIG_KEYS`** et de `previewAdminConfigSchema`. L'écran la reçoit en props de sa page serveur, avec son jeton de version et sa date et l'enregistre dans le même lot que les autres cartes de la page.

**Refus maintenu par la story `backlog-zones-vides-2-communes`** : le cache des géométries de l'accueil sépare bien les deux modes (`&zv=1`, ci-dessous), mais aucune démonstration ne le demande et l'ouvrir ferait lire la clé sous l'en-tête de l'aperçu par cinq surfaces à l'époque (la page d'accueil, trois routes de contours, la liste). Depuis la story `backlog-contours-7-retrait`, par trois (la page d'accueil, la route des tuiles, la liste). À rouvrir sur demande. Gardes : `admin-config-portees.test.ts` (`preview: false`), `previewCablage.test.ts` (`hors-schema`).

## Ce que le réglage change (stories `backlog-zones-vides-2-communes` et `-3-autres-types`)

Les **sept types historiques** : communes, ZNIEFF, ENS, PNR, RNN, intercommunalités et mailles de la grille servie (`TYPES_AVEC_ZONES_VIDES`, `src/lib/zonesAffichees.ts`). Les types génériques (grilles fines, départements, régions, SCoT…) n'en sont pas : leurs contours ne sont pas précalculés. PNR et RNN, qui partagent `observatoire_protection`, se distinguent par leur code `ref_geo`. En `referentiel` :

| Surface | Ce qu'elle montre d'une commune sans observation |
|---|---|
| contours de l'accueil, tous types (tuile `/api/territoires/tuiles/{z}/{x}/{y}/?…&zv=1`, VM `contours_paliers`) | le contour. La tuile ne porte aucune propriété : `sans_obs: true` vient de la table (`/api/territoires/tuiles/table/`). `contours_paliers` porte toutes les zones des types servis, observées ou non. `geom_simplified` n'est pas lue (elle ne porte que les zones observées et doit le rester). Avant la story `backlog-contours-7-retrait`, ces contours venaient de `/api/communes/geojson`, `/api/territoires/geojson` et `precise`, les simplifiés lus dans `zones_referentiel.geometry_json` : ces routes sont supprimées |
| liste et recherche de l'accueil (`/api/territoires/stats?accueil=1`) | une carte « 0 obs. 0 esp. » sans bouton de fiche, sélectionnable. « warluzel » la trouve. Une recherche sans résultat le dit (les mailles n'ont pas de liste) |
| carte, zone sélectionnée | l'étiquette « 0 observation » à la place du bouton « i » (ni bouton ni lien) |
| choroplèthe | le gris d'absence, « gris = aucune observation » en légende. Ses classes ne changent pas (la route sans `?accueil=1` ne sert aucune ligne à 0) |
| page `/territoire/<type>/<code>` ouverte par son URL | « Aucune observation à Warluzel dans cette base », « Aucune observation dans la ZNIEFF « Bois de Gernicourt » pour cette base » (`phraseZoneSansObservation`), avec un retour à l'accueil. Un code hors du périmètre garde « Zone non trouvée » |

### Les mailles hors des communes

La grille de `ref_geo` est un rectangle. Sur la base de l'atlas national, 3 656 mailles M10 sont vides : 21 touchent une commune, 218 sont à moins de 10 km d'une commune, 924 entre 10 et 50 km, 2 493 au-delà (pleine mer, Espagne, Italie, Allemagne). Mesure du 2026-10-17.

**Une maille vide n'est montrée que si elle touche une commune du référentiel** (décision du 2026-10-17). Le fait est précalculé par `scripts/create_web_zones_referentiel.sql` (colonne `touche_commune`), jamais à la requête. Une maille observée reste montrée, qu'elle touche une commune ou non (114 en mer sur la même base). Fragments : `sqlMailleVideToucheUneCommune` et `sqlMailleVideToucheUneCommuneRefGeo` (`src/lib/contoursZones.ts`), fail-closed (sans ligne ou colonne à NULL, la maille vide est cachée).

« Sans observation » se lit **à la requête** : une zone du référentiel absente de la vue des stats (ou de la VM zonale, pour les contours). `zones_referentiel` ne porte pas de colonne `a_obs` : elle ne se rafraîchit qu'à la main et dirait faux dès la première observation d'une commune (décision du 2026-10-17).

**Ne changent pas** : le choroplèthe (valeurs et classes), le nom de la fiche, la comparaison, le filtre par lieu de l'accueil Espèce. Ils lisent `/api/territoires/stats` sans `?accueil=1`.

### Replis vers le statu quo

Lus par `zonesVidesPretes` (`src/lib/zonesAfficheesServeur.ts`), dans cet ordre. Un seul manque et l'accueil se comporte comme en `observees`, SQL compris :

1. le réglage vaut `referentiel` (schéma `web`) ;
2. `zones_referentiel` porte sa colonne `geometry_json` (script rejoué depuis la story 2, [guide d'installation, étape 15](../installation.md#15-construire-les-vues)) ; pour un autre type que les communes, aussi `touche_commune` (script rejoué depuis la story 3), témoin des contours de tous les types (`contoursDuTypePrets`). La carte ne lit plus `geometry_json` depuis la story `backlog-contours-7-retrait` (ses contours viennent de `contours_paliers`) ; la colonne reste la condition lue ;
3. avec une emprise publiée : ses parts, **et** `diffusion.zonage_part_hors_liens` (couche construite depuis la story) ; un état d'emprise illisible vaut un manque.

### Cache

La page d'accueil passe le résultat à la liste et au gabarit des tuiles, qui ajoutent `&accueil=1&zv=1` à leurs URLs : les deux modes ne partagent jamais une entrée de cache. La route ne croit pas `zv=1` : elle relit le réglage et sort du cache partagé quand l'URL dit autre chose (une page servie avant le changement), comme pour l'empreinte de `seuil_emprise` (D6-7). Sans le réglage, aucun paramètre ajouté : URLs d'avant la story.

## Valeurs par instance

| Instance | Valeur prévue | État |
|---|---|---|
| instance de l'atlas national | `referentiel` (décision du 2026-10-07) | posée le 2026-10-17 à 06:38 UTC, en SQL avec le compte de l'application (le code déployé ne connaît pas encore la clé). `zones_referentiel` rejouée par la story 3 le 2026-10-17 (21 mailles vides montrées) |
| instance de démonstration sur la base régionale | `referentiel`, borné par l'emprise `REG:32` et le seuil | posée le 2026-10-17 à 08:23 UTC en SQL pour la revue de la story 3 (le code déployé ne connaît pas encore la clé), après `zones_referentiel` rejouée et `zonage.publier()` (parts des zones hors liens). Avec le seuil par défaut, l'accueil ajoute 21 ZNIEFF, 8 ENS, 2 PNR et 2 intercommunalités vides, aucune commune ni maille. Retour arrière : `DELETE FROM web.admin_config WHERE key = 'zones_affichees'` |
