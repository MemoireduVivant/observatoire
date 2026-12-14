// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story `backlog-statuts-s6` (T5) — **garde statique de câblage** de la composition de la
 * pastille jusqu'aux DEUX points de montage de `Zone5Especes`.
 *
 * ⚠️ **Pourquoi statique, et pourquoi pas un test de rendu.** `Zone5Especes` est monté deux
 * fois par `EspecesPageClient` : colonne de droite (desktop) et drawer (mobile). Un test de
 * rendu s'exécute sur UN viewport — il est structurellement aveugle à la perte du câblage de
 * l'autre. Et la perte est muette : la zone non câblée retombe sur son défaut (`pilule: true`,
 * aucune préférence), c'est-à-dire sur un écran parfaitement normal, qui ignore simplement le
 * réglage du tenant. Exactement le précédent des deux `ZoomBoundsProvider` de 26-15.
 *
 * ⚠️ La chaîne complète est vérifiée maillon par maillon — `page.tsx` (résolution SSR) →
 * `EspecesPageClientLoader` (forward) → `EspecesPageClient` (prop) → **les deux**
 * `Zone5Especes`. Couper n'importe lequel laisse la page normale et le réglage inerte.
 */
import { describe, it, expect } from 'vitest'
import fs from 'node:fs'
import path from 'node:path'
import { stripComments } from '@/test/stripComments'

const REPO_ROOT = path.resolve(__dirname, '../../..')
const lire = (rel: string): string =>
  stripComments(fs.readFileSync(path.join(REPO_ROOT, rel), 'utf8'))

describe('T5 — la composition de la pastille atteint les DEUX Zone5Especes', () => {
  const page = lire('src/app/especes/page.tsx')
  const client = lire('src/app/especes/EspecesPageClient.tsx')

  it('la page résout la composition SERVEUR et la passe au loader', () => {
    expect(page).toContain('resolveStatutsConfig')
    expect(page).toContain('statutsCarte={statutsCarte}')
  })

  it('⚠️ la portée annoncée passe par `gateListePreferee`, jamais par la valeur brute', () => {
    // Sinon la ligne d'en-tête annoncerait une Liste rouge que l'admin a masquée sur la
    // fiche — le seul endroit où le masque touche la préférence (AC8/D4).
    expect(page).toContain('gateListePreferee')
    expect(page).not.toMatch(/porteeDeCleListeLr\(\s*statutsResolus\.carte\.listePreferee/)
  })

  it('les DEUX montages de `Zone5Especes` reçoivent la composition', () => {
    const montages = client.match(/<Zone5Especes\b[^/]*\/>/g) ?? []
    expect(montages.length, 'EspecesPageClient doit monter Zone5Especes deux fois (desktop + mobile)').toBe(2)
    for (const m of montages) {
      expect(m, `ce montage de Zone5Especes ne reçoit pas \`statutsCarte\` : il servira le statu quo, en silence`).toContain('statutsCarte=')
    }
  })

  it('le loader forwarde toutes ses props (aucun maillon ne filtre)', () => {
    const loader = lire('src/app/especes/EspecesPageClientLoader.tsx')
    expect(loader).toContain('{...props}')
  })

  it('le scan MORD réellement (contrôle anti-tautologie)', () => {
    const faute = '<Zone5Especes />\n<Zone5Especes statutsCarte={x} />'
    const montages = faute.match(/<Zone5Especes\b[^/]*\/>/g) ?? []
    expect(montages).toHaveLength(2)
    expect(montages.filter((m) => m.includes('statutsCarte='))).toHaveLength(1)
  })
})

/**
 * ⚠️ **La ligne d'en-tête « Liste rouge : nationale, puis régionale… » a été RETIRÉE**
 * (décision PO du 2026-08-06 : elle mangeait trop de hauteur en tête de la colonne
 * `/especes`, au-dessus du champ de recherche). Ce qu'AC5 de S5 puis AC9 de S6
 * verrouillaient — « un seul prédicat pour la pastille ET la phrase » — devient sans objet :
 * il ne reste qu'un seul consommateur de `statutsCarte.pilule`, la pastille elle-même.
 *
 * La garde s'INVERSE plutôt que de disparaître : c'est le retrait qu'il faut tenir. Sans elle,
 * `libellePorteeServie` — encore exportée et testée par `piluleStatutCarte.s5.test.ts` — serait
 * re-câblée au premier copier-coller depuis l'historique, et la ligne réapparaîtrait sans
 * qu'aucun test ne bronche (elle était rendue inconditionnellement, donc invisible aux tests
 * de la pastille).
 */
describe('T5/AC9 (retiré) — la pastille reste gatée, la phrase n’est plus rendue', () => {
  const zone5 = lire('src/components/especes/Zone5Especes.tsx')

  it('la pastille reste gatée par `statutsCarte.pilule`', () => {
    expect(zone5).toContain('pilule={statutsCarte.pilule}')
  })

  it('⛔ aucune ligne d’en-tête de portée n’est rendue', () => {
    expect(zone5).not.toContain('libellePorteeServie')
    expect(zone5).not.toContain('statutsCarte.porteePreferee')
  })
})
