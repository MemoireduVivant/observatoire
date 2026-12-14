// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * AC4 et AC5 de backlog-acces-instance-privee-1 : FERMÉ PAR DÉFAUT (D3).
 *
 * INV-011 (énoncé canonique: docs/invariants/README.md) — ancre-test.
 *
 * Chaque handler HTTP exporté par un fichier de route de `src/app/**` est enveloppé par
 * `withSiteAccess`, sinon son fichier porte `site-access-exempt: <raison>`. L'ensemble des
 * fichiers exemptés égale la liste figée ci-dessous : en ajouter un est un geste conscient, qui
 * passe par ce fichier et par sa revue.
 *
 * ⛔ Le RootLayout ne s'exécute pas pour un route handler : une route neuve sans wrapper
 * répondrait 200 sans cookie sur une instance privée, sans erreur ni test rouge ailleurs. C'est
 * exactement la faille mesurée le 2026-10-06. Ce test est le seul qui la voit.
 */
import { describe, it, expect } from 'vitest'
import { readFileSync, readdirSync } from 'fs'
import { join, relative } from 'path'

const RACINE = join(__dirname, '..', '..', '..')
const APP = join(RACINE, 'src', 'app')
const VALVE = 'site-access-exempt:'
const VERBES = 'GET|POST|PUT|PATCH|DELETE|HEAD|OPTIONS'

/** Cliquet : les seules routes que la barrière laisse passer, chacune justifiée (AC5). */
const EXEMPTS_FIGES = [
  'src/app/api/admin/analytics/route.ts',
  'src/app/api/admin/choropleth-config/route.ts',
  'src/app/api/admin/config/batch/route.ts',
  'src/app/api/admin/config/route.ts',
  'src/app/api/admin/preview-territoire/route.ts',
  'src/app/api/admin/reset/route.ts',
  'src/app/api/admin/revalidate-catalogue/route.ts',
  'src/app/api/admin/stat-info/route.ts',
  'src/app/api/admin/zones-emprise/route.ts',
  'src/app/api/auth/[...nextauth]/route.ts',
  'src/app/api/health/route.ts',
  'src/app/api/site-info/route.ts',
  'src/app/api/track/route.ts',
  'src/app/visite/[parcours]/route.ts',
].sort()

/**
 * Registre des routes de granularité `fine` (D13), relu par la couche de diffusion
 * (`backlog-sensibilite-5a`). Mesuré le 2026-10-06 : une observation individuelle ou sa
 * géométrie y transite.
 */
const FINES_FIGEES = [
  'src/app/api/especes/[cd_ref]/observations/route.ts',
  'src/app/api/especes/[cd_ref]/points/route.ts',
  'src/app/api/especes/surcouche/route.ts',
  'src/app/api/taxons/[rang]/[cd_ref]/points/route.ts',
  'src/app/api/territoires/points/route.ts',
].sort()

/** Fichiers que Next sert comme des route handlers, sans passer par le RootLayout. */
const RE_FICHIER_HANDLER = /^(route|opengraph-image|twitter-image|icon|apple-icon|sitemap|robots|manifest)\.(ts|tsx|js|jsx)$/

function fichiersHandlers(dir: string, out: string[] = []): string[] {
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    const p = join(dir, e.name)
    if (e.isDirectory()) {
      if (e.name !== '__tests__' && e.name !== 'node_modules') fichiersHandlers(p, out)
    } else if (RE_FICHIER_HANDLER.test(e.name)) out.push(p)
  }
  return out
}

function sansCommentaires(src: string): string {
  return src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '')
}

export interface Analyse {
  exempte: boolean
  raison: string | null
  enveloppes: string[]
  nus: string[]
  granularite: string | null
}

/** Pur : analyse le source d'un fichier de handler. */
export function analyser(source: string, nomFichier = 'route.ts'): Analyse {
  const m = new RegExp(`^\\s*//\\s*${VALVE}\\s*(.*)$`, 'm').exec(source)
  const code = sansCommentaires(source)
  const enveloppes: string[] = []
  const nus: string[] = []
  for (const ligne of code.split('\n')) {
    let x: RegExpExecArray | null
    if ((x = new RegExp(`^export\\s+const\\s+(${VERBES})\\s*=\\s*withSiteAccess\\(`).exec(ligne))) enveloppes.push(x[1])
    else if ((x = new RegExp(`^export\\s+(?:async\\s+)?function\\s+(${VERBES})\\b`).exec(ligne))) nus.push(x[1])
    else if ((x = new RegExp(`^export\\s+const\\s+(${VERBES})\\b`).exec(ligne))) nus.push(x[1])
    else if (new RegExp(`^export\\s+(?:const\\s*\\{|\\{)[^}]*\\b(?:${VERBES})\\b`).test(ligne)) {
      nus.push(...(ligne.match(new RegExp(`\\b(?:${VERBES})\\b`, 'g')) ?? []))
    } else if (!nomFichier.startsWith('route.') && /^export\s+default\b/.test(ligne)) nus.push('default')
  }
  const g = /granularite:\s*'(fine|agregee)'/.exec(code)
  return {
    exempte: m !== null,
    raison: m ? m[1].trim() : null,
    enveloppes,
    nus,
    granularite: g ? g[1] : null,
  }
}

function inventaire() {
  return fichiersHandlers(APP)
    .sort()
    .map((abs) => {
      const rel = relative(RACINE, abs).split('\\').join('/')
      const nom = rel.split('/').pop() as string
      return { rel, ...analyser(readFileSync(abs, 'utf8'), nom) }
    })
}

describe('AC4 — chaque handler passe par la barrière, ou son fichier est exempté', () => {
  const routes = inventaire()

  it('l’inventaire n’est pas vide (la garde mord sur quelque chose)', () => {
    expect(routes.length).toBeGreaterThan(60)
    expect(routes.filter((r) => r.enveloppes.length > 0).length).toBeGreaterThan(50)
  })

  it('aucun handler nu hors des fichiers exemptés', () => {
    const fautes = routes.filter((r) => !r.exempte && r.nus.length > 0).map((r) => `${r.rel} : ${r.nus.join(', ')}`)
    expect(fautes, 'envelopper par withSiteAccess, ou exempter avec raison et liste figée').toEqual([])
  })

  it('tout fichier non exempté exporte au moins un handler enveloppé et déclare sa granularité', () => {
    const fautes = routes
      .filter((r) => !r.exempte && (r.enveloppes.length === 0 || r.granularite === null))
      .map((r) => r.rel)
    expect(fautes).toEqual([])
  })

  it('cliquet : l’ensemble des exemptés égale la liste figée, chacun avec sa raison', () => {
    expect(routes.filter((r) => r.exempte).map((r) => r.rel)).toEqual(EXEMPTS_FIGES)
    const sansRaison = routes.filter((r) => r.exempte && (r.raison ?? '').length < 10).map((r) => r.rel)
    expect(sansRaison).toEqual([])
  })

  it('un fichier exempté n’enveloppe rien (pas de double régime)', () => {
    expect(routes.filter((r) => r.exempte && r.enveloppes.length > 0).map((r) => r.rel)).toEqual([])
  })

  it('D13 : le registre des routes fines est figé', () => {
    expect(routes.filter((r) => r.granularite === 'fine').map((r) => r.rel)).toEqual(FINES_FIGEES)
  })
})

describe('AC4 — la garde mord (mutations injectées)', () => {
  const points = readFileSync(join(APP, 'api', 'especes', '[cd_ref]', 'points', 'route.ts'), 'utf8')

  it('le fichier réel est vu enveloppé', () => {
    expect(analyser(points)).toMatchObject({ exempte: false, enveloppes: ['GET'], nus: [], granularite: 'fine' })
  })

  it('wrapper retiré : le handler redevient nu', () => {
    const mute = points.replace(
      'export const GET = withSiteAccess(async function GET(',
      'export async function GET(',
    )
    expect(mute).not.toBe(points)
    expect(analyser(mute).nus).toEqual(['GET'])
  })

  it('second handler ajouté sans wrapper : vu', () => {
    expect(analyser(points + '\nexport async function POST() { return new Response() }\n').nus).toEqual(['POST'])
  })

  it('export par alias ou par déstructuration : vu', () => {
    expect(analyser('const h = async () => new Response()\nexport const GET = h\n').nus).toEqual(['GET'])
    expect(analyser('export const { GET, POST } = handlers\n').nus).toEqual(['GET', 'POST'])
    expect(analyser('async function GET() {}\nexport { GET }\n').nus).toEqual(['GET'])
  })

  it('un wrapper en commentaire ne compte pas', () => {
    expect(analyser('// export const GET = withSiteAccess(async function GET() {})\nexport async function GET() {}\n').nus).toEqual([
      'GET',
    ])
  })

  it('fichier de métadonnées (opengraph-image) : son export par défaut est un handler', () => {
    expect(analyser('export default async function Image() {}\n', 'opengraph-image.tsx').nus).toEqual(['default'])
  })
})
