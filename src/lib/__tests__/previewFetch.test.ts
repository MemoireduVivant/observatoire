// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story `backlog-bac-a-sable-admin-2-routes-api` (BAS-2) — contrat du module pur (AC1, AC2).
 *
 * Ce que ces tests protègent, dans l'ordre d'importance :
 *
 * 1. **AC10 en miniature** : sans publication, l'URL sort **byte-identique**. C'est le contrat
 *    qui garantit zéro régression sur 100 % des visiteurs de tous les tenants — un tenant payant
 *    ne pose pas le flag, donc le provider publie `null`, donc ce module est un no-op total.
 * 2. **AC2** : `avecPreviewFetch` **délègue**. Aucune règle de refus n'est réécrite ici, donc
 *    les tests vérifient que les refus d'`avecPreview` s'appliquent bien aux URL d'API (et non
 *    que le module les réimplémente).
 */
import { describe, it, expect, beforeEach } from 'vitest'
import { avecPreviewFetch, publierPreviewCourant, previewCourant } from '@/lib/previewFetch'

const CHARGE = 'eyJ0aGVtZSI6e319'

describe('BAS-2 / AC1 — le module est un NO-OP tant que rien n’est publié', () => {
  beforeEach(() => publierPreviewCourant(null))

  it('rend l’URL byte-identique sans publication', () => {
    for (const url of [
      '/api/especes/catalogue',
      '/api/taxons/ordre/12345/stats/',
      '/api/territoires/synthese?type=com&code=80021',
      '/api/especes/60585/observations-filtrables?mois=5&annee_min=2000',
    ]) {
      expect(avecPreviewFetch(url)).toBe(url)
    }
  })

  it('⚠️ la charge VIDE est normalisée en `null` (sinon : caches contournés, URL nues)', () => {
    // Deux prédicats cohabitent dans la story : `avecPreview` décore sur la TRUTHINESS, le
    // contournement des caches module teste `!== null`. Une valeur `''` publiée donnerait le
    // pire des deux mondes — tous les caches module contournés, et pas une URL décorée.
    // Non atteignable aujourd'hui (`sanitizePreviewParam` rejette la chaîne vide), donc la
    // normalisation vit dans la porte et cette garde la rend vraie par construction.
    publierPreviewCourant('')
    expect(previewCourant()).toBeNull()
    expect(avecPreviewFetch('/api/site-info')).toBe('/api/site-info')
  })

  it('rend l’URL byte-identique quand la valeur publiée est `null`', () => {
    publierPreviewCourant(CHARGE)
    publierPreviewCourant(null)
    expect(avecPreviewFetch('/api/site-info')).toBe('/api/site-info')
    expect(previewCourant()).toBeNull()
  })

  it('décore quand une valeur est publiée, et ajoute `&` sur une URL qui a déjà une query', () => {
    publierPreviewCourant(CHARGE)
    expect(avecPreviewFetch('/api/site-info')).toBe(`/api/site-info?preview=${CHARGE}`)
    expect(avecPreviewFetch('/api/territoires/synthese?type=com&code=80021')).toBe(
      `/api/territoires/synthese?type=com&code=80021&preview=${CHARGE}`
    )
  })

  it('⚠️ l’ORDRE des paramètres existants n’est jamais modifié (le cache navigateur y est sensible)', () => {
    publierPreviewCourant(CHARGE)
    const url = '/api/taxons/ordre/12345/stats/?mois=5&annee_min=2000&lieu=80021&type_lieu=com'
    expect(avecPreviewFetch(url)).toBe(`${url}&preview=${CHARGE}`)
  })
})

describe('BAS-2 — ⛔ la publication est INERTE côté serveur (fuite entre visiteurs)', () => {
  /**
   * `PreviewProvider` est un Client Component, mais son corps de rendu s'exécute **aussi au
   * SSR**, où un `let` de portée module a la portée du **process Node**, partagé par toutes les
   * requêtes concurrentes. Sans cette garde, le preview d'un visiteur porterait aux appels de
   * données du visiteur suivant — échec parfaitement muet, et exactement la classe de faute que
   * le lot instrumente partout ailleurs.
   */
  const window0 = globalThis.window

  beforeEach(() => publierPreviewCourant(null))

  it('publier sans `window` ne change rien', () => {
    // @ts-expect-error — on simule le runtime Node du SSR.
    delete globalThis.window
    try {
      publierPreviewCourant(CHARGE)
      expect(previewCourant()).toBeNull()
    } finally {
      globalThis.window = window0
    }
    expect(avecPreviewFetch('/api/x')).toBe('/api/x')
  })
})

describe('BAS-2 / AC2 — la délégation à `avecPreview` : aucune règle de refus n’est réécrite', () => {
  beforeEach(() => publierPreviewCourant(CHARGE))

  it('⛔ refuse la branche admin (le middleware y efface le header : décorer serait mensonger)', () => {
    expect(avecPreviewFetch('/api/admin/config/')).toBe('/api/admin/config/')
    expect(avecPreviewFetch('/api/admin/choropleth-config')).toBe('/api/admin/choropleth-config')
    expect(avecPreviewFetch('/api/admin/analytics?mois=2026-09')).toBe('/api/admin/analytics?mois=2026-09')
  })

  it('⛔ refuse le DOUBLON : le middleware refuse en bloc si `getAll().length !== 1`', () => {
    const deja = `/api/especes/catalogue?preview=${CHARGE}`
    expect(avecPreviewFetch(deja)).toBe(deja)
    // `?previewer=1` n'est PAS un doublon (comparaison sur le NOM du paramètre).
    expect(avecPreviewFetch('/api/x?previewer=1')).toBe(`/api/x?previewer=1&preview=${CHARGE}`)
  })

  it('⛔ refuse une URL ABSOLUE (la branche serveur d’un loader, ou le gabarit des tuiles déjà préfixé)', () => {
    const absolue = 'http://localhost:3000/api/territoires/stats?type=com'
    expect(avecPreviewFetch(absolue)).toBe(absolue)
  })

  it('percent-encode la charge : `+` en base64 signifie ESPACE dans une query string', () => {
    publierPreviewCourant('ab+cd/ef=')
    expect(avecPreviewFetch('/api/x')).toBe('/api/x?preview=ab%2Bcd%2Fef%3D')
  })
})
