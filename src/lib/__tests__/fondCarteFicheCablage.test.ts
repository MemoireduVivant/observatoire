// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story backlog-carte-credits-4 (AC1) — garde STATIQUE : le fond de la carte des fiches est
 * celui du tenant.
 *
 * La chaîne : `admin_config['basemaps']` → Server Component de page
 * (`fondCarteTenant(adminConfig.basemaps)`) → prop `fondCarte` → `FicheTaxon` →
 * `FondCarteProvider` → `useFondCarte()` dans `EspeceMap` → `styleDuFond` et `fondRepliable`.
 *
 * Couper un maillon ne casse rien de visible : la carte retombe sur le défaut du produit, s'affiche,
 * et seul le tenant qui a choisi un autre fond voit ses fiches dessinées et créditées sur un fond
 * qu'il n'a pas choisi. D'où une garde de câblage, patron `attributionGeoCablage`.
 */
import { describe, expect, it } from 'vitest'
import { readFileSync, readdirSync, statSync } from 'fs'
import path from 'path'

const SRC = path.resolve(__dirname, '../..')
const lire = (rel: string) => readFileSync(path.join(SRC, rel), 'utf8')

function fichiersTs(racine: string): string[] {
  const sortie: string[] = []
  for (const nom of readdirSync(racine)) {
    if (nom === '__tests__') continue
    const chemin = path.join(racine, nom)
    if (statSync(chemin).isDirectory()) sortie.push(...fichiersTs(chemin))
    else if (/\.tsx?$/.test(nom)) sortie.push(chemin)
  }
  return sortie
}

describe('backlog-carte-credits-4 / AC1 — le fond des fiches est BRANCHÉ sur le tenant', () => {
  it.each(['app/espece/[cd_ref]/page.tsx', 'app/taxon/[rang]/[id]/page.tsx'])(
    '%s résout le fond du tenant et le passe à la fiche',
    (page) => {
      // backlog-fonds-libres-4 (AC4) : la clé d'environnement décide si un fond MapTiler est servable.
      expect(lire(page)).toMatch(/fondCarte=\{fondCarteTenant\(adminConfig\.basemaps, MAPTILER_CONFIG\.apiKey\)\}/)
    },
  )

  it.each(['app/espece/[cd_ref]/EspecePageClient.tsx', 'app/taxon/[rang]/[id]/TaxonPageClient.tsx'])(
    '%s transmet `fondCarte` à FicheTaxon',
    (client) => {
      expect(lire(client)).toMatch(/fondCarte=\{fondCarte\}/)
    },
  )

  it('FicheTaxon pose le fournisseur au-dessus des deux branches', () => {
    expect(lire('components/fiche-taxon/FicheTaxon.tsx')).toMatch(/<FondCarteProvider value=\{fondCarte/)
  })

  it('EspeceMap lit le fond du contexte, le charge par `chargerStyleFond` et replie sa mention dès l’ouverture', () => {
    const code = lire('components/fiche-taxon/sections/EspeceMap.tsx')
    expect(code).toMatch(/useFondCarte\(\)/)
    // backlog-fonds-libres-4 : `chargerStyleFond` résout le style par `styleDuFond`, avec le fond du contexte.
    expect(code).toMatch(/chargerStyleFond\(map, fond\.cle, \{ api_keys: fond\.apiKeys, custom: fond\.custom \}/)
    expect(code).toMatch(/replierAttribution\(map, \{ cadre:/)
  })

  it('aucun composant ne code en dur une URL de style MapTiler : le catalogue est la seule source', () => {
    const fautifs = fichiersTs(path.join(SRC, 'components'))
      .filter((f) => /api\.maptiler\.com\/maps\//.test(readFileSync(f, 'utf8')))
      .map((f) => path.relative(SRC, f))
    expect(fautifs, 'passer par `styleDuFond` / `resolveBasemapStyle` (basemapConfig.ts)').toEqual([])
  })
})
