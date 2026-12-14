// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Garde d'ÉMETTEUR UNIQUE de `data-section=` (story 28-3.2, AC12 — ferme le report `28-3.0-C`).
 *
 * ⚠️ **Pourquoi elle n'existait pas encore, et pourquoi elle existe maintenant.** 28-3.0 a
 * consigné ce rideau en travail différé avec sa propre condition d'ouverture : *« le rideau
 * utile ne se pose qu'avec son premier consommateur sous les yeux »*. Ce consommateur est
 * livré (`SectionTOC`), et il change la nature du risque : jusqu'ici une ancre surnuméraire
 * n'était qu'un attribut inerte ; désormais elle **compte** dans le « k/N » affiché au
 * visiteur, elle **entre** dans la bande de lecture de l'observateur, et elle **peut devenir
 * la cible d'un saut**. Un sixième émetteur ajouté innocemment — un wrapper de mise en page
 * qui recopie l'attribut du nœud qu'il enveloppe, par exemple — doublerait un compte et
 * ferait sauter le visiteur au mauvais endroit. Silencieusement : le sommaire resterait
 * cohérent avec ce qu'il voit.
 *
 * ⛔ **Elle est ORTHOGONALE à `chartSectionsCablage.test.ts`.** Celle-là surveille qui
 * RÉFÉRENCE le module (`sectionOf`, `SECTION_LABELS`…) ; celle-ci surveille qui ÉMET
 * l'attribut. Un fichier peut émettre `data-section="liste"` en littéral sans jamais importer
 * le module : il traverse l'autre garde sans un bruit, et c'est précisément la forme la plus
 * probable de l'accident.
 *
 * Valve : `section-ancre-exempt: <raison>` sur la ligne, ou la ligne juste au-dessus. Bornée à
 * la LIGNE — jamais un skip de fichier (patron `espece-key-exempt`, `perimetre-regne-exempt`).
 */
import { describe, it, expect } from 'vitest'
import { readdirSync, statSync, readFileSync } from 'node:fs'
import { join, relative } from 'node:path'
import { stripComments } from '@/test/stripComments'

/**
 * Les CINQ sites d'ancre de 28-3.0, et rien d'autre. **Compte de départ mesuré : 5.**
 *
 * ⛔ Cette story n'ajoute, ne déplace et ne retire AUCUNE ancre : elle les LIT. `SectionTOC`
 * n'y figure donc pas — il consomme les sections, il n'en émet aucune (c'est la scission par
 * rôle de `chartSectionsCablage.test.ts`, décision D3).
 */
const EMETTEURS_AUTORISES = [
  'src/components/ZoneDashboards.tsx',
  'src/app/territoire/[type]/[code]/TerritoirePageClient.tsx',
  'src/components/fiche-taxon/FicheCrossFilterBindingBase.tsx',
  'src/components/fiche-taxon/FicheEspeceExplorable.tsx',
  'src/components/fiche-taxon/FicheTaxonSupraExplorable.tsx',
]

/**
 * ⚠️ Le `=` est SIGNIFIANT : il distingue l'ÉMISSION (`data-section={…}` en JSX) de la
 * LECTURE (`querySelectorAll('[data-section]')`, `getAttribute('data-section')`) que le hook
 * et l'E2E pratiquent légitimement. Il distingue aussi `data-section-id=` /
 * `data-section-count=`, les deux seams de test de `SectionTOC`, qui ne sont pas des ancres.
 */
const EMISSION = /data-section=/

const VALVE = /section-ancre-exempt\s*:/

const listerSources = (): string[] => {
  const fichiers: string[] = []
  const parcourir = (dir: string) => {
    for (const e of readdirSync(dir)) {
      const p = join(dir, e)
      if (statSync(p).isDirectory()) {
        if (e !== '__tests__') parcourir(p)
      } else if (/\.(ts|tsx)$/.test(e)) {
        fichiers.push(p)
      }
    }
  }
  parcourir(join(process.cwd(), 'src'))
  return fichiers
}

const chemin = (f: string) => relative(process.cwd(), f).replace(/\\/g, '/')

/**
 * Lignes d'émission NON exemptées d'un fichier.
 *
 * ⛔ Le découpage de commentaires est le module PARTAGÉ, jamais une regex locale : sept copies
 * maison ont cohabité dans ce dépôt et partageaient toutes le même angle mort (un marqueur vu
 * DANS une chaîne), qui a rendu le gardien d'INV-003 aveugle sur 89 lignes. ⚠️ Ici il compte
 * double : `sections.ts` et les cinq sites CITENT `data-section=` dans leur prose.
 *
 * ⚠️ La valve est cherchée dans la source BRUTE (elle vit dans un commentaire), les émissions
 * dans la source DÉCOUPÉE. Deux lectures, deux objets.
 */
function lignesEmettrices(source: string): number[] {
  const brut = source.split('\n')
  const code = stripComments(source).split('\n')
  const out: number[] = []
  for (let i = 0; i < code.length; i++) {
    if (!EMISSION.test(code[i])) continue
    const exempte = VALVE.test(brut[i] ?? '') || VALVE.test(brut[i - 1] ?? '')
    if (!exempte) out.push(i + 1)
  }
  return out
}

describe('AC12 — seuls les CINQ sites d’ancre émettent `data-section=`', () => {
  it('les émetteurs de `src/**` sont EXACTEMENT la whitelist (égalité stricte)', () => {
    const emetteurs = listerSources()
      .filter((f) => lignesEmettrices(readFileSync(f, 'utf8')).length > 0)
      .map(chemin)
    expect(
      emetteurs.sort(),
      'un sixième émetteur double un compte du « k/N » et peut devenir la cible d’un saut, ' +
        'sans qu’aucun test de comportement ne le voie : le sommaire reste cohérent avec ce ' +
        'qu’il observe.',
    ).toEqual([...EMETTEURS_AUTORISES].sort())
  })

  it('le compte de départ est CINQ, et chacun émet réellement', () => {
    // Sans cette assertion, une whitelist et un scan cassé se valideraient mutuellement à vide.
    expect(EMETTEURS_AUTORISES).toHaveLength(5)
    for (const f of EMETTEURS_AUTORISES) {
      expect(
        lignesEmettrices(readFileSync(join(process.cwd(), f), 'utf8')).length,
        `${f} n'émet plus aucune ancre — le site est perdu, ou l'attribut a été renommé.`,
      ).toBeGreaterThan(0)
    }
  })

  it('SONDE DE MUTATION — le détecteur voit un sixième émetteur et ignore les innocents', () => {
    // 1. Il MORD sur une émission neuve.
    expect(lignesEmettrices('<div data-section="liste" />')).toEqual([1])
    // 2. Il ne mord PAS sur une LECTURE (le hook et l'E2E en font, légitimement).
    expect(lignesEmettrices("document.querySelectorAll('[data-section]')")).toEqual([])
    expect(lignesEmettrices("el.getAttribute('data-section')")).toEqual([])
    // 3. Ni sur les deux seams de test de `SectionTOC`, qui ne sont pas des ancres.
    expect(lignesEmettrices('<button data-section-id={id} data-section-count={n} />')).toEqual([])
    // 4. Ni sur une mention en COMMENTAIRE — `sections.ts` et les cinq sites en sont pleins.
    expect(lignesEmettrices('// pose un data-section= sur la cellule\nconst a = 1')).toEqual([])
    // 5. La VALVE ouvre, sur la ligne comme sur celle d'au-dessus, et JAMAIS ailleurs.
    expect(lignesEmettrices('<div data-section="x" /> // section-ancre-exempt: essai')).toEqual([])
    expect(lignesEmettrices('// section-ancre-exempt: essai\n<div data-section="x" />')).toEqual([])
    expect(
      lignesEmettrices('// section-ancre-exempt: essai\nconst a = 1\n<div data-section="x" />'),
      'la valve ne doit pas couvrir une ligne éloignée : elle est bornée à la LIGNE.',
    ).toEqual([3])
  })

  /**
   * Story `backlog-sommaire-11a` (AC5) : chaque émission lit la table clé vers section du layout
   * (`sectionDe`, dérivée une fois par monde), jamais un `sectionOf` par site. La valeur est
   * `sectionDe.get(…)` sur la ligne même, ou la prop `section` que `ZoneDashboards` calcule ainsi
   * au montage de sa carte (vérifié à côté).
   */
  it('chaque émission lit la table du layout, jamais les sept sections fixes', () => {
    const fautes: string[] = []
    for (const f of EMETTEURS_AUTORISES) {
      const source = readFileSync(join(process.cwd(), f), 'utf8')
      const code = stripComments(source).split('\n')
      for (const n of lignesEmettrices(source)) {
        const ligne = code[n - 1]
        if (!/data-section=\{[^}]*\bsectionDe\.get\(|data-section=\{section\}/.test(ligne)) fautes.push(`${f}:${n} → ${ligne.trim().slice(0, 100)}`)
      }
    }
    expect(fautes).toEqual([])
    const zone = stripComments(readFileSync(join(process.cwd(), 'src/components/ZoneDashboards.tsx'), 'utf8'))
    expect(zone, 'la prop `section` de la carte vient de la table').toMatch(/section=\{sectionDe\.get\(stat\.key\)\}/)
  })

  it('le marcheur traverse un volume réaliste', () => {
    expect(listerSources().length).toBeGreaterThan(100)
  })
})
