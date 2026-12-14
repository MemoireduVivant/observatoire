// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story `backlog-communes-homonymes-departement` (AC4) : une source pour toutes les surfaces.
 *
 * Le libellé désambiguïsé (« Abancourt (Nord) ») se forme côté serveur, par `libelleZone`, en deux
 * endroits seulement : `/api/territoires/stats` (jointure sur `zones_referentiel`) et les routes qui
 * lisent le nom ailleurs, par `libelleZoneServeur`. Ce test liste les surfaces et la source de leur
 * nom ; une route neuve qui servirait le nom d'une zone sans passer par le libellé le fait rougir.
 *
 * ⚠️ Ce test lit du TEXTE. Il prouve le câblage, pas le rendu : le rendu est prouvé par
 * `Sidebar.homonymes.test.tsx` (route réelle → Sidebar → ZoneRow) et par les tests des routes.
 */
import fs from 'fs'
import path from 'path'
import { describe, expect, it } from 'vitest'
import { stripComments } from '@/test/stripComments'

const RACINE = path.resolve(__dirname, '../../..')
const lire = (f: string) => stripComments(fs.readFileSync(path.join(RACINE, f), 'utf8'))

/** Les routes qui lisent le nom d'une zone hors de `/api/territoires/stats`. */
const ROUTES_LIBELLE = [
  'src/app/api/territoires/badge/route.ts',
  'src/app/api/territoires/geodata/route.ts', // export GeoJSON d'une zone
  'src/app/api/territoires/gpkg/route.ts', // export GPKG d'une zone (contenu et nom du fichier)
  // La table des tuiles de contours (backlog-contours-3) : son SQL vit dans `src/lib/tuilesContours.ts`,
  // invisible au scan ; listée quand même, elle sert des noms (le nom écrit par la carte au clic,
  // depuis le retrait des routes GeoJSON, backlog-contours-7-retrait).
  'src/app/api/territoires/tuiles/table/route.ts',
]

/**
 * Les surfaces qui affichent le nom lu par `/api/territoires/stats`, et le fichier qui fait l'appel
 * (`loadTerritoireStats`) dont leur nom descend. Aucune ne met le nom en forme elle-même.
 */
const SURFACES_VIA_STATS: Array<[surface: string, appel: string]> = [
  ['src/components/sidebar/ZoneRow.tsx', 'src/components/Sidebar.tsx'],
  ['src/components/StatsPanel.tsx', 'src/components/Sidebar.tsx'], // `communeData` du store
  ['src/app/territoire/[type]/[code]/TerritoirePageClient.tsx', 'src/hooks/useTerritoireData.ts'],
  ['src/components/ZoneDashboards.tsx', 'src/hooks/useTerritoireData.ts'], // `communeData` du store
  ['src/app/territoire/[type]/[code]/comparaison/TerritoireComparisonClient.tsx', 'src/app/territoire/[type]/[code]/comparaison/TerritoireComparisonClient.tsx'],
  ['src/app/territoire/[type]/[code]/comparaison/ZoneSelector.tsx', 'src/app/territoire/[type]/[code]/comparaison/TerritoireComparisonClient.tsx'],
  // Partage et exports : `nomZone` en prop, depuis la fiche ou la comparaison.
  ['src/components/export/ShareExportModal.tsx', 'src/hooks/useTerritoireData.ts'],
  ['src/components/export/PartagerTab.tsx', 'src/hooks/useTerritoireData.ts'],
  ['src/components/share/shareWorld.ts', 'src/hooks/useTerritoireData.ts'],
  ['src/lib/export/citation.ts', 'src/hooks/useTerritoireData.ts'],
  ['src/components/export/PDFDocument.tsx', 'src/hooks/useTerritoireData.ts'],
  ['src/components/export/SynthesePDFDocument.tsx', 'src/hooks/useTerritoireData.ts'],
  ['src/components/export/TerrainA5PDFDocument.tsx', 'src/hooks/useTerritoireData.ts'],
  ['src/components/export/SignaletiquePDFDocument.tsx', 'src/hooks/useTerritoireData.ts'],
  ['src/hooks/useZonesLieu.ts', 'src/hooks/useZonesLieu.ts'], // filtre par lieu de l'accueil Espèce
]

/**
 * Les routes qui servent un nom de zone SANS le libellé, et pourquoi. Toute autre route qui
 * sélectionne `area_name AS nom`, `… AS nom_zone` ou `nom_commune AS nom` fait rougir le test.
 */
const EXEMPTEES: Record<string, string> = {
  'src/app/api/communes/stats/route.ts': 'aucun appelant (`loadCommuneStats` sans lecteur dans src/)',
  'src/app/api/taxons/[rang]/[cd_ref]/enfants/route.ts': 'noms de taxons, pas de zones',
}

function routesApi(dir = path.join(RACINE, 'src/app/api')): string[] {
  const out: string[] = []
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, e.name)
    if (e.isDirectory()) {
      if (e.name !== '__tests__') out.push(...routesApi(full))
    } else if (e.name === 'route.ts') out.push(path.relative(RACINE, full))
  }
  return out
}

describe('libellé des zones homonymes : une source pour toutes les surfaces', () => {
  it('/api/territoires/stats joint zones_referentiel et met le nom en forme par libelleZone', () => {
    const src = lire('src/app/api/territoires/stats/route.ts')
    expect(src).toMatch(/vm\('zones_referentiel'\)/)
    expect(src).toMatch(/nommerZone\(/)
    expect(lire('src/lib/libelleZoneServeur.ts')).toMatch(/from '@\/lib\/libelleZone'/)
  })

  it.each(ROUTES_LIBELLE)('%s lit les homonymes et forme le libellé', (f) => {
    const src = lire(f)
    expect(src).toMatch(/lireHomonymes\(/)
    expect(src).toMatch(/libelleDepuisHomonymes\(/)
  })

  it.each(SURFACES_VIA_STATS)('%s tient son nom de /api/territoires/stats (appel : %s)', (surface, appel) => {
    expect(fs.existsSync(path.join(RACINE, surface)), surface).toBe(true)
    expect(lire(appel)).toMatch(/loadTerritoireStats\(/)
  })

  it('loadTerritoireStats appelle /api/territoires/stats', () => {
    expect(lire('src/utils/csvLoader.ts')).toMatch(/export async function loadTerritoireStats[\s\S]{0,400}\/api\/territoires\/stats\//)
  })

  it('aucune autre route ne sert le nom d’une zone sans le libellé', () => {
    const sansLibelle = routesApi().filter((f) => {
      if (f === 'src/app/api/territoires/stats/route.ts' || ROUTES_LIBELLE.includes(f) || f in EXEMPTEES) return false
      return /area_name\s+AS\s+nom\b|AS\s+nom_zone\b|nom_commune\s+AS\s+nom\b/i.test(lire(f))
    })
    expect(sansLibelle, 'route à câbler sur libelleZoneServeur, ou à exempter avec sa raison').toEqual([])
  })

  it('le département ne se déduit jamais du code', () => {
    for (const f of ['src/lib/libelleZone.ts', 'src/lib/libelleZoneServeur.ts']) {
      expect(lire(f)).not.toMatch(/\.slice\(0,\s*2\)|substring\(0,\s*2\)/)
    }
  })
})
