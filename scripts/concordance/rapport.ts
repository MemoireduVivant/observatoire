// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Rapport lisible sans outil (AC11) : une ligne par paire, son état, et pour un rouge le premier
 * point divergent. Pur : entrée = résultats, sortie = texte.
 */
import type { ResultatPaire } from './executer'
import type { Etat, Paire } from './types'

export interface EnteteRapport {
  readonly instance: string
  readonly schema: string
  readonly serveur: string
  readonly horodatage: string
  /** « vivant », ou la description du relevé rejoué. */
  readonly mode: string
  readonly verrou: string
  readonly fraicheur: string
}

const LIBELLE: Record<Etat, string> = {
  VERT: 'VERT',
  ROUGE: 'ROUGE',
  NON_APPLICABLE: 'NON APPLICABLE',
  INDETERMINE: 'INDÉTERMINÉ',
}

export function rendreRapport(entete: EnteteRapport, resultats: readonly ResultatPaire[], paires: readonly Paire[]): string {
  const l: string[] = []
  l.push(`Concordance : instance ${entete.instance}, schéma ${entete.schema}, serveur ${entete.serveur}`)
  l.push(`Horodatage : ${entete.horodatage}`)
  l.push(`Mode : ${entete.mode}`)
  l.push(`Verrou : ${entete.verrou}`)
  l.push(`Fraîcheur des lectures cachées : ${entete.fraicheur}`)
  l.push('')
  const largeurId = Math.max(2, ...resultats.map((r) => r.id.length))
  for (const r of resultats) {
    const etat = LIBELLE[r.verdict.etat].padEnd(15)
    l.push(`${r.id.padEnd(largeurId)}  ${etat}  ${r.question}`)
    const detail = detailVerdict(r)
    if (detail) l.push(`${' '.repeat(largeurId)}  ${' '.repeat(15)}  ${detail}`)
  }
  const cachees = lecturesCachees(paires)
  if (cachees.length > 0) {
    l.push('')
    l.push('Lectures à travers un cache (AC19 bis) :')
    for (const c of cachees) l.push(`  ${c}`)
  }
  l.push('')
  l.push(`Bilan : ${bilan(resultats)}`)
  return l.join('\n')
}

function detailVerdict(r: ResultatPaire): string | null {
  const v = r.verdict
  const volume = r.lignes > 0 ? ` (${r.lignes.toLocaleString('fr-FR')} lignes lues, ${r.dureeMs} ms)` : ''
  switch (v.etat) {
    case 'VERT':
      return `${v.points.toLocaleString('fr-FR')} point(s) concordant(s)${v.note ? ` ; ${v.note}` : ''}${volume}`
    case 'ROUGE':
    case 'NON_APPLICABLE':
    case 'INDETERMINE':
      return `${v.raison}${volume}`
  }
}

function lecturesCachees(paires: readonly Paire[]): string[] {
  const out: string[] = []
  for (const p of paires) {
    for (const nom of ['A', 'B'] as const) {
      for (const s of p.cotes[nom].surfaces) {
        if (s.lecture.mode !== 'cachee') continue
        out.push(
          `${p.id} côté ${nom}, ${s.nom} : âge maximal ${s.lecture.ageMax} ; clé : ${s.lecture.cle} ; ` +
            `invalidation : ${s.lecture.invalidation}`
        )
      }
    }
  }
  return out
}

export function bilan(resultats: readonly ResultatPaire[]): string {
  const n = (e: Etat) => resultats.filter((r) => r.verdict.etat === e).length
  return `${n('VERT')} vert, ${n('ROUGE')} rouge, ${n('NON_APPLICABLE')} non applicable, ${n('INDETERMINE')} indéterminé`
}

/**
 * Code de sortie : 1 dès qu'une paire est ROUGE ; 2 s'il n'y a pas de rouge mais au moins un
 * INDÉTERMINÉ (rien n'est prouvé, relancer) ; 0 sinon. NON APPLICABLE ne change rien : c'est
 * une propriété stable de l'instance.
 */
export function codeDeSortie(resultats: readonly ResultatPaire[]): 0 | 1 | 2 {
  if (resultats.some((r) => r.verdict.etat === 'ROUGE')) return 1
  if (resultats.some((r) => r.verdict.etat === 'INDETERMINE')) return 2
  return 0
}
