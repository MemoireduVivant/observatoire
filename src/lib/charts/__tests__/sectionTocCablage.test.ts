// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Garde de CÂBLAGE du sommaire (story 28-3.2, AC2 — posée en revue adverse le 2026-09-06).
 *
 * ⚠️ **Ce que l'audit d'acceptation a trouvé, et qui manquait.** `SectionTOC.test.tsx` monte le
 * composant SEUL, avec des catalogues qu'il fabrique lui-même. Aucun test du dépôt ne monte
 * `TerritoirePageClient` ni les deux explorables **avec** le sommaire. Conséquence mesurée :
 * remplacer `ficheGetAdminOrder` par `ficheAnalyticalKeys` dans un explorable supprimerait la
 * section « Présentation » — les cinq blocs éditoriaux, ce qu'un visiteur non naturaliste vient
 * lire en premier — **sans faire rougir un seul test**. L'E2E d'AC11 itère sur les entrées
 * PRÉSENTES et n'assert jamais lesquelles doivent l'être.
 *
 * C'est très exactement le mode d'échec que la story nomme en tête de ses Dev Notes : *« le
 * sommaire livré depuis là est PRESQUE juste (…) Rien ne rougit : il est cohérent avec ce qu'il
 * voit »*. Un catalogue amputé ne casse rien — il ment.
 *
 * ⛔ **Garde STATIQUE, et c'est un choix.** Un test de rendu des trois hôtes coûterait le
 * montage de trois arbres parmi les plus lourds du dépôt (store, providers, ~30 charts mockés)
 * pour prouver une seule chose : quelle expression alimente la prop `catalogue`. La question
 * est lexicale, la preuve l'est aussi. Même famille que `statutsPreferenceCablage.test.ts` et
 * `maxZoomCablage2615.test.ts` : elles mordent sur un call-site NEUF, là où un test de
 * comportement est aveugle.
 *
 * ⚠️ **La leçon de `backlog-statuts-s6` est appliquée ici** : cette garde ne compte NI les
 * virgules, NI les lignes. Elle cherche des identifiants, avec `\s*` partout où Prettier peut
 * insérer un retour à la ligne — un dépôt formaté par un outil ne doit jamais pouvoir rendre un
 * gardien muet par un simple reformatage.
 */
import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { stripComments } from '@/test/stripComments'

const lire = (f: string) => stripComments(readFileSync(join(process.cwd(), f), 'utf8'))

/** Les TROIS hôtes de D1, et le catalogue que chacun doit résoudre. */
const HOTES = [
  {
    fichier: 'src/app/territoire/[type]/[code]/TerritoirePageClient.tsx',
    /**
     * ⛔ `STATS_REGISTRY` **filtré par `adminEnabledStats`** — le même prédicat que
     * `StatsToggle` et `statsSlice`. Le registre nu servirait à un tenant des sections qu'il a
     * lui-même retirées de son observatoire.
     */
    /**
     * ⛔ **`masquePresentation={isPresenting}` — l'entrée du terme, devenue invisible.** La
     * story `backlog-groupement-sections-par-gabarit` a converti la condition STRUCTURELLE
     * `{!isPresenting && <SectionTOC/>}` en une prop **optionnelle au défaut `false`**. La
     * conjonction est bien nommée une fois (AC13), mais son unique producteur ne l'était nulle
     * part : mutation exécutée en revue adverse le 2026-09-14, **supprimer cette ligne laissait
     * 43 tests verts**. Le symptôme est le conflit de RÔLE que le commentaire du call-site
     * décrit : sommaire flottant ET `PresentationOverlay` sur `?view=present`, en `petit` et
     * `moyen`, c'est-à-dire au défaut de la clé.
     *
     * ⚠️ Le motif exige la LIAISON, pas la présence de la prop : `masquePresentation={false}`
     * est précisément la mutation qu'on veut voir rougir.
     */
    exige: [/STATS_REGISTRY/, /adminEnabledStats/, /masquePresentation\s*=\s*\{\s*isPresenting\s*\}/],
    interdit: [] as RegExp[],
  },
  {
    fichier: 'src/components/fiche-taxon/FicheEspeceExplorable.tsx',
    exige: [/ficheGetAdminOrder\s*\(/],
    /**
     * ⛔ **Le piège nommé par F9 de la story.** Les deux portent le mot juste et rendent le
     * mauvais ensemble : sur la fiche espèce, 8 clés et 4 sections contre 13 et 5 pour le
     * catalogue complet. La différence est « Présentation ».
     */
    interdit: [/ficheAnalyticalKeys/, /ficheRenderableVisus/],
  },
  {
    fichier: 'src/components/fiche-taxon/FicheTaxonSupraExplorable.tsx',
    exige: [/ficheGetAdminOrder\s*\(/],
    interdit: [/ficheAnalyticalKeys/, /ficheRenderableVisus/],
  },
]

describe('28-3.2 AC2 — les trois hôtes montent le sommaire, et le nourrissent du BON catalogue', () => {
  it.each(HOTES)('$fichier monte <SectionTOC sections={…}>, filtrées sur son catalogue', ({ fichier, exige, interdit }) => {
    const src = lire(fichier)

    expect(
      src,
      `${fichier} ne monte plus le sommaire. Le retrait est SILENCIEUX : la page reste normale, ` +
        'et la seule surface longue du produit qui perd son repère est celle-ci.',
    ).toMatch(/<SectionTOC\b/)

    // Story `backlog-sommaire-12` (AC2) : UNE sortie, calculée une fois sur le catalogue de la
    // surface (exigé ci-dessous), lue par le sommaire (ses entrées) ET par le chipset (ses groupes).
    for (const [motif, quoi] of [
      [/segmentsDeLaSurface<string>\(\s*dispositif\.blocs\s*,\s*new Set\(\s*catalogueSections\s*\)/, 'la sortie unique sur le catalogue'],
      [/entreesDuSommaire\(\s*segments(?:Surface)?\s*,/, 'les entrées tirées de la sortie unique'],
      [/sections\s*=\s*\{\s*entreesSommaire\s*\}/, 'la prop `sections` liée aux entrées'],
      [/segments\s*=\s*\{\s*segmentsSurface\s*\}/, 'le chipset nourri de la même sortie'],
      // Story `backlog-bandeau-4` : la bascule passe par l'enveloppe de l'accordéon (règle 3), qui
      // appelle la bascule même des cases.
      [/onBasculer\s*=\s*\{\s*basculerDepuisSommaire\s*\}/, 'la bascule des pilules, enveloppée par l’accordéon'],
      [/basculerDepuisSommaire\s*=\s*accordeon\.envelopperBascule\(\s*(?:\([^)]*\)\s*=>\s*)?toggleStat/, 'la bascule des pilules, celle des cases'],
    ] as const) {
      expect(src, `${fichier} : ${quoi} a disparu`).toMatch(motif)
    }

    for (const motif of exige) {
      expect(
        src,
        `${fichier} ne résout plus son catalogue avec ${motif} — un catalogue AMPUTÉ ne casse ` +
          'rien, il ment : le sommaire reste cohérent avec ce qu’il voit.',
      ).toMatch(motif)
    }
    for (const motif of interdit) {
      expect(
        src,
        `${fichier} référence ${motif} : c’est le catalogue ANALYTIQUE (F9). Sur la fiche ` +
          'espèce il rend 8 clés et 4 sections, contre 13 et 5 pour le catalogue complet — la ' +
          'différence est « Présentation », les cinq blocs éditoriaux.',
      ).not.toMatch(motif)
    }
  })

  /**
   * ⚠️ Sans ce cas, la garde ci-dessus se validerait à vide le jour où le chemin d'un hôte
   * change : `readFileSync` lèverait, mais une liste vide passerait en silence.
   */
  it('SONDE DE MUTATION — les motifs voient un montage neuf, et refusent le catalogue amputé', () => {
    const bon = 'const c = ficheGetAdminOrder(\n  "espece",\n  visuConfig,\n)\n<SectionTOC sections={entreesSommaire} />'
    expect(/<SectionTOC\b/.test(bon)).toBe(true)
    expect(/sections\s*=\s*\{\s*entreesSommaire\s*\}/.test(bon)).toBe(true)
    expect(/sections\s*=\s*\{\s*entreesSommaire\s*\}/.test('<SectionTOC sections={dispositif.sections} />')).toBe(false)
    // La sortie unique : un chipset recalculant ses groupes à part ne passe pas.
    expect(/segments\s*=\s*\{\s*segmentsSurface\s*\}/.test('<StatsToggle segments={segmenterLayout(blocs)} />')).toBe(false)
    // ⛔ Le cas MULTI-LIGNE, celui qui a rendu muette la garde voisine `CONSOMMATION_REELLE`.
    expect(/ficheGetAdminOrder\s*\(/.test(bon)).toBe(true)
    expect(/ficheAnalyticalKeys/.test(bon)).toBe(false)
    expect(/ficheAnalyticalKeys/.test('const c = ficheAnalyticalKeys("espece")')).toBe(true)

    // ⛔ Le terme du mode présentation : la LIAISON, pas la prop. Les trois mutations
    // plausibles — retrait pur, littéral, autre source — doivent toutes rougir.
    const M_PRESENT = /masquePresentation\s*=\s*\{\s*isPresenting\s*\}/
    expect(M_PRESENT.test('<SectionTOC catalogue={c} masquePresentation={isPresenting} />')).toBe(true)
    expect(M_PRESENT.test('<SectionTOC\n  catalogue={c}\n  masquePresentation={isPresenting}\n/>')).toBe(true)
    expect(M_PRESENT.test('<SectionTOC catalogue={c} />')).toBe(false)
    expect(M_PRESENT.test('<SectionTOC catalogue={c} masquePresentation={false} />')).toBe(false)
    expect(M_PRESENT.test('<SectionTOC catalogue={c} masquePresentation={autreChose} />')).toBe(false)

    expect(HOTES.length, 'les trois hôtes de D1, jamais moins').toBe(3)
  })
})
