// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story `backlog-visites-9-trajet` (D9-1, D9-3, D9-4, D9-5, D9-7, AC1 à AC4) : l'animateur du trajet.
 * Horloge et images simulées : le temps n'avance que quand le test le décide.
 */
import { describe, it, expect, beforeEach, vi } from 'vitest'
import { animerDefilement, defilerVers, dureeTrajet, sansTrajet, type Horloge } from '../defilementDoux'
import {
  DUREE_TRAJET_ETROIT_MS, DUREE_TRAJET_LARGE_MS, MARGE_TRAJET_PX, PART_HAUTE_ETROIT, SEUIL_TRAJET_PX,
} from '../constantes'

/** Une horloge à la main : `avancer(ms)` fait passer le temps et rend les images en attente. */
function horlogeSimulee() {
  let t = 0
  let suivant = 1
  const images = new Map<number, () => void>()
  const horloge: Horloge = {
    maintenant: () => t,
    image: (rappel) => {
      const id = suivant++
      images.set(id, rappel)
      return id
    },
    annulerImage: (id) => {
      images.delete(id)
    },
  }
  /** Une image toutes les 16 ms, jusqu'à `ms` écoulées. */
  const avancer = (ms: number) => {
    const fin = t + ms
    while (t < fin) {
      t = Math.min(fin, t + 16)
      const enAttente = [...images.values()]
      images.clear()
      enAttente.forEach((r) => r())
    }
  }
  return { horloge, avancer, enAttente: () => images.size }
}

/** Un conteneur dont on lit chaque écriture de position. */
function conteneur(scrollHeight = 5000, clientHeight = 500) {
  const el = document.createElement('div')
  let haut = 0
  const ecritures: number[] = []
  Object.defineProperty(el, 'scrollHeight', { configurable: true, value: scrollHeight })
  Object.defineProperty(el, 'clientHeight', { configurable: true, value: clientHeight })
  Object.defineProperty(el, 'scrollTop', {
    configurable: true,
    get: () => haut,
    set: (v: number) => {
      haut = Math.max(0, Math.min(v, scrollHeight - clientHeight))
      ecritures.push(haut)
    },
  })
  return { el, ecritures }
}

const microtaches = async () => {
  for (let i = 0; i < 5; i++) await Promise.resolve()
}

describe('visites · durée du trajet (D9-1, AC2)', () => {
  it('proportionnelle à la distance, bornée au large et sous 1024 px', () => {
    expect(dureeTrajet(10, false)).toBe(DUREE_TRAJET_LARGE_MS.min)
    expect(dureeTrajet(100_000, false)).toBe(DUREE_TRAJET_LARGE_MS.max)
    expect(dureeTrajet(10, true)).toBe(DUREE_TRAJET_ETROIT_MS.min)
    expect(dureeTrajet(100_000, true)).toBe(DUREE_TRAJET_ETROIT_MS.max)
    // Entre les bornes, plus loin = plus long ; le sens ne compte pas.
    const a = dureeTrajet(800, false)
    const b = dureeTrajet(1000, false)
    expect(a).toBeGreaterThan(DUREE_TRAJET_LARGE_MS.min)
    expect(b).toBeGreaterThan(a)
    expect(b).toBeLessThan(DUREE_TRAJET_LARGE_MS.max)
    expect(dureeTrajet(-1000, false)).toBe(b)
  })
})

describe('visites · animerDefilement (D9-1, D9-4, D9-5, AC1 à AC4)', () => {
  it('AC1 : en attente à mi-parcours sur une position intermédiaire, résolue à la durée prévue sur la cible', async () => {
    const { horloge, avancer } = horlogeSimulee()
    const { el } = conteneur()
    let arrive: boolean | null = null
    void animerDefilement(el, 1000, { horloge }).then((r) => { arrive = r })
    const duree = dureeTrajet(1000, false)
    avancer(duree / 2)
    await microtaches()
    expect(arrive).toBeNull()
    expect(el.scrollTop).toBeGreaterThan(0)
    expect(el.scrollTop).toBeLessThan(1000)
    avancer(duree / 2)
    await microtaches()
    expect(arrive).toBe(true)
    expect(el.scrollTop).toBe(1000)
  })

  it('la courbe accélère puis ralentit (ease-in-out)', () => {
    const { horloge, avancer } = horlogeSimulee()
    const { el, ecritures } = conteneur()
    void animerDefilement(el, 1000, { horloge })
    avancer(dureeTrajet(1000, false))
    const pas = ecritures.slice(1).map((v, i) => v - ecritures[i])
    const milieu = Math.floor(pas.length / 2)
    expect(pas[milieu]).toBeGreaterThan(pas[0])
    expect(pas[milieu]).toBeGreaterThan(pas[pas.length - 1])
  })

  it('AC2 : distance quasi nulle, résolue tout de suite, sans écriture ni image', async () => {
    const { horloge, enAttente } = horlogeSimulee()
    const { el, ecritures } = conteneur()
    el.scrollTop = 200
    ecritures.length = 0
    let arrive: boolean | null = null
    void animerDefilement(el, 200 + SEUIL_TRAJET_PX - 1, { horloge }).then((r) => { arrive = r })
    await microtaches()
    expect(arrive).toBe(true)
    expect(ecritures).toEqual([])
    expect(enAttente()).toBe(0)
  })

  it('AC3 : le jeton annulé, plus aucune écriture ; la promesse se résout sans erreur, aucune image restante', async () => {
    const { horloge, avancer, enAttente } = horlogeSimulee()
    const { el, ecritures } = conteneur()
    const jeton = new AbortController()
    const promesse = animerDefilement(el, 1000, { horloge, signal: jeton.signal })
    avancer(100)
    jeton.abort()
    const n = ecritures.length
    avancer(2000)
    await expect(promesse).resolves.toBe(false)
    expect(ecritures).toHaveLength(n)
    expect(enAttente()).toBe(0)
  })

  it('AC3 : la molette ou un doigt posé arrêtent le trajet ; les écouteurs sont retirés', async () => {
    for (const geste of ['wheel', 'touchstart']) {
      const { horloge, avancer, enAttente } = horlogeSimulee()
      const { el, ecritures } = conteneur()
      const retrait = vi.spyOn(window, 'removeEventListener')
      const promesse = animerDefilement(el, 1000, { horloge })
      avancer(100)
      window.dispatchEvent(new Event(geste))
      const n = ecritures.length
      avancer(2000)
      await expect(promesse).resolves.toBe(false)
      expect(ecritures).toHaveLength(n)
      expect(enAttente()).toBe(0)
      expect(retrait.mock.calls.map(([t]) => t)).toEqual(expect.arrayContaining(['wheel', 'touchstart']))
      retrait.mockRestore()
    }
  })

  it('un jeton déjà annulé : rien n’est écrit', async () => {
    const { horloge } = horlogeSimulee()
    const { el, ecritures } = conteneur()
    const jeton = new AbortController()
    jeton.abort()
    await expect(animerDefilement(el, 1000, { horloge, signal: jeton.signal })).resolves.toBe(false)
    expect(ecritures).toEqual([])
  })

  it('AC4 : mouvement réduit, une seule écriture (le saut), aucune image', async () => {
    const { horloge, enAttente } = horlogeSimulee()
    const { el, ecritures } = conteneur()
    await expect(animerDefilement(el, 1000, { horloge, mouvementReduit: true })).resolves.toBe(true)
    expect(ecritures).toEqual([1000])
    expect(enAttente()).toBe(0)
  })
})

/**
 * Une page simulée : la racine défile (`document.documentElement`), la cible est à `y` px du haut
 * du document, son rectangle suit la position de la page.
 */
function page(y: number, hauteur = 40, options: { hauteurPage?: number } = {}) {
  const racine = document.documentElement
  const hauteurPage = options.hauteurPage ?? 5000
  let haut = 0
  const ecritures: number[] = []
  Object.defineProperty(racine, 'scrollHeight', { configurable: true, value: hauteurPage })
  Object.defineProperty(racine, 'clientHeight', { configurable: true, value: window.innerHeight })
  Object.defineProperty(racine, 'scrollTop', {
    configurable: true,
    get: () => haut,
    set: (v: number) => {
      haut = Math.max(0, Math.min(v, hauteurPage - window.innerHeight))
      ecritures.push(haut)
    },
  })
  const cible = document.createElement('button')
  document.body.appendChild(cible)
  let decalage = y
  cible.getBoundingClientRect = () => {
    const top = decalage - haut
    return { top, bottom: top + hauteur, left: 0, right: 100, width: 100, height: hauteur, x: 0, y: top } as DOMRect
  }
  return { racine, cible, ecritures, deplacer: (nouveau: number) => { decalage = nouveau } }
}

beforeEach(() => {
  document.body.replaceChildren()
  Object.defineProperty(window, 'innerHeight', { configurable: true, value: 800 })
})

describe('visites · defilerVers : la cible amenée à l’écran (D9-1, D9-3, AC1, AC6)', () => {
  it('au large : la cible finit centrée', async () => {
    const { horloge, avancer } = horlogeSimulee()
    const { cible } = page(2000)
    const p = defilerVers(cible, { horloge })
    avancer(2000)
    await p
    const r = cible.getBoundingClientRect()
    expect(Math.abs(r.top + r.height / 2 - 400)).toBeLessThan(2)
  })

  it('sous 1024 px : la cible finit en haut, dans la moitié haute, au-dessus de la feuille', async () => {
    const { horloge, avancer } = horlogeSimulee()
    const { cible } = page(2000)
    const p = defilerVers(cible, { horloge, etroit: true })
    avancer(2000)
    await p
    const r = cible.getBoundingClientRect()
    expect(r.top).toBeCloseTo(MARGE_TRAJET_PX, 0)
    expect(r.bottom).toBeLessThanOrEqual(window.innerHeight * PART_HAUTE_ETROIT)
  })

  it('D9-3 : cible déjà visible, aucun trajet ; sous 1024 px, « visible » veut dire dans la moitié haute', async () => {
    const { horloge } = horlogeSimulee()
    const { cible, ecritures } = page(300)
    expect(sansTrajet(cible, {})).toBe(true)
    await defilerVers(cible, { horloge })
    expect(ecritures).toEqual([])
    // À 300 px, sur un écran de 800 : visible au large, sous la moitié haute au téléphone.
    const { cible: basse } = page(500)
    expect(sansTrajet(basse, {})).toBe(true)
    expect(sansTrajet(basse, { etroit: true })).toBe(false)
  })

  it('une page qui ne peut pas défiler plus loin : aucun trajet', () => {
    const { cible } = page(4900, 40, { hauteurPage: 800 })
    expect(sansTrajet(cible, {})).toBe(true)
  })

  it('une cible dans un conteneur fixe : la page ne la déplace pas, aucun trajet', () => {
    page(0)
    const tiroir = document.createElement('div')
    tiroir.style.position = 'fixed'
    const cible = document.createElement('button')
    tiroir.appendChild(cible)
    document.body.appendChild(tiroir)
    cible.getBoundingClientRect = () => ({ top: 760, bottom: 800, height: 40 }) as DOMRect
    expect(sansTrajet(cible, { etroit: true })).toBe(true)
  })

  it('le contenu se charge pendant le trajet : un saut à l’arrivée corrige l’écart', async () => {
    const { horloge, avancer } = horlogeSimulee()
    const { cible, deplacer, ecritures } = page(2000)
    const p = defilerVers(cible, { horloge })
    avancer(300)
    deplacer(2600) // une image s'est chargée au-dessus
    avancer(2000)
    await p
    const r = cible.getBoundingClientRect()
    expect(Math.abs(r.top + r.height / 2 - 400)).toBeLessThan(2)
    // Un trajet animé, puis UN saut : jamais un second trajet.
    const derniers = ecritures.slice(-2)
    expect(derniers[1] - derniers[0]).toBeGreaterThan(100)
  })

  it('AC3 : annulé en route, la promesse se résout sans lever, plus aucune écriture', async () => {
    const { horloge, avancer, enAttente } = horlogeSimulee()
    const { cible, ecritures } = page(2000)
    const jeton = new AbortController()
    const p = defilerVers(cible, { horloge, signal: jeton.signal })
    avancer(100)
    jeton.abort()
    const n = ecritures.length
    avancer(2000)
    await expect(p).resolves.toBeUndefined()
    expect(ecritures).toHaveLength(n)
    expect(enAttente()).toBe(0)
  })

  it('AC4 : mouvement réduit, un seul saut', async () => {
    const { horloge } = horlogeSimulee()
    const { cible, ecritures } = page(2000)
    await defilerVers(cible, { horloge, mouvementReduit: true })
    expect(ecritures).toHaveLength(1)
  })
})

describe('visites · conteneur imbriqué : la fenêtre d’abord, la liste ensuite (D9-7)', () => {
  it('la page amène la liste à l’écran, puis la liste amène la cible', async () => {
    const { horloge, avancer } = horlogeSimulee()
    const { racine, ecritures: ecrituresPage } = page(0)
    // Une liste de 400 px de haut, à 1500 px du haut du document, qui défile sur 3000 px.
    const liste = document.createElement('div')
    liste.style.overflowY = 'auto'
    let hautListe = 0
    const ecrituresListe: number[] = []
    Object.defineProperty(liste, 'scrollHeight', { configurable: true, value: 3000 })
    Object.defineProperty(liste, 'clientHeight', { configurable: true, value: 400 })
    Object.defineProperty(liste, 'clientTop', { configurable: true, value: 0 })
    Object.defineProperty(liste, 'scrollTop', {
      configurable: true,
      get: () => hautListe,
      set: (v: number) => {
        hautListe = Math.max(0, Math.min(v, 2600))
        ecrituresListe.push(hautListe)
      },
    })
    const ordre: string[] = []
    const noter = (qui: string) => {
      if (ordre.at(-1) !== qui) ordre.push(qui)
    }
    const setPage = Object.getOwnPropertyDescriptor(racine, 'scrollTop')!.set!
    Object.defineProperty(racine, 'scrollTop', { configurable: true, get: Object.getOwnPropertyDescriptor(racine, 'scrollTop')!.get, set: (v: number) => { noter('page'); setPage(v) } })
    const setListe = Object.getOwnPropertyDescriptor(liste, 'scrollTop')!.set!
    Object.defineProperty(liste, 'scrollTop', { configurable: true, get: () => hautListe, set: (v: number) => { noter('liste'); setListe(v) } })
    liste.getBoundingClientRect = () => {
      const top = 1500 - racine.scrollTop
      return { top, bottom: top + 400, height: 400 } as DOMRect
    }
    const cible = document.createElement('a')
    liste.appendChild(cible)
    document.body.appendChild(liste)
    cible.getBoundingClientRect = () => {
      const top = 1500 - racine.scrollTop + 2000 - hautListe
      return { top, bottom: top + 60, height: 60 } as DOMRect
    }
    const p = defilerVers(cible, { horloge })
    // Deux trajets à la suite : les promesses passent entre deux images.
    for (let ms = 0; ms < 4000; ms += 16) {
      avancer(16)
      await microtaches()
    }
    await p
    expect(ordre).toEqual(['page', 'liste'])
    expect(ecrituresPage.length).toBeGreaterThan(1)
    expect(ecrituresListe.length).toBeGreaterThan(1)
    const rListe = liste.getBoundingClientRect()
    const r = cible.getBoundingClientRect()
    expect(r.top).toBeGreaterThanOrEqual(Math.max(0, rListe.top))
    expect(r.bottom).toBeLessThanOrEqual(Math.min(window.innerHeight, rListe.bottom))
  })
})

/** Un élément de la page simulée par `page()`, à `y` px du haut du document. */
function voisin(racine: HTMLElement, y: number, hauteur: number) {
  const el = document.createElement('div')
  document.body.appendChild(el)
  el.getBoundingClientRect = () => {
    const top = y - racine.scrollTop
    return { top, bottom: top + hauteur, left: 0, right: 100, width: 100, height: hauteur, x: 0, y: top } as DOMRect
  }
  return el
}

describe('visites · defilerVers avec cadre : plusieurs ancres à l’écran (backlog-visites-13, D13-4, AC4)', () => {
  it('au large : le rectangle qui englobe la cible et son cadre finit centré', async () => {
    const { horloge, avancer } = horlogeSimulee()
    const { racine, cible } = page(2000, 300)
    const bas = voisin(racine, 2320, 300)
    const p = defilerVers(cible, { horloge, cadre: [bas] })
    avancer(2000)
    await p
    // 2000 → 2620 : 620 px, centrés sur 800 → le haut à 90 px.
    expect(cible.getBoundingClientRect().top).toBeCloseTo(90, 0)
    expect(bas.getBoundingClientRect().bottom).toBeCloseTo(710, 0)
  })

  it('cible en vue mais cadre coupé : un trajet', () => {
    const { racine, cible } = page(300, 300)
    const bas = voisin(racine, 620, 300)
    expect(sansTrajet(cible, {})).toBe(true)
    expect(sansTrajet(cible, { cadre: [bas] })).toBe(false)
  })

  it('cadre plus haut que l’écran : aligné en haut, à la marge', async () => {
    const { horloge, avancer } = horlogeSimulee()
    const { racine, cible } = page(2000, 500)
    voisin(racine, 2520, 500)
    const bas = voisin(racine, 2520, 500)
    const p = defilerVers(cible, { horloge, cadre: [bas] })
    avancer(2000)
    await p
    expect(cible.getBoundingClientRect().top).toBeCloseTo(MARGE_TRAJET_PX, 0)
  })

  it('sous 1024 px : le cadre est ignoré, la cible seule compte (une colonne)', async () => {
    const { horloge, avancer } = horlogeSimulee()
    const { racine, cible } = page(2000, 100)
    const haut = voisin(racine, 1000, 100)
    const p = defilerVers(cible, { horloge, etroit: true, cadre: [haut] })
    avancer(2000)
    await p
    expect(cible.getBoundingClientRect().top).toBeCloseTo(MARGE_TRAJET_PX, 0)
  })
})
