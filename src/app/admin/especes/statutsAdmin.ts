// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Outils d'écran de `statuts_config`, partagés par les deux pages qui l'écrivent depuis la story
 * backlog-admin-14a (AC8) : « Page Espèces » écrit la moitié `carte` (pastille, Liste rouge
 * privilégiée) et la moitié `patrimoniale` (story `backlog-patrimoniale-definition-instance`),
 * « Fiche espèce et taxon » la moitié `fiche` (listes et familles masquées).
 *
 * ⛔ **Chaque page poste la clé ENTIÈRE, sa moitié éditée et l'AUTRE moitié telle que persistée.**
 * `statuts_config` n'a pas d'écriture par chemin (la story 02 ne traite que `features`) : poster
 * une moitié seule effacerait l'autre, `.strict()` du schéma à l'appui. Extrait de l'ancien
 * `FonctionnalitesPanel`, où un seul écran écrivait les quatre champs.
 */
import { cleFamille } from '@/lib/statutsConfig'
import type { DefinitionPatrimoniale } from '@/lib/patrimoniale'
import { libelleRegion } from '@/lib/especes/libellesPorteesLr'
import type { RegionLrPresente } from '@/lib/regionRefInventaire'

/** La moitié `carte` telle que l'écran la manipule (camelCase résolu). */
export interface MoitieCarte {
  pilule: boolean
  listePreferee: string | null
}

/** La moitié `fiche` telle que l'écran la manipule (camelCase résolu). */
export interface MoitieFiche {
  listesMasquees: string[]
  famillesMasquees: string[]
}

/**
 * Empreinte comparable d'une composition de statuts RÉSOLUE — l'ordre des masques n'est pas
 * signifiant, donc il est normalisé avant comparaison : sans ça, cocher puis recocher une case
 * ferait écrire une ligne DB identique à la précédente.
 *
 * ⚠️ **Dédoublonné, pas seulement trié.** Deux `onChange` batchés sur la même case poussaient deux
 * fois la même clé : l'empreinte bougeait, une ligne DB était écrite pour rien, et le cache 24 h du
 * catalogue était revalidé — jusqu'à ce que le `.max(200)` de Zod rejette TOUT enregistrement.
 */
export function empreinteStatuts(c: { carte: MoitieCarte; fiche: MoitieFiche; patrimoniale: DefinitionPatrimoniale }): string {
  const ensemble = (v: Iterable<string>): string[] => [...new Set(v)].sort()
  return JSON.stringify([
    c.carte.pilule,
    c.carte.listePreferee,
    ensemble(c.fiche.listesMasquees),
    ensemble(c.fiche.famillesMasquees.map(cleFamille)),
    // Story `backlog-patrimoniale-definition-instance` : la troisième moitié, ensemble trié.
    ensemble(c.patrimoniale.categoriesLr),
    c.patrimoniale.protection,
  ])
}

/** Empreinte de la seule moitié `patrimoniale` : la carte « Espèces patrimoniales » dit si ELLE a changé. */
export function empreintePatrimoniale(d: DefinitionPatrimoniale): string {
  return JSON.stringify([[...d.categoriesLr].sort(), d.protection])
}

/**
 * Libellé d'une Liste rouge dans l'écran admin — le libellé de la base, qualifié par son
 * `niveau_admin` quand il en porte un.
 *
 * ⚠️ **C'est `niveau_admin` qui distingue deux Listes rouges régionales homonymes** (« Région » vs
 * « Ancienne région ») : sans lui, l'admin voit deux lignes identiques. ⛔ Jamais une table
 * `cd_sig → nom de région` : elle s'évaporerait sur une autre base.
 */
export function libelleMembreListe(l: { libelle: string; niveauAdmin: string | null }): string {
  return l.niveauAdmin ? `${l.libelle} · ${l.niveauAdmin}` : l.libelle
}

/**
 * Libellé d'une Liste rouge dans les menus de l'admin (story `backlog-admin-30`, AC1) : une Liste
 * rouge régionale nomme sa région (« Liste rouge régionale · Hauts-de-France »), son niveau entre
 * parenthèses quand ce n'est pas « Région » (« Nord-Pas-de-Calais (ancienne région) »).
 *
 * Le nom vient de l'inventaire des régions que la base porte (`getRegionsLrPresentes`), jamais
 * d'une table `cd_sig → nom` (D4) ; sans nom en base, « Région 32 ». ⛔ Le code `INSEER…` ne
 * s'affiche jamais. Clé inconnue de l'inventaire, inventaire `null` ou vide, liste non régionale :
 * {@link libelleMembreListe}, à l'octet.
 */
export function libelleListeLr(
  l: { cle: string; libelle: string; niveauAdmin: string | null },
  regions: readonly RegionLrPresente[] | null | undefined
): string {
  const [type = '', sig = ''] = l.cle.split('|')
  const cdSig = sig.trim().toUpperCase()
  const region =
    type.trim().toUpperCase().startsWith('LRR') && cdSig !== ''
      ? (regions ?? []).find((r) => r.cd_sig.trim().toUpperCase() === cdSig)
      : undefined
  if (!region) return libelleMembreListe(l)
  const nom = region.nom ?? libelleRegion(cdSig, null)
  const niveau = (l.niveauAdmin ?? region.niveau)?.trim() || null
  return niveau === null || niveau.toLowerCase() === 'région'
    ? `${l.libelle} · ${nom}`
    : `${l.libelle} · ${nom} (${niveau.toLowerCase()})`
}

/**
 * Cette famille est-elle masquée ? **La MÊME normalisation que le rendu** (`estFamilleMasquee`) —
 * jamais une égalité d'octets. Sans elle, une correction de casse en amont rendait une famille
 * masquée impossible à rétablir depuis l'écran, et l'avertissement de vidage aveugle.
 */
export function familleEstMasquee(masques: readonly string[], cle: string): boolean {
  const c = cleFamille(cle)
  return masques.some((m) => cleFamille(m) === c)
}
