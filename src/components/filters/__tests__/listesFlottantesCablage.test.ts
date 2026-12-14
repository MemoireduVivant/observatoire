// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story `backlog-smartphone-5` (D7, D8, AC5) — **GARDE STATIQUE : une liste qui flotte n'a pas sa
 * place dans une feuille plein écran.**
 *
 * ## Le mode d'échec, écrit une fois pour ne plus le redécouvrir
 *
 * **Un sélecteur ajouté demain ne casse rien.** Il ouvre sa liste, portalisée sur `document.body`
 * en `position: fixed`, à une position calculée sur `window.innerHeight` ; les tests passent, le
 * build passe. Sur un iPhone, dans une feuille plein écran, la liste se peint là où le clavier
 * vient de se poser (la capture « Per » du PDF « Améliorations smartphone », point 6). Rien ne
 * rougit : il faut un téléphone et un doigt pour le voir.
 *
 * ⇒ Squelette de `src/lib/__tests__/previewFetchCablage.test.ts` : découverte automatique, valve
 * nommée, contrôle anti-vide, contrôle anti-tautologie.
 *
 * ## Trois rideaux
 *
 * | Rideau | Ce qu'il scanne |
 * |---|---|
 * | R1 | l'attribut JSX `role="listbox"` |
 * | R2 | l'attribut JSX `aria-haspopup="listbox"` |
 * | R3 | un fichier qui appelle `createPortal(` ET pose `position: 'fixed'` (une liste construite sans rôle reste une liste) |
 *
 * ⚠️ R1 et R2 visent l'ATTRIBUT (précédé d'un blanc, suivi d'une fin d'attribut), jamais une
 * sous-chaîne : `FiltresOverlay.tsx` écrit `'[role="listbox"], …'` dans une chaîne passée à
 * `closest()`, et ce n'est pas une liste.
 *
 * ## Le verdict
 *
 * Chaque fichier touché par un rideau figure au REGISTRE avec le verdict `ecran-de-choix` : il
 * appelle `useEcranSuivant(` (il rend un écran de choix dans une feuille), ou il nomme les parents
 * qui le font. Sinon, la ligne porte la valve `liste-flottante-exempt: <raison>`, sur la ligne ou
 * dans le commentaire qui la précède immédiatement. ⛔ Jamais en tête de fichier : une valve de
 * fichier exempterait aussi ce qu'on y ajoutera demain.
 */
import { describe, it, expect } from 'vitest'
import fs from 'node:fs'
import path from 'node:path'
import { stripComments } from '@/test/stripComments'

const SRC = path.resolve(__dirname, '..', '..', '..')
const VALVE = /liste-flottante-exempt:/
const APPEL_ECRAN = /\buseEcranSuivant\s*\(/

const R1 = /\srole=(?:"listbox"|'listbox'|\{\s*['"]listbox['"]\s*\})(?=[\s>/])/g
const R2 = /\saria-haspopup=(?:"listbox"|'listbox'|\{\s*['"]listbox['"]\s*\})(?=[\s>/])/g
const R3_PORTAIL = /\bcreatePortal\s*\(/g
// ⚠️ `styleDePosition(` aussi : depuis la story backlog-smartphone-6, les listes flottantes posent leur
// `position: 'fixed'` par ce style partagé (`positionListeFlottante.ts`) et le littéral a quitté leurs
// fichiers. Sans cette alternative, R3 devenait aveugle aux quatre listes du dépôt.
const R3_FIXE = /position:\s*['"]fixed['"]|\bstyleDePosition\s*\(/

type Rideau = 'R1' | 'R2' | 'R3'

interface EntreeRegistre {
  verdict: 'ecran-de-choix'
  /** Les parents qui appellent `useEcranSuivant(` à sa place. Absent : le fichier lui-même. */
  parents?: string[]
  raison: string
}

/**
 * LE REGISTRE (D8). Chemins relatifs à `src/`. Toute découverte absente d'ici, sans valve, rougit ;
 * toute entrée qu'aucun rideau ne découvre rougit aussi (registre périmé).
 */
const REGISTRE: Record<string, EntreeRegistre> = {
  'components/ChoroplethTaxoSearch.tsx': { verdict: 'ecran-de-choix', raison: 'filtre du choroplèthe, menu Territoire (backlog-smartphone-5)' },
  'components/SpeciesAutocomplete.tsx': { verdict: 'ecran-de-choix', raison: 'recherche d’espèce, feuille de filtres du territoire' },
  'components/RechercheTaxonUnifiee.tsx': { verdict: 'ecran-de-choix', raison: 'champ unifié, feuille de filtres et menu Espèce' },
  'components/CustomSelect.tsx': { verdict: 'ecran-de-choix', raison: 'menus des feuilles de filtres, Fonds de plan' },
  'components/fiche-taxon/TerritoireTypeahead.tsx': { verdict: 'ecran-de-choix', raison: 'territoire des fiches' },
  'components/filters/EcranDeChoix.tsx': { verdict: 'ecran-de-choix', raison: 'l’écran de choix lui-même (backlog-smartphone-4)' },
  'components/especes/ChampRangSuggestions.tsx': {
    verdict: 'ecran-de-choix',
    parents: [
      'components/especes/FiltresTaxoDropdowns.tsx',
      'components/especes/FiltresStatutsEspeces.tsx',
      'components/especes/FiltresObservationEspeces.tsx',
    ],
    raison: 'converti par la story 4 : ses parents rendent une ligne dans une feuille ; reste en flux dans `FiltresOverlay` (grand gabarit)',
  },
}

interface Occurrence {
  fichier: string
  ligne: number
  rideau: Rideau
  valve: boolean
}

function fichiersTs(dir: string, acc: string[] = []): string[] {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name)
    if (e.isDirectory()) {
      if (e.name === '__tests__' || e.name === 'node_modules') continue
      fichiersTs(p, acc)
    } else if (/\.tsx?$/.test(e.name) && !/\.(test|spec)\.tsx?$/.test(e.name)) acc.push(p)
  }
  return acc
}

const ligneDe = (src: string, index: number) => src.slice(0, index).split('\n').length

/**
 * Les lignes de commentaire **contiguës** immédiatement au-dessus de `index` (0-basé). Un bloc
 * `/* … *\/` dont la dernière ligne précède l'occurrence est remonté jusqu'à son ouverture, même
 * quand ses lignes de continuation ne commencent pas par `*` (commentaire entre deux attributs
 * JSX, la forme du dépôt). Une ligne de code entre le commentaire et l'occurrence coupe la valve.
 */
function commentaireAttenant(lignes: string[], index: number): string[] {
  const out: string[] = []
  let i = index - 1
  while (i >= 0) {
    if (/\*\/\s*\}?\s*$/.test(lignes[i])) {
      // Fin d'un bloc : remonter jusqu'à sa ligne d'ouverture.
      let j = i
      while (j >= 0 && !lignes[j].includes('/*')) j--
      if (j < 0) break
      out.unshift(...lignes.slice(j, i + 1))
      i = j - 1
    } else if (/^\s*(\/\/|\*|\/\*|\{\/\*)/.test(lignes[i])) {
      out.unshift(lignes[i])
      i--
    } else break
  }
  return out
}

/** Les occurrences des trois rideaux dans une source (pur : testable sur un texte fabriqué). */
function scanner(fichier: string, brut: string): Occurrence[] {
  const lignesBrutes = brut.split('\n')
  const propre = stripComments(brut)
  const valveDe = (ligne: number) =>
    VALVE.test([...commentaireAttenant(lignesBrutes, ligne - 1), lignesBrutes[ligne - 1]].join('\n'))
  const out: Occurrence[] = []
  for (const [rideau, motif] of [['R1', R1], ['R2', R2]] as const) {
    for (const m of propre.matchAll(new RegExp(motif.source, 'g'))) {
      const ligne = ligneDe(propre, m.index! + 1)
      out.push({ fichier, ligne, rideau, valve: valveDe(ligne) })
    }
  }
  if (R3_FIXE.test(propre)) {
    for (const m of propre.matchAll(new RegExp(R3_PORTAIL.source, 'g'))) {
      const ligne = ligneDe(propre, m.index!)
      out.push({ fichier, ligne, rideau: 'R3', valve: valveDe(ligne) })
    }
  }
  return out
}

/** Le verdict d'une occurrence : `null` si elle est en règle, la raison du refus sinon. */
function refus(o: Occurrence, registre: Record<string, EntreeRegistre>, lire: (f: string) => string | null): string | null {
  if (o.valve) return null
  const entree = registre[o.fichier]
  if (!entree) return 'ni au registre, ni valve `liste-flottante-exempt:`'
  const porteurs = entree.parents ?? [o.fichier]
  const sansAppel = porteurs.filter((f) => {
    const src = lire(f)
    return src === null || !APPEL_ECRAN.test(stripComments(src))
  })
  return sansAppel.length ? `verdict « ecran-de-choix » sans \`useEcranSuivant(\` dans : ${sansAppel.join(', ')}` : null
}

const lireSrc = (rel: string) => {
  const f = path.join(SRC, rel)
  return fs.existsSync(f) ? fs.readFileSync(f, 'utf8') : null
}

function decouvertes(): Occurrence[] {
  const out: Occurrence[] = []
  for (const f of fichiersTs(SRC)) {
    const rel = path.relative(SRC, f).split(path.sep).join('/')
    if (rel.startsWith('app/admin/')) continue
    out.push(...scanner(rel, fs.readFileSync(f, 'utf8')))
  }
  return out
}

describe('backlog-smartphone-5 / AC5 — aucune liste flottante sans verdict', () => {
  const toutes = decouvertes()

  it('chaque liste découverte est convertie (`ecran-de-choix`) ou classée (valve sur la ligne)', () => {
    const fautifs = toutes
      .map((o) => ({ o, r: refus(o, REGISTRE, lireSrc) }))
      .filter((x) => x.r !== null)
      .map(({ o, r }) => `${o.fichier}:${o.ligne} [${o.rideau}] ${r}`)
    expect(
      fautifs,
      'Ces listes peuvent flotter dans une feuille plein écran :\n  ' +
        fautifs.join('\n  ') +
        '\n→ exposer la source par un hook (`SourceChoix`), rendre `LigneDeChoix` quand `useEcranSuivant()` ' +
        'n’est pas `null`, et inscrire le fichier au REGISTRE ; ou poser `liste-flottante-exempt: <raison>` ' +
        'sur la ligne (jamais en tête de fichier).\n' +
        '⚠️ Échec MUET : sur iPhone, la liste se peint sous le clavier (capture « Per »).',
    ).toEqual([])
  })

  it('le registre n’a pas d’entrée périmée (chaque fichier inscrit est encore découvert)', () => {
    const vus = new Set(toutes.map((o) => o.fichier))
    expect(Object.keys(REGISTRE).filter((f) => !vus.has(f))).toEqual([])
  })

  it('anti-vide : la garde voit bien les listes du dépôt, et le registre n’est pas vide', () => {
    // ⚠️ Occurrences SCANNÉES (valves comprises), jamais les violations.
    expect(toutes.length).toBeGreaterThanOrEqual(12)
    expect(new Set(toutes.map((o) => o.fichier)).size).toBeGreaterThanOrEqual(9)
    expect(Object.keys(REGISTRE).length).toBeGreaterThanOrEqual(7)
    // Les trois rideaux mordent chacun sur quelque chose aujourd'hui.
    for (const r of ['R1', 'R2', 'R3'] as const) expect(toutes.some((o) => o.rideau === r), r).toBe(true)
  })

  it('les deux listes classées hors périmètre (D8) le sont par leur valve, pas par le registre', () => {
    const classees = toutes.filter((o) => o.valve).map((o) => o.fichier)
    expect(classees).toEqual(expect.arrayContaining(['components/Sidebar.tsx', 'components/TerritoireSelector.tsx']))
  })
})

describe('backlog-smartphone-5 / AC5 — contrôles anti-tautologie', () => {
  const lireFaux = (sources: Record<string, string>) => (f: string) => sources[f] ?? null

  it('un fichier NEUF qui rend `role="listbox"` sans verdict rougit', () => {
    const src = "export function Nouveau() {\n  return <ul role=\"listbox\" aria-label=\"x\">{null}</ul>\n}\n"
    const occ = scanner('components/Nouveau.tsx', src)
    expect(occ).toHaveLength(1)
    expect(refus(occ[0], REGISTRE, lireFaux({ 'components/Nouveau.tsx': src }))).toMatch(/ni au registre/)
  })

  it('un fichier inscrit mais qui n’appelle pas `useEcranSuivant(` rougit (le verdict ne se décrète pas)', () => {
    const src = "export function Faux() {\n  return <ul role=\"listbox\">{null}</ul>\n}\n"
    const registre = { 'components/Faux.tsx': { verdict: 'ecran-de-choix' as const, raison: 'test' } }
    const occ = scanner('components/Faux.tsx', src)
    expect(refus(occ[0], registre, lireFaux({ 'components/Faux.tsx': src }))).toMatch(/sans `useEcranSuivant\(`/)
    const converti = 'const f = useEcranSuivant()\n' + src
    expect(refus(scanner('components/Faux.tsx', converti)[0], registre, lireFaux({ 'components/Faux.tsx': converti }))).toBeNull()
  })

  it('⛔ la valve EN TÊTE DE FICHIER n’exempte rien ; sur la ligne ou juste au-dessus, si', () => {
    const enTete = "// liste-flottante-exempt: fichier entier\nconst a = 1\nexport const X = () => <ul role=\"listbox\" />\n"
    expect(scanner('components/X.tsx', enTete)[0].valve).toBe(false)
    const auDessus = "const a = 1\n// liste-flottante-exempt: raison\nexport const X = () => <ul role=\"listbox\" />\n"
    expect(scanner('components/X.tsx', auDessus)[0].valve).toBe(true)
    const blocJsx = "<div\n  id={x}\n  /* liste-flottante-exempt: liste en place\n     dans sa carte */\n  role=\"listbox\"\n/>\n"
    expect(scanner('components/X.tsx', blocJsx)[0].valve).toBe(true)
    const coupe = "/* liste-flottante-exempt: raison */\nconst a = 1\nexport const X = () => <ul role=\"listbox\" />\n"
    expect(scanner('components/X.tsx', coupe)[0].valve).toBe(false)
    const surLaLigne = "export const X = () => <ul role=\"listbox\" /> // liste-flottante-exempt: raison\n"
    expect(scanner('components/X.tsx', surLaLigne)[0].valve).toBe(true)
  })

  it('R1 vise l’attribut, pas une sous-chaîne (le `closest()` de `FiltresOverlay`), ni un commentaire', () => {
    expect(scanner('a.tsx', "if (t.closest('[role=\"listbox\"], [data-x]')) return")).toEqual([])
    expect(scanner('a.tsx', '// Pourquoi PAS `role="listbox"` ici\nconst a = 1')).toEqual([])
    expect(scanner('a.tsx', '<div role={"listbox"} />')).toHaveLength(1)
    expect(scanner('a.tsx', '<button aria-haspopup="listbox" />')).toHaveLength(1)
    // `aria-haspopup="dialog"` (déclencheur de feuille) n'est pas une liste.
    expect(scanner('a.tsx', '<button aria-haspopup="dialog" />')).toEqual([])
  })

  it('R3 : un portail en `position: fixed` est une liste, même sans rôle ; un portail sans `fixed` non', () => {
    const liste = "const el = <div style={{ position: 'fixed', top: 0 }} />\nreturn createPortal(el, document.body)\n"
    expect(scanner('a.tsx', liste).map((o) => o.rideau)).toEqual(['R3'])
    expect(scanner('a.tsx', "return createPortal(<div className=\"fixed inset-0\" />, document.body)")).toEqual([])
    // Le style partagé des listes flottantes (backlog-smartphone-6) les garde sous R3.
    expect(scanner('a.tsx', 'return createPortal(<div style={styleDePosition(p)} />, document.body)').map((o) => o.rideau)).toEqual(['R3'])
  })
})
