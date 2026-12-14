// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

'use client'

// etiquette-tactile-exempt: accueil Espèce, hors des deux mondes de la story backlog-smartphone-11 ; ses gestes relèvent de la story backlog-smartphone-9
import React, { useCallback, useMemo } from 'react'
import { ResponsiveNetwork, type ComputedNode } from '@nivo/network'
import type { RepresentationProps, SupraCoord } from './types'
import { NOEUD_ETEINT_TOOLTIP, arbreDeSource, etatNoeud, libelleComptesNoeud } from '@/lib/especes/arbreFiltre'
import { ETEINT_COULEUR, ETEINT_OPACITY } from '@/lib/especes/segmentPaint'
import { buildPartition, colorForNode } from '@/lib/especes/partitionLayout'
import { taxoTreeToNetwork, type GalaxieNode } from '@/lib/especes/galaxieAdapter'
import { SEGMENT_STROKE_WIDTH, SEGMENT_STROKE_DARKEN } from '@/lib/especes/segmentStroke'
import RepresentationFrame from './RepresentationFrame'
import RepresentationTooltip from './RepresentationTooltip'
import { usePrefersReducedMotion } from '@/hooks/usePrefersReducedMotion'
import { useChartRamp } from '@/hooks/useChartRamp'
import { useReglagesArbre } from '@/components/ReglagesArbreProvider'
import { useChartRenderMode } from '@/contexts/ChartRenderContext'
import { resolveMargin, ESPECES_GALAXIE_MARGINS } from '@/lib/chartMargins'
import { DashboardErrorBoundary } from '@/components/ErrorBoundary'
import { hexToRgb } from '@/utils/colors'
import { surEntreeDatum, surSortieDatum, type EvenementDatum } from '@/lib/charts/curseurGraphique'

/**
 * Epic 23 (story 23-8) — représentation GALAXIE de l'arbre du vivant : un réseau force-dirigé
 * (`@nivo/network`) où chaque astre est un taxon (nœud dont le RAYON est ∝ à la richesse spécifique
 * `COUNT(DISTINCT cd_ref_sp)`), relié à son parent, coloré PAR CLASSE (la MÊME teinte que l'icicle/le
 * sunburst/le treemap/le dendrogramme — « le bleu des oiseaux est le même partout »). Statut
 * **décoratif HONNÊTEMENT étiqueté** (§D3) : le JOB est « contempler/ressentir le foisonnement »
 * (kiosque musée), PAS naviguer finement (l'étude d'usabilité classe le réseau force-dirigé au plus
 * bas pour « trouver CE taxon » — d'où le backbone table qui porte l'a11y et la tâche réelle).
 *
 * **6ᵉ et DERNIÈRE repr de la palette v1 = 2ᵉ moteur Nivo étranger (après le treemap 23-7)** : elle
 * se monte via `REPRESENTATIONS_REGISTRY['galaxie'].component` dans la branche `ContractNativeVisible`
 * du host SANS le re-toucher (6ᵉ preuve de robustesse INV-A — une forme de données RADICALEMENT
 * différente, graphe FLAT `{nodes,links}` vs arbre imbriqué, passe par la MÊME couture de registre).
 * Elle RÉUTILISE le moteur `@nivo/network` (déjà dep, galaxie territoire `NetworkGalaxie`) — PAS le
 * conteneur territoire, store-couplé (`useAppStore`/`filterObservations`/`nb_obs`/comparaison), que
 * INV-A interdit d'importer ici (Option A : moteur direct + wrapper dédié). Le data-adapter pur
 * `taxoTreeToNetwork` aplatit `buildTaxoTree` en `{nodes,links}` à ids uniques ; `partitionLayout`
 * n'est réutilisé qu'en **LECTURE** pour la couleur par classe (jamais pour la géométrie, `d3-force`
 * la calcule).
 *
 * Contract-native, **supra only** : `onNavigateSpecies` câblé mais NO-OP (nœuds = taxa supra, aucune
 * espèce). Métrique = `cd_ref_sp` (INV-F), wording « espèces observées », JAMAIS « biodiversité »/
 * « observations » (§P7). Cross-filter câblé en MIROIR STRICT (clic astre → `onFilterNode` toggle,
 * `activeSelection` → highlight, hover → `onHover`) — « décoratif » qualifie l'ESTHÉTIQUE, pas la
 * désactivation de l'interaction (parité d'action clavier via la table).
 *
 * **AC SIGNATURE — reduced-motion FIGÉE (risque VESTIBULAIRE RGAA, §P8).** Sous
 * `prefers-reduced-motion`, `animate={false}` : `@nivo/network` calcule un layout STATIQUE via
 * `forceSimulation(...).stop()` + `tick(iterations)` (aucune boucle perpétuelle), puis react-spring
 * pose les astres à leurs positions finales SANS transition (`immediate: !animate`) ⇒ galaxie
 * immobile, zéro pixel qui bouge seul (auto-motion perpétuel = risque vestibulaire WCAG 2.2.2/2.3.3).
 *
 * a11y (§P8, INV-C) : le SVG Nivo est masqué de l'AT **au niveau host** (`aria-hidden` sur le
 * conteneur de la repr visible non-table) ; l'a11y est déléguée au backbone `role="tree"` (table,
 * montée inconditionnellement) — la galaxie est une FAÇADE. Rendu sous `<DashboardErrorBoundary>`.
 *
 * **Nuance vs icicle/sunburst** : la galaxie EST un chart Nivo `dashboards/*` ⇒ elle PORTE des
 * `*_MARGINS` (`ESPECES_GALAXIE_MARGINS`, `docs/nivo-patterns.md`), comme le treemap.
 *
 * ──────────────────────────────────────────────────────────────────────────────────────────────
 * **Story 26-6 / ADR-26-19 — LE CONTRAT DE CETTE REPRÉSENTATION, ÉCRIT NOIR SUR BLANC.**
 *
 * *La Galaxie fait RESSENTIR, la Couronne fait EXPLORER.* La répartition des rôles est une décision,
 * pas un renoncement : depuis que le radial (`RadialTreeRepresentation`, 26-11) porte l'exploration
 * — labels, dépliage de branche, pan/zoom — cette repr n'a plus à les couvrir. Elle reste une **vue
 * d'ambiance bornée à la CLASSE** (`DEFAULT_MAX_LEVEL = 3` dans `galaxieAdapter.ts`).
 *
 * ⛔ **Trois choses ne s'ajoutent PAS ici, et leur absence n'est pas un manque** — quiconque les
 * ajoute sort du périmètre (AC17) :
 *  · **aucun label** — `@nivo/network` n'en rend aucun, et un nuage de ~41 astres étiquetés est un
 *    hairball ; les noms se lisent au survol (tooltip) et dans le backbone table ;
 *  · **aucun dépliage d'ordre/famille** — ces rangs **n'existent pas** dans le graphe (bornage
 *    assumé, leur richesse REMONTE dans l'astre-classe) ; les déplier, c'est la Couronne ;
 *  · **aucun pan/zoom** — pas de `PanZoomViewport`, donc pas de `computeFitWhole` : l'occupation du
 *    cadre se règle par les 4 constantes de force ci-dessous et **se constate en capture**, elle ne
 *    se garantit pas par construction (le layout `d3-force` est stochastique et interne à Nivo).
 *
 * ✅ **Ce qui EST là, en revanche, et qui n'était écrit nulle part — le CROSS-FILTER est complet.**
 * Ce n'est pas un demi-outil : clic sur un astre → `onFilterNode(SupraCoord)` en **toggle**
 * (re-cliquer l'astre actif rend `null`) ; le hub `Vivant` (level 0) et le bucket `Inconnu` sont
 * **non cliquables** ; `onNavigateSpecies` n'est **jamais** émis (les nœuds sont des taxa supra, pas
 * des espèces) ; la sélection agrandit son astre et estompe les autres. La même affordance est
 * annoncée au visiteur par la `description` du registre, désormais RENDUE dans le sélecteur (AC15).
 * ──────────────────────────────────────────────────────────────────────────────────────────────
 */

/** Plancher de hauteur du cadre — anti-effondrement (miroir `TREEMAP_MIN_HEIGHT`). */
const GALAXIE_MIN_HEIGHT = 320

/** Rayons des astres (px), normalisés sur la richesse `cd_ref_sp` — calés sur la galaxie territoire. */
const MIN_NODE_RADIUS = 6
const MAX_NODE_RADIUS = 22
/** Rayon FIXE du hub `Vivant` (non filtrable) — grand astre central, hors domaine de normalisation
 *  (sa richesse = total dominant écraserait le gradient des autres). Miroir des nœuds-groupe territoire. */
const ROOT_RADIUS = MAX_NODE_RADIUS + 6
/** Agrandissement de l'astre cross-filtré (`activeSelection`) — highlight NEUF (absent de la galaxie territoire). */
const ACTIVE_SCALE = 1.35

/**
 * Paramètres de la simulation `d3-force` — LITTÉRAUX LOCAUX à la galaxie ESPÈCES (aucun import
 * territoire : les tuner ne touche QUE cette repr). Recalibrés (story backlog-especes-repr-polish,
 * Commit 8) pour le réseau borné `Vivant→règne→phylum→classe` (~40 nœuds, `DEFAULT_MAX_LEVEL=3`) :
 *  - `LINK_DISTANCE` 55→68 : bras plus longs, la descendance s'éloigne du hub (centre de masse lisible) ;
 *  - `REPULSIVITY` 12→24 : les classes se repoussent en bras distincts (fin de la pelote centrale) ;
 *  - `CENTERING_STRENGTH` 0.5→0.32 : moins de rappel au centre → remplit 70-90 % du cadre (un rappel
 *    fort donnait un « timbre-poste ») ;
 *  - `ITERATIONS` 120→150 : se pose proprement en ~1-2 s sans traîner.
 */
const GALAXIE_LINK_DISTANCE = 68
const GALAXIE_REPULSIVITY = 24
const GALAXIE_ITERATIONS = 150
const GALAXIE_CENTERING_STRENGTH = 0.32

/**
 * **Opacité des liens au repos (story 26-6, AC14).**
 *
 * ⚠️ **Remplace un voile `rgba(80,80,80,0.18)` + `linkBlendMode="multiply"`, et le remplacement est
 * une correction de FOND, pas un goût.** Deux défauts distincts vivaient dans ces deux lignes :
 *  1. *le gris* — une couleur neutre unique pour ~40 arêtes ne dessine pas un réseau, elle dessine
 *     une trame. À 0,18 d'alpha, le résultat mesuré était « une bouillie grise » (ADR-26-19) ;
 *  2. *`multiply`* — le blend MULTIPLIE le lien par le fond, et le fond est une **entrée tenant**
 *     (`admin_config['theme'].background_ramp`). Sur un `background_ramp` sombre, les liens
 *     **disparaissaient** : aucune erreur, aucun test rouge, un observatoire cassé chez lui seul.
 *     C'est la figure exacte du bug multi-tenant silencieux — d'où `linkBlendMode="normal"`, qui
 *     DÉCOUPLE, et une couleur explicite plutôt qu'un effet de composition.
 *
 * ⭐ **La valeur 0,55 n'est pas tranchée à l'œil : c'est le `LINK_OPACITY` de la Couronne**
 * (`RadialTreeChart.tsx`, story 26-11 / ADR-26-17) — la seule autre représentation qui dessine des
 * arêtes teintées par leur branche. Même problème, même réponse : deux reprs qui répondent
 * différemment à la même question, ce serait la divergence que 26-2 a fermée sur les contours.
 *
 * ⛔ Le littéral est dupliqué **sciemment** et non par négligence : 26-11 est encore en revue au
 * moment de cette story, et étendre son diff pour extraire une constante partagée mélangerait deux
 * revues. La mutualisation est un item de `deferred-work.md` — pas un oubli.
 */
const GALAXIE_LINK_OPACITY = 0.55
/**
 * Facteur appliqué à l'opacité des liens **non actifs** quand une sélection cross-filter est présente.
 *
 * ⚠️ **L'estompage des liens passe par l'ALPHA, jamais par `dimHex`** — et c'est délibéré :
 * `dimHex` mélange vers le BLANC, donc sur un fond tenant sombre il *augmente* le contraste au lieu
 * de le réduire (limite connue, consignée par le §D8 de la story et hors périmètre ici). Baisser
 * l'alpha rapproche le trait du fond **quel qu'il soit** — la même exigence de découplage que ci-dessus.
 */
const GALAXIE_LINK_DIM_FACTOR = 0.4

/** Facteur d'estompage (blend vers le clair) des astres NON actifs quand une sélection est présente —
 *  recopié du treemap (Option A : helper pur recopié, zéro fichier territoire touché). Rend un HEX. */
const DIM_MIX = 0.55
function dimHex(hex: string): string {
  const { r, g, b } = hexToRgb(hex)
  const mix = (c: number) => Math.round(c + (255 - c) * DIM_MIX)
  const h = (c: number) => mix(c).toString(16).padStart(2, '0')
  return `#${h(r)}${h(g)}${h(b)}`
}

/** Un hex + une opacité → `rgba(…)`. Sert aux LIENS uniquement (les astres sont opaques). */
function rgbaFromHex(hex: string, alpha: number): string {
  const { r, g, b } = hexToRgb(hex)
  return `rgba(${r}, ${g}, ${b}, ${alpha})`
}

/** L'astre est-il la sélection cross-filter courante ? (name-based, même identité que la table.) */
function isActiveNode(n: GalaxieNode, activeSelection: SupraCoord | null): boolean {
  return !!activeSelection && n.rang === activeSelection.rang && n.lbNom === activeSelection.lbNom
}

/** Tooltip natif Nivo → délègue au composant PARTAGÉ opaque `RepresentationTooltip` (story
 *  repr-polish Commit 4). `richness` = `COUNT(DISTINCT cd_ref_sp)` agrégée (INV-F) ; `node.color` =
 *  couleur d'astre (pastille cohérente). PAS le tooltip territoire (`unit="observations"`, hint « filtrer »). */
function GalaxieTooltip({ node, groupes }: { node: ComputedNode<GalaxieNode>; groupes?: ReadonlyMap<string, string> }) {
  return (
    <RepresentationTooltip
      name={node.data.lbNom}
      rang={node.data.rang}
      isUnknown={node.data.isUnknown}
      count={node.data.richness}
      comptes={libelleComptesNoeud(node.data)}
      // Story `backlog-arbre-couleurs-2` (D2-6) : même clé que les quatre autres hôtes.
      groupe={node.data.rang ? groupes?.get(`${node.data.rang}:${node.data.lbNom}`) : undefined}
      color={node.color}
      // Story `backlog-filtres-especes-10` (AC6) : dit pourquoi le clic ne fait rien.
      hint={etatNoeud(node.data) === 'eteint' ? NOEUD_ETEINT_TOOLTIP : undefined}
    />
  )
}


/**
 * Un astre qui filtre au clic : ni le hub `Vivant` (level 0), ni le bucket `Inconnu`, ni un astre
 * éteint par les filtres (AC6). Le prédicat du clic et du curseur (backlog-cliquables-4).
 */
function astreCliquable(d: GalaxieNode): boolean {
  return d.level >= 1 && !d.isUnknown && !!d.rang && etatNoeud(d) !== 'eteint'
}

export default function GalaxieRepresentation({
  source,
  activeSelection,
  onFilterNode,
  onNavigateSpecies: _onNavigateSpecies, // câblé no-op : galaxie = supra only (nœuds = taxa supra)
  onHover,
}: RepresentationProps) {
  const prefersReducedMotion = usePrefersReducedMotion()
  const ramp = useChartRamp()
  // Story `backlog-arbre-couleurs-3` (D3-8) : réglages de couleur de l'arbre, posés par le layout.
  const reglages = useReglagesArbre()
  const { mode } = useChartRenderMode()

  // DATA-ADAPTER partagé : MÊME hiérarchie que le dendrogramme/table/icicle/sunburst/treemap. Import
  // depuis les modules PURS (jamais depuis TreeTaxonomique). Trois dérivations mémoïsées :
  //  - `data`     : graphe FLAT `{nodes,links}` borné (`taxoTreeToNetwork`) ;
  //  - `colorMap` : couleur PAR CLASSE via `buildPartition` + `colorForNode` en LECTURE (cohérence
  //    cross-repr — « le bleu des oiseaux est le même partout », §P6 ; `partitionLayout` NON touché) ;
  //  - `radiusScale` : min/max de richesse SUR LES NŒUDS NON-RACINE (le hub Vivant a un rayon fixe,
  //    sinon sa richesse dominante compresserait tout le gradient à ~MIN).
  const { data, colorMap, linkColorMap, radiusScale } = useMemo(() => {
    // Story `backlog-filtres-especes-10` : `arbreDeSource` (annoté, élagué en mode retirer ; les index
    // de teinte de l'arbre complet y sont figés, donc `buildPartition` ci-dessous garde les couleurs).
    const root = arbreDeSource(source)
    const network = taxoTreeToNetwork(root)
    const cmap = new Map<string, string>()
    // Second index, MÊME clé, MÊME helper, autre RÔLE (26-6/AC14) : le rôle `'link'` rend la teinte
    // de la branche plus sombre et plus saturée — parce qu'une couleur portée par un trait fin
    // translucide est perçue beaucoup plus faiblement que la même sur une surface pleine
    // (ADR-26-17). Ce n'est PAS une règle de couleur locale : la teinte reste celle de `colorForNode`,
    // seules clarté et chroma bougent, et c'est la fonction partagée qui les calcule.
    const lmap = new Map<string, string>()
    if (root)
      for (const p of buildPartition(root, { reglages })) {
        const cle = `${p.coord.rang}:${p.name}`
        cmap.set(cle, colorForNode(p, ramp, 'fill', reglages))
        lmap.set(cle, colorForNode(p, ramp, 'link', reglages))
      }
    const richnesses = network.nodes.filter((n) => n.level > 0).map((n) => n.richness)
    const maxR = richnesses.length ? Math.max(...richnesses) : 1
    const minR = richnesses.length ? Math.min(...richnesses) : 0
    return { data: network, colorMap: cmap, linkColorMap: lmap, radiusScale: { minR, maxR } }
  }, [source, ramp, reglages])

  // Story `backlog-arbre-couleurs-2` (D2-6) : l'infobulle lit le groupe INPN de la source. Nivo
  // ne passe au composant que le nœud : la table des groupes entre par fermeture, recréée seulement
  // quand elle change (jamais au survol).
  const groupes = source.groupeParNoeud
  const tooltipAstre = useMemo(
    () =>
      function TooltipAstre({ node }: { node: ComputedNode<GalaxieNode> }) {
        return <GalaxieTooltip node={node} groupes={groupes} />
      },
    [groupes],
  )

  // Rayon de base : hub Vivant → fixe ; sinon normalisé linéairement sur la richesse (INV-F).
  const baseRadiusOf = useCallback(
    (n: GalaxieNode): number => {
      if (n.level === 0) return ROOT_RADIUS
      const { minR, maxR } = radiusScale
      if (maxR === minR) return (MIN_NODE_RADIUS + MAX_NODE_RADIUS) / 2
      return MIN_NODE_RADIUS + ((n.richness - minR) / (maxR - minR)) * (MAX_NODE_RADIUS - MIN_NODE_RADIUS)
    },
    [radiusScale]
  )

  // Taille appliquée : l'astre cross-filtré (`activeSelection`) est agrandi. Passée aux 3 canaux de
  // taille Nivo (size/active/inactive) pour NEUTRALISER le resize interne au survol — seul MON
  // highlight (activeSelection) change la taille, pas le hover Nivo.
  const nodeSizeOf = useCallback(
    (n: GalaxieNode): number => (isActiveNode(n, activeSelection) ? baseRadiusOf(n) * ACTIVE_SCALE : baseRadiusOf(n)),
    [baseRadiusOf, activeSelection]
  )

  // Couleur par classe + highlight : l'astre actif garde sa teinte pleine, les autres sont estompés
  // quand une sélection est présente (pendant Nivo du `DIMMED_OPACITY` icicle). Le hub Vivant (hors
  // `buildPartition`) et tout nœud sans couleur → `ramp[0]`.
  const colorOf = useCallback(
    (n: GalaxieNode): string => {
      // Story `backlog-filtres-especes-10` (AC1, mode griser) : l'astre éteint perd sa teinte.
      if (etatNoeud(n) === 'eteint') return ETEINT_COULEUR
      const base = colorMap.get(`${n.rang}:${n.lbNom}`) ?? ramp[0] ?? '#888888'
      if (activeSelection && !isActiveNode(n, activeSelection)) return dimHex(base)
      return base
    },
    [colorMap, ramp, activeSelection]
  )

  // Couleur d'une ARÊTE (26-6/AC14) : la teinte de SON ENFANT (`link.target`), au rôle `'link'`,
  // portée en `rgba(…)` explicite. Le lien hérite de l'enfant et non du parent parce que c'est
  // l'enfant qui porte l'identité de branche — un lien qui prendrait la couleur du hub `Vivant`
  // serait, à nouveau, un trait neutre. (Le défaut Nivo `{from:'source.color'}` fait l'inverse.)
  const linkColorOf = useCallback(
    (link: { target: { data: GalaxieNode } }): string => {
      const cible = link.target.data
      if (etatNoeud(cible) === 'eteint') return rgbaFromHex(ETEINT_COULEUR, GALAXIE_LINK_OPACITY * ETEINT_OPACITY)
      const teinte = linkColorMap.get(`${cible.rang}:${cible.lbNom}`) ?? ramp[0] ?? '#888888'
      const estompe = !!activeSelection && !isActiveNode(cible, activeSelection)
      return rgbaFromHex(teinte, GALAXIE_LINK_OPACITY * (estompe ? GALAXIE_LINK_DIM_FACTOR : 1))
    },
    [linkColorMap, ramp, activeSelection]
  )

  // Clic astre → `onFilterNode` TOGGLE (re-cliquer l'actif → null), miroir STRICT table/icicle/
  // sunburst/treemap. Hub `Vivant` (level 0) et bucket `Inconnu` NON cliquables. `onNavigateSpecies`
  // jamais émis (nœuds = taxa supra, invariant de type).
  const handleClick = useCallback(
    (node: ComputedNode<GalaxieNode>) => {
      const d = node.data
      if (!astreCliquable(d) || !d.rang) return
      const coord: SupraCoord = { kind: 'supra', rang: d.rang, lbNom: d.lbNom }
      onFilterNode(isActiveNode(d, activeSelection) ? null : coord)
    },
    [onFilterNode, activeSelection]
  )

  const handleEnter = useCallback(
    (node: ComputedNode<GalaxieNode>, evenement?: EvenementDatum) => {
      const d = node.data
      // Le prédicat du clic, que le curseur lit aussi (backlog-cliquables-4).
      surEntreeDatum(evenement, astreCliquable(d))
      if (d.level < 1 || !d.rang) return
      onHover?.({ kind: 'supra', rang: d.rang, lbNom: d.lbNom })
    },
    [onHover]
  )
  const handleLeave = useCallback(
    (_node: ComputedNode<GalaxieNode>, evenement?: EvenementDatum) => {
      surSortieDatum(evenement)
      onHover?.(null)
    },
    [onHover]
  )

  return (
    <DashboardErrorBoundary statKey="galaxieEspece">
      <RepresentationFrame minHeight={GALAXIE_MIN_HEIGHT}>
        {data.nodes.length > 0 ? (
          <ResponsiveNetwork
            data={data}
            margin={resolveMargin(ESPECES_GALAXIE_MARGINS, mode)}
            linkDistance={GALAXIE_LINK_DISTANCE}
            centeringStrength={GALAXIE_CENTERING_STRENGTH}
            repulsivity={GALAXIE_REPULSIVITY}
            iterations={GALAXIE_ITERATIONS}
            nodeSize={nodeSizeOf}
            activeNodeSize={nodeSizeOf}
            inactiveNodeSize={nodeSizeOf}
            nodeColor={colorOf}
            // Largeur unifiée (26-2) : la VALEUR ne change pas (1), seul le littéral cède la place à
            // la constante partagée — c'est la « convention retenue par 26-2 » qu'attend l'AC14b de
            // 26-6. ⚠️ `nodeBorderColor` était DÉJÀ conforme à ADR-26-02 : ne pas y toucher.
            nodeBorderWidth={SEGMENT_STROKE_WIDTH}
            // Facteur via la constante partagée (cf. `TreemapRepresentation`) : la règle est
            // inchangée, c'est le littéral dupliqué qui disparaît.
            nodeBorderColor={{ from: 'color', modifiers: [['darker', SEGMENT_STROKE_DARKEN]] }}
            linkThickness={1}
            // 26-6/AC14 — arête teintée par sa branche + blend NEUTRE. ⛔ Ne pas revenir à
            // `multiply` : le résultat dépendrait du `background_ramp` du tenant (cf. commentaire
            // de `GALAXIE_LINK_OPACITY`), et l'échec serait MUET chez lui seul.
            linkColor={linkColorOf}
            linkBlendMode="normal"
            onClick={handleClick}
            onMouseEnter={handleEnter}
            onMouseMove={handleEnter}
            onMouseLeave={handleLeave}
            nodeTooltip={tooltipAstre}
            // AC7 — reduced-motion FIGÉE : layout statique + aucune transition (voir en-tête).
            animate={!prefersReducedMotion}
            motionConfig={prefersReducedMotion ? 'gentle' : 'wobbly'}
            isInteractive
          />
        ) : (
          // Catalogue vide → cadre vide (jamais de crash Nivo sur un graphe sans nœud).
          <div style={{ height: '100%' }} aria-hidden="true" />
        )}
      </RepresentationFrame>
    </DashboardErrorBoundary>
  )
}
