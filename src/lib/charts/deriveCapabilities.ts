// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * `deriveCapabilities` — dérivation TRANSVERSE des capacités d'un graphique (Epic 19,
 * ADR-19-01 / table de vérité §5.6). Module pur : il importe `ChartCapability` de
 * `ChartHost.ts` (jamais redéfini) et ne connaît AUCUN des deux mondes (territoire / fiche)
 * ni `admin_config` (l'intersection « dérivée ∩ flag actif » est appliquée par les HOSTS,
 * pas ici — cf. §5.6 in fine).
 *
 * Principe (ADR-19-01) : ZÉRO capacité écrite à la main par visu. Le `kind` (+ éventuel
 * `presentationKind`) suffit à dériver l'ensemble. Le SEUL moyen d'écrire une capacité à
 * la main est `capabilitiesOverride` — optionnel, par entry, JUSTIFIÉ au call-site
 * (commentaire obligatoire). Un override sans justification = signal de fuite (AC NÉGATIVE).
 */
import type { ChartCapability } from './ChartHost'
// Ré-export (PAS une redéfinition — AC1) : commodité d'import pour les call-sites/tests
// qui dérivent des capacités sans connaître l'emplacement du port.
export type { ChartCapability } from './ChartHost'
// Story 19-3 — SOURCE UNIQUE de la liste des familles projetables (Q5 TRANCHÉ). Importée ici
// (donnée littérale pure, monde-agnostique — `presentationKind.ts` n'importe ni territoire ni
// fiche) pour PEUPLER l'ensemble inerte ci-dessous sans dupliquer la liste (anti-dérive AC4).
import { FICHE_TABLE_PRESENTATION_KINDS } from './presentationKind'

/**
 * `kind` accepté par la dérivation — SUR-ENSEMBLE du `ChartActionKind` figé en 19-0
 * (qui n'a PAS `'editorial'`). `'editorial'` est FICHE-ONLY (le registre territoire ne
 * produit jamais `editorial` — invariant testé `VisuDescriptor`, src/lib/fiches/types.ts).
 */
export type DeriveCapabilitiesKind = 'chart' | 'table' | 'kpi' | 'map' | 'editorial'

export interface DeriveCapabilitiesInput {
  kind: DeriveCapabilitiesKind
  /**
   * Présentation concrète (famille Nivo bar/line/pie/calendar…). NEUTRE en 19-1 :
   * la projection laisse ce champ `undefined` ⇒ la branche `+table` de `chart` est
   * INERTE. Le câblage de `presentationKind` (depuis `component`/`category`) ET le
   * peuplement de l'ensemble projetable en table sont le livrable 19-3 (Q5 §9).
   */
  presentationKind?: string
  /**
   * SEUL moyen d'écrire une capacité à la main (AC5). Quand présent, REMPLACE la
   * dérivation. À justifier au call-site (commentaire obligatoire). Aucun call-site de
   * registry n'en renseigne dans la story 19-1 — la dérivation suffit.
   */
  capabilitiesOverride?: ChartCapability[]
}

/**
 * Ensemble FERMÉ des `presentationKind` projetables en table — PEUPLÉ en 19-3 (Q5 TRANCHÉ)
 * depuis la source unique {@link FICHE_TABLE_PRESENTATION_KINDS}. Une famille y figure ⇒
 * `isTableProjectable` retourne `true` ⇒ la branche `chart + table` de `deriveCapabilities`
 * s'allume (intersection « ∩ flag » appliquée par les hosts). La table de vérité §5.6 reste
 * GELÉE — seul cet ensemble inerte passe de vide à plein (aucune autre modif ici, AC4).
 */
const TABLE_PROJECTABLE_PRESENTATION_KINDS: ReadonlySet<string> = new Set<string>(
  FICHE_TABLE_PRESENTATION_KINDS,
)

/**
 * Prédicat INERTE en 19-1 (ensemble vide). Livré sous forme complète pour que 19-3
 * n'ait qu'à peupler `TABLE_PROJECTABLE_PRESENTATION_KINDS` + câbler `presentationKind`
 * dans les projections — sans réécrire la table de vérité.
 */
export function isTableProjectable(presentationKind?: string): boolean {
  if (!presentationKind) return false
  return TABLE_PROJECTABLE_PRESENTATION_KINDS.has(presentationKind)
}

/**
 * Dérive l'ensemble de capacités (table de vérité GELÉE §5.6) :
 *
 * | `kind`     | capacités dérivées                                                    |
 * |------------|-----------------------------------------------------------------------|
 * | `chart`    | `info, fullscreen, png, embed` (+ `table` si `isTableProjectable`)     |
 * | `table`    | `info, fullscreen, table`                                             |
 * | `kpi`      | `info`                                                                |
 * | `map`      | `info, fullscreen` (+ `png`/`embed` via `capabilitiesOverride`/entry) |
 * | `editorial`| `info, fullscreen` (= source/attribution), JAMAIS `table`/`png`/`embed`|
 *
 * Aucune valeur `'csv'` n'est produite nulle part (ADR-19-07 ; `ChartCapability` ne la
 * contient pas). L'intersection « ∩ flag actif » N'EST PAS faite ici (hosts).
 */
export function deriveCapabilities(input: DeriveCapabilitiesInput): ChartCapability[] {
  // AC5 : l'override REMPLACE la dérivation (copie défensive — l'appelant ne mute pas l'entrée).
  if (input.capabilitiesOverride) return [...input.capabilitiesOverride]

  switch (input.kind) {
    case 'chart': {
      const caps: ChartCapability[] = ['info', 'fullscreen', 'png', 'embed']
      // Branche INERTE en 19-1 (ensemble vide → toujours false). Peuplée en 19-3.
      if (isTableProjectable(input.presentationKind)) caps.push('table')
      return caps
    }
    case 'table':
      return ['info', 'fullscreen', 'table']
    case 'kpi':
      return ['info']
    case 'map':
      // png/embed NON dérivés (carte) — ajoutables par `capabilitiesOverride` au call-site.
      return ['info', 'fullscreen']
    case 'editorial':
      // FICHE-ONLY — « Infos » = source/attribution + lecture plein écran. Jamais table/png/embed/csv.
      return ['info', 'fullscreen']
  }
}
