// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Noyau PUR de la région de référence, carte « Listes rouges » de la page admin Espèces (story
 * `backlog-lr-regionale-noms-de-lieux`, lot B). Ni React, ni `pool` : l'inventaire des régions est
 * lu par la page serveur (`getRegionsLrPresentes`), ces fonctions le mettent en mots.
 *
 * ⛔ Jamais une région devinée (D4) : l'écran propose ce que la base porte, l'admin choisit.
 */
import { libelleRegion } from '@/lib/especes/libellesPorteesLr'
import type { PorteeLrAccueil } from '@/lib/especes/filtresAccueilUrl'
import { ADJECTIF_PORTEE } from '@/lib/especes/filtresStatutsAccueil'
import { formatNumberFull } from '@/utils/formatters'
import type { RegionLrPresente } from '@/lib/regionRefInventaire'

export type { RegionLrPresente }

/** « Hauts-de-France, 2 664 taxons » (AC9). Sans nom en base, « Région 32 », jamais le code. */
export function libelleRegionPresente(r: RegionLrPresente): string {
  const nom = r.nom ?? libelleRegion(r.cd_sig, null)
  return `${nom}, ${formatNumberFull(r.nbTaxons)} taxon${r.nbTaxons > 1 ? 's' : ''}`
}

interface EntreeFiltre {
  key: string
  enabled: boolean
  order: number
}

const CLE_PORTEE: Record<string, PorteeLrAccueil> = {
  lr_regionale: 'regionale',
  lr_nationale: 'nationale',
  lr_europeenne: 'europeenne',
  lr_mondiale: 'mondiale',
}

/**
 * AC8 : le filtre Liste rouge régionale est activé, mais aucune région de référence n'est réglée.
 * Le site ne le proposera pas, et rien d'autre ne le dit.
 */
export function regionAbsenteAvertie(items: readonly EntreeFiltre[], cdSig: readonly string[]): boolean {
  return cdSig.length === 0 && items.some((i) => i.key === 'lr_regionale' && i.enabled)
}

/**
 * La portée sur laquelle s'ouvre le filtre Liste rouge de l'accueil : la première activée dans
 * l'ordre du réglage, la régionale écartée sans région de référence (elle n'est pas proposée).
 * Ne lit pas les données : une portée sans espèce évaluée reste comptée.
 */
export function premierePorteeOuverte(items: readonly EntreeFiltre[], cdSig: readonly string[]): PorteeLrAccueil | null {
  const actives = [...items].filter((i) => i.enabled && i.key in CLE_PORTEE).sort((a, b) => a.order - b.order)
  for (const i of actives) {
    const p = CLE_PORTEE[i.key]
    if (p === 'regionale' && cdSig.length === 0) continue
    return p
  }
  return null
}

/** Le nom d'une Liste rouge (« la Liste rouge Hauts-de-France », « la Liste rouge nationale »). */
function nomListe(portee: PorteeLrAccueil, cdSig: string | null, regions: readonly RegionLrPresente[]): string {
  if (portee !== 'regionale' || cdSig === null) return `la Liste rouge ${ADJECTIF_PORTEE[portee]}`
  const r = regions.find((x) => x.cd_sig === cdSig)
  return `la Liste rouge ${r?.nom ?? libelleRegion(cdSig, null)}`
}

/** La liste privilégiée `TYPE|cd_sig` lue en portée et en région. `null` : la règle habituelle (nationale). */
function listeQuiFaitFoi(cle: string | null): { portee: PorteeLrAccueil; cdSig: string | null } | { brut: string } {
  if (cle === null) return { portee: 'nationale', cdSig: null }
  const [type, sig = ''] = cle.split('|')
  const t = type.trim().toUpperCase()
  const s = sig.trim().toUpperCase()
  if (t === 'LRN') return { portee: 'nationale', cdSig: null }
  if (t === 'LRE') return { portee: 'europeenne', cdSig: null }
  if (t === 'LRM') return { portee: 'mondiale', cdSig: null }
  if (t.startsWith('LRR') && s) return { portee: 'regionale', cdSig: s }
  return { brut: cle }
}

/**
 * AC11 : le filtre s'ouvre-t-il sur une autre liste que celle qui fait foi (`liste_preferee`, ou la
 * nationale par défaut) ? Une phrase, ou `null`. Les deux clés restent deux clés (D-LR1) : le
 * réglage croisé est proposé, jamais imposé, par {@link propositionRegion} (story `backlog-admin-30`).
 */
export function phraseCoherenceFiltre(
  items: readonly EntreeFiltre[],
  cdSig: readonly string[],
  listePreferee: string | null,
  regions: readonly RegionLrPresente[]
): string | null {
  const ouverte = premierePorteeOuverte(items, cdSig)
  if (ouverte === null) return null
  // La région sur laquelle s'ouvre le filtre : la première des régions courantes (ordre du flux).
  const regionOuverte = ouverte === 'regionale' ? [...cdSig].sort()[0] : null
  const foi = listeQuiFaitFoi(listePreferee)
  const coherent = 'portee' in foi && foi.portee === ouverte && (ouverte !== 'regionale' || foi.cdSig === regionOuverte)
  if (coherent) return null
  const nomFoi = 'portee' in foi ? nomListe(foi.portee, foi.cdSig, regions) : `la liste ${foi.brut}`
  return (
    `Le filtre Liste rouge de la page Espèces s’ouvre sur ${nomListe(ouverte, regionOuverte, regions)}, ` +
    `alors que les pastilles des cards et les espèces patrimoniales suivent ${nomFoi}.`
  )
}

/** Ce que la carte « Listes rouges » propose quand la liste privilégiée est une LRR (story `backlog-admin-30`). */
export type PropositionRegion =
  | { cdSig: string; nom: string; cas: 'vide' }
  | { cdSig: string; nom: string; cas: 'autre'; autreNom: string }

/**
 * Story `backlog-admin-30` (AC4) : la liste privilégiée est la LRR d'une région X que la base porte,
 * et la région de référence n'est pas exactement `[X]` ? Proposer d'en faire la région de référence.
 * `cas: 'autre'` quand une autre région connue est réglée seule ; `'vide'` sinon (aucune, plusieurs,
 * orpheline : leurs avertissements existent déjà, on ne les nomme pas).
 *
 * ⛔ Proposer, jamais imposer (D2) : l'écriture attend le clic de l'admin. Jamais une région que la
 * base ne porte pas (AC9 de `backlog-lr-regionale-noms-de-lieux`) : X absente de `regions` ou
 * inventaire `null`, rien. Un seul sens (D3) : la région de référence ne propose pas de liste.
 */
export function propositionRegion(
  listePreferee: string | null,
  cdSigRegion: readonly string[],
  regions: readonly RegionLrPresente[] | null
): PropositionRegion | null {
  const foi = listeQuiFaitFoi(listePreferee)
  if (!('portee' in foi) || foi.portee !== 'regionale' || foi.cdSig === null) return null
  const cible = foi.cdSig
  const region = (regions ?? []).find((r) => r.cd_sig === cible)
  if (!region) return null
  const reglees = cdSigNormalises({ cd_sig: cdSigRegion })
  if (reglees.length === 1 && reglees[0] === cible) return null
  const nom = region.nom ?? libelleRegion(cible, null)
  const autre = reglees.length === 1 ? (regions ?? []).find((r) => r.cd_sig === reglees[0]) : undefined
  return autre
    ? { cdSig: cible, nom, cas: 'autre', autreNom: autre.nom ?? libelleRegion(autre.cd_sig, null) }
    : { cdSig: cible, nom, cas: 'vide' }
}

/** La phrase de la proposition (AC4). */
export function phraseProposition(p: PropositionRegion): string {
  return p.cas === 'autre'
    ? `La région de référence de l’observatoire est ${p.autreNom} : sur tout le site, sa Liste rouge passe devant celle de ${p.nom}.`
    : `${p.nom} n’est pas la région de référence de l’observatoire : le filtre Liste rouge de la page Espèces ne propose pas sa liste.`
}

/** Valeur de l'option « Plusieurs régions réglées » : hors du domaine des `cd_sig`. */
export const VALEUR_PLUSIEURS_REGIONS = '__plusieurs__'

export interface OptionRegionRef {
  valeur: string
  libelle: string
  desactivee: boolean
}

export interface GroupeRegionRef {
  libelle: 'Régions' | 'Anciennes régions' | 'Autres'
  options: OptionRegionRef[]
}

/** Ce que la liste « Région de référence » rend, après sa première option « Aucune ». */
export interface OptionsRegionRef {
  /** L'option sélectionnée : `''` (aucune), un `cd_sig`, ou {@link VALEUR_PLUSIEURS_REGIONS}. */
  valeur: string
  /** Le réglage que les groupes ne portent pas (orphelin, plusieurs régions), en tête ; sinon `null`. */
  tete: OptionRegionRef | null
  groupes: GroupeRegionRef[]
  /** Au moins une option grisée : la phrase d'explication s'affiche (AC5). */
  auMoinsUneGrisee: boolean
}

/**
 * AC2 : le groupe vient du niveau lu en base, jamais d'une table `cd_sig → région` (D4 de
 * `backlog-lr-regionale-noms-de-lieux`). Tout autre niveau, ou aucun : « Autres ».
 */
function groupeDuNiveau(niveau: string | null): GroupeRegionRef['libelle'] {
  const n = niveau?.trim().toLowerCase()
  if (n === 'région') return 'Régions'
  if (n === 'ancienne région') return 'Anciennes régions'
  return 'Autres'
}

const ORDRE_GROUPES: readonly GroupeRegionRef['libelle'][] = ['Régions', 'Anciennes régions', 'Autres']

const nomRegion = (r: RegionLrPresente) => r.nom ?? libelleRegion(r.cd_sig, null)

/**
 * Story `backlog-lr-region-ref-liste-complete` : les options de la liste « Région de référence ».
 * Toutes les LRR de TaxRef, rangées par niveau (AC2) ; celles que la base n'a pas activées sont
 * désactivées (AC3) : sans ligne dans `v_bdc_status`, les choisir ne changerait rien au site, et
 * la garde d'écriture les refuse. `presentes` reste la seule source du choisissable (AC9).
 *
 * Un réglage que les groupes ne portent pas s'affiche en tête : un code orphelin, choisissable
 * pour que l'admin puisse le lire et y revenir (AC6, jamais nettoyé), ou « Plusieurs régions
 * réglées », désactivée (AC7). `nonActivees` à `null` (illisible) : les seules activées.
 */
export function optionsRegionRef(
  presentes: readonly RegionLrPresente[],
  nonActivees: readonly RegionLrPresente[] | null,
  cdSigRegle: readonly string[]
): OptionsRegionRef {
  const reglees = cdSigNormalises({ cd_sig: cdSigRegle })
  const codesPresents = new Set(presentes.map((r) => r.cd_sig))
  const grisees = (nonActivees ?? []).filter((r) => !codesPresents.has(r.cd_sig))

  let valeur = ''
  let tete: OptionRegionRef | null = null
  if (reglees.length > 1) {
    valeur = VALEUR_PLUSIEURS_REGIONS
    tete = { valeur, libelle: 'Plusieurs régions réglées', desactivee: true }
  } else if (reglees.length === 1) {
    valeur = reglees[0]
    if (!codesPresents.has(valeur)) {
      const connue = grisees.find((r) => r.cd_sig === valeur)
      tete = {
        valeur,
        libelle: connue ? `${nomRegion(connue)}, non activée dans votre base` : `${libelleRegion(valeur, null)}, absente de la base`,
        desactivee: false,
      }
    }
  }

  const entrees = [
    ...presentes.map((r) => ({ r, desactivee: false })),
    // L'orphelin connu est déjà en tête : une valeur, une option.
    ...grisees.filter((r) => r.cd_sig !== tete?.valeur).map((r) => ({ r, desactivee: true })),
  ].sort((a, b) => nomRegion(a.r).localeCompare(nomRegion(b.r), 'fr'))

  const groupes = ORDRE_GROUPES.map((libelle) => ({
    libelle,
    options: entrees
      .filter(({ r }) => groupeDuNiveau(r.niveau) === libelle)
      .map(({ r, desactivee }) => ({
        valeur: r.cd_sig,
        libelle: desactivee ? `${libelleRegionPresente(r)}, non activée dans votre base` : libelleRegionPresente(r),
        desactivee,
      })),
  })).filter((g) => g.options.length > 0)

  return { valeur, tete, groupes, auMoinsUneGrisee: groupes.some((g) => g.options.some((o) => o.desactivee)) }
}

/** La valeur STOCKÉE de `region_ref`, assainie pour le brouillon : seuls les textes, tels quels. */
export function regionRefStockee(brut: unknown): { cd_sig: string[] } {
  const cd = (brut as { cd_sig?: unknown } | null | undefined)?.cd_sig
  return { cd_sig: Array.isArray(cd) ? cd.filter((c): c is string => typeof c === 'string') : [] }
}

/** Les codes réglés, normalisés (trim, majuscules), sans vide ni doublon. */
export function cdSigNormalises(valeur: { cd_sig: readonly string[] } | null | undefined): string[] {
  return [...new Set((valeur?.cd_sig ?? []).map((c) => c.trim().toUpperCase()).filter((c) => c !== ''))]
}
