// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * La cible d'une étape, choisie EN DIRECT selon ce que le visiteur peut atteindre. Story
 * `backlog-visites-5-v1-pnr` (répétition AC5, AC6).
 *
 * La répétition sur téléphone l'a montré : une cible peut exister et rester inatteignable. La
 * feuille des filtres reste ouverte après le choix d'un groupe, et le lien de l'étape suivante est
 * derrière elle ; ou la cible vit dans un tiroir encore fermé. Une bulle collée à un élément caché
 * laisse le visiteur sans geste possible. Les règles, dans l'ordre :
 *
 * 1. la cible (ancre de l'étape) visible, qu'aucune modale ne recouvre : **la cible** ;
 * 2. la cible visible mais derrière une modale ouverte : **le contrôle qui ferme cette modale**
 *    (`data-tour-fermer`, posé une fois pour toutes dans `EnteteFeuille`), ou une bulle centrée s'il
 *    n'en a pas ;
 * 3. la cible absente, gabarit étroit : **l'ouvreur** (`ancrePetit`) qui y donne accès ;
 * 4. sinon : **rien**, et l'orchestrateur garde la bulle où elle est (le visiteur est en chemin,
 *    dans l'écran de choix d'une feuille par exemple). ⚠️ Sauf à l'ENTRÉE d'une étape
 *    (`fermerDevantOuvreur`, story `backlog-visites-6-v2-herpeto`) : l'ouvreur recouvert fait
 *    désigner ce qui ferme la modale. Le visiteur n'est pas en chemin vers cette étape, c'est la
 *    précédente qui l'a laissé là (V2 sur téléphone : l'écran des catégories de la Liste rouge
 *    reste ouvert après 2.2, et la liste des espèces de 2.3 est derrière).
 *
 * « Modale » au sens d'ARIA : `[role="dialog"][aria-modal="true"]` visible. Par définition, ce qui
 * est hors d'elle est inaccessible tant qu'elle est ouverte : aucun marqueur propre aux visites
 * n'est nécessaire pour la détecter. La bulle et la carte de la visite n'en sont jamais une.
 *
 * ⛔ Pas de React, pas de store : DOM seulement. L'orchestrateur la réévalue à chaque changement.
 */
import type { EtapeBulle } from './types'
import { CLASSE_RACINE_BULLE } from './constantes'
import { estVisible, trouverAncreVisible } from './attentes'

/** Marqueur d'un contrôle qui ferme une feuille ou en sort (« ✕ », « ← Retour »). */
export const ATTR_FERMER = 'data-tour-fermer'
/** Marqueur de la carte plein écran de la visite (`CarteVisite`) : jamais une modale de la page. */
export const ATTR_CARTE_VISITE = 'data-visite-carte'

export type RaisonCible = 'cible' | 'ouvreur' | 'fermer'

export interface ChoixCible {
  raison: RaisonCible
  /** `null` seulement pour « fermer » : une modale sans contrôle marqué, bulle centrée. */
  el: Element | null
}

/** L'interface de la visite elle-même, jamais un obstacle ni une modale de la page. */
const SELECTEUR_VISITE = `.${CLASSE_RACINE_BULLE}, .driver-popover, .driver-overlay, [${ATTR_CARTE_VISITE}]`

/** La modale ouverte qui recouvre `el` (elle ne le contient pas), ou `null`. */
export function modaleCouvrante(doc: Document, el: Element): Element | null {
  for (const m of doc.querySelectorAll('[role="dialog"][aria-modal="true"]')) {
    if (m.closest(SELECTEUR_VISITE)) continue
    if (m.contains(el) || !estVisible(m)) continue
    return m
  }
  return null
}

/**
 * Le visiteur peut-il toucher `el` ? Le premier élément sous son centre (hors interface de la visite)
 * doit être lui ou un de ses enfants. Sans `elementsFromPoint` (jsdom), on ne sait pas : oui.
 */
export function atteignable(el: Element): boolean {
  const doc = el.ownerDocument
  if (typeof doc.elementsFromPoint !== 'function') return true
  const r = el.getBoundingClientRect()
  for (const touche of doc.elementsFromPoint(r.left + r.width / 2, r.top + r.height / 2)) {
    if (touche.closest(SELECTEUR_VISITE)) continue
    return el === touche || el.contains(touche)
  }
  return false
}

function fermeture(modale: Element, peutToucher: (el: Element) => boolean): Element | null {
  const candidats = [...modale.querySelectorAll(`[${ATTR_FERMER}]`)].filter(estVisible)
  // Un écran de choix couvre le « ✕ » de la feuille : c'est son « Retour » qu'on peut toucher.
  return candidats.find(peutToucher) ?? candidats.at(-1) ?? null
}

/** Le choix de cible de l'étape, ou `null` si rien n'est atteignable maintenant. */
export function choisirCible(
  doc: Document,
  etape: EtapeBulle,
  etroit: boolean,
  peutToucher: (el: Element) => boolean = atteignable,
  options: { fermerDevantOuvreur?: boolean } = {},
): ChoixCible | null {
  // Une bulle sans ancre est centrée par nature (D6-4) : rien à désigner.
  if (etape.ancre === undefined) return null
  // L'étape attend un clic sur sa propre ancre, et le gabarit étroit a reporté ce clic sur l'ouvreur
  // (`etapeSelonGabarit`) : le geste demandé EST d'ouvrir. L'ouvreur tient lieu de cible.
  const a = etape.attente
  const clicSurLaCible = 'ancre' in a && a.ancre === etape.ancre && a.cle === etape.cle
  if (etroit && etape.ancrePetit && clicSurLaCible) {
    const ouvreur = trouverAncreVisible(doc, etape.ancrePetit.ancre, etape.ancrePetit.cle)
    if (!ouvreur) return null
    const modale = modaleCouvrante(doc, ouvreur)
    return modale ? { raison: 'fermer', el: fermeture(modale, peutToucher) } : { raison: 'ouvreur', el: ouvreur }
  }
  const principal = trouverAncreVisible(doc, etape.ancre, etape.cle)
  if (principal) {
    const modale = modaleCouvrante(doc, principal)
    return modale ? { raison: 'fermer', el: fermeture(modale, peutToucher) } : { raison: 'cible', el: principal }
  }
  if (etroit && etape.ancrePetit) {
    const ouvreur = trouverAncreVisible(doc, etape.ancrePetit.ancre, etape.ancrePetit.cle)
    if (ouvreur) {
      const modale = modaleCouvrante(doc, ouvreur)
      if (!modale) return { raison: 'ouvreur', el: ouvreur }
      if (options.fermerDevantOuvreur) return { raison: 'fermer', el: fermeture(modale, peutToucher) }
    }
  }
  return null
}

/** Deux choix désignent-ils la même chose ? (raison ET élément) */
export function memeChoix(a: ChoixCible | null, b: ChoixCible | null): boolean {
  return a === b || (a !== null && b !== null && a.raison === b.raison && a.el === b.el)
}

/** Les attributs dont un changement peut déplacer la cible (ouverture d'une feuille, d'un tiroir). */
export const ATTRIBUTS_OBSERVES = [
  'data-tour', 'data-tour-cle', 'class', 'style', 'hidden', 'inert', 'aria-hidden', 'aria-modal', 'role', 'open',
]

/**
 * Attend un choix non nul, au plus `delaiMs` (`Infinity` : sans échéance). Rend `null` à l'échéance
 * ou à l'annulation : l'étape s'affiche alors centrée.
 */
export function attendreCible(
  choisir: () => ChoixCible | null,
  options: { delaiMs: number; document?: Document },
): { promesse: Promise<ChoixCible | null>; annuler: () => void } {
  const doc = options.document ?? document
  const deja = choisir()
  if (deja) return { promesse: Promise.resolve(deja), annuler: () => {} }

  let finir: (c: ChoixCible | null) => void = () => {}
  const promesse = new Promise<ChoixCible | null>((resolve) => {
    finir = resolve
  })
  let fini = false
  const observateur = new MutationObserver(() => {
    const c = choisir()
    if (c) conclure(c)
  })
  // ⚠️ Jamais un « très grand nombre » : au-delà de 2³¹ - 1 ms, `setTimeout` déborde.
  const minuterie = Number.isFinite(options.delaiMs) ? setTimeout(() => conclure(null), options.delaiMs) : undefined
  function conclure(c: ChoixCible | null) {
    if (fini) return
    fini = true
    observateur.disconnect()
    if (minuterie !== undefined) clearTimeout(minuterie)
    finir(c)
  }
  observateur.observe(doc.documentElement, {
    childList: true,
    subtree: true,
    attributes: true,
    attributeFilter: ATTRIBUTS_OBSERVES,
  })
  return { promesse, annuler: () => conclure(null) }
}
