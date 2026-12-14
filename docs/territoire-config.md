# Territoire — Configuration et cycle de vie

Guide de référence interne. Uniquement des patterns tirés du code existant.

---

## Cycle complet d'un type de territoire

```
scripts/create_web_mv_{type}.sql
    → VM PostgreSQL ${DB_SCHEMA}.observatoire_{type}      (résolue via vm() à l'exécution)
         → TERRITOIRE_CONFIG (src/lib/territoireConfig.ts)
              → resolveTerritoireConfig(type)   (src/lib/territoireConfigServeur.ts, serveur)
                   → Routes API (src/app/api/territoires/*/route.ts)
                        → Loaders (src/utils/csvLoader.ts)
                             → useTerritoireData(type, code)
                                  → Composants dashboard
```

Ce cycle est celui des **7 types historiques**. Un type que la base porte déjà (départements,
SCOT, mailles de 5 km…) se sert **sans ce cycle**, par la VM générique : voir [Types génériques](#types-génériques--la-vm-observatoire_zonage).

Le préfixe schéma (`web.` ou `mdv.`) est **résolu dynamiquement** à partir de la variable d'environnement `DB_SCHEMA` via le helper `vm()` de [src/lib/dbSchema.ts](../src/lib/dbSchema.ts). Voir la section [Multi-tenant Coolify](#multi-tenant-coolify) ci-dessous.

---

## Interface `TerritoireConfig`

```ts
interface TerritoireConfig {
  vm: string             // nom qualifié de la VM, résolu via vm('observatoire_{type}')
                         // → 'web.observatoire_{type}' (base GeoNature) ou 'mdv.observatoire_{type}' (base mdv-pipeline)
  codeCol: string        // colonne code zone : 'insee' (com) ou 'code_zone' (autres)
  nomCol: string         // colonne nom zone : 'nom_commune' (com) ou 'nom_zone' (autres)
  areaTypeCode: string   // valeur bat.type_code ('COM', 'ZNIEFF1', ...) : area_type_code de contours_paliers (tuiles), bbox, geodata, gpkg, geom_simplified
  typeCol?: string       // colonne discriminante (VM partagées : 'type_zone')
  typeVal?: string       // valeur discriminante ('PNR' ou 'RNN' dans observatoire_protection)
  maxZonesForSearch: number  // 0 = pas de recherche par nom (ex: mailles)
  listIconName: string   // icône Lucide pour les listes de zones dans Sidebar
  generique?: true       // type servi par la VM générique (resolveTerritoireConfig seul le pose)
}
```

---

## `TERRITOIRE_CONFIG` — état actuel

```ts
// src/lib/territoireConfig.ts
import { vm } from './dbSchema'

export const TERRITOIRE_CONFIG: Record<string, TerritoireConfig | null> = {
  com:     { vm: vm('observatoire_commune'),    codeCol: 'insee',     ... areaTypeCode: 'COM'     },
  znieff:  { vm: vm('observatoire_znieff'),     codeCol: 'code_zone', ... areaTypeCode: 'ZNIEFF1' },
  ens:     { vm: vm('observatoire_ens'),        codeCol: 'code_zone', ... areaTypeCode: 'ENS'     },
  pnr:     { vm: vm('observatoire_protection'), codeCol: 'code_zone', areaTypeCode: 'PNR', typeCol: 'type_zone', typeVal: 'PNR', ... },
  rnn:     { vm: vm('observatoire_protection'), codeCol: 'code_zone', areaTypeCode: 'RNN', typeCol: 'type_zone', typeVal: 'RNN', ... },
  epci:    { vm: vm('observatoire_epci'),       codeCol: 'code_zone', ... areaTypeCode: 'EPCI'    },
  mailles: { vm: vm('observatoire_mailles'),    codeCol: 'code_zone', ... maxZonesForSearch: 0    },
}
```

`null` signifie que la VM n'existe pas encore en base.

> **Ne jamais hardcoder le préfixe schéma** dans `vm:` (ni dans une route API). Toujours passer par `vm('observatoire_*')` qui lit `process.env.DB_SCHEMA` au démarrage du process.

---

## `resolveTerritoireConfig(type)` et `getTerritoireConfig(type)` : usage

Les routes `/api/territoires/*` et `/api/data/global-stats` résolvent le type par
`resolveTerritoireConfig` (module serveur `src/lib/territoireConfigServeur.ts`, il importe `pool`) :

```ts
import { resolveTerritoireConfig } from '@/lib/territoireConfigServeur'

const config = await resolveTerritoireConfig(type)
if (!config) return NextResponse.json({ error: 'Type non supporté' }, { status: 400 })

// config.vm → nom de VM interpolable (constante statique côté serveur, pas une entrée utilisateur)
// config.codeCol → nom de colonne interpolable
// config.typeVal → valeur SQL → toujours en paramètre positionnel $N
```

- **Type historique** : la config de `getTerritoireConfig(type)`, à l'identique, **sans requête**.
- **Autre clé** : forme `^[a-z][a-z0-9_]{0,31}$`, sinon `null` sans requête ; puis la carte des
  types construits (`id_type → code_source`, lue dans `diffusion.zonage_type`, gardée 60 s,
  dédupliquée en vol) ; absente : `null`, donc `400`.
- **Lecture en échec** (`42P01`, délai, coupure) : `null` pour une clé générique, journalisé une
  fois par expiration (5 s) ; les 7 types historiques restent servis.

`getTerritoireConfig` reste **synchrone** et importable par le client (`Map.tsx`, `Sidebar.tsx`) :
il ne connaît que les 7 types historiques. Toute route serveur qui doit servir un type générique
passe par `resolveTerritoireConfig`.

---

## Cas PNR/RNN — VM partagée avec discriminant

`pnr` et `rnn` partagent `${DB_SCHEMA}.observatoire_protection`. La colonne `type_zone` les discrimine.

```ts
// Dans TERRITOIRE_CONFIG
pnr: { vm: vm('observatoire_protection'), typeCol: 'type_zone', typeVal: 'PNR', ... }
rnn: { vm: vm('observatoire_protection'), typeCol: 'type_zone', typeVal: 'RNN', ... }
```

Dans les routes API :

```ts
const typeFilter = config.typeVal ? ` AND ${config.typeCol} = $2` : ''
const params = config.typeVal ? [code, config.typeVal] : [code]
// config.typeCol = 'type_zone' → interpolé (identifiant de colonne)
// config.typeVal = 'PNR'      → paramètre $2 (valeur SQL)
```

---

## Multi-tenant Coolify

L'observatoire est conçu pour tourner en plusieurs instances avec **le même code source** mais des bases distinctes :

`DB_SCHEMA` vaut `web` (base GeoNature) ou `mdv` (base alimentée par `mdv-pipeline`). L'inventaire des instances est tenu hors du dépôt.

> **Source de vérité** : [src/lib/dbSchema.ts](../src/lib/dbSchema.ts) et sa garde `src/lib/__tests__/dbSchema.noHardcodedSchema.test.ts` : toute table applicative passe par `vm()`, jamais un `web.observatoire_*` écrit en dur.

### Helper `vm()` — résolution dynamique

Le helper `vm(name: string): string` ([src/lib/dbSchema.ts](../src/lib/dbSchema.ts)) préfixe `name` avec `process.env.DB_SCHEMA` (défaut `web`).

```ts
import { vm } from '@/lib/dbSchema'

vm('observatoire_commune')  // → 'web.observatoire_commune' OU 'mdv.observatoire_commune'
vm('admin_config')          // → 'web.admin_config' OU 'mdv.admin_config'

// Dans une route API
await pool.query(`SELECT * FROM ${vm('observatoire_commune')} WHERE insee = $1`, [code])
```

### Limitations multi-tenant connues

Le helper `vm()` ne couvre **que** le schéma applicatif (`observatoire_*`, `geom_simplified`, tables admin). Les schémas suivants sont **hardcoded** côté code et restent dépendants de la stack GeoNature. La source (`gn_synthese`) n'en fait plus partie : l'application ne la lit plus, elle lit la couche de diffusion par `diffusion()` (nom fixe sur toute instance, story `backlog-sensibilite-5b`, INV-012).

| Schéma | Tables/Vues | Multi-tenant ? |
|---|---|---|
| `diffusion` | `obs_diffusion`, `obs_zone_publique` (par l'accesseur seul) | ✅ nom fixe, via `diffusion()` |
| `ref_geo` | `l_areas`, `bib_areas_types` | ❌ hardcoded |
| `taxonomie` | `taxref`, `v_bdc_status` | ❌ hardcoded |
| `${DB_SCHEMA}` | `observatoire_*`, `geom_simplified`, `contours_paliers`, `admin_config`, `stat_info_overrides`, `choropleth_config`, `admin_audit_log` | ✅ via `vm()` |

Conséquences pour les instances `mdv` :
- Contours : une instance `mdv` n'en a qu'avec `${DB_SCHEMA}.contours_paliers`, que `mdv-pipeline` ne fabrique pas encore (miroir à écrire le jour où une instance `mdv` vivra) ; sans elle, pas de carte de zones. Depuis la story `backlog-contours-7-retrait`, les routes `geojson` et leur repli `buildGeomSourceQuery()` (qui basculait sur `${DB_SCHEMA}.ref_geo` + `${DB_SCHEMA}.cor_obs_areas` hors `web`) sont supprimés et les relations `mdv` `ref_geo`, `cor_obs_areas`, `client_perimeter` sont sorties de `scripts/roles/matrice_privileges.json` (plus de lecteur).
- Route `/api/territoires/statuts` (BDC Statuts INPN) : non supportée tant que `taxonomie.v_bdc_status` n'est pas répliquée côté mdv.
- Désactivation par instance des types non disponibles (znieff/ens/pnr/rnn absents du territoire) : se fait via l'admin (table `${DB_SCHEMA}.admin_config['territories_config']`) — **pas** via `territoireConfig.ts` (pas de hardcoding tenant-specific).

---

## Checklist — ajouter un nouveau type de territoire

> ⚠️ Un type que la base porte déjà se sert **sans code** : registre, profil, rattachement, couche, refresh ([guide d'installation](installation.md#servir-un-type-de-zone-de-plus)). Cette checklist ne vaut que pour un type **historique** de plus, servi par sa propre VM.

1. **VM PostgreSQL** : créer `scripts/create_web_mv_{type}.sql` (DROP + RECREATE + REFRESH). Pas d'ORM, pas de migration.
   - Grain `(code_zone, an_obs, mois_obs, cd_ref)`
   - Le nom de VM dans le script SQL utilise le schéma `web.` (script des instances GeoNature) ; les instances mdv-backend créent leurs équivalents via `mdv-pipeline/sql/02_views.sql`
   - Lit la couche de diffusion (`diffusion.obs_zone_publique`), jamais `gn_synthese` (story `backlog-sensibilite-4`)
   - Double jointure taxref (voir `docs/sql-geonature.md`)
   - Filtres obligatoires (type de zone, grain `departement` exclu, mono-mois, statuts par code avec `IS NULL OR`)
   - Filtre `z.zone_type_code = '{TYPE_CODE}'`, type présent dans `sensi.type_zone_publie`
   - Index unique + index simples préfixés `idx_{type}_*`
   - Exécuter sur la base GeoNature de chaque instance qui supportera le type

2. **Config** : ajouter dans `TERRITOIRE_CONFIG` (`src/lib/territoireConfig.ts`)
   - **Toujours** `vm: vm('observatoire_{type}')` — jamais de chaîne hardcoded `'web.observatoire_*'`
   - Tous les champs requis (codeCol, nomCol, areaTypeCode, maxZonesForSearch, listIconName)
   - `typeCol`/`typeVal` si VM partagée

3. **Libellés** : ajouter dans `TERRITOIRE_LABELS` et `TERRITOIRE_LABELS_SINGULAR`

4. **Ordre** : ajouter dans `TERRITOIRE_ORDER`

5. **Bascule** : ajouter le script à `ENSEMBLE_BASCULE` (`scripts/vms/bascule.ts`) puis `npx tsx scripts/vms/bascule.ts --ecrire` et le type aux listes de la sonde de `scripts/refresh_all_web_mv.sql` ; ou son équivalent mdv-pipeline (détail : `docs/checklists/add-territoire-type.md`, étape 6)

6. **UI** : rien à modifier — `TerritoireSelector` active automatiquement les types dont la config est non-null

7. **Vérification** : `npm run build:prod` — aucune erreur TypeScript

> Pour référence : [la checklist complète](checklists/add-territoire-type.md), avec extraits SQL.

---

## Libellés et ordre d'affichage

```ts
// src/lib/territoireConfig.ts
const TERRITOIRE_LABELS: Record<string, string> = {
  com: 'Communes', znieff: 'ZNIEFF Type I', ens: 'Espaces naturels sensibles',
  pnr: 'Parcs naturels régionaux', rnn: 'Réserves naturelles nationales',
  epci: 'Intercommunalités', mailles: 'Mailles 10×10 km',
}

const TERRITOIRE_LABELS_SINGULAR: Record<string, string> = {
  com: 'Commune', znieff: 'ZNIEFF Type I', ens: 'Espace naturel sensible',
  pnr: 'Parc naturel régional', rnn: 'Réserve naturelle nationale',
  epci: 'Intercommunalité', mailles: 'Maille 10×10 km',
}

const TERRITOIRE_ORDER = ['com', 'znieff', 'ens', 'pnr', 'rnn', 'epci', 'mailles']
```

**Le contrat « zonage » en base** (story `backlog-territoires-1`) : le registre `zonage.type`
porte les mêmes 7 types (identifiant, code source, libellés), dans un bloc de
`scripts/zonage/zonage.sql` que la garde vitest `src/lib/zonage/__tests__/contratZonage.test.ts`
tient égal à ces constantes. Changer un libellé ici fait rougir cette garde : le changer aussi dans
le bloc. Ce fichier reste la source des libellés des 7 historiques. Un type de la base prend
ceux du registre publié (`diffusion.zonage_type`), par `libelleType` (story `backlog-territoires-5`,
D5-8). Ordre et types proposés : [la doc de `territories_config`](admin-config/territories-config.md).
Voir [le contrat zonage](zonage/contrat.md).

**L'emprise de l'instance** (story `backlog-territoires-3`) n'est pas un type de ce registre ni du
menu : c'est l'unique zone d'un type de famille `instance` (`emprise` / `EMPRISE`), déclarée par la
fabrication depuis des zones de la source (`scripts/zonage/declarer_emprise.sql`). Quand elle est
publiée, l'accueil Territoires compte les observations qui lui sont rattachées, un seul chiffre
pour tous les types et la carte s'y cadre. Sans elle, rien ne change. Un type de famille
`instance` n'est jamais proposé dans le chevron ni dans l'admin des types. Voir [le contrat zonage
§ L'emprise de l'instance](zonage/contrat.md#lemprise-de-linstance).

---

## Types génériques : la VM `observatoire_zonage`

Story `backlog-territoires-4-vm-generique`
(elle remplace l'ancienne « Story 8.5 », `getTerritoireConfig` asynchrone). Les 7 types historiques
gardent leur VM (D-T7). Tout autre type du zonage se sert par **une** VM,
`${DB_SCHEMA}.observatoire_zonage` (`scripts/create_web_mv_zonage.sql`).

- **Grain** `(type_zone, code_zone, an_obs, mois_obs, cd_ref)`, colonnes communes des VMs zonales
  plus `nb_obs_diluees`, `nb_obs_signalees`, `grain_dilue`, `grains_signales`.
- **`type_zone` = `id_type`** (identifiant produit, celui des URL : `m5`, `dep`), jamais le code
  source (`M5`, `DEP`).
- **Types construits** : ceux du profil de rattachement publiés par la couche
  (`diffusion.zonage_couverture` ⋈ `diffusion.zonage_type`), moins les 7 historiques (bloc
  `zonage-historiques`, égal à `TERRITOIRE_ORDER`) et moins la famille `instance` (l'emprise).
  Profil vide : VM vide, rien ne change pour l'instance.
- **Libellé de zone** : `diffusion.zonage_zone` (le contrat), jamais `ref_geo`.
- **Satellites** : `geom_simplified` (branche générique, `area_type_code` = code source),
  `home_global_stats` (une ligne par type construit, `0` sans observation, colonne `nb_zones` sur
  toutes les lignes), `territoire_stats_summary` (une ligne par zone, `area_type` = `id_type`).
- **Config** rendue par `resolveTerritoireConfig` : `vm: vm('observatoire_zonage')`,
  `codeCol: 'code_zone'`, `nomCol: 'nom_zone'`, `typeCol: 'type_zone'`, `typeVal: <id_type>`,
  `areaTypeCode: <code_source>`, `maxZonesForSearch: 200`, `listIconName: 'LandPlot'`,
  `generique: true`. ⛔ `typeVal` et `areaTypeCode` viennent de la base : ce sont des **données**,
  toujours en `$N`, jamais interpolées, même validées.
- **Lectures de zone** (`geodata`, `gpkg`, `lectureObservations.ts`) : inchangées, par `ref_geo` et
  le code source, ce qui vaut sur une base `web` (l'adaptateur GeoNature du contrat est `ref_geo`).
  Passer au contrat pour tous les types : item différé `ZONAGE-ROUTES-REF-GEO`. `bbox` et
  `contours_paliers` (tuiles) lisent le zonage publié (`diffusion.zonage_zone`) pour un type
  générique (story `backlog-contours-4`, D4-11). `geojson/precise` et `buildGeomSourceQuery`, qui
  figuraient dans cette liste, sont supprimés par la story `backlog-contours-7-retrait`.
- **Libellés, menu, admin et health** (story `backlog-territoires-5`) : un type générique n'entre
  jamais dans `TERRITOIRE_ORDER` (D-T3) ; il est proposé par la liste résolue depuis la base
  ([`territories_config`](admin-config/territories-config.md)), libellé par le registre et scoré
  par `/api/health` seulement nommé `zonage:<id_type>` dans `HEALTH_EXPECTED_VMS`. Une grille
  générique a `maxZonesForSearch = 0`, comme `mailles` (D5-9).
- **Famille `grille`** (story `backlog-territoires-7-grilles`) : `m1`, `m2`, `m5`, `m20`, `m50`
  sont au registre d'office quand la source les porte (bloc `types-grilles`, dérivé de
  `grilleMailles.ts`) ; `mailles` reste M10. Une grille se reconnaît par **sa famille**
  (`estTypeGrille`, `typesTerritoire.ts`), jamais par la clé `mailles` : ni la page ni la
  comparaison ne chargent la liste de ses zones. Les grilles de la base se rangent par côté
  croissant. M1 et M2 portent un avertissement de volume dans l'admin. Ces types ne changent rien
  aux fiches, qui lisent la seule `GRILLE_MAILLE_SERVIE`.

Servir un type nouveau : [guide d'installation, « Servir un type de zone de plus »](installation.md#servir-un-type-de-zone-de-plus).
