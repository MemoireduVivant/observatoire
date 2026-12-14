# Les types de territoire proposés (`territories_config`)

Les méta-patrons communs à toutes les clés sont écrits une fois dans [l'anatomie d'une clé `admin_config`](README.md). Cette page dit ce que cette clé a de propre.

**QUELS types de territoire le menu de l'accueil propose et dans quel ordre.** Clé `admin_config['territories_config']`, réglée depuis Territoires › Types de territoire (`/admin/territoires`). Aucune ligne DB requise.

```jsonc
[
  { "key": "com",     "label": "Communes",          "enabled": true,  "order": 0 },
  { "key": "mailles", "label": "Mailles 10×10 km",  "enabled": false, "order": 1 },
  { "key": "m5",      "label": "Mailles 5×5 km",    "enabled": true,  "order": 2 }
]
```

Story `backlog-territoires-5-registre-admin-chevron` (décisions D5-1 à D5-12, cadrage `backlog-territoires-cadrage.md`).

## La liste vient de la base

Avant la story, la clé réglait les 7 types codés en dur (`TERRITOIRE_ORDER`). Elle règle désormais **les 7 historiques et les types que la base porte** : ceux du registre publié `diffusion.zonage_type` ([le contrat zonage](../zonage/contrat.md)), hors famille `instance` (l'emprise de l'instance, jamais un type proposé).

- **Un type de `ref_geo` absent du registre n'existe pas pour l'application.** Les grilles (story `backlog-territoires-7-grilles`) et quatre types du catalogue, départements, régions, SCoT et sites des Conservatoires d'espaces naturels (story `backlog-territoires-8-types-administratifs`, D8T-1), s'inscrivent seuls quand la source en porte au moins deux zones ; tout autre type s'inscrit à la main. Le construire reste un geste d'opérateur (le profil de rattachement, une passe, la couche, le refresh) : [guide d'installation, « Servir un type de zone de plus »](../installation.md#servir-un-type-de-zone-de-plus). L'admin choisit, la fabrication construit (D-T2) : aucun réglage de cette clé ne crée de VM ni n'écrit le profil (D5-12).
- **Trois états** (D-T9), calculés à la lecture : **à construire** (au registre, sans ligne dans `home_global_stats`), **vide** (une ligne, aucune observation), **construit**. Un historique a toujours sa ligne : il est vide ou construit.
- **Proposable = construit, avec des observations et au moins une zone à montrer.** Un type qui n'a **qu'une** zone à montrer se propose quand même, avec un avertissement à l'écran (« vos visiteurs n'y trouveront qu'une page ») et il n'est jamais allumé d'office : c'est l'administrateur qui l'allume (D8T-8, 2026-10-16, qui remplace le blocage de D-T10 : sur une instance régionale, la région seule ouvre une page qui porte tout le territoire). Champ `avertissement` du résolveur : `une_seule_zone` ou `une_zone_dans_le_territoire`.
- **Les zones comptées** : sans emprise publiée, `home_global_stats.nb_zones` (zones de la VM), jamais `diffusion.zonage_type.nb_zones` (zones à lien public, un autre compte : 31 015 contre 30 230 communes sur une instance en service). **Avec une emprise publiée et ses parts** (D8T-3), les zones que le visiteur verrait : celles de la liste de l'accueil (`territoire_stats_summary`) que le seuil et les exceptions de [`seuil_emprise`](seuil-emprise.md) gardent (`sqlZonesMontreesTypes`, une requête pour tous les types, pages serveur seulement). Une zone montrée : l'avertissement `une_zone_dans_le_territoire`. **Aucune** : raison `aucune_zone_dans_le_territoire`, le type n'est pas proposable (le visiteur trouverait une carte vide). Mesuré sur la même instance avec l'emprise `REG:32` : départements 5 zones montrées sur 96, régions 1 sur 13.

⚠️ **Type vide ≠ zone vide.** L'état « vide » d'un TYPE dit qu'aucune observation n'y est rattachée. Une ZONE vide (série `backlog-zones-vides`, clé [`zones_affichees`](zones-affichees.md)) est une zone d'un type proposé, sans observation. L'une ne change jamais l'autre.

## Le résolveur

- **Noyau pur** : `resolveTypesTerritoire` ([`src/lib/typesTerritoire.ts`](../../src/lib/typesTerritoire.ts)), sans `pool`, importable par un composant client. Il rend, par type : clé, libellé et libellé singulier, famille, icône, `maxZonesForSearch`, état, nombre de zones, servi, proposable, raison, `enabled`, `order`. Aides : `libelleType`, `typesProposes`, `nbTypesTerritoireProposes`, `premierTypePropose`, `refusTerritoriesConfig`.
- **Lecteur serveur** : `getTypesTerritoire(stocke)` ([`src/lib/territoireConfigServeur.ts`](../../src/lib/territoireConfigServeur.ts)). `stocke` arrive en argument : la valeur lue par `getAdminConfigForRequest`, donc la valeur prévisualisée quand `?preview=` la porte (patron `perimetre_regnes`). Lu par les pages serveur (`/territoires`, `/territoire/[type]/[code]`, la comparaison, l'admin), passé en props au client, puis au store (`typesTerritoire`). Aucun composant client ne lit le registre.
- **Deux lectures** : le registre (`sqlRegistreTypes`, existence de la ligne d'accueil, partagé avec `resolveTerritoireConfig` et son cache de 60 s) et l'état (`sqlEtatsTypes`, une observation au moins, nombre de zones). ⛔ L'état n'est lu que par `getTypesTerritoire`, jamais sur le chemin d'une route : la garde de concordance (anneau 1) y verrait un chiffre servi.
- **Garde de câblage** : `typesTerritoireCablage.test.ts`. Aucun fichier de `src/` ne lit `territories_config` brut hors des chemins de la clé (valve `territories-config-exempt:`) et aucun ne lit `TERRITOIRE_LABELS*` hors de leurs sources.

## Le repli

- ⚠️ **`fail-open` = statu quo exact** : état illisible (`42703` sur une VM d'avant la story `backlog-territoires-4`, délai, coupure), les 7 historiques sans état ni verrou, comme avant la story et aucun type de la base proposé. L'écran admin le dit en une phrase.
- **Zones montrées illisibles** (D8T-3 : erreur de la requête, emprise illisible) : journalisé, compté comme sans emprise (statu quo de la story 5), gardé 5 s. L'écriture de `seuil_emprise` vide aussi ce cache (`invaliderApresEcriture`).
- **Instance sans zonage publié** (`42P01`, toutes les instances `mdv` et les bases `web` sans zonage) : les 7 historiques, leur état lu dans `home_global_stats` seule. État normal, gardé 60 s, sans journal.
- **Ligne vide ou absente** : les 7 historiques allumés dans `TERRITOIRE_ORDER`, **vides compris** (une instance où ZNIEFF, ENS, PNR, RNN et EPCI sont vides les garde au menu), puis les types de la base proposables sans avertissement, allumés, par `id_type` ; un type à une seule zone reste éteint (D8T-8).
- **Ligne réglée** : ses clés connues dans son ordre, avec leur `enabled` ; puis les types connus qu'elle ne nomme pas, **en fin, éteints** (patron de `mergeFilterItemsWithRegistry`).
- **Compatibilité** : une ligne aux sept clés se résout à l'identique (ordre, `enabled`). Un historique allumé le reste quel que soit son état (sur l'instance d'un parc naturel régional, le type PNR, à une seule zone, reste proposé) ; éteint, il ne se rallume à l'écran que proposable. Un type de la base non proposable est toujours éteint à la lecture.
- **Clé inconnue** (ni historique, ni au registre) : ignorée à la lecture, sans erreur.
- **`label` stocké** : conservé et ré-écrit tel quel, jamais affiché. Le libellé vient du code pour un historique, du registre (`libelle`, `libelle_singulier`) pour un type de la base ; repli « Territoire(s) », jamais l'identifiant brut.

## Écarts à l'anatomie

- **La liste dépend de la base**, pas seulement du code et de la ligne stockée.
- **Proposé ≠ servi** (D5-2). La clé règle ce que le menu PROPOSE. Les routes `/api/territoires/*` servent tout type construit, éteint ou non, par `resolveTerritoireConfig` : un lien partagé vers un type éteint reste ouvrable.
- **Écriture** (`verifier` après Zod, patron `region_ref`) : une clé inconnue, ou un type de la base pas encore construit allumé, est refusée en **422**, la clé nommée. Une ligne sans type de la base passe sans requête. Un type à une seule zone allumé est accepté (D8T-8). ⚠️ La route d'écriture ne lit pas l'état (vide, aucune zone montrée), pour la même raison que les routes de données : un type de la base vide, allumé par l'API, est accepté puis éteint à la lecture ; l'écran, lui, ne permet pas de l'allumer.
- **`mailles` est l'identifiant de M10 par construction** (`code_source` unique, bloc historique du registre) : aucune redirection, la clé ne stocke que `mailles`.
- **Une grille** (famille `grille`, `mailles` comme une grille de la base) n'a ni liste de zones ni recherche dans la sidebar ; elle se lit par la famille, jamais par la clé.
- **Hors périmètre** : le filtre de lieu de l'accueil Espèce et le détail par territoire des fiches ne proposent que les 7 historiques (D5-10, valve sur `src/app/especes/page.tsx`).

## Le health

`HEALTH_EXPECTED_VMS` reste une autre liste : celle des types **scorés**, posée par l'environnement. Vide, les 7 historiques. Un type de la base n'est scoré que nommé `zonage:<id_type>` (`com,zonage:m5`), sondé sur la VM générique, sa valeur en paramètre. Une faute de frappe ou un nom de VM d'agrégat, qui ont la forme d'un `id_type`, restent ignorés (INV-005). [Détail](../configuration/env.md#health_expected_vms).
