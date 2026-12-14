// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story BAS-6 (D3, AC7) — **la course asynchrone du bandeau.**
 *
 * ⛔ **C'est le mode d'échec le plus coûteux de la story, et il ne ressemble pas à une panne.**
 * Depuis que la charge est compressée, le calcul du lien est asynchrone. Deux réglages faits coup
 * sur coup lancent donc deux compressions, et **rien ne garantit que la première finisse avant la
 * seconde** : une charge lourde met plus longtemps qu'une charge légère. Sans jeton d'annulation,
 * le bandeau affiche le résultat qui arrive **en dernier**, pas le plus récent — le prospect copie
 * un lien qui porte l'avant-dernier état, l'ouvre, et voit *presque* ce qu'il vient de régler.
 */
import { render, screen, act } from '@testing-library/react'
import { describe, it, expect } from 'vitest'
import { useEffect, useState } from 'react'
import { SandboxBanner } from '../SandboxBanner'
import { SandboxChargeProvider, useSandboxCharge } from '../SandboxChargeProvider'
import { parsePreviewParam } from '@/lib/parsePreviewParam'
import { DEFAULT_ADMIN_CONFIG } from '@/lib/adminConfig'
import { imageEnLigneIncompressible } from '@/test/donneesIncompressibles'

/** Une couleur reconnaissable par réglage, pour savoir LEQUEL le lien porte. */
const themeAvec = (couleur: string) => ({ ...DEFAULT_ADMIN_CONFIG.theme, accent_color: couleur })

/**
 * Enregistre `premier`, puis `second` au rendu suivant — sans laisser le calcul du premier
 * s'achever. C'est le geste réel : le visiteur enchaîne deux « Enregistrer ».
 */
function DeuxReglagesEnchaines({ premier, second }: { premier: unknown; second: unknown }) {
  const { enregistrer } = useSandboxCharge()
  const [etape, setEtape] = useState(0)
  useEffect(() => {
    if (etape === 0) {
      enregistrer('theme', premier)
      setEtape(1)
    } else if (etape === 1) {
      enregistrer('theme', second)
      setEtape(2)
    }
  }, [etape, enregistrer, premier, second])
  return null
}

const laisserFinirLesCalculs = async () => {
  for (let tour = 0; tour < 10; tour++) {
    await act(async () => {
      await new Promise((resoudre) => setTimeout(resoudre, 5))
    })
  }
}

describe('BAS-6 / AC7 — ⛔ jamais un lien PÉRIMÉ', () => {
  it('deux réglages enchaînés : le lien porte le SECOND, pas celui qui a fini en dernier', async () => {
    render(
      <SandboxChargeProvider>
        <DeuxReglagesEnchaines premier={themeAvec('#111111')} second={themeAvec('#999999')} />
        <SandboxBanner />
      </SandboxChargeProvider>
    )
    await laisserFinirLesCalculs()

    const bouton = screen.getByRole('button', { name: /copier le lien/i })
    expect(bouton).toBeEnabled()

    // On relit ce que le bandeau emporte réellement, par l'URL qu'il ouvrirait.
    const ouverts: string[] = []
    const original = window.open
    // @ts-expect-error — sonde de test
    window.open = (url: string) => { ouverts.push(url); return null }
    await act(async () => {
      screen.getByRole('button', { name: /voir le résultat/i }).click()
    })
    window.open = original

    const param = new URL(ouverts[0]).searchParams.get('preview')
    expect(parsePreviewParam(param)).toEqual({ theme: themeAvec('#999999') })
  })

  it('⛔ même quand le PREMIER est lourd et finit APRÈS le second — le cas qui motive le jeton', async () => {
    // Une charge incompressible de 20 Ko met sensiblement plus longtemps à compresser qu'un thème
    // de 300 octets : sans annulation, c'est elle qui écrase l'état final.
    const lourd = { ...DEFAULT_ADMIN_CONFIG.theme, accent_color: '#111111' }
    render(
      <SandboxChargeProvider>
        <DeuxReglagesEnchaines premier={lourd} second={themeAvec('#999999')} />
        <SandboxBanner />
      </SandboxChargeProvider>
    )
    await laisserFinirLesCalculs()
    const ouverts: string[] = []
    const original = window.open
    // @ts-expect-error — sonde de test
    window.open = (url: string) => { ouverts.push(url); return null }
    await act(async () => {
      screen.getByRole('button', { name: /voir le résultat/i }).click()
    })
    window.open = original
    const charge = parsePreviewParam(new URL(ouverts[0]).searchParams.get('preview')) as {
      theme?: { accent_color?: string }
    }
    expect(charge.theme?.accent_color, 'le lien porte le DERNIER réglage du visiteur').toBe('#999999')
  })

  it('pendant le calcul, les boutons sont désactivés — jamais un lien à moitié fabriqué', async () => {
    render(
      <SandboxChargeProvider>
        <DeuxReglagesEnchaines
          premier={{ ...DEFAULT_ADMIN_CONFIG.logo, data: imageEnLigneIncompressible() }}
          second={themeAvec('#999999')}
        />
        <SandboxBanner />
      </SandboxChargeProvider>
    )
    // AUCUNE attente : on regarde l'état du tout premier rendu.
    expect(screen.getByRole('button', { name: /copier le lien/i })).toBeDisabled()
    expect(screen.getByRole('button', { name: /voir le résultat/i })).toBeDisabled()
    await laisserFinirLesCalculs()
  })
})
