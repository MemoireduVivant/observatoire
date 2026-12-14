// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story `backlog-lr-territoire-verdict-partage` (AC5) — **garde statique de câblage** de la
 * préférence de Liste rouge et de la région de référence jusqu'à la sélection des pages
 * territoire.
 *
 * ⚠️ **Pourquoi statique.** Chaque page territoire choisit la Liste rouge de ses espèces côté
 * client (`joinSpeciesData`, règle partagée d'INV-007), avec deux réglages du tenant résolus par
 * la page serveur. Un maillon coupé ne casse rien de visible : la sélection retombe sur la règle
 * sans préférence, les badges restent plausibles, et la page diverge de ses fiches en silence.
 * Le compilateur tient une partie de la chaîne (props requises), pas sa source : une page qui
 * passerait `resolveStatutsConfig(undefined)` ou `[]` compilerait. D'où ce scan, sur le modèle
 * de `statutsConfigCablageFiche.s6.test.ts`.
 *
 * Le preview du bac à sable (`?preview={"statuts_config":…}`) atteint la sélection par la même
 * chaîne : les pages lisent la configuration EFFECTIVE (`getAdminConfigForRequest`).
 */
import { describe, it, expect } from 'vitest'
import fs from 'node:fs'
import path from 'node:path'
import { stripComments } from '@/test/stripComments'

const REPO_ROOT = path.resolve(__dirname, '../../..')
const lire = (rel: string): string =>
  stripComments(fs.readFileSync(path.join(REPO_ROOT, rel), 'utf8'))

/** Les trois pages serveur qui montent une sélection territoire. */
const PAGES = [
  'src/app/territoire/[type]/[code]/page.tsx',
  'src/app/territoire/[type]/[code]/comparaison/page.tsx',
  'src/app/embed/[type]/[code]/[statKey]/page.tsx',
] as const

/** Les loaders client : ils doivent laisser passer les props (`{...props}`), pas les filtrer. */
const LOADERS = [
  'src/app/territoire/[type]/[code]/TerritoirePageClientLoader.tsx',
  'src/app/territoire/[type]/[code]/comparaison/TerritoireComparisonClientLoader.tsx',
  'src/app/embed/[type]/[code]/[statKey]/EmbedChartClientLoader.tsx',
] as const

/** Les clients qui délèguent au hook. */
const CLIENTS_HOOK = [
  'src/app/territoire/[type]/[code]/TerritoirePageClient.tsx',
  'src/app/embed/[type]/[code]/[statKey]/EmbedChartClient.tsx',
] as const

/** Ce qu'une page doit contenir pour que les deux réglages atteignent le client. */
export function manquesPage(src: string): string[] {
  const exiges = [
    'resolveStatutsConfig(adminConfig.statuts_config)',
    'regionRefDepuisConfig(adminConfig.region_ref)',
    'statutsConfig={statutsConfig}',
    'regionRef={regionRef}',
  ]
  return exiges.filter((e) => !src.includes(e))
}

/**
 * Un appel `joinSpeciesData(…)` dont les trois derniers arguments sont la région, la préférence et
 * la définition patrimoniale RÉSOLUE de l'instance (story `backlog-patrimoniale-definition-instance`).
 */
const APPEL_JOIN = /joinSpeciesData\(\s*[^()]*?,\s*regionRef,\s*listePreferee,\s*statutsConfig\.patrimoniale\s*,?\s*\)/g

describe('AC5 — la préférence et la région atteignent la sélection des pages territoire', () => {
  it.each(PAGES)('%s résout les deux réglages SERVEUR et les passe au client', (rel) => {
    expect(
      manquesPage(lire(rel)),
      `${rel} ne transmet plus la préférence ou la région : ses badges Liste rouge retomberont ` +
        `sur la règle sans préférence, et la page divergera de ses fiches sans qu'aucun test ne rougisse.`
    ).toEqual([])
  })

  it.each(LOADERS)('%s laisse passer les props jusqu’au client', (rel) => {
    const src = lire(rel)
    expect(src).toContain('<Client {...props} />')
    // Un loader qui extrairait la prop pour l'utiliser lui-même la retirerait de `props`.
    expect(src).not.toMatch(/\{[^}]*\b(statutsConfig|regionRef)\b[^}]*\.\.\.props/)
  })

  it.each(CLIENTS_HOOK)('%s passe les deux réglages au hook', (rel) => {
    expect(lire(rel)).toMatch(/useTerritoireData\(type, code, statutsConfig, regionRef[,)]/)
  })

  it('le hook gate la préférence et la passe, avec la région, à joinSpeciesData', () => {
    const hook = lire('src/hooks/useTerritoireData.ts')
    expect(hook).toContain('gateListePreferee(statutsConfig)')
    expect(hook.match(APPEL_JOIN) ?? []).toHaveLength(1)
  })

  it('la comparaison gate la préférence et la passe aux DEUX jointures (base et zone comparée)', () => {
    const comparaison = lire('src/app/territoire/[type]/[code]/comparaison/TerritoireComparisonClient.tsx')
    expect(comparaison).toContain('gateListePreferee(statutsConfig)')
    expect(comparaison.match(APPEL_JOIN) ?? []).toHaveLength(2)
  })

  it('le scan MORD (contrôle anti-tautologie)', () => {
    const page = lire(PAGES[0])
    // Mutation : la prop retirée du montage client.
    expect(manquesPage(page.replace('statutsConfig={statutsConfig}', ''))).toEqual(['statutsConfig={statutsConfig}'])
    // Mutation : la préférence remplacée par `null` dans la jointure.
    const sansPreference = 'joinSpeciesData(a, b, c, d, regionRef, null, statutsConfig.patrimoniale)'
    expect(sansPreference.match(APPEL_JOIN)).toBeNull()
    // Mutation : la définition par défaut en dur au lieu de celle de l'instance.
    const defautEnDur = 'joinSpeciesData(a, b, c, d, regionRef, listePreferee, DEFINITION_PATRIMONIALE_DEFAUT)'
    expect(defautEnDur.match(APPEL_JOIN)).toBeNull()
    const prettier = 'joinSpeciesData(\n  a,\n  b,\n  c,\n  d,\n  regionRef,\n  listePreferee,\n  statutsConfig.patrimoniale\n)'
    expect(prettier.match(APPEL_JOIN)).toHaveLength(1)
  })
})
