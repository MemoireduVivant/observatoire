// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * L'adaptateur driver.js de `RenduEtiquette`, story `backlog-visites-1-moteur` (D1-1, D1-2,
 * D1-14 à D1-16).
 *
 * ⛔ SEUL fichier qui importe driver.js, feuille CSS comprise (garde `visitesCablage.test.ts`,
 * valve `visite-driver-exempt: <raison>`). Il n'est chargé que par l'orchestrateur, lui-même chargé
 * par `import()` : un visiteur sans visite ne télécharge ni l'un ni l'autre.
 *
 * Le pilotage reste dans NOTRE machine d'étapes : on n'utilise pas la liste `steps` de driver.js,
 * qui avance au clic sur « Suivant ». Chaque étape est un `highlight()`.
 *
 * Réglages qui ne se discutent pas :
 * - `overlayClickBehavior: 'none'` : un clic sur le voile ne ferme jamais la visite ;
 * - `disableActiveInteraction: false` : la cible surlignée reste cliquable (c'est le geste demandé) ;
 * - `allowPageInteraction: true` : le reste de la page aussi, et la tabulation reste la sienne. Le
 *   geste demandé tombe souvent hors de la cible (option d'un menu, liste en portail, tiroir) ;
 * - `focus: 'none'` : la bulle ne prend pas le focus, notre contenu décide (`prendreFocus`) ;
 * - `overlayOpacity: 0` : plus de voile ; la cible est désignée par notre contour (`CLASSE_CIBLE`) ;
 * - `allowClose: false`, `allowKeyboardControl: false`, `showButtons: []` : Échap, « Passer » et
 *   « Quitter » sont les nôtres (orchestrateur et `BulleVisite`), driver.js n'en double aucun.
 *
 * ⚠️ Styles : `driver.css` n'est pas dans une couche, les utilitaires Tailwind 4 si. Seul le suffixe
 * `!` les fait passer devant (et devant le `style` en ligne que driver.js pose pour placer la bulle).
 *
 * Le trajet (story `backlog-visites-9-trajet`, D9-2) : d'une étape à l'autre, la bulle et le
 * contour s'effacent, la page défile lentement vers la cible (`defilementDoux.ts`, seul à défiler),
 * une courte pause, le contour, puis la bulle en fondu. La bulle ne glisse jamais d'une cible à
 * l'autre : c'est la page qui porte le trajet.
 */
import { driver, type Driver } from 'driver.js'
import 'driver.js/dist/driver.css'
// Après la feuille de driver.js, pour passer devant elle (garde `visitesCablage.test.ts`).
import './driverSurcharge.css'
import { createElement } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import type { BulleVisite, FabriqueRendu, RappelsRendu } from '@/lib/visites/rendu'
import {
  CLASSE_RACINE_BULLE,
  DELAI_BULLE_APRES_CONTOUR_MS,
  DUREE_FONDU_BULLE_MS,
  LIBELLE_CHEVRON_CONSIGNE,
  PAUSE_APRES_TRAJET_MS,
} from '@/lib/visites/constantes'
import { defilerVers, sansTrajet } from '@/lib/visites/defilementDoux'
import { ATTR_ACTION_ETIQUETTE, ATTR_ETIQUETTE_OUVERTE, VAR_HAUTEUR_BANDEAU } from '@/lib/responsive/etiquetteTactile'
import { BulleVisiteContenu } from './BulleVisite'

/**
 * La bulle, au style de l'infobulle des taxons (`RepresentationTooltip.tsx`), mêmes jetons (story
 * `backlog-visites-8-habillage`, D8-4) : surface opaque `.modern-card-solid`, coins de 8 px,
 * compacte ; ombre un peu plus marquée. Le titre de driver.js porte la CONSIGNE, seule ligne en
 * accent (encre du site : `--color-accent-ink-site`, calculée pour le fond gris). Le fond et la
 * police reviennent aux couches du projet par `driverSurcharge.css` (`revert-layer`).
 * Sous 1024 px (feuille), le texte prend un cran de plus : `lg:` revient au cran compact.
 * Un contour de 2 px à l'encre primaire du site (retours du 2026-11-02) : la bulle se détachait mal
 * de la page. Une bordure, jamais un `outline` : la bulle reçoit le focus, son `outline` est le sien.
 */
export const CLASSE_BULLE =
  `${CLASSE_RACINE_BULLE} modern-card modern-card-solid rounded-lg! border-2! border-solid! ` +
  'border-[var(--color-primary-ink-site)]! px-3.5! py-3! shadow-lg! text-gray-800! ' +
  '[&_.driver-popover-title]:text-base! lg:[&_.driver-popover-title]:text-sm! [&_.driver-popover-title]:font-medium! ' +
  '[&_.driver-popover-title]:leading-snug! [&_.driver-popover-title]:text-[var(--color-accent-ink-site)]! ' +
  '[&_.driver-popover-description]:mt-2!'

/**
 * Bulle flottante (au large) : 320 px au plus, la flèche vers la cible gardée (D8-5). ⚠️ Classe À
 * PART : deux largeurs maximales importantes dans la même liste, c'est l'ordre de la feuille de
 * style qui tranche, pas celui des classes.
 */
export const CLASSE_FLOTTANTE = 'max-w-[320px]!'

/**
 * Sous 1024 px : une feuille pleine largeur en bas d'écran, jamais une bulle flottante qui
 * couvrirait la cible ; coins hauts seulement, pas de flèche, contenu plafonné à 560 px (D8-5).
 * ⚠️ `fixed! inset-x-0! bottom-0!`, sans colonne plein écran : ce n'est pas une feuille d'en-tête
 * (garde `enteteFeuilleCablage.test.ts`).
 */
export const CLASSE_FEUILLE =
  'obs-visite-feuille fixed! inset-x-0! bottom-0! top-auto! left-0! right-0! w-full! max-w-none! ' +
  'max-h-[45dvh]! overflow-y-auto! rounded-b-none! pb-[calc(1rem+env(safe-area-inset-bottom))]! ' +
  '[&>*]:mx-auto! [&>*]:max-w-[560px]! [&_.driver-popover-arrow]:hidden!'

/**
 * La feuille repliée en languette (story `backlog-visites-11-telephone-bandeau`, D11-1) : tant que
 * le bandeau de l'étiquette tactile est ouvert, la feuille ne garde que son fil d'Ariane et son
 * compteur (`driverSurcharge.css`), et se pose AU-DESSUS du bandeau, jamais sur lui : son bouton
 * « Filtrer sur … » est le geste demandé. Même surface que la bulle : c'est la même feuille.
 */
export const CLASSE_LANGUETTE = 'obs-visite-languette'

/**
 * Le chevron de la feuille (retours du 2026-11-02) : sur téléphone, la feuille pouvait cacher ce
 * que l'étape demande de toucher. Il la replie dans la même languette que le bandeau (D11-1), seule
 * forme où la ligne du fil d'Ariane, donc lui, reste visible. L'étape suivante la rouvre ; la relance
 * de la même étape la laisse repliée. Masqué tant que le bandeau tient la languette.
 * ⚠️ 44 px de zone tactile ; les marges négatives gardent la ligne du fil à sa hauteur.
 * ⛔ HORS de la ligne `ID_ARIANE` : elle est dans la description accessible de la bulle, le nom du
 * chevron y serait lu à chaque étape. Les deux partagent une enveloppe, la seule que la languette
 * garde visible.
 */
export const CLASSE_REPLIER = 'obs-visite-replier'
const CLASSE_BOUTON_REPLIER =
  `${CLASSE_REPLIER} -my-3 -mr-2 inline-flex min-h-11 min-w-11 shrink-0 items-center justify-center self-center ` +
  'rounded-md not-italic text-gray-700 hover:text-gray-900 focus-visible:outline-2 focus-visible:outline-offset-2 ' +
  'focus-visible:outline-[var(--color-primary)]'

/**
 * Le contour de la cible (D8-2), styles dans `driverSurcharge.css`. `ATTRIBUT_GESTE` : le contour
 * pulse deux fois, à chaque étape posée sur une cible (D8-3 réservait la pulsation aux étapes à
 * geste ; étendue à toutes le 2026-10-30, story `backlog-visites-13` : elle attire l'œil du
 * visiteur) ; jamais sous mouvement réduit. Le nom de l'attribut est resté.
 * `ATTRIBUT_ROGNE` : un parent rognerait le contour extérieur, il est tracé en dedans.
 */
export const CLASSE_CIBLE = 'obs-visite-cible'
export const ATTRIBUT_GESTE = 'data-visite-geste'
export const ATTRIBUT_ROGNE = 'data-visite-rogne'
/**
 * Ce que le contour fixe déborde de la cible (décalage + trait + liseré, `driverSurcharge.css`).
 * ⚠️ La pulsation va jusqu'à 11 px le temps de deux cycles : rognée un instant, elle ne fait pas
 * passer le contour en dedans pour toute l'étape.
 */
export const DEBORD_CONTOUR_PX = 7

const ID_ARIANE = 'obs-visite-ariane'
const ID_QUESTION = 'obs-visite-question'

/**
 * Un parent rogne-t-il le contour extérieur de `cible` ? Un ancêtre qui ne laisse pas déborder
 * (`overflow` autre que `visible`) et dont la boîte ne contient pas la cible élargie du contour.
 */
export function contourRogne(cible: Element, debord = DEBORD_CONTOUR_PX): boolean {
  const r = cible.getBoundingClientRect()
  for (let p = cible.parentElement; p && p !== document.body && p !== document.documentElement; p = p.parentElement) {
    const { overflowX, overflowY } = getComputedStyle(p)
    if (overflowX === 'visible' && overflowY === 'visible') continue
    const b = p.getBoundingClientRect()
    if (r.left - debord < b.left || r.top - debord < b.top || r.right + debord > b.right || r.bottom + debord > b.bottom) return true
  }
  return false
}

/**
 * La classe du contour, et son tracé en dedans si un parent le rogne. Rejoué par le suivi de la
 * cible : React réécrit tout l'attribut `class` quand la `className` de la cible change (carte
 * sélectionnée, ligne dépliée), et le rognage change avec le défilement de la liste.
 */
function entretenirContour(cible: Element): void {
  cible.classList.add(CLASSE_CIBLE)
  cible.toggleAttribute(ATTRIBUT_ROGNE, contourRogne(cible))
}

function poserContour(cible: Element, pulse: boolean): void {
  // Retiré PUIS reposé après une mesure (`contourRogne` force le calcul des styles) : sur la même
  // cible que l'étape d'avant, la pulsation repart pour ses deux cycles.
  cible.removeAttribute(ATTRIBUT_GESTE)
  entretenirContour(cible)
  if (pulse) cible.setAttribute(ATTRIBUT_GESTE, '')
}

function retirerContour(cible: Element | null): void {
  if (!cible) return
  cible.classList.remove(CLASSE_CIBLE)
  cible.removeAttribute(ATTRIBUT_GESTE)
  cible.removeAttribute(ATTRIBUT_ROGNE)
}

/**
 * La position de la cible est relue à ce rythme tant que la bulle est affichée (story
 * `backlog-visites-6-v2-herpeto`, répétition AC6). driver.js ne recale son halo que sur un
 * défilement ou un redimensionnement de la FENÊTRE : une carte qui se déplace après la transition
 * (mise en page de la liste des espèces), ou une liste qui défile dans son propre conteneur,
 * laissaient le halo à côté de la cible.
 */
export const INTERVALLE_SUIVI_CIBLE_MS = 250

/**
 * La feuille basse de `petit` recouvrirait-elle la cible, alors que le haut de l'écran la laisse
 * libre ? (story `backlog-visites-6-v2-herpeto`, répétition AC6 sur téléphone : la carte « Filtres »
 * est épinglée en bas du tiroir de `/especes`, elle ne peut pas défiler, et la feuille la cachait.)
 * Une cible que les deux places recouvrent garde la feuille en bas.
 */
export function feuilleEnHaut(hauteurFeuille: number, cible: Pick<DOMRect, 'top' | 'bottom'>, hauteurFenetre: number): boolean {
  const recouverteEnBas = cible.bottom > hauteurFenetre - hauteurFeuille
  const recouverteEnHaut = cible.top < hauteurFeuille
  return recouverteEnBas && !recouverteEnHaut
}

/**
 * Les attributs que driver.js pose sur l'élément mis en valeur quand il n'en porte aucun (non
 * configurable), et qu'il retire à la destruction s'ils ont encore sa valeur. Ils mentent :
 * `aria-expanded="true"` sur un nœud replié remplirait seul une étape qui attend le dépliage, et
 * le retrait effacerait la valeur que la page a écrite entre-temps. Ils restent ceux de la page.
 */
const ARIA_POSES_PAR_DRIVER = ['aria-haspopup', 'aria-expanded', 'aria-controls'] as const

/** Exécute `action` (un appel à driver.js) sans qu'elle change les attributs ARIA de `els`. */
function sansToucherAria(els: readonly (Element | null)[], action: () => void): void {
  const avant = els.flatMap((el) => (el ? ARIA_POSES_PAR_DRIVER.map((a) => [el, a, el.getAttribute(a)] as const) : []))
  action()
  for (const [el, a, v] of avant) {
    if (el.getAttribute(a) === v) continue
    if (v === null) el.removeAttribute(a)
    else el.setAttribute(a, v)
  }
}

function rectangle(el: Element): string {
  const r = el.getBoundingClientRect()
  return `${Math.round(r.left)},${Math.round(r.top)},${Math.round(r.width)},${Math.round(r.height)}`
}

function span(className: string, texte?: string): HTMLSpanElement {
  const el = document.createElement('span')
  el.className = className
  if (texte !== undefined) el.textContent = texte
  return el
}

/**
 * Le surtitre de la bulle (story `backlog-visites-8-habillage`, D8-4, D8-6) : le fil d'Ariane de la
 * visite en italique atténué, le lieu de l'étape en accent, le compteur « 4/12 » en bout de ligne
 * (lu « Étape 4 sur 12 »). Un fil trop long est tronqué, jamais le compteur.
 */
function ligneAriane(bulle: BulleVisite, chevron: HTMLButtonElement | null): HTMLElement {
  const ligne = document.createElement('p')
  ligne.id = ID_ARIANE
  ligne.className = chevron
    ? 'flex min-w-0 flex-1 items-baseline gap-2 text-sm lg:text-xs italic text-gray-600'
    : 'obs-visite-ariane mb-1 flex items-baseline gap-2 text-sm lg:text-xs italic text-gray-600'
  if (bulle.ariane) {
    // Chaque lieu se tronque à part ; le lieu courant, jamais : c'est lui que le fil désigne.
    const lieux = span('obs-visite-lieux flex min-w-0 items-baseline overflow-hidden')
    bulle.ariane.lieux.forEach((lieu, i) => {
      if (i > 0) {
        lieux.append(span('sr-only', ', '))
        const sep = span('shrink-0 px-1', '·')
        sep.setAttribute('aria-hidden', 'true')
        lieux.append(sep)
      }
      const courant = i === bulle.ariane!.courant
      const el = span(courant ? 'shrink-0 font-medium text-[var(--color-accent-ink-site)]' : 'min-w-0 truncate', lieu)
      if (courant) el.setAttribute('aria-current', 'location')
      lieux.append(el)
    })
    // Lu « Le Sonneur, Étape 4 sur 12 », jamais « Le SonneurÉtape 4 sur 12 ».
    ligne.append(lieux, span('sr-only', ', '))
  }
  const compteur = span('obs-visite-compteur ml-auto shrink-0 not-italic tabular-nums')
  const lu = span('sr-only', `Étape ${bulle.numero} sur ${bulle.total}`)
  const vu = span('', `${bulle.numero}/${bulle.total}`)
  vu.setAttribute('aria-hidden', 'true')
  compteur.append(lu, vu)
  ligne.append(compteur)
  if (!chevron) return ligne
  const enveloppe = document.createElement('div')
  enveloppe.className = 'obs-visite-ariane mb-1 flex items-center gap-2'
  enveloppe.append(ligne, chevron)
  return enveloppe
}

/** Le chevron, pointé vers le bas ; la languette le retourne (`driverSurcharge.css`). */
function boutonReplier(surClic: () => void): HTMLButtonElement {
  const b = document.createElement('button')
  b.type = 'button'
  b.className = CLASSE_BOUTON_REPLIER
  b.setAttribute('aria-label', LIBELLE_CHEVRON_CONSIGNE)
  b.innerHTML =
    '<svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" ' +
    'stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m6 9 6 6 6-6"/></svg>'
  b.addEventListener('click', surClic)
  return b
}

/**
 * L'en-tête de la bulle, AVANT le titre de driver.js, qui reste la consigne et le nom de la bulle :
 * le fil d'Ariane, puis la question du personnage en semi-gras (stories `backlog-visites-2-cartes`, D2-7,
 * et `backlog-visites-8-habillage`, D8-4). Ils entrent dans la description accessible, devant le
 * contenu. Du texte, jamais du HTML.
 */
function poserEntete(
  popover: { title: HTMLElement; wrapper: HTMLElement },
  bulle: BulleVisite,
  chevron: HTMLButtonElement | null,
): void {
  const ids = [ID_ARIANE]
  const lignes: HTMLElement[] = [ligneAriane(bulle, chevron)]
  if (bulle.question) {
    const q = document.createElement('p')
    q.id = ID_QUESTION
    q.className = 'obs-visite-question mb-1 text-base lg:text-sm font-semibold leading-snug text-gray-900'
    q.textContent = bulle.question
    lignes.push(q)
    ids.push(ID_QUESTION)
  }
  popover.title.before(...lignes)
  const decrit = popover.wrapper.getAttribute('aria-describedby')
  popover.wrapper.setAttribute('aria-describedby', [...ids, ...(decrit ? [decrit] : [])].join(' '))
}

export const creerRenduDriver: FabriqueRendu = ({ mouvementReduit, petit }) => {
  let instance: Driver | null = null
  let racine: Root | null = null
  // L'étape dont la bulle est affichée, ou en route : un réaffichage de la MÊME étape (relance
  // après 20 s, feuille qui s'ouvre) ne reprend ni le focus ni le défilement au visiteur.
  let etapeAffichee: string | null = null
  let cibleAffichee: Element | null = null
  // Le trajet en cours (D9-2, D9-4) : son jeton, la minuterie de la pause, et la bulle montrée à
  // l'arrivée (la dernière reçue : une relance en route la remplace).
  let jeton: AbortController | null = null
  let minuterie: ReturnType<typeof setTimeout> | null = null
  let enRoute: { bulle: BulleVisite; rappels: RappelsRendu; prendreFocus: boolean } | null = null
  let taille: ResizeObserver | null = null
  let suivi: ReturnType<typeof setInterval> | null = null
  // La bulle de driver.js (son conteneur), pour placer la feuille de `petit`.
  let feuille: HTMLElement | null = null
  // La feuille repliée en languette (D11-1), et ce que la bulle affichée en dit (D11-3).
  let replie = false
  let bulleAffichee: BulleVisite | null = null
  // L'étape que le visiteur a repliée au chevron : une autre étape s'affiche dépliée.
  let replieManuel: string | null = null
  // Le bouton du bandeau qui porte le contour (D11-3), et l'écoute du fait publié (D11-2).
  let boutonEtiquette: Element | null = null
  let ecouteEtiquette: MutationObserver | null = null

  // ⚠️ Styles EN LIGNE et `important` : ils passent devant les utilitaires `!` de `CLASSE_FEUILLE`
  // et devant le placement que driver.js écrit lui-même en ligne.
  const placerFeuille = () => {
    if (!petit || !feuille) return
    // D11-1 : bandeau ouvert en bas, la languette se pose au-dessus de lui : la hauteur qu'il publie
    // (sa carte), plus la zone sûre iOS qu'il garde sous elle. Bandeau en haut, elle reste en bas
    // et la zone sûre lui revient.
    const position = document.documentElement.getAttribute(ATTR_ETIQUETTE_OUVERTE)
    const manuel = position === null && replieManuel !== null && replieManuel === etapeAffichee
    feuille.classList.toggle(CLASSE_LANGUETTE, position !== null || manuel)
    const chevron = feuille.querySelector<HTMLButtonElement>(`.${CLASSE_REPLIER}`)
    if (chevron) {
      // Masqué sous le focus (bandeau ouvert au clavier) : le focus reste dans la bulle.
      if (position !== null && !chevron.hidden && chevron === document.activeElement) feuille.focus({ preventScroll: true })
      // Réécrits seulement s'ils changent : `placerFeuille` tourne au rythme du suivi de la cible.
      if (chevron.hidden !== (position !== null)) chevron.hidden = position !== null
      if (chevron.getAttribute('aria-expanded') !== String(!manuel)) chevron.setAttribute('aria-expanded', String(!manuel))
    }
    if (position !== null) {
      replie = true
      const enBas = position !== 'haut'
      feuille.style.setProperty('top', 'auto', 'important')
      feuille.style.setProperty('bottom', enBas ? `calc(var(${VAR_HAUTEUR_BANDEAU}, 0px) + env(safe-area-inset-bottom))` : '0px', 'important')
      feuille.style.removeProperty('padding-top')
      feuille.style.setProperty('padding-bottom', enBas ? '0.75rem' : 'calc(0.75rem + env(safe-area-inset-bottom))', 'important')
      return
    }
    // D11-4 : bandeau fermé, la feuille reprend sa place ; le placement d'avant est recalculé.
    if (replie) {
      replie = false
      for (const p of ['top', 'bottom', 'padding-bottom']) feuille.style.removeProperty(p)
    }
    // Repliée au chevron, la languette suit le même placement, mesurée à sa hauteur repliée.
    if (!cibleAffichee?.isConnected) return
    const enHaut = feuilleEnHaut(feuille.getBoundingClientRect().height, cibleAffichee.getBoundingClientRect(), window.innerHeight)
    if (enHaut) {
      feuille.style.setProperty('top', '0px', 'important')
      feuille.style.setProperty('bottom', 'auto', 'important')
      feuille.style.setProperty('padding-top', 'calc(1rem + env(safe-area-inset-top))', 'important')
    } else {
      feuille.style.removeProperty('top')
      feuille.style.removeProperty('bottom')
      feuille.style.removeProperty('padding-top')
    }
  }

  // D11-3 : le bouton du bandeau porte le contour tant que l'étape attend un geste qui y passe.
  const contourDuBandeau = () => {
    const ouvert = document.documentElement.hasAttribute(ATTR_ETIQUETTE_OUVERTE)
    const bouton = ouvert && bulleAffichee?.gesteParEtiquette ? document.querySelector(`[${ATTR_ACTION_ETIQUETTE}]`) : null
    if (bouton === boutonEtiquette) return
    retirerContour(boutonEtiquette)
    boutonEtiquette = bouton
    if (bouton) poserContour(bouton, !mouvementReduit)
  }

  const basculerRepli = () => {
    if (etapeAffichee === null) return
    replieManuel = replieManuel === etapeAffichee ? null : etapeAffichee
    placerFeuille()
  }

  const surEtiquette = () => {
    placerFeuille()
    contourDuBandeau()
  }

  // D11-2 : le fait publié par le bandeau. ⛔ Au large, rien ne change (D11-5) : aucune écoute.
  const ecouterEtiquette = () => {
    if (!petit || ecouteEtiquette || typeof MutationObserver === 'undefined') return
    ecouteEtiquette = new MutationObserver(surEtiquette)
    ecouteEtiquette.observe(document.documentElement, { attributes: true, attributeFilter: [ATTR_ETIQUETTE_OUVERTE] })
  }

  const arreterEtiquette = () => {
    ecouteEtiquette?.disconnect()
    ecouteEtiquette = null
    retirerContour(boutonEtiquette)
    boutonEtiquette = null
    bulleAffichee = null
  }

  const arreterSuivi = () => {
    if (suivi !== null) clearInterval(suivi)
    suivi = null
  }
  // Le halo suit la cible quand elle bouge sans que la fenêtre ait bougé (`INTERVALLE_SUIVI_CIBLE_MS`).
  const suivre = (cible: Element | null) => {
    arreterSuivi()
    if (!cible) return
    let derniere = rectangle(cible)
    suivi = setInterval(() => {
      if (!cible.isConnected) return
      placerFeuille()
      entretenirContour(cible)
      const r = rectangle(cible)
      if (r === derniere) return
      derniere = r
      instance?.refresh()
    }, INTERVALLE_SUIVI_CIBLE_MS)
  }

  // ⚠️ Démontage DIFFÉRÉ au micro-tâche : l'orchestrateur appelle ce rendu depuis ses effets, et
  // React refuse (avertissement) de démonter une racine synchrone pendant qu'il valide un rendu.
  const demonter = () => {
    taille?.disconnect()
    taille = null
    const r = racine
    racine = null
    if (r) queueMicrotask(() => r.unmount())
  }

  const obtenir = (): Driver => {
    instance ??= driver({
      // Une instance neuve par étape : `animate` ne fait que le fondu de la bulle (D9-2, D9-5).
      animate: !mouvementReduit,
      duration: DUREE_FONDU_BULLE_MS,
      // Le trajet (`defilementDoux.ts`) est le seul à défiler : sans ce réglage, driver.js ramènerait
      // d'un saut la page vers la cible, puis vers la bulle, après un trajet interrompu par le visiteur.
      scrollIntoView: false,
      allowClose: false,
      allowKeyboardControl: false,
      overlayClickBehavior: 'none',
      disableActiveInteraction: false,
      // Page cliquable, tabulation libre ; voir l'en-tête du fichier.
      allowPageInteraction: true,
      focus: 'none',
      showButtons: [],
      showProgress: false,
      overlayOpacity: 0,
      stagePadding: 6,
      stageRadius: 8,
      popoverClass: `${CLASSE_BULLE} ${petit ? CLASSE_FEUILLE : CLASSE_FLOTTANTE}`,
      // Fin de transition : l'élément actif est enfin enregistré par driver.js, et `refresh()`
      // peut replacer la bulle à sa vraie hauteur (voir le ResizeObserver plus bas).
      onHighlighted: () => instance?.refresh(),
    })
    return instance
  }

  // Annulé (« Passer », étape suivante, masquer) : plus rien n'est écrit ni affiché (D9-4).
  const annulerTrajet = () => {
    jeton?.abort()
    jeton = null
    if (minuterie !== null) clearTimeout(minuterie)
    minuterie = null
    enRoute = null
  }

  const plusTard = (ms: number, suite: () => void) => {
    minuterie = setTimeout(() => {
      minuterie = null
      suite()
    }, ms)
  }

  const fermer = () => {
    annulerTrajet()
    arreterSuivi()
    arreterEtiquette()
    feuille = null
    // Une étape réaffichée après un masquage arrive dépliée.
    replieManuel = null
    replie = false
    const derniere = cibleAffichee
    etapeAffichee = null
    cibleAffichee = null
    demonter()
    retirerContour(derniere)
    sansToucherAria([derniere], () => instance?.destroy())
    instance = null
  }

  // La bulle de l'étape (driver.js). ⚠️ Le contour est posé AVANT, par l'appelant (D9-2).
  const poserBulle = (bulle: BulleVisite, cible: Element | null, rappels: RappelsRendu, prendreFocus: boolean, precedente: Element | null) => {
    const d = obtenir()
    // La relance reconstruit la bulle, chevron compris : le focus qu'il avait lui revient.
    const actif = document.activeElement
    const chevronAvaitFocus = actif instanceof Element && actif.classList.contains(CLASSE_REPLIER)
    sansToucherAria([precedente, cible], () => d.highlight({
      element: cible ?? undefined,
      popover: {
        // driver.js injecte `title` en innerHTML : on échappe.
        title: (bulle.titre || ' ').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;'),
        description: ' ',
        // Au large seulement : la feuille basse de `petit` a sa place fixe.
        ...(bulle.cote && !petit ? { side: bulle.cote } : {}),
        onPopoverRender: (popover) => {
          feuille = popover.wrapper
          replie = false
          const chevron = petit ? boutonReplier(basculerRepli) : null
          poserEntete(popover, bulle, chevron)
          if (chevron && chevronAvaitFocus) queueMicrotask(() => chevron.focus({ preventScroll: true }))
          // driver.js peut rendre la bulle après sa transition : la languette, dès qu'elle existe.
          placerFeuille()
          popover.description.textContent = ''
          const hote = document.createElement('div')
          popover.description.appendChild(hote)
          const r = createRoot(hote)
          racine = r
          r.render(createElement(BulleVisiteContenu, { bulle, rappels, prendreFocus }))
          // ⛔ driver.js mesure la bulle AVANT que React n'y monte le contenu (rendu asynchrone),
          // et place une bulle « sous la cible » par son bord BAS : en grandissant ensuite, elle
          // remontait sur la cible et interceptait le clic demandé (vu en E2E). On replace donc
          // la bulle à chaque changement de taille du contenu, et à la fin de la transition
          // (`onHighlighted`) : avant elle, `refresh()` est sans effet.
          if (typeof ResizeObserver !== 'undefined') {
            taille?.disconnect()
            taille = new ResizeObserver(() => {
              instance?.refresh()
              placerFeuille()
            })
            taille.observe(hote)
          }
        },
      },
    }))
    suivre(cible)
    bulleAffichee = bulle
    ecouterEtiquette()
    // Une étiquette déjà ouverte quand la bulle arrive : la languette d'emblée.
    surEtiquette()
  }

  // Arrivé : une courte pause, le contour, puis la bulle ; sous mouvement réduit, sans attendre (D9-5).
  const arriver = (cible: Element) => {
    const bulle = () => {
      const r = enRoute
      if (!r) return
      enRoute = null
      jeton = null
      poserBulle(r.bulle, cible, r.rappels, r.prendreFocus, null)
    }
    const contour = () => {
      if (!enRoute) return
      poserContour(cible, !mouvementReduit)
      if (mouvementReduit) bulle()
      else plusTard(DELAI_BULLE_APRES_CONTOUR_MS, bulle)
    }
    if (mouvementReduit) contour()
    else plusTard(PAUSE_APRES_TRAJET_MS, contour)
  }

  return {
    afficher(bulle, cible, rappels) {
      // En route vers cette même cible (relance, rappels neufs) : le trajet continue, l'arrivée
      // montrera cette bulle-ci.
      if (enRoute && bulle.etapeId === etapeAffichee && cible === cibleAffichee) {
        enRoute = { ...enRoute, bulle, rappels }
        return
      }
      const precedente = cibleAffichee
      const nouvelleEtape = bulle.etapeId !== etapeAffichee
      const defiler = nouvelleEtape || cible !== cibleAffichee
      // Une étape neuve prend le focus, même si son trajet change de cible en route.
      const prendreFocus = nouvelleEtape || (enRoute?.prendreFocus ?? false)
      // D13-4 : les ancres à amener à l'écran avec la cible ; une ancre absente est ignorée.
      const cadre = cible ? (bulle.cadre ?? []).flatMap((sel) => cible.ownerDocument.querySelector(sel) ?? []) : []
      // D9-3 : cible déjà visible (son cadre compris), ni trajet ni pause.
      const trajet = cible !== null && defiler && !sansTrajet(cible, { etroit: petit, cadre })
      // ⛔ Une étape neuve part d'une instance neuve : driver.js animerait sinon le halo et la bulle
      // depuis la cible de l'étape d'avant, souvent retirée du DOM au clic (rectangle nul en 0,0) ;
      // une bulle sans cible finissait collée en haut à gauche (répétition de la V2, 2026-10-18).
      // Un trajet aussi : bulle et contour s'effacent avant que la page ne bouge (D9-2).
      if (nouvelleEtape || trajet || enRoute) fermer()
      else demonter()
      etapeAffichee = bulle.etapeId
      cibleAffichee = cible
      if (!trajet || !cible) {
        if (precedente !== cible) retirerContour(precedente)
        // Le contour, puis la bulle (D9-2). Un réaffichage de la même cible (relance) ne relance
        // pas la pulsation : l'attribut reste en place.
        if (cible && defiler) poserContour(cible, !mouvementReduit)
        poserBulle(bulle, cible, rappels, prendreFocus, precedente)
        return
      }
      enRoute = { bulle, rappels, prendreFocus }
      const j = new AbortController()
      jeton = j
      void defilerVers(cible, { etroit: petit, mouvementReduit, signal: j.signal, cadre }).then(() => {
        if (!j.signal.aborted) arriver(cible)
      })
    },
    masquer: fermer,
    detruire: fermer,
  }
}
