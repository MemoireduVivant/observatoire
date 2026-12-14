// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story `backlog-especes-vue-derivee-du-filtre-2` (C5) : **ce que le bouton Précédent de `/especes`
 * restaure**, en fonctions PURES (aucun React, aucun `window`, aucun store).
 *
 * Décision du 2026-09-24 : Précédent défait un geste de NAVIGATION de l'arbre
 * (double clic, clic dans le fil principal, corbeille), via `history.state` portant le filtre de
 * lignée ET la racine de zoom. ⛔ **Aucun paramètre d'URL** : l'état de vue ne vit pas dans
 * l'adresse. Le partage passe par un lien fabriqué au clic, lu une fois à l'arrivée puis retiré
 * (`lienVueEspeces.ts`) : à l'état stable, l'adresse ne porte toujours aucun état de vue.
 *
 * H1 : une clé unique, `obsVueArbre`, posée À CÔTÉ des clés internes de Next.js dans
 * `history.state`. Ce qu'elle porte :
 *  - `lignee` : les CINQ clés de lignée du filtre (multi-valuées comprises). Les filtres hors
 *    lignée (groupe, statuts, années) n'y sont pas et Précédent ne les touche pas ;
 *  - `activeNode` : le nœud actif du store (sérialisable) ;
 *  - `racineZoom` : la racine STOCKÉE, pas `racineVue`, qui se re-dérive.
 *
 * ⛔⛔ **Next.js 15 recharge la page au Précédent sur toute entrée qui ne porte pas `__NA`**
 * (`app-router.js`, `window.location.reload()`). D'où `avecVueHistorique`, qui part TOUJOURS de
 * l'état existant : ne jamais passer un objet neuf à `pushState` / `replaceState` (garde statique
 * dans `historiqueVueArbre.page.test.tsx`).
 */
import type { SupraCoord } from '@/components/dashboards/representations/types'
import type { ActiveNode, LigneeFiltre, TaxoLineageKey } from '@/store/slices/types'
import { memeNoeud } from './vueArbre'

/** Clé de `history.state` réservée à la vue de l'arbre. Une seule, pour ne rien disperser. */
export const CLE_HISTORIQUE = 'obsVueArbre'

/**
 * Délai (ms) avant d'inscrire l'état courant dans l'entrée d'historique courante (H2).
 *
 * ⛔ **Structurel, pas un réglage.** Le premier `click` d'un double clic pose le filtre (M3,
 * instantané). Inscrit aussitôt, l'entrée courante porterait « taxon filtré, non zoomé » avant
 * l'arrivée du `dblclick`, et Précédent ramènerait à cet état intermédiaire au lieu de la vue
 * d'avant le geste. Différée, l'inscription est ANNULÉE par le double clic qui la suit.
 * ⚠️ Ce n'est PAS une temporisation du geste (la story 1 les exclut) : filtre, dessin et KPI
 * restent instantanés ; seule l'écriture comptable dans l'historique attend.
 */
export const DELAI_INSCRIPTION_MS = 500

/**
 * Écart maximal (ms) entre un simple clic et le double clic qui le suit pour que ce clic soit
 * tenu pour le PREMIER `click` du même geste (revue de code, 2026-09-29). Le navigateur ne
 * déclenche `dblclick` qu'au délai système du visiteur (500 ms par défaut, jusqu'à 900 ms sous
 * Windows, plus sous macOS en réglage d'accessibilité) : la borne n'a qu'à écarter un clic
 * ANCIEN sur le même nœud suivi d'un Maj+Entrée, jamais à trancher un vrai double clic.
 */
export const DELAI_DOUBLE_CLIC_MAX_MS = 2000

/** Les cinq clés de lignée, du règne à la famille. */
const CLES_LIGNEE: readonly TaxoLineageKey[] = [
  'selectedRegne',
  'selectedPhylum',
  'selectedClasse',
  'selectedOrdre',
  'selectedFamille',
]

const RANGS_SUPRA = new Set(['regne', 'phylum', 'classe', 'ordre', 'famille'])

/** Ce que porte une entrée d'historique de `/especes` (H1). */
export interface VueArbreHistorique {
  v: 1
  lignee: LigneeFiltre
  activeNode: ActiveNode | null
  racineZoom: SupraCoord | null
}

/** Les cinq clés de lignée d'un état de filtres, rien d'autre. */
export function ligneeDepuisFiltres(filters: Record<TaxoLineageKey, unknown>): LigneeFiltre {
  const out = {} as LigneeFiltre
  for (const k of CLES_LIGNEE) {
    const v = filters[k]
    out[k] = Array.isArray(v) ? [...(v as string[])] : ((v ?? null) as string | null)
  }
  return out
}

const estObjet = (x: unknown): x is Record<string, unknown> => typeof x === 'object' && x !== null && !Array.isArray(x)

function valeurLigneeValide(x: unknown): boolean {
  return x === null || typeof x === 'string' || (Array.isArray(x) && x.every((e) => typeof e === 'string'))
}

function racineValide(x: unknown): boolean {
  if (x === null) return true
  return estObjet(x) && x.kind === 'supra' && typeof x.rang === 'string' && RANGS_SUPRA.has(x.rang) && typeof x.lbNom === 'string'
}

function noeudActifValide(x: unknown): boolean {
  if (x === null) return true
  if (!estObjet(x) || typeof x.nom !== 'string' || typeof x.rang !== 'string') return false
  if (x.rang === 'espece') return typeof x.cdRef === 'number' && estObjet(x.espece)
  return (
    RANGS_SUPRA.has(x.rang) &&
    (x.cdRef === null || typeof x.cdRef === 'number') &&
    typeof x.nbObs === 'number' &&
    typeof x.nbEspeces === 'number'
  )
}

/**
 * Lit la vue d'une entrée d'historique, ou `null`. **Défensive par principe** (H4) : une entrée
 * antérieure à l'arrivée sur la page, d'une autre version, ou dont Next a effacé la clé ne doit
 * JAMAIS être devinée. Rien d'autre qu'un objet complètement bien formé ne passe.
 */
export function lireVueHistorique(state: unknown): VueArbreHistorique | null {
  if (!estObjet(state)) return null
  const vue = state[CLE_HISTORIQUE]
  if (!estObjet(vue) || vue.v !== 1) return null
  const lignee = vue.lignee
  if (!estObjet(lignee) || !CLES_LIGNEE.every((k) => k in lignee && valeurLigneeValide(lignee[k]))) return null
  if (!('activeNode' in vue) || !noeudActifValide(vue.activeNode)) return null
  if (!('racineZoom' in vue) || !racineValide(vue.racineZoom)) return null
  return {
    v: 1,
    lignee: ligneeDepuisFiltres(lignee as Record<TaxoLineageKey, unknown>),
    activeNode: vue.activeNode as ActiveNode | null,
    racineZoom: vue.racineZoom as SupraCoord | null,
  }
}

/**
 * L'état d'historique à passer à `pushState` / `replaceState` : **toutes** les clés existantes
 * (dont `__NA` et l'arbre du routeur de Next.js) plus la nôtre. Un état absent ou non objet
 * donne un objet neuf (jamais un throw) ; il n'arrive pas sous Next, qui pose toujours le sien.
 */
export function avecVueHistorique(state: unknown, vue: VueArbreHistorique): Record<string, unknown> {
  return { ...(estObjet(state) ? state : {}), [CLE_HISTORIQUE]: vue }
}

function memeValeurLignee(a: string | string[] | null, b: string | string[] | null): boolean {
  if (Array.isArray(a) || Array.isArray(b)) {
    return Array.isArray(a) && Array.isArray(b) && a.length === b.length && a.every((x, i) => x === b[i])
  }
  return a === b
}

function memeNoeudActif(a: ActiveNode | null, b: ActiveNode | null): boolean {
  if (a === null || b === null) return a === b
  return a.rang === b.rang && a.nom === b.nom && a.cdRef === b.cdRef
}

/**
 * Égalité STRUCTURELLE de deux vues (tableaux comparés élément par élément, ordre compris). C'est
 * elle qui empêche une réécriture ou un empilement sans objet : Safari limite l'API History
 * (~100 appels / 30 s) et lève `SecurityError`, et une entrée morte obligerait le visiteur à
 * « dépiler » un écran identique.
 */
export function memeVue(a: VueArbreHistorique | null, b: VueArbreHistorique | null): boolean {
  if (a === null || b === null) return a === b
  return (
    CLES_LIGNEE.every((k) => memeValeurLignee(a.lignee[k], b.lignee[k])) &&
    memeNoeudActif(a.activeNode, b.activeNode) &&
    (a.racineZoom === null ? b.racineZoom === null : memeNoeud(a.racineZoom, b.racineZoom))
  )
}

/**
 * Vue « au repos » : aucune clé de lignée, aucun nœud actif, aucune racine de zoom. C'est l'état
 * que rend la corbeille ; un Précédent qui y revient doit replier la table comme elle (revue de
 * code, 2026-09-29).
 */
export function estVueVide(vue: VueArbreHistorique): boolean {
  return (
    CLES_LIGNEE.every((k) => {
      const v = vue.lignee[k]
      return v === null || (Array.isArray(v) && v.length === 0)
    }) &&
    vue.activeNode === null &&
    vue.racineZoom === null
  )
}
