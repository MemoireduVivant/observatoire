// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story `backlog-sommaire-15-reglages-affichage-admin` : la carte « Affichage des sections », rendue
 * seule (AC2 à AC6, AC10 à AC13, AC15, AC17). Le câblage au brouillon et au lot est prouvé par
 * `StatistiquesPanel.presentation.test.tsx`.
 */
import React, { useState } from 'react'
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, fireEvent, within, act } from '@testing-library/react'
import type { Monde } from '@/lib/appModeCore'
import { DISPOSITIONS, ORDRES, POSITIONS_BOUTON, PRESENTATION_PAR_DEFAUT, SECTIONS_OUVERTES, TITRES, type PresentationResolue } from '@/lib/layoutConfig'
import { AffichageSectionsCard, type AffichageSectionsCardProps } from '../AffichageSectionsCard'
import { LIBELLES_AFFICHAGE_SECTIONS as L } from '../affichageSectionsLibelles'

type Props = Partial<AffichageSectionsCardProps> & { monde?: Monde }

const ouvrirApercu = vi.fn(async () => {})

const SECTIONS = [
  { id: 'sec-aaaaaa', titre: 'Espèces' },
  { id: 'sec-bbbbbb', titre: 'Saisons' },
]

/** Les champs que la carte pose à la racine de `presentation` (les autres vont dans `sommaire`). */
const RACINE = new Set(['titres', 'ordre', 'disposition', 'sections_ouvertes'])

function Carte({ monde = 'territoire', presentation: initiale, sectionInitiale: pointeurInitial, ...reste }: Props) {
  const [presentation, setPresentation] = useState<PresentationResolue>(
    initiale ?? structuredClone(PRESENTATION_PAR_DEFAUT[monde]) as PresentationResolue,
  )
  const [sectionInitiale, setSectionInitiale] = useState<string | undefined>(pointeurInitial)
  return (
    <AffichageSectionsCard
      monde={monde}
      presentation={presentation}
      avecSections
      sections={SECTIONS}
      sectionInitiale={sectionInitiale}
      sansDescription={false}
      lectureSeule={false}
      previewDisponible={false}
      modificationsEnAttente={false}
      ouvrirApercu={ouvrirApercu}
      onChange={(champ, valeur) => {
        if (champ === 'section_initiale') {
          setSectionInitiale(typeof valeur === 'string' ? valeur : undefined)
          return
        }
        setPresentation((p) => {
          const s = structuredClone(p) as Record<string, unknown> & { sommaire: Record<string, unknown> }
          if (RACINE.has(champ)) s[champ] = valeur
          else s.sommaire[champ] = valeur
          return s as unknown as PresentationResolue
        })
      }}
      {...reste}
    />
  )
}

const radio = (libelle: string) => screen.getByRole('radio', { name: libelle }) as HTMLInputElement
const interrupteur = (libelle: string) => screen.getByRole('switch', { name: libelle })
const groupe = (legende: string) => screen.getByRole('group', { name: legende }) as HTMLFieldSetElement

beforeEach(() => {
  ouvrirApercu.mockClear()
})
afterEach(() => {
  vi.restoreAllMocks()
})

describe('AC1, AC2 : la carte et son état vide', () => {
  // Amendé par la story `backlog-bandeau-6` (D6-2) : la disposition a un effet sans section (le
  // bandeau latéral porte alors la tête et les filtres) ; elle se règle donc avant toute section,
  // et ses liens d'aperçu avec elle. Toujours aucune action de création de section.
  it('sans section : la disposition, une ligne, les liens ; aucun autre réglage', () => {
    render(<Carte avecSections={false} previewDisponible />)
    const carte = screen.getByRole('heading', { name: 'Affichage des sections' }).closest('.modern-card')! as HTMLElement
    expect(within(carte).getByText('Les réglages des sections apparaissent dès que la liste ci-dessous compte une section.')).toBeTruthy()
    expect(within(carte).queryAllByRole('button').map((b) => b.textContent)).toEqual(['Voir l’effet sur une page territoire'])
    expect(within(carte).queryAllByRole('radio').map((r) => (r as HTMLInputElement).value)).toEqual(['classique', 'lateral'])
    expect(within(carte).queryAllByRole('switch')).toEqual([])
    expect(within(carte).queryByRole('combobox')).toBeNull()
    // R15-9 : jamais de « Modifié le », la date de ligne est commune aux deux mondes.
    expect(within(carte).queryByText(/Modifié le/)).toBeNull()
  })
})

describe('AC3 : Titres des sections', () => {
  it('le défaut coche « Dans le sommaire uniquement », valeurs tirées de `TITRES`', () => {
    render(<Carte />)
    expect(radio('Dans le sommaire uniquement').checked).toBe(true)
    expect(radio('Dans la page, au-dessus de leurs graphiques').checked).toBe(false)
    const valeurs = [...groupe('Titres des sections').querySelectorAll('input[type="radio"]')].map((i) => (i as HTMLInputElement).value)
    expect(valeurs).toEqual([...TITRES])
  })
})

describe('AC4 : Ordre des graphiques dans une section', () => {
  it('Territoires : rendu seulement en mode « Dans la page », défaut « L’ordre dans lequel le visiteur les affiche »', () => {
    render(<Carte />)
    expect(screen.queryByRole('group', { name: 'Ordre des graphiques dans une section' })).toBeNull()
    fireEvent.click(radio('Dans la page, au-dessus de leurs graphiques'))
    expect(radio('L’ordre dans lequel le visiteur les affiche').checked).toBe(true)
    expect(radio('Toujours l’ordre de la liste ci-dessous').checked).toBe(false)
    const valeurs = [...groupe('Ordre des graphiques dans une section').querySelectorAll('input[type="radio"]')].map(
      (i) => (i as HTMLInputElement).value,
    )
    expect(valeurs).toEqual([...ORDRES])
    expect(screen.getByText('Dans les deux cas, deux graphiques en demi-largeur se placent côte à côte.')).toBeTruthy()
    expect(screen.getByText('Le graphique que le visiteur vient d’afficher se place à la fin de sa section.')).toBeTruthy()
    expect(
      screen.getByText('Chaque section garde l’ordre de la liste, quel que soit l’ordre dans lequel le visiteur affiche ses graphiques.'),
    ).toBeTruthy()
  })

  it('AC12 : le sous-choix disparaît par un choix des titres, le focus reste sur l’option choisie', () => {
    render(<Carte />)
    fireEvent.click(radio('Dans la page, au-dessus de leurs graphiques'))
    const sommaire = radio('Dans le sommaire uniquement')
    sommaire.focus()
    fireEvent.click(sommaire)
    expect(screen.queryByRole('group', { name: 'Ordre des graphiques dans une section' })).toBeNull()
    expect(document.activeElement).toBe(sommaire)
    expect(document.activeElement).not.toBe(document.body)
  })

  it('Espèces : aucun sous-choix dans le DOM, la ligne fixe à sa place, quel que soit le mode (AC17)', () => {
    const { container } = render(<Carte monde="espece" />)
    const ligne = 'Sur les fiches, les graphiques suivent toujours l’ordre de la liste ci-dessous.'
    expect(screen.getByText(ligne)).toBeTruthy()
    fireEvent.click(radio('Dans la page, au-dessus de leurs graphiques'))
    expect(screen.getByText(ligne)).toBeTruthy()
    expect(screen.queryByText('Ordre des graphiques dans une section')).toBeNull()
    for (const v of ORDRES) expect(container.querySelector(`input[value="${v}"]`)).toBeNull()
  })
})

describe('AC5 : Contenu du sommaire', () => {
  it('deux interrupteurs dans un fieldset, défauts cochés selon la constante', () => {
    render(<Carte />)
    const contenu = groupe('Contenu du sommaire')
    expect(within(contenu).getByText('Le titre de chaque section et le nombre de graphiques affichés y figurent toujours.')).toBeTruthy()
    expect(interrupteur('Montrer la description de chaque section').getAttribute('aria-checked')).toBe('true')
    expect(interrupteur('Permettre d’afficher ou de masquer les graphiques depuis le sommaire').getAttribute('aria-checked')).toBe('false')
    fireEvent.click(interrupteur('Permettre d’afficher ou de masquer les graphiques depuis le sommaire'))
    expect(interrupteur('Permettre d’afficher ou de masquer les graphiques depuis le sommaire').getAttribute('aria-checked')).toBe('true')
  })

  it('aucune section décrite : l’aide le dit', () => {
    const { rerender } = render(<Carte sansDescription />)
    expect(screen.getByText('Aucune de vos sections n’a de description pour l’instant.')).toBeTruthy()
    rerender(<Carte sansDescription={false} />)
    expect(screen.queryByText('Aucune de vos sections n’a de description pour l’instant.')).toBeNull()
  })
})

describe('AC6 : Position du bouton Sommaire', () => {
  it('« Au centre » par défaut, valeurs de `POSITIONS_BOUTON`', () => {
    render(<Carte />)
    expect(radio('Au centre').checked).toBe(true)
    const valeurs = [...groupe('Position du bouton Sommaire').querySelectorAll('input[type="radio"]')].map((i) => (i as HTMLInputElement).value)
    expect(valeurs).toEqual([...POSITIONS_BOUTON])
    expect(['À gauche', 'Au centre', 'À droite'].map((l) => radio(l).value)).toEqual([...POSITIONS_BOUTON])
  })

  it('⛔ l’aide porteuse, mot pour mot (condition 1 amendée de D6-bis, `docs/conventions/variation-par-gabarit.md`)', () => {
    // Une reformulation qui ne nommerait plus la largeur ferait sortir le bouton de la liste fermée
    // des variations par gabarit sans que personne le voie.
    expect(L.position.aide).toBe('Sur les écrans de moins de 1024 px de large, le menu de la page remplace le bouton.')
    render(<Carte />)
    const aide = screen.getByText('Sur les écrans de moins de 1024 px de large, le menu de la page remplace le bouton.')
    expect(groupe('Position du bouton Sommaire').getAttribute('aria-describedby')).toBe(aide.id)
  })
})

describe('AC12 : accessibilité', () => {
  it('chaque groupe est un fieldset à légende, son aide liée par `aria-describedby`', () => {
    render(<Carte />)
    fireEvent.click(radio('Dans la page, au-dessus de leurs graphiques'))
    for (const legende of ['Titres des sections', 'Ordre des graphiques dans une section', 'Contenu du sommaire', 'Position du bouton Sommaire']) {
      const g = groupe(legende)
      expect(g.tagName).toBe('FIELDSET')
      const aide = document.getElementById(g.getAttribute('aria-describedby') ?? '')
      expect(aide?.textContent?.length).toBeGreaterThan(0)
    }
    // Les radios d'un groupe partagent un `name`, propre au groupe : les flèches y circulent.
    const noms = new Set([...groupe('Titres des sections').querySelectorAll('input')].map((i) => i.name))
    expect(noms.size).toBe(1)
    expect([...groupe('Position du bouton Sommaire').querySelectorAll('input')][0].name).not.toBe([...noms][0])
  })
})

describe('AC15 : monde illisible', () => {
  it('lecture seule : `fieldset disabled`, valeurs lues', () => {
    render(<Carte lectureSeule presentation={{ ...structuredClone(PRESENTATION_PAR_DEFAUT.territoire), titres: 'page' }} />)
    const reglages = screen.getByTestId('affichage-sections-reglages') as HTMLFieldSetElement
    expect(reglages.tagName).toBe('FIELDSET')
    expect(reglages.disabled).toBe(true)
    expect(radio('Dans la page, au-dessus de leurs graphiques').checked).toBe(true)
  })
})

describe('AC10, AC11 : les liens d’aperçu', () => {
  it('Territoires : un lien ; Espèces : deux', () => {
    const { unmount } = render(<Carte previewDisponible />)
    expect(screen.getAllByRole('button', { name: /^Voir l’effet sur/ }).map((b) => b.textContent)).toEqual(['Voir l’effet sur une page territoire'])
    unmount()
    render(<Carte monde="espece" previewDisponible />)
    expect(screen.getAllByRole('button', { name: /^Voir l’effet sur/ }).map((b) => b.textContent)).toEqual([
      'Voir l’effet sur une fiche espèce',
      'Voir l’effet sur une fiche taxon',
    ])
  })

  it('l’onglet s’ouvre DANS le clic, sans `noopener`, `opener` coupé à la main, puis reçoit son adresse', () => {
    const onglet = { opener: {}, location: { href: 'about:blank' } } as unknown as Window
    const ouvrir = vi.spyOn(window, 'open').mockReturnValue(onglet)
    render(<Carte previewDisponible />)
    fireEvent.click(screen.getByRole('button', { name: 'Voir l’effet sur une page territoire' }))
    expect(ouvrir).toHaveBeenCalledTimes(1)
    expect(ouvrir.mock.calls[0]).toEqual(['', '_blank'])
    expect(onglet.opener).toBeNull()
    expect(ouvrirApercu).toHaveBeenCalledWith('territoire', onglet)
  })

  it('un vrai blocage (aucune poignée) est avoué dans la région `aria-live`, rien n’est enregistré ni ouvert', () => {
    vi.spyOn(window, 'open').mockReturnValue(null)
    render(<Carte monde="espece" previewDisponible />)
    fireEvent.click(screen.getByRole('button', { name: 'Voir l’effet sur une fiche taxon' }))
    expect(ouvrirApercu).not.toHaveBeenCalled()
    expect(screen.getByTestId('affichage-sections-annonce').textContent).toBe(
      'Le navigateur a bloqué l’ouverture de la page : autorisez les fenêtres pour ce site, puis réessayez.',
    )
    expect(screen.getByTestId('affichage-sections-annonce').getAttribute('aria-live')).toBe('polite')
  })

  it('AC11 : hors bac à sable, l’aide dit les réglages enregistrés, et le dit autrement avec des modifications en attente', () => {
    const { rerender } = render(<Carte />)
    const annonce = screen.getByTestId('affichage-sections-annonce')
    expect(annonce.textContent).toBe('La page s’ouvre avec les réglages enregistrés.')
    rerender(<Carte modificationsEnAttente />)
    expect(screen.getByTestId('affichage-sections-annonce')).toBe(annonce)
    expect(annonce.textContent).toBe('La page s’ouvre avec les réglages enregistrés : enregistrez pour y voir vos modifications.')
    // Le lien reste actif.
    expect((screen.getByRole('button', { name: 'Voir l’effet sur une page territoire' }) as HTMLButtonElement).disabled).toBe(false)
  })

  it('en bac à sable, aucune aide « réglages enregistrés » : le lien emporte le brouillon', () => {
    render(<Carte previewDisponible modificationsEnAttente />)
    expect(screen.getByTestId('affichage-sections-annonce').textContent).toBe('')
  })

  it('revue 15 : en bac à sable, un lien qui n’emporte pas le brouillon le dit, avec sa raison', () => {
    const { rerender } = render(<Carte previewDisponible modificationsEnAttente raisonSansModifications="Donnez un titre à chaque section." />)
    const annonce = screen.getByTestId('affichage-sections-annonce')
    expect(annonce.textContent).toBe('La page s’ouvre avec les réglages enregistrés, sans vos modifications. Donnez un titre à chaque section.')
    rerender(<Carte previewDisponible modificationsEnAttente raisonSansModifications={null} />)
    expect(annonce.textContent).toBe('')
  })

  it('revue 15 : pendant un enregistrement, les liens sont désactivés, aucun onglet ne s’ouvre', () => {
    const ouvrir = vi.spyOn(window, 'open')
    const { rerender } = render(<Carte previewDisponible enCours />)
    const lien = screen.getByRole('button', { name: 'Voir l’effet sur une page territoire' }) as HTMLButtonElement
    expect(lien.disabled).toBe(true)
    fireEvent.click(lien)
    expect(ouvrir).not.toHaveBeenCalled()
    expect(ouvrirApercu).not.toHaveBeenCalled()
    rerender(<Carte previewDisponible enCours={false} />)
    expect(lien.disabled).toBe(false)
  })

  it('AC15 : sur un monde illisible, les liens restent actifs', async () => {
    const onglet = { opener: {}, location: { href: 'about:blank' } } as unknown as Window
    vi.spyOn(window, 'open').mockReturnValue(onglet)
    render(<Carte lectureSeule previewDisponible />)
    const lien = screen.getByRole('button', { name: 'Voir l’effet sur une page territoire' }) as HTMLButtonElement
    expect(lien.disabled).toBe(false)
    await act(async () => {
      fireEvent.click(lien)
    })
    expect(ouvrirApercu).toHaveBeenCalledTimes(1)
  })
})

describe('AC13 : la table des libellés', () => {
  it('vit dans `src/app/admin/_graphiques/`, sous la garde de rédaction, sans « dashboard » ni « statistique » nue', () => {
    const textes = JSON.stringify(L)
    expect(textes).not.toMatch(/dashboard/i)
    // « Statistiques » n'apparaît qu'en citation du site, entre guillemets français.
    expect(textes.replace(/« Statistiques »/g, '')).not.toMatch(/statistique/i)
    expect(textes).not.toMatch(/[—–]/)
  })
})

// ─── Story backlog-bandeau-6 : la disposition, l'ouverture des sections, la section ouverte à l'arrivée ───

const presentationLaterale = (monde: Monde = 'territoire', champs: Record<string, unknown> = {}) =>
  ({ ...structuredClone(PRESENTATION_PAR_DEFAUT[monde]), disposition: 'lateral', ...champs }) as PresentationResolue

const choix = () => screen.getByRole('combobox', { name: 'Section ouverte à l’arrivée' }) as HTMLSelectElement

describe('backlog-bandeau-6, AC1 : la disposition de la page', () => {
  it('en tête de la carte, sur les deux mondes, valeurs de `DISPOSITIONS`, défaut « Tableau de bord »', () => {
    for (const monde of ['territoire', 'espece'] as const) {
      const { unmount } = render(<Carte monde={monde} />)
      const g = groupe('Disposition de la page')
      const valeurs = [...g.querySelectorAll('input[type="radio"]')].map((i) => (i as HTMLInputElement).value)
      expect(valeurs).toEqual([...DISPOSITIONS])
      expect(radio('Tableau de bord').checked).toBe(true)
      expect(radio('Bandeau latéral').checked).toBe(false)
      // Premier groupe de la carte.
      expect(screen.getAllByRole('group')[0]).toBe(screen.getByTestId('affichage-sections-reglages'))
      expect(screen.getAllByRole('group')[1]).toBe(g)
      unmount()
    }
  })

  it('aide d’option hors du nom accessible, liée par `aria-describedby`', () => {
    render(<Carte />)
    const lateral = radio('Bandeau latéral')
    // Le badge « En construction » d'abord, l'aide ensuite (`describedby` à deux identifiants).
    expect(lateral.getAttribute('aria-describedby')).toBe(`${lateral.id}-construction ${lateral.id}-aide`)
    expect(document.getElementById(`${lateral.id}-aide`)?.textContent).toBe(L.disposition.options.lateral.aide)
  })

  it('« Bandeau latéral » porte le badge « En construction », hors du nom accessible ; « Tableau de bord » non', () => {
    for (const monde of ['territoire', 'espece'] as const) {
      const { unmount } = render(<Carte monde={monde} />)
      const lateral = radio('Bandeau latéral')
      expect(document.getElementById(`${lateral.id}-construction`)?.textContent).toBe('En construction')
      const tableau = radio('Tableau de bord')
      expect(tableau.getAttribute('aria-describedby')).toBe(`${tableau.id}-aide`)
      expect(within(groupe('Disposition de la page')).getAllByText('En construction')).toHaveLength(1)
      unmount()
    }
  })

  it('⛔ AC11 : l’aide porteuse de la ligne D6-bis « Bandeau latéral », mot pour mot', () => {
    // `docs/conventions/variation-par-gabarit.md` la cite : changer l'une sans l'autre ferait sortir
    // le bandeau latéral de la liste fermée des variations par gabarit sans que personne le voie.
    expect(L.disposition.aide).toBe(
      'Sur les écrans de moins de 1024 px de large, les deux dispositions se présentent de la même façon : le menu de la page porte les filtres et le sommaire.',
    )
    render(<Carte />)
    const aide = screen.getByText(L.disposition.aide)
    expect(groupe('Disposition de la page').getAttribute('aria-describedby')).toBe(aide.id)
  })
})

describe('backlog-bandeau-6, AC3 : ce que montre chaque disposition', () => {
  it('« Tableau de bord » : les réglages de la story 15, rien du bandeau latéral', () => {
    render(<Carte />)
    for (const l of ['Titres des sections', 'Contenu du sommaire', 'Position du bouton Sommaire']) expect(groupe(l)).toBeTruthy()
    expect(screen.queryByRole('group', { name: 'Ouverture des sections' })).toBeNull()
    expect(screen.queryByRole('combobox')).toBeNull()
  })

  it('« Bandeau latéral », Territoires : ordre (quels que soient les titres), ouverture, section initiale ; rien du tableau de bord', () => {
    render(<Carte presentation={presentationLaterale('territoire', { titres: 'sommaire' })} />)
    expect(groupe('Ordre des graphiques dans une section')).toBeTruthy()
    expect(groupe('Ouverture des sections')).toBeTruthy()
    expect(choix()).toBeTruthy()
    for (const l of ['Titres des sections', 'Contenu du sommaire', 'Position du bouton Sommaire']) {
      expect(screen.queryByRole('group', { name: l })).toBeNull()
    }
    expect(screen.queryAllByRole('switch')).toEqual([])
    expect(screen.getByText(L.disposition.conserves.lateral)).toBeTruthy()
  })

  it('« Bandeau latéral », Espèces : la ligne fixe de l’ordre, aucun sous-choix', () => {
    render(<Carte monde="espece" presentation={presentationLaterale('espece')} />)
    expect(screen.getByText(L.ordreFiches)).toBeTruthy()
    // `visiteur` est aussi une valeur de `SECTIONS_OUVERTES` : on cherche le groupe, pas la valeur.
    expect(screen.queryByRole('group', { name: 'Ordre des graphiques dans une section' })).toBeNull()
    expect(groupe('Ouverture des sections')).toBeTruthy()
  })

  it('« Tableau de bord » : la ligne des réglages conservés ne parle que si un réglage du bandeau latéral est posé', () => {
    const { unmount } = render(<Carte />)
    expect(screen.queryByText(L.disposition.conserves.classique)).toBeNull()
    unmount()
    const r = render(<Carte sectionInitiale="sec-bbbbbb" />)
    expect(screen.getByText(L.disposition.conserves.classique)).toBeTruthy()
    r.unmount()
    render(<Carte presentation={{ ...structuredClone(PRESENTATION_PAR_DEFAUT.territoire), sections_ouvertes: 'une' }} />)
    expect(screen.getByText(L.disposition.conserves.classique)).toBeTruthy()
  })
})

describe('backlog-bandeau-6, AC4 : masqué, jamais effacé, le focus reste', () => {
  it('basculer la disposition masque les groupes de l’autre, sans perdre leur valeur', () => {
    render(<Carte />)
    fireEvent.click(radio('Dans la page, au-dessus de leurs graphiques'))
    fireEvent.click(radio('À gauche'))
    const lateral = radio('Bandeau latéral')
    lateral.focus()
    fireEvent.click(lateral)
    expect(screen.queryByRole('group', { name: 'Titres des sections' })).toBeNull()
    expect(document.activeElement).toBe(lateral)
    fireEvent.click(radio('Toujours une à la fois'))
    fireEvent.click(radio('Tableau de bord'))
    expect(radio('Dans la page, au-dessus de leurs graphiques').checked).toBe(true)
    expect(radio('À gauche').checked).toBe(true)
    fireEvent.click(radio('Bandeau latéral'))
    expect(radio('Toujours une à la fois').checked).toBe(true)
  })
})

describe('backlog-bandeau-6, AC5 : l’ouverture des sections', () => {
  it('trois radios dans l’ordre de `SECTIONS_OUVERTES`, défaut « Au choix du visiteur », aide par option', () => {
    render(<Carte presentation={presentationLaterale()} />)
    const valeurs = [...groupe('Ouverture des sections').querySelectorAll('input[type="radio"]')].map((i) => (i as HTMLInputElement).value)
    expect(valeurs).toEqual([...SECTIONS_OUVERTES])
    expect(radio('Au choix du visiteur').checked).toBe(true)
    for (const v of SECTIONS_OUVERTES) expect(screen.getByText(L.ouverture.options[v].aide)).toBeTruthy()
  })

  it('« Toujours toutes » retire la section ouverte à l’arrivée ; revenir la retrouve, valeur intacte', () => {
    render(<Carte presentation={presentationLaterale()} sectionInitiale="sec-bbbbbb" />)
    expect(choix().value).toBe('sec-bbbbbb')
    const toutes = radio('Toujours toutes')
    toutes.focus()
    fireEvent.click(toutes)
    expect(screen.queryByRole('combobox')).toBeNull()
    expect(document.activeElement).toBe(toutes)
    fireEvent.click(radio('Toujours une à la fois'))
    expect(choix().value).toBe('sec-bbbbbb')
  })
})

describe('backlog-bandeau-6, AC6 : la section ouverte à l’arrivée', () => {
  it('« Première section qui a des données » puis les sections, dans l’ordre, titre rogné ou « Section sans titre »', () => {
    render(
      <Carte
        presentation={presentationLaterale()}
        sections={[
          { id: 'sec-aaaaaa', titre: '  Espèces ' },
          { id: 'sec-bbbbbb', titre: '   ' },
        ]}
      />,
    )
    const options = [...choix().options].map((o) => [o.value, o.textContent])
    expect(options).toEqual([
      ['', 'Première section qui a des données'],
      ['sec-aaaaaa', 'Espèces'],
      ['sec-bbbbbb', 'Section sans titre'],
    ])
    expect(choix().value).toBe('')
    const aide = document.getElementById(choix().getAttribute('aria-describedby') ?? '')
    expect(aide?.textContent).toBe(L.sectionInitiale.aide)
  })

  it('choisir une section la rend, « Première section… » rend l’absence (`null`)', () => {
    const onChange = vi.fn()
    render(<Carte presentation={presentationLaterale()} onChange={onChange} sectionInitiale="sec-aaaaaa" />)
    fireEvent.change(choix(), { target: { value: 'sec-bbbbbb' } })
    expect(onChange).toHaveBeenLastCalledWith('section_initiale', 'sec-bbbbbb')
    fireEvent.change(choix(), { target: { value: '' } })
    expect(onChange).toHaveBeenLastCalledWith('section_initiale', null)
  })

  it('une seule section : les réglages restent, une ligne dit qu’ils comptent dès la deuxième', () => {
    const { rerender } = render(<Carte presentation={presentationLaterale()} sections={[SECTIONS[0]]} />)
    expect(screen.getByText(L.uneSeuleSection)).toBeTruthy()
    expect(groupe('Ouverture des sections')).toBeTruthy()
    rerender(<Carte presentation={presentationLaterale()} sections={SECTIONS} />)
    expect(screen.queryByText(L.uneSeuleSection)).toBeNull()
  })
})

describe('backlog-bandeau-6, AC9 : monde illisible', () => {
  it('disposition, ouverture et section initiale en lecture seule', () => {
    render(<Carte lectureSeule presentation={presentationLaterale()} />)
    expect((screen.getByTestId('affichage-sections-reglages') as HTMLFieldSetElement).disabled).toBe(true)
    expect(radio('Bandeau latéral').checked).toBe(true)
    expect(choix().matches(':disabled')).toBe(true)
  })
})
