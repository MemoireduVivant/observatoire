// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

'use client'

/**
 * `ChartExportButton` — menu d'actions/export d'une carte graphique, *world-agnostic* (Epic 19,
 * story 19-10, ADR-19-11). PARTAGÉ par les DEUX mondes (territoire + fiche) : un seul composant rend
 * le menu et déclenche la capture PNG ⇒ « improve-once-benefit-both ». L'affordance est UNIQUE (celle
 * du territoire : hover, `var(--color-accent)`, bouton principal « Infos » sinon « PNG » + chevron) —
 * l'ancienne affordance fiche `...` `MoreHorizontal` (ADR-19-09) est ABANDONNÉE.
 *
 * Frontière de variation = `useChartActionsHost()` (socle 19-9) : la VISIBILITÉ de chaque capacité
 * passe par `host.isEnabled(cap)` (territoire `adminFeaturesConfig.chart_*` vs cascade fiche
 * `flagFiche` — politique ENTIÈREMENT encapsulée derrière le host, le composant ignore le « comment »).
 * La PRÉSENCE d'une action (info text dispo, table projetable, export données) reste portée par la
 * présence du callback correspondant (le call-site ne le passe pas si l'action est indisponible) ⇒
 * zéro option morte/grisée. La capture PNG passe par `captureChartWithExportCard(liveNode, host, key)`
 * (DOM live, ADR-19-02 mode via Contexte). AUCUN `useAppStore`, AUCUN symbole d'un seul monde.
 */

import { useState, useRef, useCallback, useEffect, useId, type ReactNode, type RefObject } from 'react'
import { createPortal } from 'react-dom'
import { Download, ChevronDown, Info, MoreHorizontal } from 'lucide-react'
import { captureChartWithExportCard } from '@/utils/exportCardCapture'
import { useChartActionsHost } from '@/lib/chart-actions/ChartActionsHostContext'
import { nomFichierPng } from '@/lib/chart-actions/nomFichierPng'
import { useGabarit } from '@/hooks/useGabarit'
import { CIBLE_TACTILE_GROUPEE } from '@/lib/responsive/touchTargets'
import { gesteDe } from '@/lib/responsive/geste'
import { useStatCalqueHote } from '@/components/visu/StatCalqueHote'
import StatOverlay from '@/components/visu/StatOverlay'
import ActionsMenuList from './ActionsMenuList'

interface ChartExportButtonProps {
  /** `ref` vers le nœud DOM LIVE du graphe (territoire `chartRef` / fiche `chartZoneRef` slot 19-7). */
  chartRef: RefObject<HTMLDivElement | null>
  /** Clé de la visu (territoire `StatsKeys` ou clé fiche-native) — `host.getExportCardMeta(chartKey)` + nom de fichier. */
  chartKey: string
  /** Ouvre le panneau d'info (call-site) — absent ⇒ pas d'option Info, même si `isEnabled('info')`. */
  onShowInfo?: () => void
  /** Ouvre le plein écran (call-site) — absent ⇒ pas d'option Plein écran. */
  onFullscreen?: () => void
  /** Toggle la vue tableau (call-site) — absent (famille non projetable) ⇒ pas d'option Tableau. */
  onTable?: () => void
  /**
   * Export CSV/données — n'est PAS une `ChartCapability` (enum fermé, ADR-19-07/19-11) : la PRÉSENCE
   * du callback est la SEULE porte (zéro option morte). Les DEUX mondes le passent désormais, chacun
   * ne le fournissant que si activé + matière dispo : territoire = `adminFeaturesConfig.chart_data_export
   * !== false` ∩ `dataExtractor` (`ZoneDashboards`) ; fiche = cascade `flagFicheDataExport(features)` ∩
   * `buildFicheTableData !== null` (`FicheCrossFilterBindingBase`, story 19-11 — renverse ADR-19-07).
   */
  onDataExport?: () => void
  /** Copie le code embed (call-site) — absent ⇒ pas d'option Embed, même si `isEnabled('embed')`. */
  onEmbed?: () => void
  /** Canal d'erreur d'export (callback world-agnostic) — territoire câble `store.notify`, fiche `undefined` (⇒ console.error). */
  onError?: (message: string) => void
  /**
   * Story backlog-smartphone-8 : contenu du calque Infos sous 1024 (`StatInfoBox` en variante
   * `calque`). Absent ⇒ « Infos » appelle `onShowInfo`, comme sur ordinateur (repli sûr).
   */
  contenuInfos?: ReactNode
  /** Idem pour la Vue tableau (`ChartDataTable` en variante `calque`) ; absent ⇒ `onTable`. */
  contenuTableau?: ReactNode
}

export default function ChartExportButton({
  chartRef,
  chartKey,
  onShowInfo,
  onFullscreen,
  onTable,
  onDataExport,
  onEmbed,
  onError,
  contenuInfos,
  contenuTableau,
}: ChartExportButtonProps) {
  const host = useChartActionsHost()
  // Story backlog-smartphone-8 (D8-2) : LE seul décideur de largeur du menu d'une stat. Sous
  // 1024 (R-2, quel que soit le pointeur), Infos, Vue tableau et menu passent dans le calque de
  // la stat. ⛔ Forme POSITIVE obligatoire (G11) : `null` (SSR, premier rendu) ⇒ ordinateur.
  // ⛔ Sans hôte de calque (site non converti), comportement d'ordinateur : jamais un bouton mort.
  const gabarit = useGabarit()
  const etroit = gabarit === 'petit' || gabarit === 'moyen'
  const calque = useStatCalqueHote()
  const enCalque = etroit && calque !== null
  const idCalque = useId()
  const [open, setOpen] = useState(false)
  const [exporting, setExporting] = useState(false)
  const exportingRef = useRef(false)
  const closeTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const mountedRef = useRef(true)
  useEffect(() => { return () => { mountedRef.current = false } }, [])
  // Story `backlog-vue-tableau-2` (AC3) : l'entrée « Vue tableau » de la liste disparaît au clic ;
  // le focus revient d'abord au chevron, que la table rendra à sa fermeture (Échap ou croix).
  const refChevron = useRef<HTMLButtonElement>(null)

  const contenuOuvert = calque?.etat?.contenu
  const fermerCalque = calque?.fermer
  useEffect(() => {
    if (etroit || !fermerCalque) return
    if (contenuOuvert === 'infos' || contenuOuvert === 'tableau' || contenuOuvert === 'actions') fermerCalque()
  }, [etroit, contenuOuvert, fermerCalque])

  // Calque ouvert dont le contenu a disparu (données rechargées, capacité désactivée) : le portail
  // rend `null` mais l'état resterait posé (plancher, écoutes, `aria-expanded`). On le referme.
  const contenuAbsent =
    (contenuOuvert === 'infos' && !contenuInfos) ||
    (contenuOuvert === 'tableau' && !contenuTableau) ||
    (contenuOuvert === 'actions' && !host.isEnabled('png') && !onShowInfo && !onFullscreen && !onTable && !onDataExport && !onEmbed)
  useEffect(() => {
    if (enCalque && contenuAbsent) fermerCalque?.()
  }, [enCalque, contenuAbsent, fermerCalque])

  // Story backlog-smartphone-8 (R-1) — au DOIGT en grand gabarit (iPad en paysage), le navigateur
  // synthétise `mouseenter` avant le `click` du même toucher : le survol ouvrait la liste, le clic
  // la rebasculait fermée. Le survol ne vaut que pour une vraie souris, lue au `pointerdown`.
  const toucherRecent = useRef(false)
  const handlePointerDown = useCallback((e: { pointerType: string }) => {
    toucherRecent.current = gesteDe(e.pointerType) === 'doigt'
  }, [])

  const handleMouseEnter = useCallback(() => {
    if (toucherRecent.current) return
    if (closeTimer.current) { clearTimeout(closeTimer.current); closeTimer.current = null }
    setOpen(true)
  }, [])

  const handleMouseLeave = useCallback(() => {
    if (toucherRecent.current) return
    closeTimer.current = setTimeout(() => setOpen(false), 150)
  }, [])

  const exportPng = async () => {
    if (!chartRef.current || exportingRef.current) return
    exportingRef.current = true
    setExporting(true)
    setOpen(false)

    try {
      // Capture du DOM LIVE déjà peint (chemin unique) ; `host.getExportCardMeta` alimente le wrap.
      const dataUrl = await captureChartWithExportCard(chartRef.current, host, chartKey)
      // Story `backlog-export-png-3` : titre, sujet et jetons de filtres, plafonnés (`nomFichierPng`).
      const a = document.createElement('a')
      a.href = dataUrl
      a.download = nomFichierPng(host.getExportCardMeta(chartKey))
      a.click()
    } catch (err) {
      console.error('Erreur export graphique:', err)
      // Un seul canal (if/else, jamais `??` : `onError` retourne void). Territoire = toast store ;
      // fiche = console.error (pas de canal de toast — dette UX assumée).
      const message = "Erreur lors de l'export du graphique"
      if (onError) onError(message)
      else console.error(message)
    } finally {
      exportingRef.current = false
      if (mountedRef.current) setExporting(false)
    }
  }

  // Visibilité = capacité activée (`host.isEnabled`) ∩ action disponible (callback présent). Zéro grisé.
  const hasInfo = host.isEnabled('info') && !!onShowInfo
  const hasFullscreen = host.isEnabled('fullscreen') && !!onFullscreen
  const hasTable = host.isEnabled('table') && !!onTable
  const hasPng = host.isEnabled('png')
  const hasDataExport = !!onDataExport
  const hasEmbed = host.isEnabled('embed') && !!onEmbed

  const hasDropdownItems = hasFullscreen || hasTable || hasPng || hasDataExport || hasEmbed
  const hasPrimary = hasInfo || hasPng

  // Rien à afficher du tout — ne pas rendre le composant
  if (!hasPrimary && !hasDropdownItems) return null

  return (
    <div className="relative">
      <div className="relative flex items-center">
        {/* Bouton principal : Infos si disponible, sinon PNG standard (si activé) */}
        {hasInfo ? (
          <button
            onClick={(e) => {
              if (enCalque && contenuInfos) calque.basculer('infos', e.currentTarget)
              else onShowInfo?.()
            }}
            aria-expanded={enCalque && contenuInfos ? contenuOuvert === 'infos' : undefined}
            aria-controls={enCalque && contenuOuvert === 'infos' ? `${idCalque}-infos` : undefined}
            title="Informations sur ce graphique"
            className={`flex items-center gap-1 ${hasDropdownItems ? 'rounded-l-md' : 'rounded-md'} px-2 py-1 text-xs text-(--color-on-accent) hover:brightness-90 transition-[filter]`}
            style={{ background: 'var(--color-accent)' }}
          >
            <Info className="w-3 h-3" />
            Infos
          </button>
        ) : hasPng ? (
          <button
            onClick={exportPng}
            disabled={exporting}
            title="Exporter en PNG"
            className={`flex items-center gap-1 ${hasDropdownItems ? 'rounded-l-md' : 'rounded-md'} px-2 py-1 text-xs text-(--color-on-accent) hover:brightness-90 transition-[filter] disabled:opacity-50`}
            style={{ background: 'var(--color-accent)' }}
          >
            <Download className="w-3 h-3" />
            {exporting ? '…' : 'PNG'}
          </button>
        ) : null}

        {/* Story backlog-smartphone-8 (D8-3) : sous 1024 : ⋯ qui ouvre le calque Actions de la
            stat (dans la stat, jamais hors de l'écran). Au-delà : chevron, survol et liste `w-44`
            INCHANGÉS (P7-2). */}
        {hasDropdownItems && enCalque && (
          <button
            type="button"
            onClick={(e) => calque.basculer('actions', e.currentTarget)}
            disabled={exporting}
            aria-label="Plus d'actions"
            aria-haspopup="dialog"
            aria-expanded={contenuOuvert === 'actions'}
            aria-controls={contenuOuvert === 'actions' ? `${idCalque}-actions` : undefined}
            title="Plus d'actions"
            className={`${hasPrimary ? 'rounded-r-md border-l border-white/30' : 'rounded-md'} px-1 self-stretch flex items-center justify-center ${CIBLE_TACTILE_GROUPEE} text-(--color-on-accent) hover:brightness-90 transition-[filter] disabled:opacity-50`}
            style={{ background: 'var(--color-accent)' }}
          >
            <MoreHorizontal className="w-3.5 h-3.5" aria-hidden="true" />
          </button>
        )}

        {/* Flèche — hover (desktop) ou clic (mobile) */}
        {hasDropdownItems && !enCalque && (
        // eslint-disable-next-line jsx-a11y/no-static-element-interactions -- aucun geste propre : distingue le doigt de la souris pour l'ouverture au survol ; au clavier, le chevron `<button>` ouvre le menu
        <div
          className="self-stretch"
          onPointerDown={handlePointerDown}
          onPointerEnter={handlePointerDown}
          onMouseEnter={handleMouseEnter}
          onMouseLeave={handleMouseLeave}
        >
          <button
            ref={refChevron}
            onClick={() => setOpen((v) => !v)}
            disabled={exporting}
            aria-label="Options d'export"
            aria-expanded={open}
            aria-haspopup="true"
            title="Options d'export"
            className={`${hasPrimary ? 'rounded-r-md border-l border-white/30' : 'rounded-md'} px-1 h-full flex items-center text-(--color-on-accent) hover:brightness-90 transition-[filter] disabled:opacity-50`}
            style={{ background: 'var(--color-accent)' }}
          >
            <ChevronDown className="w-3 h-3" aria-hidden="true" />
          </button>

          {/* Dropdown : contenu écrit une fois dans `ActionsMenuList` (variante `liste`, DOM d'avant). */}
          {open && (
            // eslint-disable-next-line jsx-a11y/no-static-element-interactions -- aucun geste propre : garde le menu ouvert pendant le survol ; au clavier, chaque entrée du menu est un bouton
            <div
              className="absolute right-0 top-full mt-1 w-44 rounded-lg shadow-xl border border-white/10 overflow-hidden z-20"
              style={{ background: 'var(--color-accent)' }}
              onMouseEnter={handleMouseEnter}
              onMouseLeave={handleMouseLeave}
            >
              <ActionsMenuList
                variante="liste"
                onPleinEcran={hasFullscreen ? () => { setOpen(false); onFullscreen?.() } : undefined}
                onTableau={hasTable ? () => { setOpen(false); refChevron.current?.focus(); onTable?.() } : undefined}
                onPng={hasPng ? exportPng : undefined}
                onDonnees={hasDataExport ? () => { setOpen(false); onDataExport?.() } : undefined}
                onEmbed={hasEmbed ? () => { setOpen(false); onEmbed?.() } : undefined}
              />
            </div>
          )}
        </div>
        )}
      </div>
      {enCalque && calque.zone && calque.etat && (() => {
        const etat = calque.etat
        const titreStat = host.getExportCardMeta(chartKey).title
        const commun = { titreStat, onFermer: calque.fermer, declencheur: etat.declencheur }
        if (etat.contenu === 'actions') {
          return createPortal(
            <StatOverlay key="actions" {...commun} id={`${idCalque}-actions`} panneau="Actions" etiquetteFermer="Fermer les actions" focusInitial="premier-controle">
              <div className="py-1">
                <ActionsMenuList
                  variante="calque"
                  onInfos={hasInfo ? () => { if (contenuInfos) calque.ouvrir('infos'); else { calque.fermer(); onShowInfo?.() } } : undefined}
                  onPleinEcran={hasFullscreen ? () => { calque.fermer(); onFullscreen?.() } : undefined}
                  onTableau={hasTable ? () => { if (contenuTableau) calque.ouvrir('tableau'); else { calque.fermer(); onTable?.() } } : undefined}
                  // PNG : le calque reste ouvert, il est exclu de la capture (AC8).
                  onPng={hasPng ? exportPng : undefined}
                  onDonnees={hasDataExport ? () => { calque.fermer(); onDataExport?.() } : undefined}
                  onEmbed={hasEmbed ? () => { calque.fermer(); onEmbed?.() } : undefined}
                />
              </div>
            </StatOverlay>,
            calque.zone,
          )
        }
        if (etat.contenu === 'infos' && contenuInfos) {
          return createPortal(
            <StatOverlay key="infos" {...commun} id={`${idCalque}-infos`} panneau="Infos" etiquetteFermer="Fermer les infos">
              {contenuInfos}
            </StatOverlay>,
            calque.zone,
          )
        }
        if (etat.contenu === 'tableau' && contenuTableau) {
          return createPortal(
            <StatOverlay key="tableau" {...commun} id={`${idCalque}-tableau`} panneau="Vue tableau" etiquetteFermer="Fermer la vue tableau">
              {contenuTableau}
            </StatOverlay>,
            calque.zone,
          )
        }
        return null
      })()}
    </div>
  )
}
