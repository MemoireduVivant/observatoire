// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

'use client'

import React, { useState, useCallback } from 'react'
import { Download, Loader2, Archive, FileSpreadsheet, FileText, Map } from 'lucide-react'
import { exportToCSV, exportToXLSX, buildFilterSuffix } from '@/utils/dataExport'
import { normalizeFilename, formatDateDDMMYYYY } from '@/utils/formatters'
import type { SpeciesData } from '@/utils/dataJoiner'
import { useShareWorld } from '@/components/share/ShareContext'
import ScopeSegmented from '@/components/share/ui/ScopeSegmented'
import { loadTerritoireGpkg, describeGpkgError } from '@/lib/data/share'
import { buildFicheRepartitionCsvBlob } from '@/lib/fiches/ficheRepartitionCsv'

/**
 * Onglet « Données » — grille 2×2 + bandeau (story 14-3, commit 4 / AC11, D13).
 *
 * REFONTE DE PRÉSENTATION SEULE : les 4 handlers gardent leur comportement au mot près,
 * `describeGpkgError` (livré par 14-1) compris. Ce qui change est l'agencement — une colonne de
 * 4 boutons quasi identiques (« Télécharger CSV », « Télécharger XLSX »…) ne dit pas à qui chaque
 * format s'adresse ; 4 cartes avec un contexte, si.
 *
 * ⚠️ D13a — AUCUNE ESTIMATION DE POIDS. Le §4ter proposait « 199 taxons · ~2 Mo » : aucune source
 * ne donne le poids avant de générer le blob. L'inventer afficherait un chiffre faux comme un
 * fait. `speciesData.size` est exact, `filterSummary` vient du world : on n'affiche que ce qu'on
 * sait. Un ordre de grandeur réel se mesure (générer puis mettre en cache) — story à part.
 *
 * AC12 — plus de lecture directe du store : les filtres des métadonnées CSV/XLSX viennent de
 * `world.filters`, donc l'onglet suit la surface qui le monte.
 */

export interface DonneesTabProps {
  speciesData: Map<string, SpeciesData> | null
  nomZone: string
  typeZone: string
  periodeDebut: number
  periodeFin: number
  type: string
  code: string
  onDownloadZip: () => void
  zipLoading: boolean
  /** Fournisseur de données du tenant (métadonnées CSV/XLSX) — fallback neutre côté util (story prep-postepic10-6). */
  dataProvider?: string
  /**
   * Feuille plein écran servie (backlog-smartphone-3, D4) : décidé PAR LE TRONC, jamais ici (G10,
   * `gabaritsCablage.test.ts`). En feuille, cet onglet ne défile plus seul : le corps de la
   * feuille est le seul scroller.
   */
  enFeuille?: boolean
}

interface ExportCardProps {
  icon: React.ReactNode
  format: string
  context: string
  onClick: () => void
  disabled: boolean
  loading?: boolean
  loadingLabel?: string
  actionLabel: string
}

function ExportCard({ icon, format, context, onClick, disabled, loading, loadingLabel, actionLabel }: ExportCardProps) {
  return (
    <div className="flex flex-col gap-2 p-4 rounded-xl border border-green-900/10 bg-white/50">
      <span className="flex items-center gap-2 text-sm font-medium text-(--color-primary-800)">
        {icon}
        {format}
      </span>
      <p className="text-xs text-gray-400 flex-1">{context}</p>
      <button
        onClick={onClick}
        disabled={disabled}
        className="flex items-center justify-center gap-2 px-4 py-2 rounded-lg border border-gray-200 bg-white/60 hover:bg-white/90 disabled:opacity-40 disabled:cursor-not-allowed transition-colors text-gray-700 text-xs w-full"
      >
        {loading ? (
          <>
            <Loader2 className="w-3.5 h-3.5 animate-spin" />
            {loadingLabel ?? 'Génération…'}
          </>
        ) : (
          <>
            <Download className="w-3.5 h-3.5" />
            {actionLabel}
          </>
        )}
      </button>
    </div>
  )
}

export default function DonneesTab({
  speciesData,
  nomZone,
  typeZone,
  periodeDebut,
  periodeFin,
  type,
  code,
  onDownloadZip,
  zipLoading,
  dataProvider,
  enFeuille = false,
}: DonneesTabProps) {
  // En feuille, aucun défilement propre (un seul scroller, D4 de backlog-smartphone-3).
  const defilement = enFeuille ? '' : ' overflow-y-auto'
  const [xlsxLoading, setXlsxLoading] = useState(false)
  const [gpkgLoading, setGpkgLoading] = useState(false)
  const [exportError, setExportError] = useState<string | null>(null)
  // Story 14-11 (AC4) — vrai quand la dernière erreur GPKG est une indisponibilité du
  // module natif (503 `native-unavailable`). Gouverne le repli CSV inline du bandeau.
  const [gpkgErrorNative, setGpkgErrorNative] = useState(false)
  const world = useShareWorld()
  const filters = world.filters
  const { hasActiveFilters } = world.snapshot()
  // 14-12 (D3) — le toggle périmètre est RELOCALISÉ ici (surface territoire), au plus près de ce
  // qu'il pilote (le compte de taxons + les formats). Même état `shareMode` que le header : c'est
  // ce header qui le masque désormais sur cet onglet (`ShareExportModal.tsx`).
  const { shareMode, setShareMode, scopeLabels } = world

  const handleCSV = useCallback(() => {
    if (!speciesData) return
    setExportError(null)
    setGpkgErrorNative(false)
    try {
      exportToCSV(speciesData, nomZone, typeZone, periodeDebut, periodeFin, filters, dataProvider)
    } catch {
      setExportError('Erreur lors de l’export CSV. Veuillez réessayer.')
    }
  }, [speciesData, nomZone, typeZone, periodeDebut, periodeFin, filters, dataProvider])

  const handleXLSX = useCallback(async () => {
    if (!speciesData) return
    setXlsxLoading(true)
    setExportError(null)
    setGpkgErrorNative(false)
    try {
      await exportToXLSX(speciesData, nomZone, typeZone, periodeDebut, periodeFin, filters, dataProvider)
    } catch {
      setExportError('Erreur lors de l’export XLSX. Veuillez réessayer.')
    } finally {
      setXlsxLoading(false)
    }
  }, [speciesData, nomZone, typeZone, periodeDebut, periodeFin, filters, dataProvider])

  const handleGPKG = useCallback(async () => {
    setGpkgLoading(true)
    setExportError(null)
    setGpkgErrorNative(false)
    try {
      const res = await loadTerritoireGpkg(type, code)
      if (!res.ok) {
        // AC4 — `res.clone()` : `describeGpkgError` consomme le corps (lecture unique),
        // on clone AVANT pour relire `reason` et décider du repli CSV inline.
        const probe = res.clone()
        setExportError(await describeGpkgError(res))
        if (res.status === 503) {
          const body = (await probe.json().catch(() => ({}))) as { reason?: string }
          setGpkgErrorNative(body.reason === 'native-unavailable')
        }
        return
      }
      const blob = await res.blob()
      const filterSuffix = buildFilterSuffix(filters)
      const safeName = normalizeFilename(nomZone) || 'territoire'
      const dateStr = formatDateDDMMYYYY(new Date())
      const middle = filterSuffix ? `_${filterSuffix}` : ''
      const filename = `gpkg-${safeName}${middle}-${dateStr}.gpkg`
      const url = URL.createObjectURL(blob)
      const a = document.createElement('a')
      a.href = url
      a.download = filename
      a.style.display = 'none'
      document.body.appendChild(a)
      a.click()
      document.body.removeChild(a)
      setTimeout(() => URL.revokeObjectURL(url), 10000)
    } catch {
      setExportError('Erreur lors de l’export GPKG. Veuillez réessayer.')
    } finally {
      setGpkgLoading(false)
    }
  }, [type, code, nomZone, filters])

  // ─── Branche FICHE (story 14-8) ────────────────────────────────────────────
  //
  // Sur une fiche espèce/taxon, le world porte `ficheRepartition` (peuplé par `buildFicheShareWorld`).
  // Le pivot territoire (`speciesData`/INSEE) n'existe pas ici : on rend UNE seule carte « CSV agrégé
  // (répartition par territoire) », grain A. ⚠️ SPECIES-AGNOSTIC — le CSV est bâti sur `rows` (sans
  // `cd_ref`), donc SEULS lieu/mois/année le rétrécissent ; les filtres espèce-niveau (sous-taxon /
  // liste rouge / réglementaire) ne s'appliquent pas (grain « pas de ventilation par espèce », AC4).
  const ficheRep = world.surface === 'fiche' ? world.ficheRepartition : undefined

  const handleFicheCSV = useCallback(() => {
    if (!ficheRep || ficheRep.rows.length === 0) return
    setExportError(null)
    setGpkgErrorNative(false)
    try {
      const blob = buildFicheRepartitionCsvBlob(ficheRep.rows, ficheRep.filters, ficheRep.identity, dataProvider)
      const safeName = normalizeFilename(ficheRep.identity.nomTaxon) || 'taxon'
      const dateStr = formatDateDDMMYYYY(new Date())
      const filename = `repartition-${safeName}-${dateStr}.csv`
      const url = URL.createObjectURL(blob)
      const a = document.createElement('a')
      a.href = url
      a.download = filename
      a.style.display = 'none'
      document.body.appendChild(a)
      a.click()
      document.body.removeChild(a)
      setTimeout(() => URL.revokeObjectURL(url), 10000)
    } catch {
      setExportError('Erreur lors de l’export CSV. Veuillez réessayer.')
    }
  }, [ficheRep, dataProvider])

  if (ficheRep) {
    // AC6 — dégradation honnête : `rows` vide (données non chargées OU supra `tooLarge`) ⇒ carte
    // désactivée avec libellé honnête, JAMAIS un CSV à 0 ligne trompeur.
    const csvUnavailable = ficheRep.rows.length === 0
    return (
      <div className={`flex flex-1 flex-col gap-4${defilement}`}>
        <div className="flex flex-col gap-1">
          <h3 className="text-sm font-medium text-gray-700">Export de la répartition</h3>
          <p className="text-xs text-gray-400">
            Répartition du taxon par territoire, telle que filtrée (lieu / mois / année).
          </p>
        </div>

        {exportError && (
          <div className="px-3 py-2 rounded-lg bg-red-50 border border-red-200 text-red-600 text-xs">
            {exportError}
          </div>
        )}

        <div className="grid grid-cols-1 gap-3">
          <ExportCard
            icon={<FileText className="w-4 h-4 text-(--color-primary-ink-site)" />}
            format="CSV agrégé (répartition par territoire)"
            context={
              csvUnavailable
                ? 'Répartition indisponible — données non chargées ou taxon trop volumineux.'
                : 'Une ligne par territoire (commune, EPCI, ZNIEFF…) : nombre d’observations et années min/max. S’ouvre dans un tableur.'
            }
            onClick={handleFicheCSV}
            disabled={csvUnavailable}
            actionLabel="Télécharger le CSV"
          />
        </div>
      </div>
    )
  }

  const hasData = !!speciesData && speciesData.size > 0

  return (
    <div className={`flex flex-1 flex-col gap-4${defilement}`}>
      {/* Bandeau récap — D13a : nombre de taxons (exact) + filtres. Jamais de poids estimé.
          14-12 (D4) — h3 ET suffixe RÉACTIFS au périmètre : sur « Territoire entier » le nombre
          se recompte tout seul (`speciesData` = `activeSpeciesData`, keyé sur `shareMode`) et le
          texte doit suivre, sinon « filtres appliqués » mentirait à trois centimètres du compte. */}
      <div className="flex flex-col gap-1">
        <h3 className="text-sm font-medium text-gray-700">
          {shareMode === 'full' ? 'Export du territoire entier' : 'Export du périmètre actuel'}
        </h3>
        <p className="text-xs text-gray-400">
          {hasData ? `${speciesData!.size} taxons` : 'Aucune donnée chargée'}
          {shareMode === 'filtered' && hasActiveFilters && ', filtres appliqués'}
        </p>
      </div>

      {/* 14-12 (D3) — segmented RELOCALISÉ : entre le bandeau récap et la grille de formats.
          Même habillage que l'onglet Partager (`PartagerTab.tsx:195`) : rangée `flex items-center`
          + label gris, sinon le pill (`inline-flex`) est ÉTIRÉ à pleine largeur par le
          `align-items: stretch` du conteneur colonne parent (traînée blanche après « Territoire
          entier »). En rangée, il épouse son contenu. */}
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-xs text-gray-500">Périmètre exporté :</span>
        <ScopeSegmented
          labels={scopeLabels}
          value={shareMode}
          onChange={setShareMode}
          filteredDisabled={!hasActiveFilters}
        />
      </div>

      {exportError && (
        <div className="flex flex-col gap-2 px-3 py-2 rounded-lg bg-red-50 border border-red-200 text-red-600 text-xs">
          <p>{exportError}</p>
          {/* AC4 — indispo INFRA (module natif) + données présentes : repli CSV inline
              (mêmes données, sans la géométrie). handleCSV nettoie le bandeau. */}
          {gpkgErrorNative && hasData && (
            <>
              <button
                type="button"
                onClick={handleCSV}
                className="self-start inline-flex items-center gap-2 px-3 py-1.5 rounded-lg border border-red-200 bg-white/70 hover:bg-white text-(--color-primary-800) transition-colors"
              >
                <FileText className="w-3.5 h-3.5" />
                Télécharger les mêmes données en CSV (sans la géométrie)
              </button>
              <p className="text-red-400">Si le problème persiste, signalez-le.</p>
            </>
          )}
          {/* AC4 — indispo INFRA mais AUCUNE donnée : le CSV serait vide aussi → pas de
              repli, message distinct orienté « aucune donnée / élargir la sélection ». */}
          {gpkgErrorNative && !hasData && (
            <p className="text-red-400">
              Aucune donnée sur ce périmètre — élargissez votre sélection avant d’exporter.
            </p>
          )}
        </div>
      )}

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <ExportCard
          icon={<FileText className="w-4 h-4 text-(--color-primary-ink-site)" />}
          format="CSV"
          context="Tableur universel — s’ouvre partout, y compris dans un éditeur de texte."
          onClick={handleCSV}
          disabled={!hasData}
          actionLabel="Télécharger CSV"
        />
        <ExportCard
          icon={<FileSpreadsheet className="w-4 h-4 text-(--color-primary-ink-site)" />}
          format="XLSX"
          context="Classeur Excel / LibreOffice — colonnes typées et mise en forme."
          onClick={handleXLSX}
          disabled={!hasData || xlsxLoading}
          loading={xlsxLoading}
          actionLabel="Télécharger XLSX"
        />
        <ExportCard
          icon={<Map className="w-4 h-4 text-(--color-primary-ink-site)" />}
          format="GPKG (QGIS)"
          context="Couche géographique — pour un SIG (QGIS, ArcGIS)."
          onClick={handleGPKG}
          disabled={gpkgLoading}
          loading={gpkgLoading}
          actionLabel="Télécharger GPKG"
        />
        <ExportCard
          icon={<Archive className="w-4 h-4 text-(--color-primary-ink-site)" />}
          format="Dossier complet (.zip)"
          context="Tout d’un coup : données, graphiques en PNG, rapport et fiche PDF."
          onClick={onDownloadZip}
          // Comportement EXISTANT conservé (fossilisé par `ShareExportModal.test.tsx`) : le ZIP
          // est le seul à dépendre de `speciesData` côté client — le GPKG, lui, est servi par
          // l'API et reste donc actif même sans données chargées.
          disabled={!hasData || zipLoading}
          loading={zipLoading}
          loadingLabel="Génération du ZIP…"
          actionLabel="Télécharger le dossier complet (.zip)"
        />
      </div>
    </div>
  )
}
