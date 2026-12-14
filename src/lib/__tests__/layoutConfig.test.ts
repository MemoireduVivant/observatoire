// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story `backlog-sommaire-4-contrat-layout-config` : le contrat de `admin_config['layout_config']`.
 *
 * ⚠️ **La branche configurée n'est couvrable QU'ICI** (méta-patron 9) : le serveur Playwright
 * tourne sans base, `admin_config` y est toujours vide et le résolveur y rend toujours la
 * dérivation. La preuve est unitaire.
 *
 * Les noms des tests sont cités par le journal des mutations de la story (AC12) : retirer une
 * règle du noyau ou du schéma fait rougir le test qui porte son nom. Ne pas les renommer sans
 * mettre le journal à jour.
 */
import { describe, it, expect } from 'vitest'
import type { z } from 'zod'
import {
  DISPOSITIONS,
  FORME_ID_SECTION,
  JETONS_COULEUR_SECTION,
  MAX_SECTIONS_PAR_MONDE,
  PRESENTATION_PAR_DEFAUT,
  aplatirMonde,
  catalogueDuMonde,
  genererIdSection,
  proposerLayout,
  resolveLayoutConfig,
  retirerInconnus,
  sanitizeStoredLayoutConfig,
} from '@/lib/layoutConfig'
import { ADMIN_SCHEMAS, layoutConfigSchema, layoutEspeceSchema, layoutTerritoireSchema } from '@/lib/adminSchemas'
import { STATS_REGISTRY } from '@/lib/statsRegistry'
import { ficheAdminEditorOrder } from '@/lib/visu/ficheVisibility'
import { MONDES, type Monde } from '@/lib/appModeCore'
import { VARIABLES_EMISES } from '@/lib/themeResolve'
import { CLES_HORS_SOMMAIRE, SECTION_LABELS, SECTION_ORDER, sectionOf } from '@/lib/charts/sections'

// ─── Outils ──────────────────────────────────────────────────────────────────

const SANS_HISTORIQUE = { stats_config: undefined, visu_config: undefined }
const CAT = { territoire: catalogueDuMonde('territoire'), espece: catalogueDuMonde('espece') }
const stat = (cle: string) => ({ type: 'stat', cle })
const section = (id: string, titre: string, blocs: unknown[], extra: Record<string, unknown> = {}) => ({
  type: 'section',
  id,
  titre,
  blocs,
  ...extra,
})
const ligne = (mondes: Record<string, unknown>) => ({ version: 1, mondes })
const resoudre = (monde: Monde, stored: unknown, historique = SANS_HISTORIQUE) =>
  resolveLayoutConfig(monde, stored, historique)
const schemaDu = (monde: Monde) => (monde === 'territoire' ? layoutTerritoireSchema : layoutEspeceSchema)

/** Deux clés communes aux deux catalogues, pour écrire un test qui vaut pour les deux mondes. */
const COMMUNES = CAT.territoire.filter((k) => CAT.espece.includes(k))
const [A, B, C, D] = COMMUNES
/** Une clé du territoire absente du catalogue des fiches. */
const TERRITOIRE_SEULEMENT = CAT.territoire.find((k) => !CAT.espece.includes(k)) as string

const ID1 = 'sec-aaaaaa'
const ID2 = 'sec-bbbbbb'
const ID3 = 'sec-cccccc'

/** Les chemins des issues zod d'un refus, joints par des points. */
function cheminsRefus(schema: z.ZodType, v: unknown) {
  const r = schema.safeParse(v)
  expect(r.success).toBe(false)
  return (r.error?.issues ?? []).map((i) => `${i.path.map(String).join('.')} | ${i.message}`)
}

// ─── Catalogue ───────────────────────────────────────────────────────────────

describe('catalogueDuMonde', () => {
  it('territoire : l’ordre de STATS_REGISTRY (35 clés)', () => {
    expect([...CAT.territoire]).toEqual(STATS_REGISTRY.map((s) => s.key))
    expect(CAT.territoire).toHaveLength(35)
  })

  it('espece : ficheAdminEditorOrder([]) sans réglage (37 clés)', () => {
    expect([...CAT.espece]).toEqual(ficheAdminEditorOrder([]))
    expect(CAT.espece).toHaveLength(37)
  })

  it('aucune clé de stat ne commence par `sec-` (id de section disjoints des clés)', () => {
    for (const monde of MONDES) {
      for (const k of catalogueDuMonde(monde)) expect(k.startsWith('sec-')).toBe(false)
    }
  })

  it('les outils de test ont de quoi travailler', () => {
    expect(COMMUNES.length).toBeGreaterThanOrEqual(4)
    expect(TERRITOIRE_SEULEMENT).toBeTruthy()
  })
})

// ─── Jetons de couleur ───────────────────────────────────────────────────────

describe('JETONS_COULEUR_SECTION', () => {
  it('chaque jeton nomme une couleur et une encre du site, toutes deux émises par le thème', () => {
    expect(Object.keys(JETONS_COULEUR_SECTION)).toEqual(['accent', 'primaire'])
    for (const jeton of Object.values(JETONS_COULEUR_SECTION)) {
      expect(VARIABLES_EMISES).toContain(jeton.couleur)
      expect(VARIABLES_EMISES).toContain(jeton.encreSite)
      expect(jeton.encreSite).toMatch(/-ink-site$/)
    }
  })
})

// ─── AC5 : JSONB arbitraire ─────────────────────────────────────────────────

describe('AC5, JSONB arbitraire : jamais d’exception, dérivation', () => {
  const ENTREES: unknown[] = [
    null,
    undefined,
    'x',
    42,
    [],
    { version: 2 },
    { mondes: 'x' },
    { mondes: { territoire: { blocs: [stat(A)] }, espece: { blocs: [stat(A)] } } },
    { version: 1 },
    { version: 1, mondes: 'x' },
    { version: 1, mondes: [] },
    { version: 1, mondes: { territoire: 'x', espece: 42 } },
    { version: 1, mondes: { territoire: { blocs: 'x' }, espece: { blocs: null } } },
    { version: 1, mondes: { territoire: {}, espece: {} } },
    // Un monde sans aucun bloc lisible ne remplace pas l'ordre historique par celui du catalogue.
    { version: 1, mondes: { territoire: { blocs: [] }, espece: { blocs: [] } } },
    { version: 1, mondes: { territoire: { blocs: [null, 42] }, espece: { blocs: [null, 42] } } },
  ]
  for (const monde of MONDES) {
    it.each(ENTREES.map((e) => [JSON.stringify(e) ?? 'undefined', e]))(`${monde} : %s`, (_nom, entree) => {
      const r = resoudre(monde, entree)
      const derivee = resoudre(monde, undefined)
      expect(r.blocs).toEqual(derivee.blocs)
      expect(r.blocs.every((b) => b.type === 'stat')).toBe(true)
      expect(r.presentation).toEqual(PRESENTATION_PAR_DEFAUT[monde])
      expect(r.ajoutees).toEqual([])
    })
  }

  it('`blocs: []` : dérivation, origine `derivee` (aucune stat rangée, rien d’ajouté en silence)', () => {
    for (const monde of MONDES) {
      const r = resoudre(monde, { version: 1, mondes: { [monde]: { blocs: [] } } })
      expect(r.origine).toBe('derivee')
      expect(r.ajoutees).toEqual([])
    }
  })

  it('sans ligne : racine plate dans l’ordre du catalogue, origine `derivee`', () => {
    for (const monde of MONDES) {
      const r = resoudre(monde, undefined)
      expect(r.origine).toBe('derivee')
      expect(aplatirMonde(r)).toEqual([...CAT[monde]])
      expect(r.inconnus).toEqual([])
    }
  })

  it('`mondes` sans `version` est ignoré (réglage mort) : origine `derivee`', () => {
    const r = resoudre('territoire', { mondes: { territoire: { blocs: [stat(B)] } } })
    expect(r.origine).toBe('derivee')
    expect(aplatirMonde(r)[0]).toBe(CAT.territoire[0])
  })
})

// ─── AC6 : dérivation historique ────────────────────────────────────────────

describe('AC6, dérivation territoire', () => {
  const reg = STATS_REGISTRY.map((s) => s.key)
  const deriver = (stats_config: unknown) =>
    aplatirMonde(resolveLayoutConfig('territoire', undefined, { stats_config, visu_config: undefined }))

  it('stats_config vide ou illisible : l’ordre de STATS_REGISTRY', () => {
    for (const v of [[], undefined, null, 'x', { key: 'groupes' }]) expect(deriver(v)).toEqual(reg)
  })

  it('trie par `order` numérique, puis les clés absentes dans l’ordre du registre', () => {
    const r = deriver([
      { key: 'phenologie', order: 2 },
      { key: 'listesRouges', order: 1, enabled: false },
      { key: 'groupes', order: 3 },
    ])
    expect(r.slice(0, 3)).toEqual(['listesRouges', 'phenologie', 'groupes'])
    expect(r.slice(3)).toEqual(reg.filter((k) => !['phenologie', 'listesRouges', 'groupes'].includes(k)))
  })

  it('tri stable sur l’indice du tableau à `order` égal', () => {
    expect(deriver([{ key: 'phenologie', order: 1 }, { key: 'groupes', order: 1 }]).slice(0, 2)).toEqual([
      'phenologie',
      'groupes',
    ])
  })

  it('dédoublonne une clé dupliquée : première occurrence dans l’ordre trié', () => {
    const r = deriver([
      { key: 'groupes', order: 5 },
      { key: 'phenologie', order: 3 },
      { key: 'groupes', order: 1 },
    ])
    expect(r.slice(0, 2)).toEqual(['groupes', 'phenologie'])
    expect(r.filter((k) => k === 'groupes')).toHaveLength(1)
  })

  it('écarte une clé morte (hors registre) et une entrée illisible', () => {
    const r = deriver([{ key: 'nexistepas', order: 0 }, null, 'x', { key: 42 }, { key: 'phenologie', order: 1 }])
    expect(r).not.toContain('nexistepas')
    expect(r[0]).toBe('phenologie')
    expect(r).toHaveLength(35)
  })

  it('range un `order` non numérique en fin, à son indice', () => {
    const r = deriver([
      { key: 'listesRouges', order: 'x' },
      { key: 'phenologie', order: 3 },
      { key: 'groupes', order: null },
      { key: 'pieGroupes', order: Number.NaN },
      { key: 'treeTaxo', order: 0 },
    ])
    expect(r.slice(0, 5)).toEqual(['treeTaxo', 'phenologie', 'listesRouges', 'groupes', 'pieGroupes'])
  })
})

describe('AC6, dérivation espèce', () => {
  const deriver = (visu_config: unknown) =>
    aplatirMonde(resolveLayoutConfig('espece', undefined, { stats_config: undefined, visu_config }))

  it('`order.fiche` absent : ficheAdminEditorOrder([])', () => {
    expect(deriver(undefined)).toEqual(ficheAdminEditorOrder([]))
    expect(deriver({ hidden: { [A]: true } })).toEqual(ficheAdminEditorOrder([]))
  })

  it('`order.fiche` partiel : ses clés en tête, puis l’ordre de lecture', () => {
    const fiche = ['fiche.especes', B]
    expect(deriver({ order: { fiche } })).toEqual(ficheAdminEditorOrder(fiche))
    expect(deriver({ order: { fiche } }).slice(0, 2)).toEqual(fiche)
  })

  it('`order.fiche` non tableau ou abîmé : ficheAdminEditorOrder([]), sans exception', () => {
    for (const v of ['x', { order: 'x' }, { order: { fiche: 'x' } }, { order: { fiche: [1, B] } }, [], null]) {
      expect(deriver(v)).toEqual(ficheAdminEditorOrder([]))
    }
  })

  it('ne lit que `order` : `hidden` ne retire rien de l’ordre', () => {
    expect(deriver({ hidden: { [A]: true }, order: { fiche: [A] } })[0]).toBe(A)
  })
})

// ─── AC6 bis : origine ──────────────────────────────────────────────────────

describe('AC6 bis, origine dans ses trois valeurs', () => {
  it('reglee : des blocs lisibles', () => {
    expect(resoudre('territoire', ligne({ territoire: { blocs: [stat(A)] } })).origine).toBe('reglee')
  })

  it('derivee : aucun bloc pour ce monde, même si l’autre monde est réglé', () => {
    const r = resoudre('espece', ligne({ territoire: { blocs: [stat(A)] }, espece: { presentation: { titres: 'page' } } }))
    expect(r.origine).toBe('derivee')
    expect(r.presentation.titres).toBe('page')
  })

  it('illisible, version inconnue : les deux mondes dérivés, présentation par défaut, `version` nommée', () => {
    const stored = { version: 2, mondes: { territoire: { blocs: [stat(B)], presentation: { titres: 'page' } } } }
    for (const monde of MONDES) {
      const r = resoudre(monde, stored)
      expect(r.origine).toBe('illisible')
      expect(r.inconnus).toEqual(['version'])
      expect(r.blocs).toEqual(resoudre(monde, undefined).blocs)
      expect(r.presentation).toEqual(PRESENTATION_PAR_DEFAUT[monde])
    }
  })

  it('illisible, type de bloc inconnu à la racine : le reste est lu', () => {
    const r = resoudre('territoire', ligne({ territoire: { blocs: [stat(B), { type: 'bloc_fictif', x: 1 }, stat(A)] } }))
    expect(r.origine).toBe('illisible')
    expect(r.inconnus).toEqual(['mondes.territoire.blocs[1]'])
    expect(aplatirMonde(r).slice(0, 2)).toEqual([B, A])
  })

  it('illisible, type de bloc inconnu dans une section', () => {
    const r = resoudre('espece', ligne({ espece: { blocs: [section(ID1, 'S', [stat(A), { type: 'bloc_fictif' }])] } }))
    expect(r.origine).toBe('illisible')
    expect(r.inconnus).toEqual(['mondes.espece.blocs[0].blocs[1]'])
    expect(r.blocs[0]).toEqual(section(ID1, 'S', [stat(A)]))
  })

  it('illisible, clé inconnue dans une section (R4-17) : la section est lue', () => {
    const r = resoudre('territoire', ligne({ territoire: { blocs: [section(ID1, 'S', [stat(A)], { icone: 'x' })] } }))
    expect(r.origine).toBe('illisible')
    expect(r.inconnus).toEqual(['mondes.territoire.blocs[0].icone'])
    expect(r.blocs[0]).toEqual(section(ID1, 'S', [stat(A)]))
  })

  it('illisible, clé inconnue à chaque niveau du monde', () => {
    const cas: [Record<string, unknown>, string][] = [
      [{ blocs: [stat(A)], futur: 1 }, 'mondes.territoire.futur'],
      [{ blocs: [{ ...stat(A), taille: 2 }] }, 'mondes.territoire.blocs[0].taille'],
      [{ blocs: [section(ID1, 'S', [{ ...stat(A), x: 1 }])] }, 'mondes.territoire.blocs[0].blocs[0].x'],
      [{ blocs: [section(ID1, 'S', [], { style: { taille: 'l' } })] }, 'mondes.territoire.blocs[0].style.taille'],
      [{ blocs: [stat(A)], presentation: { ouverte: ID1 } }, 'mondes.territoire.presentation.ouverte'],
      [{ blocs: [stat(A)], presentation: { sommaire: { replie: true } } }, 'mondes.territoire.presentation.sommaire.replie'],
    ]
    for (const [monde, chemin] of cas) {
      const r = resoudre('territoire', ligne({ territoire: monde }))
      expect(r.origine, chemin).toBe('illisible')
      expect(r.inconnus, chemin).toEqual([chemin])
    }
  })

  it('une valeur illisible sur un champ connu ne rend pas le monde illisible', () => {
    const r = resoudre('territoire', ligne({ territoire: { blocs: [section(ID1, 'S', [], { description: 42 })] } }))
    expect(r.origine).toBe('reglee')
    expect(r.inconnus).toEqual([])
  })

  it('un monde illisible n’atteint pas l’autre monde', () => {
    const stored = ligne({ territoire: { blocs: [stat(A)], futur: 1 }, espece: { blocs: [stat(A)] } })
    expect(resoudre('espece', stored).origine).toBe('reglee')
  })
})

// ─── AC7 : réconciliation d'un monde réglé ──────────────────────────────────

describe('AC7, réconciliation', () => {
  const regle = (monde: Monde, blocs: unknown[]) => resoudre(monde, ligne({ [monde]: { blocs } }))

  it('règle 1 : un bloc de type inconnu est ignoré, les stats voisines restent', () => {
    const r = regle('territoire', [stat(B), { type: 'bloc_fictif', cle: C }, stat(A)])
    expect(r.blocs.slice(0, 2)).toEqual([stat(B), stat(A)])
    expect(r.blocs.filter((b) => b.type !== 'stat' && b.type !== 'section')).toEqual([])
  })

  it('règle 2 : une clé hors catalogue du monde est écartée', () => {
    expect(aplatirMonde(regle('territoire', [stat('nexistepas'), stat(A)]))[0]).toBe(A)
    const r = regle('espece', [stat(TERRITOIRE_SEULEMENT), stat(A)])
    expect(aplatirMonde(r)).not.toContain(TERRITOIRE_SEULEMENT)
    expect(aplatirMonde(r)[0]).toBe(A)
  })

  it('règle 3 : la première occurrence d’une clé dupliquée gagne, racine et sections confondues', () => {
    const r = regle('territoire', [stat(A), section(ID1, 'S', [stat(A), stat(B)]), stat(B)])
    expect(r.blocs.slice(0, 2)).toEqual([stat(A), section(ID1, 'S', [stat(B)])])
    expect(aplatirMonde(r).filter((k) => k === A || k === B)).toEqual([A, B])
  })

  it('règle 4 : une section à l’id invalide est aplatie à sa position', () => {
    const r = regle('territoire', [stat(A), section('pas-un-id', 'S', [stat(B), stat(C)]), stat(D)])
    expect(r.blocs.slice(0, 4)).toEqual([stat(A), stat(B), stat(C), stat(D)])
  })

  it('règle 4 : une section au titre vide, blanc ou trop long est aplatie', () => {
    for (const titre of ['', '   ', 'x'.repeat(121), 42]) {
      const r = regle('territoire', [section(ID1, titre as string, [stat(B)]), stat(A)])
      expect(r.blocs.slice(0, 2), String(titre)).toEqual([stat(B), stat(A)])
    }
  })

  it('règle 4 : une section à l’id déjà vu est aplatie, la première gardée', () => {
    const r = regle('territoire', [section(ID1, 'Un', [stat(A)]), section(ID1, 'Deux', [stat(B)])])
    expect(r.blocs.slice(0, 2)).toEqual([section(ID1, 'Un', [stat(A)]), stat(B)])
  })

  it('règle 4 : une section au titre déjà vu (après trim, sans casse) est aplatie', () => {
    const r = regle('territoire', [section(ID1, 'Oiseaux', [stat(A)]), section(ID2, '  oiseaux ', [stat(B)])])
    expect(r.blocs.slice(0, 2)).toEqual([section(ID1, 'Oiseaux', [stat(A)]), stat(B)])
  })

  it('règle 4 : une section imbriquée cède ses stats à sa place dans la section parente', () => {
    const r = regle('espece', [section(ID1, 'S', [stat(A), section(ID2, 'T', [stat(B), stat(C)]), stat(D)])])
    expect(r.blocs[0]).toEqual(section(ID1, 'S', [stat(A), stat(B), stat(C), stat(D)]))
  })

  it('règle 4 : la 31ᵉ section est aplatie à sa position', () => {
    const sections = Array.from({ length: MAX_SECTIONS_PAR_MONDE + 1 }, (_, i) =>
      section(`sec-${String(i).padStart(6, '0')}`, `S${i}`, [stat(CAT.territoire[i])]),
    )
    const r = regle('territoire', sections)
    const sectionsLues = r.blocs.filter((b) => b.type === 'section')
    expect(sectionsLues).toHaveLength(MAX_SECTIONS_PAR_MONDE)
    expect(r.blocs[MAX_SECTIONS_PAR_MONDE]).toEqual(stat(CAT.territoire[MAX_SECTIONS_PAR_MONDE]))
  })

  it('règle 5 : un attribut optionnel illisible est écarté champ par champ', () => {
    const r = regle('espece', [
      section(ID1, 'S', [], { description: 42, style: { couleur: 'rouge' }, disponibilite: 'x', min_rang: 'x', min_rang_sens: 'x' }),
      section(ID2, 'T', [], { description: 'y'.repeat(301), style: 'x' }),
    ])
    expect(r.blocs.slice(0, 2)).toEqual([section(ID1, 'S', []), section(ID2, 'T', [])])
    expect(r.origine).toBe('reglee')
  })

  it('règle 5 : les attributs lisibles sont gardés, le titre est rogné', () => {
    const extra = { description: 'Une description', style: { couleur: 'primaire' }, disponibilite: 'taxon', min_rang: 'famille', min_rang_sens: 'bas' }
    const r = regle('espece', [section(ID1, '  Titre  ', [stat(A)], extra)])
    expect(r.blocs[0]).toEqual(section(ID1, 'Titre', [stat(A)], extra))
  })

  it('règle 5 : disponibilite, min_rang et min_rang_sens sont écartés sur le monde territoire', () => {
    const r = regle('territoire', [section(ID1, 'S', [], { disponibilite: 'taxon', min_rang: 'famille', min_rang_sens: 'bas', style: { couleur: 'accent' } })])
    expect(r.blocs[0]).toEqual(section(ID1, 'S', [], { style: { couleur: 'accent' } }))
    expect(r.origine).toBe('reglee')
  })

  it('règle 5 : un champ de présentation illisible prend son défaut, sans toucher aux autres', () => {
    const r = resoudre(
      'territoire',
      ligne({ territoire: { blocs: [stat(A)], presentation: { disposition: 42, titres: 'x', ordre: 'x', sommaire: { description: 'oui', pilules: true, position_bouton: 'haut' } } } }),
    )
    expect(r.presentation).toEqual({ ...PRESENTATION_PAR_DEFAUT.territoire, sommaire: { ...PRESENTATION_PAR_DEFAUT.territoire.sommaire, pilules: true } })
    expect(r.origine).toBe('reglee')
  })

  it('règle 6 : les clés du catalogue absentes vont en fin de racine, dans l’ordre du catalogue, et sont listées', () => {
    for (const monde of MONDES) {
      const r = regle(monde, [section(ID1, 'S', [stat(B)])])
      const attendues = CAT[monde].filter((k) => k !== B)
      expect(r.blocs[0]).toEqual(section(ID1, 'S', [stat(B)]))
      expect(r.blocs.slice(1)).toEqual(attendues.map(stat))
      expect(r.ajoutees).toEqual(attendues)
    }
  })

  it('règle 6 : rien n’est ajouté quand le layout couvre le catalogue', () => {
    const r = regle('territoire', CAT.territoire.map(stat))
    expect(r.ajoutees).toEqual([])
  })

  it('règle 7 : une section vide est gardée', () => {
    const r = regle('territoire', [section(ID1, 'Vide', []), stat(A)])
    expect(r.blocs.slice(0, 2)).toEqual([section(ID1, 'Vide', []), stat(A)])
  })

  it('jamais une stat du catalogue perdue', () => {
    for (const monde of MONDES) {
      const r = regle(monde, [section('x', '', [stat(A)]), { type: 'bloc_fictif' }, section(ID1, 'S', [section(ID2, 'T', [stat(B)])])])
      expect([...aplatirMonde(r)].sort()).toEqual([...CAT[monde]].sort())
    }
  })
})

// ─── AC8 : présentation ─────────────────────────────────────────────────────

describe('AC8, présentation résolue champ par champ', () => {
  it('défauts : disposition classique, titres sommaire, sommaire, ordre visiteur au territoire seulement', () => {
    expect(PRESENTATION_PAR_DEFAUT.territoire).toEqual({
      disposition: 'classique',
      titres: 'sommaire',
      ordre: 'visiteur',
      sommaire: { description: true, pilules: false, position_bouton: 'centre' },
      sections_ouvertes: 'visiteur',
    })
    expect(PRESENTATION_PAR_DEFAUT.espece).toEqual({
      disposition: 'classique',
      titres: 'sommaire',
      sommaire: { description: true, pilules: false, position_bouton: 'centre' },
      sections_ouvertes: 'visiteur',
    })
  })

  it('les défauts sont gelés en profondeur', () => {
    for (const monde of MONDES) {
      expect(Object.isFrozen(PRESENTATION_PAR_DEFAUT[monde])).toBe(true)
      expect(Object.isFrozen(PRESENTATION_PAR_DEFAUT[monde].sommaire)).toBe(true)
    }
    expect(Object.isFrozen(PRESENTATION_PAR_DEFAUT)).toBe(true)
  })

  it('un champ réglé est lu, les autres prennent leur défaut', () => {
    const r = resoudre('territoire', ligne({ territoire: { presentation: { titres: 'page', sommaire: { position_bouton: 'droite' } } } }))
    expect(r.presentation).toEqual({
      disposition: 'classique',
      titres: 'page',
      ordre: 'visiteur',
      sommaire: { description: true, pilules: false, position_bouton: 'droite' },
      sections_ouvertes: 'visiteur',
    })
  })

  it('`ordre` stocké sous espece est ignoré, absent du type résolu, sans rendre le monde illisible', () => {
    const r = resoudre('espece', ligne({ espece: { blocs: [stat(A)], presentation: { ordre: 'admin', titres: 'page' } } }))
    expect('ordre' in r.presentation).toBe(false)
    expect(r.presentation.titres).toBe('page')
    expect(r.origine).toBe('reglee')
  })

  it('la présentation résolue ne partage pas les défauts gelés', () => {
    const r = resoudre('territoire', undefined)
    expect(Object.isFrozen(r.presentation)).toBe(false)
    expect(() => {
      r.presentation.sommaire.pilules = true
    }).not.toThrow()
    expect(PRESENTATION_PAR_DEFAUT.territoire.sommaire.pilules).toBe(false)
  })
})

// ─── A4-2 : la disposition ──────────────────────────────────────────────────

describe('A4-2, disposition', () => {
  it('DISPOSITIONS lit `classique` et `lateral` (story backlog-bandeau-1)', () => {
    expect([...DISPOSITIONS]).toEqual(['classique', 'lateral'])
  })

  for (const monde of MONDES) {
    it(`${monde} : disposition absente ⇒ classique`, () => {
      expect(resoudre(monde, undefined).presentation.disposition).toBe('classique')
      expect(resoudre(monde, ligne({ [monde]: { presentation: {} } })).presentation.disposition).toBe('classique')
    })

    // Story `backlog-bandeau-1` : `lateral` est lue ; la règle tient pour la disposition suivante.
    it(`${monde} : disposition inconnue ('mosaique') stockée ⇒ monde illisible`, () => {
      const dernier = CAT[monde][CAT[monde].length - 1]
      const valeur = { blocs: [stat(dernier)], presentation: { disposition: 'mosaique', titres: 'page' } }
      const stored = ligne({ [monde]: valeur })
      const r = resoudre(monde, stored)
      expect(r.origine).toBe('illisible')
      expect(r.inconnus).toContain(`mondes.${monde}.presentation.disposition`)
      // Les blocs stockés sont lus, pas la dérivation.
      expect(r.blocs[0]).toEqual(stat(dernier))
      expect(r.presentation.disposition).toBe('classique')
      expect(r.presentation.titres).toBe('page')
      // L'assainisseur rend ce monde identique à l'entrée.
      const s = sanitizeStoredLayoutConfig(stored) as { mondes: Record<string, unknown> }
      expect(s.mondes[monde]).toBe(valeur)
      // Le schéma la refuse, et l'erreur nomme `disposition`.
      expect(cheminsRefus(layoutConfigSchema, stored).join('\n')).toContain(`mondes.${monde}.presentation.disposition`)
    })

    it(`${monde} : disposition 42 ⇒ écartée champ par champ, classique, monde lisible`, () => {
      const r = resoudre(monde, ligne({ [monde]: { blocs: [stat(A)], presentation: { disposition: 42 } } }))
      expect(r.presentation.disposition).toBe('classique')
      expect(r.origine).toBe('reglee')
      expect(r.inconnus).toEqual([])
    })
  }
})

// ─── A4-5 : retirerInconnus ─────────────────────────────────────────────────

describe('A4-5, retirerInconnus', () => {
  const CAS: [string, Monde, Record<string, unknown>][] = [
    ['clé inconnue de section', 'territoire', { blocs: [section(ID1, 'S', [stat(A)], { icone: 'x' }), stat(B)], presentation: { titres: 'page' } }],
    ['clé inconnue de presentation', 'espece', { blocs: [stat(A)], presentation: { titres: 'page', ouverte: ID1 } }],
    ['disposition inconnue', 'territoire', { blocs: [stat(A)], presentation: { disposition: 'mosaique', ordre: 'admin' } }],
    ['disposition inconnue, sans blocs', 'espece', { presentation: { disposition: 'mosaique', sommaire: { pilules: true, x: 1 } } }],
    ['type de bloc inconnu', 'espece', { blocs: [{ type: 'bloc_fictif' }, stat(A)] }],
  ]

  it.each(CAS)('%s : la sortie passe le schéma du monde et se résout lisible', (_nom, monde, valeur) => {
    const stored = ligne({ [monde]: valeur })
    expect(resoudre(monde, stored).origine).toBe('illisible')
    const sortie = retirerInconnus(monde, stored)
    expect(schemaDu(monde).safeParse(sortie).success).toBe(true)
    // `blocs` sort si le monde en stockait de lisibles ; sinon rien, jamais une dérivation figée.
    expect(Object.keys(sortie).sort()).toEqual('blocs' in valeur ? ['blocs', 'presentation'] : ['presentation'])
    const remplace = ligne({ [monde]: sortie })
    expect(resoudre(monde, remplace).origine).not.toBe('illisible')
    expect(layoutConfigSchema.safeParse(remplace).success).toBe(true)
  })

  it('garde les champs connus de la présentation et le rangement lu', () => {
    const sortie = retirerInconnus('territoire', ligne({ territoire: CAS[0][2] }))
    expect(sortie.blocs?.slice(0, 2)).toEqual([section(ID1, 'S', [stat(A)]), stat(B)])
    expect(sortie.presentation).toEqual({ titres: 'page' })
  })

  it('n’applique ni la règle 6 ni un défaut', () => {
    const sortie = retirerInconnus('territoire', ligne({ territoire: { blocs: [stat(A)], futur: 1 } }))
    expect(sortie.blocs).toEqual([stat(A)])
    expect(sortie.presentation).toEqual({})
  })

  it('une présentation vidée sort `{}`, jamais un défaut matérialisé', () => {
    const sortie = retirerInconnus('espece', ligne({ espece: { blocs: [stat(A)], presentation: { disposition: 'mosaique' } } }))
    expect(sortie.presentation).toEqual({})
  })
})

// ─── AC2, AC3 : le schéma d'écriture ────────────────────────────────────────

describe('AC2, schéma d’écriture', () => {
  const VALIDE = ligne({
    territoire: {
      blocs: [stat(A), section(ID1, 'Espèces', [stat(B), stat(C)], { description: 'Texte', style: { couleur: 'accent' } }), section(ID2, 'Vide', [])],
      presentation: { disposition: 'classique', titres: 'page', ordre: 'admin', sommaire: { description: false, pilules: true, position_bouton: 'gauche' } },
    },
    espece: {
      blocs: [section(ID1, 'Fiche', [stat(A)], { disponibilite: 'taxon', min_rang: 'famille', min_rang_sens: 'haut' })],
      presentation: { titres: 'sommaire' },
    },
  })

  it('est inscrit dans ADMIN_SCHEMAS', () => {
    expect(ADMIN_SCHEMAS.layout_config).toBe(layoutConfigSchema)
  })

  it('accepte `{}`, une ligne complète, un monde seul, des mondes vides', () => {
    expect(layoutConfigSchema.safeParse({}).success).toBe(true)
    expect(layoutConfigSchema.safeParse(VALIDE).success).toBe(true)
    expect(layoutConfigSchema.safeParse(ligne({ espece: { presentation: {} } })).success).toBe(true)
    expect(layoutConfigSchema.safeParse(ligne({})).success).toBe(true)
  })

  it('stocke le titre rogné', () => {
    const r = layoutConfigSchema.safeParse(ligne({ territoire: { blocs: [section(ID1, '  Oiseaux  ', [])] } }))
    expect(r.success).toBe(true)
    expect((r.data as { mondes: { territoire: { blocs: { titre: string }[] } } }).mondes.territoire.blocs[0].titre).toBe('Oiseaux')
  })

  const t = (blocs: unknown[], presentation?: unknown) => ligne({ territoire: presentation ? { blocs, presentation } : { blocs } })
  const e = (blocs: unknown[], presentation?: unknown) => ligne({ espece: presentation ? { blocs, presentation } : { blocs } })

  const REFUS: [string, unknown, string][] = [
    ['refus : null', null, ''],
    ['refus : type de bloc inconnu', t([{ type: 'bloc_fictif' }]), 'mondes.territoire.blocs.0.type'],
    ['refus : section dans une section', t([section(ID1, 'S', [section(ID2, 'T', [])])]), 'mondes.territoire.blocs.0.blocs.0.type'],
    ['refus : clé dupliquée à la racine', t([stat(A), stat(A)]), 'mondes.territoire.blocs.1.cle'],
    ['refus : clé dupliquée entre racine et section', t([stat(A), section(ID1, 'S', [stat(A)])]), 'mondes.territoire.blocs.1.blocs.0.cle'],
    ['refus : id de section dupliqué', t([section(ID1, 'S', []), section(ID1, 'T', [])]), 'mondes.territoire.blocs.1.id'],
    ['refus : titre de section dupliqué', t([section(ID1, 'Oiseaux', []), section(ID2, ' OISEAUX', [])]), 'mondes.territoire.blocs.1.titre'],
    ['refus : clé hors catalogue territoire', t([stat('nexistepas')]), 'mondes.territoire.blocs.0.cle'],
    ['refus : clé hors catalogue espece', e([stat(TERRITOIRE_SEULEMENT)]), 'mondes.espece.blocs.0.cle'],
    ['refus : disponibilite sur une section territoire', t([section(ID1, 'S', [], { disponibilite: 'taxon' })]), 'disponibilite'],
    ['refus : min_rang sur une section territoire', t([section(ID1, 'S', [], { min_rang: 'famille' })]), 'min_rang'],
    ['refus : min_rang_sens sur une section territoire', t([section(ID1, 'S', [], { min_rang_sens: 'bas' })]), 'min_rang_sens'],
    ['refus : presentation.ordre sous espece', e([], { ordre: 'admin' }), 'ordre'],
    // Story `backlog-bandeau-5` : `lateral` est écrivable ; la disposition suivante reste refusée.
    ['refus : disposition inconnue', t([], { disposition: 'mosaique' }), 'mondes.territoire.presentation.disposition'],
    ['refus : mondes sans version', { mondes: {} }, 'version'],
    ['refus : version autre que 1', { version: 2, mondes: {} }, 'version'],
    ['refus : version 1 sans mondes', { version: 1 }, 'mondes'],
    ['refus : clé inconnue à la racine de la ligne', { version: 1, mondes: {}, futur: 1 }, 'futur'],
    ['refus : monde inconnu', ligne({ carte: {} }), 'carte'],
    ['refus : titre vide après trim', t([section(ID1, '   ', [])]), 'mondes.territoire.blocs.0.titre'],
    ['refus : titre de 121 caractères', t([section(ID1, 'x'.repeat(121), [])]), 'mondes.territoire.blocs.0.titre'],
    ['refus : id hors forme', t([section('sec-AB', 'S', [])]), 'mondes.territoire.blocs.0.id'],
    ['refus : id d’une clé de stat', t([section('groupes', 'S', [])]), 'mondes.territoire.blocs.0.id'],
    ['refus : description de 301 caractères', t([section(ID1, 'S', [], { description: 'x'.repeat(301) })]), 'mondes.territoire.blocs.0.description'],
    ['refus : couleur hors jetons', t([section(ID1, 'S', [], { style: { couleur: '#ff0000' } })]), 'mondes.territoire.blocs.0.style.couleur'],
    ['refus : style.taille (absente de la v1)', t([section(ID1, 'S', [], { style: { taille: 'l' } })]), 'taille'],
    ['refus : clé inconnue sur un bloc stat', t([{ ...stat(A), icone: 'x' }]), 'icone'],
    ['refus : 31 sections', t(Array.from({ length: 31 }, (_, i) => section(`sec-${String(i).padStart(6, '0')}`, `S${i}`, []))), 'mondes.territoire.blocs'],
    ['refus : titres hors énumération', t([], { titres: 'dashboard' }), 'mondes.territoire.presentation.titres'],
    ['refus : position_bouton hors énumération', t([], { sommaire: { position_bouton: 'haut' } }), 'position_bouton'],
  ]

  it.each(REFUS)('%s', (_nom, valeur, attendu) => {
    expect(cheminsRefus(layoutConfigSchema, valeur).join('\n')).toContain(attendu)
  })

  it('refus : plus de 200 blocs dans un monde', () => {
    const r = layoutConfigSchema.safeParse(t(Array.from({ length: 201 }, () => stat(A))))
    expect(r.success).toBe(false)
    expect(r.error?.issues.some((i) => i.code === 'too_big')).toBe(true)
  })
})

// ─── AC9 : l'assainisseur ───────────────────────────────────────────────────

/** Batterie de propriétés : des lignes sans contenu illisible, légales ou non. */
const BATTERIE_LISIBLE: unknown[] = [
  undefined,
  null,
  'x',
  [],
  {},
  { mondes: { territoire: { blocs: [stat(A)] } } },
  { version: 1 },
  { version: 1, mondes: 'x' },
  ligne({}),
  ligne({ territoire: 'x', espece: null }),
  ligne({ territoire: { blocs: 'x', presentation: 'x' } }),
  ligne({ territoire: { blocs: [stat(A), stat(A), stat('nexistepas'), 42, null, { type: 7 }] } }),
  ligne({ espece: { blocs: [stat(TERRITOIRE_SEULEMENT), section(ID1, '  S  ', [section(ID2, 'T', [stat(A)]), stat(B)])] } }),
  ligne({ territoire: { blocs: [section(ID1, 'S', [], { disponibilite: 'taxon', description: 42, style: { couleur: 'rouge' } })] } }),
  ligne({ territoire: { blocs: [section(ID1, 'Un', []), section(ID1, 'Deux', []), section(ID2, 'un', []), section('x', 'Trois', [stat(C)])] } }),
  ligne({ territoire: { blocs: Array.from({ length: 33 }, (_, i) => section(`sec-${String(i).padStart(6, '0')}`, `S${i}`, [stat(CAT.territoire[i])])) } }),
  ligne({ territoire: { presentation: { titres: 'x', ordre: 'admin', sommaire: { pilules: 'oui', position_bouton: 'droite' }, disposition: 42 } } }),
  ligne({ espece: { presentation: { ordre: 'admin', titres: 'page', sommaire: 'x' } } }),
  ligne({ territoire: { blocs: [section(ID1, 'S', 'x' as never), section(ID2, 'T', [stat(A)], { style: 'x' })] } }),
  { version: 1, mondes: { territoire: {}, carte: { blocs: [] } }, futur: 1 },
]

/** Des lignes portant au moins un monde illisible, et le monde à suivre. */
const BATTERIE_ILLISIBLE: [unknown, Monde][] = [
  [ligne({ territoire: { blocs: [{ type: 'bloc_fictif' }] } }), 'territoire'],
  [ligne({ territoire: { blocs: [section(ID1, 'S', [], { icone: 'x' })] } }), 'territoire'],
  [ligne({ espece: { blocs: [stat(A)], presentation: { disposition: 'mosaique' } } }), 'espece'],
  [ligne({ espece: { futur: 1 } }), 'espece'],
  [ligne({ espece: { presentation: { sommaire: { replie: true } } }, territoire: { blocs: [stat(A), stat(A)] } }), 'espece'],
]

describe('AC9, sanitizeStoredLayoutConfig', () => {
  it('rend `{}` pour une entrée qui n’est pas une ligne v1', () => {
    for (const v of [undefined, null, 'x', [], {}, { mondes: { territoire: {} } }, { version: 1 }, { version: 1, mondes: 'x' }]) {
      expect(sanitizeStoredLayoutConfig(v)).toEqual({})
    }
  })

  it('rend telle quelle une ligne de version inconnue', () => {
    const v = { version: 2, mondes: { territoire: { blocs: [{ type: 'quoi' }] } } }
    expect(sanitizeStoredLayoutConfig(v)).toBe(v)
  })

  it('préserve l’absence : ni monde, ni champ, ni défaut matérialisé', () => {
    expect(sanitizeStoredLayoutConfig(ligne({ territoire: { presentation: { titres: 'page' } } }))).toEqual(
      ligne({ territoire: { presentation: { titres: 'page' } } }),
    )
    expect(sanitizeStoredLayoutConfig(ligne({}))).toEqual(ligne({}))
  })

  it('n’applique pas la règle 6 ni la dérivation', () => {
    expect(sanitizeStoredLayoutConfig(ligne({ territoire: { blocs: [stat(A)] } }))).toEqual(ligne({ territoire: { blocs: [stat(A)] } }))
  })

  it('écarte l’illégal sans le clamper (règles 2 à 5, dont ordre sous espece)', () => {
    const s = sanitizeStoredLayoutConfig(
      ligne({
        territoire: { blocs: [stat(A), stat(A), stat('nexistepas'), section(ID1, '  S ', [section(ID2, 'T', [stat(B)])], { min_rang: 'famille', style: { couleur: 'rouge' } })], presentation: { titres: 'x', ordre: 'admin' } },
        espece: { presentation: { ordre: 'admin', titres: 'page' } },
      }),
    )
    expect(s).toEqual(
      ligne({
        territoire: { blocs: [stat(A), section(ID1, 'S', [stat(B)])], presentation: { ordre: 'admin' } },
        espece: { presentation: { titres: 'page' } },
      }),
    )
  })

  it('rend un monde illisible par référence, et assainit l’autre', () => {
    const illisible = { blocs: [section(ID1, 'S', [], { icone: 'x' })] }
    const s = sanitizeStoredLayoutConfig(ligne({ territoire: illisible, espece: { blocs: [stat(A), stat(A)] } })) as {
      mondes: Record<string, unknown>
    }
    expect(s.mondes.territoire).toBe(illisible)
    expect(s.mondes.espece).toEqual({ blocs: [stat(A)] })
  })

  it.each(BATTERIE_LISIBLE.map((v, i) => [i, v]))('propriété : sortie acceptée par le schéma (lisible n°%i)', (_i, v) => {
    const r = layoutConfigSchema.safeParse(sanitizeStoredLayoutConfig(v))
    expect(r.error?.issues ?? []).toEqual([])
  })

  it.each(BATTERIE_ILLISIBLE.map(([v, m], i) => [i, v, m] as const))(
    'propriété : un monde illisible ressort identique (illisible n°%i)',
    (_i, v, monde) => {
      expect(resoudre(monde, v).origine).toBe('illisible')
      const entree = (v as { mondes: Record<string, unknown> }).mondes[monde]
      const sortie = (sanitizeStoredLayoutConfig(v) as { mondes: Record<string, unknown> }).mondes[monde]
      expect(sortie).toBe(entree)
    },
  )

  it('propriété : l’assainisseur est idempotent sur la batterie lisible', () => {
    for (const v of BATTERIE_LISIBLE) {
      const une = sanitizeStoredLayoutConfig(v)
      expect(sanitizeStoredLayoutConfig(une)).toEqual(une)
    }
  })
})

// ─── AC10, AC10 bis : proposition et générateur ─────────────────────────────

/** Générateur déterministe : sec-p00000, sec-p00001… */
function generateurSequentiel() {
  let n = 0
  return () => `sec-p${String(n++).padStart(5, '0')}`
}

describe('AC10, proposerLayout', () => {
  it('territoire : KPI en tête de racine, sections dans l’ordre canonique, aucune `Présentation`', () => {
    const p = proposerLayout('territoire', CAT.territoire, generateurSequentiel())
    expect(p.blocs[0]).toEqual(stat('kpiCards'))
    const sections = p.blocs.filter((b) => b.type === 'section')
    const titres = sections.map((s) => (s as { titre: string }).titre)
    expect(titres).not.toContain(SECTION_LABELS.presentation)
    expect(titres).toEqual(SECTION_ORDER.filter((id) => id !== 'presentation').map((id) => SECTION_LABELS[id]))
    expect(layoutConfigSchema.safeParse(ligne({ territoire: p })).success).toBe(true)
    expect([...aplatirMonde(p)].sort()).toEqual([...CAT.territoire].sort())
  })

  it('espece : `fiche.kpi` à la racine, la section `Présentation` existe', () => {
    const p = proposerLayout('espece', CAT.espece, generateurSequentiel())
    expect(p.blocs[0]).toEqual(stat('fiche.kpi'))
    const titres = p.blocs.filter((b) => b.type === 'section').map((s) => (s as { titre: string }).titre)
    expect(titres).toContain(SECTION_LABELS.presentation)
    expect(layoutConfigSchema.safeParse(ligne({ espece: p })).success).toBe(true)
  })

  it('conserve l’ordre reçu à l’intérieur d’une section, et range chaque clé par sectionOf', () => {
    const ordre = [...CAT.territoire].reverse()
    const p = proposerLayout('territoire', ordre, generateurSequentiel())
    for (const b of p.blocs) {
      if (b.type !== 'section') {
        expect(CLES_HORS_SOMMAIRE.has(b.cle)).toBe(true)
        continue
      }
      const cles = b.blocs.map((s) => s.cle)
      expect(cles).toEqual(ordre.filter((k) => cles.includes(k)))
      expect(new Set(cles.map((k) => SECTION_LABELS[sectionOf(k)!]))).toEqual(new Set([b.titre]))
    }
  })

  it('écarte une clé hors catalogue et un doublon', () => {
    const p = proposerLayout('espece', [TERRITOIRE_SEULEMENT, A, A, 'nexistepas'], generateurSequentiel())
    expect(aplatirMonde(p)).toEqual([A])
  })

  it('unicité des id : un générateur qui rend deux fois la même valeur est retiré', () => {
    const valeurs = ['sec-aaaaaa', 'sec-aaaaaa', 'sec-aaaaaa', 'sec-bbbbbb', 'sec-cccccc', 'sec-dddddd', 'sec-eeeeee', 'sec-ffffff', 'sec-gggggg']
    let i = 0
    const p = proposerLayout('territoire', CAT.territoire, () => valeurs[i++])
    const ids = p.blocs.filter((b) => b.type === 'section').map((s) => (s as { id: string }).id)
    expect(new Set(ids).size).toBe(ids.length)
    expect(ids[0]).toBe('sec-aaaaaa')
    expect(ids[1]).toBe('sec-bbbbbb')
  })

  it('reçoit les id existants, pour que genererIdSection retire sur collision', () => {
    const vus: string[][] = []
    proposerLayout('territoire', CAT.territoire, (existants) => {
      vus.push([...existants])
      return genererIdSection(existants, Math.random)
    })
    expect(vus[0]).toEqual([])
    expect(vus[1]).toHaveLength(1)
  })
})

describe('AC10 bis, genererIdSection', () => {
  it('rend un id de la forme FORME_ID_SECTION', () => {
    for (let i = 0; i < 50; i++) expect(genererIdSection(new Set(), Math.random)).toMatch(FORME_ID_SECTION)
  })

  it('reste dans la forme quand l’aléatoire rend ses bornes', () => {
    expect(genererIdSection(new Set(), () => 0)).toMatch(FORME_ID_SECTION)
    expect(genererIdSection(new Set(), () => 0.9999999)).toMatch(FORME_ID_SECTION)
    expect(genererIdSection(new Set(), () => 1)).toMatch(FORME_ID_SECTION)
  })

  it('retire sur collision avec les existants', () => {
    const premier = genererIdSection(new Set(), () => 0)
    let appels = 0
    const suite = () => (appels++ < 10 ? 0 : 0.5)
    const second = genererIdSection(new Set([premier]), suite)
    expect(second).not.toBe(premier)
    expect(second).toMatch(FORME_ID_SECTION)
  })

  it('lève sur un aléatoire qui ne sort jamais des existants, au lieu de boucler', () => {
    const premier = genererIdSection(new Set(), () => 0)
    expect(() => genererIdSection(new Set([premier]), () => 0)).toThrow()
  })
})

// ─── AC1 bis : aplatirMonde ─────────────────────────────────────────────────

describe('AC1 bis, aplatirMonde', () => {
  it('racine plate', () => {
    expect(aplatirMonde({ blocs: [stat(A), stat(B)] as never })).toEqual([A, B])
  })

  it('sections intercalées', () => {
    expect(aplatirMonde({ blocs: [stat(A), section(ID1, 'S', [stat(B), stat(C)]), stat(D), section(ID2, 'T', [])] as never })).toEqual([A, B, C, D])
  })

  it('doublon : première occurrence gardée', () => {
    expect(aplatirMonde({ blocs: [stat(A), section(ID3, 'S', [stat(A), stat(B)]), stat(B)] as never })).toEqual([A, B])
  })
})
