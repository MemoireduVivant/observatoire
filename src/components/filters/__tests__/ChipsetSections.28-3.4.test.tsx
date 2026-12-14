// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * La primitive de groupement du chipset « Statistiques » — story 28-3.4 (T2, AC1-AC5, AC8-AC10, AC13).
 *
 * ⚠️ **Le test qui compte le plus est un test NÉGATIF** : « aucune case ne disparaît ». Le
 * groupement est le geste où l'on perd des cases sans bruit — un `filter(k => sectionOf(k) !==
 * null)` est la ligne la plus naturelle du monde ici, et elle retire au visiteur la case du
 * bandeau de chiffres clés, son seul contrôle sur lui. Rien ne casse, rien ne rougit : la case
 * n'est simplement plus là.
 */
import React from 'react'
import { render, screen, fireEvent, within, act } from '@testing-library/react'
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import ChipsetSections, {
  grouperLesCases,
  repartirCases,
  LIBELLE_HORS_SECTION,
  type CaseChipset,
} from '../ChipsetSections'
import { SECTION_LABELS } from '@/lib/charts/sections'
import { DISPOSITIF_PROPOSE } from '@/test/dispositifFixture'
import { segmenterLayout } from '@/lib/charts/composerAffichage'

/** Story `backlog-sommaire-11a` : les groupes viennent des segments du layout, ici le layout proposé. */
const SEGMENTS_PROPOSES = segmenterLayout<string>(DISPOSITIF_PROPOSE.blocs)

/** Poser une ancre de section réelle dans le document (le prédicat de D7 lit le DOM). */
function poserAncre(section: string) {
  const el = document.createElement('div')
  el.setAttribute('data-section', section)
  document.body.appendChild(el)
  return el
}

const c = (key: string, label: string): CaseChipset => ({ key, label })

/** Un jeu qui GROUPE : 4 groupes, 12 cases groupables (12 ≥ 2 × 4). */
const ACTIFS_GROUPANTS: CaseChipset[] = [
  c('kpiCards', 'Chiffres clés'),
  c('groupes', 'Groupes taxonomiques'),
  c('pieGroupes', 'Répartition groupes (Pie)'),
  c('phenologie', 'Phénologie mensuelle'),
  c('evolutionGroupes', 'Évolution des groupes'),
]
const INACTIFS_GROUPANTS: CaseChipset[] = [
  c('treeTaxo', 'Arbre du vivant'),
  c('topEspeces', 'Top espèces'),
  c('sunburstTaxo', 'Hiérarchie taxonomique'),
  c('calendarObs', "Calendrier d'observations"),
  c('observationsAnnuelles', 'Observations par année'),
  c('decouvertesAnnuelles', 'Rythme de découverte'),
  c('listesRouges', 'Statuts listes rouges'),
  c('waffleStatuts', 'Statuts de conservation'),
]

beforeEach(() => {
  document.body.innerHTML = ''
})
afterEach(() => {
  vi.restoreAllMocks()
})

describe('D10 — le prédicat de groupement, mesuré et sans nom de surface', () => {
  it('les six profils MESURÉS du 2026-09-07 tombent du bon côté', () => {
    // fiche espèce : 7 cases groupables, 4 groupes, 2 singletons ⇒ à plat.
    expect(grouperLesCases(7, 4), 'fiche espèce : 7 < 8').toBe(false)
    // fiche taxon supra et territoire ⇒ groupé.
    expect(grouperLesCases(21, 6), 'taxon famille').toBe(true)
    expect(grouperLesCases(25, 6), 'taxon classe').toBe(true)
    expect(grouperLesCases(30, 6), 'taxon règne').toBe(true)
    expect(grouperLesCases(34, 6), 'territoire').toBe(true)
  })

  it('un accordéon à UN membre n’est pas un accordéon (doctrine `isCouchesPanelVisible`)', () => {
    expect(grouperLesCases(9, 1), 'un seul groupe, si gros soit-il').toBe(false)
    expect(grouperLesCases(0, 0)).toBe(false)
  })

  it('la frontière est à la MOYENNE de deux cases par groupe, exactement', () => {
    expect(grouperLesCases(4, 2)).toBe(true)
    expect(grouperLesCases(3, 2)).toBe(false)
  })
})

describe('AC13 (négatif) — AUCUNE case ne disparaît, dans aucun des deux modes', () => {
  it.each([
    ['groupé', ACTIFS_GROUPANTS, INACTIFS_GROUPANTS],
    ['à plat', [c('kpiCards', 'Chiffres clés'), c('phenologie', 'Phéno')], [c('cartePointages', 'Carte')]],
  ])('mode %s : autant de cases rendues que de cases fournies', (_mode, actifs, inactifs) => {
    render(
      <ChipsetSections
        segments={SEGMENTS_PROPOSES}
        groupementAutorise
        actifs={actifs}
        inactifs={inactifs}
        onRetirer={vi.fn()}
        onAfficher={vi.fn()}
        groupesOuvertsParDefaut
      />,
    )
    const rendues =
      screen.queryAllByTestId('chipset-case-active').length +
      screen.queryAllByTestId('chipset-case-inactive').length
    expect(
      rendues,
      'c’est la preuve MÉCANIQUE que ni le groupement, ni le filtre de section, ni la rangée ' +
        'de tête n’ont évaporé quoi que ce soit.',
    ).toBe(actifs.length + inactifs.length)
  })

  it('AC3 — `kpiCards` est rendue HORS groupe, en tête, et jamais perdue', () => {
    render(
      <ChipsetSections
        segments={SEGMENTS_PROPOSES}
        groupementAutorise
        actifs={ACTIFS_GROUPANTS}
        inactifs={INACTIFS_GROUPANTS}
        onRetirer={vi.fn()}
        onAfficher={vi.fn()}
        groupesOuvertsParDefaut
      />,
    )
    const tete = screen.getByTestId('chipset-tete')
    expect(within(tete).getByText('Chiffres clés')).toBeInTheDocument()
    // …et elle n'est PAS dans un groupe : aucun `filter-group` ne la porte.
    for (const g of screen.getAllByTestId('filter-group')) {
      expect(within(g).queryByText('Chiffres clés')).toBeNull()
    }
  })

  it('D2 — rangée de tête VIDE ⇒ pas de rangée du tout, jamais un titre suivi de rien', () => {
    // Le cas est ATTEIGNABLE : `fiche.kpi` sort du chipset quand le bandeau est épinglé.
    render(
      <ChipsetSections
        segments={SEGMENTS_PROPOSES}
        groupementAutorise
        actifs={[c('groupes', 'Groupes')]}
        inactifs={[c('phenologie', 'Phéno')]}
        onRetirer={vi.fn()}
        onAfficher={vi.fn()}
        groupesOuvertsParDefaut
      />,
    )
    expect(screen.queryByTestId('chipset-tete')).toBeNull()
  })

  it('AC4 — une clé INCONNUE est rendue dans un groupe nommé, jamais évaporée', () => {
    // ⚠️ Clé FABRIQUÉE : aucune des trois surfaces n'en produit (mesuré T0.2). Le cas naît d'un
    // registre modifié ou d'une clé d'URL — et `sectionOf` rend `null` pour elle comme pour le
    // bandeau KPI. Seul `CLES_HORS_SOMMAIRE` les sépare.
    render(
      <ChipsetSections
        segments={SEGMENTS_PROPOSES}
        groupementAutorise
        actifs={[...ACTIFS_GROUPANTS, c('venuDuFutur', 'Visu du futur')]}
        inactifs={INACTIFS_GROUPANTS}
        onRetirer={vi.fn()}
        onAfficher={vi.fn()}
        groupesOuvertsParDefaut
      />,
    )
    const autres = screen
      .getAllByTestId('filter-group')
      .find((g) => within(g).queryByText(LIBELLE_HORS_SECTION) !== null)
    expect(autres, 'le groupe de repli doit exister dès qu’une clé inconnue est rendue').toBeDefined()
    expect(within(autres!).getByText('Visu du futur')).toBeInTheDocument()
    // ⛔ Et surtout PAS dans la rangée de tête : une clé inconnue n'est pas un bandeau KPI.
    expect(within(screen.getByTestId('chipset-tete')).queryByText('Visu du futur')).toBeNull()
  })
})

describe('AC1 / AC2 — groupes, ordre, libellés et comptes', () => {
  it('les groupes suivent `SECTION_ORDER` et portent les libellés de `SECTION_LABELS`', () => {
    render(
      <ChipsetSections
        segments={SEGMENTS_PROPOSES}
        groupementAutorise
        actifs={ACTIFS_GROUPANTS}
        inactifs={INACTIFS_GROUPANTS}
        onRetirer={vi.fn()}
        onAfficher={vi.fn()}
        groupesOuvertsParDefaut
      />,
    )
    const titres = screen.getAllByTestId('filter-group').map((g) => g.querySelector('h3')?.textContent ?? '')
    // `taxonomie` avant `phenologie` avant `conservation` avant `temporel` — l'ordre canonique.
    expect(titres[0]).toContain(SECTION_LABELS.taxonomie)
    expect(titres[1]).toContain(SECTION_LABELS.phenologie)
    expect(titres[2]).toContain(SECTION_LABELS.conservation)
    expect(titres[3]).toContain(SECTION_LABELS.temporel)
  })

  it('AC2 — chaque en-tête annonce « N affichés sur M » et affiche « N/M »', () => {
    render(
      <ChipsetSections
        segments={SEGMENTS_PROPOSES}
        groupementAutorise
        actifs={ACTIFS_GROUPANTS}
        inactifs={INACTIFS_GROUPANTS}
        onRetirer={vi.fn()}
        onAfficher={vi.fn()}
        groupesOuvertsParDefaut
      />,
    )
    const taxo = screen
      .getAllByTestId('filter-group')
      .find((g) => within(g).queryByText(SECTION_LABELS.taxonomie) !== null)!
    // 2 actives (`groupes`, `pieGroupes`) sur 5 (+ `treeTaxo`, `topEspeces`, `sunburstTaxo`).
    // ⚠️ Le ratio est cherché DANS L'EN-TÊTE : c'est le seul endroit du panneau qui en porte un.
    expect(within(taxo.querySelector('h3')!).getByText('2/5')).toBeInTheDocument()
    expect(
      within(taxo).getByText('2 affichés sur 5'),
      'un ratio nu est imprononçable : la phrase entière doit exister pour le lecteur d’écran.',
    ).toBeInTheDocument()
  })

  it('AC2 — l’en-tête porte `aria-expanded`/`aria-controls`, et le repli DÉMONTE son contenu', () => {
    render(
      <ChipsetSections
        segments={SEGMENTS_PROPOSES}
        groupementAutorise
        actifs={ACTIFS_GROUPANTS}
        inactifs={INACTIFS_GROUPANTS}
        onRetirer={vi.fn()}
        onAfficher={vi.fn()}
        groupesOuvertsParDefaut
      />,
    )
    const entete = screen.getByRole('button', { expanded: true, name: new RegExp(SECTION_LABELS.taxonomie) })
    expect(entete.getAttribute('aria-controls')).toBeTruthy()
    expect(screen.getByText('Groupes taxonomiques')).toBeInTheDocument()

    fireEvent.click(entete)

    expect(entete.getAttribute('aria-expanded')).toBe('false')
    expect(
      screen.queryByText('Groupes taxonomiques'),
      'un contrôle laissé monté sous `hidden` reste atteignable par la recherche du navigateur.',
    ).toBeNull()
  })

  it('AC8 — `groupesOuvertsParDefaut={false}` rend TOUS les groupes repliés (la feuille EST l’état replié)', () => {
    render(
      <ChipsetSections
        segments={SEGMENTS_PROPOSES}
        groupementAutorise
        actifs={ACTIFS_GROUPANTS}
        inactifs={INACTIFS_GROUPANTS}
        onRetirer={vi.fn()}
        onAfficher={vi.fn()}
        groupesOuvertsParDefaut={false}
      />,
    )
    expect(screen.queryAllByRole('button', { expanded: true })).toHaveLength(0)
    expect(screen.queryAllByTestId('chipset-case-inactive')).toHaveLength(0)
    // La rangée de tête, elle, reste rendue : elle n'est pas un groupe.
    expect(screen.getByTestId('chipset-tete')).toBeInTheDocument()
  })
})

describe('AC5 — l’indicateur de position, sur les cases ACTIVES seulement', () => {
  it('porte `n/N` sur le total des cases affichées, et rien sur les inactives', () => {
    render(
      <ChipsetSections
        segments={SEGMENTS_PROPOSES}
        groupementAutorise
        actifs={ACTIFS_GROUPANTS}
        inactifs={INACTIFS_GROUPANTS}
        onRetirer={vi.fn()}
        onAfficher={vi.fn()}
        groupesOuvertsParDefaut
      />,
    )
    // `groupes` est la 2ᵉ case active sur 5 (l'ordre de `statsOrder`, pas celui des groupes).
    const casGroupes = screen.getAllByTestId('chipset-case-active').find((n) => n.dataset.cle === 'groupes')!
    // ⛔ Le RANG est peint seul, jamais « 2/5 » : l'en-tête de groupe porte déjà un ratio, et
    // deux ratios de sens différents côte à côte sont illisibles. Le dénominateur est annoncé.
    expect(within(casGroupes).getByText('2')).toBeInTheDocument()
    expect(within(casGroupes).getByText(/position 2 sur 5/)).toBeInTheDocument()
    expect(casGroupes.textContent).not.toContain('2/5')

    for (const inactive of screen.getAllByTestId('chipset-case-inactive')) {
      expect(inactive.textContent, 'aucune case INACTIVE ne porte de position').not.toMatch(/position/)
    }
  })

  it('le dénominateur est le nombre de cases AFFICHÉES — jamais la taille d’un registre', () => {
    render(
      <ChipsetSections
        segments={SEGMENTS_PROPOSES}
        groupementAutorise
        actifs={[c('kpiCards', 'KPI'), c('groupes', 'G')]}
        inactifs={[c('topEspeces', 'E')]}
        onRetirer={vi.fn()}
        onAfficher={vi.fn()}
        groupesOuvertsParDefaut
      />,
    )
    expect(screen.getAllByText(/position \d+ sur 2/)).toHaveLength(2)
  })
})

describe('AC9 / AC10 / D7 / D8 — le saut', () => {
  it('n’est PROPOSÉ que pour une section réellement ancrée dans le DOM', () => {
    poserAncre('taxonomie')
    render(
      <ChipsetSections
        segments={SEGMENTS_PROPOSES}
        groupementAutorise
        actifs={ACTIFS_GROUPANTS}
        inactifs={INACTIFS_GROUPANTS}
        onRetirer={vi.fn()}
        onAfficher={vi.fn()}
        groupesOuvertsParDefaut
      />,
    )
    const cibles = screen.getAllByTestId('chipset-saut').map((b) => b.dataset.sectionCible)
    expect(cibles, 'seule `taxonomie` a une ancre').toEqual(['taxonomie'])
  })

  it('⛔ une ancre qui arrive APRÈS le montage est VUE — le balayage est rejoué', async () => {
    vi.useFakeTimers()
    try {
      // Rien dans le DOM au montage : c'est l'état RÉEL de la page territoire, dont le seul
      // émetteur d'ancres (`ZoneDashboards`) est monté par `dynamic({ ssr: false })`.
      render(
        <ChipsetSections
          segments={SEGMENTS_PROPOSES}
          groupementAutorise
          actifs={ACTIFS_GROUPANTS}
          inactifs={INACTIFS_GROUPANTS}
          onRetirer={vi.fn()}
          onAfficher={vi.fn()}
          groupesOuvertsParDefaut
        />,
      )
      expect(
        screen.queryAllByTestId('chipset-saut'),
        'au montage, aucune ancre n’existe encore — donc aucun saut.',
      ).toHaveLength(0)

      // La grille paresseuse se monte : les ancres apparaissent, SANS re-rendre le chipset
      // (composants frères). Un balayage unique ne les verrait jamais.
      poserAncre('taxonomie')
      await act(async () => {
        await vi.advanceTimersByTimeAsync(5_000)
      })

      const cibles = screen.getAllByTestId('chipset-saut').map((b) => b.dataset.sectionCible)
      expect(
        cibles,
        '⛔ défaut mesuré le 2026-09-07 : le balayage ne tournait qu’une fois, donc AUCUN saut ' +
          'n’était jamais rendu sur la surface territoire. Échec entièrement silencieux.',
      ).toEqual(['taxonomie'])
    } finally {
      vi.useRealTimers()
    }
  })

  it('la série de re-balayages s’ARRÊTE dès que toutes les sections sont ancrées', async () => {
    vi.useFakeTimers()
    try {
      poserAncre('taxonomie')
      poserAncre('phenologie')
      render(
        <ChipsetSections
          segments={SEGMENTS_PROPOSES}
          groupementAutorise
          actifs={ACTIFS_GROUPANTS}
          inactifs={INACTIFS_GROUPANTS}
          onRetirer={vi.fn()}
          onAfficher={vi.fn()}
          groupesOuvertsParDefaut
        />,
      )
      // Les 4 groupes ne sont pas tous ancrés : la série continue et doit rester BORNÉE.
      await act(async () => {
        await vi.advanceTimersByTimeAsync(30_000)
      })
      expect(
        vi.getTimerCount(),
        'passé le dernier délai, plus AUCUN minuteur ne doit rester armé : le coût est ' +
          'transitoire et plafonné, jamais un observateur permanent.',
      ).toBe(0)
    } finally {
      vi.useRealTimers()
    }
  })

  it('AUCUN saut sur une page sans ancre — le cas MESURÉ de la comparaison (T0.3)', () => {
    render(
      <ChipsetSections
        segments={SEGMENTS_PROPOSES}
        groupementAutorise
        actifs={ACTIFS_GROUPANTS}
        inactifs={INACTIFS_GROUPANTS}
        onRetirer={vi.fn()}
        onAfficher={vi.fn()}
        groupesOuvertsParDefaut
      />,
    )
    expect(
      screen.queryAllByTestId('chipset-saut'),
      'un en-tête qui propose « aller à cette section » sans rien faire est pire que pas d’affordance.',
    ).toHaveLength(0)
  })

  it('D8 — le saut est un contrôle DISTINCT : il ne déplie ni ne replie le groupe', () => {
    const ancre = poserAncre('taxonomie')
    ancre.scrollIntoView = vi.fn()
    render(
      <ChipsetSections
        segments={SEGMENTS_PROPOSES}
        groupementAutorise
        actifs={ACTIFS_GROUPANTS}
        inactifs={INACTIFS_GROUPANTS}
        onRetirer={vi.fn()}
        onAfficher={vi.fn()}
        groupesOuvertsParDefaut
      />,
    )
    // ⚠️ Ciblage par `expanded` : « Aller à la section Espèces » contient lui aussi le libellé.
    const entete = screen.getByRole('button', { expanded: true, name: new RegExp(SECTION_LABELS.taxonomie) })
    fireEvent.click(screen.getByRole('button', { name: `Aller à la section ${SECTION_LABELS.taxonomie}` }))
    expect(
      entete.getAttribute('aria-expanded'),
      'un contrôle qui déplie ET défile est une double action que rien n’annonce.',
    ).toBe('true')
    expect(ancre.scrollIntoView).toHaveBeenCalledTimes(1)
  })

  it('AC10 — `onAvantSaut` est appelé AVANT le défilement (la feuille se ferme d’abord)', () => {
    const ancre = poserAncre('phenologie')
    const ordre: string[] = []
    ancre.scrollIntoView = vi.fn(() => {
      ordre.push('saut')
    })
    render(
      <ChipsetSections
        segments={SEGMENTS_PROPOSES}
        groupementAutorise
        actifs={ACTIFS_GROUPANTS}
        inactifs={INACTIFS_GROUPANTS}
        onRetirer={vi.fn()}
        onAfficher={vi.fn()}
        groupesOuvertsParDefaut
        onAvantSaut={() => ordre.push('fermeture')}
      />,
    )
    fireEvent.click(screen.getByRole('button', { name: `Aller à la section ${SECTION_LABELS.phenologie}` }))
    expect(
      ordre,
      'sauter derrière un panneau plein écran opaque ne montre rien (patron `SectionTOC.choisir`).',
    ).toEqual(['fermeture', 'saut'])
  })
})

describe('les cases restent des cases — contrat ARIA verrouillé par 26 suites', () => {
  it('« Retirer … » et « Afficher … », avec le repli sur un libellé vide', () => {
    const onRetirer = vi.fn()
    const onAfficher = vi.fn()
    render(
      <ChipsetSections
        segments={SEGMENTS_PROPOSES}
        groupementAutorise
        actifs={[c('groupes', 'Groupes taxonomiques'), c('pieGroupes', '')]}
        inactifs={[c('topEspeces', 'Espèces du territoire')]}
        onRetirer={onRetirer}
        onAfficher={onAfficher}
        groupesOuvertsParDefaut
      />,
    )
    fireEvent.click(screen.getByRole('button', { name: 'Retirer Groupes taxonomiques' }))
    expect(onRetirer).toHaveBeenCalledWith('groupes')
    fireEvent.click(screen.getByRole('button', { name: 'Afficher Espèces du territoire' }))
    expect(onAfficher).toHaveBeenCalledWith('topEspeces')
    expect(
      screen.getByRole('button', { name: 'Retirer cette statistique' }),
      'un tenant peut enregistrer un libellé vide : « Retirer  » est imprononçable.',
    ).toBeInTheDocument()
  })

  it('AC14 — « Tout effacer » du chipset porte un nom DISTINCT de celui des filtres', () => {
    const onToutEffacer = vi.fn()
    render(
      <ChipsetSections
        segments={SEGMENTS_PROPOSES}
        groupementAutorise
        actifs={[c('groupes', 'G')]}
        inactifs={[]}
        onRetirer={vi.fn()}
        onAfficher={vi.fn()}
        groupesOuvertsParDefaut
        onToutEffacer={onToutEffacer}
      />,
    )
    const bouton = screen.getByRole('button', { name: 'Tout effacer les statistiques' })
    expect(bouton.textContent, 'le nom accessible CONTIENT le libellé visible (WCAG 2.5.3)').toBe('Tout effacer')
    fireEvent.click(bouton)
    expect(onToutEffacer).toHaveBeenCalled()
  })

  it('sans case active, pas de « Tout effacer » — on n’efface pas ce qui n’existe pas', () => {
    render(
      <ChipsetSections
        segments={SEGMENTS_PROPOSES}
        groupementAutorise
        actifs={[]}
        inactifs={[c('groupes', 'G')]}
        onRetirer={vi.fn()}
        onAfficher={vi.fn()}
        groupesOuvertsParDefaut
        onToutEffacer={vi.fn()}
      />,
    )
    expect(screen.queryByRole('button', { name: /Tout effacer/ })).toBeNull()
  })
})

describe('D9 — à plat, l’ordre est celui d’AVANT le groupement', () => {
  it('les cases suivent l’ordre d’affichage, PAS l’ordre des sections', () => {
    // ⚠️ Défaut trouvé au GATE VISUEL (AC16), et par lui seul : le rendu à plat repassait par
    // les groupes, donc la fiche espèce affichait les positions « 1, 3, 4, 7, 2, 5, 6, 8 » —
    // des numéros en désordre apparent, sans le moindre en-tête pour expliquer l'ordre qui les
    // produit. Tous les tests de comptage étaient verts.
    render(
      <ChipsetSections
        segments={SEGMENTS_PROPOSES}
        groupementAutorise
        /* `phenologie` (Saisons) avant `groupes` (Espèces) : l'ordre de clic du visiteur
           CONTREDIT ici l'ordre canonique des sections. C'est tout l'objet du test. */
        actifs={[c('kpiCards', 'KPI'), c('phenologie', 'Phéno'), c('groupes', 'Groupes')]}
        inactifs={[c('cartePointages', 'Carte')]}
        onRetirer={vi.fn()}
        onAfficher={vi.fn()}
        groupesOuvertsParDefaut
      />,
    )
    expect(screen.getByTestId('chipset-sections').dataset.groupe, '3 cases / 3 groupes ⇒ à plat').toBe('non')
    const ordre = [
      ...screen.queryAllByTestId('chipset-case-active'),
      ...screen.queryAllByTestId('chipset-case-inactive'),
    ]
      .map((n) => n.dataset.cle)
    expect(
      ordre,
      'là où le groupement ne s’applique pas, RIEN ne doit changer par rapport à avant la story.',
    ).toEqual(['kpiCards', 'phenologie', 'groupes', 'cartePointages'])
  })

  it('…et la case de tête n’est jamais rendue DEUX fois', () => {
    render(
      <ChipsetSections
        segments={SEGMENTS_PROPOSES}
        groupementAutorise
        actifs={[c('kpiCards', 'KPI'), c('phenologie', 'Phéno')]}
        inactifs={[c('cartePointages', 'Carte')]}
        onRetirer={vi.fn()}
        onAfficher={vi.fn()}
        groupesOuvertsParDefaut
      />,
    )
    expect(screen.getAllByText('KPI')).toHaveLength(1)
  })

  it('…et elle coule dans la MÊME rangée que les autres, jamais seule sur sa ligne', () => {
    // ⚠️ Défaut vu le 2026-10-14 sur la fiche espèce (à plat par son PROFIL, sans prop) : la case
    // KPI avait sa propre rangée `flex-wrap`, donc sa propre ligne, sans en-tête pour la justifier.
    // jsdom ne mesure aucune ligne : le contrat porte sur le conteneur commun.
    render(
      <ChipsetSections
        segments={SEGMENTS_PROPOSES}
        groupementAutorise
        actifs={[c('kpiCards', 'KPI'), c('phenologie', 'Phéno')]}
        inactifs={[c('cartePointages', 'Carte')]}
        onRetirer={vi.fn()}
        onAfficher={vi.fn()}
        groupesOuvertsParDefaut
      />,
    )
    expect(screen.getByTestId('chipset-sections').dataset.groupe).toBe('non')
    expect(screen.queryByTestId('chipset-tete'), 'à plat, aucune rangée de tête').toBeNull()
    const cases = [
      ...screen.getAllByTestId('chipset-case-active'),
      ...screen.getAllByTestId('chipset-case-inactive'),
    ]
    const rangee = cases[0].parentElement
    for (const n of cases) expect(n.parentElement, n.dataset.cle).toBe(rangee)
  })

  it('…et elle garde SON rang : KPI placé plus loin, ou décoché', () => {
    // ⛔ La fondre EN TÊTE de la rangée plate peignait « 2, 1, 3 » pour `?stats=phenologie,
    // kpiCards,groupes`, et une case grise avant les colorées quand le KPI est décoché.
    const { unmount } = render(
      <ChipsetSections
        segments={SEGMENTS_PROPOSES}
        groupementAutorise
        actifs={[c('phenologie', 'Phéno'), c('kpiCards', 'KPI'), c('groupes', 'Groupes')]}
        inactifs={[]}
        onRetirer={vi.fn()}
        onAfficher={vi.fn()}
        groupesOuvertsParDefaut
      />,
    )
    expect(screen.getAllByTestId('chipset-case-active').map((n) => n.dataset.cle)).toEqual([
      'phenologie',
      'kpiCards',
      'groupes',
    ])
    unmount()

    render(
      <ChipsetSections
        segments={SEGMENTS_PROPOSES}
        groupementAutorise
        actifs={[c('phenologie', 'Phéno')]}
        inactifs={[c('kpiCards', 'KPI'), c('cartePointages', 'Carte')]}
        onRetirer={vi.fn()}
        onAfficher={vi.fn()}
        groupesOuvertsParDefaut
      />,
    )
    const ordre = Array.from(document.querySelectorAll('[data-cle]')).map((n) => n.getAttribute('data-cle'))
    expect(ordre, 'les actives d’abord, la case KPI décochée parmi les inactives').toEqual([
      'phenologie',
      'kpiCards',
      'cartePointages',
    ])
  })

  it('GROUPÉ, la rangée de tête reste une ligne à part, avec son liseré', () => {
    // ⚠️ Le négatif du correctif du 2026-10-14 : c'est le mode PLAT qui perd sa rangée de tête,
    // jamais le mode groupé, où des groupes titrés la suivent.
    render(
      <ChipsetSections
        segments={SEGMENTS_PROPOSES}
        groupementAutorise
        actifs={ACTIFS_GROUPANTS}
        inactifs={INACTIFS_GROUPANTS}
        onRetirer={vi.fn()}
        onAfficher={vi.fn()}
        groupesOuvertsParDefaut
      />,
    )
    expect(screen.getByTestId('chipset-sections').dataset.groupe).toBe('oui')
    const tete = screen.getByTestId('chipset-tete')
    expect(tete.className).toContain('border-b')
    expect(within(tete).getAllByTestId('chipset-case-active').map((n) => n.dataset.cle)).toEqual([
      'kpiCards',
    ])
  })
})

describe('D9 — la répartition ne réordonne RIEN', () => {
  it('story backlog-sommaire-11a : les groupes suivent l’ordre et les titres du LAYOUT reçu, jamais ceux de sections.ts', () => {
    const segments = [
      { id: 'sec-bbbbbb', section: { titre: 'Mes saisons' }, membres: ['phenologie'] },
      { id: 'racine:kpiCards', section: null, membres: ['kpiCards', 'groupes'] },
      { id: 'sec-aaaaaa', section: { titre: 'Ce qui vit ici' }, membres: ['topEspeces', 'pieGroupes'] },
    ]
    const { tete, groupes } = repartirCases(
      [c('pieGroupes', 'P'), c('groupes', 'G'), c('kpiCards', 'K')],
      [c('phenologie', 'Ph'), c('topEspeces', 'E'), c('venuDuFutur', 'F')],
      segments,
    )
    // Stats de racine et bandeau KPI en rangée de tête (R4-7) ; hors layout dans « Autres ».
    expect(tete.map((x) => x.key)).toEqual(['groupes', 'kpiCards'])
    expect(groupes.map((g) => [g.cle, g.libelle])).toEqual([
      ['sec-bbbbbb', 'Mes saisons'],
      ['sec-aaaaaa', 'Ce qui vit ici'],
      ['@autres', 'Autres'],
    ])
    expect(groupes[1].cases.map((x) => x.key)).toEqual(['pieGroupes', 'topEspeces'])
  })


  it('actives dans l’ordre d’affichage, puis inactives dans l’ordre du registre', () => {
    const { groupes } = repartirCases(
      [c('pieGroupes', 'P'), c('groupes', 'G')],
      [c('topEspeces', 'E'), c('sunburstTaxo', 'S')],
      SEGMENTS_PROPOSES,
    )
    const taxo = groupes.find((g) => g.cle === 'taxonomie')!
    expect(taxo.cases.map((x) => x.key)).toEqual(['pieGroupes', 'groupes', 'topEspeces', 'sunburstTaxo'])
    expect(taxo.nbActives).toBe(2)
  })
})

/**
 * ⛔ **`ancrees` était GELÉ dès la série de délais épuisée, et il mentait DANS LES DEUX SENS**
 * (revue adverse du 2026-09-12, les deux pannes reproduites par sonde avant correction).
 *
 * Les deux dépendances de l'effet étaient invariantes sous un geste de chipset — une case ne
 * change pas de section en étant cochée —, si bien qu'après 6,25 s plus rien ne relisait le DOM.
 * Le remède est celui que le dépôt applique déjà au sommaire : une RÉVISION de composition
 * fournie par ce que la page rend (`TerritoirePageClient.tsx` en passe une à `SectionTOC`,
 * posée pour cette raison exacte).
 */
describe('28-3.4 (revue) — l’ensemble des ancres suit la composition, dans les deux sens', () => {
  const rendre = (actifs: CaseChipset[], inactifs: CaseChipset[]) => (
    <ChipsetSections
      segments={SEGMENTS_PROPOSES}
      groupementAutorise
      actifs={actifs}
      inactifs={inactifs}
      onRetirer={vi.fn()}
      onAfficher={vi.fn()}
      groupesOuvertsParDefaut
    />
  )

  it('une ancre qui DISPARAÎT retire son bouton — jamais une affordance inerte (D7)', async () => {
    vi.useFakeTimers()
    try {
      const ancre = poserAncre('taxonomie')
      const { rerender } = render(rendre(ACTIFS_GROUPANTS, INACTIFS_GROUPANTS))
      await vi.advanceTimersByTimeAsync(10_000) // la série est épuisée
      expect(screen.getAllByTestId('chipset-saut')).toHaveLength(1)

      // Le visiteur décoche la dernière case de la section : son ancre quitte le DOM. C'est le
      // cas NOMINAL de `listeEspeces` (seul émetteur de l'ancre `liste`) et de `cartePointages`.
      ancre.remove()
      const [premier, ...reste] = ACTIFS_GROUPANTS
      rerender(rendre(reste, [...INACTIFS_GROUPANTS, premier]))
      await vi.advanceTimersByTimeAsync(10_000)

      expect(
        screen.queryAllByTestId('chipset-saut'),
        '⛔ le bouton restait rendu et son clic ne faisait RIEN — et en feuille il refermait ' +
          'd’abord le panneau : le visiteur perdait la feuille SANS obtenir de défilement.',
      ).toHaveLength(0)
    } finally {
      vi.useRealTimers()
    }
  })

  it('une ancre qui ARRIVE après la série est vue dès le geste suivant du visiteur', async () => {
    vi.useFakeTimers()
    try {
      const { rerender } = render(rendre(ACTIFS_GROUPANTS, INACTIFS_GROUPANTS))
      await vi.advanceTimersByTimeAsync(10_000) // plus aucun balayage planifié
      expect(screen.queryAllByTestId('chipset-saut')).toHaveLength(0)

      // Recocher une case dont la section n'avait aucune ancre est un geste NOMINAL du chipset,
      // pas la pathologie d'une page lente que le plafond de la série assume.
      poserAncre('taxonomie')
      const [premier, ...reste] = INACTIFS_GROUPANTS
      rerender(rendre([...ACTIFS_GROUPANTS, premier], reste))
      await vi.advanceTimersByTimeAsync(5_000)

      expect(
        screen.getAllByTestId('chipset-saut').map((b) => b.dataset.sectionCible),
        'sans révision de composition, la section restait sans saut jusqu’au prochain MONTAGE ' +
          'du chipset — une récupération que rien n’indique au visiteur.',
      ).toEqual(['taxonomie'])
    } finally {
      vi.useRealTimers()
    }
  })
})
