// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Valve `admin-ui-exempt:` des cliquets de l'admin, écrite UNE fois.
 *
 * Deux gardes la lisent : le cliquet du kit (`src/components/admin/__tests__/adminUiCliquet.test.ts`,
 * story backlog-admin-09) et celui des classes de texte de palette brutes
 * (`src/styles/__tests__/adminContrasteTeintes.test.ts`, story backlog-admin-11). La garde des
 * encres (`themeEncreCablage.test.ts`, story backlog-admin-08) passe sa propre valve,
 * `theme-encre-exempt:`, au même mécanisme.
 *
 * La valve se pose sur la ligne ou dans le commentaire attenant (les lignes de commentaire
 * contiguës juste au-dessus), et porte un motif : `admin-ui-exempt:` suivi de rien n'épargne rien.
 * Découpage des commentaires par `@/test/stripComments` : une mention en commentaire ne compte pas.
 */
import { stripComments } from '@/test/stripComments'

/** La valve et son motif obligatoire (au moins une lettre ou un chiffre après les deux-points). */
export const VALVE_ADMIN_UI = /admin-ui-exempt:\s*[\p{L}\d]/u

export interface Fichier {
  chemin: string
  contenu: string
}

/**
 * Lignes de commentaire contiguës juste au-dessus de `index` : celles qui ne portent plus que du
 * blanc (ou les accolades d'un commentaire JSX `{/* … *\/}`) une fois les commentaires retirés.
 * Lire le découpage plutôt qu'un préfixe `//` couvre aussi la suite d'un commentaire sur
 * plusieurs lignes.
 */
function commentaireAttenant(brutes: string[], propres: string[], index: number): string[] {
  const out: string[] = []
  for (let i = index - 1; i >= 0; i--) {
    const estCommentaire = brutes[i].trim() !== '' && /^[\s{}]*$/.test(propres[i] ?? '')
    if (!estCommentaire) break
    out.unshift(brutes[i])
  }
  return out
}

/**
 * La ligne `index` porte-t-elle la valve, sur elle-même ou dans son commentaire attenant ?
 * `brutes` et `propres` : le fichier découpé en lignes, avant et après `stripComments`. Exposé pour
 * les gardes qui ne passent pas par `occurrences` (texte blanc sur aplat, `themeEncreSiteCablage`).
 */
export function ligneValvee(brutes: string[], propres: string[], index: number, valve: RegExp): boolean {
  return valve.test([...commentaireAttenant(brutes, propres, index), brutes[index]].join('\n'))
}

/** Occurrences du motif hors commentaires et hors lignes valvées, en `chemin:ligne`. */
export function occurrences(fichiers: Fichier[], motif: RegExp, valve: RegExp = VALVE_ADMIN_UI): string[] {
  const out: string[] = []
  for (const f of fichiers) {
    const brutes = f.contenu.split('\n')
    const propres = stripComments(f.contenu).split('\n')
    propres.forEach((ligne, i) => {
      const trouves = ligne.match(new RegExp(motif.source, 'g' + motif.flags.replace('g', '')))
      if (!trouves) return
      if (ligneValvee(brutes, propres, i, valve)) return
      for (let n = 0; n < trouves.length; n++) out.push(`${f.chemin}:${i + 1}  ${ligne.trim().slice(0, 100)}`)
    })
  }
  return out
}
