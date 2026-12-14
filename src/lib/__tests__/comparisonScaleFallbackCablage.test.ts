// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story `backlog-comparaison-repli-echelle-idiome-unique` (lot B1) — AC1, garde STATIQUE.
 *
 * ⚠️ Pourquoi une garde statique et pas un test de rendu : la faute que cette story
 * corrige est une SÉDIMENTATION. Personne n'a jamais décidé d'avoir trois idiomes ; ils
 * sont apparus un par un, chacun copié du voisin le plus proche. Un test de rendu est
 * aveugle à un DIXIÈME site qui réinlinerait le ternaire demain — il ne teste que les
 * neuf qu'il connaît. C'est exactement la figure de `especeComptable.test.ts` (INV-004).
 *
 * Ce que la garde NE prouve pas : que le repli est le bon. C'est l'objet de
 * `comparisonScaleFallback.test.ts` (AC2/AC3/AC4). Ici on vérifie seulement qu'il n'existe
 * qu'UN endroit où la question est posée.
 */
import { describe, it, expect } from 'vitest'
import { readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'

const RACINE = join(process.cwd(), 'src', 'components', 'dashboards')
const PRESENTATION = join(RACINE, 'presentation')

/**
 * Les consommateurs de `useComparisonScale` qui résolvent un max d'échelle.
 *
 * ⚠️ Liste FERMÉE, et volontairement sans compte — ni ici, ni dans le titre du test. Un
 * nombre écrit dans un libellé est une constante à maintenir en double : le premier ajout
 * suivant le rend faux sans que rien ne rougisse (story 28-4.2, D5).
 */
const CONSOMMATEURS = [
  join(PRESENTATION, 'AccumulationCurvePresentation.tsx'),
  join(PRESENTATION, 'ObservationsAnnuellesBarPresentation.tsx'),
  join(PRESENTATION, 'DecouvertesAnnuellesBarPresentation.tsx'),
  join(PRESENTATION, 'RedListBarPresentation.tsx'),
  join(PRESENTATION, 'SwarmplotEspecesPresentation.tsx'),
  join(PRESENTATION, 'RichesseAnnuelleBarPresentation.tsx'),
  join(PRESENTATION, 'ScatterRichesseAbondancePresentation.tsx'),
  join(PRESENTATION, 'PhenoLinePresentation.tsx'),
  join(PRESENTATION, 'TopEspecesBarPresentation.tsx'),
  join(RACINE, 'BumpStatutsLR.tsx'),
  // Story 28-4.2 — la Rose (SVG maison, `maxValue` sous notre main) et le Calendrier
  // (`maxValue` de `@nivo/calendar`). Le circle-packing des bulles de groupes n'y figure
  // PAS : `@nivo/circle-packing` n'expose aucune prise d'échelle (F1), il n'a donc rien à
  // résoudre et rien à importer.
  join(PRESENTATION, 'RadialBarPhenologiePresentation.tsx'),
  join(PRESENTATION, 'CalendarObservationsPresentation.tsx'),
]

/**
 * Les idiomes que B1 supprime, plus les formes voisines par lesquelles la sédimentation
 * reviendrait.
 *
 * ⚠️ Motifs appliqués au fichier ENTIER, jamais ligne à ligne : un `??` que Prettier coupe
 * au retour à la ligne (`const m = sharedMax\n  ?? localMax`) échappait à un scan par ligne,
 * et c'est exactement la forme qu'un reformatage produit tout seul. Le numéro de ligne est
 * recalculé depuis l'index du match, pour que l'échec désigne toujours un endroit précis.
 *
 * ⚠️ `||` fait partie de la liste bien qu'aucun site ne l'ait jamais employé : c'est la
 * 4ᵉ forme la plus probable sous la main de quelqu'un qui « répare vite » un `undefined`,
 * et elle traite `0` comme absent sans le dire.
 */
const IDIOMES_INTERDITS = [
  /shared[A-Za-z]*Max\s*!==\s*undefined/,
  /shared[A-Za-z]*Max\s*\?\?/,
  /shared[A-Za-z]*Max\s*\|\|/,
  /effectiveMax\s*>\s*0\s*\?/,
  // Le 4ᵉ idiome, né dans le commit même qui promettait qu'il n'y en aurait pas : la narrow
  // `'auto' → 0` recopiée à la main au lieu de passer par `resolveScaleMaxNumerique`.
  /===\s*'auto'\s*\?/,
]

/** Tous les `.tsx` sous `dashboards/`, RÉCURSIVEMENT — tests exclus. */
function fichiersDashboards(dir: string): string[] {
  const out: string[] = []
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    const p = join(dir, e.name)
    // ⚠️ Récursif, et pas seulement `dashboards/` + `dashboards/presentation/` : un site neuf
    // dans `representations/` (ou dans un sous-dossier qui n'existe pas encore) échappait au
    // balayage, c'est-à-dire précisément le cas pour lequel cette garde est écrite.
    if (e.isDirectory()) {
      if (e.name === '__tests__') continue
      out.push(...fichiersDashboards(p))
    } else if (e.name.endsWith('.tsx')) {
      out.push(p)
    }
  }
  return out
}

describe('AC1 — un seul idiome de repli d\'échelle', () => {
  it('tout consommateur déclaré importe le helper', () => {
    for (const chemin of CONSOMMATEURS) {
      const src = readFileSync(chemin, 'utf-8')
      expect(src, `${chemin} n'importe pas le helper de repli`).toMatch(
        /from '@\/lib\/comparisonScaleFallback'/,
      )
    }
  })

  it('aucun fichier de `dashboards/` ne réinline un idiome de repli', () => {
    // Balayage du RÉPERTOIRE (récursif), pas de la liste : c'est ce qui attrape un site NEUF.
    const fautifs: string[] = []
    for (const chemin of fichiersDashboards(RACINE)) {
      const src = readFileSync(chemin, 'utf-8')
      for (const motif of IDIOMES_INTERDITS) {
        // Recherche sur le SOURCE ENTIER (les motifs traversent les retours à la ligne) ;
        // le n° de ligne vient de l'index du match, pour que l'échec reste actionnable.
        const global = new RegExp(motif.source, 'g')
        for (const m of src.matchAll(global)) {
          const ligne = src.slice(0, m.index).split('\n').length
          fautifs.push(`${chemin}:${ligne} — ${m[0].replace(/\s+/g, ' ')}`)
        }
      }
    }
    expect(fautifs, `Utiliser resolveScaleMax / resolveScaleMaxNumerique :\n${fautifs.join('\n')}`)
      .toEqual([])
  })

  it('le helper ne vit PAS dans le fichier de contexte (D1)', () => {
    // `ComparisonScaleContext.tsx` est `'use client'` et porte un provider. Y héberger la
    // décision la rendrait inatteignable pour un test unitaire sans React, et surtout
    // rouvrirait la porte à ce qu'elle se reprenne des dépendances de rendu.
    const contexte = readFileSync(
      join(process.cwd(), 'src', 'contexts', 'ComparisonScaleContext.tsx'),
      'utf-8',
    )
    expect(contexte).not.toMatch(/resolveScaleMax/)
  })
})
