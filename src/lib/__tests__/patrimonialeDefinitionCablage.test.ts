// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story `backlog-patrimoniale-definition-instance` (AC4) — **garde statique de câblage** de la
 * définition patrimoniale de l'instance.
 *
 * ⚠️ **Pourquoi une garde STATIQUE.** `estPatrimoniale` exige sa définition : un appel qui
 * l'oublie ne compile pas. Mais un appel qui passe `DEFINITION_PATRIMONIALE_DEFAUT` en dur
 * compile, ne lève rien, et sert la définition d'une instance qui n'a rien réglé : la surface
 * ignore en silence le réglage de l'admin, et sa liste diverge de celle des autres surfaces.
 * Ni le compilateur ni un test de rendu ne le voient ; ce scan, si.
 *
 * Deux volets :
 *  1. Le défaut n'est NOMMÉ que par le noyau (`patrimoniale.ts`) et le résolveur
 *     (`statutsConfig.ts`). Ailleurs, valve `patrimoniale-defaut-exempt: <raison>` **sur la
 *     ligne** (une ligne, jamais un fichier).
 *  2. Les pages serveur résolvent `statuts_config` et passent sa moitié `patrimoniale` aux
 *     quatre lecteurs ; les maillons à prop optionnelle (les raccourcis de l'accueil Espèce)
 *     sont vérifiés un par un. Les maillons à prop requise sont tenus par le compilateur.
 *
 * ⚠️ La valve se lit sur la ligne BRUTE, le motif sur la ligne DÉCOUPÉE (`stripComments`
 * préserve les sauts de ligne) : chercher la valve dans le texte découpé la rendrait morte
 * (défaut relevé sur `sectionsConfigCablage.test.ts`, 2026-09-14).
 */
import { describe, it, expect } from 'vitest'
import fs from 'node:fs'
import path from 'node:path'
import { stripComments } from '@/test/stripComments'

const RACINE = path.resolve(__dirname, '../../..')
const lire = (rel: string) => fs.readFileSync(path.join(RACINE, rel), 'utf8')

const MOTIF = /\bDEFINITION_PATRIMONIALE_DEFAUT\b/
const VALVE = /patrimoniale-defaut-exempt:\s*\S/
/** Les seuls modules qui nomment le défaut sans valve : le noyau et le résolveur. */
const AUTORISES = new Set(['src/lib/patrimoniale.ts', 'src/lib/statutsConfig.ts'])

function fichiersTs(dir: string, acc: string[] = []): string[] {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name)
    if (e.isDirectory()) {
      if (e.name === '__tests__' || e.name === 'node_modules') continue
      fichiersTs(p, acc)
    } else if (/\.tsx?$/.test(e.name) && !e.name.endsWith('.d.ts')) acc.push(p)
  }
  return acc
}

/** Les lignes qui nomment le défaut sans valve, dans un source donné. */
export function usagesSansValve(source: string): number[] {
  const brutes = source.split('\n')
  // Une déclaration `import` nomme le défaut sans le passer à personne : elle est blanchie, sauts
  // de ligne préservés (l'usage qui suit, lui, est scanné).
  const code = stripComments(source)
    .replace(/^import\b[\s\S]*?\bfrom\s*['"][^'"]+['"]/gm, (decl) => decl.replace(/[^\n]/g, ' '))
    .split('\n')
  const out: number[] = []
  code.forEach((ligne, i) => {
    if (MOTIF.test(ligne) && !VALVE.test(brutes[i])) out.push(i + 1)
  })
  return out
}

describe('AC4 — le défaut n’est passé en dur nulle part hors du résolveur', () => {
  it('src/** et scripts/** : aucun usage de DEFINITION_PATRIMONIALE_DEFAUT sans valve', () => {
    const coupables: string[] = []
    for (const abs of [...fichiersTs(path.join(RACINE, 'src')), ...fichiersTs(path.join(RACINE, 'scripts'))]) {
      const rel = path.relative(RACINE, abs).split(path.sep).join('/')
      if (AUTORISES.has(rel) || rel.startsWith('src/test/')) continue
      for (const n of usagesSansValve(fs.readFileSync(abs, 'utf8'))) coupables.push(`${rel}:${n}`)
    }
    expect(
      coupables,
      'la définition patrimoniale par défaut passée en dur ignore le réglage de l’instance. Passer la ' +
        'définition RÉSOLUE (`resolveStatutsConfig(…).patrimoniale`), ou poser ' +
        '`patrimoniale-defaut-exempt: <raison>` sur la ligne :\n  ' +
        coupables.join('\n  ')
    ).toEqual([])
  })

  it('⚠️ ANTI-TAUTOLOGIE — la sonde mord, la valve exempte sa ligne et elle seule', () => {
    expect(usagesSansValve('const d = DEFINITION_PATRIMONIALE_DEFAUT')).toEqual([1])
    expect(usagesSansValve('estPatrimoniale(x,\n  DEFINITION_PATRIMONIALE_DEFAUT)')).toEqual([2])
    // La valve, dans un commentaire de fin de ligne, exempte la ligne.
    expect(usagesSansValve('f(DEFINITION_PATRIMONIALE_DEFAUT) // patrimoniale-defaut-exempt: script hors rendu')).toEqual([])
    // Une valve sans raison n'exempte rien ; une valve sur la ligne d'au-dessus non plus.
    expect(usagesSansValve('f(DEFINITION_PATRIMONIALE_DEFAUT) // patrimoniale-defaut-exempt:')).toEqual([1])
    expect(usagesSansValve('// patrimoniale-defaut-exempt: raison\nf(DEFINITION_PATRIMONIALE_DEFAUT)')).toEqual([2])
    // Un commentaire qui NOMME le défaut n'est pas un usage, un import non plus.
    expect(usagesSansValve('// ne pas passer DEFINITION_PATRIMONIALE_DEFAUT ici')).toEqual([])
    expect(usagesSansValve("import {\n  DEFINITION_PATRIMONIALE_DEFAUT,\n} from '@/lib/patrimoniale'\nf(DEFINITION_PATRIMONIALE_DEFAUT)")).toEqual([4])
  })
})

/** Chaque maillon de la chaîne : le fichier, et ce qu'il doit contenir. */
const MAILLONS: ReadonlyArray<readonly [string, string]> = [
  // Territoire : la page résout, le hook et la comparaison joignent (`lrVerdictTerritoireCablage`
  // vérifie les appels de `joinSpeciesData` avec `statutsConfig.patrimoniale`).
  ['src/app/territoire/[type]/[code]/page.tsx', 'resolveStatutsConfig(adminConfig.statuts_config)'],
  // Accueil Espèce : la définition voyage avec les paramètres des raccourcis, PROPS OPTIONNELLES.
  ['src/app/especes/page.tsx', 'patrimoniale: statutsResolus.patrimoniale'],
  ['src/app/especes/page.tsx', 'parametresRaccourcis={parametresRaccourcis}'],
  ['src/app/especes/EspecesPageClient.tsx', 'parametresRaccourcis={parametresRaccourcis}'],
  ['src/app/especes/EspecesPageClient.tsx', 'raccourcis: { params: parametresRaccourcis'],
  ['src/app/especes/EspecesPageClient.tsx', 'definitionPatrimoniale={parametresRaccourcis.patrimoniale}'],
  ['src/components/especes/FiltresOverlay.tsx', 'parametresRaccourcis={parametresRaccourcis}'],
  ['src/components/especes/FiltresPanel.tsx', 'parametres={parametresRaccourcis}'],
  // Fiches : résolues par les pages serveur.
  ['src/app/taxon/[rang]/[id]/page.tsx', 'resolveStatutsConfig(adminConfig.statuts_config).patrimoniale'],
  ['src/app/taxon/[rang]/[id]/page.tsx', 'definitionPatrimoniale={definitionPatrimoniale}'],
  ['src/app/espece/[cd_ref]/page.tsx', 'definitionPatrimoniale={statutsConfig.patrimoniale}'],
]

describe('AC4 — la définition résolue atteint les quatre lecteurs', () => {
  it.each(MAILLONS)('%s passe la définition (%s)', (rel, attendu) => {
    expect(
      stripComments(lire(rel)),
      `${rel} ne transmet plus la définition patrimoniale : la surface retomberait sur le défaut, ` +
        `et sa liste divergerait des autres sans qu'aucun test de rendu ne rougisse.`
    ).toContain(attendu)
  })

  it('les loaders laissent passer les props jusqu’au client', () => {
    for (const rel of ['src/app/taxon/[rang]/[id]/TaxonPageClientLoader.tsx', 'src/app/especes/EspecesPageClientLoader.tsx']) {
      const src = lire(rel)
      expect(src).toContain('{...props}')
      expect(src).not.toMatch(/\{[^}]*\b(definitionPatrimoniale|parametresRaccourcis)\b[^}]*\.\.\.props/)
    }
  })

  it('⚠️ ANTI-TAUTOLOGIE — un maillon coupé est vu', () => {
    const page = stripComments(lire('src/app/especes/page.tsx'))
    expect(page.replace('patrimoniale: statutsResolus.patrimoniale', 'patrimoniale: DEFINITION_PATRIMONIALE_DEFAUT')).not.toContain(
      'patrimoniale: statutsResolus.patrimoniale'
    )
  })
})

/**
 * AC7 — aucun texte public n'énumère plus les catégories en dur : le cadre d'information de la
 * liste ouvre sur la phrase générée depuis la définition de l'instance, puis le texte de l'admin.
 */
describe('AC7 — le texte de méthode ne cite plus de catégorie', () => {
  it('le registre de la stat « Espèces patrimoniales » ne cite aucun code UICN', async () => {
    const { STATS_REGISTRY } = await import('@/lib/statsRegistry')
    const stat = STATS_REGISTRY.find((s) => s.key === 'listePatrimoniale')!
    for (const texte of [stat.description, stat.info?.method]) {
      expect(texte).toBeTruthy()
      expect(texte).not.toMatch(/\b(CR|EN|VU|NT|DD|RE|EX|EW|LC)\b/)
    }
  })

  it('le cadre territoire affiche la phrase générée, puis le texte résolu (override de l’admin compris)', () => {
    const src = stripComments(lire('src/app/territoire/[type]/[code]/TerritoirePageClient.tsx'))
    expect(src).toContain('phraseMethodePatrimoniale(statutsConfig.patrimoniale)')
    expect(src).toContain("resolveStatInfo('listePatrimoniale', 'territoire', statInfoOverrides)")
    // Le texte brut du registre n'est plus lu directement : il ignorait le texte de l'admin.
    expect(src).not.toContain('listePatrimonialeStat.info.method')
  })

  it('la pastille de l’accueil Espèce est générée, jamais figée', () => {
    const src = stripComments(lire('src/lib/especes/raccourcisAccueil.ts'))
    expect(src).toContain('resumeDefinitionPatrimoniale(filtre.patrimoniale)')
    expect(src).not.toMatch(/Patrimoniales : Liste rouge [A-Z]{2}/)
  })
})
