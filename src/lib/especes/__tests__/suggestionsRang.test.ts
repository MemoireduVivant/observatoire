// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * backlog-filtres-especes-4 (AC1) : suggestions d'un champ de rang, filtrées sans accents ni casse,
 * sur le libellé français ET sur le latin (contrat `value = latin` / `label = français`).
 */
import { describe, it, expect } from 'vitest'
import { filtrerSuggestionsRang } from '../suggestionsRang'

const opt = (value: string, label = value, nbEspeces = 1) => ({ value, label, nbEspeces })
const OPTIONS = [
  opt('Accipitridae', 'Accipitridés', 12),
  opt('Odonata', 'Odonates', 64),
  opt('Paridae', 'Paridés', 6),
  opt('Passeridae', 'Passéridés', 3),
  opt('Rosaceae', 'Rosacées', 40),
]

describe('filtrerSuggestionsRang', () => {
  it('saisie vide : toutes les options, dans leur ordre', () => {
    const r = filtrerSuggestionsRang(OPTIONS, '')
    expect(r.visibles.map((o) => o.value)).toEqual(OPTIONS.map((o) => o.value))
    expect(r.total).toBe(5)
  })

  it('sans accents ni casse : « PASSER » trouve « Passéridés »', () => {
    expect(filtrerSuggestionsRang(OPTIONS, 'PASSER').visibles.map((o) => o.value)).toEqual(['Passeridae'])
    expect(filtrerSuggestionsRang(OPTIONS, 'rosacee').visibles.map((o) => o.value)).toEqual(['Rosaceae'])
  })

  it('cherche aussi le latin : « odonata » trouve « Odonates »', () => {
    expect(filtrerSuggestionsRang(OPTIONS, 'odonata').visibles.map((o) => o.label)).toEqual(['Odonates'])
  })

  it('les noms qui commencent par la saisie passent devant, puis l’ordre reçu', () => {
    // « id » est au milieu de tous les « -idés », au début d'aucun.
    const r = filtrerSuggestionsRang([opt('Idaea', 'Idaea'), ...OPTIONS], 'id')
    expect(r.visibles[0].value).toBe('Idaea')
    expect(r.visibles.slice(1).map((o) => o.value)).toEqual(['Accipitridae', 'Paridae', 'Passeridae'])
  })

  it('bornée à `max`, avec le total avant la borne', () => {
    const r = filtrerSuggestionsRang(OPTIONS, '', 2)
    expect(r.visibles).toHaveLength(2)
    expect(r.total).toBe(5)
  })

  it('écarte une valeur sans aucune espèce (taxons non-espèces seulement)', () => {
    const r = filtrerSuggestionsRang([{ ...opt('Vide', 'Vide'), nbEspeces: 0 }, ...OPTIONS], '')
    expect(r.visibles.map((o) => o.value)).not.toContain('Vide')
    expect(r.total).toBe(5)
  })
})
