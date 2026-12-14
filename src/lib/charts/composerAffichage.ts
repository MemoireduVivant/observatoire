// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Le noyau de composition de l'affichage, territoire comme fiche (story
 * `backlog-sommaire-11a-rupture-sommaire-layout`, AC6, R11-1, R11-6, R11-15) : les cinq étapes de la
 * story 6 enchaînées en UNE fonction pure, plus les segments du layout que le chipset groupé lit.
 *
 * Module pur : ni `'use client'`, ni React, ni store. Les deux hooks minces
 * (`useGroupesAffichesTerritoire`, `useGroupesAffichesFiche`) l'appellent sous `useMemo` ; aucun
 * sélecteur Zustand ne construit les groupes (R6-10), et `src/store/**` ne l'importe pas (R4).
 *
 * ## Les cinq étapes (story 6, Dev Note « Ordre de composition »)
 *
 * 1. `statsOrder` tel que le store le tient ;
 * 2. retrait des clés écartées faute de données (`ecartees`) **et** des graphiques des sections
 *    indisponibles sur cette fiche (`clesDesSectionsIndisponibles`, story 7). Avant l'appariement :
 *    sinon, en mode sommaire, le repli global apparierait un `half` qui ne sera jamais rendu (R7-2) ;
 * 3. `ordonnerPourAffichage` ;
 * 4. `filtrerGroupesDisponibles` sur la SORTIE (story 7), jamais sur les `blocs` ;
 * 5. largeur rendue par groupe : un `half` orphelin en fin de groupe s'élargit (règle de
 *    `ficheGetColSpan` et de `ZoneDashboards`, appliquée au groupe et non plus à la page).
 *
 * ## Éditoriaux et blocs hors grille (R11-15)
 *
 * Les éditoriaux de fiche ne sont pas pilotables, donc absents de `statsOrder`. Ils entrent ici comme
 * **membres rendables toujours visibles**, en largeur `full` : fusionnés dans la suite de l'étape 2 à
 * leur place dans le layout (avant la première clé pilotée qui les suit dans le layout aplati), puis
 * ordonnés avec elle. Un layout `H1, ED, H2` donne donc `H1, H2, ED` : le face-à-face apparie H1 et
 * H2, l'éditorial passe après la paire. Les blocs hors grille (`CLES_HORS_GRILLE` et éditoriaux)
 * prennent la pleine largeur dans la même suite : un groupe est une seule suite, jamais une
 * sous-grille, et son `id` ne dépend que du layout.
 *
 * Écrit par la story 11a (C0) sans être branché, branché par la story 11b (C3) dans le commit même
 * où le store cesse de replier : un store qui replie devant un affichage qui replie replierait deux
 * fois, un store brut devant un affichage qui ne replie pas laisserait des trous de `half` (R6-5).
 */
import type { Bloc, BlocSection } from '@/lib/layoutConfig'
import { aplatirMonde, sommaireActif } from '@/lib/layoutMonde'
import {
  clesDesSectionsIndisponibles,
  filtrerGroupesDisponibles,
  type ContexteFiche,
} from '@/lib/visu/sectionDisponibilite'
import { ordonnerPourAffichage, type GroupeAffiche, type ModeAffichage } from './ordonnerPourAffichage'

type Largeur = 'half' | 'full' | undefined

/** La largeur rendue d'une clé dans son groupe. */
export type LargeurRendue = 'half' | 'full'

/**
 * Les blocs rendus hors de la grille de graphiques : pleine largeur, toujours. Leurs registres disent
 * déjà `full` ; le noyau ne s'en remet pas à eux, pour qu'un réglage de largeur ne les glisse jamais
 * dans une paire.
 */
export const CLES_HORS_GRILLE: ReadonlySet<string> = new Set(['kpiCards', 'cartePointages', 'listeEspeces', 'fiche.especes'])

/** Fiche seulement : de quoi juger la disponibilité d'une section (story 7). */
export interface DisponibiliteFiche {
  readonly ctx: ContexteFiche
  readonly rendables: ReadonlySet<string>
}

export interface EntreeComposition<K extends string> {
  readonly statsOrder: readonly K[]
  readonly blocs: readonly Bloc[]
  readonly mode: ModeAffichage
  readonly getWidth: (k: K) => Largeur
  /** Étape 2 : les clés allumées que la page ne rendra pas faute de données. */
  readonly ecartees?: ReadonlySet<string>
  /** Fiche : contexte et clés rendables. Absent (territoire) : aucune section n'est retirée. */
  readonly disponibilite?: DisponibiliteFiche
  /** Fiche : les éditoriaux rendables, toujours visibles, en pleine largeur. */
  readonly editoriaux?: readonly K[]
}

export interface GroupeCompose<K extends string> extends GroupeAffiche<K> {
  /** Étape 5 : la largeur rendue de chaque clé du groupe, dans l'ordre de `cles`. */
  readonly largeurs: ReadonlyMap<K, LargeurRendue>
}

/** Un segment du layout : une section, ou une suite de stats de racine. */
export interface SegmentLayout<K extends string> {
  /** Le même `id` que le groupe du flux en mode page (R6-2). */
  readonly id: string
  readonly section: BlocSection | null
  readonly membres: readonly K[]
}

const AUCUNE_CLE: ReadonlySet<string> = new Set()
/** La segmentation du flux est celle du mode page : un groupe par section et par suite de racine. */
const SEGMENTATION: ModeAffichage = { titres: 'page', ordre: 'admin' }

/**
 * Fusionne les éditoriaux dans la suite pilotée, à leur place dans le layout : chacun passe juste avant
 * la première clé pilotée qui le suit dans le layout aplati. Un éditorial absent du layout va en fin.
 */
function fusionnerEditoriaux<K extends string>(pilotees: readonly K[], editoriaux: readonly K[], blocs: readonly Bloc[]): readonly K[] {
  if (editoriaux.length === 0) return pilotees
  const rang = new Map<string, number>(aplatirMonde({ blocs }).map((k, i) => [k, i]))
  const position = (k: string) => rang.get(k) ?? rang.size
  // Tri stable : deux éditoriaux absents du layout gardent l'ordre reçu.
  const enAttente = [...editoriaux].sort((a, b) => position(a) - position(b))
  const suite: K[] = []
  let i = 0
  for (const k of pilotees) {
    while (i < enAttente.length && position(enAttente[i]) < position(k)) suite.push(enAttente[i++])
    suite.push(k)
  }
  while (i < enAttente.length) suite.push(enAttente[i++])
  return suite
}

/** Étape 5 : la règle de la grille, sur le groupe seul. */
function largeursDuGroupe<K extends string>(cles: readonly K[], getWidth: (k: K) => Largeur): ReadonlyMap<K, LargeurRendue> {
  const demis = cles.filter((k) => getWidth(k) === 'half')
  const orphelin = demis.length % 2 === 1 ? demis[demis.length - 1] : undefined
  return new Map(cles.map((k) => [k, getWidth(k) === 'half' && k !== orphelin ? 'half' : 'full'] as const))
}

/**
 * ⛔ **LE booléen du mode page, et le seul** (story `backlog-sommaire-13a`, AC1, R13-4) : vrai si et
 * seulement si l'admin a choisi les titres dans la page ET que le monde a au moins un bloc `section`,
 * même vide. C'est la règle même d'`ordonnerPourAffichage` (ajouter une section fait passer au mode
 * page) : le découpage du flux et le rendu par sections lisent la même valeur. Aucun composant ne
 * relit `presentation.titres` pour le recalculer : sur fiche, une section indisponible ne change pas
 * ce booléen, la page rend alors ses seuls groupes sans titre.
 */
export function modePageDe(blocs: readonly Bloc[], titres: ModeAffichage['titres']): boolean {
  return titres === 'page' && sommaireActif({ blocs })
}

/** Les cinq étapes, du `statsOrder` du store aux groupes rendus avec leur largeur. */
export function composerAffichage<K extends string>(entree: EntreeComposition<K>): {
  readonly groupes: readonly GroupeCompose<K>[]
  /** `modePageDe(blocs, mode.titres)` : rendu par sections (en-têtes, une grille par groupe). */
  readonly modePage: boolean
} {
  const { blocs, mode, disponibilite } = entree
  const ctx = disponibilite?.ctx
  const rendables = disponibilite?.rendables ?? AUCUNE_CLE

  // Étape 2 : avant l'appariement.
  const ecartees = entree.ecartees ?? AUCUNE_CLE
  const indisponibles = clesDesSectionsIndisponibles(blocs, ctx, rendables)
  const garder = (k: string) => !ecartees.has(k) && !indisponibles.has(k)
  const pilotees = entree.statsOrder.filter(garder)
  const dejaPilotees = new Set<string>(pilotees)
  const editoriaux = (entree.editoriaux ?? []).filter((k) => garder(k) && !dejaPilotees.has(k))

  const pleineLargeur = new Set<string>(editoriaux)
  const getWidth = (k: K): Largeur => (pleineLargeur.has(k) || CLES_HORS_GRILLE.has(k) ? 'full' : entree.getWidth(k))

  // Étapes 3 et 4.
  const ordonnes = ordonnerPourAffichage(fusionnerEditoriaux(pilotees, editoriaux, blocs), blocs, mode, getWidth)
  const disponibles = filtrerGroupesDisponibles(ordonnes, ctx, rendables)

  // Étape 5.
  return { groupes: disponibles.map((g) => ({ ...g, largeurs: largeursDuGroupe(g.cles, getWidth) })), modePage: modePageDe(blocs, mode.titres) }
}

/**
 * Les segments du layout, dans son ordre, pour le chipset groupé (AC4) : la même segmentation que le
 * flux, sans dépendre de `statsOrder`. Une suite de racine sans membre n'est pas un segment ; une
 * section l'est toujours. Sur fiche, les sections indisponibles sont retirées.
 */
export function segmenterLayout<K extends string>(blocs: readonly Bloc[], disponibilite?: DisponibiliteFiche): readonly SegmentLayout<K>[] {
  const groupes = ordonnerPourAffichage<K>([], blocs, SEGMENTATION, () => undefined)
  return filtrerGroupesDisponibles(groupes, disponibilite?.ctx, disponibilite?.rendables ?? AUCUNE_CLE)
    .filter((g) => g.section !== null || g.membres.length > 0)
    .map(({ id, section, membres }) => ({ id, section, membres }))
}

// ─── La sortie unique de la surface et le sommaire (story `backlog-sommaire-12`) ────────────────

/**
 * **LA SORTIE UNIQUE** d'une surface (story `backlog-sommaire-12`, AC2) : les segments du layout que
 * CETTE page peut peupler. Calculée une fois par l'hôte, elle gouverne à la fois les entrées du
 * sommaire (`entreesDuSommaire`) et les groupes du chipset groupé (`ChipsetSections`) : une section
 * absente de l'une est absente de l'autre.
 *
 * - Une section sans aucun membre au CATALOGUE de la surface (ce qu'elle peut rendre, jamais ce qui
 *   est coché, D4) n'a pas de segment. Une section dont le visiteur a tout éteint garde le sien.
 * - Sur fiche, une section indisponible dans ce contexte (story 7) n'a pas de segment.
 * - Les suites de racine restent : elles font la rangée de tête du chipset, jamais une entrée.
 *
 * Les membres suivent la règle de première occurrence (`ordonnerPourAffichage`) : une clé vue d'abord
 * ailleurs n'est pas membre, et n'a donc ni ancre ni pilule dans cette section.
 */
export function segmentsDeLaSurface<K extends string>(
  blocs: readonly Bloc[],
  catalogue: ReadonlySet<string>,
  disponibilite?: DisponibiliteFiche,
): readonly SegmentLayout<K>[] {
  return segmenterLayout<K>(blocs, disponibilite).filter((s) => s.section === null || s.membres.some((k) => catalogue.has(k)))
}

/**
 * Les pilules d'un groupe (story `backlog-sommaire-12`, AC7) : ses membres que le visiteur peut
 * piloter, dans l'ordre des membres, c'est-à-dire du layout, même en ordre visiteur. Partagée avec la
 * story 13a (pilules dans la page) : appelée, jamais recopiée.
 *
 * `pilotables` : `clesPilotablesDuContexte` sur fiche, le catalogue sur territoire ; vide sous
 * `?lock=1` (AC8).
 */
export function pilulesDuGroupe<K extends string>(membres: readonly K[], pilotables: ReadonlySet<string>): readonly K[] {
  return membres.filter((k) => pilotables.has(k))
}

/** Une pilule du sommaire : son nom est celui de la case du chipset, stable ; `active` porte l'état. */
export interface PiluleSommaire {
  readonly cle: string
  readonly libelle: string
  readonly active: boolean
}

/** Une entrée du sommaire : la section, ce qu'elle montre en ce moment, et ses pilules. */
export interface EntreeSommaire {
  readonly section: BlocSection
  /**
   * Les membres de la section allumés ET rendus par la composition de l'hôte, dans l'ordre du layout :
   * la pastille en est la longueur, l'état des pilules en est lu. Jamais le compte des ancres du DOM.
   */
  readonly affichees: readonly string[]
  readonly pilules: readonly PiluleSommaire[]
}

export interface SourcesSommaire {
  /** Ce que la page affiche : allumé, puis rendu (étape 2, gates de données compris). */
  readonly allumees: ReadonlySet<string>
  /** Ce que le visiteur peut piloter ; vide sous verrou. */
  readonly pilotables: ReadonlySet<string>
  /** Le libellé de la case du chipset pour la même clé (surcharge admin comprise). */
  readonly libelle: (cle: string) => string
}

/**
 * Les entrées du sommaire, une par section de la sortie unique, dans son ordre (story
 * `backlog-sommaire-12`, AC5, AC7). ⛔ **Pastille et pilules ont la même source** (`allumees`) : une
 * pilule est enfoncée exactement quand sa statistique est comptée.
 */
export function entreesDuSommaire(segments: readonly SegmentLayout<string>[], sources: SourcesSommaire): readonly EntreeSommaire[] {
  const entrees: EntreeSommaire[] = []
  for (const { section, membres } of segments) {
    if (section === null) continue
    entrees.push({
      section,
      affichees: membres.filter((k) => sources.allumees.has(k)),
      pilules: pilulesDuGroupe(membres, sources.pilotables).map((cle) => ({
        cle,
        libelle: sources.libelle(cle),
        active: sources.allumees.has(cle),
      })),
    })
  }
  return entrees
}

/**
 * Ce que la page affiche en ce moment, source unique de la pastille et des pilules (story
 * `backlog-sommaire-12`, AC5, R12-3) : l'étape 2 de la composition, sans l'appariement.
 *
 * - `statsOrder` : ce que le visiteur a allumé ;
 * - `grilleRendue` faux (fiche en chargement, données limitées, filtre sans observation) : aucune
 *   statistique pilotée n'est rendue, la pastille compte 0 ;
 * - `ecartees` : les clés allumées que les données retirent (gates de la grille) ; une pilule
 *   allumée mais écartée n'est pas enfoncée (la pilule dit ce que la page montre, Q12-1) ;
 * - `toujoursRendues` : les blocs rendus sans être pilotés (éditoriaux de fiche), comptés à la
 *   pastille, sans pilule.
 */
export function clesAffichees(entree: {
  readonly statsOrder: readonly string[]
  readonly grilleRendue: boolean
  readonly ecartees?: ReadonlySet<string>
  readonly toujoursRendues?: readonly string[]
}): ReadonlySet<string> {
  const affichees = new Set<string>(entree.toujoursRendues ?? [])
  if (!entree.grilleRendue) return affichees
  for (const k of entree.statsOrder) if (!entree.ecartees?.has(k)) affichees.add(k)
  return affichees
}
