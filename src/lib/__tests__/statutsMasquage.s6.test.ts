// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story `backlog-statuts-s6` (T6) — le **masquage** du bloc statuts de la fiche espèce.
 *
 * ⚠️ Ce que ces tests protègent : le masquage est une **composition d'AFFICHAGE**, jamais une
 * règle de sélection (décision D4). Un masque appliqué en amont de `classifyStatuts` pourrait
 * **minorer la menace** — cacher la liste qui dit `CR`, laisser afficher `LC` : la classe de
 * mensonge que C1 et C2 existent pour tuer. La seule exception est `gateListePreferee`, testée
 * dans `statutsConfig.test.ts`.
 */
import { describe, it, expect } from 'vitest'
import fs from 'node:fs'
import path from 'node:path'
import { construireBlocStatuts } from '@/lib/statutsBloc'
import { classifyStatuts } from '@/lib/especeStatuts'
import { resolveStatutsConfig } from '@/lib/statutsConfig'
import type { LigneStatut } from '@/lib/statutsNomenclature'

const ligne = (
  regroupement_type: string,
  cd_type_statut: string,
  cd_sig: string | null,
  code_statut: string,
  label_statut = code_statut
): LigneStatut => ({
  regroupement_type,
  cd_type_statut,
  cd_sig,
  code_statut,
  label_statut,
  lb_type_statut: `${regroupement_type} ${cd_type_statut}`,
  rq_statut: null,
  cd_doc: `${cd_type_statut}-${cd_sig}`,
  full_citation: 'UICN France. 2016. Liste rouge.',
  doc_url: null,
  niveau_admin: null,
})

const LIGNES = [
  ligne('Liste rouge', 'LRN', 'TERFXFR', 'LC'),
  ligne('Liste rouge', 'LRR', 'INSEER32', 'EN'),
  ligne('Liste rouge', 'LRE', 'EUROPE', 'VU'),
  ligne('Protection', 'PN', 'TERFXFR', 'Art. 2', 'Article 2'),
  ligne('ZNIEFF', 'ZDET', 'INSEED80', 'true'),
]

const nomsFamilles = (f: ReturnType<typeof construireBlocStatuts>): string[] =>
  f.map((x) => x.famille)

describe('construireBlocStatuts — masquage de FAMILLE (d)', () => {
  it('sans masque, le bloc est celui d’avant la story', () => {
    expect(nomsFamilles(construireBlocStatuts(LIGNES, []))).toEqual([
      'Liste rouge',
      'Protection',
      'ZNIEFF',
    ])
    expect(nomsFamilles(construireBlocStatuts(LIGNES, [], resolveStatutsConfig(undefined)))).toEqual([
      'Liste rouge',
      'Protection',
      'ZNIEFF',
    ])
  })

  it('une famille masquée disparaît, les autres gardent leur ordre', () => {
    const conf = resolveStatutsConfig({ fiche: { familles_masquees: ['Protection'] } })
    expect(nomsFamilles(construireBlocStatuts(LIGNES, [], conf))).toEqual(['Liste rouge', 'ZNIEFF'])
  })

  it('AC9 — zéro famille rendable ⇒ AUCUN bloc, jamais une card à titre et à vide', () => {
    // Mesuré : masquer la seule famille `Liste rouge` retire tout l'encart à 1 703 espèces
    // sur 2 641 (64,5 %) sur une base réelle. Ce n'est pas un cas d'école.
    const conf = resolveStatutsConfig({
      fiche: { familles_masquees: ['Liste rouge', 'Protection', 'ZNIEFF'] },
    })
    expect(construireBlocStatuts(LIGNES, [], conf)).toEqual([])
  })
})

describe('construireBlocStatuts — masquage de LISTE (c)', () => {
  it('une Liste rouge masquée retire ses lignes, et elles seules', () => {
    const conf = resolveStatutsConfig({ fiche: { listes_masquees: ['LRE|EUROPE'] } })
    const bloc = construireBlocStatuts(LIGNES, [], conf)
    const lr = bloc.find((f) => f.famille === 'Liste rouge')
    // ⚠️ L'ordre est celui de `ORDRE_PORTEES` (du plus local au plus global, S1), pas celui
    // du tableau d'entrée : régionale avant nationale. Le masquage ne le change pas.
    expect(lr?.lignes.map((l) => l.code)).toEqual(['EN', 'LC'])
  })

  it('masquer toutes les listes d’une espèce retire sa famille Liste rouge entière', () => {
    const conf = resolveStatutsConfig({
      fiche: { listes_masquees: ['LRN|TERFXFR', 'LRR|INSEER32', 'LRE|EUROPE'] },
    })
    expect(nomsFamilles(construireBlocStatuts(LIGNES, [], conf))).toEqual(['Protection', 'ZNIEFF'])
  })

  it('⚠️ le masque de LISTE ne touche QUE les familles Liste rouge', () => {
    // Une ligne de Protection porte elle aussi un `(cd_type_statut, cd_sig)` : si le filtre
    // était appliqué sans regarder la famille, masquer `PN|TERFXFR` viderait la Protection
    // depuis un contrôle intitulé « Listes rouges affichées ».
    const conf = resolveStatutsConfig({ fiche: { listes_masquees: ['PN|TERFXFR'] } })
    expect(nomsFamilles(construireBlocStatuts(LIGNES, [], conf))).toEqual([
      'Liste rouge',
      'Protection',
      'ZNIEFF',
    ])
  })

  it('la « pire » ligne est recalculée sur ce qui RESTE visible', () => {
    // Sinon le bloc mettrait en valeur une ligne qu'il n'affiche plus — ou aucune.
    const conf = resolveStatutsConfig({ fiche: { listes_masquees: ['LRR|INSEER32'] } })
    const lr = construireBlocStatuts(LIGNES, [], conf).find((f) => f.famille === 'Liste rouge')
    const pire = lr?.lignes.filter((l) => l.pire)
    expect(pire).toHaveLength(1)
    expect(pire?.[0].code).toBe('VU')
  })
})

describe('D4 — le masquage ne déplace JAMAIS la sélection', () => {
  const statuts = LIGNES.map((l) => ({
    cd_type_statut: l.cd_type_statut ?? '',
    code_statut: l.code_statut ?? '',
    label_statut: l.label_statut ?? '',
    cd_sig: l.cd_sig ?? null,
    lb_type_statut: l.lb_type_statut ?? '',
    regroupement_type: l.regroupement_type ?? null,
  }))

  /**
   * Le scénario de minoration, à l'état pur : la liste **retenue** par la sélection
   * (nationale, rang 0 de `PRIORITE_SELECTION_PORTEE`) porte le code le plus **grave**, et une
   * autre liste porte un code bénin. Si un masque entrait dans la sélection, cacher la
   * nationale ferait gagner le `LC` européen — « cacher la liste qui dit CR, laisser afficher
   * LC », c'est-à-dire le mensonge que C1 et C2 ont coûté deux stories à tuer.
   */
  const LIGNES_MINORATION = [
    ligne('Liste rouge', 'LRN', 'TERFXFR', 'CR'),
    ligne('Liste rouge', 'LRE', 'EUROPE', 'LC'),
  ]
  const statutsMinoration = LIGNES_MINORATION.map((l) => ({
    cd_type_statut: l.cd_type_statut ?? '',
    code_statut: l.code_statut ?? '',
    label_statut: l.label_statut ?? '',
    cd_sig: l.cd_sig ?? null,
    lb_type_statut: l.lb_type_statut ?? '',
    regroupement_type: l.regroupement_type ?? null,
  }))

  it('⛔ masquer la liste qui porte le code le plus GRAVE ne minore pas le verdict', () => {
    // ⚠️ **La version d'origine de ce test ne pouvait pas rougir** : elle ne construisait
    // AUCUNE configuration masquée — elle rappelait deux fois le comportement sans préférence.
    // Elle serait restée verte si quelqu'un avait ajouté un 4ᵉ paramètre `masques` à
    // `classifyStatuts` pour filtrer en amont, c'est-à-dire la minoration exacte que le fichier
    // déclare protéger. Relevé en revue adverse de S6.
    //
    const conf = resolveStatutsConfig({ fiche: { listes_masquees: ['LRN|TERFXFR'] } })

    // La fiche masque bien la ligne grave…
    const lr = construireBlocStatuts(LIGNES_MINORATION, [], conf).find(
      (f) => f.famille === 'Liste rouge'
    )
    expect(lr?.lignes.map((l) => l.code), 'la fiche doit bien masquer la ligne').toEqual(['LC'])

    // …et le verdict, lui, ne bouge PAS : la card et le badge disent toujours `CR`.
    const verdict = classifyStatuts(statutsMinoration, [], null)
    expect(
      verdict.lr?.code,
      'le masque a MINORÉ la menace (CR caché, LC affiché) — exactement ce que D4 interdit'
    ).toBe('CR')
    expect(verdict.lr?.cd_type_statut).toBe('LRN')
  })

  it('⛔ masquer la FAMILLE entière ne minore pas davantage', () => {
    const conf = resolveStatutsConfig({ fiche: { familles_masquees: ['Liste rouge'] } })
    expect(nomsFamilles(construireBlocStatuts(LIGNES_MINORATION, [], conf))).not.toContain(
      'Liste rouge'
    )
    expect(classifyStatuts(statutsMinoration, [], null).lr?.code).toBe('CR')
  })

  it('la conséquence ASSUMÉE : la pastille peut citer une ligne que la fiche masque', () => {
    // ⚠️ Consignée telle quelle dans la story et dans `docs/admin-config/statuts-config.md`. L'alternative — écarter les
    // lignes masquées avant la sélection — est le test ci-dessus, et elle coûte infiniment
    // plus cher. L'écran admin avertit à la place.
    expect(classifyStatuts(statuts, [], null).lr?.code).toBe('LC')
    expect(classifyStatuts(statuts, [], null).lr?.cd_type_statut).toBe('LRN')
  })

  it('⛔ la sélection ne connaît AUCUN prédicat de masquage (garde statique)', () => {
    // Un test de comportement est aveugle à un filtre ajouté DANS `especeStatuts.ts` : il
    // suffirait d'y importer `estListeMasquee` pour rouvrir la porte, et le fichier compile.
    // Le seul lieu légitime du masquage est `construireBlocStatuts`, en AVAL de la sélection.
    const selection = fs.readFileSync(
      path.join(__dirname, '..', 'especeStatuts.ts'),
      'utf8'
    )
    for (const interdit of ['estListeMasquee', 'estFamilleMasquee', 'listesMasquees', 'famillesMasquees']) {
      expect(
        selection,
        `\`especeStatuts.ts\` mentionne \`${interdit}\` : un masque est entré dans la SÉLECTION, ` +
          `ce qui permet de minorer la menace (D4 / INV-007 5ᵉ volet).`
      ).not.toContain(interdit)
    }
  })
})
