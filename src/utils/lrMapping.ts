// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

// Mapping Code Statut ↔ Label Statut pour les listes rouges UICN.
// Utilisé par le useEffect d'auto-cleanup du FilterBar pour ne pas supprimer
// un filtre stocké comme code court (ex "LC") quand `availableRedListCategories`
// ne contient que des labels (ex "Préoccupation mineure").

import { IUCN_CATEGORY_LABELS } from '@/lib/especeStatuts'
import { LR_DASHBOARD_RAMP } from '@/lib/iucnColors'

// Les quatre codes « disparu » en tête (story `backlog-lr-badge-disparues-infobulle`, AC5) :
// sans eux, un filtre `RE` posé par lien partagé ou par un clic de Sankey/Bump était retiré par
// le nettoyage de `FilterBar`.
const LR_CODES = ['EX', 'EW', 'RE', 'CR*', 'CR', 'EN', 'VU', 'NT', 'LC', 'DD', 'NA'] as const

export const LABEL_TO_CODE: Record<string, string> = {
  // Libellés bruts de la base (genre et accents variables, mesurés sur une base réelle le 2026-10-07)
  // et libellés de catégorie affichés (`IUCN_CATEGORY_LABELS`, `LIBELLE_CATEGORIE_HORS_TABLE`).
  'ÉTEINT': 'EX',
  'ETEINT': 'EX',
  'ÉTEINTE AU NIVEAU MONDIAL': 'EX',
  'ETEINTE AU NIVEAU MONDIAL': 'EX',
  "ÉTEINT À L'ÉTAT SAUVAGE": 'EW',
  "ETEINT À L'ÉTAT SAUVAGE": 'EW',
  "ETEINT A L'ETAT SAUVAGE": 'EW',
  "ÉTEINTE À L'ÉTAT SAUVAGE": 'EW',
  "ETEINTE A L'ETAT SAUVAGE": 'EW',
  'DISPARUE AU NIVEAU RÉGIONAL': 'RE',
  'DISPARUE AU NIVEAU REGIONAL': 'RE',
  'PEUT-ÊTRE DISPARUE': 'CR*',
  'PEUT-ETRE DISPARUE': 'CR*',
  // ⚠️ Cette phrase est le libellé de `CR*` en base (68 lignes sur une base réelle), jamais celui de
  // `DD` : la mapper sur `DD` rangeait une espèce peut-être disparue parmi les données
  // insuffisantes, dans le sens qui rassure.
  "ON NE SAIT PAS SI L'ESPÈCE N'EST PAS ÉTEINTE OU DISPARUE": 'CR*',
  'EN DANGER CRITIQUE': 'CR',
  "EN DANGER CRITIQUE D'EXTINCTION": 'CR',
  'EN DANGER': 'EN',
  'VULNÉRABLE': 'VU',
  'VULNERABLE': 'VU',
  'QUASI MENACÉ': 'NT',
  'QUASI MENACÉE': 'NT',
  'QUASI MENACE': 'NT',
  'PRÉOCCUPATION MINEURE': 'LC',
  'PREOCCUPATION MINEURE': 'LC',
  'DONNÉES INSUFFISANTES': 'DD',
  'DONNEES INSUFFISANTES': 'DD',
  'NON APPLICABLE': 'NA',
}

/**
 * Libellé de catégorie d'un code qu'`IUCN_CATEGORY_LABELS` ne nomme pas, et ne doit pas nommer :
 * sa garde AC6 exempte `CR*`, dont l'intitulé source est une phrase. Les surfaces territoire
 * (barres, options du filtre, badge de la liste patrimoniale) ont besoin d'un NOM : une phrase
 * de soixante caractères n'en est pas un, et le code seul ne dit rien.
 */
const LIBELLE_CATEGORIE_HORS_TABLE: Record<string, string> = {
  'CR*': 'Peut-être disparue',
}

/**
 * Libellé de catégorie d'un code Liste rouge, pour les surfaces territoire : celui de la fiche
 * (`IUCN_CATEGORY_LABELS`, parité) ou, pour `CR*`, « Peut-être disparue ». Code inconnu : le code.
 */
export function libelleCategorieLR(code: string): string {
  const c = code.trim().toUpperCase()
  return IUCN_CATEGORY_LABELS[c] ?? LIBELLE_CATEGORIE_HORS_TABLE[c] ?? code
}

/**
 * Libellé COURT, en clair, que le badge d'une espèce disparue affiche à côté de son code
 * (story `backlog-lr-badge-disparues-infobulle`, AC3) : « RE disparue ». Les autres codes n'en
 * ont pas, leur badge reste le code seul.
 */
export const LIBELLE_COURT_DISPARUE: Readonly<Record<string, string>> = {
  RE: 'disparue',
  EX: 'éteinte',
  EW: 'éteinte',
  'CR*': 'peut-être disparue',
}

const LR_CODE_SET = new Set<string>(LR_CODES)

/**
 * Code de catégorie d'une valeur du filtre Liste rouge territoire, posée en code (`LC`) ou en
 * libellé (`Préoccupation mineure`) ; `null` si elle n'en a pas (« Non évalué »). Sert le nom de
 * fichier d'un PNG (story `backlog-export-png-3-nom-de-fichier`, D2).
 */
export function codeCategorieLR(valeur: string): string | null {
  const upper = valeur.trim().toUpperCase()
  if (LR_CODE_SET.has(upper)) return upper
  return Object.hasOwn(LABEL_TO_CODE, upper) ? LABEL_TO_CODE[upper] : null
}

/**
 * Renvoie true si `value` est une catégorie LR valide étant donné l'ensemble
 * des labels disponibles. Une valeur passe le test si :
 *   - elle correspond directement à un label disponible (ex: "Préoccupation mineure", "Non évalué")
 *   - OU c'est un code court (EX, EW, RE, CR*, CR, EN, VU, NT, LC, DD, NA) et au moins un label disponible
 *     se mappe vers ce code (ex: filtre "LC" alors que "Préoccupation mineure" est disponible)
 */
export function isValidLRFilterValue(value: string, availableLabels: string[]): boolean {
  if (availableLabels.includes(value)) return true

  const upper = value.toUpperCase()
  if (!LR_CODE_SET.has(upper)) return false

  return availableLabels.some(label => LABEL_TO_CODE[label.toUpperCase()] === upper)
}

/**
 * Catégorie LR affichée par les stats territoire, la clé de regroupement de leurs barres,
 * cellules et lignes de tableau.
 *
 * ⚠️ **Jamais le `Label Statut` brut.** Ce libellé est contextuel à la Liste rouge de
 * rattachement : `NT` s'écrit « Quasi menacé » sur une liste, « Quasi menacée » sur une autre
 * (cf. `statutsNomenclature.ts`). Regrouper sur lui rendait deux barres pour une catégorie
 * (bug rapporté 2026-09-30, « Statuts listes rouges »). La catégorie se lit sur le CODE, et
 * son libellé vient de `IUCN_CATEGORY_LABELS`, la source que lit déjà la fiche
 * (`ficheChartAdapters`) : même code, même nom, sur les deux surfaces.
 *
 * Code absent : résolu depuis le libellé par `LABEL_TO_CODE`. `CR*` : « Peut-être disparue »
 * (`LIBELLE_CATEGORIE_HORS_TABLE`). Code inconnu sans libellé : le libellé brut, jamais le code seul. Aucune liste rouge, ou `NE` : « Non évalué ».
 */
export function categorieListeRouge(
  lr: { 'Code Statut'?: string | null; 'Label Statut'?: string | null } | null | undefined,
): string {
  if (!lr) return IUCN_CATEGORY_LABELS.NE
  const label = (lr['Label Statut'] ?? '').trim()
  const code = (lr['Code Statut'] ?? '').trim().toUpperCase() || LABEL_TO_CODE[label.toUpperCase()] || ''
  return IUCN_CATEGORY_LABELS[code] ?? LIBELLE_CATEGORIE_HORS_TABLE[code] ?? (label || IUCN_CATEGORY_LABELS.NE)
}

/**
 * Couleur LR d'une catégorie affichée par les stats LR (`LR_DASHBOARD_RAMP`, la palette de
 * Bump/Sankey/Chord/Marimekko), jamais une rampe générique par index.
 *
 * Accepte le code court (`'VU'`) comme le libellé, qu'il vienne de `categorieListeRouge` /
 * `IUCN_CATEGORY_LABELS` ou d'une source LR brute (`LABEL_TO_CODE`, variantes de genre
 * comprises : la même catégorie a la même couleur). Repli sur le gris « Non évalué ».
 *
 * ⚠️ Le filtrage met en valeur ou en retrait, il ne repeint jamais : la barre ou la cellule
 * active garde cette couleur (bug rapporté 2026-10-02, l'actif repassait au vert de la rampe).
 */
export function couleurCategorieLR(categorie: string): string {
  const v = categorie.trim()
  if (v in LR_DASHBOARD_RAMP) return LR_DASHBOARD_RAMP[v]
  const upper = v.toUpperCase()
  const code = LR_DASHBOARD_RAMP[upper] ? upper
    : LABEL_TO_CODE[upper]
      ?? Object.keys(IUCN_CATEGORY_LABELS).find(c => IUCN_CATEGORY_LABELS[c] === v)
  return (code && LR_DASHBOARD_RAMP[code]) || LR_DASHBOARD_RAMP['Non évalué']
}
