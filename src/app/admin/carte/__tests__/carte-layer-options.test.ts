// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Verrou de DÉRIVE entre le registre noyau `LAYER_BLOCK_IDS` et la liste d'options de
 * l'écran `/admin/carte` (story `backlog-couches-composition-admin`, T7).
 *
 * ⚠️ **Le gardien principal est désormais le COMPILATEUR** (2ᵉ revue adverse). La liste
 * d'options est DÉRIVÉE du registre (`LAYER_BLOCK_IDS.map(...)`) et les textes vivent dans une
 * table `as const satisfies Record<LayerBlockId, …>` : un 6ᵉ bloc ajouté au registre et oublié
 * dans l'écran ne compile plus. Avant, les ids étaient recopiés à la main et la seule garde
 * était la regex de ce fichier — un verrou qui cassait sur du reformatage et qui aurait
 * redeviné vert si la liste avait été construite programmatiquement, c'est-à-dire exactement
 * dans le cas qu'on vient d'adopter.
 *
 * Ce qui reste à garder, et que le compilateur ne dit PAS : que l'écran continue de DÉRIVER du
 * registre au lieu de le recopier. C'est l'objet de ce fichier — la dérive de câblage, pas la
 * liste elle-même. Mode d'échec couvert : un intervenant réinstalle un tableau littéral « pour
 * la lisibilité », le `satisfies` part avec lui, et on retombe dans le silence d'origine (bloc
 * coché par le prefill, invisible dans l'écran, non débrayable, reposté à chaque
 * enregistrement — l'admin ne voit jamais l'option, le visiteur voit le bloc).
 *
 * ⚠️ Test par ANALYSE DU SOURCE, et non par montage de la page : `/admin/carte` tire
 * `maplibre-gl`, une douzaine de composants et un `useAbortableLoad` réseau. Ce n'est pas un
 * substitut aux tests de comportement de l'écran (`carte-panneau-couches.test.tsx`), c'est un
 * garde-fou de câblage.
 */
import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { LAYER_BLOCK_IDS } from '@/lib/layersConfig'

// Story backlog-admin-13c : l'écran vit dans `CartesPageClient.tsx`, `page.tsx` n'est plus que l'`AdminPage`.
const SOURCE = readFileSync(join(process.cwd(), 'src/app/admin/carte/CartesPageClient.tsx'), 'utf8')

describe('LAYER_BLOCK_OPTIONS — pas de dérive avec le registre noyau', () => {
  it('la table de textes est CONTRAINTE par le type du registre (`satisfies Record`)', () => {
    // C'est CETTE ligne qui transforme l'oubli d'un bloc en erreur de compilation. La perdre
    // rendrait une table partielle acceptable — et l'écran muet sur le bloc manquant.
    expect(SOURCE).toMatch(
      /as const satisfies Record<\s*LayerBlockId\s*,\s*\{\s*label:\s*string;\s*hint:\s*string\s*\}\s*>/,
    )
  })

  it('les options sont DÉRIVÉES du registre, jamais recopiées', () => {
    expect(SOURCE).toMatch(/LAYER_BLOCK_OPTIONS[\s\S]{0,160}LAYER_BLOCK_IDS\.map\(/)
  })

  it('la table de textes couvre EXACTEMENT le registre, dans le même ordre', () => {
    // Redondant avec le compilateur pour l'EXHAUSTIVITÉ, mais pas pour l'ORDRE (celui de cet
    // écran) ni pour un libellé vide : `satisfies Record<>` accepte `{ label: '', hint: '' }`.
    const bloc = SOURCE.split('const LAYER_BLOCK_TEXTS')[1]
    expect(bloc, 'LAYER_BLOCK_TEXTS a été renommé — mettre ce verrou à jour').toBeDefined()
    const corps = bloc.split('} as const')[0]
    const ids = [...corps.matchAll(/^ {2}([a-z0-9_]+):\s*\{/gm)].map((m) => m[1])
    expect(ids).toEqual([...LAYER_BLOCK_IDS])
    // Garde anti-tautologie : une regex qui ne matcherait plus rien rendrait l'égalité
    // ci-dessus verte le jour où le registre serait vidé, et muette le jour où il grossirait.
    expect(ids.length).toBeGreaterThan(0)
    expect(corps).not.toMatch(/label:\s*''/)
  })
})
