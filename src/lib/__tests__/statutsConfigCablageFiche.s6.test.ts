// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story `backlog-statuts-s6` — **garde statique de câblage** de la composition des statuts
 * jusqu'aux deux consommateurs de la fiche ESPÈCE.
 *
 * ⚠️ **Cette garde a été écrite en revue adverse, sur une mutation qui a réellement passé.**
 * La story avait câblé la chaîne `/especes` (5 maillons, `statutsCarteCablage.s6.test.ts`) et
 * laissé celle de la fiche — **plus longue, six maillons** — sans aucun gardien. Mutation
 * mesurée le 2026-08-05 : retirer `statutsConfig={statutsConfig}` de `FicheEspeceContent`
 * laisse **674 tests verts sur 49 fichiers**, la fiche parfaitement normale, et **trois des
 * quatre réglages de la story inertes** — (b) le badge de la fiche, (c) les Listes rouges
 * masquées, (d) les familles masquées. Rien ne casse : chaque maillon a un défaut
 * (`statutsConfig?`), et l'absence retombe sur le statu quo.
 *
 * ⚠️ **Pourquoi statique et pas un test de rendu.** Le maillon perdu ne produit ni erreur ni
 * différence de forme : la fiche affiche *tous* ses statuts, ce qui est exactement l'écran
 * d'avant la story. Un test de rendu ne peut le voir qu'en montant la chaîne ENTIÈRE depuis
 * `page.tsx` — un Server Component qui lit `pool`. Même figure que `maxZoomCablage2615.test.ts`
 * et que la garde jumelle de la pastille.
 *
 * ⚠️ Le découpage des commentaires est **partagé** (`src/test/stripComments`) : une copie
 * locale rouvrirait l'angle mort mesuré sur INV-003.
 */
import { describe, it, expect } from 'vitest'
import fs from 'node:fs'
import path from 'node:path'
import { stripComments } from '@/test/stripComments'

const REPO_ROOT = path.resolve(__dirname, '../../..')
const lire = (rel: string): string =>
  stripComments(fs.readFileSync(path.join(REPO_ROOT, rel), 'utf8'))

/**
 * Les maillons intermédiaires : chacun doit **recevoir** la prop et la **repasser**.
 *
 * ⚠️ Le test compte les occurrences, il ne se contente pas de `toContain` : un fichier qui
 * déclare la prop dans son type sans jamais la transmettre contiendrait quand même le mot.
 * C'est la faute exacte qu'on cherche — déclarée, typée, et jamais passée.
 */
const MAILLONS = [
  'src/app/espece/[cd_ref]/EspecePageClient.tsx',
  'src/components/fiche-taxon/FicheTaxon.tsx',
  'src/components/fiche-taxon/FicheEspeceContent.tsx',
  'src/components/fiche-taxon/FicheEspeceExplorable.tsx',
] as const

describe('S6 — la composition des statuts atteint la fiche espèce, maillon par maillon', () => {
  it('la page résout la clé SERVEUR et la passe au client', () => {
    const page = lire('src/app/espece/[cd_ref]/page.tsx')
    expect(page).toContain('resolveStatutsConfig')
    expect(page).toContain('statutsConfig={statutsConfig}')
  })

  it.each(MAILLONS)('%s reçoit la prop ET la repasse', (rel) => {
    const src = lire(rel)
    const occurrences = (src.match(/\bstatutsConfig\b/g) ?? []).length
    expect(
      src,
      `${rel} ne transmet plus \`statutsConfig\` : la fiche retombera sur le statu quo ` +
        `(tous les statuts visibles, aucune préférence) sans qu'aucun test ne rougisse.`
    ).toContain('statutsConfig={statutsConfig}')
    // Déclaration (type + destructuration) + passage : au moins trois mentions. Un fichier
    // qui se contente de déclarer la prop en aurait deux.
    expect(occurrences, `${rel} mentionne \`statutsConfig\` sans le transmettre`).toBeGreaterThanOrEqual(3)
  })

  /**
   * ⚠️ **L'encart consolidé `EspeceStatutsBar` a été RETIRÉ** (décision PO du 2026-08-06 :
   * il rendait, juste au-dessus du bloc « Détail des statuts », trois badges qui ne disaient
   * rien que le tableau ne dise mieux). S6 verrouillait ici « les DEUX consommateurs du
   * binding reçoivent `statutsConfig` » ; il n'en reste **qu'un**, `BlocStatutsEspece`.
   *
   * ⛔ **La garde S'INVERSE plutôt que de disparaître, et c'est le point de la story.** Ce
   * qu'il faut désormais tenir est le RETRAIT : `EspeceStatutsBar` était monté sans condition,
   * donc son retour ne ferait rougir aucun test de rendu — il suffirait d'un copier-coller
   * depuis `git log` pour rétablir l'encart en silence. Même figure que le retrait de la ligne
   * d'en-tête de portée dans `statutsCarteCablage.s6.test.ts`.
   *
   * ⚠️ Le versant « la préférence atteint la sélection » n'est PAS perdu avec le badge : il est
   * tenu par `statutsPreferenceCablage.test.ts`, qui scanne les six portes de `classifyStatuts`
   * et consorts dans tout `src/**`.
   */
  it('l’UNIQUE consommateur du binding la reçoit (bloc détaillé)', () => {
    const binding = lire('src/components/fiche-taxon/FicheCrossFilterBinding.tsx')
    // `BlocStatutsEspece` lit les MASQUES (réglages c/d). Il est muet s'il ne la reçoit pas,
    // et sa surface retomberait sur le statu quo sans qu'aucun rendu ne change — INV-007.
    const bloc = binding.match(/<BlocStatutsEspece\b[^>]*>/g) ?? []
    expect(bloc.length, 'BlocStatutsEspece doit être monté').toBeGreaterThan(0)
    for (const m of bloc) {
      expect(m, `ce montage ignore la composition tenant : ${m}`).toContain('statutsConfig=')
    }
  })

  it('⛔ l’encart consolidé n’est PLUS monté par le binding', () => {
    const binding = lire('src/components/fiche-taxon/FicheCrossFilterBinding.tsx')
    expect(
      binding,
      'l’encart `EspeceStatutsBar` est revenu dans le binding : il double le bloc ' +
        '« Détail des statuts » juste au-dessus de lui (retrait PO du 2026-08-06).'
    ).not.toContain('EspeceStatutsBar')
    expect(binding).not.toContain('fiche.statutLr')
  })

  it('⛔ aucun badge consolidé ne renaît dans la section identité', () => {
    // Le fichier ne garde que les cartes de TITRE (`EspeceTitreCard`/`TaxonTitreCard`). Un
    // `classifyStatuts` qui y réapparaîtrait signerait la reconstitution du badge sur place —
    // là où le scan du binding, lui, ne verrait rien.
    const identite = lire('src/components/fiche-taxon/sections/EspeceIdentite.tsx')
    expect(identite).not.toContain('classifyStatuts')
    expect(identite).not.toContain('EspeceStatutsBar')
  })

  it('le scan MORD réellement (contrôle anti-tautologie)', () => {
    // Faute n°1 — le montage sans composition.
    const faute = '<EspeceStatutsBar statuts={s} />\n<BlocStatutsEspece statuts={s} statutsConfig={c} />'
    const bloc = faute.match(/<BlocStatutsEspece\b[^>]*>/g) ?? []
    expect(bloc.filter((m) => m.includes('statutsConfig='))).toHaveLength(1)
  })

  /**
   * Contrôle anti-tautologie des gardes de RETRAIT, et il porte sur le seul endroit où elles
   * peuvent basculer en faux vert.
   *
   * ⚠️ **Une version antérieure de ce contrôle était décorative** : elle affirmait
   * `expect(faute).toContain('EspeceStatutsBar')` sur un littéral défini deux lignes plus haut
   * — vrai par construction, quel que soit l'état du code de production, et n'exerçant AUCUN
   * des deux mécanismes dont dépendent les gardes. Relevé en revue adverse du retrait.
   *
   * Les gardes de retrait tiennent à une propriété non énoncée par leur `expect` : `lire()`
   * passe par `stripComments`, et il le FAUT — les deux fichiers scannés portent
   * `EspeceStatutsBar`, `fiche.statutLr` et `classifyStatuts` **dans leurs pierres tombales**.
   * On fige donc la discrimination CODE ⇄ COMMENTAIRE, dans les deux sens : une pierre tombale
   * ne doit pas déclencher la garde (faux positif ⇒ garde désactivée par lassitude), un vrai
   * montage doit la déclencher (faux négatif ⇒ l'encart revient en silence).
   */
  it('les gardes de RETRAIT distinguent le code de la pierre tombale (contrôle anti-tautologie)', () => {
    const pierreTombale = [
      '/* ⛔ Le case `fiche.statutLr` a été RETIRÉ : il montait `EspeceStatutsBar`,',
      ' * une card de trois badges consolidés. */',
      "case 'fiche.statutsDetail':",
    ].join('\n')
    const retour = "case 'fiche.statutLr':\n  return <EspeceStatutsBar statuts={s} />"

    // Le prédicat EXACT des gardes ci-dessus, appliqué aux deux textes.
    const mord = (src: string) => stripComments(src).includes('EspeceStatutsBar')

    expect(mord(pierreTombale), 'la garde mordrait sur sa propre pierre tombale').toBe(false)
    expect(mord(retour), 'la garde laisserait revenir l’encart').toBe(true)
  })
})
