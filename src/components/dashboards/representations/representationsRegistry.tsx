// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

import React from 'react'
import { Network, ListTree, Rows3, Sun, LayoutGrid, Sparkles, Radar } from 'lucide-react'
import { REPRESENTATION_ZOOM, type RepresentationId } from '@/lib/representationsCatalog'
import type { RepresentationProps } from './types'
import TaxoTreeTable from './TaxoTreeTable'
import TreeRepresentation from './TreeRepresentation'
import IcicleRepresentation from './IcicleRepresentation'
import SunburstRepresentation from './SunburstRepresentation'
import TreemapRepresentation from './TreemapRepresentation'
import GalaxieRepresentation from './GalaxieRepresentation'
import RadialTreeRepresentation from './RadialTreeRepresentation'
// Point de vérité unique des textes d'affordance (26-7) — la phrase de geste n'est PAS recopiée ici.
import type { GesteVue } from './gestureAffordance'

/**
 * Epic 23 (story 23-3) — registre COMPOSANT des représentations : la moitié « COMPOSANTS » de
 * l'axe INV-B (l'autre, « métadonnées/résolveur », est `src/lib/representationsCatalog.ts`, PUR).
 * Ce fichier importe React ⇒ il est consommé UNIQUEMENT par le container/menu `/especes`, JAMAIS
 * par un résolveur serveur ni par `page.tsx` (qui n'a besoin que du catalogue pur).
 *
 * ⚠️ **Couverture d'union FORCÉE À LA COMPILE.** Le type `Record<RepresentationId, …>` oblige
 * TOUT id de l'union `RepresentationId` à avoir une entrée : ajouter un id à l'union (ex. `'icicle'`
 * en 23-5) sans son entrée ici = **build cassé**. C'est la *forcing function* qui garantit qu'aucune
 * représentation ne peut exister sans son composant — et zéro entrée morte (anti dead-export,
 * audit 23-0 §F : l'union ne porte que les ids CONSTRUCTIBLES aujourd'hui).
 */
export interface RepresentationEntry {
  id: RepresentationId
  /** Nom court affiché sous l'icône (§P6 : icône + verbe TOUJOURS, nom savant jamais seul). */
  label: string
  /** Verbe d'action (Parcourir / Explorer…) — l'affordance parlée du menu (§P6). */
  verb: string
  /**
   * Phrase « à quoi ça sert » (§P5, story 23-4) — le JOB de la représentation, affiché sous
   * son nom dans le composeur admin. CONSOMMÉ par `ArbreVivantComposer` (donc PAS un dead-export,
   * cf. rejet audit 23-0 §F) ; optionnel pour rester rétrocompatible avec la couverture d'union.
   */
  description?: string
  /**
   * Story `backlog-smartphone-9` (D9-4) : le geste que la vue ANNONCE, sur la ligne « comment s'en
   * servir » qui suit `description` : `exploration`, `zoom`, ou `null` (aucune ligne). Il DÉSIGNE
   * une phrase de `gestureAffordance.ts` (`phraseDeGeste`), qui choisit la variante souris ou doigt
   * selon le geste d'ouverture ; aucune phrase de geste n'est écrite dans ce fichier.
   * ⚠️ REQUIS : la 8ᵉ représentation ne compile pas tant que son auteur n'a pas répondu.
   */
  gesteVue: GesteVue | null
  /** Icône du menu — `React.FC<{ className?: string }>` (les icônes lucide honorent `className`). */
  icon: React.FC<{ className?: string }>
  /** Moteur de rendu — informatif (le host ne `switch` JAMAIS dessus, INV-A). */
  engine: 'nivo' | 'd3' | 'dom'
  /** `true` si cette repr EST le backbone a11y (la table). Purement descriptif. */
  a11yPrimary?: boolean
  /**
   * `true` si cette repr monte un `PanZoomViewport` (molette = zoom, glisser = pan).
   *
   * ⚠️ **REQUIS, pas optionnel** — c'est l'extension de la forcing function d'union : la 8ᵉ
   * représentation ne compile pas tant que son auteur n'a pas répondu. C'est ce champ que la garde
   * de parité oppose au grep `PanZoomViewport` du fichier source (AC7, sens 2).
   */
  zoomable: boolean
  /** `true` si le `×N` de la pilule est fidèle au geste sur cette repr (cf. `REPRESENTATION_ZOOM`). */
  zoomIndicator: boolean
  /** Composant contract-native (`RepresentationProps`). Pour `tree`, extras optionnels (repli). */
  component: React.ComponentType<RepresentationProps>
}

/**
 * Le catalogue de composants. Labels/verbes issus du §P6 (icône + verbe, pas de labels de groupe).
 * - `table` → backbone a11y (`role="tree"` DOM), contract-native pure (23-2).
 * - `tree`  → dendrogramme legacy enveloppé par `TreeRepresentation` (repli documenté, Dev Notes).
 *
 * ⚠️ **`...REPRESENTATION_ZOOM.<id>` est un SPREAD, jamais deux booléens re-tapés** (story
 * `backlog-pilule-zoom-encre-et-parite-zoomables`). La vérité vit dans le catalogue PUR, seul
 * consommable par `zoomLimits.ts` (lu en SSR par `page.tsx`, cf. INV-B). La re-saisir ici créerait
 * exactement la seconde source que cette story a supprimée côté 26-15 : deux valeurs qui coïncident
 * jusqu'au jour où l'une bouge — et la divergence est MUETTE (une repr zoomable déclarée `false`
 * perd sa pilule, rien ne casse).
 *
 * ⛔ **Le spread ne rend PAS la faute impossible — il la rend visible, et c'est un TEST qui la tient**
 * (correction de revue adverse, 2026-08-01 : cette ligne affirmait l'inverse). Le spread est placé
 * AVANT les autres clés : re-taper `zoomable: true` n'importe où après lui l'écrase, et TypeScript
 * l'accepte sans un mot (les types coïncident). Le vrai verrou est
 * `__tests__/representationsRegistry.test.ts` §AC3, qui interdit **structurellement** toute valeur de
 * zoom re-tapée dans ce littéral — c'est le seul filet capable d'attraper une re-saisie *conforme*,
 * celle qui ne divergera que plus tard.
 */
export const REPRESENTATIONS_REGISTRY: Record<RepresentationId, RepresentationEntry> = {
  table: {
    id: 'table',
    ...REPRESENTATION_ZOOM.table,
    label: 'Tableau',
    verb: 'Parcourir',
    description: 'Liste hiérarchique navigable au clavier et au lecteur d’écran.',
    gesteVue: null,
    icon: ListTree,
    engine: 'dom',
    a11yPrimary: true,
    component: TaxoTreeTable,
  },
  tree: {
    id: 'tree',
    ...REPRESENTATION_ZOOM.tree,
    label: 'Arbre',
    verb: 'Explorer',
    description: 'Vue arborescente déroulante des groupes du vivant.',
    gesteVue: null,
    icon: Network,
    engine: 'nivo',
    // ⚠️ Ce `component` N'EST PAS exercé par le host aujourd'hui (repli legacy documenté) : le
    // host rend le slot `children` quand `repr === 'tree'`, et c'est le CONTAINER qui monte
    // `TreeRepresentation` avec ses extras hors contrat (loading/error/focusKey/onNodeSelect).
    // Rendre `tree` via ce champ compilerait (extras optionnels) mais PERDRAIT silencieusement
    // spinner, état d'erreur, focus-lignée et clic-nœud KPI — ne pas « simplifier » le host
    // sans re-câbler ces extras dans le contrat (candidat 23-6+). (code-review 23-3)
    component: TreeRepresentation,
  },
  icicle: {
    // Story 23-5 — 1ʳᵉ `d3.partition`. Contract-native (comme `table`), montée par le registre dans
    // la branche `ContractNativeVisible` du host SANS le re-toucher (preuve de robustesse INV-A).
    // Label PARLANT (§P6, INV-G) : « Empilement » décrit le visuel (rectangles empilés), le verbe
    // « Comparer » décrit le JOB (proportions de richesse) — honnête, jargon « Icicle » écarté.
    //
    // ⚠️ **Story 26-7 (D8) — le drill est LIVRÉ, pas différé.** Cette ligne disait « "Comparer" et
    // non "Forer" car le drill est différé » : faux depuis `backlog-especes-repr-polish`. Mais
    // ⛔ **le verbe ne bouge PAS pour autant** — INV-G impose un verbe DISTINCT par repr, les sept
    // sont pris (Parcourir · Explorer · Comparer · Rayonner · Juxtaposer · Contempler · Ramifier),
    // et `e2e/especes/representation-switch.spec.ts` les asserte nommément. On corrige le
    // COMMENTAIRE et la `description`, jamais le `verb` ni le `label`.
    id: 'icicle',
    ...REPRESENTATION_ZOOM.icicle,
    label: 'Empilement',
    verb: 'Comparer',
    // La ligne « comment » NOMME le geste de forage (26-7/AC-7g) : c'est le canal ACCESSIBLE de
    // l'affordance (le SVG est `aria-hidden`, curseur et tooltip sont muets pour l'AT). Rendue sous
    // la grille du menu (26-6), reliée par `aria-describedby`, au doigt ou à la souris
    // (`backlog-smartphone-9`, D9-4 : `gesteVue` désigne la phrase, on ne la recopie pas).
    description: 'Rectangles empilés du règne à la famille : comparer les proportions de richesse spécifique.',
    gesteVue: 'exploration',
    icon: Rows3,
    // `engine: 'd3'` = pure métadonnée (diagnostic/gouvernance dep) — le host ne `switch` JAMAIS
    // dessus (INV-A). `d3-hierarchy` uniquement (`d3-shape` interdit : arcs = sunburst suivant).
    engine: 'd3',
    component: IcicleRepresentation,
  },
  sunburst: {
    // Story 23-6 — 2ᵉ `d3.partition`, projection POLAIRE. Contract-native (comme `icicle`), montée
    // par le registre dans la branche `ContractNativeVisible` du host SANS le re-toucher (2ᵉ preuve
    // de robustesse INV-A) + réutilise `partitionLayout.ts` VERBATIM. Label PARLANT (§P6, INV-G) :
    // « Rayonnement » évoque le visuel radial, le verbe « Rayonner » l'affordance « poster » ;
    // jargon « Sunburst » écarté. JOB honnête = image radiale des proportions de richesse (pas de
    // « biodiversité » §P7).
    //
    // ⚠️ **Story 26-7 (D8) — le drill radial est LIVRÉ** (`backlog-especes-repr-polish`), ce
    // commentaire prétendait le contraire. ⛔ Le verbe reste « Rayonner » : INV-G (verbe distinct
    // par repr) + E2E qui l'asserte nommément. Commentaire et `description` corrigés, pas le `verb`.
    id: 'sunburst',
    ...REPRESENTATION_ZOOM.sunburst,
    label: 'Rayonnement',
    verb: 'Rayonner',
    // Canal ACCESSIBLE de l'affordance (26-7/AC-7g), rendu par 26-6, désigné ici par `gesteVue`.
    description: 'Anneaux concentriques du règne à la famille : ressentir les proportions de richesse spécifique (image radiale).',
    gesteVue: 'exploration',
    icon: Sun,
    // `engine: 'd3'` = pure métadonnée (le host ne `switch` JAMAIS dessus, INV-A). `d3-hierarchy`
    // (layout réutilisé) + arc hand-rollé `arcPath.ts` — `d3-shape` reste INTERDIT et ABSENT.
    engine: 'd3',
    component: SunburstRepresentation,
  },
  treemap: {
    // Story 23-7 — 1ʳᵉ repr d'un moteur ÉTRANGER à la famille `d3.partition` : `@nivo/treemap`
    // (pavage d'aires). Contract-native, montée par le registre dans la branche
    // `ContractNativeVisible` du host SANS le re-toucher. Label PARLANT (§P6, INV-G) : « Mosaïque »
    // décrit le visuel (carreaux imbriqués), le verbe « Juxtaposer » le JOB (comparer des aires à
    // plat, d'un coup d'œil) — DISTINCT de « Comparer » (icicle) et « Rayonner » (sunburst) ;
    // jargon « Treemap » écarté. Pas de « biodiversité » §P7.
    //
    // ⭐ **Story 26-9 — la Mosaïque a CHANGÉ DE MOTEUR** : `@nivo/treemap` → `d3.treemap` maison
    // (`treemapLayout.ts` + `TreemapChart.tsx`), et elle est devenue le 5ᵉ consommateur de
    // `PanZoomViewport`. La bascule `engine: 'nivo'` → `'d3'` est **la preuve d'INV-A prise à
    // l'envers** : le host ne `switch` JAMAIS sur `engine`, donc changer cette valeur ne doit RIEN
    // casser — si quelque chose casse, c'est INV-A qui était faux.
    //
    // ⛔ **`@nivo/treemap` reste dans `package.json`** : la Mosaïque n'en était pas le seul
    // consommateur (`TreemapTaxonomique.tsx`, `StatusTreemap.tsx` + leurs jumeaux `presentation/*`,
    // côté territoire). **Aucun gain de bundle à annoncer** — même erreur que l'AC-R6 amputée de 26-11.
    id: 'treemap',
    ...REPRESENTATION_ZOOM.treemap,
    label: 'Mosaïque',
    verb: 'Juxtaposer',
    // La ligne « comment » NOMME le geste, canal ACCESSIBLE de l'affordance (le SVG est
    // `aria-hidden`, curseur/tooltip/cluster sont muets pour l'AT). ⚠️ **ZOOM SEUL** : la Mosaïque
    // n'a aucun drill, lui donner `exploration` promettrait un double-clic inexistant.
    description: 'Carreaux imbriqués du règne à la famille : juxtaposer les aires de richesse spécifique d’un coup d’œil.',
    gesteVue: 'zoom',
    icon: LayoutGrid,
    // `engine: 'd3'` = pure métadonnée (le host ne `switch` JAMAIS dessus, INV-A). `d3-hierarchy`
    // seul (`treemap()`), déjà déclarée et déjà en production pour l'Empilement/le Rayonnement.
    engine: 'd3',
    component: TreemapRepresentation,
  },
  galaxie: {
    // Story 23-8 — 2ᵉ moteur ÉTRANGER à `d3.partition` (après le treemap) : `@nivo/network`, réseau
    // force-dirigé. Contract-native, montée par le registre dans la branche `ContractNativeVisible`
    // du host SANS le re-toucher (6ᵉ preuve de robustesse INV-A : un graphe FLAT `{nodes,links}` — la
    // forme la plus éloignée de l'arbre imbriqué — passe par la MÊME couture). DERNIÈRE repr de la
    // palette v1. Label HONNÊTE (§D3, INV-G) : « Galaxie » évoque le nuage d'astres reliés, le verbe
    // « Contempler » dit le JOB VRAI (ressentir le foisonnement, kiosque musée) SANS mentir sur ce
    // que la viz sert mal (naviguer finement — l'étude d'usabilité classe le réseau force-dirigé au
    // plus bas pour « trouver CE taxon »). Verbe DISTINCT des 5 autres (Explorer/Parcourir/Comparer/
    // Rayonner/Juxtaposer). Statut DÉCO honnêtement étiqueté dans la `description`. Pas de
    // « biodiversité »/« analyser » (§P7). Reduced-motion FIGÉE (risque vestibulaire, cf. composant).
    id: 'galaxie',
    ...REPRESENTATION_ZOOM.galaxie,
    label: 'Galaxie',
    verb: 'Contempler',
    description: 'Nuage d’astres reliés du règne à la classe : contempler le foisonnement du vivant (vue d’ambiance, pas de navigation fine).',
    gesteVue: null,
    icon: Sparkles,
    // `engine: 'nivo'` = pure métadonnée (le host ne `switch` JAMAIS dessus, INV-A). Moteur
    // `@nivo/network` DÉJÀ dep (galaxie territoire) → aucune dépendance npm neuve.
    engine: 'nivo',
    component: GalaxieRepresentation,
  },
  radial: {
    // Story 26-11 (ADR-26-15/26-19) — **7ᵉ** représentation, et la 1ʳᵉ AJOUTÉE après la clôture de
    // la palette v1. Contract-native, montée par le registre dans la branche `ContractNativeVisible`
    // du host SANS le re-toucher : `RepresentationHost.tsx` est ABSENT du diff de la story, ce qui
    // en fait la 7ᵉ preuve de robustesse d'INV-A.
    //
    // ⛔ **`id: 'radial'` est STABLE DÈS LE 1ᵉʳ DÉPLOIEMENT** — c'est le segment `?repr=` d'un lien
    // partageable. Réserve consignée (« trop proche de `sunburst`, dont le libellé est
    // *Rayonnement* » ; la proposition était `arborescence`) : arbitrée par le porteur en faveur de
    // `radial`, décision prise AVANT l'écriture de cette entrée comme l'exigeait D12.
    //
    // ⚠️ **Le verbe FRANCHIT consciemment INV-G, et le franchissement est écrit, pas caché.** Les 6
    // verbes existants sont *Parcourir · Explorer · Comparer · Rayonner · Juxtaposer · Contempler* ;
    // le registre est le test de doublon que le projet s'est donné, et « Ramifier » ne l'a pas passé
    // à l'unanimité (deux relecteurs y voient « un nom savant déguisé en verbe », §P6/INV-G voulant
    // un verbe qui décrit le JOB ; ils divergent sur l'emplacement du doublon, l'Arbre ou la
    // Galaxie, pas sur son existence). Tranché par le porteur, **à titre provisoire**,
    // avec révision à la revue navigateur d'AC-R10. Le verbe n'étant PAS l'id de routage, le changer
    // avant mise en ligne ne casse aucun lien.
    //
    // Label « Couronne » = le VISUEL (convention du registre : label = ce qu'on voit, verbe = le
    // job), distinct des 6 autres. Pas de « biodiversité » (§P7).
    id: 'radial',
    ...REPRESENTATION_ZOOM.radial,
    label: 'Couronne',
    verb: 'Ramifier',
    // Story `backlog-especes-vue-derivee-du-filtre-2` (T6) : la Couronne ne DÉPLIE plus une branche
    // au milieu d'un squelette (option B abrogée), elle se re-roote comme l'Empilement et le
    // Rayonnement. Sa description suit leur modèle, geste de forage compris (canal ACCESSIBLE).
    description: 'Arborescence rayonnante du règne à la famille : suivre la ramification du vivant.',
    gesteVue: 'exploration',
    icon: Radar,
    // `engine: 'd3'` = pure métadonnée (le host ne `switch` JAMAIS dessus, INV-A). `d3-hierarchy`
    // SEUL (déjà déclarée, déjà en production dans `treeReposition.ts`) : le lien de Bézier est
    // hand-rollé, `d3-shape`/`d3-selection`/`d3-scale`/`d3-path` restent INTERDITS et ABSENTS des
    // imports — ⚠️ ils sont pourtant PRÉSENTS dans `node_modules`, tirés transitivement par Nivo,
    // donc un import fautif COMPILERAIT (AC-R6 se prouve sur `package.json` + grep, jamais sur
    // `node_modules`).
    engine: 'd3',
    component: RadialTreeRepresentation,
  },
}
