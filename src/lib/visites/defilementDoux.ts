// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Le trajet d'une étape à l'autre, story `backlog-visites-9-trajet` (D9-1, D9-3, D9-4, D9-5, D9-7).
 *
 * La page défile lentement vers la cible, au lieu d'y téléporter le visiteur : il garde en tête où
 * se trouve chaque chose. ⛔ SEUL animateur de défilement de la visite : la bulle (`renduDriver.ts`)
 * comme la recherche dans une liste virtualisée (`defilement.ts`) passent par lui, une seule vitesse.
 * Le `scrollIntoView` doux du navigateur est écarté : sa durée n'est pas réglable et sa fin n'est
 * pas signalée.
 *
 * - durée proportionnelle à la distance, bornée (`constantes.ts`, D9-6), courbe ease-in-out ;
 * - annulable : par le jeton de l'étape (`signal`), par la molette ou un doigt posé (D9-4). Annulé,
 *   plus aucune écriture, et la promesse se résout sans lever ;
 * - mouvement réduit : un saut, une seule écriture (D9-5).
 *
 * ⛔ DOM seulement, ni React ni store. Seule la position de défilement est écrite.
 */
import {
  DUREE_TRAJET_ETROIT_MS,
  DUREE_TRAJET_LARGE_MS,
  DUREE_TRAJET_MS_PAR_PX,
  MARGE_TRAJET_PX,
  PART_HAUTE_ETROIT,
  SEUIL_TRAJET_PX,
} from './constantes'

/** Le temps et les images : `requestAnimationFrame` au navigateur, simulés en test. */
export interface Horloge {
  maintenant(): number
  image(rappel: () => void): number
  annulerImage(id: number): void
}

// Résolus à l'appel, jamais à l'import : les minuteurs simulés d'un test les remplacent.
export const HORLOGE_NAVIGATEUR: Horloge = {
  maintenant: () => performance.now(),
  image: (rappel) => requestAnimationFrame(() => rappel()),
  annulerImage: (id) => cancelAnimationFrame(id),
}

export interface OptionsTrajet {
  /** Sous 1024 px : durées courtes, la cible en haut, au-dessus de la feuille (D9-3). */
  etroit?: boolean
  mouvementReduit?: boolean
  /** Le jeton de l'étape : abandonné, le trajet s'arrête là. */
  signal?: AbortSignal
  horloge?: Horloge
  /**
   * D'autres éléments à amener à l'écran AVEC la cible (story `backlog-visites-13-retours-2026-10-29`,
   * D13-4) : le trajet vise le rectangle qui les englobe. Au large seulement : sous 1024 px, une
   * seule colonne, la cible seule compte.
   */
  cadre?: readonly Element[]
}

/** Les gestes du visiteur qui reprennent la main sur la page (D9-4). */
const GESTES = ['wheel', 'touchstart'] as const

export function dureeTrajet(distance: number, etroit: boolean): number {
  const { min, max } = etroit ? DUREE_TRAJET_ETROIT_MS : DUREE_TRAJET_LARGE_MS
  return Math.min(max, Math.max(min, Math.abs(distance) * DUREE_TRAJET_MS_PAR_PX))
}

const easeInOut = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2)

/**
 * Fait défiler `conteneur` jusqu'à la position `vers` (`scrollTop`). Rend `true` à l'arrivée,
 * `false` si le trajet a été interrompu (jeton, geste) : le visiteur a la main.
 */
export function animerDefilement(conteneur: Element, vers: number, options: OptionsTrajet = {}): Promise<boolean> {
  const { signal } = options
  if (signal?.aborted) return Promise.resolve(false)
  const depart = conteneur.scrollTop
  const distance = vers - depart
  if (Math.abs(distance) < SEUIL_TRAJET_PX) return Promise.resolve(true)
  if (options.mouvementReduit) {
    conteneur.scrollTop = vers
    return Promise.resolve(true)
  }
  const horloge = options.horloge ?? HORLOGE_NAVIGATEUR
  const vue = conteneur.ownerDocument.defaultView
  const duree = dureeTrajet(distance, Boolean(options.etroit))
  return new Promise<boolean>((resolve) => {
    let image = 0
    const debut = horloge.maintenant()
    const finir = (arrive: boolean) => {
      if (image) horloge.annulerImage(image)
      image = 0
      for (const g of GESTES) vue?.removeEventListener(g, interrompre)
      signal?.removeEventListener('abort', interrompre)
      resolve(arrive)
    }
    const interrompre = () => finir(false)
    const pas = () => {
      image = 0
      const t = Math.min(1, (horloge.maintenant() - debut) / duree)
      conteneur.scrollTop = depart + distance * easeInOut(t)
      if (t >= 1) finir(true)
      else image = horloge.image(pas)
    }
    for (const g of GESTES) vue?.addEventListener(g, interrompre, { passive: true })
    signal?.addEventListener('abort', interrompre)
    image = horloge.image(pas)
  })
}

/** La racine qui fait défiler la page. */
function racineDe(doc: Document): Element {
  return doc.scrollingElement ?? doc.documentElement
}

/**
 * Les conteneurs qui défilent autour de `cible`, du plus extérieur au plus intérieur (D9-7). Un
 * ancêtre fixe (tiroir, feuille) arrête la chaîne : la page ne le déplace pas.
 */
function conteneursDe(cible: Element): Element[] {
  const doc = cible.ownerDocument
  const racine = racineDe(doc)
  const vue = doc.defaultView
  if (!vue) return []
  const chaine: Element[] = []
  for (let n: Element | null = cible; n && n !== racine && n !== doc.body; n = n.parentElement) {
    const style = vue.getComputedStyle(n)
    if (n !== cible && /^(auto|scroll|overlay)$/.test(style.overflowY) && n.scrollHeight > n.clientHeight + 1) chaine.push(n)
    if (style.position === 'fixed') return chaine.reverse()
  }
  chaine.push(racine)
  return chaine.reverse()
}

interface Zone {
  haut: number
  bas: number
}

const dans = (r: Pick<DOMRect, 'top' | 'bottom'>, z: Zone) => r.top >= z.haut && r.bottom <= z.bas

/**
 * La position à donner à `conteneur` pour amener `sujet` dans `zone` : centré au large, en haut
 * sous 1024 px (au-dessus de la feuille) ou s'il est plus haut que la zone. Bornée au défilement
 * possible.
 */
function positionPour(conteneur: Element, sujet: Pick<DOMRect, 'top' | 'height'>, zone: Zone, etroit: boolean): number {
  const hauteur = zone.bas - zone.haut
  const delta =
    etroit || sujet.height > hauteur - 2 * MARGE_TRAJET_PX
      ? sujet.top - (zone.haut + MARGE_TRAJET_PX)
      : sujet.top + sujet.height / 2 - (zone.haut + hauteur / 2)
  const max = Math.max(0, conteneur.scrollHeight - conteneur.clientHeight)
  return Math.min(max, Math.max(0, conteneur.scrollTop + delta))
}

/** Le rectangle de la cible, étendu à son cadre (D13-4). */
function rectangleSujet(cible: Element, cadre: readonly Element[]): Pick<DOMRect, 'top' | 'bottom' | 'height'> {
  let { top, bottom } = cible.getBoundingClientRect()
  for (const el of cadre) {
    const r = el.getBoundingClientRect()
    top = Math.min(top, r.top)
    bottom = Math.max(bottom, r.bottom)
  }
  return { top, bottom, height: bottom - top }
}

/**
 * Le prochain défilement du trajet, ou `null` : la cible est en vue, ou rien ne peut plus bouger.
 * Du plus extérieur au plus intérieur : la page amène la liste à l'écran, la liste amène la cible.
 */
function prochainPas(cible: Element, etroit: boolean, cadre: readonly Element[] = []): { conteneur: Element; vers: number } | null {
  const chaine = conteneursDe(cible)
  const hauteurFenetre = cible.ownerDocument.defaultView?.innerHeight ?? 0
  const fenetre: Zone = { haut: 0, bas: hauteurFenetre }
  // Sous 1024 px, la feuille couvre le bas de l'écran (D9-3).
  let parent: Zone = etroit ? { haut: 0, bas: hauteurFenetre * PART_HAUTE_ETROIT } : fenetre
  const racine = racineDe(cible.ownerDocument)
  for (let i = 0; i < chaine.length; i++) {
    const conteneur = chaine[i]
    let zone = parent
    if (conteneur !== racine) {
      const r = conteneur.getBoundingClientRect()
      const haut = r.top + conteneur.clientTop
      zone = { haut: Math.max(haut, parent.haut), bas: Math.min(haut + conteneur.clientHeight, parent.bas) }
      // Une liste tout en bas de l'écran (tiroir) : la part haute est hors d'atteinte, la liste
      // amène sa carte dans ce qu'elle montre ; la feuille passe alors en haut (`feuilleEnHaut`).
      if (zone.bas - zone.haut < SEUIL_TRAJET_PX) {
        zone = { haut: Math.max(haut, fenetre.haut), bas: Math.min(haut + conteneur.clientHeight, fenetre.bas) }
      }
    }
    const interieur = chaine[i + 1]
    const rCible = rectangleSujet(cible, etroit ? [] : cadre)
    const enVue = dans(rCible, zone) || (interieur !== undefined && dans(interieur.getBoundingClientRect(), zone))
    if (!enVue) {
      const sujet = interieur ? interieur.getBoundingClientRect() : rCible
      const vers = positionPour(conteneur, sujet, zone, etroit)
      if (Math.abs(vers - conteneur.scrollTop) >= SEUIL_TRAJET_PX) return { conteneur, vers }
    }
    parent = zone
  }
  return null
}

/** La cible est déjà en vue (ou rien ne peut la rapprocher) : ni trajet ni pause (D9-3). */
export function sansTrajet(cible: Element, options: Pick<OptionsTrajet, 'etroit' | 'cadre'>): boolean {
  return prochainPas(cible, Boolean(options.etroit), options.cadre) === null
}

/**
 * Amène `cible` à l'écran, en douceur. Résolue à l'arrivée, ou dès l'annulation (jamais d'erreur).
 * Du contenu qui se charge pendant le trajet déplace la cible : l'écart trouvé à l'arrivée est
 * corrigé d'un saut, jamais par un second trajet.
 */
export async function defilerVers(cible: Element, options: OptionsTrajet = {}): Promise<void> {
  const etroit = Boolean(options.etroit)
  const faits = new Set<Element>()
  const corriges = new Set<Element>()
  // Chaque conteneur : un trajet, puis au plus une correction.
  for (let borne = 0; borne < 16; borne++) {
    if (options.signal?.aborted) return
    const pas = prochainPas(cible, etroit, options.cadre)
    if (!pas) return
    if (faits.has(pas.conteneur)) {
      if (corriges.has(pas.conteneur)) return
      corriges.add(pas.conteneur)
      pas.conteneur.scrollTop = pas.vers
      continue
    }
    faits.add(pas.conteneur)
    if (!(await animerDefilement(pas.conteneur, pas.vers, options))) return
  }
}
