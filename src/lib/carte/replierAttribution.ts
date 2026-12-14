// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story backlog-smartphone-1 (D1, D4 à D6) : les crédits d'une carte visiteur naissent repliés
 * derrière le (i), quel que soit le fond, et seule une main du visiteur les déplie.
 *
 * ## Pourquoi
 *
 * En mode compact, MapLibre (5 comme 6.20) monte l'attribution DÉPLIÉE : `_updateCompact` pose
 * `maplibregl-compact` et `maplibregl-compact-show` dès que la mention devient non vide
 * (`attribution_control.ts`), et seul `_updateCompactMinimize`, branché sur `drag`, la replie.
 * Aucune option du contrôle ne change cet état initial.
 *
 * ## Le repli dès l'ouverture : un écart daté aux conditions des fonds
 *
 * - **L'OSMF** (*Attribution Guidelines*) permet de replier « on map interaction » ou « after
 *   five seconds », pourvu que la mention se soit montrée.
 * - **MapTiler** (CG §6.7) demande une mention visible « on any screen or medium ».
 *
 * Le produit replie tout dès l'ouverture, MapTiler, fonds custom et mention des contours du
 * tenant compris, le (i) restant toujours présent. C'est une décision de produit (P1-a, P1-b)
 * qui amende D-M2 ; elle est écrite dans
 * `docs/admin-config/basemaps.md` (« Repli des crédits à l'écran »). ⛔ Ne pas la « réparer »
 * sans nouvelle décision.
 *
 * ## Ce que l'utilitaire publie
 *
 * Il est le SEUL endroit du dépôt qui connaît les classes internes de MapLibre. Il reflète
 * leur état sur le cadre de la carte (le parent `relative` commun à la carte et à ses
 * surcouches) :
 * - `data-attribution="repliee"` ou `"depliee"` ;
 * - `--hauteur-attribution` : du bas du cadre au haut du contrôle d'attribution, marge
 *   comprise. Repliée, c'est le haut du (i) ; dépliée, le haut de la mention, qui monte à
 *   trois ou quatre lignes avec une mention de contours.
 *
 * Les surcouches de bas de carte lisent ces deux valeurs par `src/lib/carte/positionBasDeCarte.ts`,
 * jamais une classe de MapLibre.
 *
 * ## Ce qui ne se fait pas ici
 *
 * ⛔ Le montage du contrôle (`new maplibregl.AttributionControl(`) reste au site d'appel : la
 * garde `attributionGeoCablage.test.ts` y lit `customAttribution` ou la valve. Le déplacer ici
 * la rendrait aveugle à la carte neuve qui oublierait la mention du tenant.
 */

/** Ce que l'utilitaire demande à la carte : un sous-ensemble de `maplibregl.Map`. */
export interface CarteAttribuee {
  on(type: string, ecouteur: (e: any) => void): unknown
  off(type: string, ecouteur: (e: any) => void): unknown
  getContainer(): HTMLElement
}

export interface OptionsAttribution {
  /** Le parent `relative` commun à la carte et à ses surcouches de bas de carte. */
  cadre?: HTMLElement | null
  /**
   * ⛔ Réservé à l'aperçu de fond de l'écran admin Cartes (`ApercuFondCarte.tsx`, D8), dont le
   * rôle est de montrer à l'admin les crédits qu'il saisit. Jamais sur une carte visiteur :
   * garde R8 de `attributionGeoCablage.test.ts`.
   */
  tenirOuverte?: boolean
}

/** Écart entre le haut du contrôle d'attribution et le bas d'une surcouche posée au-dessus. */
export const ECART_ATTRIBUTION_PX = 8

/** Événements après lesquels MapLibre a pu déplier une mention montée vide. */
const ARRIVEES = ['sourcedata', 'styledata'] as const

const DEPLIEE = 'maplibregl-compact-show'
const COMPACTE = 'maplibregl-compact'

/**
 * Replie la mention dès que MapLibre la déplie, reflète son état sur le cadre, et retourne la
 * fonction de nettoyage, à appeler au démontage comme au remontage du contrôle.
 *
 * ⚠️ À appeler JUSTE APRÈS `addControl` : nos écouteurs de `styledata` et `sourcedata` passent
 * alors après ceux du contrôle (MapLibre les appelle dans l'ordre d'enregistrement), et le repli
 * tombe dans l'événement même où MapLibre déplie, avant toute image. Aucune minuterie.
 *
 * ⚠️ UN SEUL repli par montage : une fois l'état initial posé par MapLibre (classe
 * `maplibregl-compact`), plus rien ne replie. Une mention que le visiteur a ouverte au (i)
 * n'est jamais refermée par une arrivée de données ultérieure ni par un `setStyle`.
 */
export function replierAttribution(
  map: CarteAttribuee,
  { cadre = null, tenirOuverte = false }: OptionsAttribution = {},
): () => void {
  const controle = () =>
    map.getContainer().querySelector<HTMLElement>('.maplibregl-ctrl-attrib')

  const mesurer = () => {
    const el = controle()
    if (!cadre) return
    const rect = el?.getBoundingClientRect()
    if (!rect || rect.height === 0) {
      cadre.style.removeProperty('--hauteur-attribution')
      return
    }
    const bordure = parseFloat(getComputedStyle(cadre).borderBottomWidth) || 0
    const bas = cadre.getBoundingClientRect().bottom - bordure
    const hauteur = Math.max(0, Math.ceil(bas - rect.top + ECART_ATTRIBUTION_PX))
    cadre.style.setProperty('--hauteur-attribution', `${hauteur}px`)
  }

  const refleter = () => {
    if (!cadre) return
    const depliee = controle()?.classList.contains(DEPLIEE) ?? false
    cadre.dataset.attribution = depliee ? 'depliee' : 'repliee'
    mesurer()
  }

  // ⚠️ `open` autant que `class` : au tap, `_toggleAttribution` change la classe PENDANT le clic,
  // et le navigateur n'ouvre le `<details>` qu'ensuite (action par défaut du `<summary>`). Lue sur
  // la seule classe, la mesure tombait sur le (i) seul (42 px au lieu de 102 à 360, relevé E2E).
  // La taille du contrôle (retour à la ligne, police chargée) est suivie par `ResizeObserver`.
  const observateur = typeof MutationObserver === 'undefined' ? null : new MutationObserver(refleter)
  const taille = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(mesurer)
  const el = controle()
  if (el) {
    observateur?.observe(el, { attributes: true, attributeFilter: ['class', 'open'] })
    taille?.observe(el)
  }
  map.on('resize', mesurer)

  const nettoyerRepli = tenirOuverte ? tenirAttributionOuverte(map, controle) : replierDesLOuverture(map, controle)
  refleter()

  return () => {
    nettoyerRepli()
    observateur?.disconnect()
    taille?.disconnect()
    map.off('resize', mesurer)
    if (cadre) {
      delete cadre.dataset.attribution
      cadre.style.removeProperty('--hauteur-attribution')
    }
  }
}

/**
 * Le repli unique (D6). Le même geste que MapLibre au `drag` : retirer l'état « montré »,
 * garder le mode compact, donc le (i).
 */
function replierDesLOuverture(map: CarteAttribuee, controle: () => HTMLElement | null): () => void {
  const desabonner = () => { for (const type of ARRIVEES) map.off(type, verifier) }

  function verifier() {
    const el = controle()
    // Mention encore vide : MapLibre n'a pas posé son état initial, on attend la suivante.
    if (!el?.classList.contains(COMPACTE)) return
    el.classList.remove(DEPLIEE)
    desabonner()
  }

  for (const type of ARRIVEES) map.on(type, verifier)
  verifier()
  return desabonner
}

/**
 * Tient ouverte la mention de l'aperçu admin (D8). MapLibre la replie de lui-même à chaque
 * `drag` (`_updateCompactMinimize`) : on relève son état au `dragstart` et on le rétablit au
 * `drag` et au `dragend`. Le `dragend` couvre un ordre d'écouteurs inversé (le nôtre avant
 * celui de MapLibre), qui laisserait sinon la mention repliée à la fin du glisser.
 *
 * ⚠️ L'état est relevé, pas imposé : une mention que l'admin a fermée au (i) reste fermée.
 */
function tenirAttributionOuverte(map: CarteAttribuee, controle: () => HTMLElement | null): () => void {
  let ouverteAuDepart = false

  const relever = () => {
    ouverteAuDepart = controle()?.classList.contains(DEPLIEE) ?? false
  }
  const retablir = () => {
    const el = controle()
    if (ouverteAuDepart && el?.classList.contains(COMPACTE)) el.classList.add(DEPLIEE)
  }

  map.on('dragstart', relever)
  map.on('drag', retablir)
  map.on('dragend', retablir)
  return () => {
    map.off('dragstart', relever)
    map.off('drag', retablir)
    map.off('dragend', retablir)
  }
}
