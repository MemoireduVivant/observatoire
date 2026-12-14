// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'

/**
 * Test-garde « la chaîne de partage FICHE reste isolée du monde territoire » (story 14-2b, c5).
 *
 * COPIE ASSUMÉE du motif de `ShareExportModal.worldAgnostic.test.ts` : le fichier d'origine a son
 * `TRUNK_PATH`/`FORBIDDEN` en constantes de module (non paramétrable) et doit rester INCHANGÉ
 * (AC9 — c'est un filet de parité de 14-2a). Le refactorer pour le partager reviendrait à toucher
 * un filet pour la commodité du nouveau code : on le copie.
 *
 * Ce qui est protégé ici (AD1/CS4) :
 * - `useAppStore` : le store TERRITOIRE (singleton). La fiche a son propre store factory isolé —
 *   `src/components/fiche-taxon/**` n'en importe jamais, et l'adaptateur de partage ne doit pas
 *   être le trou dans la coque.
 * - `urlUtils` : le sérialiseur d'URL territoire. La fiche a son propre foyer
 *   (`serializeFicheShareState`) — divergence D-DURC.3 ASSUMÉE (axes `taxo`/`lr`/`regl`
 *   inexistants côté territoire). Réutiliser `urlUtils` produirait des liens faux, pas une
 *   mutualisation.
 *
 * DIVERGENCE ASSUMÉE vs le motif 14-2a : la garde porte sur le CODE, commentaires exclus.
 * L'invariant protégé est « aucun import RÉEL », et ces deux fichiers documentent précisément
 * pourquoi le couplage est interdit — en NOMMANT `useAppStore`/`urlUtils`. C'est le même usage
 * que dans `src/components/fiche-taxon/**`, dont les mentions de `useAppStore` sont toutes des
 * commentaires d'interdiction. Grepper le texte brut forcerait à effacer ces avertissements pour
 * satisfaire un test : le filet mangerait la documentation qu'il est censé protéger.
 *
 * Portée réelle, à ne pas surestimer (même limite qu'en 14-2a) : c'est un grep textuel sur deux
 * fichiers. Un baril ré-exportant `useAppStore` sous un autre nom passerait. C'est un rappel
 * efficace contre la régression distraite, pas une preuve formelle de découplage.
 *
 * Si ce test casse : ne pas assouplir le motif — le besoin qu'il révèle appartient au call-site
 * (props) ou au store fiche, pas au monde territoire.
 */

const HERE = dirname(fileURLToPath(import.meta.url))

/**
 * Retire les commentaires (blocs `/* *&#47;` et fins de ligne `//`) en conservant la numérotation
 * des lignes, pour que les messages d'échec pointent la vraie ligne du fichier source.
 */
function codeLines(source: string): Array<{ line: string; n: number }> {
  let inBlock = false
  return source.split('\n').map((raw, i) => {
    let line = raw
    if (inBlock) {
      const end = line.indexOf('*/')
      if (end === -1) return { line: '', n: i + 1 }
      line = line.slice(end + 2)
      inBlock = false
    }
    // Blocs ouverts (et éventuellement refermés) sur cette ligne.
    for (;;) {
      const start = line.indexOf('/*')
      if (start === -1) break
      const end = line.indexOf('*/', start + 2)
      if (end === -1) {
        line = line.slice(0, start)
        inBlock = true
        break
      }
      line = line.slice(0, start) + line.slice(end + 2)
    }
    const slash = line.indexOf('//')
    if (slash !== -1) line = line.slice(0, slash)
    return { line: line.trim(), n: i + 1 }
  })
}

const GUARDED = [
  { nom: 'FicheShareContext.tsx (adaptateur React)', path: join(HERE, '..', 'FicheShareContext.tsx') },
  { nom: 'ficheShareWorld.ts (builder pur)', path: join(HERE, '..', '..', '..', 'lib', 'fiches', 'ficheShareWorld.ts') },
] as const

const FORBIDDEN = ['useAppStore', 'urlUtils'] as const

describe('Chaîne de partage fiche — isolation du monde territoire (garde 14-2b)', () => {
  describe.each(GUARDED)('$nom', ({ path }) => {
    const source = readFileSync(path, 'utf-8')

    it.each(FORBIDDEN)('ne référence jamais « %s » dans son code', (token) => {
      const hits = codeLines(source).filter(({ line }) => line.includes(token))

      expect(
        hits,
        `La surface fiche doit rester isolée du monde territoire : « ${token} » trouvé ligne(s) ` +
          `${hits.map((h) => h.n).join(', ')}. Ce dont ce code a besoin vient des props du ` +
          `call-site ou du store fiche (isolation AD1/CS4), jamais du store/URL territoire.`
      ).toEqual([])
    })
  })

  it('le builder fiche reste PUR (aucune lecture de window / Date.now — AC2)', () => {
    // Les commentaires du builder PARLENT de `window.location.origin` (justement parce qu'il est
    // injecté et non lu) — d'où le même extracteur de code que ci-dessus.
    const code = codeLines(readFileSync(GUARDED[1].path, 'utf-8')).map((l) => l.line).join('\n')

    expect(code, 'l’origin est INJECTÉ par le provider (pureté + oracle de test déterministe)').not.toContain('window.')
    expect(code, 'une année « courante » lue au build rendrait le monde non déterministe').not.toContain('Date.now()')
    expect(code).not.toContain('new Date(')
  })

  it('l’adaptateur fiche réutilise le ShareProvider existant (pas un second contexte)', () => {
    const code = codeLines(readFileSync(GUARDED[0].path, 'utf-8')).map((l) => l.line).join('\n')
    expect(code).toContain('ShareProvider')
    expect(code, 'un createContext local doublerait le tuyau et casserait useShareWorld côté tronc')
      .not.toContain('createContext')
  })
})
