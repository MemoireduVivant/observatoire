// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * La présentation d'un monde réglée depuis la carte « Affichage des sections » de l'écran
 * Graphiques : noyau PUR (story `backlog-sommaire-15-reglages-affichage-admin`, AC7). Depuis la
 * story `backlog-bandeau-6`, la carte règle aussi la disposition de la page, l'ouverture des
 * sections et la section ouverte à l'arrivée (bandeau latéral).
 *
 * La carte modifie la seule feuille `presentation` du brouillon du layout de la story 14a (la clé
 * `LAYOUT_CONFIG_MONDE_API_KEY`, dont la valeur est le monde tel que la base le porte). Elle
 * **affiche** le résolu (`afficherMonde(...).presentation`) et **n'écrit** que ce que l'admin a
 * changé. Précédent : l'emplacement du bandeau KPI, « la comparaison est résolue, la valeur écrite
 * ne l'est jamais » (`StatistiquesPanel.handleKpiPlacementChange`).
 *
 * ⛔ **Deux fautes à ne pas commettre** (Dev Notes de la story) :
 * - initialiser `presentation` avec les défauts : le défaut serait écrit au premier enregistrement,
 *   et un changement futur de défaut n'atteindrait plus ce tenant (méta-patron 6) ;
 * - oublier l'élagage : `{ sommaire: {} }` n'est pas égal à l'absence pour `egalProfond`, la barre
 *   compterait 1 et le geste écrirait en base un objet que personne n'a réglé.
 *
 * Aucun `pool`, aucun React. Doc : `docs/admin-config/layout-config.md`, section « Libellés et champs ».
 */
import type { Monde } from '@/lib/appModeCore'
import { egalProfond } from '@/lib/adminDraft'
import { PRESENTATION_PAR_DEFAUT } from '@/lib/layoutConfig'

type Objet = Record<string, unknown>

const estObjet = (v: unknown): v is Objet => typeof v === 'object' && v !== null && !Array.isArray(v)

/**
 * Les champs que la carte règle. `ordre` n'existe que côté Territoires (le schéma espèce le refuse
 * en 422). `section_initiale` n'a pas de défaut : son absence est « première section qui a des
 * données », et l'écran l'écrit par `null` (story `backlog-bandeau-6`, D6-5).
 */
export type ChampPresentation =
  | 'titres'
  | 'ordre'
  | 'description'
  | 'pilules'
  | 'position_bouton'
  | 'disposition'
  | 'sections_ouvertes'
  | 'section_initiale'

const CHAMPS_SOMMAIRE: ReadonlySet<ChampPresentation> = new Set(['description', 'pilules', 'position_bouton'])

/** Le défaut d'un champ, lu dans la constante gelée du noyau, jamais recopié. */
function defautDe(monde: Monde, champ: ChampPresentation): unknown {
  const d = PRESENTATION_PAR_DEFAUT[monde] as unknown as Objet & { sommaire: Objet }
  return CHAMPS_SOMMAIRE.has(champ) ? d.sommaire[champ] : d[champ]
}

/** Lit un champ dans une `presentation` stockée (`undefined` : absent). */
function lire(presentation: unknown, champ: ChampPresentation): unknown {
  if (!estObjet(presentation)) return undefined
  if (!CHAMPS_SOMMAIRE.has(champ)) return presentation[champ]
  return estObjet(presentation.sommaire) ? presentation.sommaire[champ] : undefined
}

/**
 * Le brouillon suivant du monde quand l'admin règle `champ` à `valeur`.
 *
 * - `valeur` diffère de la valeur enregistrée RÉSOLUE : le champ est posé ;
 * - sinon le champ redevient l'enregistré, **absence comprise** : jamais le défaut écrit à sa place ;
 * - les objets vides sont élagués à chaque niveau (`sommaire`, puis `presentation`), sauf s'ils
 *   étaient enregistrés vides (un `{}` en base reste `{}`, c'est l'enregistré) ;
 * - un brouillon redevenu égal à la référence EST la référence (absente si elle l'était).
 *
 * - `valeur` `null` veut dire « aucune valeur » (`section_initiale`) : la clé est SUPPRIMÉE, jamais
 *   posée à `undefined` (une clé `undefined` compterait pour la barre et se perdrait au JSON).
 *
 * Côté Espèces, `ordre` n'est jamais posé : le brouillon est rendu inchangé.
 */
export function reglerPresentation(
  monde: Monde,
  reference: unknown,
  brouillon: unknown,
  champ: ChampPresentation,
  valeur: string | boolean | null,
): unknown {
  if (champ === 'ordre' && monde !== 'territoire') return brouillon
  const refMonde: Objet = estObjet(reference) ? reference : {}
  const refPres = refMonde.presentation
  const courant: Objet = estObjet(brouillon) ? brouillon : {}
  const pres: Objet = estObjet(courant.presentation) ? { ...courant.presentation } : {}
  const sommaire: Objet = estObjet(pres.sommaire) ? { ...pres.sommaire } : {}
  const cible = CHAMPS_SOMMAIRE.has(champ) ? sommaire : pres

  const enregistre = lire(refPres, champ)
  const voulu = valeur ?? undefined
  if (voulu !== (enregistre ?? defautDe(monde, champ))) {
    if (voulu === undefined) delete cible[champ]
    else cible[champ] = voulu
  } else if (enregistre !== undefined) cible[champ] = enregistre
  else delete cible[champ]

  // Élagage, du plus profond au plus haut : un objet vide n'existe que s'il était enregistré vide.
  if (Object.keys(sommaire).length > 0) pres.sommaire = sommaire
  else if (estObjet(refPres) && estObjet(refPres.sommaire)) pres.sommaire = {}
  else delete pres.sommaire

  const suivant: Objet = { ...courant }
  if (Object.keys(pres).length > 0) suivant.presentation = pres
  else if (estObjet(refPres)) suivant.presentation = {}
  else delete suivant.presentation

  if (egalProfond(suivant, reference)) return reference
  if (reference === undefined && Object.values(suivant).every((v) => v === undefined)) return undefined
  return suivant
}

/**
 * AC5 : aucune section du brouillon n'a de description. L'aide de « Montrer la description de
 * chaque section » le dit, recalculée à chaque modification de la liste.
 */
export function sectionsSansDescription(blocs: readonly { type: string; description?: unknown }[]): boolean {
  return !blocs.some((b) => b.type === 'section' && typeof b.description === 'string' && b.description.trim() !== '')
}

/**
 * Story `backlog-bandeau-6` (D6-4) : la section ouverte à l'arrivée que la carte AFFICHE, lue sur le
 * brouillon brut, jamais sur sa résolution. La résolution écarte un pointeur vers une section au
 * titre vidé ou en double (règle 4) : le choix sauterait sur « Première section… » pendant que
 * l'admin retape un titre. Gardé seulement s'il désigne une section des blocs de l'éditeur.
 */
export function sectionInitialeAffichee(
  brouillon: unknown,
  blocs: readonly { type: string; id?: unknown }[],
): string | undefined {
  if (!estObjet(brouillon) || !estObjet(brouillon.presentation)) return undefined
  const pointeur = brouillon.presentation.section_initiale
  if (typeof pointeur !== 'string') return undefined
  return blocs.some((b) => b.type === 'section' && b.id === pointeur) ? pointeur : undefined
}
