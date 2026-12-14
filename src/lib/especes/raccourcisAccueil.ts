// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story `backlog-filtres-especes-12-raccourcis-admin` : **les raccourcis de l'accueil Espèce**,
 * des questions toutes faites posées en un clic, choisies par l'admin (`raccourci_*` de
 * `filters_config_arbre`).
 *
 * ⛔ Module PUR : ni React, ni store, ni `window`. La date courante est un ARGUMENT.
 *
 * ## Deux natures de raccourci
 *
 * La story voulait qu'un raccourci « pose les filtres qui le définissent ». Un seul le peut :
 *  - **« En ce moment »** pose le mois courant dans le filtre de mois existant (story 7). Ce n'est
 *    pas un état à part : la pastille est active tant que ce mois est posé, l'adresse porte
 *    `mois=`, et la fiche en hérite comme de tout mois (story 11) ;
 *  - **les quatre autres sont un FILTRE NOMMÉ** (`selectedRaccourcisEspeces`) : aucun filtre
 *    existant ne les exprime. « Patrimoniales » est un OU entre Liste rouge et protection, quand
 *    les axes de l'accueil se combinent en ET ; « Non revues » et « Nouvelles » lisent la première
 *    et la dernière année du catalogue, qu'aucun filtre ne lit ; « Exotiques envahissantes » en
 *    réglementaire poserait trois libellés d'une ligne chacun. Leur pilule ÉNONCE la définition
 *    (`libellePiluleRaccourci`) : un filtre nommé, pas un filtre opaque. Ils vivent dans l'adresse
 *    (`raccourci=`) et ne passent JAMAIS à la fiche (AC5, `accueilVersFiche.ts`).
 *
 * Plusieurs raccourcis posés se combinent en ET, comme les autres axes : « Patrimoniales » et
 * « Non revues » rendent les patrimoniales qu'on n'a pas revues.
 */
import type { EspeceCatalogue, StatutReglementaireCatalogue } from '@/types/espece-catalogue'
import type { ArbreFilterKey } from '@/lib/filterConfig'
import { estPatrimoniale, type DefinitionPatrimoniale } from '@/lib/patrimoniale'
import { resumeDefinitionPatrimoniale } from '@/lib/patrimonialeTexte'
import { estCodeProtection } from '@/lib/statutProtection'
import { addEspeceNum } from '@/lib/especeComptable'
import { MOIS_LONGS } from '@/lib/moisLibelles'
import { filtresCatalogueDisponibles } from './catalogueFiltres'
import { RACCOURCIS_ACCUEIL, type RaccourciAccueil } from './filtresAccueilUrl'
import type { ParametresRaccourcis } from './raccourcisParametres'

// ─── Domaines ────────────────────────────────────────────────────────────────

/** Les raccourcis qui sont un filtre nommé (tous sauf « En ce moment »). */
export const RACCOURCIS_FILTRE = ['patrimoniales', 'eee', 'non_revues', 'nouvelles'] as const
export type RaccourciFiltre = (typeof RACCOURCIS_FILTRE)[number]

export function estRaccourciFiltre(r: string): r is RaccourciFiltre {
  return (RACCOURCIS_FILTRE as readonly string[]).includes(r)
}

/** Entrée du registre arbre de chaque raccourci (story 2). */
export const CLE_ARBRE_RACCOURCI: Record<RaccourciAccueil, ArbreFilterKey> = {
  patrimoniales: 'raccourci_patrimoniales',
  eee: 'raccourci_eee',
  non_revues: 'raccourci_non_revues',
  nouvelles: 'raccourci_nouvelles',
  en_ce_moment: 'raccourci_en_ce_moment',
}

/** Libellé de la pastille. */
export const LIBELLE_RACCOURCI: Record<RaccourciAccueil, string> = {
  patrimoniales: 'Patrimoniales',
  eee: 'Exotiques envahissantes',
  non_revues: 'Non revues',
  nouvelles: 'Nouvelles',
  en_ce_moment: 'En ce moment',
}

/** Ce que l'horloge du visiteur dit, passé en argument (jamais lu ici). */
export interface Maintenant {
  annee: number
  /** 1 à 12. */
  mois: number
}

export function maintenantDepuis(d: Date): Maintenant {
  return { annee: d.getFullYear(), mois: d.getMonth() + 1 }
}

/**
 * Forme de la clé de store `selectedRaccourcisEspeces` : les raccourcis-filtres posés et les
 * SEUILS d'années calculés au moment du geste. Les seuils sont dans l'état, et pas recalculés à
 * chaque lecture, pour que le facettage reste une fonction pure de `(catalogue, filtres)`.
 */
export interface FiltreRaccourcis {
  ids: RaccourciFiltre[]
  /** « Non revues » : dernière année strictement avant ce seuil (année courante − N). */
  derniereAvant: number
  /** « Nouvelles » : première année à partir de ce seuil (année courante − N). */
  premiereDepuis: number
  /**
   * « Patrimoniales » : la définition de l'instance (story
   * `backlog-patrimoniale-definition-instance`), posée au geste avec les seuils, pour la même
   * raison : le facettage reste une fonction pure de `(catalogue, filtres)`.
   */
  patrimoniale: DefinitionPatrimoniale
}

/** Ce qu'un raccourci-filtre lit pour trancher, hors de ses identifiants. */
export type SeuilsRaccourcis = Pick<FiltreRaccourcis, 'derniereAvant' | 'premiereDepuis' | 'patrimoniale'>

/** Les seuils d'années d'un instant et de paramètres donnés, et la définition patrimoniale. */
export function seuilsRaccourcis(
  maintenant: Maintenant,
  params: ParametresRaccourcis
): SeuilsRaccourcis {
  return {
    derniereAvant: maintenant.annee - params.nNonRevues,
    premiereDepuis: maintenant.annee - params.nNouvelles,
    patrimoniale: params.patrimoniale,
  }
}

// ─── Définitions (AC3) ───────────────────────────────────────────────────────

/** Les types de statut qui PEUVENT désigner une exotique envahissante ; `estStatutEee` tranche. */
export const CD_TYPES_EEE: readonly string[] = ['REGLLUTTE', 'REGLII']

/** `REGLII` ne vise les exotiques envahissantes que par certains libellés (voir `estStatutEee`). */
const LIBELLE_EEE = /exotiques?\s+envahissantes?/i

/**
 * Un statut est-il « exotique envahissante » ? (codes ET
 * libellé.) `REGLLUTTE` entier (règlement d'exécution UE 2016/1141, liste de l'Union) ; `REGLII`
 * seulement quand le libellé dit « exotique(s) envahissante(s) » : le même type porte aussi la
 * « Suspension de l'introduction dans l'Union européenne de spécimens… », une mesure de commerce
 * (7 espèces sur une base réelle, mesuré le 2026-10-02) qui ne vise pas les espèces envahissantes.
 */
export function estStatutEee(s: Pick<StatutReglementaireCatalogue, 'cd_type_statut' | 'label'>): boolean {
  if (s.cd_type_statut === 'REGLLUTTE') return true
  return s.cd_type_statut === 'REGLII' && LIBELLE_EEE.test(s.label)
}

/** L'espèce est-elle protégée (PN/PR) au sens du catalogue ? */
function protegee(e: EspeceCatalogue): boolean {
  return (e.statuts_regl ?? []).some((s) => estCodeProtection(s.cd_type_statut))
}

/**
 * L'espèce passe-t-elle CE raccourci-filtre ? Une colonne absente du flux (`undefined`) ne
 * retient rien, comme les prédicats de la story 5 : un raccourci dont la matière manque n'est de
 * toute façon pas proposé (AC4).
 */
export function especeRetenueRaccourci(
  e: EspeceCatalogue,
  id: RaccourciFiltre,
  seuils: SeuilsRaccourcis
): boolean {
  switch (id) {
    case 'patrimoniales':
      // Liste rouge retenue par `classifyStatuts` (la pilule de la card) OU protégée, selon la
      // définition de l'instance, celle du territoire (`estPatrimoniale`).
      if (e.statuts_regl === undefined) return false
      return estPatrimoniale({ lrCode: e.lr_categorie, protegee: protegee(e) }, seuils.patrimoniale)
    case 'eee':
      return (e.statuts_regl ?? []).some(estStatutEee)
    case 'non_revues':
      return typeof e.derniere_annee === 'number' && e.derniere_annee < seuils.derniereAvant
    case 'nouvelles':
      return typeof e.premiere_annee === 'number' && e.premiere_annee >= seuils.premiereDepuis
  }
}

/** L'espèce passe-t-elle tous les raccourcis posés (ET) ? Aucun posé : oui. */
export function especeRetenueRaccourcis(e: EspeceCatalogue, filtre: FiltreRaccourcis | null | undefined): boolean {
  if (!filtre || filtre.ids.length === 0) return true
  return filtre.ids.every((id) => especeRetenueRaccourci(e, id, filtre))
}

/** Le filtre de raccourcis du store, s'il filtre quelque chose. */
export function filtreRaccourcisActif(v: FiltreRaccourcis | null | undefined): FiltreRaccourcis | null {
  return v && v.ids.length > 0 ? v : null
}

// ─── Proposés (AC1, AC4) ─────────────────────────────────────────────────────

/** Les raccourcis que l'admin active, dans l'ordre de son réglage. */
export function raccourcisActives(cles: readonly ArbreFilterKey[] | undefined): RaccourciAccueil[] {
  if (!cles) return []
  const out: RaccourciAccueil[] = []
  for (const cle of cles) {
    const r = RACCOURCIS_ACCUEIL.find((x) => CLE_ARBRE_RACCOURCI[x] === cle)
    if (r && !out.includes(r)) out.push(r)
  }
  return out
}

/**
 * Les raccourcis proposés au visiteur (AC4) : activés par l'admin ET dont la définition trouve
 * au moins une espèce dans le catalogue ENTIER (après le périmètre de règnes, déjà appliqué par la
 * route). Calculé sur le catalogue entier, jamais sous les autres filtres : une pastille ne
 * disparaît pas parce qu'un autre filtre est posé (règle de la story 4).
 *
 * ⚠️ **« En ce moment » est proposé dès que le catalogue a une espèce** : le catalogue n'a pas de
 * mois, et savoir si le mois courant a des observations demanderait la surcouche avant le clic.
 * Un mois sans observation rend l'état vide de la surcouche, qui le dit.
 */
export function raccourcisProposes(
  catalogue: readonly EspeceCatalogue[],
  activees: readonly RaccourciAccueil[],
  seuils: SeuilsRaccourcis
): RaccourciAccueil[] {
  if (activees.length === 0 || catalogue.length === 0) return []
  const dispo = filtresCatalogueDisponibles(catalogue)
  return activees.filter((r) => {
    if (r === 'en_ce_moment') return true
    // Matière absente du flux (VM pas encore rebâtie) : le raccourci ne serait qu'un « 0 espèce ».
    if ((r === 'non_revues' || r === 'nouvelles') && !dispo.annees) return false
    if ((r === 'patrimoniales' || r === 'eee') && !dispo.reglementaire) return false
    return catalogue.some((e) => especeRetenueRaccourci(e, r, seuils))
  })
}

/** Nombre d'espèces d'un raccourci-filtre dans `catalogue` (INV-004 : `addEspeceNum`). */
export function nbEspecesRaccourci(
  catalogue: readonly EspeceCatalogue[],
  id: RaccourciFiltre,
  seuils: SeuilsRaccourcis
): number {
  const especes = new Set<number>()
  for (const e of catalogue) if (especeRetenueRaccourci(e, id, seuils)) addEspeceNum(especes, e)
  return especes.size
}

// ─── Gestes (AC2) ────────────────────────────────────────────────────────────

/**
 * Pose ou retire un raccourci-filtre. Les AUTRES raccourcis posés restent ; les filtres posés à la
 * main ne sont pas dans cette clé, donc jamais touchés. `null` quand plus aucun n'est posé. Les
 * seuils sont ceux de l'instant du geste.
 */
export function basculerRaccourciFiltre(
  actuel: FiltreRaccourcis | null | undefined,
  id: RaccourciFiltre,
  seuils: SeuilsRaccourcis
): FiltreRaccourcis | null {
  const ids = actuel?.ids ?? []
  const suivants = ids.includes(id) ? ids.filter((x) => x !== id) : [...ids, id]
  return suivants.length === 0 ? null : { ids: suivants, ...seuils }
}

/** Retire un raccourci-filtre (× de sa pilule). */
export function retirerRaccourciFiltre(actuel: FiltreRaccourcis | null | undefined, id: RaccourciFiltre): FiltreRaccourcis | null {
  if (!actuel) return null
  const ids = actuel.ids.filter((x) => x !== id)
  return ids.length === 0 ? null : { ...actuel, ids }
}

/** La pastille d'un raccourci est-elle enfoncée ? « En ce moment » : le mois courant est posé. */
export function raccourciActif(
  r: RaccourciAccueil,
  filtre: FiltreRaccourcis | null | undefined,
  moisPoses: readonly number[] | undefined,
  maintenant: Maintenant
): boolean {
  if (r === 'en_ce_moment') return (moisPoses ?? []).includes(maintenant.mois)
  return filtre?.ids.includes(r) ?? false
}

// ─── Pilules (AC2) ───────────────────────────────────────────────────────────

/**
 * La pilule d'un raccourci-filtre ÉNONCE sa définition : le visiteur lit ce qui filtre, sans
 * deviner (« un filtre nommé, pas un filtre opaque »).
 */
export function libellePiluleRaccourci(id: RaccourciFiltre, filtre: SeuilsRaccourcis): string {
  switch (id) {
    case 'patrimoniales':
      // Générée depuis la définition de l'instance : jamais une énumération figée (AC7).
      return `Patrimoniales : ${resumeDefinitionPatrimoniale(filtre.patrimoniale)}`
    case 'eee':
      return 'Exotiques envahissantes : liste de l’Union ou réglementation visant les espèces exotiques envahissantes'
    case 'non_revues':
      return `Non revues : dernière observation avant ${filtre.derniereAvant}`
    case 'nouvelles':
      return `Nouvelles : première observation en ${filtre.premiereDepuis} ou après`
  }
}

/** Infobulle de la pastille : ce que le clic va poser. */
export function titrePastilleRaccourci(
  r: RaccourciAccueil,
  seuils: SeuilsRaccourcis,
  maintenant: Maintenant
): string {
  if (r === 'en_ce_moment') return `Observations du mois de ${MOIS_LONGS[maintenant.mois - 1].toLowerCase()}`
  return libellePiluleRaccourci(r, seuils)
}

// ─── Arrivée par l'adresse (AC5) ─────────────────────────────────────────────

/**
 * Ce qu'une adresse `raccourci=` pose à l'arrivée : les raccourcis-filtres PROPOSÉS (activés et
 * avec des données), seuils recalculés à l'instant de l'arrivée ; et le mois courant si
 * `en_ce_moment` est demandé et proposé. Le reste disparaît en silence, jamais un écran vide.
 *
 * ⚠️ Les seuils d'un lien partagé sont ceux du JOUR DE L'OUVERTURE, pas du jour du partage :
 * l'adresse dit « non revues depuis N ans », pas « avant 2016 ».
 */
export function resoudreRaccourcisArrivee(
  demandes: readonly RaccourciAccueil[],
  proposes: readonly RaccourciAccueil[],
  seuils: SeuilsRaccourcis,
  maintenant: Maintenant
): { filtre: FiltreRaccourcis | null; mois: number | null } {
  const ids = demandes.filter((r): r is RaccourciFiltre => estRaccourciFiltre(r) && proposes.includes(r))
  const mois = demandes.includes('en_ce_moment') && proposes.includes('en_ce_moment') ? maintenant.mois : null
  return { filtre: ids.length > 0 ? { ids: [...new Set(ids)], ...seuils } : null, mois }
}

/**
 * Les mois qu'une arrivée retient quand seul le raccourci « En ce moment » ouvre l'axe (l'entrée
 * `mois` est éteinte) : le mois courant et lui seul. C'est ce qui garde, au rechargement, le mois
 * que la pastille a posé, sans ouvrir l'axe à un `?mois=4` écrit à la main.
 */
export function moisAdmisParRaccourci(
  demandes: readonly number[],
  cles: readonly ArbreFilterKey[] | undefined,
  maintenant: Maintenant
): number[] {
  if (cles?.includes('mois')) return [...demandes]
  if (!cles?.includes('raccourci_en_ce_moment')) return []
  return demandes.filter((m) => m === maintenant.mois)
}
