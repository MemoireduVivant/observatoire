// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Sondes de la feuille Partager plein écran (story backlog-smartphone-3), partagées par
 * `e2e/mobile/partager-plein-ecran-backlog-smartphone-3.spec.ts` (fiche espèce, fiche territoire)
 * et `e2e/preview/modale-partager-territoire-28-3-5.spec.ts` (territoire, serveur bac à sable).
 *
 * ⛔ Toutes les mesures sont prises EN UNE évaluation : lire deux boîtes à deux instants d'une
 * animation donne deux géométries différentes (leçon de backlog-smartphone-14, AC1).
 */
import { expect, type Locator, type Page } from '@playwright/test'

/** Ce que la feuille montre, lu en une fois dans la page. */
export interface SondeFeuille {
  /** Rectangle du dialog `[x, y, largeur, hauteur]`, arrondi. */
  rect: number[]
  viewport: number[]
  classes: string
  rayon: string
  /** Le dialog et ses ancêtres qui portent un `backdrop-filter` (attendu : aucun). */
  floutes: string[]
  /** Points (centre, quatre coins intérieurs) dont l'élément touché n'est PAS dans le dialog. */
  pointsHors: string[]
  /** Descendants qui défilent vraiment : `overflow-y` auto ou scroll ET contenu plus haut que la boîte. */
  defilants: string[]
  overscrollCorps: string | null
  collants: string[]
  boutonsEnDegrade: string[]
  titre: { texte: string; lignes: number } | null
  sousTitre: { texte: string; lignes: number } | null
  basEntete: number
  bodyOverflow: string
}

export async function sonderFeuille(page: Page): Promise<SondeFeuille> {
  return page.evaluate(() => {
    /** Nom lisible d'un nœud dans un message d'échec. */
    const nommer = (n: Element) =>
      n.getAttribute('data-testid') || `${n.tagName.toLowerCase()}.${String(n.className).split(' ').slice(0, 4).join('.')}`
    const d = document.querySelector('[role="dialog"]') as HTMLElement
    const r = d.getBoundingClientRect()
    const vw = innerWidth
    const vh = innerHeight
    const floutes: string[] = []
    for (let e: HTMLElement | null = d; e; e = e.parentElement) {
      const bf = getComputedStyle(e).backdropFilter
      if (bf && bf !== 'none') floutes.push(`${nommer(e)} → ${bf}`)
    }
    const points: Array<[string, number, number]> = [
      ['centre', vw / 2, vh / 2], ['haut-gauche', 2, 2], ['haut-droit', vw - 3, 2],
      ['bas-gauche', 2, vh - 3], ['bas-droit', vw - 3, vh - 3],
    ]
    const pointsHors = points
      .filter(([, x, y]) => !d.contains(document.elementFromPoint(x, y)))
      .map(([nom]) => nom)
    const tous = Array.from(d.querySelectorAll('*')) as HTMLElement[]
    const defilants = tous
      .filter((x) => {
        const o = getComputedStyle(x).overflowY
        return (o === 'auto' || o === 'scroll') && x.scrollHeight > x.clientHeight + 1
      })
      .map(nommer)
    const corps = d.querySelector('[data-testid="share-feuille-corps"]')
    const collants = tous.filter((x) => getComputedStyle(x).position === 'sticky').map(nommer)
    const boutonsEnDegrade = (Array.from(d.querySelectorAll('button')) as HTMLElement[])
      // ⚠️ Un TEXTE en dégradé (`text-gradient` de l'onglet actif : `background-clip: text`) n'est
      // pas un bouton en dégradé : seul le FOND compte (le dégradé de `bg-gradient-primary`).
      .filter((b) => {
        const cs = getComputedStyle(b)
        const clip = cs.backgroundClip || cs.getPropertyValue('-webkit-background-clip')
        return /gradient/.test(cs.backgroundImage) && clip !== 'text'
      })
      .map((b) => (b.textContent ?? '').trim().slice(0, 40))
    const lignes = (el: Element | null) => {
      if (!el) return null
      const lh = parseFloat(getComputedStyle(el).lineHeight) || 1
      return { texte: (el.textContent ?? '').trim(), lignes: Math.round(el.getBoundingClientRect().height / lh) }
    }
    const h2 = d.querySelector('h2')
    const titreSpan = h2?.querySelector('.truncate') ?? h2 ?? null
    const sousTitre = h2?.parentElement?.querySelector('p') ?? null
    const entete = h2?.closest('div.shrink-0') ?? null
    return {
      rect: [r.x, r.y, r.width, r.height].map(Math.round),
      viewport: [vw, vh],
      classes: d.className,
      rayon: getComputedStyle(d).borderTopLeftRadius,
      floutes,
      pointsHors,
      defilants,
      overscrollCorps: corps ? getComputedStyle(corps).overscrollBehaviorY : null,
      collants,
      boutonsEnDegrade,
      titre: lignes(titreSpan),
      sousTitre: lignes(sousTitre),
      basEntete: entete ? Math.round(entete.getBoundingClientRect().bottom) : -1,
      bodyOverflow: document.body.style.overflow,
    }
  })
}

/** Attend la fin des animations FINIES d'un élément (jamais des infinies). */
export async function attendreAnimations(el: Locator): Promise<void> {
  await el.evaluate((n) =>
    Promise.all(
      n.getAnimations({ subtree: true })
        .filter((a) => a.effect?.getComputedTiming().iterations !== Infinity)
        .map((a) => a.finished),
    ),
  )
}

/**
 * Les invariants de la feuille plein écran (AC2, AC3, AC4, AC12), à un instant donné.
 * `corpsDoitDefiler` : témoin anti-vacuité, pour un état où l'on SAIT que le contenu déborde.
 */
export function verifierFeuille(s: SondeFeuille, opts: { corpsDoitDefiler?: boolean; sousTitreAttendu?: boolean } = {}) {
  const [vw, vh] = s.viewport
  // AC2 — la boîte est le viewport, sans voile, sans arrondi, et la feuille couvre tout.
  expect(Math.abs(s.rect[0]), `feuille décalée à gauche : ${s.rect}`).toBeLessThanOrEqual(1)
  expect(Math.abs(s.rect[1]), `bande de page visible au-dessus de la feuille : ${s.rect}`).toBeLessThanOrEqual(1)
  expect(Math.abs(s.rect[2] - vw), `largeur ${s.rect[2]} pour un viewport de ${vw}`).toBeLessThanOrEqual(1)
  expect(Math.abs(s.rect[3] - vh), `hauteur ${s.rect[3]} pour un viewport de ${vh}`).toBeLessThanOrEqual(1)
  expect(s.classes).toContain('sidebar-overlay-solid')
  expect(s.floutes, `voile flouté sur la feuille ou un ancêtre :\n${s.floutes.join('\n')}`).toEqual([])
  expect(s.rayon, 'coin arrondi en feuille').toBe('0px')
  expect(s.pointsHors, 'un point du viewport touche autre chose que la feuille').toEqual([])
  // AC3 — « Partager » sur une ligne, le territoire en sous-titre sur une ligne.
  expect(s.titre?.texte).toBe('Partager')
  expect(s.titre?.lignes, 'le titre passe sur deux lignes').toBe(1)
  if (opts.sousTitreAttendu !== false) {
    expect(s.sousTitre, 'sous-titre absent').not.toBeNull()
    expect(s.sousTitre!.lignes, 'le sous-titre passe sur deux lignes').toBe(1)
  }
  // AC4 — un seul défilement, un seul élément collant, pas de verrou posé sur la page.
  const autres = s.defilants.filter((n) => n !== 'share-feuille-corps')
  expect(autres, `second ascenseur dans la feuille :\n${autres.join('\n')}`).toEqual([])
  if (opts.corpsDoitDefiler) {
    expect(s.defilants, 'le corps ne déborde pas : la garde du seul scroller serait vide').toEqual(['share-feuille-corps'])
  }
  expect(s.overscrollCorps).toBe('contain')
  expect(s.collants, `éléments collants :\n${s.collants.join('\n')}`).toHaveLength(1)
  expect(s.collants[0]).toContain('sticky')
  expect(s.bodyOverflow, 'verrou de défilement posé sur la page (D7 de 28-3.3)').toBe('')
  // AC12 — aucun bouton en dégradé dans la feuille (pied sobre, P8-2).
  expect(s.boutonsEnDegrade, 'bouton en dégradé dans la feuille').toEqual([])
}

/**
 * Défile le corps jusqu'en bas et rend la position de la barre d'onglets, plus sa position
 * NATURELLE dans le corps (fin de ce qui la précède : périmètre bêta, rangée Filtres).
 */
export async function defilerCorpsEnBas(page: Page) {
  return page.evaluate(() => {
    const corps = document.querySelector('[data-testid="share-feuille-corps"]') as HTMLElement
    corps.scrollTop = corps.scrollHeight
    const barre = (corps.querySelector('.overflow-x-auto') as HTMLElement).parentElement!
    const avant = barre.previousElementSibling as HTMLElement | null
    return {
      scrollTop: corps.scrollTop,
      hautBarre: barre.getBoundingClientRect().top,
      naturel: avant ? avant.offsetTop + avant.offsetHeight : 0,
    }
  })
}

/**
 * AC4 — la barre d'onglets est collée : elle suit le contenu tant que le défilement n'a pas
 * atteint sa position naturelle, puis reste sous l'en-tête. ⚠️ « Toujours sous l'en-tête après
 * défilement jusqu'en bas » n'est vrai que si le corps défile au-delà de la rangée Filtres :
 * avec sept filtres et un contenu court, il ne défile que de quelques dizaines de pixels (mesuré).
 */
export function verifierBarreCollee(bas: { scrollTop: number; hautBarre: number; naturel: number }, basEntete: number) {
  const attendu = basEntete + Math.max(0, bas.naturel - bas.scrollTop)
  expect(Math.abs(bas.hautBarre - attendu), `barre d'onglets à ${bas.hautBarre}, attendue à ${attendu}`).toBeLessThanOrEqual(1)
  expect(bas.hautBarre, 'les onglets sont sortis par le haut').toBeGreaterThanOrEqual(basEntete - 1)
}
