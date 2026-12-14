// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Filet de NON-RÉGRESSION du filtrage Liste Rouge (story `backlog-statuts-s2`, T1).
 *
 * ⚠️ **Écrit et rendu vert AVANT que quoi que ce soit ne bouge.** S2 change la *forme* de la
 * valeur portée par l'axe `listeRouge` (un code nu `'VU'` devient une clé d'identité
 * `(cd_type_statut, cd_sig, categorie)`) en promettant **zéro changement de comportement**
 * (arbitrage d'exécution, option B). Une promesse de no-op qui n'a pas de filet écrit avant
 * n'est pas une preuve : c'est une intention. Ce fichier fige le comportement d'AVANT aux
 * quatre coutures que la story ouvre — moteur client, prédicat serveur, chip, URL de partage.
 *
 * ⛔ **Ne pas « mettre à jour » une assertion de ce fichier pour faire passer S2.** Une
 * assertion qui rougit ici dit que le no-op est faux. La SEULE exception, prévue et bornée,
 * est le **libellé** du chip : AC5 exige qu'il dise sa portée en clair (« Vulnérable ·
 * Nationale »), ce qui est le seul changement visible assumé de la story. Ce fichier fige donc
 * la STRUCTURE du chip (quel axe, combien de lignes) et laisse son `display` à
 * `statutsAxePortee.test.ts` (T7), où il est testé pour ce qu'il doit devenir.
 */
import { describe, it, expect } from 'vitest'

import { filterRows, makeStatutAccessors } from '../selectors'
import type { ObservationFiltrableRow, StatutEspece } from '../observationsFiltrablesQuery'
import { EMPTY_FICHE_FILTERS } from '../filterEngine'
import type { FicheFilterState } from '../types'
import { ficheChipDetails } from '../ficheChipAxes'
import { serializeFicheShareState, parseFicheShareState } from '../ficheShareState'
import { statutFilterPasses } from '../statutFilterService'
import type { EspeceStatutsClassed } from '@/lib/especeStatuts'

function obs(p: Partial<ObservationFiltrableRow> & { cd_ref: string }): ObservationFiltrableRow {
  return {
    type_territoire: 'com',
    code_zone: '80001',
    nom_zone: 'Abbeville',
    an_obs: 2020,
    mois_obs: 6,
    nb_obs: 1,
    cd_ref_sp: p.cd_ref_sp ?? p.cd_ref,
    nom_valide: p.nom_valide ?? null,
    nom_vern: null,
    group1_inpn: null,
    group2_inpn: p.group2_inpn ?? 'Oiseaux',
    ordre: null,
    famille: p.famille ?? null,
    classe: null,
    phylum: null,
    regne: null,
    ...p,
  }
}

/** Trois espèces : une VU, une LC, une SANS aucune ligne Liste Rouge. */
const ROWS: ObservationFiltrableRow[] = [
  obs({ cd_ref: '1' }),
  obs({ cd_ref: '2' }),
  obs({ cd_ref: '3' }),
]

const STATUTS: Record<string, StatutEspece> = {
  '1': { lrCode: 'VU', protege: true, znieff: false },
  '2': { lrCode: 'LC', protege: false, znieff: true },
  // Espèce NON ÉVALUÉE — c'est le cas d'AC6 (aujourd'hui l'accesseur y rend `null`).
  '3': { lrCode: null, protege: false, znieff: false },
}

const ACC = makeStatutAccessors(STATUTS)

function etat(over: Partial<FicheFilterState>): FicheFilterState {
  return { ...EMPTY_FICHE_FILTERS, ...over }
}

function cdRefs(state: FicheFilterState): string[] {
  return filterRows(ROWS, state, { listeRougeAccessor: ACC.listeRouge })
    .map((r) => r.cd_ref!)
    .sort()
}

describe('T1 — moteur client : quelles espèces le filtre Liste Rouge retient', () => {
  it('axe NON contraint ⇒ aucune ligne retirée (garde A.8 : le total est celui d’avant)', () => {
    expect(cdRefs(etat({}))).toEqual(['1', '2', '3'])
  })

  it('« VU » ⇒ la seule espèce VU', () => {
    expect(cdRefs(etat({ listeRouge: ['VU'] }))).toEqual(['1'])
  })

  it('« VU » posé en SCALAIRE (et non en tableau) ⇒ même résultat', () => {
    expect(cdRefs(etat({ listeRouge: 'VU' }))).toEqual(['1'])
  })

  it('« VU, LC » ⇒ OR intra-axe', () => {
    expect(cdRefs(etat({ listeRouge: ['VU', 'LC'] }))).toEqual(['1', '2'])
  })

  it('une espèce SANS ligne Liste Rouge est EXCLUE dès que l’axe est contraint', () => {
    expect(cdRefs(etat({ listeRouge: ['VU', 'LC'] }))).not.toContain('3')
  })

  it('accesseur ABSENT ⇒ le prédicat ne s’exécute pas (matière Phase 1 intacte)', () => {
    const out = filterRows(ROWS, etat({ listeRouge: ['VU'] }), {})
    expect(out).toHaveLength(3)
  })

  it('un code ABSENT de la matière ⇒ aucune espèce (jamais un repli permissif)', () => {
    expect(cdRefs(etat({ listeRouge: ['CR'] }))).toEqual([])
  })
})

describe('T1 — prédicat SERVEUR (`statutFilterPasses`) : mêmes verdicts', () => {
  function classed(over: Partial<EspeceStatutsClassed>): EspeceStatutsClassed {
    return { lr: null, protection: null, determinante: null, ...over }
  }
  const vu = classed({ lr: { code: 'VU', label: 'Vulnérable', type: 'LRN', color: '#000' } })

  it('axes vides ⇒ passe', () => {
    expect(statutFilterPasses(classed({}), [], [])).toBe(true)
  })

  it('« VU » ⇒ passe ; « EN » ⇒ ne passe pas', () => {
    expect(statutFilterPasses(vu, ['VU'], [])).toBe(true)
    expect(statutFilterPasses(vu, ['EN'], [])).toBe(false)
  })

  it('espèce sans Liste Rouge classée ⇒ ne passe pas', () => {
    expect(statutFilterPasses(classed({}), ['VU'], [])).toBe(false)
  })

  it('l’axe réglementaire reste indépendant (AND inter-axes)', () => {
    const prot = classed({
      lr: { code: 'VU', label: 'Vulnérable', type: 'LRN', color: '#000' },
      protection: { code: 'Art2', label: 'x', type: 'PN' },
    })
    expect(statutFilterPasses(prot, ['VU'], ['protege'])).toBe(true)
    expect(statutFilterPasses(prot, ['EN'], ['protege'])).toBe(false)
    expect(statutFilterPasses(vu, ['VU'], ['protege'])).toBe(false)
  })
})

describe('T1 — chip : structure inchangée (le LIBELLÉ, lui, est le delta assumé d’AC5)', () => {
  const resolveZone = (c: string) => c

  it('axe non contraint ⇒ aucune ligne de chip pour la Liste Rouge', () => {
    const details = ficheChipDetails('listesRouges', etat({}), resolveZone)
    expect(details.filter((d) => d.filterKey === 'listeRouge')).toHaveLength(0)
  })

  it('un code posé ⇒ EXACTEMENT une ligne de chip, sur l’axe `listeRouge`, de nature « filtre »', () => {
    const details = ficheChipDetails('listesRouges', etat({ listeRouge: ['VU'] }), resolveZone)
    const lr = details.filter((d) => d.filterKey === 'listeRouge')
    expect(lr).toHaveLength(1)
    expect(lr[0].label).toBe('Liste rouge')
    expect(lr[0].nature).toBe('filtre')
  })

  it('deux codes posés ⇒ TOUJOURS une seule ligne (les valeurs sont jointes, pas éclatées)', () => {
    const details = ficheChipDetails('listesRouges', etat({ listeRouge: ['VU', 'EN'] }), resolveZone)
    expect(details.filter((d) => d.filterKey === 'listeRouge')).toHaveLength(1)
  })
})

describe('T1 — URL de partage : aller-retour conservateur', () => {
  it('les valeurs de l’axe survivent au tour complet sérialisation → restauration', () => {
    const params = serializeFicheShareState(etat({ listeRouge: ['VU', 'EN'] }))
    const restaure = parseFicheShareState(new URLSearchParams(params.toString()))
    expect(restaure.filters.listeRouge).toEqual(['VU', 'EN'])
  })

  it('axe non contraint ⇒ aucun paramètre `lr` dans l’URL', () => {
    const params = serializeFicheShareState(etat({}))
    expect(params.get('lr')).toBeNull()
  })
})
