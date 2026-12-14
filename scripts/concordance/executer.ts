// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Exécution des paires : l'ordre des gardes, et c'est lui qui fait les quatre états.
 *
 *   1. verrou consultatif non obtenu        ⇒ INDÉTERMINÉ pour TOUTES les paires (AC9) ;
 *   2. précondition absente (calculée)      ⇒ NON APPLICABLE, raison nommée (AC13) ;
 *   3. mesure en échec, budget dépassé      ⇒ INDÉTERMINÉ (D-C0-3 : dans le doute, jamais rouge) ;
 *   4. sinon                                ⇒ `comparer`, donc VERT ou ROUGE.
 *
 * Pur vis-à-vis de l'infrastructure : le `Contexte` est fabriqué par l'appelant (`run.ts` en
 * vrai, un faux dans les tests).
 */
import { applicabilite, type EtatInstance } from './applicabilite'
import { raisonIndetermine } from './erreurs'
import {
  comparer,
  indetermine,
  nonApplicable,
  verifierVerdict,
  type Contexte,
  type DateIso,
  type MesurePaire,
  type Paire,
  type Rejeu,
  type Verdict,
} from './types'

export interface ResultatPaire {
  readonly id: string
  readonly question: string
  readonly verdict: Verdict
  /** Lignes lues par la paire (HTTP et SQL). */
  readonly lignes: number
  readonly dureeMs: number
  /** Les deux mesures complètes, point par point, pour l'archive JSON (le rapport texte n'en cite qu'un). */
  readonly mesures?: MesurePaire
}

/** Un contexte neuf par paire : le budget se compte paire par paire. */
export type FabriqueContexte = (paire: Paire) => { contexte: Contexte; lignesLues: () => number }

export interface OptionsVivant {
  readonly aujourdhui: DateIso
  readonly verrouObtenu: boolean
  readonly instance: EtatInstance
  readonly fraicheurAttestee: boolean
}

export async function executerVivant(
  paires: readonly Paire[],
  fabrique: FabriqueContexte,
  opts: OptionsVivant
): Promise<ResultatPaire[]> {
  const out: ResultatPaire[] = []
  for (const paire of paires) {
    const t0 = Date.now()
    if (!opts.verrouObtenu) {
      out.push(resultat(paire, indetermine(RAISON_VERROU), 0, t0))
      continue
    }
    const na = applicabilite(paire, opts.instance)
    if (na) {
      out.push(resultat(paire, na, 0, t0))
      continue
    }
    const { contexte, lignesLues } = fabrique(paire)
    let verdict: Verdict
    let mesures: MesurePaire | undefined
    try {
      const { A, B } = await paire.mesurer(contexte)
      mesures = { A, B }
      verdict = comparer(A, B, paire.declarations ?? [], opts.aujourdhui, {
        fraicheurAttestee: opts.fraicheurAttestee,
      })
    } catch (err) {
      verdict = indetermine(raisonIndetermine(err))
    }
    out.push({ ...resultat(paire, verifierVerdict(verdict), lignesLues(), t0), mesures })
  }
  return out
}

export const RAISON_VERROU =
  'verrou consultatif des données non obtenu : un refresh ou add_indexes.sql est en cours ; ' +
  'relancer après, la sonde n’attend jamais son tour'

/**
 * Rejeu sur un relevé archivé (AC19). Aucune base, aucun réseau, aucun verrou : seules les
 * paires qui savent lire le relevé sont rejouées, les autres sont NON APPLICABLES.
 */
export function executerRejeu(
  paires: readonly Paire[],
  releve: unknown,
  aujourdhui: DateIso
): ResultatPaire[] {
  return paires.map((paire) => {
    const t0 = Date.now()
    let r: Rejeu | null
    try {
      r = paire.rejouer ? paire.rejouer(releve) : null
    } catch (err) {
      return resultat(paire, indetermine(`relevé illisible pour ${paire.id} : ${raisonIndetermine(err)}`), 0, t0)
    }
    if (!r) return resultat(paire, nonApplicable('aucun relevé archivé pour cette paire'), 0, t0)
    const verdict = comparer(r.A, r.B, paire.declarations ?? [], aujourdhui, {
      fraicheurAttestee: r.fraicheur.attestee,
    })
    return { ...resultat(paire, verifierVerdict(verdict), 0, t0), mesures: { A: r.A, B: r.B } }
  })
}

function resultat(paire: Paire, verdict: Verdict, lignes: number, t0: number): ResultatPaire {
  return { id: paire.id, question: paire.question, verdict, lignes, dureeMs: Date.now() - t0 }
}
