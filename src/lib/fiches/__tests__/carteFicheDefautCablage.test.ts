// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story `backlog-perf-mailles-defaut-fiche` (B10) — GARDE STATIQUE du défaut de carte,
 * **contrat ÉLARGI aux DEUX MONDES** par `backlog-perf-carte-mailles-territoire` (B12b, D2).
 *
 * ## ⛔ L'énoncé a CHANGÉ, et le nouveau est PLUS FORT que l'ancien
 *
 * > **Chaque monde déclare son défaut de carte à UN SEUL endroit, et aucun troisième site n'en
 * > déclare.**
 *
 * B10 pouvait écrire « le monde territoire n'a ni bascule ni route mailles ». **B12b a rendu
 * cette phrase fausse** : le territoire a désormais une vue de répartition, sur trois types. Deux
 * issues s'offraient, et une seule est acceptable.
 *
 * - ⛔ **La valve** (`carte-defaut-exempt:`) : trois caractères, bornés à la ligne, et le lot
 *   perdait « son gardien le plus discret » pour une commodité. **AC13 l'interdit nommément**, et
 *   aucune n'a été posée par B12b.
 * - ✅ **L'élargissement du contrat** : deux modules de défaut au lieu d'un, une garde qui les
 *   connaît **tous les deux** et continue d'interdire le troisième.
 *
 * AC23 — **un seul site de déclaration PAR MONDE** : aucun littéral `'points'` / `'mailles'` en
 * position de VALEUR DE DÉFAUT ailleurs que dans les deux modules de {@link MODULES_DEFAUT}.
 *
 * AC24 — **les trois zones territoire restent INTERDITES** : ni `src/components/carte/**`, ni
 * `src/hooks/useObsMapData.ts`, ni `src/app/api/territoires/**` ne portent un défaut.
 * ⛔ Le risque que B10 nommait « le plus discret du lot » n'a pas disparu, il s'est **déplacé** :
 * avec deux défauts qui existent vraiment, une fusion — ou une troisième déclaration glissée dans
 * un composant — ne casserait toujours AUCUN test, et désaccorderait silencieusement deux
 * surfaces. L'homonymie reste entière : `type === 'mailles'` est un TYPE DE TERRITOIRE,
 * `mode === 'mailles'` une REPRÉSENTATION, et les deux cohabitent dans les mêmes fichiers.
 *
 * Valve : `carte-defaut-exempt: <raison>` — **bornée à la ligne**, patron de
 * `especeComptable.test.ts` (`espece-key-exempt`) et `perimetreRegnesCablage.test.ts`.
 *
 * ⚠️ Pourquoi STATIQUE et non comportemental : un second défaut ajouté demain ne casse rien
 * de visible. Il rend simplement deux surfaces désaccordées — l'une s'ouvre en répartition,
 * l'autre en observations détaillées — et la story se dissout sans qu'une suite rougisse.
 *
 * ⚠️ Anti-tautologie (patron `lrSelectionSourceUnique.test.ts`) : le détecteur est lui-même
 * mis à l'épreuve, sur des silhouettes fautives ET sur des silhouettes légitimes. Une garde
 * qui ne mord sur rien est verte pour la même raison qu'une garde qui protège.
 */
import { describe, it, expect } from 'vitest'
import fs from 'fs'
import path from 'path'
import { stripComments } from '@/test/stripComments'

const RACINE_SRC = path.join(__dirname, '..', '..', '..')
const VALVE = /carte-defaut-exempt:/
/**
 * **Les DEUX seuls fichiers autorisés à déclarer un défaut de carte** (AC04 de B10, AC04 de
 * B12b), un par monde.
 *
 * ⛔ Chacun porte la réponse à une question DIFFÉRENTE, et c'est pourquoi il y en a deux et non
 * une constante partagée : la fiche a un défaut **scalaire** (toutes les espèces s'ouvrent
 * pareil), le territoire un défaut **par type de territoire** (mesuré par B13' : la grille M10
 * ne ment que sur `EPCI`/`PNR`/`RNN`, et servirait un pictogramme à 98,5 % des zones).
 *
 * ⛔ **Un TROISIÈME reste interdit**, et c'est tout l'objet de cette garde.
 */
const MODULES_DEFAUT = [
  path.join('lib', 'fiches', 'carteFicheDefaut.ts'),
  path.join('lib', 'carteTerritoireDefaut.ts'),
]

/**
 * Les quatre silhouettes d'un DÉFAUT de mode carte.
 *
 * ⛔ Le lookbehind `(?<![=!<>])` du motif `affectation` n'est pas du zèle : sans lui,
 * `raw === 'points'` (la whitelist d'URL de `page.tsx`, parfaitement légitime) est compté
 * comme un défaut, et la garde devient un générateur de valves — donc un bruit qu'on
 * apprend à désarmer, c'est-à-dire l'inverse d'un gardien.
 */
const MOTIFS: { nom: string; re: RegExp }[] = [
  { nom: 'coalescence', re: /\?\?\s*['"](?:points|mailles)['"]/ },
  { nom: 'ou-logique', re: /\|\|\s*['"](?:points|mailles)['"]/ },
  { nom: 'useState', re: /useState[^(]*\([^)]*['"](?:points|mailles)['"]/ },
  { nom: 'affectation', re: /(?<![=!<>])=\s*['"](?:points|mailles)['"]/ },
  /**
   * ⛔ **La silhouette qui manquait, et c'était la plus probable de toutes** (revue adverse du
   * 2026-09-15). Le défaut réellement écrit dans le dépôt est un TERNAIRE
   * (`maillesOnly ? 'mailles' : …`, `EspeceMap.tsx`), et la garde ne le voyait pas : un second
   * défaut copié sur la forme du premier passait, un ternaire posé dans
   * `src/components/carte/**` ou `useObsMapData.ts` — la fuite territoire classée risque HAUT
   * par la story — passait aussi. Pire, la valve `carte-defaut-exempt` posée en production
   * était alors **décorative** : elle neutralisait une détection qui n'avait jamais lieu, et
   * donnait à lire que la forme ternaire était couverte.
   *
   * ⚠️ Le littéral doit être la VALEUR d'une branche, pas l'opérande d'une comparaison :
   * `mode === 'mailles' ? a : b` est parfaitement légitime et ne doit pas mordre. D'où les deux
   * moitiés du ternaire prises séparément, et l'exclusion du `?:` d'une propriété optionnelle
   * typée (`urlMap?: 'points' | 'mailles'`) comme des unions de types.
   */
  { nom: 'ternaire-alors', re: /\?\s*['"](?:points|mailles)['"]/ },
  { nom: 'ternaire-sinon', re: /(?<!\?):\s*['"](?:points|mailles)['"](?!\s*\|)/ },
]

/** Une union de types (`type X = 'points' | 'mailles'`) déclare une FORME, pas un défaut. */
const DECLARATION_DE_TYPE = /^\s*(?:export\s+)?type\s+\w+\s*=/

/**
 * Un ternaire dont la CONDITION compare le mode courant est une **bascule**, pas un défaut :
 * `mode === 'points' ? 'mailles' : 'points'` inverse ce que le visiteur regarde, il ne déclare
 * pas ce que la carte montre à l'ouverture. Sans cette exclusion, les deux motifs ternaires
 * accusent la ligne la plus normale du composant — et une garde qui accuse un innocent est une
 * garde qu'on désarme.
 *
 * ⚠️ Volontairement étroit : la comparaison doit porter sur un littéral `points`/`mailles`.
 * Une fuite réelle (`const m = estTerritoire ? 'mailles' : 'points'`) n'en porte aucune et
 * reste détectée.
 */
const EST_BASCULE = /[=!]==\s*['"](?:points|mailles)['"]/

function estUnDefaut(ligne: string): string | null {
  if (DECLARATION_DE_TYPE.test(ligne)) return null
  const bascule = EST_BASCULE.test(ligne)
  for (const m of MOTIFS) {
    if (bascule && m.nom.startsWith('ternaire')) continue
    if (m.re.test(ligne)) return m.nom
  }
  return null
}

function fichiersTs(dir: string, acc: string[] = []): string[] {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name)
    if (e.isDirectory()) {
      if (e.name === '__tests__' || e.name === 'node_modules') continue
      fichiersTs(p, acc)
    } else if (/\.tsx?$/.test(e.name)) acc.push(p)
  }
  return acc
}

interface Site {
  fichier: string
  ligne: number
  motif: string
  texte: string
}

/**
 * Les lignes d'un fichier, **commentaires découpés** et **recollées par deux** quand la
 * première se termine sur un opérateur ouvrant.
 *
 * Deux angles morts fermés d'un coup, tous deux déjà payés par ce dépôt :
 *
 * 1. ⛔ **Les commentaires étaient scannés** — `stripComments` (module partagé, leçon d'INV-003
 *    et d'INV-007) les remplace par des espaces en préservant les sauts de ligne, si bien que
 *    les numéros rapportés et la lecture de la valve sur la ligne BRUTE restent exacts. Sans
 *    lui, la prose de ce dépôt — qui cite abondamment le code qu'elle interdit — produisait des
 *    faux positifs, c'est-à-dire un bruit qu'on apprend à désarmer : l'inverse d'un gardien.
 * 2. ⛔ **Le style multi-ligne de Prettier passait.** `useState<Mode>(⏎  'points'⏎)` et
 *    `const defaut =⏎  'points'` n'étaient vus par aucun motif. Le dépôt a DÉJÀ payé cette
 *    faute exacte (garde de câblage de `statutsPreferenceCablage` : elle comptait les virgules,
 *    et le style majoritaire du dépôt lui échappait). Ne pas la rejouer une troisième fois.
 *    ⚠️ La fenêtre ne se referme que sur un opérateur OUVRANT en fin de ligne : recoller deux
 *    lignes au hasard fabriquerait des motifs qui n'existent nulle part.
 */
const FIN_OUVRANTE = /(?:[([{=,?:]|\?\?|\|\|)\s*$/

function lignesScannables(fichier: string): string[] {
  const brutes = stripComments(fs.readFileSync(fichier, 'utf8')).split('\n')
  return brutes.map((l, i) =>
    FIN_OUVRANTE.test(l) && i + 1 < brutes.length ? `${l} ${brutes[i + 1].trim()}` : l,
  )
}

function sitesDeDefaut(racine: string): Site[] {
  const out: Site[] = []
  for (const f of fichiersTs(racine)) {
    // ⚠️ La VALVE se lit sur la ligne BRUTE (elle vit dans un commentaire, que le découpage
    // vient justement d'effacer), le MOTIF sur la ligne scannable. Deux sources, une seule
    // numérotation — `stripComments` garantit l'alignement.
    const brutes = fs.readFileSync(f, 'utf8').split('\n')
    lignesScannables(f).forEach((l, i) => {
      const motif = estUnDefaut(l)
      if (motif === null) return
      // La valve couvre la ligne du motif ET celle qui lui a été recollée : une déclaration
      // multi-ligne ne peut pas porter sa raison deux fois.
      if (VALVE.test(brutes[i] ?? '') || VALVE.test(brutes[i + 1] ?? '')) return
      out.push({
        fichier: path.relative(RACINE_SRC, f),
        ligne: i + 1,
        motif,
        texte: (brutes[i] ?? l).trim(),
      })
    })
  }
  return out
}

describe('AC23 — un seul défaut de carte PAR MONDE dans tout le dépôt', () => {
  it('aucun littéral de défaut `points`/`mailles` hors des deux modules dédiés', () => {
    const horsModule = sitesDeDefaut(RACINE_SRC).filter((s) => !MODULES_DEFAUT.includes(s.fichier))
    expect(
      horsModule.map((s) => `${s.fichier}:${s.ligne} [${s.motif}] ${s.texte}`),
      'un TROISIÈME défaut de carte est apparu : le consolider dans le module de SON monde ' +
        `(${MODULES_DEFAUT.join(' ou ')}), ou justifier la ligne par ` +
        '`carte-defaut-exempt: <raison>`',
    ).toEqual([])
  })

  it('les deux modules déclarent bien LEUR défaut (la garde ne protège pas du vide)', () => {
    // ⛔ Sans cette moitié, la garde resterait verte le jour où un module de défaut serait vidé de
    // sa substance : elle ne prouverait plus que l'ABSENCE de déclaration ailleurs, ce qui est
    // trivialement vrai d'un dépôt qui ne déclare rien nulle part.
    const fiche = fs.readFileSync(path.join(RACINE_SRC, MODULES_DEFAUT[0]), 'utf8')
    expect(fiche).toMatch(/export const CARTE_FICHE_DEFAUT/)

    const territoire = fs.readFileSync(path.join(RACINE_SRC, MODULES_DEFAUT[1]), 'utf8')
    // ⚠️ Le territoire déclare une FONCTION et non une constante : son défaut dépend du type de
    // territoire. Exiger ici `export const CARTE_TERRITOIRE_DEFAUT` par symétrie aurait figé une
    // forme que le produit ne veut pas — c'est le Record générique que la décision de B12b écarte.
    expect(territoire).toMatch(/export function carteTerritoireDefaut/)
    expect(territoire).toMatch(/export const TYPES_CARTE_MAILLES/)

    // ⚠️ `fichierModule` et non `module` : ce dernier est une variable réservée du bundler, et
    // `@next/next/no-assign-module-variable` fait échouer le BUILD — pas les tests. Un nom
    // innocent qui casse la production, découvert au premier `npm run build`.
    for (const fichierModule of MODULES_DEFAUT) {
      expect(
        sitesDeDefaut(RACINE_SRC).filter((s) => s.fichier === fichierModule).length,
        `${fichierModule} ne déclare plus aucun défaut`,
      ).toBeGreaterThanOrEqual(1)
    }
  })
})

describe('AC24 — aucune des trois zones territoire ne déclare de défaut', () => {
  const ZONES_TERRITOIRE = [
    path.join('components', 'carte'),
    path.join('hooks', 'useObsMapData.ts'),
    path.join('app', 'api', 'territoires'),
  ]

  /**
   * ⛔ **Ce bloc lisait les lignes BRUTES, et c'était un défaut dans les DEUX sens** (AC14 de
   * B12b) — il lui manquait ce dont le bloc AC23 disposait depuis sa revue adverse :
   *
   * 1. **Sans `stripComments`, la PROSE accuse.** Ces zones sont précisément celles où B12b écrit
   *    le plus de commentaires, et le dépôt y cite abondamment le code qu'il interdit. Une phrase
   *    expliquant pourquoi un défaut ne doit pas s'y trouver **faisait rougir la garde** — un faux
   *    positif est bruyant, donc réparable, mais il pousse à poser des valves, c'est-à-dire à
   *    désarmer le rideau pour le faire taire.
   * 2. **Sans la fenêtre multi-ligne, le style de Prettier passe.** `useState<Mode>(⏎ 'points'⏎)`
   *    n'était vu par aucun motif — l'angle mort SYMÉTRIQUE, et celui-ci laisse passer une vraie
   *    fuite. Le dépôt a déjà payé cette faute exacte (`statutsPreferenceCablage`, qui comptait
   *    les virgules et manquait le style majoritaire du dépôt).
   *
   * ⇒ Les deux blocs partagent désormais `lignesScannables`, donc ils ne peuvent plus diverger.
   */
  it('aucune des trois zones territoire ne porte de défaut de mode carte', () => {
    const fautifs: string[] = []
    for (const zone of ZONES_TERRITOIRE) {
      const abs = path.join(RACINE_SRC, zone)
      if (!fs.existsSync(abs)) continue
      const fichiers = fs.statSync(abs).isDirectory() ? fichiersTs(abs) : [abs]
      for (const f of fichiers) {
        // ⚠️ La VALVE se lit sur la ligne BRUTE (elle vit dans un commentaire), le MOTIF sur la
        // ligne scannable. Même partition que le bloc AC23, et même numérotation.
        const brutes = fs.readFileSync(f, 'utf8').split('\n')
        lignesScannables(f).forEach((l, i) => {
          const motif = estUnDefaut(l)
          if (motif === null) return
          if (VALVE.test(brutes[i] ?? '') || VALVE.test(brutes[i + 1] ?? '')) return
          fautifs.push(`${path.relative(RACINE_SRC, f)}:${i + 1} [${motif}] ${(brutes[i] ?? l).trim()}`)
        })
      }
    }
    expect(
      fautifs,
      'un défaut de mode carte est apparu dans une zone territoire INTERDITE — ⛔ le défaut du ' +
        'territoire se déclare dans `lib/carteTerritoireDefaut.ts`, nulle part ailleurs',
    ).toEqual([])
  })
})

/**
 * ⛔ **AC14 de B12b — la bascule d'AC24 vers `lignesScannables` est prouvée DANS LES DEUX SENS.**
 *
 * Un changement de garde qui ne serait vérifié que dans un sens laisserait l'autre ouvert, et
 * c'est le sens non vérifié qui fait passer les fuites. On écrit donc les deux fichiers sur
 * disque, dans un dossier temporaire, et on fait tourner le VRAI découpage dessus — jamais une
 * simulation de ce qu'il ferait.
 */
describe('AC14 — le bloc AC24 découpe les commentaires ET voit le style multi-ligne', () => {
  const tmp = path.join(__dirname, '__tmp_ac14__')

  function scanner(nom: string, contenu: string): string[] {
    fs.mkdirSync(tmp, { recursive: true })
    const f = path.join(tmp, nom)
    fs.writeFileSync(f, contenu, 'utf8')
    const brutes = contenu.split('\n')
    const trouves: string[] = []
    lignesScannables(f).forEach((l, i) => {
      const motif = estUnDefaut(l)
      if (motif === null) return
      if (VALVE.test(brutes[i] ?? '') || VALVE.test(brutes[i + 1] ?? '')) return
      trouves.push(`${i + 1} [${motif}]`)
    })
    fs.rmSync(tmp, { recursive: true, force: true })
    return trouves
  }

  it('sens 1 — une PROSE citant un défaut ne rougit plus', () => {
    // ⚠️ Exactement la silhouette que B12b écrit dans `src/app/api/territoires/**` : un en-tête
    // qui explique le défaut qu'il ne pose pas. Avant la bascule, ces deux lignes accusaient.
    const proseSeule = [
      '// Le monde territoire ouvre sur un `mode = \'mailles\'` pour trois types seulement.',
      '/* Un `cond ? \'points\' : autre` ici serait un troisième site de déclaration. */',
      'export function rien() { return 1 }',
    ].join('\n')
    expect(scanner('prose.ts', proseSeule)).toEqual([])
  })

  it('sens 2 — un défaut RÉEL en style multi-ligne rougit désormais', () => {
    // ⛔ Le style majoritaire du dépôt (Prettier coupe après la parenthèse ouvrante). C'est
    // l'angle mort SYMÉTRIQUE, et lui laisse passer une vraie fuite.
    const multiLigne = ['const [mode, setMode] = useState<Mode>(', "  'points',", ')'].join('\n')
    const trouves = scanner('multi.ts', multiLigne)
    expect(trouves.length, 'le style multi-ligne de Prettier échappe encore à la garde').toBe(1)
    expect(trouves[0]).toContain('useState')
  })

  it('sens 2 bis — une affectation multi-ligne rougit aussi', () => {
    const affectation = ['const defaut =', "  'mailles'"].join('\n')
    expect(scanner('affect.ts', affectation).length).toBe(1)
  })

  it('la valve reste lue sur la ligne BRUTE, que le découpage vient d’effacer', () => {
    // ⛔ Le piège de la bascule : `stripComments` efface la valve avant qu'on puisse la lire. Si
    // elle était cherchée sur la ligne découpée, TOUTES les valves du dépôt deviendraient
    // inertes d'un coup — et les lignes qu'elles couvrent se mettraient à rougir sans raison.
    const avecValve = "const m = cond ? 'mailles' : x // carte-defaut-exempt: raison"
    expect(scanner('valve.ts', avecValve)).toEqual([])
  })
})

describe('B10 — le détecteur mord (anti-tautologie)', () => {
  it('reconnaît les quatre silhouettes de défaut', () => {
    const fautives: [string, string][] = [
      ["  const [mode, setMode] = useState<Mode>('points')", 'useState'],
      ['  const initial = urlMap ?? \'mailles\'', 'coalescence'],
      ['  const initial = urlMap || \'points\'', 'ou-logique'],
      ["export const DEFAUT = 'mailles'", 'affectation'],
      ["function f({ mode = 'points' }) {}", 'affectation'],
      // ⛔ Les trois silhouettes que la garde laissait passer avant le 2026-09-15, et dont la
      // PREMIÈRE est la forme réellement employée par le composant gardé — donc celle qu'un
      // second défaut copierait.
      ["  const m: Mode = maillesOnly ? 'mailles' : autre", 'ternaire-alors'],
      ["  const m = cond ? autre : 'points'", 'ternaire-sinon'],
      ["  const config = { mode: 'mailles', zoom: 7 }", 'ternaire-sinon'],
    ]
    for (const [ligne, motif] of fautives) {
      expect(estUnDefaut(ligne), `non détecté : ${ligne}`).toBe(motif)
    }
  })

  it('ignore les silhouettes légitimes — comparaisons, unions de types, listes territoire', () => {
    const legitimes = [
      "  if (raw === 'points' || raw === 'mailles') return raw",
      "  if (activeTerritoireType === 'mailles') return",
      "  if (activeTerritoireType !== 'mailles') return",
      "export type EspeceMapMode = 'points' | 'mailles'",
      "type VmKey = 'com' | 'znieff' | 'mailles'",
      "  urlMap?: 'points' | 'mailles'",
      "export const TERRITOIRE_ORDER = ['com', 'epci', 'mailles']",
      "    ).run('mailles', 'features', 'mailles', `Mailles 10×10 km`, now, 4326)",
      "  const base: unknown[] = ['grid', 'lines', 'points', 'mesh']",
      "  const isMapFetching = mode === 'mailles' ? isMaillesFetching : isPointsFetching",
      // Une BASCULE du mode courant — la ligne la plus normale du composant gardé.
      "  const next = mode === 'points' ? 'mailles' : 'points'",
      // Un TYPE DE RETOUR, et non une valeur (`parseUrlMap`, la whitelist d'URL).
      "function parseUrlMap(raw: string | undefined): 'points' | 'mailles' | undefined {",
    ]
    for (const ligne of legitimes) {
      expect(estUnDefaut(ligne), `faux positif : ${ligne}`).toBeNull()
    }
  })

  it('la valve neutralise, et seulement sur SA ligne', () => {
    const avecValve = "  const m = maillesOnly ? 'mailles' : x // carte-defaut-exempt: interdiction 9-7"
    expect(VALVE.test(avecValve)).toBe(true)
    expect(VALVE.test("  const m = maillesOnly ? 'mailles' : x")).toBe(false)
  })
})
