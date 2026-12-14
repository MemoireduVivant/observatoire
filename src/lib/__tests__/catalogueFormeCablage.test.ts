// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story B4 (`backlog-perf-catalogue-coupe-verticale`, AC10) — **GARDE STATIQUE du point
 * d'entrée unique du catalogue d'espèces.**
 *
 * ## Le défaut, et pourquoi c'est une CLASSE
 *
 * Depuis B4, `GET /api/especes/catalogue/` sert la **forme compacte** (`{ v, sp, l, e }`,
 * D1) et `loadCatalogueEspeces` (`src/utils/csvLoader.ts`) est le **seul** endroit qui la
 * retraduit en `EspeceCatalogue[]`. Les deux points d'entrée client d'aujourd'hui —
 * `useCatalogueEspeces` (3 montages sur `/especes`) et `ArbreVivantComposer`
 * (`/admin/arbre-vivant`) — y passent tous les deux.
 *
 * ⛔ **Le jour où quelqu'un écrit `fetch('/api/especes/catalogue/')` ailleurs**, il reçoit la
 * forme compacte brute, `buildTreeSource` lit `e.regne`, trouve `undefined`, et **l'arbre du
 * vivant se vide sur une page par ailleurs normale**. Aucune erreur, aucun log, aucun type en
 * défaut : la valeur a la bonne forme TypeScript (`unknown` → `any` au bout d'un `json()`).
 *
 * C'est la **troisième occurrence de la même famille** dans ce dépôt, après les hooks de fiche
 * et la barre oblique de B2. À chaque fois on avait corrigé l'exemplaire signalé, jamais la
 * classe. ⚠️ Et la leçon de B11 / BAS-1bis vaut ici mot pour mot : *ne jamais inventorier une
 * famille de call-sites par le seul canal qu'elle emploie aujourd'hui.* Le balayage couvre donc
 * aussi les primitives que le dépôt **n'utilise pas encore** (`XMLHttpRequest`, `EventSource`,
 * `axios`) — ce rideau-là ne mord sur rien, et **c'est sa fonction**.
 *
 * ## Le périmètre, et pourquoi `e2e/**` en fait partie
 *
 * `src/**` **et** `e2e/**`. Un mock E2E qui sert la forme plate ne casse rien de visible : soit
 * les specs restent vertes sur un état vide (« sans rien prouver de la nouvelle »), soit elles
 * rougissent loin de leur cause. Ce mode d'échec **s'est réellement produit** à la livraison de
 * B2, et deux fois : le prédicat de `catalogueFixtures.ts` a cessé de matcher quand l'URL a
 * gagné sa barre finale, et le glob `**​/api/especes/*​/**` de `cadre-espece-retour.spec.ts`
 * s'est mis à la masquer. Les deux mesurés le 2026-09-19, les deux réparés par B4.
 *
 * ## La valve
 *
 * `catalogue-forme-exempt: <raison>`, **bornée à la ligne** (ou au commentaire qui la précède
 * immédiatement) — jamais en tête de fichier, qui exempterait aussi ce qu'on y ajoutera demain.
 *
 * ⚠️ `stripComments` est **indispensable** : la route est citée dans une quinzaine d'en-têtes de
 * module et de tables de renvoi. Sans lui la garde remonte de la prose et devient inutilisable
 * — leçon AC14 de B12b et AC10-bis de B2.
 */
import { describe, it, expect } from 'vitest'
import fs from 'node:fs'
import path from 'node:path'
import { stripComments } from '@/test/stripComments'

const RACINE = path.resolve(__dirname, '..', '..', '..')
const SRC = path.join(RACINE, 'src')
const E2E = path.join(RACINE, 'e2e')

const CHEMIN_ROUTE = '/api/especes/catalogue'
const VALVE = /catalogue-forme-exempt:/

/**
 * ⛔ **Les DEUX seuls fichiers autorisés à toucher le fil**, et la raison de chacun.
 * Toute autre atteinte doit porter la valve.
 */
const AUTORISES = new Set([
  // Le traducteur unique : c'est lui qui appelle `decoderCatalogue`.
  'src/utils/csvLoader.ts',
  // Le mock E2E : il sert le résultat d'`encoderCatalogue`, la fonction RÉELLE du serveur (D6).
  'e2e/fiches-especes/catalogueFixtures.ts',
])

/**
 * Primitives réseau — y compris celles que le dépôt **n'emploie pas encore**. Un inventaire
 * par l'import d'aujourd'hui est structurellement aveugle au canal de demain.
 */
const PRIMITIVES = [
  'fetch(',
  'fetchApi',
  'fetchSilent',
  'avecPreviewFetch',
  'page.route(',
  'route.fulfill',
  'sendBeacon(',
  'XMLHttpRequest',
  'EventSource',
  'axios',
]

function fichiers(dir: string, acc: string[] = []): string[] {
  if (!fs.existsSync(dir)) return acc
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name)
    if (e.isDirectory()) {
      // ⛔ `__tests__` / `__meta__` hors périmètre — idiome du dépôt (`barreObliqueApiCablage`).
      // Ce ne sont pas des call-sites de production, et ils citent la route en **fixtures** :
      // les chaînes anti-tautologie de cette garde même, les mocks de `previewFetchCablage`.
      // Les y inclure rendrait la garde impossible à satisfaire sans valves, et une garde
      // qu'on désarme le premier jour est une garde que personne ne rallume.
      if (e.name === 'node_modules' || e.name === '.next') continue
      if (e.name === '__tests__' || e.name === '__meta__') continue
      fichiers(p, acc)
    } else if (/\.(ts|tsx)$/.test(e.name)) acc.push(p)
  }
  return acc
}

interface Atteinte {
  fichier: string
  ligne: number
  texte: string
}

/**
 * Une ligne est une **atteinte** si, commentaires retirés, elle cite le chemin de la route ET
 * une primitive réseau. ⚠️ La valve est cherchée sur la ligne **brute** (elle vit dans un
 * commentaire, que `stripComments` a blanchi) et sur la ligne juste au-dessus.
 */
function atteintes(): Atteinte[] {
  const out: Atteinte[] = []
  for (const abs of [...fichiers(SRC), ...fichiers(E2E)]) {
    const rel = path.relative(RACINE, abs)
    if (AUTORISES.has(rel)) continue
    const brut = fs.readFileSync(abs, 'utf8')
    const brutLignes = brut.split('\n')
    const codeLignes = stripComments(brut).split('\n')
    for (let i = 0; i < codeLignes.length; i++) {
      const code = codeLignes[i]
      if (!code.includes(CHEMIN_ROUTE)) continue
      if (!PRIMITIVES.some((p) => code.includes(p))) continue
      const valve = VALVE.test(brutLignes[i]) || (i > 0 && VALVE.test(brutLignes[i - 1]))
      if (valve) continue
      out.push({ fichier: rel, ligne: i + 1, texte: brutLignes[i].trim() })
    }
  }
  return out
}

describe('B4 / AC10 — le catalogue n’a qu’UN point d’entrée, et la garde le tient', () => {
  it('aucun accès direct à `/api/especes/catalogue` hors des deux fichiers autorisés', () => {
    const trouvees = atteintes()
    const rendu = trouvees.map((a) => `${a.fichier}:${a.ligne} — ${a.texte}`).join('\n')
    expect(rendu).toBe('')
  })

  it('les deux fichiers autorisés EXISTENT (une allow-list qui pointe dans le vide ne garde rien)', () => {
    for (const rel of AUTORISES) {
      expect(fs.existsSync(path.join(RACINE, rel))).toBe(true)
    }
  })

  it('⛔ `loadCatalogueEspeces` DÉCODE — sans quoi l’allow-list exempte un trou', () => {
    const src = stripComments(fs.readFileSync(path.join(RACINE, 'src/utils/csvLoader.ts'), 'utf8'))
    const debut = src.indexOf('export async function loadCatalogueEspeces')
    expect(debut).toBeGreaterThan(-1)
    const corps = src.slice(debut, src.indexOf('\n}', debut))
    expect(corps).toContain('decoderCatalogue(')
  })

  it('⛔ la fixture E2E ENCODE par la fonction du serveur (D6), jamais une forme littérale', () => {
    const p = path.join(RACINE, 'e2e/fiches-especes/catalogueFixtures.ts')
    const src = stripComments(fs.readFileSync(p, 'utf8'))
    expect(src).toContain('encoderCatalogue(')
    expect(src).toMatch(/from\s+'\.\.\/\.\.\/src\/lib\/especes\/catalogueCompact'/)
    // ⛔ Le prédicat NORMALISE la barre finale : son absence a réellement désarmé le mock
    // depuis B2 (`loadCatalogueEspeces` demande `/api/especes/catalogue/`).
    expect(src).toMatch(/pathname\s*\.replace\(/)
  })
})

/**
 * ⛔ **SECOND RIDEAU — les globs qui MATCHENT la route sans jamais la NOMMER.**
 *
 * Le rideau ci-dessus cherche le chemin `/api/especes/catalogue` dans le texte. Il est donc
 * **structurellement aveugle** à `page.route('**​/api/especes/*​/**', …)` — un glob qui ne
 * contient nulle part le mot « catalogue » et qui, depuis que l'URL porte sa barre finale,
 * **matche la route du catalogue** et **masque son mock** (Playwright donne la main au dernier
 * handler enregistré). Ce n'est pas une hypothèse : c'est le second des deux mécanismes qui ont
 * cassé les E2E du catalogue après B2, et il a coûté **5 specs rouges** sur `cadre-espece-retour`.
 *
 * ⚠️ **C'est la leçon B11 / BAS-1bis, rejouée une fois de plus** : *ne jamais inventorier une
 * famille par la seule forme qu'elle prend aujourd'hui.* Le premier rideau inventorie par le
 * NOM ; celui-ci inventorie par le COMPORTEMENT — il **exécute** le glob contre l'URL réelle.
 *
 * Un tel glob n'est pas interdit : il doit être **déclaré**, par la valve, avec la raison qui
 * le rend sûr (ici : l'ordre d'enregistrement).
 */
describe('B4 / AC10 (second rideau) — les globs `page.route` qui matchent la route sans la nommer', () => {
  /** Glob Playwright → RegExp. `**` traverse les `/`, `*` ne les traverse pas. */
  function globVersRegex(glob: string): RegExp {
    let re = ''
    for (let i = 0; i < glob.length; i++) {
      const c = glob[i]
      if (c === '*') {
        if (glob[i + 1] === '*') { re += '.*'; i++ } else { re += '[^/]*' }
      } else if ('.+?^${}()|[]\\/'.includes(c)) {
        re += '\\' + c
      } else re += c
    }
    return new RegExp('^' + re + '$')
  }

  const URL_CATALOGUE = 'http://localhost:3000/api/especes/catalogue/'

  function globsSuspects(): Atteinte[] {
    const out: Atteinte[] = []
    for (const abs of fichiers(E2E)) {
      const rel = path.relative(RACINE, abs)
      if (AUTORISES.has(rel)) continue
      const brut = fs.readFileSync(abs, 'utf8')
      const brutLignes = brut.split('\n')
      const codeLignes = stripComments(brut).split('\n')
      for (let i = 0; i < codeLignes.length; i++) {
        const code = codeLignes[i]
        if (!code.includes('page.route(')) continue
        for (const [, glob] of code.matchAll(/['"`]([^'"`\n]*\*[^'"`\n]*)['"`]/g)) {
          let matche = false
          try { matche = globVersRegex(glob).test(URL_CATALOGUE) } catch { matche = false }
          if (!matche) continue
          const valve = VALVE.test(brutLignes[i]) || (i > 0 && VALVE.test(brutLignes[i - 1]))
          if (valve) continue
          out.push({ fichier: rel, ligne: i + 1, texte: glob })
        }
      }
    }
    return out
  }

  it('aucun glob non déclaré ne peut intercepter `/api/especes/catalogue/`', () => {
    const rendu = globsSuspects().map((a) => `${a.fichier}:${a.ligne} — ${a.texte}`).join('\n')
    expect(rendu).toBe('')
  })

  it('⚠️ ANTI-TAUTOLOGIE — la conversion glob → regex reconnaît bien le glob FAUTIF', () => {
    // Le glob réel de `cadre-espece-retour.spec.ts`, celui qui a masqué le mock.
    expect(globVersRegex('**/api/especes/*/**').test(URL_CATALOGUE)).toBe(true)
    // ⛔ Et il ne matchait PAS l'URL SANS barre finale — c'est tout le défaut de B2, en une ligne.
    expect(globVersRegex('**/api/especes/*/**').test('http://localhost:3000/api/especes/catalogue')).toBe(false)
    // Un glob qui vise une AUTRE route n'est pas concerné.
    expect(globVersRegex('**/api/territoires/**').test(URL_CATALOGUE)).toBe(false)
    // `*` ne traverse pas les `/`.
    expect(globVersRegex('**/api/*').test(URL_CATALOGUE)).toBe(false)
  })
})

describe('B4 / AC10 — ⚠️ ANTI-TAUTOLOGIE : la garde DOIT mordre', () => {
  /** Rejoue le prédicat de `atteintes()` sur une source synthétique. */
  function detecte(source: string): boolean {
    const brutLignes = source.split('\n')
    const codeLignes = stripComments(source).split('\n')
    return codeLignes.some((code, i) => {
      if (!code.includes(CHEMIN_ROUTE)) return false
      if (!PRIMITIVES.some((p) => code.includes(p))) return false
      return !(VALVE.test(brutLignes[i]) || (i > 0 && VALVE.test(brutLignes[i - 1])))
    })
  }

  it('mord sur un `fetch` direct ajouté demain', () => {
    expect(detecte("const r = await fetch('/api/especes/catalogue/')")).toBe(true)
  })

  it('mord sur un `page.route` de mock E2E posé ailleurs', () => {
    expect(detecte("await page.route('**/api/especes/catalogue/**', h)")).toBe(true)
  })

  it('mord sur un canal que le dépôt n’emploie PAS encore (`axios`) — c’est sa fonction', () => {
    expect(detecte("const r = await axios.get('/api/especes/catalogue/')")).toBe(true)
  })

  it('NE mord PAS sur la prose : un en-tête de module qui cite la route', () => {
    expect(detecte("/** Invalide le cache de `/api/especes/catalogue` via fetch(). */\nconst x = 1")).toBe(false)
  })

  it('NE mord PAS sur une simple mention sans primitive réseau (constante, type, commentaire)', () => {
    expect(detecte("const CHEMIN = '/api/especes/catalogue/'")).toBe(false)
  })

  it('la valve LIBÈRE, sur la ligne comme sur le commentaire juste au-dessus', () => {
    expect(detecte("await fetch('/api/especes/catalogue/') // catalogue-forme-exempt: sonde de charge")).toBe(false)
    expect(detecte("// catalogue-forme-exempt: sonde de charge\nawait fetch('/api/especes/catalogue/')")).toBe(false)
  })

  it('⛔ la valve est BORNÉE À LA LIGNE : posée en tête de fichier, elle n’exempte pas la suite', () => {
    const source = [
      '// catalogue-forme-exempt: raison posée tout en haut',
      'const a = 1',
      'const b = 2',
      "await fetch('/api/especes/catalogue/')",
    ].join('\n')
    expect(detecte(source)).toBe(true)
  })
})
