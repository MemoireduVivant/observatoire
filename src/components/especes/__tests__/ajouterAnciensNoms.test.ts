// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Tests — `ajouterAnciensNoms` (story `backlog-recherche-anciens-noms`, D4).
 *
 * AC2 statu quo (ordre des directs intact, ajouts APRÈS), AC3 pas de doublon (une espèce
 * trouvée par son nom actuel ne porte pas de mention), AC4 périmètre (un `cd_ref` absent du
 * catalogue chargé n'est jamais affiché). Les deux sens du pluriel : un ancien nom ↔ plusieurs
 * espèces, une espèce ↔ plusieurs anciens noms.
 */
import { describe, it, expect } from 'vitest'
import type { EspeceCatalogue } from '@/types/espece-catalogue'
import { ajouterAnciensNoms, filterAndSortCatalogue } from '../Zone5Especes'
import { comparateurTri } from '@/lib/especes/triListeEspeces'

function espece(cd_ref: number, nom_valide: string, nb_obs: number, nom_vern: string | null = null): EspeceCatalogue {
  return {
    cd_ref, nom_valide, nom_vern, nb_obs, nb_communes: 1,
    group1_inpn: null, group2_inpn: null, regne: null, phylum: null, classe: null, ordre: null, famille: null,
    cd_ref_regne: null, cd_ref_phylum: null, cd_ref_classe: null, cd_ref_ordre: null, cd_ref_famille: null,
  }
}

const podarcis = espece(77756, 'Podarcis muralis', 500, 'Lézard des murailles')
const lacertaAgilis = espece(77600, 'Lacerta agilis', 80, 'Lézard des souches')
const esculentus = espece(292, 'Pelophylax kl. esculentus', 300, 'Grenouille verte')
const bergeri = espece(293, 'Pelophylax lessonae bergeri', 40)
const salamandre = espece(92, 'Salamandra salamandra', 300, 'Salamandre tachetée')
const CATALOGUE = [podarcis, lacertaAgilis, esculentus, bergeri, salamandre]

const cles = (l: { cd_ref: number; ancienNom?: string }[]) => l.map((e) => [e.cd_ref, e.ancienNom ?? null])

describe('ajouterAnciensNoms', () => {
  it('AC2 — aucun ancien nom ⇒ la liste directe est rendue telle quelle (même référence)', () => {
    const directs = filterAndSortCatalogue(CATALOGUE, 'lacerta')
    expect(ajouterAnciensNoms(directs, CATALOGUE, [])).toBe(directs)
  })

  it('AC2 — les directs gardent leur ordre, les ajouts viennent après', () => {
    const directs = filterAndSortCatalogue(CATALOGUE, 'lacerta') // Lacerta agilis
    const r = ajouterAnciensNoms(directs, CATALOGUE, [
      { cd_ref: 77756, ancien_nom: 'Lacerta muralis' },
      { cd_ref: 92, ancien_nom: 'Lacerta salamandra' },
    ])
    expect(cles(r)).toEqual([
      [77600, null],
      // ajouts triés comme le reste : nb_obs décroissant (500 puis 300)
      [77756, 'Lacerta muralis'],
      [92, 'Lacerta salamandra'],
    ])
  })

  it('AC3 — une espèce trouvée directement ET par un ancien nom n’apparaît qu’une fois, sans mention', () => {
    const directs = filterAndSortCatalogue(CATALOGUE, 'lacerta')
    const r = ajouterAnciensNoms(directs, CATALOGUE, [{ cd_ref: 77600, ancien_nom: 'Lacerta europaea' }])
    expect(cles(r)).toEqual([[77600, null]])
    expect(r[0]).toBe(lacertaAgilis)
  })

  it('AC4 — un cd_ref absent du catalogue chargé n’est jamais affiché', () => {
    const r = ajouterAnciensNoms([], CATALOGUE, [{ cd_ref: 999999, ancien_nom: 'Rana hors perimetre' }])
    expect(r).toEqual([])
  })

  it('un ancien nom qui vise plusieurs espèces les montre toutes, chacune avec sa mention', () => {
    const r = ajouterAnciensNoms([], CATALOGUE, [
      { cd_ref: 292, ancien_nom: 'Rana esculenta' },
      { cd_ref: 293, ancien_nom: 'Rana esculenta' },
    ])
    expect(cles(r)).toEqual([[292, 'Rana esculenta'], [293, 'Rana esculenta']])
  })

  it('une espèce à plusieurs anciens noms : une seule ligne, le premier par ordre alphabétique', () => {
    const r = ajouterAnciensNoms([], CATALOGUE, [
      { cd_ref: 77756, ancien_nom: 'Lacerta muralis' },
      { cd_ref: 77756, ancien_nom: 'Lacerta brongniardii' },
    ])
    expect(cles(r)).toEqual([[77756, 'Lacerta brongniardii']])
  })

  it('départage des ajouts par cd_ref à nb_obs égal', () => {
    const r = ajouterAnciensNoms([], CATALOGUE, [
      { cd_ref: 292, ancien_nom: 'Rana esculenta' },
      { cd_ref: 92, ancien_nom: 'Lacerta salamandra' },
    ])
    expect(r.map((e) => e.cd_ref)).toEqual([92, 292])
  })

  it('ne mute ni les directs ni le catalogue', () => {
    const directs = [lacertaAgilis]
    ajouterAnciensNoms(directs, CATALOGUE, [{ cd_ref: 77756, ancien_nom: 'Lacerta muralis' }])
    expect(directs).toEqual([lacertaAgilis])
    expect('ancienNom' in podarcis).toBe(false)
  })
})

// ─── Story `backlog-filtres-especes-6-tri-liste` : le tri choisi s'applique partout ─────────────

describe('story 6 : la liste et les ajouts suivent le tri choisi', () => {
  it('sans comparateur : le tri actuel (observations décroissantes), inchangé', () => {
    expect(filterAndSortCatalogue(CATALOGUE, '').map((e) => e.cd_ref)).toEqual([77756, 92, 292, 77600, 293])
  })

  it('la liste directe suit le comparateur reçu', () => {
    const alpha = comparateurTri('alphabetique')
    // Grenouille verte, Lézard des murailles, Lézard des souches, Pelophylax (repli), Salamandre.
    expect(filterAndSortCatalogue(CATALOGUE, '', alpha).map((e) => e.cd_ref)).toEqual([292, 77756, 77600, 293, 92])
  })

  it('les ajouts par ancien nom sont triés comme le reste, toujours APRÈS les directs', () => {
    const alpha = comparateurTri('alphabetique')
    const directs = filterAndSortCatalogue(CATALOGUE, 'lacerta', alpha)
    const r = ajouterAnciensNoms(
      directs,
      CATALOGUE,
      [
        { cd_ref: 92, ancien_nom: 'Lacerta salamandra' },
        { cd_ref: 77756, ancien_nom: 'Lacerta muralis' },
      ],
      alpha
    )
    expect(r.map((e) => e.cd_ref)).toEqual([77600, 77756, 92])
  })
})
