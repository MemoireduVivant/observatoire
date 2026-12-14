// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story `backlog-noms-fr-3` : GARDE STATIQUE du câblage des noms français de taxons.
 *
 * La grille `docs/noms-fr-inventaire.md` dit, surface par surface, si un nom de taxon affiché suit
 * la règle D-N1 (le français d'abord, le latin en second). Ce fichier la rend exécutable dans le
 * sens où elle peut se défaire SANS qu'aucun rendu ne rougisse : une surface `conforme` qui perd son
 * helper retombe sur le latin ou sur la liste `nom_vern` brute, et personne ne le voit.
 *
 * - `CONFORMES` : chaque fichier importe un helper du nom affichable (même source : le fichier
 *   `noms-fr.tsv` et `nomFrancaisEspece`), ou porte la valve `noms-fr-exempt: <raison>`.
 * - `A_CORRIGER` : les fichiers où la grille a relevé une ligne `à corriger`. Ils sont listés pour
 *   que la liste ne pourrisse pas (le fichier existe, la grille le cite), mais la garde n'exige
 *   leur helper qu'une fois passés en `CONFORMES` par la story `backlog-noms-fr-4`, dont l'AC1 veut
 *   une liste `A_CORRIGER` vide.
 *
 * Un fichier est rangé là où son nom est CALCULÉ : `EspeceMap.tsx` reçoit le nom de l'espèce en
 * prop, c'est `FicheEspeceExplorable.tsx` qui l'appelle `nomFrancaisEspece` et qui est listé.
 *
 * - `HORS_PERIMETRE` : les fichiers qui lisent un champ de nom sans calculer de nom affiché (route
 *   qui sert la donnée brute, prop transmise, identifiant), chacun avec sa raison.
 *
 * Cliquet (revue NF-5 de la story 3) : tout fichier de `components/` ou `app/` qui lit `nom_vern`,
 * `nomVern`, `nom_valide`, `nomValide`, `lb_nom` ou `lbNom` est dans l'une des trois listes. Une
 * surface neuve qui affiche un nom entre donc dans la grille avant de passer la CI.
 *
 * Valve : `noms-fr-exempt: <raison>`, n'importe où dans le fichier (la garde juge le fichier).
 */
import { describe, it, expect } from 'vitest'
import fs from 'fs'
import path from 'path'
import { stripComments } from '@/test/stripComments'

const SRC = path.join(__dirname, '..', '..')
const GRILLE = fs.readFileSync(path.join(SRC, '..', 'docs', 'noms-fr-inventaire.md'), 'utf8')
const VALVE = /noms-fr-exempt:\s*\S/

/** Les helpers du nom affichable : tous lisent la même source (`noms-fr.tsv`, `nomFrancaisEspece`). */
const NOMS_HELPERS = [
  'nomAffichableTaxon', 'nomFrancaisEspece', 'libelleNoeudTaxo', 'infobulleNoeudTaxo',
  'libelleValeurFiltre', 'libellesValeursFiltre', 'optionsValeursFiltre', 'getFilterDisplayValue',
  'translateTaxonLabel', 'libelleFiltreChoroplethe', 'ligneSuggestionChoroplethe', 'sujetTaxon',
  'TAXON_LABELS_FR', 'NOMS_FR_SUPRA', 'nomAffichableValeur', 'infobulleTaxon', 'nomEtLatin',
  'NomTaxonAdmin', 'nomAffichableFiltreChoroplethe', 'nomFrancaisOuNull',
]
const ALT = NOMS_HELPERS.join('|')
/** Une CLAUSE d'import qui nomme un helper : `import { …, h, … } from` ou `import h from` (revue NF-1). */
const IMPORT_NOMME = new RegExp(
  `\\bimport\\s+(?:type\\s+)?(?:(?:${ALT})\\s+from\\b|[\\w$]+\\s*,\\s*\\{[^}]*\\b(?:${ALT})\\b[^}]*\\}\\s*from\\b|\\{[^}]*\\b(?:${ALT})\\b[^}]*\\}\\s*from\\b)`,
)
const NOM_UTILISE = new RegExp(`\\b(?:${ALT})\\b`)

/**
 * Fichiers dont toutes les lignes de la grille sont `conforme` ou `latin assumé` (chemins depuis
 * `src/`). Story 3 : 17 fichiers ; story 4 : la grille corrigée y fait entrer les autres.
 */
const CONFORMES = [
  'components/dashboards/representations/TreemapChart.tsx',
  'components/dashboards/representations/SunburstChart.tsx',
  'components/dashboards/representations/PartitionChart.tsx',
  'components/dashboards/representations/RadialTreeChart.tsx',
  'hooks/useDrillBack.ts',
  'hooks/useFicheDrillBack.ts',
  'components/fiche-taxon/sections/PastillesSousEspeces.tsx',
  'components/fiche-taxon/FicheEspeceContent.tsx',
  'components/fiche-taxon/FicheEspeceExplorable.tsx',
  'components/especes/FiltresPanel.tsx',
  'components/ChoroplethLegend.tsx',
  'components/useSourceChoroplethTaxo.ts',
  'lib/choroplethNoms.ts',
  'lib/especes/libelleTaxon.ts',
  'lib/taxonRang.ts',
  'lib/filterConfig.ts',
  'utils/filterHelpers.ts',
  'components/dashboards/TreeTaxonomique.tsx',
  'components/dashboards/TreemapTaxonomique.tsx',
  'components/dashboards/presentation/SankeyPresentation.tsx',
  'lib/charts/construire/sankeyStatuts.ts',
  'components/dashboards/presentation/BumpFamillesPresentation.tsx',
  'components/dashboards/presentation/AreaBumpFamillesPresentation.tsx',
  'lib/charts/construire/famillesParAnnee.ts',
  'components/dashboards/ParallelCoordinatesFamilles.tsx',
  'lib/charts/construire/profilFamilles.ts',
  'components/dashboards/NetworkGalaxie.tsx',
  'lib/charts/construire/galaxie.ts',
  'lib/charts/construire/treemapTaxo.ts',
  'components/dashboards/presentation/SunburstTaxonomiquePresentation.tsx',
  'lib/charts/construire/sunburstTaxo.ts',
  'components/dashboards/presentation/MarimekkoGroupesStatutsPresentation.tsx',
  'lib/charts/construire/marimekko.ts',
  'components/dashboards/presentation/GroupBubblePresentation.tsx',
  'lib/charts/construire/groupes.ts',
  'components/dashboards/presentation/PieGroupesPresentation.tsx',
  'lib/charts/construire/pieGroupes.ts',
  'components/dashboards/presentation/HeatmapMoisGroupePresentation.tsx',
  'lib/charts/construire/heatmapGroupeMois.ts',
  'components/dashboards/presentation/GroupsEvolutionStreamPresentation.tsx',
  'components/dashboards/presentation/ObservationsAnnuellesBarPresentation.tsx',
  'components/dashboards/presentation/RichesseAnnuelleBarPresentation.tsx',
  'lib/charts/construire/anneesParNiveau.ts',
  'lib/charts/construire/topEspeces.ts',
  'lib/charts/construire/swarm.ts',
  'components/dashboards/presentation/ScatterRichesseAbondancePresentation.tsx',
  'lib/charts/construire/scatterFamilles.ts',
  'components/SpeciesTable.tsx',
  'components/ListePatrimoniale.tsx',
  'components/SpeciesAutocomplete.tsx',
  'components/useSourceEspeces.ts',
  'components/FilterBar.tsx',
  'components/FilterCountBadge.tsx',
  'components/RechercheTaxonUnifiee.tsx',
  'components/useSourceTaxoUnifie.ts',
  'components/carte/ObsPointTooltip.tsx',
  'components/ChoroplethTaxoSearch.tsx',
  'components/dashboards/representations/RepresentationTooltip.tsx',
  'components/dashboards/representations/TaxoTreeTable.tsx',
  'components/especes/CardEspece.tsx',
  'components/especes/Zone5Especes.tsx',
  'components/especes/PanneauDescription.tsx',
  'components/especes/BreadcrumbTaxonomique.tsx',
  'components/especes/EnfantsPhotoCarousel.tsx',
  'lib/taxonEnfantsMedia.ts',
  'components/especes/CadreTaxonInline.tsx',
  'components/fiche-taxon/sections/TaxonEspecesTable.tsx',
  'components/especes/ChampRangSuggestions.tsx',
  'components/especes/LigneSuggestionsEspeces.tsx',
  'app/espece/[cd_ref]/page.tsx',
  'components/fiche-taxon/FicheCrossFilterBindingBase.tsx',
  'components/fiche-taxon/sections/FilArianeTaxonomique.tsx',
  'components/fiche-taxon/CapsuleSavoir.tsx',
  'components/fiche-taxon/FicheEtatVide.tsx',
  'components/fiche-taxon/sections/DonneesLimitees.tsx',
  'components/fiche-taxon/FicheTaxonSupraExplorable.tsx',
  'components/especes/FicheEnQuelquesMotsDuo.tsx',
  'components/fiche-taxon/sections/EspeceIdentite.tsx',
  'app/taxon/[rang]/[id]/page.tsx',
  'components/fiche-taxon/FicheTaxonSupraContent.tsx',
  'lib/chart-actions/createFicheChartActionsHost.ts',
  'components/fiche-taxon/sections/FicheSousGroupesDescente.tsx',
  'components/fiche-taxon/sections/FicheAffinerSousTaxon.tsx',
  'lib/fiches/pastillesFiltresFiche.ts',
  'lib/fiches/ficheChipAxes.ts',
  'lib/fiches/crossFilterDerive.ts',
  'lib/fiches/heavyChartTransforms.ts',
  'lib/fiches/ficheChartAdapters.ts',
  'lib/fiches/annuelGroupeVentilation.ts',
  'utils/dataExport.ts',
  'lib/statDataExtractors.ts',
  'lib/fiches/ficheRepartitionCsv.ts',
  'lib/gpkgBuilder.ts',
  'lib/charts/projeterTable.ts',
  'utils/chartDataExport.ts',
  'components/export/SynthesePDFDocument.tsx',
  'components/export/TerrainA5PDFDocument.tsx',
  'lib/export/territoireShareStats.ts',
  'utils/shareExportHelpers.ts',
  'lib/fiches/ficheShareWorld.ts',
  'components/admin/PerimetreAccueilClient.tsx',
  'app/admin/analytics/AnalyticsPageClient.tsx',
  'lib/analytics/phrase.ts',
  'app/admin/territoires/carte-accueil/CarteAccueilPanel.tsx',
  // Garde à cliquet (revue NF-5) : déjà conformes, jamais listés.
  'app/api/especes/[cd_ref]/gpkg/route.ts',
  'app/api/taxons/[rang]/[cd_ref]/gpkg/route.ts',
  'app/api/especes/[cd_ref]/fait/route.ts',
]

/** Fichiers où la grille relève encore au moins une ligne `à corriger`. */
const A_CORRIGER = [
  // Reste de la story 4 : une espèce sans nom français, sur un libellé POSÉ (axe du Top espèces,
  // axe terminal du Swarm, feuilles du treemap de fiche), reste en romain : Nivo n'y rend qu'une
  // chaîne (D-N10). Les infobulles de ces graphiques, elles, sont conformes.
  'components/dashboards/presentation/TopEspecesBarPresentation.tsx',
  'components/dashboards/presentation/SwarmplotEspecesPresentation.tsx',
  'components/dashboards/presentation/TreemapTaxonomiquePresentation.tsx',
]

/**
 * Fichiers qui lisent un champ de nom sans calculer de nom affiché. `nommePar` : le fichier de
 * `CONFORMES` qui nomme la donnée au rendu ; absent quand rien n'est rendu.
 */
const SQL_SUPRA = '`lbNom` résolu par `getTaxonLbNom` : paramètre de `perimetreSupra` et des journaux, aucun nom renvoyé'
const HORS_PERIMETRE: ReadonlyArray<{ fichier: string; raison: string; nommePar?: string }> = [
  // Composants : le nom arrive calculé, ou part vers le composant qui le nomme.
  { fichier: 'app/especes/EspecesPageClient.tsx', raison: '`lbNom` est la coordonnée de sélection (clé, KPI, filtre)', nommePar: 'components/especes/PanneauDescription.tsx' },
  { fichier: 'components/dashboards/representations/GalaxieRepresentation.tsx', raison: 'passe le latin et le rang à l’infobulle partagée, aucun libellé posé', nommePar: 'components/dashboards/representations/RepresentationTooltip.tsx' },
  { fichier: 'components/dashboards/representations/types.ts', raison: 'type `SupraCoord` : le latin comme identifiant de sélection' },
  { fichier: 'components/fiche-taxon/FicheCrossFilterBinding.tsx', raison: 'reçoit `nomVern` déjà nommé (`nomVernAffiche`) et le transmet', nommePar: 'components/fiche-taxon/FicheEspeceExplorable.tsx' },
  { fichier: 'components/fiche-taxon/FicheTaxonCrossFilterBinding.tsx', raison: '`subject.primaire` latin, nommé par la base du binding ; `nom_valide` transmis aux dérivations', nommePar: 'components/fiche-taxon/FicheCrossFilterBindingBase.tsx' },
  { fichier: 'components/fiche-taxon/sections/EspeceCarteOccurrenceSection.tsx', raison: 'transmet `nomVern` et `lbNom` reçus à la carte', nommePar: 'components/fiche-taxon/FicheEspeceExplorable.tsx' },
  { fichier: 'components/fiche-taxon/sections/EspeceMap.tsx', raison: 'affiche le `nomVern` reçu, déjà nommé par `nomFrancaisEspece`', nommePar: 'components/fiche-taxon/FicheEspeceExplorable.tsx' },
  { fichier: 'components/share/FicheShareContext.tsx', raison: 'transmet le `nomVern` du taxon au CSV de répartition', nommePar: 'lib/fiches/ficheRepartitionCsv.ts' },
  // Routes : la donnée part brute (D-N2), nommée au rendu.
  { fichier: 'app/api/admin/analytics/route.ts', raison: 'sert `nom_vern` et `lb_nom` bruts de l’espèce vedette', nommePar: 'app/admin/analytics/AnalyticsPageClient.tsx' },
  { fichier: 'app/api/choropleth/suggestions/route.ts', raison: 'sert `label` latin et `vern` brut ; la recherche par nom français filtre seulement', nommePar: 'lib/choroplethNoms.ts' },
  { fichier: 'app/api/especes/[cd_ref]/identite/route.ts', raison: 'sert `lb_nom` et `nom_vern` bruts de l’espèce', nommePar: 'components/fiche-taxon/FicheEspeceExplorable.tsx' },
  { fichier: 'app/api/especes/[cd_ref]/obs-distinctes/route.ts', raison: 'sert `nom_valide` et `nom_vern` bruts par taxon', nommePar: 'lib/fiches/crossFilterDerive.ts' },
  { fichier: 'app/api/especes/[cd_ref]/sous-especes/route.ts', raison: 'sert `nom_valide` et `nom_vern` bruts des sous-espèces', nommePar: 'components/fiche-taxon/sections/PastillesSousEspeces.tsx' },
  { fichier: 'app/api/especes/anciens-noms/route.ts', raison: 'sert un synonyme latin ; `nom_valide` et `nom_vern` ne servent qu’au filtre SQL' },
  { fichier: 'app/api/especes/catalogue/route.ts', raison: 'sert le catalogue brut de l’accueil Espèce', nommePar: 'components/especes/CardEspece.tsx' },
  { fichier: 'app/api/taxons/[rang]/[cd_ref]/enfants/route.ts', raison: 'sert les noms latins des enfants ; `lbNom` en paramètre SQL', nommePar: 'components/fiche-taxon/sections/FicheSousGroupesDescente.tsx' },
  { fichier: 'app/api/taxons/[rang]/[cd_ref]/especes/route.ts', raison: 'sert les lignes d’espèces brutes ; `lbNom` en paramètre SQL', nommePar: 'components/fiche-taxon/sections/TaxonEspecesTable.tsx' },
  { fichier: 'app/api/taxons/[rang]/[cd_ref]/obs-distinctes/route.ts', raison: 'sert `nom_valide` et `nom_vern` bruts par taxon ; `lbNom` en paramètre SQL', nommePar: 'lib/fiches/crossFilterDerive.ts' },
  { fichier: 'app/api/taxons/[rang]/[cd_ref]/journalier/route.ts', raison: SQL_SUPRA },
  { fichier: 'app/api/taxons/[rang]/[cd_ref]/mailles/route.ts', raison: SQL_SUPRA },
  { fichier: 'app/api/taxons/[rang]/[cd_ref]/observations-filtrables/route.ts', raison: SQL_SUPRA },
  { fichier: 'app/api/taxons/[rang]/[cd_ref]/points/route.ts', raison: SQL_SUPRA },
  { fichier: 'app/api/taxons/[rang]/[cd_ref]/stats/route.ts', raison: SQL_SUPRA },
  { fichier: 'app/api/taxons/[rang]/[cd_ref]/statuts/route.ts', raison: SQL_SUPRA },
  { fichier: 'app/api/taxons/[rang]/[cd_ref]/structure/route.ts', raison: SQL_SUPRA },
  { fichier: 'app/api/taxons/[rang]/[cd_ref]/territoires/route.ts', raison: SQL_SUPRA },
  { fichier: 'app/api/territoires/gpkg/route.ts', raison: 'sert `nom_valide` et `nom_vern` bruts au constructeur du GPKG', nommePar: 'lib/gpkgBuilder.ts' },
  { fichier: 'app/api/territoires/taxo-groups/route.ts', raison: 'aucun appelant dans `src/` (seul le bouchon e2e la sert)' },
  { fichier: 'app/api/territoires/taxonomie/route.ts', raison: 'sert `nom_valide` et `nom_vern` bruts, joints par `dataJoiner.ts`', nommePar: 'components/SpeciesTable.tsx' },
]

const lire = (rel: string) => fs.readFileSync(path.join(SRC, rel), 'utf8')

/** Les champs dont la lecture range un fichier dans une liste (revue NF-5). */
const CHAMP_DE_NOM = /\b(?:nom_vern|nomVern|nom_valide|nomValide|lb_nom|lbNom)\b/
const litUnChampDeNom = (contenu: string) => CHAMP_DE_NOM.test(stripComments(contenu))

/** Les sources d'un dossier de `src/` (chemins depuis `src/`), sans `__tests__` ni fichier de test. */
function sources(dossier: string): string[] {
  return fs.readdirSync(path.join(SRC, dossier), { withFileTypes: true }).flatMap((e) => {
    const rel = path.join(dossier, e.name)
    if (e.isDirectory()) return e.name === '__tests__' ? [] : sources(rel)
    return /\.tsx?$/.test(e.name) && !/\.(test|spec)\.tsx?$/.test(e.name) ? [rel] : []
  })
}

/**
 * Le fichier IMPORTE un helper et l'APPELLE (revue NF-1, NF-2) : la clause d'import nomme le helper,
 * et un helper importé reparaît dans le code, hors de la ligne d'import. Un import mort ne suffit pas.
 */
function importeUnHelper(contenu: string): boolean {
  if (VALVE.test(contenu)) return true
  const code = stripComments(contenu)
  if (!IMPORT_NOMME.test(code)) return false
  const sansImports = code.replace(/\bimport\b[^]*?\bfrom\s+['"][^'"]+['"]/g, '')
  return NOM_UTILISE.test(sansImports)
}

describe('nomsFrTaxonsCablage : la grille ne pourrit pas', () => {
  it('chaque fichier listé existe, une seule fois, dans une seule liste', () => {
    const tous = [...CONFORMES, ...A_CORRIGER, ...HORS_PERIMETRE.map((h) => h.fichier)]
    expect(tous.filter((f) => !fs.existsSync(path.join(SRC, f)))).toEqual([])
    expect(tous.filter((f, i) => tous.indexOf(f) !== i)).toEqual([])
  })

  it('chaque fichier listé est cité par la grille, par son chemin ou son nom borné (revue NF-4)', () => {
    const echapper = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
    const cite = (f: string) => {
      const base = echapper(path.basename(f))
      // `page.tsx` : le dossier parent compte (deux fiches ont la leur). `route.ts` : tout le chemin
      // de la route compte (`gpkg/route.ts` existe deux fois), `/route.ts` final facultatif.
      const motif = base === 'page\\.tsx'
        ? new RegExp(`${echapper(path.basename(path.dirname(f)))}/page\\.tsx`)
        : base === 'route\\.ts'
          ? new RegExp(`(?:^|[\\s\`/])${echapper(path.dirname(f).replace(/^app\//, ''))}(?:/route\\.ts)?(?=[\\s\`:,;)])`, 'm')
          : new RegExp(`(?:^|[\\s\`/])${base}(?=[\\s\`:,;)])`, 'm')
      return motif.test(GRILLE)
    }
    const tous = [...CONFORMES, ...A_CORRIGER, ...HORS_PERIMETRE.map((h) => h.fichier)]
    expect(tous.filter((f) => !cite(f))).toEqual([])
  })
})

describe('nomsFrTaxonsCablage : une surface conforme garde son helper', () => {
  it('le motif mord (auto-test)', () => {
    expect(importeUnHelper("import { nomFrancaisEspece } from '@/lib/nomVernaculaire'\nnomFrancaisEspece(1, v)")).toBe(true)
    expect(importeUnHelper("import {\n  formatNumberFull,\n  translateTaxonLabel,\n} from '@/utils/formatters'\ntranslateTaxonLabel(x)")).toBe(true)
    expect(importeUnHelper("// import { translateTaxonLabel } from '@/utils/formatters'\nconst x = 1")).toBe(false)
    expect(importeUnHelper("const nom = r.nom_vern // brut")).toBe(false)
    expect(importeUnHelper('// noms-fr-exempt: le nom arrive déjà nommé par la route')).toBe(true)
    expect(importeUnHelper('// noms-fr-exempt:')).toBe(false)
    // Revue NF-1, NF-2 : ni un helper redéfini localement, ni un import mort, ne valident un fichier.
    expect(importeUnHelper("import a from 'a'\nconst nomFrancaisEspece = (x) => x")).toBe(false)
    expect(importeUnHelper("import { nomFrancaisEspece } from '@/lib/nomVernaculaire'\nconst x = 1")).toBe(false)
    expect(importeUnHelper("import { nomFrancaisEspece } from '@/lib/nomVernaculaire'\nconst n = nomFrancaisEspece(1, v)")).toBe(true)
  })

  it('chaque fichier `conforme` importe un helper du nom affichable (ou porte sa valve)', () => {
    const fautes = CONFORMES.filter((f) => !importeUnHelper(lire(f)))
    expect(
      fautes,
      `Ces surfaces étaient conformes à la règle D-N1 (docs/noms-fr-inventaire.md) et n'importent plus ` +
        `aucun helper du nom affichable : elles retombent sur le latin ou sur la liste nom_vern brute, ` +
        `sans qu'aucun rendu ne rougisse.\n${fautes.join('\n')}`,
    ).toEqual([])
  })
})

describe('nomsFrTaxonsCablage : aucun fichier ne lit un nom hors des listes (cliquet, revue NF-5)', () => {
  it('le scan mord (auto-test)', () => {
    expect(litUnChampDeNom('const n = r.nom_vern')).toBe(true)
    expect(litUnChampDeNom("pool.query('SELECT t.lb_nom FROM taxonomie.taxref t')")).toBe(true)
    expect(litUnChampDeNom('<Carte nomVern={nom} />')).toBe(true)
    expect(litUnChampDeNom('// r.nom_vern\nconst x = 1')).toBe(false)
    expect(litUnChampDeNom('/* lbNom */ const x = 1')).toBe(false)
    // Une variable dérivée n'est pas une lecture : le fichier qui l'a calculée est listé.
    expect(litUnChampDeNom('const n = nomVernAffiche')).toBe(false)

    const vus = [...sources('components'), ...sources('app')]
    expect(vus).toContain('components/SpeciesTable.tsx')
    expect(vus).toContain('app/api/territoires/taxonomie/route.ts')
    expect(vus.filter((f) => f.includes('__tests__') || /\.test\.tsx?$/.test(f))).toEqual([])
  })

  it('chaque lecteur de `components/` et `app/` est dans `CONFORMES`, `A_CORRIGER` ou `HORS_PERIMETRE`', () => {
    const listes = new Set([...CONFORMES, ...A_CORRIGER, ...HORS_PERIMETRE.map((h) => h.fichier)])
    const horsListe = [...sources('components'), ...sources('app')]
      .filter((f) => !listes.has(f) && litUnChampDeNom(lire(f)))
    expect(
      horsListe,
      `Ces fichiers lisent un champ de nom de taxon et ne sont dans aucune liste. Établir leur verdict ` +
        `par le rendu (méthode de docs/noms-fr-inventaire.md), leur donner une ligne dans la grille, ` +
        `puis les ranger dans CONFORMES, A_CORRIGER ou HORS_PERIMETRE (avec la raison).\n${horsListe.join('\n')}`,
    ).toEqual([])
  })

  it('chaque entrée `HORS_PERIMETRE` a sa raison, lit encore un champ, et son `nommePar` est conforme', () => {
    expect(HORS_PERIMETRE.filter((h) => h.raison.trim().length < 20).map((h) => h.fichier)).toEqual([])
    expect(HORS_PERIMETRE.filter((h) => !litUnChampDeNom(lire(h.fichier))).map((h) => h.fichier)).toEqual([])
    expect(
      HORS_PERIMETRE.filter((h) => h.nommePar && !CONFORMES.includes(h.nommePar)).map((h) => h.fichier),
    ).toEqual([])
  })
})

describe('nomsFrTaxonsCablage : le reste à faire est compté', () => {
  /** Les lignes de la grille (hors synthèse et hors-série) et leur verdict. */
  const lignes = GRILLE.slice(GRILLE.indexOf('### A.'), GRILLE.indexOf('## Hors série'))
    .split('\n')
    .filter((l) => l.startsWith('| ') && !l.startsWith('| Surface') && !l.startsWith('|---'))
  const verdictDe = (l: string) =>
    l.match(/ \| (conforme|à corriger|latin assumé|hors périmètre)(?: \([^|]*\))? \| /)?.[1] ?? 'SANS VERDICT'
  const compte = (v: string) => lignes.filter((l) => verdictDe(l) === v).length

  it('aucune ligne de la grille sans verdict (une case vide veut dire « pas regardé »)', () => {
    expect(lignes.filter((l) => verdictDe(l) === 'SANS VERDICT')).toEqual([])
  })

  it('la synthèse de la grille est celle de ses lignes (revue NF-6)', () => {
    const synthese = (v: string) =>
      Number(GRILLE.match(new RegExp(`\\| ${v} \\| \\d+ \\| (\\d+) \\|`))?.[1])
    for (const v of ['conforme', 'à corriger', 'latin assumé', 'hors périmètre']) {
      expect(synthese(v), `synthèse « ${v} »`).toBe(compte(v))
    }
  })

  it('`A_CORRIGER` est exactement le reste de la grille (revue NF-3)', () => {
    const restes = lignes.filter((l) => verdictDe(l) === 'à corriger')
    expect(restes.length).toBeGreaterThan(0) // un reste vide supprime la liste, pas l'inverse
    for (const f of A_CORRIGER) {
      expect(restes.some((l) => l.includes(path.basename(f))), `${f} n'a aucune ligne « à corriger »`).toBe(true)
    }
    for (const l of restes) {
      expect(A_CORRIGER.some((f) => l.includes(path.basename(f))), `ligne à corriger hors liste : ${l.slice(0, 80)}`).toBe(true)
    }
  })
})
