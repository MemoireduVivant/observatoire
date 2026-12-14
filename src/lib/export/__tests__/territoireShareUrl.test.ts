// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

import { describe, it, expect } from 'vitest'
import { readFileSync, writeFileSync, existsSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import type { FilterState } from '@/types'
import { buildTerritoireShareUrl, type TerritoireShareBase } from '../territoireShareUrl'

/**
 * Test du helper d'URL pur (story 14-2a, commit 2) : mode `quick` + golden byte-à-byte.
 *
 * ⚠️ 14-3 (D11) : les modes `present` et `data` — et leurs assertions, dont la régression F5
 * `?view=present&lock=1` — ont été RETIRÉS ici parce que les modes eux-mêmes n'existent plus
 * (`ShareLinkMode = 'quick'`), pas parce qu'ils étaient rouges. Ni l'un ni l'autre n'a jamais eu
 * de call-site de production (deferred `:2034`) ; le mode présentation a désormais un foyer
 * unique, le toggle `shareOptions.viewPresent`, qui passe par `options` donc par `quick`. Le
 * golden a été régénéré en connaissance de cause (il portait 6 clés, il en porte 2).
 *
 * jsdom fixe window.location.origin = http://localhost:3000. generateTerritoireShareLink
 * N'EST PAS mockée ici (helper testé de bout en bout, effet URL réel) — les assertions
 * littérales ci-dessous portent donc sur de vraies URLs, pas sur un retour de mock.
 *
 * Le golden est versionné et **jamais régénéré automatiquement** : s'il manque, le test échoue
 * bruyamment (revue 14-2a — un `write-if-absent` rendait le filet auto-cicatrisant).
 * Régénération volontaire : `UPDATE_GOLDEN=1 npx vitest run <ce fichier>`.
 */

const GOLDEN_PATH = join(dirname(fileURLToPath(import.meta.url)), '..', '__fixtures__', 'territoire-share-url.golden.json')

const baseFilters: FilterState = {
  selectedGroupe: null,
  selectedGroup2: null,
  selectedMois: null,
  selectedRegne: null,
  selectedPhylum: null,
  selectedClasse: null,
  selectedOrdre: null,
  selectedFamille: null,
  selectedAnnee: null,
  selectedRedListCategory: null,
  selectedStatutReglementaire: null,
  selectedLrPortee: null,
  selectedLrRegion: null,
  selectedTriEspeces: null,
  selectedObservationEspeces: null,
  selectedRaccourcisEspeces: null,
  selectedEspece: null,
  selectedDate: null,
  anneeDebut: null,
  anneeFin: null,
  excludeIncompleteYear: false,
  activeFilters: [],
}

const full: TerritoireShareBase = { type: 'com', code: '80021', filters: baseFilters, statsOrder: ['richesse'], shareMode: 'full' }
const filtered: TerritoireShareBase = {
  type: 'com', code: '80021',
  filters: { ...baseFilters, selectedGroupe: 'Oiseaux' },
  statsOrder: ['richesse', 'pheno'],
  shareMode: 'filtered',
}

describe('territoireShareUrl — mode quick + golden (14-2a, réduit à 1 mode par 14-3 D11)', () => {
  it('mode quick full = URL nue (aucun filtre ni stats — full ignore statsOrder)', () => {
    expect(buildTerritoireShareUrl(full, { mode: 'quick' })).toBe('http://localhost:3000/territoire/com/80021')
  })

  it('mode quick filtered = filtres + stats courants', () => {
    expect(buildTerritoireShareUrl(filtered, { mode: 'quick' })).toBe(
      'http://localhost:3000/territoire/com/80021?selectedGroupe=Oiseaux&stats=richesse%2Cpheno'
    )
  })

  it('mode quick avec options (from) — équivaut à enrichedUrl', () => {
    const url = buildTerritoireShareUrl(filtered, { mode: 'quick', options: { from: 'contact@example.fr' } })
    expect(url).toContain('from=')
    expect(url).toContain('selectedGroupe=Oiseaux')
  })

  // D11 (14-3) — le mode présentation n'est plus un MODE mais une OPTION. Ce test remplace
  // l'ex-« mode present (F5) » : il prouve que l'unique foyer restant produit bien `?view=present`
  // via `options.viewPresent`, donc que retirer le mode n'a pas emporté la capacité.
  it('viewPresent passe par options (foyer unique du mode présentation)', () => {
    const url = buildTerritoireShareUrl(filtered, { mode: 'quick', options: { viewPresent: true } })
    expect(url).toContain('view=present')
    expect(url).toContain('selectedGroupe=Oiseaux')
  })

  it('golden byte-à-byte du mode quick', () => {
    const actual = {
      quickFull: buildTerritoireShareUrl(full, { mode: 'quick' }),
      quickFiltered: buildTerritoireShareUrl(filtered, { mode: 'quick' }),
    }
    if (process.env.UPDATE_GOLDEN) {
      writeFileSync(GOLDEN_PATH, JSON.stringify(actual, null, 2) + '\n', 'utf-8')
    }
    expect(
      existsSync(GOLDEN_PATH),
      `Fixture golden absente : ${GOLDEN_PATH}\n` +
        'Elle est versionnée — la restaurer (git checkout) plutôt que de la laisser se recréer. ' +
        'Régénération volontaire après un changement ASSUMÉ : UPDATE_GOLDEN=1 npx vitest run.'
    ).toBe(true)
    const golden = JSON.parse(readFileSync(GOLDEN_PATH, 'utf-8'))
    expect(actual).toEqual(golden)
  })
})
