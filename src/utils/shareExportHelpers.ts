// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

import { getFilterDisplayValue } from './filterHelpers'
import { estAxeValeursLatines } from '@/lib/filterConfig'
import { nomAffichableValeur } from '@/lib/nomsFr/nomAffichableTaxon'
// Story 14-4 — `betaFlags` est le noyau PUR (aucune dépendance) : sûr à importer ici, où
// tout est consommé par le tronc de la modale (Client Component). Le résolveur, lui, vit
// dans `betaFeatures.ts` et importe `pool` — hors de portée du client, par construction.
// `AdminConfig` reste TYPE-ONLY (effacé au runtime), comme dans `shareWorld.ts`.
import type { BetaFlag, ResolvedBetaFeatures } from '@/lib/betaFlags'
// Story 14-5 (D7) — le type interne `Tab` s'aligne sur l'id du schéma admin : un seul
// vocabulaire, donc aucun mapping supplémentaire à tenir (et aucun à oublier).
// `SHARE_OPTION_IDS` est un import de VALEUR (énumération runtime) : `gateOptions` en a besoin
// pour résoudre « absent ⇒ false ». `shareConfig.ts` est un noyau pur — aucun `pool` tiré ici.
import { SHARE_OPTION_IDS, type ShareTabId, type ShareOptionId } from '@/lib/shareConfig'

/**
 * Helpers et constantes pures extraits de ShareExportModal.tsx (R3-bis Phase C).
 * Garde « refactorisation pure » : aucune modification de comportement.
 */

/**
 * Onglets rendus par la modale.
 *
 * ⚠️ **UN SEUL vocabulaire** (story 14-5, D7) : `Tab` est un alias de `ShareTabId`, l'id du
 * schéma admin `share_config`. Faire cohabiter deux vocabulaires (`'partage'` interne vs
 * `'partager'` stocké) imposerait un troisième mapping, et son échec serait SILENCIEUX —
 * exactement le danger que ce module documente depuis 14-4 (un test d'appartenance faux ne
 * casse rien : l'onglet reste juste visible). D'où l'alignement plutôt que la traduction.
 *
 * `'lien'` n'est PLUS un onglet depuis 14-3 (D2) : son contenu (image d'en-tête, texte,
 * citation, vue figée, expiration, PIN) est devenu les Étages 1+2 de l'onglet « Partager ».
 * La clé legacy `share_menu.tabs.lien` qui les gouvernait est devenue l'option `composition`
 * (14-5, D2) — traduite par le shim de `getShareConfig`, seul module à connaître le legacy.
 */
export type Tab = ShareTabId

/**
 * Table de LIBELLÉS seule (14-5, AC7).
 *
 * ⚠️ Cet ordre n'est PLUS l'ordre d'affichage : `share_config.{surface}.tabs` est ordonné et
 * porte désormais l'ordre (un tenant qui écrit `["donnees","partager"]` voit Données en
 * premier). Réordonner ce tableau-ci n'a aucun effet visible — n'y toucher que pour un libellé.
 */
export const TABS_ALL: { id: Tab; label: string }[] = [
  { id: 'partager', label: 'Partager' },
  { id: 'pdf', label: 'PDF' },
  { id: 'fiche_synthese', label: 'Fiche synthèse' },
  { id: 'donnees', label: 'Données' },
]

// `SHARE_MENU_FALLBACK` a été SUPPRIMÉ par 14-5 : son rôle (fail-open de composition quand la
// config admin n'a pas chargé) est repris par l'étape 3 de la cascade `getShareConfig`, qui
// rend `DEFAULT_SHARE_CONFIG[surface]`. Un seul fallback, au seul endroit qui résout.

// ─── Gate beta (story 14-4 ; forme tableaux 14-5, D6) ───────────────────────

/**
 * Onglet → flag beta qui le gouverne (story 14-4, D5 ; re-keyé sur `Tab` par 14-5, D7).
 *
 * ⚠️ **GARDER cette table explicite, malgré son air tautologique.** Depuis l'alignement des
 * vocabulaires (D7) elle ressemble à une identité (`pdf → 'pdf'`, `fiche_synthese →
 * 'fiche_synthese'`) et donc à du bruit remplaçable par un `t in BETA_FLAGS`. Ne PAS le faire :
 *  - `OPTION_BETA_FLAG` juste en dessous reste un VRAI décalage (`presenter → 'presentation'`),
 *    donc la discipline « mapping explicite » doit vivre quelque part de toute façon ;
 *  - le jour où un 4ᵉ flag arrive avec un nom décalé, un test d'appartenance naïf serait FAUX
 *    et son échec SILENCIEUX (l'onglet resterait visible, rien ne casserait). C'est très
 *    exactement ce qui vient d'arriver au badge « Bêta » pendant ce renommage — attrapé par un
 *    test, pas par le compilateur.
 *
 * Un onglet ABSENT de cette table n'est pas beta et ne consulte jamais les flags
 * (`partager`, `donnees`) — c'est vrai par construction, pas par discipline.
 */
export const TAB_BETA_FLAG: Partial<Record<Tab, BetaFlag>> = {
  pdf: 'pdf',
  fiche_synthese: 'fiche_synthese',
}

/**
 * Option de l'Étage 2 → flag beta (story 14-4, D6).
 *
 * ⚠️ « Mode présentation » **n'est pas un onglet** : c'est un toggle gouverné par l'option
 * `presenter`. Il ne peut donc pas être gaté par `gateTabs` — il lui faut sa propre table et
 * son propre gate, d'où ce doublon apparent. Et son nom ≠ celui de son flag (`presentation`) :
 * c'est LE décalage qui justifie à lui seul de garder les deux tables explicites.
 */
export const OPTION_BETA_FLAG: Partial<Record<ShareOptionId, BetaFlag>> = {
  presenter: 'presentation',
}

/**
 * Applique le gate beta aux onglets — **fonction pure**, à sens unique (D4).
 *
 * `visible = composition autorise le tab && (flag beta du tab ? beta[flag] : true)`
 *
 * Beta est un gate **en aval**, jamais un co-régisseur : un `beta.pdf = true` n'ALLUME jamais
 * un onglet que la composition (`share_config`) n'expose pas. Les deux clés répondent à deux
 * questions orthogonales — composition (« quels onglets cette surface expose-t-elle ? ») et
 * cycle de vie (« cette capacité est-elle mûre ? ») — et l'inverse serait la redondance à
 * double-critère que la séparation des clés existe pour éviter.
 *
 * ⚠️ **Conserve l'ORDRE** de `tabs` (un `filter`, jamais un tri) : depuis 14-5 c'est ce tableau
 * qui porte l'ordre d'affichage voulu par l'exploitant (AC7). Un tab sans flag beta passe
 * toujours — par construction, pas par discipline.
 */
// INV-002 (énoncé canonique: docs/invariants/README.md)
// @invariant:INV-002
export function gateTabs(tabs: ShareTabId[], beta: ResolvedBetaFeatures): ShareTabId[] {
  return tabs.filter((t) => {
    const flag = TAB_BETA_FLAG[t]
    return flag ? beta[flag] : true
  })
}

/**
 * Idem `gateTabs` pour les options — mais il **gate ET résout**, en un geste (D6).
 *
 * ⚠️ **Énumère `SHARE_OPTION_IDS`, PAS le tableau reçu.** C'est ici que « absence = interdit »
 * devient un booléen : construire le Record depuis `ids` seul laisserait les ids absents à
 * `undefined`. `partageOptions.integrer` serait alors falsy **par accident** plutôt que par
 * contrat — vrai aujourd'hui, faux le jour où un `Object.keys(options)` apparaît quelque part.
 *
 * Le retour est résolu en booléens (et non laissé en tableau) pour que les ~9 call-sites
 * consommateurs gardent leur `partageOptions.qrcode` inchangé : une fois résolue, la présence
 * EST un booléen — les convertir en `.includes()` serait du bruit sans bénéfice.
 */
// INV-002 (énoncé canonique: docs/invariants/README.md)
// @invariant:INV-002
export function gateOptions(
  ids: ShareOptionId[],
  beta: ResolvedBetaFeatures,
): Record<ShareOptionId, boolean> {
  const out = {} as Record<ShareOptionId, boolean>
  for (const o of SHARE_OPTION_IDS) {
    const flag = OPTION_BETA_FLAG[o]
    out[o] = ids.includes(o) && (flag ? beta[flag] : true)
  }
  return out
}

export const MONTH_NAMES = [
  'Janvier', 'Février', 'Mars', 'Avril', 'Mai', 'Juin',
  'Juillet', 'Août', 'Septembre', 'Octobre', 'Novembre', 'Décembre',
]

export const FILTER_LABELS: Record<string, string> = {
  selectedGroupe: 'Groupe',
  selectedGroup2: 'Sous-groupe',
  selectedMois: 'Mois',
  selectedRegne: 'Règne',
  selectedPhylum: 'Phylum',
  selectedClasse: 'Classe',
  selectedOrdre: 'Ordre',
  selectedFamille: 'Famille',
  selectedAnnee: 'Année',
  selectedRedListCategory: 'Liste rouge',
  selectedStatutReglementaire: 'Statut réglementaire',
  selectedEspece: 'Espèce',
  anneeDebut: "Depuis l'année",
  anneeFin: "Jusque l'année",
  // Clés propres à la surface FICHE (story 14-2b) : les axes fiche sans équivalent territoire.
  // Les autres axes fiche sont projetés sur les clés territoire ci-dessus par
  // `projectFicheFiltersToShare` (`@/lib/fiches/ficheShareWorld`) et n'ont rien à ajouter ici.
  // Les libeller ICI (helper pur) est ce qui évite d'ouvrir le tronc pour une pastille (AC1).
  lieu: 'Lieu',
  taxo: 'Taxon',
  // Story `backlog-fiche-espece-perimetre-sous-especes` : périmètre de la fiche espèce (la valeur
  // projetée est déjà le libellé : « Avec ses sous-espèces »).
  perimetreEspece: 'Périmètre',
}

/**
 * SHA-256 hex digest d'une chaîne — utilisé pour signer les liens partagés.
 */
export async function computeHash(input: string): Promise<string> {
  const encoder = new TextEncoder()
  const data = encoder.encode(input)
  const hashBuffer = await crypto.subtle.digest('SHA-256', data)
  const hashArray = Array.from(new Uint8Array(hashBuffer))
  return hashArray.map((b) => b.toString(16).padStart(2, '0')).join('')
}

/**
 * Les noms AFFICHÉS des valeurs de l'axe `taxo` d'une fiche : le nom français d'un rang supra
 * (`nomAffichableValeur`, le rang n'étant pas connu ici : la clé `lb_nom` suffit, D1-4), la valeur
 * telle quelle sinon (un latin d'espèce, un taxon absent du fichier). Ordre conservé. Partagé avec
 * le résumé « Taxon : … » de la fiche (`ficheShareWorld.ts`).
 */
export function nomsAffichesTaxo<T extends string | string[] | null | undefined>(value: T): T {
  if (Array.isArray(value)) return value.map((v) => nomAffichableValeur(String(v)).principal) as T
  if (typeof value === 'string' && value !== '') return nomAffichableValeur(value).principal as T
  return value
}

/**
 * Format human-readable d'une valeur de filtre pour l'affichage badges.
 */
export function formatFilterValue(key: string, value: unknown): string {
  if (key === 'selectedMois') return getFilterDisplayValue(value as number | number[] | null, MONTH_NAMES)
  if (key === 'selectedRedListCategory' || key === 'selectedStatutReglementaire') return getFilterDisplayValue(value as string | string[] | null)
  // Axes fiche (14-2b) : mêmes règles de rendu que les axes multi territoire. Sans ce routage,
  // le `default` ci-dessous ferait `String(['a','b'])` = « a,b » (séparateur collé, et aucun
  // résumé au-delà de 3 valeurs).
  if (key === 'lieu') return getFilterDisplayValue(value as string | string[] | null)
  // Axe `taxo` de la fiche (série `backlog-noms-fr`, story 4) : la valeur est un `lb_nom` latin du
  // rang que vise l'axe (« Pieridae ») ; la pastille lit son nom français (« Piéridés »), le latin
  // seul sans nom. Seule la chaîne affichée change (D-N2) : le lien et le store gardent le latin.
  if (key === 'taxo') return getFilterDisplayValue(nomsAffichesTaxo(value as string | string[] | null))
  // `selectedAnnee` est multi (`number | number[]`) des DEUX côtés (`FilterState` territoire ; et
  // la fiche y projette son set `selectedAnnees`, alimenté par les clics d'un chart annuel). Il
  // tombait sur le `default` et rendait « 2015,2016,2017,2018,2019 » — le défaut même que le
  // routage ci-dessus corrige pour `lieu`/`taxo`. Correction commune aux deux surfaces (code-review
  // 14-2b) : le rendu multi passe par le foyer unique `getFilterDisplayValue`.
  if (key === 'selectedAnnee') return getFilterDisplayValue(value as number | number[] | null)
  // Rangs taxonomiques (registre, `valeursLatines`) : libellés français, scalaire ou multi.
  // Avant la story `backlog-libelles-fr-filtres-taxo`, seul le règne SCALAIRE était traduit :
  // `['Aves']` sortait « Aves » et `['Animalia','Plantae']` sortait « Animalia,Plantae ».
  if (value === null || value === undefined || value === '') return 'Valeur vide'
  if (estAxeValeursLatines(key)) return getFilterDisplayValue(value as string | string[], undefined, key)
  return String(value)
}
