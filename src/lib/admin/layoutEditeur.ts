// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Les gestes de l'éditeur à sections de l'écran Graphiques : noyau PUR (story
 * `backlog-sommaire-14b-editeur-sections-admin`, T1).
 *
 * Il opère sur les `blocs` d'un monde (types de la story 4) : une racine de `stat` et de `section`,
 * chaque section ne contenant que des `stat` (profondeur 1). Chaque geste rend un NOUVEAU tableau,
 * jamais l'entrée mutée, et rend l'entrée elle-même quand il ne change rien.
 *
 * Deux invariants, prouvés par les tests : l'ensemble des clés de stats ne change jamais, et
 * supprimer une section ne change pas l'aplatissement (R14-6 : ses graphiques restent à leur
 * place, hors section).
 *
 * Une **ligne** est désignée par sa clé de stat ou par l'`id` de sa section : les deux espaces sont
 * disjoints (aucune clé de stat ne commence par `sec-`, story 4). Un **conteneur** est l'`id` d'une
 * section, ou `null` pour la racine.
 *
 * ⛔ **Aucune phrase ici** : la garde de rédaction ne parcourt pas `src/lib/**`. Les libellés de
 * l'écran vivent dans `src/components/admin/EditeurLayout.tsx`.
 *
 * Aucun React, aucun `pool`. Doc : `docs/admin-config/layout-config.md`, section « L'écran ».
 */
import { egalProfond } from '@/lib/adminDraft'
import {
  MAX_BLOCS_PAR_MONDE,
  MAX_SECTIONS_PAR_MONDE,
  cleTitreSection,
  type Bloc,
  type BlocContenu,
  type BlocSection,
  type BlocSectionEspece,
  type CouleurSection,
} from '@/lib/layoutConfig'

/** L'`id` d'une section, ou `null` pour la racine. */
export type Conteneur = string | null

type Blocs = readonly Bloc[]

const estSection = (b: Bloc): b is BlocSection => b.type === 'section'

/** Le contenu d'un conteneur, comme liste d'identifiants de ligne. */
function lignesDe(blocs: Blocs, conteneur: Conteneur): string[] | undefined {
  if (conteneur === null) return blocs.map(idDe)
  const s = blocs.find((b) => estSection(b) && b.id === conteneur) as BlocSection | undefined
  return s?.blocs.map((b) => b.cle)
}

const idDe = (b: Bloc): string => (estSection(b) ? b.id : b.cle)

// ─── Création et modification ────────────────────────────────────────────────

const TITRE_PAR_DEFAUT = 'Nouvelle section'

/**
 * Le titre d'une section neuve : `Nouvelle section`, puis le premier numéro libre (2, 3…), unique
 * au sens de la story 4 (après `trim`, sans casse). Une donnée de la section, pas un libellé de
 * l'écran : l'admin la renomme.
 */
export function titreParDefaut(existants: readonly string[]): string {
  const pris = new Set(existants.map(cleTitreSection))
  if (!pris.has(cleTitreSection(TITRE_PAR_DEFAUT))) return TITRE_PAR_DEFAUT
  for (let n = 2; ; n++) {
    const titre = `${TITRE_PAR_DEFAUT} ${n}`
    if (!pris.has(cleTitreSection(titre))) return titre
  }
}

/** Les blocs d'un monde, tous niveaux confondus (la borne de la story 4). */
function compterBlocs(blocs: Blocs): number {
  return blocs.reduce((n, b) => n + 1 + (estSection(b) ? b.blocs.length : 0), 0)
}

/** Une section de plus tient-elle dans les bornes (30 sections, 200 blocs) ? */
export function peutAjouterSection(blocs: Blocs): boolean {
  return blocs.filter(estSection).length < MAX_SECTIONS_PAR_MONDE && compterBlocs(blocs) < MAX_BLOCS_PAR_MONDE
}

/**
 * Ajoute une section vide en fin de racine. ⛔ `genererId` est `genererIdSection` du noyau de la
 * story 4 (R4-9), jamais un générateur local : il reçoit les `id` existants.
 */
export function ajouterSection(blocs: Blocs, genererId: (existants: ReadonlySet<string>) => string): { blocs: Bloc[]; id: string } {
  const sections = blocs.filter(estSection)
  const id = genererId(new Set(sections.map((s) => s.id)))
  const titre = titreParDefaut(sections.map((s) => s.titre))
  return { blocs: [...blocs, { type: 'section', id, titre, blocs: [] }], id }
}

/**
 * Les champs qu'un admin règle sur une section. Une clé présente à `undefined` RETIRE le champ ;
 * une clé absente le laisse. `couleur` absente retire `style` : « Par défaut » n'écrit jamais
 * `'accent'` (R14-7).
 */
export interface ChampsSection {
  titre?: string
  description?: string | undefined
  couleur?: CouleurSection | undefined
  disponibilite?: BlocSectionEspece['disponibilite']
  min_rang?: BlocSectionEspece['min_rang']
  min_rang_sens?: BlocSectionEspece['min_rang_sens']
}

const CHAMPS_OPTIONNELS = ['description', 'disponibilite', 'min_rang', 'min_rang_sens'] as const

export function modifierSection(blocs: Blocs, id: string, patch: ChampsSection): Bloc[] {
  const i = blocs.findIndex((b) => estSection(b) && b.id === id)
  if (i === -1) return blocs as Bloc[]
  const avant = blocs[i] as BlocSectionEspece
  const apres: BlocSectionEspece = { ...avant }
  if (patch.titre !== undefined) apres.titre = patch.titre
  for (const champ of CHAMPS_OPTIONNELS) {
    if (!Object.hasOwn(patch, champ)) continue
    const valeur = patch[champ]
    if (valeur === undefined) delete apres[champ]
    else (apres as unknown as Record<string, unknown>)[champ] = valeur
  }
  if (Object.hasOwn(patch, 'couleur')) {
    if (patch.couleur === undefined) delete apres.style
    else apres.style = { couleur: patch.couleur }
  }
  return blocs.map((b, j) => (j === i ? apres : b))
}

/** R14-6 : la section est remplacée, à sa place, par ses graphiques dans leur ordre, hors section. */
export function supprimerSection(blocs: Blocs, id: string): Bloc[] {
  return blocs.flatMap((b): Bloc[] => (estSection(b) && b.id === id ? [...b.blocs] : [b]))
}

// ─── Lecture ─────────────────────────────────────────────────────────────────

/** Le conteneur d'une ligne ; `undefined` si la ligne est introuvable. */
export function conteneurDe(blocs: Blocs, ligne: string): Conteneur | undefined {
  for (const b of blocs) {
    if (idDe(b) === ligne) return null
    if (estSection(b) && b.blocs.some((s) => s.cle === ligne)) return b.id
  }
  return undefined
}

/** La place d'une ligne dans son conteneur, comptée à partir de 1 (les annonces la lisent). */
export function positionDe(blocs: Blocs, ligne: string): { conteneur: Conteneur; position: number; total: number } | null {
  const conteneur = conteneurDe(blocs, ligne)
  if (conteneur === undefined) return null
  const lignes = lignesDe(blocs, conteneur)!
  return { conteneur, position: lignes.indexOf(ligne) + 1, total: lignes.length }
}

/** Les sections dont le titre est vide après `trim`. */
export function titresVides(blocs: Blocs): Set<string> {
  return new Set(blocs.filter(estSection).filter((s) => s.titre.trim() === '').map((s) => s.id))
}

/** Les sections dont le titre, non vide, en égale un autre après `trim` et sans casse (R4-19) : toutes signalées. */
export function titresEnDouble(blocs: Blocs): Set<string> {
  const parTitre = new Map<string, string[]>()
  for (const s of blocs.filter(estSection)) {
    const cle = cleTitreSection(s.titre)
    if (cle === '') continue
    parTitre.set(cle, [...(parTitre.get(cle) ?? []), s.id])
  }
  return new Set([...parTitre.values()].filter((ids) => ids.length > 1).flat())
}

/** Les graphiques d'une section et combien sont désactivés, lus sur les attributs de l'écran. */
export function compterGraphiques(section: BlocSection, active: (cle: string) => boolean): { total: number; desactives: number } {
  const cles = section.blocs.map((b) => b.cle)
  return { total: cles.length, desactives: cles.filter((c) => !active(c)).length }
}

/** Deux arbres égaux par valeur (un champ à `undefined` vaut un champ absent). */
export function blocsEgaux(a: Blocs, b: Blocs): boolean {
  return egalProfond(a, b)
}

// ─── Déplacer ────────────────────────────────────────────────────────────────

/** Où poser une ligne : un conteneur et l'index qu'elle y occupera, comptés SANS elle. */
export interface Cible {
  conteneur: Conteneur
  index: number
}

/** Retire une ligne de l'arbre ; rend le bloc retiré. */
function retirer(blocs: Blocs, ligne: string): { reste: Bloc[]; bloc: Bloc } | null {
  const i = blocs.findIndex((b) => idDe(b) === ligne)
  if (i !== -1) return { reste: blocs.filter((_, j) => j !== i), bloc: blocs[i] }
  for (let j = 0; j < blocs.length; j++) {
    const s = blocs[j]
    if (!estSection(s)) continue
    const k = s.blocs.findIndex((b) => b.cle === ligne)
    if (k === -1) continue
    const sansLigne: BlocSection = { ...s, blocs: s.blocs.filter((_, m) => m !== k) }
    return { reste: blocs.map((b, m) => (m === j ? sansLigne : b)), bloc: s.blocs[k] }
  }
  return null
}

/**
 * Pose une ligne à la cible. Une section ne va jamais dans une section (profondeur 1) : une cible
 * invalide rend les blocs inchangés.
 */
export function placer(blocs: Blocs, ligne: string, cible: Cible): Bloc[] {
  const r = retirer(blocs, ligne)
  if (!r) return blocs as Bloc[]
  const { reste, bloc } = r
  let suivant: Bloc[]
  if (cible.conteneur === null) {
    const index = Math.min(Math.max(0, cible.index), reste.length)
    suivant = [...reste.slice(0, index), bloc, ...reste.slice(index)]
  } else {
    if (estSection(bloc)) return blocs as Bloc[]
    const j = reste.findIndex((b) => estSection(b) && b.id === cible.conteneur)
    if (j === -1) return blocs as Bloc[]
    const s = reste[j] as BlocSection
    const index = Math.min(Math.max(0, cible.index), s.blocs.length)
    const contenu: BlocContenu[] = [...s.blocs.slice(0, index), bloc as BlocContenu, ...s.blocs.slice(index)]
    suivant = reste.map((b, m) => (m === j ? { ...s, blocs: contenu } : b))
  }
  return blocsEgaux(suivant, blocs) ? (blocs as Bloc[]) : suivant
}

/** Monter ou descendre d'un rang dans son conteneur : une section parmi la racine, avec ses graphiques. */
function decaler(blocs: Blocs, ligne: string, pas: -1 | 1): Bloc[] {
  const p = positionDe(blocs, ligne)
  if (!p) return blocs as Bloc[]
  const index = p.position - 1 + pas
  if (index < 0 || index >= p.total) return blocs as Bloc[]
  return placer(blocs, ligne, { conteneur: p.conteneur, index })
}

export const monter = (blocs: Blocs, ligne: string): Bloc[] => decaler(blocs, ligne, -1)
export const descendre = (blocs: Blocs, ligne: string): Bloc[] => decaler(blocs, ligne, 1)

/** Désactivé en bord de conteneur, ou pour une ligne introuvable. */
export function peutMonter(blocs: Blocs, ligne: string): boolean {
  const p = positionDe(blocs, ligne)
  return p !== null && p.position > 1
}

export function peutDescendre(blocs: Blocs, ligne: string): boolean {
  const p = positionDe(blocs, ligne)
  return p !== null && p.position < p.total
}

/** « Déplacer vers » d'un graphique : en fin du conteneur choisi (`null` : hors section). */
export function deplacerVers(blocs: Blocs, cle: string, destination: Conteneur): Bloc[] {
  const conteneur = conteneurDe(blocs, cle)
  if (conteneur === undefined || blocs.some((b) => idDe(b) === cle && estSection(b))) return blocs as Bloc[]
  const lignes = lignesDe(blocs, destination)
  if (!lignes) return blocs as Bloc[]
  // Compté sans la ligne : elle quitte peut-être ce même conteneur.
  return placer(blocs, cle, { conteneur: destination, index: lignes.filter((l) => l !== cle).length })
}

/** « Déplacer vers » d'une section : en premier (`null`), ou juste après la section choisie. */
export function deplacerSectionVers(blocs: Blocs, id: string, apres: string | null): Bloc[] {
  if (!blocs.some((b) => estSection(b) && b.id === id) || apres === id) return blocs as Bloc[]
  if (apres === null) return placer(blocs, id, { conteneur: null, index: 0 })
  const sansElle = blocs.filter((b) => idDe(b) !== id)
  const j = sansElle.findIndex((b) => estSection(b) && b.id === apres)
  if (j === -1) return blocs as Bloc[]
  return placer(blocs, id, { conteneur: null, index: j + 1 })
}

/**
 * Ce que survole un glisser au moment du dépôt :
 * - une **ligne** (`id`), avec son conteneur quand le glisser le connaît (`undefined` sinon) et,
 *   sur le titre d'une section, la moitié survolée ;
 * - la **zone de dépôt** d'une section (`zone`), qui reçoit en fin, et rend une section vide utile.
 */
export type Survol =
  | { id: string; conteneur?: Conteneur; moitie?: 'haute' | 'basse' }
  | { zone: string }

/**
 * La cible d'un dépôt (AC11, AC12), ou `null` quand le dépôt ne change rien.
 *
 * - **Une section** reste à la racine : elle prend la place, à la racine, du bloc survolé ou de la
 *   section qui le contient (sémantique de `arrayMove`) ; jamais dans une section, même sur la
 *   moitié basse d'un titre.
 * - **Un graphique**, sur une ligne de son conteneur : sémantique de `arrayMove`. Sur une ligne
 *   d'un autre conteneur : juste avant elle. Sur le titre d'une section : moitié haute, hors
 *   section juste avant elle ; moitié basse (ou inconnue), première place dans la section. Sur une
 *   zone : en fin de section.
 * - **Introuvable** (ligne inconnue, conteneur connu) : en FIN du conteneur visé, jamais en tête
 *   (leçon de `SortableToggleList`, `handleDragEndSections`). Ni ligne ni conteneur connus : rien.
 */
export function cibleDeGlisser(blocs: Blocs, actif: string, survol: Survol | null): Cible | null {
  if (!survol) return null
  const depart = conteneurDe(blocs, actif)
  if (depart === undefined) return null
  const actifEstSection = blocs.some((b) => estSection(b) && b.id === actif)
  const racine = blocs.map(idDe)
  const racineSansActif = racine.filter((l) => l !== actif)
  /** La ligne de racine qui porte `ligne` : elle-même, ou sa section. */
  const ligneDeRacine = (ligne: string): string | undefined => {
    const c = conteneurDe(blocs, ligne)
    return c === undefined ? undefined : c === null ? ligne : c
  }

  if ('zone' in survol) {
    const contenu = lignesDe(blocs, survol.zone)
    if (!contenu) return null
    if (actifEstSection) return { conteneur: null, index: racine.indexOf(survol.zone) }
    return { conteneur: survol.zone, index: contenu.filter((l) => l !== actif).length }
  }

  const conteneurSurvol = conteneurDe(blocs, survol.id)
  if (conteneurSurvol === undefined) {
    // Introuvable : en fin du conteneur visé, s'il est connu.
    if (survol.conteneur === undefined || actifEstSection) return null
    const lignes = lignesDe(blocs, survol.conteneur)
    return lignes ? { conteneur: survol.conteneur, index: lignes.filter((l) => l !== actif).length } : null
  }

  if (actifEstSection) {
    const cible = ligneDeRacine(survol.id)!
    return { conteneur: null, index: racine.indexOf(cible) }
  }

  // Un graphique sur le titre d'une section.
  if (blocs.some((b) => estSection(b) && b.id === survol.id)) {
    if (survol.moitie === 'haute') return { conteneur: null, index: racineSansActif.indexOf(survol.id) }
    return { conteneur: survol.id, index: 0 }
  }

  const lignes = lignesDe(blocs, conteneurSurvol)!
  if (conteneurSurvol === depart) return { conteneur: depart, index: lignes.indexOf(survol.id) }
  return { conteneur: conteneurSurvol, index: lignes.indexOf(survol.id) }
}

/** Le dépôt d'un glisser : `cibleDeGlisser` appliquée. */
export function deplacerParGlisser(blocs: Blocs, actif: string, survol: Survol | null): Bloc[] {
  const cible = cibleDeGlisser(blocs, actif, survol)
  return cible ? placer(blocs, actif, cible) : (blocs as Bloc[])
}
