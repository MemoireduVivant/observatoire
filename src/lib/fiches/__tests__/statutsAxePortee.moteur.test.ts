// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Ce que S2 AJOUTE au moteur de filtres (story `backlog-statuts-s2`) : filtrage par clé de
 * portée (AC1), sentinelle « sans statut Liste Rouge » (AC6), gardes de matrice (AC7) et
 * d'énumération d'axes (AC2).
 *
 * Le filet de NON-RÉGRESSION du comportement d'avant vit dans
 * `statutsAxePortee.noRegression.test.ts` ; le vocabulaire pur dans
 * `src/lib/__tests__/statutsAxePortee.test.ts`.
 */
import { describe, it, expect } from 'vitest'

import { filterRows, makeStatutAccessors } from '../selectors'
import type { ObservationFiltrableRow, StatutEspece } from '../observationsFiltrablesQuery'
import { EMPTY_FICHE_FILTERS } from '../filterEngine'
import type { FicheFilterState } from '../types'
import { ficheChipDetails, FICHE_STAT_AXIS_NATURE, type FicheChipAxis } from '../ficheChipAxes'
import { FICHE_PARITY_CONTRACT } from '../ficheParityContract'
import { STATS_REGISTRY } from '@/lib/statsRegistry'
import { CLE_SANS_STATUT_LR, PORTEES_LR } from '@/lib/statutsNomenclature'
import { ficheListeRougeHighlightValue, ficheListeRougeCategories } from '../ficheChartAdapters'
import { parseFicheShareState } from '../ficheShareState'

function obs(cd_ref: string): ObservationFiltrableRow {
  return {
    type_territoire: 'com',
    code_zone: '80001',
    nom_zone: 'Abbeville',
    an_obs: 2020,
    mois_obs: 6,
    nb_obs: 1,
    cd_ref,
    cd_ref_sp: cd_ref,
    nom_valide: null,
    nom_vern: null,
    group1_inpn: null,
    group2_inpn: 'Oiseaux',
    ordre: null,
    famille: null,
    classe: null,
    phylum: null,
    regne: null,
  }
}

function etat(over: Partial<FicheFilterState>): FicheFilterState {
  return { ...EMPTY_FICHE_FILTERS, ...over }
}

// ---------------------------------------------------------------------------
// AC1 — le moteur filtre sur la PORTÉE, pas seulement sur la catégorie
// ---------------------------------------------------------------------------

describe('AC1 — filtrage par clé de portée', () => {
  /**
   * Le cas que la story décrit : une espèce `LC` au niveau national et `VU` en région. Ici
   * `classifyStatuts` a retenu la ligne NATIONALE (`LC`) pour l'espèce 2 ; l'espèce 1 est `VU`
   * nationale, l'espèce 3 `VU` régionale.
   */
  const STATUTS: Record<string, StatutEspece> = {
    '1': { lrCode: 'VU', lrTypeStatut: 'LRN', lrCdSig: 'TERFXFR', protege: false, znieff: false },
    '2': { lrCode: 'LC', lrTypeStatut: 'LRN', lrCdSig: 'TERFXFR', protege: false, znieff: false },
    '3': { lrCode: 'VU', lrTypeStatut: 'LRR', lrCdSig: 'INSEER32', protege: false, znieff: false },
  }
  const ROWS = [obs('1'), obs('2'), obs('3')]
  const acc = makeStatutAccessors(STATUTS)

  const retenues = (state: FicheFilterState): string[] =>
    filterRows(ROWS, state, { listeRougeAccessor: acc.listeRouge })
      .map((r) => r.cd_ref!)
      .sort()

  it('l’accesseur rend une CLÉ D’IDENTITÉ, pas un code nu', () => {
    expect(acc.listeRouge(ROWS[0])).toBe('LRN|TERFXFR|VU')
    expect(acc.listeRouge(ROWS[2])).toBe('LRR|INSEER32|VU')
  })

  it('un filtre « toutes portées » retient les DEUX « VU » (comportement d’avant S2)', () => {
    expect(retenues(etat({ listeRouge: ['VU'] }))).toEqual(['1', '3'])
  })

  it('un filtre qui NOMME sa portée ne retient qu’elle', () => {
    expect(retenues(etat({ listeRouge: ['LRN|TERFXFR|VU'] }))).toEqual(['1'])
    expect(retenues(etat({ listeRouge: ['LRR|INSEER32|VU'] }))).toEqual(['3'])
  })

  it('OR intra-axe entre deux portées d’une même catégorie', () => {
    expect(retenues(etat({ listeRouge: ['LRN|TERFXFR|VU', 'LRR|INSEER32|VU'] }))).toEqual(['1', '3'])
  })

  /**
   * ⚠️ Sans portée transportée jusqu'ici, la clé de la ligne retomberait en forme courte et
   * TOUT filtre nommant une portée deviendrait muet — zéro espèce, aucune erreur. C'est le
   * maillon que le câblage serveur → payload → accesseur peut casser sans rien casser de visible.
   */
  it('un feed SANS portée (fixture / tenant en retard) retombe en « toutes portées », jamais en vide', () => {
    const sansPortee = makeStatutAccessors({ '1': { lrCode: 'VU', protege: false, znieff: false } })
    expect(sansPortee.listeRouge(ROWS[0])).toBe('VU')
    const out = filterRows([ROWS[0]], etat({ listeRouge: ['VU'] }), {
      listeRougeAccessor: sansPortee.listeRouge,
    })
    expect(out).toHaveLength(1)
  })

  it('`listeRougeCategorie` projette la clé sur sa seule catégorie (barre de filtres, présence d’axe)', () => {
    expect(acc.listeRougeCategorie(ROWS[0])).toBe('VU')
    expect(acc.listeRougeCategorie(ROWS[2])).toBe('VU')
  })
})

// ---------------------------------------------------------------------------
// AC5 — le chip nomme la portée qu'il filtre
// ---------------------------------------------------------------------------

describe('AC5 — le chip dit sa portée', () => {
  const idName = (c: string) => c

  it('filtre à portée nommée ⇒ « Vulnérable · Nationale »', () => {
    const d = ficheChipDetails('listesRouges', etat({ listeRouge: ['LRN|TERFXFR|VU'] }), idName)
    expect(d.find((x) => x.filterKey === 'listeRouge')?.display).toBe('Vulnérable · Nationale')
  })

  it('la région de référence distingue « Régionale » de « Régionale (autre région) »', () => {
    const filtre = etat({ listeRouge: ['LRR|INSEER22|VU'] })
    const avecRegion = ficheChipDetails('listesRouges', filtre, idName, ['INSEER32'])
    expect(avecRegion.find((x) => x.filterKey === 'listeRouge')?.display).toBe(
      'Vulnérable · Régionale (autre région)',
    )
  })

  /**
   * ⚠️ Le point qui compte : sans région connue, `porteeLr` classe TOUTE LRR en
   * `'regionale-autre'`. Affirmer « autre région » sur la Liste Rouge du tenant lui-même serait
   * une affirmation FAUSSE produite par une absence d'information — et l'écran resterait
   * plausible. Le libellé reste donc neutre.
   */
  it('sans région de référence, le libellé reste NEUTRE plutôt que faux', () => {
    const d = ficheChipDetails('listesRouges', etat({ listeRouge: ['LRR|INSEER32|VU'] }), idName)
    expect(d.find((x) => x.filterKey === 'listeRouge')?.display).toBe('Vulnérable · Régionale')
  })

  it('aucune portée contrainte ⇒ « toutes portées », jamais une catégorie nue', () => {
    const d = ficheChipDetails('listesRouges', etat({ listeRouge: ['VU'] }), idName)
    expect(d.find((x) => x.filterKey === 'listeRouge')?.display).toBe('Vulnérable · toutes portées')
  })
})

// ---------------------------------------------------------------------------
// AC6 — la sentinelle « sans statut Liste Rouge »
// ---------------------------------------------------------------------------

describe('AC6 — « sans statut Liste Rouge » est une valeur d’axe, pas un `null`', () => {
  const STATUTS: Record<string, StatutEspece> = {
    '1': { lrCode: 'VU', lrTypeStatut: 'LRN', lrCdSig: 'TERFXFR', protege: false, znieff: false },
    '2': { lrCode: 'LC', lrTypeStatut: 'LRN', lrCdSig: 'TERFXFR', protege: false, znieff: false },
    '3': { lrCode: null, protege: false, znieff: false },
  }
  // L'espèce 4 n'a AUCUNE entrée dans le lookup — cas distinct de « entrée sans code LR ».
  const ROWS = [obs('1'), obs('2'), obs('3'), obs('4')]
  const acc = makeStatutAccessors(STATUTS)

  const retenues = (state: FicheFilterState): string[] =>
    filterRows(ROWS, state, { listeRougeAccessor: acc.listeRouge })
      .map((r) => r.cd_ref!)
      .sort()

  /**
   * ⚠️ **Les deux moitiés DOIVENT rester dans la même assertion.** Séparées, la régression
   * passe : un `null` réintroduit dans l'accesseur laisse la première moitié verte (le total non
   * filtré ne bouge pas — l'axe n'est pas consulté) tandis que la seconde devient silencieusement
   * fausse (le filtre « sans statut » ne retient plus rien). C'est précisément la forme de panne
   * que la story nomme : le décompte ne crie pas, il diminue.
   */
  it('sans chip : total INCHANGÉ — avec chip « sans statut » : le COMPLÉMENT des évaluées', () => {
    // Moitié 1 — l'axe non contraint ne retire aucune ligne (garde A.8).
    expect(retenues(etat({}))).toEqual(['1', '2', '3', '4'])

    // Moitié 2 — le complément exact : ni 1 ni 2 (évaluées), 3 et 4 (non évaluées).
    expect(retenues(etat({ listeRouge: [CLE_SANS_STATUT_LR] }))).toEqual(['3', '4'])

    // …et les deux ensembles partitionnent bien le total (aucune espèce perdue ni comptée deux fois).
    const evaluees = retenues(etat({ listeRouge: ['VU', 'LC'] }))
    expect(evaluees).toEqual(['1', '2'])
    expect([...evaluees, ...retenues(etat({ listeRouge: [CLE_SANS_STATUT_LR] }))].sort()).toEqual(
      retenues(etat({})),
    )
  })

  it('l’accesseur ne rend JAMAIS `null` (une valeur d’axe, toujours)', () => {
    expect(acc.listeRouge(obs('3'))).toBe(CLE_SANS_STATUT_LR)
    expect(acc.listeRouge(obs('4'))).toBe(CLE_SANS_STATUT_LR)
  })

  it('mais `listeRougeCategorie` rend bien `null` (une non-évaluée n’est pas une option de domaine)', () => {
    expect(acc.listeRougeCategorie(obs('3'))).toBeNull()
  })

  it('un filtre de catégorie ne ramasse PAS les non évaluées', () => {
    expect(retenues(etat({ listeRouge: ['VU'] }))).toEqual(['1'])
  })
})

// ---------------------------------------------------------------------------
// AC7 — garde auto-découvrante : toute stat de statut a sa ligne dans la matrice
// ---------------------------------------------------------------------------

/** Filtres TERRITOIRE qui expriment une dimension de statut (vocabulaire `affectedByFilters`). */
const FILTRES_STATUT = ['selectedRedListCategory', 'selectedStatutReglementaire']

/** Toute stat du registre qui déclare une dimension de statut, promue à la fiche ou non. */
function clesStatut(registry: typeof STATS_REGISTRY): string[] {
  return registry
    .filter((s) => (s.affectedByFilters ?? []).some((f) => FILTRES_STATUT.includes(f)))
    .map((s) => s.key)
}

/** Les clés du registre TERRITOIRE effectivement promues à la fiche avec un chip. */
function clesFicheAvecChip(registry: typeof STATS_REGISTRY): string[] {
  return registry
    .filter((s) => {
      const parity = FICHE_PARITY_CONTRACT[s.key]
      if (!parity || parity.chip === 'na') return false
      return (s.affectedByFilters ?? []).some((f) => FILTRES_STATUT.includes(f))
    })
    .map((s) => s.key)
}

/**
 * Stats de statut **non promues à la fiche** — donc légitimement hors de la matrice de chips.
 *
 * ⚠️ **Cette liste existe parce qu'elle est le TROU de la garde ci-dessous.** `clesFicheAvecChip`
 * commence par exiger une entrée dans `FICHE_PARITY_CONTRACT` : une stat de statut ajoutée SANS
 * contrat de parité n'est donc pas « exemptée », elle est **invisible** — et retomberait dans le
 * mode de panne muet qu'AC7 nomme, par la porte que la garde n'a pas fermée. La geler ici rend
 * bruyante toute nouvelle venue : soit elle rejoint le contrat de parité (et la garde AC7 la
 * prend), soit son absence est un choix explicite qu'on écrit dans cette liste.
 */
const STATS_STATUT_HORS_FICHE = [
  'accumulationCurve',
  'cartePointages',
  'kpiCards',
  'listeEspeces',
  'listePatrimoniale',
  'marimekkoGroupesStatuts',
  'networkGalaxie',
  'parallelCoordFamilles',
  'treeTaxo',
]

describe('AC7 — aucune stat de statut ne peut entrer sans sa ligne de matrice', () => {
  /**
   * ⚠️ Le mode de panne visé est MUET : une stat promue à la fiche mais absente de
   * `FICHE_STAT_AXIS_NATURE` ne subit ni ne possède aucun axe — elle n'affiche pas de chip, ne se
   * laisse pas retirer, et rien ne casse. Même silhouette que « la 5ᵉ représentation sans son
   * gate ». La garde est AUTO-DÉCOUVRANTE : elle mord sur une clé qui n'existe pas encore, là où
   * une liste surveillée écrite à la main serait aveugle.
   */
  it('toute stat de statut promue à la fiche a une entrée dans `FICHE_STAT_AXIS_NATURE`', () => {
    const manquantes = clesFicheAvecChip(STATS_REGISTRY).filter((k) => !FICHE_STAT_AXIS_NATURE[k])
    expect(manquantes).toEqual([])
  })

  it('la garde couvre un ensemble NON VIDE (sinon elle serait verte pour rien)', () => {
    expect(clesFicheAvecChip(STATS_REGISTRY).length).toBeGreaterThanOrEqual(20)
  })

  /**
   * ⚠️ **Ferme le trou du prédicat lui-même.** Sans cette assertion, une stat de statut ajoutée
   * sans ligne dans `FICHE_PARITY_CONTRACT` échappe à la garde ci-dessus sans rien rougir : elle
   * n'est pas « hors périmètre », elle est **non vue**. Le partage exhaustif entre « promue avec
   * chip » et « explicitement hors fiche » est ce qui rend l'énumération réellement close.
   */
  it('aucune stat de statut n’échappe à la garde par absence de contrat de parité', () => {
    const vues = new Set(clesFicheAvecChip(STATS_REGISTRY))
    const horsGarde = clesStatut(STATS_REGISTRY)
      .filter((k) => !vues.has(k))
      .sort()
    expect(horsGarde).toEqual([...STATS_STATUT_HORS_FICHE].sort())
  })

  /**
   * Contrôle ANTI-TAUTOLOGIE : on rejoue le prédicat sur un registre qui contient une stat de
   * conservation promue à la fiche SANS ligne de matrice. S'il ne la voit pas, la garde
   * ci-dessus est décorative.
   */
  it('… et elle ROUGIT sur une stat de conservation ajoutée sans sa ligne', () => {
    const intruse = {
      ...STATS_REGISTRY[0],
      key: '__stat_conservation_sans_ligne__',
      affectedByFilters: ['selectedRedListCategory'],
    } as (typeof STATS_REGISTRY)[number]
    // On la déclare promue à la fiche, comme le ferait l'auteur d'une vraie story.
    const contratOriginal = FICHE_PARITY_CONTRACT[intruse.key]
    FICHE_PARITY_CONTRACT[intruse.key] = {
      drilldown: 'parity',
      chip: 'parity',
      adminExpose: 'parity',
      chartMenu: 'parity',
    }
    try {
      const manquantes = clesFicheAvecChip([...STATS_REGISTRY, intruse]).filter(
        (k) => !FICHE_STAT_AXIS_NATURE[k],
      )
      expect(manquantes).toEqual(['__stat_conservation_sans_ligne__'])
    } finally {
      if (contratOriginal === undefined) delete FICHE_PARITY_CONTRACT[intruse.key]
      else FICHE_PARITY_CONTRACT[intruse.key] = contratOriginal
    }
  })
})

// ---------------------------------------------------------------------------
// Garde statique — l'accesseur-CLÉ n'a qu'un consommateur légitime : le moteur
// ---------------------------------------------------------------------------

describe('garde statique — `listeRouge` (clé) vs `listeRougeCategorie` (projection)', () => {
  const FICHIERS = [
    'src/components/fiche-taxon/FicheCrossFilterBinding.tsx',
    'src/components/fiche-taxon/FicheTaxonCrossFilterBinding.tsx',
    'src/components/fiche-taxon/FicheTaxonSupraExplorable.tsx',
  ]

  /** Occurrences de `<obj>.listeRouge` (et pas `…Categorie`) hors ligne `listeRougeAccessor:`. */
  function usagesIllegitimes(source: string): string[] {
    return source
      .split('\n')
      .filter((l) => /statutAccessors\.listeRouge\b(?!Categorie)/.test(l))
      .filter((l) => !l.includes('listeRougeAccessor'))
      .map((l) => l.trim())
  }

  /**
   * ⚠️ **Le mode de panne que cette garde rend bruyant est autrement INVISIBLE EN CI.** Rebrancher
   * un domaine de filtre ou `availableAxes` sur l'accesseur-CLÉ passe toutes les fixtures sans
   * portée (les deux accesseurs y rendent la même chose) — et casse en production, chez le seul
   * type de tenant qui remonte la portée : la barre offrirait « VU » autant de fois qu'il y a de
   * Listes Rouges, sans rien qui distingue les options, et l'axe apparaîtrait là où il était
   * masqué. C'est exactement la silhouette d'une faute qu'un test comportemental ne peut pas voir,
   * parce que sa fixture est plus pauvre que la donnée réelle.
   *
   * Ce n'est PAS un invariant de registre : la faute dégrade une liste d'options, elle ne ment pas
   * sur un décompte et ne casse pas un tenant. Le bruit local suffit — et c'est précisément ce que
   * la barre d'admission demande de préférer.
   */
  it.each(FICHIERS)('%s : la clé ne sert QUE d’accesseur de moteur', async (chemin) => {
    const { readFileSync } = await import('node:fs')
    const src = readFileSync(chemin, 'utf8')
    expect(usagesIllegitimes(src)).toEqual([])
  })

  it('… et la garde ROUGIT sur le geste qu’elle interdit (contrôle anti-tautologie)', () => {
    const mutant = `  const lrHasDomain = availableAxes(rows, ['lr'], { lr: statutAccessors.listeRouge }).length > 0`
    expect(usagesIllegitimes(mutant)).toHaveLength(1)
    // …et elle laisse passer la forme correcte.
    expect(usagesIllegitimes(mutant.replace('listeRouge }', 'listeRougeCategorie }'))).toEqual([])
  })
})

// ---------------------------------------------------------------------------
// AC2 — ⛔ pas un axe par portée
// ---------------------------------------------------------------------------

describe('AC2 — la portée vit dans la VALEUR, jamais dans le nom de l’axe', () => {
  const axesDeclares = new Set<string>()
  for (const nature of Object.values(FICHE_STAT_AXIS_NATURE)) {
    for (const axe of Object.keys(nature)) axesDeclares.add(axe)
  }

  /**
   * ⚠️ Un axe par portée ferait exploser la matrice en colonnes — et surtout, l'énumération
   * d'axes deviendrait **tenant-dépendante** : une base réelle porte deux Listes Rouges régionales, une
   * base belge en porterait d'autres. Un axe qui n'existe que chez certains tenants est une porte
   * à échecs muets (la matrice ne le déclare pas ⇒ pas de chip ⇒ filtre invisible).
   */
  it('un SEUL axe de Liste Rouge, quel que soit le nombre de portées du tenant', () => {
    const axesLr = [...axesDeclares].filter((a) => a.toLowerCase().includes('listerouge'))
    expect(axesLr).toEqual(['listeRouge'])
  })

  it('aucun nom d’axe ne porte le nom d’une portée', () => {
    const suspects = [...axesDeclares].filter((axe) =>
      PORTEES_LR.some((p) => axe.toLowerCase().includes(p.replace('-', ''))),
    )
    expect(suspects).toEqual([])
  })

  it('l’énumération d’axes reste FERMÉE (les 8 connus, pas un de plus)', () => {
    const attendus: FicheChipAxis[] = [
      'geographic',
      'temporal',
      'annee',
      'anneeSelect',
      'taxo',
      'groupe',
      'listeRouge',
      'statutReglementaire',
    ]
    expect([...axesDeclares].sort()).toEqual([...attendus].sort())
  })
})

// ---------------------------------------------------------------------------
// Revue de code S2 — la sentinelle n'est PAS une catégorie grisable
// ---------------------------------------------------------------------------

describe('surlignage — la sentinelle « sans statut LR » est écartée, jamais relayée', () => {
  /**
   * ⚠️ Mode de panne visé, et il est ATTEIGNABLE AUJOURD'HUI (`?lr=aucun` est volontairement
   * admis par `parseFicheShareState`) : relayée telle quelle, la sentinelle laissait
   * `activeValue` non nul avec une valeur qu'aucune barre ne porte ⇒ `isHighlighting === true`
   * ⇒ **toutes** les catégories grisées, y compris celle que le visiteur regarde. Rien ne casse,
   * aucune erreur : le pire bug de surlignage, par la porte que la projection n'avait pas fermée.
   */
  it('seule ⇒ `null` (couleurs normales), jamais une valeur active introuvable', () => {
    expect(ficheListeRougeHighlightValue(CLE_SANS_STATUT_LR)).toBeNull()
    expect(ficheListeRougeHighlightValue([CLE_SANS_STATUT_LR])).toBeNull()
    expect(ficheListeRougeCategories(CLE_SANS_STATUT_LR)).toBeNull()
    expect(ficheListeRougeCategories([CLE_SANS_STATUT_LR])).toBeNull()
  })

  it('mêlée à de vraies catégories ⇒ elle seule disparaît', () => {
    expect(ficheListeRougeHighlightValue([CLE_SANS_STATUT_LR, 'VU'])).toEqual(['Vulnérable'])
    expect(ficheListeRougeCategories(['VU', CLE_SANS_STATUT_LR, 'LRN|TERFXFR|EN'])).toEqual([
      'VU',
      'EN',
    ])
  })

  it('les vraies clés restent projetées, et l’idempotence sur un libellé tient', () => {
    expect(ficheListeRougeHighlightValue('LRN|TERFXFR|VU')).toBe('Vulnérable')
    expect(ficheListeRougeHighlightValue('Vulnérable')).toBe('Vulnérable')
  })
})

// ---------------------------------------------------------------------------
// Revue de code S2 — l'URL n'admet que ce qu'une surface sait rendre ET défaire
// ---------------------------------------------------------------------------

describe('URL — les clés à portée nommée sont refusées tant que S3/S4 ne les représentent pas', () => {
  /**
   * ⚠️ Admise, une clé `'LRR|INSEER32|VU'` laissait l'option « VU » du dropdown NON cochée alors
   * que le filtre était actif ; la re-cliquer ajoutait `'VU'` À CÔTÉ (le toggle compare des
   * chaînes) ⇒ deux pastilles pour un filtre qu'aucun geste du contrôle ne défait.
   */
  it('une clé « toutes portées » passe, une clé portée est écartée', () => {
    expect(parseFicheShareState('lr=VU').filters.listeRouge).toEqual(['VU'])
    expect(parseFicheShareState('lr=LRN|TERFXFR|VU').filters.listeRouge).toBeUndefined()
    expect(parseFicheShareState('lr=LRR||VU').filters.listeRouge).toBeUndefined()
  })

  it('la sentinelle, elle, reste admise (AC6 : « sans statut » est une valeur d’axe)', () => {
    expect(parseFicheShareState(`lr=${CLE_SANS_STATUT_LR}`).filters.listeRouge).toEqual([
      CLE_SANS_STATUT_LR,
    ])
  })

  it('les clés valides survivent au tri d’une liste mixte', () => {
    expect(parseFicheShareState('lr=VU,LRN|TERFXFR|EN,CR').filters.listeRouge).toEqual(['VU', 'CR'])
  })
})
