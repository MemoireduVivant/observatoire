// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story `backlog-statuts-s4` (T5) — rendu du bloc « Répartition Liste rouge ».
 *
 * Le MODÈLE est testé ailleurs (`src/lib/__tests__/statutsRepartition.test.ts`) : ici on ne
 * vérifie que ce que le composant est seul à porter — les libellés, les affordances, les
 * quatre portes de sortie et le fait qu'aucune pastille ne porte de sens à elle seule.
 */
import { describe, it, expect, vi } from 'vitest'
import { render, screen, fireEvent, within } from '@testing-library/react'
import BlocRepartitionLr from '../sections/BlocRepartitionLr'
import { construireRepartitionLr } from '@/lib/statutsRepartition'
import type { TaxonStatutCubeEspece } from '@/types/fiche-taxon'
import { CIBLE_TACTILE_ISOLEE } from '@/lib/responsive/touchTargets'

function esp(cd_ref: string, lrCode: string | null): TaxonStatutCubeEspece {
  return { cd_ref, cd_ref_sp: cd_ref, group2_inpn: null, lrCode, protege: false, znieff: false, annees: [] }
}

/** 4 EN, 6 VU, 10 LC évaluées + 20 non évaluées ⇒ 20 évaluées sur 40 présentes. */
const CUBE: TaxonStatutCubeEspece[] = [
  ...Array.from({ length: 4 }, (_, i) => esp(`en${i}`, 'EN')),
  ...Array.from({ length: 6 }, (_, i) => esp(`vu${i}`, 'VU')),
  ...Array.from({ length: 10 }, (_, i) => esp(`lc${i}`, 'LC')),
  ...Array.from({ length: 20 }, (_, i) => esp(`ne${i}`, null)),
]
const REPARTITION = construireRepartitionLr(CUBE)

describe('S4/T5 — ce que le bloc dit', () => {
  it('AC3 — le dénominateur est DANS l\'objet, pas dans une infobulle', () => {
    render(<BlocRepartitionLr repartition={REPARTITION} />)
    const section = screen.getByRole('region', { name: /Répartition Liste rouge/i })
    expect(section.textContent).toMatch(/20\s*espèces? évaluées? sur\s*40\s*présentes?/)
  })

  // AC1 (question 1 du tour de synthèse). Une espèce peut porter VU sur une
  // liste et LC sur une autre : l'adjectif la rangerait dans une case qu'elle n'occupe pas.
  it('AC1 — « portant un statut VU », JAMAIS « espèces vulnérables »', () => {
    render(<BlocRepartitionLr repartition={REPARTITION} />)
    expect(screen.getByText(/portant un statut VU/)).toBeInTheDocument()
    expect(screen.queryByText(/espèces vulnérables/i)).not.toBeInTheDocument()
  })

  it('AC4 — la ligne « Non évaluées » existe MÊME À 0', () => {
    const sansTrou = construireRepartitionLr([esp('1', 'VU')])
    render(<BlocRepartitionLr repartition={sansTrou} />)
    const ligne = screen.getByText('Non évaluées').closest('li')!
    expect(within(ligne).getByText('0')).toBeInTheDocument()
  })

  // Constat revue navigateur (2026-08-05) : une ligne nue au milieu de lignes à barre se lit
  // comme un oubli. Les deux passent donc par le MÊME composant — c'est ce qui garantit
  // qu'elles ne peuvent pas diverger de style, et c'est ce que cette assertion protège.
  it('« Non évaluées » a le MÊME format que les catégories : pastille, barre, effectif, %', () => {
    render(<BlocRepartitionLr repartition={REPARTITION} />)
    const ne = screen.getByText('Non évaluées').closest('li')!
    const vu = screen.getByText('portant un statut VU').closest('li')!
    for (const ligne of [ne, vu]) {
      expect(ligne.querySelector('.font-mono')).not.toBeNull() // la pastille de code
      expect(ligne.querySelector('.rounded-full')).not.toBeNull() // la barre
      expect(ligne.textContent).toMatch(/\d+,\d %/) // le pourcentage
    }
  })

  // ⚠️ LE point sensible du bloc : deux dénominateurs cohabitent dans une même colonne. Les
  // catégories rapportent à l'ÉVALUÉ (348), « Non évaluées » aux PRÉSENTES (456) — le seul
  // rapport qui ait un sens pour elle. Une « harmonisation » sur l'évalué donnerait
  // 108/348 = 31 %, un chiffre qui ne veut rien dire. Ce test fige les deux ET la mention qui
  // nomme le second, sans laquelle l'ambiguïté serait muette.
  it('le % des non-évaluées rapporte aux PRÉSENTES (jamais à l\'évalué), et le DIT', () => {
    // 20 évaluées sur 40 présentes ⇒ 20 non évaluées = 50 % des présentes (et non 100 % de l'évalué).
    const ne = screen.queryByText('Non évaluées') ?? (render(<BlocRepartitionLr repartition={REPARTITION} />), screen.getByText('Non évaluées'))
    const ligne = ne.closest('li')!
    expect(ligne.textContent).toMatch(/50,0 %/)
    // Le dénominateur est NOMMÉ dans le texte lui-même — c'est ce que lit le visiteur ET ce que
    // lit un lecteur d'écran (la ligne ne porte volontairement pas d'`aria-label` : sur un `<li>`
    // générique, il remplacerait le contenu, dont la mention de repli).
    expect(ligne.textContent).toMatch(/sur les 40 présentes/)
  })

  it('les pourcentages sont ceux de l\'ÉVALUÉ (10 LC / 20 évaluées = 50 %, pas 25 %)', () => {
    render(<BlocRepartitionLr repartition={REPARTITION} onSelect={vi.fn()} />)
    expect(screen.getByRole('button', { name: /portant un statut LC/i }).getAttribute('aria-label')).toMatch(
      /50,0 % des espèces évaluées/,
    )
  })

  // D1 : le bloc ne montre qu'UN statut par espèce, alors que 29,2 % des taxons observés portant
  // un statut sont évalués sur plusieurs listes. Taire ce repli ferait lire « 10 LC » comme
  // « 10 espèces sans aucune évaluation défavorable ».
  // Décision revue navigateur (2026-08-05) : la mention est RATTACHÉE à la dernière ligne, entre
  // son texte et sa barre — en pied de card elle flottait comme une note détachée du tableau.
  //
  // ⛔ **Le libellé est asseré VERBATIM parce que sa première version était FAUSSE**, et fausse
  // dans le sens qui minore la menace : elle annonçait « le plus grave retenu lorsqu'une espèce
  // est évaluée sur plusieurs listes », alors qu'entre deux LISTES `classifyStatuts` tranche par
  // PORTÉE d'abord (`PRIORITE_SELECTION_PORTEE`) — une espèce `LRN LC` + `LRR EN` sort en `LC`.
  // Seul le repli sous-espèce ⇄ espèce parente retient le plus grave. Ce test est le verrou de la
  // phrase : la modifier sans relire `classifyStatuts` rougit ici. Relevé en revue adverse.
  it('D1 — la mention de repli est DANS la ligne « Non évaluées », au-dessus de sa barre', () => {
    render(<BlocRepartitionLr repartition={REPARTITION} />)
    const ne = screen.getByText('Non évaluées').closest('li')!
    const mention = within(ne).getByText(/Une seule Liste rouge par espèce/i)
    expect(mention.textContent).toBe(
      'Une seule Liste rouge par espèce : la plus proche du territoire (nationale, puis régionale, puis européenne ou mondiale), et à portée égale la plus grave. Entre une sous-espèce et son espèce, le statut le plus grave est retenu.',
    )
    // ⛔ La phrase ne doit JAMAIS re-promettre « le plus grave » pour le cas multi-listes.
    expect(mention.textContent).not.toMatch(/plus grave[^.]*plusieurs listes/i)
    // Ordre DOM : la mention précède la barre de progression de la ligne.
    const barre = ne.querySelector('.h-1\\.5')!
    expect(mention.compareDocumentPosition(barre) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
  })

  it('ordre par gravité UICN, jamais par effectif (LC est le plus nombreux et arrive DERNIER)', () => {
    render(<BlocRepartitionLr repartition={REPARTITION} />)
    const codes = screen
      .getAllByRole('listitem')
      .map((li) => li.textContent!.match(/portant un statut (\w+)/)?.[1])
      .filter(Boolean) // la ligne « Non évaluées » n'est pas une catégorie : elle n'a pas de code
    expect(codes).toEqual(['EN', 'VU', 'LC'])
  })

  it('aucun taxon présent ⇒ AUCUN bloc (jamais une card à titre et à vide)', () => {
    const { container } = render(<BlocRepartitionLr repartition={construireRepartitionLr([])} />)
    expect(container).toBeEmptyDOMElement()
  })

  // Ce cas est le POINT de la story : « 0 évaluée sur 34 présentes » n'est pas un vide, c'est
  // le résultat. Masquer le bloc ici rendrait « personne n'a évalué ce groupe » indiscernable
  // de « ce groupe va bien ».
  it('des espèces présentes mais AUCUNE évaluée ⇒ le bloc RESTE, et le dit', () => {
    const r = construireRepartitionLr([esp('1', null), esp('2', 'NE')])
    render(<BlocRepartitionLr repartition={r} />)
    expect(screen.getByText(/Aucune espèce de ce taxon n'a été évaluée/i)).toBeInTheDocument()
    expect(screen.getByRole('region', { name: /Répartition Liste rouge/i }).textContent).toMatch(
      /0\s*espèce évaluée sur\s*2\s*présentes/,
    )
  })
})

describe('S4/T5 — affordances et portes de sortie', () => {
  it('chaque catégorie est un bouton qui émet son CODE (jamais son libellé)', () => {
    const onSelect = vi.fn()
    render(<BlocRepartitionLr repartition={REPARTITION} onSelect={onSelect} />)
    fireEvent.click(screen.getByRole('button', { name: /portant un statut EN/i }))
    expect(onSelect).toHaveBeenCalledWith({ dim: 'redListCategory', value: 'EN' })
  })

  it('sans `onSelect` (mode dégradé), aucune ligne n\'annonce d\'affordance', () => {
    render(<BlocRepartitionLr repartition={REPARTITION} />)
    expect(screen.queryAllByRole('button')).toHaveLength(0)
  })

  // AC9.1 — la ligne cliquée s'allume comme un ÉTAT ; les autres s'atténuent sans devenir
  // grises mortes : elles restent lisibles ET cliquables (passer de NT à EN sans annuler).
  it('AC9.1 — la ligne active est `aria-pressed`, les autres restent des boutons actionnables', () => {
    const onSelect = vi.fn()
    render(<BlocRepartitionLr repartition={REPARTITION} codesActifs={['VU']} onSelect={onSelect} />)
    expect(screen.getByRole('button', { name: /statut VU/i })).toHaveAttribute('aria-pressed', 'true')
    const autre = screen.getByRole('button', { name: /statut EN/i })
    expect(autre).toHaveAttribute('aria-pressed', 'false')
    expect(autre).not.toBeDisabled()
    fireEvent.click(autre)
    expect(onSelect).toHaveBeenCalledWith({ dim: 'redListCategory', value: 'EN' })
  })

  // AC9.2 — l'effet d'un clic est HORS du champ de vision : sans cette ligne, le visiteur voit
  // sa ligne s'allumer et rien d'autre.
  it('AC9.2 — la preuve de l\'effet est écrite en toutes lettres et annoncée (`aria-live`)', () => {
    render(<BlocRepartitionLr repartition={REPARTITION} codesActifs={['VU']} onSelect={vi.fn()} />)
    const live = document.querySelector('[aria-live="polite"]')!
    expect(live.textContent).toMatch(/Filtre appliqué : Liste rouge\s*VU\s*·\s*6 espèces · la fiche est recalculée/)
  })

  // AC10 — le geste est OFFERT, pas imposé. Une ancre, jamais un `scrollIntoView()`.
  it('AC10 — un LIEN vers les espèces, et aucun déclencheur de scroll', () => {
    render(<BlocRepartitionLr repartition={REPARTITION} codesActifs={['VU']} onSelect={vi.fn()} />)
    const lien = screen.getByRole('link', { name: /voir les 6 espèces/i })
    expect(lien).toHaveAttribute('href', '#especes-du-taxon')
  })

  it('AC11 — la croix retire le filtre (même événement que le re-clic : c\'est un toggle)', () => {
    const onSelect = vi.fn()
    render(<BlocRepartitionLr repartition={REPARTITION} codesActifs={['VU']} onSelect={onSelect} />)
    fireEvent.click(screen.getByRole('button', { name: /Retirer le filtre Liste rouge VU/i }))
    expect(onSelect).toHaveBeenCalledWith({ dim: 'redListCategory', value: 'VU' })
  })

  it('AC11 — Échap dans le bloc retire le filtre ; sans filtre, Échap est INERTE', () => {
    const onSelect = vi.fn()
    const { rerender } = render(
      <BlocRepartitionLr repartition={REPARTITION} codesActifs={['VU']} onSelect={onSelect} />,
    )
    fireEvent.keyDown(screen.getByRole('region', { name: /Répartition Liste rouge/i }), { key: 'Escape' })
    expect(onSelect).toHaveBeenCalledWith({ dim: 'redListCategory', value: 'VU' })

    onSelect.mockClear()
    rerender(<BlocRepartitionLr repartition={REPARTITION} codesActifs={[]} onSelect={onSelect} />)
    fireEvent.keyDown(screen.getByRole('region', { name: /Répartition Liste rouge/i }), { key: 'Escape' })
    expect(onSelect).not.toHaveBeenCalled()
  })

  // Le bug de surlignage de 18-31, par l'autre porte : une sélection introuvable atténuerait
  // TOUTES les lignes, y compris celle que le visiteur regarde.
  it('un code filtré ABSENT du tableau n\'atténue rien et n\'affirme aucun effectif', () => {
    render(<BlocRepartitionLr repartition={REPARTITION} codesActifs={['CR']} onSelect={vi.fn()} />)
    expect(document.querySelector('[aria-live="polite"]')!.textContent).toBe('')
    for (const b of screen.getAllByRole('button')) {
      expect(b).toHaveAttribute('aria-pressed', 'false')
    }
  })

  // La ligne de retour AFFIRME un effectif : elle n'a de sens que pour UNE catégorie.
  it('deux catégories cochées ⇒ les deux marquées, aucune ligne de retour', () => {
    render(<BlocRepartitionLr repartition={REPARTITION} codesActifs={['EN', 'VU']} onSelect={vi.fn()} />)
    expect(screen.getByRole('button', { name: /statut EN/i })).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getByRole('button', { name: /statut VU/i })).toHaveAttribute('aria-pressed', 'true')
    expect(document.querySelector('[aria-live="polite"]')!.textContent).toBe('')
  })
})

describe('S4/T5 — a11y (AC négatifs visuels)', () => {
  // ❌ « Aucune pastille de couleur sans son libellé textuel accessible » : la palette UICN met
  // du rouge et du vert côte à côte.
  it('chaque pastille est doublée d\'un texte, et le libellé UICN complet est présent', () => {
    render(<BlocRepartitionLr repartition={REPARTITION} onSelect={vi.fn()} />)
    const ligneEn = screen.getByRole('button', { name: /statut EN/i })
    expect(ligneEn.textContent).toMatch(/EN/)
    expect(ligneEn.textContent).toMatch(/En danger/)
  })

  /**
   * ⚠️ **Amendé par 28-1.6 (V2, D8) : la VALEUR n'a pas bougé (44 px), son EXPRESSION oui.**
   * `min-h-[44px]` était la seule constante nommée du dépôt sur ce sujet, et elle était locale ;
   * six autres sites écrivaient « 44 px » en littéral, dont trois seulement produisaient une
   * cible réellement 44 × 44 — un `min-h-[44px]` sans largeur donne une cible haute et fine.
   * ⛔ La classe est LUE dans la constante partagée, jamais recopiée ici : un littéral recopié
   * resterait vert le jour où le vocabulaire change, et c'est précisément la divergence
   * silencieuse que la constante existe pour fermer.
   */
  it('cible tactile : chaque ligne cliquable porte la cible ISOLÉE (44 px)', () => {
    render(<BlocRepartitionLr repartition={REPARTITION} onSelect={vi.fn()} />)
    for (const b of screen.getAllByRole('button', { name: /portant un statut/i })) {
      for (const classe of CIBLE_TACTILE_ISOLEE.split(' ')) {
        expect(b.className).toContain(classe)
      }
    }
  })

  // ⛔ **Contraste : la pastille n'a AUCUNE opacité propre.** Une version antérieure peignait
  // `opacity-80` sur toute pastille non ACTIVE — c'est-à-dire sur toutes les lignes tant qu'aucun
  // filtre n'est posé, soit l'état nominal du bloc. Or `getContrastTextColor` tranche sur la
  // couleur PLEINE : à 80 % sur blanc, `EN` (#FC7F3F) retombe à 4,32:1, sous le seuil AA d'un
  // texte de 11 px gras. Le calcul certifiait une couleur que personne ne voyait — la faute
  // exacte que la revue S3 (finding 14) avait fait corriger, remontée d'un cran. L'atténuation
  // des lignes non sélectionnées est portée UNE SEULE FOIS, par le bouton parent.
  it('aucune pastille ne porte d\'opacité : le contraste calculé est celui qui est peint', () => {
    render(<BlocRepartitionLr repartition={REPARTITION} onSelect={vi.fn()} />)
    for (const p of document.querySelectorAll('.font-mono')) {
      expect(p.className).not.toMatch(/opacity-/)
    }
  })
})

describe('S4/T5 — ce que la revue adverse a trouvé', () => {
  // La seule ligne que le bloc rend à zéro est « Non évaluées » (AC4). Le plancher
  // anti-invisibilité de la barre (0,5 %) lui peignait un trait de couleur VISIBLE sous un
  // effectif de `0` : le seul signal graphique de la ligne contredisait son propre chiffre.
  it('un effectif de 0 ne peint AUCUNE barre (le plancher 0,5 % ne vaut que pour le non-nul)', () => {
    const toutEvalue = construireRepartitionLr([esp('1', 'VU'), esp('2', 'LC')])
    render(<BlocRepartitionLr repartition={toutEvalue} />)
    const ne = screen.getByText('Non évaluées').closest('li')!
    const remplissage = ne.querySelector('.h-1\\.5 > span') as HTMLElement
    expect(remplissage.style.width).toBe('0%')
  })

  // Sur `Animalia` (2 214 évaluées), une espèce `CR` vaut 0,045 % : la colonne affichait
  // « 0,0 % » en face d'un effectif de 1, et l'`aria-label` l'annonçait. Un zéro en face d'un
  // et un zéro en face de zéro ne doivent pas s'écrire pareil.
  it('une part non nulle qui s\'arrondirait à zéro s\'écrit « < 0,1 % », jamais « 0,0 % »', () => {
    const enorme = construireRepartitionLr([
      esp('cr', 'CR'),
      ...Array.from({ length: 2999 }, (_, i) => esp(`lc${i}`, 'LC')),
    ])
    render(<BlocRepartitionLr repartition={enorme} onSelect={vi.fn()} />)
    const cr = screen.getByRole('button', { name: /portant un statut CR/i })
    expect(cr.textContent).toMatch(/< 0,1 %/)
    expect(cr.textContent).not.toMatch(/0,0 %/)
  })

  // AC11, porte de sortie n°4. L'axe `listeRouge` est MULTI : cocher `EN` puis `VU` est un geste
  // ordinaire. Adossé à `ligneActive` (exactement 1 code), Échap devenait INERTE à deux codes —
  // c'est-à-dire précisément quand il y a le plus à annuler — et la croix de la ligne de retour
  // ayant elle aussi disparu, il ne restait que deux portes sur quatre, sans un mot.
  it('Échap relâche TOUS les codes cochés, pas seulement le cas à une seule catégorie', () => {
    const onSelect = vi.fn()
    render(<BlocRepartitionLr repartition={REPARTITION} codesActifs={['EN', 'VU']} onSelect={onSelect} />)
    fireEvent.keyDown(screen.getByRole('region', { name: /Répartition Liste rouge/i }), { key: 'Escape' })
    expect(onSelect).toHaveBeenCalledTimes(2)
    expect(onSelect.mock.calls.map((c) => c[0].value).sort()).toEqual(['EN', 'VU'])
  })

  // ⚠️ Le retrait de la prop morte `actions` (déclarée, documentée, jamais transmise par le
  // call-site) est tenu par le COMPILATEUR, pas par un test — un `expect` sur l'absence d'une
  // clé de props serait tautologique. Ce qui se teste ici est ce qu'un lecteur voit : l'en-tête
  // porte le chip et RIEN d'autre, donc aucun bouton hors des lignes du tableau.
  it('l\'en-tête ne porte que le chip : aucun bouton hors des lignes de catégorie', () => {
    render(<BlocRepartitionLr repartition={REPARTITION} chip={<span data-testid="chip" />} onSelect={vi.fn()} />)
    expect(screen.getByTestId('chip')).toBeInTheDocument()
    const boutons = screen.getAllByRole('button')
    expect(boutons).toHaveLength(REPARTITION.lignes.length)
    for (const b of boutons) expect(b.textContent).toMatch(/portant un statut/)
  })
})

// Story `backlog-bandeau-5` (D5-12, AC13) : la table des espèces peut être dans une section fermée
// de l'accordéon. Le lien ouvre d'abord sa section, puis saute à la table une fois montée.
describe('backlog-bandeau-5 — le lien vers la table en accordéon', () => {
  it('section de la table fermée : la section s’ouvre, le saut natif est remplacé par un saut après montage', async () => {
    const { useAccordeonStore } = await import('@/store/accordeonStore')
    useAccordeonStore.setState({ actif: true, ouverte: 'sec-statuts1', montees: new Set(['sec-statuts1']), sectionDe: new Map([['fiche.especes', 'sec-liste001']]) })
    const raf = vi.spyOn(window, 'requestAnimationFrame').mockImplementation((cb) => { cb(0); return 0 })
    const cible = document.createElement('section')
    cible.id = 'especes-du-taxon'
    cible.scrollIntoView = vi.fn()
    document.body.appendChild(cible)
    render(<BlocRepartitionLr repartition={REPARTITION} codesActifs={['VU']} onSelect={vi.fn()} />)
    const clic = new MouseEvent('click', { bubbles: true, cancelable: true })
    screen.getByRole('link', { name: /voir les 6 espèces/i }).dispatchEvent(clic)
    expect(clic.defaultPrevented).toBe(true)
    expect(useAccordeonStore.getState().ouverte).toBe('sec-liste001')
    expect(cible.scrollIntoView).toHaveBeenCalled()
    raf.mockRestore()
    cible.remove()
    useAccordeonStore.setState({ actif: false, ouverte: null, montees: new Set(), sectionDe: new Map() })
  })

  it('hors accordéon : l’ancre native, rien d’empêché', () => {
    render(<BlocRepartitionLr repartition={REPARTITION} codesActifs={['VU']} onSelect={vi.fn()} />)
    const clic = new MouseEvent('click', { bubbles: true, cancelable: true })
    screen.getByRole('link', { name: /voir les 6 espèces/i }).dispatchEvent(clic)
    expect(clic.defaultPrevented).toBe(false)
  })
})
