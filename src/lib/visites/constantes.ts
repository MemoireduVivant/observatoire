// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Les constantes partagées du moteur de visite, story `backlog-visites-1-moteur`.
 *
 * Module sans dépendance : la route serveur, l'amorce et l'orchestrateur le lisent tous trois.
 */

/** Cookie posé par `/visite/<parcours>/`, lu puis supprimé par l'amorce (D1-6). */
export const COOKIE_VISITE = 'obs_visite'
export const DUREE_COOKIE_VISITE_S = 600
/**
 * Au-delà, la vue de départ n'entre pas dans le cookie (story `backlog-visites-4-etat-visiteur`,
 * D4-1) : jamais un cookie tronqué, qui rendrait le JSON illisible et perdrait la visite entière.
 */
export const TAILLE_MAX_COOKIE_VISITE = 1024

/**
 * Un chemin interne : commence par une seule barre, sans espace ni antislash. `//ailleurs.example`
 * serait une redirection ouverte (départ d'un parcours, vue de départ du visiteur).
 */
export const MOTIF_CHEMIN_INTERNE = /^\/(?!\/)[^\s\\]*$/

/** Progression de l'onglet : survit aux navigations et au rechargement (D1-13). */
export const CLE_PROGRESSION = 'obs-visite:v1'
/** Visites terminées sur ce navigateur (D1-13). */
export const CLE_FAITES = 'obs-visite-faites:v1'

/** Délai de recherche d'une ancre avant la bulle centrée « Cet élément n'est pas affiché. » (D1-11). */
export const DELAI_ANCRE_MS = 8000
/**
 * La cible trouvée, la bulle attend qu'elle soit chargée (story `backlog-visites-13`, retours du
 * 2026-10-30, `ciblePrete.ts`) : aucun `aria-busy` en elle, puis son contenu
 * calme pendant `CALME_CIBLE_MS` (dessin et animation finis). Au plafond, la bulle arrive quand même.
 */
export const CALME_CIBLE_MS = 250
export const DELAI_CIBLE_PRETE_MAX_MS = 4000
/**
 * Tant qu'une attente `route` est branchée, l'adresse est relue à ce rythme (story
 * `backlog-visites-6-v2-herpeto`, répétition AC6). `/especes` réécrit son adresse par
 * `history.replaceState(window.history.state, …)` (représentation, filtres) : Next.js reconnaît son
 * propre état et ne prévient pas `useSearchParams`, l'attente ne verrait jamais `?repr=table`.
 */
export const INTERVALLE_ROUTE_MS = 300
/** Sans action du visiteur, « Passer » est mis en avant après ce délai (D1-12). */
export const DELAI_RELANCE_MS = 20_000

/**
 * Une étape « résultat » attend que le changement soit peint (story
 * `backlog-visites-10-etape-resultat`, D10-1) ; au-delà de ce délai, elle s'affiche quand même.
 * La seule constante de secours : la carte de l'accueil comme le territoire filtré. Elle se règle
 * au test, sur un build de production (la carte y est plus rapide qu'en développement).
 */
export const DELAI_PRET_SECOURS_MS = 6000

/**
 * Le trajet d'une étape à l'autre (story `backlog-visites-9-trajet`, D9-6) : TOUTES ses durées sont
 * ici, réglées au test. La durée d'un défilement suit la distance
 * (`DUREE_TRAJET_MS_PAR_PX`), bornée au large et sous 1024 px.
 */
export const DUREE_TRAJET_MS_PAR_PX = 0.75
export const DUREE_TRAJET_LARGE_MS = { min: 500, max: 900 } as const
export const DUREE_TRAJET_ETROIT_MS = { min: 300, max: 600 } as const
/** Sous cette distance, pas de trajet ; au-delà, l'écart trouvé à l'arrivée est corrigé d'un saut. */
export const SEUIL_TRAJET_PX = 4
/** Une cible alignée en haut de l'écran (ou de sa liste) s'arrête à cette distance du bord. */
export const MARGE_TRAJET_PX = 16
/** Sous 1024 px, la cible finit dans cette part haute de l'écran, au-dessus de la feuille (D9-3). */
export const PART_HAUTE_ETROIT = 0.5
/** Arrivé : cette pause, puis le contour (D9-2). */
export const PAUSE_APRES_TRAJET_MS = 150
/** Le contour posé : la bulle apparaît après ce délai (D9-2). */
export const DELAI_BULLE_APRES_CONTOUR_MS = 150
/** Le fondu d'apparition de la bulle (`duration` de driver.js). */
export const DUREE_FONDU_BULLE_MS = 200

export const MESSAGE_VUE_SANS_VISITE = 'La visite n’est pas disponible dans cette vue.'
export const MESSAGE_ANCRE_INTROUVABLE = 'Cet élément n’est pas affiché.'

/** Story `backlog-visites-4-etat-visiteur` (D4-2, D4-3, D4-5). */
export const MESSAGE_VISITE_QUITTEE = 'Visite quittée, vos filtres sont conservés.'
/**
 * Story `backlog-visites-13-retours-2026-10-29` (D13-3) : « Garder cette vue » ne disait pas que la
 * visite s'arrête et que la page reste au visiteur. Un verbe en tête, comme les deux autres.
 */
export const LIBELLE_GARDER = 'Explorer librement l’observatoire'
export const LIBELLE_REVENIR = 'Revenir à ma vue de départ'
export const LIBELLE_RECOMMENCER = 'Recommencer pour le visiteur suivant'
/**
 * Le nom accessible du chevron de la feuille, sous 1024 px (retours du 2026-11-02). Fixe : seul
 * `aria-expanded` dit l'état (motif de divulgation, `docs/accessibility.md`).
 */
export const LIBELLE_CHEVRON_CONSIGNE = 'Consigne de l’étape'

/**
 * La classe racine de la bulle de visite (story `backlog-visites-5-v1-pnr`). Le moteur s'en sert pour
 * savoir si le focus est dans la bulle (`echap.ts`), sans dépendre d'une classe interne de driver.js.
 */
export const CLASSE_RACINE_BULLE = 'obs-visite-bulle'

/**
 * La cible de l'étape est derrière une feuille ou une modale ouverte (story
 * `backlog-visites-5-v1-pnr`) : la bulle désigne ce qui la ferme. Un texte du moteur, pas du contenu.
 */
export const MESSAGE_CALQUE_A_FERMER = 'Refermez ce panneau pour continuer la visite.'
