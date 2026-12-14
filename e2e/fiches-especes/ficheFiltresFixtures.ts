// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Fixtures + helpers de mock de la matière territoriale des fiches explorables
 * (Epic 15, story 15-11 — D1 / AC1-AC4bis).
 *
 * ── Pourquoi ce module ? ─────────────────────────────────────────────────────
 * Le cross-filtering (15-10a espèce / 15-10b supra) et la bascule `donneesLimitees`
 * DYNAMIQUE (15-9) dérivent d'une route CLIENT mockable par `page.route` :
 *   - `/api/especes/[cd_ref]/territoires`
 *   - `/api/taxons/[rang]/[cd_ref]/territoires`
 * `mockEspeceClientAPIs` / `mockTaxonClientAPIs` (fixtures.ts) ne couvrent PAS cette
 * route (ajoutée en 15-9). Ce helper la complète — il s'appelle APRÈS elles (les
 * chemins ne se recouvrent pas ; l'ordre suit la recette du README). À combiner
 * TOUJOURS avec `withFicheBypass(page)` (garde SSR sans DB) AVANT le `page.goto`.
 *
 * Le payload respecte le contrat `TerritoiresBreakdownPayload` (src/lib/fiches/
 * territoiresQuery.ts) consommé par `useFicheDerivedData` (15-9) :
 *   `{ rows: TerritoireBreakdownRow[], tooLarge?: boolean, count?: number }`
 *
 * ── Risque E2E n°1 (B.3) — `donneesLimitees` DYNAMIQUE ───────────────────────
 * La fixture `TERRITOIRES_SUB5` porte un territoire **sub-5 obs** pour piloter la
 * transition `donneesLimitees` sans DB : sélectionner ce territoire fait basculer la
 * fiche vers l'état vide DIGNE (le moteur 15-6 somme les lignes filtrées < seuil).
 * `TERRITOIRES_CROSS` pilote la preuve cross-filtering (un mois ne porte qu'UN
 * territoire → cliquer ce mois re-filtre le top à ce seul territoire).
 *
 * ── Cas dégradé `tooLarge` (AC4bis) ──────────────────────────────────────────
 * `mockFicheTerritoiresTooLarge` sert `{ rows: [], tooLarge: true, count }` : la
 * matière vide `tooLarge` désactive le cross-filtering (filtres collapsés) sans
 * jamais déclencher le fallback `donneesLimitees` (garde 15-9 AC4bis) — message
 * éditorial « taxon trop large » à la place.
 */

import type { Page, Route } from '@playwright/test'
import { cheminSeTerminePar } from '../helpers/memeChemin'

/** Une ligne de la matière territoriale — forme exacte de `TerritoireBreakdownRow`. */
export interface TerritoireRowFixture {
  type_territoire: string
  code_zone: string
  nom_zone: string
  an_obs: number
  mois_obs: number
  nb_obs: number
}

/** Tuple compact `[type, code, nom, mois, nb_obs]` (an_obs fixé à 2023) → ligne complète. */
type RowTuple = [type: string, code: string, nom: string, mois: number, nbObs: number]

function rows(tuples: RowTuple[]): TerritoireRowFixture[] {
  return tuples.map(([type_territoire, code_zone, nom_zone, mois_obs, nb_obs]) => ({
    type_territoire,
    code_zone,
    nom_zone,
    an_obs: 2023,
    mois_obs,
    nb_obs,
  }))
}

// ─── Jeux de données ─────────────────────────────────────────────────────────

/**
 * Cross-filtering (AC1/AC2). Deux communes, **chacune sur un mois distinct** :
 *   - Abbeville (80004) → Mai (mois 5), 200 obs
 *   - Saint-Valery-sur-Somme (80021) → Juin (mois 6), 300 obs
 * Cliquer la barre « Mai » de la phéno (filtre temporel) re-dérive le top à la
 * seule Abbeville (Saint-Valery n'a aucune obs en mai) → le top passe de 2 à 1 barre.
 * Re-cliquer Mai (toggle) rétablit la vérité-terrain `/stats` (2 barres).
 */
export const TERRITOIRES_CROSS: TerritoireRowFixture[] = rows([
  ['com', '80004', 'Abbeville', 5, 200],
  ['com', '80021', 'Saint-Valery-sur-Somme', 6, 300],
])

/** Phéno vérité-terrain `/stats` COHÉRENTE avec `TERRITOIRES_CROSS` (mai 200 / juin 300). */
export const PHENO_CROSS = [
  { mois_obs: 5, nb_obs: 200 },
  { mois_obs: 6, nb_obs: 300 },
]

/** Top territoires vérité-terrain `/stats` (type `com`) — 2 barres à l'état non filtré. */
export const TOP_ITEMS_CROSS = [
  { code_zone: '80021', nom_zone: 'Saint-Valery-sur-Somme', nb_obs: 300 },
  { code_zone: '80004', nom_zone: 'Abbeville', nb_obs: 200 },
]

/** Somme des obs = `kpi.nb_obs` (invariant AC1bis : sum(rows) === kpi.nb_obs) ≥ seuil. */
export const KPI_NB_OBS_CROSS = 500

/**
 * Axe ANNÉE (prep-postEpic15-6). Deux communes sur des **années distinctes** :
 *   - Abbeville (80004) → 2010, Mai, 200 obs
 *   - Saint-Valery-sur-Somme (80021) → 2020, Juin, 300 obs
 * `availableYears` = [2010, 2020] (placeholders inputs 2010 / 2020). Saisir « Jusque
 * l'année = 2015 » re-dérive le top à la seule Abbeville (2020 > 2015 exclu) → 2 barres → 1.
 * Vider l'input rétablit la vérité-terrain `/stats` (2 barres). N'utilise PAS le helper
 * `rows()` (qui fixe an_obs=2023) — années portées explicitement.
 */
export const TERRITOIRES_YEARS: TerritoireRowFixture[] = [
  { type_territoire: 'com', code_zone: '80004', nom_zone: 'Abbeville', an_obs: 2010, mois_obs: 5, nb_obs: 200 },
  { type_territoire: 'com', code_zone: '80021', nom_zone: 'Saint-Valery-sur-Somme', an_obs: 2020, mois_obs: 6, nb_obs: 300 },
]

/**
 * Données limitées DYNAMIQUE + état vide (AC3/AC4). Comme `TERRITOIRES_CROSS` mais
 * AVEC un troisième territoire **sub-5** :
 *   - Abbeville (80004) → Mai, 200 obs (≥ seuil)
 *   - Saint-Valery-sur-Somme (80021) → Juin, 300 obs (≥ seuil)
 *   - Petit-Village (80999) → Juillet (mois 7), **3 obs** (< seuil DONNEES_LIMITEES = 5)
 * kpi.nb_obs = 503 (≥ seuil) ⇒ état initial NON filtré = charts (garde CS4).
 * Sélectionner « Petit-Village » ⇒ 3 obs, sous le seuil mais pas vide ⇒ la grille reste.
 * Sélectionner « Abbeville » puis le mois « Juin » ⇒ 0 obs ⇒ état vide (AC4).
 */
export const TERRITOIRES_SUB5: TerritoireRowFixture[] = rows([
  ['com', '80004', 'Abbeville', 5, 200],
  ['com', '80021', 'Saint-Valery-sur-Somme', 6, 300],
  ['com', '80999', 'Petit-Village', 7, 3],
])

export const PHENO_SUB5 = [
  { mois_obs: 5, nb_obs: 200 },
  { mois_obs: 6, nb_obs: 300 },
  { mois_obs: 7, nb_obs: 3 },
]

export const KPI_NB_OBS_SUB5 = 503

/** `code_zone` du territoire sub-5 (3 obs) — clé de sélection typeahead (AC3). */
export const SUB5_NOM = 'Petit-Village'
/** Territoire ≥ seuil présent uniquement en mai (AC4 : Abbeville + Juin = 0 obs). */
export const ABBEVILLE_NOM = 'Abbeville'

// ─── Helpers de mock de la route `/territoires` ──────────────────────────────

// Tolérant au slash final : les call-sites ciblent `…/territoires/` (anti-308,
// story skeleton-iso-layout) — on normalise donc le suffixe.
const matchTerritoires = (url: string) => cheminSeTerminePar(url, '/territoires')

const fulfill = (body: unknown) => (route: Route) =>
  route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(body) })

/**
 * Mocke la route `/territoires` des DEUX surfaces (espèce + taxon supra) : le match
 * porte sur le suffixe `pathname` `…/territoires`, donc le même helper couvre
 * `/api/especes/*` et `/api/taxons/*`. À appeler APRÈS `mockEspece/TaxonClientAPIs`,
 * AVANT le `page.goto`. Payload `{ rows }` (la route serveur réelle agrège déjà côté
 * SQL — story 15-5 spike Option B ; ici on sert la matière directement).
 */
export async function mockFicheTerritoires(page: Page, ficheRows: TerritoireRowFixture[]): Promise<void> {
  await page.route(matchTerritoires, fulfill({ rows: ficheRows }))
}

/**
 * Variante cas dégradé `tooLarge` (AC4bis) : `{ rows: [], tooLarge: true, count }`.
 * `useFicheDerivedData` (15-9) en dérive `tooLarge=true` → cross-filtering désactivé
 * (filtres collapsés, `availableTerritoires/Months` vides) + message éditorial
 * « taxon trop large », SANS basculer `donneesLimitees` (garde 15-9 AC4bis).
 */
export async function mockFicheTerritoiresTooLarge(page: Page, count = 277_000): Promise<void> {
  await page.route(matchTerritoires, fulfill({ rows: [], tooLarge: true, count }))
}

// ─── Matière GRAIN-LIGNE filtrable (story 17-5, contrat 17-2) ────────────────
//
// La route `/observations-filtrables` (espèce + taxon supra) porte le grain-ligne
// `(type × zone × an × mois × cd_ref)` + colonnes taxo + lookup `statutsParEspece`.
// Elle alimente les axes taxo (« Affiner sous… ») / LR / réglementaire (17-5). Sur
// fiche TAXON SUPRA seule (espèce dégénérée mono-cd_ref → axes masqués, jamais fetchée).

/** Une ligne grain-ligne compacte (forme `ObservationFiltrableRow`, an_obs 2023). */
export interface ObsFiltrableRowFixture {
  type_territoire: string
  code_zone: string
  nom_zone: string
  an_obs: number
  mois_obs: number
  cd_ref: string
  nom_valide: string
  nom_vern: string | null
  group1_inpn: string | null
  group2_inpn: string | null
  ordre: string | null
  famille: string | null
  classe: string | null
  phylum: string | null
  regne: string | null
  nb_obs: number
}

function obsRow(
  cd_ref: string,
  nom_valide: string,
  mois_obs: number,
  nb_obs: number,
  taxo: Partial<ObsFiltrableRowFixture> = {},
): ObsFiltrableRowFixture {
  return {
    type_territoire: 'com',
    code_zone: '80021',
    nom_zone: 'Saint-Valery-sur-Somme',
    an_obs: 2023,
    mois_obs,
    cd_ref,
    nom_valide,
    nom_vern: null,
    group1_inpn: 'Mammifères',
    group2_inpn: 'Mammifères',
    ordre: 'Carnivora',
    famille: 'Canidae',
    classe: 'Mammalia',
    phylum: 'Chordata',
    regne: 'Animalia',
    // ⚠️ Le champ `nb_obs` était OMIS de l'objet retourné (param ignoré) — les lignes
    // sortaient sans `nb_obs` ⇒ `deriveTaxonKpiFromRows` (Σ `r.nb_obs`) produisait `NaN`.
    // Invisible tant qu'un spec n'assertait que « la valeur CHANGE » (NaN ≠ total verbatim) ;
    // l'oracle 18-10 assertant des VALEURS exactes (500/350) l'a exposé. Rétabli ici.
    nb_obs,
    ...taxo,
  }
}

/**
 * Grain-ligne d'une famille (Canidae) à DEUX espèces → axe taxo `famille→nom_valide`
 * (Q4) à 2 sous-groupes ⇒ contrôle « Affiner sous cette famille » présent (≥2 valeurs).
 *   - Vulpes vulpes (60585) → mois 5/6 (LC, non protégé)
 *   - Canis lupus (60577)   → mois 1/2 (VU, protégé) → LR {LC,VU} + variété réglementaire
 * Cliquer « Vulpes vulpes » re-dérive la phéno aux seuls mois 5/6 (effet visible, garde de la visu consommatrice).
 */
export const OBS_FILTRABLES_CANIDAE: {
  rows: ObsFiltrableRowFixture[]
  statutsParEspece: Record<string, { lrCode: string | null; protege: boolean; znieff: boolean }>
} = {
  rows: [
    obsRow('60585', 'Vulpes vulpes', 5, 200),
    obsRow('60585', 'Vulpes vulpes', 6, 150),
    obsRow('60577', 'Canis lupus', 1, 80),
    obsRow('60577', 'Canis lupus', 2, 70),
  ],
  statutsParEspece: {
    '60585': { lrCode: 'LC', protege: false, znieff: false },
    '60577': { lrCode: 'VU', protege: true, znieff: false },
  },
}

// ─── Oracle DRILL-DOWN par GROUPE (story 18-10, AC6) ─────────────────────────
//
// La heatmap `heatmapGroupe` filtre la page sur l'axe `groupe` (`group2_inpn`). Pour
// PROUVER clic→filtre→re-dérive sans DB, on a besoin d'un grain-ligne à **≥2 groupes**
// (sinon l'axe est dégénéré, 18-7) ET d'un cube `/structure.saisonnaliteGroupe` portant
// les MÊMES groupes (la heatmap s'affiche, ses cellules deviennent cliquables).

/** Grain-ligne à 2 groupes : Oiseaux (350 obs) + Mammifères (150 obs) = 500 total. */
export const OBS_FILTRABLES_GROUPES: {
  rows: ObsFiltrableRowFixture[]
  statutsParEspece: Record<string, { lrCode: string | null; protege: boolean; znieff: boolean }>
} = {
  rows: [
    // Oiseaux — 200 + 150 = 350 obs (groupe majoritaire ⇒ 1ʳᵉ ligne de la heatmap).
    obsRow('4001', 'Turdus merula', 5, 200, {
      group1_inpn: 'Oiseaux', group2_inpn: 'Oiseaux', ordre: 'Passeriformes', famille: 'Turdidae', classe: 'Aves',
    }),
    obsRow('4001', 'Turdus merula', 6, 150, {
      group1_inpn: 'Oiseaux', group2_inpn: 'Oiseaux', ordre: 'Passeriformes', famille: 'Turdidae', classe: 'Aves',
    }),
    // Mammifères — 80 + 70 = 150 obs (défaut `obsRow` = Mammifères/Canidae).
    obsRow('60585', 'Vulpes vulpes', 1, 80),
    obsRow('60585', 'Vulpes vulpes', 2, 70),
  ],
  statutsParEspece: {
    '4001': { lrCode: 'LC', protege: false, znieff: false },
    '60585': { lrCode: 'LC', protege: false, znieff: false },
  },
}

/** Total grain-ligne `OBS_FILTRABLES_GROUPES` = KPI non filtré attendu (Oiseaux 350 + Mammifères 150). */
export const OBS_GROUPES_TOTAL = 500
/** Sous-total du groupe « Oiseaux » — KPI attendu après clic sur sa ligne dans la heatmap. */
export const OBS_GROUPES_OISEAUX = 350

/**
 * Cube `/structure.saisonnaliteGroupe` COHÉRENT avec `OBS_FILTRABLES_GROUPES` : 2 groupes
 * distincts (Oiseaux/Mammifères) ⇒ gate cardinalité (18-7) vrai ⇒ `heatmapGroupe` rendu,
 * 2 lignes cliquables. Les cellules portent `data-testid="cell.<groupe>.<mois>"` (@nivo/heatmap).
 */
export const SAISON_GROUPES = [
  { mois_obs: 5, group2_inpn: 'Oiseaux', nb_obs: 200 },
  { mois_obs: 6, group2_inpn: 'Oiseaux', nb_obs: 150 },
  { mois_obs: 1, group2_inpn: 'Mammifères', nb_obs: 80 },
  { mois_obs: 2, group2_inpn: 'Mammifères', nb_obs: 70 },
]

// ─── Oracle DRILL-DOWN TAXO (story 18-11, AC6) ───────────────────────────────
//
// Les cubes `sunburstTaxo`/`treemapTaxo` filtrent la page sur l'axe `taxo` (Option B 18-9,
// colonne ciblée). Pour PROUVER clic→filtre→re-dérive sur fiche CLASSE (Aves), on a besoin :
//   - d'un cube `/structure.especes` à ≥2 ordres (gate hiérarchie 16-6/18-7 ⇒ treemap rendu) ;
//   - d'un grain-ligne `/observations-filtrables` aux MÊMES ordres (la valeur cliquée ⊆ périmètre).
// Cliquer le nœud ordre « Passeriformes » du treemap pose `{axis:'taxo', col:'ordre',
// value:'Passeriformes'}` ⇒ KPI re-dérivé au sous-arbre Passeriformes (350 < 500).

/** Une espèce du cube `/structure` (lignée Aves) — `annees` = volume agrégé du sunburst/treemap. */
interface StructureEspeceFixture {
  cd_ref: string
  nom_valide: string
  nom_vern: string | null
  group2_inpn: string | null
  famille: string | null
  ordre: string | null
  classe: string | null
  phylum: string | null
  regne: string | null
  annees: { an_obs: number; nb_obs: number }[]
}

/**
 * Cube structure d'une classe (Aves) à **5 ordres** → satisfait le gate hiérarchie
 * (`HIERARCHY_GATE_MIN_DIRECT_CHILDREN = 5` enfants directs au nœud branchant + profondeur
 * ordre→famille→espèce ≥2 niveaux) ⇒ sunburst/treemap rendus. Le nœud cliqué (« Passeriformes »)
 * + 4 autres ordres décoratifs (cube display-only, verbatim). L'oracle de re-dérive porte sur le
 * grain-ligne `OBS_FILTRABLES_TAXO` (indépendant du cube).
 */
function structureEspece(cd_ref: string, nom: string, ordre: string, famille: string, nbObs: number): StructureEspeceFixture {
  return {
    cd_ref, nom_valide: nom, nom_vern: null, group2_inpn: 'Oiseaux',
    famille, ordre, classe: 'Aves', phylum: 'Chordata', regne: 'Animalia',
    annees: [{ an_obs: 2023, nb_obs: nbObs }],
  }
}

export const STRUCTURE_TAXO_AVES: StructureEspeceFixture[] = [
  structureEspece('4001', 'Turdus merula', 'Passeriformes', 'Turdidae', 350),
  structureEspece('3424', 'Columba palumbus', 'Columbiformes', 'Columbidae', 150),
  structureEspece('2440', 'Accipiter nisus', 'Accipitriformes', 'Accipitridae', 40),
  structureEspece('1950', 'Anas platyrhynchos', 'Anseriformes', 'Anatidae', 60),
  structureEspece('2576', 'Vanellus vanellus', 'Charadriiformes', 'Charadriidae', 30),
]

/** Grain-ligne COHÉRENT avec `STRUCTURE_TAXO_AVES` : ordre Passeriformes 350 + Columbiformes 150 = 500. */
export const OBS_FILTRABLES_TAXO: {
  rows: ObsFiltrableRowFixture[]
  statutsParEspece: Record<string, { lrCode: string | null; protege: boolean; znieff: boolean }>
} = {
  rows: [
    obsRow('4001', 'Turdus merula', 5, 200, {
      group1_inpn: 'Oiseaux', group2_inpn: 'Oiseaux', ordre: 'Passeriformes', famille: 'Turdidae', classe: 'Aves',
    }),
    obsRow('4001', 'Turdus merula', 6, 150, {
      group1_inpn: 'Oiseaux', group2_inpn: 'Oiseaux', ordre: 'Passeriformes', famille: 'Turdidae', classe: 'Aves',
    }),
    obsRow('3424', 'Columba palumbus', 1, 80, {
      group1_inpn: 'Oiseaux', group2_inpn: 'Oiseaux', ordre: 'Columbiformes', famille: 'Columbidae', classe: 'Aves',
    }),
    obsRow('3424', 'Columba palumbus', 2, 70, {
      group1_inpn: 'Oiseaux', group2_inpn: 'Oiseaux', ordre: 'Columbiformes', famille: 'Columbidae', classe: 'Aves',
    }),
  ],
  statutsParEspece: {
    '4001': { lrCode: 'LC', protege: false, znieff: false },
    '3424': { lrCode: 'LC', protege: false, znieff: false },
  },
}

export const OBS_TAXO_TOTAL = 500
/** Sous-total ordre « Passeriformes » — KPI attendu après clic du nœud treemap. */
export const OBS_TAXO_PASSERIFORMES = 350
/** Préfixe data-testid (@nivo/treemap `node.<id composé>`) du nœud ordre Passeriformes. */
export const TREEMAP_NODE_PASSERIFORMES_PREFIX = 'node.Passeriformes'

// ─── Oracle DRILL-DOWN STATUTS LR (story 18-11, AC6) ─────────────────────────
//
// `listesRouges` (RedListBar) filtre la page sur l'axe `listeRouge` (multi, CODE). La barre
// émet le LIBELLÉ ('Préoccupation mineure') → le traducteur (18-11) le reconvertit en code
// ('LC'). Cube `/statuts` à ≥2 catégories (LC dominant → barre index 0) + grain-ligne à 2
// codes (LC 350 + VU 150 = 500). Cliquer la barre LC ⇒ KPI re-dérivé à 350.

/** Espèce du cube `/statuts` (forme `TaxonStatutCubeEspece`). */
function statutCubeEspece(cd_ref: string, lrCode: string | null): {
  cd_ref: string; group2_inpn: string | null; lrCode: string | null; protege: boolean; znieff: boolean; annees: { an_obs: number; nb_obs: number }[]
} {
  return { cd_ref, group2_inpn: 'Oiseaux', lrCode, protege: false, znieff: false, annees: [{ an_obs: 2023, nb_obs: 1 }] }
}

/** Cube `/statuts` à 2 catégories LR, LC DOMINANT (2 espèces) > VU (1) ⇒ barre LC = index 0. */
export const STATUTS_CUBE_LR = {
  especes: [
    statutCubeEspece('4001', 'LC'),
    statutCubeEspece('9999', 'LC'),
    statutCubeEspece('60577', 'VU'),
  ],
}

/** Grain-ligne COHÉRENT : espèce LC 350 obs + espèce VU 150 obs = 500. Clic LC ⇒ 350. */
export const OBS_FILTRABLES_LR: {
  rows: ObsFiltrableRowFixture[]
  statutsParEspece: Record<string, { lrCode: string | null; protege: boolean; znieff: boolean }>
} = {
  rows: [
    obsRow('4001', 'Turdus merula', 5, 200, { group1_inpn: 'Oiseaux', group2_inpn: 'Oiseaux', ordre: 'Passeriformes', famille: 'Turdidae', classe: 'Aves' }),
    obsRow('4001', 'Turdus merula', 6, 150, { group1_inpn: 'Oiseaux', group2_inpn: 'Oiseaux', ordre: 'Passeriformes', famille: 'Turdidae', classe: 'Aves' }),
    obsRow('60577', 'Canis lupus', 1, 80),
    obsRow('60577', 'Canis lupus', 2, 70),
  ],
  statutsParEspece: {
    '4001': { lrCode: 'LC', protege: false, znieff: false },
    '60577': { lrCode: 'VU', protege: false, znieff: false },
  },
}

export const OBS_LR_TOTAL = 500
/** Sous-total catégorie LC — KPI attendu après clic de la barre LC (index 0). */
export const OBS_LR_LC = 350

const matchObsFiltrables = (url: string) =>
  new URL(url).pathname.replace(/\/+$/, '').endsWith('/observations-filtrables')

/**
 * Grain-ligne d'UNE espèce (Vulpes vulpes) calqué ligne à ligne sur une matière territoriale :
 * mêmes zones, années, mois et volumes. Sur la fiche TAXON, le KPI se re-dérive du grain-ligne
 * (`deriveTaxonKpiFromRows`), pas de la matière territoriale : une spec qui ne sert que
 * `/territoires` voit le KPI rester au total `/stats` quel que soit le filtre. Ce calque rend les
 * deux matières cohérentes, donc le même oracle valable sur l'espèce et sur le taxon.
 */
export function grainDepuisTerritoires(territoires: TerritoireRowFixture[]): {
  rows: ObsFiltrableRowFixture[]
  statutsParEspece: Record<string, { lrCode: string | null; protege: boolean; znieff: boolean }>
} {
  return {
    rows: territoires.map((t) => ({
      ...obsRow('60585', 'Vulpes vulpes', t.mois_obs, t.nb_obs),
      type_territoire: t.type_territoire,
      code_zone: t.code_zone,
      nom_zone: t.nom_zone,
      an_obs: t.an_obs,
    })),
    statutsParEspece: { '60585': { lrCode: 'LC', protege: false, znieff: false } },
  }
}

/**
 * Mocke la route `/observations-filtrables` (espèce + taxon supra) — story 17-5.
 * À appeler APRÈS `mockTaxonClientAPIs` + `mockFicheTerritoires`, AVANT le `page.goto`.
 */
export async function mockFicheObsFiltrables(
  page: Page,
  payload: { rows: ObsFiltrableRowFixture[]; statutsParEspece: Record<string, unknown> },
): Promise<void> {
  await page.route(matchObsFiltrables, fulfill(payload))
}
