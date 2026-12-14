// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

'use client'

/**
 * Présentation PURE (props-in / events-out) du diagramme de cordes « Groupes × Statuts LR »
 * (story 18-52, T1 — portage territoire → fiche taxon). Extraite de `ChordGroupesStatuts` côté
 * territoire — **rendu identique**, découplée du store. Reçoit sa matrice `{ matrix, keys }`
 * **déjà projetée** (top-10 `group2_inpn` × 6 catégories LR `['CR','EN','VU','NT','LC','Non évalué']`,
 * valeurs = nb d'espèces distinctes par croisement) par le conteneur.
 *
 * Conserve `useChartRamp`/`useStableColors` (couleurs stables des arcs de groupe — hooks de CONTEXTE
 * couleur, jamais le singleton territoire) + `useChartRenderMode` (marges `CHORD_MARGINS`). N'importe
 * AUCUN `useAppStore`/`applyFilterEvent`/`filterObservations` (A.9, verrou grep anti-singleton).
 *
 * Le geste de clic émet un `ChartSelection` neutre ; la traduction en événement de contexte est faite
 * par le CONTENEUR :
 *  - arc GROUPE → `{ dim: groupeSelectDim, value }` (territoire : `groupeFilterKey` ; fiche : axe `groupe`
 *    via `{dim:'group2'}` → `chartSelectionToFicheFilterEvent`) ;
 *  - arc LR → `{ dim: 'redListCategory', value: <CODE> }` (territoire : `selectedRedListCategory` ;
 *    fiche : axe `listeRouge` — le translateur passe les codes inchangés, `'Non évalué'` → clic inerte) ;
 *  - ruban → **les DEUX** (`onSelect` appelé deux fois, groupe puis LR — miroir du territoire qui poste
 *    deux `applyFilterEvent` successifs).
 * La couche custom `LabelLayer` (leader-lines + légende cliquable) émet le **même** `onSelect` — plus
 * aucun `applyFilterEvent` direct (garde-fou A.9).
 *
 * Grisage P6 à DEUX pilotes (Décision J) : `activeGroupe` (libellé(s) `group2_inpn`) grise les arcs/rubans
 * de groupe hors-sélection ; `activeLR` (CODE(s) brut(s) — le chord grise les arcs LR par `arc.id` = code,
 * PAS de reconversion en libellé) grise les arcs/rubans de statut hors-sélection. ADDITIF : à sélection
 * nulle/absente ⇒ couleurs normales (rendu territoire byte-identique sans filtre).
 *
 * Story backlog-smartphone-11 : au doigt, le premier toucher d'un arc, d'un libellé, d'une entrée
 * de légende (D4) ou d'un ruban ouvre une étiquette (`useEtiquetteTactile`) au lieu de filtrer ;
 * son bouton rejoue le MÊME geste (le ruban : les deux `onSelect`, dans le même ordre). D8 : le
 * ruban porte un seul bouton, « Filtrer sur {groupe} et {statut} » ; si l'une des deux valeurs est
 * déjà filtrée, le clic la retirerait (bascule), donc aucun bouton (P3-3). Souris et clavier :
 * inchangés. Un halo suit l'arc ou le ruban étiqueté.
 */

import { useCallback, useMemo } from 'react'
import { ResponsiveChord } from '@nivo/chord'
import type { ArcTooltipComponentProps, RibbonTooltipComponentProps, CustomLayerProps } from '@nivo/chord'
import { isValueInFilter } from '@/utils/filterHelpers'
import { LR_COLORS } from '@/utils/colors'
import { useChartRamp } from '@/hooks/useChartRamp'
import { useStableColors } from '@/hooks/useStableColors'
import NoDataAnimation from '@/components/NoDataAnimation'
import ChartTooltipContent from '@/components/ui/ChartTooltipContent'
import { useEtiquetteTactile } from '@/hooks/useEtiquetteTactile'
import { surEntreeDatum, surSortieDatum } from '@/lib/charts/curseurGraphique'
import { actionDeGeste, type ActionEtiquette } from '@/lib/responsive/etiquetteTactile'
import { useDimensionEstMultiple } from '@/contexts/MultipliciteFiltreContext'
import { HaloTrace } from './haloEtiquette'
import { useChartRenderMode } from '@/contexts/ChartRenderContext'
import { resolveMargin } from '@/lib/chartMargins'
import type { ChartRenderMode, NivoMargin } from '@/lib/chartMargins'
import type { ChartSelection, ChartSelectionDim } from './types'
import { LR_CATEGORIES, LR_DISPARUES_CHORD } from '@/lib/charts/construire/chordStatuts'

const GRAY_COLOR = '#d1d5db'

// Les catégories du Chord vivent avec son constructeur (story backlog-vue-tableau-7).
export { LR_CATEGORIES, LR_DISPARUES_CHORD }
const LR_SET_GLOBAL = new Set([...LR_DISPARUES_CHORD, ...LR_CATEGORIES])

// Seuil en radians (~7°) — arcs plus petits vont dans la légende
const MIN_SPAN_RAD = 0.12
const MIN_LABEL_GAP = 20  // px minimum entre deux labels sur la même colonne
const LEADER_RADIAL_OUT = 14  // px de la surface de l'arc jusqu'au coude
const LEADER_COL_OFFSET = 10  // px du coude jusqu'à la colonne de texte

// Convertit un angle nivo/d3 (0 = haut, sens horaire) en coordonnées SVG
function angleToXY(angle: number, r: number, cx: number, cy: number) {
  return {
    x: cx + r * Math.sin(angle),
    y: cy - r * Math.cos(angle),
  }
}

export const CHORD_MARGINS: Record<ChartRenderMode, NivoMargin> = {
  dashboard:           { top: 60, right: 160, bottom: 60, left: 160 },
  'export-capture':    { top: 20, right: 120, bottom: 40, left: 120 },
  'export-fullscreen': { top: 60, right: 160, bottom: 60, left: 160 },
}

/** Maps Arc/Ribbon du territoire comparé (lookup O(1) dans les tooltips miroir, territoire-only). */
export interface ChordComparisonMaps {
  arcMapGroupes: Map<string, number>
  arcMapLR: Map<string, number>
  ribbonMap: Map<string, number>
}

export interface ChordGroupesStatutsPresentationProps {
  /** Matrice symétrique `N×N` (top-10 groupes + 6 catégories LR) DÉJÀ projetée. `null`/vide ⇒ « Aucune donnée ». */
  matrix: number[][] | null
  /** Clés des arcs : `[...top10 group2_inpn, ...LR_CATEGORIES]`. */
  keys: string[]
  /** Clé de STABILITÉ des couleurs des arcs de groupe (`group2` ou `groupe` selon le niveau territoire). */
  colorKey: string
  /** Dimension neutre émise au clic d'un arc GROUPE (fiche : `group2` → axe `groupe`). */
  groupeSelectDim?: ChartSelectionDim
  /** Geste émis au clic (arc/ruban/label). `undefined` ⇒ lecture seule (pas d'action tooltip). */
  onSelect?: (sel: ChartSelection) => void
  /**
   * Signalétique feuille (story 18-66, ADR-18D-05) — `true` quand le drill GROUPE a atteint sa feuille
   * (group2 posé). COUPE la descente sur l'axe groupe UNIQUEMENT (arcs/rubans/labels de groupe : plus
   * d'émission, plus d'action tooltip, curseur neutre), EXACTEMENT comme le territoire au plus profond.
   * L'axe LR (orthogonal, hors chaîne de drill) reste pleinement actif. Le libellé « détail maximal »
   * est rendu par le binding dans le titre de la carte, jamais ici. Défaut `false` (territoire inchangé).
   */
  groupeDrillLeaf?: boolean
  /** Surlignage P6 — groupe(s) actif(s) (LIBELLÉ `group2_inpn`) : grise les arcs/rubans de groupe hors-sélection. */
  activeGroupe?: string | string[] | null
  /** Surlignage P6 — statut(s) LR actif(s) (CODE brut, ex. `'VU'`) : grise les arcs/rubans LR hors-sélection. */
  activeLR?: string | string[] | null
  /** Maps comparées (tooltip miroir, territoire-only). */
  comparisonMaps?: ChordComparisonMaps
  currentTerritoireLabel?: string
  comparisonTerritoireLabel?: string
}

export default function ChordGroupesStatutsPresentation({
  matrix,
  keys,
  colorKey,
  groupeSelectDim = 'group2',
  onSelect,
  groupeDrillLeaf = false,
  activeGroupe = null,
  activeLR = null,
  comparisonMaps,
  currentTerritoireLabel,
  comparisonTerritoireLabel,
}: ChordGroupesStatutsPresentationProps) {
  const chartRamp = useChartRamp()
  const { mode } = useChartRenderMode()
  const isFilterable = !!onSelect

  const isHighlightingGroupe =
    activeGroupe != null && (!Array.isArray(activeGroupe) || activeGroupe.length > 0)
  const isHighlightingLR =
    activeLR != null && (!Array.isArray(activeLR) || activeLR.length > 0)

  const hasComparison =
    !!comparisonMaps && !!comparisonTerritoireLabel && !!currentTerritoireLabel

  // Les deux filtres courants, aplatis : si l'un change, l'étiquette ouverte se ferme.
  const courants = useMemo(
    () => [activeGroupe, activeLR].flatMap((v) => (v == null ? [] : Array.isArray(v) ? v : [v])),
    [activeGroupe, activeLR],
  )
  const etiquette = useEtiquetteTactile(courants)
  const { auDoigt, surGeste, valeurEtiquetee } = etiquette
  const estMultiple = useDimensionEstMultiple()

  // Couleurs stables des arcs de groupe (≠ catégories LR, colorées par `LR_COLORS`).
  const chordGroupes = useMemo(
    () => keys.filter((k) => !LR_SET_GLOBAL.has(k)),
    [keys],
  )
  const chordGroupeColors = useStableColors(chordGroupes, colorKey, chartRamp)
  const chordGroupeColorMap = useMemo(() => {
    const m = new Map<string, string>()
    chordGroupes.forEach((g, i) => m.set(g, chordGroupeColors[i]))
    return m
  }, [chordGroupes, chordGroupeColors])

  // Quand un filtre LR est actif : groupes qui ont au moins une connexion avec les catégories sélectionnées.
  // Permet de griser les groupes (et leurs rubans) sans connexion à la catégorie LR filtrée.
  const groupesConnectedToLR = useMemo(() => {
    if (!isHighlightingLR || !matrix || keys.length === 0) return null
    const connected = new Set<string>()
    keys.forEach((key, keyIdx) => {
      if (LR_SET_GLOBAL.has(key)) return
      keys.forEach((lrKey, lrIdx) => {
        if (!LR_SET_GLOBAL.has(lrKey)) return
        if (!isValueInFilter(activeLR, lrKey)) return
        if ((matrix[keyIdx]?.[lrIdx] ?? 0) > 0) connected.add(key)
      })
    })
    return connected
  }, [isHighlightingLR, matrix, keys, activeLR])

  // story 18-66 — à la feuille groupe (`groupeDrillLeaf`), un clic sur un arc/label de GROUPE n'émet
  // plus rien (descente coupée, parité territoire) ; l'axe LR reste actif.
  const isGroupeClickable = useCallback((id: string) => LR_SET_GLOBAL.has(id) || !groupeDrillLeaf, [groupeDrillLeaf])
  const emitArc = useCallback((id: string, color: string) => {
    if (!onSelect || !isGroupeClickable(id)) return
    const isLR = LR_SET_GLOBAL.has(id)
    const sel: ChartSelection = isLR ? { dim: 'redListCategory', value: id } : { dim: groupeSelectDim, value: id }
    const courant = isLR ? activeLR : activeGroupe
    const ligne = matrix?.[keys.indexOf(id)] ?? []
    surGeste({
      valeur: id,
      // La valeur d'un arc est la somme de sa ligne de matrice, comme la calcule `@nivo/chord`.
      contenu: {
        color,
        label: id,
        value: ligne.reduce((somme, v) => somme + v, 0),
        unit: 'espèces',
        isFiltered: (isLR ? isHighlightingLR : isHighlightingGroupe) && isValueInFilter(courant, id),
      },
      action: actionDeGeste({ valeur: id, courant, multiple: estMultiple(sel.dim), rejouer: () => onSelect(sel) }),
      direct: () => onSelect(sel),
    })
  }, [onSelect, isGroupeClickable, groupeSelectDim, activeLR, activeGroupe, matrix, keys, isHighlightingLR, isHighlightingGroupe, estMultiple, surGeste])

  const ArcTooltip = useCallback(({ arc }: ArcTooltipComponentProps) => {
    // Au doigt, pas d'infobulle Nivo : le bandeau la remplace (AN1).
    if (auDoigt(isFilterable)) return null
    const isLR = LR_SET_GLOBAL.has(arc.id as string)
    const isFiltered =
      (isLR && isHighlightingLR && isValueInFilter(activeLR, arc.id as string)) ||
      (!isLR && isHighlightingGroupe && isValueInFilter(activeGroupe, arc.id as string))
    const comparisonValue = hasComparison
      ? ((isLR ? comparisonMaps!.arcMapLR : comparisonMaps!.arcMapGroupes).get(arc.id as string) ?? null)
      : undefined
    return (
      <ChartTooltipContent
        color={arc.color}
        label={String(arc.id)}
        value={arc.value}
        unit="espèces"
        isFiltered={isFiltered}
        actions={isFilterable && (isLR || !groupeDrillLeaf) ? [`Cliquez pour filtrer par ${isLR ? 'statut liste rouge' : 'groupe'}`] : undefined}
        currentTerritoireLabel={hasComparison ? currentTerritoireLabel : undefined}
        comparison={hasComparison ? {
          value: comparisonValue as number | null,
          territoireLabel: comparisonTerritoireLabel!,
        } : undefined}
      />
    )
  }, [isHighlightingGroupe, isHighlightingLR, activeGroupe, activeLR, isFilterable, groupeDrillLeaf, hasComparison, comparisonMaps, currentTerritoireLabel, comparisonTerritoireLabel, auDoigt])

  const RibbonTooltip = useCallback(({ ribbon }: RibbonTooltipComponentProps) => {
    if (auDoigt(isFilterable)) return null
    const isSourceLR = LR_SET_GLOBAL.has(ribbon.source.id as string)
    const groupeArc = isSourceLR ? ribbon.target : ribbon.source
    const lrArc = isSourceLR ? ribbon.source : ribbon.target
    const comparisonValue = hasComparison
      ? (comparisonMaps!.ribbonMap.get(`${groupeArc.id}|${lrArc.id}`) ?? null)
      : undefined
    return (
      <ChartTooltipContent
        color={groupeArc.color}
        label={`${groupeArc.id} : ${lrArc.id}`}
        value={ribbon.source.value}
        unit="espèces"
        context={{ key: 'Statut LR', value: String(lrArc.id) }}
        actions={isFilterable ? [groupeDrillLeaf ? `Cliquez pour filtrer par statut ${lrArc.id}` : `Cliquez pour filtrer par ${groupeArc.id} et statut ${lrArc.id}`] : undefined}
        currentTerritoireLabel={hasComparison ? currentTerritoireLabel : undefined}
        comparison={hasComparison ? {
          value: comparisonValue as number | null,
          territoireLabel: comparisonTerritoireLabel!,
        } : undefined}
      />
    )
  }, [isFilterable, groupeDrillLeaf, hasComparison, comparisonMaps, currentTerritoireLabel, comparisonTerritoireLabel, auDoigt])

  // Couche SVG custom : leader lines + labels horizontaux (clic → `onSelect`, plus d'`applyFilterEvent`).
  const LabelLayer = useCallback(({ arcs, center, radius }: CustomLayerProps) => {
    const [cx, cy] = center

    type LabelEntry = {
      id: string
      color: string
      isLR: boolean
      arcSpan: number
      arcX: number
      arcY: number
      elbowX: number
      elbowY: number
      side: 'right' | 'left'
      labelY: number
    }

    const mainLabels: LabelEntry[] = []
    const legendItems: { id: string; color: string }[] = []

    arcs.forEach(arc => {
      const span = arc.endAngle - arc.startAngle
      const mid = (arc.startAngle + arc.endAngle) / 2

      const arcPt = angleToXY(mid, radius + 4, cx, cy)
      const elbowPt = angleToXY(mid, radius + LEADER_RADIAL_OUT, cx, cy)
      const side: 'right' | 'left' = elbowPt.x >= cx ? 'right' : 'left'

      if (span < MIN_SPAN_RAD) {
        legendItems.push({ id: arc.id, color: arc.color })
      } else {
        mainLabels.push({
          id: arc.id,
          color: arc.color,
          isLR: LR_SET_GLOBAL.has(arc.id),
          arcSpan: span,
          arcX: arcPt.x,
          arcY: arcPt.y,
          elbowX: elbowPt.x,
          elbowY: elbowPt.y,
          side,
          labelY: elbowPt.y,
        })
      }
    })

    // Limiter le nombre de labels par côté selon l'espace disponible
    const availableHeight = (radius * 2) + 65
    const maxPerSide = Math.max(2, Math.floor(availableHeight / MIN_LABEL_GAP))

    const demoteExcess = (labels: LabelEntry[], max: number) => {
      if (labels.length <= max) return labels
      // Trier par span croissant : les plus petits arcs → légende
      const sorted = [...labels].sort((a, b) => a.arcSpan - b.arcSpan)
      const toDemote = sorted.slice(0, labels.length - max)
      const demoteIds = new Set(toDemote.map(l => l.id))
      toDemote.forEach(l => legendItems.push({ id: l.id, color: l.color }))
      return labels.filter(l => !demoteIds.has(l.id))
    }

    let rightLabels = mainLabels.filter(l => l.side === 'right')
    let leftLabels = mainLabels.filter(l => l.side === 'left')
    rightLabels = demoteExcess(rightLabels, maxPerSide)
    leftLabels = demoteExcess(leftLabels, maxPerSide)

    // Anti-chevauchement vertical par colonne (relaxation itérative + clamping)
    const topBound = cy - radius - 45
    const bottomBound = cy + radius + 20

    const spread = (labels: LabelEntry[]) => {
      if (labels.length < 2) return
      labels.sort((a, b) => a.elbowY - b.elbowY)

      // Relaxation itérative jusqu'à convergence
      for (let iter = 0; iter < 20; iter++) {
        let moved = false
        for (let i = 1; i < labels.length; i++) {
          if (labels[i].labelY - labels[i - 1].labelY < MIN_LABEL_GAP) {
            labels[i].labelY = labels[i - 1].labelY + MIN_LABEL_GAP
            moved = true
          }
        }
        for (let i = labels.length - 2; i >= 0; i--) {
          if (labels[i + 1].labelY - labels[i].labelY < MIN_LABEL_GAP) {
            labels[i].labelY = labels[i + 1].labelY - MIN_LABEL_GAP
            moved = true
          }
        }
        if (!moved) break
      }

      // Recentrer le bloc vers les positions naturelles
      const naturalCenter = labels.reduce((s, l) => s + l.elbowY, 0) / labels.length
      const currentCenter = labels.reduce((s, l) => s + l.labelY, 0) / labels.length
      const shift = naturalCenter - currentCenter
      labels.forEach(l => { l.labelY += shift })

      // Clamper aux bornes visibles du graphique
      if (labels[labels.length - 1].labelY > bottomBound) {
        const s = labels[labels.length - 1].labelY - bottomBound
        labels.forEach(l => { l.labelY -= s })
      }
      if (labels[0].labelY < topBound) {
        const s = topBound - labels[0].labelY
        labels.forEach(l => { l.labelY += s })
      }

      // Passe finale pour garantir les gaps après recentrage/clamping
      for (let i = 1; i < labels.length; i++) {
        if (labels[i].labelY - labels[i - 1].labelY < MIN_LABEL_GAP) {
          labels[i].labelY = labels[i - 1].labelY + MIN_LABEL_GAP
        }
      }
    }

    spread(rightLabels)
    spread(leftLabels)

    // Colonnes de texte fixes (juste après le coude max de chaque côté)
    const colRight = cx + radius + LEADER_RADIAL_OUT + LEADER_COL_OFFSET
    const colLeft = cx - radius - LEADER_RADIAL_OUT - LEADER_COL_OFFSET

    return (
      <g>
        {[...rightLabels, ...leftLabels].map(label => {
          const colX = label.side === 'right' ? colRight : colLeft
          const textAnchor = label.side === 'right' ? 'start' : 'end'
          const textX = label.side === 'right' ? colX + 4 : colX - 4

          return (
            <g key={label.id}>
              {/* Ligne depuis le bord de l'arc → coude → vertical → horizontal colonne */}
              <polyline
                points={`${label.arcX},${label.arcY} ${label.elbowX},${label.elbowY} ${label.elbowX},${label.labelY} ${colX},${label.labelY}`}
                stroke={label.color}
                strokeWidth={1.3}
                fill="none"
                opacity={0.75}
                strokeLinejoin="round"
                style={{ pointerEvents: 'none' }}
              />
              {/* Petit point sur l'arc — pointer-events:none pour ne pas bloquer onArcClick */}
              <circle cx={label.arcX} cy={label.arcY} r={2.5} fill={label.color} opacity={0.9} style={{ pointerEvents: 'none' }} />
              {/* Label horizontal — cliquable pour filtrer (même action que l'arc) */}
              <text
                x={textX}
                y={label.labelY}
                textAnchor={textAnchor}
                dominantBaseline="middle"
                fontSize={12}
                fontWeight={label.isLR ? 700 : 400}
                fill={label.isLR ? label.color : '#3d5a27'}
                style={{ cursor: isFilterable && isGroupeClickable(label.id) ? 'pointer' : 'default' }}
                onClick={() => emitArc(label.id, label.color)}
              >
                {label.id}
              </text>
            </g>
          )
        })}

        {/* Légende dynamique avec retour à la ligne automatique */}
        {legendItems.length > 0 && (() => {
          const CHAR_W = 7    // largeur moyenne char fontSize 11 bold
          const SWATCH = 10   // carré couleur
          const SWATCH_GAP = 4
          const ITEM_PAD = 16 // espacement entre items
          const ROW_H = 18    // hauteur par ligne
          const maxRowW = radius * 2 + 80  // largeur dispo estimée

          // Calculer la largeur de chaque item
          const itemWidths = legendItems.map(it => SWATCH + SWATCH_GAP + it.id.length * CHAR_W)

          // Répartir en lignes avec wrapping
          const rows: { items: typeof legendItems; widths: number[]; totalW: number }[] = []
          let row = { items: [] as typeof legendItems, widths: [] as number[], totalW: 0 }

          legendItems.forEach((item, i) => {
            const w = itemWidths[i]
            const needed = row.items.length > 0 ? row.totalW + ITEM_PAD + w : w
            if (row.items.length > 0 && needed > maxRowW) {
              rows.push(row)
              row = { items: [item], widths: [w], totalW: w }
            } else {
              if (row.items.length > 0) row.totalW += ITEM_PAD
              row.items.push(item)
              row.widths.push(w)
              row.totalW += w
            }
          })
          if (row.items.length > 0) rows.push(row)

          return (
            <g transform={`translate(${cx}, ${cy + radius + 30})`}>
              {rows.map((r, ri) => {
                let x = -r.totalW / 2
                return (
                  <g key={ri} transform={`translate(0, ${ri * ROW_H})`}>
                    {r.items.map((item, ii) => {
                      const itemX = x
                      x += r.widths[ii] + ITEM_PAD
                      return (
                        <g key={item.id} transform={`translate(${itemX}, 0)`} style={{ cursor: isFilterable && isGroupeClickable(item.id) ? 'pointer' : 'default' }} onClick={() => emitArc(item.id, item.color)}>
                          <rect width={SWATCH} height={SWATCH} y={-SWATCH / 2} fill={item.color} rx={2} />
                          <text x={SWATCH + SWATCH_GAP} y={0} dominantBaseline="middle" fontSize={11} fontWeight={700} fill={item.color}>
                            {item.id}
                          </text>
                        </g>
                      )
                    })}
                  </g>
                )
              })}
            </g>
          )
        })()}
      </g>
    )
  }, [emitArc, isFilterable, isGroupeClickable])

  // Halo de l'arc ou du ruban étiqueté (au doigt), au tableau de bord seulement. Un ruban est
  // étiqueté sous la clé `groupe|statut`, un arc sous son id (jamais de `|` dans un id d'arc).
  const HaloLayer = useCallback(({ arcs, ribbons, arcGenerator, ribbonGenerator, center }: CustomLayerProps) => {
    if (mode !== 'dashboard' || valeurEtiquetee === null) return null
    const cle = String(valeurEtiquetee)
    const translate = `translate(${center[0]},${center[1]})`
    let d: string | null = null
    if (cle.includes('|')) {
      const [g, lr] = cle.split('|')
      const ruban = ribbons.find((r) =>
        (r.source.id === g && r.target.id === lr) || (r.source.id === lr && r.target.id === g))
      d = ruban ? (ribbonGenerator as unknown as (r: unknown) => string | null)({ source: ruban.source, target: ruban.target }) : null
    } else {
      const arc = arcs.find((a) => a.id === cle)
      d = arc ? (arcGenerator as unknown as (a: unknown) => string | null)(arc) : null
    }
    return d ? <HaloTrace d={d} transform={translate} /> : null
  }, [mode, valeurEtiquetee])

  if (!matrix || matrix.length === 0) {
    return <NoDataAnimation message="Aucune donnée de liste rouge disponible" />
  }

  return (
    <div className="h-full" {...etiquette.racineProps}>
    <ResponsiveChord
      data={matrix}
      keys={keys}
      margin={resolveMargin(CHORD_MARGINS, mode)}
      valueFormat=".0f"
      padAngle={0.02}
      innerRadiusRatio={0.96}
      innerRadiusOffset={0.02}
      arcOpacity={1}
      arcBorderWidth={1}
      arcBorderColor={{ from: 'color', modifiers: [['darker', 0.4]] }}
      ribbonOpacity={0.5}
      ribbonBorderWidth={1}
      ribbonBorderColor={{ from: 'color', modifiers: [['darker', 0.4]] }}
      enableLabel={false}
      label="id"
      labelOffset={12}
      labelRotation={0}
      labelTextColor={{ from: 'color', modifiers: [['darker', 1]] }}
      colors={(arc) => {
        const id = arc.id as string
        const isLR = LR_SET_GLOBAL.has(id)
        const baseColor = isLR ? (LR_COLORS[id] ?? '#aaaaaa') : (chordGroupeColorMap.get(id) ?? chartRamp[0])
        if (!isHighlightingGroupe && !isHighlightingLR) return baseColor
        if (isLR) {
          if (isHighlightingLR && !isValueInFilter(activeLR, id)) return GRAY_COLOR
          return baseColor
        }
        // Arc groupe : gris si non connecté aux catégories LR sélectionnées (rubans héritent la couleur source)
        if (isHighlightingLR && groupesConnectedToLR !== null && !groupesConnectedToLR.has(id)) return GRAY_COLOR
        if (isHighlightingGroupe && !isValueInFilter(activeGroupe, id)) return GRAY_COLOR
        return baseColor
      }}
      layers={['ribbons', 'arcs', HaloLayer, LabelLayer]}
      isInteractive={true}
      animate={true}
      motionConfig="gentle"
      arcTooltip={ArcTooltip}
      ribbonTooltip={RibbonTooltip}
      onArcClick={(arc) => emitArc(arc.id as string, arc.color)}
      // Le prédicat du clic, que le curseur lit aussi (backlog-cliquables-4) : l'arc d'un groupe
      // cliquable (`emitArc`), tout ruban.
      onArcMouseEnter={(arc, evenement) => surEntreeDatum(evenement, isFilterable && isGroupeClickable(String(arc.id)))}
      onArcMouseLeave={(_arc, evenement) => surSortieDatum(evenement)}
      onRibbonMouseEnter={(_ribbon, evenement) => surEntreeDatum(evenement, isFilterable)}
      onRibbonMouseLeave={(_ribbon, evenement) => surSortieDatum(evenement)}
      onRibbonClick={(ribbon: { source: { id: string; color: string; value: number }; target: { id: string; color: string } }) => {
        if (!onSelect) return
        const isSourceLR = LR_SET_GLOBAL.has(ribbon.source.id)
        const groupeArc = isSourceLR ? ribbon.target : ribbon.source
        const lrArc     = isSourceLR ? ribbon.source : ribbon.target
        // Ruban → LES DEUX axes (miroir du territoire : deux applyFilterEvent successifs). story 18-66 :
        // à la feuille groupe, on n'émet QUE l'axe LR (la descente groupe est coupée, parité territoire).
        const gestes = () => {
          if (!groupeDrillLeaf) onSelect({ dim: groupeSelectDim, value: groupeArc.id })
          onSelect({ dim: 'redListCategory', value: lrArc.id })
        }
        // D8 : un seul bouton pour les deux dimensions. Une valeur déjà filtrée serait RETIRÉE par
        // la bascule : aucun bouton alors (P3-3), l'entonnoir de la stat reste le lieu du retrait.
        let action: ActionEtiquette | null
        if (groupeDrillLeaf) {
          action = actionDeGeste({ valeur: lrArc.id, courant: activeLR, multiple: estMultiple('redListCategory'), rejouer: gestes })
        } else {
          const dejaFiltre = isValueInFilter(activeGroupe, groupeArc.id) || isValueInFilter(activeLR, lrArc.id)
          action = dejaFiltre ? null : { label: `Filtrer sur ${groupeArc.id} et ${lrArc.id}`, run: gestes }
        }
        surGeste({
          valeur: `${groupeArc.id}|${lrArc.id}`,
          contenu: {
            color: groupeArc.color,
            label: `${groupeArc.id} : ${lrArc.id}`,
            value: ribbon.source.value,
            unit: 'espèces',
            context: { key: 'Statut LR', value: String(lrArc.id) },
          },
          action,
          direct: gestes,
        })
      }}
    />
    </div>
  )
}
