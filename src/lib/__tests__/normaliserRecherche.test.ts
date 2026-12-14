// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Revue de code `backlog-noms-fr` (2026-10-22) : les ligatures œ et æ ne se décomposent pas en NFD,
 * « oedicneme » ne trouvait pas « Œdicnèmes ». La recherche d'espèces côté serveur (`unaccent`) les
 * replie déjà en « oe » et « ae » : le client fait de même.
 */
import { describe, expect, it } from 'vitest'
import { normaliserRecherche } from '../normaliserRecherche'
import { segmentsSurlignes } from '../surlignageRecherche'
import { latinsDontLeNomFrContient } from '../nomsFr/nomAffichableTaxon'

describe('normaliserRecherche : ligatures', () => {
  it('œ et æ deviennent oe et ae, majuscules comprises', () => {
    expect(normaliserRecherche('Œdicnèmes')).toBe('oedicnemes')
    expect(normaliserRecherche('Æschnidés')).toBe('aeschnides')
    expect(normaliserRecherche('Phocœnidés')).toBe('phocoenides')
  })

  it('« oedicn » trouve la famille Burhinidae par son nom français', () => {
    expect(latinsDontLeNomFrContient('famille', 'oedicn')).toContain('Burhinidae')
  })

  it('le surlignage garde les bornes du texte d’origine sur une ligature', () => {
    expect(segmentsSurlignes('Œdicnèmes', 'oedic')).toEqual([
      { texte: 'Œdic', surligne: true },
      { texte: 'nèmes', surligne: false },
    ])
  })
})
