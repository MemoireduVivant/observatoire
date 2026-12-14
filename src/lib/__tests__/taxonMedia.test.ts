// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Tests AC6 — lib pure `taxonMedia.ts` (story 13-3), sans réseau ni DB.
 *
 * Couvre : classification licence (D1/D2), filtre par tenant (D2/D3), parse de la
 * réponse iNat `taxa/{id}` (default_photo + taxon_photos, rang, dédup, filtre
 * licence à l'ingestion, URL medium vs original-nd D6), match `taxa?q=` (D8),
 * extraction auteur / source_url, et les builders SQL (select espèce, espèce
 * représentative D4/D7, delete D9, upsert idempotent).
 */
import { describe, it, expect } from 'vitest'
import {
  INAT_USER_AGENT,
  classifyLicense,
  filterByTenant,
  parseInatTaxon,
  parseInatMatch,
  pickPhotoUrl,
  extractAuthor,
  buildPhotoSourceUrl,
  buildMediaSelectSql,
  buildRepresentativeSpeciesSql,
  buildDeleteSql,
  buildUpsertSql,
  upsertParams,
  LICENSES_COMMERCIAL,
  LICENSES_NC,
  SOURCE_INAT,
  type MediaPhoto,
  type InatTaxonResponse,
  type InatSearchResponse,
} from '../taxonMedia'
import { GENERIC_PRODUCT_URL } from '../productIdentity'

// ──────────────────────────── classifyLicense (D1/D2) ───────────────────────

describe('classifyLicense', () => {
  it('cc0 / cc-by / cc-by-sa → commercial (D2)', () => {
    expect(classifyLicense('cc0')).toBe('commercial')
    expect(classifyLicense('cc-by')).toBe('commercial')
    expect(classifyLicense('cc-by-sa')).toBe('commercial')
  })

  it('cc-by-nc / -nc-sa / -nc-nd → nc (D1)', () => {
    expect(classifyLicense('cc-by-nc')).toBe('nc')
    expect(classifyLicense('cc-by-nc-sa')).toBe('nc')
    expect(classifyLicense('cc-by-nc-nd')).toBe('nc')
  })

  it('all-rights-reserved / null / undefined → reject', () => {
    expect(classifyLicense('all-rights-reserved')).toBe('reject')
    expect(classifyLicense(null)).toBe('reject')
    expect(classifyLicense(undefined)).toBe('reject')
  })

  it('cc-by-nd (hors whitelist D1) → reject', () => {
    expect(classifyLicense('cc-by-nd')).toBe('reject')
  })

  it('insensible à la casse + trim', () => {
    expect(classifyLicense('CC-BY')).toBe('commercial')
    expect(classifyLicense('  cc-by-nc  ')).toBe('nc')
  })

  it('whitelists disjointes et complètes (6 licences stockées)', () => {
    expect([...LICENSES_COMMERCIAL].sort()).toEqual(['cc-by', 'cc-by-sa', 'cc0'])
    expect([...LICENSES_NC].sort()).toEqual(['cc-by-nc', 'cc-by-nc-nd', 'cc-by-nc-sa'])
  })
})

// ──────────────────────────── filterByTenant (D2/D3) ────────────────────────

describe('filterByTenant', () => {
  const photos: MediaPhoto[] = [
    { url: 'a', license: 'cc0', attribution: null, author: null, source_url: null },
    { url: 'b', license: 'cc-by-nc', attribution: null, author: null, source_url: null },
    { url: 'c', license: 'cc-by-sa', attribution: null, author: null, source_url: null },
    { url: 'd', license: 'cc-by-nc-nd', attribution: null, author: null, source_url: null },
  ]

  it('ncAllowed=true → toutes les photos', () => {
    expect(filterByTenant(photos, true)).toHaveLength(4)
  })

  it('ncAllowed=false → seules les commerciales (cc0/cc-by/cc-by-sa)', () => {
    const out = filterByTenant(photos, false)
    expect(out.map((p) => p.url)).toEqual(['a', 'c'])
  })
})

// ──────────────────────────── parseInatTaxon (D5/D6/D1) ─────────────────────

const taxonFixture: InatTaxonResponse = {
  results: [
    {
      id: 12345,
      default_photo: {
        id: 1001,
        license_code: 'cc-by-nc',
        attribution: '(c) Jane Doe, some rights reserved (CC-BY-NC)',
        url: 'https://inaturalist-open-data.s3.amazonaws.com/photos/1001/square.jpg?1',
        medium_url: 'https://inaturalist-open-data.s3.amazonaws.com/photos/1001/medium.jpg?1',
      },
      taxon_photos: [
        // doublon de la default (même id/url) → dédupliqué
        {
          photo: {
            id: 1001,
            license_code: 'cc-by-nc',
            url: 'https://inaturalist-open-data.s3.amazonaws.com/photos/1001/square.jpg?1',
          },
        },
        // cc0 commerciale, URL square → medium dérivé
        {
          photo: {
            id: 1002,
            license_code: 'cc0',
            attribution: '(c) John Smith',
            url: 'https://inaturalist-open-data.s3.amazonaws.com/photos/1002/square.jpg?2',
          },
        },
        // ARR → rejetée à l'ingestion
        {
          photo: {
            id: 1003,
            license_code: 'all-rights-reserved',
            url: 'https://inaturalist-open-data.s3.amazonaws.com/photos/1003/square.jpg?3',
          },
        },
        // cc-by-nc-nd → URL original (D6, no-derivatives)
        {
          photo: {
            id: 1004,
            license_code: 'cc-by-nc-nd',
            attribution_name: 'Acme Naturalist',
            url: 'https://inaturalist-open-data.s3.amazonaws.com/photos/1004/square.jpg?4',
          },
        },
      ],
    },
  ],
}

describe('parseInatTaxon', () => {
  const out = parseInatTaxon(taxonFixture, 60585)

  it('default_photo rang 0, taxon_photos rang croissant, ARR rejetée, default dédupliquée', () => {
    expect(out.map((p) => ({ rang: p.rang, license: p.license }))).toEqual([
      { rang: 0, license: 'cc-by-nc' },
      { rang: 2, license: 'cc0' },
      { rang: 4, license: 'cc-by-nc-nd' },
    ])
  })

  it('URL medium par défaut (D6) — explicite ou dérivée du square', () => {
    expect(out[0].url).toBe('https://inaturalist-open-data.s3.amazonaws.com/photos/1001/medium.jpg?1')
    expect(out[1].url).toBe('https://inaturalist-open-data.s3.amazonaws.com/photos/1002/medium.jpg?2')
  })

  it('URL original pour cc-by-nc-nd (D6, no-derivatives)', () => {
    expect(out[2].url).toBe('https://inaturalist-open-data.s3.amazonaws.com/photos/1004/original.jpg?4')
  })

  it('auteur, source_url (page iNat) et source renseignés', () => {
    expect(out[0].author).toBe('Jane Doe')
    expect(out[1].author).toBe('John Smith')
    expect(out[2].author).toBe('Acme Naturalist') // attribution_name prioritaire
    expect(out[0].sourceUrl).toBe('https://www.inaturalist.org/photos/1001')
    expect(out[0].source).toBe(SOURCE_INAT)
    expect(out[0].cdRef).toBe(60585)
  })

  it('borne le nombre de taxon_photos (maxTaxonPhotos)', () => {
    const many: InatTaxonResponse = {
      results: [
        {
          id: 1,
          default_photo: null,
          taxon_photos: Array.from({ length: 10 }, (_, i) => ({
            photo: {
              id: 2000 + i,
              license_code: 'cc0',
              url: `https://inaturalist-open-data.s3.amazonaws.com/photos/${2000 + i}/square.jpg`,
            },
          })),
        },
      ],
    }
    expect(parseInatTaxon(many, 1, 3)).toHaveLength(3)
  })

  it('réponse vide / sans results → []', () => {
    expect(parseInatTaxon(null, 1)).toEqual([])
    expect(parseInatTaxon({ results: [] }, 1)).toEqual([])
    expect(parseInatTaxon({ results: [{ id: 1 }] }, 1)).toEqual([])
  })

  it('toutes les photos non utilisables (ARR/null) → []', () => {
    const allRejected: InatTaxonResponse = {
      results: [
        {
          id: 1,
          default_photo: { id: 9, license_code: 'all-rights-reserved', url: 'x/square.jpg' },
          taxon_photos: [{ photo: { id: 10, license_code: null, url: 'y/square.jpg' } }],
        },
      ],
    }
    expect(parseInatTaxon(allRejected, 1)).toEqual([])
  })
})

// ──────────────────────────── parseInatMatch (D8) ───────────────────────────

describe('parseInatMatch', () => {
  it('un seul résultat → son id', () => {
    const json: InatSearchResponse = { results: [{ id: 42, name: 'Bufo spinosus' }] }
    expect(parseInatMatch(json, 'Bufo bufo')).toBe(42)
  })

  it('plusieurs résultats, premier nom exact → son id', () => {
    const json: InatSearchResponse = {
      results: [{ id: 7, name: 'Bufo bufo' }, { id: 8, name: 'Bufo bufo spinosus' }],
    }
    expect(parseInatMatch(json, '  Bufo bufo  ')).toBe(7)
  })

  it('match exact NON en tête (autocomplete fuzzy) → renvoie le match exact (T8a)', () => {
    // Cas réel iNat : q='Bufo bufo' → results[0]='Anaxyrus americanus', exact en pos 1.
    const json: InatSearchResponse = {
      results: [
        { id: 64968, name: 'Anaxyrus americanus' },
        { id: 8, name: 'Bufo bufo' },
        { id: 9, name: 'Bubo virginianus' },
      ],
    }
    expect(parseInatMatch(json, 'Bufo bufo')).toBe(8)
  })

  it('plusieurs résultats sans aucun nom exact → null (ambigu)', () => {
    const json: InatSearchResponse = {
      results: [{ id: 7, name: 'Bufo bufoides' }, { id: 8, name: 'Bufo spinosus' }],
    }
    expect(parseInatMatch(json, 'Bufo bufo')).toBeNull()
  })

  it('aucun résultat → null', () => {
    expect(parseInatMatch({ results: [] }, 'X')).toBeNull()
    expect(parseInatMatch(null, 'X')).toBeNull()
  })

  it('id invalide en tête → null', () => {
    expect(parseInatMatch({ results: [{ name: 'X' }] }, 'X')).toBeNull()
    expect(parseInatMatch({ results: [{ id: -1, name: 'X' }] }, 'X')).toBeNull()
  })
})

// ──────────────────────────── pickPhotoUrl / extractAuthor ──────────────────

describe('pickPhotoUrl (D6)', () => {
  it('non-nd : medium_url explicite prioritaire', () => {
    expect(pickPhotoUrl({ url: 'a/square.jpg', medium_url: 'a/medium.jpg' }, 'cc-by')).toBe('a/medium.jpg')
  })
  it('non-nd : dérive medium du square si pas de medium_url', () => {
    expect(pickPhotoUrl({ url: 'a/square.jpg?1' }, 'cc-by-nc')).toBe('a/medium.jpg?1')
  })
  it('nd : original_url explicite prioritaire', () => {
    expect(pickPhotoUrl({ url: 'a/square.jpg', original_url: 'a/original.jpg' }, 'cc-by-nc-nd')).toBe(
      'a/original.jpg'
    )
  })
  it('nd : dérive original du square', () => {
    expect(pickPhotoUrl({ url: 'a/square.png?2' }, 'cc-by-nc-nd')).toBe('a/original.png?2')
  })
  it('aucune URL → null', () => {
    expect(pickPhotoUrl({}, 'cc-by')).toBeNull()
  })
  it('URL sans jeton de taille reconnu → renvoie la base telle quelle (non-nd)', () => {
    expect(pickPhotoUrl({ url: 'https://host/img.jpg' }, 'cc-by')).toBe('https://host/img.jpg')
  })
})

describe('extractAuthor', () => {
  it('attribution_name prioritaire', () => {
    expect(extractAuthor({ attribution_name: 'Jane', attribution: '(c) Bob' })).toBe('Jane')
  })
  it('extrait le nom de « (c) NAME, … »', () => {
    expect(extractAuthor({ attribution: '(c) John Doe, some rights reserved (CC-BY-NC)' })).toBe('John Doe')
  })
  it('extrait le nom de « © NAME »', () => {
    expect(extractAuthor({ attribution: '© Marie Curie' })).toBe('Marie Curie')
  })
  it('attribution absente → null', () => {
    expect(extractAuthor({})).toBeNull()
  })
})

describe('buildPhotoSourceUrl', () => {
  it('id valide → page iNat', () => {
    expect(buildPhotoSourceUrl({ id: 1001 })).toBe('https://www.inaturalist.org/photos/1001')
  })
  it('id absent → null', () => {
    expect(buildPhotoSourceUrl({})).toBeNull()
  })
})

// ──────────────────────────── Builders SQL ──────────────────────────────────

describe('builders SQL', () => {
  it('buildMediaSelectSql : WHERE cd_ref=$1 + ORDER BY rang ASC + table interpolée', () => {
    const sql = buildMediaSelectSql('web.taxon_media')
    expect(sql).toContain('FROM web.taxon_media')
    expect(sql).toContain('WHERE cd_ref = $1')
    expect(sql).toContain('ORDER BY rang ASC')
  })

  it('buildRepresentativeSpeciesSql : cd_ref_{rang}=$1 + nb_obs DESC + LIMIT 1 (D4/D7)', () => {
    const sql = buildRepresentativeSpeciesSql('web.observatoire_especes_catalogue', 'famille')
    expect(sql).toContain('FROM web.observatoire_especes_catalogue')
    expect(sql).toContain('WHERE cd_ref_famille = $1')
    expect(sql).toContain('ORDER BY nb_obs DESC')
    expect(sql).toContain('LIMIT 1')
  })

  it('buildDeleteSql : DELETE WHERE cd_ref=$1 (D9)', () => {
    expect(buildDeleteSql('web.taxon_media')).toBe('DELETE FROM web.taxon_media WHERE cd_ref = $1')
  })

  it('buildUpsertSql : ON CONFLICT (cd_ref, url) DO UPDATE', () => {
    const sql = buildUpsertSql('web.taxon_media')
    expect(sql).toContain('INSERT INTO web.taxon_media')
    expect(sql).toContain('ON CONFLICT (cd_ref, url) DO UPDATE')
    expect(sql).toContain('derniere_maj = now()')
  })

  it('upsertParams : 8 params positionnels dans l\'ordre du SQL', () => {
    const params = upsertParams({
      cdRef: 60585,
      url: 'u',
      license: 'cc0',
      attribution: 'attr',
      author: 'auth',
      source: SOURCE_INAT,
      sourceUrl: 'src',
      rang: 2,
    })
    expect(params).toEqual([60585, 'u', 'cc0', 'attr', 'auth', SOURCE_INAT, 'src', 2])
  })
})

describe('INAT_USER_AGENT (contact du produit)', () => {
  it('annonce à iNaturalist le contact joignable du produit, aucun autre domaine', () => {
    expect(INAT_USER_AGENT).toContain(GENERIC_PRODUCT_URL)
    expect(INAT_USER_AGENT.replace(GENERIC_PRODUCT_URL, '')).not.toMatch(/https?:\/\/|[a-z0-9-]+\.[a-z]{2,}/i)
  })
})
