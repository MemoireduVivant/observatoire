// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story backlog-instances-gbif-6 (A6), AC4 — rapport des scripts d'ingestion :
 * cible affichée en tête (jamais le mot de passe) et ventilation finale
 * règne × (espèces | non-espèces).
 */
import { describe, it, expect } from 'vitest'
import {
  formatCibleIngestion,
  natureTaxon,
  creerVentilation,
  noterVentilation,
  formatVentilation,
  REGNE_INCONNU,
} from '../ingestRapport'

describe('formatCibleIngestion — dans quelle base écrit-on ? (D-A6-8)', () => {
  const env = {
    DB_NAME: 'geonature2db_exemple',
    DB_HOST: '127.0.0.1',
    DB_PORT: '15432',
    DB_USER: 'geonatadmin_exemple',
    DB_PASSWORD: 'secret-ne-pas-afficher',
  }

  it('porte base, hôte, port, schéma, table et rôle', () => {
    const s = formatCibleIngestion(env, 'web', 'web.taxon_media')
    expect(s).toContain('geonature2db_exemple@127.0.0.1:15432')
    expect(s).toContain('schéma web')
    expect(s).toContain('table web.taxon_media')
    expect(s).toContain('rôle geonatadmin_exemple')
  })

  it('ne porte JAMAIS le mot de passe', () => {
    expect(formatCibleIngestion(env, 'web', 'web.taxon_media')).not.toContain('secret')
  })

  it('variable absente → « ? » visible, jamais une chaîne vide qui passerait inaperçue', () => {
    const s = formatCibleIngestion({}, 'web', 'web.taxon_media')
    expect(s).toContain('?@?:5432')
  })
})

describe('natureTaxon — même découpage que les fiches d’instance (revue A6)', () => {
  it('cd_ref_sp = cd_ref → espèces', () => {
    expect(natureTaxon({ cd_ref: 12, cd_ref_sp: 12 })).toBe('espèces')
  })
  it('bigint rendu en chaîne par pg → comparé par valeur', () => {
    expect(natureTaxon({ cd_ref: '12', cd_ref_sp: 12 })).toBe('espèces')
  })
  it('cd_ref_sp renseigné mais différent → infraspécifiques (jamais comptés avec les espèces)', () => {
    expect(natureTaxon({ cd_ref: 13, cd_ref_sp: 12 })).toBe('infraspécifiques')
  })
  it('null → non-espèces', () => {
    expect(natureTaxon({ cd_ref: 14, cd_ref_sp: null })).toBe('non-espèces')
  })
  it('undefined (colonne absente) → non déterminé, jamais compté espèce ni non-espèce à tort', () => {
    expect(natureTaxon({ cd_ref: 15 })).toBe('nature inconnue')
  })
})

describe('ventilation règne × nature (D-A6-3, D-A6-8)', () => {
  it('compte traités et appariés par (règne, nature), trié par règne puis nature', () => {
    const v = creerVentilation()
    const plante = { regne: 'Plantae', cd_ref: 1, cd_ref_sp: 1 }
    const genre = { regne: 'Plantae', cd_ref: 5, cd_ref_sp: null }
    const champi = { regne: 'Fungi', cd_ref: 2, cd_ref_sp: 2 }
    noterVentilation(v, plante, 'traites')
    noterVentilation(v, plante, 'apparies')
    noterVentilation(v, plante, 'traites')
    noterVentilation(v, genre, 'traites')
    noterVentilation(v, champi, 'traites')

    const lignes = formatVentilation(v)
    expect(lignes).toHaveLength(3)
    expect(lignes[0]).toMatch(/^\s*Fungi\s+espèces\s+: 0\/1 \(0 %\)/)
    expect(lignes[1]).toMatch(/^\s*Plantae\s+espèces\s+: 1\/2 \(50 %\)/)
    expect(lignes[2]).toMatch(/^\s*Plantae\s+non-espèces\s+: 0\/1 \(0 %\)/)
  })

  it('règne vide ou null → libellé explicite, jamais regroupé avec un vrai règne', () => {
    const v = creerVentilation()
    noterVentilation(v, { regne: null, cd_ref: 1, cd_ref_sp: 1 }, 'traites')
    noterVentilation(v, { regne: '  ', cd_ref: 1, cd_ref_sp: 1 }, 'traites')
    expect(formatVentilation(v)[0]).toContain(REGNE_INCONNU)
    expect(formatVentilation(v)[0]).toContain('0/2')
  })

  it('rejets (règne incohérent) affichés seulement quand il y en a', () => {
    const v = creerVentilation()
    const t = { regne: 'Animalia', cd_ref: 3, cd_ref_sp: 3 }
    noterVentilation(v, t, 'traites')
    expect(formatVentilation(v)[0]).not.toContain('règne incohérent')
    noterVentilation(v, t, 'rejets')
    expect(formatVentilation(v)[0]).toContain('1 règne incohérent')
  })

  it('taux arrondi INFÉRIEUR : 199/200 s’affiche 99 %, jamais 100 %', () => {
    const v = creerVentilation()
    const t = { regne: 'Plantae', cd_ref: 1, cd_ref_sp: 1 }
    for (let i = 0; i < 200; i++) noterVentilation(v, t, 'traites')
    for (let i = 0; i < 199; i++) noterVentilation(v, t, 'apparies')
    expect(formatVentilation(v)[0]).toContain('199/200 (99 %)')
  })

  it('ventilation vide → une ligne qui le dit', () => {
    expect(formatVentilation(creerVentilation())).toEqual(['   (aucun taxon traité)'])
  })
})
