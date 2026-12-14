// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Le module pur de la carte d'accueil en tuiles (story `backlog-contours-4-carte-accueil-tuiles`,
 * D4-3 à D4-12) : gabarit, source, expression, index, états, garde de peinture, cadrage, bbox.
 */
import { afterEach, describe, expect, it } from 'vitest'
import {
  OPACITE_SELECTION_TUILES,
  aDesZonesGrisesTuiles,
  cadrageTuiles,
  choroplethFillColorExpression,
  codeSelectionnePour,
  etatsZones,
  gabaritTuiles,
  indexerTable,
  lireBboxZone,
  motifNonPeintureTuiles,
  specSourceContours,
} from '../contoursTuiles'
import { publierPreviewCourant } from '@/lib/previewFetch'
import type { TableContours } from '@/lib/tuilesContoursContrat'

const TABLE: TableContours = {
  v: '14-2bx',
  type: 'com',
  paliers: { min: 3, max: 12 },
  emprise: [1.5, 49, 4.2, 51.1],
  zones: [
    { id: 1, code: '01001', nom: "L'Abergement" },
    { id: 2, code: '1001', nom: 'Homonyme numérique' },
    { id: 3, code: '62879', nom: 'Warluzel', sans_obs: true },
    { id: 4, code: '80001', nom: 'Abbeville' },
  ],
}
const nbObs = (d: { code: string; [k: string]: unknown }) => Number(d.nb_obs)

afterEach(() => publierPreviewCourant(null))

describe('D4-4 : le gabarit des tuiles', () => {
  it('chemin à barre finale, version de la table, origine devant, {z}/{x}/{y} intacts', () => {
    expect(gabaritTuiles({ type: 'com', v: '14-2bx', empreinte: null, avecVides: false, origine: 'https://obs.test' }))
      .toBe('https://obs.test/api/territoires/tuiles/{z}/{x}/{y}/?type=com&v=14-2bx')
  })

  it('accueil, emprise et zones vides par paramsZonesAccueil', () => {
    expect(gabaritTuiles({ type: 'dep', v: 'a-b', empreinte: 'e1', avecVides: true, origine: '' }))
      .toBe('/api/territoires/tuiles/{z}/{x}/{y}/?type=dep&v=a-b&accueil=1&se=e1&zv=1')
    expect(gabaritTuiles({ type: 'dep', v: 'a-b', empreinte: null, avecVides: true, origine: '' }))
      .toBe('/api/territoires/tuiles/{z}/{x}/{y}/?type=dep&v=a-b&accueil=1&zv=1')
  })

  it('l’aperçu décore le chemin AVANT l’origine (avecPreviewFetch refuse une URL absolue)', () => {
    publierPreviewCourant('eyJ0aGVtZSI6e319')
    const g = gabaritTuiles({ type: 'com', v: 'a-b', empreinte: null, avecVides: false, origine: 'https://obs.test' })
    expect(g).toBe('https://obs.test/api/territoires/tuiles/{z}/{x}/{y}/?type=com&v=a-b&preview=eyJ0aGVtZSI6e319')
  })
})

describe('D4-3 : la source et les couches', () => {
  it('source vectorielle aux paliers de la table', () => {
    expect(specSourceContours(TABLE, 'g')).toEqual({ type: 'vector', tiles: ['g'], minzoom: 3, maxzoom: 12 })
  })

  it('D4-9 : la sélection par l’état, opacité 0 sans état', () => {
    expect(OPACITE_SELECTION_TUILES).toEqual(['case', ['boolean', ['feature-state', 'selectionnee'], false], 1, 0])
  })
})

describe('D4-8 : une seule expression de remplissage', () => {
  const couleurs = ['#a', '#b', '#c']
  it('sans état transparent, 0 gris, puis les classes (le mode GeoJSON est retiré, story backlog-contours-7-retrait)', () => {
    expect(choroplethFillColorExpression(couleurs, [5, 20])).toEqual(
      ['step', ['coalesce', ['feature-state', 'v'], -1], 'rgba(0,0,0,0)', 0, '#e8e8e8', 1, '#a', 5, '#b', 20, '#c'],
    )
  })

  it('⛔ jamais de gris par défaut : le repli d’un état absent est sous le seuil du gris', () => {
    const e = choroplethFillColorExpression(couleurs, []) as unknown[]
    expect((e[1] as unknown[])[2]).toBe(-1)
    expect(e[2]).toBe('rgba(0,0,0,0)')
  })
})

describe('D4-10 : l’index de la table', () => {
  it('par identifiant entier et par code', () => {
    const idx = indexerTable(TABLE)
    expect(idx.parId.get(3)?.code).toBe('62879')
    expect(idx.parCode.get('80001')?.id).toBe(4)
    // Deux codes de même image numérique restent deux zones.
    expect(idx.parCode.get('1001')?.id).toBe(2)
    expect(idx.parCode.get('01001')?.id).toBe(1)
  })
})

describe('D4-9 : la sélection du type de la table', () => {
  it('commune pour com, zone du même type sinon', () => {
    expect(codeSelectionnePour('com', '80001', null)).toBe('80001')
    expect(codeSelectionnePour('dep', '80001', null)).toBeNull()
    expect(codeSelectionnePour('dep', null, { type: 'dep', code: '84' })).toBe('84')
    // La région 84 ne prend pas la sélection du département 84.
    expect(codeSelectionnePour('reg', null, { type: 'dep', code: '84' })).toBeNull()
  })
})

describe('D4-7 : la garde de peinture sur la table', () => {
  const donnees = [{ code: '80001', nb_obs: 12 }]
  it('sans-geometries : table absente ou vide', () => {
    expect(motifNonPeintureTuiles(null, donnees, nbObs)).toBe('sans-geometries')
    expect(motifNonPeintureTuiles({ zones: [] }, donnees, nbObs)).toBe('sans-geometries')
  })
  it('sans-reponse : null ou le vrai zéro []', () => {
    expect(motifNonPeintureTuiles(TABLE, null, nbObs)).toBe('sans-reponse')
    expect(motifNonPeintureTuiles(TABLE, [], nbObs)).toBe('sans-reponse')
  })
  it('enrichissement-incomplet : une valeur servie non finie', () => {
    expect(motifNonPeintureTuiles(TABLE, [...donnees, { code: '01001', nb_obs: 'x' }], nbObs)).toBe('enrichissement-incomplet')
    expect(motifNonPeintureTuiles(TABLE, [{ code: '80001' }], nbObs)).toBe('enrichissement-incomplet')
  })
  it('jointure-vide : aucun code servi dans la table', () => {
    expect(motifNonPeintureTuiles(TABLE, [{ code: '99999', nb_obs: 3 }], nbObs)).toBe('jointure-vide')
  })
  it('null : la couche a le droit d’exister', () => {
    expect(motifNonPeintureTuiles(TABLE, donnees, nbObs)).toBeNull()
  })
})

describe('D4-6 : les états, d’un coup', () => {
  it('valeurs de la réponse, 0 aux zones absentes, sélection posée, identifiants entiers', () => {
    const etats = etatsZones(TABLE, { codeSelectionne: '62879', donnees: [{ code: '80001', nb_obs: 12 }], valeur: nbObs })
    expect(etats).toEqual([
      { id: 1, etat: { v: 0 } },
      { id: 2, etat: { v: 0 } },
      { id: 3, etat: { selectionnee: true, v: 0 } },
      { id: 4, etat: { v: 12 } },
    ])
    for (const { id } of etats) expect(typeof id).toBe('number')
  })

  it('sans choroplèthe peignable : la sélection seule', () => {
    expect(etatsZones(TABLE, { codeSelectionne: '80001', donnees: null, valeur: nbObs })).toEqual([{ id: 4, etat: { selectionnee: true } }])
    expect(etatsZones(TABLE, { codeSelectionne: null, donnees: null, valeur: nbObs })).toEqual([])
  })

  it('NaN refusé : la zone reste sans état, donc transparente', () => {
    const etats = etatsZones(TABLE, { codeSelectionne: null, donnees: [{ code: '80001', nb_obs: Number.NaN }], valeur: nbObs })
    expect(etats.find((e) => e.id === 4)).toBeUndefined()
  })

  it('le code homonyme numérique ne reçoit pas la valeur de l’autre', () => {
    const etats = etatsZones(TABLE, { codeSelectionne: null, donnees: [{ code: '01001', nb_obs: 7 }], valeur: nbObs })
    expect(etats.find((e) => e.id === 1)?.etat.v).toBe(7)
    expect(etats.find((e) => e.id === 2)?.etat.v).toBe(0)
  })
})

describe('les zones grises de la légende', () => {
  it('ne compte que les zones dessinées', () => {
    const donnees = [{ code: '80001', nb_obs: 12 }, { code: '01001', nb_obs: 3 }, { code: '1001', nb_obs: 2 }]
    // Warluzel (sans_obs) est à 0, mais n'est dessinée qu'avec les zones vides.
    expect(aDesZonesGrisesTuiles(TABLE, donnees, nbObs, false)).toBe(false)
    expect(aDesZonesGrisesTuiles(TABLE, donnees, nbObs, true)).toBe(true)
    expect(aDesZonesGrisesTuiles(TABLE, [{ code: '80001', nb_obs: 12 }], nbObs, false)).toBe(true)
  })
})

describe('D4-12 : le cadrage d’ensemble', () => {
  it('l’emprise publiée d’abord, puis celle de la table, sinon rien', () => {
    expect(cadrageTuiles([[0, 1], [2, 3]], TABLE)).toEqual([[0, 1], [2, 3]])
    expect(cadrageTuiles(null, TABLE)).toEqual([[1.5, 49], [4.2, 51.1]])
    expect(cadrageTuiles(null, { emprise: null })).toBeNull()
    expect(cadrageTuiles(null, null)).toBeNull()
  })
})

describe('D4-10, D4-11 : la réponse bbox', () => {
  it('la boîte et le point servi', () => {
    expect(lireBboxZone({ minLng: 1, minLat: 2, maxLng: 3, maxLat: 4, point: [1.2, 2.5] })).toEqual({ boite: [[1, 2], [3, 4]], point: [1.2, 2.5] })
  })
  it('sans point : le centre de la boîte', () => {
    expect(lireBboxZone({ minLng: 1, minLat: 2, maxLng: 3, maxLat: 4 })?.point).toEqual([2, 3])
  })
  it('illisible : null (l’ancien tableau du mock E2E compris)', () => {
    expect(lireBboxZone(null)).toBeNull()
    expect(lireBboxZone([[1, 2], [3, 4]])).toBeNull()
    expect(lireBboxZone({ minLng: 1, minLat: 2, maxLng: null, maxLat: 4 })).toBeNull()
  })
})
