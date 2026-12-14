// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Lecture d'un `.dockerignore` pour les gardes : un chemin de la racine du contexte est-il exclu ?
 * Règle de Docker : la dernière règle qui couvre le chemin, ou l'un de ses dossiers, décide ; une
 * règle en `!` le reprend. `*` ne franchit pas un `/`, `**` si.
 */
export function reglesDockerignore(texte: string): string[] {
  return texte
    .split('\n')
    .map((l) => l.trim())
    .filter((l) => l !== '' && !l.startsWith('#'))
    // Docker nettoie chaque règle comme un chemin : `./src` vaut `src`.
    .map((l) => (l.startsWith('!') ? `!${l.slice(1).replace(/^\.\//, '')}` : l.replace(/^\.\//, '')))
}

function motif(regle: string): RegExp {
  // Une classe `[…]` garde son sens de classe ; le reste est littéral, sauf `*` et `?`.
  const echapper = (part: string) =>
    part.split(/(\[[^\]]*\])/).map((morceau) => (morceau.startsWith('[') && morceau.endsWith(']')
      ? morceau.replace(/\\/g, '\\\\')
      : morceau.replace(/[.+^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '[^/]*').replace(/\?/g, '[^/]'))).join('')
  const source = regle
    .replace(/^\/+|\/+$/g, '')
    .split('**/')
    .map((morceau) => morceau.split('**').map(echapper).join('.*'))
    .join('(?:.*/)?')
  return new RegExp(`^${source}$`)
}

export function estExclu(regles: readonly string[], chemin: string): boolean {
  const parties = chemin.split('/')
  const prefixes = parties.map((_, i) => parties.slice(0, i + 1).join('/'))
  let exclu = false
  for (const regle of regles) {
    const reprise = regle.startsWith('!')
    const m = motif(reprise ? regle.slice(1) : regle)
    if (prefixes.some((p) => m.test(p))) exclu = !reprise
  }
  return exclu
}
