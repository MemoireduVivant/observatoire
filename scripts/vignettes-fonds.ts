// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Vignettes des fonds de plan libres pour l'écran admin « Cartes » (story
 * backlog-fonds-libres-10-ecran-admin-familles, AC7, décision D10-3).
 *
 * Usage : `npx tsx scripts/vignettes-fonds.ts`
 *
 * Pour chaque fond `acces: 'libre'` du catalogue (`PREDEFINED_BASEMAPS`), dessine le fond avec le
 * MapLibre du dépôt dans un Chromium sans tête, sur une vue fixe par usage, capture 320 × 200 en png
 * et convertit en webp par `cwebp`. Écrit `public/assets/basemaps/<cle>.webp` et régénère
 * `public/assets/basemaps/CREDITS.md`.
 *
 * Les fonds MapTiler n'ont pas de vignette : il faut une clé pour les dessiner, et leurs conditions
 * ne permettent pas de redistribuer une capture dans le dépôt (D10-3).
 *
 * Outil de fabrication, lancé à la main : il appelle les serveurs de tuiles. Jamais en CI ni dans
 * `npm run test`. Prérequis : `cwebp` (Homebrew : `brew install webp`) et le Chromium de Playwright
 * (`npx playwright install chromium`).
 */
import { execFileSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { chromium } from '@playwright/test'
import { PREDEFINED_BASEMAPS, type BasemapDef } from '../src/lib/basemapConfig'
import { creditsDuFond } from '../src/lib/carte/creditsCarte'

const LARGEUR = 320
const HAUTEUR = 200
const DELAI_MAX_MS = 45_000

/** Une vue par usage (vues du banc d'essai `fonds-de-plan-apercu.html`). */
const VUES: Record<BasemapDef['usage'], { nom: string; centre: [number, number]; zoom: number }> = {
  plan: { nom: 'Amiens, zoom 13', centre: [2.3, 49.894], zoom: 13 },
  aerien: { nom: 'Amiens, zoom 13', centre: [2.3, 49.894], zoom: 13 },
  topo: { nom: 'Écrins, zoom 11,5', centre: [6.35, 44.9], zoom: 11.5 },
}

const DOSSIER = join(process.cwd(), 'public', 'assets', 'basemaps')

/**
 * L'origine de la page de dessin. Rien n'y écoute : la page, MapLibre et son worker sont servis par
 * l'interception de Playwright (`page.route`). Un module ne se charge pas depuis `about:blank`, d'où
 * une origine en `http` plutôt que `page.setContent`.
 */
const ORIGINE_PAGE = 'http://localhost:47811'

/** Le style que la carte charge : l'URL d'un style vecteur, ou un style raster minimal. */
function styleDe(fond: BasemapDef): string | Record<string, unknown> {
  if (fond.source.kind === 'vecteur') return fond.source.url('')
  const { tiles, tileSize, maxzoom } = fond.source
  return {
    version: 8,
    sources: { fond: { type: 'raster', tiles: [tiles], tileSize, maxzoom } },
    layers: [{ id: 'fond', type: 'raster', source: 'fond' }],
  }
}

function verifierCwebp() {
  try {
    execFileSync('cwebp', ['-version'], { stdio: 'ignore' })
  } catch {
    console.error('cwebp introuvable : installez-le (macOS : `brew install webp`), puis relancez.')
    process.exit(1)
  }
}

async function main() {
  verifierCwebp()
  const require = createRequire(import.meta.url)
  // MapLibre 6 ne publie plus qu'un module (`maplibre-gl.mjs`) et son worker à part
  // (`maplibre-gl-worker.mjs`) : plus de fichier UMD, plus de global `window.maplibregl`. La page
  // importe le module, pose l'adresse du worker (sans elle, la carte reste vide et `idle` ne vient
  // jamais), puis expose MapLibre sous le nom que le dessin lit.
  const fichiersPage: Record<string, { corps: Buffer; type: string }> = {
    '/maplibre-gl.mjs': { corps: readFileSync(require.resolve('maplibre-gl/dist/maplibre-gl.mjs')), type: 'text/javascript' },
    '/maplibre-gl-worker.mjs': { corps: readFileSync(require.resolve('maplibre-gl/dist/maplibre-gl-worker.mjs')), type: 'text/javascript' },
    '/maplibre-gl.css': { corps: readFileSync(require.resolve('maplibre-gl/dist/maplibre-gl.css')), type: 'text/css' },
  }
  const pageDeDessin =
    `<!doctype html><html><head><meta charset="utf-8"><link rel="stylesheet" href="/maplibre-gl.css">` +
    `<style>html,body,#carte{margin:0;width:${LARGEUR}px;height:${HAUTEUR}px}</style>` +
    `<script type="module">import * as maplibregl from '/maplibre-gl.mjs';` +
    `maplibregl.setWorkerUrl(new URL('/maplibre-gl-worker.mjs', location.href).href);` +
    `window.maplibregl = maplibregl</script></head><body><div id="carte"></div></body></html>`

  const libres = PREDEFINED_BASEMAPS.filter((b) => b.acces === 'libre')
  mkdirSync(DOSSIER, { recursive: true })
  const brouillon = mkdtempSync(join(tmpdir(), 'vignettes-fonds-'))

  // Sans GPU en mode sans tête : rendu WebGL logiciel.
  const navigateur = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
  const echecs: string[] = []
  try {
    for (const fond of libres) {
      const vue = VUES[fond.usage]
      const page = await navigateur.newPage({ viewport: { width: LARGEUR, height: HAUTEUR }, deviceScaleFactor: 1 })
      try {
        // Seule l'origine de la page est servie ici ; les tuiles des fonds partent vers leurs serveurs.
        await page.route(`${ORIGINE_PAGE}/**`, (route) => {
          const chemin = new URL(route.request().url()).pathname
          if (chemin === '/') return route.fulfill({ status: 200, contentType: 'text/html; charset=utf-8', body: pageDeDessin })
          const fichier = fichiersPage[chemin]
          return fichier ? route.fulfill({ status: 200, contentType: fichier.type, body: fichier.corps }) : route.fulfill({ status: 404, body: '' })
        })
        await page.goto(`${ORIGINE_PAGE}/`)
        await page.waitForFunction(() => 'maplibregl' in window)
        await page.evaluate(
          ({ style, centre, zoom, delai }) =>
            new Promise<void>((resolve, reject) => {
              const maplibregl = (window as unknown as { maplibregl: typeof import('maplibre-gl') }).maplibregl
              const carte = new maplibregl.Map({
                container: 'carte',
                style: style as never,
                center: centre,
                zoom,
                attributionControl: false,
                interactive: false,
                fadeDuration: 0,
              })
              const minuteur = setTimeout(() => reject(new Error('délai dépassé')), delai)
              carte.once('idle', () => { clearTimeout(minuteur); resolve() })
            }),
          { style: styleDe(fond), centre: vue.centre, zoom: vue.zoom, delai: DELAI_MAX_MS },
        )
        const png = join(brouillon, `${fond.key}.png`)
        await page.screenshot({ path: png })
        execFileSync('cwebp', ['-quiet', '-q', '80', png, '-o', join(DOSSIER, `${fond.key}.webp`)])
        console.log(`✓ ${fond.key}`)
      } catch (e) {
        echecs.push(fond.key)
        console.error(`✗ ${fond.key} : ${(e as Error).message}`)
      } finally {
        await page.close()
      }
    }
  } finally {
    await navigateur.close()
    rmSync(brouillon, { recursive: true, force: true })
  }

  const date = new Date().toISOString().slice(0, 10)
  const lignes = libres.map((b) => {
    const credits = creditsDuFond(b.key, {}).map((c) => (c.href ? `[${c.label}](${c.href})` : c.label)).join(' · ')
    return `| \`${b.key}.webp\` | ${b.name} | ${VUES[b.usage].nom} | ${credits} |`
  })
  writeFileSync(
    join(DOSSIER, 'CREDITS.md'),
    [
      '# Vignettes des fonds de plan',
      '',
      `Captures du rendu de chaque fond libre, ${LARGEUR} × ${HAUTEUR} px, produites le ${date} par`,
      '`scripts/vignettes-fonds.ts` (story backlog-fonds-libres-10). Ce sont des images dérivées des',
      'tuiles : chacune reste soumise aux conditions et à la mention de son fond, reprises ci-dessous et',
      'affichées sous la vignette dans l\'écran admin « Cartes ». La vignette d\'OpenTopoMap est sous',
      'CC-BY-SA, comme son rendu.',
      '',
      '| Fichier | Fond | Vue | Crédit |',
      '|---|---|---|---|',
      ...lignes,
      '',
    ].join('\n'),
  )
  console.log(`CREDITS.md écrit (${libres.length} vignettes).`)

  if (echecs.length > 0) {
    console.error(`Échec pour : ${echecs.join(', ')}`)
    process.exit(1)
  }
}

main().catch((e) => {
  console.error(e)
  process.exit(1)
})
