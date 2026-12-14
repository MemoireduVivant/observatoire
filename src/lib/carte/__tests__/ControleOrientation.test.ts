// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story backlog-carte-orientation-nord-inclinaison : le contrôle « flèche du nord » et
 * « Remettre à plat » (AC4 à AC16). Carte factice pilotable : on règle bearing et pitch, on émet
 * les événements, on lit le DOM du contrôle. Aucune dépendance à React.
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import type { Map as CarteMapLibre } from 'maplibre-gl'
import { ControleOrientation, type OptionsControleOrientation } from '../ControleOrientation'

type Ecouteur = () => void

function carteFactice(initial: { bearing?: number; pitch?: number } = {}) {
  let bearing = initial.bearing ?? 0
  let pitch = initial.pitch ?? 0
  const ecouteurs: Record<string, Set<Ecouteur>> = {}
  const canvas = document.createElement('canvas')
  canvas.tabIndex = 0
  document.body.appendChild(canvas)

  const appliquer = (c: { bearing?: number; pitch?: number }) => {
    if (c.bearing !== undefined) bearing = c.bearing
    if (c.pitch !== undefined) pitch = c.pitch
  }
  const map = {
    on: vi.fn((evt: string, fn: Ecouteur) => { (ecouteurs[evt] ??= new Set()).add(fn); return map }),
    off: vi.fn((evt: string, fn: Ecouteur) => { ecouteurs[evt]?.delete(fn); return map }),
    getBearing: () => bearing,
    getPitch: () => pitch,
    getCanvas: () => canvas,
    easeTo: vi.fn((c: { bearing?: number; pitch?: number }) => { appliquer(c); return map }),
    jumpTo: vi.fn((c: { bearing?: number; pitch?: number }) => { appliquer(c); return map }),
  }
  const emettre = (evt: string) => ecouteurs[evt]?.forEach((fn) => fn())
  return {
    map,
    carte: map as unknown as CarteMapLibre,
    canvas,
    nbEcouteurs: () => Object.values(ecouteurs).reduce((n, s) => n + s.size, 0),
    /** Un geste en cours : la caméra bouge, l'événement part, pas de `moveend`. */
    tourner: (b: number) => { bearing = b; emettre('rotate') },
    incliner: (p: number) => { pitch = p; emettre('pitch') },
    relacher: () => emettre('moveend'),
  }
}

function monter(
  carte: CarteMapLibre,
  options: Partial<OptionsControleOrientation> = {},
) {
  const opts: OptionsControleOrientation = {
    onRemiseAPlat: vi.fn(),
    mouvementReduit: () => false,
    pitchCible: () => null,
    ...options,
  }
  const controle = new ControleOrientation(opts)
  const conteneur = controle.onAdd(carte)
  document.body.appendChild(conteneur)
  const nord = conteneur.querySelector<HTMLButtonElement>('button[data-controle="nord"]')!
  const plat = conteneur.querySelector<HTMLButtonElement>('button[data-controle="plat"]')!
  return { controle, conteneur, nord, plat, opts }
}

const visible = (b: HTMLButtonElement) => !b.hidden && !b.closest('[hidden]')

beforeEach(() => {
  document.body.innerHTML = ''
})

afterEach(() => {
  vi.clearAllMocks()
})

describe('semis : l’état est juste avant tout événement (AC4)', () => {
  it('carte ouverte tournée et inclinée ⇒ les deux boutons sont là', () => {
    const { carte, map } = carteFactice({ bearing: 45, pitch: 30 })
    const { nord, plat } = monter(carte)
    expect(visible(nord)).toBe(true)
    expect(visible(plat)).toBe(true)
    expect(map.easeTo).not.toHaveBeenCalled()
  })

  it('carte standard ⇒ aucun bouton, et ils portent `hidden`', () => {
    const { carte } = carteFactice()
    const { nord, plat } = monter(carte)
    expect(nord.hidden).toBe(true)
    expect(plat.hidden).toBe(true)
  })
})

describe('rythme : apparaître pendant le geste, disparaître au relâchement (AC5, AC6)', () => {
  it('la flèche apparaît pendant la rotation, avant tout moveend', () => {
    const f = carteFactice()
    const { nord } = monter(f.carte)
    f.tourner(12)
    expect(visible(nord)).toBe(true)
  })

  it('« Remettre à plat » apparaît pendant l’inclinaison', () => {
    const f = carteFactice()
    const { plat } = monter(f.carte)
    f.incliner(20)
    expect(visible(plat)).toBe(true)
  })

  it('revenir sous le seuil pendant le geste ne masque rien ; le relâchement masque', () => {
    const f = carteFactice()
    const { nord, plat } = monter(f.carte)
    f.tourner(12)
    f.incliner(20)
    f.tourner(0.4)
    f.incliner(0.5)
    expect(visible(nord)).toBe(true)
    expect(visible(plat)).toBe(true)
    f.relacher()
    expect(visible(nord)).toBe(false)
    expect(visible(plat)).toBe(false)
  })
})

describe('aiguille (AC7)', () => {
  it('pointe le nord : rotate(-bearing)', () => {
    const f = carteFactice({ bearing: 90 })
    const { conteneur } = monter(f.carte)
    const aiguille = conteneur.querySelector<SVGElement>('[data-aiguille]')!
    expect(aiguille.style.transform).toBe('rotate(-90deg)')
    f.tourner(200)
    expect(aiguille.style.transform).toBe('rotate(-200deg)')
  })

  it('suit chaque rotation, mais l’attribut hidden ne bouge qu’aux franchissements', () => {
    const f = carteFactice()
    const { conteneur, nord } = monter(f.carte)
    const aiguille = conteneur.querySelector<SVGElement>('[data-aiguille]')!
    const mutations: MutationRecord[] = []
    const obs = new MutationObserver((m) => mutations.push(...m))
    obs.observe(conteneur, { attributes: true, attributeFilter: ['hidden'], subtree: true })
    for (let i = 1; i <= 100; i++) f.tourner(10 + i * 0.5)
    expect(aiguille.style.transform).toBe('rotate(-60deg)')
    // Un seul franchissement (invisible → visible) : le groupe et le bouton, une fois chacun.
    return new Promise<void>((resolve) => setTimeout(() => {
      obs.disconnect()
      expect(visible(nord)).toBe(true)
      expect(mutations.length).toBe(2)
      resolve()
    }, 0))
  })
})

describe('clics : chaque bouton ne remet que son axe (AC8, AC9, AC10, AC11)', () => {
  it('la flèche remet le bearing, sans toucher au pitch', () => {
    const f = carteFactice({ bearing: 45, pitch: 30 })
    const { nord, opts } = monter(f.carte)
    nord.click()
    expect(f.map.easeTo).toHaveBeenCalledTimes(1)
    const arg = f.map.easeTo.mock.calls[0][0]
    expect(arg.bearing).toBe(0)
    expect(arg).not.toHaveProperty('pitch')
    expect(opts.onRemiseAPlat).not.toHaveBeenCalled()
  })

  it('« Remettre à plat » remet le pitch, sans toucher au bearing, et appelle le rappel une fois', () => {
    const f = carteFactice({ bearing: 45, pitch: 30 })
    const { plat, opts } = monter(f.carte)
    plat.click()
    const arg = f.map.easeTo.mock.calls[0][0]
    expect(arg.pitch).toBe(0)
    expect(arg).not.toHaveProperty('bearing')
    expect(opts.onRemiseAPlat).toHaveBeenCalledTimes(1)
  })

  it('mouvement réduit ⇒ jumpTo, jamais easeTo', () => {
    const f = carteFactice({ bearing: 45, pitch: 30 })
    const { nord, plat } = monter(f.carte, { mouvementReduit: () => true })
    nord.click()
    plat.click()
    expect(f.map.jumpTo).toHaveBeenCalledTimes(2)
    expect(f.map.easeTo).not.toHaveBeenCalled()
  })

  it('mouvement normal ⇒ easeTo, jamais jumpTo', () => {
    const f = carteFactice({ bearing: 45, pitch: 30 })
    const { nord, plat } = monter(f.carte)
    nord.click()
    plat.click()
    expect(f.map.easeTo).toHaveBeenCalledTimes(2)
    expect(f.map.jumpTo).not.toHaveBeenCalled()
  })

  it('animation du relief en vol : la flèche reprend la cible de pitch, sinon l’animation serait figée à mi-course', () => {
    const f = carteFactice({ bearing: 45, pitch: 30 })
    const { nord } = monter(f.carte, { pitchCible: () => 55 })
    nord.click()
    expect(f.map.easeTo.mock.calls[0][0]).toMatchObject({ bearing: 0, pitch: 55 })
  })

  it('double clic rapide : deux appels vers la même cible, sans erreur', () => {
    const f = carteFactice({ bearing: 45 })
    const { nord } = monter(f.carte)
    nord.click()
    nord.click()
    expect(f.map.easeTo).toHaveBeenCalledTimes(2)
    expect(f.map.easeTo.mock.calls[1][0].bearing).toBe(0)
  })
})

describe('libellés (AC12)', () => {
  it('nomment l’action en français ; le relief actif est annoncé, puis retiré', () => {
    const f = carteFactice({ bearing: 45, pitch: 30 })
    const { controle, conteneur, nord, plat } = monter(f.carte)
    expect(nord.getAttribute('aria-label')).toBe('Orienter la carte vers le nord')
    expect(plat.getAttribute('aria-label')).toBe('Remettre la carte à plat')
    controle.setReliefActif(true)
    expect(plat.getAttribute('aria-label')).toBe('Remettre la carte à plat (désactive le relief 3D)')
    const infobulle = plat.parentElement!.querySelector('[data-infobulle]')!
    expect(infobulle.textContent).toBe('Remettre la carte à plat (désactive le relief 3D)')
    controle.setReliefActif(false)
    expect(plat.getAttribute('aria-label')).toBe('Remettre la carte à plat')
    expect(conteneur.querySelector('[title]')).toBeNull()
  })
})

describe('focus : jamais perdu sur body (AC13)', () => {
  it('la flèche masquée rend le focus au bouton restant', () => {
    const f = carteFactice({ bearing: 45, pitch: 30 })
    const { nord, plat } = monter(f.carte, { mouvementReduit: () => true })
    nord.focus()
    nord.click()
    f.relacher()
    expect(visible(nord)).toBe(false)
    expect(document.activeElement).toBe(plat)
  })

  it('sans bouton restant, le focus va au canvas de la carte', () => {
    const f = carteFactice({ bearing: 45 })
    const { nord } = monter(f.carte, { mouvementReduit: () => true })
    nord.focus()
    nord.click()
    f.relacher()
    expect(document.activeElement).toBe(f.canvas)
  })
})

describe('annonce (AC14)', () => {
  it('dit ce qui vient d’arriver', () => {
    const f = carteFactice({ bearing: 45, pitch: 30 })
    const { controle, conteneur, nord, plat } = monter(f.carte)
    const annonce = conteneur.querySelector('[aria-live="polite"]')!
    nord.click()
    expect(annonce.textContent).toBe('Carte orientée au nord')
    plat.click()
    expect(annonce.textContent).toBe('Carte remise à plat')
    controle.setReliefActif(true)
    plat.click()
    expect(annonce.textContent).toBe('Carte remise à plat, relief 3D désactivé')
  })
})

describe('cycle de vie (AC15)', () => {
  it('onRemove retire chaque écouteur et le conteneur ; un événement tardif ne jette pas', () => {
    const f = carteFactice()
    const { controle, conteneur } = monter(f.carte)
    expect(f.nbEcouteurs()).toBeGreaterThan(0)
    controle.onRemove(f.carte)
    expect(f.nbEcouteurs()).toBe(0)
    expect(conteneur.isConnected).toBe(false)
    expect(f.map.off).toHaveBeenCalledTimes(f.map.on.mock.calls.length)
    expect(() => f.tourner(30)).not.toThrow()
  })
})

describe('charte (AC16)', () => {
  it('aucune couleur en dur ; l’infobulle prend l’accent du tenant', () => {
    const source = readFileSync(join(__dirname, '..', 'ControleOrientation.ts'), 'utf8')
    expect(source).not.toMatch(/#[0-9a-fA-F]{3,8}\b/)
    expect(source).not.toMatch(/rgba?\(/)
    expect(source).not.toMatch(/\b(gray|slate|zinc|neutral|stone)-\d/)
    expect(source).toContain('bg-(--color-accent)')
  })
})
