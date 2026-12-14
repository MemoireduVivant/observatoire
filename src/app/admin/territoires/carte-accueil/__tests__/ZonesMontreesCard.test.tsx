// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Carte « Zones montrées autour du territoire » (story `backlog-territoires-6`, AC8, AC9) : textes,
 * état sans emprise, aperçu calculé sur le brouillon, exceptions.
 */
import React, { useState } from 'react'
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent, within, waitFor } from '@testing-library/react'
import type { DonneesZonesType } from '@/lib/seuilEmpriseApercu'
import { SEUIL_EMPRISE_DEFAUT, type SeuilEmprise } from '@/lib/seuilEmpriseCore'

const loadZonesEmprise = vi.fn()
vi.mock('@/lib/data/admin', () => ({ loadZonesEmprise: (...a: unknown[]) => loadZonesEmprise(...a) }))
const loadTerritoireStats = vi.fn()
vi.mock('@/utils/csvLoader', () => ({ loadTerritoireStats: (...a: unknown[]) => loadTerritoireStats(...a) }))

import { ZonesMontreesCard, phraseSeuil } from '../ZonesMontreesCard'

const TYPES = [{ key: 'com', libelle: 'Communes' }, { key: 'znieff', libelle: 'ZNIEFF' }]

const DONNEES: DonneesZonesType = {
  comptes: {
    contenue: 100,
    bord: 2,
    nulle: 40,
    inconnue: 0,
  },
  bord: [
    { code: '80010', libelle: 'Bord-sur-Mer', part: 0.3, nbObs: 30 },
    { code: '80020', libelle: 'Lisière', part: 0.7, nbObs: 20 },
  ],
  nulles: [{ code: '51001', libelle: 'Voisine', part: 0, nbObs: 500 }],
  exceptions: [],
}

function Hote({ initial = SEUIL_EMPRISE_DEFAUT, emprise = { publiee: true, partsCalculees: true } }: { initial?: SeuilEmprise; emprise?: { publiee: boolean; partsCalculees: boolean } }) {
  const [valeur, setValeur] = useState<SeuilEmprise>(initial)
  return (
    <>
      <ZonesMontreesCard valeur={valeur} modifier={(f) => setValeur(f)} emprise={emprise} types={TYPES} />
      <output data-testid="valeur">{JSON.stringify(valeur)}</output>
    </>
  )
}
const valeurCourante = () => JSON.parse(screen.getByTestId('valeur').textContent!) as SeuilEmprise

beforeEach(() => {
  loadZonesEmprise.mockReset()
  loadZonesEmprise.mockImplementation(async (type: string, codes: string[]) => ({
    emprise: { publiee: true, partsCalculees: true },
    type,
    zones: {
      ...DONNEES,
      exceptions: [...DONNEES.bord, ...DONNEES.nulles, { code: '80001', libelle: 'Centre', part: 1, nbObs: 900 }].filter((z) => codes.includes(z.code)),
    },
  }))
  loadTerritoireStats.mockReset()
  loadTerritoireStats.mockResolvedValue([
    { code: '80001', nom: 'Centre', nb_obs: 900, nb_esp: 10 },
    { code: '51001', nom: 'Voisine', nb_obs: 500, nb_esp: 5 },
  ])
})

describe('ZonesMontreesCard', () => {
  it('s’ouvre sur la phrase-contrat, dit qu’aucun chiffre ne change', () => {
    render(<Hote emprise={{ publiee: false, partsCalculees: false }} />)
    expect(screen.getByText(/Ce que vos visiteurs voient : les zones dessinées sur la carte d’accueil et proposées dans la liste\. Ce réglage choisit les zones affichées : il ne change aucun chiffre et ne retire aucune observation\./)).toBeDefined()
  })

  it('sans emprise : le dit, champs désactivés, aucune lecture des parts', () => {
    render(<Hote emprise={{ publiee: false, partsCalculees: false }} />)
    expect(screen.getByText('Aucun contour de territoire n’est déclaré pour cet observatoire : ce réglage n’a pas encore d’effet.')).toBeDefined()
    expect((screen.getByRole('spinbutton') as HTMLInputElement).closest('fieldset')!.disabled).toBe(true)
    expect(loadZonesEmprise).not.toHaveBeenCalled()
  })

  it('emprise sans parts : le dit', () => {
    render(<Hote emprise={{ publiee: true, partsCalculees: false }} />)
    expect(screen.getByText('Les parts de surface seront calculées à la prochaine construction de la couche.')).toBeDefined()
  })

  it('la phrase du seuil suit la valeur', () => {
    expect(phraseSeuil(0)).toBe('Montrer une zone dès qu’une part de sa surface est dans le territoire')
    expect(phraseSeuil(25)).toBe('Montrer une zone quand au moins 25 % de sa surface est dans le territoire')
  })

  it('aperçu : compte au défaut, puis au seuil 50, sans enregistrer', async () => {
    render(<Hote />)
    expect(await screen.findByText(/zones montrées/)).toBeDefined()
    expect(screen.getByText(/zones montrées/).textContent).toBe('102 zones montrées, 40 zones cachées')
    fireEvent.change(screen.getByRole('spinbutton'), { target: { value: '50' } })
    expect(screen.getByText(/zones montrées/).textContent).toBe('101 zones montrées, 41 zones cachées')
    const cachees = within(screen.getByRole('list', { name: 'Zones cachées' }))
    expect(cachees.getByText('Voisine')).toBeDefined()
    expect(cachees.getByText('Bord-sur-Mer')).toBeDefined()
    expect(cachees.getByText(/30 % dans le territoire, 30 observations/)).toBeDefined()
    expect(screen.getByText(/Et 39 autres zones sans surface dans le territoire/)).toBeDefined()
    expect(valeurCourante().seuil_pct).toBe(50)
  })

  it('« Toujours montrer » sur une zone cachée : elle passe dans la liste, le compte suit', async () => {
    render(<Hote />)
    const cachees = within(await screen.findByRole('list', { name: 'Zones cachées' }))
    fireEvent.click(cachees.getByRole('button', { name: 'Toujours montrer' }))
    expect(valeurCourante().toujours).toEqual([{ type: 'com', code: '51001' }])
    await waitFor(() => expect(screen.getByText(/zones montrées/).textContent).toBe('103 zones montrées, 39 zones cachées'))
    // La part de l'exception est relue avec elle.
    expect(loadZonesEmprise).toHaveBeenLastCalledWith('com', ['51001'], expect.anything())
  })

  it('chercher une zone par son nom, la cacher : elle est comptée et nommée', async () => {
    render(<Hote />)
    await screen.findByText(/zones montrées/)
    await waitFor(() => expect(loadTerritoireStats).toHaveBeenCalledWith('com', expect.anything()))
    fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'cent' } })
    const trouvees = within(await screen.findByRole('list', { name: 'Zones trouvées' }))
    fireEvent.click(trouvees.getByRole('button', { name: 'Ne jamais montrer' }))
    expect(valeurCourante().jamais).toEqual([{ type: 'com', code: '80001' }])
    await waitFor(() => expect(screen.getByText(/zones montrées/).textContent).toBe('101 zones montrées, 41 zones cachées'))
    expect(screen.getByRole('heading', { name: 'Ne jamais montrer' }).parentElement!.textContent).toContain('Centre')
  })

  it('une exception dont la zone n’existe plus : « zone introuvable », gardée', async () => {
    render(<Hote initial={{ seuil_pct: 0, toujours: [{ type: 'com', code: '99999' }], jamais: [] }} />)
    expect(await screen.findByText('zone introuvable')).toBeDefined()
    expect(valeurCourante().toujours).toEqual([{ type: 'com', code: '99999' }])
  })

  it('base nationale, presque tout est caché : l’avertissement quand rien n’est montré', async () => {
    loadZonesEmprise.mockResolvedValue({
      emprise: { publiee: true, partsCalculees: true },
      type: 'com',
      zones: {
        comptes: { contenue: 0, bord: 0, nulle: 31000, inconnue: 0 },
        bord: [], nulles: [], exceptions: [],
      },
    })
    render(<Hote />)
    expect(await screen.findByText(/Aucune zone de ce type n’est montrée avec ce réglage/)).toBeDefined()
  })
})
