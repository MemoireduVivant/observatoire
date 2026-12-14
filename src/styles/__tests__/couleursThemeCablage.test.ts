// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Garde du câblage des couleurs d'interface (lot des stories backlog-admin-20, 18, 19).
 *
 * Créée par la story 18 avec sa règle « roue de chargement » ; la story 19 y ajoute la sienne
 * (cliquet `border-amber-200`, valve `theme-color-exempt:`), la story 34 celle du texte secondaire
 * (cliquet `text-gray-400`).
 *
 * ⚠️ **Pourquoi c'est muet.** Une roue recopiée à la main en `border-amber-600` s'affiche, tourne,
 * et ne fait rougir aucun test : elle ignore seulement la « Couleur de chargement » que
 * l'administrateur a réglée, sur cet écran-là. De même, un champ neuf recopié avec le contour doré
 * d'hier s'affiche bien, et ignore la « Bordure des champs » réglée (story 19). Une phrase d'aide
 * neuve écrite en `text-gray-400` ignore le « Texte secondaire » réglé (story 34).
 */
import { describe, it, expect } from 'vitest'
import { readFileSync, readdirSync } from 'node:fs'
import { join, relative } from 'node:path'

const RACINE = join(__dirname, '..', '..', '..')
const SRC = join(RACINE, 'src')

/** Les fichiers de `src/` aux extensions données, hors tests. */
function fichiers(dossier: string, extensions: readonly string[]): string[] {
  return readdirSync(dossier, { withFileTypes: true }).flatMap((e) => {
    const chemin = join(dossier, e.name)
    if (e.isDirectory()) return e.name === '__tests__' ? [] : fichiers(chemin, extensions)
    return extensions.some((x) => e.name.endsWith(x)) && !e.name.includes('.test.') ? [chemin] : []
  })
}

/** Les `.tsx` de `src/`, hors tests. */
const fichiersTsx = (dossier: string) => fichiers(dossier, ['.tsx'])

/** Une bordure ambrée ou orangée en dur, y compris par côté (`border-b-amber-600`) ou en hex arbitraire. */
const BORDURE_CHAUDE = /\bborder-(?:[btlrxy]-)?(?:amber|orange)-|\bborder-(?:[btlrxy]-)?\[#/

/** Une roue ambrée codée en dur : `animate-spin` et une bordure chaude sur la même ligne ou les deux suivantes (`className` coupé). */
function roues(contenu: string): number[] {
  const lignes = contenu.split('\n')
  return lignes.flatMap((ligne, i) => {
    const fenetre = [lignes[i - 2], lignes[i - 1], ligne, lignes[i + 1], lignes[i + 2]]
    const aSpin = ligne.includes('animate-spin')
    return aSpin && fenetre.some((l) => l !== undefined && BORDURE_CHAUDE.test(l)) ? [i + 1] : []
  })
}

describe('Roues de chargement : toutes par `<Spinner>` (story 18, AC7)', () => {
  const fichiers = fichiersTsx(SRC)

  it('anti-vide : la garde parcourt les composants de `src/`', () => {
    expect(fichiers.length).toBeGreaterThan(100)
    expect(fichiers.some((f) => f.endsWith(join('ui', 'Spinner.tsx')))).toBe(true)
  })

  it('aucune roue `animate-spin` n’est associée à une bordure ambrée ou orangée en dur', () => {
    const fautives = fichiers.flatMap((f) =>
      roues(readFileSync(f, 'utf8')).map((n) => `${relative(RACINE, f)}:${n}`),
    )
    expect(
      fautives,
      `Roue de chargement ambrée codée en dur, utiliser \`<Spinner>\` (src/components/ui/Spinner.tsx) :\n  ${fautives.join('\n  ')}`,
    ).toEqual([])
  })

  it('anti-tautologie : la règle mord sur la roue d’avant la story, pas sur les roues blanches', () => {
    expect(roues('<div className="animate-spin rounded-full h-8 w-8 border-b-2 border-amber-600" />')).toEqual([1])
    expect(roues('x\n  <div className="border-amber-600 animate-spin" />')).toEqual([2])
    // Formes par côté, hex arbitraire et `className` coupé sur plusieurs lignes.
    expect(roues('<div className="animate-spin border-b-amber-600" />')).toEqual([1])
    expect(roues('<div className="animate-spin border-t-orange-500" />')).toEqual([1])
    expect(roues('<div className="animate-spin border-[#d97706]" />')).toEqual([1])
    expect(roues('<div\n  className={`animate-spin\n    border-amber-600`}\n/>')).toEqual([2])
    // Hors périmètre (story 18) : roues blanches et icônes `Loader2` en `currentColor`.
    expect(roues('<div className="animate-spin rounded-full h-6 w-6 border-2 border-white border-t-transparent" />')).toEqual([])
    expect(roues('<Loader2 className="w-4 h-4 animate-spin" />')).toEqual([])
    // Un ambre sans roue n'est pas l'affaire de cette règle (audit hors série).
    expect(roues('<p className="text-amber-600 border-amber-300">')).toEqual([])
  })
})

// ─── Bordure des champs (story backlog-admin-19) ─────────────────────────────

/**
 * Plafond du cliquet (AC6) : les quatre encadrés d'avertissement exemptés (Q19-1, tranchée
 * le 2026-10-02). **Ne peut que baisser** : une ligne migrée vers `border-field-border`
 * fait baisser le compte, ramener le plafond au compte.
 */
const PLAFOND_AMBRE_200 = 4

/** La valve : un motif est obligatoire après les deux-points. */
const VALVE = /theme-color-exempt:\s*(\S.*)?$/

interface LigneAmbre200 {
  ligne: number
  /** Le motif de la valve, `null` sans valve, `''` pour une valve vide. */
  motif: string | null
}

/** Les lignes qui écrivent `border-amber-200`, avec la valve portée sur la même ligne ou celle du dessus. */
function lignesAmbre200(contenu: string): LigneAmbre200[] {
  const lignes = contenu.split('\n')
  return lignes.flatMap((ligne, i) => {
    if (!ligne.includes('border-amber-200')) return []
    const valve = [ligne, lignes[i - 1] ?? ''].map((l) => VALVE.exec(l.replace(/\s*(\*\/\s*\}?|-->)\s*$/, ''))).find(Boolean)
    return [{ ligne: i + 1, motif: valve ? (valve[1] ?? '').trim() : null }]
  })
}

describe('Bordure des champs : `border-field-border`, cliquet sur `border-amber-200` (story 19, AC6)', () => {
  const sources = fichiers(SRC, ['.ts', '.tsx', '.css'])
  const relevees = sources.flatMap((f) =>
    lignesAmbre200(readFileSync(f, 'utf8')).map((l) => ({ ...l, ou: `${relative(RACINE, f)}:${l.ligne}` })),
  )

  it('anti-vide : la garde lit aussi les `.ts` et les `.css` de `src/`', () => {
    expect(sources.some((f) => f.endsWith(join('styles', 'globals.css')))).toBe(true)
    expect(sources.some((f) => f.endsWith(join('lib', 'themeResolve.ts')))).toBe(true)
  })

  it(`au plus ${PLAFOND_AMBRE_200} lignes \`border-amber-200\` (les encadrés d’avertissement exemptés)`, () => {
    expect(
      relevees.length,
      `Contour doré codé en dur, utiliser \`border-field-border\` en gardant l’alpha (\`/50\`…) :\n  ${relevees.map((r) => r.ou).join('\n  ')}`,
    ).toBeLessThanOrEqual(PLAFOND_AMBRE_200)
  })

  it('le plafond est le compte : une ligne migrée le fait baisser (cliquet)', () => {
    expect(relevees.length, 'ramener PLAFOND_AMBRE_200 au compte actuel').toBe(PLAFOND_AMBRE_200)
  })

  it('chaque ligne restante porte la valve `theme-color-exempt:` avec un motif', () => {
    const sansValve = relevees.filter((r) => !r.motif).map((r) => `${r.ou} (${r.motif === null ? 'sans valve' : 'valve sans motif'})`)
    expect(sansValve, `Ligne \`border-amber-200\` sans valve motivée :\n  ${sansValve.join('\n  ')}`).toEqual([])
  })

  it('anti-tautologie : valve sur la ligne ou celle du dessus, motif obligatoire', () => {
    expect(lignesAmbre200('<div className="border border-amber-200/50" />')).toEqual([{ ligne: 1, motif: null }])
    expect(lignesAmbre200('{/* theme-color-exempt: encadré */}\n<div className="border-amber-200" />')).toEqual([
      { ligne: 2, motif: 'encadré' },
    ])
    expect(lignesAmbre200('// theme-color-exempt: encadré\n<div className="border-amber-200" />')).toEqual([
      { ligne: 2, motif: 'encadré' },
    ])
    expect(lignesAmbre200('<div className="border-amber-200" /> // theme-color-exempt: encadré')).toEqual([
      { ligne: 1, motif: 'encadré' },
    ])
    expect(lignesAmbre200('{/* theme-color-exempt: */}\n<div className="border-amber-200" />')).toEqual([
      { ligne: 2, motif: '' },
    ])
    // Deux lignes plus haut : la valve ne couvre plus.
    expect(lignesAmbre200('// theme-color-exempt: encadré\n\n<div className="border-amber-200" />')).toEqual([
      { ligne: 3, motif: null },
    ])
    // Le jeton et les autres ambres ne sont pas l'affaire de cette règle.
    expect(lignesAmbre200('<div className="border-field-border/50 border-amber-300 text-amber-200" />')).toEqual([])
  })
})

// ─── Texte secondaire (story backlog-admin-34) ───────────────────────────────

/**
 * Plafond du cliquet (AC9) : les lignes `text-gray-400` des `.tsx` de `src/` hors admin et hors
 * tests, après la migration des lots 1 et 2 (93 relevées le 2026-10-12, 12 migrées). Elles mêlent
 * icônes, états désactivés, attentes et textes d'appoint pas encore migrés (item
 * `TEXTE-SECONDAIRE-RESTE` de `deferred-work.md`). **Ne peut que baisser** : une ligne migrée vers
 * `text-muted-text` fait baisser le compte, ramener le plafond au compte.
 */
const PLAFOND_GRIS_400 = 78

/** Les fichiers migrés par les lots 1 et 2 (AC3, AC4) : plus aucun texte en `text-gray-400`. */
const FICHIERS_TEXTE_SECONDAIRE = [
  'src/components/especes/PanneauDescription.tsx',
  'src/components/especes/CadreTaxonInline.tsx',
  'src/components/especes/PhotoCarousel.tsx',
  'src/components/especes/EnfantsPhotoCarousel.tsx',
  'src/components/especes/BreadcrumbTaxonomique.tsx',
  'src/components/fiche-taxon/sections/TaxonAPropos.tsx',
  'src/components/fiche-taxon/CapsuleSavoir.tsx',
  'src/components/fiche-taxon/sections/FicheAffinerSousTaxon.tsx',
  'src/components/fiche-taxon/sections/FicheAxesVolumineuxNotice.tsx',
  'src/components/TerritoireVolumineuxNotice.tsx',
] as const

/** Les lignes qui écrivent `text-gray-400` (variantes `disabled:`, `hover:` comprises), avec la valve de la ligne ou du dessus. */
function lignesGris400(contenu: string): LigneAmbre200[] {
  const lignes = contenu.split('\n')
  return lignes.flatMap((ligne, i) => {
    if (!/(?<![\w-])text-gray-400(?![\w-])/.test(ligne)) return []
    const valve = [ligne, lignes[i - 1] ?? ''].map((l) => VALVE.exec(l.replace(/\s*(\*\/\s*\}?|-->)\s*$/, ''))).find(Boolean)
    return [{ ligne: i + 1, motif: valve ? (valve[1] ?? '').trim() : null }]
  })
}

/** Hors admin (son échelle de gris est remappée par `globals.css`) et hors tests. */
const horsAdmin = (f: string) => !/[\\/](?:app|components)[\\/]admin[\\/]/.test(relative(RACINE, f))

describe('Texte secondaire : `text-muted-text`, cliquet sur `text-gray-400` (story 34, AC9)', () => {
  const sources = fichiersTsx(SRC).filter(horsAdmin)
  const relevees = sources.flatMap((f) =>
    lignesGris400(readFileSync(f, 'utf8')).map((l) => ({ ...l, fichier: relative(RACINE, f), ou: `${relative(RACINE, f)}:${l.ligne}` })),
  )

  it('anti-vide : la garde lit les composants des fiches et écarte ceux de l’admin', () => {
    expect(sources.some((f) => f.endsWith(join('especes', 'PanneauDescription.tsx')))).toBe(true)
    expect(sources.some((f) => relative(RACINE, f).startsWith(join('src', 'components', 'admin')))).toBe(false)
    expect(sources.some((f) => relative(RACINE, f).startsWith(join('src', 'app', 'admin')))).toBe(false)
  })

  it('les fichiers des lots 1 et 2 lisent le jeton', () => {
    for (const f of FICHIERS_TEXTE_SECONDAIRE) {
      expect(readFileSync(join(RACINE, f), 'utf8'), f).toMatch(/(?<![\w-])text-muted-text(?![\w-])/)
    }
  })

  it('dans les fichiers des lots 1 et 2, chaque `text-gray-400` restant est une icône ou un titre, valve motivée', () => {
    const lot = new Set<string>(FICHIERS_TEXTE_SECONDAIRE.map((f) => join(...f.split('/'))))
    const sansValve = relevees.filter((r) => lot.has(r.fichier) && !r.motif).map((r) => r.ou)
    expect(sansValve, `Texte d’appoint en \`text-gray-400\`, utiliser \`text-muted-text\` :\n  ${sansValve.join('\n  ')}`).toEqual([])
  })

  it(`au plus ${PLAFOND_GRIS_400} lignes \`text-gray-400\` hors admin`, () => {
    expect(
      relevees.length,
      `Texte d’appoint neuf en \`text-gray-400\` : utiliser \`text-muted-text\` (réglage « Texte secondaire »).`,
    ).toBeLessThanOrEqual(PLAFOND_GRIS_400)
  })

  it('le plafond est le compte : une ligne migrée le fait baisser (cliquet)', () => {
    expect(relevees.length, 'ramener PLAFOND_GRIS_400 au compte actuel').toBe(PLAFOND_GRIS_400)
  })

  it('anti-tautologie : variantes comptées, jeton et gris voisins ignorés, valve lue', () => {
    expect(lignesGris400('<p className="text-xs text-gray-400">')).toEqual([{ ligne: 1, motif: null }])
    expect(lignesGris400('<button className="disabled:text-gray-400">')).toEqual([{ ligne: 1, motif: null }])
    expect(lignesGris400('<p className="text-muted-text text-gray-500 text-gray-4000 bg-gray-400">')).toEqual([])
    expect(lignesGris400('{/* theme-color-exempt: icône */}\n<Chevron className="text-gray-400" />')).toEqual([
      { ligne: 2, motif: 'icône' },
    ])
    expect(horsAdmin(join(SRC, 'components', 'admin', 'X.tsx'))).toBe(false)
    expect(horsAdmin(join(SRC, 'app', 'admin', 'couleurs', 'X.tsx'))).toBe(false)
    expect(horsAdmin(join(SRC, 'components', 'especes', 'X.tsx'))).toBe(true)
  })
})

// ─── Orbes de chargement (story backlog-chargement-orbes, AC10) ──────────────

/**
 * Deux contournements muets de la façade `<Spinner>` :
 *   · un `import` de `thinking-orbs` ailleurs que dans `src/components/ui/` dessine une orbe qui
 *     ignore le réglage de l'admin (forme, animation, couleur) et alourdit chaque page qui l'importe ;
 *   · un `<Spinner>` sans `surface` (passé par un `as any`) prend une couleur de rampe indéfinie.
 */
const IMPORT_ORBE = /from\s+['"]thinking-orbs(?:\/[^'"]*)?['"]|import\(\s*['"]thinking-orbs/

/** Les `<Spinner …>` sans `surface=` : la balise est lue jusqu'à son `>` fermant, sur plusieurs lignes. */
function spinnersSansSurface(contenu: string): number[] {
  const sansCommentaires = contenu.replace(/\/\*[\s\S]*?\*\//g, (m) => m.replace(/[^\n]/g, ' ')).replace(/\/\/.*$/gm, '')
  const fautifs: number[] = []
  for (const m of sansCommentaires.matchAll(/<Spinner\b([^>]*)>/g)) {
    if (!/\bsurface=/.test(m[1])) fautifs.push(sansCommentaires.slice(0, m.index).split('\n').length)
  }
  return fautifs
}

describe('Orbes de chargement : tout passe par `<Spinner>` (story backlog-chargement-orbes, AC10)', () => {
  const sources = fichiers(SRC, ['.ts', '.tsx'])
  const DOSSIER_UI = join(SRC, 'components', 'ui') + '/'

  it('anti-vide : le module de l’orbe importe bien la librairie', () => {
    const orbe = join(DOSSIER_UI, 'OrbeChargement.tsx')
    expect(IMPORT_ORBE.test(readFileSync(orbe, 'utf8'))).toBe(true)
  })

  it('aucun import de `thinking-orbs` hors de `src/components/ui/`', () => {
    const fautifs = sources
      .filter((f) => !f.startsWith(DOSSIER_UI) && IMPORT_ORBE.test(readFileSync(f, 'utf8')))
      .map((f) => relative(RACINE, f))
    expect(fautifs, `Orbe importée hors de la façade, utiliser \`<Spinner>\` :\n  ${fautifs.join('\n  ')}`).toEqual([])
  })

  it('chaque `<Spinner>` déclare sa surface', () => {
    const fautifs = sources.flatMap((f) => spinnersSansSurface(readFileSync(f, 'utf8')).map((n) => `${relative(RACINE, f)}:${n}`))
    expect(fautifs, `\`<Spinner>\` sans \`surface\` :\n  ${fautifs.join('\n  ')}`).toEqual([])
  })

  it('anti-tautologie : les deux règles mordent', () => {
    expect(IMPORT_ORBE.test("import { ThinkingOrb } from 'thinking-orbs'")).toBe(true)
    expect(IMPORT_ORBE.test("import type { OrbState } from \"thinking-orbs\"")).toBe(true)
    expect(IMPORT_ORBE.test("const m = await import('thinking-orbs')")).toBe(true)
    expect(IMPORT_ORBE.test("import { x } from 'thinking-orbs-bis'")).toBe(false)
    expect(spinnersSansSurface('<Spinner taille={32} />')).toEqual([1])
    expect(spinnersSansSurface('<Spinner\n  taille={32}\n  {...(p as any)}\n/>')).toEqual([1])
    expect(spinnersSansSurface('<Spinner taille={32} surface="fiche" />')).toEqual([])
    expect(spinnersSansSurface('<Spinner\n  taille={32}\n  surface="carte-accueil"\n/>')).toEqual([])
    // Un commentaire qui nomme la façade n'est pas un appel.
    expect(spinnersSansSurface('// la roue est un vrai `<Spinner>`\n/* `<Spinner>` */')).toEqual([])
  })
})
