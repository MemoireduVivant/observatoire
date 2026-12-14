// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

// @vitest-environment node
/**
 * Story backlog-coolify-image-standalone (AC10, N1, N2) : l'image des instances Coolify.
 *
 * Le `Dockerfile` construit la sortie standalone de Next en trois étapes. Ce test le lit en texte,
 * avec `.dockerignore` et `next.config.js`, et casse sur les régressions qui ne font aucun bruit :
 * - un secret en `ARG` ou en `ENV` se lit en clair par `docker history` et `docker inspect`, et le
 *   build passe quand même ;
 * - `output: 'standalone'` posé sans condition change la sortie de Netlify, de la CI et du dev ;
 * - sans `public/`, le badge rend 500 (`fontCache.ts` lit `public/fonts`) ; sans `.next/static`,
 *   les pages arrivent sans leurs scripts ; l'image démarre dans les deux cas ;
 * - un `.dockerignore` qui laisse passer `memoireduvivant`, un dossier de la racine en `_`, `docs`
 *   ou `.env*` copie des documents internes et des secrets locaux dans le contexte de build.
 */
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { estExclu, reglesDockerignore } from '@/test/dockerignore'

const RACINE = join(__dirname, '..', '..', '..')
const POURQUOI = 'story backlog-coolify-image-standalone'

/** Les noms que l'AC2 cherche dans l'image, et tout nom qui leur ressemble. */
const SECRETS_NOMMES = ['AUTH_SECRET', 'DB_PASSWORD', 'ADMIN_INITIAL_PASSWORD', 'OPERATOR_PASSWORD_HASH', 'SITE_ACCESS_SERVICE_TOKEN']
const MOTIF_SECRET = /SECRET|PASSWORD|TOKEN|HASH|SALT/i

type Instruction = { mot: string; reste: string }
type Etape = { nom: string; instructions: Instruction[] }

/** Instructions du Dockerfile, lignes continuées (`\`) jointes, commentaires retirés. */
function lireInstructions(source: string): Instruction[] {
  const instructions: Instruction[] = []
  let courante = ''
  for (const brute of source.split('\n')) {
    const ligne = brute.trim()
    if (courante === '' && (ligne === '' || ligne.startsWith('#'))) continue
    if (ligne.startsWith('#')) continue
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

function lireEtapes(source: string): Etape[] {
  const etapes: Etape[] = []
  for (const instruction of lireInstructions(source)) {
    if (instruction.mot === 'FROM') {
      const nom = /\bAS\s+(\S+)/i.exec(instruction.reste)?.[1] ?? `#${etapes.length}`
      etapes.push({ nom, instructions: [] })
      continue
    }
    etapes.at(-1)?.instructions.push(instruction)
  }
  return etapes
}

/** Noms déclarés par `ARG NOM[=…]` ou `ENV A=1 B=2` (et la forme ancienne `ENV NOM valeur`). */
function nomsDeclares(instruction: Instruction): string[] {
  if (instruction.mot === 'ARG') return [instruction.reste.split('=')[0].trim()]
  if (instruction.mot !== 'ENV') return []
  const jetons = instruction.reste.split(/\s+/)
  if (!jetons[0].includes('=')) return [jetons[0]]
  return jetons.filter((j) => j.includes('=')).map((j) => j.split('=')[0])
}

const dockerfile = readFileSync(join(RACINE, 'Dockerfile'), 'utf8')
const etapes = lireEtapes(dockerfile)
const finale = etapes.at(-1)!
const lignesIgnore = readFileSync(join(RACINE, '.dockerignore'), 'utf8')
  .split('\n')
  .map((l) => l.trim())
  .filter((l) => l !== '' && !l.startsWith('#'))

describe('Dockerfile : aucun secret dans les couches (N2)', () => {
  it('le Dockerfile a une étape de build et une étape finale distinctes', () => {
    expect(etapes.map((e) => e.nom), POURQUOI).toEqual(expect.arrayContaining(['build', 'run']))
    expect(finale.nom, POURQUOI).toBe('run')
  })

  it.each(etapes.map((e) => [e.nom, e] as const))('étape %s : aucun ARG ni ENV ne nomme un secret', (_, etape) => {
    const noms = etape.instructions.flatMap(nomsDeclares)
    for (const nom of noms) {
      expect(MOTIF_SECRET.test(nom), `${nom} déclaré en ARG ou ENV, lisible par docker history (${POURQUOI})`).toBe(false)
    }
    for (const secret of SECRETS_NOMMES) expect(noms, POURQUOI).not.toContain(secret)
  })

  it("l'étape finale ne mentionne aucun secret, même en ligne", () => {
    const texte = finale.instructions.map((i) => `${i.mot} ${i.reste}`).join('\n')
    for (const secret of SECRETS_NOMMES) expect(texte, `${secret} dans l'étape finale (${POURQUOI})`).not.toContain(secret)
  })

  it('le build passe un AUTH_SECRET factice EN LIGNE dans le RUN de build:prod, avec la sortie standalone', () => {
    const build = etapes.find((e) => e.nom === 'build')!
    const run = build.instructions.find((i) => i.mot === 'RUN' && i.reste.includes('build:prod'))
    expect(run, `aucun RUN ne lance build:prod (jamais npm run build en production, ${POURQUOI})`).toBeDefined()
    expect(run!.reste).toMatch(/^AUTH_SECRET=build-placeholder-non-secret\s/)
    expect(run!.reste).toContain('NEXT_OUTPUT=standalone')
  })

  it("npm ci garde ses scripts et voit patches/ : le postinstall applique le correctif de @nivo/tooltip", () => {
    const deps = etapes[0]
    const indexPatches = deps.instructions.findIndex((i) => i.mot === 'COPY' && i.reste.includes('patches'))
    const indexCi = deps.instructions.findIndex((i) => i.mot === 'RUN' && i.reste.includes('npm ci'))
    expect(indexPatches, POURQUOI).toBeGreaterThanOrEqual(0)
    expect(indexCi, POURQUOI).toBeGreaterThan(indexPatches)
    expect(deps.instructions[indexCi].reste, POURQUOI).not.toContain('--ignore-scripts')
  })
})

describe('Dockerfile : étape finale servable', () => {
  it('démarre par node server.js', () => {
    const cmds = finale.instructions.filter((i) => i.mot === 'CMD')
    expect(cmds.at(-1)?.reste, POURQUOI).toBe('["node", "server.js"]')
  })

  it.each([
    ['la sortie standalone', /\/app\/\.next\/standalone\s+\.\/$/],
    ['.next/static', /\/app\/\.next\/static\s+\.\/\.next\/static$/],
    ['public (polices du badge)', /\/app\/public\s+\.\/public$/],
  ])('copie %s depuis l’étape de build', (_, motif) => {
    const copies = finale.instructions.filter((i) => i.mot === 'COPY' && i.reste.includes('--from=build'))
    expect(copies.some((c) => motif.test(c.reste)), POURQUOI).toBe(true)
  })

  it('écoute sur toutes les interfaces et tourne sans les droits root', () => {
    const env = finale.instructions.filter((i) => i.mot === 'ENV').flatMap((i) => i.reste.split(/\s+/))
    expect(env, POURQUOI).toEqual(expect.arrayContaining(['HOSTNAME=0.0.0.0', 'PORT=3000', 'NODE_ENV=production']))
    expect(finale.instructions.some((i) => i.mot === 'USER' && i.reste === 'node'), POURQUOI).toBe(true)
  })
})

describe('.dockerignore : le contexte de build', () => {
  const regles = reglesDockerignore(readFileSync(join(RACINE, '.dockerignore'), 'utf8'))

  it.each(['memoireduvivant', '_archive', '_un-dossier-futur', 'docs', 'e2e', '.github', '.vscode'])('exclut %s', (dossier) => {
    expect(estExclu(regles, `${dossier}/un-fichier`), POURQUOI).toBe(true)
  })

  it('exclut les fichiers .env, sauf le gabarit', () => {
    expect(lignesIgnore.some((l) => l === '.env' || l === '.env*'), POURQUOI).toBe(true)
    expect(lignesIgnore.filter((l) => l.startsWith('!.env')), POURQUOI).toEqual(['!.env.example'])
  })

  it.each(['src', 'public', 'scripts', 'patches', '.nixpacks', '.git'])('garde %s', (dossier) => {
    const exclusions = lignesIgnore.filter((l) => !l.startsWith('!'))
    expect(exclusions.filter((l) => l === dossier || l.startsWith(`${dossier}/`)), POURQUOI).toEqual([])
    expect(estExclu(regles, `${dossier}/un-fichier`), POURQUOI).toBe(false)
  })

  it('le lecteur de règles suit Docker : la dernière règle décide, `!` reprend, `*` reste dans un dossier', () => {
    expect(estExclu(['.*', '!.git'], '.git/HEAD')).toBe(false)
    expect(estExclu(['.*', '!.git'], '.vscode/x')).toBe(true)
    expect(estExclu(['*.md', '!README.md'], 'README.md')).toBe(false)
    expect(estExclu(['*.md'], 'scripts/a.md')).toBe(false)
    expect(estExclu(['**/.DS_Store'], '.DS_Store')).toBe(true)
    expect(estExclu(['**/.DS_Store'], 'a/b/.DS_Store')).toBe(true)
    expect(estExclu(reglesDockerignore('./build\n'), 'build/x')).toBe(true)
    expect(estExclu(['[ab].txt'], 'a.txt')).toBe(true)
    expect(estExclu(['[ab].txt'], 'c.txt')).toBe(false)
  })
})

describe('next.config.js : sortie standalone conditionnelle (D1, N1)', () => {
  const requerir = createRequire(join(RACINE, 'package.json'))
  const chemin = join(RACINE, 'next.config.js')
  const avant = process.env.NEXT_OUTPUT

  function charger(valeur: string | undefined): { output?: string } {
    if (valeur === undefined) delete process.env.NEXT_OUTPUT
    else process.env.NEXT_OUTPUT = valeur
    delete requerir.cache[requerir.resolve(chemin)]
    return requerir(chemin)
  }

  afterEach(() => {
    if (avant === undefined) delete process.env.NEXT_OUTPUT
    else process.env.NEXT_OUTPUT = avant
    delete requerir.cache[requerir.resolve(chemin)]
  })

  it('sans NEXT_OUTPUT : aucune sortie posée (dev, CI, Netlify)', () => {
    expect(charger(undefined).output, POURQUOI).toBeUndefined()
    expect(charger('export').output, POURQUOI).toBeUndefined()
  })

  it('avec NEXT_OUTPUT=standalone : la sortie standalone', () => {
    expect(charger('standalone').output, POURQUOI).toBe('standalone')
  })

  it("le texte ne pose output qu'au travers de la condition, et jamais 'export'", () => {
    const source = readFileSync(chemin, 'utf8').replace(/\/\/.*$/gm, '')
    expect(source.match(/output\s*:/g), POURQUOI).toHaveLength(1)
    expect(source, POURQUOI).toMatch(/process\.env\.NEXT_OUTPUT === 'standalone' \? \{ output: 'standalone' \} : \{\}/)
    expect(source, POURQUOI).not.toMatch(/['"]export['"]/)
  })
})
