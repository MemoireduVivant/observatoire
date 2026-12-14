// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * B13' (story `backlog-perf-choix-taille-maille`) — **garde statique de la source unique de
 * grille de mailles** (AC12, décision D7).
 *
 * ## Ce que cette garde existe pour empêcher, et pourquoi elle est STATIQUE
 *
 * Avant B13', la grille était écrite à cinq endroits (§F6), dont **deux qui ne lisaient
 * aucune configuration** : `buildTaxonMaillesSql` et `buildTaxonMaillesGpkgSql` portaient
 * `'M10'` en dur, sans paramètre de grille. Un tenant dont la grille diffère — **et il en
 * existe un, Cap Biodiversité porte M2 peuplé et rattaché** — laissait donc
 * `territoireConfig` dire une chose et la carte de fiche en servir une autre.
 *
 * ⛔ **Et cette divergence ne rougit nulle part.** Les deux routes qui appellent ces
 * builders dégradent en `200 { features: [] }` quand la jointure ne trouve rien : le
 * symptôme est **une carte vide sur une fiche**, sans erreur, sans log, sans test rouge.
 * Un test de rendu ne le verrait pas non plus — il verrait une carte, simplement sans
 * mailles. La seule garde qui morde sur un site **NEUF** est statique.
 *
 * ## ⛔ Elle cherche le LITTÉRAL, pas l'import
 *
 * Inventorier une famille de sites par l'import qu'elle utilise **aujourd'hui** est
 * structurellement aveugle au site de **demain** : le dépôt a payé cette leçon en revue
 * adverse de BAS-1bis (l'inventaire des liens avait été établi par
 * `grep "from 'next/link'"`, et **deux fuites réelles vivaient dans son angle mort, suite
 * verte**), puis de nouveau en B11 (13 routes inventoriées là où il y en avait 15).
 *
 * ## Deux faux positifs qu'elle doit refuser, et ce n'est pas théorique
 *
 * 1. **Les chemins SVG.** Le dépôt écrit `d="M16,13 L8,13 M16,17 L8,17 M10,9 L8,9"` dans
 *    trois composants. Un motif qui chercherait `M10` n'importe où tirerait sur des icônes.
 *    ⇒ Le motif exige un littéral dont le contenu ENTIER est un code de grille.
 * 2. **Les commentaires.** Une garde qui tire sur la documentation de la règle qu'elle
 *    protège pousse à retirer la documentation (précédent `diagHarnaisVisiteur`).
 *    ⇒ Découpage par `stripComments`, le module **partagé** — ⛔ ne pas le ré-inliner :
 *    sept copies maison existaient, toutes aveugles à un marqueur vu DANS une chaîne, et
 *    le gardien d'INV-003 s'est retrouvé muet sur 89 lignes de code par ce chemin.
 *
 * ⚠️ Les `src/**​/__tests__/` sont hors scan, comme pour `especeComptable.test.ts` et le
 * rituel d'invariants : un test a le droit d'**asserter** le SQL produit, donc d'écrire le
 * code de grille attendu. C'est même souhaitable — `taxonStatsQueries.test.ts`,
 * `mailles.test.ts` et `gpkg.test.ts` assertent le littéral dans le SQL produit, et ils
 * sont ce qui prouve que le câblage rend bien la même requête qu'avant.
 */
import { describe, it, expect } from 'vitest'
import fs from 'fs'
import path from 'path'
import { stripComments } from '../../test/stripComments'
import {
  CODES_GRILLE_MAILLE,
  GRILLE_MAILLE_SERVIE,
  estCodeGrilleMaille,
  estGrilleMailleServie,
  sqlGrilleMailleServie,
} from '../grilleMailles'

const SRC = path.join(__dirname, '..', '..')

/** Le seul fichier autorisé à écrire un code de grille en clair : la source unique. */
const SOURCE_UNIQUE = path.join('lib', 'grilleMailles.ts')

/**
 * ⛔ Un littéral dont le contenu ENTIER est un code de grille — les trois quotes, parce que
 * le dépôt écrit du SQL dans des gabarits et qu'un `` `M10` `` est aussi facile à écrire
 * qu'un `'M10'`. Le `\1` (même quote en fermeture) est ce qui interdit à un chemin SVG
 * `"M16,13 … M10,9 L8,9"` de rougir : son contenu ne s'arrête pas au code.
 */
const MOTIF_LITTERAL = new RegExp(`(['"\`])M(?:10|20|50|1|2|5)\\1`)

/**
 * Valve — bornée à la LIGNE, jamais globale (même doctrine qu'`inv-none:` du rituel
 * invariants, et que les six valves déjà en place dans le dépôt). La raison est
 * **obligatoire** : c'est elle qui rend la décision relisible.
 */
const VALVE = /grille-maille-exempt\s*:\s*\S/

function fichiersSource(dir: string, acc: string[] = []): string[] {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name)
    if (e.isDirectory()) {
      if (e.name === '__tests__' || e.name === 'node_modules') continue
      fichiersSource(p, acc)
    } else if (/\.tsx?$/.test(e.name)) {
      acc.push(p)
    }
  }
  return acc
}

/**
 * Lignes de CODE (commentaires blanchis), numérotées, avec les valves relevées sur la
 * ligne BRUTE. ⚠️ `stripComments` préserve les sauts de ligne à l'identique : c'est ce qui
 * permet de rapporter un numéro juste — un décalage ferait accuser un innocent.
 */
function lignesDeCode(contenu: string): { lignes: { n: number; texte: string }[]; valves: Set<number> } {
  const valves = new Set<number>()
  contenu.split('\n').forEach((brute, i) => {
    if (VALVE.test(brute)) valves.add(i + 2) // la valve couvre la ligne SUIVANTE
  })
  const lignes = stripComments(contenu)
    .split('\n')
    .map((texte, i) => ({ n: i + 1, texte }))
    .filter(({ texte }) => texte.trim())
  return { lignes, valves }
}

describe("B13' · le noyau de la source unique", () => {
  it('énumère les six grilles de `ref_geo.bib_areas_types`', () => {
    expect([...CODES_GRILLE_MAILLE]).toEqual(['M1', 'M2', 'M5', 'M10', 'M20', 'M50'])
  })

  it('la grille servie est l’une des six', () => {
    expect(estCodeGrilleMaille(GRILLE_MAILLE_SERVIE)).toBe(true)
    expect(estGrilleMailleServie(GRILLE_MAILLE_SERVIE)).toBe(true)
  })

  it('reconnaît un code de grille, et refuse un code de territoire', () => {
    expect(estCodeGrilleMaille('M5')).toBe(true)
    // ⚠️ Les types de territoire vivent dans le MÊME `bib_areas_types` : un prédicat qui
    // les accepterait laisserait un `COM` passer pour une grille.
    expect(estCodeGrilleMaille('COM')).toBe(false)
    expect(estCodeGrilleMaille('EPCI')).toBe(false)
    expect(estCodeGrilleMaille('M100')).toBe(false)
    expect(estCodeGrilleMaille('m10')).toBe(false)
  })

  it('une grille NON servie n’est pas la grille servie, même si elle est connue', () => {
    const autre = CODES_GRILLE_MAILLE.find((c) => c !== GRILLE_MAILLE_SERVIE)!
    expect(estCodeGrilleMaille(autre)).toBe(true)
    expect(estGrilleMailleServie(autre)).toBe(false)
  })

  it('rend le fragment SQL que les deux builders portaient en dur', () => {
    expect(sqlGrilleMailleServie('g')).toBe(`g.area_type_code = '${GRILLE_MAILLE_SERVIE}'`)
  })

  it('refuse un alias qui n’est pas un identifiant, au lieu de le « réparer »', () => {
    // ⛔ Pas de nettoyage silencieux : un alias non identifiant est un défaut de
    // programmation, et le réparer transformerait une erreur bruyante en SQL douteux.
    expect(() => sqlGrilleMailleServie("g'; DROP TABLE x --")).toThrow()
    expect(() => sqlGrilleMailleServie('g', 'area_type_code; --')).toThrow()
  })
})

describe("B13' · AC12 — garde statique : aucun code de grille en clair hors de la source unique", () => {
  it('aucun fichier de `src/**` ne réécrit un code de grille', () => {
    const fautes: string[] = []
    for (const f of fichiersSource(SRC)) {
      if (f.endsWith(SOURCE_UNIQUE)) continue // le seul autorisé à décider
      const { lignes, valves } = lignesDeCode(fs.readFileSync(f, 'utf8'))
      for (const { n, texte } of lignes) {
        if (MOTIF_LITTERAL.test(texte) && !valves.has(n)) {
          fautes.push(`${path.relative(SRC, f)}:${n} → ${texte.trim()}`)
        }
      }
    }
    expect(
      fautes,
      `Un code de grille écrit en clair rend une carte VIDE sur un tenant dont la grille ` +
        `diffère — sans erreur, sans log et sans test rouge (les deux routes de mailles ` +
        `dégradent en 200 features=[]). Passer par GRILLE_MAILLE_SERVIE / ` +
        `sqlGrilleMailleServie() de src/lib/grilleMailles.ts, ou motiver la ligne avec ` +
        `\`grille-maille-exempt: <raison>\` :\n` +
        fautes.join('\n')
    ).toEqual([])
  })

  /**
   * ⛔ **Anti-tautologie.** Trois gardes du lot B ne pouvaient pas rougir, relevé en revue
   * de B1 — c'est de là que vient AC13. Cette assertion rejoue les trois formes exactes
   * que le dépôt portait avant B13', et exige que le motif les voie.
   */
  it.each([
    ["l'entrée de `TERRITOIRE_CONFIG` (site 1)", "  mailles: { areaTypeCode: 'M10', maxZonesForSearch: 0 },"],
    ['le JOIN de `buildTaxonMaillesSql` (site 2)', "     AND g.area_type_code = 'M10'"],
    ['le JOIN de `buildTaxonMaillesGpkgSql` (site 3)', "     AND g.area_type_code = 'M10'"],
    ['une grille AUTRE que celle servie', "     AND g.area_type_code = 'M2'"],
    ['la même valeur en gabarit', 'const g = `M10`'],
    ['la même valeur en quote double', 'const g = "M50"'],
  ])('la garde saurait voir %s', (_libelle, ligne) => {
    const { lignes } = lignesDeCode(`${ligne}\n`)
    expect(lignes.some(({ texte }) => MOTIF_LITTERAL.test(texte))).toBe(true)
  })

  /**
   * ⛔ **Les deux faux positifs, et le premier est réel** : trois composants du dépôt
   * écrivent `M10,9` dans un attribut `d` de `<path>`. Une garde qui tirerait dessus
   * serait désactivée le jour même.
   */
  it.each([
    ['un chemin SVG qui contient `M10,9`', '<path d="M16,13 L8,13 M16,17 L8,17 M10,9 L8,9" />'],
    ['un chemin SVG qui commence par `M10`', '<path d="M10 2 L20 12" />'],
    ['un commentaire qui cite le motif', "// avant B13' : AND g.area_type_code = 'M10'"],
    ['un bloc de doc qui cite le motif', "/**\n * JOIN geom_simplified sur `area_type_code = 'M10'`\n */"],
    ['un code de territoire homographe', "areaTypeCode: 'COM',"],
  ])('la garde ne tire PAS sur %s', (_libelle, ligne) => {
    const { lignes } = lignesDeCode(`${ligne}\n`)
    expect(lignes.some(({ texte }) => MOTIF_LITTERAL.test(texte))).toBe(false)
  })

  it('la valve couvre la ligne suivante, et elle seule', () => {
    const { valves } = lignesDeCode(
      '// grille-maille-exempt: fixture de test de migration, pas un site de service\n' +
        "const a = 'M10'\n" +
        "const b = 'M10'\n"
    )
    expect(valves.has(2)).toBe(true) // la ligne couverte
    expect(valves.has(3)).toBe(false) // la suivante ne l'est pas
  })

  /**
   * ⛔ **La garde doit chercher le littéral, pas l'import** (D7). Sans cette assertion,
   * quelqu'un pourrait « simplifier » la garde en vérifiant que les trois fichiers
   * importent le module : elle resterait verte pendant qu'un QUATRIÈME site, écrit demain
   * et n'important rien, réintroduirait la valeur en dur.
   */
  it('ne se contente pas de l’import : un fichier qui importe ET réécrit le littéral rougit', () => {
    const { lignes } = lignesDeCode(
      "import { GRILLE_MAILLE_SERVIE } from '@/lib/grilleMailles'\n" +
        "const sql = `AND g.area_type_code = 'M10'`\n"
    )
    expect(lignes.some(({ texte }) => MOTIF_LITTERAL.test(texte))).toBe(true)
  })
})

describe("B13' · AC11 — les trois sites TypeScript du §F6 consomment la source unique", () => {
  const LIB = path.join(SRC, 'lib')

  it('`territoireConfig.ts` (site 1) lit la constante', () => {
    const code = stripComments(fs.readFileSync(path.join(LIB, 'territoireConfig.ts'), 'utf8'))
    expect(code).toMatch(/from '\.\/grilleMailles'/)
    expect(code).toMatch(/areaTypeCode:\s*GRILLE_MAILLE_SERVIE/)
  })

  it('`taxonStatsQueries.ts` (sites 2 et 3) lisent le fragment, tous les deux', () => {
    const code = stripComments(fs.readFileSync(path.join(LIB, 'taxonStatsQueries.ts'), 'utf8'))
    expect(code).toMatch(/from '\.\/grilleMailles'/)
    // ⛔ **DEUX** occurrences, pas « au moins une » : les deux builders sont frères et la
    // parité carte ↔ GeoPackage est ce qui les lie. Câbler l'un et pas l'autre rendrait un
    // export qui ne reflète plus la carte — et ne casserait rien de visible.
    expect(code.match(/sqlGrilleMailleServie\(/g) ?? []).toHaveLength(2)
  })
})

describe("B13' · AC14 — les deux scripts SQL portent le renvoi vers la source unique", () => {
  const SCRIPTS = path.join(SRC, '..', 'scripts')

  it.each([
    ['create_web_mv_mailles.sql'],
    ['create_web_mv_geom_simplified.sql'],
    // backlog-comptage-obs-distinctes-2-accueil : troisième site, CASE bat.type_code sur
    // 'M10' dans le CTE obs_distinctes de home_global_stats.
    ['create_web_mv_home_aggregates.sql'],
    // backlog-zones-vides-3-autres-types : contours et `touche_commune` de la grille servie.
    ['create_web_zones_referentiel.sql'],
  ])('%s renvoie vers `src/lib/grilleMailles.ts`', (fichier) => {
    // ⚠️ Ces scripts ne sont pas du TypeScript : ils ne PEUVENT pas lire le module. Le
    // renvoi en commentaire est la seule chose qu'un `psql` puisse offrir, et c'est ce qui
    // rend la divergence lisible à qui édite le SQL.
    expect(fs.readFileSync(path.join(SCRIPTS, fichier), 'utf8')).toContain('src/lib/grilleMailles.ts')
  })
})

describe('backlog-zones-vides-3-autres-types · le script des contours recopie la grille servie', () => {
  it('`create_web_zones_referentiel.sql` ne cite, hors commentaires, que la grille servie', () => {
    const sql = fs.readFileSync(path.join(SRC, '..', 'scripts', 'create_web_zones_referentiel.sql'), 'utf8')
      .split('\n').filter((l) => !l.trim().startsWith('--')).join('\n')
    const codes = new Set(sql.match(/'M\d+'/g) ?? [])
    // Le script ne peut pas lire le module : ce test fait échouer toute divergence, au lieu
    // de laisser `touche_commune` à NULL et de cacher toutes les mailles vides en silence.
    expect([...codes]).toEqual([`'${GRILLE_MAILLE_SERVIE}'`])
  })
})
