// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Comparaison des VMs aux valeurs écrites à la main de la fixture F-diff (story
 * `backlog-sensibilite-4`, AC0 et AC4). Module pur : il reçoit les lignes lues en base par le
 * harnais (`harnais_vms.ts`) et l'entrée `vms` de `fixture/attendus.json`, et rend un écart par
 * différence. Testé sans base par `src/lib/sensibilite/__tests__/comparaisonVms.test.ts`.
 *
 * Une VM se compare sur les colonnes que l'oracle nomme. Une colonne absente de la VM (une VM
 * construite avant la couche n'a pas `nb_obs_diluees`) est un écart, et la comparaison des lignes
 * se fait alors sur les colonnes présentes : le rouge d'une VM d'avant ne se réduit pas à une
 * colonne manquante.
 */

export interface OracleVm {
  colonnes: string[]
  lignes: (string | number)[][]
}

export type OracleVms = Record<string, OracleVm | string>

/** Ce que le harnais lit pour une VM : ses colonnes réelles et ses lignes, projetées. */
export interface LectureVm {
  existe: boolean
  colonnes: string[]
  lignes: Record<string, unknown>[]
}

export interface EcartVm {
  vm: string
  quoi: 'vm_absente' | 'colonne_absente' | 'ligne_manquante' | 'ligne_en_trop'
  detail: string
}

/** Les VMs de l'oracle, sans la clé de lecture. */
export function vmsDeLOracle(oracle: OracleVms): [string, OracleVm][] {
  return Object.entries(oracle).filter((e): e is [string, OracleVm] => typeof e[1] !== 'string')
}

/** Forme comparable d'une valeur : un entier PostgreSQL arrive en nombre ou en texte (bigint). */
export function valeur(v: unknown): string {
  if (v === null || v === undefined) return 'NULL'
  if (v instanceof Date) return v.toISOString().slice(0, 10)
  return String(v)
}

export function comparerVm(vm: string, oracle: OracleVm, lu: LectureVm): EcartVm[] {
  if (!lu.existe) return [{ vm, quoi: 'vm_absente', detail: `${vm} absente` }]
  const ecarts: EcartVm[] = []
  const presentes = oracle.colonnes.filter((c) => lu.colonnes.includes(c))
  for (const c of oracle.colonnes) {
    if (!lu.colonnes.includes(c)) ecarts.push({ vm, quoi: 'colonne_absente', detail: `colonne ${c} absente` })
  }
  const indices = presentes.map((c) => oracle.colonnes.indexOf(c))
  const cle = (vals: string[]) => vals.join(' | ')
  const attendues = new Map<string, number>()
  for (const l of oracle.lignes) {
    const k = cle(indices.map((i) => valeur(l[i])))
    attendues.set(k, (attendues.get(k) ?? 0) + 1)
  }
  const obtenues = new Map<string, number>()
  for (const l of lu.lignes) {
    const k = cle(presentes.map((c) => valeur(l[c])))
    obtenues.set(k, (obtenues.get(k) ?? 0) + 1)
  }
  for (const [k, n] of attendues) {
    for (let i = obtenues.get(k) ?? 0; i < n; i++) ecarts.push({ vm, quoi: 'ligne_manquante', detail: `(${presentes.join(', ')}) = ${k}` })
  }
  for (const [k, n] of obtenues) {
    for (let i = attendues.get(k) ?? 0; i < n; i++) ecarts.push({ vm, quoi: 'ligne_en_trop', detail: `(${presentes.join(', ')}) = ${k}` })
  }
  return ecarts
}

export function formaterEcartVm(e: EcartVm): string {
  return `${e.vm} : ${e.quoi.replace(/_/g, ' ')}, ${e.detail}`
}
