// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story `backlog-sommaire-14b-editeur-sections-admin` (T1) : le noyau pur de l'éditeur à sections.
 *
 * Deux invariants tiennent sur tous les gestes : l'ensemble des clés de stats ne change jamais, et
 * la suppression d'une section ne change pas l'aplatissement (R14-6 : ses graphiques restent à leur
 * place, hors section).
 */
import { describe, it, expect } from 'vitest'
import { aplatirMonde, genererIdSection, MAX_SECTIONS_PAR_MONDE, type Bloc } from '@/lib/layoutConfig'
import {
  ajouterSection,
  blocsEgaux,
  cibleDeGlisser,
  compterGraphiques,
  conteneurDe,
  deplacerParGlisser,
  deplacerSectionVers,
  deplacerVers,
  descendre,
  modifierSection,
  monter,
  peutAjouterSection,
  peutDescendre,
  peutMonter,
  positionDe,
  supprimerSection,
  titreParDefaut,
  titresEnDouble,
  titresVides,
} from '../layoutEditeur'

const stat = (cle: string) => ({ type: 'stat' as const, cle })
const section = (id: string, titre: string, cles: string[], extra: object = {}) => ({
  type: 'section' as const,
  id,
  titre,
  blocs: cles.map(stat),
  ...extra,
})

/** a, [S1 : b c], d, [S2 : e], [S3 vide], f */
const BLOCS: Bloc[] = [
  stat('a'),
  section('sec-s1aaaa', 'Faune', ['b', 'c']),
  stat('d'),
  section('sec-s2aaaa', 'Flore', ['e']),
  section('sec-s3aaaa', 'Vide', []),
  stat('f'),
]

const cles = (blocs: readonly Bloc[]) => [...aplatirMonde({ blocs })].sort()
const ordre = (blocs: readonly Bloc[]) => aplatirMonde({ blocs })
/** La forme lisible d'un arbre : `a`, `[Faune: b c]`. */
const forme = (blocs: readonly Bloc[]) =>
  blocs.map((b) => (b.type === 'stat' ? b.cle : `[${b.titre}:${b.blocs.map((s) => ` ${s.cle}`).join('')}]`)).join(' ')

describe('titreParDefaut', () => {
  it('« Nouvelle section », puis le premier numéro libre, sans tenir compte de la casse ni des espaces', () => {
    expect(titreParDefaut([])).toBe('Nouvelle section')
    expect(titreParDefaut(['Faune'])).toBe('Nouvelle section')
    expect(titreParDefaut(['Nouvelle section'])).toBe('Nouvelle section 2')
    expect(titreParDefaut([' nouvelle SECTION ', 'Nouvelle section 2'])).toBe('Nouvelle section 3')
    expect(titreParDefaut(['Nouvelle section', 'Nouvelle section 3'])).toBe('Nouvelle section 2')
  })
})

describe('ajouterSection (AC5)', () => {
  const alea = () => {
    let n = 0
    return () => ((n++ * 7) % 36) / 36
  }

  it('en fin de racine, sans graphique, d’id produit par le générateur reçu, titre unique', () => {
    const gen = alea()
    const { blocs, id } = ajouterSection(BLOCS, (existants) => genererIdSection(existants, gen))
    expect(blocs.at(-1)).toEqual({ type: 'section', id, titre: 'Nouvelle section', blocs: [] })
    expect(id).toMatch(/^sec-[a-z0-9]{10}$/)
    expect(blocs.slice(0, -1)).toEqual(BLOCS)
  })

  it('deux sections créées de suite ont des `id` distincts et des titres numérotés', () => {
    const gen = alea()
    const g = (existants: ReadonlySet<string>) => genererIdSection(existants, gen)
    const un = ajouterSection(BLOCS, g)
    const deux = ajouterSection(un.blocs, g)
    expect(deux.id).not.toBe(un.id)
    expect(deux.blocs.at(-1)).toMatchObject({ titre: 'Nouvelle section 2' })
  })

  it('le générateur reçoit les `id` existants', () => {
    let recus: string[] = []
    ajouterSection(BLOCS, (existants) => {
      recus = [...existants]
      return 'sec-nouveau1'
    })
    expect(recus.sort()).toEqual(['sec-s1aaaa', 'sec-s2aaaa', 'sec-s3aaaa'])
  })

  it('peutAjouterSection : faux à 30 sections', () => {
    expect(peutAjouterSection(BLOCS)).toBe(true)
    const trente = Array.from({ length: MAX_SECTIONS_PAR_MONDE }, (_, i) => section(`sec-n${String(i).padStart(5, '0')}`, `S${i}`, []))
    expect(peutAjouterSection(trente)).toBe(false)
    expect(peutAjouterSection(trente.slice(1))).toBe(true)
  })

  it('peutAjouterSection : faux à 200 blocs, tous niveaux confondus', () => {
    const blocs: Bloc[] = [section('sec-gros00', 'Gros', Array.from({ length: 198 }, (_, i) => `k${i}`)), stat('z')]
    expect(peutAjouterSection(blocs)).toBe(false)
    expect(peutAjouterSection(blocs.slice(0, 1))).toBe(true)
  })
})

describe('modifierSection (AC6)', () => {
  it('renommer ne change jamais l’`id`', () => {
    const b = modifierSection(BLOCS, 'sec-s1aaaa', { titre: 'Oiseaux' })
    expect(b[1]).toMatchObject({ id: 'sec-s1aaaa', titre: 'Oiseaux' })
  })

  it('un champ à `undefined` est retiré, jamais écrit à `undefined`', () => {
    const avec = modifierSection(BLOCS, 'sec-s1aaaa', { description: 'Texte', couleur: 'primaire', disponibilite: 'espece', min_rang: 'classe', min_rang_sens: 'bas' })
    expect(avec[1]).toEqual({
      ...section('sec-s1aaaa', 'Faune', ['b', 'c']),
      description: 'Texte',
      style: { couleur: 'primaire' },
      disponibilite: 'espece',
      min_rang: 'classe',
      min_rang_sens: 'bas',
    })
    const sans = modifierSection(avec, 'sec-s1aaaa', { description: undefined, couleur: undefined, disponibilite: undefined, min_rang: undefined, min_rang_sens: undefined })
    expect(sans[1]).toEqual(section('sec-s1aaaa', 'Faune', ['b', 'c']))
    expect(Object.keys(sans[1])).not.toContain('style')
    expect(Object.keys(sans[1])).not.toContain('description')
  })

  it('« Par défaut » n’écrit jamais `accent` : la couleur absente retire `style`', () => {
    const accent = modifierSection(BLOCS, 'sec-s1aaaa', { couleur: 'accent' })
    expect(accent[1]).toMatchObject({ style: { couleur: 'accent' } })
    expect(modifierSection(accent, 'sec-s1aaaa', { couleur: undefined })[1]).not.toHaveProperty('style')
  })

  it('une clé absente du patch ne touche pas le champ', () => {
    const avec = modifierSection(BLOCS, 'sec-s1aaaa', { description: 'Texte' })
    expect(modifierSection(avec, 'sec-s1aaaa', { titre: 'X' })[1]).toMatchObject({ description: 'Texte' })
  })

  it('une section inconnue : les blocs inchangés', () => {
    expect(modifierSection(BLOCS, 'sec-inconnu', { titre: 'X' })).toEqual(BLOCS)
  })
})

describe('supprimerSection (AC8, R14-6)', () => {
  it('les graphiques prennent la place de la section, dans leur ordre, hors section', () => {
    const b = supprimerSection(BLOCS, 'sec-s1aaaa')
    expect(forme(b)).toBe('a b c d [Flore: e] [Vide:] f')
  })

  it('l’aplatissement est identique avant et après, pour chaque section', () => {
    for (const id of ['sec-s1aaaa', 'sec-s2aaaa', 'sec-s3aaaa']) {
      const b = supprimerSection(BLOCS, id)
      expect(ordre(b)).toEqual(ordre(BLOCS))
      expect(cles(b)).toEqual(cles(BLOCS))
      expect(b.some((x) => x.type === 'section' && x.id === id)).toBe(false)
    }
  })

  it('une section vide disparaît sans rien laisser', () => {
    expect(forme(supprimerSection(BLOCS, 'sec-s3aaaa'))).toBe('a [Faune: b c] d [Flore: e] f')
  })
})

describe('conteneurDe et positionDe', () => {
  it('rend la section d’un graphique, la racine (`null`), ou `undefined` si introuvable', () => {
    expect(conteneurDe(BLOCS, 'a')).toBeNull()
    expect(conteneurDe(BLOCS, 'c')).toBe('sec-s1aaaa')
    expect(conteneurDe(BLOCS, 'sec-s2aaaa')).toBeNull()
    expect(conteneurDe(BLOCS, 'zz')).toBeUndefined()
  })

  it('la position est comptée dans le conteneur, à partir de 1', () => {
    expect(positionDe(BLOCS, 'c')).toEqual({ conteneur: 'sec-s1aaaa', position: 2, total: 2 })
    expect(positionDe(BLOCS, 'd')).toEqual({ conteneur: null, position: 3, total: 6 })
    expect(positionDe(BLOCS, 'sec-s2aaaa')).toEqual({ conteneur: null, position: 4, total: 6 })
    expect(positionDe(BLOCS, 'zz')).toBeNull()
  })
})

describe('monter et descendre (AC13)', () => {
  it('un graphique se déplace dans son conteneur ; désactivé en bord', () => {
    expect(forme(monter(BLOCS, 'c'))).toBe('a [Faune: c b] d [Flore: e] [Vide:] f')
    expect(peutMonter(BLOCS, 'b')).toBe(false)
    expect(peutDescendre(BLOCS, 'c')).toBe(false)
    expect(monter(BLOCS, 'b')).toEqual(BLOCS)
    expect(descendre(BLOCS, 'c')).toEqual(BLOCS)
  })

  it('un graphique hors section passe une section entière sans y entrer', () => {
    expect(forme(monter(BLOCS, 'd'))).toBe('a d [Faune: b c] [Flore: e] [Vide:] f')
    expect(forme(descendre(BLOCS, 'd'))).toBe('a [Faune: b c] [Flore: e] d [Vide:] f')
  })

  it('une section se déplace parmi les blocs de la racine avec ses graphiques', () => {
    expect(forme(monter(BLOCS, 'sec-s1aaaa'))).toBe('[Faune: b c] a d [Flore: e] [Vide:] f')
    expect(forme(descendre(BLOCS, 'sec-s2aaaa'))).toBe('a [Faune: b c] d [Vide:] [Flore: e] f')
    expect(peutMonter(BLOCS, 'a')).toBe(false)
    expect(peutDescendre(BLOCS, 'f')).toBe(false)
    expect(peutMonter(BLOCS, 'sec-s1aaaa')).toBe(true)
  })

  it('une ligne introuvable : rien ne bouge', () => {
    expect(monter(BLOCS, 'zz')).toEqual(BLOCS)
    expect(peutMonter(BLOCS, 'zz')).toBe(false)
  })
})

describe('deplacerVers (AC13, « Déplacer vers » d’un graphique)', () => {
  it('en fin du conteneur choisi : une section, la racine, une section vide', () => {
    expect(forme(deplacerVers(BLOCS, 'a', 'sec-s2aaaa'))).toBe('[Faune: b c] d [Flore: e a] [Vide:] f')
    expect(forme(deplacerVers(BLOCS, 'b', null))).toBe('a [Faune: c] d [Flore: e] [Vide:] f b')
    expect(forme(deplacerVers(BLOCS, 'f', 'sec-s3aaaa'))).toBe('a [Faune: b c] d [Flore: e] [Vide: f]')
  })

  it('vers son propre conteneur : en fin de ce conteneur', () => {
    expect(forme(deplacerVers(BLOCS, 'b', 'sec-s1aaaa'))).toBe('a [Faune: c b] d [Flore: e] [Vide:] f')
  })

  it('une section inconnue, ou une ligne qui n’est pas un graphique : rien ne bouge', () => {
    expect(deplacerVers(BLOCS, 'a', 'sec-inconnu')).toEqual(BLOCS)
    expect(deplacerVers(BLOCS, 'sec-s1aaaa', 'sec-s2aaaa')).toEqual(BLOCS)
  })
})

describe('deplacerSectionVers (AC13, « Déplacer vers » d’une section)', () => {
  it('« En premier » (`null`), ou juste après la section choisie', () => {
    expect(forme(deplacerSectionVers(BLOCS, 'sec-s2aaaa', null))).toBe('[Flore: e] a [Faune: b c] d [Vide:] f')
    expect(forme(deplacerSectionVers(BLOCS, 'sec-s1aaaa', 'sec-s3aaaa'))).toBe('a d [Flore: e] [Vide:] [Faune: b c] f')
    expect(forme(deplacerSectionVers(BLOCS, 'sec-s3aaaa', 'sec-s1aaaa'))).toBe('a [Faune: b c] [Vide:] d [Flore: e] f')
  })

  it('après elle-même ou une section inconnue : rien ne bouge', () => {
    expect(deplacerSectionVers(BLOCS, 'sec-s1aaaa', 'sec-s1aaaa')).toEqual(BLOCS)
    expect(deplacerSectionVers(BLOCS, 'sec-s1aaaa', 'sec-inconnu')).toEqual(BLOCS)
  })
})

describe('deplacerParGlisser (AC11, AC12)', () => {
  it('un dépôt hors de toute cible ne change rien', () => {
    expect(deplacerParGlisser(BLOCS, 'a', null)).toEqual(BLOCS)
    expect(cibleDeGlisser(BLOCS, 'a', null)).toBeNull()
  })

  it('un graphique dans son conteneur : la sémantique de `arrayMove`', () => {
    expect(forme(deplacerParGlisser(BLOCS, 'b', { id: 'c', conteneur: 'sec-s1aaaa' }))).toBe('a [Faune: c b] d [Flore: e] [Vide:] f')
    expect(forme(deplacerParGlisser(BLOCS, 'f', { id: 'a', conteneur: null }))).toBe('f a [Faune: b c] d [Flore: e] [Vide:]')
    expect(forme(deplacerParGlisser(BLOCS, 'a', { id: 'd', conteneur: null }))).toBe('[Faune: b c] d a [Flore: e] [Vide:] f')
  })

  it('d’une section à une autre, de la racine dans une section, d’une section vers la racine : avant la ligne survolée', () => {
    expect(forme(deplacerParGlisser(BLOCS, 'b', { id: 'e', conteneur: 'sec-s2aaaa' }))).toBe('a [Faune: c] d [Flore: b e] [Vide:] f')
    expect(forme(deplacerParGlisser(BLOCS, 'a', { id: 'c', conteneur: 'sec-s1aaaa' }))).toBe('[Faune: b a c] d [Flore: e] [Vide:] f')
    expect(forme(deplacerParGlisser(BLOCS, 'e', { id: 'd', conteneur: null }))).toBe('a [Faune: b c] e d [Flore:] [Vide:] f')
  })

  it('dans une section vide, par sa zone de dépôt ; sur la zone d’une section pleine : en fin', () => {
    expect(forme(deplacerParGlisser(BLOCS, 'a', { zone: 'sec-s3aaaa' }))).toBe('[Faune: b c] d [Flore: e] [Vide: a] f')
    expect(forme(deplacerParGlisser(BLOCS, 'a', { zone: 'sec-s1aaaa' }))).toBe('[Faune: b c a] d [Flore: e] [Vide:] f')
  })

  it('sur le titre d’une section, moitié haute : hors section, juste avant elle', () => {
    expect(forme(deplacerParGlisser(BLOCS, 'e', { id: 'sec-s1aaaa', conteneur: null, moitie: 'haute' }))).toBe('a e [Faune: b c] d [Flore:] [Vide:] f')
    expect(cibleDeGlisser(BLOCS, 'e', { id: 'sec-s1aaaa', conteneur: null, moitie: 'haute' })).toEqual({ conteneur: null, index: 1 })
  })

  it('sur le titre d’une section, moitié basse : première place dans la section', () => {
    expect(forme(deplacerParGlisser(BLOCS, 'f', { id: 'sec-s1aaaa', conteneur: null, moitie: 'basse' }))).toBe('a [Faune: f b c] d [Flore: e] [Vide:]')
    expect(cibleDeGlisser(BLOCS, 'f', { id: 'sec-s1aaaa', conteneur: null, moitie: 'basse' })).toEqual({ conteneur: 'sec-s1aaaa', index: 0 })
    // Sans moitié connue, le titre se lit comme la moitié basse : jamais un saut hors de la liste.
    expect(cibleDeGlisser(BLOCS, 'f', { id: 'sec-s3aaaa', conteneur: null })).toEqual({ conteneur: 'sec-s3aaaa', index: 0 })
  })

  it('un dépôt « introuvable » va en FIN du conteneur visé, jamais en tête', () => {
    expect(forme(deplacerParGlisser(BLOCS, 'a', { id: 'fantome', conteneur: 'sec-s1aaaa' }))).toBe('[Faune: b c a] d [Flore: e] [Vide:] f')
    expect(forme(deplacerParGlisser(BLOCS, 'b', { id: 'fantome', conteneur: null }))).toBe('a [Faune: c] d [Flore: e] [Vide:] f b')
    // Ni ligne ni conteneur connus : rien ne bouge.
    expect(deplacerParGlisser(BLOCS, 'b', { id: 'fantome' })).toEqual(BLOCS)
    expect(deplacerParGlisser(BLOCS, 'b', { id: 'fantome', conteneur: 'sec-inconnu' })).toEqual(BLOCS)
  })

  it('une section glissée reste à la racine : sur une autre section, un graphique d’une autre section ou de la racine', () => {
    expect(forme(deplacerParGlisser(BLOCS, 'sec-s1aaaa', { id: 'sec-s2aaaa', conteneur: null }))).toBe('a d [Flore: e] [Faune: b c] [Vide:] f')
    expect(forme(deplacerParGlisser(BLOCS, 'sec-s3aaaa', { id: 'b', conteneur: 'sec-s1aaaa' }))).toBe('a [Vide:] [Faune: b c] d [Flore: e] f')
    expect(forme(deplacerParGlisser(BLOCS, 'sec-s1aaaa', { id: 'e', conteneur: 'sec-s2aaaa' }))).toBe('a d [Flore: e] [Faune: b c] [Vide:] f')
    expect(forme(deplacerParGlisser(BLOCS, 'sec-s1aaaa', { zone: 'sec-s3aaaa' }))).toBe('a d [Flore: e] [Vide:] [Faune: b c] f')
    expect(forme(deplacerParGlisser(BLOCS, 'sec-s2aaaa', { id: 'a', conteneur: null }))).toBe('[Flore: e] a [Faune: b c] d [Vide:] f')
  })

  it('une section ne se dépose jamais dans une section (profondeur 1), même sur la moitié basse d’un titre', () => {
    const b = deplacerParGlisser(BLOCS, 'sec-s3aaaa', { id: 'sec-s1aaaa', conteneur: null, moitie: 'basse' })
    expect(b.every((x) => x.type === 'stat' || x.blocs.every((s) => s.type === 'stat'))).toBe(true)
    expect(forme(b)).toBe('a [Vide:] [Faune: b c] d [Flore: e] f')
  })

  it('une section glissée sur ses propres graphiques ne bouge pas', () => {
    expect(deplacerParGlisser(BLOCS, 'sec-s1aaaa', { id: 'c', conteneur: 'sec-s1aaaa' })).toEqual(BLOCS)
  })
})

describe('invariant : l’ensemble des clés de stats ne change jamais', () => {
  const ids = ['a', 'b', 'c', 'd', 'e', 'f', 'sec-s1aaaa', 'sec-s2aaaa', 'sec-s3aaaa']
  const survols = [
    null,
    ...ids.map((id) => ({ id })),
    ...ids.flatMap((id) => [null, 'sec-s1aaaa', 'sec-s3aaaa'].map((conteneur) => ({ id, conteneur }))),
    ...['sec-s1aaaa', 'sec-s2aaaa', 'sec-s3aaaa'].flatMap((id) => [{ zone: id }, { id, conteneur: null, moitie: 'haute' as const }, { id, conteneur: null, moitie: 'basse' as const }]),
    { id: 'fantome', conteneur: 'sec-s2aaaa' },
  ]

  it('sur chaque geste, sur chaque ligne', () => {
    const attendu = cles(BLOCS)
    for (const ligne of ids) {
      expect(cles(monter(BLOCS, ligne))).toEqual(attendu)
      expect(cles(descendre(BLOCS, ligne))).toEqual(attendu)
      expect(cles(deplacerVers(BLOCS, ligne, 'sec-s2aaaa'))).toEqual(attendu)
      expect(cles(deplacerVers(BLOCS, ligne, null))).toEqual(attendu)
      expect(cles(deplacerSectionVers(BLOCS, ligne, null))).toEqual(attendu)
      expect(cles(deplacerSectionVers(BLOCS, ligne, 'sec-s2aaaa'))).toEqual(attendu)
      for (const survol of survols) expect(cles(deplacerParGlisser(BLOCS, ligne, survol))).toEqual(attendu)
    }
  })

  it('aucun geste ne laisse une section dans une section, ni un `id` en double', () => {
    for (const ligne of ids) {
      for (const survol of survols) {
        const b = deplacerParGlisser(BLOCS, ligne, survol)
        const sections = b.filter((x) => x.type === 'section')
        expect(new Set(sections.map((s) => s.id)).size).toBe(3)
        for (const s of sections) expect(s.blocs.every((x) => x.type === 'stat')).toBe(true)
      }
    }
  })

  it('les gestes ne mutent jamais leur entrée', () => {
    const copie = structuredClone(BLOCS)
    supprimerSection(BLOCS, 'sec-s1aaaa')
    modifierSection(BLOCS, 'sec-s1aaaa', { titre: 'X', couleur: 'primaire' })
    monter(BLOCS, 'c')
    deplacerVers(BLOCS, 'a', 'sec-s2aaaa')
    deplacerParGlisser(BLOCS, 'a', { zone: 'sec-s3aaaa' })
    ajouterSection(BLOCS, () => 'sec-nouveau1')
    expect(BLOCS).toEqual(copie)
  })
})

describe('titres (AC7)', () => {
  it('titresVides : vide après `trim`', () => {
    const b = modifierSection(modifierSection(BLOCS, 'sec-s1aaaa', { titre: '   ' }), 'sec-s3aaaa', { titre: '' })
    expect([...titresVides(b)].sort()).toEqual(['sec-s1aaaa', 'sec-s3aaaa'])
    expect(titresVides(BLOCS).size).toBe(0)
  })

  it('titresEnDouble : après `trim`, sans casse, les deux sections signalées ; un titre vide n’est pas un double', () => {
    const b = modifierSection(BLOCS, 'sec-s2aaaa', { titre: ' fAUNE ' })
    expect([...titresEnDouble(b)].sort()).toEqual(['sec-s1aaaa', 'sec-s2aaaa'])
    const vides = modifierSection(modifierSection(BLOCS, 'sec-s1aaaa', { titre: '' }), 'sec-s2aaaa', { titre: ' ' })
    expect(titresEnDouble(vides).size).toBe(0)
  })
})

describe('compterGraphiques', () => {
  const actives = new Map([
    ['b', true],
    ['c', false],
    ['e', false],
  ])
  const actif = (cle: string) => actives.get(cle) ?? true

  it('total et désactivés, lus sur les attributs', () => {
    expect(compterGraphiques(BLOCS[1] as never, actif)).toEqual({ total: 2, desactives: 1 })
    expect(compterGraphiques(BLOCS[3] as never, actif)).toEqual({ total: 1, desactives: 1 })
    expect(compterGraphiques(BLOCS[4] as never, actif)).toEqual({ total: 0, desactives: 0 })
  })
})

describe('blocsEgaux', () => {
  it('par valeur, champs absents et `undefined` confondus, ordre compris', () => {
    expect(blocsEgaux(BLOCS, structuredClone(BLOCS))).toBe(true)
    expect(blocsEgaux(BLOCS, monter(BLOCS, 'c'))).toBe(false)
    expect(blocsEgaux([section('sec-s1aaaa', 'Faune', [], { description: undefined })], [section('sec-s1aaaa', 'Faune', [])])).toBe(true)
  })
})
