// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story BAS-1bis — **AC9 tel qu'il est ÉCRIT : « preuve par un test de RENDU comparant les deux
 * branches sur au moins 3 composants (`FicheTaxonLink`, `AxeSwitch`, `FicheShell`), pas par
 * raisonnement ».**
 *
 * ⛔ Ce fichier a été ajouté en revue adverse : l'AC était coché, mais les seuls rendus sous
 * provider du dépôt rendaient `<LienInterne>` **lui-même**. La byte-identité était donc prouvée
 * sur la PORTE, jamais sur un call-site — alors que le piège que les Dev Notes désignent comme
 * « le plus cher de cette story », le **doublon**, naît précisément *au call-site* (« une valeur
 * calculée en amont puis re-décorée au rendu »), et ne peut être attrapé que par un test qui
 * rend un vrai call-site.
 *
 * Deux propriétés par composant, et elles ne se remplacent pas :
 * 1. **hors preview** : l'href est byte-identique à ce qu'il était avant la story (AC9) ;
 * 2. **sous preview** : l'href porte le paramètre **UNE SEULE FOIS** (le doublon est refusé en
 *    bloc par le middleware, `getAll().length !== 1` — il ne produit pas « un preview bizarre »,
 *    il produit ZÉRO preview sur la page d'arrivée et toutes les suivantes).
 */
import { describe, it, expect, vi } from 'vitest'
import { render } from '@testing-library/react'
import { PreviewProvider } from '@/components/PreviewProvider'
import { FicheTaxonLink } from '@/components/FicheTaxonLink'
import { FicheTeteRetour } from '@/components/fiche-taxon/FicheShell'
import AxeSwitch from '@/components/layout/AxeSwitch'

vi.mock('next/navigation', () => ({ usePathname: () => '/territoires' }))

const CHARGE = Buffer.from(
  JSON.stringify({ theme: { accent_color: '#a76528' }, editorial: { footer: 'Et demain? Vraiment..> oui' } })
).toString('base64')

/** Les `href` des ancres rendues, dans l'ordre du DOM. */
function hrefs(ui: React.ReactElement, preview: string | null): string[] {
  const { container, unmount } = render(<PreviewProvider valeur={preview}>{ui}</PreviewProvider>)
  const out = [...container.querySelectorAll('a')].map((a) => a.getAttribute('href') || '')
  unmount()
  return out
}

const CAS: Array<[string, React.ReactElement]> = [
  [
    'FicheTaxonLink (passage obligé des liens vers /espece, contrat verrouillé E2E)',
    <FicheTaxonLink key="a" cdRef={60585} ariaLabel="Fiche" fromHref="/territoire/com/80001" />,
  ],
  // mobile-4 (T7) : `BackButtonCard` est devenu `FicheTeteRetour` (même `LienInterne`, même href).
  ['FicheShell · FicheTeteRetour (le lien retour, site de D5)', <FicheTeteRetour key="b" href="/territoire/com/80001" label="Retour" />],
  ['AxeSwitch (bascule Territoires ↔ Espèces, `prefetch` explicite)', <AxeSwitch key="c" currentTitle="Territoires" otherTitle="Espèces" />],
]

describe('BAS-1bis / AC9 — hors preview, les href des call-sites sont BYTE-IDENTIQUES', () => {
  it.each(CAS)('%s', (_nom, ui) => {
    const sansProvider = hrefs(ui, null)
    expect(sansProvider.length).toBeGreaterThan(0)
    // Aucun `preview=` nulle part, et la chaîne exacte est celle qu'attend la fabrique.
    for (const h of sansProvider) expect(h).not.toContain('preview=')
    expect(sansProvider).toEqual(hrefs(ui, ''))
  })
})

describe('BAS-1bis — sous preview, chaque call-site porte le paramètre UNE SEULE FOIS', () => {
  it.each(CAS)('%s', (_nom, ui) => {
    const sous = hrefs(ui, CHARGE)
    expect(sous.length).toBeGreaterThan(0)
    for (const h of sous) {
      // ⛔ Le doublon TUE le preview — c'est le piège n°1 de la story.
      expect(h.split('preview=').length - 1).toBe(1)
      expect(h).toContain(`preview=${encodeURIComponent(CHARGE)}`)
      // La charge est percent-encodée : un `+` brut serait relu comme un ESPACE.
      expect(h).not.toContain(`preview=${CHARGE}`)
    }
  })

  it('⛔ le `?from=` reste un CHEMIN NU, jamais contaminé (AC8)', () => {
    const [h] = hrefs(CAS[0][1], CHARGE)
    // `parseFromHref` rejette toute query string : un `?from=` porteur du preview enverrait le
    // bouton retour sur le fallback `/territoires`, en silence.
    const from = new URL(h, 'https://x').searchParams.get('from')
    expect(from).toBe('/territoire/com/80001')
  })
})
