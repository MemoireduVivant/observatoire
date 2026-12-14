// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * GARDE D'INVENTAIRE — la clé de feed `'Nb Obs'` (story `backlog-comptage-especes-1-lot-comptage`,
 * D12 / AC32).
 *
 * ⛔ CE QU'ELLE ÉPINGLE, ET POURQUOI CE N'EST PAS UNE GARDE DE NOM.
 *
 * `'Nb Obs'` est une clé de PAYLOAD sérialisé (héritée des anciens flux CSV), pas une
 * colonne SQL. Sur un feed à zone FIXÉE, elle EST un
 * nombre d'observations (gonflement mesuré 0,0 %, corrélation de rang 1,0000) : le nom ne ment
 * que si un consommateur SOMME des lignes de zones DIFFÉRENTES. C'est une propriété de
 * CALL-SITE, pas de nom (cadrage D12) — d'où un inventaire, et pas un renommage.
 *
 * Ce que la garde exige : l'ensemble des fichiers qui produisent, déclarent ou consomment la clé
 * est EXACTEMENT celui qui est déclaré ci-dessous. Un producteur ou un consommateur NEUF rougit :
 * son auteur doit répondre à la question de M-g — « ce site somme-t-il `'Nb Obs'` sur des lignes
 * de zones différentes ? » — puis l'ajouter à la table, ou poser la valve
 * `nb-obs-feed-exempt: <raison>` sur la ligne précédente.
 *
 * ⚠️ L'INVENTAIRE ÉCRIT DANS LA STORY ÉTAIT FAUX, et c'est consigné : « 2 producteurs, 8
 * consommateurs ». Mesuré le 2026-09-29 : 2 producteurs, 1 déclaration de type, **26 fichiers
 * consommateurs** (55 lignes de lecture). Épingler le chiffre de la story aurait rendu la garde
 * rouge au premier run, ou pire, conduit à « corriger » l'inventaire pour qu'il colle au texte.
 * Aucun de ces 26 consommateurs n'a été audité pour M-g dans ce lot : c'est l'objet du lot séparé
 * que D12 conditionne à cette mesure.
 */
import { describe, it, expect } from 'vitest'
import fs from 'fs'
import path from 'path'
import { stripComments } from '@/test/stripComments'

const SRC = path.join(__dirname, '..', '..')

/** Produisent un objet portant la clé (sérialiseurs de route). */
const PRODUCTEURS = [
  'app/api/territoires/synthese/route.ts',
  // Story backlog-sensibilite-7, M-g : réécrit `'Nb Obs'` LIGNE PAR LIGNE (filtre « observées ici
  // seulement », Nb Obs − signalées) et somme les lignes d'UN `cd_ref` ou d'UN mois du feed d'une
  // zone fixée. Jamais des zones différentes.
  'lib/sensibilite/dilution.ts',
] as const

/** Déclarent le type du feed. */
const DECLARATIONS = ['types/index.ts'] as const

/** Lisent la clé. ⚠️ Aucun n'est audité pour M-g à ce jour (voir l'en-tête). */
const CONSOMMATEURS = [
  'components/ListePatrimoniale.tsx',
  'components/dashboards/AreaBumpFamilles.tsx',
  'components/dashboards/GroupBubble.tsx',
  'components/dashboards/GroupsEvolutionStream.tsx',
  'components/dashboards/HeatmapMoisGroupe.tsx',
  'components/dashboards/ParallelCoordinatesFamilles.tsx',
  'components/dashboards/RadialBarPhenologie.tsx',
  'components/dashboards/SwarmplotEspeces.tsx',
  'hooks/useFilteredSpecies.ts',
  // Story backlog-vue-tableau-6, M-g : reprennent la somme de `TreemapTaxonomique` et
  // `SunburstTaxonomique` (qui ne lisent plus la clé), Σ `'Nb Obs'` par famille sur le feed d'UNE
  // zone (`commune.observations`), pour le graphique comme pour la Vue tableau. Jamais des zones
  // différentes.
  'lib/charts/construire/sunburstTaxo.ts',
  'lib/charts/construire/treemapTaxo.ts',
  // Story backlog-vue-tableau-4, M-g : reprennent la somme de `SwarmplotEspeces`,
  // `TopEspecesBar`, `ScatterRichesseAbondance` et `NetworkGalaxie` (ces trois derniers ne lisent
  // plus la clé), Σ `'Nb Obs'` par espèce repliée, par famille ou par `(groupe, famille)` sur le
  // feed d'UNE zone (`commune.observations`, ou celui du territoire comparé, seul), pour le
  // graphique comme pour la Vue tableau. Jamais des zones différentes.
  'lib/charts/construire/galaxie.ts',
  'lib/charts/construire/scatterFamilles.ts',
  'lib/charts/construire/swarm.ts',
  'lib/charts/construire/topEspeces.ts',
  // Story backlog-vue-tableau-5, M-g : reprennent la somme de `ObservationsAnnuellesBar`,
  // `GroupsEvolutionStream`, `BumpFamilles`, `AreaBumpFamilles`, `PhenoLine`, `RadialBarPhenologie`
  // (mode simple), `HeatmapMoisGroupe` et `EffortRichesseLine` (quatre d'entre eux ne lisent plus la
  // clé), Σ `'Nb Obs'` par (année × niveau), (famille × année), mois, (niveau × mois) ou année sur le
  // feed d'UNE zone (`commune.observations`, ou celui du territoire comparé, seul, pour le miroir du
  // classement), pour le graphique comme pour la Vue tableau. Jamais des zones différentes.
  'lib/charts/construire/anneesParNiveau.ts',
  // Story backlog-vue-tableau-7, M-g : reprend la somme de `ChordGroupesStatuts` (qui ne lit plus
  // la clé), Σ `'Nb Obs'` par valeur du niveau pour choisir le top 10, sur le feed d'UNE zone
  // (`commune.observations`), pour le graphique comme pour la Vue tableau. Jamais des zones
  // différentes.
  'lib/charts/construire/chordStatuts.ts',
  // Story backlog-vue-tableau-7, M-g : reprennent la somme de `RadarComparaison` (qui ne lit plus
  // la clé) et de `ParallelCoordinatesFamilles` (qui la lit encore pour le miroir de comparaison),
  // Σ `'Nb Obs'` du territoire ou par famille sur le feed d'UNE zone (`commune.observations`, ou
  // celui du territoire comparé, seul). Jamais des zones différentes.
  'lib/charts/construire/profilFamilles.ts',
  'lib/charts/construire/radar.ts',
  'lib/charts/construire/effortRichesse.ts',
  'lib/charts/construire/famillesParAnnee.ts',
  'lib/charts/construire/heatmapGroupeMois.ts',
  'lib/charts/construire/phenologie.ts',
  // Story backlog-vue-tableau-3, M-g : somme `'Nb Obs'` par valeur du niveau affiché sur les
  // observations que l'appelant lui passe. Les conteneurs lui passent le feed d'UNE zone
  // (`commune.observations`) : jamais des zones différentes. Un extracteur qui l'appellera devra
  // en faire autant. A repris la somme de `PieGroupes`, qui ne lit plus la clé.
  'lib/drill/niveauTaxonomique.ts',
  'lib/export/territoireShareStats.ts',
  'lib/statDataExtractors.ts',
  'utils/dataExport.ts',
  'utils/dataJoiner.ts',
  'utils/filterUtils.ts',
] as const

const CLE = /['"]Nb Obs['"]/
/** Écriture de la clé avec une VALEUR (pas une annotation de type) : c'est un producteur. */
const PRODUCTION = /['"]Nb Obs['"]\s*:\s*(?!number\b|string\b|Number\b)[^,}\s]/
const VALVE = /nb-obs-feed-exempt\s*:\s*\S/

function fichiers(dir: string, acc: string[] = []): string[] {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name)
    if (e.isDirectory()) {
      if (e.name === '__tests__' || e.name === 'node_modules' || e.name === 'test') continue
      fichiers(p, acc)
    } else if (/\.tsx?$/.test(e.name) && !/\.test\.tsx?$/.test(e.name)) acc.push(p)
  }
  return acc
}

/** Lignes de CODE portant la clé (commentaires retirés, valves honorées). */
export function sitesNbObs(contenu: string): { n: number; production: boolean }[] {
  const brutes = contenu.split('\n')
  const valves = new Set<number>()
  brutes.forEach((l, i) => { if (VALVE.test(l)) valves.add(i + 2) })
  const out: { n: number; production: boolean }[] = []
  stripComments(contenu).split('\n').forEach((l, i) => {
    if (valves.has(i + 1) || !CLE.test(l)) return
    out.push({ n: i + 1, production: PRODUCTION.test(l) })
  })
  return out
}

describe("D12 — l'inventaire de la clé de feed 'Nb Obs' est épinglé", () => {
  const trouves = new Map<string, { n: number; production: boolean }[]>()
  for (const f of fichiers(SRC)) {
    const sites = sitesNbObs(fs.readFileSync(f, 'utf8'))
    if (sites.length) trouves.set(path.relative(SRC, f).split(path.sep).join('/'), sites)
  }

  it('les fichiers qui touchent la clé sont EXACTEMENT ceux de la table', () => {
    const declares = new Set<string>([...PRODUCTEURS, ...DECLARATIONS, ...CONSOMMATEURS])
    const neufs = [...trouves.keys()].filter((f) => !declares.has(f))
    const disparus = [...declares].filter((f) => !trouves.has(f))
    expect(neufs, `Nouveau site 'Nb Obs' : répondre à M-g (somme-t-il des zones différentes ?), puis le déclarer ici ou poser « nb-obs-feed-exempt: <raison> ».`).toEqual([])
    // Un site disparu est une BONNE nouvelle, mais la table doit le dire : sinon elle ment.
    expect(disparus, 'Ces fichiers ne touchent plus la clé : les retirer de la table.').toEqual([])
  })

  it('seuls les producteurs déclarés ÉCRIVENT la clé avec une valeur', () => {
    const producteurs = [...trouves.entries()].filter(([, s]) => s.some((x) => x.production)).map(([f]) => f).sort()
    expect(producteurs).toEqual([...PRODUCTEURS].sort())
  })

  it('anti-tautologie : la garde voit un producteur, un consommateur, et respecte la valve', () => {
    expect(sitesNbObs("const o = { 'Nb Obs': row.nb_obs }\n")).toEqual([{ n: 1, production: true }])
    expect(sitesNbObs("total += o['Nb Obs']\n")).toEqual([{ n: 1, production: false }])
    expect(sitesNbObs("type T = { 'Nb Obs': number }\n")).toEqual([{ n: 1, production: false }])
    expect(sitesNbObs("// on somme 'Nb Obs' ici\n")).toEqual([])
    expect(sitesNbObs("// nb-obs-feed-exempt: zone fixée par le parent\nx += o['Nb Obs']\n")).toEqual([])
    expect(sitesNbObs("// nb-obs-feed-exempt:\nx += o['Nb Obs']\n")).toHaveLength(1)
  })
})
