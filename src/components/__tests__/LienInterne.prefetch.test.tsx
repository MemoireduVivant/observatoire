// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story BAS-1bis (D10, T8) — **le préchargement est coupé sous preview, et seulement là.**
 *
 * ⚠️ Fichier séparé parce qu'il MOCKE `next/link` pour capturer la prop `prefetch` : `vi.mock`
 * est hoisté au fichier, et les autres tests de `<LienInterne>` doivent rendre le vrai lien.
 *
 * La mesure qui justifie la coupure (2026-09-03, build de production, base réelle par tunnel,
 * page chaude) : un rendu passe de **72 ms à 370 ms** sous preview (×5,2, la lecture de la base
 * étant hors cache sur ce chemin) ; sous une rafale de **20** préchargements, la page que le
 * visiteur attend vraiment passe de **0,78 s à 6,54 s** (×8,3), sur un pool à `max: 5`.
 */
import { describe, it, expect, vi } from 'vitest'
import { render } from '@testing-library/react'

const recu: { prefetch?: boolean } = {}
vi.mock('next/link', () => ({
  default: ({ href, prefetch, children }: { href: string; prefetch?: boolean; children: React.ReactNode }) => {
    recu.prefetch = prefetch
    return <a href={href}>{children}</a>
  },
}))

const { PreviewProvider } = await import('@/components/PreviewProvider')
const LienInterne = (await import('@/components/LienInterne')).default

const CHARGE = Buffer.from(
  JSON.stringify({ theme: { accent_color: '#a76528' }, editorial: { footer: 'Et demain? Vraiment..> oui' } })
).toString('base64')

function prefetchTransmis({ preview, demande }: { preview: string | null; demande: boolean | undefined }) {
  recu.prefetch = undefined
  render(
    <PreviewProvider valeur={preview}>
      <LienInterne href="/especes" prefetch={demande}>
        x
      </LienInterne>
    </PreviewProvider>
  )
  return recu.prefetch
}

describe('BAS-1bis / D10 — coupure du prefetch', () => {
  it('⛔ sous preview, le prefetch est coupé MÊME quand l’appelant l’a demandé', () => {
    // `AxeSwitch` en pose un explicitement : sous preview, son intention « précharge ce lien »
    // est exactement ce qui noie le pool.
    expect(prefetchTransmis({ preview: CHARGE, demande: true })).toBe(false)
    expect(prefetchTransmis({ preview: CHARGE, demande: undefined })).toBe(false)
  })

  it('⛔ hors preview, la valeur demandée passe TELLE QUELLE (jamais de coupure inconditionnelle)', () => {
    // Une coupure inconditionnelle dégraderait la navigation de 100 % des visiteurs de tous les
    // tenants pour le confort d'un visiteur de démonstration.
    expect(prefetchTransmis({ preview: null, demande: true })).toBe(true)
    expect(prefetchTransmis({ preview: null, demande: undefined })).toBe(undefined)
    expect(prefetchTransmis({ preview: null, demande: false })).toBe(false)
  })
})

describe('BAS-1bis / D10 — la coupure suit la DÉCORATION, pas la présence d’un preview', () => {
  /**
   * ⛔ Corrigé en revue adverse. La version d'origine gatait sur `usePreviewParam() !== null`,
   * qui dit « il y a un preview dans la requête », jamais « CE lien en porte un ». Les href que
   * `avecPreview` refuse ne déclenchent aucune lecture de configuration hors cache : les
   * pénaliser applique le remède d'un problème qu'ils n'ont pas.
   */
  function prefetchPour(href: string) {
    recu.prefetch = undefined
    render(
      <PreviewProvider valeur={CHARGE}>
        <LienInterne href={href} prefetch={true}>
          x
        </LienInterne>
      </PreviewProvider>
    )
    return recu.prefetch
  }

  it('un href REFUSÉ garde son préchargement, preview actif ou non', () => {
    // Le middleware efface le header sur `/admin` : un preview y est inerte, donc son
    // préchargement lit la configuration EN CACHE, comme n'importe quelle page.
    expect(prefetchPour('/admin/couleurs')).toBe(true)
    // Fragment pur : aucune navigation, donc aucun rendu serveur.
    expect(prefetchPour('#statuts-espece')).toBe(true)
    // Doublon : `avecPreview` refuse (il TUERAIT le preview), donc rien n'est ajouté.
    expect(prefetchPour('/especes?preview=deja')).toBe(true)
  })

  it('un href DÉCORÉ perd bien son préchargement', () => {
    expect(prefetchPour('/territoires')).toBe(false)
  })
})
