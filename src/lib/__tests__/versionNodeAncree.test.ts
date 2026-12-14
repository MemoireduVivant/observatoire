// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

// @vitest-environment node
/**
 * Story backlog-publication-3-node-24 (AC-11) : une seule version de Node dans le dépôt.
 *
 * `.nvmrc` est l'ancre. Ce test lit en texte les fichiers qui choisissent un Node et casse quand
 * l'un d'eux s'en écarte, une dérive qui ne fait aucun bruit : npm n'imprime qu'un avertissement
 * `EBADENGINE` (le projet n'a pas d'`engine-strict`), et chaque outil prend sa propre version.
 * - `engines.node` de `package.json` n'admet rien sous 24.15.0 (plancher de jsdom 31 dans la
 *   branche 24 ; Node 22 est exclu par choix, décision D2), ni Node 25 (refusé par jsdom 31), et
 *   admet la majeure de `.nvmrc` ; une version complète dans `.nvmrc` ou un `FROM` doit y entrer ;
 * - le `Dockerfile` : chaque `FROM` est une image `node:<majeure de .nvmrc>` ;
 * - `.github/` : chaque `actions/setup-node` lit `.nvmrc` (`node-version-file`), aucun
 *   `node-version:` littéral (trois l'étaient, restés sur 22 quand le reste montait), aucune image
 *   `node:N` d'une autre majeure, et aucun job ne lance npm sans installer Node ;
 * - `@types/node` suit la majeure de `.nvmrc` (D5 : des types d'une autre version laisseraient
 *   écrire un appel que le Node servi n'a pas) ;
 * - `nixpacks.toml` épingle l'archive nixpkgs dans `[phases.setup]` par un SHA complet : sans
 *   elle, le Nixpacks de Coolify (1.41, plus développé) fournit un Node 24 sous le plancher. Tant
 *   qu'il existe, `.nvmrc` ne dépasse pas 24 : Nixpacks 1.41 ne connaît pas Node 26 et rend Node
 *   18 sans erreur.
 *
 * Il ne voit pas la variable `NIXPACKS_NODE_VERSION` de Coolify, qui l'emporte sur le dépôt : seul
 * `node -v` dans le conteneur servi fait foi (AC-14 de la story). Il ne remplace ni
 * `deploiementDockerfile.test.ts` (secrets de l'image) ni `native-abi-guard.yml` (chargement réel
 * de `better-sqlite3`).
 */
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { join, relative } from 'node:path'
import { describe, expect, it } from 'vitest'

const RACINE = join(__dirname, '..', '..', '..')
const POURQUOI = 'story backlog-publication-3-node-24'

/** Plancher de jsdom 31 dans la branche 24 (`^22.22.2 || ^24.15.0 || >=26.0.0`). */
const PLANCHER = '24.15.0'
/** Dernière majeure que Nixpacks 1.41 sait fournir (R6 de la story : `26` donne `nodejs_18`). */
const MAJEURE_MAX_NIXPACKS = 24

/**
 * `semver` n'est pas une dépendance directe : il vient de `sharp` et de `patch-package`. S'il
 * disparaissait, ce test casserait au chargement, bruyamment.
 */
const semver = createRequire(join(RACINE, 'package.json'))('semver') as {
  intersects: (a: string, b: string) => boolean
  satisfies: (version: string, range: string) => boolean
  validRange: (r: string) => string | null
  minVersion: (r: string) => { major: number } | null
}

function lire(chemin: string): string {
  return readFileSync(join(RACINE, chemin), 'utf8')
}

function fichiersYaml(dossier: string): string[] {
  const sortie: string[] = []
  for (const entree of readdirSync(dossier, { withFileTypes: true })) {
    const chemin = join(dossier, entree.name)
    if (entree.isDirectory()) sortie.push(...fichiersYaml(chemin))
    else if (/\.ya?ml$/.test(entree.name)) sortie.push(chemin)
  }
  return sortie
}

/** Lignes d'un YAML ou d'un TOML, commentaires retirés (ligne entière et fin de ligne). */
function lignesUtiles(source: string): string[] {
  return source
    .split('\n')
    .filter((l) => !l.trim().startsWith('#'))
    .map((l) => l.replace(/\s+#.*$/, ''))
}

const pkg = JSON.parse(lire('package.json')) as {
  engines?: { node?: string }
  dependencies?: Record<string, string>
  devDependencies?: Record<string, string>
}
const engines = pkg.engines?.node ?? ''
const nvmrc = lire('.nvmrc').trim()
const versionNvmrc = /^v?(\d+(?:\.\d+){0,2})$/.exec(nvmrc)?.[1]
const majeure = versionNvmrc?.split('.')[0]

describe('`.nvmrc` est l\'ancre de la version de Node', () => {
  it('porte une version lisible (majeure seule ou version complète)', () => {
    expect(majeure, `${POURQUOI} : .nvmrc illisible (« ${nvmrc} »)`).toBeDefined()
  })

  it('une version complète entre dans `engines.node`', () => {
    if (versionNvmrc === undefined || !versionNvmrc.includes('.')) return
    expect(
      semver.satisfies(versionNvmrc, engines),
      `${POURQUOI} : .nvmrc (${versionNvmrc}) est hors de engines.node (« ${engines} »)`,
    ).toBe(true)
  })
})

describe('package.json : `engines.node`', () => {
  it('est une plage valide', () => {
    expect(semver.validRange(engines), `${POURQUOI} : engines.node illisible (« ${engines} »)`).not.toBeNull()
  })

  it(`n'admet rien sous ${PLANCHER}, Node 22 compris (plancher de jsdom 31 dans la branche 24, D2)`, () => {
    expect(
      semver.intersects(engines, `<${PLANCHER}`),
      `${POURQUOI} : engines.node (« ${engines} ») admet un Node sous ${PLANCHER}`,
    ).toBe(false)
  })

  it('exclut Node 25 (refusé par jsdom 31, en fin de vie)', () => {
    expect(semver.intersects(engines, '25.x'), `${POURQUOI} : engines.node (« ${engines} ») admet Node 25`).toBe(
      false,
    )
  })

  it('admet la majeure de `.nvmrc`', () => {
    expect(
      semver.intersects(engines, `${majeure}.x`),
      `${POURQUOI} : engines.node (« ${engines} ») refuse Node ${majeure}, la version de .nvmrc`,
    ).toBe(true)
  })
})

describe('package.json : `@types/node` suit la majeure de `.nvmrc` (D5)', () => {
  const plage = pkg.dependencies?.['@types/node'] ?? pkg.devDependencies?.['@types/node']

  it('est déclaré', () => {
    expect(plage, `${POURQUOI} : @types/node absent de package.json`).toBeDefined()
  })

  it('a la même majeure que `.nvmrc`', () => {
    expect(
      String(semver.minVersion(plage ?? '')?.major),
      `${POURQUOI} : @types/node (« ${plage} ») ne suit pas .nvmrc (${nvmrc})`,
    ).toBe(majeure)
  })
})

type Instruction = { mot: string; reste: string }

/** Instructions du Dockerfile, lignes continuées (`\`) jointes, commentaires retirés. */
function lireInstructions(source: string): Instruction[] {
  const instructions: Instruction[] = []
  let courante = ''
  for (const brute of source.split('\n')) {
    const ligne = brute.trim()
    if (ligne === '' || ligne.startsWith('#')) continue
    if (ligne.endsWith('\\')) {
      courante += `${ligne.slice(0, -1)} `
      continue
    }
    courante += ligne
    const [mot, ...reste] = courante.split(/\s+/)
    instructions.push({ mot: mot.toUpperCase(), reste: reste.join(' ') })
    courante = ''
  }
  return instructions
}

/**
 * Images des `FROM` qui partent d'une image (pas d'une étape déjà nommée), options `--…` sautées,
 * `${ARG}` résolus par leur valeur par défaut, préfixe `docker.io/library/` retiré.
 */
function imagesDeBase(source: string): string[] {
  const args = new Map<string, string>()
  const etapes = new Set<string>()
  const images: string[] = []
  for (const { mot, reste } of lireInstructions(source)) {
    if (mot === 'ARG') {
      const [nom, valeur] = reste.split('=')
      if (valeur !== undefined) args.set(nom.trim(), valeur.trim().replace(/^["']|["']$/g, ''))
      continue
    }
    if (mot !== 'FROM') continue
    const jetons = reste.split(/\s+/).filter((j) => !j.startsWith('--'))
    const image = jetons[0]
      .replace(/\$\{(\w+)\}|\$(\w+)/g, (_m, a: string | undefined, b: string | undefined) => args.get(a ?? b ?? '') ?? '')
      .replace(/^docker\.io\//, '')
      .replace(/^library\//, '')
    const alias = /^AS$/i.test(jetons[1] ?? '') ? jetons[2] : undefined
    if (!etapes.has(image.toLowerCase())) images.push(image)
    if (alias !== undefined) etapes.add(alias.toLowerCase())
  }
  return images
}

describe('Dockerfile : chaque étape part du Node de `.nvmrc`', () => {
  const images = imagesDeBase(lire('Dockerfile'))

  it('a au moins une étape', () => {
    expect(images.length, `${POURQUOI} : aucun FROM lu dans le Dockerfile`).toBeGreaterThan(0)
  })

  it.each(images.map((image, i) => [i + 1, image]))('étape %i (%s) : node:<majeure de .nvmrc>', (_i, image) => {
    const lu = /^node:(\d+)(?:\.(\d+)\.(\d+))?\b/.exec(String(image))
    expect(
      lu?.[1],
      `${POURQUOI} : « FROM ${image} » ne suit pas .nvmrc (${nvmrc}). Les deux bougent ensemble.`,
    ).toBe(majeure)
    if (lu?.[2] !== undefined) {
      const version = `${lu[1]}.${lu[2]}.${lu[3]}`
      expect(
        semver.satisfies(version, engines),
        `${POURQUOI} : « FROM ${image} » (${version}) est hors de engines.node (« ${engines} »)`,
      ).toBe(true)
    }
  })
})

/** Blocs des jobs d'un flux : clés à deux espaces sous `jobs:`. */
function jobs(lignes: string[]): { nom: string; texte: string }[] {
  const debut = lignes.findIndex((l) => /^jobs:\s*$/.test(l))
  if (debut < 0) return []
  const reperes = lignes
    .map((l, i) => ({ i, nom: /^ {2}([A-Za-z0-9_-]+):\s*$/.exec(l)?.[1] }))
    .filter((r): r is { i: number; nom: string } => r.i > debut && r.nom !== undefined)
  return reperes.map((r, k) => ({
    nom: r.nom,
    texte: lignes.slice(r.i, reperes[k + 1]?.i ?? lignes.length).join('\n'),
  }))
}

describe('.github : chaque installation de Node lit `.nvmrc`', () => {
  const fichiers = fichiersYaml(join(RACINE, '.github'))
  const installationsTotales = fichiers
    .map((f) => lignesUtiles(readFileSync(f, 'utf8')).filter((l) => /uses:\s*['"]?actions\/setup-node@/.test(l)).length)
    .reduce((a, b) => a + b, 0)

  it('trouve des flux et des installations de Node à lire (sinon la garde passerait à vide)', () => {
    expect(fichiers.length).toBeGreaterThan(0)
    expect(installationsTotales).toBeGreaterThan(0)
  })

  it.each(fichiers.map((f) => [relative(RACINE, f), f]))('%s', (nom, chemin) => {
    const lignes = lignesUtiles(readFileSync(String(chemin), 'utf8'))

    const litteraux = lignes.filter((l) => /(^\s*-?\s*|[{,]\s*)node-version\s*:/.test(l))
    expect(litteraux, `${POURQUOI} : ${nom} fixe Node en dur. Écrire « node-version-file: '.nvmrc' ».`).toEqual([])

    const images = lignes.flatMap((l) => [...l.matchAll(/\bnode:(\d+)/g)].map((m) => m[1]))
    expect(
      images.filter((m) => m !== majeure),
      `${POURQUOI} : ${nom} lance une image node d'une autre majeure que .nvmrc (${nvmrc})`,
    ).toEqual([])

    const installations = lignes.filter((l) => /uses:\s*['"]?actions\/setup-node@/.test(l)).length
    const valeurs = lignes.flatMap((l) =>
      [...l.matchAll(/node-version-file\s*:\s*(['"]?)([^'",}\s]+)\1/g)].map((m) => m[2]),
    )
    expect(
      valeurs.filter((v) => v !== '.nvmrc'),
      `${POURQUOI} : ${nom} lit la version ailleurs que dans .nvmrc`,
    ).toEqual([])
    expect(
      valeurs.length,
      `${POURQUOI} : ${nom} a ${installations} actions/setup-node pour ${valeurs.length} « node-version-file: '.nvmrc' » ; ` +
        'une installation sans version prend le Node par défaut du runner.',
    ).toBe(installations)

    for (const job of jobs(lignes)) {
      const lanceNode = /\b(npm|npx)\s/.test(job.texte) || /\bnode\s+[-\w./$]/.test(job.texte)
      const installeNode = /actions\/setup-node@|\.\/\.github\/actions\/preparer-e2e/.test(job.texte)
      expect(
        !lanceNode || installeNode,
        `${POURQUOI} : le job « ${job.nom} » de ${nom} lance npm ou node sans installer Node : il tournerait sous le Node du runner`,
      ).toBe(true)
    }
  })
})

describe('nixpacks.toml : l\'archive nixpkgs est épinglée', () => {
  const present = existsSync(join(RACINE, 'nixpacks.toml'))
  const lignes = present ? lignesUtiles(lire('nixpacks.toml')) : []

  it('existe à la racine (Coolify construit les instances avec Nixpacks)', () => {
    expect(present, `${POURQUOI} : sans nixpacks.toml, Nixpacks 1.41 fournit un Node 24 sous le plancher`).toBe(true)
  })

  it('porte `nixpkgsArchive` dans `[phases.setup]`, en SHA complet (40 caractères)', () => {
    let section = ''
    let valeur: string | undefined
    for (const l of lignes) {
      const entete = /^\s*\[([^\]]+)\]\s*$/.exec(l)
      if (entete) {
        section = entete[1].trim()
        continue
      }
      const v = /^\s*nixpkgsArchive\s*=\s*["']([^"']*)["']\s*$/.exec(l)?.[1]
      if (v !== undefined && section === 'phases.setup') valeur = v
    }
    expect(
      valeur,
      `${POURQUOI} : nixpkgsArchive manque dans [phases.setup] ou n'est pas un SHA complet de nixpkgs (« ${valeur} »)`,
    ).toMatch(/^[0-9a-f]{40}$/)
  })

  it('ne nomme aucun `nodejs_N` d\'une autre majeure que `.nvmrc`', () => {
    const paquets = lignes.flatMap((l) => [...l.matchAll(/\bnodejs_(\d+)/g)].map((m) => m[1]))
    expect(
      paquets.filter((p) => p !== majeure),
      `${POURQUOI} : nixpacks.toml choisit un Node différent de .nvmrc (${nvmrc})`,
    ).toEqual([])
  })

  it(`tant qu'il existe, \`.nvmrc\` ne dépasse pas ${MAJEURE_MAX_NIXPACKS} (Nixpacks 1.41 rend Node 18 pour 26)`, () => {
    if (!present) return
    expect(
      Number(majeure),
      `${POURQUOI} : .nvmrc (${nvmrc}) demande un Node que Nixpacks 1.41 ne sait pas fournir ; ` +
        'basculer d\'abord les instances vers le Dockerfile (item NODE-26-INSTANCES)',
    ).toBeLessThanOrEqual(MAJEURE_MAX_NIXPACKS)
  })
})
