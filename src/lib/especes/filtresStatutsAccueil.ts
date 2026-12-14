// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Filtres Liste rouge (décision F4) et statut réglementaire (décision F7) de l'accueil Espèce,
 * story `backlog-filtres-especes-5-liste-rouge-reglementaire`.
 *
 * ⛔ Module PUR : ni React, ni store, ni `window`. Le facettage (`facetCatalogue`), l'arrivée par
 * l'adresse (`lienVueEspeces.ts`) et les contrôles du panneau lisent tous les prédicats d'ici.
 *
 * Matière : les colonnes servies par la story 3 (`lr_portees`, `statuts_regl`). Elles suivent la
 * discipline `undefined` ≠ vide (`catalogueFiltres.ts`) : une lecture qui ne les porte pas masque
 * le filtre (AC8), et un prédicat appelé malgré tout ne RETIENT rien plutôt que de tout retenir.
 *
 * ⚠️ **La catégorie d'une portée est déjà tranchée serveur** par `classifyStatuts`
 * (`lrParPorteeFromBdcRows`, INV-007) : ce module la LIT, il ne la re-décide jamais. Un second
 * site de sélection est exactement ce que `backlog-statuts-c2` a supprimé.
 */
import type { EspeceCatalogue, LibellesPorteesLr } from '@/types/espece-catalogue'
import type { ArbreFilterKey } from '@/lib/filterConfig'
import { addEspeceNum } from '@/lib/especeComptable'
import { REGL_TREEMAP_LABEL, getIucnCategoryLabel, lrSeverityRank } from '@/lib/especeStatuts'
import { filtresCatalogueDisponibles } from './catalogueFiltres'
import { libelleRegion, nomLieuPortee } from './libellesPorteesLr'
import { CATEGORIES_LR_ACCUEIL, PORTEES_LR_ACCUEIL, type EtatFiltresAccueil, type PorteeLrAccueil } from './filtresAccueilUrl'

/**
 * La valeur « aucun statut réglementaire », la même chaîne que le filtre territoire
 * (`filterUtils.ts`, `FilterBar.tsx`) et le treemap fiche : une adresse partagée la transporte.
 */
export const NON_REGLEMENTE: string = REGL_TREEMAP_LABEL.nonReglemente

/** Au-delà de ce nombre de valeurs, le réglementaire passe en champ à suggestions (AC6). */
export const SEUIL_SUGGESTIONS_REGL = 12

/** Le filtre Liste rouge posé : une portée, sa région (portée régionale), ses catégories. */
export interface FiltreLr {
  portee: PorteeLrAccueil
  /** `cd_sig` d'une région courante du tenant. `null` : la région courante de l'espèce (tenant à une région). */
  region: string | null
  categories: readonly string[]
}

/** Une portée ciblée, sans catégorie (changement de portée, options). */
export type CibleLr = Pick<FiltreLr, 'portee' | 'region'>

// ─── Prédicats ───────────────────────────────────────────────────────────────

/**
 * Catégories de l'espèce dans la portée ciblée. `regionale` sans région désignée : celles de
 * toutes ses régions COURANTES (le flux ne sert jamais « autre région », story 3) ; un tenant à
 * une seule région n'en a qu'une. Lue aussi par le tri par gravité (story 6).
 */
export function categoriesEspece(e: EspeceCatalogue, { portee, region }: CibleLr): readonly string[] {
  const lp = e.lr_portees
  if (!lp) return []
  if (portee === 'regionale') {
    return lp.regionale.filter((r) => region === null || r.cd_sig === region).map((r) => r.code)
  }
  const code = lp[portee]
  return code ? [code] : []
}

/**
 * L'espèce passe-t-elle le filtre Liste rouge ? Une espèce non évaluée dans la portée est EXCLUE :
 * « LR nationale : VU » ne garde que des espèces dont la fiche dit VU en nationale. Sans catégorie
 * cochée, le filtre ne filtre rien.
 */
export function especeRetenueLr(e: EspeceCatalogue, filtre: FiltreLr): boolean {
  if (filtre.categories.length === 0) return true
  return categoriesEspece(e, filtre).some((c) => filtre.categories.includes(c))
}

/** Libellés de statut d'une espèce, ceux que filtre le territoire (un statut sans libellé n'en est pas un). */
function libellesRegl(e: EspeceCatalogue): string[] {
  return (e.statuts_regl ?? []).map((s) => s.label).filter((l) => l !== '')
}

/**
 * L'espèce passe-t-elle le filtre réglementaire ? « Au moins un des types cochés » (OU, AC7), même
 * règle que `filterSpecies` du territoire (`filterUtils.ts`), « Non réglementé » compris.
 */
export function especeRetenueRegl(e: EspeceCatalogue, valeurs: readonly string[]): boolean {
  if (valeurs.length === 0) return true
  if (e.statuts_regl === undefined) return false
  const libelles = libellesRegl(e)
  return valeurs.some((v) => (v === NON_REGLEMENTE ? libelles.length === 0 : libelles.includes(v)))
}

// ─── Domaine (catalogue entier) ──────────────────────────────────────────────

/** Portées à catégorie unique par espèce (la régionale, par région, est à part). */
type PorteeSimple = Exclude<PorteeLrAccueil, 'regionale'>
const PORTEES_SIMPLES: readonly PorteeSimple[] = ['nationale', 'europeenne', 'mondiale']

export interface DomaineStatutsCatalogue {
  /** Ce que le flux porte (AC8) : colonnes absentes ⇒ filtre masqué. */
  disponibles: { lr: boolean; regl: boolean }
  lr: {
    /** Catégories présentes, rangées par gravité. Seules celles que l'adresse sait écrire. */
    parPortee: Record<PorteeSimple, string[]>
    /** Régions courantes portant au moins une catégorie, triées. */
    regions: string[]
    parRegion: Map<string, string[]>
  }
  /** Libellés présents (tri français), puis `NON_REGLEMENTE` si une espèce n'en porte aucun. */
  regl: string[]
}

const CATEGORIES_ECRIVABLES: ReadonlySet<string> = new Set(CATEGORIES_LR_ACCUEIL)

function parGravite(codes: Iterable<string>): string[] {
  return [...codes].sort((a, b) => lrSeverityRank(a) - lrSeverityRank(b) || a.localeCompare(b))
}

/**
 * Le domaine des deux filtres sur le catalogue ENTIER (après le périmètre de règnes, déjà appliqué
 * par la route). Il ne dépend d'aucun filtre : poser une catégorie ne fait disparaître ni une
 * portée ni une pastille (même règle que la valeur unique, story 4).
 */
export function domaineStatutsCatalogue(catalogue: readonly EspeceCatalogue[]): DomaineStatutsCatalogue {
  const disponibles = filtresCatalogueDisponibles(catalogue)
  const simples = Object.fromEntries(PORTEES_SIMPLES.map((p) => [p, new Set<string>()])) as Record<PorteeSimple, Set<string>>
  const regions = new Map<string, Set<string>>()
  const libelles = new Set<string>()
  let sansStatut = false
  for (const e of catalogue) {
    const lp = e.lr_portees
    if (lp) {
      for (const p of PORTEES_SIMPLES) {
        const c = lp[p]
        if (c && CATEGORIES_ECRIVABLES.has(c)) simples[p].add(c)
      }
      for (const r of lp.regionale) {
        if (!CATEGORIES_ECRIVABLES.has(r.code)) continue
        let s = regions.get(r.cd_sig)
        if (!s) regions.set(r.cd_sig, (s = new Set()))
        s.add(r.code)
      }
    }
    if (e.statuts_regl !== undefined) {
      const ls = libellesRegl(e)
      if (ls.length === 0) sansStatut = true
      for (const l of ls) libelles.add(l)
    }
  }
  const regl = [...libelles].sort((a, b) => a.localeCompare(b, 'fr'))
  if (sansStatut) regl.push(NON_REGLEMENTE)
  return {
    disponibles: { lr: disponibles.lrParPortee, regl: disponibles.reglementaire },
    lr: {
      parPortee: Object.fromEntries(PORTEES_SIMPLES.map((p) => [p, parGravite(simples[p])])) as Record<PorteeSimple, string[]>,
      regions: [...regions.keys()].sort(),
      parRegion: new Map([...regions].map(([cd, s]) => [cd, parGravite(s)])),
    },
    regl,
  }
}

/** Catégories présentes dans une portée ciblée. Régionale sans région : l'union des régions. */
export function categoriesDuDomaine(d: DomaineStatutsCatalogue, { portee, region }: CibleLr): string[] {
  if (portee !== 'regionale') return d.lr.parPortee[portee]
  if (region !== null) return d.lr.parRegion.get(region) ?? []
  return parGravite(new Set([...d.lr.parRegion.values()].flat()))
}

// ─── Portées ─────────────────────────────────────────────────────────────────

/** Entrée du registre arbre de chaque portée (story 2). */
const CLE_ARBRE_PORTEE: Record<PorteeLrAccueil, ArbreFilterKey> = {
  regionale: 'lr_regionale',
  nationale: 'lr_nationale',
  europeenne: 'lr_europeenne',
  mondiale: 'lr_mondiale',
}

/** Les portées activées par l'admin, dans l'ordre du réglage. Aucun réglage : aucune (défaut éteint). */
export function porteesLrActivees(cles: readonly ArbreFilterKey[] | undefined): PorteeLrAccueil[] {
  if (!cles) return []
  const out: PorteeLrAccueil[] = []
  for (const cle of cles) {
    const p = PORTEES_LR_ACCUEIL.find((x) => CLE_ARBRE_PORTEE[x] === cle)
    if (p && !out.includes(p)) out.push(p)
  }
  return out
}

/** Le réglementaire est-il activé par l'admin ? */
export function reglActive(cles: readonly ArbreFilterKey[] | undefined): boolean {
  return cles?.includes('statuts_regl') ?? false
}

/**
 * Les portées proposées (AC1) : activées par l'admin ET présentes dans les données. « Régionale
 * (autre région) » n'existe pas ici : le flux ne la sert pas (AC4).
 */
export function porteesLrOffertes(d: DomaineStatutsCatalogue, activees: readonly PorteeLrAccueil[]): PorteeLrAccueil[] {
  if (!d.disponibles.lr) return []
  return activees.filter((p) => (p === 'regionale' ? d.lr.regions.length > 0 : d.lr.parPortee[p].length > 0))
}

/** La portée active : la choisie si elle est proposée, sinon la première proposée. */
export function porteeLrEffective(
  choisie: string | null | undefined,
  offertes: readonly PorteeLrAccueil[]
): PorteeLrAccueil | null {
  const p = offertes.find((x) => x === choisie)
  return p ?? offertes[0] ?? null
}

/**
 * La région active de la portée régionale : `null` quand le tenant n'en porte qu'une (aucun
 * sous-sélecteur, AC4, et une adresse sans région) ; sinon la choisie si elle existe, ou la première.
 */
export function regionLrEffective(choisie: string | null | undefined, d: DomaineStatutsCatalogue): string | null {
  const regions = d.lr.regions
  if (regions.length <= 1) return null
  return regions.find((r) => r === choisie) ?? regions[0]
}

/** AC3 : changer de portée garde les catégories cochées qui existent dans la nouvelle. */
export function categoriesConservees(categories: readonly string[], cible: CibleLr, d: DomaineStatutsCatalogue): string[] {
  const domaine = categoriesDuDomaine(d, cible)
  return categories.filter((c) => domaine.includes(c))
}

// ─── Rendu et arrivée ────────────────────────────────────────────────────────

/**
 * Le contrôle réglementaire est-il rendu ? Activé par l'admin, colonnes servies (AC8), et plus
 * d'une valeur sur le catalogue entier (AC9, règle de valeur unique de la story 4).
 */
export function reglRendu(d: DomaineStatutsCatalogue, cles: readonly ArbreFilterKey[] | undefined): boolean {
  return reglActive(cles) && d.disponibles.regl && d.regl.length > 1
}

/**
 * Ce qu'un lien d'arrivée peut poser (AC10), confronté au catalogue et au réglage admin. Tout ce
 * qui ne se résout pas disparaît en silence, jamais un écran vide : portée non proposée, région
 * inconnue (remplacée par la région active), catégorie ou valeur absente du domaine. Un filtre
 * dont le contrôle n'est pas rendu est écarté : le visiteur ne pourrait pas le retirer.
 */
export function resoudreStatutsArrivee(
  demande: { lr: EtatFiltresAccueil['lr']; regl: readonly string[] },
  d: DomaineStatutsCatalogue,
  cles: readonly ArbreFilterKey[] | undefined
): { lr: FiltreLr | null; regl: string[] } {
  let lr: FiltreLr | null = null
  if (demande.lr && porteesLrOffertes(d, porteesLrActivees(cles)).includes(demande.lr.portee)) {
    const portee = demande.lr.portee
    const region = portee === 'regionale' ? regionLrEffective(demande.lr.region, d) : null
    const categories = categoriesConservees(demande.lr.categories, { portee, region }, d)
    if (categories.length > 0) lr = { portee, region, categories }
  }
  const regl = reglRendu(d, cles) ? demande.regl.filter((v) => d.regl.includes(v)) : []
  return { lr, regl }
}

// ─── Options (nombre d'espèces) ──────────────────────────────────────────────

export interface OptionLr {
  value: string
  label: string
  /** Intitulé UICN (« Vulnérable »), en infobulle et dans le nom accessible. */
  titre: string
  nbEspeces: number
}

export interface OptionRegl {
  value: string
  label: string
  nbEspeces: number
}

/**
 * Chaque catégorie du DOMAINE de la portée, avec ses espèces dans `sousCatalogue` (le catalogue
 * filtré par les AUTRES filtres, comme les rangs de la story 4). Une catégorie à zéro reste
 * listée : les pastilles ne bougent pas sous les doigts. Comptage par `addEspeceNum` (INV-004).
 */
export function optionsLr(sousCatalogue: readonly EspeceCatalogue[], cible: CibleLr, d: DomaineStatutsCatalogue): OptionLr[] {
  const domaine = categoriesDuDomaine(d, cible)
  const especes = new Map(domaine.map((c) => [c, new Set<number>()]))
  for (const e of sousCatalogue) {
    for (const c of new Set(categoriesEspece(e, cible))) {
      const s = especes.get(c)
      if (s) addEspeceNum(s, e)
    }
  }
  return domaine.map((c) => ({ value: c, label: c, titre: getIucnCategoryLabel(c), nbEspeces: especes.get(c)!.size }))
}

/** Chaque valeur du domaine réglementaire, avec ses espèces dans `sousCatalogue` (voir `optionsLr`). */
export function optionsRegl(sousCatalogue: readonly EspeceCatalogue[], d: DomaineStatutsCatalogue): OptionRegl[] {
  const especes = new Map(d.regl.map((v) => [v, new Set<number>()]))
  for (const e of sousCatalogue) {
    if (e.statuts_regl === undefined) continue
    const libelles = libellesRegl(e)
    const valeurs = libelles.length === 0 ? [NON_REGLEMENTE] : new Set(libelles)
    for (const v of valeurs) {
      const s = especes.get(v)
      if (s) addEspeceNum(s, e)
    }
  }
  return d.regl.map((v) => ({ value: v, label: v, nbEspeces: especes.get(v)!.size }))
}

// ─── Pilules (AC5) ───────────────────────────────────────────────────────────

/** Libellé GÉNÉRIQUE d'une portée : le repli quand la base ne sert pas de nom de lieu (AC3). */
export const LIBELLE_PORTEE_ACCUEIL: Record<PorteeLrAccueil, string> = {
  regionale: 'Régionale',
  nationale: 'Nationale',
  europeenne: 'Européenne',
  mondiale: 'Mondiale',
}

/** L'adjectif d'une portée, en minuscules (« LR nationale », « Liste rouge nationale »). */
export const ADJECTIF_PORTEE: Record<PorteeLrAccueil, string> = {
  regionale: 'régionale',
  nationale: 'nationale',
  europeenne: 'européenne',
  mondiale: 'mondiale',
}

/**
 * Le nom de lieu d'une portée du sélecteur segmenté (« Hauts-de-France »), ou `null` : plusieurs
 * régions servies, ou aucun nom sûr. Story `backlog-lr-regionale-noms-de-lieux` (D1).
 */
export function lieuPortee(
  cible: CibleLr,
  d: DomaineStatutsCatalogue,
  libelles: LibellesPorteesLr | null | undefined
): string | null {
  return nomLieuPortee(cible.portee, cible.region, d.lr.regions, libelles)
}

/**
 * « Liste rouge Hauts-de-France : VU, EN » quand la base nomme le lieu (AC2) ; sinon « LR
 * nationale : VU, EN », et la région désignée par son nom ou son numéro, jamais par son code (AC3).
 */
export function libellePiluleLr(
  filtre: FiltreLr,
  libelles: LibellesPorteesLr | null = null,
  regionsServies: readonly string[] = []
): string {
  const categories = parGravite(filtre.categories).join(', ')
  const lieu = nomLieuPortee(filtre.portee, filtre.region, regionsServies, libelles)
  if (lieu) return `Liste rouge ${lieu} : ${categories}`
  const region = filtre.portee === 'regionale' && filtre.region ? ` (${libelleRegion(filtre.region, libelles)})` : ''
  return `LR ${ADJECTIF_PORTEE[filtre.portee]}${region} : ${categories}`
}

/** « Réglementaire : A ou B » : le « ou » dit la sémantique (AC7). */
export function libellePiluleRegl(valeurs: readonly string[]): string {
  return `Réglementaire : ${valeurs.join(' ou ')}`
}
