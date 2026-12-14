// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * GARDE STATIQUE — story backlog-comparaison-colonne-vide-message (B2).
 *
 * ⚠️ Ce que cette garde protège, et pourquoi un test de rendu ne suffit pas.
 *
 * Mesuré en navigateur le 2026-08-04 (comparaison Amiens × Saint-Quentin-en-Tourmont,
 * filtre « Spatule blanche ») : sur les 33 cartes de la colonne vidée PAR LE FILTRE,
 * 30 affichaient bien un message — mais 13 d'entre elles disaient « … pour ce
 * territoire » pendant que le territoire portait 45 592 observations. Le vide était
 * visible ; sa CAUSE était fausse. Le lecteur en conclut « il n'y a rien à Amiens »
 * (faux) plutôt que « mon filtre est trop étroit » (vrai).
 *
 * Depuis B2, le suffixe de portée est résolu DANS `NoDataAnimation` (prop `portee`),
 * qui seul sait s'il est en mode comparaison avec un filtre actif. Réécrire « pour ce
 * territoire » en dur dans un `message=` court-circuite cette résolution et rejoue le
 * mensonge — sans rien casser : la phrase s'affiche, aucun test de rendu existant ne
 * la lit, la CI reste verte. C'est un échec strictement silencieux.
 *
 * Un test comportemental ne peut pas l'attraper sur un site NEUF : il faudrait avoir
 * pensé à écrire un cas pour un composant qui n'existait pas. La garde statique, elle,
 * mord sur le fichier au moment où il est ajouté.
 *
 * Valve : `portee-vide-exempt: <raison>` sur la ligne (bornée à la ligne, raison
 * obligatoire) — pour un message dont la portée territoriale est vraie en toute
 * circonstance et ne dépend d'aucun filtre.
 */
import { describe, it, expect } from 'vitest'
import fs from 'fs'
import path from 'path'

const RACINE_SRC = path.join(__dirname, '..', '..')
const VALVE = 'portee-vide-exempt:'

/** Suffixes de portée territoriale, quelle que soit la préposition. */
const SUFFIXE_TERRITORIAL = /(?:pour|sur|dans)\s+ce\s+territoire/i

/**
 * Prédicat PUR : cette ligne écrit-elle un suffixe de portée territoriale en dur dans un
 * message d'état vide ? Extrait exprès de la boucle de scan pour être testable sur des
 * entrées synthétiques — une garde statique dont on ne teste que le passage sur le dépôt
 * courant est une garde dont on ignore ce qu'elle attrape.
 */
export function ligneFautive(ligne: string): boolean {
  if (ligne.includes(VALVE)) return false
  if (!/\b(?:message|emptyMessage)\s*=\s*[{"'`]/.test(ligne)) return false
  return SUFFIXE_TERRITORIAL.test(ligne)
}

function fichiersSource(dossier: string, acc: string[] = []): string[] {
  for (const entree of fs.readdirSync(dossier, { withFileTypes: true })) {
    const complet = path.join(dossier, entree.name)
    if (entree.isDirectory()) {
      if (entree.name === '__tests__' || entree.name === 'node_modules') continue
      fichiersSource(complet, acc)
    } else if (/\.tsx?$/.test(entree.name)) {
      acc.push(complet)
    }
  }
  return acc
}

describe('B2 — aucun suffixe de portée territoriale écrit en dur dans un état vide', () => {
  it("aucun `message=` / `emptyMessage=` de src/** ne code en dur « … ce territoire »", () => {
    const fautifs: string[] = []

    for (const fichier of fichiersSource(RACINE_SRC)) {
      // `NoDataAnimation.tsx` est le RÉSOLVEUR : c'est le seul endroit où la chaîne
      // « pour ce territoire » a le droit d'exister, puisqu'il la choisit.
      if (fichier.endsWith(path.join('components', 'NoDataAnimation.tsx'))) continue

      const lignes = fs.readFileSync(fichier, 'utf8').split('\n')
      lignes.forEach((ligne, i) => {
        if (!ligneFautive(ligne)) return
        fautifs.push(`${path.relative(RACINE_SRC, fichier)}:${i + 1} → ${ligne.trim()}`)
      })
    }

    expect(
      fautifs,
      `Suffixe de portée écrit en dur dans un message d'état vide.\n` +
        `Passer par la prop \`portee="territoire"\` de <NoDataAnimation> : elle seule sait si\n` +
        `la colonne a été vidée par le FILTRE (« pour ce filtre ») ou si le vide est bien\n` +
        `TERRITORIAL (« pour ce territoire »). Sinon la phrase accuse le territoire de ce que\n` +
        `le filtre a fait — silencieusement.\n` +
        `Valve, si la portée territoriale est vraie en toute circonstance :\n` +
        `  ${VALVE} <raison>\n\n` +
        fautifs.join('\n'),
    ).toEqual([])
  })

  it('attrape les trois prépositions, et seulement dans un message', () => {
    expect(ligneFautive('<NoDataAnimation message="Aucune donnée pour ce territoire" />')).toBe(true)
    expect(ligneFautive('<NoDataAnimation message="Aucune espèce sur ce territoire" />')).toBe(true)
    expect(ligneFautive('emptyMessage="Rien dans ce territoire"')).toBe(true)
    // Prose et commentaires ne sont PAS du message : les scanner produirait du bruit qui
    // finirait par faire désactiver la garde.
    expect(ligneFautive("// on n'affiche rien pour ce territoire")).toBe(false)
    expect(ligneFautive('<p>Aucune donnée pour ce territoire</p>')).toBe(false)
    // Un message sans suffixe territorial est le cas NORMAL post-B2.
    expect(ligneFautive('<NoDataAnimation message="Aucune donnée" portee="territoire" />')).toBe(false)
  })

  it('la valve exempte SA ligne, et elle seule', () => {
    const exemptee = '<NoDataAnimation message="Aucune donnée pour ce territoire" /> // portee-vide-exempt: vrai en toute circonstance'
    const voisine = '<NoDataAnimation message="Aucune autre donnée pour ce territoire" />'
    expect(ligneFautive(exemptee)).toBe(false)
    // ⚠️ Le point qui compte : la ligne SUIVANTE reste fautive. Une valve qui amnistierait
    // le fichier entier laisserait passer tous les sites ajoutés après elle.
    expect(ligneFautive(voisine)).toBe(true)
  })
})
