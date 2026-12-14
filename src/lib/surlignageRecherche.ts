// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * La portion d'un texte qu'une saisie a trouvée, pour la surligner (série `backlog-noms-fr`,
 * story 2, D-N6) : même normalisation que la recherche (`normaliserRecherche`, accents et casse
 * indifférents), mais les bornes rendues sont celles du texte D'ORIGINE, accents compris.
 */
import { normaliserRecherche } from './normaliserRecherche'

export interface SegmentSurligne {
  texte: string
  surligne: boolean
}

export function segmentsSurlignes(texte: string, saisie: string): SegmentSurligne[] {
  const q = normaliserRecherche(saisie)
  if (q === '') return [{ texte, surligne: false }]
  // Texte normalisé caractère par caractère, chaque unité gardant ses bornes d'origine. Un blanc
  // reste un blanc (`normaliserRecherche` le retirerait, il borde une chaîne d'un caractère).
  let normalise = ''
  const debuts: number[] = []
  const fins: number[] = []
  for (let i = 0; i < texte.length; ) {
    const car = String.fromCodePoint(texte.codePointAt(i)!)
    const n = /\s/.test(car) ? car : normaliserRecherche(car)
    for (let k = 0; k < n.length; k++) {
      normalise += n[k]
      debuts.push(i)
      fins.push(i + car.length)
    }
    i += car.length
  }
  const ou = normalise.indexOf(q)
  if (ou === -1) return [{ texte, surligne: false }]
  const debut = debuts[ou]
  const fin = fins[ou + q.length - 1]
  return [
    { texte: texte.slice(0, debut), surligne: false },
    { texte: texte.slice(debut, fin), surligne: true },
    { texte: texte.slice(fin), surligne: false },
  ].filter((s) => s.texte !== '')
}
