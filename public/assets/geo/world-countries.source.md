# `world-countries.geojson` — provenance & millésime

Planisphère embarqué (offline) servi à la carte `RepartitionMondeMap` — **aucune tuile,
aucune clé MapTiler**. Joint à GBIF par code **ISO-2** (`properties.iso2`).

> **Historique** — story 13-4 (couche initiale *Admin 0 – Countries* 1:110m) puis
> **story backlog-repartition-A** (2026-07-24) : **swap** vers *admin_0_map_units* 1:50m
> pour corriger un bug de **justesse** — au 110m Countries, la feature `FR` était un
> MultiPolygon **englobant la Guyane**, coloriant `GF` à tort pour tout taxon
> métropolitain (7 865 taxons / 97,8 %). La couche *map_units* éclate la France en unités
> distinctes (métropole + chaque DOM-TOM à code propre `GF/RE/GP/MQ/YT/…`).

## Source

- **Jeu de données** : Natural Earth — *Admin 0 – Details – Map Units*, résolution **1:50m**.
- **Dépôt / millésime figé** : `nvkelso/natural-earth-vector` tag **`v5.1.2`**
  fichier `geojson/ne_50m_admin_0_map_units.geojson`
  (`https://raw.githubusercontent.com/nvkelso/natural-earth-vector/v5.1.2/geojson/ne_50m_admin_0_map_units.geojson`).
- **Licence** : Natural Earth — domaine public (aucune attribution requise).

## Transformation appliquée (pipeline mapshaper)

Pipeline `mapshaper@0.7.48` (exécuté via `npx --yes` — **aucune dépendance ajoutée** au
projet), sur `ne_50m_admin_0_map_units.geojson` :

```bash
mapshaper ne_50m_admin_0_map_units.geojson \
  -each 'iso2 = (ISO_A2_EH && ISO_A2_EH !== "-99") ? ISO_A2_EH : (ISO_A2 && ISO_A2 !== "-99" ? ISO_A2 : null)' \
  -dissolve2 iso2 \
  -filter-fields iso2 \
  -simplify visvalingam 12% keep-shapes \
  -o precision=0.001 format=geojson world-countries.geojson
```

1. **Dérivation `iso2` RÉ-ÉCRITE pour cette couche** (≠ recette de la couche *Countries*) :
   `ISO_A2_EH` si renseigné et ≠ `-99`, **sinon** `ISO_A2` si ≠ `-99`, **sinon** `null`.
   ⚠️ **Piège spécifique `map_units`** : les DOM portent `ISO_A2 = "FR-973"` (Guyane),
   `"FR-974"` (Réunion)… — **format non-ISO-2**. C'est **`ISO_A2_EH`** qui porte le vrai
   code (`GF`, `RE`, `GP`, `MQ`, `YT`). Sans la priorité `ISO_A2_EH`, les DOM se
   colorieraient sous un code bâtard non joignable. La **métropole** a `ISO_A2 = ISO_A2_EH = "FR"`.
   Le **Kosovo** a `ISO_A2 = "-99"` mais `ISO_A2_EH = "XK"` → mappé (pas dans `KNOWN_UNMAPPED`).
2. **`-dissolve2 iso2`** : la couche *map_units* **sur-éclate** 11 pays en sous-unités
   partageant le même code (GB → Angleterre/Écosse/Galles/Irl.-N. ; BE → 3 régions ;
   PT → Açores/Madère ; NO, AU, AG, TZ, RS, PG, PS, BA). Le dissolve les **refusionne**
   par `iso2` ⇒ **zéro doublon** de code (contrainte AC-A3), tout en **gardant les DOM
   séparés** (codes distincts). 265 features → **248**.
3. **Propriétés réduites** à la seule `iso2` (`-filter-fields`).
4. **Simplification** Visvalingam **12 %** avec `keep-shapes` (préserve les petites îles
   DOM d'une suppression au simplify) ; **coordonnées quantifiées** à 3 décimales
   (`precision=0.001`, ≈ 111 m).

## Caractéristiques de l'asset livré

- **248 features**, **~246 KB** (251 540 octets) — largement sous le plafond de story (~800 KB).
- **247 codes `iso2` distincts** (1 feature sans `iso2` = fusion des territoires disputés
  sans code ISO-2 officiel : Somaliland, N. Cyprus, Siachen Glacier — non coloriables, ne crashent pas).
- **SHA-256** : `93e6c50c017faef9779f849a6a6d0da8a6198518a8b975c133a906bc582b76d8`.

## `KNOWN_UNMAPPED` — codes servis en base SANS feature (documenté)

Défini dans [`src/lib/repartitionGeo.ts`](../../../src/lib/repartitionGeo.ts) et verrouillé
par le test de couverture `src/lib/__tests__/repartitionGeo.test.ts` (AC-A3) :
`codes(base) ⊆ features(GeoJSON) ∪ KNOWN_UNMAPPED`.

| Code | Nature | Raison |
|---|---|---|
| `ZZ` | Placeholder GBIF | « pays inconnu » — **aucune** géométrie possible (3 807 taxons sur une base réelle). |
| `GI` | Gibraltar | Territoire **réel** mais **absent** de `admin_0_map_units` 1:50m (trop petit à cette résolution — 420 taxons). |
| `UM` | US Minor Outlying Is. | Idem — îles éparses non modélisées au 1:50m (104 taxons). |
| `BV` | Île Bouvet | Idem — îlot subantarctique (1 taxon). |

> Ces 4 codes = un faux **négatif** documenté et borné (territoire à données mais non
> colorié) — **distinct** du faux **positif** que ce fix corrige (Guyane peinte sous `FR`).
> `XK` (Kosovo) **n'est PAS** ici : `map_units` le porte via `ISO_A2_EH`. Un code GBIF
> inconnu du jeu reste simplement **non colorié** — jamais une erreur
> (cf. `src/lib/repartitionGeo.ts`). En dev, le garde-fou `findUnmappedObservedCodes`
> (`NODE_ENV !== 'production'`) émet un `console.warn` sur tout code servi sans feature
> **ni** entrée `KNOWN_UNMAPPED` — pour ne pas réintroduire un faux négatif silencieux.

## Régénérer l'asset (procédure)

1. Télécharger `ne_50m_admin_0_map_units.geojson` au tag `v5.1.2` (URL ci-dessus).
2. Rejouer le pipeline mapshaper ci-dessus.
3. Régénérer la fixture des codes observés sur une base réelle (script d'essai du dépôt de travail, non publié) ; à défaut, garder la fixture livrée.
4. Recalculer le `SHA-256` (`shasum -a 256 …`) et mettre à jour ce fichier.
5. Lancer `npx vitest run src/lib/__tests__/repartitionGeo.test.ts` — le **snapshot golden**
   du `Set` des `iso2` fait **diff-er** toute variation de couverture (relecture consciente).
