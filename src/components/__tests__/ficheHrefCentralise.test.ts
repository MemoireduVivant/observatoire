// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story `backlog-retour-fiche-monde-intrinseque` — AC7, garde STATIQUE.
 *
 * Story 10-6 (AC1/AC2) a créé `src/lib/ficheRoutes.ts` précisément pour que les URLs
 * de fiche cessent d'être concaténées au call-site. Le helper existe depuis, et des
 * composants ont continué de fabriquer leur href à la main — dont `FicheTaxonLink`,
 * le composant de lien de fiche CANONIQUE, celui-là même que le helper décrivait
 * comme son miroir.
 *
 * ⚠️ Ce n'est pas de la propreté. La duplication d'une construction d'URL est ce qui
 * a rendu possible la classe de fautes de cette story : chaque copie décide seule de
 * l'encodage du `?from=`, du slash, du `String(cdRef)` — et chaque copie oubliée est
 * un endroit où une future règle de route ne s'appliquera pas, sans une erreur.
 *
 * ⭐ Analyse de SOURCE et non de rendu : la promesse porte sur le dépôt (« il n'existe
 * pas d'autre fabricant d'URL de fiche »), pas sur la valeur rendue d'un composant.
 * Un test de rendu resterait vert sur une copie neuve qui produit la bonne valeur…
 * jusqu'au jour où la règle change à un seul endroit.
 */
import fs from 'node:fs'
import path from 'node:path'
import { describe, it, expect } from 'vitest'

const SRC = path.resolve(__dirname, '../..')

/**
 * Périmètre : `src/components/**` ET `src/app/**`. Les composants de route (`page.tsx`,
 * `*PageClient.tsx`) sont des composants comme les autres — et c'est là que se cachait
 * la moitié des copies, hors de portée d'une garde limitée à `src/components`.
 */
const RACINES = [path.join(SRC, 'components'), path.join(SRC, 'app')]

/** Tous les `.tsx`/`.ts` d'une arborescence, hors tests. */
function fichiers(dir: string): string[] {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const p = path.join(dir, e.name)
    if (e.isDirectory()) return e.name === '__tests__' ? [] : fichiers(p)
    return /\.tsx?$/.test(e.name) ? [p] : []
  })
}

const estCommentaire = (l: string) => /^\s*(\/?\*|\/\/|\{\/\*)/.test(l)

/**
 * Une fabrication d'URL de fiche « à la main » : un littéral qui OUVRE le chemin
 * `/espece/` ou `/taxon/` et l'interpole ou le concatène. Les mentions en commentaire
 * et les chaînes constantes (aucune interpolation) ne comptent pas.
 */
const CONCAT_A_LA_MAIN = /['"`]\/(espece|taxon)\/(\$\{|['"`]\s*\+)/

describe('AC7 — une seule fabrique d’URL de fiche dans `src/components` et `src/app`', () => {
  const sources = RACINES.flatMap(fichiers).map((p) => ({
    rel: path.relative(path.dirname(SRC), p),
    lignes: fs.readFileSync(p, 'utf8').split('\n'),
  }))

  it('la garde balaie bien les deux arborescences (auto-contrôle)', () => {
    expect(sources.length).toBeGreaterThan(100)
    expect(sources.some((s) => s.rel.endsWith('FicheTaxonLink.tsx'))).toBe(true)
    expect(sources.some((s) => s.rel.endsWith('sections/FilArianeTaxonomique.tsx'))).toBe(true)
    expect(sources.some((s) => s.rel.endsWith('especes/EspecesPageClient.tsx'))).toBe(true)
  })

  it('⭐ aucun composant ne concatène `/espece/…` ni `/taxon/…` à la main', () => {
    const coupables = sources.flatMap(({ rel, lignes }) =>
      lignes
        .map((l, i) => ({ l, n: i + 1 }))
        .filter(({ l }) => !estCommentaire(l) && CONCAT_A_LA_MAIN.test(l))
        .map(({ l, n }) => `${rel}:${n} → ${l.trim()}`),
    )
    // Message explicite : le correctif est `especeFicheHref` / `taxonFicheHref`
    // (`src/lib/ficheRoutes.ts`), jamais un assouplissement de cette garde.
    expect(coupables, `Utiliser les helpers de \`src/lib/ficheRoutes.ts\` :\n${coupables.join('\n')}`).toEqual([])
  })

  it('la détection n’est pas vacue (elle attraperait bien le motif interdit)', () => {
    expect(CONCAT_A_LA_MAIN.test('const href = `/espece/${String(cdRef)}`')).toBe(true)
    expect(CONCAT_A_LA_MAIN.test("const href = '/taxon/' + rang")).toBe(true)
    // …et laisse passer ce qui n'est pas une fabrication (chemin constant, commentaire).
    expect(CONCAT_A_LA_MAIN.test("router.push('/especes')")).toBe(false)
    expect(CONCAT_A_LA_MAIN.test(' * navigue vers `/espece/[cd_ref]`')).toBe(false)
  })
})
