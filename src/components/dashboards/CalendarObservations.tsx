// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

'use client'

import { useEffect, useState, useMemo, useCallback, useRef } from 'react'
import { useAppStore } from '../../store/useAppStore'
import { loadTerritoireCalendar } from '../../utils/csvLoader'
import type { DegradeTerritoire } from '@/lib/territoireVolumeCore'
import TerritoireVolumineuxNotice from '../TerritoireVolumineuxNotice'
import type { CalendarDay } from '../../types'
import NoDataAnimation from '@/components/NoDataAnimation'
import { Spinner } from '@/components/ui/Spinner'
import CalendarObservationsPresentation from './presentation/CalendarObservationsPresentation'
import type { ChartSelection } from './presentation/types'
import { useDiffusionAffichage } from '@/contexts/DiffusionAffichageContext'
import { hachuresDiffusionVisible } from '@/lib/diffusionAffichageCore'
import type { EtatVue } from '@/lib/statsRegistry/types'

interface CalendarObservationsProps {
  codeZone: string
  comparisonCode?: string
  currentTerritoireLabel?: string
  comparisonTerritoireLabel?: string
  /** Publie les props de la présentation pour la Vue tableau (story backlog-vue-tableau-5, D5-3). */
  onEtatVue?: (etat: EtatVue) => void
}

/**
 * Conteneur territoire (story 16-6, T5) : chargement réseau (`loadTerritoireCalendar`),
 * navigation (metric / années), miroir comparaison et nettoyage `data-selected` — puis
 * délégation du rendu de la grille multi-années à `CalendarObservationsPresentation`. Geste
 * neutre (`date`) → `applyFilterEvent` (`selectedDate`).
 */
export default function CalendarObservations({
  codeZone,
  comparisonCode,
  currentTerritoireLabel,
  comparisonTerritoireLabel,
  onEtatVue,
}: CalendarObservationsProps) {
  const [data, setData] = useState<CalendarDay[]>([])
  const [comparisonData, setComparisonData] = useState<CalendarDay[]>([])
  const [degrade, setDegrade] = useState<DegradeTerritoire | null>(null)
  /** Le territoire COMPARÉ a rendu un état dégradé : sa superposition est à zéro, pas vide. */
  const [comparaisonDegradee, setComparaisonDegradee] = useState(false)
  const [loading, setLoading] = useState(true)
  const [metric, setMetric] = useState<'obs' | 'especes'>('obs')
  const [yearOffset, setYearOffset] = useState(0)
  const activeTerritoireType = useAppStore(s => s.activeTerritoireType)
  const filters = useAppStore(s => s.filters)
  const applyFilterEvent = useAppStore(s => s.applyFilterEvent)
  const isHighlighting = filters.selectedDate !== null
  const abortRef = useRef<AbortController | null>(null)

  // Refs pour le cleanup des attributs data-selected (highlight CSS)
  const yearContainerRefs = useRef<Map<number, HTMLDivElement>>(new Map())
  const setYearRef = useCallback((year: number, el: HTMLDivElement | null) => {
    if (el) yearContainerRefs.current.set(year, el)
    else yearContainerRefs.current.delete(year)
  }, [])

  useEffect(() => {
    if (!isHighlighting) {
      yearContainerRefs.current.forEach(container => {
        container.querySelectorAll('rect[data-selected]').forEach(rect => {
          rect.removeAttribute('data-selected')
        })
      })
    }
  }, [isHighlighting])

  useEffect(() => {
    if (!codeZone || !activeTerritoireType) return

    abortRef.current?.abort()
    const controller = new AbortController()
    abortRef.current = controller
    setLoading(true)
    setDegrade(null)

    loadTerritoireCalendar(activeTerritoireType, codeZone, metric, controller.signal)
      .then(result => {
        if (!controller.signal.aborted) {
          setData(result.days)
          // Story A5 — `days: []` + `degrade` ⇒ encart nommé, jamais le vide muet.
          setDegrade(result.degrade ?? null)
          setLoading(false)
        }
      })
      .catch(err => {
        if (!controller.signal.aborted) {
          console.error('Erreur chargement calendar:', err)
          setData([])
          setLoading(false)
        }
      })

    return () => controller.abort()
  }, [codeZone, activeTerritoireType, metric])

  useEffect(() => {
    setComparisonData([])
    setComparaisonDegradee(false)
    if (!comparisonCode || !activeTerritoireType) return
    const controller = new AbortController()

    loadTerritoireCalendar(activeTerritoireType, comparisonCode, metric, controller.signal)
      .then(result => {
        // ⛔ Le territoire de COMPARÉ peut lui aussi être dégradé : `days` est alors vide, et
        // la superposition s'affiche à zéro **sous son propre libellé**. Le visiteur lit le nom
        // du PNR au-dessus d'un miroir plat et en conclut qu'il n'y porte aucune observation —
        // sur une zone qui en porte un demi-million. C'est le même mensonge que le `[]` nu de la
        // route, remonté d'un cran, et il ne coûte qu'une mention pour le tuer.
        // ⚠️ Pas d'encart ici : la comparaison est secondaire, et un second encart masquerait
        // le calendrier principal, qui lui est bon. Relevé en revue adverse le 2026-09-13.
        if (!controller.signal.aborted) {
          setComparisonData(result.days)
          setComparaisonDegradee(Boolean(result.degrade))
        }
      })
      .catch(err => {
        if (!controller.signal.aborted) {
          console.error('Erreur chargement calendar comparaison:', err)
          setComparisonData([])
          setComparaisonDegradee(false)
        }
      })

    return () => controller.abort()
  }, [comparisonCode, activeTerritoireType, metric])

  useEffect(() => { setYearOffset(0) }, [codeZone, activeTerritoireType])

  const comparisonDayValues = useMemo<Map<string, number>>(() => {
    if (!comparisonCode || comparisonData.length === 0) return new Map()
    const map = new Map<string, number>()
    comparisonData.forEach(d => {
      const v = typeof d.value === 'number' ? d.value : Number(d.value)
      if (Number.isFinite(v)) map.set(d.day, v)
    })
    return map
  }, [comparisonCode, comparisonData])

  const { years, today, currentMonth } = useMemo(() => {
    const now = new Date()
    const currentYear = now.getFullYear()
    const todayStr = now.toISOString().substring(0, 10)
    const curMonth = now.getMonth() + 1
    const anchorYear = currentYear - yearOffset
    const yrs: { year: number; from: string; to: string; isCurrent: boolean }[] = []
    for (let y = anchorYear - 3; y <= anchorYear; y++) {
      yrs.push({
        year: y,
        from: `${y}-01-01`,
        to: y === currentYear ? todayStr : `${y}-12-31`,
        isCurrent: y === currentYear,
      })
    }
    return { years: yrs, today: todayStr, currentMonth: curMonth }
  }, [yearOffset])

  const minDataYear = useMemo(() => {
    if (data.length === 0) return null
    return Math.min(...data.map(d => parseInt(d.day.substring(0, 4))))
  }, [data])

  const selectedAnneeList = useMemo(() => {
    const a = filters.selectedAnnee
    if (a === null) return null
    const arr = Array.isArray(a) ? a : [a]
    return arr.length > 0 ? arr : null
  }, [filters.selectedAnnee])

  // story 18-59 (AC-T) — filtre MOIS client (parité fiche). Le calendrier territoire filtrait déjà la
  // fenêtre par ANNÉES (`selectedAnneeList`) ; on ajoute le MOIS (`selectedMois ∋ getMonth`). Route
  // `/api/territoires/calendar` INCHANGÉE (aucun param). Les discriminants (LR/réglementaire/groupe) ne
  // s'appliquent PAS au calendrier territoire (NO-GO — prérequis VM `(cd_ref × jour × zone)`, hors-scope).
  const selectedMoisList = useMemo(() => {
    const m = filters.selectedMois
    if (m === null) return null
    const arr = Array.isArray(m) ? m : [m]
    return arr.length > 0 ? arr : null
  }, [filters.selectedMois])

  const activeYears = useMemo(() => {
    if (selectedAnneeList !== null) {
      const currentYear = new Date().getFullYear()
      return [...selectedAnneeList].sort((a, b) => a - b).map(y => ({
        year: y,
        from: `${y}-01-01`,
        to: y === currentYear ? today : `${y}-12-31`,
        isCurrent: y === currentYear,
      }))
    }
    return years
  }, [selectedAnneeList, years, today])

  // Story backlog-sensibilite-11 (AC9) : signal `hachures` coupé ⇒ aucun jour dit non localisé.
  const hachures = hachuresDiffusionVisible(useDiffusionAffichage())
  const dataInRange = useMemo(
    () =>
      (hachures ? data : data.map(({ non_localise: _nl, ...jour }) => jour)).filter(
        d =>
          d.day >= activeYears[0].from &&
          d.day <= activeYears[activeYears.length - 1].to &&
          // story 18-59 (AC-T) — garde le jour seulement si son mois ∈ selectedMois (ou aucun mois posé).
          (selectedMoisList === null || selectedMoisList.includes(Number(d.day.slice(5, 7)))),
      ),
    [data, activeYears, selectedMoisList, hachures]
  )

  // Story backlog-vue-tableau-5 (D5-3) : les jours lus par une route ne se reconstruisent pas depuis
  // les observations. La Vue tableau projette ceux que la présentation reçoit, sous la bascule
  // affichée ; rien n'est publié tant que la grille n'est pas dessinée (chargement, dégradé, vide).
  const dessine = !loading && !degrade && dataInRange.length > 0
  useEffect(() => {
    onEtatVue?.({ props: dessine ? { data: dataInRange, metric } : undefined })
  }, [onEtatVue, dessine, dataInRange, metric])

  const currentYearClip = useMemo(() => {
    if (currentMonth >= 12) return undefined
    const eM = currentMonth + 0.5
    const pct = ((1 - eM / 12) * 100).toFixed(1)
    const px = (eM * 5 - 40).toFixed(1)
    return `inset(0 calc(${pct}% + ${px}px) 0 0)`
  }, [currentMonth])

  const toggleMetric = useCallback(() => {
    setMetric(prev => prev === 'obs' ? 'especes' : 'obs')
  }, [])

  const hasComparison = !!comparisonCode && !!comparisonTerritoireLabel && !!currentTerritoireLabel

  const handleSelect = useCallback((sel: ChartSelection) => {
    if (sel.dim === 'date') {
      applyFilterEvent({ filterKey: 'selectedDate', value: sel.value, source: 'CalendarObservations' })
    }
  }, [applyFilterEvent])

  if (loading) {
    return (
      <div className="h-full flex items-center justify-center">
        {/* Story backlog-chargement-orbes (D6) : le chargement du site, à la place du squelette.
            `min-h-28` : la hauteur de l'ancien squelette (trois barres et le texte), la grille ne
            saute pas à l'arrivée des données. */}
        <div className="min-h-28 flex flex-col items-center justify-center gap-3">
          <Spinner taille={64} surface="calendrier" />
          <p className="text-sm text-gray-400 mt-2">Chargement du calendrier...</p>
        </div>
      </div>
    )
  }

  // Story A5 — le territoire est trop volumineux (ou la requête a été coupée). ⛔ Ce test
  // vient AVANT `data.length === 0` : sinon le visiteur lirait « Aucune donnée journalière
  // disponible pour ce territoire » sur une zone qui en porte un demi-million, et il aurait
  // toutes les raisons de le croire.
  if (degrade) {
    return (
      <div className="h-full flex items-center justify-center p-4">
        <TerritoireVolumineuxNotice degrade={degrade} surface="le calendrier" />
      </div>
    )
  }

  if (data.length === 0) {
    // B2 — ⚠️ SEUL site du lot à garder son suffixe en dur, et c'est délibéré. `data` vient
    // de `loadTerritoireCalendar(type, code, metric)`, une route qui ne reçoit AUCUN filtre
    // (calendrier non filtrable à la source : VM au grain zone, NO-GO documenté). Ce vide-ci
    // est donc toujours territorial, et lui laisser `portee="territoire"` ferait dire « pour
    // ce filtre » en comparaison — le mensonge de B2, retourné.
    // Le site suivant (`dataInRange`), lui, EST filtrable (mois/années appliqués côté client,
    // story 18-59) : il garde `portee="territoire"`.
    return <NoDataAnimation message="Aucune donnée journalière disponible pour ce territoire" /> // portee-vide-exempt: route calendrier non filtrée (grain zone) — ce vide ne peut pas venir du filtre
  }

  const canGoBack = selectedAnneeList === null && minDataYear !== null && years[0].year - 1 > minDataYear
  const canGoForward = selectedAnneeList === null && yearOffset > 0

  const rangeLabel = selectedAnneeList !== null
    ? selectedAnneeList.length === 1
      ? String(selectedAnneeList[0])
      : `${selectedAnneeList[0]} — ${selectedAnneeList[selectedAnneeList.length - 1]}`
    : `${years[0].year} — ${years[3].year}`

  const navBar = (
    <div className="flex items-center justify-between mb-2">
      {selectedAnneeList === null ? (
        <button
          onClick={() => setYearOffset(o => o + 4)}
          disabled={!canGoBack}
          className="text-xs px-2 py-1 rounded-md bg-white/60 hover:bg-white/80 transition-colors disabled:opacity-30 disabled:cursor-not-allowed flex items-center gap-1"
        >
          ← Années précédentes
        </button>
      ) : <div />}
      <div className="flex items-center gap-2">
        <span className="text-xs text-gray-500">{rangeLabel}</span>
        <button
          onClick={toggleMetric}
          className="text-xs px-2 py-1 rounded-md bg-white/60 hover:bg-white/80 transition-colors"
        >
          {metric === 'obs' ? 'Observations' : 'Espèces distinctes'}
        </button>
      </div>
      {selectedAnneeList === null ? (
        <button
          onClick={() => setYearOffset(o => Math.max(0, o - 4))}
          disabled={!canGoForward}
          className="text-xs px-2 py-1 rounded-md bg-white/60 hover:bg-white/80 transition-colors disabled:opacity-30 disabled:cursor-not-allowed flex items-center gap-1"
        >
          Années suivantes →
        </button>
      ) : <div />}
    </div>
  )

  if (dataInRange.length === 0) {
    return (
      <div className="h-full flex flex-col">
        {navBar}
        <NoDataAnimation message={`Aucune observation enregistrée sur la période ${rangeLabel}`} portee="territoire" />
      </div>
    )
  }

  return (
    <div className="h-full flex flex-col">
      {navBar}
      <CalendarObservationsPresentation
        years={activeYears}
        data={dataInRange}
        metric={metric}
        onSelect={handleSelect}
        isHighlighting={isHighlighting}
        selectedDates={filters.selectedDate as string | string[] | null}
        currentYearClip={currentYearClip}
        comparisonDayValues={hasComparison ? comparisonDayValues : undefined}
        currentTerritoireLabel={hasComparison ? currentTerritoireLabel : undefined}
        comparisonTerritoireLabel={
          hasComparison
            ? comparaisonDegradee
              ? `${comparisonTerritoireLabel} (données indisponibles)`
              : comparisonTerritoireLabel
            : undefined
        }
        setYearRef={setYearRef}
      />
    </div>
  )
}
