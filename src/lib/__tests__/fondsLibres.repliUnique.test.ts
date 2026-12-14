// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story backlog-fonds-libres-3 : un seul repli quand l'admin n'a rien réglé.
 *
 * Trois sites dérivaient la liste des fonds sans `admin_config['basemaps']`, chacun à sa façon :
 * l'accueil et le sélecteur lisaient `MAPTILER_CONFIG.styles` (cinq styles, dont `hybrid`, absent
 * du catalogue et dessiné en OSM), la carte des observations prenait `PREDEFINED_BASEMAPS.slice(0, 4)`.
 * Le visiteur voyait deux listes selon la page, et pouvait choisir un fond qui n'existe pas.
 *
 * `fondsParDefaut` est désormais la seule source. Une copie locale du repli ne casserait rien de
 * visible sur une instance configurée : d'où la garde de câblage (AC3), patron `fondCarteFicheCablage`.
 */
import { describe, expect, it } from 'vitest'
import { readFileSync, readdirSync, statSync } from 'fs'
import path from 'path'
import { PREDEFINED_BASEMAPS, fondsParDefaut } from '@/lib/basemapConfig'

const SRC = path.resolve(__dirname, '../..')
const lire = (rel: string) => readFileSync(path.join(SRC, rel), 'utf8')

function fichiersTs(racine: string): string[] {
  const sortie: string[] = []
  for (const nom of readdirSync(racine)) {
    if (nom === '__tests__') continue
    const chemin = path.join(racine, nom)
    if (statSync(chemin).isDirectory()) sortie.push(...fichiersTs(chemin))
    else if (/\.tsx?$/.test(nom) && !/\.test\.tsx?$/.test(nom)) sortie.push(chemin)
  }
  return sortie
}

const PRODUIT = fichiersTs(SRC).map((f) => ({ rel: path.relative(SRC, f), code: readFileSync(f, 'utf8') }))

describe('backlog-fonds-libres-3 / AC1 : fondsParDefaut', () => {
  // Depuis backlog-fonds-libres-4 (AC2, D-F1, D-F2) : Positron en tête, MapTiler ensuite avec une clé.
  it('avec une clé d’environnement : Positron, puis les fonds MapTiler du catalogue, dans son ordre, sans `hybrid`', () => {
    const maptiler = PREDEFINED_BASEMAPS.filter((b) => b.acces === 'cle-maptiler').map((b) => b.key)
    expect(fondsParDefaut('cle-env')).toEqual(['positron', ...maptiler])
    expect(fondsParDefaut('cle-env')).toEqual(['positron', 'basic-v2', 'satellite', 'streets-v2', 'outdoor-v2'])
  })

  it('sans clé : Positron seul, jamais un fond MapTiler qui partirait sans clé', () => {
    expect(fondsParDefaut('')).toEqual(['positron'])
  })

  it('chaque clé rendue est au catalogue', () => {
    for (const cle of [...fondsParDefaut('cle-env'), ...fondsParDefaut('')]) {
      expect(PREDEFINED_BASEMAPS.some((b) => b.key === cle)).toBe(true)
    }
  })
})

describe('backlog-fonds-libres-3 / AC2-AC3 : les trois sites passent par fondsParDefaut', () => {
  it.each(['hooks/useAvailableBasemaps.ts', 'app/HomePageClient.tsx', 'components/ObsMap.tsx'])(
    '%s appelle fondsParDefaut avec la clé d’environnement',
    (site) => {
      expect(lire(site)).toMatch(/fondsParDefaut\(MAPTILER_CONFIG\.apiKey\)/)
    },
  )

  it('aucun fichier du produit ne recopie le repli hors de basemapConfig.ts', () => {
    const fautifs = PRODUIT
      .filter(({ rel }) => rel !== path.join('lib', 'basemapConfig.ts'))
      .filter(({ code }) => /MAPTILER_CONFIG\.styles|PREDEFINED_BASEMAPS\.slice\(/.test(code))
      .map(({ rel }) => rel)
    expect(fautifs).toEqual([])
  })

  it('src/config/maptiler.ts ne porte plus de liste de styles', () => {
    expect(lire('config/maptiler.ts')).not.toMatch(/styles\s*:/)
  })
})

describe('backlog-fonds-libres-3 / AC4 : `hybrid` a quitté le produit', () => {
  it('aucune clé `hybrid` dans src/ hors tests', () => {
    const fautifs = PRODUIT.filter(({ code }) => /['"`]hybrid['"`]/.test(code)).map(({ rel }) => rel)
    expect(fautifs).toEqual([])
  })
})
