# Checklist — Ajouter une nouvelle visualisation

Procédure complète pour ajouter un nouveau graphique, KPI, table ou carte dans `ZoneDashboards` / `ComparisonStatsGrid`.

> Voir aussi : [docs/nivo-patterns.md](../nivo-patterns.md) (patterns Nivo + checklist composant), [docs/store-reference.md](../store-reference.md) (store Zustand `visibleStats` / `statsOrder`), [docs/data-loading.md](../data-loading.md) (loaders + `useTerritoireData`).

---

## Étapes

1. **Vérifier la VM source** — Vérifier si `${vm('observatoire_commune')}` (résolu via `DB_SCHEMA`) contient les colonnes nécessaires.

   **Cette surface lit-elle `diffusion` ou la source ?** Une agrégation passe par une VM (qui lit la couche) ; une observation à l'unité passe par l'accesseur `src/lib/sensibilite/lectureObservations.ts`. Jamais `gn_synthese` ni `cor_area_synthese` dans `src/` : invariants INV-012 (le compte de l'application ne lit jamais la source) et INV-013 (les totaux multi-zones se comptent sur la couche), au [registre](../invariants/README.md) ; gardes `src/lib/__tests__/diffusionCablage.test.ts` et `src/lib/sensibilite/__tests__/sourceGnSyntheseDerogations.test.ts`.

2. **Étendre la VM si besoin** — Si non : étendre `scripts/create_web_mv.sql` (DROP + RECREATE + REFRESH).

3. **Créer la route API** — `src/app/api/[nouvelle-route]/route.ts` avec `export const dynamic = 'force-dynamic'`.

4. **Ajouter le loader** — Dans `src/utils/csvLoader.ts`.

5. **Brancher le hook de chargement** — Ajouter l'appel dans `useTerritoireData.ts` (dans le `Promise.all`) pour que la visualisation fonctionne sur toutes les pages territoire.

6. **Créer le composant dashboard** — `src/components/dashboards/NouveauGraphique.tsx` (Client Component avec `'use client'`).

7. **Activer le filtrage croisé** — Utiliser `useChartInteractions()` pour le filtrage croisé.

   - **Au doigt, montrer avant d'agir** : un graphique qui filtre (ou navigue) au clic appelle `useEtiquetteTactile` : premier toucher = étiquette, le bouton rejoue le clic. La garde `src/lib/__tests__/etiquetteTactileCablage.test.ts` le réclame dès qu'un fichier de `src/components/dashboards/**` importe `@nivo/` et câble un `onClick`. Mode d'emploi : [nivo-patterns.md §2, « Au doigt »](../nivo-patterns.md#au-doigt--létiquette-tactile-story-backlog-smartphone-11).

8. **Intégrer dans `ZoneDashboards`** — `src/components/ZoneDashboards.tsx` : importer le composant via `dynamic(..., { ssr: false })` et l'ajouter dans `componentMap`.

9. **Enregistrer dans `STATS_REGISTRY`** — Ajouter l'entrée dans le sous-dossier modulaire `src/lib/statsRegistry/` (post-R3-bis : `taxonomie.ts`, `phenologie.ts`, `conservation.ts`, `temporel.ts`, `cartographie.ts`, `liste.ts`). `visibleStats` et `statsOrder` sont dérivés automatiquement depuis le registre. Chez un tenant qui a réglé l'ordre de ses graphiques (`layout_config`), la visu ajoutée arrive en fin de racine, dans un groupe sans titre après la dernière section, sans rien déclarer de plus ([layout-config.md](../admin-config/layout-config.md), règle 6).

   - **Propager la `key` dans `ORIGINAL_ORDER`** de [src/lib/statsRegistry/index.ts](../../src/lib/statsRegistry/index.ts) pour fixer la position d'affichage par défaut (sinon entrée silencieusement absente côté UI, dev-warn `console.warn` au load).

   - **Propriété `kind: 'chart' | 'table' | 'kpi' | 'map'` obligatoire** (TS strict — non-optionnel) :

     | `kind` | Rendu | Map de dispatch | Notes |
     |---|---|---|---|
     | `'chart'` | Composant Nivo standard | `componentMap` (ZoneDashboards) | Cas par défaut |
     | `'table'` | Liste rendue | `TABLE_COMPONENT_MAP` colocalisée dans [src/app/territoire/[type]/[code]/comparaison/ComparisonStatsGrid.tsx](../../src/app/territoire/[type]/[code]/comparaison/ComparisonStatsGrid.tsx) | Ajouter aussi l'entrée dans cette map. **Propriété `tableOrder?: number` recommandée** pour contrôler l'ordre dans la grille de comparaison — fallback 999 puis ordre de déclaration. |
     | `'kpi'` | Bandeau KPI | `KPI_COMPONENT_MAP` symétrique colocalisée (ex. `kpiCards`) | Ajouter aussi l'entrée. |
     | `'map'` | `<ObsMap>` hors-grille (ex. `cartePointages`) | — | N'apparaît PAS dans la grille de comparaison. |

   - **Propriété `table` obligatoire** (`DescripteurTable` : `projetee`, `liste`, `exemptee` avec sa raison) : d'où vient la Vue tableau. Une nouvelle stat naît `projetee` ou `exemptee`, jamais `extraite` ni `absente` (cliquet de `descripteurTable.test.ts`). Contrat de colonnes et procédure : [docs/tables/contrat-vue-tableau.md](../tables/contrat-vue-tableau.md).

   - Le dispatch `switch (stat.kind)` dans `renderStatCard` est exhaustif : ajout d'une 5e valeur sans propagation aux call-sites consommateurs → compile error TS sur `_exhaustive: never`.

   - Helpers `isComparisonChartStat / isComparisonTableStat / isComparisonKpiStat / isComparisonGridStat` exportés depuis [src/lib/comparisonStatsFilters.ts](../../src/lib/comparisonStatsFilters.ts) — consommer ces helpers en prod ET dans les tests pour éviter la duplication de logique.

10. **Fiche taxon : déclarer un gate de dégénérescence dans `CONDITIONS_DONNEES`** : une visu que les données d'un taxon doivent retirer (un seul groupe, une seule famille, arbre trop plat, trop peu d'espèces à statut…) se déclare dans [src/lib/fiches/conditionsDonnees.ts](../../src/lib/fiches/conditionsDonnees.ts), avec sa phrase admin, jamais par une branche dans `ficheComposeStatsOrder` ou dans `gatedOutStatKeys`. La table est lue par la composition, la grille, le chipset (la pastille disparaît) et l'écran admin (la phrase sous la ligne). La phrase cite les seuils par les constantes de `ficheThresholds.ts`. La garde anti-dérive de `src/lib/fiches/__tests__/conditionsDonnees.test.ts` rougit si le compose retire une clé que la table ne déclare pas (story `backlog-admin-31`).
