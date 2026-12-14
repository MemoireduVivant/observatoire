# Nivo : patterns de l'observatoire

Guide de référence interne. Uniquement des patterns tirés du code existant.

---

## 1. Checklist création d'un nouveau composant

**Ordre des opérations :**

1. **Créer `src/components/dashboards/MonGraphique.tsx`** — avec `'use client'` en tête et `codeZone: string` comme prop minimale :
   ```tsx
   'use client'
   export default function MonGraphique({ codeZone }: { codeZone: string }) {
     // ...
   }
   ```

2. **`STATS_REGISTRY`** (`src/lib/statsRegistry.ts`) — ajouter une entrée avec au minimum :
   ```ts
   {
     key: 'monGraphique',
     title: 'Mon Graphique',
     icon: 'BarChart2',
     width: 'half' | 'full',
     defaultVisible: false,
     component: 'MonGraphique',   // doit correspondre exactement à la clé du componentMap
     dataRequirements: ['synthese'],
     category: 'taxonomie',
     description: '...',
     affectedByFilters: BASE_FILTERS,
   }
   ```

3. **`componentMap`** dans `ZoneDashboards.tsx` — ajouter la ligne :
   ```ts
   MonGraphique: <MonGraphique codeZone={codeZone} />,
   ```

4. **Import dynamic** en haut de `ZoneDashboards.tsx` :
   ```ts
   const MonGraphique = dynamic(() => import('./dashboards/MonGraphique'), { ssr: false })
   ```

5. **Hauteur** — si le composant nécessite une hauteur spécifique, l'ajouter dans `CHART_HEIGHT_MAP` dans `ZoneDashboards.tsx` :
   ```ts
   monGraphique: 'min-h-[400px] sm:min-h-[480px]',
   ```

6. **Curseur** : si le graphique filtre au clic, brancher `surEntreeDatum` / `surSortieDatum` sur ses props de survol, avec le prédicat du clic (§4, « Curseur des éléments cliquables »). La garde `curseurGraphiqueCablage.test.ts` le rappelle.

**Rappel :** `visibleStats` et `statsOrder` sont dérivés automatiquement depuis le registre — aucune autre modification de store nécessaire.

---

## 2. Pattern tooltip

### Règle fondamentale

Le tooltip doit être défini **hors du composant principal** (ou via `useMemo` avec dépendances stables) pour garantir une référence stable. Si le tooltip est défini comme fonction inline dans la prop `tooltip={}`, Nivo re-rend ce composant tooltip à **chaque frame de survol** (Nivo recalcule la position du tooltip en continu) : chaque re-render du parent produit une nouvelle référence de fonction, Nivo interprète ce changement comme un nouveau composant et le remont — causant des flashs visuels et des pertes d'état interne du tooltip.

Commentaire dans le code : `// Défini HORS composant — référence stable, pas de remontage Nivo à chaque re-render`

### Méthode 1 — Composant externe (le plus courant)

```tsx
// Défini HORS composant — référence stable
const MonGraphiqueTooltip: React.FC<BarTooltipProps<MyDatum>> = ({ data, color }) => {
  const p = tooltipPalette(color)
  return (
    <div
      className="bg-white/90 backdrop-blur-md rounded-lg p-3 text-sm shadow-xl min-w-[180px]"
      style={{ border: `1px solid ${p.border}` }}
    >
      <div className="font-semibold" style={{ color: p.title }}>{data.label}</div>
      <div style={{ color: p.value }}>
        <span className="font-bold">{data.value.toLocaleString('fr-FR')}</span> observations
      </div>
    </div>
  )
}

export default function MonGraphique() {
  // ...
  return <ResponsiveBar tooltip={MonGraphiqueTooltip} />
}
```

### Méthode 2 — `useMemo` avec ref pour les valeurs réactives (CalendarObservations)

Quand le tooltip doit lire un état interne réactif mais ne doit pas être recréé, utiliser une `ref` :

```tsx
const metricRef = useRef(metric)
metricRef.current = metric

const CustomTooltip = useMemo(() => {
  return function CalendarTooltip({ day, value, color }: { day: string; value: string; color: string }) {
    const label = metricRef.current === 'obs' ? 'observations' : 'espèces distinctes'
    // ...
  }
// metricRef est stable — pas de dépendance réactive
// eslint-disable-next-line react-hooks/exhaustive-deps
}, [])
```

### Câblage avec `ChartTooltipContent`

`ChartTooltipContent` (`src/components/ui/ChartTooltipContent.tsx`) est le composant partagé pour les tooltips standardisés. Il prend en charge automatiquement la palette de couleurs, le badge "Filtré", le mode comparaison côte-à-côte et les hints d'action.

Définir le tooltip en composant externe (Méthode 1) :

```tsx
import ChartTooltipContent from '@/components/ui/ChartTooltipContent'

// Défini HORS composant — référence stable
const MonTooltip: React.FC<{ data: MyDatum; color: string }> = ({ data, color }) => (
  <ChartTooltipContent
    color={color}
    label={data.label}
    value={data.value}
    unit="espèce(s)"
    squareDot={true}
    isFiltered={isValueInFilter(filters.selectedRedListCategory, data.id as string)}
    actions={['Cliquez pour filtrer par statut']}
  />
)

export default function MonGraphique() {
  return <ResponsiveBar tooltip={MonTooltip} />
}
```

Interfaces disponibles sur `ChartTooltipContent` :
- `color` — couleur de l'élément (pastille + dérivation via `tooltipPalette`)
- `label` — texte principal
- `value: number | string` — formaté automatiquement avec `toLocaleString('fr-FR')`
- `unit` — unité affichée après la valeur
- `isFiltered?` — affiche le badge "Filtré"
- `squareDot?` — pastille carrée au lieu de ronde (ex: Waffle)
- `context?` — ligne de contexte optionnelle `{ key, value }`
- `actions?` — hints séparés par ` • ` en bas
- `comparison?` — mode comparaison côte-à-côte : `{ value: number | null, territoireLabel: string }`
- `currentTerritoireLabel?` — libellé du territoire courant (affiché en en-tête du bloc comparaison)

### Au doigt : l'étiquette tactile (story backlog-smartphone-11)

Tout graphique qui agit au clic **montre d'abord au doigt**. Le premier toucher ouvre une étiquette (bandeau `BandeauEtiquette`, monté une fois dans le layout) qui reprend la lecture de l'infobulle. Son bouton fait ce que ferait le clic. La souris et le clavier ne changent pas, à toute largeur : le geste décide (`pointerType`), jamais la largeur.

Le crochet `useEtiquetteTactile(courant)` (`src/hooks/useEtiquetteTactile.ts`), où `courant` est le filtre courant que le graphique reçoit déjà pour son surlignage :

- `racineProps` s'étale sur le `<div>` qui contient le graphique (capture du geste au `pointerdown`). ⚠️ Il porte un `ref` : jamais sur un élément qui a déjà le sien (mesure par `ResizeObserver`), sinon l'un des deux est écrasé en silence (TS2783). Envelopper plutôt.
- `auDoigt()` dans le tooltip Nivo : rendre `null` (ou `<></>` si le type l'exige). Une seule lecture à l'écran, celle du bandeau.
- `surSelection({ sel, libelle?, contenu, onSelect })` dans le `onClick`, à la place de `onSelect(sel)`, pour une présentation au geste neutre. `contenu` = les props de `ChartTooltipContent` sans `actions` : une fonction locale `contenuDe(...)` sert à l'infobulle et à l'étiquette.
- `surGeste({ valeur, contenu, action, direct, lecture? })` pour tout autre geste (deux filtres, navigation, action qui retire, graphique branché sur le store) : `direct` est le corps EXACT du clic souris, déplacé dans une fonction ; `action` = `{ label, run: direct }`, ou `null` sur une valeur déjà filtrée.
- `valeurEtiquetee` pour le halo : une couche Nivo qui dessine `HaloCadre`, `HaloCercle`, `HaloTrace` ou `coucheHaloBarres` (`presentation/haloEtiquette.tsx`), au mode `dashboard` seulement.

Le contrat du bouton (`ActionEtiquette`, `actionDeGeste`, `src/lib/responsive/etiquetteTactile.ts`) :

- ⛔ **le bouton rejoue le geste existant, jamais un `applyFilterEvent` écrit à côté** (cf. [store-reference.md](store-reference.md#règles-strictes)) : sinon la souris et le doigt divergent sans que rien ne rougisse ;
- le libellé est calculé : « Filtrer sur {valeur} », « Ajouter {valeur} au filtre » si le filtre empile, aucun bouton (« Déjà filtré ») si le clic retirerait la valeur. Aucun bouton « Retirer » ;
- « empile » dépend du monde, pas du graphique : `useDimensionEstMultiple()` (`MultipliciteFiltreContext`) rend la vérité du territoire par défaut, celle de la fiche sous `FicheCrossFilterBindingBase` (`ordre`/`famille` y remplacent) ;
- deux dimensions d'un coup (ruban, lien, cellule croisée) : un seul bouton, « Filtrer sur {a} et {b} » ; aucun si l'une est déjà filtrée.

La garde `src/lib/__tests__/etiquetteTactileCablage.test.ts` réclame le crochet à tout fichier de `src/components/dashboards/**` qui importe `@nivo/` et câble un geste d'action, ou une valve `etiquette-tactile-exempt: <raison>` comptée par un cliquet (`PLAFOND_EXEMPTIONS`, à la baisse seulement).

---

## 3. Pattern couleurs

### Flux standard

```
useChartRamp()          → string[]         rampe brute (7 couleurs CSS vars --color-chart-1..7)
useStableColors(items, field, ramp)  → string[]   couleurs stables par catégorie
tooltipPalette(color)   → object           palette dérivée lisible sur fond blanc
```

### `useChartRamp`

```tsx
const chartRamp = useChartRamp()
```

Lit les variables CSS `--color-chart-1` à `--color-chart-7` injectées par le layout admin. Retourne `DEFAULT_RAMP` (7 couleurs codées en dur) pendant le SSR, puis la rampe issue des CSS vars après hydratation. **Ne jamais construire de palette fixe dans un composant** — toujours passer par ce hook.

**Guard obligatoire** : la rampe peut changer après hydratation (CSS vars). Les appels à `chartRamp[0]` doivent avoir un fallback au cas où la rampe serait plus courte que prévu :

```tsx
const baseColor = chartRamp[0] ?? '#2d5016'
```

### `useStableColors`

Garantit que les mêmes catégories reçoivent toujours la même couleur, y compris en mode comparaison (couleurs synchronisées entre les deux territoires via `ComparisonColorContext`).

```tsx
const childNames = useMemo(() => data?.children?.map(c => c.id) || [], [data])
const childColors = useStableColors(childNames, 'groupe', chartRamp)
```

Paramètre `field` — clé libre utilisée pour indexer dans `ComparisonColorContext`. Valeurs utilisées dans le projet : `'groupe'`, `'group2'`, `'ordre'`, `'famille'`, `'redList'`, `'statut'`. En dehors du mode comparaison, ce paramètre n'a aucun effet fonctionnel (toujours passer une valeur cohérente pour la lisibilité).

Générateur alternatif pour les données catégorielles (maximise la distance visuelle entre couleurs adjacentes) :

```tsx
import { generateCategoricalColors } from '../../utils/colors'
const waffleColors = useStableColors(waffleLabels, 'redList', chartRamp, generateCategoricalColors)
```

### `tooltipPalette`

Dérive automatiquement une palette de texte lisible sur fond blanc depuis la couleur de l'élément. À utiliser dans les tooltips inline (quand `ChartTooltipContent` n'est pas utilisé) :

```tsx
import { tooltipPalette } from '../../utils/colors'

pointTooltip={({ point }) => {
  const p = tooltipPalette(point.color)
  return (
    <div style={{ border: `1px solid ${p.border}` }}>
      <div style={{ color: p.title }}>{point.serieId}</div>
      <div style={{ color: p.value }}>Rang {point.data.y}</div>
      <div style={{ color: p.hint }}>Cliquez pour filtrer</div>
    </div>
  )
}}
```

Clés disponibles : `title`, `value`, `hint`, `border`, `divider`, `filteredBg`, `filteredText`.

### Couleur de texte sur fond coloré

```tsx
import { getContrastTextColor } from '../../utils/colors'
labelTextColor={(bar) => getContrastTextColor(bar.color)}
```

---

## 4. Pièges Nivo connus

### ⚠️ Tooltip défini en inline — piège de re-render Nivo

> Ce piège a été redécouvert sur plusieurs composants d'Epic 6. Raison : Nivo re-rend les composants tooltip à **chaque frame de la carte** (survol continu), pas seulement au changement de donnée. Un composant tooltip défini en inline dans la prop reçoit une nouvelle référence à chaque render du parent, forçant Nivo à remonter le tooltip complet — causant des flashs et une perte d'état.

**Ne pas faire :**
```tsx
// MAUVAIS — nouvelle référence à chaque render du parent
return <ResponsiveBar tooltip={({ data, color }) => <div>...</div>} />
```

**Faire — voir section 2 pour le patron complet** (composant externe ou `useMemo` + `useRef`).

### ⚠️ `for...of` sur Map ou Set — bug récurrent

> Corrigé en 6-10, réapparu dans 6-11, 6-13, 6-21. **Ne jamais utiliser `for...of` sur un objet `Map` ou `Set`** dans les `useEffect` de préparation de données. Ce bug a produit des données silencieusement erronées à 4 reprises sur ce projet — cause racine non définitivement établie. Règle absolue : utiliser `.forEach()` sans exception.

**Ne pas faire :**
```tsx
// MAUVAIS
for (const [year, groupMap] of yearGroupMap) {
  for (const [group, value] of groupMap) {
    allGroups.add(group)
  }
}
```

**Faire — `.forEach()` uniquement :**
```tsx
// BON — pattern utilisé dans ObservationsAnnuellesBar.tsx et RichesseAnnuelleBar.tsx
yearGroupMap.forEach(groupMap => {
  groupMap.forEach((_, group) => {
    allGroups.add(group)
  })
})
```

Pour transformer une `Map` en tableau trié, utiliser `Array.from()` :
```tsx
const sortedYears = Array.from(yearGroupMap.keys()).sort()
```

### API AreaBump vs Bump

`ResponsiveBump` (`@nivo/bump`) et `ResponsiveAreaBump` (même package) ont des APIs différentes :

| Prop | Bump | AreaBump |
|------|------|----------|
| `colors` | tableau `string[]` | tableau `string[]` |
| Points nuls | `y: null` supporté | `y: 0` obligatoire (pas de `null`) |
| Tooltip | `pointTooltip` | `tooltip` (reçoit `{ serie }`) |
| Click | `onClick` reçoit `serie` | `onClick` reçoit `{ id }` |

Dans `BumpFamilles` : `y: number | null` (les familles absentes une année valent `null`).
Dans `AreaBumpFamilles` : `y: number` uniquement, avec `y: 0` pour les absences.

### `identity` vs `id`

`@nivo/circle-packing` (`ResponsiveCirclePacking`) utilise `id="id"` comme prop d'identifiant :
```tsx
<ResponsiveCirclePacking id="id" value="value" />
```

`@nivo/pie` (`ResponsivePie`) s'appuie sur le champ `id` du datum directement, sans prop explicite.

### Format de la prop `colors` par package

| Package | Type accepté |
|---------|-------------|
| `@nivo/bar` | `string[]`, fonction `(bar) => string`, ou scheme Nivo |
| `@nivo/bump` | `string[]` uniquement (index = index de la série) |
| `@nivo/pie` | fonction `(datum) => string` via `useCallback` |
| `@nivo/waffle` | fonction `(d) => d.color` (couleur déjà dans le datum) |
| `@nivo/stream` | `string[]` (index = index dans `keys`) |
| `@nivo/heatmap` | objet `{ type: 'quantize', colors: string[] }` |
| `@nivo/calendar` | `string[]` (du plus clair au plus foncé) |

### null `chartRamp` — guard obligatoire dans tous les usages

`useChartRamp()` retourne `DEFAULT_RAMP` pendant le SSR (jamais `[]`), mais la rampe peut être plus courte si les CSS vars sont partiellement définies. Tout accès par index sans fallback peut produire `undefined` dans des configurations inattendues, provoquant un affichage cassé silencieux.

**Toujours** écrire :
```tsx
const base = chartRamp[0] ?? '#2d5016'
const rampColor = chartRamp[1] || chartRamp[0]  // fallback en cascade si ramp courte
```

Exemple dans `FunnelFraicheur.tsx` et `CalendarObservations.tsx` :
```tsx
const base = chartRamp[0] ?? '#2d5016'
```

Exemple dans `SankeyGroupesStatuts.tsx` (fallback en cascade dans un `.map`) :
```tsx
groupeList.forEach((g, i) => map.set(g, groupeColors[i] ?? chartRamp[0] ?? '#2d5016'))
```

### `colors` fonction vs tableau dans `@nivo/bar`

Quand le highlight-filter doit modifier les couleurs barre par barre, la prop `colors` doit être une **fonction** (pas un tableau) :

```tsx
const colors = useMemo(() => {
  if (!isHighlighting) return stableColors   // tableau — plus performant
  return (bar: any) => {                      // fonction — nécessaire pour le grisé sélectif
    const yearMatch = isValueInFilter(filters.selectedAnnee, parseInt(bar.indexValue))
    return yearMatch ? stableColors[groupKeys.indexOf(bar.id)] : GRAY_COLOR
  }
}, [isHighlighting, ...])
```

### ⚠️ Dimensionner un `Responsive*` — hauteur fixe obligatoire (sinon collapse à 0px → carte blanche)

Tout composant Nivo `Responsive*` (`ResponsiveLine`, `ResponsiveBar`, `ResponsiveHeatMap`, `ResponsiveRadialBar`, `ResponsiveCalendar`…) **mesure son parent** pour se dimensionner. Si le parent a une hauteur indéfinie ou effondrée, le chart se rend dans **0px** : la carte garde son titre mais reste **visuellement vide**.

**Contrat de responsabilité (invariant) :** une présentation `*Presentation` est *stupide* — elle ne fixe pas sa propre hauteur. C'est le **site d'appel** qui dimensionne :
- la **source unique** de hauteur est `CHART_HEIGHT_REF {base,sm}` ([`src/lib/chartHeights.ts`](../src/lib/chartHeights.ts), socle `prep-postepic16-2`) ;
- côté **territoire**, `ZoneDashboards` (préfixe `min-height`) et `ComparisonStatsGrid` (préfixe `height`) lisent `CHART_HEIGHT_REF` ;
- côté **fiche**, [`FichePromotedChartCard`](../src/components/fiche-taxon/sections/FichePromotedChartCard.tsx) applique `fichePromotedHeight(statKey)` (= `FICHE_HEIGHT_OVERRIDE ?? CHART_HEIGHT_REF ?? {360,360}`).

> ⚠️ **Tailwind Oxide** ne scanne que des classes **littérales** : les px de hauteur passent par des **variables CSS inline** (`--ch-*`/`--fh-*` via `chartHeightStyle()`) lues par une classe arbitraire **constante** (`[height:var(--fh-base)] sm:[height:var(--fh-sm)]`). NE JAMAIS construire la classe par template (`` `h-[${px}]` ``) → utilitaire non généré → hauteur absente → carte effondrée, **invisible en JSDOM**, visible seulement au `build:prod`.

**Le piège (régression 16-11) :** ne **jamais** poser `flex-1` / `min-h-0` sur le conteneur qui porte le `height` inline.

```tsx
// ❌ flex-1 = flex-basis:0% → écrase le height inline dans un flex-column de hauteur
//    indéfinie (modern-card `h-full` dans une ligne de grille auto) → collapse à ~0px.
<div style={{ height }} className="flex-1 min-h-0">{children}</div>

// ✅ hauteur fixe qui gouverne ; shrink-0 empêche le parent flex de la comprimer.
<div style={{ height }} className="shrink-0 w-full">{children}</div>
```

**Pourquoi ça a traversé 3420 tests Vitest verts :** jsdom ne calcule **aucun** layout flex → un chart effondré y paraît identique à un chart sain. Un test unitaire ne peut verrouiller que le **contrat statique** (le `style.height` est posé, pas de `flex-1`). La **mesure réelle** (`offsetHeight > 0`) n'est attrapable qu'en E2E navigateur. Garde-fous en place : [`FichePromotedChartCard.test.tsx`](../src/components/fiche-taxon/sections/__tests__/FichePromotedChartCard.test.tsx) (contrat) + [`e2e/fiches-especes/chart-non-collapsed.spec.ts`](../e2e/fiches-especes/chart-non-collapsed.spec.ts) (hauteur réelle).

> **Exception instructive :** `CalendarObservationsPresentation` survivait au bug car il enveloppe chaque `ResponsiveCalendar` dans son propre `<div style={{ height: 160 }}>` (hauteur interne, indépendante du parent). C'est l'unique présentation qui s'auto-dimensionne — toutes les autres comptent sur le site d'appel. Ne pas généraliser ce contournement : le contrat reste « hauteur au site d'appel ».

### ⚠️ Infobulle hors de l'écran : `@nivo/tooltip` est patché

Le `ResponsiveWrapper` de `@nivo/core` 0.99 enveloppe le graphique dans un `div` de 0 × 0 px et le `Container` Nivo (`position: relative`) qui sert de repère à l'infobulle mesure aussi 0 × 0. `useTooltipHandlers` choisit le côté sur la largeur de ce conteneur (« curseur dans la moitié gauche ⇒ à droite ») : le test est toujours faux, l'ancre `left`/`right` devient toujours `left` et l'infobulle sortait par la gauche. Les ancres `top`/`bottom`/`center` ne connaissaient aucune borne.

La correction vit dans le `TooltipWrapper`, point de passage de toutes les infobulles Nivo, par [`patches/@nivo+tooltip+0.99.0.patch`](../patches/@nivo+tooltip+0.99.0.patch) (rejoué par `postinstall` et `build:prod`, les deux bundles `.mjs` et `.cjs.js`). Règle : après le calcul de Nivo, la boîte est ramenée dans la zone visible (`window.visualViewport` s'il existe, ce qui couvre le zoom par pincement, sinon `document.documentElement.clientWidth` × `clientHeight`), marge 8 px. Une boîte qui déborde de son côté passe de l'autre côté du curseur seulement si l'autre côté a plus de place (`left`/`right` en horizontal, `top`/`bottom` en vertical), puis elle est rognée aux marges. `center` est seulement rogné. Une boîte plus grande que la fenêtre reste collée à la marge gauche ou haute. L'origine se lit sur le parent du wrapper (`getBoundingClientRect`), jamais sur une taille. Sans parent ou sans fenêtre : position Nivo d'origine. Le wrapper garde son triplet de styles, que `exportCaptureFilter.ts` lit pour exclure l'infobulle des PNG.

**Ne pas compenser graphique par graphique** (`tooltip=`, `ChartTooltipContent`, ancre forcée) : une infobulle Nivo qui déborde encore se corrige dans le patch. Régénérer après modification de `node_modules/@nivo/tooltip/dist/*` par `npx patch-package @nivo/tooltip`. Une montée de version de Nivo impose de refaire le patch. Garde : [`nivoTooltipDansEcran.test.tsx`](../src/components/__tests__/nivoTooltipDansEcran.test.tsx), qui rend le vrai `TooltipWrapper` : ses cas de changement de côté et de rognage rougissent si le patch n'est pas appliqué. La borne est la fenêtre, pas un ancêtre en `overflow: hidden` ou `auto` (défileur mobile, plein écran d'export) : une infobulle peut encore y être coupée. En développement, vider `.next/cache` après une modification du patch : webpack ne relit pas un paquet de `node_modules` dont la version n'a pas changé.

---

### Curseur des éléments cliquables

Nivo 0.99 ne pose presque jamais `cursor: pointer` sur ses formes (barres, parts, points, nœuds) : un élément qui filtre au clic montre la flèche. Story `backlog-cliquables-4`, détail dans `docs/accessibility.md` §5.1 bis.

```tsx
import { surEntreeDatum, surSortieDatum } from '@/lib/charts/curseurGraphique'

// Le prédicat du clic, factorisé une fois et lu par le clic ET par le curseur.
const partCliquable = (d: Datum) => isFilterable && String(d.id) !== 'Autres'

<ResponsivePie
  onClick={isFilterable ? handleClick : undefined}
  onMouseEnter={(d, evenement) => surEntreeDatum(evenement, partCliquable(d))}
  onMouseLeave={(_d, evenement) => surSortieDatum(evenement)}
/>
```

- Le curseur s'écrit sur la racine de la présentation (`etiquette.racineProps`) : la présentation doit l'étaler.
- **Mesh voronoï** (Line, ScatterPlot, Tree) : passer aussi `surEntreeDatum` à `onMouseMove`. Passant d'un point à l'autre, le mesh émet la sortie de l'ancien, jamais l'entrée du nouveau.
- Un handler de survol déjà là (miroir de comparaison) se compose : appeler le module, puis le handler (`onBarMouseEnter?.(datum)`).
- **Légendes** : ne jamais leur ajouter `onMouseEnter` sans `onClick`, Nivo leur donnerait la main.
- HeatMap et mesh posent un curseur en ligne ; `globals.css` les neutralise déjà, rien à faire dans le composant.

## 5. Marges et mode render (`ChartRenderMode` + `resolveMargin`)

Les 31/31 dashboards Nivo respectent un pattern unifié de gestion des marges fondé sur deux primitives : un type `ChartRenderMode` qui décrit le contexte d'affichage (dashboard, fullscreen, capture export) et une fonction `resolveMargin()` qui fait la projection d'un dictionnaire de marges par mode vers les coordonnées finales.

> **Règle** : ne jamais hardcoder une valeur `margin` dans un composant `src/components/dashboards/*.tsx`. Toujours déclarer une constante `{NOM}_MARGINS: Record<ChartRenderMode, NivoMargin>` puis la résoudre via `resolveMargin()` avec le mode lu par `useChartRenderMode()`.

### `ChartRenderMode` — les 3 modes

Défini dans [src/lib/chartMargins.ts](../src/lib/chartMargins.ts) :

| Mode | Quand | Provider | Effet typique |
|---|---|---|---|
| `'dashboard'` | Affichage normal sur la page territoire (défaut) | aucun (lu depuis le store) | Marges compactes pour la grille |
| `'export-fullscreen'` | Modal `ChartFullscreenDialog` ouvert | Provider local autour du dialog | Marges étendues pour lecture grand écran |
| `'export-capture'` | Capture en cours pour PDF / image | flag posé via `setChartRenderMode('export-capture')` dans `exportUtils.ts` / `ChartExportButton.tsx` | Marges optimisées pour le rendu hors-DOM (axes/légendes lisibles dans la capture) |

### Pattern obligatoire — déclaration des marges

```tsx
// src/components/dashboards/MonGraphique.tsx
'use client'
import type { ChartRenderMode, NivoMargin } from '@/lib/chartMargins'
import { resolveMargin } from '@/lib/chartMargins'
import { useChartRenderMode } from '@/contexts/ChartRenderContext'

const MON_GRAPHIQUE_MARGINS: Record<ChartRenderMode, NivoMargin> = {
  'dashboard':         { top: 20, right: 20, bottom: 60, left: 60 },
  'export-fullscreen': { top: 40, right: 40, bottom: 80, left: 80 },
  'export-capture':    { top: 40, right: 40, bottom: 80, left: 80 },
}

export default function MonGraphique({ codeZone }: { codeZone: string }) {
  const { mode } = useChartRenderMode()
  const margin = resolveMargin(MON_GRAPHIQUE_MARGINS, mode)
  return <ResponsiveBar margin={margin} ... />
}
```

### `useChartRenderMode()` — lecture du mode

Hook exporté par [src/contexts/ChartRenderContext.tsx](../src/contexts/ChartRenderContext.tsx) :

```tsx
const { mode } = useChartRenderMode()
```

Logique de résolution :
- Si un `ChartRenderProvider` local englobe le composant (cas du `ChartFullscreenDialog`), son `mode` prend la priorité.
- Sinon, le mode est lu depuis le store Zustand (`useAppStore.chartRenderMode`).
- Pas de Provider requis pour le mode `'dashboard'` standard — c'est le défaut.

### `resolveMargin()` — composition

Signature ([src/lib/chartMargins.ts](../src/lib/chartMargins.ts)) :

```ts
function resolveMargin(
  componentMargins: Record<ChartRenderMode, NivoMargin>,
  mode: ChartRenderMode,
  dynamicOverrides?: Omit<Partial<NivoMargin>, 'top'>  // top non-overrideable
): NivoMargin
```

Le 3ᵉ paramètre permet d'ajuster `right`/`bottom`/`left` à la volée (ex: marge gauche dynamique selon la longueur des labels Y) tout en conservant un `top` constant pour ne pas casser l'alignement du titre du `ChartCard`.

### Mode `'export-capture'` — déclenchement

La capture export (PDF / image) repose sur un double `requestAnimationFrame` après bascule vers `'export-capture'` pour laisser Nivo recalculer les axes :

```ts
// extrait simplifié (cf. exportUtils.ts / ChartExportButton.tsx)
useAppStore.getState().setChartRenderMode('export-capture')
requestAnimationFrame(() => requestAnimationFrame(async () => {
  const dataUrl = await captureNode(ref.current)
  useAppStore.getState().setChartRenderMode('dashboard')
  // ...
}))
```

> Conformité au 2026-04-30 : **31 / 31 dashboards** respectent le pattern (audit du refactor v0.1.0). Pas d'exception tolérée — toute nouvelle visualisation doit passer par `_MARGINS` + `resolveMargin()`.

---

### Rappel de la règle

Ne jamais hardcoder de valeur `margin` dans un composant `src/components/dashboards/*.tsx`. Toutes les marges sont définies par composant dans une constante `{NOM}_MARGINS: Record<ChartRenderMode, NivoMargin>` et résolues via `resolveMargin()` de `src/lib/chartMargins.ts`. Le mode courant est lu par `useChartRenderMode()` depuis `src/contexts/ChartRenderContext.tsx`. Le mode `dashboard` est le défaut (aucun Provider requis dans ZoneDashboards). Seul `ChartFullscreenDialog` wrappe dans un Provider local (`export-fullscreen`). La capture export est déclenchée par `setChartRenderMode('export-capture')` + double `requestAnimationFrame` dans les utilitaires d'export (`exportUtils.ts`, `ChartExportButton.tsx`).

## 6. Pattern highlight-filter

Le highlight-filter affiche toutes les séries mais grise les non-sélectionnées, contrairement au filtre pur qui exclut les données.

### Les 3 étapes

**Étape 1 — Ignorer le propre filtre pour le calcul des données**

```tsx
const filtersWithoutFamille: FilterState = { ...filters, selectedFamille: null }
const obsFiltered = filterObservations(commune.observations, speciesData, filtersWithoutFamille)
```

Sans cette étape, activer le filtre réduirait les données et le graphique deviendrait vide ou inutile.

**Étape 2 — `applyFilterEvent` dans le handler de clic**

```tsx
onClick={({ id }) => {
  applyFilterEvent({
    filterKey: 'selectedFamille',
    value: String(id),
    source: 'AreaBumpFamilles',
  })
}}
```

`applyFilterEvent` fait un toggle intelligent : si la valeur est déjà dans le filtre, elle la retire. Sinon elle l'ajoute (multi-sélection). Ne jamais appeler `setFilter` directement.

**Étape 3 — Grisage avec `#d1d5db`**

```tsx
const GRAY_COLOR = '#d1d5db'

const colors = useMemo(() => {
  if (!isHighlighting) return stableColors
  return seriesNames.map((name, i) => {
    if (!isValueInFilter(filters.selectedFamille, name)) return GRAY_COLOR
    return stableColors[i] || GRAY_COLOR
  })
}, [isHighlighting, filters.selectedFamille, seriesNames, stableColors])
```

La constante `GRAY_COLOR = '#d1d5db'` est redéfinie dans chaque fichier composant (pas d'import global).

### Tester la présence dans un filtre multi-valeur

```tsx
import { isValueInFilter } from '../../utils/filterHelpers'

isValueInFilter(filters.selectedRedListCategory, datum.id as string)
```

`isValueInFilter` gère à la fois les filtres scalaires (`string | number | null`) et les filtres tableaux (`string[] | number[]`).

---

## 7. Pattern `component: null`

Certaines entrées du `STATS_REGISTRY` ont `component: null`. Cela signifie que le rendu est **externalisé** hors de la grille principale de `ZoneDashboards`.

```ts
{
  key: 'kpiCards',
  component: null,  // rendu externalisé — HORS componentMap, HORS dashboardStats
  ...
}
```

Les composants avec `component: null` :
- **`kpiCards`** — rendu directement dans `ZoneDashboards` en bandeau au-dessus de la grille, hors `ChartCard`
- **`listePatrimoniale`** — rendu dans `TerritoirePageClient.tsx`
- **`listeEspeces`** — rendu dans `TerritoirePageClient.tsx`
- **`cartePointages`** — rendu dans `MapChartCard` (composant dédié, hors grille)

**Conséquence dans `ZoneDashboards`** : le filtre `s.component !== null` dans `dashboardStats` exclut ces entrées de la boucle de rendu de la grille :

```ts
const dashboardStats = statsOrder
  .map(key => STATS_REGISTRY.find(s => s.key === key))
  .filter((s): s is typeof STATS_REGISTRY[number] => s !== undefined && s.component !== null)
```

**Quand utiliser `component: null`** : pour tout composant qui ne s'insère pas dans un `ChartCard` standard (pas de barre d'outils d'export, pas de `min-h`, rendu structurellement différent).

---

## 8. Chargement lazy indépendant (AbortController)

Certains composants chargent leurs données depuis une API dédiée et non depuis le store Zustand (ex: `CalendarObservations` qui a son propre endpoint). Ces composants doivent gérer les requêtes annulables.

```tsx
const abortRef = useRef<AbortController | null>(null)

useEffect(() => {
  if (!codeZone || !activeTerritoireType) return

  abortRef.current?.abort()               // annule la requête précédente
  const controller = new AbortController()
  abortRef.current = controller
  setLoading(true)

  loadTerritoireCalendar(activeTerritoireType, codeZone, metric, controller.signal)
    .then(result => {
      if (!controller.signal.aborted) {   // guard : ignorer si annulée
        setData(result)
        setLoading(false)
      }
    })
    .catch(err => {
      if (!controller.signal.aborted) {
        setData([])
        setLoading(false)
      }
    })

  return () => controller.abort()         // cleanup au démontage
}, [codeZone, activeTerritoireType, metric])
```

**Null guard initial** — pour éviter un flash de contenu vide avant le premier chargement, initialiser l'état à `null` (pas `[]`) et ne rien rendre tant que `null` :

```tsx
const [rawData, setRawData] = useState<TopSpeciesItem[] | null>(null)

if (rawData === null) return null         // pas de flash, pas de NoDataAnimation prématurée
if (rawData.length === 0) return <NoDataAnimation ... />
```

Ce pattern est utilisé dans `TopEspecesBar` pour distinguer "chargement en cours" (null) de "données vides" (tableau vide).
