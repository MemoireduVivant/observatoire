// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Garde de ligne des piles de cadres (story `backlog-mobile-4-rythme-vertical-fiches`, D9).
 *
 * > Un écart entre deux cadres appartient au conteneur qui les empile, jamais à l'un des deux
 * > cadres.
 *
 * ## Pourquoi une garde BORNÉE À LA LIGNE, et pas « aucun `mt-*` entre cadres »
 *
 * Dans le source, rien ne dit ce qu'est un « cadre de premier niveau » : une garde de fichier
 * démarrerait rouge sur les écrans d'erreur et les contenus internes, puis finirait annotée ou
 * en `skip` (le sort de l'ex-G5, 28-3.1). Le prédicat produit, « les écarts sont égaux », est
 * mesuré par l'E2E `e2e/mobile/rythme-vertical-fiches-mobile-4.spec.ts`. Cette garde-ci tient
 * le CONTRAT qui rend cette mesure possible, et elle démarre à zéro :
 *
 *  1. la liste des émetteurs de `data-pile-cadres` est NOMMÉE (égalité stricte) : une pile de
 *     plus ou de moins est une décision, pas un accident ;
 *  2. sur chaque ligne émettrice, `gap-espace-cadre` est présent et `space-y-` absent : l'écart
 *     vient du jeton, et une seule mécanique le porte.
 *
 * ⚠️ Le témoin en mémoire passe par LA MÊME fonction pure que le disque (patron de
 * `attente.28-1-6.test.ts`) : une garde qui ne sait pas rougir ne garde rien.
 */
import { describe, it, expect } from 'vitest'
import fs from 'node:fs'
import path from 'node:path'
import { stripComments } from '@/test/stripComments'

const SRC = path.join(process.cwd(), 'src')

/** Les sept piles de D3, par fichier. Égalité stricte : ajouter une pile, c'est ajouter ici. */
const EMETTEURS_ATTENDUS: Record<string, number> = {
  'app/territoire/[type]/[code]/TerritoirePageClient.tsx': 1,
  'components/ZoneDashboards.tsx': 2,
  'components/fiche-taxon/FicheShell.tsx': 1,
  'components/fiche-taxon/FicheEspeceExplorable.tsx': 1,
  'components/fiche-taxon/FicheTaxonSupraExplorable.tsx': 1,
  'components/fiche-taxon/FicheCrossFilterBindingBase.tsx': 1,
}

/** Forme PURE : les lignes émettrices d'un source, et leurs écarts au contrat. */
function lignesEmettrices(src: string): Array<{ ligne: number; ecarts: string[] }> {
  return stripComments(src)
    .split('\n')
    .map((texte, i) => ({ texte, ligne: i + 1 }))
    .filter(({ texte }) => /\bdata-pile-cadres\b/.test(texte))
    .map(({ texte, ligne }) => {
      const ecarts: string[] = []
      if (!/\bgap-espace-cadre\b/.test(texte)) ecarts.push('`gap-espace-cadre` absent de la ligne')
      if (/\bspace-y-/.test(texte)) ecarts.push('`space-y-*` présent sur la ligne')
      return { ligne, ecarts }
    })
}

function* fichiersTsx(dossier: string): Generator<string> {
  for (const e of fs.readdirSync(dossier, { withFileTypes: true })) {
    const p = path.join(dossier, e.name)
    if (e.isDirectory()) {
      if (e.name === '__tests__' || e.name === 'node_modules') continue
      yield* fichiersTsx(p)
    } else if (/\.tsx?$/.test(e.name) && !/\.test\.tsx?$/.test(e.name)) {
      yield p
    }
  }
}

describe('Piles de cadres : l’écart appartient au conteneur (mobile-4, D9)', () => {
  const trouves: Record<string, Array<{ ligne: number; ecarts: string[] }>> = {}
  for (const f of fichiersTsx(SRC)) {
    const lignes = lignesEmettrices(fs.readFileSync(f, 'utf8'))
    if (lignes.length > 0) trouves[path.relative(SRC, f)] = lignes
  }

  it('la liste des émetteurs de `data-pile-cadres` est exactement celle de D3', () => {
    const compte = Object.fromEntries(Object.entries(trouves).map(([f, l]) => [f, l.length]))
    expect(compte).toEqual(EMETTEURS_ATTENDUS)
  })

  it('chaque ligne émettrice porte `gap-espace-cadre` et aucun `space-y-`', () => {
    const fautes = Object.entries(trouves).flatMap(([f, lignes]) =>
      lignes.filter((l) => l.ecarts.length > 0).map((l) => `${f}:${l.ligne} → ${l.ecarts.join(', ')}`),
    )
    expect(fautes).toEqual([])
  })

  it('témoin : l’ancien motif rougit, le nouveau passe', () => {
    const ancien = '<div className="space-y-6" data-pile-cadres>'
    const neuf = '<div className="flex flex-col gap-espace-cadre" data-pile-cadres>'
    expect(lignesEmettrices(ancien)[0].ecarts).toEqual([
      '`gap-espace-cadre` absent de la ligne',
      '`space-y-*` présent sur la ligne',
    ])
    expect(lignesEmettrices(neuf)[0].ecarts).toEqual([])
    // Un attribut cité en commentaire n'est pas un émetteur.
    expect(lignesEmettrices('{/* data-pile-cadres */}')).toEqual([])
  })
})
