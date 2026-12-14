// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Filet de CARACTÉRISATION de `classifyStatuts` (story `backlog-statuts-s1`, AC2).
 *
 * ⚠️ **Ce fichier a été écrit et rendu VERT avant que `especeStatuts.ts` ne soit touché.**
 * C'est sa seule raison d'être. Le comportement de `classifyStatuts` n'était décrit nulle
 * part : il était *déduit* de ses consommateurs (catalogue, fiche espèce, fiche taxon, moteur
 * de filtres 17-5, cubes statuts). Un refactor de `lrPriority` sans filet aurait pu réordonner
 * les badges de **toutes** les fiches sans qu'un seul test existant ne rougisse — ceux-là
 * testent des scénarios *choisis*, pas la frontière.
 *
 * ⛔ **Ne pas « nettoyer » un cas d'ici parce qu'il ressemble à un cas d'`especeStatuts.test.ts`.**
 * La redondance est le mécanisme : ce fichier fige le comportement *avant* S1, l'autre teste les
 * intentions *de chaque story*. Ils divergeront le jour où quelqu'un changera une intention — et
 * c'est précisément ce jour-là qu'on veut être prévenu.
 *
 * La contrainte de la story est « **Zéro changement visible. C'est le but.** » : tout rouge ici
 * après le refactor S1 est une violation de la story, pas un test à mettre à jour.
 */
import { describe, it, expect } from 'vitest'
import { classifyStatuts, lrCategorieFromBdcRows } from '@/lib/especeStatuts'
import type { EspeceStatutBdc } from '@/types/fiche-espece'

const REGION = ['INSEER22', 'INSEER32', 'INSEED02', 'INSEED60', 'INSEED80']

function st(o: Partial<EspeceStatutBdc> = {}): EspeceStatutBdc {
  return {
    cd_type_statut: '',
    code_statut: '',
    label_statut: '',
    cd_sig: null,
    lb_type_statut: '',
    regroupement_type: null,
    ...o,
  }
}

/** Raccourci LR : type + code + `cd_sig` optionnel. */
const lr = (type: string, code: string, sig: string | null = null) =>
  st({ cd_type_statut: type, code_statut: code, cd_sig: sig, regroupement_type: 'Liste rouge' })

describe('caractérisation — la PORTÉE tranche avant la GRAVITÉ', () => {
  it('LRN LC bat LRR CR de la région courante', () => {
    expect(classifyStatuts([lr('LRR', 'CR', 'INSEER32'), lr('LRN', 'LC', 'TERFXFR')], REGION).lr?.code)
      .toBe('LC')
  })

  it('LRR région courante LC bat LRR autre région CR', () => {
    expect(classifyStatuts([lr('LRR', 'CR', 'INSEER99'), lr('LRR', 'LC', 'INSEER32')], REGION).lr?.code)
      .toBe('LC')
  })

  it('LRR (toute région) LC bat LRE CR et LRM CR', () => {
    const out = classifyStatuts(
      [lr('LRM', 'CR', 'WORLD'), lr('LRE', 'CR', 'EUROPE'), lr('LRR', 'LC', 'INSEER99')],
      REGION
    )
    expect(out.lr?.code).toBe('LC')
  })

  it("l'ordre du tableau d'entrée ne change RIEN (déterminisme vs ordre SQL)", () => {
    const lignes = [lr('LRM', 'CR', 'WORLD'), lr('LRN', 'VU', 'TERFXFR'), lr('LRR', 'EN', 'INSEER32')]
    const attendu = classifyStatuts(lignes, REGION).lr?.code
    expect(attendu).toBe('VU')
    expect(classifyStatuts([...lignes].reverse(), REGION).lr?.code).toBe('VU')
  })
})

describe('caractérisation — LRE et LRM sont DÉPARTAGÉES PAR LA GRAVITÉ SEULE', () => {
  /**
   * ⚠️ **Le cœur du filet, et la raison pour laquelle AC3 n'a pas été appliqué à la lettre.**
   * Les 4 couples ci-dessous sont les taxons OBSERVÉS d'une base réelle portant LRE et LRM divergents
   * sans aucune LRN ni LRR (mesuré le 2026-08-05, 752 taxons supranational-seul au total).
   * Donner à LRE une priorité devant LRM minorerait 2462 et 12336 ; l'inverse minorerait 3081.
   * Le tie-break par gravité est le seul ordre des trois qui ne minore jamais — c'est exactement
   * la classe de mensonge que C1 et C2 existent pour tuer, remontée d'un cran.
   */
  const CAS_MESURES: Array<{ cdRef: number; lre: string; lrm: string; attendu: string }> = [
    { cdRef: 2462, lre: 'LC', lrm: 'NT', attendu: 'NT' },
    { cdRef: 3081, lre: 'EN', lrm: 'LC', attendu: 'EN' },
    { cdRef: 12336, lre: 'NT', lrm: 'VU', attendu: 'VU' },
    { cdRef: 239529, lre: 'LC', lrm: 'DD', attendu: 'LC' },
  ]

  for (const { cdRef, lre, lrm, attendu } of CAS_MESURES) {
    it(`cd_ref ${cdRef} — LRE=${lre} + LRM=${lrm} ⇒ ${attendu} (le plus grave, jamais la portée)`, () => {
      const lignes = [lr('LRE', lre, 'EUROPE'), lr('LRM', lrm, 'WORLD')]
      expect(classifyStatuts(lignes, REGION).lr?.code).toBe(attendu)
      expect(classifyStatuts([...lignes].reverse(), REGION).lr?.code).toBe(attendu)
    })
  }

  it('aucun des 4 cas ne voit sa menace MINORÉE (garde de sens, pas de forme)', () => {
    const RANG = ['EX', 'EW', 'RE', 'CR*', 'CR', 'EN', 'VU', 'NT', 'LC', 'DD', 'NA', 'NE']
    for (const { lre, lrm } of CAS_MESURES) {
      const retenu = classifyStatuts([lr('LRE', lre, 'EUROPE'), lr('LRM', lrm, 'WORLD')], REGION).lr?.code
      const plusGrave = RANG.indexOf(lre) <= RANG.indexOf(lrm) ? lre : lrm
      expect(retenu).toBe(plusGrave)
    }
  })
})

describe('caractérisation — une ligne LR SANS code n’est jamais candidate', () => {
  it("une LRN à code vide ne prive pas la fiche de la LRR VU (régression C2)", () => {
    expect(classifyStatuts([lr('LRN', '', 'TERFXFR'), lr('LRR', 'VU', 'INSEER99')], REGION).lr?.code)
      .toBe('VU')
  })

  it('un code fait uniquement d’espaces est traité comme vide', () => {
    expect(classifyStatuts([lr('LRN', '   ', 'TERFXFR'), lr('LRM', 'EN', 'WORLD')], REGION).lr?.code)
      .toBe('EN')
  })

  it('aucune ligne LR codée ⇒ `lr` vaut null (pas une chaîne vide)', () => {
    expect(classifyStatuts([lr('LRN', '', 'TERFXFR')], REGION).lr).toBeNull()
  })
})

describe('caractérisation — over-match `regroupement_type` (D13)', () => {
  it('une « Liste rouge OSPAR » (hors LR%) ne masque pas la LRN', () => {
    const ospar = st({
      cd_type_statut: 'OSPAR',
      code_statut: 'CR',
      regroupement_type: 'Liste rouge OSPAR',
    })
    expect(classifyStatuts([ospar, lr('LRN', 'LC', 'TERFXFR')], REGION).lr?.code).toBe('LC')
  })

  it('une ligne LR reconnue par `regroupement_type` seul reste candidate si elle est seule', () => {
    const ospar = st({
      cd_type_statut: 'OSPAR',
      code_statut: 'EN',
      regroupement_type: 'Liste rouge OSPAR',
    })
    expect(classifyStatuts([ospar], REGION).lr?.code).toBe('EN')
  })

  /**
   * ⚠️ **Le trou que le filet d'origine ne pouvait pas voir.** Les deux cas ci-dessus opposent
   * une portée `inconnue` à une **LRN** — rang 0 des deux côtés du refactor, donc identiques
   * avant comme après. La seule paire où l'ancien et le nouveau `lrPriority` divergeaient est
   * `inconnue` × `LRE`/`LRM`, et elle n'était couverte nulle part : le filet était vert
   * pendant que la première forme de S1 minorait le badge.
   *
   * `isLR` admet **tout** `cd_type_statut` en `LR%` — pas seulement les quatre que `porteeLr`
   * sait nommer. Une Liste Rouge wallonne, belge ou franco-belge (Epic 20) tombe donc en
   * `inconnue` sur un tenant réel, et la base mesurée ne peut pas le montrer : ses quatre types SONT
   * les quatre nommés.
   */
  it('une Liste rouge locale non typée PLUS GRAVE n’est pas minorée par une LRM', () => {
    const wallonne = st({
      cd_type_statut: 'LRW',
      code_statut: 'EN',
      regroupement_type: 'Liste rouge',
    })
    expect(classifyStatuts([wallonne, lr('LRM', 'LC', 'WORLD')], REGION).lr?.code).toBe('EN')
    expect(classifyStatuts([wallonne, lr('LRE', 'LC', 'EUROPE')], REGION).lr?.code).toBe('EN')
  })

  it('… et dans l’autre sens, une LRM plus grave n’est pas masquée par la liste locale', () => {
    const wallonne = st({
      cd_type_statut: 'LRW',
      code_statut: 'LC',
      regroupement_type: 'Liste rouge',
    })
    expect(classifyStatuts([wallonne, lr('LRM', 'CR', 'WORLD')], REGION).lr?.code).toBe('CR')
  })
})

describe('caractérisation — protection et ZNIEFF (les deux autres badges)', () => {
  it('PN bat une convention internationale, quel que soit l’ordre', () => {
    const bonn = st({
      cd_type_statut: 'BONN',
      code_statut: 'IBO2',
      regroupement_type: 'Conventions internationales (protection)',
    })
    const pn = st({ cd_type_statut: 'PN', code_statut: 'Art. 3', regroupement_type: 'Protection' })
    expect(classifyStatuts([bonn, pn]).protection?.code).toBe('Art. 3')
    expect(classifyStatuts([pn, bonn]).protection?.code).toBe('Art. 3')
  })

  it('article le plus petit (le plus restrictif) gagne entre deux PN', () => {
    const a2 = st({ cd_type_statut: 'PN', code_statut: 'Art. 2', regroupement_type: 'Protection' })
    const a3 = st({ cd_type_statut: 'PN', code_statut: 'Art. 3', regroupement_type: 'Protection' })
    expect(classifyStatuts([a3, a2]).protection?.code).toBe('Art. 2')
  })

  /**
   * ⚠️ **Les deux ZDET portaient le MÊME `code_statut`** dans la première forme du filet :
   * l'assertion était vraie quelle que soit la ligne retenue — y compris si
   * `estSigRegionCourante` renvoyait toujours `false`, ou si le tri régional était supprimé.
   * C'était le seul cas couvrant la préférence régionale ZDET, c'est-à-dire précisément la
   * branche que T7bis a réécrite. Les codes sont désormais discriminants.
   */
  it('ZDET de la région courante bat une ZDET d’une autre région', () => {
    const ici = st({ cd_type_statut: 'ZDET', code_statut: 'D-ICI', cd_sig: 'INSEED80' })
    const ailleurs = st({ cd_type_statut: 'ZDET', code_statut: 'D-AILLEURS', cd_sig: 'INSEED99' })
    expect(classifyStatuts([ailleurs, ici], REGION).determinante?.code).toBe('D-ICI')
    expect(classifyStatuts([ici, ailleurs], REGION).determinante?.code).toBe('D-ICI')
  })

  it('les 3 badges sont indépendants : un trio LRN + PN + ZDET les remplit tous', () => {
    const out = classifyStatuts(
      [
        lr('LRN', 'VU', 'TERFXFR'),
        st({ cd_type_statut: 'PN', code_statut: 'Art. 2', regroupement_type: 'Protection' }),
        st({ cd_type_statut: 'ZDET', code_statut: 'D', cd_sig: 'INSEED80' }),
      ],
      REGION
    )
    expect([out.lr?.code, out.protection?.code, out.determinante?.code]).toEqual([
      'VU',
      'Art. 2',
      'D',
    ])
  })
})

describe('caractérisation — région vide = défaut NEUTRE', () => {
  it('sans région de référence, deux LRR sont départagées par la gravité seule', () => {
    expect(classifyStatuts([lr('LRR', 'LC', 'INSEER32'), lr('LRR', 'CR', 'INSEER99')], []).lr?.code)
      .toBe('CR')
  })

  it('sans région, une ZDET quelconque reste retenue (pas de préférence implicite)', () => {
    const z = st({ cd_type_statut: 'ZDET', code_statut: 'D', cd_sig: 'INSEED99' })
    expect(classifyStatuts([z], []).determinante?.code).toBe('D')
  })
})

describe('caractérisation — `lrCategorieFromBdcRows` (pilule de carte) suit classifyStatuts', () => {
  /**
   * ⚠️ **Le titre annonçait une équivalence entre DEUX fonctions ; l'assertion comparait à un
   * littéral.** Si la pilule et le badge divergeaient — le bug exact que C2 a mesuré à
   * 111 espèces, et que tout ce lot existe pour tuer — ce test restait vert tant que la pilule
   * rendait `'LC'`. On compare désormais les deux sorties entre elles, sur plusieurs jeux
   * dont ceux qui ont mordu en C1/C2.
   */
  it('délègue : mêmes lignes ⇒ même code que la fiche', () => {
    const jeux: EspeceStatutBdc[][] = [
      [lr('LRM', 'CR', 'WORLD'), lr('LRN', 'LC', 'TERFXFR')],
      // Deux codes de MÊME portée : c'est le tie-break de gravité qui départage (C1/D25).
      [lr('LRN', 'LC', 'TERFXFR'), lr('LRN', 'VU', 'TERFXFR')],
      // LRN à code vide + LRR codée : la régression C2 elle-même.
      [lr('LRN', '', 'TERFXFR'), lr('LRR', 'VU', 'INSEER32')],
      // Liste rouge locale non typée, plus grave qu'une LRM.
      [lr('LRW', 'EN', 'BE'), lr('LRM', 'LC', 'WORLD')],
      // Une seule ligne, et aucune ligne du tout.
      [lr('LRE', 'NT', 'EUROPE')],
      [],
    ]
    for (const lignes of jeux) {
      expect(lrCategorieFromBdcRows(lignes, REGION)).toBe(
        classifyStatuts(lignes, REGION).lr?.code ?? null
      )
    }
  })

  it('liste vide / null ⇒ null (card sans pilule)', () => {
    expect(lrCategorieFromBdcRows([], REGION)).toBeNull()
    expect(lrCategorieFromBdcRows(null, REGION)).toBeNull()
  })
})
