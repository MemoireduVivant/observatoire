// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Type d'une ligne du catalogue d'espèces global (`/api/especes/catalogue`).
 *
 * Story 10-5 (Epic 10 — dual-axis `/especes`). Une ligne par `cd_ref` (taxon
 * valide), lue de la VM `observatoire_especes_catalogue` (architecture §AD2,
 * spike 10-1). Le catalogue complet (~9 543 lignes sur une base réelle) est livré en une
 * fois par le serveur — AUCUN filtrage serveur (D6) ; le faceting est 100 %
 * client-side (hook `useCatalogueEspeces`).
 *
 * `cd_ref_{rang}` : cd_ref TaxRef du taxon de référence de chaque rang supra,
 * pour câbler la card mise en avant taxon vers `/taxon/{rang}/{cd_ref}`. `null`
 * quand le rang est vide / non classé (taxon non rattaché à ce rang) → card sans
 * bouton fiche (UX §7, jamais de lien cassé).
 *
 * `nb_communes` : `COUNT(DISTINCT insee)` (C5, figé en 10-1) — PAS `nb_territoires`.
 *
 * `lr_categorie` : code Liste Rouge UICN (`CR`/`EN`/`VU`/`NT`/`LC`/`DD`…) du taxon, une
 * seule catégorie par cd_ref. Story prep-postepic10-1 (badge LR card catalogue).
 *
 * ⚠️ **Champ CALCULÉ par la route, plus jamais lu d'une colonne** (story
 * `backlog-statuts-c2`) : la VM remonte les lignes LR candidates et `classifyStatuts`
 * — celui-là même qui rend le badge de la fiche — tranche (portée LRN > LRR de la région
 * du tenant > LRR autre, puis GRAVITÉ UICN à portée égale). Jusqu'à C2 la règle vivait
 * aussi dans deux `ORDER BY … LIMIT 1` SQL qui départageaient par ordre ALPHABÉTIQUE :
 * 111 espèces mesurées sur une base réelle voyaient leur card contredire leur propre fiche.
 * **Nullable / optionnel** : `null` si le taxon n'a aucune ligne LR, ou si la VM ne
 * porte pas (encore) la colonne (fallback gracieux → card sans badge, jamais de crash).
 */
export interface EspeceCatalogue {
  cd_ref: number
  /**
   * Nom scientifique du taxon, **repli `nom_complet` DÉJÀ APPLIQUÉ** depuis la story B2
   * (`backlog-perf-catalogue-poids-mort-et-barre-oblique`, D2) : la route projette
   * `COALESCE(NULLIF(btrim(nom_valide), ''), nom_complet)`.
   *
   * ⛔ **`nom_complet` a quitté ce type, et ne doit pas y revenir en `?: string | null`
   * « pour la compatibilité »** : un champ optionnel jamais émis est un champ que le
   * prochain développeur croira disponible. Il pesait 580 811 octets décodés (≈ 87 309
   * transférés, 10,3 % de la route) pour un repli qui ne se déclenche sur aucune des
   * 11 340 lignes d'une base réelle. La colonne, elle, **reste dans la VM** : elle a un second
   * lecteur serveur (`/api/choropleth/suggestions`, axe de correspondance de la recherche
   * d'espèces du choroplèthe) que son retrait priverait d'un axe, sans erreur ni log.
   *
   * ⚠️ Ne plus écrire `nom_valide ?? nom_complet` ni `nom_valide || nom_complet` côté
   * client : le repli est fait, et ces deux écritures divergeaient (`''` traité comme
   * absent par l'une, pas par l'autre).
   */
  nom_valide: string | null
  nom_vern: string | null
  group1_inpn: string | null
  group2_inpn: string | null
  regne: string | null
  phylum: string | null
  classe: string | null
  ordre: string | null
  famille: string | null
  cd_ref_regne: number | null
  cd_ref_phylum: number | null
  cd_ref_classe: number | null
  cd_ref_ordre: number | null
  cd_ref_famille: number | null
  nb_obs: number
  /**
   * ⚠️ `null` n'existe que sous un filtre d'observation (story `backlog-filtres-especes-7`) : la
   * surcouche n'a de compte de communes que sous un lieu communal. Le catalogue servi en porte
   * toujours un. ⛔ Jamais remplacé par celui du catalogue : ce serait un total toutes périodes
   * présenté comme filtré.
   */
  nb_communes: number | null
  /**
   * cd_ref TaxRef de l'ESPÈCE parente (repli infra-spécifique → espèce, ADR-20-04) :
   * `taxref_species_map.cd_ref_sp`, lu **sans `COALESCE`**. Une sous-espèce (SSES) et son
   * espèce parente partagent le même `cd_ref_sp` — c'est la clé de dédup du
   * « nombre d'espèces » (`COUNT(DISTINCT cd_ref_sp)`, story backlog-cd-ref-sp-comptage-especes).
   *
   * ⚠️ TROIS états, dont deux s'écrivent pareil en JavaScript (INV-004, story
   * backlog-comptage-especes-rangs-supra) :
   *   - `undefined` — colonne ABSENTE du payload (VM d'un tenant non migré, chemin
   *     fallback live) ⇒ repli gracieux sur `cd_ref`, comptage historique, jamais de crash ;
   *   - `null`      — colonne PRÉSENTE et vide ⇒ le taxon n'atteint aucun rang espèce
   *     (genre, famille, ordre…) ⇒ **non comptable**, il ne doit apparaître ni dans un
   *     compteur d'espèces ni dans une liste intitulée « espèces » ;
   *   - valeur      — espèce repliée.
   *
   * ⛔ Ne JAMAIS lire cette colonne par `cd_ref_sp ?? cd_ref` (ni `||`) : les deux replis
   * ont des sens OPPOSÉS et cette écriture les confond, ce qui recompte les genres comme
   * des espèces (+18,4 % mesuré sur une base réelle) sans le moindre bruit. Passage obligé :
   * `especeKey()` / `addEspeceNum()` de `src/lib/especeComptable.ts`. */
  cd_ref_sp?: number | null
  /** Code LR UICN retenu par `classifyStatuts` (portée LRN > LRR région du tenant >
   * LRR autre, puis gravité UICN), ou `null` si aucune ligne LR / colonne absente de
   * la VM. ⛔ Jamais recalculé côté client : un second site de sélection est exactement
   * ce que `backlog-statuts-c2` a supprimé. */
  lr_categorie?: string | null
  /**
   * Libellé de la PORTÉE de la ligne retenue (« Nationale », « Européenne »…), résolu **serveur**
   * (story `backlog-statuts-s5`). `null` = pas de pilule.
   *
   * ⚠️ **Résolu serveur parce que la neutralisation dépend de `region_ref`**, que le client de la
   * liste n'a pas : sans région de référence, `porteeLr` classe toute LRR en `'regionale-autre'`,
   * et afficher « Régionale (autre région) » sur la Liste rouge du tenant lui-même serait une
   * affirmation fausse produite par une absence. Le re-dériver côté client rendrait une seconde
   * réponse à une question déjà tranchée — la figure exacte que C2 a mesurée.
   */
  lr_portee?: string | null
  /**
   * Nombre de lignes **Liste rouge** à code non vide (⇒ marqueur `+N`, AC2). `0` quand la VM ne
   * porte pas `lr_statuts`.
   *
   * ⚠️ **Liste rouge, PAS « statuts de conservation »** : 712 espèces sur 2 415 en portent
   * davantage (mesuré sur une base réelle, 2026-08-05). Tout libellé bâti dessus doit dire « Liste rouge ».
   *
   * ⚠️ Contrairement à `cd_ref_sp`, `0` et l'absence ne veulent PAS dire deux choses opposées :
   * les deux rendent la même card (pas de marqueur). La discipline `undefined` ≠ `null` ne
   * s'applique donc pas ici, et la clé est toujours émise — comme `lr_categorie`.
   */
  lr_nb_statuts?: number | null
  /*
   * ── Story `backlog-filtres-especes-3-catalogue-statuts-annees` ─────────────────────────────
   * Les quatre champs ci-dessous suivent la discipline de `cd_ref_sp`, et pour la même raison :
   * `undefined` = la lecture ne porte pas la colonne (VM pas encore rebâtie, cache d'avant le
   * déploiement) ⇒ le filtre correspondant est MASQUÉ (`filtresCatalogueDisponibles`) ; une
   * valeur vide (`null`, `[]`) = la colonne est là et l'espèce n'a rien ⇒ le filtre l'écarte.
   * Confondre les deux ferait un filtre qui ment : « aucune espèce protégée » sur une base qui en
   * porte 501, simplement parce que la VM n'a pas été rafraîchie.
   */
  /** Liste rouge par portée (AC1), calculée serveur par `lrParPorteeFromBdcRows` (INV-007).
   * `null` = aucune Liste rouge exploitable. */
  lr_portees?: LrParPortee | null
  /** Statuts non Liste rouge (AC2) : le libellé que filtre le territoire et le code du type.
   * `[]` = aucun statut réglementaire (« Non réglementé » du filtre territoire). */
  statuts_regl?: ReadonlyArray<StatutReglementaireCatalogue>
  /** Première et dernière année d'observation (AC3), sous-espèces repliées comme `nb_obs`. */
  premiere_annee?: number | null
  derniere_annee?: number | null
}

/**
 * Un statut non Liste rouge d'une espèce du catalogue (story `backlog-filtres-especes-3`, AC2).
 * Instances PARTAGÉES par toutes les espèces qui le portent (dictionnaire du flux compact) :
 * ne jamais les muter.
 */
export interface StatutReglementaireCatalogue {
  /** `cd_type_statut` (`PN`, `DH`, `ZDET`…) : ce que lisent les raccourcis (story 12). */
  cd_type_statut: string
  /** `label_statut`, la valeur exacte du filtre réglementaire du territoire (`filterUtils.ts`). */
  label: string
}

/** Catégorie Liste rouge d'une région COURANTE du tenant (story `backlog-filtres-especes-3`). */
export interface LrRegionale {
  /** `cd_sig` de la région, normalisé (trim, majuscules). */
  cd_sig: string
  code: string
}

/**
 * La Liste rouge d'une espèce **par portée**, ce que filtre l'accueil Espèce (story
 * `backlog-filtres-especes-5`). Une catégorie par portée, jamais une liste de catégories : le
 * filtre « LR nationale : VU » doit retenir les espèces dont la fiche dit `VU` en nationale, pas
 * celles qui portent aussi un `VU` quelque part dans une population secondaire.
 */
export interface LrParPortee {
  nationale: string | null
  europeenne: string | null
  mondiale: string | null
  /**
   * Les régions **courantes** du tenant (`region_ref`), chacune avec sa catégorie, triées par
   * `cd_sig`. ⚠️ Jamais « autre région » : la story 5 ne la propose pas, et le client de la liste
   * n'a pas `region_ref` pour la reconnaître. Vide sans région de référence (une base réelle au
   * 2026-10-01) : un filtre régional y rendrait zéro espèce, il n'a donc rien à proposer.
   */
  regionale: ReadonlyArray<LrRegionale>
}

/**
 * Les noms de lieux des portées Liste rouge servies (story `backlog-lr-regionale-noms-de-lieux`,
 * D1, D2) : `lb_adm_tr` de `taxonomie.bdc_statut_text`, tel quel. Une clé absente : pas de nom
 * sûr (aucun, ou plusieurs noms distincts), et le libellé générique reprend sa place.
 */
export interface LibellesPorteesLr {
  nationale?: string
  europeenne?: string
  mondiale?: string
  /** `cd_sig` normalisé (trim, majuscules) d'une région servie → son nom. */
  regions?: Record<string, string>
}

/**
 * Synonyme TaxRef d'une espèce du site, rendu par `/api/especes/anciens-noms` (story
 * `backlog-recherche-anciens-noms`). `cd_ref` est le taxon ACTUEL ; `ancien_nom` le `lb_nom`
 * d'un `cd_nom <> cd_ref` qui correspond à la saisie. Un ancien nom peut viser plusieurs
 * espèces actuelles (*Rana esculenta*), une espèce peut avoir plusieurs anciens noms.
 */
export interface AncienNom {
  cd_ref: number
  ancien_nom: string
}
