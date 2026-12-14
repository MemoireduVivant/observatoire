// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Cohérence des attendus des routes (story `backlog-sensibilite-5a`, AC3) avec ceux de la couche.
 *
 * Les deux fichiers sont ÉCRITS À LA MAIN (`fixture/attendus-routes.json`, `fixture/attendus.json`) :
 * ce test ne dit pas qu'ils sont justes, il dit qu'ils ne se contredisent pas. Une observation
 * ajoutée à la fixture (la story 4 en a ajouté six) qui ne serait reportée que dans l'un des deux
 * rougit ici, avant que le harnais des routes ne compare les routes à un oracle périmé.
 */
import fs from 'fs'
import path from 'path'
import { describe, it, expect } from 'vitest'
import { DOSSIER_FIXTURE } from '../../../../scripts/sensibilite/empreinteFixture'

interface Zone {
  type_code: string
  area_code: string
  appartenance: 'exacte' | 'diluee'
}
interface Obs {
  id_synthese: number
  cd_ref: number
  grain: string
  zones: Zone[]
}

const lire = <T,>(f: string): T => JSON.parse(fs.readFileSync(path.join(DOSSIER_FIXTURE, f), 'utf8')) as T
const couche = lire<{ observations: Obs[] }>('attendus.json').observations
const routes = lire<{
  especes_points: { cd_ref: number; requete: string; points: number[]; nb_non_ponctuelles: number; absentes: number[] }[]
  especes_observations: { cd_ref: number; observations: number[]; absentes: number[] }[]
  territoires_points: { type: string; code: string; points: number[]; nb_non_ponctuelles: number; non_ponctuelles: [number, number, string, number][] }[]
  jamais_dans_un_territoire: number[]
  calendrier: { type: string; code: string; observations: number[]; jours: [string, number][] }[]
  mailles_route: { type: string; code: string; mailles: Record<string, number>; nb_non_representees: number }[]
  mailles_grilles: { type: string; code: string; grille: string; mailles: Record<string, number>; nb_non_representees: number }[]
}>('attendus-routes.json')

/** Observations que les VMs zonales écartent par leur statut (cas 32, 33 et 35 : absence, invalide, invalide). */
const ECARTEES_PAR_STATUT = [34, 35, 38]

/** Mois de chaque observation, lu dans `donnees.sql` (la date du jour d'observation). */
const mois = new Map<number, number>(
  [...fs.readFileSync(path.join(DOSSIER_FIXTURE, 'donnees.sql'), 'utf8').matchAll(/^\s*\((\d+),\s*\d+,.*'(\d{4})-(\d{2})-\d{2}'\)/gm)].map(
    (m) => [Number(m[1]), Number(m[3])],
  ),
)
const TYPE = { com: 'COM', epci: 'EPCI', znieff: 'ZNIEFF1', mailles: 'M10', ens: 'ENS', pnr: 'PNR', rnn: 'RNN' } as const
const trie = (l: number[]) => [...l].sort((a, b) => a - b)

describe('attendus des routes ↔ attendus de la couche (deux oracles écrits à la main)', () => {
  it('toutes les observations de la fixture ont un mois lu dans donnees.sql', () => {
    expect(mois.size).toBe(couche.length)
  })

  it.each(routes.especes_points.filter((c) => c.requete === ''))('points espèce $cd_ref : precis dessinés, le reste diffusé compté', (c) => {
    const diffusees = couche.filter((o) => o.cd_ref === c.cd_ref && o.grain !== 'non_diffuse')
    expect(trie(c.points)).toEqual(trie(diffusees.filter((o) => o.grain === 'precis').map((o) => o.id_synthese)))
    expect(c.nb_non_ponctuelles).toBe(diffusees.filter((o) => o.grain !== 'precis').length)
    const nonDiffusees = couche.filter((o) => o.cd_ref === c.cd_ref && o.grain === 'non_diffuse').map((o) => o.id_synthese)
    expect(trie(c.absentes)).toEqual(trie(nonDiffusees))
  })

  it.each(routes.territoires_points)('zone $type $code : exactes dessinées, diluées comptées et ventilées', (z) => {
    const dans = (app: string) =>
      couche.filter((o) => o.zones.some((x) => x.type_code === TYPE[z.type as keyof typeof TYPE] && x.area_code === z.code && x.appartenance === app))
    expect(trie(z.points)).toEqual(trie(dans('exacte').map((o) => o.id_synthese)))
    const diluees = dans('diluee')
    expect(z.nb_non_ponctuelles).toBe(diluees.length)
    const v = new Map<string, number>()
    for (const o of diluees) {
      const cle = `2024|${mois.get(o.id_synthese)}|${o.cd_ref}`
      v.set(cle, (v.get(cle) ?? 0) + 1)
    }
    const ventilation = [...v].map(([k, n]) => {
      const [a, m, cd] = k.split('|')
      return [Number(a), Number(m), cd, n] as [number, number, string, number]
    })
    ventilation.sort((x, y) => x[0] - y[0] || x[1] - y[1] || x[2].localeCompare(y[2]))
    expect(z.non_ponctuelles).toEqual(ventilation)
    expect(z.non_ponctuelles.reduce((t, x) => t + x[3], 0)).toBe(z.nb_non_ponctuelles)
  })

  it('aucune observation sans zone publique n’est attendue dans un territoire', () => {
    const sansZone = couche.filter((o) => o.zones.length === 0).map((o) => o.id_synthese)
    expect(trie(routes.jamais_dans_un_territoire)).toEqual(trie(sansZone))
  })

  it('la liste « données limitées » : sous le seuil, toutes les diffusées ; au-delà, vide', () => {
    for (const c of routes.especes_observations) {
      const diffusees = couche.filter((o) => o.cd_ref === c.cd_ref && o.grain !== 'non_diffuse')
      if (diffusees.length >= 5) expect(c.observations, String(c.cd_ref)).toEqual([])
      else expect(trie(c.observations), String(c.cd_ref)).toEqual(trie(diffusees.map((o) => o.id_synthese)))
    }
  })

  // ── Story backlog-sensibilite-5b ─────────────────────────────────────────────────────────────

  const dansLaZone = (type: string, code: string) =>
    couche.filter((o) => o.zones.some((x) => x.type_code === TYPE[type as keyof typeof TYPE] && x.area_code === code))

  it.each(routes.calendrier)('calendrier $type $code : les observations de la zone, règles des VMs zonales', (c) => {
    const attendues = dansLaZone(c.type, c.code)
      .filter((o) => o.grain !== 'departement' && !ECARTEES_PAR_STATUT.includes(o.id_synthese))
      .map((o) => o.id_synthese)
    expect(trie(c.observations)).toEqual(trie(attendues))
    expect(c.jours.length).toBe(c.observations.length)
    expect(c.jours.every(([, n]) => n === 1)).toBe(true)
  })

  /** Cellules d'une grille où apparaissent les observations de la zone, et non représentées. */
  function comptesParGrille(type: string, code: string, grille: string) {
    const dans = dansLaZone(type, code)
    const comptes: Record<string, number> = {}
    for (const o of dans) {
      for (const z of o.zones.filter((x) => x.type_code === grille)) comptes[z.area_code] = (comptes[z.area_code] ?? 0) + 1
    }
    const nonRepresentees = dans.filter((o) => o.grain !== 'precis' && !o.zones.some((x) => x.type_code === grille)).length
    return { comptes, nonRepresentees }
  }

  it.each(routes.mailles_route)('carte servie $type $code : comptes M10 tirés des zones de la couche', (m) => {
    const r = comptesParGrille(m.type, m.code, 'M10')
    expect(m.mailles).toEqual(r.comptes)
    expect(m.nb_non_representees).toBe(r.nonRepresentees)
  })

  it.each(routes.mailles_grilles.filter((g) => g.grille !== 'M5'))('grille $grille, $type $code : comptes tirés des zones de la couche', (g) => {
    const r = comptesParGrille(g.type, g.code, g.grille)
    expect(g.mailles).toEqual(r.comptes)
    expect(g.nb_non_representees).toBe(r.nonRepresentees)
  })

  it('chaque grille de CODES_GRILLE_MAILLE est attendue pour les deux communes (AC3)', () => {
    for (const code of ['J0001', 'J0002']) {
      expect(routes.mailles_grilles.filter((g) => g.code === code).map((g) => g.grille).sort()).toEqual(['M1', 'M10', 'M2', 'M20', 'M5', 'M50'])
    }
  })
})
