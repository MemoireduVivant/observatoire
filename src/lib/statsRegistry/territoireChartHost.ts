// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * `territoireChartHost` — adaptateur TERRITOIRE du port `ChartHost` (Epic 19, ADR-19-01).
 *
 * Symétrique de `ficheChartHost`, mais TERRITOIRE-LAND : il PEUT importer `useAppStore`
 * (singleton territoire). Placé en `src/lib/statsRegistry/` (PAS `src/lib/charts/` transverse,
 * PAS `src/components/export/` interdit) — garde grep #3/#4.
 *
 * Parité : `capabilities` = `deriveCapabilities(...)` ∩ flags territoire GLOBAUX
 * (`features.chart_*`, PAS la cascade fiche). `buildTableData`/`buildEmbedUrl`/`resolveInfoText`/
 * `getSubjectLabel` sont câblés sur les sources territoire EXISTANTES (réutilisation pure — le
 * call-site `ZoneDashboards` passe ce qu'il calcule déjà ; aucune donnée neuve n'est créée).
 *
 * ⚠️ Le fallback legacy `?? useAppStore.getState().filters` du fil 1 vit dans `ChartExportButton`
 * (AC E), PAS ici : `getFilterSnapshot` retourne directement `useAppStore.getState().filters`.
 */
import { useAppStore } from '@/store/useAppStore'
import type { ChartHost, ChartActionTarget, FilterSnapshot } from '@/lib/charts/ChartHost'
import {
  deriveCapabilities,
  type DeriveCapabilitiesKind,
} from '@/lib/charts/deriveCapabilities'
import { CAPABILITY_TO_FEATURE_KEY, type FicheFlagFeatures } from '@/lib/charts/ficheFlags'
import type { ChartTableData } from '@/utils/chartDataExport'

/** Sujet territoire — `{ primaire: nom_zone, secondaire: type de territoire }`. */
export interface TerritoireChartSubject {
  primaire: string
  secondaire?: string
}

export interface TerritoireChartHostInput {
  target: ChartActionTarget
  /**
   * Flags territoire GLOBAUX (`adminFeaturesConfig` = `AdminConfig['features'] | null`).
   * Convention territoire (parité `ZoneDashboards`) : capacité ON sauf si la clé `chart_*`
   * vaut explicitement `false` (`!== false` ⇒ `undefined`/`null` features ⇒ tout ON).
   */
  features: FicheFlagFeatures | null
  subject: TerritoireChartSubject
  /** Données tabulaires DÉJÀ calculées par le call-site (`stat.dataExtractor`). Absent ⇒ null. */
  tableData?: ChartTableData | null
  /** URL d'embed DÉJÀ générée par le call-site (`generateEmbedUrl`). Absent ⇒ null. */
  embedUrl?: string | null
  /** Texte d'info DÉJÀ résolu par le call-site (`resolveStatInfo().method`). Absent ⇒ null. */
  infoText?: string | null
}

/**
 * Construit le `ChartHost` territoire. Fil 1 → `useAppStore.getState().filters` (lu au clic) ;
 * fil 3 → `onError` câblé sur `store.notify({ type:'error' })`.
 */
export function territoireChartHost(input: TerritoireChartHostInput): ChartHost {
  const derived = deriveCapabilities({
    kind: input.target.kind as DeriveCapabilitiesKind,
    presentationKind: input.target.presentationKind,
  })
  // ∩ flags GLOBAUX territoire — convention `!== false` (undefined/null ⇒ ON, parité ZoneDashboards).
  const features = input.features
  const capabilities = derived.filter(
    (c) => features?.[CAPABILITY_TO_FEATURE_KEY[c]] !== false,
  )

  return {
    // Fil 1 — lu AU CLIC (vanilla `getState`). Le `?? legacy` éventuel vit côté ChartExportButton.
    getFilterSnapshot: (): FilterSnapshot =>
      useAppStore.getState().filters as unknown as FilterSnapshot,
    getSubjectLabel: () => ({ primaire: input.subject.primaire, secondaire: input.subject.secondaire }),
    buildTableData: () => input.tableData ?? null,
    buildEmbedUrl: () => input.embedUrl ?? null,
    resolveInfoText: () => input.infoText ?? null,
    // Fil 3 — territoire câble le toast store (notify), contrairement à la fiche (undefined).
    onError: (message: string) =>
      useAppStore.getState().notify({ type: 'error', message }),
    capabilities,
  }
}
