# Store Zustand : référence de l'observatoire

Guide de référence interne. Uniquement des signatures et règles tirées du code existant.

---

## Architecture

Le store est découpé en 6 slices combinées dans `src/store/useAppStore.ts` :

| Slice | Fichier | Responsabilité |
|---|---|---|
| `filtersSlice` | `slices/filtersSlice.ts` | Filtres actifs, hover state |
| `statsSlice` | `slices/statsSlice.ts` | Visibilité et ordre des graphiques |
| `territoireSlice` | `slices/territoireSlice.ts` | Territoire actif, zone sélectionnée |
| `mapSlice` | `slices/mapSlice.ts` | État carte, données chargées |
| `adminSlice` | `slices/adminSlice.ts` | Config admin chargée depuis la DB |
| `notificationSlice` | `slices/notificationSlice.ts` | Notifications toast |

**Import :**
```ts
import { useAppStore } from '@/store/useAppStore'
const { applyFilterEvent, filters, toggleStatVisibility } = useAppStore()
```

### Contexte React ou store : la frontière

- **Zustand porte seul l'état global** (pas de Redux ni de Jotai). Un état partagé entre des composants éloignés, ou relu par l'URL, vit dans un store.
- **Un contexte React porte un contexte de RENDU, jamais un état global** : mode de rendu d'un graphique, niveau de titre, échelles de comparaison (`src/contexts/`). Il dit comment rendre ce qui est en dessous ; il ne stocke rien que la page relise ailleurs.
- **L'état d'un seul composant reste dans ce composant** (`useState`), hors de Zustand : un calque ouvert, l'exclusivité entre deux hôtes voisins.
- **Le store de la fiche** passe par un contexte sans l'enfreindre : `FicheStoreProvider` ne fournit par le contexte que l'**instance** Zustand et l'état vit dans l'instance (deux fiches montées, deux instances indépendantes).

---

## filtersSlice — Actions publiques

### `applyFilterEvent(event: FilterEvent): void`

**Toujours utiliser dans les handlers de clic graphique.** Toggle intelligent : si la valeur est déjà présente, elle est retirée. Sinon elle est ajoutée (multi-sélection).

```ts
interface FilterEvent {
  filterKey: keyof FilterState
  value: string | number | null
  source?: string
}

applyFilterEvent({
  filterKey: 'selectedFamille',
  value: String(id),
  source: 'AreaBumpFamilles',
})
```

**Filtres multi-valeur** (tableau `MULTI_FILTERS` dans le slice) : `selectedMois`, `selectedRedListCategory`, `selectedStatutReglementaire`, `selectedAnnee`, `selectedRegne`, `selectedPhylum`, `selectedClasse`, `selectedOrdre`, `selectedFamille`, `selectedGroup2`, `selectedDate`, `selectedEspece`.

**Filtre scalaire** (toggle simple, hors `MULTI_FILTERS`) : `selectedGroupe` — `applyFilterEvent` fonctionne également dessus (remplace la valeur, pas de multi-sélection).

**Clés de l'accueil Espèce seul** (story `backlog-filtres-especes-5`) : `selectedLrPortee` (`nationale`, `regionale`…) et `selectedLrRegion` (`cd_sig`) qualifient les catégories de `selectedRedListCategory`. Le territoire ne les pose jamais et `urlUtils` les exclut de ses clés restaurables. Le filtre Liste rouge n'est actif qu'avec une portée **et** au moins une catégorie (`filtreLrActif`) : une portée seule est le choix d'affichage du contrôle. Sur l'accueil, la projection du store vers le facettage du catalogue passe par `filtresCatalogueDepuisStore` (site unique, lu par la liste, les KPI et les comptes des champs).

**Tri de la liste de l'accueil Espèce** (story `backlog-filtres-especes-6`) : `selectedTriEspeces` (`TRIS_ACCUEIL`, `null` = tri par défaut, le défaut ne s'écrit jamais). Ce n'est pas un filtre : ni facette (absent de `filtresCatalogueDepuisStore`), ni pilule (classé non affichable dans `filterLabels.ts`), exclu de `urlUtils`. Il vit dans `FilterState` pour suivre le même chemin que les filtres vers l'adresse et les `?from=` ; `clearFilters` (corbeille, isolation d'axe) le remet au défaut. La liste n'applique que `triEffectif(…)` : un tri que l'admin n'active pas (`tri` de `filters_config_arbre`) ou que le catalogue ne permet pas (`trisOfferts`) est ignoré. Comparateurs : `src/lib/especes/triListeEspeces.ts`.

**Filtres d'observation de l'accueil Espèce** (story `backlog-filtres-especes-7`) : `selectedObservationEspeces` (`{ anneeMin, anneeMax, mois, lieu: { type, codes } | null } | null`). Un objet et pas `selectedMois` / `anneeDebut` / `anneeFin` : `clearFilters` pose `anneeDebut` au défaut ADMIN du territoire, qui déclencherait la surcouche à chaque arrivée. Ni facette (le catalogue n'a ni temps ni lieu), ni pilule pour l'instant (classé non affichable dans `filterLabels.ts`, les pilules × arrivent avec la story 9), exclu de `urlUtils`. Il déclenche la surcouche serveur (`useCatalogueObservations`, `docs/data-loading.md` § « Surcouche de l'accueil Espèce »). L'adresse le porte (`annee_min`, `annee_max`, `mois`, `type_lieu` + `lieu`) par `etatDepuisFiltres`. La surcouche elle-même ne vit jamais dans le store.

**Raccourcis de l'accueil Espèce** (story `backlog-filtres-especes-12`) : `selectedRaccourcisEspeces` (`{ ids, derniereAvant, premiereDepuis } | null`, forme `FiltreRaccourcis` de `src/lib/especes/raccourcisAccueil.ts`). Seuls les raccourcis qui sont un filtre nommé y entrent (`patrimoniales`, `eee`, `non_revues`, `nouvelles`). « En ce moment » pose un mois dans `selectedObservationEspeces`. Les seuils d'années sont calculés au geste et gardés dans la clé, pour que le facettage reste une fonction pure de `(catalogue, filtres)`. C'est une facette (`filtresCatalogueDepuisStore`, clé de cache `cleFiltresTaxo`), avec une pilule par raccourci rendue par `FiltresPanel` (classée non affichable dans `filterLabels.ts`, car sa pilule a son propre libellé), exclue de `urlUtils`. L'adresse la porte (`raccourci=`) par `etatDepuisFiltres`. La fiche n'en hérite jamais.

Passer `value: null` réinitialise le filtre explicitement.

### `setFilter<K extends keyof FilterState>(filterType: K, value: FilterState[K], opts?: { force?: boolean }): void`

Setter direct, type-safe via generic — **ne jamais appeler dans un handler de clic graphique** (pas de toggle, écrase la valeur sans logique multi-sélection). Réservé aux reset programmatiques, à `applyFiltersFromURL` et aux handlers UI `FilterBar` (sliders d'année, dropdowns).

**Garde `isViewLocked`** (R6 AC6 — convergence avec `applyFilterEvent` / `applyYearRangeEvent`) :
- Par défaut : no-op silencieux si `state.isViewLocked === true`. Conséquence UX : sous `?lock=1`, FilterBar (sliders d'année, cleanup auto) devient inerte, comme attendu pour une vue figée.
- `opts.force === true` : contourne la garde — réservé aux **bootstraps** (URL restore, reset territoire, init admin defaults). Sans ce flag, l'URL `?lock=1&selectedGroupe=Aves` ne pourrait pas restaurer son propre filtre au mount.

```typescript
// Cas nominal — UI handler (bloqué sous lock)
setFilter('anneeDebut', 2020)

// Cas bootstrap — URL restore (mute même sous lock)
setFilter('selectedGroupe', 'Aves', { force: true })
```

Call-sites de bootstrap connus (passent `{ force: true }`) :
- `applyFiltersFromURL` ([src/utils/urlUtils.ts](../src/utils/urlUtils.ts)) — restaure les 5 filtres choroplèthe + N filtres URL au mount
- _(extensions futures à documenter ici si nouveaux call-sites de bootstrap apparaissent)_

### `applyYearRangeEvent(anneeDebut, anneeFin?): void`

Transition atomique du duo `(anneeDebut, anneeFin)` en un seul `set` Zustand (1 re-render). Utilisée par `FunnelFraicheur.tsx` pour respecter la règle des clics graphiques (jamais de `setFilter` direct dans un handler de clic graphique, voir [Règles strictes](#règles-strictes)). `anneeFin` par défaut à `null`.

**Garde `isViewLocked`** : no-op silencieux si `state.isViewLocked === true`, aligné avec la convention `applyFilterEvent` et désormais (R6 AC6) avec `setFilter`.

### `removeFilter(filterType): void`

Remet un filtre à `null`. Équivalent à `applyFilterEvent({ filterKey, value: null })`.

### `clearFilters(): void`

Réinitialise tous les filtres sauf `excludeIncompleteYear` (conservé) et `anneeDebut` (remis à `adminDefaultAnneeDebut`).

### `restaurerLignee(lignee: LigneeFiltre): void`

Pose les **cinq clés de lignée** (`selectedRegne` → `selectedFamille`) d'un coup, telles quelles,
valeurs multiples comprises (`string | string[] | null`) et recalcule `activeFilters`. Les filtres
hors lignée (groupe, statuts, années) ne sont pas touchés. Jumelle de `clearTaxoLineage`. ⚠️
contrairement à elle, **inerte sous `isViewLocked`** (comme `setLineageFocus` : c'est une pose,
pas un vidage).

Seul appelant : le bouton Précédent de `/especes` (`popstate` dans `EspecesPageClient`), qui
restaure la lignée d'une entrée d'historique (story `backlog-especes-vue-derivee-du-filtre-2`, H5).
`setLineageFocus` ne suffit pas : il pose **une** clé et vide les autres, alors qu'une lignée posée
par les listes déroulantes du panneau Filtres peut en porter plusieurs, multi-valuées.

⚠️ `LigneeFiltre` (`src/store/slices/types.ts`) type ces clés `string | string[] | null` : c'est ce
que le store porte réellement (listes déroulantes multi-sélection), même si `FilterState` les type
`string | null`.

### `resetFiltersOnCommuneChange(): void`

Même comportement que `clearFilters()`. Appelé dans `useTerritoireData` à chaque changement de `type`/`code`.

### `setHoverState(state: HoverState): void` / `clearHoverState(): void`

```ts
interface HoverState {
  chartType: string | null
  dataKey: string | null
  value: string | number | null
}
```

### Tester la présence dans un filtre

```ts
import { isValueInFilter } from '@/utils/filterHelpers'

isValueInFilter(filters.selectedFamille, 'Anatidae')  // boolean
```

Gère `null`, scalaire et tableau.

### Libellés des rangs taxonomiques dans les filtres

Story `backlog-libelles-fr-filtres-taxo`.

**Libellés des rangs taxonomiques dans les filtres** (story `backlog-libelles-fr-filtres-taxo`) : le champ déclaratif `valeursLatines` de `FilterDef` (`src/lib/filterConfig.ts`) est posé sur les 5 rangs (règne → famille). Toute surface qui MONTRE une valeur de filtre passe par `libelleValeurFiltre` / `libellesValeursFiltre` / `optionsValeursFiltre`, jamais par un `if (key === 'selectedRegne')`. ⛔ **`group2_inpn` en est exclu exprès** : ses valeurs sont déjà françaises et une entrée de dictionnaire homonyme les réécrirait sans qu'on comprenne pourquoi. ⚠️ Inventorier une nouvelle surface par son RENDU, pas par l'import d'un traducteur : les deux `filterSummary` (Partager, badge PNG, fiche synthèse) formataient à la main par `join` et ont échappé au premier inventaire.

⛔ **Contrat `value = latin`, `label = français`** : seule la chaîne affichée est traduite. Store, URL, lien partagé, SQL et ETag portent le latin (preuve : lien de partage figé en littéral, `libellesFrExports.test.tsx`). Le risque à six mois est le **zèle**, pas l'oubli : « harmoniser » une `value` latine résiduelle casserait filtres, liens partagés et exports avec une suite verte. Garde R3 sur la propriété `value:` (`libellesFrFiltresTaxoCablage.test.ts`).

**Hors des filtres**, tout nom de taxon affiché (graphiques, listes, fiches, exports, admin) suit la même règle, le français d'abord et le latin en second, par le helper unique `nomAffichableTaxon` : [`docs/conventions/noms-francais.md`](conventions/noms-francais.md) et la grille des surfaces [`docs/noms-fr-inventaire.md`](noms-fr-inventaire.md). Le dictionnaire des rangs lu ici (`TAXON_LABELS_FR`) est l'aplati du fichier `src/lib/nomsFr/noms-fr.tsv`.

---

## statsSlice — Actions publiques

### `toggleStatVisibility(statKey: StatsKeys): void`

Active ou désactive un graphique. Maintient `visibleStats` (lookup O(1)) et `statsOrder` de façon synchronisée. Une stat activée s'ajoute **en fin** de `statsOrder`, sans doublon : `statsOrder` est l'**ordre de clic brut**.

**Le store ne replie jamais, l'affichage replie** (story `backlog-sommaire-11b`, R6-5). Le face-à-face des `half` (un `half` orphelin apparié avec le `half` suivant, un `half` seul en pleine largeur) n'est plus fait au clic : `ordonnerPourAffichage` le fait au rendu, par les hooks `useGroupesAffichesTerritoire` / `useGroupesAffichesFiche` (noyau `composerAffichage`), qui seuls voient les groupes du layout. Un repli dans le store serait global : il ferait dépendre l'ordre d'une section de la parité d'une autre et ne se déferait plus. Même règle sur le store isolé des fiches : `statsOrder` y est l'ordre admin des stats visibles (`ficheOrderVisibleStats`, tri par rang de la story 18-14), **non replié**. Garde : `ordreDeClicBrut.test.ts`.

**L'ordre affiché est dérivé, jamais stocké.** Deux ordres, jamais un : l'URL (`?stats=`, empreinte, README du ZIP) lit `statsOrder` brut. L'écran, les cases actives des chipsets et les exports (PDF, PNG, liste « Contenu du rapport », capture du ZIP) lisent l'ordre affiché (`world.statsOrderAffiche` dans le modal de partage).

### `setStatVisibility(statKey: StatsKeys, visible: boolean): void`

Version impérative de `toggleStatVisibility`. Même ajout en fin, sans repli. À préférer quand on veut forcer un état sans toggle.

### `setStatsFromURL(keys: string[]): void`

Restaure l'ensemble des stats actives depuis un tableau de clés (depuis `?stats=key1,key2,...`). Filtre automatiquement les clés invalides et celles hors `adminEnabledStats`.

**Toujours passer `setStatsFromURL` à `applyFiltersFromURL`** dans `useTerritoireData` pour que le paramètre `?stats=` URL soit restauré.

### `masquerStats(cles: readonly string[]): void`

Story `backlog-sommaire-11a` (AC7) : éteint ces clés en **un seul** `set()` (`visibleStats` à `false`, retrait de `statsOrder`), donc un seul rendu et une seule écriture d'adresse. Sert au « tout effacer » d'une section (story 13a). **Muette** pour la mesure d'audience, comme `clearAllStats` : ce n'est pas un clic sur une visu. Le store fiche porte la même action (`statsDirty: true` en plus).

---

## territoireSlice — Actions publiques

| Action | Signature | Rôle |
|---|---|---|
| `setActiveTerritoireType` | `(type: string) => void` | Type actif (com, znieff, ens…) |
| `setActiveTerritoireCode` | `(code: string \| null) => void` | Code de la zone active |
| `setSelectedZone` | `(zone: string \| null) => void` | Zone survolée/sélectionnée sur la carte |
| `setClickToNavigateMode` | `(mode: boolean) => void` | Mode navigation au clic sur carte |
| `setShowStatsPanel` | `(show: boolean) => void` | Panneau stats latéral visible |
| `setStatsPanelCommune` | `(commune: string \| null) => void` | Commune affichée dans le panneau |

---

## mapSlice — Actions publiques

| Action | Signature | Rôle |
|---|---|---|
| `setSelectedCommune` | `(insee: string \| null) => void` | Commune sélectionnée (page accueil) |
| `setLoading` | `(loading: boolean) => void` | Met `isLoading` ET `mapLoading` |
| `setMapLoading` | `(v: boolean) => void` | Chargement carte seule |
| `setCommuneDataLoading` | `(v: boolean) => void` | Chargement données territoire |
| `setSpeciesDataLoading` | `(v: boolean) => void` | Chargement données espèces |
| `setShow3D` | `(show: boolean) => void` | Relief 3D MapLibre |
| `setShowCommunes` | `(show: boolean) => void` | Couche communes visible |
| `setMapStyle` | `(style: string) => void` | Fond de plan MapLibre |
| `setCommuneData` | `(data: Map<string, CommuneData>) => void` | Remplace l'intégralité des données |
| `updateCommuneData` | `(insee: string, data: CommuneData) => void` | Mise à jour d'une seule zone |
| `setSpeciesData` | `(data: Map<string, SpeciesData>) => void` | Données espèces |
| `updateSpeciesData` | `(data: Map<string, SpeciesData>) => void` | Merge partiel espèces |
| `resetMapView` | `() => void` | Retour vue d'accueil (reset zone, panel, type) |
| `setChoroplethOutlineWidthFactor` | `(f: FacteurContour) => void` | Épaisseur des contours de la carte d'accueil (`choroplethOutlineWidthFactor`, défaut 1), posée au bootstrap par `useChoroplethData` depuis `/api/choropleth-ui`. Réglage admin seul, aucun geste visiteur. Lue par `Map.tsx` via `getState()` |

Depuis la story `backlog-contours-7-retrait`, le store ne porte plus de géométrie : les clés `communes` et `territoireGeoJSONCache` et les actions `setCommunes`, `cacheTerritoireGeoJSON`, `getCachedTerritoireGeoJSON`, sont retirées avec le chemin GeoJSON. Les contours viennent des tuiles (`/api/territoires/tuiles/`, [data-loading.md](data-loading.md#tuiles-de-contours-apiterritoirestuiles)). La table des zones d'un type vit dans le cache de `src/lib/data/tableContours.ts`, hors store.

---

## notificationSlice — Actions publiques

### `notify(n): void`

```ts
notify({
  type: 'success' | 'error' | 'warning' | 'info',
  message: 'Texte affiché',
  duration?: 5000,  // ms, défaut 5000
})
```

### `dismissNotification(id: string): void`

Masque immédiatement une notification sans attendre son expiration.

---

## Store séparé : l'étiquette tactile (`etiquetteTactileStore.ts`)

Hors de `useAppStore`, un petit store `create` (story `backlog-smartphone-10`) : **une** étiquette ouverte pour la page. Au doigt, le premier toucher d'un graphique ouvre une étiquette (le bandeau `BandeauEtiquette`, monté une fois dans le layout) au lieu de filtrer. La pilule Sommaire et le bandeau, montés hors de l'arbre des graphiques, la lisent : d'où un store plutôt qu'un contexte.

| Action | Effet |
|---|---|
| `ouvrir(etiquette)` | pose l'étiquette. Même `cle` : ferme (re-toucher l'élément). Autre `cle` : remplace |
| `fermer()` | ferme |
| `fermerSi(instance)` | ferme seulement l'étiquette de ce graphique (démontage, filtre courant changé) |

⛔ **Il ne porte jamais un filtre.** Le bouton de l'étiquette (`action.run`) rejoue le `onSelect` de la présentation, que le conteneur traduit en `applyFilterEvent` comme au clic souris. Une présentation n'y touche que par `useEtiquetteTactile`.

---

## Partage de lien et restauration URL

Ces fonctions sont dans `src/utils/urlUtils.ts`, pas dans le store.

### `generateTerritoireShareLink`

```ts
generateTerritoireShareLink(
  type: string,
  code: string,
  filters: FilterState,
  statsOrder?: string[],      // inclus en ?stats=key1,key2,...
  metaContent?: object,       // encodé en ?meta=<base64url>
  shareOptions?: ShareLinkOptions
): string
```

### `applyFiltersFromURL`

```ts
applyFiltersFromURL(
  // type-safe via generic SetFilterFn — `opts.force` propagé en interne pour
  // contourner la garde `isViewLocked` (cf. setFilter ci-dessus).
  setFilter: <K extends keyof FilterState>(key: K, value: FilterState[K], opts?: { force?: boolean }) => void,
  setStatsFromURL?: (keys: string[]) => void
): void
```

**Toujours passer `setStatsFromURL`** pour restaurer l'état complet (filtres + stats + ordre).

Appelé dans `useTerritoireData` après que les données sont chargées (`communeDataLoading === false && communeData && speciesData`).

### `/especes` : les filtres dans l'adresse (`filtresAccueilUrl.ts`) et le lien de vue (`lienVueEspeces.ts`)

L'accueil Espèce a sa **propre** grammaire d'adresse, dans `src/lib/especes/filtresAccueilUrl.ts` (module pur, `serialiser` / `analyser`) et **pas** `urlUtils` :

- **L'adresse est la source de vérité des filtres** (story `backlog-filtres-especes-1-etat-url`). La page la lit à l'arrivée, confronte les valeurs taxo au catalogue une fois chargé, puis la réécrit par `replaceState` à chaque changement du store (un filtre posé ne crée pas d'entrée d'historique). Le store reste l'état de travail de l'arbre, de la liste et des KPI ; l'adresse en est le miroir persistant, pas une seconde copie à réconcilier.
- **Grammaire** : valeurs libres (noms latins, `groupe` = `group2_inpn`, libellés réglementaires) en **paramètre répété** (`?classe=Aves&classe=Insecta`), jamais une virgule ; codes (`mois`, `lieu`, `raccourci`) en CSV, avec les noms de `geoFilterParams.ts` (`mois`, `annee_min`, `annee_max`) pour que l'héritage par la fiche soit une traduction ; `lr=<portée>:<cat>,<cat>` et `lr=regionale@<cd_sig>:<cat>` quand le tenant porte plusieurs régions. ⛔ Des noms courts distincts de `selectedClasse` : deux grammaires sous les mêmes noms seraient pires que deux noms.
- **Axes déclarés** : `regne` … `famille`, `groupe`, `lr`, `regl`, `annee_min`, `annee_max`, `mois`, `type_lieu` + `lieu`, `tri`, `raccourci`. Sont câblés à la page : la taxonomie, `lr` et `regl` (story 5), `tri` (story 6) ; chaque story de la série `backlog-filtres-especes-*` câble le sien.
- **Analyse silencieuse** : clé inconnue, valeur hors domaine (mois 13, année non numérique, `type_lieu` hors whitelist) ⇒ écartée, jamais levée. Le domaine taxo n'est pas validé à l'analyse (catalogue pas encore chargé) : `resoudreLienVueEspeces` s'en charge ensuite (et, pour `lr`, `regl` et `tri`, du réglage admin) et l'adresse reprend l'état résolu.
- **`preview`** traverse l'écriture : `urlAvecFiltres` part de l'adresse complète et ne remplace que les paramètres de filtre.
- **Pourquoi pas `encodeFiltersToParams`** : il écrit toute clé non nulle de `FilterState`, donc `anneeDebut` (que `clearFilters` remet au défaut admin) et, demain, tout filtre privé.
- **Provenance des fiches** : les liens vers une fiche (cards, périmètre, panneau « À propos », cadre) portent l'adresse complète de l'accueil dans `?from=` (`hrefAccueilEspeces`, construite depuis le store, jamais depuis `window.location`) ; `parseFromHref` admet `/especes?<filtres>` (famille `FROM_ACCUEIL_ESPECES`, noms de paramètres en liste blanche).

Le **lien de vue** (« Partager », `lienVueEspeces.ts`) écrit les mêmes filtres par le même module, plus `zoom=<rang>:<lbNom>` (la racine **effective**) et `repr` s'il diffère du défaut. Il est fabriqué **au clic** depuis `window.location.origin` (jamais `.href`, donc sans `preview` ni `open`). À l'arrivée, seul `zoom` quitte l'adresse (`urlSansVueLien`) : c'est de la présentation, qui vit dans `history.state` avec le nœud actif (décision du 2026-09-24, `historiqueVueArbre.ts`). Toute valeur absente du catalogue, tout `zoom` que `racineEffective` refuse, disparaît. Un lien périmé ouvre la vue globale, jamais un écran vide.

---

## Contrat partagé `ToggleableVisu` (hand-off Epic 12)

`src/lib/visu/toggleableVisu.ts` (prep-postEpic15-4) est le **module NEUTRE** (ni territoire ni fiche) qui donne l'**unicité sémantique** du pilotage des visualisations, **sans fusionner physiquement** les deux registres (décision d'architecture : « pas de fusion, un contrat »). Les cycles de vie restent disjoints — `ORIGINAL_ORDER` figé reste **propre au territoire** (dette de compatibilité URL `?stats=`), il ne fuit pas côté fiche.

### Le contrat

```ts
interface ToggleableVisu {
  key: string
  kind: 'chart' | 'kpi' | 'map' | 'table' | 'editorial'
  axis: Axis                 // dérivé de StatDefinition.category (territoire) / annoté (fiche)
  userToggleable: boolean    // chipset utilisateur
  adminControllable: boolean // tenant admin (Epic 12)
  defaultVisible: boolean
}

getActivableVisus(context: 'territoire' | 'fiche', audience: 'user' | 'admin'): ToggleableVisu[]
isVisibleByAdmin(registryKey: string, adminConfig: AdminVisuConfig): boolean   // stub → true
getAdminOrder(context, adminConfig): string[]                                  // stub → ordre statique
```

- Les **deux registres se PROJETTENT** dans le contrat **par adaptateur**, jamais par mutation (C1) : `STATS_REGISTRY`/`StatDefinition` restent **intacts**. Projections exportées par `src/lib/fiches/registry.ts` : `TERRITOIRE_TOGGLEABLE` (flags dérivés — toutes user+admin, `defaultVisible` issu de `StatDefinition`) et `FICHE_TOGGLEABLE` (flags déjà posés en prep-postEpic15-3a).
- `getActivableVisus` est un **dispatcher MINCE** : il filtre les flags statiques + compose `isVisibleByAdmin`, **ne lit AUCUN store** (garde dur testé par échec à l'import — la convergence est par contrat, jamais par store partagé) et renvoie l'**ordre statique** du registre. L'ordre **runtime** (`statsOrder` utilisateur) reste l'affaire du consommateur (`ficheStore` côté fiche, `useAppStore` côté territoire).
- `FicheStatsToggle` (chipset) consomme actuellement `ficheAnalyticalEntries(context)` (filtre `userToggleable:true` + `contexts` du `FicheContext`). **Epic 12** devra migrer ce composant pour consommer `getActivableVisus('fiche', 'user')` complété d'un filtre `FicheContext` — ⚠️ un appel nu à `getActivableVisus('fiche', 'user')` renverrait `fiche.statutsDetail` même en contexte `taxon` (régression) : le filtre contexte est à maintenir. *(L'exemple citait `fiche.statutLr` jusqu'à son retrait le 2026-08-06 ; `fiche.statutsDetail` est l'autre clé espèce-only et démontre la même chose.)*

### Ce qu'Epic 12 doit implémenter

Epic 12 n'écrit **qu'UN seul lecteur admin**, partagé fiche + territoire (symétrie voulue : « l'admin pilotera comme le menu Statistiques côté admin des territoires ») :

1. **`isVisibleByAdmin`** : remplacer le stub `return true` par la lecture réelle → `return adminConfig.hidden?.[registryKey] !== true`.
2. **`getAdminOrder`** : `return adminConfig.order?.[context] ?? getActivableVisus(context, 'admin', adminConfig).map(v => v.key)`.
3. **Source `AdminVisuConfig`** : nouvelle clé `admin_config['visu_config']` (granularité *stats*). ⚠️ **NE PAS** confondre / écraser :
   - `admin_config['editorial']` — contenu éditorial home (`src/app/api/admin/config/route.ts`), **autre chose** ;
   - `admin_config['territories_config']` — active/désactive des *types* de territoire, granularité différente.
4. **UI admin** de réordonnancement + masquage, consommant `getActivableVisus(context, 'admin')` (n'écrit que sur `adminControllable:true`).

Le contrat porte **DEUX leviers** (gelés ici, C8) : **masquer** (`hidden`) ET **réordonner** (`order`) — pour qu'Epic 12 ne rouvre pas le contrat « gelé ». Tests d'invariants : `src/lib/visu/__tests__/toggleableVisu.test.ts`.

## Règles strictes

| Règle | Détail |
|---|---|
| Pilotage admin des visus → contrat `ToggleableVisu` | Un seul lecteur `isVisibleByAdmin` / `getAdminOrder` (`src/lib/visu/`), clé `admin_config['visu_config']` ≠ `editorial` ≠ `territories_config` |
| Click handler → toujours `applyFilterEvent` | Jamais `setFilter` directement pour les filtres interactifs |
| Multi-sélection testée via `isValueInFilter` | Jamais `=== value` sur un filtre potentiellement tableau |
| `setStatsFromURL` dans `useTerritoireData` | Obligatoire pour que `?stats=` URL fonctionne |
| `resetFiltersOnCommuneChange` sur changement de territoire | Appelé automatiquement par `useTerritoireData` |
