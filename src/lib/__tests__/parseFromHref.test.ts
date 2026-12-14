// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Tests AC5 — helper anti open-redirect pour `?from=` de la route /espece.
 *
 * Story 8-1 (Foundation Fiches Espèces v0). Le helper restreint les valeurs
 * `from` acceptées à un chemin territoire interne strict — toute autre forme
 * (URL absolue, schéma exotique, path admin, chaîne trop longue) est rejetée
 * et le composant `<FicheTaxon>` retombe sur `/territoires`.
 */

import { describe, it, expect } from 'vitest'
import { parseFromHref } from '../parseFromHref'

describe('parseFromHref — anti open-redirect /espece?from=', () => {
  describe('valeurs absentes', () => {
    it('retourne null pour undefined', () => {
      expect(parseFromHref(undefined)).toBeNull()
    })

    it('retourne null pour null', () => {
      expect(parseFromHref(null)).toBeNull()
    })

    it('retourne null pour chaîne vide', () => {
      expect(parseFromHref('')).toBeNull()
    })
  })

  describe('chemins territoire légitimes', () => {
    it('accepte /territoire/com/80021', () => {
      expect(parseFromHref('/territoire/com/80021')).toBe('/territoire/com/80021')
    })

    it('accepte /territoire/znieff/FR220080001', () => {
      expect(parseFromHref('/territoire/znieff/FR220080001')).toBe('/territoire/znieff/FR220080001')
    })

    it('accepte /territoire/ens/CODE_ENS', () => {
      expect(parseFromHref('/territoire/ens/CODE_ENS')).toBe('/territoire/ens/CODE_ENS')
    })

    it('accepte /territoire/pnr/CODE-PNR-001', () => {
      expect(parseFromHref('/territoire/pnr/CODE-PNR-001')).toBe('/territoire/pnr/CODE-PNR-001')
    })

    it('accepte /territoire/rnn/CODE_RNN', () => {
      expect(parseFromHref('/territoire/rnn/CODE_RNN')).toBe('/territoire/rnn/CODE_RNN')
    })

    it('accepte /territoire/epci/200066587', () => {
      expect(parseFromHref('/territoire/epci/200066587')).toBe('/territoire/epci/200066587')
    })

    it('accepte /territoire/mailles/E075N625', () => {
      expect(parseFromHref('/territoire/mailles/E075N625')).toBe('/territoire/mailles/E075N625')
    })
  })

  describe('payloads d’attaque', () => {
    it('rejette URL absolue https://evil.com', () => {
      expect(parseFromHref('https://evil.com')).toBeNull()
    })

    it('rejette URL absolue avec path territoire', () => {
      expect(parseFromHref('https://evil.com/territoire/com/80021')).toBeNull()
    })

    it('rejette path admin', () => {
      expect(parseFromHref('/admin/users')).toBeNull()
    })

    it('rejette path racine /', () => {
      expect(parseFromHref('/')).toBeNull()
    })

    it('rejette schéma javascript:', () => {
      expect(parseFromHref('javascript:alert(1)')).toBeNull()
    })

    it('rejette protocol-relative //evil.com', () => {
      expect(parseFromHref('//evil.com')).toBeNull()
    })

    it('rejette type non whitelisté /territoire/foo/123', () => {
      expect(parseFromHref('/territoire/foo/123')).toBeNull()
    })

    it('rejette path avec query string', () => {
      expect(parseFromHref('/territoire/com/80021?evil=1')).toBeNull()
    })

    it('rejette path avec fragment', () => {
      expect(parseFromHref('/territoire/com/80021#fr')).toBeNull()
    })

    it('rejette chaîne de longueur > 200', () => {
      const long = '/territoire/com/' + 'A'.repeat(200)
      expect(parseFromHref(long)).toBeNull()
    })
  })

  // ── Fix navigation retour : racines home (paire du switch de monde, AxeSwitch) ──
  describe('racines home légitimes', () => {
    it('accepte /especes (retour vers la home espèce)', () => {
      expect(parseFromHref('/especes')).toBe('/especes')
    })

    it('accepte /territoires (retour vers la home territoire)', () => {
      expect(parseFromHref('/territoires')).toBe('/territoires')
    })

    it('rejette /especes/extra (segment supplémentaire)', () => {
      expect(parseFromHref('/especes/extra')).toBeNull()
    })

    it('rejette /especes?evil=1 (query string)', () => {
      expect(parseFromHref('/especes?evil=1')).toBeNull()
    })
  })

  // ── Story backlog-filtres-especes-1 (AC5) : l'accueil Espèce FILTRÉ ─────────
  describe('accueil Espèce filtré (`/especes?<filtres>`)', () => {
    it('accepte les paramètres de filtre de l’accueil et `repr`', () => {
      const href = '/especes?classe=Aves&groupe=Mousses+et+h%C3%A9patiques&lr=nationale%3AVU&mois=4,5&repr=radial'
      expect(parseFromHref(href)).toBe(href)
    })

    it('rejette un nom de paramètre hors liste (même mêlé à des filtres)', () => {
      expect(parseFromHref('/especes?classe=Aves&evil=1')).toBeNull()
      expect(parseFromHref('/especes?preview=QUJD')).toBeNull()
      expect(parseFromHref('/especes?from=%2F%2Fevil.com')).toBeNull()
    })

    it('rejette un caractère hors de l’alphabet de `URLSearchParams`', () => {
      expect(parseFromHref('/especes?classe=a/b')).toBeNull()
      expect(parseFromHref('/especes?classe=Aves#x')).toBeNull()
      expect(parseFromHref('/especes?classe=<script>')).toBeNull()
      expect(parseFromHref('/especes?classe=Aves&&')).toBeNull()
      expect(parseFromHref('/especes?')).toBeNull()
    })

    it('accepte au-delà de 200 caractères, jusqu’à la borne de la famille', () => {
      const long = '/especes?' + Array.from({ length: 30 }, (_, i) => `ordre=Ordre${i}`).join('&')
      expect(long.length).toBeGreaterThan(200)
      expect(parseFromHref(long)).toBe(long)
      const tropLong = '/especes?classe=' + 'A'.repeat(2000)
      expect(parseFromHref(tropLong)).toBeNull()
    })

    it('ne relâche PAS les autres familles au-delà de 200 caractères', () => {
      expect(parseFromHref('/territoire/com/' + 'A'.repeat(200))).toBeNull()
    })
  })

  // ── Story 9-3 (AC5) : origines espèce + taxon (fil d'Ariane cliquable) ──────
  describe('chemins espèce / taxon (Story 9-3)', () => {
    it('accepte /espece/60585', () => {
      expect(parseFromHref('/espece/60585')).toBe('/espece/60585')
    })

    it('accepte /taxon/famille/187088', () => {
      expect(parseFromHref('/taxon/famille/187088')).toBe('/taxon/famille/187088')
    })

    it('accepte chaque rang supra whitelisté', () => {
      for (const rang of ['regne', 'phylum', 'classe', 'ordre', 'famille']) {
        expect(parseFromHref(`/taxon/${rang}/123`)).toBe(`/taxon/${rang}/123`)
      }
    })

    it('rejette /taxon/genre/1 (genre hors whitelist D1)', () => {
      expect(parseFromHref('/taxon/genre/1')).toBeNull()
    })

    it('rejette /taxon/espece/1 (espèce non routable par /taxon)', () => {
      expect(parseFromHref('/taxon/espece/1')).toBeNull()
    })

    it('rejette /espece/abc (cd_ref non numérique)', () => {
      expect(parseFromHref('/espece/abc')).toBeNull()
    })

    it('rejette /espece/12345678 (> 7 chiffres, borne parseCdRef)', () => {
      expect(parseFromHref('/espece/12345678')).toBeNull()
    })

    it('rejette /espece/60585?evil=1 (query string)', () => {
      expect(parseFromHref('/espece/60585?evil=1')).toBeNull()
    })

    it('rejette /taxon/famille/187088/extra (slash supplémentaire)', () => {
      expect(parseFromHref('/taxon/famille/187088/extra')).toBeNull()
    })
  })

  describe('caractères inattendus', () => {
    it('rejette code zone avec espace', () => {
      expect(parseFromHref('/territoire/com/80 021')).toBeNull()
    })

    it('rejette code zone avec slash supplémentaire', () => {
      expect(parseFromHref('/territoire/com/80021/extra')).toBeNull()
    })

    it('rejette code zone avec caractères spéciaux', () => {
      expect(parseFromHref('/territoire/com/80021<script>')).toBeNull()
    })
  })
})
