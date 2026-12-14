// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * L'aperçu de l'écran « Zones montrées autour du territoire » (story `backlog-territoires-6`, D6-5,
 * AC9) : depuis ce que la route admin `/api/admin/zones-emprise` rend pour un type, et le brouillon
 * du réglage, combien de zones l'accueil montre et cache, et lesquelles.
 *
 * Module PUR (aucun `pool`) : l'écran le calcule à chaque frappe, sans requête. La route ne rend pas
 * toutes les zones (31 000 communes sur une base nationale) : le nombre de zones par genre de part, la
 * liste complète des zones de bord (seules à changer de côté avec le seuil), les zones à part nulle
 * les plus observées, et les zones nommées en exception. C'est assez pour un compte exact.
 */
import { exceptionsDuType, zoneAffichee, type SeuilEmprise } from './seuilEmpriseCore'

/** Une zone, telle que la route la rend. `nbObs` : ce que la liste de l'accueil affiche. */
export interface ZoneApercu {
  code: string
  libelle: string
  /** De 0 à 1, `null` si inconnue. */
  part: number | null
  nbObs: number | null
}

/** La réponse de la route pour un type dont l'emprise est publiée avec ses parts. */
export interface DonneesZonesType {
  /** Le nombre de zones par genre de part (jamais une somme d'observations : INV-013). */
  comptes: { contenue: number; bord: number; nulle: number; inconnue: number }
  /** Toutes les zones de part strictement entre 0 et 1. */
  bord: ZoneApercu[]
  /** Les zones de part 0 qui portent le plus d'observations (au plus `MAX_NULLES_LISTEES`). */
  nulles: ZoneApercu[]
  /** Les zones nommées en exception (`?codes=`) qui existent dans le zonage publié. */
  exceptions: ZoneApercu[]
}

export const MAX_NULLES_LISTEES = 50

/** L'aperçu d'un type pour un réglage. */
export interface ApercuType {
  total: number
  montrees: number
  cachees: number
  /** Les zones cachées que l'écran peut nommer, les plus observées d'abord. */
  cacheesListees: ZoneApercu[]
  /** Zones cachées que l'écran ne liste pas (zones à part nulle au-delà des plus observées). */
  cacheesNonListees: number
  /** Codes d'exception absents du zonage publié : « zone introuvable », gardés en base. */
  introuvables: { toujours: string[]; jamais: string[] }
}

const parObsDecroissant = (a: ZoneApercu, b: ZoneApercu) =>
  (b.nbObs ?? 0) - (a.nbObs ?? 0) || a.code.localeCompare(b.code)

/** Le compte exact des zones montrées et cachées d'un type, et la liste des cachées connues. */
export function apercuType(type: string, d: DonneesZonesType, r: SeuilEmprise): ApercuType {
  const { toujours, jamais } = exceptionsDuType(r, type)
  const sansException: SeuilEmprise = { ...r, toujours: [], jamais: [] }
  const total = d.comptes.contenue + d.comptes.bord + d.comptes.nulle + d.comptes.inconnue

  // Sans exception : toutes les nulles sont cachées (une part 0 ne passe aucun seuil), les zones de
  // bord sous le seuil aussi ; les contenues et les inconnues sont montrées.
  let cachees = d.comptes.nulle +
    d.bord.filter((z) => !zoneAffichee({ part: z.part, type, code: z.code }, sansException)).length

  // Puis chaque exception connue, une fois : ce qu'elle change par rapport à la règle.
  const connues = new Map<string, ZoneApercu>()
  for (const z of [...d.bord, ...d.nulles, ...d.exceptions]) connues.set(z.code, z)
  for (const code of new Set([...toujours, ...jamais])) {
    const z = connues.get(code)
    if (!z) continue
    const parLaRegle = zoneAffichee({ part: z.part, type, code }, sansException)
    const avecException = zoneAffichee({ part: z.part, type, code }, r)
    if (parLaRegle && !avecException) cachees += 1
    if (!parLaRegle && avecException) cachees -= 1
  }

  const listees = new Map<string, ZoneApercu>()
  for (const z of connues.values()) {
    if (!zoneAffichee({ part: z.part, type, code: z.code }, r)) listees.set(z.code, z)
  }
  const cacheesListees = [...listees.values()].sort(parObsDecroissant)
  const existe = new Set(d.exceptions.map((z) => z.code))
  return {
    total,
    montrees: total - cachees,
    cachees,
    cacheesListees,
    cacheesNonListees: Math.max(0, cachees - cacheesListees.length),
    introuvables: {
      toujours: toujours.filter((c) => !existe.has(c)),
      jamais: jamais.filter((c) => !existe.has(c)),
    },
  }
}
