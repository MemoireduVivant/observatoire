// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story backlog-admin-21 (AC5) : une seule fonction de contraste. Les badges, l'aperçu et le
 * contrôle des statistiques non affichées (story 20) passent par le noyau (`mesurerLisibilite`,
 * `resolveThemeVars`), donc par `contrastRatio` (`src/utils/colors.ts`). Aucune autre
 * implémentation du ratio ni de la luminance sur la page Couleurs ni dans ses composants.
 *
 * Garde statique, commentaires retirés : une seconde formule, recopiée « pour aller plus vite »,
 * rendrait un verdict qui diverge du site sans qu'aucun test ne rougisse.
 */
import { describe, it, expect } from 'vitest'
import { readdirSync, readFileSync } from 'node:fs'
import { join, relative } from 'node:path'
import { stripComments } from '@/test/stripComments'

const RACINE = join(__dirname, '..', '..', '..', '..', '..')
const DOSSIER_PAGE = join(RACINE, 'src/app/admin/couleurs')

/** Les composants que la page rend et qui mesurent : badge et réglage du kit. */
const COMPOSANTS = ['src/components/admin/BadgeLisibilite.tsx', 'src/components/admin/kit/ReglageCouleur.tsx']

function sourcesPage(dir: string): string[] {
  const out: string[] = []
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    if (e.name === '__tests__') continue
    const p = join(dir, e.name)
    if (e.isDirectory()) out.push(...sourcesPage(p))
    else if (/\.tsx?$/.test(e.name)) out.push(p)
  }
  return out
}

const FICHIERS = [...sourcesPage(DOSSIER_PAGE), ...COMPOSANTS.map((f) => join(RACINE, f))]

/** Les traces d'une formule WCAG recopiée : coefficients, linéarisation, `+ 0.05`, nom de fonction. */
const MOTIFS: readonly [string, RegExp][] = [
  ['coefficients de luminance', /0?\.2126|0?\.7152|0?\.0722/],
  ['linéarisation sRGB', /12\.92|0?\.04045|0?\.03928|\b2\.4\b/],
  ['terme du ratio WCAG', /\+\s*0?\.05\b/],
  ['fonction de luminance ou de contraste définie ici', /(?:function|const|let)\s+\w*(?:[Ll]uminan|[Cc]ontrast)\w*/],
]

function traces(source: string): string[] {
  const code = stripComments(source)
  return MOTIFS.filter(([, re]) => re.test(code)).map(([nom]) => nom)
}

describe('Couleurs : une seule fonction de contraste (story 21, AC5)', () => {
  it('le parcours lit la page, ses fichiers et les deux composants qui mesurent', () => {
    const rel = FICHIERS.map((f) => relative(RACINE, f))
    expect(rel).toEqual(
      expect.arrayContaining([
        'src/app/admin/couleurs/CouleursPageClient.tsx',
        'src/app/admin/couleurs/ApercuCouleurs.tsx',
        // Story backlog-admin-29 : le réglage du texte sur l'accent mesure ses échantillons.
        'src/app/admin/couleurs/ReglageTexteSurAccent.tsx',
        ...COMPOSANTS,
      ]),
    )
  })

  it.each(FICHIERS.map((f) => [relative(RACINE, f), f]))('%s : aucune autre implémentation du ratio', (_rel, f) => {
    expect(traces(readFileSync(f, 'utf8'))).toEqual([])
  })

  it('les badges et le contrôle de la story 20 mesurent par `mesurerLisibilite` du noyau', () => {
    const importe = (f: string) =>
      /import\s*\{[^}]*\bmesurerLisibilite\b[^}]*\}\s*from\s*'@\/lib\/themeResolve'/.test(
        readFileSync(join(RACINE, f), 'utf8'),
      )
    expect(importe('src/components/admin/BadgeLisibilite.tsx')).toBe(true)
    expect(importe('src/app/admin/couleurs/CouleursPageClient.tsx')).toBe(true)
    expect(importe('src/app/admin/couleurs/ReglageTexteSurAccent.tsx')).toBe(true)
  })

  it('anti-tautologie : une formule recopiée est relevée, un commentaire qui la cite ne l’est pas', () => {
    const recopie = `
      const lum = (c: number) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4)
      function luminanceRelative(r: number, g: number, b: number) { return 0.2126 * r + 0.7152 * g + 0.0722 * b }
      const ratio = (a: number, b: number) => (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05)
    `
    expect(traces(recopie)).toEqual([
      'coefficients de luminance',
      'linéarisation sRGB',
      'terme du ratio WCAG',
      'fonction de luminance ou de contraste définie ici',
    ])
    expect(traces('// (L1 + 0.05) / (L2 + 0.05), coefficients 0.2126 0.7152 0.0722\nconst x = 1')).toEqual([])
  })
})
