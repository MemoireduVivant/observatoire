// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story `backlog-sommaire-14a-ecriture-layout-admin-plomberie` : le noyau pur du brouillon de
 * `layout_config` dans l'écran Graphiques (AC1, AC2, AC3, AC6, AC8, AC9, AC11).
 *
 * Les clés viennent du catalogue de chaque monde (`catalogueDuMonde`), jamais d'une liste recopiée.
 */
import { describe, it, expect } from 'vitest'
import { aplatirMonde, catalogueDuMonde, resolveLayoutConfig, type LayoutStocke } from '@/lib/layoutConfig'
import { compterFeuillesDifferentes } from '@/lib/adminDraft'
import { layoutConfigFragmentSchema } from '@/lib/adminSchemas'
import {
  afficherMonde,
  arbreModifiable,
  blocsEditeur,
  cleVersionMonde,
  deplacerDansListe,
  ecritureMonde,
  ligneAvecMonde,
  ligneIllisible,
  mondeSansInconnus,
  modifierBlocs,
  mondeStocke,
  normaliserBrouillon,
  vuePourCompter,
  type HistoriqueLayout,
} from '../layoutEcran'

const T = catalogueDuMonde('territoire')
const E = catalogueDuMonde('espece')
const stat = (cle: string) => ({ type: 'stat' as const, cle })

/**
 * Un `stats_config` historique dont `order` inverse les deux premières clés du registre, et dont
 * l'ordre du tableau ne l'inverse pas : sans `order`, la dérivation change.
 */
const HISTORIQUE_T: HistoriqueLayout = {
  stats_config: [
    { key: T[0], label: 'a', enabled: true, visible_by_default: true, order: 1 },
    { key: T[1], label: 'b', enabled: true, visible_by_default: true, order: 0 },
  ],
  visu_config: {},
}
/** L'ordre dérivé de cet historique. */
const DERIVE_T = aplatirMonde(resolveLayoutConfig('territoire', undefined, HISTORIQUE_T))

/** Déplace `cle` à l'indice `vers` d'une liste. */
function deplacer(liste: readonly string[], cle: string, vers: number): string[] {
  const l = liste.filter((k) => k !== cle)
  l.splice(vers, 0, cle)
  return l
}

describe('le jeton et la ligne', () => {
  it('le jeton est celui du monde, jamais celui de la clé de table', () => {
    expect(cleVersionMonde('espece')).toBe('layout_config_monde.espece')
    expect(cleVersionMonde('territoire')).toBe('layout_config_monde.territoire')
  })

  it('une ligne de version inconnue, ou qui porte `mondes` sans `version`, est illisible en entier', () => {
    expect(ligneIllisible({ version: 2, mondes: {} })).toBe(true)
    expect(ligneIllisible({ mondes: { espece: { blocs: [] } } })).toBe(true)
    expect(ligneIllisible({ version: 1, mondes: {} })).toBe(false)
    expect(ligneIllisible({})).toBe(false)
    expect(ligneIllisible(undefined)).toBe(false)
  })
})

describe('AC1, le modèle du brouillon', () => {
  it('la référence est la valeur stockée assainie ; un monde absent est absent, jamais `{}`', () => {
    expect(mondeStocke('espece', undefined)).toBeUndefined()
    expect(mondeStocke('espece', {})).toBeUndefined()
    expect(mondeStocke('espece', { version: 1, mondes: { territoire: { blocs: [stat(T[0])] } } })).toBeUndefined()
    const stored = { version: 1, mondes: { espece: { blocs: [stat(E[0]), stat('hors-catalogue')], presentation: { titres: 'page' } } } }
    // L'assainisseur écarte l'illégal, il ne matérialise ni défaut ni règle 6.
    expect(mondeStocke('espece', stored)).toEqual({ blocs: [stat(E[0])], presentation: { titres: 'page' } })
  })

  it('la ligne recomposée remplace ce monde seul, et retire un monde rendu absent', () => {
    const stored: LayoutStocke = { version: 1, mondes: { territoire: { blocs: [stat(T[0])] } } }
    expect(ligneAvecMonde('espece', stored, { blocs: [stat(E[0])] })).toEqual({
      version: 1,
      mondes: { territoire: { blocs: [stat(T[0])] }, espece: { blocs: [stat(E[0])] } },
    })
    expect(ligneAvecMonde('territoire', stored, undefined)).toEqual({})
  })

  it('le premier geste d’ordre matérialise les blocs résolus modifiés ; `presentation` absente reste absente', () => {
    const ordre = deplacer(DERIVE_T, DERIVE_T[0], 2)
    const suivant = deplacerDansListe('territoire', undefined, undefined, undefined, HISTORIQUE_T, ordre)
    expect(suivant).toEqual({ blocs: ordre.map(stat) })
    expect(Object.hasOwn(suivant as object, 'presentation')).toBe(false)
  })

  it('un aller-retour ramène le brouillon à la référence, monde absent compris', () => {
    const aller = deplacerDansListe('territoire', undefined, undefined, undefined, HISTORIQUE_T, deplacer(DERIVE_T, DERIVE_T[0], 1))
    expect(aller).not.toBeUndefined()
    const retour = deplacerDansListe('territoire', undefined, undefined, aller, HISTORIQUE_T, DERIVE_T)
    expect(retour).toBeUndefined()
  })

  it('un aller-retour sur un monde réglé rend la référence elle-même, presentation comprise', () => {
    const reference = { blocs: T.map(stat), presentation: { titres: 'page' as const } }
    const stored = { version: 1, mondes: { territoire: reference } }
    const aller = deplacerDansListe('territoire', stored, reference, reference, HISTORIQUE_T, deplacer(T, T[3], 0))
    const retour = deplacerDansListe('territoire', stored, reference, aller, HISTORIQUE_T, T)
    expect(retour).toBe(reference)
  })

  it('l’affichage est la résolution du brouillon, recalculée à chaque geste', () => {
    const ordre = deplacer(DERIVE_T, DERIVE_T[0], 2)
    const brouillon = deplacerDansListe('territoire', undefined, undefined, undefined, HISTORIQUE_T, ordre)
    const affiche = afficherMonde('territoire', undefined, brouillon, HISTORIQUE_T)
    expect(affiche.origine).toBe('reglee')
    expect(aplatirMonde(affiche)).toEqual(ordre)
    expect(afficherMonde('territoire', undefined, undefined, HISTORIQUE_T).origine).toBe('derivee')
  })

  it('normaliserBrouillon laisse un brouillon non objet tel quel', () => {
    expect(normaliserBrouillon('espece', undefined, undefined, undefined, HISTORIQUE_T)).toBeUndefined()
  })
})

describe('AC2, une stat nouvelle', () => {
  it('une clé du catalogue absente du layout chargé est en fin de racine, listée dans `ajoutees`, sans modification', () => {
    const reference = { blocs: T.slice(1).map(stat) }
    const stored = { version: 1, mondes: { territoire: reference } }
    const affiche = afficherMonde('territoire', stored, reference, HISTORIQUE_T)
    expect(affiche.ajoutees).toEqual([T[0]])
    expect(aplatirMonde(affiche).at(-1)).toBe(T[0])
    expect(compterFeuillesDifferentes(vuePourCompter('territoire', stored, reference, HISTORIQUE_T), vuePourCompter('territoire', stored, reference, HISTORIQUE_T))).toBe(0)
  })

  it('remettre la liste dans l’ordre affiché après un aller ne compte rien (référence rendue)', () => {
    const reference = { blocs: T.slice(1).map(stat) }
    const stored = { version: 1, mondes: { territoire: reference } }
    const affichees = aplatirMonde(afficherMonde('territoire', stored, reference, HISTORIQUE_T))
    const aller = deplacerDansListe('territoire', stored, reference, reference, HISTORIQUE_T, deplacer(affichees, affichees[0], 4))
    expect(deplacerDansListe('territoire', stored, reference, aller, HISTORIQUE_T, affichees)).toBe(reference)
  })
})

describe('AC3, la liste plate écrit la racine, jamais une section', () => {
  const avecSection = {
    blocs: [stat(E[0]), { type: 'section' as const, id: 'sec-aaaaaa', titre: 'Faune', blocs: E.slice(1, 3).map(stat) }],
  }
  const stored = { version: 1, mondes: { espece: avecSection } }

  it('un monde sans section se réordonne', () => {
    expect(arbreModifiable('espece', undefined, undefined, undefined, HISTORIQUE_T)).toBe(true)
  })

  it('sur un monde qui porte une section, un déplacement de la liste plate est sans effet et n’aplatit rien', () => {
    // Story 14b : le monde à sections se modifie, par l'éditeur (`modifierBlocs`), jamais par la liste plate.
    expect(arbreModifiable('espece', stored, avecSection, avecSection, HISTORIQUE_T)).toBe(true)
    const affichees = aplatirMonde(afficherMonde('espece', stored, avecSection, HISTORIQUE_T))
    expect(deplacerDansListe('espece', stored, avecSection, avecSection, HISTORIQUE_T, deplacer(affichees, affichees[2], 0))).toBe(avecSection)
    expect(ecritureMonde('espece', stored, avecSection, avecSection, HISTORIQUE_T)).toBeNull()
  })
})

describe('story 14b : les blocs de l’éditeur et ses gestes', () => {
  const faune = { type: 'section' as const, id: 'sec-aaaaaa', titre: 'Faune', blocs: T.slice(1, 3).map(stat) }
  const reference = { blocs: [stat(T[0]), faune] }
  const stored = { version: 1, mondes: { territoire: reference } }

  it('sans brouillon modifié : la résolution, règle 6 comprise', () => {
    expect(blocsEditeur('territoire', stored, reference, HISTORIQUE_T)).toEqual(afficherMonde('territoire', stored, reference, HISTORIQUE_T).blocs)
    expect(blocsEditeur('territoire', undefined, undefined, HISTORIQUE_T)).toEqual(DERIVE_T.map(stat))
  })

  it('un titre effacé au brouillon : la section reste à l’écran, là où la résolution l’aplatirait', () => {
    const brouillon = modifierBlocs('territoire', stored, reference, reference, HISTORIQUE_T, (b) =>
      b.map((x) => (x.type === 'section' ? { ...x, titre: '' } : x)),
    ) as { blocs: unknown[] }
    expect(afficherMonde('territoire', stored, brouillon, HISTORIQUE_T).blocs.some((b) => b.type === 'section')).toBe(false)
    const ecran = blocsEditeur('territoire', stored, brouillon, HISTORIQUE_T)
    expect(ecran[1]).toEqual({ ...faune, titre: '' })
    expect(aplatirMonde({ blocs: ecran })).toEqual(aplatirMonde(afficherMonde('territoire', stored, reference, HISTORIQUE_T)))
    // La barre compte le titre, pas la section aplatie.
    expect(
      compterFeuillesDifferentes(vuePourCompter('territoire', stored, reference, HISTORIQUE_T), vuePourCompter('territoire', stored, brouillon, HISTORIQUE_T)),
    ).toBe(1)
  })

  it('un geste puis son inverse ramènent le brouillon à la référence ; un geste nul rend le brouillon', () => {
    const renomme = modifierBlocs('territoire', stored, reference, reference, HISTORIQUE_T, (b) =>
      b.map((x) => (x.type === 'section' ? { ...x, titre: 'Oiseaux' } : x)),
    )
    const retour = modifierBlocs('territoire', stored, reference, renomme, HISTORIQUE_T, (b) =>
      b.map((x) => (x.type === 'section' ? { ...x, titre: 'Faune' } : x)),
    )
    expect(retour).toBe(reference)
    expect(modifierBlocs('territoire', stored, reference, reference, HISTORIQUE_T, (b) => b)).toBe(reference)
  })

  it('la barre compte la forme de l’arbre UNE fois, puis chaque champ réglé d’une section', () => {
    const compter = (brouillon: unknown) =>
      compterFeuillesDifferentes(vuePourCompter('territoire', stored, reference, HISTORIQUE_T), vuePourCompter('territoire', stored, brouillon, HISTORIQUE_T))
    // Un graphique qui entre dans la section : un déplacement, une modification.
    expect(compter(modifierBlocs('territoire', stored, reference, reference, HISTORIQUE_T, (b) => [{ ...faune, blocs: [stat(T[0]), ...faune.blocs] }, ...b.slice(2)]))).toBe(1)
    // Deux sections de plus, titrées : la forme, puis un titre chacune.
    const deux = [
      { type: 'section' as const, id: 'sec-bbbbbb', titre: 'B', blocs: [] },
      { type: 'section' as const, id: 'sec-cccccc', titre: 'C', blocs: [] },
    ]
    expect(compter(modifierBlocs('territoire', stored, reference, reference, HISTORIQUE_T, (b) => [...b, ...deux]))).toBe(3)
    // La couleur et la description d'une section existante : deux.
    expect(
      compter(modifierBlocs('territoire', stored, reference, reference, HISTORIQUE_T, (b) => b.map((x) => (x.type === 'section' ? { ...x, description: 'd', style: { couleur: 'primaire' as const } } : x)))),
    ).toBe(2)
  })

  it('un monde illisible : aucun geste', () => {
    const illisible = { version: 1, mondes: { territoire: { blocs: [{ type: 'carrousel' }] } } }
    const ref = mondeStocke('territoire', illisible)
    expect(modifierBlocs('territoire', illisible, ref, ref, HISTORIQUE_T, () => [])).toBe(ref)
  })
})

describe('AC5 au niveau de la barre : un déplacement compte 1', () => {
  it('le premier déplacement sur un monde dérivé compte une modification, pas un bloc par stat', () => {
    const ordre = deplacer(DERIVE_T, DERIVE_T[0], 1)
    const brouillon = deplacerDansListe('territoire', undefined, undefined, undefined, HISTORIQUE_T, ordre)
    expect(
      compterFeuillesDifferentes(
        vuePourCompter('territoire', undefined, undefined, HISTORIQUE_T),
        vuePourCompter('territoire', undefined, brouillon, HISTORIQUE_T),
      ),
    ).toBe(1)
  })
})

describe('AC6, le premier enregistrement transfère l’ordre', () => {
  it('monde absent : `blocs` = la dérivation historique, une racine plate, sans `presentation`', () => {
    const e = ecritureMonde('territoire', undefined, undefined, undefined, HISTORIQUE_T)!
    expect(e.ecraserIllisible).toBe(false)
    expect(e.fragment).toEqual({ mondes: { territoire: { blocs: DERIVE_T.map(stat) } } })
    expect(e.mondeApres).toEqual({ blocs: DERIVE_T.map(stat) })
    expect(e.ligneApres).toEqual({ version: 1, mondes: { territoire: { blocs: DERIVE_T.map(stat) } } })
  })

  it('l’ordre public ne change pas : historique après SANS `order`, monde réglé par le transfert', () => {
    const avant = resolveLayoutConfig('territoire', undefined, HISTORIQUE_T)
    const e = ecritureMonde('territoire', undefined, undefined, undefined, HISTORIQUE_T)!
    const sansOrder = (HISTORIQUE_T.stats_config as { order?: number }[]).map(({ order: _o, ...reste }) => reste)
    const apres = resolveLayoutConfig('territoire', e.ligneApres, { stats_config: sansOrder, visu_config: {} })
    expect(apres.origine).toBe('reglee')
    expect(aplatirMonde(apres)).toEqual(aplatirMonde(avant))
    // Témoin : sans le transfert, l'ordre public changeait.
    expect(aplatirMonde(resolveLayoutConfig('territoire', undefined, { stats_config: sansOrder, visu_config: {} }))).not.toEqual(aplatirMonde(avant))
  })

  it('monde qui ne porte qu’une `presentation` : la seule `presentation` modifiée ET les `blocs` dérivés, une entrée', () => {
    const reference = { presentation: { titres: 'page' as const } }
    const stored = { version: 1, mondes: { territoire: reference } }
    const brouillon = { presentation: { titres: 'sommaire' as const } }
    const e = ecritureMonde('territoire', stored, reference, brouillon, HISTORIQUE_T)!
    expect(e.fragment).toEqual({ mondes: { territoire: { blocs: DERIVE_T.map(stat), presentation: { titres: 'sommaire' } } } })
  })

  it('une `presentation` inchangée n’est jamais postée, ses défauts jamais matérialisés', () => {
    const reference = { presentation: { titres: 'page' as const } }
    const stored = { version: 1, mondes: { territoire: reference } }
    const e = ecritureMonde('territoire', stored, reference, reference, HISTORIQUE_T)!
    expect(e.fragment).toEqual({ mondes: { territoire: { blocs: DERIVE_T.map(stat) } } })
    expect(e.mondeApres).toEqual({ presentation: { titres: 'page' }, blocs: DERIVE_T.map(stat) })
  })

  it('monde déjà réglé et inchangé : aucune écriture (pas de second transfert)', () => {
    const reference = { blocs: T.map(stat) }
    const stored = { version: 1, mondes: { territoire: reference } }
    expect(ecritureMonde('territoire', stored, reference, reference, HISTORIQUE_T)).toBeNull()
  })

  it('un geste d’ordre poste ses blocs, et eux seuls', () => {
    const ordre = deplacer(DERIVE_T, DERIVE_T[0], 3)
    const brouillon = deplacerDansListe('territoire', undefined, undefined, undefined, HISTORIQUE_T, ordre)
    expect(ecritureMonde('territoire', undefined, undefined, brouillon, HISTORIQUE_T)!.fragment).toEqual({
      mondes: { territoire: { blocs: ordre.map(stat) } },
    })
  })
})

describe('AC9, l’autre monde est intact', () => {
  it('le fragment ne porte que ce monde', () => {
    const stored = { version: 1, mondes: { territoire: { blocs: T.map(stat) } } }
    const e = ecritureMonde('espece', stored, undefined, undefined, HISTORIQUE_T)!
    expect(Object.keys(e.fragment.mondes)).toEqual(['espece'])
    // La valeur complète garde l'autre monde tel quel.
    expect((e.ligneApres as LayoutStocke & { mondes: object }).mondes).toMatchObject({ territoire: { blocs: T.map(stat) } })
  })
})

describe('AC10 et AC11, le monde illisible', () => {
  const illisible = { blocs: [stat(E[0]), { type: 'carrousel', cle: 'x' }], presentation: { titres: 'page', disposition: 'mosaique' } }
  const stored = { version: 1, mondes: { espece: illisible, territoire: { blocs: T.map(stat) } } }
  const reference = mondeStocke('espece', stored)

  it('la référence est le monde tel quel, l’affichage est `illisible` et nomme ses inconnus', () => {
    expect(reference).toBe(illisible)
    const affiche = afficherMonde('espece', stored, reference, HISTORIQUE_T)
    expect(affiche.origine).toBe('illisible')
    expect(affiche.inconnus).toEqual(['mondes.espece.blocs[1]', 'mondes.espece.presentation.disposition'])
  })

  it('l’arbre est en lecture seule : un déplacement est sans effet, sans le geste aucune écriture', () => {
    expect(arbreModifiable('espece', stored, reference, reference, HISTORIQUE_T)).toBe(false)
    expect(deplacerDansListe('espece', stored, reference, reference, HISTORIQUE_T, [...E].reverse())).toBe(reference)
    expect(ecritureMonde('espece', stored, reference, reference, HISTORIQUE_T)).toBeNull()
  })

  it('« Retirer les réglages inconnus » poste les deux feuilles, `ecraser_illisible`, sans l’inconnu de `presentation`', () => {
    const geste = mondeSansInconnus('espece', stored)
    const e = ecritureMonde('espece', stored, reference, geste, HISTORIQUE_T)!
    expect(e.ecraserIllisible).toBe(true)
    expect(e.fragment).toEqual({ mondes: { espece: { blocs: [stat(E[0])], presentation: { titres: 'page' } } } })
    expect(afficherMonde('espece', e.ligneApres, e.mondeApres, HISTORIQUE_T).origine).toBe('reglee')
  })

  it('un monde dont le seul inconnu est dans `presentation`, sans blocs : les blocs dérivés et `presentation: {}`', () => {
    const seul = { version: 1, mondes: { espece: { presentation: { disposition: 'mosaique' } } } }
    const ref = mondeStocke('espece', seul)
    expect(afficherMonde('espece', seul, ref, HISTORIQUE_T).origine).toBe('illisible')
    const e = ecritureMonde('espece', seul, ref, mondeSansInconnus('espece', seul), HISTORIQUE_T)!
    const derive = aplatirMonde(resolveLayoutConfig('espece', undefined, HISTORIQUE_T))
    expect(e.fragment).toEqual({ mondes: { espece: { blocs: derive.map(stat), presentation: {} } } })
    expect(e.ecraserIllisible).toBe(true)
  })

  it('une ligne illisible en entier : affichage illisible, aucune écriture par monde, pas même le geste', () => {
    const v2 = { version: 2, mondes: { espece: { blocs: [stat(E[0])] } } }
    expect(afficherMonde('espece', v2, mondeStocke('espece', v2), HISTORIQUE_T).inconnus).toEqual(['version'])
    expect(ecritureMonde('espece', v2, mondeStocke('espece', v2), mondeSansInconnus('espece', v2), HISTORIQUE_T)).toBeNull()
    const sansVersion = { mondes: { espece: { blocs: [stat(E[0])] } } }
    const lu = afficherMonde('espece', sansVersion, mondeStocke('espece', sansVersion), HISTORIQUE_T)
    expect(lu.origine).toBe('illisible')
    expect(lu.inconnus).toEqual(['version'])
    expect(ecritureMonde('espece', sansVersion, undefined, undefined, HISTORIQUE_T)).toBeNull()
  })
})

// ─── Story backlog-bandeau-1, AC9 : l'éditeur vide le pointeur de la section supprimée ───

describe('backlog-bandeau-1, AC9 : `section_initiale` suit les sections de l’éditeur', () => {
  const S1 = 'sec-aaaaaa'
  const S2 = 'sec-bbbbbb'
  const un = { type: 'section' as const, id: S1, titre: 'Un', blocs: [stat(T[0])] }
  const deux = { type: 'section' as const, id: S2, titre: 'Deux', blocs: [stat(T[1])] }
  const avec = (presentation?: object) => ({
    version: 1,
    mondes: { territoire: { blocs: [un, deux, ...T.slice(2).map(stat)], ...(presentation ? { presentation } : {}) } },
  })
  const supprimer = (id: string) => (b: readonly { type: string; id?: string; blocs?: unknown[] }[]) =>
    b.flatMap((x) => (x.type === 'section' && x.id === id ? (x.blocs as never[]) : [x as never]))
  const geste = (stored: unknown, brouillon: unknown, g: ReturnType<typeof supprimer>) =>
    modifierBlocs('territoire', stored, mondeStocke('territoire', stored), brouillon, HISTORIQUE_T, g as never) as Record<string, unknown>

  it('supprimer la section pointée vide le pointeur ; seul réglage : `presentation: {}`, deux feuilles postées', () => {
    const stored = avec({ section_initiale: S2 })
    const reference = mondeStocke('territoire', stored)
    const suivant = geste(stored, reference, supprimer(S2))
    expect(suivant.presentation).toEqual({})
    const e = ecritureMonde('territoire', stored, reference, suivant, HISTORIQUE_T)!
    expect(Object.keys(e.fragment.mondes.territoire!).sort()).toEqual(['blocs', 'presentation'])
    expect(e.fragment.mondes.territoire!.presentation).toEqual({})
    expect(layoutConfigFragmentSchema.safeParse(e.fragment).error?.issues ?? []).toEqual([])
  })

  it('les autres réglages de la présentation restent', () => {
    const stored = avec({ section_initiale: S2, titres: 'page', sections_ouvertes: 'une' })
    const suivant = geste(stored, mondeStocke('territoire', stored), supprimer(S2))
    expect(suivant.presentation).toEqual({ titres: 'page', sections_ouvertes: 'une' })
  })

  it('un pointeur posé au brouillon seulement (référence sans présentation) disparaît avec sa présentation', () => {
    const stored = avec()
    const reference = mondeStocke('territoire', stored)
    const brouillon = { ...(reference as object), presentation: { section_initiale: S2 } }
    const suivant = geste(stored, brouillon, supprimer(S2))
    expect('presentation' in suivant).toBe(false)
  })

  it('supprimer une autre section, ou vider le titre de la section pointée, ne touche pas le pointeur', () => {
    const stored = avec({ section_initiale: S2 })
    const reference = mondeStocke('territoire', stored)
    expect(geste(stored, reference, supprimer(S1)).presentation).toEqual({ section_initiale: S2 })
    const titreVide = geste(stored, reference, ((b: { type: string; id?: string }[]) =>
      b.map((x) => (x.type === 'section' && x.id === S2 ? { ...x, titre: '' } : x))) as never)
    expect(titreVide.presentation).toEqual({ section_initiale: S2 })
  })

  it('un pointeur stocké qui ne désigne rien est déjà absent de la référence : rien ne réapparaît', () => {
    const stored = avec({ section_initiale: 'sec-zzzzzz' })
    const reference = mondeStocke('territoire', stored) as Record<string, unknown>
    expect(reference.presentation).toEqual({})
    expect(geste(stored, reference, supprimer(S1)).presentation).toEqual({})
  })
})
