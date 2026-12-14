// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Comparaison des VMs à l'oracle de la fixture F-diff (story `backlog-sensibilite-4`, AC0, AC4).
 * Module pur, testé sans base ; l'oracle lui-même est relu ici pour ses invariants internes.
 */
import fs from 'fs'
import path from 'path'
import { describe, it, expect } from 'vitest'
import { comparerVm, valeur, vmsDeLOracle, type OracleVms } from '../../../../scripts/sensibilite/comparaisonVms'
import { VMS_BASCULEES } from '../../../../scripts/vms/bascule'

const oracle: OracleVms = JSON.parse(
  fs.readFileSync(path.join(__dirname, '../../../../scripts/sensibilite/fixture/attendus.json'), 'utf8'),
).vms

const ZONALE = { colonnes: ['insee', 'an_obs', 'mois_obs', 'cd_ref', 'nb_obs', 'nb_obs_diluees'], lignes: [['J0001', 2024, 3, 9000001, 3, 2]] }

describe('comparerVm', () => {
  it('égalité : aucune différence, quel que soit le type rendu par le pilote', () => {
    const lu = { existe: true, colonnes: ZONALE.colonnes, lignes: [{ insee: 'J0001', an_obs: '2024', mois_obs: 3, cd_ref: '9000001', nb_obs: '3', nb_obs_diluees: 2 }] }
    expect(comparerVm('vm', ZONALE, lu)).toEqual([])
  })

  it('VM absente : un seul écart', () => {
    expect(comparerVm('vm', ZONALE, { existe: false, colonnes: [], lignes: [] }).map((e) => e.quoi)).toEqual(['vm_absente'])
  })

  it('colonne absente : écart, et les lignes se comparent sur les colonnes présentes', () => {
    const lu = { existe: true, colonnes: ZONALE.colonnes.slice(0, 5), lignes: [{ insee: 'J0001', an_obs: 2024, mois_obs: 3, cd_ref: 9000001, nb_obs: 2 }] }
    expect(comparerVm('vm', ZONALE, lu).map((e) => e.quoi).sort()).toEqual(['colonne_absente', 'ligne_en_trop', 'ligne_manquante'])
  })

  it('les doublons comptent : une ligne attendue une fois et lue deux fois est en trop', () => {
    const l = { insee: 'J0001', an_obs: 2024, mois_obs: 3, cd_ref: 9000001, nb_obs: 3, nb_obs_diluees: 2 }
    const lu = { existe: true, colonnes: ZONALE.colonnes, lignes: [l, l] }
    expect(comparerVm('vm', ZONALE, lu).map((e) => e.quoi)).toEqual(['ligne_en_trop'])
  })

  it('NULL et date se lisent sans ambiguïté', () => {
    expect(valeur(null)).toBe('NULL')
    expect(valeur(new Date('2024-03-10T00:00:00Z'))).toBe('2024-03-10')
  })
})

describe('oracle des VMs (attendus.json, entrée vms)', () => {
  const vms = vmsDeLOracle(oracle)

  it('couvre chaque VM basculée', () => {
    expect(vms.map(([v]) => v).sort()).toEqual([...VMS_BASCULEES].sort())
  })

  it('chaque ligne a autant de valeurs que de colonnes, et aucune ligne n’est écrite deux fois', () => {
    for (const [vm, o] of vms) {
      for (const l of o.lignes) expect(l.length, vm).toBe(o.colonnes.length)
      const cles = o.lignes.map((l) => JSON.stringify(l))
      expect(new Set(cles).size, vm).toBe(cles.length)
    }
  })

  it('nb_obs_diluees ne dépasse jamais nb_obs', () => {
    for (const [vm, o] of vms) {
      const i = o.colonnes.indexOf('nb_obs_diluees')
      if (i < 0) continue
      const j = o.colonnes.indexOf('nb_obs')
      for (const l of o.lignes) expect(Number(l[i]), vm).toBeLessThanOrEqual(Number(l[j]))
    }
  })

  it('l’accueil compte une fois ce que les communes comptent en rattachements (AC4)', () => {
    const accueil = Object.fromEntries((oracle.home_global_stats as { lignes: (string | number)[][] }).lignes.map((l) => [l[0], l]))
    const commune = oracle.observatoire_commune as { lignes: (string | number)[][] }
    const somme = commune.lignes.reduce((s, l) => s + Number(l[4]), 0)
    expect(accueil.com[1]).toBe(somme)
    expect(Number(accueil.com[2])).toBeLessThan(somme)
  })

  it('la maille 5 km à cheval sur A et B (CAS-30) est diluée une fois dans chacune', () => {
    const commune = oracle.observatoire_commune as { lignes: (string | number)[][] }
    // Story backlog-sensibilite-7 : la maille déborde de chaque commune, elle y est signalée.
    for (const insee of ['J0001', 'J0002']) {
      expect(commune.lignes).toContainEqual([insee, 2024, 5, 9000005, 1, 1, 1, 'maille5', 2])
    }
  })

  // Story backlog-sensibilite-7 : diluée n'est pas signalée. Une unité contenue dans la zone dit une
  // observation faite ici ; seule l'unité qui déborde est signalée.
  it('unité contenue dans la zone : diluée, jamais signalée (CAS-30 dans l’EPCI, CAS-16 dans D, CAS-25 dans sa maille)', () => {
    const epci = oracle.observatoire_epci as { lignes: (string | number | null)[][] }
    expect(epci.lignes).toContainEqual(['J-EPCI-1', 2024, 5, 9000005, 1, 1, 0, 'maille5', 0])
    const commune = oracle.observatoire_commune as { lignes: (string | number | null)[][] }
    // CAS-15 (maille 10 km à cheval sur D et la mer) signalée, CAS-16 (maille 10 km dans D) contenue.
    expect(commune.lignes).toContainEqual(['J0004', 2024, 3, 9000002, 2, 2, 1, 'maille10', 4])
    const mailles = oracle.observatoire_mailles as { lignes: (string | number | null)[][] }
    expect(mailles.lignes).toContainEqual(['10kmL93E060N691', 2024, 4, 9000002, 1, 1, 0, 'maille10', 0])
  })

  it('sans observation diluée, grain_dilue est NULL et aucune signalée', () => {
    for (const vm of ['observatoire_commune', 'observatoire_znieff', 'observatoire_ens', 'observatoire_protection', 'observatoire_epci', 'observatoire_mailles']) {
      const o = oracle[vm] as { colonnes: string[]; lignes: (string | number | null)[][] }
      const [iDil, iSig, iGrain] = ['nb_obs_diluees', 'nb_obs_signalees', 'grain_dilue'].map((c) => o.colonnes.indexOf(c))
      expect(iSig, vm).toBeGreaterThan(0)
      for (const l of o.lignes) {
        expect(l[iGrain] === null, `${vm} ${JSON.stringify(l)}`).toBe(l[iDil] === 0)
        expect(Number(l[iSig])).toBeLessThanOrEqual(Number(l[iDil]))
      }
    }
  })

  // Story backlog-diffusion-etiquette-compte : `grains_signales`, OU des grains des seules signalées
  // (commune = 1, maille5 = 2, maille10 = 4).
  it('grains_signales : non nul si et seulement si la ligne a une signalée, jamais hors des trois bits', () => {
    for (const vm of ['observatoire_commune', 'observatoire_znieff', 'observatoire_ens', 'observatoire_protection', 'observatoire_epci', 'observatoire_mailles']) {
      const o = oracle[vm] as { colonnes: string[]; lignes: (string | number | null)[][] }
      const [iSig, iMasque] = ['nb_obs_signalees', 'grains_signales'].map((c) => o.colonnes.indexOf(c))
      expect(iMasque, vm).toBeGreaterThan(0)
      for (const l of o.lignes) {
        expect(Number(l[iMasque]) === 0, `${vm} ${JSON.stringify(l)}`).toBe(Number(l[iSig]) === 0)
        expect(Number(l[iMasque])).toBeGreaterThanOrEqual(0)
        expect(Number(l[iMasque])).toBeLessThanOrEqual(7)
      }
    }
  })

  it('grains_signales cite maille 5 ET maille 10 quand la ligne mélange les deux parmi ses signalées (CAS-13, CAS-04)', () => {
    const commune = oracle.observatoire_commune as { lignes: (string | number | null)[][] }
    // grain_dilue n'en voit que le plus fin : `maille5`.
    expect(commune.lignes).toContainEqual(['J0001', 2024, 3, 9000002, 5, 5, 5, 'maille5', 6])
  })

  it('grains_signales ignore les unités contenues : jamais le grain d’une observation faite ici', () => {
    const commune = oracle.observatoire_commune as { lignes: (string | number | null)[][] }
    // CAS-10 (commune A, contenue) et CAS-18 (maille 10 km, signalée) : grain_dilue dit `commune`,
    // le masque ne cite que la maille 10.
    expect(commune.lignes).toContainEqual(['J0001', 2024, 3, 9000001, 3, 2, 1, 'commune', 4])
    // CAS-02 et CAS-03 contenus dans B, maille 5 (CAS-13) et maille 10 (CAS-04, -07, -08, -12) signalées.
    expect(commune.lignes).toContainEqual(['J0002', 2024, 3, 9000002, 7, 7, 5, 'commune', 6])
    const mailles = oracle.observatoire_mailles as { lignes: (string | number | null)[][] }
    // Mailles 10 et maille 5 contenues dans leur maille 10, seule la commune B qui déborde est signalée.
    expect(mailles.lignes).toContainEqual(['10kmL93E060N690', 2024, 3, 9000002, 6, 6, 1, 'commune', 1])
  })

  it('un recouvrement PNR et RNN donne deux lignes de observatoire_protection (CAS-28)', () => {
    const p = oracle.observatoire_protection as { lignes: (string | number)[][] }
    expect(p.lignes.map((l) => l[1]).sort()).toEqual(['PNR', 'RNN'])
  })

  it('le taxon hors du règne animal est dans les VMs : le périmètre de règnes s’applique à la lecture (CAS-31)', () => {
    const commune = oracle.observatoire_commune as { lignes: (string | number)[][] }
    expect(commune.lignes.some((l) => l[3] === 9000006)).toBe(true)
  })
})
