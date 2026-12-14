// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Décision de PILULE D'ÉTAT d'une surface de fiche (story backlog-pilule-etat-unique).
 *
 * SOURCE UNIQUE de la règle, en une phrase :
 *
 *   > **La pilule s'affiche si et seulement si un filtre utilisateur est actif ET que cette
 *   > carte ne le reflète pas.**
 *
 * Elle remplace DEUX signaux qui se doublaient dans le même en-tête de carte (« Lecture seule »
 * = l'entrée est coupée ; « Filtres indisponibles » = la sortie est coupée) alors qu'ils avaient
 * la même cause unique : au-delà de `DONNEES_TROP_VOLUMINEUSES_THRESHOLD`, la matière grain-ligne
 * n'est jamais chargée côté client — donc ni clic entrant, ni recalcul sortant. La seconde
 * condition était LOGIQUEMENT INCLUSE dans la première.
 *
 * ⚠️ **La garde « filtre utilisateur actif » n'est PAS une nuance par carte — c'est la moitié de
 * la règle** (D5). Cinq variantes du même prédicat cohabitaient avec des gardes divergentes
 * (`grainSkipped` gardé, `radarGrainSkipped`/`compositionGrainSkipped`/`funnelGrainSkipped`/
 * `mapGrainSkipped` non gardés) : `funnelFraicheur` affichait donc une double pilule PERMANENTE,
 * sans qu'aucun filtre soit posé. La garde est portée UNE FOIS ici ; les variantes cessent d'en
 * décider.
 *
 * ⚠️ **En lecture seule stricte, la barre de filtres n'est pas rendue** ([FicheTaxonSupraExplorable]
 * `filtresPresents`). Sur un gros taxon sans opt-in, l'utilisateur ne peut donc RIEN poser depuis
 * l'écran : une pilule permanente y préviendrait d'un problème qu'il ne peut pas provoquer, sous un
 * bandeau global qui explique déjà le mode dégradé. D'où `filtreUserActif: false ⇒ null`, sans
 * exception à écrire.
 *
 * ⚠️ **Un filtre PEUT néanmoins être présent sans barre de filtres — ne pas raisonner comme si la
 * seule source de filtres était l'écran.** La story a écrit « aucun filtre ne peut venir de l'URL
 * sur les fiches » : c'est FAUX. `FicheStoreProvider` accepte `restoreFromUrl` (posé par
 * `FicheTaxonSupraContent` et `FicheEspeceContent`), et `parseFicheShareState` restaure
 * `mois`/`annee_min`/`annee_max`/`annees`/`lieu`/`taxo`/`lr`/`regl` — c'est le lien de partage
 * fiche (17-6/17-7). Le comportement, lui, est correct **parce que la règle est posée sur l'ÉTAT
 * (`filtreUserActif`) et non sur l'origine du filtre** : un état restauré depuis l'URL rend la
 * pilule, comme un clic l'aurait fait. Si un jour la garde était réécrite en « la barre de filtres
 * est-elle rendue ? », ce cas retomberait en silence — un chiffre non filtré lu comme filtré.
 *
 * ⚠️ **Retourne une DÉCISION DE PILULE, jamais un booléen réutilisable** (AC9) : `grainSkipped`
 * reste un PRÉDICAT MÉTIER qui gate aussi `showBadge`, `mapCdRefs` et `calendarUniverseSize` (D3).
 * On débranche son AFFICHAGE, pas sa logique — ces call-sites ne passent PAS par cette fonction.
 *
 * PURE : pas de `pool`, pas de JSX, pas de lecture de store (importable par un Client Component
 * comme par un test — même discipline que `betaFlags.ts` / `shareConfig.ts`).
 */

/** Décision d'affichage : « Non filtré » ou rien. Une seule pilule possible, par construction. */
export type EtatPilule = 'nonFiltre'

export interface PilulesEtatInput {
  /**
   * La carte NE REFLÈTE PAS les filtres : matière grain-ligne absente (mode dégradé volume) OU
   * surface servie VERBATIM en opt-in armé (`OPTIN_VERBATIM_READONLY_KEYS`).
   *
   * ⚠️ Les DEUX entrées comptent, et la seconde n'est pas un doublon à jeter : en opt-in armé, le
   * `readOnlyReason` global est `null` mais `readOnlyFor(key)` vaut `'tooLarge'` pour les cartes
   * servies verbatim ALORS QUE la barre de filtres existe. Ce sont précisément celles qui doivent
   * porter la pilule ; les brancher sur le seul « grain sauté » leur retirerait leur signal dans le
   * régime où il est nécessaire, et rien ne rougirait.
   */
  nonReflete: boolean
  /**
   * Au moins un filtre UTILISATEUR est actif. Le défaut admin de borne année NE COMPTE PAS
   * (`isFicheFilterUserEmpty`) : un réglage d'instance n'est pas une demande de l'utilisateur.
   */
  filtreUserActif: boolean
}

export function pilulesEtat({ nonReflete, filtreUserActif }: PilulesEtatInput): EtatPilule | null {
  return nonReflete && filtreUserActif ? 'nonFiltre' : null
}
