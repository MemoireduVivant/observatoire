// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Comparaison de la couche de diffusion aux attendus de la fixture F-diff (story
 * `backlog-sensibilite-3`, AC3). Module pur : il reçoit les lignes lues en base par le harnais
 * (`harnais_fixture.ts`) et les attendus écrits à la main (`fixture/attendus.json`), et rend un
 * écart par différence. Testé sans base par `src/lib/sensibilite/__tests__/comparaisonCouche.test.ts`.
 */

export interface ZoneAttendue {
  type_code: string
  area_code: string
  appartenance: 'exacte' | 'diluee'
}

export interface ObservationAttendue {
  cas: string
  id_synthese: number
  cd_ref: number
  grain: string
  unite: { type_code: string; area_code: string } | null
  comptee: boolean
  origine: string
  escalade: boolean
  motif: string
  zones: ZoneAttendue[]
}

export interface Attendus {
  version: number
  date_reference: string
  types_zone_publics: string[]
  observations: ObservationAttendue[]
}

/** Ligne de `sensi.obs_sensibilite`. */
export interface LigneCalcul {
  id_synthese: number
  cd_ref: number
  sensi_grain: string
  sensi_origine: string
  escalade: boolean
  unite_type_code: string | null
  unite_area_code: string | null
}

/** Ligne de `diffusion.obs_zone_publique`, restreinte aux types de zone publics de la fixture. */
export interface LigneZone {
  id_synthese: number
  zone_type_code: string
  zone_area_code: string
  appartenance: string
}

export interface Ecart {
  cas: string
  id_synthese: number
  quoi: string
  attendu: unknown
  obtenu: unknown
}

const cleZone = (type: string, code: string, appartenance: string) => `${type}:${code}:${appartenance}`

export function comparerCouche(
  attendus: Attendus,
  calcul: LigneCalcul[],
  publiees: number[],
  zones: LigneZone[],
): Ecart[] {
  const ecarts: Ecart[] = []
  const parId = new Map(calcul.map((l) => [l.id_synthese, l]))
  const publieesSet = new Set(publiees)
  const typesPublics = new Set(attendus.types_zone_publics)
  const zonesParId = new Map<number, string[]>()
  for (const z of zones) {
    if (!typesPublics.has(z.zone_type_code)) continue
    const liste = zonesParId.get(z.id_synthese) ?? []
    liste.push(cleZone(z.zone_type_code, z.zone_area_code, z.appartenance))
    zonesParId.set(z.id_synthese, liste)
  }

  const idsAttendus = new Set(attendus.observations.map((o) => o.id_synthese))
  for (const l of calcul) {
    if (!idsAttendus.has(l.id_synthese)) {
      ecarts.push({ cas: '?', id_synthese: l.id_synthese, quoi: 'observation sans attendu', attendu: null, obtenu: l })
    }
  }

  for (const o of attendus.observations) {
    const ecart = (quoi: string, attendu: unknown, obtenu: unknown) =>
      ecarts.push({ cas: o.cas, id_synthese: o.id_synthese, quoi, attendu, obtenu })
    const l = parId.get(o.id_synthese)
    if (!l) {
      ecart('absente de obs_sensibilite', 'présente', 'absente')
      continue
    }
    if (l.cd_ref !== o.cd_ref) ecart('cd_ref', o.cd_ref, l.cd_ref)
    if (l.sensi_grain !== o.grain) ecart('grain', o.grain, l.sensi_grain)
    if (l.sensi_origine !== o.origine) ecart('origine', o.origine, l.sensi_origine)
    if (l.escalade !== o.escalade) ecart('escalade', o.escalade, l.escalade)
    const unite = l.unite_type_code === null ? null : { type_code: l.unite_type_code, area_code: l.unite_area_code }
    if (JSON.stringify(unite) !== JSON.stringify(o.unite)) ecart('unité', o.unite, unite)
    if (publieesSet.has(o.id_synthese) !== o.comptee) ecart('diffusée (comptée)', o.comptee, publieesSet.has(o.id_synthese))
    const attenduesZ = o.zones.map((z) => cleZone(z.type_code, z.area_code, z.appartenance)).sort()
    const obtenuesZ = [...(zonesParId.get(o.id_synthese) ?? [])].sort()
    if (JSON.stringify(attenduesZ) !== JSON.stringify(obtenuesZ)) {
      ecart('zones', attenduesZ, obtenuesZ)
    }
  }
  return ecarts
}

export function formaterEcart(e: Ecart): string {
  return `${e.cas} (obs ${e.id_synthese}) : ${e.quoi}, attendu ${JSON.stringify(e.attendu)}, obtenu ${JSON.stringify(e.obtenu)}`
}
