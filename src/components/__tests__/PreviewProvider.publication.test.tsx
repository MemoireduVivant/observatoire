// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story `backlog-bac-a-sable-admin-2-routes-api` (BAS-2) — **AC3 : l'ORDRE de publication.**
 *
 * ⛔ **Ce fichier ne teste pas « le provider publie », il teste QUAND il publie.** La nuance est
 * toute la story : une publication faite dans un `useEffect` du provider passerait un test
 * naïf (« après montage, la valeur est là ») et **échouerait en production**, parce que React
 * exécute les effets **des enfants avant ceux du parent** et que tous les hooks de données du
 * dépôt émettent leur premier `fetch` depuis un `useEffect`.
 *
 * ⇒ Le harnais monte donc un enfant qui appelle `avecPreviewFetch` **dans son propre
 * `useEffect`**, et vérifie que l'URL y est **déjà** décorée. C'est l'ordre parent/enfant qui
 * est sous test, pas la publication.
 *
 * Sonde de mutation associée (T12) : déplacer `publierPreviewCourant(valeur)` du corps de rendu
 * vers un `useEffect` du provider ⇒ ce fichier doit rougir. Le retirer entièrement ⇒ idem.
 */
import { describe, it, expect, beforeEach } from 'vitest'
import { render } from '@testing-library/react'
import { useEffect, useState } from 'react'
import { PreviewProvider } from '@/components/PreviewProvider'
import { avecPreviewFetch, publierPreviewCourant } from '@/lib/previewFetch'

const CHARGE = 'eyJ0aGVtZSI6e319'

/** Un hook de données du dépôt, réduit à sa silhouette : premier appel réseau dans un effet. */
function EnfantQuiFetchDansUnEffet({ onUrl }: { onUrl: (u: string) => void }) {
  useEffect(() => {
    onUrl(avecPreviewFetch('/api/especes/catalogue'))
  }, [onUrl])
  return null
}

describe('BAS-2 / AC3 — la publication précède le PREMIER effet des enfants', () => {
  beforeEach(() => publierPreviewCourant(null))

  it('un enfant qui appelle `avecPreviewFetch` dans SON useEffect voit déjà la valeur', () => {
    const vues: string[] = []
    render(
      <PreviewProvider valeur={CHARGE}>
        <EnfantQuiFetchDansUnEffet onUrl={(u) => vues.push(u)} />
      </PreviewProvider>
    )
    expect(vues).toHaveLength(1)
    expect(
      vues[0],
      '⛔ La première vague de données ignore le preview : la publication a été déplacée dans un ' +
        '`useEffect` du provider (D3). React exécute les effets des ENFANTS avant ceux du PARENT.'
    ).toBe(`/api/especes/catalogue?preview=${CHARGE}`)
  })

  it('⚠️ un enfant IMBRIQUÉ (deux niveaux) le voit aussi — l’effet le plus profond part en premier', () => {
    const vues: string[] = []
    render(
      <PreviewProvider valeur={CHARGE}>
        <div>
          <div>
            <EnfantQuiFetchDansUnEffet onUrl={(u) => vues.push(u)} />
          </div>
        </div>
      </PreviewProvider>
    )
    expect(vues[0]).toBe(`/api/especes/catalogue?preview=${CHARGE}`)
  })

  it('la publication est IDEMPOTENTE : N rendus laissent la MÊME valeur, pas une accumulation', () => {
    // ⛔ **La version d'origine de ce test ne mesurait pas ce que son titre annonçait** (relevé
    // en revue adverse, 2026-09-04) : elle re-rendait, puis vérifiait simplement que l'URL était
    // décorée — une publication qui concatène, accumule ou incrémente l'aurait laissée VERTE.
    // Ce qui est vérifié ici est l'invariant réel : après un nombre quelconque de rendus (le
    // double rendu de StrictMode compris), la valeur lue est **exactement** celle publiée, une
    // seule fois, sans trace des rendus précédents.
    function Rerendeur() {
      const [n, setN] = useState(0)
      useEffect(() => {
        if (n < 2) setN(n + 1)
      }, [n])
      return <EnfantQuiFetchDansUnEffet onUrl={() => {}} />
    }
    const { rerender } = render(
      <PreviewProvider valeur={CHARGE}>
        <Rerendeur />
      </PreviewProvider>
    )
    rerender(
      <PreviewProvider valeur={CHARGE}>
        <Rerendeur />
      </PreviewProvider>
    )
    // Une seule occurrence du paramètre, et la charge est intacte : ni doublée, ni concaténée.
    const url = avecPreviewFetch('/api/x')
    expect(url).toBe(`/api/x?preview=${CHARGE}`)
    expect(url.match(/preview=/g)).toHaveLength(1)
  })

  it('⚠️ une valeur qui CHANGE est bien republiée (le provider n’est pas figé au 1er rendu)', () => {
    // ⚠️ Charge avec `=` : les attentes passent donc par `encodeURIComponent`, jamais par la
    // chaîne nue (l'alphabet base64 standard contient `+`, `/` et `=`, et `+` vaut ESPACE dans
    // une query string). Une attente écrite sur la chaîne brute passerait sur des charges
    // jouets et mentirait sur les vraies.
    const AUTRE = 'eyJzZW8iOnt9fQ=='
    const enc = encodeURIComponent
    const { rerender } = render(
      <PreviewProvider valeur={CHARGE}>
        <EnfantQuiFetchDansUnEffet onUrl={() => {}} />
      </PreviewProvider>
    )
    expect(avecPreviewFetch('/api/x')).toBe(`/api/x?preview=${CHARGE}`)
    rerender(
      <PreviewProvider valeur={AUTRE}>
        <EnfantQuiFetchDansUnEffet onUrl={() => {}} />
      </PreviewProvider>
    )
    expect(avecPreviewFetch('/api/x')).toBe(`/api/x?preview=${enc(AUTRE)}`)
    // ⚠️ Ce que ce test NE prouve pas, et qui reste une limite écrite au travail différé : en
    // App Router, une navigation DOUCE ne re-rend pas le `RootLayout`, donc cette republication
    // n'a lieu qu'au chargement complet du document.
  })

  it('AC11 (gate) — sans flag, le provider reçoit `null` : AUCUN appel ne porte le paramètre', () => {
    const vues: string[] = []
    render(
      <PreviewProvider valeur={null}>
        <EnfantQuiFetchDansUnEffet onUrl={(u) => vues.push(u)} />
      </PreviewProvider>
    )
    expect(vues[0]).toBe('/api/especes/catalogue')
  })
})
