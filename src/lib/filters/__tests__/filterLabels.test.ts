// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

import { describe, it, expect } from 'vitest'
import {
  FILTER_LABELS,
  filterLabel,
  type DisplayableFilterStateKey,
  type FilterLabelKey,
} from '../filterLabels'
import type { FicheChipAxis } from '@/lib/fiches/ficheChipAxes'

/**
 * Story hors-Epic `backlog-popover-filtres-ordre-libelles-tout-effacer` — AC1/AC2/AC6.
 *
 * ⚠️ Ce que ces tests NE font PAS : vérifier l'exhaustivité de la table. C'est le TYPE qui la
 * garantit (`Record<FilterLabelKey, string>` sur une union fermée + `FilterStatePartitionCheck`)
 * — une clé ajoutée sans libellé casse `tsc`, pas ce fichier. Un test d'exhaustivité runtime
 * serait tautologique : il énumérerait les clés de l'objet qu'il contrôle.
 */

// Listes de contrôle EXPLICITES, écrites à la main : elles ne dérivent pas de la table testée
// (sinon le test serait tautologique). Elles sont ancrées par le compilateur via les `satisfies`.
const TERRITOIRE_KEYS = [
  'selectedGroupe', 'selectedGroup2', 'selectedMois', 'selectedRegne', 'selectedPhylum',
  'selectedClasse', 'selectedOrdre', 'selectedFamille', 'selectedAnnee',
  'selectedRedListCategory', 'selectedStatutReglementaire', 'selectedEspece',
  'selectedDate', 'anneeDebut', 'anneeFin',
] as const satisfies readonly DisplayableFilterStateKey[]

const FICHE_KEYS = [
  'geographic', 'temporal', 'annee', 'anneeSelect', 'taxo', 'groupe',
  'listeRouge', 'statutReglementaire',
] as const satisfies readonly FicheChipAxis[]

describe('FILTER_LABELS — table unique des deux mondes (D1)', () => {
  it('AC6 — les libellés sont UNIQUES à l\'intérieur du monde TERRITOIRE', () => {
    const labels = TERRITOIRE_KEYS.map((k) => FILTER_LABELS[k])
    expect(new Set(labels).size).toBe(TERRITOIRE_KEYS.length)
  })

  it('AC6 — les libellés sont UNIQUES à l\'intérieur du monde FICHE (bug du Fait 3)', () => {
    // C'est LE test qui aurait attrapé `annee: 'Année'` ET `anneeSelect: 'Année'` avant que le
    // bug n'existe : deux lignes de popover et deux `aria-label` rigoureusement identiques.
    const labels = FICHE_KEYS.map((k) => FILTER_LABELS[k])
    expect(new Set(labels).size).toBe(FICHE_KEYS.length)
  })

  it('l\'unicité GLOBALE n\'est PAS attendue — les paires miroir portent le même mot (exprès)', () => {
    // Condition d'arrêt de la story : « les deux popovers, côte à côte, se lisent pareil ».
    // Documenter la collision ici évite qu'un futur lecteur « répare » une unicité globale et
    // ré-introduise deux vocabulaires. Chaque paire = (clé territoire, axe fiche).
    const MIROIRS: ReadonlyArray<[FilterLabelKey, FilterLabelKey]> = [
      ['selectedMois', 'temporal'],
      ['selectedRedListCategory', 'listeRouge'],
      ['selectedStatutReglementaire', 'statutReglementaire'],
      ['selectedAnnee', 'anneeSelect'],
    ]
    for (const [territoire, fiche] of MIROIRS) {
      expect(FILTER_LABELS[territoire]).toBe(FILTER_LABELS[fiche])
    }
  })

  it('divergence `group2_inpn` TOUJOURS OUVERTE, mais l\'acronyme INPN est parti côté territoire', () => {
    // La 5ᵉ paire miroir (`selectedGroup2` ↔ `groupe`) désigne la MÊME colonne `group2_inpn` et
    // reste nommée différemment. Le 2026-09-02 SEULE la moitié territoire a été renommée
    // (« Groupe INPN » → « Groupe d'espèces ») : l'acronyme ne dit rien à un visiteur. Aligner
    // la moitié FICHE a été TENTÉ le même jour et REVERTÉ : `groupe: 'Groupe'` est écrit verbatim
    // dans les ACs de 18-15 et assert par FicheChipBadge / ficheChipAxes / FichePromotedChartCard
    // ⇒ c'est un item de backlog à part entière, pas un effet de bord de renommage.
    // Le test fige l'écart pour qu'il soit VU — pas pour l'entériner.
    expect(FILTER_LABELS.selectedGroup2).toBe("Groupe d'espèces")
    expect(FILTER_LABELS.groupe).toBe('Groupe')
    // ⛔ La convergence se fera vers « Groupe d'espèces », jamais en re-mettant « INPN ».
    expect(FILTER_LABELS.selectedGroup2).not.toMatch(/INPN/)
  })

  it('AC6/D5 — la borne fiche est « Période », le SET cliqué « Année »', () => {
    expect(FILTER_LABELS.annee).toBe('Période')
    expect(FILTER_LABELS.anneeSelect).toBe('Année')
  })

  it('AC2 — casse unifiée en minuscules sur les deux statuts, dans les deux mondes', () => {
    expect(FILTER_LABELS.selectedRedListCategory).toBe('Liste rouge')
    expect(FILTER_LABELS.listeRouge).toBe('Liste rouge')
    expect(FILTER_LABELS.selectedStatutReglementaire).toBe('Statut réglementaire')
    expect(FILTER_LABELS.statutReglementaire).toBe('Statut réglementaire')
  })

  it('AC3 — la borne territoire est « Depuis » / « Jusqu\'à » (fin de « Depuis l\'année »)', () => {
    expect(FILTER_LABELS.anneeDebut).toBe('Depuis')
    expect(FILTER_LABELS.anneeFin).toBe("Jusqu'à")
  })

  it('aucun libellé ne porte de verbe de nature (D6)', () => {
    for (const label of Object.values(FILTER_LABELS)) {
      expect(label).not.toMatch(/^(Filtré|Mis en évidence) · /)
    }
  })
})

describe('filterLabel() — repli sur clé inconnue', () => {
  it('rend le libellé quand la clé est connue', () => {
    expect(filterLabel('anneeDebut')).toBe('Depuis')
  })

  it('rend la clé BRUTE quand elle est inconnue (comportement historique des 5 tables)', () => {
    expect(filterLabel('selectedInexistant')).toBe('selectedInexistant')
  })
})
