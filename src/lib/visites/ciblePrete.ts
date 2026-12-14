// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * La cible est-elle chargée ? Story `backlog-visites-13-retours-2026-10-29` (retours du 2026-10-30).
 *
 * Une ancre existe parfois avant ce qu'elle montre : sur la page d'un territoire, la grille est
 * montée dès les données arrivées, mais chaque graphique télécharge encore son code (import
 * dynamique) puis s'anime. Une bulle posée à cet instant pointe un cadre vide, et le visiteur croit
 * à une anomalie. Règle, pour toutes les étapes : la bulle n'arrive qu'une fois la cible prête.
 *
 * Prête : ni la cible ni ses cadres (`EtapeBulle.cadrer`) ne portent de chargement déclaré
 * (`aria-busy="true"`, sur eux ou dedans), et leur contenu est resté calme `calmeMs` (le dessin et
 * son animation sont finis). Au plafond `maxMs`, prête quand même : un chargement qui ne finit
 * jamais ne bloque pas la visite.
 *
 * ⛔ DOM seulement. Un composant qui charge dans une zone qu'une visite peut viser le déclare par
 * `aria-busy="true"` (graphiques du territoire : `ZoneDashboards.tsx`) ; le moteur ne connaît aucun
 * composant.
 */

export type IssuePrete = 'prete' | 'plafond'

const CHARGEMENT = '[aria-busy="true"]'

function charge(el: Element): boolean {
  return el.matches(CHARGEMENT) || el.querySelector(CHARGEMENT) !== null
}

export function attendreCiblePrete(
  elements: readonly Element[],
  options: { calmeMs: number; maxMs: number },
): { promesse: Promise<IssuePrete>; annuler: () => void } {
  let fini = false
  let calme: ReturnType<typeof setTimeout> | null = null
  let plafond: ReturnType<typeof setTimeout> | null = null
  let observateur: MutationObserver | null = null
  let resoudre: (issue: IssuePrete) => void = () => {}
  const promesse = new Promise<IssuePrete>((r) => {
    resoudre = r
  })

  function arreter() {
    fini = true
    if (calme) clearTimeout(calme)
    if (plafond) clearTimeout(plafond)
    calme = null
    plafond = null
    observateur?.disconnect()
    observateur = null
  }
  function conclure(issue: IssuePrete) {
    if (fini) return
    arreter()
    resoudre(issue)
  }
  /** Chaque changement relance la période de calme ; elle ne court que hors chargement. */
  function relancer() {
    if (fini) return
    if (calme) clearTimeout(calme)
    calme = null
    if (elements.some(charge)) return
    calme = setTimeout(() => conclure('prete'), options.calmeMs)
  }

  plafond = setTimeout(() => conclure('plafond'), options.maxMs)
  if (typeof MutationObserver !== 'undefined') {
    observateur = new MutationObserver(relancer)
    for (const el of elements) {
      observateur.observe(el, { childList: true, subtree: true, attributes: true, characterData: true })
    }
  }
  relancer()

  return { promesse, annuler: arreter }
}
