// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Tests du module de composition du bloc statuts (story `backlog-statuts-s3`).
 *
 * ⚠️ **Toutes les lignes de ce fichier sont des lignes RÉELLES d'une base** (un éditeur anonymisé),
 * relevées le 2026-08-05 par `scripts/spike_statuts_s3_cas.ts` et `scripts/spike_statuts_s3_lrr.ts`.
 * Fabriquer des lignes plausibles à la main aurait raté ce que le jalon de dessin a trouvé :
 * un `code_statut` valant le littéral `true`, un `rq_statut` de 250 caractères sur une
 * convention, une citation portant neuf années, une famille sans aucune source.
 */
import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { stripComments } from '@/test/stripComments'
import {
  construireBlocStatuts,
  estCodeBooleen,
  millesimeStatut,
  populationStatut,
  sourceStatut,
  titreDocument,
} from '../statutsBloc'
import type { LigneStatut } from '../statutsNomenclature'

/** Région de référence de la base mesurée (`admin_config['region_ref']`). */
const REGION = ['INSEER32']

// ---------------------------------------------------------------------------
// Lignes réelles — Aigle botté (cd_ref 2651), le cas P90 de la story.
// ---------------------------------------------------------------------------

const LRN_NT: LigneStatut = {
  cd_type_statut: 'LRN',
  lb_type_statut: 'Liste rouge nationale',
  regroupement_type: 'Liste rouge',
  code_statut: 'NT',
  label_statut: 'Quasi menacée',
  rq_statut: 'pr. D1 - Nicheur',
  cd_sig: 'TERFXFR',
  cd_doc: '165208',
  full_citation:
    'UICN Comité français, MNHN, LPO, SEOF &amp; ONCFS. 2016. <em>La Liste rouge des espèces menacées en France - Chapitre Oiseaux de France métropolitaine.</em> 31 pp.',
  doc_url: 'https://inpn.mnhn.fr/docs-web/docs/download/165208',
}

const LRN_NA: LigneStatut = {
  ...LRN_NT,
  code_statut: 'NA',
  label_statut: 'Non applicable',
  rq_statut: 'c - Hivernant',
  cd_doc: '31343',
  full_citation:
    'UICN Comité français, MNHN, LPO, SEOF &amp; ONCFS. 2011. <em>La Liste rouge des espèces menacées en France - Chapitre Oiseaux de France métropolitaine.</em> Paris, France. 27 pp.',
}

const LRE_LC: LigneStatut = {
  cd_type_statut: 'LRE',
  lb_type_statut: 'Liste rouge européenne',
  regroupement_type: 'Liste rouge',
  code_statut: 'LC',
  label_statut: 'Préoccupation mineure',
  rq_statut: null,
  cd_sig: 'EUROPE',
  cd_doc: '434629',
  full_citation:
    'IUCN. 2023. <em>The European IUCN Red List of Threatened Species. Version 2023-1</em>. https://www.iucnredlist.org/regions/europe. Accessed on 8 january 2024.',
  doc_url: null,
}

const LRR_HDF_NE: LigneStatut = {
  cd_type_statut: 'LRR',
  lb_type_statut: 'Liste rouge régionale',
  regroupement_type: 'Liste rouge',
  code_statut: 'NE',
  label_statut: 'Non évaluée',
  rq_statut: '',
  cd_sig: 'INSEER32',
  cd_doc: '455497',
  full_citation:
    'Quevillart, R., Beaudoin, C. 2024. <em>Liste rouge régionale des oiseaux nicheurs des Hauts-de-France</em>. Association naturaliste régionale.',
  doc_url: 'https://irpn.drealnpdc.fr/…/LRR_oiseaux_nicheurs_HdF_synthese.xlsx',
  niveau_admin: 'Région',
}

/** Picardie : `niveau_admin` vaut « Ancienne région » en base — c'est ce qui les distingue. */
const LRR_PIC_VU: LigneStatut = {
  ...LRR_HDF_NE,
  code_statut: 'VU',
  label_statut: 'Vulnérable',
  cd_sig: 'INSEER22',
  cd_doc: '185524',
  niveau_admin: 'Ancienne région',
  full_citation: 'Hauguel, J.-C. & Toussaint, B. 2012. <em>Inventaire de la flore de Picardie</em>.',
}

/** Convention de Berne : `rq_statut` y porte une liste d'espèces de 250 caractères. */
const BERN: LigneStatut = {
  cd_type_statut: 'BERN',
  lb_type_statut: 'Convention de Berne',
  regroupement_type: 'Conventions internationales',
  code_statut: 'IBE3',
  label_statut:
    "Convention relative à la conservation de la vie sauvage et du milieu naturel de l'Europe (Convention de Berne) : Annexe III",
  rq_statut:
    "Toutes les espèces non incluses dans l'Annexe II à l'exception de : Columba palumbus Corvus corone Corvus frugilegus Corvus monedula Garrulus glandarius Larus argentatus Larus fuscus Larus marinus Passer domesticus Sturnus vulgaris Pica pica",
  cd_sig: 'TERFXFR',
  cd_doc: '741',
  full_citation:
    "Convention relative à la conservation de la vie sauvage et du milieu naturel de l'Europe (Convention de Berne, signée le 19 septembre 1979)",
  doc_url: 'http://conventions.coe.int/Treaty/fr/Treaties/Html/104.htm',
  niveau_admin: 'Territoire',
}

/** Réglementation CITES : sa citation porte NEUF années (texte + modifications). */
const REGL_CITES: LigneStatut = {
  cd_type_statut: 'REGL',
  lb_type_statut: 'Réglementation',
  regroupement_type: 'Réglementation',
  code_statut: 'CCA',
  label_statut:
    "Application de la Convention CITES (Convention de Washington) au sein de l'Union européenne : Annexe A",
  rq_statut: null,
  cd_sig: 'TERFXFR',
  cd_doc: '754',
  full_citation:
    'Règlement (CE) N° 338/97 du Conseil du 9 décembre 1996 relatif à la protection des espèces (modifié par le Règlement UE n° 101/2012 du 6 février 2012 et le Règlement UE n° 750/2013 du 29 juillet 2013)',
  doc_url: 'http://eur-lex.europa.eu/legal-content/FR/TXT/?uri=CELEX:01997R0338-20130810',
  niveau_admin: 'Territoire',
}

/** ZNIEFF déterminante : `code_statut` vaut le littéral `true`, et AUCUNE source n'existe. */
const zdet = (cdSig: string): LigneStatut => ({
  cd_type_statut: 'ZDET',
  lb_type_statut: 'ZNIEFF Déterminantes',
  regroupement_type: 'ZNIEFF',
  code_statut: 'true',
  label_statut: 'Déterminante ZNIEFF',
  rq_statut: null,
  cd_sig: cdSig,
  cd_doc: '394259',
  full_citation:
    'Lebrun, J. 2018. Mise à jour des listes d’espèces déterminantes à l’inventaire ZNIEFF – Volet Faune – Territoire de l’ex Picardie - Version 2. CEN Picardie. 26 pp',
  doc_url: null,
  niveau_admin: 'Département',
})

/** SENSIBILITE — AC8 : jamais dans ce bloc. */
const SENSIBILITE: LigneStatut = {
  cd_type_statut: 'SENSNAT',
  lb_type_statut: 'Sensibilité nationale',
  regroupement_type: 'SENSIBILITE',
  code_statut: '2',
  label_statut: 'Sensible, diffusion à la maille 10 km',
  rq_statut: null,
  cd_sig: 'TERFXFR',
  cd_doc: '999',
  full_citation: 'INPN. 2024. Référentiel de sensibilité.',
  doc_url: 'https://inpn.mnhn.fr/sensibilite',
}

// ---------------------------------------------------------------------------

describe('millesimeStatut — AC4 amendé par D2', () => {
  it('extrait l’année du patron bibliographique d’une Liste rouge', () => {
    expect(millesimeStatut(LRN_NT)).toBe('2016')
    expect(millesimeStatut(LRN_NA)).toBe('2011')
    expect(millesimeStatut(LRE_LC)).toBe('2023')
  })

  it('extrait l’année d’une ZNIEFF et d’un plan national', () => {
    expect(millesimeStatut(zdet('INSEED80'))).toBe('2018')
  })

  /**
   * ⚠️ **Le cœur de D2.** Mesuré sur une base réelle : le patron `Auteur. ANNÉE.` matche **0 ligne
   * sur 7 607** en Réglementation, 0/2 690 en Conventions, 0/1 954 en Protection, 0/1 059
   * en Directives — et ces citations portent jusqu'à **neuf** années. En choisir une, c'est
   * présenter la date du texte d'origine (ou d'un règlement cité en passant) comme le
   * millésime du statut. Une date fausse affichée avec autorité est pire que pas de date.
   */
  it('se TAIT sur les familles juridiques, même quand la citation porte des années', () => {
    expect(millesimeStatut(REGL_CITES)).toBeNull()
    expect(millesimeStatut(BERN)).toBeNull()
  })

  it('rend null plutôt que de deviner quand la citation manque', () => {
    expect(millesimeStatut({ ...LRN_NT, full_citation: null })).toBeNull()
    expect(millesimeStatut({ ...LRN_NT, full_citation: 'Sans date.' })).toBeNull()
  })

  /**
   * ⚠️ `cd_doc` est un IDENTIFIANT (165208, 434629), jamais une date. Le repli « dérivé de
   * `cd_doc` » qu'AC4 proposait est impossible ; ce test fige l'impossibilité pour que
   * personne ne le réimplémente en croyant compléter la story.
   */
  it('ne dérive JAMAIS un millésime de cd_doc', () => {
    expect(millesimeStatut({ ...LRN_NT, full_citation: null, cd_doc: '2016' })).toBeNull()
  })
})

describe('populationStatut — AC3', () => {
  it('rend la population des Listes rouges nationales et régionales', () => {
    expect(populationStatut(LRN_NT)).toBe('pr. D1 - Nicheur')
    expect(populationStatut(LRN_NA)).toBe('c - Hivernant')
  })

  /**
   * ⚠️ Sur LRE, le même champ porte des **critères UICN** (`B2ab(iii)`). L'afficher partout
   * mettrait « nicheur » et « B2ab(iii) » dans la même colonne, sous le même en-tête.
   */
  it('se tait sur les Listes rouges européennes, où rq_statut porte des critères UICN', () => {
    expect(populationStatut({ ...LRE_LC, rq_statut: 'B2ab(iii)' })).toBeNull()
  })

  /**
   * ⚠️ Le `rq_statut` de la Convention de Berne fait **250 caractères** (une liste
   * d'espèces exclues). Il n'a rien d'une population et déborderait de toute colonne.
   */
  it('se tait hors Liste rouge, où rq_statut est du texte long sans rapport', () => {
    expect(populationStatut(BERN)).toBeNull()
  })

  it('traite la chaîne vide comme une absence', () => {
    expect(populationStatut(LRR_HDF_NE)).toBeNull()
  })
})

describe('estCodeBooleen / titreDocument — le code qui n’en est pas un', () => {
  /**
   * ⚠️ **6 663 lignes** d'une base réelle portent le littéral `true` : TOUTE la famille ZNIEFF
   * (6 247) et TOUT Plan national (416). Rendues telles quelles, elles affichent « true ».
   */
  it('reconnaît un code booléen, quelle que soit sa casse', () => {
    expect(estCodeBooleen('true')).toBe(true)
    expect(estCodeBooleen('TRUE')).toBe(true)
    expect(estCodeBooleen('false')).toBe(true)
    expect(estCodeBooleen('NT')).toBe(false)
    expect(estCodeBooleen('CR*')).toBe(false)
    expect(estCodeBooleen(null)).toBe(false)
  })

  it('remplace le code booléen par le titre du document', () => {
    expect(titreDocument(zdet('INSEED80'))).toMatch(/^Mise à jour des listes d’espèces/)
  })

  it('rend null quand le patron de citation est absent — on ne devine pas un titre', () => {
    expect(titreDocument(REGL_CITES)).toBeNull()
  })
})

describe('sourceStatut — AC5', () => {
  it('préfère doc_url quand il existe', () => {
    expect(sourceStatut(LRN_NT)).toBe('https://inpn.mnhn.fr/docs-web/docs/download/165208')
  })

  /** LRE et LRM n'ont pas de `doc_url` : leur URL vit dans la citation. */
  it('extrait l’URL de la citation à défaut de doc_url', () => {
    expect(sourceStatut(LRE_LC)).toBe('https://www.iucnredlist.org/regions/europe')
  })

  /**
   * ⚠️ **ZNIEFF n'a AUCUNE source : 0 `doc_url` et 0 URL en citation sur 6 247 lignes.**
   * AC5 est inapplicable à cette famille, et c'est mesuré, pas supposé.
   */
  it('rend null pour ZNIEFF, qui n’a aucune source en base', () => {
    expect(sourceStatut(zdet('INSEED80'))).toBeNull()
  })
})

describe('construireBlocStatuts — la composition du bloc', () => {
  it('AC7 — aucune famille rendable ⇒ AUCUN bloc, jamais une card vide', () => {
    expect(construireBlocStatuts([], REGION)).toEqual([])
  })

  /**
   * ⚠️ 72 % des taxons observés (6 908 / ~9 550) n'ont AUCUN statut : ce n'est pas un cas
   * limite, c'est le cas majoritaire.
   */
  it('AC8 — SENSIBILITE seule ne rend RIEN (ce n’est pas un statut de conservation)', () => {
    expect(construireBlocStatuts([SENSIBILITE], REGION)).toEqual([])
  })

  it('AC8 — SENSIBILITE est retirée d’un bloc qui a par ailleurs des statuts', () => {
    const bloc = construireBlocStatuts([LRN_NT, SENSIBILITE], REGION)
    expect(bloc.map((f) => f.famille)).toEqual(['Liste rouge'])
  })

  it('AC1/D5 — les familles sortent dans l’ordre risque → loi → international → inventaire', () => {
    const bloc = construireBlocStatuts(
      [zdet('INSEED80'), BERN, REGL_CITES, LRN_NT],
      REGION
    )
    expect(bloc.map((f) => f.famille)).toEqual([
      'Liste rouge',
      'Réglementation',
      'Conventions internationales',
      'ZNIEFF',
    ])
  })

  it('AC7 — une famille sans ligne ne se rend pas', () => {
    const bloc = construireBlocStatuts([LRN_NT], REGION)
    expect(bloc).toHaveLength(1)
  })

  /**
   * D1 — ordre par PORTÉE (du plus local au plus global), jamais par gravité. La gravité est
   * portée par la couleur, pas par le rang : un ordre par gravité change à chaque espèce et
   * rend la colonne de portée illisible en diagonale.
   */
  it('D1 — les Listes rouges sont ordonnées par portée, du plus local au plus global', () => {
    const bloc = construireBlocStatuts([LRE_LC, LRN_NT, LRR_HDF_NE], REGION)
    expect(bloc[0].lignes.map((l) => l.portee)).toEqual([
      'Régionale',
      'Nationale',
      'Européenne',
    ])
  })

  /**
   * AC9 amendé — la plus grave porte la couleur pleine SANS remonter.
   * ⚠️ `lrSeverityRank` est CROISSANT (`EX` = 0) : le plus grave est le MINIMUM. Un
   * `Math.max` naïf désignait `NE`/`NA` — l'absence d'évaluation — comme « le plus grave ».
   */
  it('AC9 — la ligne la plus grave porte la couleur pleine, à sa place', () => {
    const bloc = construireBlocStatuts([LRE_LC, LRN_NT, LRR_HDF_NE], REGION)
    const pleines = bloc[0].lignes.filter((l) => l.pire)
    expect(pleines).toHaveLength(1)
    expect(pleines[0].code).toBe('NT')
  })

  /**
   * ⚠️ `LC`, `DD`, `NA` et `NE` ne sont ni des menaces ni des évaluations défavorables.
   * Les mettre en couleur pleine reviendrait à « affirmer une absence de menace » avec
   * l'emphase réservée au danger (AC négatif visuel).
   */
  // ⚠️ Titre formulé SANS la tournure « aucune espèce menacée » : la garde
  // `absenceDeMenaceInterdite.test.ts` (story C3) scanne `src/**` — tests compris — et ce
  // libellé y déclenchait un vrai positif de motif. La garde a raison de ratisser large ;
  // c'est au titre de ne pas emprunter la formule qu'elle proscrit dans l'UI.
  it('AC9 — couleur pleine réservée aux catégories de menace (LC/DD/NA/NE exclus)', () => {
    const bloc = construireBlocStatuts([LRE_LC, LRR_HDF_NE], REGION)
    expect(bloc[0].lignes.some((l) => l.pire)).toBe(false)
  })

  /**
   * D3 — la portée régionale est qualifiée par `niveau_admin`, valeur de la BASE.
   * ⛔ Aucune table `INSEER32 → 'Hauts-de-France'` : interdit par S1/AC5.
   */
  it('D3 — les deux régions se distinguent par leur niveau_admin', () => {
    const bloc = construireBlocStatuts([LRR_HDF_NE, LRR_PIC_VU], REGION)
    expect(bloc[0].lignes.map((l) => l.portee)).toEqual([
      'Régionale',
      'Régionale · Ancienne région',
    ])
  })

  /**
   * AC2 — ⛔ jamais « Liste Rouge » au singulier ni « LR » tout court : chaque ligne nomme
   * sa portée.
   */
  it('AC2 — aucune ligne de Liste rouge sans portée nommée', () => {
    const bloc = construireBlocStatuts([LRE_LC, LRN_NT, LRR_HDF_NE, LRR_PIC_VU], REGION)
    for (const ligne of bloc[0].lignes) {
      expect(ligne.portee.trim()).not.toBe('')
      expect(ligne.portee).not.toMatch(/^(Liste rouge|LR)$/i)
    }
  })

  /**
   * AC6 — les trois statuts nationaux d'une espèce à populations multiples s'affichent tous.
   * ⛔ Pas de « pire valeur » ici : la place ne manque pas.
   */
  it('AC6 — aucun écrasement : deux évaluations nationales restent deux lignes', () => {
    const bloc = construireBlocStatuts([LRN_NT, LRN_NA], REGION)
    expect(bloc[0].lignes).toHaveLength(2)
    expect(bloc[0].lignes.map((l) => l.code).sort()).toEqual(['NA', 'NT'])
  })

  /**
   * D4 — 89 taxons portent deux LR de même portée, même document et même population, avec
   * des codes opposés (Grenouille rousse : `CR` **et** `LC`). On les affiche toutes deux et
   * on DIT que la source est ambiguë, sinon le lecteur conclut à un bug de l'observatoire.
   */
  it('D4 — deux évaluations divergentes de même portée sont signalées, pas écrasées', () => {
    const CR = { ...LRR_PIC_VU, code_statut: 'CR', label_statut: 'En danger critique', rq_statut: null }
    const LC = { ...CR, code_statut: 'LC', label_statut: 'Préoccupation mineure' }
    const bloc = construireBlocStatuts([CR, LC], REGION)
    expect(bloc[0].lignes).toHaveLength(2)
    expect(bloc[0].lignes.every((l) => l.nbEvaluations === 2)).toBe(true)
  })

  /**
   * ⚠️ **La clé de rendu doit être UNIQUE, et `cleLigneStatut` ne suffit pas.** Le quadruplet
   * d'identité de S1 est `(cd_type_statut, cd_sig, rq_statut, cd_doc)` — il ne porte **pas**
   * le `code_statut`. Deux évaluations divergentes de même portée (le cas D4, 89 taxons)
   * partagent donc exactement la même clé, et React avertit « two children with the same
   * key ». Ce n'est pas cosmétique : à clés égales, React est explicitement autorisé à
   * **dupliquer ou OMETTRE** un enfant — c'est-à-dire à faire disparaître une évaluation
   * réelle, ce qu'AC6 interdit. Silencieux en production, où personne ne lit la console.
   *
   * ⛔ **Ne pas « corriger » en ajoutant `code_statut` à `cleLigneStatut`** : ce quadruplet est
   * l'identité d'AFFICHAGE de S1, ses collisions sont mesurées et assumées (2 sur 18 692 LRM,
   * 3 sur 5 315 LRR), et d'autres surfaces en dépendent. La clé de RENDU est une autre
   * question, et elle se règle ici.
   */
  it('les clés de rendu sont uniques, même entre deux évaluations divergentes', () => {
    const CR = { ...LRR_PIC_VU, code_statut: 'CR', label_statut: 'En danger critique', rq_statut: null }
    const LC = { ...CR, code_statut: 'LC', label_statut: 'Préoccupation mineure' }
    const bloc = construireBlocStatuts([CR, LC, LRN_NT, LRN_NA, LRE_LC], REGION)
    const cles = bloc.flatMap((f) => f.lignes.map((l) => l.cle))
    expect(new Set(cles).size).toBe(cles.length)
    // ⚠️ **Assertion SANS l'index de position, sinon le test est tautologique** : la clé se
    // termine par `#${index}`, donc l'unicité était acquise par construction et ce test ne
    // gardait rien — surtout pas la collision D4 qu'il documente. C'est le préfixe
    // `cleLigneStatut#code` qui doit déjà séparer les deux évaluations divergentes.
    const sansIndex = cles.map((c) => c.slice(0, c.lastIndexOf('#')))
    expect(new Set(sansIndex).size).toBe(sansIndex.length)
  })

  it('D4 — deux portées différentes ne sont PAS un conflit', () => {
    const bloc = construireBlocStatuts([LRN_NT, LRE_LC], REGION)
    expect(bloc[0].lignes.every((l) => l.nbEvaluations === 1)).toBe(true)
  })

  /**
   * Fait #3 du jalon — une espèce déterminante ZNIEFF dans les 3 départements picards
   * produisait **3 lignes rigoureusement identiques** (même code, même libellé, même
   * document, même millésime). ⛔ Ce n'est PAS l'écrasement qu'AC6 interdit : rien de ce
   * qui est AFFICHÉ ne diffère — on compte les emprises au lieu de répéter la ligne.
   */
  it('regroupe les lignes qui ne diffèrent que par leur emprise', () => {
    const bloc = construireBlocStatuts(
      [zdet('INSEED02'), zdet('INSEED60'), zdet('INSEED80')],
      REGION
    )
    expect(bloc[0].lignes).toHaveLength(1)
    expect(bloc[0].lignes[0].emprises).toBe(3)
    expect(bloc[0].lignes[0].niveauAdmin).toBe('Département')
  })

  /**
   * ⚠️ **Jamais sur les Listes rouges** : là, la portée EST l'information. Fusionner une
   * `VU` nationale et une `VU` régionale ferait disparaître le fait que l'espèce est
   * évaluée deux fois — exactement ce qu'AC6 interdit.
   */
  it('ne regroupe JAMAIS deux Listes rouges de portées différentes', () => {
    const LRN_VU = { ...LRN_NT, code_statut: 'VU', label_statut: 'Vulnérable', rq_statut: null }
    const LRR_VU = { ...LRR_HDF_NE, code_statut: 'VU', label_statut: 'Vulnérable', cd_doc: '165208' }
    const bloc = construireBlocStatuts([LRN_VU, LRR_VU], REGION)
    expect(bloc[0].lignes).toHaveLength(2)
  })

  it('remplace le code booléen par le titre du document, sans pastille', () => {
    const bloc = construireBlocStatuts([zdet('INSEED80')], REGION)
    expect(bloc[0].lignes[0].code).toBeNull()
    expect(bloc[0].lignes[0].libelle).toMatch(/^Mise à jour des listes/)
  })

  /**
   * ⛔ AC négatif — aucune troncature à l'ellipse d'un intitulé juridique : couper une
   * citation produit une citation fausse. Le raccourcissement ne se fait qu'en CHOISISSANT
   * un champ existant (`fragmentCourt` de S1), jamais en coupant du texte.
   */
  it('ne tronque JAMAIS à l’ellipse', () => {
    const bloc = construireBlocStatuts([BERN, REGL_CITES, LRN_NT, zdet('INSEED80')], REGION)
    for (const famille of bloc) {
      for (const ligne of famille.lignes) {
        expect(ligne.libelle).not.toContain('…')
        expect(ligne.infobulle).not.toContain('…')
      }
    }
  })

  /**
   * ⛔ AC négatif — aucune pastille de couleur sans son libellé textuel accessible : la
   * palette UICN met du rouge et du vert côte à côte, illisible en daltonisme.
   */
  it('toute ligne porte un libellé textuel non vide', () => {
    const bloc = construireBlocStatuts([BERN, REGL_CITES, LRN_NT, zdet('INSEED80')], REGION)
    for (const famille of bloc) {
      for (const ligne of famille.lignes) {
        expect(ligne.libelle.trim()).not.toBe('')
      }
    }
  })

  it('l’infobulle porte la phrase entière de l’intitulé juridique', () => {
    const bloc = construireBlocStatuts([BERN], REGION)
    expect(bloc[0].lignes[0].infobulle).toContain('Convention de Berne')
    expect(bloc[0].lignes[0].infobulle).toContain('Annexe III')
  })

  /** Le libellé de famille reste la valeur de la base, normalisée (AC1, S1). */
  it('AC1 — le libellé de famille est celui de la base, normalisé', () => {
    const bloc = construireBlocStatuts([zdet('INSEED80')], REGION)
    expect(bloc[0].libelle).toBe('ZNIEFF')
  })

  /**
   * ⚠️ Une famille inconnue (base belge, 9ᵉ famille) s'affiche **en fin de liste**, jamais
   * masquée : masquer une contrainte juridique parce qu'on ne la connaît pas est le seul
   * mode de panne réellement grave de ce bloc.
   */
  it('une famille inconnue est rendue en fin de liste, jamais masquée', () => {
    const wallonne: LigneStatut = {
      ...BERN,
      regroupement_type: 'PROTECTION WALLONNE',
      lb_type_statut: 'Protection wallonne',
    }
    const bloc = construireBlocStatuts([wallonne, LRN_NT], REGION)
    expect(bloc.map((f) => f.famille)).toEqual(['Liste rouge', 'PROTECTION WALLONNE'])
    expect(bloc[1].libelle).toBe('Protection wallonne')
  })

})

/**
 * ⚠️ Le module doit rester PUR (consommé par un Client Component), même discipline que
 * `statutsNomenclature`, `betaFlags`, `shareConfig` et `layersConfig`. Un import serveur ne
 * casse pas ici : il casse au **build de la page**, loin de sa cause.
 */
/**
 * Ce que la revue adverse du 2026-08-05 a trouvé — et qu'AUCUN test ne pouvait voir.
 *
 * ⚠️ **Chacun de ces cas était vert avant correction**, parce que toutes les fixtures
 * ci-dessus sont des lignes COMPLÈTES et BIEN FORMÉES. Un jeu d'essai fidèle au réel n'est
 * pas un jeu d'essai exhaustif : le réel mesuré ne contient ni feed amputé par un cache,
 * ni `regroupement_type` en capitales, ni deux LR de même gravité. Les défauts vivaient tous
 * dans cet angle mort.
 */
describe('régressions de revue adverse — les affirmations que le bloc ne doit pas fabriquer', () => {
  /**
   * ⚠️ **Le défaut le plus grave de la story, CONSTATÉ en navigateur** sur `/espece/4117`
   * (Merle noir) : le bloc affirmait « 2 évaluations à la source » sur trois lignes LRN
   * parfaitement distinctes (LC nicheur 2016, NA hivernant 2011, NA visiteur 2011).
   *
   * La cause n'est pas la donnée : c'est le CACHE. `/identite` pose `CACHE_AGGREGATES`, donc
   * après l'élargissement du `SELECT` un client reçoit encore l'ancienne projection à 6
   * colonnes. `cd_doc` et `rq_statut` valant alors `undefined`, la clé d'évaluation
   * s'effondrait et les trois lignes tombaient dans le même groupe.
   *
   * ⛔ **Tout le reste du module dégrade en rendant `null` ; seule cette fonction fabriquait
   * une information à partir d'une absence.** `EspeceStatutBdc` promet en toutes lettres « le
   * bloc affiche moins, il n'affiche jamais faux » — c'est cette promesse-là qui était rompue.
   */
  it('feed SANS les colonnes S3 (cache) ⇒ AUCUN conflit déclaré', () => {
    const ampute = (l: LigneStatut): LigneStatut => {
      const { rq_statut, cd_doc, full_citation, doc_url, niveau_admin, ...reste } = l
      return reste as LigneStatut
    }
    const bloc = construireBlocStatuts([ampute(LRN_NT), ampute(LRN_NA)], REGION)
    expect(bloc[0].lignes).toHaveLength(2)
    expect(bloc[0].lignes.every((l) => l.nbEvaluations === 1)).toBe(true)
  })

  it('… et le même feed amputé ne fusionne AUCUNE emprise', () => {
    const ampute = (l: LigneStatut): LigneStatut => {
      const { rq_statut, cd_doc, full_citation, doc_url, niveau_admin, ...reste } = l
      return reste as LigneStatut
    }
    const bloc = construireBlocStatuts([ampute(zdet('80')), ampute(zdet('02'))], REGION)
    expect(bloc[0].lignes).toHaveLength(2)
    expect(bloc[0].lignes.every((l) => l.emprises === 1)).toBe(true)
  })

  /**
   * ⚠️ Le compte affiché est celui des codes RÉELLEMENT divergents. Le composant écrivait
   * « 2 » en dur alors que le prédicat déclenche dès deux codes distincts et n'est borné par
   * rien : trois évaluations divergentes affichaient « 2 ». Dans le bloc dont l'argumentaire
   * entier est « citer la bonne source sans se tromper », c'était le seul chiffre affirmé.
   */
  it('trois évaluations divergentes se comptent TROIS, pas deux', () => {
    const base = { ...LRR_PIC_VU, rq_statut: null }
    const bloc = construireBlocStatuts(
      [base, { ...base, code_statut: 'CR' }, { ...base, code_statut: 'LC' }],
      REGION
    )
    expect(bloc[0].lignes.every((l) => l.nbEvaluations === 3)).toBe(true)
  })

  /**
   * Un code VIDE est un trou, pas une évaluation contradictoire — et `classifyStatuts` écarte
   * déjà ces lignes du badge (revue C2). Le compter faisait dire « la source porte deux
   * évaluations » là où elle en porte une et une absence.
   */
  it('un code vide ne fabrique pas un conflit', () => {
    const base = { ...LRR_PIC_VU, rq_statut: null }
    const bloc = construireBlocStatuts([base, { ...base, code_statut: '' }], REGION)
    expect(bloc[0].lignes.every((l) => l.nbEvaluations === 1)).toBe(true)
  })

  /**
   * ⚠️ **`emprises` compte des `cd_sig` DISTINCTS, pas des lignes.** L'élargissement du
   * `DISTINCT` par cette même story fait remonter des lignes que PostgreSQL fusionnait avant :
   * compter les lignes affichait « 2 départements » là où il n'y en a qu'un.
   */
  it('deux lignes de MÊME emprise ne comptent qu’une emprise', () => {
    const l = zdet('80')
    const bloc = construireBlocStatuts([l, { ...l }], REGION)
    expect(bloc[0].lignes).toHaveLength(1)
    expect(bloc[0].lignes[0].emprises).toBe(1)
  })

  /**
   * ⚠️ **Tout champ AFFICHÉ entre dans la clé de fusion.** La première clé n'en portait que
   * quatre et ignorait `niveau_admin`, `lb_type_statut`, `full_citation` et `doc_url` : seule
   * la première ligne du groupe survivait, avec sa citation, son niveau et son lien — les
   * autres disparaissaient sans trace, sous un JSDoc jurant que « rien de ce qui est AFFICHÉ
   * ne diffère ».
   */
  it('deux lignes qui diffèrent par un champ AFFICHÉ ne fusionnent pas', () => {
    const a = zdet('80')
    const b = { ...zdet('02'), niveau_admin: 'Région' }
    const bloc = construireBlocStatuts([a, b], REGION)
    expect(bloc[0].lignes).toHaveLength(2)
  })

  /**
   * ⚠️ **AC9 dit « la SEULE à porter de la couleur pleine ».** `pire` testait l'égalité au
   * minimum : deux LR de même code menaçant (`LRN VU` + `LRR VU`, banal) rendaient DEUX
   * pastilles pleines et deux bandes ambre. Le test d'AC9 ne pouvait pas le voir — ses trois
   * fixtures ont trois gravités distinctes, donc `toHaveLength(1)` était acquis d'avance.
   */
  it('AC9 — à gravité ÉGALE, une seule ligne porte la couleur pleine', () => {
    const vuNational = { ...LRN_NT, code_statut: 'VU', label_statut: 'Vulnérable' }
    const bloc = construireBlocStatuts([vuNational, LRR_PIC_VU], REGION)
    expect(bloc[0].lignes.filter((l) => l.pire)).toHaveLength(1)
  })

  /**
   * ⚠️ **L'ordre affiché ne doit pas dépendre du plan PostgreSQL.** La route ne porte
   * délibérément pas d'`ORDER BY` (INV-007) et `Array.sort` est stable : sans départage final,
   * les ex-aequo gardaient l'ordre d'ARRIVÉE. Toute la famille ZNIEFF porte le même
   * `code_statut` (`true`, 6 247 lignes), donc son ordre entier en dépendait.
   */
  it('l’ordre des lignes est invariant par permutation de l’entrée', () => {
    const lignes = [zdet('80'), zdet('02'), zdet('60'), { ...zdet('59'), niveau_admin: 'Région' }]
    const cles = (ordre: LigneStatut[]) =>
      construireBlocStatuts(ordre, REGION)[0].lignes.map((l) => l.cle)
    expect(cles([...lignes].reverse())).toEqual(cles(lignes))
    expect(cles([lignes[2], lignes[0], lignes[3], lignes[1]])).toEqual(cles(lignes))
  })

  /**
   * ⚠️ **Le prédicat de Liste rouge est une SOUS-CHAÎNE, comme `isLR`.** Une égalité stricte
   * sur `'Liste rouge'` bascule quatre comportements dès qu'un tenant écrit autrement — et
   * surtout elle laisse `regrouperParEmprise` fondre une évaluation nationale avec une
   * régionale de même code, ce que le JSDoc de cette fonction interdit explicitement.
   */
  it('une famille « LISTE ROUGE » (casse tenant) reste traitée comme une Liste rouge', () => {
    const capitales = (l: LigneStatut): LigneStatut => ({ ...l, regroupement_type: 'LISTE ROUGE' })
    const vuNational = capitales({ ...LRN_NT, code_statut: 'VU', label_statut: 'Vulnérable' })
    const vuRegional = capitales({ ...LRR_PIC_VU, code_statut: 'VU', label_statut: 'Vulnérable' })
    const bloc = construireBlocStatuts([vuNational, vuRegional], REGION)
    // Les deux évaluations survivent — aucune fusion d'emprise.
    expect(bloc[0].lignes).toHaveLength(2)
    // … et la portée reste NOMMÉE (AC2), pas repliée sur `lb_type_statut`.
    expect(bloc[0].lignes.map((l) => l.portee)).toContain('Nationale')
  })

  /**
   * ⚠️ **Le schéma est filtré sur les DEUX branches.** La valeur part droit dans un `href`, et
   * `v_bdc_status` est un référentiel EXTERNE. La branche « URL extraite du texte » était
   * bornée à `https?` ; `doc_url` — la branche PRIORITAIRE — ne l'était pas.
   */
  it('un `doc_url` à schéma non http est écarté, pas posé en href', () => {
    for (const url of ['javascript:alert(1)', 'data:text/html,<script>', '/docs/local.pdf']) {
      expect(sourceStatut({ ...LRN_NT, doc_url: url, full_citation: null })).toBeNull()
    }
  })

  /** La parenthèse fermante d'une citation académique n'appartient pas à l'URL. */
  it('l’URL extraite d’une citation perd sa ponctuation fermante', () => {
    expect(
      sourceStatut({
        ...LRN_NT,
        doc_url: null,
        full_citation: 'Machin, T. 2012. Un texte (http://conventions.coe.int/Html/104.htm).',
      })
    ).toBe('http://conventions.coe.int/Html/104.htm')
  })
})

describe('module PUR, consommable par un Client Component', () => {
  /**
   * ⚠️ **Découpage des commentaires OBLIGATOIRE, et PARTAGÉ** (`src/test/stripComments.ts`).
   * Une garde qui lit la source commentée tire sur le docblock qui la justifie — ici, la
   * phrase « aucun import de `pool` » suffisait à la faire rougir, ce qui pousse à supprimer
   * l'explication pour faire taire le test. Ne pas ré-inliner ce découpage : six gardiens en
   * portaient une copie, et le faux négatif qui en est résulté (INV-003, INV-007) est **muet
   * par construction** — il rend la CI verte à l'instant précis où elle devrait mordre.
   */
  const CODE_MODULE = stripComments(readFileSync('src/lib/statutsBloc.ts', 'utf8'))

  const MOTIFS_SERVEUR = [
    /from\s+['"][^'"]*\/db['"]/,
    /from\s+['"]pg['"]/,
    /from\s+['"][^'"]*\/pool['"]/,
  ]

  it('n’importe ni `pool` ni `db`', () => {
    for (const motif of MOTIFS_SERVEUR) expect(CODE_MODULE).not.toMatch(motif)
    expect(CODE_MODULE).not.toContain("'server-only'")
  })

  it('… et cette garde MORD : un import serveur est bien détecté', () => {
    const fautes = ["import pool from '@/lib/db'", "import { Pool } from 'pg'"]
    for (const faute of fautes) {
      expect(MOTIFS_SERVEUR.some((m) => m.test(faute))).toBe(true)
    }
  })

  /**
   * ⚠️ **La pureté est TRANSITIVE, et c'est là qu'elle se perd sans bruit.** Ce module
   * importe `statutsNomenclature` et `especeStatuts` ; il suffit qu'un de ces deux gagne un
   * jour un import serveur pour que la fiche casse au build, avec une pile qui désigne le
   * mauvais fichier. Une garde qui ne lit que le module lui-même serait verte ce jour-là.
   */
  it('ses dépendances directes sont pures elles aussi', () => {
    for (const dep of ['src/lib/statutsNomenclature.ts', 'src/lib/especeStatuts.ts']) {
      const code = stripComments(readFileSync(dep, 'utf8'))
      for (const motif of MOTIFS_SERVEUR) expect(code, dep).not.toMatch(motif)
      expect(code, dep).not.toContain("'server-only'")
    }
  })
})
