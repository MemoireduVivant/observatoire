// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * GARDE STATIQUE DE DÉPÔT — INV-010 (énoncé canonique : docs/invariants/README.md), story
 * `backlog-filtres-especes-7-surcouche-observations`.
 *
 * ⛔ CE QU'ELLE PROTÈGE. Le catalogue de l'accueil Espèce n'a ni temps ni lieu : ses `nb_obs` et
 * `nb_communes` sont des totaux toutes périodes, tous lieux. Sous un filtre « mai 2020 », un
 * composant qui afficherait un compte lu sur LUI mentirait sans aucun bruit : même type
 * (`EspeceCatalogue[]`), aucune erreur, aucun test de rendu sans surcouche ne le voit.
 *
 * Ce qu'elle exige : `useCatalogueEspeces()` n'est APPELÉ que par `useCatalogueObservations`
 * (`src/hooks/useSurcoucheObservations.ts`). Tout consommateur de la page passe donc par ce hook,
 * qui lui rend les DEUX catalogues côte à côte (`catalogue` pour les domaines, `catalogueObs` pour
 * les comptes) et dont le bandeau porte la règle. Elle ne juge pas lequel des deux un composant lit
 * (un regex rendrait des verdicts faux) : elle interdit d'ignorer qu'il y en a deux.
 *
 * Valve : `surcouche-exempt: <raison>` sur la ligne précédant l'appel, bornée à elle. Découpage
 * des commentaires par le module PARTAGÉ `src/test/stripComments.ts` (leçon d'INV-003 et d'INV-007).
 */
import { describe, it, expect } from 'vitest'
import fs from 'fs'
import path from 'path'
import { stripComments } from '@/test/stripComments'

const SRC = path.join(__dirname, '..', '..')
/** Le seul fichier autorisé à appeler le hook brut (et celui qui le définit). */
const AUTORISES = new Set([
  path.join('hooks', 'useSurcoucheObservations.ts'),
  path.join('hooks', 'useCatalogueEspeces.ts'),
])
const APPEL = /\buseCatalogueEspeces\s*\(/
const VALVE = /surcouche-exempt\s*:\s*\S/

function fichiersSource(dir: string, acc: string[] = []): string[] {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name)
    if (e.isDirectory()) {
      if (e.name === '__tests__' || e.name === 'node_modules' || e.name === 'test') continue
      fichiersSource(p, acc)
    } else if (/\.tsx?$/.test(e.name) && !/\.test\.tsx?$/.test(e.name)) {
      acc.push(p)
    }
  }
  return acc
}

/** Lignes de CODE (commentaires retirés) qui appellent le hook brut, valves honorées. */
export function appelsHorsPassage(contenu: string): number[] {
  const brutes = contenu.split('\n')
  const out: number[] = []
  stripComments(contenu)
    .split('\n')
    .forEach((ligne, i) => {
      if (!APPEL.test(ligne)) return
      if (i > 0 && VALVE.test(brutes[i - 1] ?? '')) return
      out.push(i + 1)
    })
  return out
}

describe('INV-010 : les comptes de l’accueil Espèce passent par la surcouche', () => {
  it('useCatalogueEspeces() n’est appelé que par useCatalogueObservations', () => {
    const fautes: string[] = []
    for (const f of fichiersSource(SRC)) {
      const rel = path.relative(SRC, f)
      if (AUTORISES.has(rel)) continue
      for (const ligne of appelsHorsPassage(fs.readFileSync(f, 'utf8'))) fautes.push(`src/${rel}:${ligne}`)
    }
    expect(
      fautes,
      `Ces fichiers lisent le catalogue de l'accueil sans la surcouche :\n  ${fautes.join('\n  ')}\n` +
        '→ appeler useCatalogueObservations() (src/hooks/useSurcoucheObservations.ts) : `catalogueObs` pour ' +
        'tout compte affiché, `catalogue` pour les domaines. Ou poser la valve « surcouche-exempt: <raison> » ' +
        'sur la ligne précédente.'
    ).toEqual([])
  })

  it('la garde mord : un appel nu est vu, un commentaire non, la valve est honorée', () => {
    expect(appelsHorsPassage('const { catalogue } = useCatalogueEspeces()')).toEqual([1])
    expect(appelsHorsPassage('// useCatalogueEspeces() pour mémoire\nconst x = 1')).toEqual([])
    expect(appelsHorsPassage('// surcouche-exempt: écran admin sans filtre d’observation\nconst c = useCatalogueEspeces()')).toEqual([])
    expect(appelsHorsPassage('// surcouche-exempt:\nconst c = useCatalogueEspeces()')).toEqual([2])
  })
})
