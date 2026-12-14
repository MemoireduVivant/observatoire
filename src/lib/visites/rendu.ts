// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * L'interface de rendu d'une étape de visite, story `backlog-visites-1-moteur` (D1-2).
 *
 * L'orchestrateur ne connaît que cette interface ; l'implémentation actuelle est
 * `src/components/visites/renduDriver.ts` (driver.js, seul importeur de la bibliothèque). La
 * remplacer par une bulle maison (Floating UI) ne toucherait ni la machine, ni le contenu.
 */
import type { ReactNode } from 'react'
import { MESSAGE_ANCRE_INTROUVABLE, MESSAGE_CALQUE_A_FERMER } from './constantes'
import type { RaisonCible } from './cible'
import { selecteurAncre } from './ancres'
import type { EtapeBulle } from './types'

/** Ce que la bulle montre : dérivé de l'étape, déjà décidé (le rendu ne réfléchit pas). */
export interface BulleVisite {
  etapeId: string
  /** Le nom accessible de la bulle : l'action demandée, ou l'aveu d'une cible absente. */
  titre: string
  /** La voix du personnage, en italique avant l'action (story `backlog-visites-2-cartes`, D2-7). */
  question?: string
  /** Cible absente : l'action demandée, rappelée en texte sous l'aveu. */
  rappel?: string
  contenu?: () => ReactNode
  /** La cible n'a pas été trouvée : bulle centrée, l'action rappelée en texte, « Passer » en avant. */
  introuvable: boolean
  /** L'étape attend le bouton « J'ai vu ». */
  boutonJaiVu: 'jaiVu' | null
  /** Le libellé du bouton qui navigue (`EtapeBulle.bouton`, D6-4), ou `null`. */
  bouton: string | null
  /** Le côté de la bulle au large, si l'étape le déclare (`EtapeBulle.cote`). */
  cote?: EtapeBulle['cote']
  /** Les sélecteurs des ancres à amener à l'écran avec la cible (`EtapeBulle.cadrer`, D13-4). */
  cadre?: readonly string[]
  /**
   * Le fil d'Ariane de la visite (story `backlog-visites-8-habillage`, D8-6) : les lieux du parcours
   * et l'indice du lieu de l'étape. Absent si le parcours ne déclare pas ses lieux.
   */
  ariane?: { lieux: readonly string[]; courant: number }
  /**
   * Le geste attendu peut passer par le bouton du bandeau de l'étiquette tactile (story
   * `backlog-visites-11-telephone-bandeau`, D11-3) : un état du store, que « Filtrer sur … » pose
   * en rejouant le clic. Ce bouton reçoit alors le contour tant que le bandeau est ouvert. Un clic,
   * un attribut ou une route visent un élément de la page, jamais ce bouton.
   */
  gesteParEtiquette: boolean
  /** « Passer » est mis en avant (20 s sans action, ou cible introuvable). */
  relance: boolean
  numero: number
  total: number
}

export interface RappelsRendu {
  passer(): void
  quitter(): void
  jaiVu(): void
  /** Le bouton qui navigue (`EtapeBulle.bouton`) : présent seulement si l'étape en déclare un. */
  bouton?(): void
  /**
   * « Recommencer pour le visiteur suivant » (story `backlog-visites-4-etat-visiteur`, D4-5) :
   * présent seulement si l'instance déclare la liaison `recommencer`.
   */
  recommencer?(): void
}

export interface OptionsRendu {
  /** `prefers-reduced-motion` : ni animation ni défilement doux (D1-14). */
  mouvementReduit: boolean
  /**
   * La bulle est une feuille en bas d'écran (D1-16). Vrai sous 1024 px, gabarits `petit` ET `moyen`
   * (`estEtroit`, story `backlog-visites-8-habillage`, D8-5) ; le nom date du premier gabarit servi.
   */
  petit: boolean
}

export interface RenduEtiquette {
  /** Affiche la bulle sur `cible`, ou centrée sans cible si `null`. Remplace la bulle précédente. */
  afficher(bulle: BulleVisite, cible: Element | null, rappels: RappelsRendu): void
  /** Retire la bulle (entre deux étapes, pendant la recherche d'une ancre). */
  masquer(): void
  /** Retire tout ce que le rendu a posé dans le DOM. */
  detruire(): void
}

export type FabriqueRendu = (options: OptionsRendu) => RenduEtiquette


function arianeDe(etape: EtapeBulle, lieux: readonly string[] | undefined): Pick<BulleVisite, 'ariane'> {
  if (!lieux?.length) return {}
  return { ariane: { lieux, courant: etape.lieu === undefined ? -1 : lieux.indexOf(etape.lieu) } }
}

/** `ancrePetit` désigne-t-il l'élément même de l'étape (même ancre, même clé) ? */
function memeElement(etape: EtapeBulle): boolean {
  return etape.ancrePetit !== undefined && etape.ancrePetit.ancre === etape.ancre && etape.ancrePetit.cle === etape.cle
}

/**
 * La bulle d'une étape. Pure. Les cartes n'en ont pas : elles sont rendues par `CarteVisite`
 * (story `backlog-visites-2-cartes`, D2-2), jamais par ce rendu.
 */
export function bulleDepuisEtape(
  etape: EtapeBulle,
  args: {
    introuvable: boolean
    relance: boolean
    numero: number
    total: number
    /** Les lieux du parcours (`Parcours.lieux`), pour le fil d'Ariane. */
    lieux?: readonly string[]
    /**
     * Ce que la bulle désigne (story `backlog-visites-5-v1-pnr`, `cible.ts`) : la cible (défaut),
     * l'ouvreur du gabarit étroit (consigne de `ancrePetit`), ou le contrôle qui ferme la modale
     * posée devant la cible (message du moteur, l'action rappelée).
     */
    raison?: RaisonCible
    /** Le gabarit range la page dans un tiroir (`estEtroit`) : la consigne téléphone s'applique. */
    etroit?: boolean
  },
): BulleVisite {
  const raison = args.introuvable ? undefined : (args.raison ?? 'cible')
  // Un `ancrePetit` qui désigne le MÊME élément ne change que la consigne (story
  // `backlog-visites-11-telephone-bandeau`, D11-3) : au doigt, un graphique se filtre en deux gestes.
  const consignePetit = args.etroit && memeElement(etape) ? etape.ancrePetit?.action : undefined
  const consigne = consignePetit ?? etape.action
  const action = raison === 'ouvreur' ? (etape.ancrePetit?.action ?? etape.action) : consigne
  // Cible absente, ou cachée derrière une modale : l'action reste lisible, pour que le visiteur
  // sache ce qui était demandé.
  const aveu = args.introuvable ? MESSAGE_ANCRE_INTROUVABLE : raison === 'fermer' ? MESSAGE_CALQUE_A_FERMER : null
  return {
    etapeId: etape.id,
    numero: args.numero,
    total: args.total,
    titre: aveu ?? action,
    question: aveu ? undefined : etape.question,
    rappel: aveu ? consigne : undefined,
    contenu: aveu ? undefined : etape.contenu,
    introuvable: args.introuvable,
    boutonJaiVu: !aveu && etape.attente.type === 'jaiVu' ? 'jaiVu' : null,
    // Le bouton reste derrière un aveu : il mène là où l'étape suivante attend, cible ou pas.
    bouton: etape.bouton?.libelle ?? null,
    relance: args.relance || args.introuvable,
    // Derrière un aveu, le visiteur a d'abord autre chose à faire.
    gesteParEtiquette: !aveu && etape.attente.type === 'store',
    ...arianeDe(etape, args.lieux),
    // Le côté vaut pour la cible seulement : l'ouvreur et le contrôle de fermeture sont ailleurs.
    ...(etape.cote && raison === 'cible' ? { cote: etape.cote } : {}),
    ...(etape.cadrer?.length && raison === 'cible' ? { cadre: etape.cadrer.map((a) => selecteurAncre(a)) } : {}),
  }
}
