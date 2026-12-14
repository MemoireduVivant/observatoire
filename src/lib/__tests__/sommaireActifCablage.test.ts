// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story `backlog-sommaire-11a` (AC2, AC9) : les gardes statiques du dispositif de sections. Elles
 * reprennent, sur `sommaireActif`, les propriétés que `sectionsConfigCablage.test.ts` gardait sur
 * `groupementActif` (AC14 et AC15 de `backlog-groupement-sections-par-gabarit`), supprimé avec la clé.
 *
 * ⚠️ **Quatre modes d'échec, tous MUETS, aucun visible d'un test de rendu.**
 *
 * 1. **Le prédicat réinliné.** Un quatrième site qui testerait `blocs.some(b => b.type === 'section')`
 *    à la main ferait diverger le jour où le prédicat change (un type de bloc de plus, une section
 *    vide écartée) : un sommaire sur une page, aucun sur la suivante.
 * 2. **Un seul des deux chipsets câblé**, ou les deux désarmés par un littéral
 *    (`groupementAutorise={true}`) : une rangée plate sur une page, des titres sur la suivante.
 * 3. **Le transport coupé** : un hôte qui ne dérive plus son dispositif du monde stabilisé, ou qui le
 *    recompose en route, rend le dispositif d'un autre monde, ou en refait la référence.
 * 4. **Un hook avant le retour anticipé de `SectionTOC`** : sans section, il monterait un
 *    observateur ou un portail pour rien (AC3), et rien ne se verrait.
 *
 * ⛔ Les commentaires sont DÉCOUPÉS avant lecture (`@/test/stripComments`) : les fichiers scannés
 * nomment les motifs interdits pour expliquer pourquoi ils le sont.
 *
 * Valve : `sommaire-actif-exempt: <raison>` **sur la ligne**. Elle exempte UNE ligne, jamais un
 * fichier.
 */
import { describe, it, expect } from 'vitest'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { stripComments } from '@/test/stripComments'

const RACINE = path.join(__dirname, '..', '..')
const VALVE = /sommaire-actif-exempt:/

const lire = (rel: string) => fs.readFileSync(path.join(process.cwd(), rel), 'utf8')
const lireCode = (rel: string) => stripComments(lire(rel))

function fichiersTs(dir: string, acc: string[] = []): string[] {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name)
    if (e.isDirectory()) {
      if (e.name === '__tests__' || e.name === 'node_modules') continue
      fichiersTs(p, acc)
    } else if (/\.tsx?$/.test(e.name)) acc.push(p)
  }
  return acc
}

const relatif = (racine: string, f: string) => 'src/' + path.relative(racine, f).split(path.sep).join('/')

// ─── Le prédicat est NOMMÉ UNE FOIS ───────────────────────────────────────────

/**
 * Les sites qui DÉCIDENT du dispositif. Égalité stricte : y ajouter une entrée est une décision.
 * ⚠️ Le gate du sommaire vit DANS `SectionTOC` (et non à ses trois points de montage) : c'est ce qui
 * garde la conjonction `masquePresentation || !sommaireActif(…)` écrite une seule fois.
 */
const DECIDEURS = [
  'src/components/navigation/SectionTOC.tsx',
  'src/components/StatsToggle.tsx',
  'src/components/fiche-taxon/FicheStatsToggle.tsx',
  // Story `backlog-sommaire-13a` (AC1) : `modePageDe`, LE booléen du mode page (titres dans la page
  // ET au moins une section), lu par les hooks, jamais recalculé par un composant.
  'src/lib/charts/composerAffichage.ts',
  // Story `backlog-bandeau-5` (D5-6) : `sommaireRendu`, le prédicat des contenants de la liste (le
  // menu de la page, qui décidait lui-même depuis `backlog-bandeau-3`, et le bandeau latéral), écrit
  // une fois ; il appelle le même `sommaireActif`, sans gabarit.
  'src/components/navigation/sommaireBranche.ts',
]

/** Le module feuille qui DÉFINIT le prédicat. */
const NOYAU = 'src/lib/layoutMonde.ts'

const APPEL_PREDICAT = /\bsommaireActif\s*\(/

function appelants(): string[] {
  return fichiersTs(RACINE)
    .filter((f) => APPEL_PREDICAT.test(stripComments(fs.readFileSync(f, 'utf8'))))
    .map((f) => relatif(RACINE, f))
    .filter((f) => f !== NOYAU)
    .sort()
}

/** La réécriture naturelle du prédicat : `xs.some((b) => b.type === 'section')`, quel que soit le nom. */
const MOTIF_REINLINE = /\.some\(\s*\(?\s*(\w+)\s*(?::\s*[\w.<>[\]]+\s*)?\)?\s*=>\s*\1\.type\s*===\s*['"]section['"]\s*\)/

/** La valve se lit sur la ligne BRUTE, le motif sur la ligne découpée (même alignement ligne à ligne). */
function coupablesDuReinline(racine: string = RACINE): string[] {
  const coupables: string[] = []
  for (const f of fichiersTs(racine)) {
    const rel = relatif(racine, f)
    if (rel === NOYAU) continue
    const brut = fs.readFileSync(f, 'utf8')
    const brutes = brut.split('\n')
    stripComments(brut)
      .split('\n')
      .forEach((code, i) => {
        if (!MOTIF_REINLINE.test(code) || VALVE.test(brutes[i] ?? '')) return
        coupables.push(`${rel}:${i + 1} → ${code.trim().slice(0, 100)}`)
      })
  }
  return coupables
}

describe('AC2 : `sommaireActif` est le prédicat UNIQUE', () => {
  it('exactement les décideurs nommés, ni un de plus, ni un de moins', () => {
    expect(appelants(), 'y ajouter un fichier oblige à se demander s’il décide vraiment du dispositif').toEqual(
      [...DECIDEURS].sort(),
    )
  })

  it('aucun fichier ne réinline le test « le monde a-t-il une section ? »', () => {
    const coupables = coupablesDuReinline()
    expect(
      coupables,
      `le prédicat est \`sommaireActif(dispositif)\`. Ou poser \`sommaire-actif-exempt: <raison>\` sur la ligne :\n  ${coupables.join('\n  ')}`,
    ).toEqual([])
  })

  it('aucun décideur ne lit encore un gabarit pour décider du dispositif (D-S8)', () => {
    for (const f of DECIDEURS) {
      expect(lireCode(f), f).not.toMatch(/\bgroupementActif\b|\buseSectionsConfig\b/)
    }
    // Story `backlog-bandeau-4` (D4-15) : `SectionTOC` relit le gabarit pour FERMER son panneau sous
    // 1024 px, et seulement pour cela. Retirées la lecture et la fermeture, plus aucune trace du
    // gabarit : il ne décide toujours ni de l'existence du sommaire ni de sa forme.
    const sansFermeture = lireCode(DECIDEURS[0])
      .replace(/const gabarit = useGabarit\(\)/, '')
      .replace(/if \(!\(gabarit === 'petit' \|\| gabarit === 'moyen'\) \|\| !ouvertRef\.current\) return/, '')
      .replace(/\}, \[gabarit\]\)/, '})')
      .replace(/import \{ useGabarit \} from '@\/hooks\/useGabarit'/, '')
    expect(sansFermeture, 'SectionTOC ne lit le gabarit que pour fermer son panneau').not.toMatch(/\buseGabarit\b|\bgabarit\b/)
  })

  it('anti-tautologie : les motifs mordent, et épargnent l’innocent', () => {
    expect(MOTIF_REINLINE.test("monde.blocs.some((b) => b.type === 'section')")).toBe(true)
    expect(MOTIF_REINLINE.test('blocs.some(x => x.type === "section")')).toBe(true)
    expect(MOTIF_REINLINE.test("blocs.some((b: Bloc) => b.type === 'section')")).toBe(true)
    expect(MOTIF_REINLINE.test("blocs.some((b) => b.type === 'stat')")).toBe(false)
    expect(MOTIF_REINLINE.test("if (bloc.type === 'section') aUneSection = true")).toBe(false)
    expect(APPEL_PREDICAT.test('const a = sommaireActif(dispositif)')).toBe(true)
    expect(APPEL_PREDICAT.test("import { sommaireActif } from '@/lib/layoutMonde'")).toBe(false)
  })

  it('anti-tautologie : la valve passe par le scanner réel, dans un dossier temporaire', () => {
    const bac = fs.mkdtempSync(path.join(os.tmpdir(), 'valve-sommaire-'))
    try {
      fs.writeFileSync(path.join(bac, 'nu.ts'), "export const a = (m: any) => m.blocs.some((b: any) => b.type === 'section')\n")
      fs.writeFileSync(
        path.join(bac, 'exempte.ts'),
        "export const b = (m: any) =>\n  m.blocs.some((b) => b.type === 'section') /* sommaire-actif-exempt: cas de garde */\n",
      )
      const vus = coupablesDuReinline(bac)
      expect(vus.some((c) => c.includes('nu.ts'))).toBe(true)
      expect(vus.some((c) => c.includes('exempte.ts'))).toBe(false)
    } finally {
      fs.rmSync(bac, { recursive: true, force: true })
    }
  })

  it('la garde voit bien des fichiers', () => {
    expect(fichiersTs(RACINE).length).toBeGreaterThan(200)
  })
})

// ─── Les DEUX chipsets, liés au prédicat, à leurs deux montages ──────────────

const CHIPSETS = ['src/components/StatsToggle.tsx', 'src/components/fiche-taxon/FicheStatsToggle.tsx']
const PRIMITIVE = 'src/components/filters/ChipsetSections.tsx'

/** La LIAISON, jamais la seule présence de la prop : un littéral `{true}` désarme le layout du tenant. */
const PROP_LIEE = /groupementAutorise=\{\s*groupementAutorise\s*\}/
const CALCUL_LIE = /const\s+groupementAutorise\s*=\s*sommaireActif\(\s*dispositif\s*\)/

describe('AC9 (ex-AC15) : les deux chipsets sont câblés, carte ET feuille', () => {
  it.each(CHIPSETS)('%s calcule `groupementAutorise` par le prédicat et le passe à ses deux montages', (f) => {
    const src = lireCode(f)
    expect(src).toMatch(CALCUL_LIE)
    const montages = src.match(/<ChipsetSections\b/g) ?? []
    const liees = src.match(new RegExp(PROP_LIEE.source, 'g')) ?? []
    expect(montages.length, `${f} : nombre de montages`).toBe(2)
    expect(liees.length, `${f} : la prop liée manque à un montage`).toBe(montages.length)
  })

  it('aucun montage de `<ChipsetSections>` dans `src/**` ne passe autre chose que la valeur liée', () => {
    const orphelins: string[] = []
    for (const f of fichiersTs(RACINE)) {
      const rel = relatif(RACINE, f)
      if (rel === PRIMITIVE) continue
      const code = stripComments(fs.readFileSync(f, 'utf8'))
      const montages = (code.match(/<ChipsetSections\b/g) ?? []).length
      if (montages === 0) continue
      const liees = (code.match(new RegExp(PROP_LIEE.source, 'g')) ?? []).length
      if (liees !== montages) orphelins.push(`${rel} → ${montages} montage(s), ${liees} prop(s) liée(s)`)
    }
    expect(orphelins).toEqual([])
  })

  it('AC2 : `groupementAutorise` est REQUISE, sans défaut, dans la primitive', () => {
    const src = lireCode(PRIMITIVE)
    expect(src, 'déclarée requise dans les props').toMatch(/^\s*groupementAutorise:\s*boolean\b/m)
    expect(src, 'jamais optionnelle').not.toMatch(/groupementAutorise\?\s*:/)
    expect(src, 'jamais un défaut à la déstructuration').not.toMatch(/groupementAutorise\s*=\s*(true|false)\b/)
  })

  it('anti-tautologie : les motifs mordent sur l’omission, le littéral et l’optionnel', () => {
    expect(PROP_LIEE.test('<ChipsetSections\n  groupementAutorise={groupementAutorise}\n/>')).toBe(true)
    expect(PROP_LIEE.test('<ChipsetSections groupementAutorise={true} />')).toBe(false)
    expect(CALCUL_LIE.test('const groupementAutorise = sommaireActif(dispositif)')).toBe(true)
    expect(CALCUL_LIE.test('const groupementAutorise = true')).toBe(false)
    expect(/groupementAutorise\?\s*:/.test('  groupementAutorise?: boolean')).toBe(true)
    expect(/groupementAutorise\s*=\s*(true|false)\b/.test('  groupementAutorise = true,')).toBe(true)
  })
})

// ─── Le transport : un dispositif par monde, dérivé une fois, passé tel quel ──

/** Les hôtes qui dérivent le dispositif, et la valeur stable dont ils le dérivent. */
const DERIVATIONS = [
  ['src/app/territoire/[type]/[code]/TerritoirePageClient.tsx', 'layoutStable'],
  ['src/app/territoire/[type]/[code]/comparaison/TerritoireComparisonClient.tsx', 'layoutStable'],
  // Story `backlog-sommaire-11b` (AC4) : le dispositif des fiches est dérivé par `useAffichageFiche`,
  // appelé une fois par chaque Content (garde ci-dessous), avec l'affichage qui descend jusqu'à la
  // grille : une seule dérivation par monde.
  ['src/hooks/useGroupesAffichesFiche.ts', 'monde'],
] as const

/** Les Contents de fiche construisent l'affichage, et en lisent le dispositif, jamais le redérivent. */
const CONTENTS_FICHE = [
  ['src/components/fiche-taxon/FicheEspeceContent.tsx', `'espece', null`],
  ['src/components/fiche-taxon/FicheTaxonSupraContent.tsx', `'taxon', rang`],
] as const

const deriveSous = (monde: string) =>
  new RegExp(`const\\s+dispositif\\s*=\\s*useMemo\\(\\s*\\(\\)\\s*=>\\s*deriverDispositif\\(\\s*${monde}\\s*\\)\\s*,\\s*\\[\\s*${monde}\\s*\\]\\s*\\)`)

/** Chaque montage d'un composant passe `dispositif={dispositif}`, jamais une valeur recomposée. */
function fautesMontages(src: string, composant: string, attendus: number): string[] {
  const montages = src.match(new RegExp(`<${composant}\\b[^>]*?>`, 'gs')) ?? []
  const fautes: string[] = []
  if (montages.length !== attendus) fautes.push(`${composant} : ${montages.length} montage(s), ${attendus} attendu(s)`)
  for (const m of montages) if (!/\bdispositif=\{dispositif\}/.test(m)) fautes.push(`${composant} sans \`dispositif={dispositif}\``)
  return fautes
}

const MONTAGES: readonly (readonly [string, string, number])[] = [
  ['src/app/territoire/[type]/[code]/TerritoirePageClient.tsx', 'StatsToggle', 1],
  ['src/app/territoire/[type]/[code]/TerritoirePageClient.tsx', 'SectionTOC', 1],
  ['src/app/territoire/[type]/[code]/comparaison/TerritoireComparisonClient.tsx', 'ComparisonHeader', 1],
  ['src/app/territoire/[type]/[code]/comparaison/ComparisonHeader.tsx', 'StatsToggle', 3],
  ['src/components/fiche-taxon/FicheEspeceContent.tsx', 'FicheEspeceCorps', 1],
  ['src/components/fiche-taxon/FicheEspeceContent.tsx', 'FicheEspeceExplorable', 1],
  ['src/components/fiche-taxon/FicheTaxonSupraContent.tsx', 'FicheTaxonSupraExplorable', 1],
  ['src/components/fiche-taxon/FicheEspeceExplorable.tsx', 'FicheStatsToggle', 1],
  ['src/components/fiche-taxon/FicheEspeceExplorable.tsx', 'SectionTOC', 1],
  ['src/components/fiche-taxon/FicheTaxonSupraExplorable.tsx', 'FicheStatsToggle', 1],
  ['src/components/fiche-taxon/FicheTaxonSupraExplorable.tsx', 'SectionTOC', 1],
]

describe('le transport du dispositif, maillon par maillon', () => {
  it.each(DERIVATIONS)('%s dérive le dispositif une fois, sous useMemo, depuis `%s`', (f, monde) => {
    expect(lireCode(f)).toMatch(deriveSous(monde))
  })

  it.each(CONTENTS_FICHE)('%s construit l’affichage une fois et en lit le dispositif (11b)', (f, contexte) => {
    const src = lireCode(f)
    expect(src).toMatch(new RegExp(`const\\s+affichage\\s*=\\s*useAffichageFiche\\(\\s*layoutEspece\\s*,\\s*${contexte}\\s*,`))
    expect(src).toMatch(/const\s+dispositif\s*=\s*affichage\.dispositif\b/)
  })

  it.each(MONTAGES)('%s monte `%s` avec le dispositif reçu', (f, composant, n) => {
    expect(fautesMontages(lireCode(f), composant, n)).toEqual([])
  })

  it('aucun autre fichier ne dérive un dispositif (hors fixtures de test)', () => {
    const derivants = fichiersTs(RACINE)
      .filter((f) => /\bderiverDispositif\s*\(/.test(stripComments(fs.readFileSync(f, 'utf8'))))
      .map((f) => relatif(RACINE, f))
      .filter((f) => f !== NOYAU && !f.startsWith('src/test/'))
      .sort()
    expect(derivants).toEqual(DERIVATIONS.map(([f]) => f).sort())
  })

  it('anti-tautologie : une dérivation hors mémo, un monde non stabilisé, un montage recomposé mordent', () => {
    const territoire = lireCode(DERIVATIONS[0][0])
    expect(territoire.replace('[layoutStable])', '[])')).not.toMatch(deriveSous('layoutStable'))
    expect(territoire.replace('deriverDispositif(layoutStable)', 'deriverDispositif(layoutTerritoire)')).not.toMatch(
      deriveSous('layoutStable'),
    )
    expect(fautesMontages('<SectionTOC dispositif={deriverDispositif(m)} />', 'SectionTOC', 1)).toHaveLength(1)
    expect(fautesMontages('<SectionTOC catalogue={c} />', 'SectionTOC', 1)).toHaveLength(1)
    expect(fautesMontages('<SectionTOC\n  dispositif={dispositif}\n  catalogue={c}\n/>', 'SectionTOC', 1)).toEqual([])
  })
})

// ─── SectionTOC : aucun hook avant le retour anticipé (AC3) ───────────────────

describe('AC3 : `SectionTOC` rend null AVANT tout hook', () => {
  /** Le corps de l'export par défaut, jusqu'à son retour anticipé sur le prédicat. */
  function avantLeRetour(src: string): string {
    const debut = src.indexOf('export default function SectionTOC(')
    const retour = src.indexOf('return null', debut)
    return src.slice(src.indexOf('{', src.indexOf(')', debut)), retour)
  }

  it('le premier geste du composant est le retour anticipé sur `sommaireActif`', () => {
    const tete = avantLeRetour(lireCode('src/components/navigation/SectionTOC.tsx'))
    expect(tete).toMatch(/if\s*\(\s*masquePresentation\s*\|\|\s*!sommaireActif\(\s*dispositif\s*\)\s*\)\s*$/)
    expect(tete, 'aucun hook avant le retour').not.toMatch(/\buse[A-Z]\w*\s*\(/)
  })

  it('anti-tautologie : un hook glissé avant le retour mord', () => {
    const src = lireCode('src/components/navigation/SectionTOC.tsx').replace(
      '  if (masquePresentation || !sommaireActif(dispositif)) return null',
      '  const g = useGabarit()\n  if (masquePresentation || !sommaireActif(dispositif)) return null',
    )
    expect(avantLeRetour(src)).toMatch(/\buse[A-Z]\w*\s*\(/)
  })
})

// ─── C2 : la segmentation du flux ; 11b : le noyau branché ─────────────────────

describe('AC4 : les deux chipsets passent les segments du layout à leurs deux montages', () => {
  // Story `backlog-sommaire-12` (AC2) : les segments sont la SORTIE UNIQUE de l'hôte, reçue en prop
  // requise ; un chipset qui les recalculerait divergerait du sommaire de la même page.
  it.each(CHIPSETS)('%s reçoit ses segments de l’hôte, ne les recalcule pas, et les passe à ses deux montages', (f) => {
    const src = lireCode(f)
    expect(src).toMatch(/\bsegments:\s*readonly SegmentLayout<string>\[\]/)
    expect(src).not.toMatch(/segmenterLayout|segmentsDeLaSurface/)
    expect((src.match(/segments=\{segments\}/g) ?? []).length).toBe(2)
  })
})

/**
 * ⛔ **Le store ne replie jamais, l'affichage replie** (story `backlog-sommaire-11b`, AC2, AC4, R6-5).
 * La garde AC6 de la 11a (« noyau non branché ») est retirée par la 11b, qui branche le noyau dans
 * le commit même où le store cesse de replier. Elle devient sa contrepartie : chaque point de rendu
 * de l'ordre lit les hooks de l'affichage, et aucun chemin d'écriture du store ne replie.
 */
describe('11b : les points de rendu lisent l’affichage, le store ne replie plus', () => {
  const POINTS_DE_RENDU = [
    'src/components/ZoneDashboards.tsx',
    'src/app/territoire/[type]/[code]/comparaison/ComparisonStatsGrid.tsx',
    'src/app/territoire/[type]/[code]/comparaison/TerritoireComparisonClient.tsx',
    'src/components/StatsToggle.tsx',
    'src/components/share/ShareContext.tsx',
    'src/components/fiche-taxon/FicheCrossFilterBindingBase.tsx',
    'src/components/fiche-taxon/FicheStatsToggle.tsx',
    'src/components/share/FicheShareContext.tsx',
  ]
  it.each(POINTS_DE_RENDU)('%s lit un hook de l’affichage', (rel) => {
    const src = stripComments(fs.readFileSync(path.join(RACINE, '..', rel), 'utf8'))
    expect(src).toMatch(/\buse(?:GroupesAffiches(?:Territoire|DeLaFiche)|ClesAfficheesTerritoire)\s*\(/)
  })

  it.each(['src/store/slices/statsSlice.ts', 'src/store/ficheStore.ts', 'src/lib/visu/ficheVisibility.ts'])(
    '%s n’appelle aucun repli face-à-face',
    (rel) => {
      const src = stripComments(fs.readFileSync(path.join(RACINE, '..', rel), 'utf8'))
      expect(src).not.toMatch(/\binsertStatIntoOrder\s*\(|\bficheFaceToFacePack\s*\(/)
    },
  )
})
