// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

'use client'

/**
 * Présentation PURE (props-in / events-out) du classement « Top espèces » — barres horizontales
 * Nivo des 15 espèces les plus observées (X = nb_obs, couleur = groupe `group2_inpn`), story 18-56
 * (T1 — portage territoire → fiche taxon). Extraite de `TopEspecesBar` côté territoire — **rendu
 * identique**, découplée du store. JUMEAU de `BumpFamillesPresentation`/`PieGroupesPresentation` :
 * pure, props-in/events-out, `isFilterable = !!onSelect`, tooltip conditionné, **zéro store**.
 *
 * Reçoit ses barres `TopEspeceBar[]` en ordre RANG DESC (#1 = plus observée, en tête) et possède
 * le `.reverse()` d'affichage (Nivo horizontal : dernier = haut) + la troncature du libellé (≤ 25
 * car) — affaires de PRÉSENTATION (AC1). Conserve `useChartRamp`/`useStableColors` (couleurs
 * stables par groupe — hooks de CONTEXTE couleur, jamais le singleton territoire) +
 * `useComparisonScale` (échelle partagée comparaison, no-op hors provider) + `useChartRenderMode`
 * (marges). N'importe AUCUN `useAppStore`/`applyFilterEvent`/`filterObservations` (A.9).
 *
 * Le clic émet `onSelect(item)` portant la barre cliquée (`cdRef`) ; la traduction est faite par le
 * CONTENEUR (territoire → `applyFilterEvent({filterKey:'selectedEspece'})` ; fiche taxon →
 * `router.push(especeFicheHref(cdRef))` — NAVIGATION, pas un filtre, story 18-56 Décision B). La
 * **ligne d'action** du tooltip (`actions`) est une PROP paramétrée par le conteneur (« Cliquez pour
 * filtrer par espèce » côté territoire / « Cliquez pour voir la fiche de l'espèce » côté fiche).
 *
 * Grisage P6 (`activeEspece`) — territoire-only : grise les barres dont le `cdRef` n'est pas dans la
 * sélection (purement visuel). En fiche, `activeEspece` est absent/nul ⇒ couleurs normales (aucune
 * sélection active : le clic NAVIGUE, il ne surligne rien).
 *
 * Story backlog-smartphone-11 (D5) : au doigt, le premier toucher d'une barre ouvre une étiquette
 * (`useEtiquetteTactile`) au lieu d'agir ; son bouton rejoue le MÊME `onSelect`. Le libellé dit ce
 * que fait le conteneur : « Filtrer sur {espèce} » (territoire, contre `activeEspece`), ou, avec
 * `navigation`, « Voir la fiche de {espèce} » (fiche taxon). L'icône de fiche que D5 décrivait
 * n'existe pas dans ce graphique : le bouton de navigation la remplace au doigt. Souris et
 * clavier : inchangés. Un halo encadre la barre étiquetée.
 */

import { useMemo } from 'react'
import { ResponsiveBar } from '@nivo/bar'
import NoDataAnimation from '@/components/NoDataAnimation'
import ChartTooltipContent from '@/components/ui/ChartTooltipContent'
import { useChartRamp } from '@/hooks/useChartRamp'
import { useStableColors } from '@/hooks/useStableColors'
import { isValueInFilter } from '@/utils/filterHelpers'
import { infobulleTaxon, nomAffichableTaxon } from '@/lib/nomsFr/nomAffichableTaxon'
import { getContrastTextColor } from '@/utils/colors'
import { useComparisonScale } from '@/contexts/ComparisonScaleContext'
import { resolveScaleMax, resolveScaleMaxNumerique } from '@/lib/comparisonScaleFallback'
import { useChartRenderMode } from '@/contexts/ChartRenderContext'
import { resolveMargin } from '@/lib/chartMargins'
import type { ChartRenderMode, NivoMargin } from '@/lib/chartMargins'
import { useEtiquetteTactile } from '@/hooks/useEtiquetteTactile'
import { surEntreeDatum, surSortieDatum } from '@/lib/charts/curseurGraphique'
import { actionDeGeste } from '@/lib/responsive/etiquetteTactile'
import { coucheHaloBarres } from './haloEtiquette'

const GRAY_COLOR = '#d1d5db'
const LABEL_MAX = 25

/** Barre projetée (1 espèce) — ordre d'entrée = RANG DESC (#1 = plus observée, en tête). */
export type TopEspeceBar = {
  cdRef: string
  nomVern: string
  nomValide: string
  groupe: string
  nbObs: number
  /** Grain de diffusion des lignes de l'espèce : non dessiné, lu par la Vue tableau et le CSV. */
  grainDiffusion?: string
}

/**
 * Série `backlog-noms-fr` (story 4, D-N1, D-N10) : le nom d'une espèce. `nomVern` est la LISTE TaxRef
 * brute (« Citron (Le), Limon (Le), … ») ou, à défaut, le latin : `nomFrancaisEspece` en tire le
 * premier nom (« Citron »), le latin vient en second ; sans nom français, le latin seul, en italique.
 * Le `cdRef` (filtre, navigation, halo) ne change pas (D-N2).
 */
function nomEspece(b: { cdRef: string | number; nomVern: string; nomValide: string }) {
  return nomAffichableTaxon({ rang: 'espece', latin: b.nomValide || b.nomVern, nomVern: b.nomVern, cdRef: Number(b.cdRef) })
}

/** Datum Nivo interne (après troncature + couleur + reverse d'affichage). */
interface TopEspecesDatum {
  [key: string]: string | number
  espece: string
  /** Nom affiché à l'axe (tronqué), distinct de l'index `espece` (cd_ref, unique). */
  nomAxe: string
  nomVern: string
  nomValide: string
  groupe: string
  Observations: number
  ObservationsColor: string
  cdRef: string
}

export const TOP_ESPECES_MARGINS: Record<ChartRenderMode, NivoMargin> = {
  dashboard:           { top: 10, right: 30, bottom: 50, left: 180 },
  'export-capture':    { top: 50, right: 30, bottom: 50, left: 180 },
  'export-fullscreen': { top: 30, right: 30, bottom: 50, left: 180 },
}

export interface TopEspecesBarPresentationProps {
  /** Barres projetées en ordre RANG DESC (#1 en tête). `[]` ⇒ « Aucune donnée ». */
  bars: TopEspeceBar[]
  /** Geste émis au clic d'une barre (porte la barre, donc `cdRef`). `undefined` ⇒ lecture seule. */
  onSelect?: (item: TopEspeceBar) => void
  /** Ligne(s) d'action du tooltip (paramétrée par le conteneur). Affichée ssi `isFilterable`. */
  actions?: string[]
  /** Surlignage P6 territoire-only (`selectedEspece`) — grise les barres hors-sélection. Absent ⇒ couleurs normales. */
  activeEspece?: string | string[] | null
  /**
   * Le geste du conteneur NAVIGUE vers la fiche de l'espèce (fiche taxon), il ne filtre pas : au
   * doigt, le bouton de l'étiquette dit « Voir la fiche de {espèce} » (story backlog-smartphone-11).
   */
  navigation?: boolean
}

/**
 * `selectedEspece` empile au territoire (`MULTI_FILTERS`) : seul filtre que ce graphique pose.
 * Gardé par `etiquetteTactile.lot.test.tsx`, qui rougit si la liste change.
 */
export const FILTRE_ESPECE_MULTIPLE = true

export default function TopEspecesBarPresentation({
  bars,
  onSelect,
  actions,
  activeEspece = null,
  navigation = false,
}: TopEspecesBarPresentationProps) {
  const chartRamp = useChartRamp()
  const { mode } = useChartRenderMode()
  const isFilterable = !!onSelect
  const isHighlighting =
    activeEspece != null && (!Array.isArray(activeEspece) || activeEspece.length > 0)
  const etiquette = useEtiquetteTactile(activeEspece)
  const valeurEtiquetee = etiquette.valeurEtiquetee

  // Régression-zéro couleurs (AC2) : en mode normal `useStableColors` retombe sur
  // `generateColorRamp(items.length)` qui assigne la couleur PAR INDEX → l'ordre de première
  // apparition des groupes pilote le mapping groupe→couleur. Le wrapper territoire historique
  // scannait `rawData` en ordre d'AFFICHAGE (ASC, `.reverse()` interne de `buildTopEspecesData`) ;
  // `bars` arrive ici en rang DESC → on RE-SCANNE en ordre d'affichage (`[...bars].reverse()`) pour
  // restaurer le MÊME ordre de groupes (donc les mêmes couleurs) qu'avant l'extraction.
  const uniqueGroups = useMemo(
    () => Array.from(new Set([...bars].reverse().map((b) => b.groupe))),
    [bars],
  )
  const groupColors = useStableColors(uniqueGroups, 'groupe', chartRamp)
  const groupColorMap = useMemo(() => {
    const map: Record<string, string> = {}
    uniqueGroups.forEach((g, i) => { map[g] = groupColors[i] })
    return map
  }, [uniqueGroups, groupColors])

  // `.reverse()` d'affichage (Nivo horizontal : data[last] = haut = #1) + troncature label (≤ 25)
  // + couleur par groupe / grisage P6 (territoire-only). Concerns de PRÉSENTATION (AC1).
  const data = useMemo<TopEspecesDatum[]>(() => {
    return [...bars].reverse().map((b) => {
      // L'axe montre le nom principal, tronqué (≤ 25 car.) : jamais la liste `nom_vern` brute.
      const nom = nomEspece(b).principal
      return {
        // Index Nivo UNIQUE : le cd_ref (deux espèces au même nom tronqué ne se superposent pas) ;
        // le nom affiché passe par `axisLeft.format` (revue de code backlog-noms-fr-4, R1).
        espece: String(b.cdRef),
        nomAxe: nom.length > LABEL_MAX ? nom.substring(0, LABEL_MAX - 1) + '…' : nom,
        nomVern: b.nomVern,
        nomValide: b.nomValide,
        groupe: b.groupe,
        Observations: b.nbObs,
        ObservationsColor: isHighlighting && !isValueInFilter(activeEspece, b.cdRef)
          ? GRAY_COLOR
          : (groupColorMap[b.groupe] || chartRamp[0]),
        cdRef: b.cdRef,
      }
    })
  }, [bars, groupColorMap, chartRamp, isHighlighting, activeEspece])

  const localMax = useMemo(() => {
    if (!data.length) return 0
    return Math.max(...data.map((d) => d.Observations))
  }, [data])
  const sharedMax = useComparisonScale('TopEspecesBar', localMax)
  const maxEchelle = resolveScaleMax(sharedMax, localMax)
  // `tickValues` de l'axe bas a besoin d'un NOMBRE, l'échelle Nivo accepte `'auto'` : DEUX
  // SORTIES de la MÊME décision, jamais un ternaire inliné qui la rejouerait — ce serait le
  // 4ᵉ idiome que cette story supprime, et il naissait déjà en double (ici + `PhenoLine`).
  // Le plancher `0` est ce que le `Math.max(…, 1)` d'en dessous absorbe depuis toujours.
  const effectiveMax = resolveScaleMaxNumerique(sharedMax, localMax, 0)

  if (data.length === 0) {
    return <NoDataAnimation message="Aucune donnée disponible pour ce classement" />
  }

  // Lookup cdRef → barre (handler de clic — l'item porte le cdRef navigué/filtré).
  const barByCdRef = new Map(bars.map((b) => [b.cdRef, b]))
  // Halo de la barre étiquetée (au doigt), au tableau de bord. La barre est identifiée par `cdRef`.
  const halo = mode === 'dashboard' && valeurEtiquetee !== null
    ? [coucheHaloBarres(valeurEtiquetee, (b) => String((b.data as unknown as { data: TopEspecesDatum }).data.cdRef))]
    : []

  return (
    <div className="h-full" {...etiquette.racineProps}>
    <ResponsiveBar
      data={data}
      keys={['Observations']}
      indexBy="espece"
      layout="horizontal"
      valueScale={{ type: 'linear', max: maxEchelle }}
      margin={resolveMargin(TOP_ESPECES_MARGINS, mode)}
      padding={0.3}
      colors={({ id, data: d }) => d[`${String(id)}Color`] as string}
      borderRadius={4}
      borderColor={{ from: 'color', modifiers: [['darker', 1.6]] }}
      enableGridX={true}
      enableGridY={false}
      axisBottom={{
        tickSize: 5,
        tickPadding: 5,
        tickRotation: 0,
        legend: 'Nombre d\'observations',
        legendPosition: 'middle' as const,
        legendOffset: 40,
        tickValues: (() => {
          const max = Math.max(effectiveMax, 1)
          const count = Math.min(max, 8)
          const step = Math.max(1, Math.ceil(max / count))
          const ticks: number[] = []
          for (let i = 0; i <= max; i += step) ticks.push(i)
          if (ticks[ticks.length - 1] < max) ticks.push(max)
          return ticks
        })(),
        format: (v) => Number(v).toLocaleString('fr-FR'),
      }}
      axisLeft={{
        tickSize: 0,
        tickPadding: 8,
        format: (v) => data.find((d) => d.espece === String(v))?.nomAxe ?? String(v),
      }}
      labelSkipWidth={40}
      labelTextColor={(bar) => getContrastTextColor(bar.color)}
      layers={['grid', 'axes', 'bars', 'totals', ...halo, 'markers', 'legends', 'annotations'] as never}
      tooltip={({ data: d, color }) => etiquette.auDoigt(isFilterable) ? null : (
        <ChartTooltipContent
          {...infobulleTaxon(nomEspece({ cdRef: d.cdRef, nomVern: String(d.nomVern ?? ''), nomValide: String(d.nomValide ?? '') }))}
          color={color}
          value={d.Observations as number}
          unit={(d.Observations as number) > 1 ? 'observations' : 'observation'}
          context={{ key: 'Groupe', value: d.groupe as string }}
          actions={isFilterable ? actions : undefined}
        />
      )}
      // Le prédicat du clic, que le curseur lit aussi (backlog-cliquables-4).
      onMouseEnter={(bar, evenement) => surEntreeDatum(evenement, isFilterable && barByCdRef.has(bar.data.cdRef as string))}
      onMouseLeave={(_bar, evenement) => surSortieDatum(evenement)}
      onClick={isFilterable
        ? (bar) => {
            const item = barByCdRef.get(bar.data.cdRef as string)
            if (!item) return
            const nom = nomEspece(item)
            etiquette.surGeste({
              valeur: item.cdRef,
              contenu: {
                ...infobulleTaxon(nom),
                color: bar.color,
                value: item.nbObs,
                unit: item.nbObs > 1 ? 'observations' : 'observation',
                isFiltered: isHighlighting && isValueInFilter(activeEspece, item.cdRef),
                context: { key: 'Groupe', value: item.groupe },
              },
              action: navigation
                ? { label: `Voir la fiche de ${nom.principal}`, run: () => onSelect!(item) }
                : actionDeGeste({
                    valeur: item.cdRef,
                    libelle: nom.principal,
                    courant: activeEspece,
                    multiple: FILTRE_ESPECE_MULTIPLE,
                    rejouer: () => onSelect!(item),
                  }),
              direct: () => onSelect!(item),
            })
          }
        : undefined}
      role="application"
      ariaLabel="Classement des espèces les plus observées"
      animate={true}
      motionConfig="gentle"
    />
    </div>
  )
}
