// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story `backlog-sommaire-15-reglages-affichage-admin` (AC7) : la présentation d'un monde réglée
 * depuis la carte « Affichage des sections ». L'écran affiche le résolu et n'écrit que ce qui
 * change ; revenir à la valeur enregistrée rend l'enregistré, absence comprise ; les objets vides
 * sont élagués à chaque niveau.
 */
import { describe, it, expect } from 'vitest'
import { compterFeuillesDifferentes, egalProfond, nbModifications } from '@/lib/adminDraft'
import { catalogueDuMonde } from '@/lib/layoutConfig'
import { deplacerDansListe, ecritureMonde } from '../layoutEcran'
import { reglerPresentation, sectionInitialeAffichee, sectionsSansDescription } from '../presentationEcran'

const stat = (cle: string) => ({ type: 'stat', cle })
const BLOCS = [stat('a'), stat('b')]

/** Le compte de la barre sur une seule clé, comme `nbModifications` le fait. */
const compte = (reference: unknown, brouillon: unknown) =>
  nbModifications({ layout: { reference, brouillon, version: undefined } })

describe('AC7 : l’absence est préservée', () => {
  it('sur un monde sans `presentation`, « À gauche » puis « Au centre » : aucune modification', () => {
    const ref = { blocs: BLOCS }
    const a = reglerPresentation('territoire', ref, ref, 'position_bouton', 'gauche')
    expect(a).toEqual({ blocs: BLOCS, presentation: { sommaire: { position_bouton: 'gauche' } } })
    expect(compte(ref, a)).toBe(1)
    const b = reglerPresentation('territoire', ref, a, 'position_bouton', 'centre')
    expect(compte(ref, b)).toBe(0)
    expect(b).toBe(ref)
  })

  it('`description` basculée deux fois laisse le brouillon sans `presentation` (mutation de l’élagage)', () => {
    const ref = { blocs: BLOCS }
    const a = reglerPresentation('territoire', ref, ref, 'description', false)
    expect(a).toEqual({ blocs: BLOCS, presentation: { sommaire: { description: false } } })
    const b = reglerPresentation('territoire', ref, a, 'description', true)
    expect(compte(ref, b)).toBe(0)
    expect(b).not.toHaveProperty('presentation')
  })

  it('un monde absent (dérivé) qui revient au défaut redevient absent', () => {
    const a = reglerPresentation('espece', undefined, undefined, 'titres', 'page')
    expect(a).toEqual({ presentation: { titres: 'page' } })
    expect(reglerPresentation('espece', undefined, a, 'titres', 'sommaire')).toBeUndefined()
  })

  it('revenir à une valeur enregistrée explicite la réécrit telle quelle, jamais l’absence', () => {
    const ref = { blocs: BLOCS, presentation: { titres: 'sommaire' as const } }
    const a = reglerPresentation('territoire', ref, ref, 'titres', 'page')
    expect(a).toEqual({ blocs: BLOCS, presentation: { titres: 'page' } })
    expect(reglerPresentation('territoire', ref, a, 'titres', 'sommaire')).toBe(ref)
  })

  it('changer une valeur enregistrée vers le défaut écrit le défaut (c’est un changement), sans toucher le reste', () => {
    const ref = { blocs: BLOCS, presentation: { titres: 'page' as const, disposition: 'classique' as const } }
    const a = reglerPresentation('territoire', ref, ref, 'titres', 'sommaire')
    expect(a).toEqual({ blocs: BLOCS, presentation: { titres: 'sommaire', disposition: 'classique' } })
  })

  it('une `presentation: {}` enregistrée reste `{}` après un aller-retour (l’enregistré, pas l’absence)', () => {
    const ref = { blocs: BLOCS, presentation: {} }
    const a = reglerPresentation('territoire', ref, ref, 'pilules', true)
    const b = reglerPresentation('territoire', ref, a, 'pilules', false)
    expect(b).toBe(ref)
  })

  it('un `sommaire: {}` enregistré reste `{}` après un aller-retour', () => {
    const ref = { blocs: BLOCS, presentation: { titres: 'page' as const, sommaire: {} } }
    const a = reglerPresentation('territoire', ref, ref, 'description', false)
    expect(reglerPresentation('territoire', ref, a, 'description', true)).toBe(ref)
  })

  it('les blocs modifiés du brouillon sont gardés : seul le champ de présentation bouge', () => {
    const ref = { blocs: BLOCS }
    const deplace = { blocs: [stat('b'), stat('a')] }
    const a = reglerPresentation('territoire', ref, deplace, 'titres', 'page')
    expect(a).toEqual({ blocs: [stat('b'), stat('a')], presentation: { titres: 'page' } })
    const b = reglerPresentation('territoire', ref, a, 'titres', 'sommaire')
    expect(b).toEqual(deplace)
    expect(compterFeuillesDifferentes(ref, b)).toBeGreaterThan(0)
  })

  it('`ordre` masqué reste au brouillon quand les titres changent', () => {
    const ref = { blocs: BLOCS }
    const a = reglerPresentation('territoire', ref, ref, 'titres', 'page')
    const b = reglerPresentation('territoire', ref, a, 'ordre', 'admin')
    const c = reglerPresentation('territoire', ref, b, 'titres', 'sommaire')
    expect(c).toEqual({ blocs: BLOCS, presentation: { ordre: 'admin' } })
    const d = reglerPresentation('territoire', ref, c, 'titres', 'page')
    expect(d).toEqual({ blocs: BLOCS, presentation: { ordre: 'admin', titres: 'page' } })
  })

  it('Espèces : `ordre` n’est jamais posé (le schéma espèce le refuserait en 422)', () => {
    const ref = { blocs: BLOCS }
    expect(reglerPresentation('espece', ref, ref, 'ordre', 'admin')).toBe(ref)
  })

  it('ne mute jamais ses entrées', () => {
    const ref = Object.freeze({ blocs: BLOCS, presentation: Object.freeze({ sommaire: Object.freeze({ pilules: true }) }) })
    const a = reglerPresentation('territoire', ref, ref, 'pilules', false)
    expect(egalProfond(ref, { blocs: BLOCS, presentation: { sommaire: { pilules: true } } })).toBe(true)
    expect(a).toEqual({ blocs: BLOCS, presentation: { sommaire: { pilules: false } } })
  })
})

describe('AC8 : une seule écriture du monde, par l’adaptateur de la 14a', () => {
  const HIST = { stats_config: undefined, visu_config: undefined }
  const T = catalogueDuMonde('territoire')

  it('blocs ET présentation changés : un fragment, les deux feuilles', () => {
    const ref = { blocs: T.map(stat) }
    const ligne = { version: 1, mondes: { territoire: ref } }
    const deplace = deplacerDansListe('territoire', ligne, ref, ref, HIST, [T[1], T[0], ...T.slice(2)])
    const brouillon = reglerPresentation('territoire', ref, deplace, 'titres', 'page')
    const e = ecritureMonde('territoire', ligne, ref, brouillon, HIST)!
    expect(Object.keys(e.fragment.mondes)).toEqual(['territoire'])
    expect(Object.keys(e.fragment.mondes.territoire!).sort()).toEqual(['blocs', 'presentation'])
    expect(e.fragment.mondes.territoire!.presentation).toEqual({ titres: 'page' })
  })

  it('présentation seule sur un monde dérivé : le transfert de la 14a y joint les blocs dérivés', () => {
    const brouillon = reglerPresentation('territoire', undefined, undefined, 'pilules', true)
    const e = ecritureMonde('territoire', undefined, undefined, brouillon, HIST)!
    expect(e.fragment.mondes.territoire!.presentation).toEqual({ sommaire: { pilules: true } })
    expect(e.fragment.mondes.territoire!.blocs).toEqual(T.map(stat))
  })

  it('blocs seuls : aucun `presentation` au fragment', () => {
    const ref = { blocs: T.map(stat) }
    const ligne = { version: 1, mondes: { territoire: ref } }
    const deplace = deplacerDansListe('territoire', ligne, ref, ref, HIST, [T[1], T[0], ...T.slice(2)])
    expect(ecritureMonde('territoire', ligne, ref, deplace, HIST)!.fragment.mondes.territoire).not.toHaveProperty('presentation')
  })
})

describe('AC5 : l’aide calculée de la description', () => {
  it('vraie quand aucune section n’a de description, fausse dès qu’une en a une', () => {
    const section = (description?: string) => ({ type: 'section', id: 'sec-aaaaaa', titre: 'Faune', blocs: [], ...(description === undefined ? {} : { description }) })
    expect(sectionsSansDescription([stat('a'), section()])).toBe(true)
    expect(sectionsSansDescription([section('   ')])).toBe(true)
    expect(sectionsSansDescription([section(), section('Les oiseaux nicheurs')])).toBe(false)
  })
})

// ─── Story backlog-bandeau-1, AC11 : les réglages du bandeau latéral survivent à la carte ───

describe('backlog-bandeau-1, AC11 : la carte conserve `section_initiale` et `sections_ouvertes`', () => {
  const S = 'sec-aaaaaa'
  const blocs = [{ type: 'section', id: S, titre: 'Un', blocs: [] }]

  it('régler `titres` laisse les deux champs intacts dans le brouillon et dans le fragment', () => {
    const ref = { blocs, presentation: { section_initiale: S, sections_ouvertes: 'toutes' } }
    const suivant = reglerPresentation('territoire', ref, ref, 'titres', 'page')
    expect(suivant).toEqual({ blocs, presentation: { section_initiale: S, sections_ouvertes: 'toutes', titres: 'page' } })
    const stored = { version: 1, mondes: { territoire: ref } }
    const e = ecritureMonde('territoire', stored, ref, suivant, { stats_config: undefined, visu_config: undefined })!
    expect(e.fragment.mondes.territoire!.presentation).toEqual({ section_initiale: S, sections_ouvertes: 'toutes', titres: 'page' })
  })

  it('revenir à l’enregistré rend la référence, champs du bandeau latéral compris', () => {
    const ref = { blocs, presentation: { sections_ouvertes: 'une' } }
    const a = reglerPresentation('espece', ref, ref, 'pilules', true)
    expect(reglerPresentation('espece', ref, a, 'pilules', false)).toBe(ref)
  })
})

// ─── Story backlog-bandeau-6 : la disposition, l'ouverture des sections, la section ouverte à l'arrivée ───

describe('backlog-bandeau-6, AC7 : la disposition et l’ouverture des sections', () => {
  const S = 'sec-aaaaaa'
  const blocs = [{ type: 'section', id: S, titre: 'Un', blocs: [] }]

  it('« Tableau de bord » et « Au choix du visiteur » sur un tenant vierge n’écrivent rien', () => {
    const ref = { blocs }
    expect(reglerPresentation('territoire', ref, ref, 'disposition', 'classique')).toBe(ref)
    expect(reglerPresentation('espece', ref, ref, 'sections_ouvertes', 'visiteur')).toBe(ref)
    expect(reglerPresentation('espece', undefined, undefined, 'disposition', 'classique')).toBeUndefined()
  })

  it('« Bandeau latéral » pose la disposition seule, sur les deux mondes, et l’aller-retour rend la référence', () => {
    for (const monde of ['territoire', 'espece'] as const) {
      const ref = { blocs }
      const a = reglerPresentation(monde, ref, ref, 'disposition', 'lateral')
      expect(a).toEqual({ blocs, presentation: { disposition: 'lateral' } })
      expect(reglerPresentation(monde, ref, a, 'disposition', 'classique')).toBe(ref)
    }
  })

  it('régler la disposition laisse les autres champs du brouillon intacts (masqué, jamais effacé)', () => {
    const presentation = { titres: 'page', ordre: 'admin', sommaire: { pilules: true, position_bouton: 'gauche' }, sections_ouvertes: 'une', section_initiale: S }
    const ref = { blocs, presentation }
    const a = reglerPresentation('territoire', ref, ref, 'disposition', 'lateral')
    expect(a).toEqual({ blocs, presentation: { ...presentation, disposition: 'lateral' } })
    expect(reglerPresentation('territoire', ref, a, 'disposition', 'classique')).toBe(ref)
  })

  it('« Toujours toutes » se pose et ne touche pas `section_initiale`', () => {
    const ref = { blocs, presentation: { disposition: 'lateral', section_initiale: S } }
    const a = reglerPresentation('territoire', ref, ref, 'sections_ouvertes', 'toutes')
    expect(a).toEqual({ blocs, presentation: { disposition: 'lateral', section_initiale: S, sections_ouvertes: 'toutes' } })
  })
})

describe('backlog-bandeau-6, AC7 : la section ouverte à l’arrivée, et son absence', () => {
  const A = 'sec-aaaaaa'
  const B = 'sec-bbbbbb'
  const blocs = [
    { type: 'section', id: A, titre: 'Un', blocs: [] },
    { type: 'section', id: B, titre: 'Deux', blocs: [] },
  ]

  it('aucun pointeur enregistré : choisir une section la pose, « Première section… » rend la référence', () => {
    const ref = { blocs }
    const a = reglerPresentation('territoire', ref, ref, 'section_initiale', A)
    expect(a).toEqual({ blocs, presentation: { section_initiale: A } })
    expect(compte(ref, a)).toBe(1)
    expect(reglerPresentation('territoire', ref, a, 'section_initiale', null)).toBe(ref)
  })

  it('pointeur enregistré seul : « Première section… » retire la clé et laisse `{}` (le lot efface le pointeur stocké)', () => {
    const ref = { blocs, presentation: { section_initiale: B } }
    const a = reglerPresentation('territoire', ref, ref, 'section_initiale', null) as { presentation: object }
    expect(a).toEqual({ blocs, presentation: {} })
    expect(Object.keys(a.presentation)).toEqual([])
    expect(compte(ref, a)).toBe(1)
    expect(reglerPresentation('territoire', ref, a, 'section_initiale', B)).toBe(ref)
  })

  it('pointeur enregistré parmi d’autres champs : seule la clé part, jamais une clé `undefined`', () => {
    const ref = { blocs, presentation: { disposition: 'lateral', section_initiale: B } }
    const a = reglerPresentation('espece', ref, ref, 'section_initiale', null) as { presentation: Record<string, unknown> }
    expect(a.presentation).toEqual({ disposition: 'lateral' })
    expect('section_initiale' in a.presentation).toBe(false)
  })

  it('aucun pointeur enregistré, « Première section… » choisie : rien n’est écrit', () => {
    const ref = { blocs }
    expect(reglerPresentation('territoire', ref, ref, 'section_initiale', null)).toBe(ref)
  })

  it('changer de section pointée remplace la valeur', () => {
    const ref = { blocs, presentation: { section_initiale: A } }
    expect(reglerPresentation('territoire', ref, ref, 'section_initiale', B)).toEqual({ blocs, presentation: { section_initiale: B } })
  })
})

describe('backlog-bandeau-6, AC7 : la valeur affichée du pointeur se lit sur le brouillon', () => {
  const A = 'sec-aaaaaa'
  const blocs = [{ type: 'section', id: A, titre: '', blocs: [] }, stat('a')]

  it('pointeur vers une section des blocs de l’éditeur, même au titre vidé : gardé', () => {
    expect(sectionInitialeAffichee({ blocs, presentation: { section_initiale: A } }, blocs)).toBe(A)
  })

  it('pointeur hors blocs, non chaîne, présentation ou brouillon absents : aucun', () => {
    expect(sectionInitialeAffichee({ presentation: { section_initiale: 'sec-zzzzzz' } }, blocs)).toBeUndefined()
    expect(sectionInitialeAffichee({ presentation: { section_initiale: 42 } }, blocs)).toBeUndefined()
    expect(sectionInitialeAffichee({ blocs }, blocs)).toBeUndefined()
    expect(sectionInitialeAffichee(undefined, blocs)).toBeUndefined()
    expect(sectionInitialeAffichee({ presentation: { section_initiale: 'a' } }, blocs)).toBeUndefined()
  })
})
