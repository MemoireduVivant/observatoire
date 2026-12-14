// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * BAS-9 — **la course du bandeau, prouvée par une INVERSION FORCÉE de l'ordre d'arrivée.**
 *
 * ⛔ **Pourquoi ce fichier existe, alors que `SandboxBanner.course.bas6.test.tsx` traite déjà le
 * sujet.** Revue adverse du 2026-09-12 : la suppression conjointe du jeton d'annulation, du garde
 * `annulee` et du garde `vivant` — c'est-à-dire de **tout** le câblage que D7 exige — laissait
 * **227 tests verts sur 14 fichiers**, le fichier BAS-6 compris. La raison est mécanique : ses
 * deux calculs sont lancés à un tick d'intervalle et se résolvent dans l'ordre où ils ont été
 * lancés, donc le dernier arrivé *est* le plus récent. Le test ne pouvait pas voir la faute qu'il
 * décrit, puisque la condition de cette faute — **le premier finit après le second** — n'était
 * jamais produite.
 *
 * ⇒ Ici, l'ordre d'arrivée est **inversé de force** : le premier calcul résout après le second.
 * C'est la seule configuration où le garde mord, et c'est celle du terrain (une charge de 336 Ko
 * met plus longtemps à compresser qu'une couleur).
 */
import { render, screen, act } from '@testing-library/react'
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { useEffect, useState } from 'react'
import type { ChargePreview } from '@/lib/previewCharge'

/** Le producteur est remplacé : on contrôle l'ORDRE des résolutions, pas leur contenu. */
const appels: { annule: () => boolean }[] = []
let producteur: (
  entrees: ReadonlyMap<string, unknown>,
  origine: string,
  options?: { annule?: () => boolean }
) => Promise<ChargePreview>

vi.mock('@/lib/previewCharge', async (importOriginal) => {
  const reel = await importOriginal<typeof import('@/lib/previewCharge')>()
  return {
    ...reel,
    construireChargePreview: (
      entrees: ReadonlyMap<string, unknown>,
      origine: string,
      options?: { annule?: () => boolean }
    ) => {
      appels.push({ annule: options?.annule ?? (() => false) })
      return producteur(entrees, origine, options)
    },
  }
})

const { SandboxBanner } = await import('../SandboxBanner')
const { SandboxChargeProvider, useSandboxCharge } = await import('../SandboxChargeProvider')

const charge = (retenues: string[], longueur: number): ChargePreview => ({
  param: 'AQ',
  url: `https://x.test/?preview=AQ&n=${retenues.length}`,
  retenues,
  retirees: [],
  longueur,
  tropLourde: null,
  sectionLaPlusLourde: null,
  annulee: false,
})

const attendre = (ms: number) => new Promise((r) => setTimeout(r, ms))

/** Deux enregistrements enchaînés, comme deux « Enregistrer » du visiteur. */
function DeuxReglages() {
  const { enregistrer } = useSandboxCharge()
  const [etape, setEtape] = useState(0)
  useEffect(() => {
    if (etape === 0) {
      enregistrer('theme', { accent_color: '#111111' })
      setEtape(1)
    } else if (etape === 1) {
      enregistrer('layers_config', { enabled: true })
      setEtape(2)
    }
  }, [etape, enregistrer])
  return null
}

const laisserFinir = async () => {
  for (let tour = 0; tour < 20; tour += 1) {
    await act(async () => {
      await attendre(10)
    })
  }
}

const boutonCopier = () =>
  screen.getByRole('button', { name: /copier le lien|lien copié|copie impossible/i })

beforeEach(() => {
  appels.length = 0
})

describe('BAS-9 / D7 — ⛔ le calcul qui finit en DERNIER n’est pas celui qui s’affiche', () => {
  /**
   * ⛔ **La sonde de la revue** : sans le couple `vivant` / `annulee`, c'est la charge du PREMIER
   * réglage — 1 réglage — qui s'affiche, parce qu'elle arrive après. Le prospect copie alors
   * l'avant-dernier état, l'ouvre, et voit *presque* ce qu'il a réglé.
   */
  it('le premier calcul résout APRÈS le second, et le bandeau montre quand même le SECOND', async () => {
    let tour = 0
    producteur = async () => {
      tour += 1
      if (tour === 1) {
        await attendre(60) // le lourd : il finira bon dernier
        return charge(['theme'], 111)
      }
      await attendre(5)
      return charge(['theme', 'layers_config'], 222)
    }

    render(
      <SandboxChargeProvider>
        <DeuxReglages />
        <SandboxBanner />
      </SandboxChargeProvider>
    )
    await laisserFinir()

    expect(appels.length, 'deux calculs ont bien été lancés').toBeGreaterThanOrEqual(2)
    expect(screen.getByText(/Ce lien emporte 2 réglages ·/)).toBeInTheDocument()
    expect(
      screen.queryByText(/Ce lien emporte 1 réglage ·/),
      'le résultat périmé ne doit JAMAIS s’afficher, même arrivé en dernier'
    ).not.toBeInTheDocument()
    expect(screen.getByText(/222 \/ 6000/)).toBeInTheDocument()
  })

  /**
   * ⛔ **Le jeton est bien PASSÉ AU PRODUCTEUR, et il mord.** Depuis BAS-9 la cascade ajoute un
   * tour de compression par section retirée : laisser courir un calcul périmé jusqu'au bout, c'est
   * occuper le thread principal à fabriquer un lien que personne n'affichera, pendant que le
   * calcul qui compte attend. Un garde posé seulement autour du `setState` ne dirait rien au
   * producteur.
   */
  it('le jeton du premier calcul MORD dès que le second est lancé', async () => {
    producteur = async (_e, _o) => {
      await attendre(30)
      return charge(['theme'], 111)
    }
    render(
      <SandboxChargeProvider>
        <DeuxReglages />
        <SandboxBanner />
      </SandboxChargeProvider>
    )
    await laisserFinir()
    expect(appels.length).toBeGreaterThanOrEqual(2)
    expect(appels[0].annule(), 'le premier appel est périmé : son jeton doit le dire').toBe(true)
    expect(appels[appels.length - 1].annule(), 'le dernier appel est le seul valide').toBe(false)
  })

  /**
   * ⛔ **Tant qu'un calcul est en vol, les deux boutons sont DÉSARMÉS** — l'autre moitié du mode
   * d'échec, relevée en revue adverse : le jeton empêche un résultat périmé d'ÉCRASER un résultat
   * récent, il n'empêche pas le bandeau d'AFFICHER le précédent pendant le recalcul. Mesuré :
   * 47 ms pour la configuration réelle. Un clic sur « Copier » dans cette fenêtre rendait
   * l'avant-dernier lien.
   */
  it('un recalcul en vol désarme les boutons, au lieu de servir l’ancien lien', async () => {
    // ⚠️ On discrimine sur la TAILLE des entrées, jamais sur un compteur d'appels : le bandeau
    // lance un premier calcul au montage, sur une carte VIDE, et le compteur décalait tout d'un
    // cran — la lenteur tombait alors sur le premier réglage au lieu du second.
    producteur = async (entrees) => {
      if (entrees.size >= 2) {
        await attendre(200) // le recalcul traîne : c'est la fenêtre du défaut
        return charge(['theme', 'layers_config'], 222)
      }
      await attendre(5)
      return entrees.size === 1 ? charge(['theme'], 111) : charge([], 0)
    }

    function UnPuisUn() {
      const { enregistrer } = useSandboxCharge()
      const [etape, setEtape] = useState(0)
      useEffect(() => {
        if (etape === 0) enregistrer('theme', { accent_color: '#111111' })
      }, [etape, enregistrer])
      useEffect(() => {
        if (etape !== 0) enregistrer('layers_config', { enabled: true })
      }, [etape, enregistrer])
      return (
        <button type="button" onClick={() => setEtape(1)}>
          régler autre chose
        </button>
      )
    }

    render(
      <SandboxChargeProvider>
        <UnPuisUn />
        <SandboxBanner />
      </SandboxChargeProvider>
    )
    // Le premier calcul aboutit : le lien existe.
    for (let t = 0; t < 5; t += 1) await act(async () => { await attendre(10) })
    expect(boutonCopier()).toBeEnabled()

    // Second réglage : le calcul traîne ⇒ plus aucun lien copiable tant qu'il n'a pas rendu.
    await act(async () => {
      screen.getByRole('button', { name: /régler autre chose/i }).click()
    })
    await act(async () => { await attendre(10) })
    expect(
      boutonCopier(),
      'pendant le recalcul, le lien en mémoire décrit l’état d’AVANT le dernier réglage'
    ).toBeDisabled()
    expect(boutonCopier()).toHaveAttribute('title', expect.stringContaining('en cours de calcul'))

    await laisserFinir()
    expect(boutonCopier()).toBeEnabled()
    expect(screen.getByText(/Ce lien emporte 2 réglages ·/)).toBeInTheDocument()
  })
})
