// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Tests du builder GPKG mailles (`buildMaillesGpkg`) : le buffer produit est un GeoPackage valide
 * (en-tête SQLite, `application_id` GPKG 0x47504B47, couche `mailles` enregistrée comme `features`
 * dans `gpkg_contents` et colonne géométrie dans `gpkg_geometry_columns`, une ligne par maille).
 * `buildGpkg` (territoire) n'est pas touché. Le test exécute le vrai `better-sqlite3`, sans mock :
 * un binaire natif qui ne charge pas sur la plateforme le fait échouer.
 */
import { describe, it, expect, afterEach } from 'vitest'
import { writeFileSync, unlinkSync } from 'fs'
import { tmpdir } from 'os'
import { join } from 'path'
import { buildMaillesGpkg, buildGpkg, type GpkgMailleRow } from '../gpkgBuilder'

const identite = { cd_ref: '60630', nom_valide: 'Lutra lutra', nom_vern: "Loutre d'Europe", nom_francais: "Loutre d'Europe" }

const mailles: GpkgMailleRow[] = [
  { code_zone: 'E092N671', nb_obs: 12, geom_wkb: Buffer.from([0x01, 0x02, 0x03]) },
  { code_zone: 'E093N671', nb_obs: 3, geom_wkb: Buffer.from([0x04, 0x05, 0x06]) },
]

const tmpFiles: string[] = []
afterEach(() => {
  for (const f of tmpFiles.splice(0)) { try { unlinkSync(f) } catch { /* ignoré */ } }
})

async function openGpkg(buffer: Buffer) {
  const { default: Database } = await import('better-sqlite3')
  const path = join(tmpdir(), `gpkg-test-${process.pid}-${tmpFiles.length}.gpkg`)
  writeFileSync(path, buffer)
  tmpFiles.push(path)
  return new Database(path, { readonly: true })
}

describe('buildMaillesGpkg', () => {
  it('produit un buffer avec en-tête SQLite et application_id GPKG', async () => {
    const buf = await buildMaillesGpkg(mailles, identite, '16-07-2026', 'GeoNature')
    // En-tête SQLite : "SQLite format 3\0"
    expect(buf.subarray(0, 16).toString('latin1')).toBe('SQLite format 3\0')
    // application_id à l'offset 68, big-endian : 0x47504B47 = 'GPKG'
    expect(buf.readUInt32BE(68)).toBe(0x47504b47)
  })

  it('enregistre la couche mailles comme features + colonne géométrie', async () => {
    const buf = await buildMaillesGpkg(mailles, identite, '16-07-2026', 'GeoNature')
    const db = await openGpkg(buf)
    try {
      const content = db.prepare(
        `SELECT data_type, srs_id FROM gpkg_contents WHERE table_name = 'mailles'`
      ).get() as { data_type: string; srs_id: number } | undefined
      expect(content?.data_type).toBe('features')
      expect(content?.srs_id).toBe(4326)

      const geom = db.prepare(
        `SELECT column_name, srs_id FROM gpkg_geometry_columns WHERE table_name = 'mailles'`
      ).get() as { column_name: string; srs_id: number } | undefined
      expect(geom?.column_name).toBe('geom')
      expect(geom?.srs_id).toBe(4326)
    } finally {
      db.close()
    }
  })

  it('insère une ligne par maille avec code + nb_obs + identité taxon', async () => {
    const buf = await buildMaillesGpkg(mailles, identite, '16-07-2026', 'GeoNature')
    const db = await openGpkg(buf)
    try {
      const count = db.prepare(`SELECT COUNT(*) AS n FROM mailles`).get() as { n: number }
      expect(count.n).toBe(2)

      const row = db.prepare(
        `SELECT code_maille, nb_obs, cd_ref, nom_valide, nom_vern, source, export_date FROM mailles ORDER BY nb_obs DESC LIMIT 1`
      ).get() as Record<string, unknown>
      expect(row.code_maille).toBe('E092N671')
      expect(row.nb_obs).toBe(12)
      expect(row.cd_ref).toBe('60630')
      expect(row.nom_valide).toBe('Lutra lutra')
      expect(row.nom_vern).toBe("Loutre d'Europe")
      expect(row.source).toBe('GeoNature')
      expect(row.export_date).toBe('16-07-2026')
    } finally {
      db.close()
    }
  })

  it('espèce sans obs maille → GPKG valide à 0 feature', async () => {
    const buf = await buildMaillesGpkg([], identite, '16-07-2026', 'GeoNature')
    const db = await openGpkg(buf)
    try {
      const count = db.prepare(`SELECT COUNT(*) AS n FROM mailles`).get() as { n: number }
      expect(count.n).toBe(0)
      // La couche reste enregistrée même sans feature (carte vide honnête).
      const content = db.prepare(`SELECT data_type FROM gpkg_contents WHERE table_name = 'mailles'`).get() as { data_type: string } | undefined
      expect(content?.data_type).toBe('features')
    } finally {
      db.close()
    }
  })

  it('nom_vern null est accepté (cas taxon supra)', async () => {
    const buf = await buildMaillesGpkg(mailles, { cd_ref: '186537', nom_valide: 'Mammalia', nom_vern: null, nom_francais: 'Mammifères' }, '16-07-2026', 'GeoNature')
    const db = await openGpkg(buf)
    try {
      const row = db.prepare(`SELECT nom_vern, nom_valide FROM mailles LIMIT 1`).get() as { nom_vern: unknown; nom_valide: string }
      expect(row.nom_vern).toBeNull()
      expect(row.nom_valide).toBe('Mammalia')
    } finally {
      db.close()
    }
  })

  // Série backlog-noms-fr, story 4 (D-N12, AC5) : la colonne française s'ajoute en DERNIER.
  it('nom_francais en dernière colonne ; les colonnes d’avant gardent nom et place', async () => {
    const buf = await buildMaillesGpkg(mailles, { cd_ref: '185961', nom_valide: 'Aves', nom_vern: null, nom_francais: 'Oiseaux' }, '16-07-2026', 'GeoNature')
    const db = await openGpkg(buf)
    try {
      const colonnes = (db.prepare(`PRAGMA table_info(mailles)`).all() as { name: string }[]).map((c) => c.name)
      expect(colonnes).toEqual(['fid', 'geom', 'code_maille', 'nb_obs', 'cd_ref', 'nom_valide', 'nom_vern', 'source', 'export_date', 'nom_francais'])
      const row = db.prepare(`SELECT nom_valide, nom_vern, nom_francais FROM mailles LIMIT 1`).get() as Record<string, unknown>
      expect(row).toEqual({ nom_valide: 'Aves', nom_vern: null, nom_francais: 'Oiseaux' })
    } finally {
      db.close()
    }
  })

  it('taxon sans nom français : nom_francais NULL, jamais le latin recopié', async () => {
    const buf = await buildMaillesGpkg(mailles, { cd_ref: '999999', nom_valide: 'Succineidae', nom_vern: null, nom_francais: null }, '16-07-2026', 'GeoNature')
    const db = await openGpkg(buf)
    try {
      const row = db.prepare(`SELECT nom_francais FROM mailles LIMIT 1`).get() as { nom_francais: unknown }
      expect(row.nom_francais).toBeNull()
    } finally {
      db.close()
    }
  })
})

describe('buildGpkg (territoire) : nom_francais en dernière colonne de `especes` (backlog-noms-fr-4)', () => {
  const territoire = { code_zone: '80021', nom_zone: 'Amiens', geom_wkb: Buffer.from([0x01, 0x02]), nb_obs: 9, nb_especes: 2, an_obs_min: 2000, an_obs_max: 2024 }
  const espece = (cd: string, nomValide: string, nomVern: string) => ({
    cd_ref: cd, nom_valide: nomValide, nom_complet: `${nomValide} Auteur`, nom_vern: nomVern,
    group1_inpn: 'Arthropodes', group2_inpn: 'Insectes', ordre: 'Lepidoptera', famille: 'Pieridae',
    classe: 'Insecta', phylum: 'Arthropoda', regne: 'Animalia', nb_obs: 4, grain_diffusion: 'precis',
  })

  it('Citron en dernière colonne, nom_vern brut à sa place ; une espèce sans nom porte NULL', async () => {
    const buf = await buildGpkg(territoire, [
      espece('54383', 'Gonepteryx rhamni', 'Citron (Le), Limon (Le), Piéride du Nerprun (La)'),
      espece('999999', 'Xus yus', ''),
    ], '22-10-2026', 'GeoNature')
    const db = await openGpkg(buf)
    try {
      const colonnes = (db.prepare(`PRAGMA table_info(especes)`).all() as { name: string }[]).map((c) => c.name)
      expect(colonnes).toEqual([
        'fid', 'code_zone', 'cd_ref', 'nom_valide', 'nom_complet', 'nom_vern', 'group1_inpn', 'group2_inpn',
        'ordre', 'famille', 'classe', 'phylum', 'regne', 'nb_obs', 'grain_diffusion', 'nom_francais',
      ])
      const lignes = db.prepare(`SELECT cd_ref, nom_valide, nom_vern, nom_francais FROM especes ORDER BY cd_ref`).all()
      expect(lignes).toEqual([
        { cd_ref: '54383', nom_valide: 'Gonepteryx rhamni', nom_vern: 'Citron (Le), Limon (Le), Piéride du Nerprun (La)', nom_francais: 'Citron' },
        { cd_ref: '999999', nom_valide: 'Xus yus', nom_vern: '', nom_francais: null },
      ])
    } finally {
      db.close()
    }
  })
})
