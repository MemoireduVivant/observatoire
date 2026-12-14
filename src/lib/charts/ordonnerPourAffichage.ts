// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * L'ordre d'affichage des graphiques d'une page, territoire comme fiche : **une** fonction pure qui
 * transforme `statsOrder` (ce que le visiteur a allumé) en groupes ordonnés, un par section du
 * layout (story `backlog-sommaire-6-ordonner-pour-affichage`, décision D-S7).
 *
 * Module feuille : ni `'use client'`, ni React, ni store, ni `pool`, ni registre. Les types de blocs
 * viennent du noyau `layout_config` (story 4), la largeur est injectée (`getWidth`), le face-à-face
 * est la primitive `insertStatIntoOrder`, jamais une troisième implémentation.
 *
 * ## Contrats qui coûtent cher si on les inverse
 *
 * 1. **Le store ne replie jamais, l'affichage replie** (R6-5, option c). Le repli du store est
 *    global : il fait dépendre l'ordre d'une section de la parité des `half` d'une autre, et il
 *    n'est pas inversible. Dès que l'affichage découpe en groupes, le seul repli correct est celui
 *    qui voit le groupe. La bascule du store (qui replie encore aujourd'hui) est faite par la story
 *    11b, dans un commit à part, en même temps que le rendu.
 * 2. **Repli global en mode sommaire et sans section ; par groupe en mode page ; jamais global
 *    puis découpé.** Un repli global suivi d'un découpage ferait remonter un `half` de la section B
 *    devant un `full` cliqué avant lui, à cause d'un `half` orphelin de la section A.
 * 3. **Aucune écriture.** La fonction ne rend qu'une vue : `statsOrder` et `?stats=` sont
 *    identiques dans tous les modes (`titres` × `ordre`). Aucun store qui écrit dans l'état ne
 *    l'importe pour « resynchroniser » `statsOrder` depuis les groupes (R6-12).
 * 4. **« Section vide » ne se lit jamais sur `cles.length === 0`.** Un graphique allumé mais sans
 *    données est retiré avant l'appel et donne aussi `cles: []`. Une section est vide quand aucun
 *    de ses membres n'est allumé dans `visibleStats`.
 * 5. **Ajouter une section, même vide, change l'ordre de la racine** (R6-13) : sans section, repli
 *    global de `statsOrder` ; avec une section, mode page, segments de racine repliés chacun.
 *
 * ## Ordre de composition au site d'appel (R6-11)
 *
 * `statsOrder` ; retrait des clés écartées faute de données ; `ordonnerPourAffichage` ;
 * disponibilité de section (story 7) sur la SORTIE, jamais sur les `blocs` (retirer une section des
 * `blocs` fusionnerait deux segments de racine) ; largeur par groupe au rendu
 * (`ficheGetColSpan(groupe.cles, key)`). Appel dans un `useMemo` à dépendances stables, jamais dans
 * un sélecteur Zustand qui construirait les groupes (R6-10).
 *
 * ## Coût (R6-9)
 *
 * Une passe sur les `blocs` (segments, membres, première occurrence) ; `visibles` et `rang` de
 * `statsOrder` en `Set` et `Map`. Le repli est quadratique par groupe (`insertStatIntoOrder`
 * recompte les `half` à chaque insertion), borné par le catalogue d'un monde (quelques dizaines de
 * clés). Un `getWidth` en O(1) est recommandé au site d'appel (une `Map` de largeurs construite une
 * fois, plutôt qu'un `find` dans le registre).
 *
 * ## Typage de `K`
 *
 * Les `cles` viennent de `statsOrder`, donc sont des `K`. Les `membres` d'un groupe peuvent porter
 * des clés du layout absentes de `statsOrder` : leur typage `K` repose sur la validation du layout
 * par le catalogue du monde (story 4). Ce rétrécissement est fait en UN endroit : `commeCles`.
 */
import type { Bloc, BlocContenu, BlocSection } from '@/lib/layoutConfig'
import { insertStatIntoOrder } from '@/store/reducers/filterReducer'

/** Le mode composé au site d'appel. La fiche passe `{ titres: titresEffectifs(presentation), ordre: 'admin' }`. */
export interface ModeAffichage {
  readonly titres: 'page' | 'sommaire'
  readonly ordre: 'admin' | 'visiteur'
}

export interface GroupeAffiche<K extends string> {
  /** Stable : `section.id`, `racine:<première clé retenue du segment>`, ou `racine:fin`. */
  readonly id: string
  /** Le bloc résolu lui-même (description, couleur, disponibilité) ; `null` pour un groupe de racine. */
  readonly section: BlocSection | null
  /** SEULE source de l'ordre du groupe, replié. */
  readonly items: readonly BlocContenu[]
  /** Dérivé : `items.map(i => i.cle)`. */
  readonly cles: readonly K[]
  /** Appartenance au layout, jamais ce que la page peut rendre. `cles ⊆ membres`. */
  readonly membres: readonly K[]
}

/** Le groupe des clés de `statsOrder` absentes du layout, en fin de page. */
export const ID_RACINE_FIN = 'racine:fin'

type Largeur = 'half' | 'full' | undefined

/** Un groupe avant la visibilité : la section (ou `null`) et ses clés retenues, dans l'ordre du layout. */
interface Segment {
  readonly section: BlocSection | null
  readonly membres: string[]
}

/** Le seul rétrécissement `string` vers `K` du module (voir l'en-tête, « Typage de `K` »). */
const commeCles = <K extends string>(cles: readonly string[]): readonly K[] => cles as readonly K[]

export function ordonnerPourAffichage<K extends string>(
  statsOrder: readonly K[],
  blocs: readonly Bloc[],
  mode: ModeAffichage,
  getWidth: (k: K) => Largeur,
): readonly GroupeAffiche<K>[] {
  // Une largeur inconnue se lit `full` : la primitive ne traite que `'half'`.
  const replier = (ks: readonly K[]): K[] => ks.reduce<K[]>((acc, k) => insertStatIntoOrder(acc, k, getWidth), [])

  // Une passe sur les blocs : segments de racine, sections, première occurrence gagnante.
  const vus = new Set<string>()
  const blocDe = new Map<string, BlocContenu>()
  const segments: Segment[] = []
  let racine: Segment | null = null
  let aUneSection = false
  const retenir = (bloc: BlocContenu, dans: Segment) => {
    if (bloc.type !== 'stat' || vus.has(bloc.cle)) return
    vus.add(bloc.cle)
    blocDe.set(bloc.cle, bloc)
    dans.membres.push(bloc.cle)
  }
  for (const bloc of blocs) {
    if (bloc.type === 'stat') {
      if (racine === null) {
        racine = { section: null, membres: [] }
        segments.push(racine)
      }
      retenir(bloc, racine)
    } else if (bloc.type === 'section') {
      aUneSection = true
      racine = null
      const s: Segment = { section: bloc, membres: [] }
      segments.push(s)
      bloc.blocs.forEach((b) => retenir(b, s))
    }
    // Un bloc d'un type inconnu est ignoré, sans couper le segment de racine en cours.
  }

  const horsLayout = statsOrder.filter((k) => !vus.has(k))
  const grouper = (id: string, section: BlocSection | null, cles: readonly K[], membres: readonly K[]): GroupeAffiche<K> => ({
    id,
    section,
    items: cles.map((k) => blocDe.get(k) ?? { type: 'stat', cle: k }),
    cles,
    membres,
  })

  // Mode sommaire, ou aucune section : un groupe unique, repli global.
  if (mode.titres === 'sommaire' || !aUneSection) {
    const aplati = segments.flatMap((s) => s.membres)
    const id = aplati.length > 0 ? `racine:${aplati[0]}` : ID_RACINE_FIN
    return [grouper(id, null, replier(statsOrder), [...commeCles<K>(aplati), ...horsLayout])]
  }

  // Mode page : un groupe par section, et par segment de racine qui a au moins un membre.
  const visibles = new Set<string>(statsOrder)
  const rang = new Map<string, number>(statsOrder.map((k, i) => [k, i]))
  const groupes: GroupeAffiche<K>[] = []
  for (const { section, membres } of segments) {
    // Un segment de racine sans membre (toutes ses clés vues plus haut) n'a rien à rallumer.
    if (section === null && membres.length === 0) continue
    const contenu = commeCles<K>(membres.filter((k) => visibles.has(k)))
    const ordonne = mode.ordre === 'visiteur' ? [...contenu].sort((a, b) => rang.get(a)! - rang.get(b)!) : contenu
    // Un groupe sans clé visible est gardé : sinon, après « Tout effacer », impasse (R6-3).
    groupes.push(grouper(section ? section.id : `racine:${membres[0]}`, section, replier(ordonne), commeCles<K>(membres)))
  }
  if (horsLayout.length > 0) groupes.push(grouper(ID_RACINE_FIN, null, replier(horsLayout), horsLayout))
  return groupes
}
