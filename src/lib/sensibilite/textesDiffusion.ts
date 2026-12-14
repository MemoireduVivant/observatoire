// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Les textes de la diffusion (story `backlog-sensibilite-7`) : SOURCE UNIQUE pour l'écran, les
 * exports (PNG, PDF, CSV), l'intégration et les tests. Aucun de ces textes n'est écrit ailleurs :
 * `textesDiffusionCablage.test.ts` le vérifie, et compare l'écran à chaque export.
 *
 * Module pur, sans `pool`.
 *
 * Règles (décisions du 2026-10-06 et du 2026-10-11, critère négatif 3 du cadrage) :
 *   - jamais « sensible », « masqué » ni « localisation cachée » à côté d'une espèce ;
 *   - jamais de tiret cadratin : deux-points ou virgule ;
 *   - « une commune voisine », « une maille » : un taxon peut être signalé depuis plusieurs unités ;
 *   - l'étiquette de la liste chiffre les signalées (« 840 obs. signalées dans une maille 5 km »),
 *     jamais le total du taxon (story `backlog-diffusion-etiquette-compte`, D-E1) ;
 *   - les compteurs ne nomment aucun grain (« à une échelle plus large ») : ils couvrent les quatre.
 */
import type { GrainDilution, GrainDiffusionExport } from './dilution'

const nf = new Intl.NumberFormat('fr-FR')

/**
 * Infobulle de l'étiquette d'un taxon dont toutes les observations sont signalées, par grain cité
 * (story 7). Les grains mélangés passent par {@link infobulleEtiquetteDiffusion}.
 */
export const INFOBULLE_DILUTION: Readonly<Record<GrainDilution, string>> = {
  commune: 'Observée dans une commune qui recoupe ce territoire. La localisation précise n’est pas diffusée.',
  maille5: 'Observée dans un carré de 5 km qui touche ce territoire. La localisation précise n’est pas diffusée.',
  maille10: 'Observée dans un carré de 10 km qui touche ce territoire. La localisation précise n’est pas diffusée.',
}

const TOUS_LES_GRAINS: readonly GrainDilution[] = ['commune', 'maille5', 'maille10']

/** Les grains reçus, dans l'ordre commune, maille 5, maille 10 ; aucun : la fourchette entière. */
function grainsOrdonnes(grains: readonly GrainDilution[]): GrainDilution[] {
  const g = TOUS_LES_GRAINS.filter((x) => grains.includes(x))
  return g.length > 0 ? g : [...TOUS_LES_GRAINS]
}

/** « 5 km », « 10 km », « 5 ou 10 km » ; `null` sans maille. */
function taillesMailles(grains: readonly GrainDilution[]): string | null {
  const tailles = [grains.includes('maille5') && '5', grains.includes('maille10') && '10'].filter(Boolean)
  return tailles.length > 0 ? `${tailles.join(' ou ')} km` : null
}

/**
 * Le libellé de l'étiquette de la liste des espèces (story `backlog-diffusion-etiquette-compte`,
 * D1) : « 840 obs. signalées dans une maille 5 km », « 272 obs. signalées dans une maille 5 ou
 * 10 km », « 1 obs. signalée dans une commune voisine ». Le nombre est celui des signalées, jamais
 * le total du taxon (D-E1). Espace insécable entre le nombre et « obs. » : il ne se coupe jamais.
 */
export function libelleEtiquetteDiffusion(nbSignalees: number, grains: readonly GrainDilution[]): string {
  const g = grainsOrdonnes(grains)
  const mailles = taillesMailles(g)
  const unites = [g.includes('commune') && 'une commune voisine', mailles && `une maille ${mailles}`].filter(Boolean).join(' ou ')
  return `${nf.format(nbSignalees)}\u00a0obs. ${nbSignalees > 1 ? 'signalées' : 'signalée'} dans ${unites}`
}

/**
 * L'infobulle de l'étiquette (D7). Toutes signalées : le texte de la story 7 par grain, étendu aux
 * grains mélangés ; il dit qu'aucune observation n'est faite ici. Taxon mixte : la part chiffrée,
 * sans jamais le dire (critère négatif 10, D8).
 */
export function infobulleEtiquetteDiffusion(
  grains: readonly GrainDilution[],
  { nbSignalees, nbObs, toutesSignalees }: { nbSignalees: number; nbObs: number; toutesSignalees: boolean },
): string {
  const g = grainsOrdonnes(grains)
  const commune = g.includes('commune')
  const mailles = taillesMailles(g)
  // Une commune « recoupe » le territoire, une maille le « touche » : avec une commune, « recoupe ».
  const verbe = commune ? 'recoupe' : 'touche'
  if (toutesSignalees) {
    if (g.length === 1) return INFOBULLE_DILUTION[g[0]]
    const lieu = [commune && 'une commune', mailles && `un carré de ${mailles}`].filter(Boolean).join(' ou ')
    return `Observée dans ${lieu} qui ${verbe} ce territoire. La localisation précise n’est pas diffusée.`
  }
  const lieu = [commune && 'une commune', mailles && 'une maille'].filter(Boolean).join(' ou ')
  return nbSignalees > 1
    ? `${nf.format(nbSignalees)} des ${nf.format(nbObs)} observations de ce taxon sont signalées dans ${lieu} qui ${verbe} ce territoire. Leur localisation précise n’est pas diffusée.`
    : `1 des ${nf.format(nbObs)} observations de ce taxon est signalée dans ${lieu} qui ${verbe} ce territoire. Sa localisation précise n’est pas diffusée.`
}

/**
 * La mention (AC4, élargie aux quatre grains le 2026-10-11) :
 * identique au caractère près partout où elle apparaît, et seulement sur une fiche qui porte au
 * moins une observation non précise.
 */
export const MENTION_DIFFUSION =
  'Certaines observations sont diffusées à la commune, à la maille de 5 ou 10 km ou au département, selon les règles de leur producteur.'


/** Compteur de la carte de points (AC6) : toujours présent, même à 0. */
export function texteCompteurPoints(n: number): string {
  return n > 1
    ? `${nf.format(n)} observations diffusées à une échelle plus large ne sont pas dessinées`
    : `${nf.format(n)} observation diffusée à une échelle plus large n’est pas dessinée`
}

/** Compteur de la carte de mailles (AC6, D-R15b) : toujours présent, même à 0. */
export function texteCompteurMailles(n: number): string {
  return n > 1
    ? `${nf.format(n)} observations diffusées à une échelle plus large ne sont pas représentées à cette échelle`
    : `${nf.format(n)} observation diffusée à une échelle plus large n’est pas représentée à cette échelle`
}

/** Lien des compteurs de carte, et sa cible : la section fixe de la page des mentions légales. */
export const LIBELLE_POURQUOI = 'pourquoi ?'
export const ANCRE_EXPLICATION_DIFFUSION = 'diffusion'
export const HREF_EXPLICATION_DIFFUSION = `/mentions-legales#${ANCRE_EXPLICATION_DIFFUSION}`

/**
 * L'explication de la page des mentions légales (section fixe du produit, présente sur toute
 * instance) : ce qu'est la diffusion à une échelle plus large, sans jamais qualifier une espèce.
 */
export const TITRE_EXPLICATION_DIFFUSION = 'Diffusion des observations'
export const EXPLICATION_DIFFUSION = [
  'Chaque producteur de données décide, observation par observation, à quelle échelle elle peut être diffusée : au point précis, à la commune, à la maille de 5 ou 10 km, ou au département. Ces règles suivent les niveaux de diffusion du Système d’information de l’inventaire du patrimoine naturel (SINP).',
  'Une observation diffusée à une échelle plus large est comptée dans chaque territoire qui recoupe cette commune ou cette maille. Elle n’est pas dessinée sur les cartes de points, et sa localisation précise n’est pas publiée. Dans la liste des espèces d’un territoire, une espèce porte le nombre de ses observations signalées depuis une commune voisine ou une maille qui déborde du territoire, par exemple « 12 obs. signalées dans une maille 10 km ».',
] as const

/** Légende des mois (ou des jours) hachurés (AC5). */
export const LEGENDE_NON_LOCALISE = 'Hachures : observations diffusées à une échelle plus large, non localisées'

/** Alternative textuelle d'un mois (ou d'un jour) hachuré. */
export function texteNonLocalise(periode: string): string {
  return `${periode} : observations non localisées précisément`
}

/**
 * Ligne de l'infobulle d'un jour du calendrier dont toutes les observations sont non localisées
 * (le calendrier Nivo n'accepte pas de motif par jour : le fait est dit, pas hachuré).
 */
export const CONTEXTE_JOUR_NON_LOCALISE = { cle: 'Localisation', valeur: 'diffusée à une échelle plus large' } as const

/**
 * Le choix « Afficher » (D-R21), dans l'encart « Diffusion des observations » (story
 * `backlog-sensibilite-11`, D11-2 à D11-4). Son titre est `TITRE_EXPLICATION_DIFFUSION`, réutilisé.
 */
export const LIBELLE_FILTRE_AFFICHER = 'Afficher'
export const LIBELLE_AFFICHER_TOUTES = 'Toutes'
export const LIBELLE_AFFICHER_ICI = 'Observées ici seulement'

/**
 * Le premier bouton (D11-4) : le chiffre est celui des observations SIGNALÉES sous les filtres
 * actifs, « Afficher » excepté (story `backlog-diffusion-etiquette-compte`, D9) : exactement ce que
 * « Observées ici seulement » retire, et la somme des étiquettes de la liste. Une diluée contenue
 * est faite ici, elle n'y entre pas. Jamais tronqué (D11-5) ; sans parenthèse à 0.
 */
export function libelleAfficherToutes(n: number): string {
  if (!(n > 0)) return LIBELLE_AFFICHER_TOUTES
  return n > 1
    ? `${LIBELLE_AFFICHER_TOUTES} (${nf.format(n)} signalées plus large)`
    : `${LIBELLE_AFFICHER_TOUTES} (1 signalée plus large)`
}

/** Le rappel de la liste des espèces quand « Observées ici seulement » est posé (D11-3). */
export const LIBELLE_TOUT_AFFICHER = 'tout afficher'

/** Colonne des exports de données (AC8, critère négatif 2 : jamais vide). */
export const COLONNE_GRAIN_DIFFUSION = 'grain_diffusion'

/** Valeur de la colonne : le code, lisible tel quel par un tableur et par une machine. */
export function valeurGrainDiffusion(g: GrainDiffusionExport): string {
  return g
}

/**
 * Les mots qu'aucun texte de diffusion ne porte (critère négatif 3). Exporté pour les tests, qui
 * le vérifient dans ce module ET dans le DOM rendu.
 */
export const MOTS_INTERDITS_DIFFUSION = /sensible|masqu|localisation cachée/i
