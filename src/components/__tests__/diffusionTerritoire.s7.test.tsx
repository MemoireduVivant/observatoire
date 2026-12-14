// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Stories backlog-sensibilite-7 puis -11 : l'écran territoire (story 7 : AC2 à AC5, critères
 * négatifs 2, 3, 8, 9, 10 ; story 11 : l'encart, AC5 à AC8, AC10), puis
 * backlog-diffusion-etiquette-compte : l'étiquette chiffre les signalées de tout taxon qui en a
 * (AC5 à AC8), le bouton « Toutes » compte les signalées (D9).
 * Store RÉEL (`useAppStore.setState`), hook RÉEL (`useFilteredSpecies`) : ce qui est prouvé est la
 * chaîne feed → filtre → rendu, pas un mock de ligne.
 */
import React from 'react'
import { act, fireEvent, render, screen, within } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('next/link', () => ({
  default: ({ href, children, ...rest }: { href: string; children: React.ReactNode } & Record<string, unknown>) => (
    <a href={href} {...rest}>{children}</a>
  ),
}))

import SpeciesTable from '../SpeciesTable'
import TerritoireKpiBandeau from '../TerritoireKpiBandeau'
import { EncartDiffusionTerritoire } from '../EncartDiffusionTerritoire'
import { MentionDiffusion } from '../MentionDiffusion'
import { CompteurDiffusionCarte } from '../carte/CompteurDiffusionCarte'
import { LegendeNonLocalise } from '../dashboards/hachuresNonLocalise'
import { useAppStore } from '@/store/useAppStore'
import { buildKpiData } from '../dashboards/KpiCards'
import { DiffusionAffichageProvider } from '@/contexts/DiffusionAffichageContext'
import { DEFAULT_DIFFUSION_AFFICHAGE, type DiffusionAffichage } from '@/lib/diffusionAffichageCore'
import { MENTION_DIFFUSION, MOTS_INTERDITS_DIFFUSION, TITRE_EXPLICATION_DIFFUSION } from '@/lib/sensibilite/textesDiffusion'
import type { SyntheseInsee } from '@/types'
import type { SpeciesData } from '@/utils/dataJoiner'

const ZONE = '80001'

const espece = (cdRef: string, nom: string, groupe = 'Oiseaux', statuts: string[] = []): SpeciesData =>
  ({
    cdRef, nomValide: nom, nomComplet: nom, nomVern: '', groupe, group2: groupe,
    regne: 'Animalia', phylum: 'Chordata', classe: 'Aves', ordre: 'O', famille: 'F',
    lrParListe: {}, statuts: statuts.map((l) => ({ 'LABEL STATUT (statuts)': l })), patrimoniale: false, observations: [],
  }) as unknown as SpeciesData

const ligne = (cdRef: string, mois: number, nb: number, dil: number, sig: number, grain: string | null, masque?: number, an = 2024): SyntheseInsee => ({
  'Insee (Synthese!Insee)': ZONE, 'An Obs': an, 'Mois Obs': mois, 'Cd Ref': cdRef, 'Cd Ref Sp': cdRef,
  'Nb Obs': nb, 'Nb Obs Diluees': dil, 'Nb Obs Signalees': sig, 'Grain Dilue': grain,
  ...(masque === undefined ? {} : { 'Grains Signales': masque }),
})

// A : toutes signalées (maille 10 km). B : mixte (une observation précise). C : diluées contenues.
// D : précise, MÊME total que A (égalité de tri). Valeurs attendues écrites à la main plus bas.
const FEED: SyntheseInsee[] = [
  ligne('1', 1, 4, 4, 4, 'maille10'),
  ligne('2', 2, 3, 2, 2, 'maille5'),
  ligne('3', 3, 2, 2, 0, 'commune'),
  ligne('4', 4, 4, 0, 0, null),
]

function poserStore(
  feed: SyntheseInsee[] = FEED,
  selectedDiffusion: 'ici' | null = null,
  selectedMois: number[] | null = null,
  autres: Partial<ReturnType<typeof useAppStore.getState>['filters']> = {},
  especes = new Map(['1', '2', '3', '4'].map((c) => [c, espece(c, `Taxon ${c}`)])),
) {
  act(() => {
    useAppStore.setState({
      communeData: new Map([[ZONE, { nom: 'Z', observations: feed, phenologie: [], totalObs: 0, totalEsp: 0 }]]) as never,
      speciesData: especes,
      filters: {
        ...useAppStore.getState().filters,
        anneeDebut: null, anneeFin: null, excludeIncompleteYear: false, selectedEspece: null,
        selectedGroupe: null, selectedStatutReglementaire: null, selectedDiffusion, selectedMois, ...autres,
      },
    })
  })
}

const etiquetteDe = (nom: string) => within(screen.getByText(nom).closest('tr')!).queryByTestId('etiquette-diffusion')

const TOUT = DEFAULT_DIFFUSION_AFFICHAGE
const avecAffichage = (affichage: Partial<DiffusionAffichage>, ui: React.ReactElement) => (
  <DiffusionAffichageProvider value={{ ...TOUT, ...affichage }}>{ui}</DiffusionAffichageProvider>
)

beforeEach(() => poserStore())

describe('AC2 : étiquette de la liste', () => {
  // Story backlog-diffusion-etiquette-compte (AC5, D5, D8) : toute ligne qui a une signalée porte
  // l'étiquette chiffrée, taxon mixte compris ; contenues seules ou précises : aucune.
  it('toute ligne à signalées porte son nombre, taxon mixte compris ; contenues seules et précises n’en ont pas', () => {
    render(avecAffichage(TOUT, <SpeciesTable codeZone={ZONE} />))
    expect(screen.getAllByTestId('etiquette-diffusion')).toHaveLength(2)
    expect(etiquetteDe('Taxon 1')!.textContent).toBe('4\u00a0obs. signalées dans une maille 10 km')
    // Feed sans `Grains Signales` (VM d'avant la colonne) : repli D4, la fourchette.
    expect(etiquetteDe('Taxon 2')!.textContent).toBe('2\u00a0obs. signalées dans une maille 5 ou 10 km')
    expect(etiquetteDe('Taxon 3')).toBeNull()
    expect(etiquetteDe('Taxon 4')).toBeNull()
  })

  it('avec le masque : le grain exact, maille 5 et 10 mélangées sur plusieurs lignes du taxon', () => {
    poserStore([ligne('1', 1, 3, 3, 3, 'maille5', 2), ligne('1', 2, 1, 1, 1, 'maille10', 4), ligne('2', 2, 3, 2, 2, 'maille5', 2)])
    render(avecAffichage(TOUT, <SpeciesTable codeZone={ZONE} />))
    expect(etiquetteDe('Taxon 1')!.textContent).toBe('4\u00a0obs. signalées dans une maille 5 ou 10 km')
    expect(etiquetteDe('Taxon 2')!.textContent).toBe('2\u00a0obs. signalées dans une maille 5 km')
  })

  it('une signalée : au singulier ; une contenue plus fine sur la ligne n’entre ni dans le nombre ni dans le grain', () => {
    poserStore([ligne('1', 1, 3, 2, 1, 'commune', 4)])
    render(avecAffichage(TOUT, <SpeciesTable codeZone={ZONE} />))
    expect(etiquetteDe('Taxon 1')!.textContent).toBe('1\u00a0obs. signalée dans une maille 10 km')
  })

  it('« Observées ici seulement » posé : aucune étiquette (le filtre retire exactement les signalées, D-E4)', () => {
    poserStore(FEED, 'ici')
    render(avecAffichage(TOUT, <SpeciesTable codeZone={ZONE} />))
    expect(screen.getByText('Taxon 2')).toBeTruthy()
    expect(screen.queryByTestId('etiquette-diffusion')).toBeNull()
  })

  it('pilules décochées : aucune étiquette', () => {
    render(avecAffichage({ pilules: false }, <SpeciesTable codeZone={ZONE} />))
    expect(screen.queryByTestId('etiquette-diffusion')).toBeNull()
  })

  it('à égalité de tri, la ligne signalée passe après la ligne précise (D-R21)', () => {
    render(avecAffichage(TOUT, <SpeciesTable codeZone={ZONE} />))
    const noms = screen.getAllByRole('row').slice(1).map((r) => r.textContent ?? '')
    const iA = noms.findIndex((t) => t.includes('Taxon 1'))
    const iD = noms.findIndex((t) => t.includes('Taxon 4'))
    expect(iD).toBeLessThan(iA)
  })

  // Story backlog-diffusion-etiquette-compte (AC6, D6) : le tri lit `toutesSignalees`, jamais la
  // présence de l'étiquette. Le taxon mixte vient d'abord dans le feed : l'ordre stable le garde
  // devant ; l'ancienne lecture l'aurait poussé après la ligne précise.
  it('à égalité de tri, une ligne MIXTE étiquetée ne passe pas après une ligne précise', () => {
    poserStore([ligne('2', 2, 4, 2, 2, 'maille5', 2), ligne('4', 4, 4, 0, 0, null, 0)])
    render(avecAffichage(TOUT, <SpeciesTable codeZone={ZONE} />))
    expect(etiquetteDe('Taxon 2')).toBeTruthy()
    const noms = screen.getAllByRole('row').slice(1).map((r) => r.textContent ?? '')
    expect(noms.findIndex((t) => t.includes('Taxon 2'))).toBeLessThan(noms.findIndex((t) => t.includes('Taxon 4')))
  })

  it('l’infobulle s’ouvre au clic sans sélectionner l’espèce, se ferme par Échap ; toutes signalées : « Observée dans… »', () => {
    render(avecAffichage(TOUT, <SpeciesTable codeZone={ZONE} />))
    const bouton = within(etiquetteDe('Taxon 1')!).getByRole('button')
    expect(bouton.getAttribute('aria-expanded')).toBe('false')
    fireEvent.click(bouton)
    expect(screen.getByRole('tooltip').textContent).toBe('Observée dans un carré de 10 km qui touche ce territoire. La localisation précise n’est pas diffusée.')
    expect(bouton.getAttribute('aria-describedby')).toBe(screen.getByRole('tooltip').id)
    expect(useAppStore.getState().filters.selectedEspece).toBeNull()
    fireEvent.keyDown(bouton, { key: 'Escape' })
    expect(screen.queryByRole('tooltip')).toBeNull()
  })

  // Retour de la revue du 2026-10-13 : au survol à la souris, au toucher ailleurs (le
  // geste se lit au `pointerdown`, R-1, jamais à la largeur) ; peinte avec l'accent du tenant.
  describe('geste et couleurs (revue du 2026-10-13)', () => {
    it('souris : le survol ouvre, la sortie ferme ; le clic souris ne l’épingle pas et ne sélectionne pas l’espèce', () => {
      render(avecAffichage(TOUT, <SpeciesTable codeZone={ZONE} />))
      const racine = etiquetteDe('Taxon 1')!
      const bouton = within(racine).getByRole('button')
      fireEvent.pointerEnter(racine, { pointerType: 'mouse' })
      expect(screen.getByRole('tooltip')).toBeTruthy()
      expect(bouton.getAttribute('aria-expanded')).toBe('true')
      fireEvent.pointerDown(bouton, { pointerType: 'mouse' })
      fireEvent.click(bouton)
      expect(screen.getByRole('tooltip')).toBeTruthy()
      expect(useAppStore.getState().filters.selectedEspece).toBeNull()
      fireEvent.pointerLeave(racine, { pointerType: 'mouse' })
      expect(screen.queryByRole('tooltip')).toBeNull()
    })

    it('doigt : le survol simulé n’ouvre rien, le toucher ouvre, un second toucher ferme', () => {
      render(avecAffichage(TOUT, <SpeciesTable codeZone={ZONE} />))
      const racine = etiquetteDe('Taxon 1')!
      const bouton = within(racine).getByRole('button')
      fireEvent.pointerEnter(racine, { pointerType: 'touch' })
      expect(screen.queryByRole('tooltip')).toBeNull()
      fireEvent.pointerDown(bouton, { pointerType: 'touch' })
      fireEvent.click(bouton)
      expect(screen.getByRole('tooltip')).toBeTruthy()
      fireEvent.pointerLeave(racine, { pointerType: 'touch' })
      expect(screen.getByRole('tooltip')).toBeTruthy()
      fireEvent.pointerDown(bouton, { pointerType: 'touch' })
      fireEvent.click(bouton)
      expect(screen.queryByRole('tooltip')).toBeNull()
    })

    it('Échap ferme une infobulle ouverte au survol, même sans le focus (WCAG 1.4.13)', () => {
      render(avecAffichage(TOUT, <SpeciesTable codeZone={ZONE} />))
      fireEvent.pointerEnter(etiquetteDe('Taxon 1')!, { pointerType: 'mouse' })
      expect(screen.getByRole('tooltip')).toBeTruthy()
      fireEvent.keyDown(document, { key: 'Escape' })
      expect(screen.queryByRole('tooltip')).toBeNull()
    })

    it('l’infobulle est peinte avec la couleur d’accentuation et son texte (réglage « Texte sur la couleur d’accentuation »)', () => {
      render(avecAffichage(TOUT, <SpeciesTable codeZone={ZONE} />))
      fireEvent.pointerEnter(etiquetteDe('Taxon 1')!, { pointerType: 'mouse' })
      const bulle = screen.getByRole('tooltip').querySelector('[data-bulle]') as HTMLElement
      expect(bulle.className).toContain('bg-(--color-accent)')
      expect(bulle.className).toContain('text-(--color-on-accent)')
      expect(bulle.className).not.toMatch(/bg-gray-900/)
    })
  })

  it('taxon mixte : l’infobulle chiffre la part, Entrée et Espace ne sélectionnent pas l’espèce, la perte de focus ferme', () => {
    render(avecAffichage(TOUT, <SpeciesTable codeZone={ZONE} />))
    const bouton = within(etiquetteDe('Taxon 2')!).getByRole('button')
    fireEvent.keyDown(bouton, { key: 'Enter' })
    fireEvent.keyDown(bouton, { key: ' ' })
    expect(useAppStore.getState().filters.selectedEspece).toBeNull()
    fireEvent.click(bouton)
    expect(screen.getByRole('tooltip').textContent).toBe(
      '2 des 3 observations de ce taxon sont signalées dans une maille qui touche ce territoire. Leur localisation précise n’est pas diffusée.',
    )
    fireEvent.blur(bouton)
    expect(screen.queryByRole('tooltip')).toBeNull()
  })

  it('repli : feed sans les champs, aucune étiquette et pas d’encart', () => {
    poserStore(FEED.map(({ 'Nb Obs Diluees': _d, 'Nb Obs Signalees': _s, 'Grain Dilue': _g, ...reste }) => reste))
    render(avecAffichage(TOUT, <><EncartDiffusionTerritoire codeZone={ZONE} /><SpeciesTable codeZone={ZONE} /></>))
    expect(screen.queryByTestId('etiquette-diffusion')).toBeNull()
    expect(screen.queryByTestId('encart-diffusion')).toBeNull()
  })
})

describe('story 11, AC5 : présence de l’encart, décidée par l’identité, jamais par les filtres', () => {
  it('la zone porte une observation diffusée plus large : un encart, une fois', () => {
    render(avecAffichage(TOUT, <EncartDiffusionTerritoire codeZone={ZONE} />))
    expect(screen.getAllByTestId('encart-diffusion')).toHaveLength(1)
  })

  it('un filtre qui ne garde aucune observation diffusée ne le fait pas disparaître (il ne clignote pas)', () => {
    poserStore(FEED, null, [4])
    render(avecAffichage(TOUT, <EncartDiffusionTerritoire codeZone={ZONE} />))
    expect(screen.getByTestId('encart-diffusion')).toBeTruthy()
  })

  it('critère négatif 8 : sans observation non précise, pas d’encart, donc ni mention ni commande', () => {
    poserStore([ligne('4', 4, 4, 0, 0, null)])
    render(avecAffichage(TOUT, <EncartDiffusionTerritoire codeZone={ZONE} />))
    expect(screen.queryByTestId('encart-diffusion')).toBeNull()
    expect(screen.queryByTestId('mention-diffusion')).toBeNull()
  })

  it('« Observées ici seulement » déjà posé sur une zone sans diffusion : l’encart reste, pour défaire le lien, sans mention', () => {
    poserStore([ligne('4', 4, 4, 0, 0, null)], 'ici')
    render(avecAffichage(TOUT, <EncartDiffusionTerritoire codeZone={ZONE} />))
    expect(screen.getByTestId('encart-diffusion')).toBeTruthy()
    expect(screen.queryByTestId('mention-diffusion')).toBeNull()
  })

  it('encart coupé par l’admin : rien', () => {
    render(avecAffichage({ encart: false }, <EncartDiffusionTerritoire codeZone={ZONE} />))
    expect(screen.queryByTestId('encart-diffusion')).toBeNull()
  })
})

describe('story 11, AC6 : contenu de l’encart, dans l’ordre', () => {
  it('titre puis choix ; ni l’encart ni le bandeau ne portent la mention (retirée le 2026-10-23) ni de compteur', () => {
    render(avecAffichage(TOUT, <><EncartDiffusionTerritoire codeZone={ZONE} /><TerritoireKpiBandeau codeZone={ZONE} /></>))
    const encart = screen.getByTestId('encart-diffusion')
    const titre = within(encart).getByRole('heading', { name: TITRE_EXPLICATION_DIFFUSION })
    const choix = within(encart).getByRole('radiogroup', { name: 'Afficher' })
    expect(titre.compareDocumentPosition(choix) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    expect(screen.getByRole('region', { name: TITRE_EXPLICATION_DIFFUSION })).toBe(encart)
    // Aucune mention sur la page ; aucune ligne « dont N observations… ».
    expect(screen.queryAllByTestId('mention-diffusion')).toHaveLength(0)
    expect(document.body.textContent).not.toContain(MENTION_DIFFUSION)
    expect(document.body.textContent).not.toMatch(/dont \d+ observations? diffusées? à une échelle/)
  })
})

describe('story 11, AC7 : le chiffre du bouton', () => {
  const bouton = (nom: RegExp | string) => within(screen.getByTestId('encart-diffusion')).getByRole('radio', { name: nom })

  // Story backlog-diffusion-etiquette-compte (D9) : N compte les SIGNALÉES, plus les diluées.
  it('N = Σ signalées sous les filtres, ≤ total du bandeau ; « Toutes » coché', () => {
    // Signalées : 4 + 2 = 6 (les 2 diluées contenues de C n'y entrent pas), sur 13 observations.
    render(avecAffichage(TOUT, <EncartDiffusionTerritoire codeZone={ZONE} />))
    expect(bouton('Toutes (6 signalées plus large)').getAttribute('aria-checked')).toBe('true')
    const { communeData, speciesData, filters } = useAppStore.getState()
    const totalBandeau = buildKpiData(communeData!.get(ZONE)!.observations, speciesData!, filters).totalObs
    expect(totalBandeau).toBe(13)
    expect(6).toBeLessThanOrEqual(totalBandeau)
  })

  it('« Observées ici seulement » posé : le bouton garde N (il dit ce que « Toutes » montre), et le total perd exactement N', () => {
    poserStore(FEED, 'ici')
    render(avecAffichage(TOUT, <EncartDiffusionTerritoire codeZone={ZONE} />))
    expect(bouton('Toutes (6 signalées plus large)').getAttribute('aria-checked')).toBe('false')
    expect(bouton('Observées ici seulement').getAttribute('aria-checked')).toBe('true')
    const { communeData, speciesData, filters } = useAppStore.getState()
    expect(buildKpiData(communeData!.get(ZONE)!.observations, speciesData!, filters).totalObs).toBe(13 - 6)
  })

  it('les autres filtres le font varier : février seul, 2 signalées ; mars seul (contenues seules), « Toutes » sans parenthèse', () => {
    poserStore(FEED, null, [2])
    const { unmount } = render(avecAffichage(TOUT, <EncartDiffusionTerritoire codeZone={ZONE} />))
    expect(bouton('Toutes (2 signalées plus large)')).toBeTruthy()
    unmount()
    poserStore(FEED, null, [3])
    render(avecAffichage(TOUT, <EncartDiffusionTerritoire codeZone={ZONE} />))
    expect(bouton('Toutes')).toBeTruthy()
  })

  it('N = 1 : au singulier', () => {
    poserStore([ligne('3', 3, 2, 1, 1, 'maille10')])
    render(avecAffichage(TOUT, <EncartDiffusionTerritoire codeZone={ZONE} />))
    expect(bouton('Toutes (1 signalée plus large)')).toBeTruthy()
  })

  it('diluées contenues seules : l’encart reste (la mention est vraie), le bouton sans parenthèse', () => {
    poserStore([ligne('3', 3, 2, 2, 0, 'commune')])
    render(avecAffichage(TOUT, <EncartDiffusionTerritoire codeZone={ZONE} />))
    expect(screen.getByTestId('encart-diffusion')).toBeTruthy()
    expect(bouton('Toutes')).toBeTruthy()
  })

  it('le choix pose et retire le filtre ; la ligne toute signalée disparaît, la mixte garde ses seules observations faites ici', () => {
    render(avecAffichage(TOUT, <><EncartDiffusionTerritoire codeZone={ZONE} /><SpeciesTable codeZone={ZONE} /></>))
    fireEvent.click(bouton('Observées ici seulement'))
    expect(useAppStore.getState().filters.selectedDiffusion).toBe('ici')
    expect(screen.queryByText('Taxon 1')).toBeNull()
    const ligneB = screen.getByText('Taxon 2').closest('tr')!
    expect(within(ligneB).getByText('1')).toBeTruthy() // 3 − 2 signalées
    expect(screen.queryByTestId('etiquette-diffusion')).toBeNull()
    fireEvent.click(bouton(/^Toutes/))
    expect(useAppStore.getState().filters.selectedDiffusion).toBeNull()
  })
})

// Story backlog-diffusion-etiquette-compte (AC8) : la somme des étiquettes de la liste ÉGALE le
// chiffre du bouton « Toutes », sous chaque filtre (`selectedEspece` nul : la liste l'ignore,
// highlight-filter, l'encart non). Valeurs écrites à la main.
describe('AC8 : la somme des étiquettes égale le chiffre du bouton', () => {
  // T : toutes signalées, sur deux années et deux mois. M : mixte (protégé). C : contenues seules.
  // P : précis seul (mammifère).
  const FEED_SOMME: SyntheseInsee[] = [
    ligne('1', 1, 5, 5, 5, 'maille10', 4),
    ligne('1', 6, 2, 2, 2, 'maille5', 2, 2023),
    ligne('2', 1, 6, 3, 2, 'maille5', 2),
    ligne('2', 6, 3, 1, 1, 'maille10', 4),
    ligne('3', 6, 4, 4, 0, 'commune', 0),
    ligne('4', 1, 7, 0, 0, null, 0),
  ]
  const ESPECES_SOMME = new Map([
    ['1', espece('1', 'Taxon 1')],
    ['2', espece('2', 'Taxon 2', 'Oiseaux', ['Protection nationale'])],
    ['3', espece('3', 'Taxon 3')],
    ['4', espece('4', 'Taxon 4', 'Mammifères')],
  ])
  const sommeEtiquettes = () =>
    screen.queryAllByTestId('etiquette-diffusion').reduce((s, e) => s + Number(e.textContent!.split('\u00a0')[0].replace(/\D/g, '')), 0)
  const chiffreBouton = () => {
    const nom = within(screen.getByTestId('encart-diffusion')).getAllByRole('radio')[0].textContent ?? ''
    const m = nom.match(/\(([\d\s\u202f]+) signalée/)
    return m ? Number(m[1].replace(/\D/g, '')) : 0
  }

  it.each<[string, number[] | null, Partial<ReturnType<typeof useAppStore.getState>['filters']>, number]>([
    ['aucun filtre', null, {}, 10],
    ['janvier', [1], {}, 7],
    ['juin', [6], {}, 3],
    ['années 2024 seulement', null, { anneeDebut: 2024 }, 8],
    ['groupe Oiseaux', null, { selectedGroupe: 'Oiseaux' }, 10],
    ['groupe Mammifères', null, { selectedGroupe: 'Mammifères' }, 0],
    ['statut Protection nationale', null, { selectedStatutReglementaire: 'Protection nationale' }, 3],
    ['statut Non réglementé, juin', [6], { selectedStatutReglementaire: 'Non réglementé' }, 2],
  ])('%s : somme des étiquettes = bouton = %i', (_n, mois, autres, attendu) => {
    poserStore(FEED_SOMME, null, mois, autres, ESPECES_SOMME)
    render(avecAffichage(TOUT, <><EncartDiffusionTerritoire codeZone={ZONE} /><SpeciesTable codeZone={ZONE} /></>))
    expect(sommeEtiquettes()).toBe(attendu)
    expect(chiffreBouton()).toBe(attendu)
  })
})

describe('story 11, AC8 : une seule commande, la liste garde un rappel', () => {
  it('sans filtre posé : la liste n’a ni commande ni rappel', () => {
    render(avecAffichage(TOUT, <SpeciesTable codeZone={ZONE} />))
    expect(screen.queryByRole('radiogroup')).toBeNull()
    expect(screen.queryByRole('button', { name: 'Observées ici seulement' })).toBeNull()
    expect(screen.queryByTestId('rappel-diffusion-ici')).toBeNull()
  })

  it('filtre posé : « Observées ici seulement · tout afficher », le bouton remet le filtre à null', () => {
    poserStore(FEED, 'ici')
    render(avecAffichage(TOUT, <SpeciesTable codeZone={ZONE} />))
    const rappel = screen.getByTestId('rappel-diffusion-ici')
    expect(rappel.textContent).toBe('Observées ici seulement·tout afficher')
    fireEvent.click(within(rappel).getByRole('button', { name: 'tout afficher' }))
    expect(useAppStore.getState().filters.selectedDiffusion).toBeNull()
  })
})

describe('critère négatif 3 : aucun mot interdit dans le DOM rendu', () => {
  it('liste, infobulle, bandeau, mention, légende', () => {
    const { container } = render(
      avecAffichage(TOUT, (
        <>
          <EncartDiffusionTerritoire codeZone={ZONE} />
          <SpeciesTable codeZone={ZONE} />
          <TerritoireKpiBandeau codeZone={ZONE} />
          <MentionDiffusion visible />
          <LegendeNonLocalise periodes={['Janvier']} />
        </>
      )),
    )
    // Les deux variantes d'infobulle : toutes signalées (Taxon 1), mixte (Taxon 2).
    for (const nom of ['Taxon 1', 'Taxon 2']) {
      fireEvent.click(within(etiquetteDe(nom)!).getByRole('button'))
    }
    expect(screen.getAllByRole('tooltip')).toHaveLength(2)
    expect(container.textContent).not.toMatch(MOTS_INTERDITS_DIFFUSION)
    expect(container.textContent).not.toMatch(/—/)
  })
})

describe('AC6 : compteurs de carte', () => {
  it('toujours présent, même à 0, annoncé poliment, avec le lien « pourquoi ? »', () => {
    render(<CompteurDiffusionCarte n={0} vue="points" />)
    const c = screen.getByTestId('compteur-diffusion-carte')
    expect(c.textContent).toMatch(/^0 observation diffusée à une échelle plus large n’est pas dessinée/)
    expect(c.closest('[aria-live="polite"]')).toBeTruthy()
    expect(within(c).getByRole('link', { name: 'pourquoi ?' }).getAttribute('href')).toBe('/mentions-legales#diffusion')
  })

  it('mailles : « ne sont pas représentées à cette échelle »', () => {
    render(<CompteurDiffusionCarte n={12} vue="mailles" />)
    expect(screen.getByTestId('compteur-diffusion-carte').textContent).toMatch(/^12 observations diffusées à une échelle plus large ne sont pas représentées à cette échelle/)
  })

  it('chiffre non servi par la route : rien, jamais un 0 inventé', () => {
    render(<CompteurDiffusionCarte n={undefined} vue="points" />)
    expect(screen.queryByTestId('compteur-diffusion-carte')).toBeNull()
  })

  it('la région aria-live reste montée quand le chiffre disparaît pendant un rechargement', () => {
    const { container, rerender } = render(<CompteurDiffusionCarte n={3} vue="points" />)
    const region = container.querySelector('[aria-live="polite"]')
    expect(region).toBeTruthy()
    rerender(<CompteurDiffusionCarte n={undefined} vue="points" />)
    expect(container.querySelector('[aria-live="polite"]')).toBe(region)
    expect(screen.queryByTestId('compteur-diffusion-carte')).toBeNull()
    rerender(<CompteurDiffusionCarte n={5} vue="points" />)
    expect(container.querySelector('[aria-live="polite"]')).toBe(region)
    expect(screen.getByTestId('compteur-diffusion-carte').textContent).toMatch(/^5 observations/)
  })
})
