// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story `backlog-bandeau-1-contrat-disposition-bandeau` : la section ouverte au chargement, la règle
 * des sections ouvertes et la disposition `lateral` au contrat de `layout_config`.
 *
 * Preuve unitaire seulement (méta-patron 9) : aucun lecteur ne lit encore ces champs. Les noms des
 * tests sont cités par le journal des mutations de la story ; ne pas les renommer sans le mettre à jour.
 */
import { describe, it, expect } from 'vitest'
import type { z } from 'zod'
import {
  DISPOSITIONS,
  PRESENTATION_PAR_DEFAUT,
  SECTIONS_OUVERTES,
  catalogueDuMonde,
  refusEcrasement,
  refusPointeurSection,
  resolveLayoutConfig,
  retirerInconnus,
  sanitizeStoredLayoutConfig,
} from '@/lib/layoutConfig'
import {
  ADMIN_SCHEMAS,
  layoutConfigFragmentSchema,
  layoutConfigSchema,
  layoutEspeceSchema,
  layoutTerritoireSchema,
  previewAdminConfigSchema,
} from '@/lib/adminSchemas'
import { MONDES, type Monde } from '@/lib/appModeCore'

// ─── Outils ──────────────────────────────────────────────────────────────────

const SANS_HISTORIQUE = { stats_config: undefined, visu_config: undefined }
const CAT = { territoire: catalogueDuMonde('territoire'), espece: catalogueDuMonde('espece') }
const COMMUNES = CAT.territoire.filter((k) => CAT.espece.includes(k))
const [A, B, C] = COMMUNES
const stat = (cle: string) => ({ type: 'stat', cle })
const section = (id: string, titre: string, blocs: unknown[]) => ({ type: 'section', id, titre, blocs })
const ligne = (mondes: Record<string, unknown>) => ({ version: 1, mondes })
const resoudre = (monde: Monde, stored: unknown) => resolveLayoutConfig(monde, stored, SANS_HISTORIQUE)
const schemaDu = (monde: Monde) => (monde === 'territoire' ? layoutTerritoireSchema : layoutEspeceSchema)

const ID1 = 'sec-aaaaaa'
const ID2 = 'sec-bbbbbb'
const ABSENT = 'sec-zzzzzz'
/** Une disposition que ce code ne connaît pas : la prochaine, fictive. */
const INCONNUE = 'mosaique'

/** Deux sections lisibles et une stat de racine. */
const BLOCS = [stat(A), section(ID1, 'Un', [stat(B)]), section(ID2, 'Deux', [stat(C)])]

function cheminsRefus(schema: z.ZodType, v: unknown) {
  const r = schema.safeParse(v)
  expect(r.success).toBe(false)
  return (r.error?.issues ?? []).map((i) => `${i.path.map(String).join('.')} | ${i.message}`)
}

// ─── AC1 : constantes, types, défauts ────────────────────────────────────────

describe('AC1, constantes et défauts', () => {
  // Story `backlog-bandeau-5` : une seule liste, lue et écrite (`DISPOSITIONS_ECRIVABLES` supprimée).
  it('DISPOSITIONS lit et écrit `lateral`', () => {
    expect([...DISPOSITIONS]).toEqual(['classique', 'lateral'])
  })

  it('SECTIONS_OUVERTES : visiteur, une, toutes', () => {
    expect([...SECTIONS_OUVERTES]).toEqual(['visiteur', 'une', 'toutes'])
  })

  for (const monde of MONDES) {
    it(`${monde} : défaut sections_ouvertes = visiteur, aucun section_initiale, gelé`, () => {
      const d = PRESENTATION_PAR_DEFAUT[monde]
      expect(d.sections_ouvertes).toBe('visiteur')
      expect('section_initiale' in d).toBe(false)
      expect(Object.isFrozen(d)).toBe(true)
      const r = resoudre(monde, undefined).presentation
      expect(r.sections_ouvertes).toBe('visiteur')
      expect('section_initiale' in r).toBe(false)
    })
  }
})

// ─── AC2 : la lecture de sections_ouvertes ───────────────────────────────────

describe('AC2, lecture de sections_ouvertes', () => {
  for (const monde of MONDES) {
    for (const valeur of SECTIONS_OUVERTES) {
      it(`${monde} : sections_ouvertes ${valeur} lue, monde lisible`, () => {
        const r = resoudre(monde, ligne({ [monde]: { blocs: BLOCS, presentation: { sections_ouvertes: valeur } } }))
        expect(r.origine).toBe('reglee')
        expect(r.inconnus).toEqual([])
        expect(r.presentation.sections_ouvertes).toBe(valeur)
      })
    }

    it.each([['inconnue'], [3], [null]])(`${monde} : sections_ouvertes illisible (%s) écartée, visiteur, monde lisible`, (valeur) => {
      const stored = ligne({ [monde]: { blocs: BLOCS, presentation: { sections_ouvertes: valeur } } })
      const r = resoudre(monde, stored)
      expect(r.origine).toBe('reglee')
      expect(r.inconnus).toEqual([])
      expect(r.presentation.sections_ouvertes).toBe('visiteur')
      const s = sanitizeStoredLayoutConfig(stored) as { mondes: Record<string, { presentation: object }> }
      expect(s.mondes[monde].presentation).toEqual({})
    })
  }
})

// ─── AC3 : la lecture de section_initiale ────────────────────────────────────

describe('AC3, lecture de section_initiale', () => {
  for (const monde of MONDES) {
    it(`${monde} : pointeur vers une section lisible gardé partout`, () => {
      const valeur = { blocs: BLOCS, presentation: { section_initiale: ID2 } }
      const stored = ligne({ [monde]: valeur })
      const r = resoudre(monde, stored)
      expect(r.origine).toBe('reglee')
      expect(r.presentation.section_initiale).toBe(ID2)
      const s = sanitizeStoredLayoutConfig(stored) as { mondes: Record<string, { presentation: object }> }
      expect(s.mondes[monde].presentation).toEqual({ section_initiale: ID2 })
      expect(retirerInconnus(monde, stored).presentation).toEqual({ section_initiale: ID2 })
    })

    const ECARTES: [string, Record<string, unknown>][] = [
      ['pointeur vers aucune section', { blocs: BLOCS, presentation: { section_initiale: ABSENT } }],
      ['pointeur hors forme (titre)', { blocs: BLOCS, presentation: { section_initiale: 'Un' } }],
      ['pointeur nombre', { blocs: BLOCS, presentation: { section_initiale: 42 } }],
      ['pointeur null', { blocs: BLOCS, presentation: { section_initiale: null } }],
      ['pointeur vers une section aplatie (titre vide)', { blocs: [section(ID1, '   ', [stat(A)]), section(ID2, 'Deux', [])], presentation: { section_initiale: ID1 } }],
      ['pointeur vers un id en double (seconde occurrence aplatie)', { blocs: [section(ID2, 'Deux', []), section(ID1, 'Un', []), section(ID1, 'Trois', [])], presentation: { section_initiale: ID1, titres: 'page' } }],
      ['pointeur sans blocs', { presentation: { section_initiale: ID1 } }],
      ['pointeur avec blocs vides', { blocs: [], presentation: { section_initiale: ID1 } }],
    ]

    it.each(ECARTES)(`${monde} : %s : écarté du résolu, de l’assaini et de retirerInconnus, monde lisible`, (nom, valeur) => {
      const stored = ligne({ [monde]: valeur })
      const r = resoudre(monde, stored)
      expect(r.origine).not.toBe('illisible')
      expect(r.inconnus).toEqual([])
      // L'id en double : la première section garde l'id, le pointeur reste valable.
      if (nom.startsWith('pointeur vers un id en double')) {
        expect(r.presentation.section_initiale).toBe(ID1)
        return
      }
      expect('section_initiale' in r.presentation).toBe(false)
      const s = sanitizeStoredLayoutConfig(stored) as { mondes: Record<string, { presentation?: Record<string, unknown> }> }
      expect(s.mondes[monde].presentation && 'section_initiale' in s.mondes[monde].presentation!).toBe(false)
      const sortie = retirerInconnus(monde, stored)
      expect('section_initiale' in sortie.presentation).toBe(false)
      expect(schemaDu(monde).safeParse(sortie).success).toBe(true)
      expect(layoutConfigSchema.safeParse(sanitizeStoredLayoutConfig(stored)).error?.issues ?? []).toEqual([])
    })

    it(`${monde} : un monde illisible garde son pointeur valide à la sortie de retirerInconnus`, () => {
      const stored = ligne({ [monde]: { blocs: [...BLOCS, { type: 'bloc_fictif' }], presentation: { section_initiale: ID1, futur: 1 } } })
      expect(resoudre(monde, stored).origine).toBe('illisible')
      const sortie = retirerInconnus(monde, stored)
      expect(sortie.presentation).toEqual({ section_initiale: ID1 })
      expect(schemaDu(monde).safeParse(sortie).success).toBe(true)
      expect(resoudre(monde, ligne({ [monde]: sortie })).origine).toBe('reglee')
    })
  }
})

// ─── AC4 : lateral est lue ───────────────────────────────────────────────────

describe('AC4, lateral lue', () => {
  for (const monde of MONDES) {
    it(`${monde} : lateral stockée ⇒ monde réglé, disposition résolue lateral`, () => {
      const valeur = { blocs: BLOCS, presentation: { disposition: 'lateral', sections_ouvertes: 'une' } }
      const stored = ligne({ [monde]: valeur })
      const r = resoudre(monde, stored)
      expect(r.origine).toBe('reglee')
      expect(r.inconnus).toEqual([])
      expect(r.presentation.disposition).toBe('lateral')
      const s = sanitizeStoredLayoutConfig(stored) as { mondes: Record<string, unknown> }
      expect(s.mondes[monde]).not.toBe(valeur)
      expect(s.mondes[monde]).toEqual(valeur)
      expect(refusEcrasement(stored, { mondes: { [monde]: { blocs: BLOCS } } })).toBeNull()
    })

    it(`${monde} : disposition '${INCONNUE}' ⇒ monde illisible, jamais effacé`, () => {
      const valeur = { blocs: BLOCS, presentation: { disposition: INCONNUE } }
      const stored = ligne({ [monde]: valeur })
      const r = resoudre(monde, stored)
      expect(r.origine).toBe('illisible')
      expect(r.inconnus).toContain(`mondes.${monde}.presentation.disposition`)
      expect(r.presentation.disposition).toBe('classique')
      expect((sanitizeStoredLayoutConfig(stored) as { mondes: Record<string, unknown> }).mondes[monde]).toBe(valeur)
      expect(refusEcrasement(stored, { mondes: { [monde]: { blocs: BLOCS } } })?.champ).toBe(`mondes.${monde}`)
      const sortie = retirerInconnus(monde, stored)
      expect(sortie.presentation).toEqual({})
      expect(resoudre(monde, ligne({ [monde]: sortie })).origine).toBe('reglee')
    })
  }
})

// ─── AC5 (amendé par `backlog-bandeau-5`) : lateral écrivable, la suivante refusée ──

describe('AC5, lateral écrite, une disposition inconnue refusée', () => {
  for (const monde of MONDES) {
    it(`${monde} : ligne entière et fragment acceptent lateral, refusent une inconnue en nommant disposition`, () => {
      expect(ADMIN_SCHEMAS.layout_config).toBe(layoutConfigSchema)
      const lateral = { disposition: 'lateral' }
      expect(layoutConfigSchema.safeParse(ligne({ [monde]: { presentation: lateral } })).error?.issues ?? []).toEqual([])
      expect(layoutConfigFragmentSchema.safeParse({ mondes: { [monde]: { presentation: lateral } } }).error?.issues ?? []).toEqual([])
      const inconnue = { disposition: INCONNUE }
      expect(cheminsRefus(layoutConfigSchema, ligne({ [monde]: { presentation: inconnue } })).join('\n')).toContain(
        `mondes.${monde}.presentation.disposition`,
      )
      expect(cheminsRefus(layoutConfigFragmentSchema, { mondes: { [monde]: { presentation: inconnue } } }).join('\n')).toContain(
        `mondes.${monde}.presentation.disposition`,
      )
    })
  }
})

// ─── AC6 : lateral passe l'aperçu, et seulement l'aperçu ─────────────────────

describe('AC6, aperçu', () => {
  // Story `backlog-bandeau-5` : l'exception est retirée, la doctrine D1 tient sans réserve.
  it('previewAdminConfigSchema porte le schéma d’écriture de la ligne, même objet', () => {
    expect(previewAdminConfigSchema.shape.layout_config.unwrap()).toBe(layoutConfigSchema)
  })

  for (const monde of MONDES) {
    it(`${monde} : lateral acceptée par le schéma d’aperçu`, () => {
      const charge = { layout_config: ligne({ [monde]: { blocs: BLOCS, presentation: { disposition: 'lateral', section_initiale: ID1 } } }) }
      expect(previewAdminConfigSchema.safeParse(charge).error?.issues ?? []).toEqual([])
    })
  }

  /** Même batterie, même verdict, lateral comprise : un seul schéma. */
  const BATTERIE: unknown[] = [
    {},
    ligne({}),
    ligne({ territoire: { blocs: BLOCS, presentation: { section_initiale: ID1, sections_ouvertes: 'toutes' } } }),
    ligne({ espece: { blocs: BLOCS, presentation: { section_initiale: ABSENT } } }),
    ligne({ territoire: { presentation: { section_initiale: ID1 } } }),
    ligne({ territoire: { blocs: [stat(A), stat(A)] } }),
    ligne({ territoire: { blocs: [stat('nexistepas')] } }),
    ligne({ espece: { presentation: { ordre: 'admin' } } }),
    ligne({ territoire: { presentation: { sections_ouvertes: 'parfois' } } }),
    ligne({ territoire: { presentation: { disposition: INCONNUE } } }),
    ligne({ territoire: { presentation: { futur: 1 } } }),
    { version: 2, mondes: {} },
    { mondes: {} },
    ligne({ territoire: { blocs: BLOCS, presentation: { disposition: 'lateral' } } }),
  ]

  it.each(BATTERIE.map((v, i) => [i, v]))('même verdict des deux schémas (n°%i)', (_i, v) => {
    const apercu = previewAdminConfigSchema.shape.layout_config.unwrap()
    expect(apercu.safeParse(v).success).toBe(layoutConfigSchema.safeParse(v).success)
  })
})

// ─── AC7 : le schéma accepte les deux champs, refuse un pointeur sans section ─

describe('AC7, schéma des deux champs', () => {
  for (const monde of MONDES) {
    it(`${monde} : les deux champs acceptés, par la ligne et par le fragment`, () => {
      for (const sections_ouvertes of SECTIONS_OUVERTES) {
        const valeur = { blocs: BLOCS, presentation: { section_initiale: ID2, sections_ouvertes } }
        expect(layoutConfigSchema.safeParse(ligne({ [monde]: valeur })).error?.issues ?? []).toEqual([])
        expect(layoutConfigFragmentSchema.safeParse({ mondes: { [monde]: valeur } }).error?.issues ?? []).toEqual([])
      }
    })

    const P = `mondes.${monde}.presentation`
    const REFUS: [string, unknown, string][] = [
      ['sections_ouvertes hors énumération', ligne({ [monde]: { presentation: { sections_ouvertes: 'parfois' } } }), `${P}.sections_ouvertes`],
      ['section_initiale hors forme', ligne({ [monde]: { blocs: BLOCS, presentation: { section_initiale: 'Un' } } }), `${P}.section_initiale`],
      ['section_initiale vers aucune section des blocs', ligne({ [monde]: { blocs: BLOCS, presentation: { section_initiale: ABSENT } } }), `${P}.section_initiale | la section « ${ABSENT} » n'existe pas dans ce monde`],
      ['section_initiale sans blocs (ligne entière)', ligne({ [monde]: { presentation: { section_initiale: ID1 } } }), `${P}.section_initiale`],
      ['clé inconnue de presentation', ligne({ [monde]: { presentation: { ouverte: ID1 } } }), 'ouverte'],
    ]

    it.each(REFUS)(`${monde} : refus : %s`, (_nom, valeur, attendu) => {
      expect(cheminsRefus(layoutConfigSchema, valeur).join('\n')).toContain(attendu)
    })

    it(`${monde} : le fragment de présentation seule n’est pas refusé par le schéma`, () => {
      expect(layoutConfigFragmentSchema.safeParse({ mondes: { [monde]: { presentation: { section_initiale: ABSENT } } } }).success).toBe(true)
    })

    it(`${monde} : le fragment aux deux feuilles est contrôlé par le schéma`, () => {
      const fragment = { mondes: { [monde]: { blocs: BLOCS, presentation: { section_initiale: ABSENT } } } }
      expect(cheminsRefus(layoutConfigFragmentSchema, fragment).join('\n')).toContain(`${P}.section_initiale`)
    })
  }
})

// ─── AC8 : le contrôle sous verrou, pour une présentation postée seule ───────

describe('AC8, refusPointeurSection', () => {
  for (const monde of MONDES) {
    const stocke = ligne({ [monde]: { blocs: BLOCS, presentation: { section_initiale: ID1 } } })

    it(`${monde} : présentation seule, pointeur valide contre les blocs stockés : aucun refus`, () => {
      expect(refusPointeurSection(stocke, { mondes: { [monde]: { presentation: { section_initiale: ID2 } } } })).toBeNull()
    })

    it(`${monde} : présentation seule, pointeur vers une section absente des blocs stockés : refus nommé`, () => {
      const r = refusPointeurSection(stocke, { mondes: { [monde]: { presentation: { section_initiale: ABSENT } } } })
      expect(r).toEqual({ champ: `mondes.${monde}.presentation.section_initiale`, raison: `la section « ${ABSENT} » n'existe pas dans ce monde` })
    })

    it(`${monde} : présentation seule sur un monde stocké sans blocs : refus`, () => {
      expect(refusPointeurSection(ligne({}), { mondes: { [monde]: { presentation: { section_initiale: ID1 } } } })).not.toBeNull()
      expect(refusPointeurSection(undefined, { mondes: { [monde]: { presentation: { section_initiale: ID1 } } } })).not.toBeNull()
    })

    it(`${monde} : blocs seuls, ou les deux feuilles, ou présentation sans pointeur : aucun contrôle`, () => {
      expect(refusPointeurSection(stocke, { mondes: { [monde]: { blocs: [stat(A)] } } })).toBeNull()
      expect(refusPointeurSection(stocke, { mondes: { [monde]: { blocs: BLOCS, presentation: { section_initiale: ID2 } } } })).toBeNull()
      expect(refusPointeurSection(stocke, { mondes: { [monde]: { presentation: { titres: 'page' } } } })).toBeNull()
    })
  }
})

// Story `backlog-bandeau-5` (AC3) : lateral est écrivable, `retirerInconnus` la garde.
describe('revue de code, retirerInconnus et disposition lateral', () => {
  for (const monde of MONDES) {
    it(`${monde} : un monde illisible portant lateral sort de retirerInconnus avec lateral, et passe le schéma d'écriture`, () => {
      const stocke = { version: 1, mondes: { [monde]: { blocs: [stat(A)], presentation: { disposition: 'lateral', futur: 1 } } } }
      const sortie = retirerInconnus(monde, stocke)
      expect(sortie.presentation).toEqual({ disposition: 'lateral' })
      expect(layoutConfigFragmentSchema.safeParse({ mondes: { [monde]: sortie } }).success).toBe(true)
    })
  }
})
