// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Tests du vocabulaire des statuts — story `backlog-statuts-s1` (AC1, AC4–AC13).
 *
 * Les valeurs d'entrée sont, autant que possible, celles **mesurées sur une base réelle le
 * 2026-08-05** et non des exemples inventés : un test qui fabrique ses données à la main ne
 * peut pas voir qu'un champ n'est pas fourni par le SQL — c'est exactement l'angle mort qui a
 * laissé passer l'omission de `regroupement_type` en C2 (INV-007, second volet).
 */
import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import {
  CHAMPS_IDENTITE_LIGNE,
  cleLigneStatut,
  PORTEES_LR,
  porteeLr,
  estSigRegionCourante,
  normaliserRegionRef,
  ORDRE_PORTEES,
  PRIORITE_SELECTION_PORTEE,
  LIBELLE_PORTEE,
  FAMILLES_STATUT,
  ACRONYMES_FAMILLE,
  EXCEPTIONS_ACCENTUATION_FAMILLE,
  libelleFamille,
  estFamilleConnue,
  ordreFamille,
  estFamilleConservation,
  TYPES_AU_NOM_TROMPEUR,
  casseDePhrase,
  sansAccents,
  natureLibelle,
  fragmentCourt,
  renduStatut,
  texteBrutCitation,
  SEUIL_LIBELLE_NOM,
  SEPARATEUR_CLE,
  type LigneStatut,
} from '@/lib/statutsNomenclature'
import { stripComments } from '@/test/stripComments'

const REGION = ['INSEER22', 'INSEER32', 'INSEED02', 'INSEED60', 'INSEED80']

/**
 * Source du module **sans ses commentaires**, pour les gardes statiques ci-dessous.
 *
 * ⚠️ **Le découpage est OBLIGATOIRE et il est partagé** (`src/test/stripComments.ts`). La
 * première version de ces gardes lisait le source brut : elles rougissaient sur les mentions
 * `lrSeverityRank` de la **documentation** du module — celles-là mêmes qui expliquent que la
 * gravité est déléguée. Une garde qui tire sur le commentaire qui la justifie pousse à
 * supprimer l'explication pour faire taire le test. Symétriquement, un découpage écrit à la
 * main ici ferait un huitième exemplaire du bug mesuré en revue C3 (un backtick vu dans une
 * chaîne ouvre un bloc fantôme, et la garde devient **muette** — verte à l'instant où elle
 * devrait mordre).
 */
const CODE_MODULE = stripComments(
  readFileSync(resolve(process.cwd(), 'src/lib/statutsNomenclature.ts'), 'utf8')
)

// ---------------------------------------------------------------------------
// AC1 — identité d'une ligne
// ---------------------------------------------------------------------------

describe('AC1 — identité d’une ligne = QUADRUPLET', () => {
  it('la clé porte exactement 4 champs, dans un ordre figé', () => {
    expect(CHAMPS_IDENTITE_LIGNE).toEqual(['cd_type_statut', 'cd_sig', 'rq_statut', 'cd_doc'])
  })

  /**
   * Cas canonique mesuré — *Anas crecca* (`cd_ref` 1958) : trois statuts NATIONAUX tous vrais,
   * avec **deux millésimes différents dans la même portée**. C'est la démonstration que le
   * modèle à deux champs `(cd_type_statut, cd_sig)` est faux.
   */
  const ANAS_CRECCA: LigneStatut[] = [
    { cd_type_statut: 'LRN', cd_sig: 'TERFXFR', rq_statut: 'D1 - Nicheur', cd_doc: 165208, code_statut: 'VU' },
    { cd_type_statut: 'LRN', cd_sig: 'TERFXFR', rq_statut: 'Hivernant', cd_doc: 31343, code_statut: 'LC' },
    { cd_type_statut: 'LRN', cd_sig: 'TERFXFR', rq_statut: 'd - Visiteur', cd_doc: 31343, code_statut: 'NA' },
  ]

  it('distingue les 3 statuts d’Anas crecca (le modèle à 2 champs les écraserait)', () => {
    const cles = new Set(ANAS_CRECCA.map(cleLigneStatut))
    expect(cles.size).toBe(3)
  })

  it('le modèle à 2 champs, lui, n’en verrait qu’UN (démonstration du contre-exemple)', () => {
    const cles2 = new Set(ANAS_CRECCA.map((l) => `${l.cd_type_statut} ${l.cd_sig}`))
    expect(cles2.size).toBe(1)
  })

  it('`cd_doc` participe à l’identité : même population, deux millésimes ⇒ deux lignes', () => {
    const a = cleLigneStatut({ cd_type_statut: 'LRN', cd_sig: 'TERFXFR', rq_statut: 'Nicheur', cd_doc: 31343 })
    const b = cleLigneStatut({ cd_type_statut: 'LRN', cd_sig: 'TERFXFR', rq_statut: 'Nicheur', cd_doc: 165208 })
    expect(a).not.toBe(b)
  })

  it('un champ absent devient un segment VIDE, jamais « null » ni « undefined »', () => {
    const cle = cleLigneStatut({ cd_type_statut: 'LRM', cd_sig: 'WORLD' })
    expect(cle).not.toMatch(/null|undefined/)
    expect(cle.split(SEPARATEUR_CLE)).toHaveLength(4)
  })

  /**
   * ⚠️ Le séparateur doit être **impossible dans un `varchar`**. Un `-` collisionnerait sur
   * `rq_statut = 'D1 - Nicheur'`, mesuré en base : deux lignes distinctes fondues en une, sans
   * qu'aucune erreur ne soit levée.
   */
  it('le séparateur ne peut apparaître dans aucune valeur BDC (U+0000)', () => {
    expect(SEPARATEUR_CLE).toBe('\u0000')
    const nicheur = cleLigneStatut({ cd_type_statut: 'LRN', rq_statut: 'D1 - Nicheur', cd_doc: 165208 })
    expect(nicheur.split(SEPARATEUR_CLE)).toHaveLength(4)
  })

  it('`cd_doc` numérique et sa forme texte donnent la MÊME clé (feeds jsonb vs SQL)', () => {
    expect(cleLigneStatut({ cd_doc: 31343 })).toBe(cleLigneStatut({ cd_doc: '31343' }))
  })
})

// ---------------------------------------------------------------------------
// AC1/AC3 — portées
// ---------------------------------------------------------------------------

describe('AC1/AC3 — portées LR nommées', () => {
  it('les 4 portées mesurées sur une base réelle sont reconnues par leur type', () => {
    expect(porteeLr({ cd_type_statut: 'LRM', cd_sig: 'WORLD' }, REGION)).toBe('mondiale')
    expect(porteeLr({ cd_type_statut: 'LRE', cd_sig: 'EUROPE' }, REGION)).toBe('europeenne')
    expect(porteeLr({ cd_type_statut: 'LRN', cd_sig: 'TERFXFR' }, REGION)).toBe('nationale')
    expect(porteeLr({ cd_type_statut: 'LRR', cd_sig: 'INSEER32' }, REGION)).toBe('regionale-courante')
  })

  it('la base mesurée porte DEUX LRR : Hauts-de-France courante et Picardie ex-région', () => {
    // Les deux sont dans `region_ref` du tenant ⇒ toutes deux « courantes ».
    expect(porteeLr({ cd_type_statut: 'LRR', cd_sig: 'INSEER32' }, REGION)).toBe('regionale-courante')
    expect(porteeLr({ cd_type_statut: 'LRR', cd_sig: 'INSEER22' }, REGION)).toBe('regionale-courante')
    // Une LRR d'un autre tenant reste « autre région ».
    expect(porteeLr({ cd_type_statut: 'LRR', cd_sig: 'INSEER84' }, REGION)).toBe('regionale-autre')
  })

  it('région de référence vide ⇒ aucune LRR n’est courante (défaut NEUTRE)', () => {
    expect(porteeLr({ cd_type_statut: 'LRR', cd_sig: 'INSEER32' }, [])).toBe('regionale-autre')
  })

  it('LRE/LRM sans `cd_sig` gardent leur portée (le TYPE est lu en premier)', () => {
    expect(porteeLr({ cd_type_statut: 'LRE' }, REGION)).toBe('europeenne')
    expect(porteeLr({ cd_type_statut: 'LRM' }, REGION)).toBe('mondiale')
  })

  it('une base belge remplirait le même moule : `cd_sig` seul suffit en repli', () => {
    expect(porteeLr({ cd_type_statut: '', cd_sig: 'EUROPE' }, REGION)).toBe('europeenne')
    expect(porteeLr({ cd_type_statut: '', cd_sig: 'WORLD' }, REGION)).toBe('mondiale')
  })

  /**
   * ⚠️ Le `cd_type_statut` fait foi, **dans les deux sens**. La première forme livrée testait
   * `type === 'LRE' || sig === EUROPE` puis `type === 'LRM' || sig === WORLD` : pour LRE le
   * type gagnait, pour LRM c'est le `cd_sig` qui gagnait. Asymétrie muette sur la sélection
   * (rangs égaux) mais visible sur `LIBELLE_PORTEE` / `ORDRE_PORTEES`, que S2–S4 consomment.
   */
  it('le TYPE bat le `cd_sig` pour LRM AUSSI, pas seulement pour LRE', () => {
    expect(porteeLr({ cd_type_statut: 'LRM', cd_sig: 'EUROPE' }, REGION)).toBe('mondiale')
    expect(porteeLr({ cd_type_statut: 'LRE', cd_sig: 'WORLD' }, REGION)).toBe('europeenne')
  })

  /**
   * ⚠️ Les colonnes `bpchar` de GeoNature padent à droite. Un `'LRN '` non trimé retombait en
   * `'inconnue'` — et toutes les autres fonctions du module trimment déjà.
   */
  it('un `cd_type_statut` / `cd_sig` padé à droite (bpchar) garde sa portée', () => {
    expect(porteeLr({ cd_type_statut: 'LRN ' }, REGION)).toBe('nationale')
    expect(porteeLr({ cd_type_statut: 'LRE  ' }, REGION)).toBe('europeenne')
    expect(porteeLr({ cd_type_statut: 'LRR', cd_sig: 'INSEER32 ' }, REGION)).toBe(
      'regionale-courante'
    )
  })

  it('une Liste rouge non identifiée ⇒ `inconnue`, jamais confondue avec une portée réelle', () => {
    expect(porteeLr({ cd_type_statut: 'OSPAR', cd_sig: null }, REGION)).toBe('inconnue')
  })

  it('AC3 — il n’existe AUCUN bucket fourre-tout : chaque portée a un rang NOMMÉ', () => {
    for (const p of PORTEES_LR) {
      expect(PRIORITE_SELECTION_PORTEE[p]).toBeTypeOf('number')
      expect(ORDRE_PORTEES[p]).toBeTypeOf('number')
      expect(LIBELLE_PORTEE[p]).toBeTruthy()
    }
    // Les 3 tables couvrent EXACTEMENT le même jeu de portées (lu dans la source, pas recopié).
    expect(Object.keys(PRIORITE_SELECTION_PORTEE).sort()).toEqual([...PORTEES_LR].sort())
    expect(Object.keys(ORDRE_PORTEES).sort()).toEqual([...PORTEES_LR].sort())
    expect(Object.keys(LIBELLE_PORTEE).sort()).toEqual([...PORTEES_LR].sort())
  })

  it('AC3 — LRE et LRM ne sont plus « avalées » : elles ont un rang NOMMÉ, pas un défaut', () => {
    // Le grief d'AC3 est le SILENCE, pas le rang : chaque portée est nommée, distincte à
    // l'affichage (`ORDRE_PORTEES`), et plus aucune ne tombe dans un `return 3` par défaut.
    expect(ORDRE_PORTEES.europeenne).not.toBe(ORDRE_PORTEES.mondiale)
    expect(ORDRE_PORTEES.europeenne).toBeLessThan(ORDRE_PORTEES.inconnue)
    expect(ORDRE_PORTEES.mondiale).toBeLessThan(ORDRE_PORTEES.inconnue)
  })

  /**
   * ⚠️ **Assertion contre-intuitive n°2, et elle a coûté une régression.** S1 avait d'abord
   * placé `inconnue` DERRIÈRE les portées nommées (rang 4), au motif qu'une « Liste rouge
   * OSPAR » ne doit pas battre une LRM officielle. Le cas **symétrique** n'avait pas été
   * regardé : `isLR` admet tout `cd_type_statut` en `LR%`, donc une Liste Rouge wallonne
   * `LRW = EN` face à une `LRM = LC` sortait `LC`. Minoration — la classe de mensonge que
   * C1 et C2 existent pour tuer. À égalité, la gravité tranche, et elle ne minore jamais.
   */
  it('AC3 — `inconnue` reste à ÉGALITÉ des supranationales (sinon elle MINORE)', () => {
    expect(PRIORITE_SELECTION_PORTEE.inconnue).toBe(PRIORITE_SELECTION_PORTEE.mondiale)
    expect(PRIORITE_SELECTION_PORTEE.inconnue).toBe(PRIORITE_SELECTION_PORTEE.europeenne)
  })

  /**
   * ⚠️ Assertion **volontairement contre-intuitive**, et c'est son intérêt : elle fige le fait
   * que l'égalité LRE/LRM est un CHOIX, pas un reliquat. Les départager minorerait 2 des 4
   * taxons mesurés (cf. `classifyStatuts.caracterisation.test.ts`). Quiconque « finit le
   * travail » d'AC3 doit passer par ici et lire pourquoi.
   */
  it('AC3 — `europeenne` et `mondiale` restent à ÉGALITÉ de sélection (choix documenté)', () => {
    expect(PRIORITE_SELECTION_PORTEE.europeenne).toBe(PRIORITE_SELECTION_PORTEE.mondiale)
  })

  it('la sélection garde l’ordre historique : nationale devant régionale devant supranationale', () => {
    expect(PRIORITE_SELECTION_PORTEE.nationale).toBeLessThan(
      PRIORITE_SELECTION_PORTEE['regionale-courante']
    )
    expect(PRIORITE_SELECTION_PORTEE['regionale-courante']).toBeLessThan(
      PRIORITE_SELECTION_PORTEE['regionale-autre']
    )
    expect(PRIORITE_SELECTION_PORTEE['regionale-autre']).toBeLessThan(
      PRIORITE_SELECTION_PORTEE.europeenne
    )
  })

  /**
   * ⚠️ LRR et ZDET posent la MÊME question (« ce `cd_sig` est-il de ma région ? ») et
   * répondaient chacune dans sa fonction. S1 en fait deux appelants d'un prédicat unique.
   */
  it('`estSigRegionCourante` est le prédicat UNIQUE, partagé par LRR et ZDET', () => {
    expect(estSigRegionCourante('INSEER32', REGION)).toBe(true)
    expect(estSigRegionCourante('inseer32', REGION)).toBe(true) // insensible à la casse
    expect(estSigRegionCourante('INSEED80', REGION)).toBe(true) // code département (ZDET)
    expect(estSigRegionCourante('INSEER84', REGION)).toBe(false)
    expect(estSigRegionCourante(null, REGION)).toBe(false)
    expect(estSigRegionCourante('', REGION)).toBe(false)
    expect(estSigRegionCourante('INSEER32', [])).toBe(false) // défaut neutre
  })

  it('accepte indifféremment un tableau ou un Set pré-normalisé (même verdict)', () => {
    const set = normaliserRegionRef(REGION)
    for (const sig of ['INSEER32', 'INSEER84', '']) {
      expect(estSigRegionCourante(sig, set)).toBe(estSigRegionCourante(sig, REGION))
      expect(porteeLr({ cd_type_statut: 'LRR', cd_sig: sig }, set)).toBe(
        porteeLr({ cd_type_statut: 'LRR', cd_sig: sig }, REGION)
      )
    }
  })

  /**
   * ⚠️ **Le test ci-dessus ne pouvait pas voir le piège** : il ne construit son `Set` que via
   * `normaliserRegionRef`. Un appelant de S2–S7 écrivant le geste naturel `new Set(regionRef)`
   * obtenait le verdict INVERSE du tableau équivalent — donc toutes les LRR et ZDET du tenant
   * rétrogradées, sans erreur, avec des badges plausibles. Rien dans `ReadonlySet<string>` ne
   * distingue les deux.
   */
  it('un `Set` construit à la main donne le MÊME verdict que le tableau équivalent', () => {
    const brut = ['inseer32', 'INSEED80 ', 'Inseer22']
    for (const sig of ['INSEER32', 'inseer32', 'INSEED80', 'INSEER22', 'INSEER84']) {
      expect(estSigRegionCourante(sig, new Set(brut))).toBe(estSigRegionCourante(sig, brut))
    }
    expect(estSigRegionCourante('INSEER32', new Set(['inseer32']))).toBe(true)
  })

  /**
   * ⚠️ Le matching est **exact**, jamais `LIKE '%…%'` : l'ancien `isPicardieRegional`
   * (`cd_sig LIKE '%PIC%'`) était du code MORT sur les vraies données, où `cd_sig` vaut
   * `INSEER22`. Il ne matchait jamais — en silence.
   */
  it('ne matche PAS par sous-chaîne (le piège de l’ancien `isPicardieRegional`)', () => {
    expect(estSigRegionCourante('INSEER3', REGION)).toBe(false)
    expect(estSigRegionCourante('INSEER322', REGION)).toBe(false)
  })

  it('l’ordre d’AFFICHAGE va du plus local au plus global — et DIFFÈRE de la sélection', () => {
    const parAffichage = [...PORTEES_LR].sort((a, b) => ORDRE_PORTEES[a] - ORDRE_PORTEES[b])
    expect(parAffichage).toEqual([
      'regionale-courante',
      'regionale-autre',
      'nationale',
      'europeenne',
      'mondiale',
      'inconnue',
    ])
    // Deux questions distinctes ⇒ deux ordres. Les fusionner casserait l'un des deux.
    expect(ORDRE_PORTEES.nationale).not.toBe(PRIORITE_SELECTION_PORTEE.nationale)
  })
})

// ---------------------------------------------------------------------------
// AC4/AC5/AC6 — libellés de famille
// ---------------------------------------------------------------------------

describe('AC4 — normaliser : casse de phrase SSI tout en capitales', () => {
  it('`SENSIBILITE` → `Sensibilité`', () => {
    expect(libelleFamille('SENSIBILITE')).toBe('Sensibilité')
  })

  it('`PROTECTION WALLONNE` → `Protection wallonne` (valeur JAMAIS vue, règle appliquée)', () => {
    expect(libelleFamille('PROTECTION WALLONNE')).toBe('Protection wallonne')
  })

  it('`Liste rouge` inchangé (pas en capitales)', () => {
    expect(libelleFamille('Liste rouge')).toBe('Liste rouge')
  })

  /**
   * ⚠️ L'exclusion était un match **plein-chaîne** : `ZNIEFF` était protégé, mais
   * `ZNIEFF TYPE I` — la déclinaison la plus banale de cette famille — ressortait
   * `Znieff type i`. La règle doit s'appliquer à une valeur jamais vue (argument d'AC5 contre
   * la table de traduction) ; la borner à la seule forme observée sur un seul tenant la vidait.
   */
  it('l’acronyme garde ses capitales même DANS une famille composite', () => {
    expect(libelleFamille('ZNIEFF TYPE I')).toBe('ZNIEFF type i')
    expect(libelleFamille('INVENTAIRE ZNIEFF')).toBe('Inventaire ZNIEFF')
  })

  it('`ZNIEFF` inchangé — acronyme exclu explicitement', () => {
    expect(libelleFamille('ZNIEFF')).toBe('ZNIEFF')
  })

  /**
   * ⚠️ **L'ordre a changé en `backlog-statuts-s3` (décision D5 du jalon de dessin)** et il
   * est désormais celui d'AC1 : **risque** (Liste rouge) → **loi** (Protection,
   * Réglementation) → **engagement international** (Conventions, Directives) →
   * **inventaire** (ZNIEFF, Plan national). Deux inversions par rapport à S1
   * (Conventions↔Directives, ZNIEFF↔Plan national), qui n'avaient jamais été discutées :
   * elles ont été posées avant que le premier consommateur d'affichage n'existe.
   *
   * Le changement était sans risque au moment où il a été fait — `ordreFamille` n'avait
   * AUCUN consommateur d'affichage, S3 est le premier. Il ne le sera plus : à partir de
   * maintenant, toucher cette liste **réordonne le bloc statuts de toutes les fiches**.
   */
  it('les 8 familles de la base mesurée passent toutes par la règle sans dommage', () => {
    expect(FAMILLES_STATUT.map(libelleFamille)).toEqual([
      'Liste rouge',
      'Protection',
      'Réglementation',
      'Conventions internationales',
      'Directives européennes',
      'ZNIEFF',
      'Plan national',
      'Sensibilité',
    ])
  })

  it('null / vide / espaces ⇒ chaîne vide (jamais un crash)', () => {
    expect(libelleFamille(null)).toBe('')
    expect(libelleFamille(undefined)).toBe('')
    expect(libelleFamille('   ')).toBe('')
  })

  it('une famille déjà accentuée en capitales est traitée par la règle, pas ignorée', () => {
    expect(libelleFamille('PROTECTION RÉGIONALE')).toBe('Protection régionale')
  })
})

describe('AC5/AC6 — l’exception d’accentuation ne peut pas devenir une traduction', () => {
  /**
   * ⛔ **La garde qui empêche AC6 d'avaler AC5.** Désaccentuer la valeur doit redonner
   * *exactement* la casse de phrase de la clé. Y glisser `SENSIBILITE → 'Espèces sensibles'`
   * — une traduction — rougit ici. C'est ce qui borne mécaniquement l'exception à ce que son
   * nom dit qu'elle est.
   */
  it('chaque exception est une ACCENTUATION, mécaniquement vérifiée', () => {
    for (const [brut, accentue] of Object.entries(EXCEPTIONS_ACCENTUATION_FAMILLE)) {
      expect(sansAccents(accentue)).toBe(casseDePhrase(brut))
    }
  })

  it('une exception ne porte QUE des valeurs entièrement en capitales (sinon la règle ne passe pas)', () => {
    for (const brut of Object.keys(EXCEPTIONS_ACCENTUATION_FAMILLE)) {
      expect(brut).toBe(brut.toLocaleUpperCase('fr-FR'))
    }
  })

  it('aucun acronyme n’est simultanément une exception (les deux voies s’excluent)', () => {
    for (const brut of Object.keys(EXCEPTIONS_ACCENTUATION_FAMILLE)) {
      expect(ACRONYMES_FAMILLE.has(brut)).toBe(false)
    }
  })

  /**
   * ⛔ Le mode de panne (3) d'AC5 : une table de correspondance « s'évapore » sur un tenant
   * qu'elle ne connaît pas. Une normalisation, non — elle n'a rien appris.
   */
  it('une famille inconnue et en capitales est normalisée quand même (pas de silence)', () => {
    expect(libelleFamille('BESCHERMING VLAANDEREN')).toBe('Bescherming vlaanderen')
  })
})

// ---------------------------------------------------------------------------
// AC7 — garde auto-découvrante (versant unitaire ; versant DB = golden)
// ---------------------------------------------------------------------------

describe('AC7 — garde des familles', () => {
  it('l’ordre couvre exactement les familles connues, sans doublon', () => {
    expect(new Set(FAMILLES_STATUT).size).toBe(FAMILLES_STATUT.length)
    for (const f of FAMILLES_STATUT) expect(estFamilleConnue(f)).toBe(true)
  })

  it('les rangs sont contigus et sans trou (l’ordre est bien un ordre)', () => {
    expect(FAMILLES_STATUT.map(ordreFamille)).toEqual(FAMILLES_STATUT.map((_, i) => i))
  })

  it('une 9ᵉ famille est SIGNALÉE inconnue — c’est tout l’objet de la garde', () => {
    expect(estFamilleConnue('Protection wallonne')).toBe(false)
  })

  it('… mais elle n’est jamais MASQUÉE : elle passe en fin de liste', () => {
    expect(ordreFamille('Protection wallonne')).toBe(FAMILLES_STATUT.length)
    expect(libelleFamille('Protection wallonne')).toBe('Protection wallonne')
  })

  it('`estFamilleConnue` est EXACT : une correction de casse en amont doit être signalée', () => {
    // Condition de retrait de l'exception d'accentuation : le jour où la base livrera
    // « Sensibilité », ce prédicat rougira côté golden et l'exception pourra partir.
    expect(estFamilleConnue('Sensibilité')).toBe(false)
    expect(estFamilleConnue('SENSIBILITE')).toBe(true)
  })

  it('le golden DB existe et interroge bien `regroupement_type` (l’unitaire ne voit pas la base)', () => {
    const src = readFileSync(
      resolve(process.cwd(), 'scripts/golden_statuts_s1_familles.ts'),
      'utf8'
    )
    expect(src).toContain('regroupement_type')
    expect(src).toContain('estFamilleConnue')
  })
})

// ---------------------------------------------------------------------------
// AC12/AC13 — les deux pièges de famille
// ---------------------------------------------------------------------------

describe('AC12 — `Réglementation sans objet` reste et compte', () => {
  it('`REGLSO` est nommé comme piège, jamais comme exclusion', () => {
    expect(TYPES_AU_NOM_TROMPEUR).toContain('REGLSO')
  })

  it('sa famille est bien dans le bloc conservation (le nom trompe, le contenu non)', () => {
    expect(estFamilleConservation('Réglementation')).toBe(true)
    expect(estFamilleConnue('Réglementation')).toBe(true)
  })

  it('une ligne CNPN1 est rendue normalement — filtrer afficherait une absence', () => {
    const cnpn1: LigneStatut = {
      cd_type_statut: 'REGLSO',
      code_statut: 'CNPN1',
      regroupement_type: 'Réglementation',
      label_statut:
        "Dérogation soumise à l'avis du Conseil national de la protection de la nature : Article 1",
    }
    expect(renduStatut(cnpn1, 'pastille')).toBe('CNPN1')
    expect(estFamilleConservation(cnpn1.regroupement_type)).toBe(true)
  })
})

describe('AC13 — `SENSIBILITE` sort du bloc « statuts de conservation »', () => {
  it('n’est pas une famille de conservation', () => {
    expect(estFamilleConservation('SENSIBILITE')).toBe(false)
  })

  it('reste une famille CONNUE (elle existe, on ne prétend pas l’inverse)', () => {
    expect(estFamilleConnue('SENSIBILITE')).toBe(true)
  })

  it('l’exclusion résiste à une correction de casse en amont (comparaison normalisée)', () => {
    expect(estFamilleConservation('Sensibilité')).toBe(false)
    expect(estFamilleConservation('sensibilite')).toBe(false)
  })

  /**
   * ⚠️ **La première forme comparait à la chaîne EXACTE `'SENSIBILITE'`.** Une famille de
   * sensibilité nommée autrement — et le Debug Log note que `SENSIBILITE` agrège déjà
   * `SENSNAT` + `SENSREG`, donc une scission amont est le scénario banal — ressortait `true`,
   * c'est-à-dire **dans un bloc public**. Le coût de l'erreur est d'exposer une consigne de
   * floutage : le défaut doit être le restrictif, pas le permissif.
   */
  it('une famille de sensibilité DÉCLINÉE reste hors du bloc public', () => {
    expect(estFamilleConservation('SENSIBILITÉ RÉGIONALE')).toBe(false)
    expect(estFamilleConservation('SENSIBILITE FAUNE')).toBe(false)
    expect(estFamilleConservation('Sensibilité des espèces')).toBe(false)
  })

  it('les 7 autres familles restent dans le bloc conservation', () => {
    const conservation = FAMILLES_STATUT.filter(estFamilleConservation)
    expect(conservation).toHaveLength(FAMILLES_STATUT.length - 1)
    expect(conservation).not.toContain('SENSIBILITE')
  })

  it('famille vide / absente ⇒ hors conservation (pas de bloc rempli par défaut)', () => {
    expect(estFamilleConservation(null)).toBe(false)
    expect(estFamilleConservation('')).toBe(false)
  })
})

// ---------------------------------------------------------------------------
// AC8/AC9/AC10 — nom, phrase, code
// ---------------------------------------------------------------------------

describe('AC8 — nom ou phrase, jamais « joli / pas joli »', () => {
  it('les libellés UICN courts sont des NOMS', () => {
    for (const l of [
      'En danger critique',
      'En danger',
      'Vulnérable',
      'Quasi menacé',
      'Préoccupation mineure',
      'Données insuffisantes',
      'Disparue au niveau régional',
      'Eteinte au niveau mondial',
      "Eteint à l'état sauvage",
    ]) {
      expect(natureLibelle(l)).toBe('nom')
    }
  })

  it('`CR*` est une PHRASE — un trou dans la donnée, pas un défaut de mise en forme', () => {
    expect(natureLibelle("On ne sait pas si l'espèce n'est pas éteinte ou disparue")).toBe('phrase')
  })

  it('… donc sa pastille porte LE CODE (AC8, verbatim)', () => {
    const crEtoile: LigneStatut = {
      code_statut: 'CR*',
      label_statut: "On ne sait pas si l'espèce n'est pas éteinte ou disparue",
    }
    expect(renduStatut(crEtoile, 'pastille')).toBe('CR*')
  })

  it('le patron `… : …` fait une phrase quelle que soit la longueur', () => {
    expect(natureLibelle('Directive Habitat : Annexe II')).toBe('phrase')
  })

  it('le seuil est calibré au-dessus du plus long NOM UICN mesuré (27 car.)', () => {
    expect('Disparue au niveau régional'.length).toBeLessThanOrEqual(SEUIL_LIBELLE_NOM)
    expect("On ne sait pas si l'espèce n'est pas éteinte ou disparue".length).toBeGreaterThan(
      SEUIL_LIBELLE_NOM
    )
  })
})

/**
 * Les douze codes UICN de `LR_SEVERITY_RANK` (C1), en clé nue **ou** quotée. `CR*` est écarté :
 * son astérisque ne peut pas être une clé nue, et il est déjà couvert par `CR`.
 */
const MOTIFS_DICTIONNAIRE_UICN = ['EX', 'EW', 'RE', 'CR', 'EN', 'VU', 'NT', 'LC', 'DD', 'NA', 'NE'].map(
  (code) => new RegExp(`(?:\\b|['"])${code}['"]?\\s*:\\s*['"\`]`)
)

describe('AC9 — aucun dictionnaire global `code → libellé`', () => {
  /**
   * ⛔ Déjà prouvé faux **deux fois** sur la donnée réelle : `EX` porte deux libellés
   * (`Eteint` / `Eteinte au niveau mondial`) **et `NT` aussi** (`Quasi menacé` 1 276 taxons /
   * `Quasi menacée` 1 001) — le libellé est contextuel à la Liste Rouge de rattachement.
   */
  it('le même code rend DEUX libellés différents selon la ligne (EX, mesuré)', () => {
    const mondiale: LigneStatut = { code_statut: 'EX', label_statut: 'Eteinte au niveau mondial' }
    const autre: LigneStatut = { code_statut: 'EX', label_statut: 'Eteint' }
    expect(renduStatut(mondiale, 'infobulle')).toBe('Eteinte au niveau mondial')
    expect(renduStatut(autre, 'infobulle')).toBe('Eteint')
  })

  it('idem pour NT (accord au féminin selon le référentiel, mesuré)', () => {
    expect(renduStatut({ code_statut: 'NT', label_statut: 'Quasi menacé' }, 'infobulle')).toBe(
      'Quasi menacé'
    )
    expect(renduStatut({ code_statut: 'NT', label_statut: 'Quasi menacée' }, 'infobulle')).toBe(
      'Quasi menacée'
    )
  })

  /**
   * ⚠️ **La première forme de cette garde n'attrapait la faute écrite que d'UNE façon.** Elle
   * cherchait `/\bCR\s*:\s*['"]/` et `/\bVU\s*:\s*['"]/` : deux codes sur douze, et la seule
   * syntaxe à clé nue. `{ 'CR': 'En danger critique' }` (clé quotée) passait vert, comme
   * `{ EX: '…', NT: '…' }` (autres codes). Une garde qui ne voit qu'une orthographe de la
   * faute est une garde qui rassure. Les douze codes sont désormais couverts, clé nue **ou**
   * quotée, avec un contrôle anti-tautologie qui rejoue la faute et exige sa détection.
   */
  it('le module n’expose AUCUNE table indexée par code UICN', () => {
    for (const motif of MOTIFS_DICTIONNAIRE_UICN) {
      expect(CODE_MODULE).not.toMatch(motif)
    }
  })

  it('… et cette garde MORD : la faute qu’elle interdit est bien détectée', () => {
    const fautes = [
      "const T = { CR: 'En danger critique', VU: 'Vulnérable' }",
      "const T = { 'CR': 'En danger critique', 'VU': 'Vulnérable' }",
      'const T = { EX: "Eteint", NT: "Quasi menacé" }',
      "const T = { 'NE': 'Non évalué' }",
    ]
    for (const faute of fautes) {
      expect(MOTIFS_DICTIONNAIRE_UICN.some((m) => m.test(faute))).toBe(true)
    }
    // …et ne tire pas sur du code légitime (les portées ne sont pas des codes UICN).
    expect(MOTIFS_DICTIONNAIRE_UICN.some((m) => m.test("const T = { nationale: 'Nationale' }"))).toBe(
      false
    )
  })

  /**
   * ⛔ Garde anti-quatrième-exemplaire : la gravité UICN appartient à `especeStatuts.ts`
   * (C1). La redéfinir ici rejouerait la divergence à trois exemplaires de C2, un cran plus bas.
   */
  it('la GRAVITÉ n’est pas redéfinie ici (déléguée à C1)', () => {
    expect(CODE_MODULE).not.toContain('LR_SEVERITY_RANK')
    expect(CODE_MODULE).not.toContain('lrSeverityRank')
  })
})

describe('AC10 — trois niveaux de rendu, zéro ellipse', () => {
  const BERNE: LigneStatut = {
    cd_type_statut: 'BERN',
    code_statut: 'IBE1',
    regroupement_type: 'Conventions internationales',
    label_statut:
      "Convention relative à la conservation de la vie sauvage et du milieu naturel de l'Europe (Convention de Berne) : Annexe I",
  }

  it('pastille → le code seul', () => {
    expect(renduStatut(BERNE, 'pastille')).toBe('IBE1')
  })

  it('ligne → le fragment court précédé du code', () => {
    expect(renduStatut(BERNE, 'ligne')).toBe('IBE1 : Annexe I')
  })

  it('infobulle → la phrase ENTIÈRE, jamais coupée', () => {
    expect(renduStatut(BERNE, 'infobulle')).toBe(BERNE.label_statut)
  })

  it('le fragment est pris sur le DERNIER séparateur (un intitulé peut en contenir un)', () => {
    expect(fragmentCourt('Arrêté du 1er juillet : modifié : Article 2')).toBe('Article 2')
  })

  it('sans patron, il n’y a rien à raccourcir honnêtement ⇒ null', () => {
    expect(fragmentCourt('Préoccupation mineure')).toBeNull()
    expect(fragmentCourt(null)).toBeNull()
  })

  it('un libellé qui est un NOM est composé avec le code, pas jeté', () => {
    expect(renduStatut({ code_statut: 'VU', label_statut: 'Vulnérable' }, 'ligne')).toBe(
      'VU : Vulnérable'
    )
  })

  it('un libellé PHRASE sans patron ne pollue pas la ligne : le code seul', () => {
    expect(
      renduStatut(
        { code_statut: 'CR*', label_statut: "On ne sait pas si l'espèce n'est pas éteinte ou disparue" },
        'ligne'
      )
    ).toBe('CR*')
  })

  it('⛔ AUCUN niveau ne produit d’ellipse, sur les libellés les plus longs mesurés (210 car.)', () => {
    const long: LigneStatut = {
      code_statut: 'PN1',
      label_statut: `${'Arrêté fixant la liste des espèces animales protégées sur l’ensemble du territoire national et les modalités de leur protection '.padEnd(200, 'x')} : Article 2`,
    }
    for (const n of ['pastille', 'ligne', 'infobulle'] as const) {
      expect(renduStatut(long, n) ?? '').not.toMatch(/…|\.\.\./)
    }
  })

  /**
   * ⚠️ `null`, jamais `''` : une pastille vide est indistinguable d'une pastille absente à
   * l'œil — c'est exactement comme ça qu'une LRN à code vide a fait disparaître un `VU` de la
   * carte en C2, sans que rien ne casse.
   */
  it('code absent ⇒ `null` (rien à afficher), jamais une chaîne vide', () => {
    expect(renduStatut({ code_statut: '', label_statut: 'Vulnérable' }, 'pastille')).toBeNull()
    expect(renduStatut({ code_statut: '   ' }, 'ligne')).toBeNull()
    expect(renduStatut({}, 'infobulle')).toBeNull()
  })

  it('infobulle sans libellé retombe sur le code (on montre ce qu’on a de vrai)', () => {
    expect(renduStatut({ code_statut: 'VU' }, 'infobulle')).toBe('VU')
  })
})

// ---------------------------------------------------------------------------
// AC11 — citation
// ---------------------------------------------------------------------------

describe('AC11 — `full_citation` → texte brut', () => {
  it('décode `&amp;` (l’utilisateur ne doit pas le lire dans une citation)', () => {
    expect(texteBrutCitation('Dupont, A. &amp; Martin, B. 2018.')).toBe('Dupont, A. & Martin, B. 2018.')
  })

  /**
   * ⚠️ La balise est retirée **sans laisser d'espace**. La première forme livrée remplaçait par
   * `' '` et produisait `'…d’actions . LPO'` — une espace avant le point, sur les 50 411
   * citations balisées mesurées. Le test d'origine ne signalait pas le défaut : il l'inscrivait
   * dans l'attendu. Les balises de `full_citation` sont de l'emphase *à l'intérieur* d'une
   * phrase ; c'est la ponctuation de l'auteur qui doit rester collée.
   */
  it('retire `<em>` ET `<i>` (les deux sont présents en base) sans décoller la ponctuation', () => {
    expect(texteBrutCitation('Pilard, P. 2021. <em>Plan national d’actions</em>. LPO. 139 pp.')).toBe(
      'Pilard, P. 2021. Plan national d’actions. LPO. 139 pp.'
    )
    expect(texteBrutCitation('Valentin, B. 2010. <i>Plan national</i> Liparis loeselii')).toBe(
      'Valentin, B. 2010. Plan national Liparis loeselii'
    )
  })

  /**
   * ⚠️ **Le motif large `/<[^>]*>/` perdait la moitié de la citation.** `'< 250'` — un critère
   * UICN banal côté LRE — matchait jusqu'au `<i>` suivant. Silencieux : ni erreur, ni trace.
   */
  it('un `<` LITTÉRAL n’avale pas le texte jusqu’à la balise suivante', () => {
    expect(texteBrutCitation('Seuil < 250 individus matures. <i>Vipera</i> 2019.')).toBe(
      'Seuil < 250 individus matures. Vipera 2019.'
    )
  })

  /**
   * ⚠️ `String.fromCodePoint` **THROW** au-delà de `U+10FFFF`. `full_citation` vient d'un
   * référentiel externe que le module qualifie lui-même de non contrôlé : c'était la seule
   * fonction du module capable de crasher sa route appelante au lieu de dégrader.
   */
  it('une entité numérique HORS PLAGE est laissée telle quelle, jamais un throw', () => {
    expect(() => texteBrutCitation('Ref &#xFFFFFFFF; 2019.')).not.toThrow()
    expect(texteBrutCitation('Ref &#xFFFFFFFF; 2019.')).toBe('Ref &#xFFFFFFFF; 2019.')
    expect(texteBrutCitation('Ref &#1114112; 2019.')).toBe('Ref &#1114112; 2019.')
    // `U+0000` est le SEPARATEUR_CLE : jamais injecté dans du texte affichable.
    expect(texteBrutCitation('Ref &#0; 2019.')).not.toContain(SEPARATEUR_CLE)
  })

  /**
   * ⚠️ Un littéral d'objet hérite d'`Object.prototype` : `ENTITES_NOMMEES['constructor']` ne
   * vaut pas `undefined` mais la fonction `Object`, que `replace` coerce en son code source.
   * Le seul test d'entité inconnue livré (`&zzz;`) choisissait la seule classe de nom qui ne
   * collisionne pas — il ne pouvait pas rougir.
   */
  it('une entité au nom d’une méthode d’`Object.prototype` reste du texte', () => {
    for (const nom of ['constructor', 'toString', 'valueOf', 'hasOwnProperty']) {
      expect(texteBrutCitation(`Ref &${nom}; 2019.`)).toBe(`Ref &${nom}; 2019.`)
    }
  })

  it('citation réelle mesurée (entité + balise dans la même chaîne)', () => {
    const brut =
      'Jeanne, F., Dautrey, E. &amp; Lizot, P. 2018. <em>Plan national d’actions en faveur du crabier blanc</em>. DEAL.'
    const out = texteBrutCitation(brut)
    expect(out).toContain('& Lizot')
    expect(out).not.toContain('&amp;')
    expect(out).not.toMatch(/<[^>]+>/)
  })

  it('un `&` BRUT (non échappé) est laissé tel quel — les deux formes coexistent en base', () => {
    expect(texteBrutCitation('Riethmuller, M. & Giloux, Y. 2012.')).toBe(
      'Riethmuller, M. & Giloux, Y. 2012.'
    )
  })

  /**
   * ⚠️ **Le test qui justifie l'ordre de la fonction.** `&lt;i&gt;` est un `<i>` *littéral*
   * voulu par l'auteur. Décoder d'abord en ferait une vraie balise, que le nettoyage
   * supprimerait ensuite : du texte disparaît de la citation, silencieusement.
   */
  it('un `<i>` ÉCHAPPÉ survit comme texte (on retire les balises AVANT de décoder)', () => {
    expect(texteBrutCitation('Le marqueur &lt;i&gt; est cité ici.')).toBe(
      'Le marqueur <i> est cité ici.'
    )
  })

  it('ne rend jamais de HTML exécutable, même sur une entrée hostile du référentiel', () => {
    const out = texteBrutCitation('<script>alert(1)</script>Durand, C. 2020.')
    expect(out).not.toContain('<script>')
    expect(out).toContain('Durand, C. 2020.')
  })

  it('décode les entités numériques (décimales et hexadécimales)', () => {
    expect(texteBrutCitation('L&#39;Homme &#x26; la nature')).toBe("L'Homme & la nature")
  })

  it('une entité INCONNUE est laissée telle quelle, jamais supprimée', () => {
    expect(texteBrutCitation('Valeur &zzz; conservée')).toBe('Valeur &zzz; conservée')
  })

  it('normalise les espaces laissés par le retrait des balises', () => {
    expect(texteBrutCitation('  A <i>b</i>   <em>c</em>  ')).toBe('A b c')
  })

  it('null / vide ⇒ chaîne vide', () => {
    expect(texteBrutCitation(null)).toBe('')
    expect(texteBrutCitation(undefined)).toBe('')
  })
})

// ---------------------------------------------------------------------------
// Pureté du module (AC1)
// ---------------------------------------------------------------------------

describe('AC1 — module PUR, consommable par un Client Component', () => {
  /**
   * ⚠️ **Ces deux gardes lisaient la source AVEC ses commentaires** — l'erreur que le docblock
   * de `CODE_MODULE` déclare pourtant « OBLIGATOIRE » d'éviter : une garde qui tire sur le
   * commentaire qui la justifie pousse à supprimer l'explication pour faire taire le test.
   * Et `not.toContain('pg')` testait une sous-chaîne de **deux caractères** : n'importe quel
   * mot la contenant rougissait, tandis que la vraie faute (`import … from 'pg'`) n'était
   * attrapée que par accident. On teste désormais la forme d'import, sur le code décommenté.
   */
  it('n’importe ni `pool` ni `db` (discipline betaFlags / shareConfig / layersConfig)', () => {
    expect(CODE_MODULE).not.toMatch(/from\s+['"][^'"]*\/db['"]/)
    expect(CODE_MODULE).not.toMatch(/from\s+['"]pg['"]/)
    expect(CODE_MODULE).not.toMatch(/from\s+['"][^'"]*\/pool['"]/)
    expect(CODE_MODULE).not.toContain("'server-only'")
  })

  it('… et cette garde MORD : un import serveur est bien détecté', () => {
    const fautes = [
      "import { Pool } from 'pg'",
      'import { Pool } from "pg"',
      "import pool from '@/lib/db'",
      "import 'server-only'",
    ]
    const motifs = [
      /from\s+['"][^'"]*\/db['"]/,
      /from\s+['"]pg['"]/,
      /from\s+['"][^'"]*\/pool['"]/,
    ]
    for (const faute of fautes) {
      expect(motifs.some((m) => m.test(faute)) || faute.includes("'server-only'")).toBe(true)
    }
  })

  it('n’importe RIEN de `especeStatuts` (sens unique, pas de cycle)', () => {
    expect(CODE_MODULE).not.toMatch(/from\s+['"][^'"]*especeStatuts['"]/)
  })
})
