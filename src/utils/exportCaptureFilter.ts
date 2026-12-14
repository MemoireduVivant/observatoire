// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story `spec-export-png-sans-infobulle` — POINT UNIQUE de vérité du filtrage à la sérialisation
 * PNG. Partagé par les DEUX chemins qui capturent du DOM live (`exportCardCapture.ts` pour le PNG
 * par carte + le ZIP wrappé ; `exportUtils.ts` pour le lot PDF non wrappé) — « improve-once-
 * benefit-both », même doctrine de défork que le menu/PNG d'Epic 19. ⛔ Ne JAMAIS ré-inliner un
 * `filter` sur un site d'appel : le bug reviendrait sur l'autre chemin, en silence.
 *
 * ## Pourquoi ce filtre existe
 *
 * La capture photographie le DOM **live déjà peint** (ADR-19-11, et c'est ce qui ferme le bug du
 * graphe vide), or ce que le survol dessine vit **DANS le conteneur du chart**. Le mode
 * `export-capture` ne joue que sur les marges : il ne masque rien.
 *
 * ## ⛔ PORTÉE : ce filtre ne voit QUE le HTML, jamais l'intérieur d'un `<svg>`
 *
 * `html-to-image` clone les éléments SVG en **profondeur** (`cloneSingleNode` →
 * `node.cloneNode(isSVGElement(node))`), puis `cloneChildren` **retourne immédiatement** sur un
 * SVG : le prédicat n'est JAMAIS appelé sur les descendants d'un `<svg>`. Verrouillé par un test de
 * caractérisation dans `__tests__/exportCaptureFilter.test.tsx`.
 *
 * L'infobulle est filtrable parce qu'elle est un `<div>` **frère** du `<svg>`. Tout ce qui est
 * DANS le graphe ne l'est pas — et c'est une leçon payée en production : le crosshair Nivo (un
 * `<line>` du SVG) a d'abord été « traité » ici, avec un prédicat juste et des tests verts, pendant
 * qu'il restait visible sur l'export d'« Abancourt ». **Le contenu SVG se gate AU RENDU**
 * (`src/lib/charts/hoverDecorations.ts`), jamais ici.
 *
 * ## Deux mécanismes, et il en faut DEUX
 *
 * 1. `data-export-exclude` — marqueur posé sur la RACINE des deux composants d'infobulle partagés
 *    (`ui/ChartTooltipContent`, tous les graphiques qui l'importent ;
 *    `representations/RepresentationTooltip`, les représentations de `/especes`). Deux fichiers
 *    couvrent toutes les infobulles qui passent par eux, sans compte à tenir à jour.
 * 2. Signature de style inline du `TooltipWrapper` Nivo — rattrape les **2** infobulles encore
 *    fait-main (`PieGroupesPresentation`, `EffortRichesseLinePresentation` : elles vivent DANS le
 *    wrapper sans passer par `ChartTooltipContent`) et toute infobulle Nivo future.
 *
 * Le marqueur seul laisserait passer ces deux-là ; la signature seule laisserait passer les
 * représentations `/especes`, dont l'overlay maison est en `z-index:30`, hors signature Nivo.
 *
 * ℹ️ Le marqueur de `RepresentationTooltip` est aujourd'hui **préventif** : les représentations de
 * `/especes` n'exposent encore aucun bouton d'export PNG. Il est posé pour que le jour où elles en
 * auront un, le bug ne renaisse pas — pas parce qu'il corrige quelque chose de visible aujourd'hui.
 *
 * ⚠️ Styles **INLINE** (`el.style`), jamais `getComputedStyle` : c'est ce que Nivo écrit et ce que
 * `html-to-image` lit au clonage, et c'est la seule chose observable en jsdom.
 */

/**
 * Marqueur d'exclusion. Posé sur la RACINE d'un composant d'infobulle, jamais sur ses appelants.
 *
 * ⚠️ Type `data-${string}` VOLONTAIRE, pas un `string` nu : les composants posent ce marqueur par
 * spread de clé calculée (`{...{ [EXPORT_EXCLUDE_ATTR]: '' }}`), qui échappe au contrôle des props
 * JSX, et les tests l'interrogent via cette MÊME constante. Renommée en `'exportExclude'`, elle
 * cesserait d'être un attribut DOM valide, React ne le rendrait plus — et rien ne rougirait, ni la
 * compilation, ni les tests. Le type ferme cette porte à la compilation, gratuitement.
 */
export const EXPORT_EXCLUDE_ATTR: `data-${string}` = 'data-export-exclude'

const ELEMENT_NODE = 1

/**
 * Signature du `TooltipWrapper` de `@nivo/tooltip` :
 * `{ pointerEvents:'none', position:'absolute', zIndex:10, top:0, left:0 }`.
 *
 * ⚠️ Les TROIS styles sont exigés ENSEMBLE. Pris isolément chacun est banal dans un graphique
 * (labels non cliquables, couches positionnées) — un prédicat en OU découperait des pans du chart
 * hors du PNG. Le triplet complet n'a aucune collision dans `src/components` (vérifié à l'écriture).
 */
function hasNivoTooltipWrapperSignature(el: HTMLElement): boolean {
  const style = el.style
  if (!style) return false
  return (
    style.position === 'absolute' &&
    style.pointerEvents === 'none' &&
    style.zIndex === '10'
  )
}

/**
 * Narrowing défensif : `html-to-image` traverse aussi les nœuds texte et commentaire, qui n'ont
 * ni `style` ni `hasAttribute`. Test sur `nodeType` plutôt que `instanceof Element` — le prédicat
 * reste ainsi valide **cross-realm** (un nœud venant d'un autre document ou d'une iframe échoue à
 * `instanceof` alors que son `nodeType` dit vrai).
 */
function asElement(node: unknown): HTMLElement | null {
  if (!node || typeof node !== 'object') return null
  const candidate = node as Partial<Node> & Partial<HTMLElement>
  if (candidate.nodeType !== ELEMENT_NODE) return null
  return typeof candidate.hasAttribute === 'function' ? (candidate as HTMLElement) : null
}

/** `true` si ce nœud est une infobulle et ne doit PAS figurer dans le PNG exporté. */
export function isExcludedFromExportCapture(node: unknown): boolean {
  const el = asElement(node)
  if (!el) return false
  if (el.hasAttribute(EXPORT_EXCLUDE_ATTR)) return true
  return hasNivoTooltipWrapperSignature(el)
}

/**
 * Prédicat à passer tel quel en option `filter` de `toPng`.
 *
 * ⚠️ Sémantique **INVERSE** de `isExcludedFromExportCapture` : `html-to-image` CONSERVE le nœud
 * quand le filtre rend `true`. Il n'applique pas le filtre au nœud racine, et un nœud rejeté fait
 * sauter TOUT son sous-arbre — marquer la racine de l'infobulle suffit donc : son `TooltipWrapper`
 * parent reste dans le PNG, mais vide, donc invisible.
 */
export const exportCaptureFilter = (node: HTMLElement): boolean =>
  !isExcludedFromExportCapture(node)
