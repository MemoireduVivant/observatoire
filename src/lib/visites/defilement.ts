// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Le défilement guidé dans une liste virtualisée, story `backlog-visites-6-v2-herpeto` (D6-5).
 *
 * La liste de `/especes` ne monte que les cartes proches de la fenêtre (`Zone5Especes`,
 * `@tanstack/react-virtual`). Une carte plus bas n'existe pas dans le DOM : sans défilement, son
 * ancre ne serait jamais trouvée et la bulle s'afficherait centrée, « élément introuvable ».
 *
 * La recherche DESCEND la liste, une fenêtre à la fois, jusqu'à voir l'ancre ou le bas de la liste.
 * Elle ne vise pas un rang (« la 4ᵉ carte ») : si l'ordre change après un import, l'espèce est
 * trouvée quand même. Chaque pas passe par l'animateur du trajet (`defilementDoux.ts`, story
 * `backlog-visites-9-trajet`, D9-7) : une seule vitesse dans toute la visite. La page amène
 * d'abord la liste à l'écran, la liste défile ensuite. Le visiteur reprend la main (molette,
 * doigt) : la recherche s'arrête, l'attente de la cible continue.
 *
 * ⛔ DOM seulement, ni React ni store. La liste n'est jamais modifiée, seulement défilée.
 */
import { attendreAncre, trouverAncreVisible } from './attentes'
import { DELAI_ANCRE_MS } from './constantes'
import { animerDefilement, defilerVers, type OptionsTrajet } from './defilementDoux'
import type { AncreVisite } from './types'

/** Au plus ce nombre de fenêtres : une liste de plusieurs milliers d'espèces ne se parcourt pas. */
const PAS_MAX = 60
/** La part de la fenêtre parcourue à chaque pas : un recouvrement, pour ne sauter aucune carte. */
const PART_DU_PAS = 0.8

/** Le premier ancêtre (ou l'élément) qui défile : son contenu dépasse sa hauteur. */
export function conteneurDefilant(el: Element): Element | null {
  for (let n: Element | null = el; n; n = n.parentElement) {
    if (n.scrollHeight > n.clientHeight + 1) return n
  }
  return null
}

const imageSuivante = (rappel: () => void) => {
  requestAnimationFrame(() => requestAnimationFrame(rappel))
}

/**
 * Fait défiler la liste `liste` jusqu'à ce que l'ancre (`ancre`, `cle`) soit montée. Rend
 * l'élément, ou `null` (liste absente après `delaiMs`, bas atteint, annulation).
 *
 * `image` : attend que la liste ait rendu le pas (deux images par défaut ; injectable en test).
 * `etroit`, `mouvementReduit`, `horloge` : ceux du trajet (`OptionsTrajet`).
 */
export function defilerJusquA(
  cherche: { liste: AncreVisite; ancre: AncreVisite; cle?: string },
  options: {
    delaiMs?: number
    image?: (rappel: () => void) => void
    document?: Document
  } & Pick<OptionsTrajet, 'etroit' | 'mouvementReduit' | 'horloge'> = {},
): { promesse: Promise<Element | null>; annuler: () => void } {
  const doc = options.document ?? document
  const image = options.image ?? imageSuivante
  let annule = false
  const jeton = new AbortController()
  const trajet: OptionsTrajet = {
    etroit: options.etroit,
    mouvementReduit: options.mouvementReduit,
    horloge: options.horloge,
    signal: jeton.signal,
  }
  // Interrompu par le visiteur ou annulé : la recherche s'arrête là.
  const defiler = (conteneur: Element, vers: number) => animerDefilement(conteneur, vers, trajet)
  const attente = attendreAncre(cherche.liste, { delaiMs: options.delaiMs ?? DELAI_ANCRE_MS, document: doc })
  const trouver = () => trouverAncreVisible(doc, cherche.ancre, cherche.cle)
  const pause = () => new Promise<void>((resolve) => image(resolve))

  const promesse = (async (): Promise<Element | null> => {
    const liste = await attente.promesse
    if (annule || !liste) return null
    const deja = trouver()
    if (deja) return deja
    const conteneur = conteneurDefilant(liste)
    if (!conteneur) return null
    // La fenêtre d'abord : le visiteur voit la liste défiler (D9-7).
    if (conteneur !== (doc.scrollingElement ?? doc.documentElement)) {
      await defilerVers(conteneur, trajet)
      if (annule) return null
    }
    // L'espèce peut être au-dessus de la fenêtre : la recherche repart du haut.
    if (conteneur.scrollTop > 0) {
      if (!(await defiler(conteneur, 0))) return null
      await pause()
      if (annule) return null
      const enHaut = trouver()
      if (enHaut) return enHaut
    }
    for (let pas = 0; pas < PAS_MAX; pas++) {
      if (conteneur.scrollTop + conteneur.clientHeight >= conteneur.scrollHeight - 1) return null
      if (!(await defiler(conteneur, conteneur.scrollTop + Math.max(1, conteneur.clientHeight * PART_DU_PAS)))) return null
      await pause()
      if (annule) return null
      const el = trouver()
      if (el) return el
    }
    return null
  })()

  return {
    promesse,
    annuler: () => {
      annule = true
      jeton.abort()
      attente.annuler()
    },
  }
}
