// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Modèle pop'ups éditoriales multi-surface (story 12-5).
 *
 * Une pop'up éditoriale cible une ou plusieurs SURFACES publiques
 * (`territoire`, `espece`). Le modèle est logé dans la clé
 * `admin_config['editorial']` existante (extension douce D-s1) : le tableau
 * `popups[]` s'ajoute aux champs legacy `welcome`/`welcome_title`/`welcome_image`
 * sans les écraser.
 *
 * Forme gelée §2.5 : `popups: [{ content, surfaces: ['territoire','espece'], … }]`.
 * Le `…` laisse la place à `title`, `image` et `enabled` (on/off sans perte de
 * contenu, AC2) — extension dans l'esprit du modèle, jamais une combinatoire.
 *
 * « Référence, pas copie » (D-s3, AC3) : une pop'up COMMUNE aux deux mondes est
 * UNE seule entrée portant `surfaces: ['territoire','espece']` — jamais deux
 * entrées synchronisées qui divergeraient. Deux pop'ups DIFFÉRENTES = deux
 * entrées mono-surface (cas « 2 pop'ups simultanées » d'AC1).
 *
 * Migration douce (D-s2, AC4 / INV-E) : une config legacy (sans `popups`) est
 * INTERPRÉTÉE à la lecture comme `[{ ...welcome*, surfaces: ['territoire'] }]`,
 * sans réécriture en base tant que l'admin ne resauvegarde pas (zéro resaisie,
 * rendu territoire identique).
 *
 * Module **pur** (aucune dépendance DB) — réutilisé côté serveur (résolution) et
 * côté admin (dérivation des 2 blocs + construction du payload).
 */

export const EDITORIAL_SURFACES = ['territoire', 'espece'] as const
export type EditorialSurface = (typeof EDITORIAL_SURFACES)[number]

/** Contenu affichable d'une pop'up éditoriale (titre + texte + image 16:9). */
export interface EditorialPopupContent {
  title?: string
  content: string
  image?: string
}

/** Entrée pop'up : un contenu + les surfaces qu'il cible (+ on/off optionnel). */
export interface EditorialPopup extends EditorialPopupContent {
  surfaces: EditorialSurface[]
  /**
   * On/off (AC2). `false` ⇒ pop'up configurée mais MASQUÉE (le contenu est
   * préservé). Absent/`true` ⇒ active (défaut rétrocompat : une config legacy
   * sans ce champ reste affichée selon la règle de contenu).
   */
  enabled?: boolean
}

/** Sous-ensemble de `editorial` lu par le résolveur (champs legacy + `popups`). */
export interface EditorialLike {
  welcome?: string
  welcome_title?: string
  welcome_image?: string
  popups?: EditorialPopup[]
}

/** Extrait le contenu d'une entrée (sans les surfaces ni le flag on/off). */
function pickContent(p: EditorialPopup): EditorialPopupContent {
  return { title: p.title, content: p.content, image: p.image }
}

/** Une pop'up est affichable si activée ET porteuse de texte ou d'image. */
function isDisplayable(p: EditorialPopup): boolean {
  if (p.enabled === false) return false
  return Boolean(p.content) || Boolean(p.image)
}

/**
 * Normalise `editorial` → liste de pop'ups (migration douce lazy D-s2).
 * - `popups` présent (tableau) → renvoyé tel quel (source de vérité).
 * - Sinon (legacy) → UNE entrée `territoire` dérivée des champs `welcome*`.
 */
export function resolveEditorialPopups(
  editorial: EditorialLike | null | undefined,
): EditorialPopup[] {
  if (!editorial) return []
  if (Array.isArray(editorial.popups)) return editorial.popups
  return [
    {
      title: editorial.welcome_title,
      content: editorial.welcome ?? '',
      image: editorial.welcome_image,
      surfaces: ['territoire'],
    },
  ]
}

/**
 * Contenu de la pop'up à afficher sur une `surface`, ou `null` si aucune.
 *
 * Règle d'affichage (miroir EXACT du comportement actuel HomePageClient) : une
 * pop'up ne s'affiche que si elle est activée ET a du texte OU une image — une
 * entrée vide ou désactivée ne déclenche aucune modale.
 */
export function popupForSurface(
  editorial: EditorialLike | null | undefined,
  surface: EditorialSurface,
): EditorialPopupContent | null {
  const match = resolveEditorialPopups(editorial).find((p) =>
    p.surfaces.includes(surface),
  )
  if (!match || !isDisplayable(match)) return null
  return pickContent(match)
}

/** Bloc d'édition admin d'une surface (contenu + on/off). */
export interface EditorialPopupEditBlock extends EditorialPopupContent {
  enabled: boolean
}

/** État d'édition admin dérivé du modèle (2 blocs par surface + case « même contenu »). */
export interface EditorialPopupsEditState {
  territoire: EditorialPopupEditBlock
  espece: EditorialPopupEditBlock
  /** `true` ⇒ une seule entrée à deux surfaces (référence, pas copie). */
  sameContent: boolean
}

const emptyBlock = (enabled: boolean): EditorialPopupEditBlock => ({
  enabled,
  title: '',
  content: '',
  image: undefined,
})

function toBlock(p: EditorialPopup): EditorialPopupEditBlock {
  return { enabled: p.enabled !== false, ...pickContent(p) }
}

/**
 * Reverse-mapping modèle → état des 2 blocs admin (AC2/AC4).
 *
 * `sameContent` est vrai quand la pop'up territoire porte AUSSI la surface
 * `espece` (une entrée, deux surfaces). Dans ce cas le bloc espèce reflète le
 * contenu territoire (référence). Sinon chaque bloc lit son entrée mono-surface ;
 * une surface sans entrée démarre désactivée + vide (AC4 : rien sur /especes
 * tant que l'admin n'a pas décidé).
 */
export function deriveEditState(
  editorial: EditorialLike | null | undefined,
): EditorialPopupsEditState {
  const popups = resolveEditorialPopups(editorial)
  const terr = popups.find((p) => p.surfaces.includes('territoire'))
  const esp = popups.find((p) => p.surfaces.includes('espece'))
  const sameContent = Boolean(terr) && Boolean(terr?.surfaces.includes('espece'))

  const territoire = terr ? toBlock(terr) : emptyBlock(false)
  let espece: EditorialPopupEditBlock
  if (sameContent) {
    espece = terr ? toBlock(terr) : emptyBlock(false)
  } else {
    espece = esp ? toBlock(esp) : emptyBlock(false)
  }

  return { territoire, espece, sameContent }
}

/**
 * Forward-mapping état des 2 blocs admin → modèle `popups[]` (AC1/AC3).
 *
 * - `sameContent` ⇒ UNE entrée `['territoire','espece']` (référence, pas copie).
 * - sinon ⇒ deux entrées mono-surface indépendantes (séparation sans perte :
 *   le caller a déjà recopié le contenu territoire vers `espece` au décochage,
 *   D-s3 / AC3).
 *
 * On/off préservé via `enabled` (une entrée désactivée garde son contenu, INV-A).
 */
export function buildPopupsPayload(
  state: EditorialPopupsEditState,
): EditorialPopup[] {
  const { territoire, espece, sameContent } = state
  const entry = (block: EditorialPopupEditBlock, surfaces: EditorialSurface[]): EditorialPopup => ({
    title: block.title,
    content: block.content,
    image: block.image,
    enabled: block.enabled,
    surfaces,
  })
  if (sameContent) {
    return [entry(territoire, ['territoire', 'espece'])]
  }
  return [entry(territoire, ['territoire']), entry(espece, ['espece'])]
}
