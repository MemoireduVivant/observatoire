// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story `backlog-statuts-s6` — noyau pur de `admin_config['statuts_config']`.
 *
 * ⚠️ **La branche configurée n'est couvrable QUE ICI** : le serveur Playwright tourne sans
 * base, donc les E2E voient toujours la branche « défaut ». Même précédent que le shim
 * `share_menu`, `default_world` et `layers_config` — ne pas croire un E2E vert sur ce point.
 */
import { describe, it, expect } from 'vitest'
import {
  DEFAULT_STATUTS_CONFIG,
  estFamilleMasquee,
  estListeMasquee,
  gateListePreferee,
  resolveStatutsConfig,
  sanitizeStoredStatuts,
} from '@/lib/statutsConfig'
import { cleListeLr, estCleListeLr, parseCleListeLr } from '@/lib/statutsNomenclature'
import { DEFINITION_PATRIMONIALE_DEFAUT } from '@/lib/patrimoniale'

describe('cleListeLr — identité d’une Liste rouge (S1, story S6 D1)', () => {
  it('est le couple (cd_type_statut, cd_sig), normalisé', () => {
    expect(cleListeLr({ cd_type_statut: 'LRR', cd_sig: 'INSEER32' })).toBe('LRR|INSEER32')
    expect(cleListeLr({ cd_type_statut: ' lrn ', cd_sig: ' terfxfr ' })).toBe('LRN|TERFXFR')
  })

  it('distingue les DEUX Listes rouges régionales de la base mesurée — ce qu’une portée ne fait pas', () => {
    // F1 : `region_ref` vaut `null` sur la base mesurée ⇒ `porteeLr` classe les deux en
    // `'regionale-autre'`. Un réglage stocké par PORTÉE les masquerait ensemble.
    const a = cleListeLr({ cd_type_statut: 'LRR', cd_sig: 'INSEER32' })
    const b = cleListeLr({ cd_type_statut: 'LRR', cd_sig: 'INSEER22' })
    expect(a).not.toBe(b)
  })

  it('reste stable quand `cd_sig` est absent (base qui ne type pas ses supranationales)', () => {
    expect(cleListeLr({ cd_type_statut: 'LRE', cd_sig: null })).toBe('LRE|')
    expect(cleListeLr({ cd_type_statut: 'LRE' })).toBe('LRE|')
  })

  it('aller-retour : `parseCleListeLr` rend le couple, et `estCleListeLr` reconnaît la forme', () => {
    expect(parseCleListeLr('LRR|INSEER32')).toEqual({
      cd_type_statut: 'LRR',
      cd_sig: 'INSEER32',
    })
    expect(estCleListeLr('LRR|INSEER32')).toBe(true)
    // ⚠️ Une clé de FILTRE (3 segments) n'est PAS une clé de liste — les deux vivent dans le
    // même séparateur, et les confondre ferait masquer « toutes les LRN vulnérables ».
    expect(estCleListeLr('LRN|TERFXFR|VU')).toBe(false)
    expect(parseCleListeLr('LRN|TERFXFR|VU')).toBeNull()
    expect(estCleListeLr('VU')).toBe(false)
    expect(estCleListeLr('')).toBe(false)
  })
})

describe('resolveStatutsConfig — défaut = statu quo strict (AC2, AC3)', () => {
  it('sans ligne DB : pilule ON, aucune préférence, aucun masque', () => {
    for (const brut of [undefined, null, {}, DEFAULT_STATUTS_CONFIG]) {
      expect(resolveStatutsConfig(brut)).toEqual({
        carte: { pilule: true, listePreferee: null },
        fiche: { listesMasquees: [], famillesMasquees: [] },
        patrimoniale: DEFINITION_PATRIMONIALE_DEFAUT,
      })
    }
  })

  it('fail-open : une valeur illisible rend le STATU QUO, jamais un throw ni un observatoire vide', () => {
    // ⚠️ Sens de `getDefaultWorld` (statu quo), PAS celui de `resolveBetaFeatures` (OFF) ni
    // de `getAppMode` (permissif `'dual'`).
    for (const brut of ['couches', 42, [], [{ pilule: false }], { carte: 'oui' }]) {
      const r = resolveStatutsConfig(brut)
      expect(r.carte.pilule).toBe(true)
      expect(r.carte.listePreferee).toBeNull()
      expect(r.fiche.listesMasquees).toEqual([])
      expect(r.fiche.famillesMasquees).toEqual([])
    }
  })

  it('`pilule` suit l’idiome `=== false` : seul un `false` explicite éteint', () => {
    expect(resolveStatutsConfig({ carte: { pilule: false } }).carte.pilule).toBe(false)
    for (const v of [undefined, null, 0, '', 'false']) {
      expect(resolveStatutsConfig({ carte: { pilule: v } }).carte.pilule).toBe(true)
    }
  })

  it('`liste_preferee` est normalisée, et une valeur qui n’est pas une clé de liste est ignorée', () => {
    expect(resolveStatutsConfig({ carte: { liste_preferee: ' lrr|inseer32 ' } }).carte.listePreferee).toBe(
      'LRR|INSEER32'
    )
    for (const v of ['', '   ', 'VU', 'LRN|TERFXFR|VU', 42, {}, null]) {
      expect(resolveStatutsConfig({ carte: { liste_preferee: v } }).carte.listePreferee).toBeNull()
    }
  })

  it('les masques sont des tableaux de chaînes ; tout le reste est écarté sans throw', () => {
    const r = resolveStatutsConfig({
      fiche: { listes_masquees: ['LRE|EUROPE', 42, null, ' lrm|world '], familles_masquees: ['ZNIEFF', {}] },
    })
    expect(r.fiche.listesMasquees).toEqual(['LRE|EUROPE', 'LRM|WORLD'])
    expect(r.fiche.famillesMasquees).toEqual(['ZNIEFF'])
  })

  it('⚠️ NE VALIDE PAS les membres contre une énumération (AC7) — une entrée orpheline reste inerte', () => {
    // Une liste disparue de la base reste masquée : si elle revient, elle est de nouveau
    // masquée comme l'admin l'avait voulu. C'est le comportement CORRECT, pas un oubli.
    const r = resolveStatutsConfig({
      fiche: { listes_masquees: ['LRW|WALLONIE'], familles_masquees: ['Protection wallonne'] },
    })
    expect(r.fiche.listesMasquees).toEqual(['LRW|WALLONIE'])
    expect(r.fiche.famillesMasquees).toEqual(['Protection wallonne'])
  })
})

describe('estListeMasquee / estFamilleMasquee', () => {
  const conf = resolveStatutsConfig({
    fiche: { listes_masquees: ['LRE|EUROPE'], familles_masquees: ['ZNIEFF'] },
  })

  it('masque la ligne dont la liste est masquée, et elle seule', () => {
    expect(estListeMasquee(conf, { cd_type_statut: 'LRE', cd_sig: 'EUROPE' })).toBe(true)
    expect(estListeMasquee(conf, { cd_type_statut: 'lre', cd_sig: ' europe ' })).toBe(true)
    expect(estListeMasquee(conf, { cd_type_statut: 'LRN', cd_sig: 'TERFXFR' })).toBe(false)
  })

  it('la famille se compare NORMALISÉE (casse + accents) — une correction en amont ne démasque pas', () => {
    expect(estFamilleMasquee(conf, 'ZNIEFF')).toBe(true)
    expect(estFamilleMasquee(conf, ' znieff ')).toBe(true)
    // ⚠️ Exact-normalisé, JAMAIS un préfixe : `estFamilleConservation` (S1) teste un préfixe
    // parce que le coût d'y échouer est d'exposer une consigne de floutage. Ici l'erreur
    // symétrique — masquer une famille que l'admin n'a pas cochée — est celle qui coûte.
    expect(estFamilleMasquee(conf, 'ZNIEFF TYPE I')).toBe(false)
    expect(estFamilleMasquee(conf, 'Liste rouge')).toBe(false)
    expect(estFamilleMasquee(conf, '')).toBe(false)
  })

  it('sans masque, rien n’est masqué', () => {
    const vierge = resolveStatutsConfig(undefined)
    expect(estListeMasquee(vierge, { cd_type_statut: 'LRE', cd_sig: 'EUROPE' })).toBe(false)
    expect(estFamilleMasquee(vierge, 'ZNIEFF')).toBe(false)
  })
})

describe('gateListePreferee — PÉRIMÈTRE > PRÉFÉRENCE, normalisé à la LECTURE (AC8, D4)', () => {
  it('honore la préférence quand la liste n’est pas masquée', () => {
    const conf = resolveStatutsConfig({ carte: { liste_preferee: 'LRR|INSEER32' } })
    expect(gateListePreferee(conf)).toBe('LRR|INSEER32')
  })

  it('la laisse tomber quand la liste préférée est elle-même masquée', () => {
    const conf = resolveStatutsConfig({
      carte: { liste_preferee: 'LRR|INSEER32' },
      fiche: { listes_masquees: ['LRR|INSEER32'] },
    })
    // ⚠️ L'état incohérent est LÉGAL en base et n'est JAMAIS réparé (doctrine
    // `app_mode`/`default_world`) : la valeur stockée est une intention, la résolue un effet.
    expect(conf.carte.listePreferee).toBe('LRR|INSEER32')
    expect(gateListePreferee(conf)).toBeNull()
  })

  it('sans préférence, rend `null` (la règle par défaut tranche)', () => {
    expect(gateListePreferee(resolveStatutsConfig(undefined))).toBeNull()
  })
})

describe('sanitizeStoredStatuts — PRÉSERVE l’absence (ce que `resolve` matérialise)', () => {
  it('une valeur vierge reste vierge : rien n’est figé en base au premier enregistrement', () => {
    // ⚠️ Reposter une valeur RÉSOLUE figerait `pilule: true` et les deux tableaux vides pour
    // toujours — et un 3ᵉ réglage ajouté plus tard serait invisible à vie pour ce tenant.
    expect(sanitizeStoredStatuts(undefined)).toEqual({})
    expect(sanitizeStoredStatuts({})).toEqual({})
    expect(sanitizeStoredStatuts('couches')).toEqual({})
  })

  it('écarte les clés inconnues — sinon le schéma `.strict()` rejette en 400 et plus rien ne passe', () => {
    expect(
      sanitizeStoredStatuts({ carte: { pilule: false, inconnu: 1 }, fiche: {}, autre: 'x' })
    ).toEqual({ carte: { pilule: false } })
  })

  it('conserve chaque champ posé, clé par clé', () => {
    expect(
      sanitizeStoredStatuts({
        carte: { liste_preferee: 'LRN|TERFXFR' },
        fiche: { familles_masquees: ['ZNIEFF'] },
      })
    ).toEqual({
      carte: { liste_preferee: 'LRN|TERFXFR' },
      fiche: { familles_masquees: ['ZNIEFF'] },
    })
  })

  it('un tableau VIDE explicite est conservé (l’admin a tout décoché puis tout recoché)', () => {
    expect(sanitizeStoredStatuts({ fiche: { listes_masquees: [] } })).toEqual({
      fiche: { listes_masquees: [] },
    })
  })
})

describe('sanitizeStoredStatuts — ne reposte que ce que le schéma d’écriture accepte', () => {
  it('⛔ une entrée MALFORMÉE posée hors UI est écartée du payload, jamais renvoyée telle quelle', () => {
    // ⚠️ Sans ce filtre, l'écran reprenait la valeur illégale et la re-postait ⇒ 400 Zod ⇒
    // **plus aucun enregistrement de la section ne passait**, pour une valeur que l'admin
    // n'avait pas saisie, avec un toast rouge ne désignant aucun champ. Doctrine `seedFromRaw`
    // du composeur `/admin/arbre-vivant`, appliquée dans le sens inverse. Revue adverse S6.
    const out = sanitizeStoredStatuts({
      fiche: {
        listes_masquees: [
          'LRN', // 1 segment — clé de liste invalide
          'LRN|TERFXFR|VU', // 3 segments — c'est une clé de FILTRE, pas une liste
          'X'.repeat(201), // au-delà du `.max(200)` du schéma
          'LRR|INSEER32', // la seule légale
        ],
      },
    })
    expect(out.fiche?.listes_masquees).toEqual(['LRR|INSEER32'])
  })

  it('⛔ écarter n’est pas RÉPARER : rien n’est réécrit à la place', () => {
    const out = sanitizeStoredStatuts({ fiche: { listes_masquees: ['LRN'] } })
    // Le tableau existe (l'admin a bien un masque enregistré, fût-il vide après filtrage) et
    // ne contient aucune valeur inventée.
    expect(out.fiche?.listes_masquees).toEqual([])
  })

  it('une clé VALIDE mais absente de la base reste, elle (AC7 — orpheline, inerte)', () => {
    // La distinction est le tout du contrat : `'LRW|WALLONIE'` est une clé BIEN FORMÉE dont la
    // liste n'existe pas (encore) sur ce tenant. La retirer serait une réparation silencieuse.
    const out = sanitizeStoredStatuts({ fiche: { listes_masquees: ['LRW|WALLONIE'] } })
    expect(out.fiche?.listes_masquees).toEqual(['LRW|WALLONIE'])
  })
})

/**
 * Story `backlog-patrimoniale-definition-instance` (AC3) — la troisième moitié, `patrimoniale`.
 * ⚠️ Idiome INVERSE du reste de la clé : on stocke l'INCLUSION (`categories_lr`), parce que les
 * catégories UICN sont un ensemble fixe, connu à la compilation.
 */
describe('resolveStatutsConfig — moitié `patrimoniale` (AC3)', () => {
  const cats = (stored: unknown) => [...resolveStatutsConfig(stored).patrimoniale.categoriesLr].sort()

  it('absente : le défaut D-LR3 (sans DD, avec les disparues, protection comprise)', () => {
    for (const brut of [undefined, {}, { patrimoniale: {} }, { patrimoniale: 'oui' }, { patrimoniale: [] }]) {
      const r = resolveStatutsConfig(brut).patrimoniale
      expect([...r.categoriesLr].sort()).toEqual(['CR', 'CR*', 'EN', 'EW', 'EX', 'NT', 'RE', 'VU'])
      expect(r.protection).toBe(true)
    }
  })

  it('le défaut s’applique champ par champ', () => {
    expect(resolveStatutsConfig({ patrimoniale: { protection: false } }).patrimoniale).toEqual({
      categoriesLr: DEFINITION_PATRIMONIALE_DEFAUT.categoriesLr,
      protection: false,
    })
    const r = resolveStatutsConfig({ patrimoniale: { categories_lr: ['CR'] } }).patrimoniale
    expect([...r.categoriesLr]).toEqual(['CR'])
    expect(r.protection).toBe(true)
  })

  it('les codes sont normalisés, les codes inconnus écartés', () => {
    expect(cats({ patrimoniale: { categories_lr: [' vu ', 'cr*', 'XX', 42, null, 'LRN|TERFXFR', 'DD'] } })).toEqual([
      'CR*',
      'DD',
      'VU',
    ])
  })

  it('une liste VIDE est légale : seule la protection compte', () => {
    expect(cats({ patrimoniale: { categories_lr: [] } })).toEqual([])
    // Une liste qui ne contient QUE des codes inconnus se vide aussi : l'admin a enregistré
    // une liste, on ne lui substitue pas le défaut.
    expect(cats({ patrimoniale: { categories_lr: ['XX'] } })).toEqual([])
  })

  it('`protection` : seul un booléen est lu, tout le reste rend le défaut', () => {
    for (const v of ['false', 0, null, {}]) {
      expect(resolveStatutsConfig({ patrimoniale: { protection: v } }).patrimoniale.protection).toBe(true)
    }
  })
})

describe('sanitizeStoredStatuts — moitié `patrimoniale` (AC3)', () => {
  it('préserve l’absence, champ par champ', () => {
    expect(sanitizeStoredStatuts({ patrimoniale: {} })).toEqual({})
    expect(sanitizeStoredStatuts({ patrimoniale: { protection: false } })).toEqual({
      patrimoniale: { protection: false },
    })
    expect(sanitizeStoredStatuts({ patrimoniale: { categories_lr: ['CR'] } })).toEqual({
      patrimoniale: { categories_lr: ['CR'] },
    })
  })

  it('ne reposte que des codes connus, normalisés et sans doublon (ce que le schéma accepte)', () => {
    expect(
      sanitizeStoredStatuts({ patrimoniale: { categories_lr: [' vu ', 'VU', 'XX', 42, 'cr*'], inconnu: 1 } })
    ).toEqual({ patrimoniale: { categories_lr: ['VU', 'CR*'] } })
  })

  it('un tableau VIDE explicite est conservé', () => {
    expect(sanitizeStoredStatuts({ patrimoniale: { categories_lr: [] } })).toEqual({
      patrimoniale: { categories_lr: [] },
    })
  })
})
