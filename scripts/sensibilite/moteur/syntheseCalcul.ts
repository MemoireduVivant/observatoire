// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Synthèse du calcul à blanc (story `backlog-sensibilite-0`, AC2). Fonctions pures, sans base.
 *
 * Le calcul tourne par tranches d'`id_synthese`, en parallèle ; chaque tranche rend des agrégats
 * `(cd_ref, niveau strict, niveau prudent, niveau retenu, origine) → nombre`. On les fusionne,
 * on les répartit, et on les compare à la quarantaine du 2026-10-06 (story 1).
 *
 * Pour un lot sans niveau (SiRF), la quarantaine ne dépend que du taxon : une observation y entre
 * si son `cd_ref` a des observations sensibles ailleurs ou figure sur la liste nationale. La
 * comparaison se fait donc par `cd_ref` ; `calcul_a_blanc.ts` vérifie cette hypothèse sur la base
 * avant de l'utiliser.
 */
import type { OrigineCalcul } from './calculNiveau'

export interface Agregat {
  cd_ref: number | null
  niveau_strict: string | null
  niveau_prudent: string | null
  niveau: string | null
  origine: OrigineCalcul
  n: number
}

export function decouperTranches(min: number, max: number, taille: number): [number, number][] {
  if (!(taille > 0)) throw new Error('Taille de tranche nulle.')
  const tranches: [number, number][] = []
  for (let debut = min; debut <= max; debut += taille) tranches.push([debut, Math.min(debut + taille - 1, max)])
  return tranches
}

const cle = (a: Agregat) => JSON.stringify([a.cd_ref, a.niveau_strict, a.niveau_prudent, a.niveau, a.origine])

export function fusionner(lots: Agregat[][]): Agregat[] {
  const parCle = new Map<string, Agregat>()
  for (const lot of lots) {
    for (const a of lot) {
      const k = cle(a)
      const deja = parCle.get(k)
      if (deja) deja.n += a.n
      else parCle.set(k, { ...a })
    }
  }
  return [...parCle.values()]
}

function compterPar(agregats: Agregat[], champ: (a: Agregat) => string): Record<string, number> {
  const r: Record<string, number> = {}
  for (const a of agregats) r[champ(a)] = (r[champ(a)] ?? 0) + a.n
  return r
}

export function repartir(agregats: Agregat[]) {
  return {
    total: agregats.reduce((s, a) => s + a.n, 0),
    parNiveau: compterPar(agregats, (a) => a.niveau ?? 'aucun'),
    parOrigine: compterPar(agregats, (a) => a.origine),
    parNiveauEtOrigine: compterPar(agregats, (a) => `${a.niveau ?? 'aucun'} · ${a.origine}`),
  }
}

const estSensible = (a: Agregat) => a.niveau !== null && a.niveau !== '0'

export function comparerQuarantaine(agregats: Agregat[], quarantaine: Map<number, string>) {
  let restent = 0
  let sortent = 0
  let entrent = 0
  let libresHorsQuarantaine = 0
  let defaut = 0
  const entrants = new Map<number, number>()
  const sortants = new Map<number, number>()
  for (const a of agregats) {
    if (a.origine === 'defaut') {
      defaut += a.n
      continue
    }
    const enQuarantaine = a.cd_ref !== null && quarantaine.has(a.cd_ref)
    if (enQuarantaine && estSensible(a)) restent += a.n
    else if (enQuarantaine) {
      sortent += a.n
      sortants.set(a.cd_ref!, (sortants.get(a.cd_ref!) ?? 0) + a.n)
    } else if (estSensible(a)) {
      entrent += a.n
      entrants.set(a.cd_ref!, (entrants.get(a.cd_ref!) ?? 0) + a.n)
    } else libresHorsQuarantaine += a.n
  }
  const trier = <T extends { n: number }>(l: T[]) => l.sort((x, y) => y.n - x.n)
  return {
    restent,
    sortent,
    entrent,
    libresHorsQuarantaine,
    defaut,
    taxonsEntrants: trier([...entrants].map(([cd_ref, n]) => ({ cd_ref, n }))),
    taxonsSortants: trier([...sortants].map(([cd_ref, n]) => ({ cd_ref, n, motif: quarantaine.get(cd_ref)! }))),
  }
}
