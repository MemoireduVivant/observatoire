// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Classification statuts BDC pour la fiche espèce (Story 8-5, AC6).
 *
 * Filtre / priorise les statuts retournés par `/api/especes/[cd_ref]/identite`
 * pour ne retenir que 3 badges max (LR, Protection, ZNIEFF déterminante)
 * dans l'ordre de criticité naturaliste (UX §3.4).
 *
 * Palette UICN : source de vérité unique dans `src/lib/iucnColors.ts`
 * (story prep-postepic9-2-a11y AC3 / D24 — Option B). `IUCN_COLORS` est
 * ré-exporté ci-dessous depuis `IUCN_OFFICIAL` pour préserver les imports
 * historiques ; il reste distinct de `LR_COLORS` (rampe Nivo) — frontière
 * documentée dans le module pivot.
 */

import type { EspeceStatutBdc } from '@/types/fiche-espece'
import type { LrParPortee, LrRegionale } from '@/types/espece-catalogue'
import { IUCN_OFFICIAL, IUCN_OFFICIAL_FALLBACK } from './iucnColors'
// Sens UNIQUE : ce module consomme la nomenclature, jamais l'inverse (pas de cycle — la
// gravité UICN reste ici, la portée vit là-bas). Story `backlog-statuts-s1`, AC2.
import {
  cleListeLr,
  porteeLr,
  PRIORITE_SELECTION_PORTEE,
  libellePorteeNeutre,
  estFamilleConservation,
  SEPARATEUR_CLE,
  normaliserRegionRef,
  estSigRegionCourante,
  parseStatutFiltrable,
  porteeDeCleStatut,
  estCleSansStatutLr,
} from './statutsNomenclature'

export interface EspeceStatutLR {
  code: string
  label: string
  type: string
  color: string
  /**
   * Portée de la ligne RETENUE (story `backlog-statuts-s2`) — les deux champs qui, avec la
   * catégorie, forment l'identité de FILTRE (`StatutFiltrable`).
   *
   * ⚠️ **Sans eux, l'axe de filtre ne peut PAS dire de quelle Liste Rouge il parle.** Une
   * espèce peut être `LC` en Europe, `VU` en France et `EN` en région : un code nu (`'VU'`)
   * était cohérent tant qu'une seule Liste Rouge était exploitée, il ment dès qu'il y en a
   * quatre. `classifyStatuts` connaît la ligne qu'il a choisie — c'est le seul endroit où
   * cette information existe encore.
   *
   * **Optionnels** : les fixtures et les feeds antérieurs à S2 n'en portent pas, et
   * `cleStatutFiltrable` retombe alors sur la forme courte (« toutes portées ») — soit
   * exactement le comportement d'avant. Repli gracieux, jamais un crash.
   */
  cd_type_statut?: string | null
  cd_sig?: string | null
}

export interface EspeceStatutOther {
  code: string
  label: string
  type: string
}

export interface EspeceStatutsClassed {
  lr: EspeceStatutLR | null
  protection: EspeceStatutOther | null
  determinante: EspeceStatutOther | null
}

// Ré-export depuis le module pivot (source de vérité unique — AC3/D24).
// Les valeurs hex ne sont définies QUE dans src/lib/iucnColors.ts.
export const IUCN_COLORS = IUCN_OFFICIAL

const IUCN_FALLBACK_COLOR = IUCN_OFFICIAL_FALLBACK

export const ZDET_COLOR = '#FFA500'

/**
 * Catégories Liste Rouge comptées comme « sous statut LR » dans l'agrégat
 * statuts d'une fiche taxon supra (Story 9-4, hypothèse **M3** — UX §5.2).
 *
 * M3 retenu = menacées + quasi-menacée (`CR+EN+VU+NT`). À confirmer
 * avant figement définitif ; un basculement vers « menacées seules »
 * (`CR+EN+VU`) ne touche que cette constante (et son tooltip UI en 9-7).
 */
export const LR_MENACE_CATEGORIES = ['CR', 'EN', 'VU', 'NT'] as const

/**
 * Catégories « disparu / éteint » (story `backlog-statuts-c1`). Constante NOMMÉE, jamais
 * dérivée de {@link LR_SEVERITY_RANK} : le rang est un ordre, ceci est une appartenance
 * (même frontière que `LR_CODES_PATRIMONIAUX` de `patrimoniale.ts`).
 */
export const LR_DISPARU_CATEGORIES = ['EX', 'EW', 'RE', 'CR*'] as const

/**
 * Catégories comptées comme « sous statut Liste rouge » = disparues **+** menacées (M3).
 *
 * ⚠️ **C'est cette union, jamais {@link LR_MENACE_CATEGORIES} seule, qu'un COMPTEUR doit
 * utiliser.** Le correctif C1 a rendu le piège actif : depuis qu'`EX/EW/RE/CR*` ont un rang
 * fini, `classifyStatuts` les retient face à une `LC` de même priorité de portée — une espèce
 * jusque-là classée `NT` peut désormais sortir en `RE`. Compter sur `LR_MENACE_CATEGORIES`
 * seule la ferait alors **disparaître du décompte** : « X espèces sous statut Liste rouge »
 * baisserait *parce qu'on a corrigé la gravité*, et une espèce éteinte lirait « aucune espèce
 * menacée ». Exactement le mensonge — dans le sens qui rassure — que C1 existe pour tuer,
 * remonté d'un cran.
 *
 * `LR_MENACE_CATEGORIES` reste intacte : elle porte l'hypothèse **M3** (UX §5.2), une question
 * distincte de « l'espèce porte-t-elle un statut LR signifiant ? ».
 */
export const LR_STATUT_CATEGORIES = [
  ...LR_DISPARU_CATEGORIES,
  ...LR_MENACE_CATEGORIES,
] as const

/**
 * Libellés courts des catégories UICN.
 *
 * ⚠️ **`CR*` n'a volontairement PAS d'entrée** (story `backlog-statuts-c1`, AC2) : son
 * intitulé source est une phrase (« On ne sait pas si l'espèce n'est pas éteinte ou
 * disparue »), pas un nom de catégorie — l'affichage des intitulés longs est traité par
 * la story S1. `getIucnCategoryLabel('CR*')` replie donc sur le code brut, ce qui est
 * honnête ; inventer un libellé court ici figerait une traduction que S1 devra défaire.
 * C'est la seule exemption tolérée par la garde auto-découvrante (AC6).
 */
export const IUCN_CATEGORY_LABELS: Record<string, string> = {
  EX: 'Éteinte au niveau mondial',
  EW: "Éteinte à l'état sauvage",
  RE: 'Disparue au niveau régional',
  CR: 'En danger critique',
  EN: 'En danger',
  VU: 'Vulnérable',
  NT: 'Quasi menacée',
  LC: 'Préoccupation mineure',
  DD: 'Données insuffisantes',
  NA: 'Non applicable',
  NE: 'Non évalué',
}

export function getIucnColor(code: string): string {
  return IUCN_COLORS[code.toUpperCase()] ?? IUCN_FALLBACK_COLOR
}

export function getIucnCategoryLabel(code: string): string {
  return IUCN_CATEGORY_LABELS[code.toUpperCase()] ?? code
}

/**
 * Inverse de {@link getIucnCategoryLabel} : libellé affiché → code IUCN (story 18-11).
 *
 * Les cubes statuts fiche (`RedListBar`/`Waffle`) émettent au clic la CATÉGORIE affichée
 * (le LIBELLÉ, ex. `'Vulnérable'`), alors que l'axe `listeRouge` du moteur fiche filtre sur une
 * CLÉ D'IDENTITÉ dont la catégorie est un CODE (`'VU'`, cf. `cleStatutFiltrable` /
 * `makeStatutAccessors`, story `backlog-statuts-s2`). Sans cette conversion, poser le libellé
 * dans l'axe ne matcherait AUCUNE ligne (KPI → 0) au lieu de re-dériver. IDEMPOTENT sur une
 * entrée déjà-code (le Sankey/Bump émettent le code brut).
 *
 * `'Non évalué'` → `null` (clic INERTE) : ce libellé recouvre à la fois `lrCode='NE'`
 * (officiellement Non évalué UICN) ET `lrCode=null` (absence de statut LR dans les données).
 * `makeStatutAccessors.listeRouge` range les espèces sans statut LR sous la sentinelle
 * {@link CLE_SANS_STATUT_LR}, pas sous `'NE'` → poser `'NE'` dans l'axe ne filtrerait que les
 * `NE` explicites, excluant les non évaluées (décompte partiel trompeur). Résultat honnête :
 * clic no-op. Rendre ce libellé cliquable — sur la sentinelle, donc — appartient à S3/S4.
 * Le code `'NE'` direct (Sankey/Bump) reste relayé tel quel (branche idempotente ci-dessous).
 */
export function iucnLabelToCode(labelOrCode: string): string | null {
  const v = labelOrCode.trim()
  // 'Non évalué' = libellé non filtrable (voir doc ci-dessus).
  if (v === 'Non évalué') return null
  for (const [code, label] of Object.entries(IUCN_CATEGORY_LABELS)) {
    if (label === v) return code
  }
  return v
}

/**
 * Libellé d'un filtre de statut — **le chip dit sa portée, ou il ment** (story
 * `backlog-statuts-s2`, AC5).
 *
 * « Vulnérable · Nationale », jamais « VU » nu. Un chip qui affiche seulement « Vulnérable »
 * était honnête tant qu'une seule Liste Rouge était exploitée ; avec quatre portées, il laisse
 * croire que le filtre porte sur celle qu'on a sous les yeux — alors qu'il en a choisi une
 * autre. Le suffixe « toutes portées » n'est pas un remplissage : c'est ce que le filtre fait
 * réellement quand il ne contraint aucune portée (tout clic de graphique est dans ce cas).
 *
 * ⚠️ **Sans région de référence, le libellé reste NEUTRE (« Régionale »)** au lieu de suivre
 * `porteeLr`, qui classe alors toute LRR en `'regionale-autre'`. Afficher « Régionale (autre
 * région) » sur la Liste Rouge du tenant lui-même serait une affirmation fausse produite par
 * une **absence** d'information — la classe de mensonge la plus difficile à repérer, puisque
 * l'écran reste plausible. La précision revient dès que l'appelant fournit sa région.
 *
 * ⚠️ La portée est demandée à {@link porteeDeCleStatut}, **jamais re-dérivée ici** : deux
 * réponses à « quelle portée cette clé nomme-t-elle ? » divergeraient exactement comme les
 * exemplaires mesurés en C2 — et c'est la thèse centrale de la story qui les a séparés.
 */
export function libelleStatutFiltrable(
  cle: string | null | undefined,
  regionRef: RegionRef = []
): string {
  if (estCleSansStatutLr(cle)) return 'Sans statut Liste rouge'
  const s = parseStatutFiltrable(cle)
  if (s === null) return (cle ?? '').trim()
  const categorie = getIucnCategoryLabel(s.categorie)
  const portee = porteeDeCleStatut(cle, regionRef)
  if (portee === null) return `${categorie} · toutes portées`
  // Neutralisation extraite en S5 : la pilule de carte pose la même question, et deux réponses
  // divergeraient (cf. `libellePorteeNeutre`).
  return `${categorie} · ${libellePorteeNeutre(portee, regionRef)}`
}

/**
 * Libellé humain des tags réglementaires (axe `statuts_regl`, story 17-5). Source UNIQUE
 * (story 18-4) : promu ici depuis `FicheFiltres` (où il était module-privé) pour être
 * réutilisé SANS duplication par le chip de filtre (`ficheChipAxes.axisDisplay`) ET la
 * barre de filtres. Tag inconnu ⇒ relayé tel quel (jamais un crash).
 */
export const REGL_TAG_LABEL: Record<string, string> = {
  protege: 'Protégé',
  znieff: 'ZNIEFF dét.',
}

/**
 * Libellés des NŒUDS du treemap statuts réglementaires fiche (`ficheStatutsCubeToTreemapProps`).
 * Source UNIQUE (story 18-11) — DISTINCTS de {@link REGL_TAG_LABEL} (`'ZNIEFF dét.'`) : ce
 * sont les libellés LONGS du treemap. `Non réglementé` = absence de tag (pas un statut positif).
 */
export const REGL_TREEMAP_LABEL = {
  protege: 'Protégé',
  znieff: 'Déterminant ZNIEFF',
  nonReglemente: 'Non réglementé',
} as const

/**
 * Convertit un libellé de nœud du treemap réglementaire fiche → tag d'axe `statutReglementaire`
 * (story 18-11). `'Protégé'`→`'protege'`, `'Déterminant ZNIEFF'`→`'znieff'`. `'Non réglementé'`
 * (et tout libellé inconnu) → `null` : aucun filtre positif (l'absence de tag n'est pas un
 * critère exprimable par l'axe multi `protege`/`znieff`) ⇒ clic INERTE (no-op honnête).
 */
export function reglTreemapLabelToTag(label: string): string | null {
  switch (label) {
    case REGL_TREEMAP_LABEL.protege: return 'protege'
    case REGL_TREEMAP_LABEL.znieff: return 'znieff'
    default: return null
  }
}

/**
 * Région de référence du tenant (story prep-postepic10-7) : liste des codes
 * SINP/INSEE de `cd_sig` (`taxonomie.v_bdc_status`) comptés comme « régionaux
 * courants » — LRR `INSEER<code>`, ZDET `INSEED<code>`. Vide `[]` = NEUTRE
 * (aucune LRR/ZDET priorisée comme régionale, jamais Picardie par défaut, AC3).
 */
export type RegionRef = readonly string[]

/**
 * Un statut relève-t-il de la région de référence du tenant ? Matching **exact**
 * sur `cd_sig` (insensible à la casse). Remplace l'ancien `isPicardieRegional`
 * (qui testait `cd_sig LIKE '%PIC%'` / `lb LIKE '%picardie%'` — code mort sur les
 * vraies données mesurées, où `cd_sig='INSEER22'`, spike T0). `regionRef` vide ⇒
 * `false` (défaut neutre). Forme publique paramétrée (AC1) ; la classification
 * interne réutilise un `Set` pré-normalisé pour éviter de reconstruire à chaque
 * statut (cf. `classifyStatuts`).
 */
export function isCurrentRegionRegional(
  s: EspeceStatutBdc,
  regionRef: RegionRef
): boolean {
  return estSigRegionCourante(s.cd_sig, regionRef ?? [])
}

/**
 * Variante interne O(1) : `cd_sig` contre un `Set` déjà normalisé.
 *
 * ⚠️ **Ces deux fonctions ne portent plus AUCUNE règle** (story `backlog-statuts-s1`) : elles
 * appellent le même `estSigRegionCourante`. Elles décidaient chacune de leur côté jusqu'ici —
 * LRR passait par l'une, ZDET par l'autre — pour une seule et même question. C'est la forme
 * exacte de la divergence que C2 a mesurée (111 espèces), en plus petit et pas encore mordante.
 */
function isRegionalSig(s: EspeceStatutBdc, regionSet: ReadonlySet<string>): boolean {
  return estSigRegionCourante(s.cd_sig, regionSet)
}

function isLR(s: EspeceStatutBdc): boolean {
  const type = (s.cd_type_statut ?? '').toUpperCase()
  if (type.startsWith('LR')) return true
  const reg = (s.regroupement_type ?? '').toLowerCase()
  return reg.includes('rouge')
}

function isProtection(s: EspeceStatutBdc): boolean {
  const type = (s.cd_type_statut ?? '').toUpperCase()
  if (type.startsWith('PN')) return true
  const reg = (s.regroupement_type ?? '').toLowerCase()
  return reg.includes('protection')
}

function isZnieffDeterminante(s: EspeceStatutBdc): boolean {
  const type = (s.cd_type_statut ?? '').toUpperCase()
  if (type.startsWith('ZDET')) return true
  const reg = (s.regroupement_type ?? '').toLowerCase()
  return reg.includes('znieff')
}

/**
 * Priorité de portée d'une ligne Liste Rouge — **délègue à la nomenclature** (story
 * `backlog-statuts-s1`, AC2/AC3) : plus aucune règle de portée n'est décidée ici.
 *
 * ⚠️ **Ce qu'AC3 a supprimé : le `return 3` fourre-tout.** Il avalait silencieusement
 * **18 688 taxons LRM et 7 316 LRE** (904 et 1 566 espèces observées) dans le même sac qu'une
 * « Liste rouge » que le code ne savait pas nommer. Chaque portée a désormais un rang **nommé**
 * et une place distincte à l'**affichage** (`ORDRE_PORTEES`) : c'est le grief réel de l'AC — le
 * *silence* — et il est levé.
 *
 * ⚠️ **La SÉLECTION, elle, est un no-op strict : aucun badge ne bouge.** S1 avait d'abord fait
 * passer `inconnue` derrière les portées nommées ; la revue adverse du 2026-08-05 a montré que
 * ça **minore** — `isLR` (ci-dessus) admet **tout** `LR%`, donc une Liste Rouge locale non
 * typée (`LRW` wallonne, franco-belge d'Epic 20…) perdait par portée contre une LRM avant que
 * la gravité ne soit consultée. Le raisonnement complet vit sur `PRIORITE_SELECTION_PORTEE`
 * (`statutsNomenclature.ts`) et les cas sont figés dans `classifyStatuts.caracterisation.test.ts`.
 *
 * ⚠️ **LRE et LRM restent à ÉGALITÉ, délibérément** — les départager minorerait le badge de 2
 * des 4 taxons concernés sur une base réelle. Le raisonnement complet et les 4 cas mesurés vivent sur
 * `PRIORITE_SELECTION_PORTEE` (`statutsNomenclature.ts`) et dans
 * `classifyStatuts.caracterisation.test.ts`. Ne pas « finir le travail » sans les relire.
 */
function lrPriority(
  s: EspeceStatutBdc,
  regionSet: ReadonlySet<string>,
  listePreferee: string | null
): number {
  // ⚠️ **La préférence de tenant passe DEVANT toute portée** (story `backlog-statuts-s6`,
  // réglage (b)) — c'est ce que « privilégier une Liste rouge » veut dire. Elle ne remplace
  // rien d'autre : à l'intérieur de la liste préférée, la gravité puis `cleDepartage`
  // tranchent comme avant, et une espèce qui ne porte PAS cette liste retombe intégralement
  // sur la règle (mesuré : 35 % à 82 % des cards d'une base réelle selon la liste choisie).
  //
  // ⚠️ **Le rang est négatif, jamais « 0 »** : `nationale` vaut déjà 0 dans
  // `PRIORITE_SELECTION_PORTEE`, et un ex-aequo laisserait la gravité départager entre la
  // liste préférée et la liste nationale — c'est-à-dire ignorer la préférence une fois sur
  // deux, silencieusement.
  if (listePreferee !== null && cleListeLr(s) === listePreferee) return -1
  return PRIORITE_SELECTION_PORTEE[porteeLr(s, regionSet)]
}

/**
 * Gravité IUCN décroissante — départage plusieurs LR de **même** priorité de
 * portée (D25, story backlog-data-correctness-statuts-lr). Sans ce tie-break,
 * `[LRN VU, LRN EN]` retiendrait VU (first-wins) et masquerait EN (plus
 * critique). Rang plus petit = catégorie plus menaçante = retenue.
 *
 * ⚠️ **Les 4 premiers codes ont été ajoutés parce que leur absence MENTAIT dans le
 * sens qui rassure** (story `backlog-statuts-c1`). Un code absent de cette table
 * reçoit `POSITIVE_INFINITY`, c'est-à-dire un rang *derrière `NE`* : `RE`, `EX`,
 * `EW` et `CR*` — 520 taxons mesurés sur une base réelle — perdaient le départage face à
 * une `LC`, et la fiche comme la pilule de carte affichaient « préoccupation
 * mineure » pour une espèce disparue. Rien ne cassait, rien ne throwait.
 *
 * ⚠️ **Les valeurs numériques ne sont PAS un contrat** — seul l'ordre l'est. Elles
 * ont toutes bougé de +4 en C1. Les deux consommateurs (`ListePatrimoniale`,
 * `statDataExtractors`) ne comparent que des rangs entre eux ; ne jamais tester
 * `toBe(0)` ni dériver un seuil d'une valeur absolue.
 *
 * ⚠️ **Une entrée ici en exige une dans `IUCN_OFFICIAL` (couleur) et une dans
 * `IUCN_CATEGORY_LABELS` (libellé, sauf `CR*`)** — garde auto-découvrante AC6 dans
 * `especeStatuts.test.ts`.
 */
export const LR_SEVERITY_RANK: Record<string, number> = {
  // Disparu / éteint — devant toute catégorie de menace : l'espèce n'est plus là.
  EX: 0,
  EW: 1,
  RE: 2,
  // « Peut-être éteinte » : une incertitude sur une DISPARITION, pas une catégorie
  // de menace ordinaire — d'où sa place entre `RE` et `CR`, et non à côté de `CR`.
  'CR*': 3,
  CR: 4,
  EN: 5,
  VU: 6,
  NT: 7,
  LC: 8,
  DD: 9,
  NA: 10,
  NE: 10,
}

export function lrSeverityRank(code: string): number {
  return LR_SEVERITY_RANK[(code ?? '').toUpperCase()] ?? Number.POSITIVE_INFINITY
}

/**
 * Numéro d'article réglementaire (plus petit = plus restrictif). Extrait le
 * premier entier du `code_statut` (« Art. 2 » → 2). Utilisé pour départager
 * deux protections nationales de même priorité (D14).
 */
function articleRank(code: string): number {
  const m = (code ?? '').match(/\d+/)
  return m ? Number.parseInt(m[0], 10) : Number.POSITIVE_INFINITY
}

/**
 * Priorité protection (D14) : protection nationale (`cd_type_statut LIKE 'PN%'`)
 * canonique avant tout fallback `regroupement_type` (conventions
 * internationales, directives). Rend l'affichage déterministe quel que soit
 * l'ordre SQL.
 */
function protectionPriority(s: EspeceStatutBdc): number {
  return (s.cd_type_statut ?? '').toUpperCase().startsWith('PN') ? 0 : 1
}

/**
 * Priorité ZNIEFF déterminante (D14) : ZDET de la **région de référence du
 * tenant** (config `region_ref`) d'abord, puis ZDET d'une autre région, puis
 * fallback `regroupement_type`. La région est paramétrée (story
 * prep-postepic10-7) — plus aucune mention Picardie en dur.
 */
function determinantePriority(s: EspeceStatutBdc, regionSet: ReadonlySet<string>): number {
  const isZdet = (s.cd_type_statut ?? '').toUpperCase().startsWith('ZDET')
  const regional = isRegionalSig(s, regionSet)
  if (isZdet && regional) return 0
  if (isZdet) return 1
  if (regional) return 2
  return 3
}

/**
 * Ligne Liste Rouge **candidate** telle que la remontent la VM
 * `observatoire_especes_catalogue` (colonne `lr_statuts`, jsonb) et son fallback live.
 *
 * Toutes les clés sont optionnelles : c'est une projection partielle de
 * `taxonomie.v_bdc_status`, pas un `EspeceStatutBdc` complet (ni `label_statut` ni
 * `lb_type_statut` ne sont remontés — la pilule n'affiche qu'un CODE). `rq_statut` et
 * `cd_doc` sont portés sans être lus aujourd'hui : ils sont l'identité de la ligne
 * (population, millésime) dont S1/S6 auront besoin, et les remonter maintenant évite
 * un second aller-retour DDL sur une VM matérialisée.
 */
export interface LigneLrCandidate {
  cd_type_statut?: string | null
  code_statut?: string | null
  cd_sig?: string | null
  rq_statut?: string | null
  cd_doc?: string | number | null
  label_statut?: string | null
  lb_type_statut?: string | null
  regroupement_type?: string | null
}

/**
 * Ce que la **pilule de carte** du catalogue `/especes` a besoin de dire — en UN passage sur les
 * lignes candidates (story `backlog-statuts-s5`).
 *
 * Trois valeurs, une seule lecture : le **code** retenu, la **portée** de la ligne retenue, et le
 * **nombre** de lignes Liste rouge que l'espèce porte.
 */
export interface PiluleLrCarte {
  /** Code UICN retenu, ou `null` (aucune ligne LR exploitable). */
  categorie: string | null
  /**
   * Libellé de la portée de la ligne RETENUE (« Nationale », « Européenne »…), ou `null`.
   *
   * ⚠️ **Ce n'est pas une redite de la ligne d'en-tête (AC5), c'est ce qui l'empêche de mentir** :
   * mesuré sur une base réelle le 2026-08-05, la portée retenue est nationale pour 59,2 % des cards
   * seulement — européenne pour 30,3 %, régionale 7,3 %, mondiale 3,2 %. Une phrase unique
   * au-dessus de la liste ne peut donc pas nommer LA liste servie tant que S6 n'en impose pas une.
   * La portée par card part dans le `title` et l'`aria-label`, jamais dans la pastille (§« La
   * portée est dite une fois, pas sur chaque carte »).
   */
  portee: string | null
  /**
   * Nombre de lignes Liste rouge **à code non vide** portées par l'espèce.
   *
   * ⚠️ **Liste rouge SEULEMENT, et le libellé doit le dire.** 712 espèces sur 2 415 portent plus
   * de statuts de conservation que de lignes LR (*Sonneur à ventre jaune* : 4 lignes LR, 14
   * statuts). Un `aria-label` annonçant « 3 statuts de conservation » sur un compte de lignes LR
   * mentirait sur elles. ⛔ Élargir le fragment SQL n'est pas l'issue : il est comparé caractère à
   * caractère à celui de la VM par l'ancre-test d'INV-007.
   *
   * ⚠️ **Une ligne à code VIDE ne compte pas** — même raison qu'elle n'est pas candidate au badge
   * (cf. le filtre de {@link classifyStatuts}) : c'est un trou, pas un statut. La compter ferait
   * promettre « +1 » pour une ligne que la fiche rendra sans pastille.
   */
  nbStatuts: number
}

/** Aucune ligne LR exploitable — valeur unique, jamais reconstruite au call-site. */
// `Object.freeze` : ce singleton est rendu **par référence** aux ~7 300 cards sans statut d'un
// catalogue. Un appelant qui muterait le résultat (`p.nbStatuts = …`) les contaminerait toutes,
// cache de route compris. Le JSDoc le promettait, rien ne l'imposait.
const PILULE_LR_ABSENTE: PiluleLrCarte = Object.freeze({
  categorie: null,
  portee: null,
  nbStatuts: 0,
})

/**
 * Code Liste Rouge retenu pour la **pilule de carte** du catalogue `/especes`, à partir
 * des lignes LR candidates remontées par le SQL (story `backlog-statuts-c2`).
 *
 * ⚠️ **Cette fonction n'a AUCUNE règle de sélection propre** — c'est tout son intérêt.
 * Elle adapte des lignes partielles vers {@link EspeceStatutBdc} et délègue à
 * {@link classifyStatuts}. Jusqu'à C2, la même règle vivait en **trois exemplaires** :
 * un `ORDER BY … LIMIT 1` dans la VM matérialisée, un second dans le fallback live de la
 * route, et `classifyStatuts` côté fiche. Les deux SQL départageaient deux codes de même
 * portée **par ordre alphabétique** (`NA` avant `VU`, `DD` avant `EN`), le TS par
 * **gravité** — 111 espèces mesurées sur une base réelle voyaient la pilule de leur carte
 * contredire le badge de leur propre fiche, toujours en MINORANT la menace. Aucun test
 * ne pouvait le voir : la divergence ne vivait dans aucun des deux fichiers, elle vivait
 * *entre* eux, et un commentaire de parité est une assertion non exécutable.
 *
 * ⛔ **Ne jamais réintroduire de tri LR en SQL**, même « juste pour la perf » : le sous-select
 * disparu est précisément ce qui rendait la divergence possible. Garde résiduelle :
 * `src/lib/__tests__/lrSelectionSourceUnique.test.ts` (grep auto-découvrant sur `scripts/**`
 * et `src/**`).
 *
 * `null` si aucune ligne LR candidate (taxon non évalué) → card sans pilule (UX §5.3).
 */
export function lrCategorieFromBdcRows(
  lignes: ReadonlyArray<LigneLrCandidate> | null | undefined,
  regionRef: RegionRef = [],
  listePreferee: string | null = null
): string | null {
  return piluleLrFromBdcRows(lignes, regionRef, listePreferee).categorie
}

/**
 * **Le** passage obligé de la pilule de carte (story `backlog-statuts-s5`) — code retenu, portée
 * de la ligne retenue, nombre de lignes Liste rouge.
 *
 * ⚠️ **Cette fonction n'a toujours AUCUNE règle de sélection propre**, et c'est tout son intérêt :
 * elle adapte des lignes partielles vers {@link EspeceStatutBdc} et délègue à
 * {@link classifyStatuts}. {@link lrCategorieFromBdcRows} en est devenu un mince adaptateur —
 * l'ancre INV-007 a suivi le passage obligé, la règle n'a pas bougé d'une ligne.
 *
 * ⚠️ **Le compte réutilise `isLR`, il ne re-décide pas ce qu'est une Liste rouge.** Le fragment
 * SQL reproduit déjà ce prédicat, mais le rejouer ici est ce qui garantit que le nombre annoncé
 * porte sur les lignes que `classifyStatuts` a réellement regardées — et non sur ce qu'une future
 * édition du `WHERE` y aurait laissé entrer. Un compte qui déborde du prédicat promettrait des
 * statuts que la fiche ne montrera pas.
 *
 * ⚠️ **La portée est demandée à `porteeLr` puis neutralisée par `libellePorteeNeutre`**, jamais
 * re-dérivée : sans région de référence, toute LRR est classée `'regionale-autre'`, et écrire
 * « Régionale (autre région) » sur la Liste rouge du tenant lui-même serait une affirmation fausse
 * produite par une absence.
 */
// INV-007 (énoncé canonique: docs/invariants/README.md)
// @invariant:INV-007
export function piluleLrFromBdcRows(
  lignes: ReadonlyArray<LigneLrCandidate> | null | undefined,
  regionRef: RegionRef = [],
  listePreferee: string | null = null
): PiluleLrCarte {
  if (!Array.isArray(lignes) || lignes.length === 0) return PILULE_LR_ABSENTE
  const statuts = versStatutsBdc(lignes)
  const nbStatuts = statuts.filter(
    (s) =>
      isLR(s) &&
      (s.code_statut ?? '').trim() !== '' &&
      // ⚠️ **Le compte est aligné sur ce que le BLOC DE LA FICHE rendra, pas sur ce que le SQL a
      // remonté.** `construireBlocStatuts` écarte les lignes à `regroupement_type` vide
      // (`estFamilleConservation`, S1) ; `isLR` les accepte (`cd_type_statut LIKE 'LR%'` suffit).
      // Sans ce troisième filtre, une espèce à 3 lignes LR dont une sans famille promettait « +2 »
      // vers un bloc qui en montre 2 : le marqueur SUR-promettait. La story affirme deux fois
      // l'inverse (« sous-promet, jamais l'inverse ») en n'argumentant que sur l'autre porte — les
      // 6 colonnes du `DISTINCT` de la card contre les 12 de `/identite`. Mesuré à 0 sur une base réelle,
      // donc byte-neutre ici et protecteur ailleurs : c'est un fait de DONNÉE, pas de construction.
      estFamilleConservation(s.regroupement_type)
  ).length
  const lr = classifyStatuts(statuts, regionRef, listePreferee).lr
  if (lr === null) return { categorie: null, portee: null, nbStatuts }
  return {
    categorie: lr.code,
    portee: libellePorteeNeutre(
      porteeLr({ cd_type_statut: lr.cd_type_statut, cd_sig: lr.cd_sig }, regionRef),
      regionRef
    ),
    nbStatuts,
  }
}

/** Lignes candidates partielles → statuts BDC complets. Adaptateur PARTAGÉ par la pilule et le
 * filtre par portée : deux adaptations recopiées pourraient diverger sur un champ, et la seconde
 * verrait d'autres lignes que la première. */
function versStatutsBdc(lignes: ReadonlyArray<LigneLrCandidate>): EspeceStatutBdc[] {
  return lignes.map((l) => ({
    cd_type_statut: l.cd_type_statut ?? '',
    code_statut: l.code_statut ?? '',
    label_statut: l.label_statut ?? '',
    cd_sig: l.cd_sig ?? null,
    lb_type_statut: l.lb_type_statut ?? '',
    regroupement_type: l.regroupement_type ?? null,
  }))
}

/**
 * Catégorie Liste rouge de chaque portée (story `backlog-filtres-especes-3`, AC1).
 *
 * ⚠️ **Aucune règle de sélection ici non plus (INV-007).** Les lignes sont réparties par portée
 * (`porteeLr`, région de référence du tenant), puis CHAQUE groupe passe par `classifyStatuts`,
 * avec la même région et la même liste préférée que la pilule. Conséquence voulue : la portée que
 * la pilule retient porte, dans le filtre, exactement le code de la pilule (test
 * `lrParPortee.test.ts`). Une sélection écrite ici (« la plus grave de la portée ») serait juste
 * aujourd'hui et divergerait au premier réglage de la liste préférée, qui passe devant la gravité.
 *
 * Le code est normalisé (`trim`, majuscules) comme `estCategorieAffichable` le fait pour la
 * pastille : une valeur de filtre ne doit pas exister en deux graphies (4ᵉ volet d'INV-007).
 *
 * `null` = aucune Liste rouge exploitable dans ces quatre portées (portée `inconnue` et LRR
 * d'autres régions écartées). L'absence de la colonne, elle, est un `undefined` posé par la route.
 */
// INV-007 (énoncé canonique: docs/invariants/README.md)
// @invariant:INV-007
export function lrParPorteeFromBdcRows(
  lignes: ReadonlyArray<LigneLrCandidate> | null | undefined,
  regionRef: RegionRef = [],
  listePreferee: string | null = null
): LrParPortee | null {
  if (!Array.isArray(lignes) || lignes.length === 0) return null
  const regionSet = normaliserRegionRef(regionRef)
  const groupes = new Map<string, EspeceStatutBdc[]>()
  for (const s of versStatutsBdc(lignes)) {
    if (!isLR(s)) continue
    const portee = porteeLr(s, regionSet)
    let cle: string
    if (portee === 'nationale' || portee === 'europeenne' || portee === 'mondiale') cle = portee
    else if (portee === 'regionale-courante') cle = `R${SEPARATEUR_CLE}${(s.cd_sig ?? '').trim().toUpperCase()}`
    else continue
    const g = groupes.get(cle)
    if (g) g.push(s)
    else groupes.set(cle, [s])
  }
  const code = (cle: string): string | null => {
    const g = groupes.get(cle)
    if (!g) return null
    const lr = classifyStatuts(g, regionRef, listePreferee).lr
    return lr ? lr.code.trim().toUpperCase() : null
  }
  const regionale: LrRegionale[] = []
  for (const cle of [...groupes.keys()].sort()) {
    if (!cle.startsWith(`R${SEPARATEUR_CLE}`)) continue
    const c = code(cle)
    if (c !== null) regionale.push({ cd_sig: cle.slice(1 + SEPARATEUR_CLE.length), code: c })
  }
  const out: LrParPortee = {
    nationale: code('nationale'),
    europeenne: code('europeenne'),
    mondiale: code('mondiale'),
    regionale,
  }
  if (out.nationale === null && out.europeenne === null && out.mondiale === null && regionale.length === 0) return null
  return out
}

/**
 * Départage **final** de deux candidats que tous les critères métier laissent à égalité.
 *
 * ⚠️ **Sans lui, le verdict dépendait de l'ORDRE DES LIGNES REÇUES** — donc du plan
 * d'exécution PostgreSQL, puisque aucune requête ne portait d'`ORDER BY`. Les comparateurs
 * de {@link classifyStatuts} sont stricts (`<`) : à égalité, la première ligne arrivée gagne.
 * Or `PRIORITE_SELECTION_PORTEE` met `europeenne`, `mondiale` et `inconnue` **à égalité**
 * (délibérément, S1), et deux Listes rouges de portées différentes portent très souvent le
 * même code — auquel cas la gravité ne départage pas non plus.
 *
 * Mesuré sur une base réelle le 2026-08-05 : **38 des 2 641 taxons** observés portant un statut
 * affichaient « Liste rouge européenne » ou « Liste rouge mondiale » au hasard ; un `REFRESH`
 * ou un `VACUUM` pouvait faire basculer le libellé sans qu'une ligne ait changé en base. Le
 * CODE, lui, ne bougeait jamais : ce n'est pas la gravité qui mentait, c'est le nom de la
 * source citée — celle que l'utilisateur va aller lire.
 *
 * ⚠️ **L'ordre alphabétique n'a AUCUN sens métier, et c'est voulu.** Il n'est là que pour
 * être *stable* et *reproductible*. Lui donner du sens (mettre LRE devant LRM parce que
 * « l'Europe est plus proche ») serait un rang de portée déguisé — précisément ce que le
 * JSDoc de `PRIORITE_SELECTION_PORTEE` interdit de faire sans rejouer les 4 cas divergents.
 *
 * ⛔ **Ce départage ne doit JAMAIS remonter dans le SQL** (INV-007) : un `ORDER BY` dans une
 * route réglerait le même symptôme en faisant renaître un second lieu de décision de
 * sélection — celui que `backlog-statuts-c2` a supprimé après avoir mesuré 111 espèces dont
 * la pilule contredisait le badge. Il est ici, dans l'unique implémentation, et profite donc
 * à la fiche, à la carte et au catalogue d'un seul coup.
 */
function cleDepartage(s: EspeceStatutBdc): string {
  // ⚠️ **`SEPARATEUR_CLE`, jamais un NUL LITTÉRAL.** La première version en écrivait un dans le
  // source : la relecture, le diff et **les trois couches de la revue adverse** y ont vu une
  // espace et signalé une collision qui n'existait pas. S1 avait écrit la règle et la raison
  // (« un NUL littéral dans le source est invisible à la relecture ») ; la constante existe
  // pour ça. Le marqueur de présence rend la clé injective : sans lui, `null`, `undefined` et
  // `''` produisent le même segment.
  return [
    s.cd_type_statut,
    s.cd_sig,
    s.code_statut,
    s.label_statut,
    // ⚠️ **`lb_type_statut` et `cd_doc` sont dans la clé parce que `lb_type_statut` est
    // exactement la valeur AFFICHÉE** (`type:` du badge) — celle dont le JSDoc ci-dessus dit
    // qu'elle basculait au hasard. Sans eux, deux lignes égales sur les quatre premiers champs
    // mais citant deux listes différentes restaient à égalité parfaite, et le départage ne
    // départageait rien : premier arrivé, donc plan PostgreSQL. Relevé en revue adverse.
    s.lb_type_statut,
    s.cd_doc,
  ]
    .map((v) => (v === null || v === undefined ? '' : `.${v}`))
    .join(SEPARATEUR_CLE)
}

/**
 * ⚠️ **3ᵉ argument (story `backlog-statuts-s6`) : la Liste rouge PRÉFÉRÉE du tenant**, en clé
 * {@link cleListeLr}, déjà **gatée** par `gateListePreferee` (une liste masquée n'est pas
 * honorée — AC8/D4). `null` (défaut) ⇒ comportement **byte-identique** à avant la story.
 *
 * ⚠️ **La préférence entre ICI et nulle part ailleurs, et c'est INV-007** : le code retenu est
 * partagé par la pastille des cards, le badge de la fiche, les cubes statuts du taxon et l'axe
 * de filtre `listeRouge`. L'appliquer à la seule pastille recréerait exactement la divergence
 * card ↔ fiche que C2 a mesurée à 111 espèces.
 *
 * ⚠️ **Un call-site qui OUBLIE de passer l'argument ne casse rien** : il garde le comportement
 * d'aujourd'hui, et sa surface diverge seule, en silence. C'est la garde statique
 * `src/lib/__tests__/statutsPreferenceCablage.test.ts` qui mord — pas le compilateur.
 */
// INV-007 (énoncé canonique: docs/invariants/README.md)
// @invariant:INV-007
export function classifyStatuts(
  statuts: ReadonlyArray<EspeceStatutBdc>,
  regionRef: RegionRef = [],
  listePreferee: string | null = null
): EspeceStatutsClassed {
  const {
    lr: lrCandidate,
    protection: protectionCandidate,
    determinante: determinanteCandidate,
  } = lignesRetenues(statuts, regionRef, listePreferee)
  return {
    lr: lrCandidate
      ? {
          code: lrCandidate.code_statut,
          label: lrCandidate.label_statut,
          type: lrCandidate.lb_type_statut,
          color: getIucnColor(lrCandidate.code_statut),
          // Story `backlog-statuts-s2` — la PORTÉE de la ligne retenue, reportée telle quelle.
          // C'est le dernier point de la chaîne où elle est connue : plus bas, il ne reste
          // qu'un code nu, et un code nu ne dit pas de quelle Liste Rouge il parle.
          cd_type_statut: lrCandidate.cd_type_statut,
          cd_sig: lrCandidate.cd_sig,
        }
      : null,
    protection: protectionCandidate
      ? {
          code: protectionCandidate.code_statut,
          label: protectionCandidate.label_statut,
          type: protectionCandidate.lb_type_statut,
        }
      : null,
    determinante: determinanteCandidate
      ? {
          code: determinanteCandidate.code_statut,
          label: determinanteCandidate.label_statut,
          type: determinanteCandidate.lb_type_statut,
        }
      : null,
  }
}

/**
 * La ligne Liste rouge **d'origine** que retient {@link classifyStatuts} — l'objet reçu, par
 * identité, et non une vue recomposée (story `backlog-lr-territoire-verdict-partage`, AC3).
 *
 * ⚠️ **Ce n'est pas une seconde règle : c'est la même boucle** ({@link lignesRetenues}), dont
 * `classifyStatuts` ne garde que cinq champs. Le chemin territoire en a besoin parce que ses
 * lecteurs aval (`speciesData.listeRouge` : KPI, graphiques, exports, filtre) lisent la LIGNE
 * entière, libellé et `cd_sig` compris. Retrouver la ligne en comparant les champs du verdict
 * aurait fabriqué un second départage, à la main, entre lignes égales sur ces cinq champs.
 *
 * Même contrat d'arguments que `classifyStatuts` : la préférence déjà gatée par
 * `gateListePreferee`, et TROIS arguments exigés à chaque appel (garde statique
 * `statutsPreferenceCablage.test.ts`).
 */
// INV-007 (énoncé canonique: docs/invariants/README.md)
// @invariant:INV-007
export function ligneLrRetenue<T extends EspeceStatutBdc>(
  statuts: ReadonlyArray<T>,
  regionRef: RegionRef = [],
  listePreferee: string | null = null
): T | null {
  return lignesRetenues(statuts, regionRef, listePreferee).lr
}

/**
 * L'unique implémentation de la sélection (INV-007) : les lignes retenues, par identité.
 * {@link classifyStatuts} et {@link ligneLrRetenue} n'en sont que deux lectures.
 */
function lignesRetenues<T extends EspeceStatutBdc>(
  statuts: ReadonlyArray<T>,
  regionRef: RegionRef,
  listePreferee: string | null
): { lr: T | null; protection: T | null; determinante: T | null } {
  // Pré-normalise la région une seule fois (MAJ) → matching O(1) par statut.
  const regionSet = normaliserRegionRef(regionRef)

  let lrCandidate: T | null = null
  let lrCandidatePriority = Number.POSITIVE_INFINITY
  let lrCandidateSeverity = Number.POSITIVE_INFINITY
  let protectionCandidate: T | null = null
  let protectionCandidatePriority = Number.POSITIVE_INFINITY
  let protectionCandidateArticle = Number.POSITIVE_INFINITY
  let determinanteCandidate: T | null = null
  let determinanteCandidatePriority = Number.POSITIVE_INFINITY

  for (const s of statuts) {
    if (isLR(s)) {
      // ⚠️ **Une ligne LR SANS code n'est pas un candidat** — elle n'a rien à afficher.
      // Ce filtre était porté par le SQL du catalogue (`AND v.code_statut IS NOT NULL AND
      // v.code_statut <> ''`) jusqu'à `backlog-statuts-c2`, qui a sorti la sélection du SQL
      // sans le rapatrier : une ligne `LRN` à code vide bat alors une `LRR VU` **par la
      // PORTÉE** (priorité 0 contre 2, tranchée avant la gravité) et rend `''` — pilule
      // supprimée sur la carte, badge vide sur la fiche, là où `VU` s'affichait. Silencieux
      // des deux côtés. Relevé en revue C2 ; le remède vit ICI et nulle part ailleurs, sinon
      // le second site de décision que C2 a supprimé renaît côté SQL.
      if ((s.code_statut ?? '').trim() === '') continue
      const p = lrPriority(s, regionSet, listePreferee)
      const sev = lrSeverityRank(s.code_statut)
      // Ordre des critères, du plus fort au plus faible : portée → gravité → départage
      // stable. Le dernier n'intervient QUE si les deux premiers sont muets (cf. `cleDepartage`).
      if (
        p < lrCandidatePriority ||
        (p === lrCandidatePriority &&
          (sev < lrCandidateSeverity ||
            (sev === lrCandidateSeverity &&
              lrCandidate !== null &&
              cleDepartage(s) < cleDepartage(lrCandidate))))
      ) {
        lrCandidate = s
        lrCandidatePriority = p
        lrCandidateSeverity = sev
      }
      continue
    }
    if (isProtection(s)) {
      const p = protectionPriority(s)
      const art = articleRank(s.code_statut)
      if (
        p < protectionCandidatePriority ||
        (p === protectionCandidatePriority &&
          (art < protectionCandidateArticle ||
            (art === protectionCandidateArticle &&
              protectionCandidate !== null &&
              cleDepartage(s) < cleDepartage(protectionCandidate))))
      ) {
        protectionCandidate = s
        protectionCandidatePriority = p
        protectionCandidateArticle = art
      }
      continue
    }
    if (isZnieffDeterminante(s)) {
      const p = determinantePriority(s, regionSet)
      if (
        p < determinanteCandidatePriority ||
        (p === determinanteCandidatePriority &&
          determinanteCandidate !== null &&
          cleDepartage(s) < cleDepartage(determinanteCandidate))
      ) {
        determinanteCandidate = s
        determinanteCandidatePriority = p
      }
    }
  }

  return { lr: lrCandidate, protection: protectionCandidate, determinante: determinanteCandidate }
}
