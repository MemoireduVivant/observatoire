// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

'use client'

/**
 * Présentation PURE (props-in / events-out) des barres de catégories Liste Rouge
 * (story 16-5, T2). Extraite de `RedListBar` côté territoire — **rendu identique**,
 * découplée du store.
 *
 * Couleurs : palette LR (`couleurCategorieLR`), filtré ou non. Conserve `useComparisonScale`/`useChartRenderMode`.
 * N'importe AUCUN store / `filterObservations` / `applyFilterEvent`.
 *
 * Story backlog-smartphone-11 (première surface du lot) : au doigt, le premier toucher d'une barre
 * ouvre une étiquette (`useEtiquetteTactile`) au lieu de filtrer ; son bouton rejoue le MÊME
 * `onSelect`. Souris et clavier : inchangés. Un halo entoure la barre étiquetée.
 */

import { useCallback, useMemo } from 'react'
import { Bar } from '@nivo/bar'
import { ResponsiveWrapper } from '@nivo/core'
import { getContrastTextColor, hexToRgb } from '@/utils/colors'
import { couleurCategorieLR } from '@/utils/lrMapping'
import NoDataAnimation from '@/components/NoDataAnimation'
import ChartTooltipContent from '@/components/ui/ChartTooltipContent'
import { isValueInFilter } from '@/utils/filterHelpers'
import { useComparisonScale } from '@/contexts/ComparisonScaleContext'
import { resolveScaleMax, resolveScaleMaxNumerique } from '@/lib/comparisonScaleFallback'
import { useChartRenderMode } from '@/contexts/ChartRenderContext'
import { resolveMargin } from '@/lib/chartMargins'
import { interieurDuTrace, ticksPour } from '@/lib/charts/graduations'
import { etiquettesAxeLR } from '@/lib/charts/codeUicnAxe'
import { formatNumberFull } from '@/utils/formatters'
import { useEtiquetteTactile } from '@/hooks/useEtiquetteTactile'
import { surEntreeDatum, surSortieDatum } from '@/lib/charts/curseurGraphique'
import { coucheHaloBarres } from './haloEtiquette'
import type { ChartRenderMode, NivoMargin } from '@/lib/chartMargins'
import type { ChartTooltipContentProps } from '@/components/ui/ChartTooltipContent'
import type { ChartActiveSelection, ChartSelection } from './types'

export interface RedListBarDatum {
  [key: string]: string | number
  id: string
  category: string
  value: number
}

/**
 * story 18-31 (AC5) — renfort de contraste de l'état FILTRÉ (présentation PARTAGÉE territoire +
 * fiche). Objectif : rester lisible même quand il ne reste que 2 catégories (mono-taxon).
 *  - `DIMMED_ALPHA` : opacité du hors-sélection. `0x59` ≈ 35 % (était `0x40` ≈ 25 %) — retrait
 *    FRANC mais encore perceptible-comme-grisé (≠ disparu : à 25 % la barre frôlait l'invisible et
 *    le graphe semblait mono-barre / non filtré). Le poids visuel de l'actif vient du bord ci-dessous.
 *  - bord accentué : SEULE la catégorie active porte un liseré sombre (poids visuel) ; le
 *    hors-sélection n'a pas de bord (transparent) → l'actif domine sans ambiguïté.
 */
const DIMMED_ALPHA = '59'

/**
 * Assombrit un hex (`f` ∈ [0,1]) → `rgb(...)` pour le liseré de la barre active (AC5).
 *
 * ⚠️ **Renommé en 26-1 : ce n'est PAS le `darkenHex` de `@/utils/colors`** (posé par 26-2). Les
 * deux portaient le même nom pour deux formules différentes — ici `c × (1 − f)`, sortie `rgb(...)`
 * ; là-bas `c × 0,7^k`, sortie `#rrggbb`, calibré pour être byte-identique au `['darker', k]` de
 * Nivo (parité ADR-26-05). Sous le même nom, un futur développeur aurait « mutualisé » l'un dans l'autre
 * et changé un rendu en croyant supprimer un doublon.
 */
function assombrirVersRgb(hex: string, f: number): string {
  const { r, g, b } = hexToRgb(hex)
  const d = (c: number) => Math.max(0, Math.round(c * (1 - f)))
  return `rgb(${d(r)}, ${d(g)}, ${d(b)})`
}

/**
 * backlog-mobile-6 (D8) — marge basse 40, étiquettes à plat : les 160 px réservés aux libellés
 * pivotés laissaient 190 px de tracé sur un cadre de fiche de 360, et 86 au territoire.
 */
export const RED_LIST_MARGINS: Record<ChartRenderMode, NivoMargin> = {
  dashboard:           { top: 10, right: 20, bottom: 40, left: 70 },
  'export-capture':    { top: 50, right: 20, bottom: 40, left: 70 },
  'export-fullscreen': { top: 30, right: 20, bottom: 40, left: 70 },
}

/** Padding de l'échelle à bandes : `<Bar padding>` ET le pas de bande de `etiquettesAxeLR`. */
const PADDING_BANDES = 0.3

export interface RedListBarPresentationProps {
  /** Barres finales (catégorie LR × nb espèces), dans l'ordre UICN de NE à EX (`trierSelonOrdreUicn`). */
  data: RedListBarDatum[]
  /** Geste émis au clic barre (`redListCategory`). `noop` par défaut. */
  onSelect?: (sel: ChartSelection) => void
  /** Surlignage : catégorie(s) LR sélectionnée(s). */
  activeSelection?: ChartActiveSelection
  /** Max d'échelle Y partagé (mode comparaison). */
  scaleKey?: string
  /** Handlers hover croisé (construits par le conteneur). */
  onBarMouseEnter?: (value: string) => void
  onBarMouseLeave?: () => void
}

export default function RedListBarPresentation({
  data,
  onSelect,
  activeSelection,
  scaleKey = 'RedListBar',
  onBarMouseEnter,
  onBarMouseLeave,
}: RedListBarPresentationProps) {
  const { mode } = useChartRenderMode()
  const isFilterable = !!onSelect

  const activeValue = activeSelection?.value ?? null
  const isHighlighting = activeValue !== null
  const etiquette = useEtiquetteTactile(activeValue)
  const valeurEtiquetee = etiquette.valeurEtiquetee

  const outsideLabelsLayer = useCallback(({ bars }: { bars: readonly any[] }) => (
    <>
      {bars.map((bar: any) => {
        if (bar.height >= 20) return null
        return (
          <text
            key={bar.key}
            x={bar.x + bar.width / 2}
            y={bar.y - 5}
            textAnchor="middle"
            dominantBaseline="auto"
            style={{ fontSize: 10, fill: '#374151', fontWeight: 600 }}
          >
            {bar.data.value as number}
          </text>
        )
      })}
    </>
  ), [])

  const localMax = useMemo(() => {
    if (!data.length) return 0
    return Math.max(...data.map(d => d.value))
  }, [data])

  const sharedMax = useComparisonScale(scaleKey, localMax)
  const categories = useMemo(() => data.map(d => d.category), [data])

  // Halo au tableau de bord seulement : jamais dans une capture PNG ni au plein écran d'export.
  const layers = useMemo(
    () => mode === 'dashboard' && valeurEtiquetee !== null
      ? ['grid', 'axes', 'bars', outsideLabelsLayer, coucheHaloBarres(valeurEtiquetee), 'markers', 'legends', 'annotations'] as const
      : ['grid', 'axes', 'bars', outsideLabelsLayer, 'markers', 'legends', 'annotations'] as const,
    [mode, valeurEtiquetee, outsideLabelsLayer],
  )

  if (data.length === 0) {
    return <NoDataAnimation message="Aucune donnée de liste rouge disponible" showResetFiltersCTA />
  }

  const margin = resolveMargin(RED_LIST_MARGINS, mode)

  /** Ce que montrent l'infobulle (souris) et l'étiquette (doigt) : la même lecture. */
  const contenuDe = (categorie: string, value: number, color: string): Omit<ChartTooltipContentProps, 'actions'> => ({
    color,
    label: categorie,
    value,
    unit: 'espèces',
    isFiltered: isValueInFilter(activeValue, categorie),
  })

  return (
    <div className="h-full" {...etiquette.racineProps}>
    <ResponsiveWrapper>
      {(taille) => {
        // backlog-mobile-6 (D5) — graduations depuis la taille que Nivo mesure et dessine.
        const { largeur, hauteur } = interieurDuTrace(taille, margin)
        const ticksY = ticksPour(hauteur, { type: 'lineaire', max: resolveScaleMaxNumerique(sharedMax, localMax, 0), entiers: true })
        const etiquettes = etiquettesAxeLR(categories, largeur, PADDING_BANDES)
        return (
          <Bar
            width={taille.width}
            height={taille.height}
            data={data}
            keys={['value']}
            indexBy="category"
            margin={margin}
            padding={PADDING_BANDES}
            valueScale={{ type: 'linear', max: resolveScaleMax(sharedMax, localMax), nice: false }}
            indexScale={{ type: 'band', round: true }}
            colors={(bar) => {
              // Couleur LR de la catégorie dans tous les cas : le filtre ne repeint pas (bug 2026-10-02).
              const couleur = couleurCategorieLR(bar.indexValue as string)
              // story 18-31 (AC5) — actif plein, hors-sélection au retrait franc (35 %, cf. DIMMED_ALPHA).
              if (activeValue && !isValueInFilter(activeValue, bar.indexValue as string)) {
                return couleur + DIMMED_ALPHA
              }
              return couleur
            }}
            // story 18-31 (AC5) — en mode filtré, liseré sombre SEULEMENT sur la catégorie active (poids
            // visuel) ; les autres sans bord (transparent). Hors filtre : comportement historique inchangé.
            borderWidth={isHighlighting ? 2 : 0}
            borderColor={
              isHighlighting
                ? (bar) =>
                    // `borderColor` reçoit `ComputedBarDatumWithValue` (≠ accesseur `colors`) → la catégorie
                    // (indexBy='category') est à `bar.data.indexValue`, pas au top-level `indexValue`.
                    isValueInFilter(activeValue, bar.data.indexValue as string)
                      ? assombrirVersRgb(couleurCategorieLR(bar.data.indexValue as string), 0.45)
                      : 'transparent'
                : { from: 'color', modifiers: [['darker', 1.6]] }
            }
            gridYValues={ticksY}
            axisTop={null}
            axisRight={null}
            axisBottom={{ // graduations-exempt: catégories LR, une étiquette par barre, abrégées par etiquettesAxeLR
              tickSize: 5,
              tickPadding: 5,
              // D7 — à plat, libellés complets s'ils tiennent tous, sinon codes UICN partout.
              tickRotation: 0,
              format: (v: string) => etiquettes.etiquette(v),
              legend: null,
              legendPosition: 'middle',
              legendOffset: 100
            }}
            axisLeft={{
              tickSize: 5,
              tickPadding: 5,
              tickRotation: 0,
              tickValues: ticksY,
              format: (v: number) => formatNumberFull(v),
              legend: 'Nombre d\'espèces',
              legendPosition: 'middle',
              legendOffset: -58
            }}
            layers={[...layers]}
            enableLabel={true}
            labelSkipWidth={12}
            labelSkipHeight={20}
            labelTextColor={(bar) => getContrastTextColor(bar.color)}
            animate={true}
            motionConfig="gentle"
            tooltip={({ indexValue, value, color }) => {
              // Au doigt, pas d'infobulle Nivo : le bandeau la remplace (aucun flash, AN1).
              if (etiquette.auDoigt(isFilterable)) return null
              return (
                <ChartTooltipContent
                  {...contenuDe(indexValue as string, value, color)}
                  actions={isFilterable ? ['Cliquez pour filtrer par statut de liste rouge'] : undefined}
                />
              )
            }}
            onClick={isFilterable
              ? (datum) => {
                  const categorie = datum.indexValue as string
                  etiquette.surSelection({
                    sel: { dim: 'redListCategory', value: categorie },
                    contenu: contenuDe(categorie, datum.value as number, datum.color),
                    onSelect: onSelect!,
                  })
                }
              : undefined}
            // Le prédicat du clic, que le curseur lit aussi (backlog-cliquables-4) : toute barre filtre.
            onMouseEnter={(datum, evenement) => {
              surEntreeDatum(evenement, isFilterable)
              onBarMouseEnter?.(datum.indexValue as string)
            }}
            onMouseLeave={(_datum, evenement) => {
              surSortieDatum(evenement)
              onBarMouseLeave?.()
            }}
          />
        )
      }}
    </ResponsiveWrapper>
    </div>
  )
}
