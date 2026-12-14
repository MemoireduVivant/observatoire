// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story `backlog-libelles-fr-filtres-taxo` : GARDES STATIQUES du câblage des libellés français.
 *
 * Les preuves de comportement vivent ailleurs (`libellesFrFiltresTaxo.test.ts` pour le helper,
 * `FilterBarLibellesFr.test.tsx` et `especes/__tests__/libellesFrFiltresTaxo.test.tsx` pour les
 * deux surfaces, chaîne réelle). Ce fichier ferme les deux façons de défaire la story SANS
 * qu'aucun rendu ne rougisse :
 *
 * - **R2 : l'oubli.** Le défaut avait une forme EXACTE, recopiée en trois exemplaires et
 *   déclarée en un quatrième : `if (key === 'selectedRegne')` (et `translate: translateRegne` sur
 *   la seule entrée règne d'un tableau de menus). On ne teste pas une clé taxonomique pour
 *   décider de la traduire : on lit `valeursLatines` dans le registre, via `libelleValeurFiltre`.
 *   Un traducteur nommé d'après UN rang (`translateRegne`) est interdit de retour.
 *
 * - **R3, le zèle.** Le risque à six mois n'est plus l'oubli : quelqu'un verra une valeur latine
 *   dans un `value=`, croira à un oubli, « harmonisera », et cassera filtres, liens partagés et
 *   exports avec une suite verte. La garde s'ancre sur le NOM DE LA PROPRIÉTÉ (`label` traduit,
 *   `value` brute), jamais sur le contenu d'une chaîne.
 *
 * Valve : `taxo-label-exempt: <raison>` sur la ligne fautive.
 */
import { describe, it, expect } from 'vitest'
import fs from 'fs'
import path from 'path'
import { stripComments } from '@/test/stripComments'

const RACINE = path.join(__dirname, '..', '..')
const VALVE = /taxo-label-exempt:\s*\S/

function fichiersSource(dir: string, acc: string[] = []): string[] {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name)
    if (e.isDirectory()) {
      if (e.name === '__tests__' || e.name === 'node_modules' || e.name === 'test') continue
      fichiersSource(p, acc)
    } else if (/\.tsx?$/.test(e.name) && !/\.test\.tsx?$/.test(e.name)) acc.push(p)
  }
  return acc
}

const FICHIERS = fichiersSource(RACINE)

/** Lignes de CODE (commentaires blanchis) qui matchent, valve lue sur la ligne brute. */
function violations(motif: RegExp, fichiers: string[] = FICHIERS): string[] {
  const out: string[] = []
  for (const f of fichiers) {
    const brut = fs.readFileSync(f, 'utf8')
    const brutes = brut.split('\n')
    stripComments(brut)
      .split('\n')
      .forEach((ligne, i) => {
        if (motif.test(ligne) && !VALVE.test(brutes[i])) {
          out.push(`${path.relative(RACINE, f)}:${i + 1}  ${brutes[i].trim()}`)
        }
      })
  }
  return out
}

/** Auto-test : un motif qui ne mord sur rien ne prouve rien. */
function mord(motif: RegExp, echantillon: string): boolean {
  return stripComments(echantillon).split('\n').some((l) => motif.test(l))
}

const COMPARAISON_REGNE_SEUL =
  /(?:===|!==)\s*['"]selectedRegne['"]|['"]selectedRegne['"]\s*(?:===|!==)|\bcase\s+['"]selectedRegne['"]\s*:/
const TRADUCTEUR_DE_REGNE = /\btranslateRegne\b/
const VALUE_TRADUITE = /\bvalue\s*:\s*(?:libelleValeurFiltre|libellesValeursFiltre|translateTaxonLabel)\s*\(/
const TOGGLE_SUR_LABEL = /\bon(?:Toggle|Change)\s*\?*\.?\s*\(\s*\w+\.label\b/

describe('R2 : aucun test de clé « règne seul » pour décider d’un libellé', () => {
  it('le motif mord (auto-test)', () => {
    expect(mord(COMPARAISON_REGNE_SEUL, "if (key === 'selectedRegne') {")).toBe(true)
    expect(mord(COMPARAISON_REGNE_SEUL, "  case 'selectedRegne':")).toBe(true)
    expect(mord(COMPARAISON_REGNE_SEUL, "if ('selectedRegne' !== k) return")).toBe(true)
    expect(mord(COMPARAISON_REGNE_SEUL, "// if (key === 'selectedRegne')")).toBe(false)
    expect(mord(COMPARAISON_REGNE_SEUL, "setFilter('selectedRegne', v)")).toBe(false)
  })

  it('aucune comparaison à `selectedRegne` dans `src/**`', () => {
    expect(violations(COMPARAISON_REGNE_SEUL)).toEqual([])
  })

  it('le traducteur nommé d’après un rang (`translateRegne`) ne revient pas', () => {
    expect(mord(TRADUCTEUR_DE_REGNE, 'label: translateRegne(r)')).toBe(true)
    expect(violations(TRADUCTEUR_DE_REGNE)).toEqual([])
  })

  it('les menus de `/especes` ne déclarent plus de `translate` par entrée', () => {
    const src = stripComments(
      fs.readFileSync(path.join(RACINE, 'components/especes/FiltresTaxoDropdowns.tsx'), 'utf8')
    )
    expect(src).not.toMatch(/\btranslate\s*:/)
  })
})

describe('R3, le miroir : la `value` n’est JAMAIS traduite', () => {
  it('les motifs mordent (auto-test)', () => {
    expect(mord(VALUE_TRADUITE, "options={xs.map(v => ({ value: libelleValeurFiltre('classe', v), label: v }))}")).toBe(true)
    expect(mord(VALUE_TRADUITE, '{ value: translateTaxonLabel(v) }')).toBe(true)
    expect(mord(VALUE_TRADUITE, "{ value: v, label: libelleValeurFiltre('classe', v) }")).toBe(false)
    expect(mord(TOGGLE_SUR_LABEL, 'onClick={() => onToggle?.(option.label)}')).toBe(true)
    expect(mord(TOGGLE_SUR_LABEL, 'onClick={() => onToggle?.(option.value)}')).toBe(false)
  })

  it('aucune propriété `value` n’est produite par un traducteur, dans tout `src/**`', () => {
    expect(violations(VALUE_TRADUITE)).toEqual([])
  })

  it('`CustomSelect` émet la `value` de l’option, jamais son `label`', () => {
    const f = path.join(RACINE, 'components/CustomSelect.tsx')
    expect(violations(TOGGLE_SUR_LABEL, [f])).toEqual([])
    const src = stripComments(fs.readFileSync(f, 'utf8'))
    // Depuis backlog-smartphone-5, la liste flottante et l'écran de choix écrivent par la même
    // source (`useSourceListe`) : l'option émet sa `value` vers `onChoisir`, qui la remet telle
    // quelle à `onToggle` (multiple) ou `onChange` (simple). Même exigence, un relais de plus.
    expect(src).toMatch(/source\.onChoisir\(option\.value\)/)
    expect(src).toMatch(/onChoisir:\s*\(v\)\s*=>\s*\(multi \? onToggle\?\.\(v\) : onChange\(v\)\)/)
  })
})

describe('R3 étendu au choroplèthe : l’`id` d’un filtre n’est JAMAIS un nom traduit (backlog-noms-fr-2)', () => {
  // La recherche du choroplèthe affiche désormais « Oiseaux » pour la classe Aves. Le zèle à
  // craindre : poser le nom affiché en IDENTIFIANT. `choroValeur=Oiseaux` filtrerait
  // `classe = 'Oiseaux'`, zéro ligne, carte grise, et tous les liens partagés avec. Le nom affiché
  // ne voyage qu'en TROISIÈME argument (`label`, cosmétique).
  const TRADUCTEURS = '(?:nomAffichableTaxon|ligneSuggestionChoroplethe|libelleFiltreChoroplethe|translateTaxonLabel|libelleValeurFiltre|nommer)'
  const ID_TRADUIT_EN_ARGUMENT = new RegExp(
    `\\b(?:makeChoroplethFiltre|appliquer|selectItem)\\s*\\(\\s*[^,()]+,\\s*(?:[\\w.]*\\.(?:titre|principal|label)\\b|${TRADUCTEURS}\\s*\\()`,
  )
  const ID_TRADUIT_EN_PROPRIETE = new RegExp(`\\bid\\s*:\\s*(?:[\\w.]*\\.(?:titre|principal)\\b|${TRADUCTEURS}\\s*\\()`)

  it('les motifs mordent (auto-test)', () => {
    expect(mord(ID_TRADUIT_EN_ARGUMENT, 'selectItem(cat.rang, ligne.titre, ligne.titre)')).toBe(true)
    expect(mord(ID_TRADUIT_EN_ARGUMENT, 'appliquer(rang, nommer(rang, item).titre, x)')).toBe(true)
    expect(mord(ID_TRADUIT_EN_ARGUMENT, "makeChoroplethFiltre('classe', translateTaxonLabel(v), v)")).toBe(true)
    expect(mord(ID_TRADUIT_EN_ARGUMENT, 'selectItem(cat.rang, item.label, item.label)')).toBe(true)
    expect(mord(ID_TRADUIT_EN_ARGUMENT, 'selectItem(cat.rang, item.id, ligne.titre)')).toBe(false)
    expect(mord(ID_TRADUIT_EN_PROPRIETE, '{ kind, rang, id: nom.principal, label }')).toBe(true)
    expect(mord(ID_TRADUIT_EN_PROPRIETE, '{ kind, rang, id: n, label: nom.principal }')).toBe(false)
  })

  it('aucun filtre choroplèthe ne reçoit un nom traduit en identifiant, dans tout `src/**`', () => {
    expect(violations(ID_TRADUIT_EN_ARGUMENT)).toEqual([])
    expect(violations(ID_TRADUIT_EN_PROPRIETE)).toEqual([])
  })
})

describe('Câblage : toute surface qui affiche une valeur de filtre passe par le registre', () => {
  // Surfaces RÉELLES du défaut, inventaire établi par la COMPARAISON de rendu (pas par l'import
  // de `translateRegne`, qui en ratait trois : l'embed, le PDF et le bandeau KPI affichaient les
  // valeurs brutes sans jamais avoir importé de traducteur).
  const SURFACES: [string, RegExp][] = [
    ['components/FilterBar.tsx', /\boptionsValeursFiltre\s*\(/],
    ['components/FilterBar.tsx', /\bgetFilterDisplayValue\s*\(\s*value\s*,\s*undefined\s*,\s*key\s*\)/],
    ['lib/especes/catalogueDerivation.ts', /\boptionsValeursFiltre\s*\(/],
    ['components/especes/FiltresPanel.tsx', /\bgetFilterDisplayValue\s*\(\s*value\s*,\s*undefined\s*,\s*key\s*\)/],
    ['utils/shareExportHelpers.ts', /\bestAxeValeursLatines\s*\(/],
    ['components/SpeciesTable.tsx', /\blibellesValeursFiltre\s*\(/],
    ['app/embed/[type]/[code]/[statKey]/EmbedChartClient.tsx', /\blibellesValeursFiltre\s*\(/],
    ['components/export/PDFDocument.tsx', /\blibellesValeursFiltre\s*\(/],
    ['components/TerritoireKpiBandeau.tsx', /\bgetFilterDisplayValue\s*\([^)]*,\s*filterKey\s*\)/],
    ['components/FilterCountBadge.tsx', /\bgetFilterDisplayValue\s*\([^)]*,\s*filterKey\s*\)/],
    ['utils/filterHelpers.ts', /\blibellesValeursFiltre\s*\(/],
    // Revue adverse : les deux résumés `filterSummary` (ligne de contexte de Partager, badge PNG,
    // fiche synthèse PDF) formataient à la main par `join`, hors de portée d'un inventaire mené
    // par `getFilterDisplayValue` / `formatFilterValue`.
    ['components/share/ShareContext.tsx', /\blibellesValeursFiltre\s*\(/],
    ['lib/fiches/ficheShareWorld.ts', /\blibellesValeursFiltre\s*\(/],
  ]
  it.each(SURFACES)('%s appelle le registre (%s)', (fichier, motif) => {
    const src = stripComments(fs.readFileSync(path.join(RACINE, fichier), 'utf8'))
    expect(src).toMatch(motif)
  })
})
