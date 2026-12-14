// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Garde-fou de parité EXÉCUTABLE (story 18-12, D-garde-fou) — verrouille `FICHE_PARITY_CONTRACT`
 * par 3 gardes + imprime le compteur de dette à chaque `npm test`.
 *
 * - **G1 anti-oubli (bijection)** : toute représentation rendue a une ligne de contrat ET toute
 *   ligne correspond à une représentation rendue (anti clé morte). Énumérateur PUR
 *   (`ficheRenderableVisus` ∪ `ficheEditorialKeys` ∪ `fiche.especes`, moins la mention synthétique).
 * - **G2 « parity » PROUVÉ (pas déclaré)** : pour chaque `drilldown === 'parity'`, (a) un `onSelect`
 *   réel est câblé — grep statique `promotedSelect('K')`/`promotedNodeSelect('K')` (ou le wrapper
 *   terminal-aware `drillSelect('K')`/`drillNodeSelect('K')`, story S2) dans les bindings
 *   (patron `cross-filtering-anti-singleton.test.ts`) ; ET (b) le clic route un axe ≠ none — le
 *   traducteur PUR `chartSelectionToFicheFilterEvent` (ou `taxoNodeSelectionToFicheFilterEvent`)
 *   renvoie ≠ null pour le geste représentatif. Conjonction (a)+(b), JAMAIS `(a) OU (b)`.
 * - **G3 différé traçable** : tout `{ deferred }` (sur les 3 champs) porte une raison non vide
 *   citant un n° de story (regex `/\b\d+-\d+\b/`).
 * - **Compteur (AC5)** : `console.info` du récapitulatif `ficheParitySummary()` (par champ + raisons).
 *
 * ⚠️ Test PUR : structures compilées + grep de source `.tsx` (`readFileSync`). Aucun mock DB/navigateur,
 * pas de React monté, pas d'AST. Patrons : `cross-filtering-anti-singleton.test.ts` (statique) +
 * `ficheChipAxes.test.ts` (invariants sur un Record). G2(b) prouve l'axe de DRILL par le traducteur
 * (indépendant de la table chip). Story 18-15 — une garde « chip parity PROUVÉ » (analogue G2) vérifie
 * en plus que `chip:'parity' ⟺ entrée non vide dans `FICHE_STAT_AXIS_NATURE` (cubes désormais couverts).
 */
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, it, expect } from 'vitest'
import {
  FICHE_PARITY_CONTRACT,
  ficheParitySummary,
  PARITY_FIELDS,
  type ParityField,
} from '../ficheParityContract'
import { FICHE_STAT_AXIS_NATURE } from '../ficheChipAxes'
import { ficheChartTarget, resolveFichePresentationKind } from '../ficheChartHost'
import { deriveCapabilities, isTableProjectable } from '@/lib/charts/deriveCapabilities'
import { flagFiche } from '@/lib/charts/ficheFlags'
import { ficheRenderableVisus, ficheEditorialKeys } from '@/lib/visu/ficheVisibility'
import { EMPTY_VISU_CONFIG } from '@/lib/visu/toggleableVisu'
import {
  chartSelectionToFicheFilterEvent,
  taxoNodeSelectionToFicheFilterEvent,
} from '@/components/dashboards/presentation/translators'
import type { ChartSelectionDim } from '@/components/dashboards/presentation/types'
import type { TaxoLevel } from '@/components/dashboards/presentation/TreemapTaxonomiquePresentation'

// ── Ensemble RENDU (énumérateur G1, ÉTAPE 0 pt c) ──────────────────────────────
// Union des deux contextes (catalogue maximal en admin neutre `EMPTY_VISU_CONFIG`) + éditoriaux +
// table descendante. 22 clés au HEAD 18-11.
//
// ⚠️ Story `backlog-statuts-c3` : la soustraction de la mention synthétique statuts a disparu
// avec la mention. Elle n'était de toute façon jamais dans `ficheRenderableVisus` (hors
// catalogue) — le `delete` était une ceinture ; l'exclusion structurelle reste vérifiée par le
// test « toute ligne de contrat correspond à une représentation rendue » ci-dessous.
const RENDERED = new Set<string>([
  ...ficheRenderableVisus('espece', EMPTY_VISU_CONFIG, []),
  ...ficheRenderableVisus('taxon', EMPTY_VISU_CONFIG, []),
  ...ficheEditorialKeys(EMPTY_VISU_CONFIG,[]),
  'fiche.especes',
])

describe('G1 — anti-oubli : bijection contrat ↔ ensemble rendu', () => {
  it('toute représentation rendue a une ligne de contrat (anti-oubli)', () => {
    const missing = [...RENDERED].filter((k) => !(k in FICHE_PARITY_CONTRACT)).sort()
    expect(
      missing,
      `représentations RENDUES sans ligne de contrat (ajouter une visu sans statuer sa parité) : ${missing.join(', ')}`,
    ).toEqual([])
  })

  it('toute ligne de contrat correspond à une représentation rendue (anti clé morte)', () => {
    const dead = Object.keys(FICHE_PARITY_CONTRACT).filter((k) => !RENDERED.has(k)).sort()
    expect(
      dead,
      `lignes de contrat MORTES (clé plus rendue — nettoyer le contrat) : ${dead.join(', ')}`,
    ).toEqual([])
  })

  // ⚠️ Le test « la mention synthétique est exclue du contrat » est SUPPRIMÉ avec la mention
  // elle-même (story `backlog-statuts-c3`). Il n'a pas de version corrigée : son sujet n'existe
  // plus, et le test anti-clé-morte ci-dessus rougirait si une ligne de contrat lui survivait.
})

// ── G2 : preuve (a) câblage + (b) axe ≠ none ───────────────────────────────────
// (a) grep statique des bindings (union espèce + taxon + base), patron béni `readFileSync`.
const BINDING_SRC = ['FicheTaxonCrossFilterBinding.tsx', 'FicheCrossFilterBinding.tsx', 'FicheCrossFilterBindingBase.tsx']
  .map((f) => readFileSync(join(__dirname, '../../../components/fiche-taxon', f), 'utf8'))
  .join('\n')

function escapeRegExp(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

// (b) geste représentatif par clé `drilldown:'parity'` — la dimension/le nœud qu'émet réellement
// la présentation au clic (cf. bindings + traducteurs `translators.ts`). Le traducteur PUR doit
// router un axe ≠ none (≠ null). `redListCategory:'VU'` = branche idempotente d'`iucnLabelToCode` ;
// `statutReglementaire:'Protégé'` = `REGL_TREEMAP_LABEL.protege` → `reglTreemapLabelToTag` → 'protege'.
type G2Gesture =
  | { kind: 'sel'; dim: ChartSelectionDim; value: string | number }
  | { kind: 'node'; level: TaxoLevel; id: string }

const G2_GESTURE: Record<string, G2Gesture> = {
  phenologie: { kind: 'sel', dim: 'mois', value: 6 },
  radialBarPheno: { kind: 'sel', dim: 'mois', value: 6 },
  observationsAnnuelles: { kind: 'sel', dim: 'annee', value: 2020 },
  richesseAnnuelle: { kind: 'sel', dim: 'annee', value: 2020 },
  // story 18-57 — clic point de la ligne effort/richesse → geste `{dim:'annee'}` → axe `anneeSelect` (≠ none).
  effortRichesse: { kind: 'sel', dim: 'annee', value: 2020 },
  // story 18-58 — clic barre du rythme de découverte → geste `{dim:'annee'}` → axe `anneeSelect` (≠ none).
  decouvertesAnnuelles: { kind: 'sel', dim: 'annee', value: 2020 },
  heatmapGroupe: { kind: 'sel', dim: 'group2', value: 'Oiseaux' },
  // story 18-47 — clic bulle de groupe → geste `{dim:'group2'}` → axe `groupe` (≠ none).
  groupes: { kind: 'sel', dim: 'group2', value: 'Oiseaux' },
  // story 18-55 — clic secteur camembert → geste `{dim:'group2'}` → axe `groupe` (chemin heavy, jumeau groupes).
  pieGroupes: { kind: 'sel', dim: 'group2', value: 'Oiseaux' },
  // story 18-50 — clic point swarm → geste `{dim:'group2'}` → axe `groupe` (chemin heavy, jumeau groupes).
  swarmplotEspeces: { kind: 'sel', dim: 'group2', value: 'Oiseaux' },
  // story 18-53 — stream à DEUX gestes ; geste représentatif du DRILLDOWN = clic LÉGENDE
  // `{dim:'group2'}` → axe `groupe` (chemin heavy, ≠ none). Le clic GRAPHIQUE `{dim:'annee'}` → axe
  // `anneeSelect` est un SURLIGNAGE possédé (Décision C), prouvé par ailleurs (observationsAnnuelles).
  evolutionGroupes: { kind: 'sel', dim: 'group2', value: 'Oiseaux' },
  sunburstTaxo: { kind: 'sel', dim: 'ordre', value: 'Passeriformes' },
  treemapTaxo: { kind: 'node', level: 'famille', id: 'Corvidae' },
  listesRouges: { kind: 'sel', dim: 'redListCategory', value: 'VU' },
  statutsReglementaires: { kind: 'sel', dim: 'statutReglementaire', value: 'Protégé' },
  waffleStatuts: { kind: 'sel', dim: 'redListCategory', value: 'VU' },
  sankeyGroupesStatuts: { kind: 'sel', dim: 'redListCategory', value: 'VU' },
  bumpStatutsLR: { kind: 'sel', dim: 'redListCategory', value: 'VU' },
  // story 18-52 — chord à DEUX drills ; geste représentatif = arc LR `{dim:'redListCategory'}` → axe
  // `listeRouge` (≠ none). L'arc groupe `{dim:'group2'}` → axe `groupe` est prouvé par ailleurs (groupes).
  chordStatuts: { kind: 'sel', dim: 'redListCategory', value: 'VU' },
  // story 18-45 — clic famille du bump → geste `{dim:'famille'}` → axe `taxo` (≠ none).
  bumpFamilles: { kind: 'sel', dim: 'famille', value: 'Anatidae' },
  // story 18-46 — clic ruban du streamgraph → même geste `{dim:'famille'}` → axe `taxo`.
  areaBumpFamilles: { kind: 'sel', dim: 'famille', value: 'Anatidae' },
  // story 18-49 — clic point du scatter → même geste `{dim:'famille'}` → axe `taxo` (≠ none).
  scatterRichesse: { kind: 'sel', dim: 'famille', value: 'Anatidae' },
  // story `backlog-statuts-s4` — clic ligne du bloc « Répartition Liste rouge » →
  // `{dim:'redListCategory'}` → axe `listeRouge` (≠ none). ⚠️ Contrairement aux cubes voisins, ce
  // bloc émet le CODE (`'VU'`) et non le libellé : `iucnLabelToCode` est idempotent sur un code
  // brut, la même branche du traducteur sert donc les deux formes. Première visu `fiche.*` native
  // à porter un drill.
  'fiche.repartitionLr': { kind: 'sel', dim: 'redListCategory', value: 'VU' },
}

const PARITY_DRILLDOWN = Object.entries(FICHE_PARITY_CONTRACT)
  .filter(([, row]) => row.drilldown === 'parity')
  .map(([key]) => key)

describe('G2 — `parity` prouvé, pas déclaré (conjonction a ET b)', () => {
  it('chaque `drilldown:parity` a un geste de preuve déclaré (anti-oubli G2)', () => {
    const missing = PARITY_DRILLDOWN.filter((k) => !(k in G2_GESTURE)).sort()
    expect(missing, `drilldown parity SANS geste G2 : ${missing.join(', ')}`).toEqual([])
  })

  it.each(PARITY_DRILLDOWN)(
    'drilldown parity « %s » — (a) onSelect réel câblé dans un binding',
    (key) => {
      // story S2 — le câblage gestuel des 7 charts taxo-drillables passe désormais par le wrapper
      // terminal-aware `drillSelect('K')`/`drillNodeSelect('K')` (qui appelle `ctx.promotedSelect`
      // en interne) au lieu d'un `promotedSelect('K')` LITTÉRAL. La preuve (a) accepte les deux formes.
      const re = new RegExp(`(?:promoted(?:Node)?Select|drill(?:Node)?Select)\\(\\s*['"]${escapeRegExp(key)}['"]`)
      expect(
        re.test(BINDING_SRC),
        `${key} : aucun promotedSelect/promotedNodeSelect/drillSelect('${key}') dans les bindings (cube mort marqué parity ?)`,
      ).toBe(true)
    },
  )

  it.each(PARITY_DRILLDOWN)(
    'drilldown parity « %s » — (b) le clic route un axe ≠ none (traducteur ≠ null)',
    (key) => {
      const g = G2_GESTURE[key]
      const ev =
        g.kind === 'node'
          ? taxoNodeSelectionToFicheFilterEvent({ level: g.level, id: g.id }, key)
          : chartSelectionToFicheFilterEvent({ dim: g.dim, value: g.value }, key)
      expect(ev, `${key} : le geste ne route AUCUN axe (événement null) ⇒ parity non tenable`).not.toBeNull()
    },
  )

  // Verrou anti-affaiblissement : une carte re-dérivée mais READ-ONLY (sans onSelect) ne PEUT pas
  // être parity. Témoin : `calendarObs` (lecture seule 17-4) — la garde (a) la refuserait.
  it('un display-only NE PEUT PAS passer la preuve (a) — témoin calendarObs', () => {
    const re = /(?:promoted(?:Node)?Select|drill(?:Node)?Select)\(\s*['"]calendarObs['"]/
    expect(re.test(BINDING_SRC)).toBe(false)
    expect(FICHE_PARITY_CONTRACT['calendarObs'].drilldown).not.toBe('parity')
  })
})

// ── G4 : la carte MONTE sa pilule de drill (story backlog-drill-annuelles-fiche-parite) ────────
// G2 prouve qu'un `onSelect` est câblé ET qu'il route un axe. Il ne prouve PAS que la carte RESTITUE
// la descente au visiteur. C'est l'angle mort exact par lequel 18-67 puis 18-68 sont passées : leur
// `onSelect` était bien câblé, leur G2 était vert, et leurs barres ne descendaient pas d'un cran —
// sans pilule de retour, donc sans aucun moyen de s'apercevoir qu'un cran avait été franchi.
//
// G4 exige donc, pour toute carte TAXO-DRILLABLE marquée `drilldown:'parity'`, le passage de la prop
// `drillPilule` à son call-site. Grep statique, même patron que G2(a) : la pilule est montée dans le
// `<h3>` par le binding (jamais par la présentation — invariant props-only 16-5/16-6).
//
// ⚠️ « Taxo-drillable » ≠ « parity » : une carte dont le geste est l'ANNÉE ou un STATUT ne descend
// aucune chaîne taxonomique et n'a pas de pilule à monter. La liste est donc DÉRIVÉE de la SOURCE —
// les clés câblées sur le wrapper terminal-aware `drillSelect`/`drillNodeSelect` (S2), qui est la
// façon dont on descend la chaîne taxo dans ce binding. Jamais une liste recopiée à la main : une
// seconde liste divergerait au premier ajout, en silence — exactement le défaut qu'on répare ici.
//
// ⚠️ G4 grep le binding TAXON SEUL, pas l'union `BINDING_SRC`. La descente taxonomique n'existe que
// sur la fiche taxon (la fiche espèce n'a aucune descendance) : `drillSelect`/`drillNodeSelect` ne
// vivent QUE dans `FicheTaxonCrossFilterBinding.tsx`. Or plusieurs clés — `observationsAnnuelles` la
// première — sont rendues par les DEUX bindings, et le call-site espèce ne passe légitimement PAS de
// `drillPilule`. Sur l'union, une garde exigeant la prop sur tous les call-sites d'une clé rougirait
// donc sur du code CORRECT ; et une garde qui se contente du premier `match` ne serait verte que par
// l'ordre du tableau ci-dessus — un vert d'accident, ce que G4 existe précisément pour bannir.
const TAXON_BINDING_SRC = readFileSync(
  join(__dirname, '../../../components/fiche-taxon', 'FicheTaxonCrossFilterBinding.tsx'),
  'utf8',
)
const TAXO_DRILLABLE = [
  ...new Set([...TAXON_BINDING_SRC.matchAll(/drill(?:Node)?Select\(\s*['"]([\w.]+)['"]/g)].map((m) => m[1])),
].sort()

describe('G4 — la descente est RESTITUÉE : `drillPilule` monté au call-site', () => {
  it('la liste des cartes taxo-drillables n\'est pas vide (garde jamais vacante)', () => {
    expect(TAXO_DRILLABLE.length).toBeGreaterThan(0)
  })

  it.each(TAXO_DRILLABLE)(
    'taxo-drillable « %s » — sa carte passe `drillPilule` (sinon drill invisible, cf. 18-67/18-68)',
    (key) => {
      // On isole d'abord LA BALISE `<FichePromotedChartCard …>` de cette clé, puis on cherche
      // `drillPilule={` DEDANS. Deux raisons de ne pas se contenter d'un `statKey="K"[^>]*drillPilule=\{` :
      //  - il n'est ancré sur AUCUNE balise ⇒ n'importe quel élément portant un `statKey` le
      //    satisfait — faux VERT, donc silencieux, le mode de panne que G4 existe pour fermer ;
      //  - il impose l'ORDRE des props (`drillPilule` écrit avant `statKey` ⇒ faux ROUGE).
      // `[^>]*` reste correct ici : aucun call-site ne porte de `>` avant sa fin de balise
      // (ni arrow function, ni comparaison inline) — vérifié sur les 24 call-sites.
      const tags = [...TAXON_BINDING_SRC.matchAll(
        new RegExp(`<FichePromotedChartCard[^>]*statKey="${escapeRegExp(key)}"[^>]*>`, 'g'),
      )].map((m) => m[0])
      expect(
        tags.length,
        `${key} : aucun call-site <FichePromotedChartCard statKey="${key}"> trouvé — G4 serait VACANTE sur cette clé`,
      ).toBeGreaterThan(0)
      // TOUS les call-sites de la clé, pas seulement le premier : une carte rendue à deux endroits
      // (contexte espèce/taxon) ne doit pas pouvoir en oublier un.
      tags.forEach((tag) => {
        expect(
          tag.includes('drillPilule={'),
          `${key} : prop drillPilule absente du call-site — la carte descend sans le dire (aucune pilule de retour)`,
        ).toBe(true)
      })
    },
  )

  it('les deux cartes annuelles de la story sont bien SOUMISES à G4 (anti-garde-vacante)', () => {
    // Verrou dirigé : si un futur refactor sort ces deux clés du wrapper `drillSelect`, la garde
    // cesserait de les couvrir SANS rougir — le mode de panne d'origine, un cran plus haut.
    expect(TAXO_DRILLABLE).toContain('observationsAnnuelles')
    expect(TAXO_DRILLABLE).toContain('richesseAnnuelle')
  })

  it('témoin négatif : une carte à geste ANNÉE seul n\'est PAS soumise à G4 (rien à descendre)', () => {
    // `effortRichesse`/`decouvertesAnnuelles` sont `drilldown:'parity'` par le clic ANNÉE : elles ne
    // descendent aucune chaîne taxo, exiger une pilule d'elles serait un faux positif.
    expect(TAXO_DRILLABLE).not.toContain('effortRichesse')
    expect(TAXO_DRILLABLE).not.toContain('decouvertesAnnuelles')
  })
})

// ── G3 : différé traçable ──────────────────────────────────────────────────────
const STORY_RE = /\b\d+-\d+\b/
const DEFERRED: Array<[string, ParityField, string]> = []
for (const [key, row] of Object.entries(FICHE_PARITY_CONTRACT)) {
  for (const field of PARITY_FIELDS) {
    const cell = row[field]
    if (typeof cell === 'object') DEFERRED.push([key, field, cell.deferred])
  }
}

describe('G3 — différé traçable (raison non vide + n° de story)', () => {
  if (DEFERRED.length === 0) {
    it('aucun différé (dette nulle) — rien à tracer', () => {
      expect(DEFERRED).toEqual([])
    })
  } else {
    it.each(DEFERRED)('différé %s.%s porte une raison non vide + un n° de story', (key, field, reason) => {
      expect(reason.trim().length, `${key}.${field} : raison de différé VIDE`).toBeGreaterThan(0)
      expect(
        STORY_RE.test(reason),
        `${key}.${field} : aucun n° de story (\\d+-\\d+) dans « ${reason} »`,
      ).toBe(true)
    })
  }
})

// ── Garde chip PROUVÉ (story 18-15, analogue G2 pour `drilldown`) ───────────────
// Le `chip:'parity'` n'est plus seulement DÉCLARÉ : il est PROUVÉ par la présence d'une entrée non
// vide dans `FICHE_STAT_AXIS_NATURE` (seule table d'où `ficheChipDetails` émet un chip). Biconditionnel
// strict sur les clés du contrat : `chip:'parity' ⟺ entrée non vide` ⇒ `chip:'na' ⟹ clé absente`.
describe('chip parity PROUVÉ (⟺ entrée non vide dans FICHE_STAT_AXIS_NATURE)', () => {
  it('biconditionnel : pour chaque clé, chip:parity ⟺ axes réactifs déclarés', () => {
    for (const [key, row] of Object.entries(FICHE_PARITY_CONTRACT)) {
      const entry = FICHE_STAT_AXIS_NATURE[key]
      const inTable = entry !== undefined && Object.keys(entry).length > 0
      expect(
        row.chip === 'parity',
        `${key} : chip=${JSON.stringify(row.chip)} mais entrée FICHE_STAT_AXIS_NATURE ${inTable ? 'présente' : 'absente'} (parity ⟺ table)`,
      ).toBe(inTable)
    }
  })

  it('chip:na ⟹ la clé est ABSENTE de FICHE_STAT_AXIS_NATURE (pas de chip fantôme)', () => {
    const naButInTable = Object.entries(FICHE_PARITY_CONTRACT)
      .filter(([key, row]) => row.chip === 'na' && key in FICHE_STAT_AXIS_NATURE)
      .map(([key]) => key)
    expect(naButInTable, `clés chip:'na' pourtant dans la table (chip fantôme) : ${naButInTable.join(', ')}`).toEqual([])
  })

  it('objectif 18-15 atteint : plus aucun différé `chip` dans le contrat', () => {
    expect(ficheParitySummary().chip.deferred, 'des chips restent différés (champ chip non clos)').toBe(0)
  })
})

// ── Dimension chartMenu (story 19-6) : projection menu PROUVÉE, pas déclarée ────
// AC2/AC4/AC6 : le module de contrat reste PUR ; la projection est RECONSTRUITE ICI depuis
// `ficheChartTarget` + `deriveCapabilities` ∩ `DEFAULT_FICHE`, JAMAIS lue en miroir d'une constante.
// Clés SANS menu (montées hors `FichePromotedChartCard`) : éditoriaux (kind 'editorial') + la table
// descendante `fiche.especes`. Pour CHACUNE le contrat porte `chartMenu:'na'` (AC3).
const NO_MENU_KEYS = new Set<string>([...ficheEditorialKeys(EMPTY_VISU_CONFIG,[]), 'fiche.especes'])

/** Reconstruit la forme projetée du menu pour une clé (AC2, §D). DEFAULT_FICHE ⇒ features `{}`. */
function projectChartMenu(key: string) {
  const target = ficheChartTarget(key)
  const caps = deriveCapabilities({ kind: target.kind, presentationKind: target.presentationKind })
    .filter((c) => flagFiche({}, c)) // ∩ DEFAULT_FICHE (png/embed OFF ; info/fullscreen/table ON)
  return {
    statKey: target.statKey,
    label: target.label,
    hasTable: caps.includes('table'),
    hasInfo: caps.includes('info'),
    hasEmbed: caps.includes('embed'),
  }
}

const CHART_MENU_PARITY = Object.entries(FICHE_PARITY_CONTRACT)
  .filter(([, row]) => row.chartMenu === 'parity')
  .map(([key]) => key)

describe('dimension chartMenu (story 19-6) — projection PROUVÉE (modèle G2)', () => {
  it('chartMenu:parity ⟺ représentation porteuse de menu (hors éditorial / table descendante)', () => {
    for (const [key, row] of Object.entries(FICHE_PARITY_CONTRACT)) {
      const menuBearing = !NO_MENU_KEYS.has(key)
      expect(
        row.chartMenu === 'parity',
        `${key} : chartMenu=${JSON.stringify(row.chartMenu)} mais ${menuBearing ? 'porteuse de menu' : 'sans menu (éditorial/descendante)'}`,
      ).toBe(menuBearing)
    }
  })

  it.each(CHART_MENU_PARITY)(
    'chartMenu parity « %s » — projection reconstruite cohérente {statKey,label,hasTable,hasInfo,hasEmbed}',
    (key) => {
      const proj = projectChartMenu(key)
      // (a) la projection PRÉSERVE la clé
      expect(proj.statKey, `${key} : la projection ne préserve pas la clé`).toBe(key)
      // (b) label non vide (= ficheVisuLabel)
      expect(proj.label.trim().length, `${key} : label de menu vide`).toBeGreaterThan(0)
      // (c) hasTable cohérent avec resolveFichePresentationKind (projetable ⇒ true)
      expect(proj.hasTable, `${key} : hasTable incohérent vs presentationKind`).toBe(
        isTableProjectable(resolveFichePresentationKind(key)),
      )
      // (d) DEFAULT_FICHE : info ON (toute visu non-éditoriale), embed OFF (∩ flag défaut)
      expect(proj.hasInfo, `${key} : hasInfo attendu true (DEFAULT_FICHE.info)`).toBe(true)
      expect(proj.hasEmbed, `${key} : hasEmbed attendu false (DEFAULT_FICHE.embed=false)`).toBe(false)
    },
  )

  it('témoin négatif : un éditorial NE PEUT PAS être chartMenu:parity (kind editorial ⇒ na)', () => {
    for (const key of ficheEditorialKeys(EMPTY_VISU_CONFIG,[])) {
      if (!(key in FICHE_PARITY_CONTRACT)) continue
      expect(ficheChartTarget(key).kind, `${key} : devrait projeter kind 'editorial'`).toBe('editorial')
      expect(FICHE_PARITY_CONTRACT[key].chartMenu, `${key} : éditorial marqué parity ?`).toBe('na')
    }
  })

  it('objectif Epic 19 (AC5) : chartMenu = 100 % (parity + na, ZÉRO deferred)', () => {
    expect(
      ficheParitySummary().chartMenu.deferred,
      'des chartMenu restent différés (champ chartMenu non clos)',
    ).toBe(0)
  })
})

// ── Invariants de structure du contrat ─────────────────────────────────────────
describe('FICHE_PARITY_CONTRACT — invariants de structure', () => {
  it('toute cellule appartient au vocabulaire ParityCell (parity | na | {deferred:string})', () => {
    for (const [key, row] of Object.entries(FICHE_PARITY_CONTRACT)) {
      for (const field of PARITY_FIELDS) {
        const cell = row[field]
        const ok =
          cell === 'parity' ||
          cell === 'na' ||
          (typeof cell === 'object' && typeof cell.deferred === 'string')
        expect(ok, `${key}.${field} : cellule hors vocabulaire (${JSON.stringify(cell)})`).toBe(true)
      }
    }
  })

  it('adminExpose à parité pour TOUTES les clés (socle 18-6 — D-registre)', () => {
    const notParity = Object.entries(FICHE_PARITY_CONTRACT)
      .filter(([, row]) => row.adminExpose !== 'parity')
      .map(([key]) => key)
    expect(notParity, `clés non exposées admin (régression 18-6 ?) : ${notParity.join(', ')}`).toEqual([])
  })
})

// ── Compteur de dette (AC5) ────────────────────────────────────────────────────
describe('compteur de dette de parité (AC5)', () => {
  it('imprime le récapitulatif par champ + les raisons différées', () => {
    const summary = ficheParitySummary()
    const fmt = (fs: ReturnType<typeof ficheParitySummary>[ParityField]) =>
      `parité ${fs.parity}/${fs.total} · différé ${fs.deferred}/${fs.total} · n/a ${fs.na}/${fs.total}`

    const lines: string[] = ['', '[FICHE_PARITY_CONTRACT] dette de parité fiche ↔ territoire']
    for (const field of PARITY_FIELDS) {
      lines.push(`  ${field.padEnd(12)} ${fmt(summary[field])}`)
    }
    for (const field of PARITY_FIELDS) {
      for (const r of summary[field].reasons) {
        lines.push(`    différé ${field}.${r.key} → ${r.reason}`)
      }
    }
    console.info(lines.join('\n'))

    // Cohérence du compteur (le récapitulatif ne ment pas).
    const total = Object.keys(FICHE_PARITY_CONTRACT).length
    for (const field of PARITY_FIELDS) {
      const fs = summary[field]
      expect(fs.parity + fs.deferred + fs.na).toBe(fs.total)
      expect(fs.total).toBe(total)
      expect(fs.reasons.length).toBe(fs.deferred)
    }
  })
})
