// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story backlog-smartphone-1 (AC8) : le repli de l'attribution MapLibre dès l'ouverture, et son
 * reflet sur le cadre de la carte.
 *
 * Carte factice : un émetteur d'événements minimal et un conteneur jsdom qui porte le
 * contrôle tel que MapLibre (5 comme 6.20) le pose en mode compact (`attribution_control.ts`,
 * `_updateCompact`). Aucune dépendance à `maplibre-gl` : l'utilitaire ne touche que
 * `on`/`off`/`getContainer()`.
 */
import { afterEach, describe, expect, it, vi } from 'vitest'
import { ECART_ATTRIBUTION_PX, replierAttribution, type CarteAttribuee } from '../replierAttribution'

type Ecouteur = (e: unknown) => void

const CLASSES_DEPLIEE = 'maplibregl-ctrl maplibregl-ctrl-attrib maplibregl-compact maplibregl-compact-show'
const CLASSES_VIDE = 'maplibregl-ctrl maplibregl-ctrl-attrib maplibregl-attrib-empty'

function carteFactice(etatInitial: 'depliee' | 'vide' = 'depliee') {
  const cadre = document.createElement('div')
  const conteneur = document.createElement('div')
  const attrib = document.createElement('details')
  attrib.className = etatInitial === 'depliee' ? CLASSES_DEPLIEE : CLASSES_VIDE
  conteneur.appendChild(attrib)
  cadre.appendChild(conteneur)
  document.body.appendChild(cadre)
  const ecouteurs = new Map<string, Set<Ecouteur>>()
  const carte: CarteAttribuee = {
    on: (type: string, fn: Ecouteur) => {
      if (!ecouteurs.has(type)) ecouteurs.set(type, new Set())
      ecouteurs.get(type)!.add(fn)
    },
    off: (type: string, fn: Ecouteur) => {
      ecouteurs.get(type)?.delete(fn)
    },
    getContainer: () => conteneur,
  }
  const emettre = (type: string) => {
    for (const fn of [...(ecouteurs.get(type) ?? [])]) fn({ type })
  }
  const nbEcouteurs = () => [...ecouteurs.values()].reduce((n, s) => n + s.size, 0)
  const depliee = () => attrib.classList.contains('maplibregl-compact-show')
  /** Le tap sur (i) : `_toggleAttribution` de MapLibre. */
  const taper = () => attrib.classList.toggle('maplibregl-compact-show')
  /** Géométrie : le cadre va de 0 à `bas`, le contrôle d'attribution commence à `hautAttrib`. */
  const poserGeometrie = (bas: number, hautAttrib: number) => {
    cadre.getBoundingClientRect = () => ({ bottom: bas, top: 0, height: bas } as DOMRect)
    attrib.getBoundingClientRect = () => ({ top: hautAttrib, bottom: bas - 10, height: bas - 10 - hautAttrib } as DOMRect)
  }
  return { carte, cadre, attrib, emettre, nbEcouteurs, depliee, taper, poserGeometrie }
}

/** Laisse passer les rappels du `MutationObserver` (microtâches). */
const microtaches = () => new Promise<void>((r) => setTimeout(r, 0))

afterEach(() => {
  document.body.innerHTML = ''
  vi.useRealTimers()
})

describe('replierAttribution : repli dès l’ouverture (D1, D6)', () => {
  it('replie immédiatement une mention déjà montrée à l’appel, mode compact gardé', () => {
    const f = carteFactice()
    replierAttribution(f.carte, { cadre: f.cadre })
    expect(f.depliee()).toBe(false)
    expect(f.attrib.classList.contains('maplibregl-compact')).toBe(true)
  })

  it.each(['sourcedata', 'styledata'])('replie à l’arrivée (%s) d’une mention montée vide', (type) => {
    const f = carteFactice('vide')
    replierAttribution(f.carte, { cadre: f.cadre })
    // MapLibre déplie à l'arrivée des sources ; son écouteur passe avant le nôtre.
    f.attrib.className = CLASSES_DEPLIEE
    f.emettre(type)
    expect(f.depliee()).toBe(false)
  })

  it('une arrivée qui laisse la mention vide ne consomme pas le repli', () => {
    const f = carteFactice('vide')
    replierAttribution(f.carte, { cadre: f.cadre })
    f.emettre('styledata')
    f.attrib.className = CLASSES_DEPLIEE
    f.emettre('sourcedata')
    expect(f.depliee()).toBe(false)
  })

  it('aucune minuterie : zéro tâche en attente après l’appel', () => {
    vi.useFakeTimers()
    const f = carteFactice('vide')
    replierAttribution(f.carte, { cadre: f.cadre })
    f.attrib.className = CLASSES_DEPLIEE
    f.emettre('sourcedata')
    expect(vi.getTimerCount()).toBe(0)
  })

  it('après ouverture par le visiteur, une arrivée ultérieure ne replie pas', () => {
    const f = carteFactice()
    replierAttribution(f.carte, { cadre: f.cadre })
    f.taper()
    expect(f.depliee()).toBe(true)
    f.emettre('sourcedata')
    f.emettre('styledata')
    expect(f.depliee()).toBe(true)
  })

  it('le repli fait, plus aucun écouteur d’arrivée', () => {
    const f = carteFactice()
    replierAttribution(f.carte, { cadre: f.cadre })
    // Reste le seul `resize` de la mesure.
    expect(f.nbEcouteurs()).toBe(1)
  })

  it('sans contrôle d’attribution dans le conteneur, ne lève rien', () => {
    const f = carteFactice()
    f.attrib.remove()
    expect(() => {
      const nettoyer = replierAttribution(f.carte, { cadre: f.cadre })
      f.emettre('sourcedata')
      f.emettre('resize')
      nettoyer()
    }).not.toThrow()
  })
})

describe('replierAttribution : reflet sur le cadre (D4, D5)', () => {
  it('`data-attribution` vaut « repliee » dès l’appel', () => {
    const f = carteFactice()
    replierAttribution(f.carte, { cadre: f.cadre })
    expect(f.cadre.dataset.attribution).toBe('repliee')
  })

  it('`data-attribution` suit les changements de classe faits par MapLibre au tap', async () => {
    const f = carteFactice()
    replierAttribution(f.carte, { cadre: f.cadre })
    f.taper()
    await microtaches()
    expect(f.cadre.dataset.attribution).toBe('depliee')
    f.taper()
    await microtaches()
    expect(f.cadre.dataset.attribution).toBe('repliee')
  })

  it('`--hauteur-attribution` mesure du bas du cadre au haut du contrôle, marge comprise', async () => {
    const f = carteFactice()
    f.poserGeometrie(400, 366) // replié : le (i) commence à 34 px du bas
    replierAttribution(f.carte, { cadre: f.cadre })
    expect(f.cadre.style.getPropertyValue('--hauteur-attribution')).toBe(`${34 + ECART_ATTRIBUTION_PX}px`)
    f.poserGeometrie(400, 306) // déplié sur trois lignes
    f.taper()
    await microtaches()
    expect(f.cadre.style.getPropertyValue('--hauteur-attribution')).toBe(`${94 + ECART_ATTRIBUTION_PX}px`)
  })

  /**
   * Ordre réel au tap : `_toggleAttribution` change la classe pendant le clic, puis le navigateur
   * bascule `open` sur le `<details>` (action par défaut du `<summary>`), et c'est alors seulement
   * que la mention prend sa hauteur. Mesurée à la seule classe, elle valait le (i) seul.
   */
  it('`--hauteur-attribution` est remesurée quand le `<details>` s’ouvre après la classe', async () => {
    const f = carteFactice()
    f.poserGeometrie(400, 366)
    replierAttribution(f.carte, { cadre: f.cadre })
    f.taper() // classe d'abord, géométrie encore repliée
    await microtaches()
    f.poserGeometrie(400, 306)
    f.attrib.toggleAttribute('open') // puis l'action par défaut du `<summary>`
    await microtaches()
    expect(f.cadre.style.getPropertyValue('--hauteur-attribution')).toBe(`${94 + ECART_ATTRIBUTION_PX}px`)
  })

  it('`--hauteur-attribution` est remise à jour au `resize` de la carte', () => {
    const f = carteFactice()
    f.poserGeometrie(400, 366)
    replierAttribution(f.carte, { cadre: f.cadre })
    f.poserGeometrie(600, 566 - 40) // rotation : la mention passe sur deux lignes
    f.emettre('resize')
    expect(f.cadre.style.getPropertyValue('--hauteur-attribution')).toBe(`${74 + ECART_ATTRIBUTION_PX}px`)
  })

  it('un contrôle sans hauteur (mention vide) ne publie pas de hauteur : le repli CSS s’applique', () => {
    const f = carteFactice('vide')
    replierAttribution(f.carte, { cadre: f.cadre })
    expect(f.cadre.style.getPropertyValue('--hauteur-attribution')).toBe('')
  })

  it('sans cadre, l’utilitaire replie quand même', () => {
    const f = carteFactice()
    replierAttribution(f.carte)
    expect(f.depliee()).toBe(false)
  })
})

describe('replierAttribution : nettoyage', () => {
  it('déconnecte l’observateur, retire les écouteurs et le reflet', async () => {
    const f = carteFactice('vide')
    const nettoyer = replierAttribution(f.carte, { cadre: f.cadre })
    expect(f.nbEcouteurs()).toBeGreaterThan(0)
    nettoyer()
    expect(f.nbEcouteurs()).toBe(0)
    expect(f.cadre.dataset.attribution).toBeUndefined()
    expect(f.cadre.style.getPropertyValue('--hauteur-attribution')).toBe('')
    // Plus rien ne réagit : ni le repli, ni le reflet.
    f.attrib.className = CLASSES_DEPLIEE
    f.emettre('sourcedata')
    await microtaches()
    expect(f.depliee()).toBe(true)
    expect(f.cadre.dataset.attribution).toBeUndefined()
  })
})

/**
 * D8 : l'aperçu de fond de l'écran admin Cartes garde sa mention ouverte, y compris contre le
 * repli que MapLibre fait lui-même au premier `drag`.
 */
describe('replierAttribution({ tenirOuverte: true }) : l’aperçu admin', () => {
  /** Ce que fait `_updateCompactMinimize` de MapLibre sur `drag` : son écouteur passe avant le nôtre. */
  const glisser = (f: ReturnType<typeof carteFactice>) => {
    f.emettre('dragstart')
    f.attrib.classList.remove('maplibregl-compact-show')
    f.emettre('drag')
    f.emettre('dragend')
  }

  it('ne replie pas à l’appel ni à l’arrivée des données', () => {
    const f = carteFactice()
    replierAttribution(f.carte, { tenirOuverte: true })
    f.emettre('sourcedata')
    expect(f.depliee()).toBe(true)
  })

  it('après un glisser, la mention est toujours ouverte', () => {
    const f = carteFactice()
    replierAttribution(f.carte, { tenirOuverte: true })
    glisser(f)
    expect(f.depliee()).toBe(true)
    glisser(f)
    expect(f.depliee()).toBe(true)
  })

  it('l’admin qui ferme lui-même le (i) n’est pas contredit au glisser suivant', () => {
    const f = carteFactice()
    replierAttribution(f.carte, { tenirOuverte: true })
    f.taper()
    glisser(f)
    expect(f.depliee()).toBe(false)
  })

  it('après nettoyage, plus aucun écouteur', () => {
    const f = carteFactice()
    const nettoyer = replierAttribution(f.carte, { tenirOuverte: true })
    expect(f.nbEcouteurs()).toBeGreaterThan(0)
    nettoyer()
    expect(f.nbEcouteurs()).toBe(0)
  })
})
