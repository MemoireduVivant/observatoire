// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Port `ChartHost` — contrat transverse du menu d'options des graphiques (Epic 19, ADR-19-01).
 *
 * Le composant partagé d'export/menu (ChartExportButton, débranché en 19-1) ne connaît
 * **aucun des deux mondes** (territoire / fiche) : chaque surface lui injecte un `ChartHost`
 * et une projection neutre `ChartActionTarget`. Ce fichier est donc volontairement isolé :
 * il n'importe **ni** `StatDefinition` (territoire) **ni** `FicheVisuEntry` (fiche)
 * — verrouillé par la grep garde #3 (story 19-0, §8.1 du cadrage).
 *
 * ⚠️ Périmètre 19-0 = **définir** le port, pas le **consommer**. `ChartExportButton`
 * continue de lire `useAppStore` directement (l.45 / l.75 / l.98) jusqu'au débranchage 19-1.
 *
 * Les 3 fils de découplage du store (vérifiés dans le code 2026-06-29) :
 *   - fil 1 — `getFilterSnapshot()` remplace `useAppStore.getState().filters`
 *     (ChartExportButton.tsx:78) ;
 *   - fil 2 — le render mode passe par le **Contexte React** `ChartRenderContext`
 *     (PAS par le port — voir ADR-19-02 / ChartRenderContext.tsx) ;
 *   - fil 3 — `onError?(message)` remplace `useAppStore.getState().notify(...)`
 *     (ChartExportButton.tsx:101). **Optionnel** : territoire câblera `store.notify`,
 *     la fiche le laissera `undefined`. Contrat de dégradation (branché en 19-1) :
 *     `if (host.onError) host.onError(msg) else console.error(msg)` — if/else et non `??`
 *     car `onError` retourne void (un `??` émettrait AUSSI le fallback). Un échec d'export
 *     non notifié côté fiche est une dette UX assumée (deferred-work), pas un bug.
 */
import type { ChartTableData } from '@/utils/chartDataExport'

/**
 * Capacités d'un graphique — union **fermée** (ADR-19-09). Le menu se construit en
 * interrogeant `capabilities[]`. **Aucune valeur `'csv'`** (export CSV exclu, ADR-19-07).
 */
export type ChartCapability = 'info' | 'fullscreen' | 'table' | 'png' | 'embed'

/**
 * Snapshot **opaque** de l'état de filtres courant — passé tel quel à la capture PNG
 * (ex. `captureChartWithExportCard`). Volontairement structurel : le port ne dépend
 * du modèle de filtres d'aucun des deux mondes. Chaque surface fournit son objet de
 * filtres concret (territoire = `useAppStore.getState().filters`, fiche = store factory),
 * structurellement compatible.
 */
export type FilterSnapshot = Record<string, unknown>

/**
 * Nature de l'entrée projetée — neutre, partagée par les deux registres
 * (territoire `StatDefinition.kind`, fiche `FicheVisuEntry.kind`).
 */
export type ChartActionKind = 'chart' | 'table' | 'kpi' | 'map'

/**
 * Projection **neutre** d'une entrée de registre vers ce que le composant partagé voit.
 * Produite par un adaptateur propre à chaque monde (`StatDefinition → ChartActionTarget`,
 * `FicheVisuEntry → ChartActionTarget`, story 19-1). Le composant partagé ne voit
 * **que** ceci + le `ChartHost`.
 *
 * `presentationKind` reste un `string` neutre en 19-0 (l'union exacte des présentations
 * projetables en table est tranchée en 19-3) — ne pas le coupler ici.
 */
export interface ChartActionTarget {
  statKey: string
  label: string
  presentationKind?: string
  kind: ChartActionKind
}

/**
 * Le port injecté par chaque surface. Interface **mince** : tout l'accès au monde
 * (filtres, sujet, table, embed, info, erreur) passe par ces méthodes — jamais par un
 * import direct du store ou des types territoire/fiche.
 */
export interface ChartHost {
  /** Fil 1 — snapshot de filtres pour la capture PNG (remplace `getState().filters`). */
  getFilterSnapshot(): FilterSnapshot
  /** Libellé du sujet : territoire (nom/type) ou taxon (nom_valide/rang). */
  getSubjectLabel(): { primaire: string; secondaire?: string }
  /** Données tabulaires pour la vue table — `null` ⇒ capability `'table'` absente. */
  buildTableData(): ChartTableData | null
  /** URL d'embed — `null` ⇒ capability `'embed'` absente/désactivée. */
  buildEmbedUrl(): string | null
  /** Texte d'info contextuel — `null` ⇒ pas d'info disponible. */
  resolveInfoText(): string | null
  /**
   * Fil 3 — notification d'erreur. **Optionnel** : territoire câble `store.notify`,
   * la fiche laisse `undefined` ⇒ dégradation `host.onError?.(msg) ?? console.error(msg)`.
   */
  onError?(message: string): void
  /** Capacités déclarées par visu (ADR-19-09) — pilote la construction du menu. */
  capabilities: ChartCapability[]
}
