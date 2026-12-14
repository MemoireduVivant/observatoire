// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Table UNIQUE des libellés de filtre — les DEUX mondes (territoire + fiche espèce/taxon).
 * Story hors-Epic `backlog-popover-filtres-ordre-libelles-tout-effacer`, décision D1.
 *
 * NOYAU PUR : aucun import React, aucun store, aucun `pool`. Même discipline que
 * `betaFlags.ts` vs `betaFeatures.ts` et `appModeCore.ts` vs `appMode.ts` — le module est
 * consommé par des Client Components (`FilterBar`, `FilterCountBadge`, `FicheChipBadge`) ET
 * par des modules purs (`ficheChipAxes.ts`).
 *
 * ⚠️ Ce module ne fait QU'UNE chose : NOMMER (décision D2, verbatim : « ne mettez pas
 * l'ordre, la mise en forme, ni la logique de "quels filtres sont affichés" dans ce module.
 * Dès qu'il fait deux choses, chaque monde voudra la sienne et il redeviendra une union de cas
 * particuliers »). L'ORDRE d'affichage vit dans `./filterDisplayOrder.ts`, deux symboles, un
 * dossier.
 *
 * ⚠️ AVANT cette story il existait CINQ tables divergentes (`FilterCountBadge`, `ZoneDashboards`,
 * `EmbedChartClient`, `FilterBar`, `ficheChipAxes.AXIS_LABEL`) — et le TERRITOIRE divergeait
 * DÉJÀ DE LUI-MÊME (`FilterBar` rendait « Depuis l'année » là où les trois autres rendaient
 * « Depuis »). Un libellé divergent ne casse aucun test : c'est le `Record<K, string>` sur une
 * union FERMÉE ci-dessous qui est la forcing function, pas un test de non-divergence.
 * Ne PAS revenir à un `Partial<Record<…>>` : l'oubli redeviendrait silencieux.
 */
import type { FilterState } from '@/types'
// Type-only (erasé à l'émission) — pas de cycle runtime avec `ficheChipAxes.ts`, qui importe
// ce module en valeur pour libeller ses axes.
import type { FicheChipAxis } from '@/lib/fiches/ficheChipAxes'

/**
 * Clés de `FilterState` qui portent de l'ÉTAT INTERNE, jamais un filtre lisible par un
 * visiteur — donc volontairement SANS libellé. Liste NOMMÉE (pas un `Omit` bricolé).
 */
type NonDisplayableFilterStateKey =
  | 'excludeIncompleteYear'
  | 'activeFilters'
  // Accueil Espèce (backlog-filtres-especes-5) : la portée et la région QUALIFIENT les catégories
  // de `selectedRedListCategory` ; la pilule « LR nationale : VU » les dit (`libellePiluleLr`).
  | 'selectedLrPortee'
  | 'selectedLrRegion'
  // Accueil Espèce (backlog-filtres-especes-6) : le tri ordonne la liste, il ne la filtre pas ;
  // son contrôle « Trier par » le dit, aucune pilule.
  | 'selectedTriEspeces'
  // Accueil Espèce (backlog-filtres-especes-7) : les filtres d'observation n'ont pas encore de
  // pilule ; leurs contrôles et leurs pilules × arrivent avec la story 9.
  | 'selectedObservationEspeces'
  // Accueil Espèce (backlog-filtres-especes-12) : les raccourcis-filtres ont leur propre pilule,
  // qui énonce leur définition (`libellePiluleRaccourci`), rendue par `FiltresPanel`.
  | 'selectedRaccourcisEspeces'

/** Clés du store TERRITOIRE affichables dans un chip / un popover. Liste NOMMÉE. */
export type DisplayableFilterStateKey =
  | 'selectedGroupe'
  | 'selectedGroup2'
  | 'selectedMois'
  | 'selectedRegne'
  | 'selectedPhylum'
  | 'selectedClasse'
  | 'selectedOrdre'
  | 'selectedFamille'
  | 'selectedAnnee'
  | 'selectedRedListCategory'
  | 'selectedStatutReglementaire'
  | 'selectedEspece'
  | 'selectedDate'
  | 'selectedDiffusion'
  | 'anneeDebut'
  | 'anneeFin'

/**
 * GARDE DE COMPILATION — toute clé ajoutée à `FilterState` doit être CLASSÉE : affichable
 * (avec son libellé, ci-dessous) ou explicitement non affichable. Sans elle, la liste nommée
 * ci-dessus perdrait la forcing function que `keyof FilterState` donnait « gratuitement ».
 *
 * ⚠️ LE PIÈGE, ET IL EST MUET : un simple `type Check = AssertSameKeys<…>` ne garde RIEN.
 * Quand la partition diverge, l'alias vaut `never` — et `type X = never` est du TypeScript
 * parfaitement LÉGAL. `tsc` reste vert, la clé neuve n'entre jamais dans `FILTER_LABELS`, et
 * `filterLabel()` rend la CLÉ BRUTE au visiteur (« selectedHabitat : Forêt »). C'est exactement
 * l'oubli silencieux que D1 interdit, réintroduit par une autre porte que le `Partial<Record>`.
 *
 * D'où les deux pièces, indissociables :
 *  1. `AssertSameKeys` retourne `false` (PAS `never`) en cas de divergence — `never` satisfait
 *     n'importe quelle contrainte, `false` n'en satisfait aucune ;
 *  2. `Assert<T extends true>` MATÉRIALISE la vérification en CONTRAINTE : `Assert<false>` est
 *     une erreur `TS2344` sur cette ligne précise.
 * Ne pas « simplifier » l'un des deux : chacun seul redevient inerte.
 */
type AssertSameKeys<A extends string, B extends string> = [A] extends [B]
  ? [B] extends [A]
    ? true
    : false
  : false
type Assert<T extends true> = T
export type FilterStatePartitionCheck = Assert<
  AssertSameKeys<DisplayableFilterStateKey | NonDisplayableFilterStateKey, keyof FilterState>
>

/** Union des DEUX espaces de clés : clés du store territoire + axes du store fiche. */
export type FilterLabelKey = DisplayableFilterStateKey | FicheChipAxis

/**
 * Libellé humain de chaque clé de filtre, les deux mondes confondus.
 *
 * ⚠️ Les paires MIROIR (`selectedMois`/`temporal`, `selectedRedListCategory`/`listeRouge`,
 * `selectedStatutReglementaire`/`statutReglementaire`, `selectedAnnee`/`anneeSelect`)
 * portent VOLONTAIREMENT la même chaîne : c'est la condition
 * d'arrêt de la story (« les deux popovers, côte à côte, se lisent pareil »). L'unicité des
 * libellés se vérifie donc PAR MONDE, jamais globalement — cf. `__tests__/filterLabels.test.ts`.
 *
 * ⚠️ La 5ᵉ paire (`selectedGroup2`/`groupe`, colonne `group2_inpn`) diverge TOUJOURS
 * (« Groupe d'espèces » / « Groupe »). Le 2026-09-02 la moitié TERRITOIRE a été renommée
 * « Groupe INPN » → « Groupe d'espèces » (l'acronyme ne dit rien à un visiteur) ; la moitié
 * FICHE n'a PAS bougé. Ce n'est pas un oubli : `groupe: 'Groupe'` est écrit verbatim dans les
 * ACs de 18-15 et assert par `FicheChipBadge` / `ficheChipAxes` / `FichePromotedChartCard` —
 * l'aligner est un item de backlog À PART ENTIÈRE, pas un effet de bord de renommage.
 * ⛔ Ne PAS ré-introduire « INPN » côté territoire pour « refermer » la divergence : la
 * convergence se fait dans l'autre sens, vers « Groupe d'espèces ».
 *
 * ⚠️ `annee` porte « Période » (BORNE de cadrage) et `anneeSelect` « Année » (SET cliqué) —
 * décision D5. Avant cette story les deux portaient « Année », ce qui produisait en production
 * DEUX lignes de popover identiques et DEUX `aria-label` identiques. Ne pas scinder l'axe
 * `annee` en Depuis/Jusqu'à pour « coller au territoire » : le store fiche n'expose que
 * `setAnnee(debut, fin)` ⇒ on rendrait deux lignes dont l'une ne peut pas être retirée seule.
 */
export const FILTER_LABELS: Record<FilterLabelKey, string> = {
  // ── Monde TERRITOIRE (clés de `FilterState`) ──────────────────────
  selectedRegne: 'Règne',
  selectedPhylum: 'Phylum',
  selectedGroupe: 'Groupe',
  selectedClasse: 'Classe',
  selectedGroup2: "Groupe d'espèces",
  selectedOrdre: 'Ordre',
  selectedFamille: 'Famille',
  selectedEspece: 'Espèce',
  selectedRedListCategory: 'Liste rouge',
  selectedStatutReglementaire: 'Statut réglementaire',
  anneeDebut: 'Depuis',
  anneeFin: "Jusqu'à",
  selectedAnnee: 'Année',
  selectedMois: 'Mois',
  selectedDate: 'Date',
  // Story backlog-sensibilite-7 : « Afficher : observées ici seulement ».
  selectedDiffusion: 'Afficher',
  // ── Monde FICHE (axes de `FicheChipAxis`) ─────────────────────────
  taxo: 'Taxon',
  groupe: 'Groupe',
  listeRouge: 'Liste rouge',
  statutReglementaire: 'Statut réglementaire',
  geographic: 'Lieu',
  annee: 'Période',
  anneeSelect: 'Année',
  temporal: 'Mois',
  perimetreEspece: 'Périmètre',
}

/**
 * Libellé d'une clé de filtre, tolérant aux clés inconnues (repli = la clé brute, comportement
 * historique des cinq tables supprimées). À utiliser sur les call-sites qui manipulent une
 * `string` opaque (le cœur du popover relaie des `filterKey` non typées, cf. `FilterDetail`).
 */
export function filterLabel(key: string): string {
  return FILTER_LABELS[key as FilterLabelKey] ?? key
}

/**
 * Cette clé est-elle MONTRABLE à un visiteur ? Répond `false` pour l'état interne
 * (`excludeIncompleteYear`, `activeFilters`) comme pour toute clé inconnue.
 *
 * ⚠️ À utiliser par TOUT call-site qui itère `FilterState` en entier (`Object.entries(filters)`)
 * plutôt qu'une liste d'`affectedByFilters` déjà filtrée. Sans lui, le bandeau de l'embed
 * affichait « excludeIncompleteYear : true » en permanence, sur 100 % des embeds : la clé est un
 * BOOLÉEN dont le défaut est `true`, donc elle survit à un test `!== null && !== undefined`, et
 * `filterLabel()` replie alors sur la clé BRUTE. Un test d'exclusion écrit à la main
 * (`key !== 'activeFilters'`) rate la seconde clé — c'est ce qui s'est produit.
 */
export function isDisplayableFilterKey(key: string): boolean {
  return Object.prototype.hasOwnProperty.call(FILTER_LABELS, key)
}
