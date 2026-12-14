// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Tests `<TaxonEspecesTable>` — bloc D2 « Espèces de ce taxon » (Story 9-8, AC8).
 *
 * Couvre : <FicheTaxonLink> par row → /espece/{cd_ref} (AC2) ; tri N obs DESC
 * (AC2) ; volumétrie 20 + déplier `aria-expanded`/`aria-controls` (AC3) ; clic
 * déplier (AC3) ; discipline store (aucun import Zustand, ligne non cliquable —
 * AC1) ; cas mono-espèce total=1 (AC6) ; `<th scope="col">` (AC7).
 *
 * NB jsdom : la table desktop ET les cartes mobile sont toutes deux dans le DOM
 * (masquées par CSS uniquement). Les requêtes de comptage de lignes sont donc
 * scopées au `<table>` ; les liens fiche existent en double (desktop + mobile).
 */
import { describe, it, expect } from 'vitest'
import { render, screen, fireEvent, within } from '@testing-library/react'
import { NON_FILTRE_ARIA } from '@/lib/fiches/ficheDegradeMessages'
import { TaxonEspecesTable } from '../TaxonEspecesTable'
import { DEFINITION_PATRIMONIALE_DEFAUT } from '@/lib/patrimoniale'
import type { TaxonEspeceItem } from '@/types/fiche-taxon'

function makeEspece(over: Partial<TaxonEspeceItem> & { cd_ref: string; nb_obs: number }): TaxonEspeceItem {
  return {
    nom_vern: `Vern ${over.cd_ref}`,
    nom_valide: `Sci ${over.cd_ref}`,
    group2_inpn: 'Oiseaux',
    lrCode: null,
    protege: false,
    znieff: false,
    ...over,
  }
}

/** Lignes <tr> de la table desktop (scope précis, ignore les cartes mobile). */
function tableRows(container: HTMLElement): HTMLElement[] {
  const table = container.querySelector('table') as HTMLElement
  return Array.from(table.querySelectorAll('tbody tr'))
}

describe('<TaxonEspecesTable> — drill-down descendant (AC2)', () => {
  it('expose un <FicheTaxonLink> → /espece/{cd_ref} par espèce', () => {
    const especes = [
      makeEspece({ cd_ref: '111', nb_obs: 50 }),
      makeEspece({ cd_ref: '222', nb_obs: 30 }),
    ]
    render(<TaxonEspecesTable definitionPatrimoniale={DEFINITION_PATRIMONIALE_DEFAUT} especes={especes} total={2} fromHref="/taxon/famille/10000" />)

    const links = screen.getAllByRole('link') as HTMLAnchorElement[]
    const hrefs = links.map((a) => a.getAttribute('href'))
    // Chaque cd_ref est ciblé, avec propagation du contexte ?from=.
    expect(hrefs).toContain('/espece/111?from=%2Ftaxon%2Ffamille%2F10000')
    expect(hrefs).toContain('/espece/222?from=%2Ftaxon%2Ffamille%2F10000')
    // aria-label « Ouvrir la fiche de {nom français} ({latin}) » (AC2 ; série `backlog-noms-fr`,
    // D-N1 : le français d'abord, le latin entre parenthèses pour départager)
    expect(
      screen.getAllByLabelText('Ouvrir la fiche de Vern 111 (Sci 111)').length
    ).toBeGreaterThan(0)
  })

  it('trie par N obs DESC par défaut (espèce dominante en haut)', () => {
    const especes = [
      makeEspece({ cd_ref: '1', nb_obs: 10 }),
      makeEspece({ cd_ref: '2', nb_obs: 100 }),
      makeEspece({ cd_ref: '3', nb_obs: 50 }),
    ]
    const { container } = render(<TaxonEspecesTable definitionPatrimoniale={DEFINITION_PATRIMONIALE_DEFAUT} especes={especes} total={3} />)
    const firstCellTexts = tableRows(container).map((tr) => tr.querySelector('td')!.textContent)
    // Sci 2 (100) > Sci 3 (50) > Sci 1 (10)
    expect(firstCellTexts[0]).toContain('Vern 2')
    expect(firstCellTexts[1]).toContain('Vern 3')
    expect(firstCellTexts[2]).toContain('Vern 1')
  })
})

describe('<TaxonEspecesTable> — volumétrie 20 + déplier (AC3)', () => {
  const big = Array.from({ length: 25 }, (_, i) =>
    makeEspece({ cd_ref: String(i + 1), nb_obs: 1000 - i })
  )

  it('affiche 20 espèces + bouton « Voir les N espèces » (aria-expanded=false)', () => {
    const { container } = render(<TaxonEspecesTable definitionPatrimoniale={DEFINITION_PATRIMONIALE_DEFAUT} especes={big} total={25} />)
    expect(tableRows(container)).toHaveLength(20)
    const btn = screen.getByRole('button', { name: /Voir les 25 espèces/i })
    expect(btn).toHaveAttribute('aria-expanded', 'false')
    expect(btn).toHaveAttribute('aria-controls')
  })

  it('clic sur déplier → toutes les espèces affichées + aria-expanded=true', () => {
    const { container } = render(<TaxonEspecesTable definitionPatrimoniale={DEFINITION_PATRIMONIALE_DEFAUT} especes={big} total={25} />)
    fireEvent.click(screen.getByRole('button', { name: /Voir les 25 espèces/i }))
    expect(tableRows(container)).toHaveLength(25)
    expect(screen.getByRole('button', { name: /Réduire la liste/i })).toHaveAttribute(
      'aria-expanded',
      'true'
    )
  })

  it('pas de bouton déplier quand total ≤ 20', () => {
    const small = Array.from({ length: 5 }, (_, i) => makeEspece({ cd_ref: String(i), nb_obs: 10 }))
    render(<TaxonEspecesTable definitionPatrimoniale={DEFINITION_PATRIMONIALE_DEFAUT} especes={small} total={5} />)
    expect(screen.queryByRole('button', { name: /Voir les/i })).not.toBeInTheDocument()
  })
})

describe('<TaxonEspecesTable> — discipline store + a11y (AC1/AC6/AC7)', () => {
  it("n'importe AUCUN module store Zustand (vérification statique)", async () => {
    const fs = await import('fs')
    const path = await import('path')
    const url = await import('url')
    const here = path.dirname(url.fileURLToPath(import.meta.url))
    const source = fs.readFileSync(path.join(here, '..', 'TaxonEspecesTable.tsx'), 'utf8')
    const importLines = source.split('\n').filter((l) => /^import\b/.test(l)).join('\n')
    expect(importLines).not.toMatch(/useFiltersStore|useStatsStore|applyFilterEvent|useAppStore/)
  })

  it('ligne NON cliquable : aucun handler onClick sur les <tr> du corps', () => {
    const { container } = render(
      <TaxonEspecesTable definitionPatrimoniale={DEFINITION_PATRIMONIALE_DEFAUT} especes={[makeEspece({ cd_ref: '1', nb_obs: 9 })]} total={1} />
    )
    // Rupture intentionnelle (≠ ListePatrimoniale) : pas de filtre au clic-ligne.
    for (const tr of tableRows(container)) {
      fireEvent.click(tr) // ne doit rien déclencher (pas de throw, pas de navigation)
    }
    expect(tableRows(container)).toHaveLength(1)
  })

  it('cas mono-espèce (U3) : total=1 → 1 ligne', () => {
    const { container } = render(
      <TaxonEspecesTable definitionPatrimoniale={DEFINITION_PATRIMONIALE_DEFAUT} especes={[makeEspece({ cd_ref: '42', nb_obs: 3 })]} total={1} />
    )
    expect(tableRows(container)).toHaveLength(1)
    expect(screen.getByRole('heading', { level: 2 })).toHaveTextContent('Espèces de ce taxon (1)')
  })

  it('table sémantique : tous les <th> portent scope="col"', () => {
    const { container } = render(
      <TaxonEspecesTable definitionPatrimoniale={DEFINITION_PATRIMONIALE_DEFAUT} especes={[makeEspece({ cd_ref: '1', nb_obs: 9 })]} total={1} />
    )
    const table = container.querySelector('table') as HTMLElement
    const ths = within(table).getAllByRole('columnheader')
    expect(ths.length).toBeGreaterThan(0)
    for (const th of ths) expect(th).toHaveAttribute('scope', 'col')
  })

  it('badge LR : code textuel + libellé accessible (pas couleur seule, AC7)', () => {
    render(
      <TaxonEspecesTable definitionPatrimoniale={DEFINITION_PATRIMONIALE_DEFAUT}
        especes={[makeEspece({ cd_ref: '1', nb_obs: 9, lrCode: 'VU' })]}
        total={1}
      />
    )
    expect(screen.getAllByLabelText(/Liste Rouge : Vulnérable/i).length).toBeGreaterThan(0)
    expect(screen.getAllByText('VU').length).toBeGreaterThan(0)
  })
})

describe('<TaxonEspecesTable> — filtre Patrimoniales seulement (AC4, story 16-11)', () => {
  const MIXTE = [
    makeEspece({ cd_ref: '1', nb_obs: 100, lrCode: 'VU' }),
    makeEspece({ cd_ref: '2', nb_obs: 80, protege: true }),
    makeEspece({ cd_ref: '3', nb_obs: 60, znieff: true }),
    makeEspece({ cd_ref: '4', nb_obs: 40, lrCode: 'LC' }),
    makeEspece({ cd_ref: '5', nb_obs: 20 }),
  ]

  it('la case à cocher est toujours présente', () => {
    render(<TaxonEspecesTable definitionPatrimoniale={DEFINITION_PATRIMONIALE_DEFAUT} especes={MIXTE} total={5} />)
    expect(screen.getByLabelText('Patrimoniales seulement')).toBeInTheDocument()
  })

  it('filtre inactif → toutes les espèces affichées (5 lignes)', () => {
    const { container } = render(<TaxonEspecesTable definitionPatrimoniale={DEFINITION_PATRIMONIALE_DEFAUT} especes={MIXTE} total={5} />)
    expect(tableRows(container)).toHaveLength(5)
  })

  it('filtre actif → seulement espèces LR(VU) et protégée — ZNIEFF seul exclu (2 lignes)', () => {
    const { container } = render(<TaxonEspecesTable definitionPatrimoniale={DEFINITION_PATRIMONIALE_DEFAUT} especes={MIXTE} total={5} />)
    fireEvent.click(screen.getByLabelText('Patrimoniales seulement'))
    expect(tableRows(container)).toHaveLength(2)
  })

  // Story `backlog-patrimoniale-definition-instance` (AC4) — la case suit la définition de l'instance.
  it('définition {CR} sans protection → ni la VU ni la protégée (0 ligne)', () => {
    const def = { categoriesLr: new Set(['CR']), protection: false }
    render(<TaxonEspecesTable definitionPatrimoniale={def} especes={MIXTE} total={5} />)
    fireEvent.click(screen.getByLabelText('Patrimoniales seulement'))
    expect(screen.getByText(/Aucune espèce patrimoniale identifiée/i)).toBeInTheDocument()
  })

  it('re-clic désactive le filtre → toutes les espèces de nouveau affichées (5 lignes)', () => {
    const { container } = render(<TaxonEspecesTable definitionPatrimoniale={DEFINITION_PATRIMONIALE_DEFAUT} especes={MIXTE} total={5} />)
    const checkbox = screen.getByLabelText('Patrimoniales seulement')
    fireEvent.click(checkbox)
    fireEvent.click(checkbox)
    expect(tableRows(container)).toHaveLength(5)
  })

  it('filtre actif + liste filtrée > seuil → compteur du bouton reflète l\'ensemble FILTRÉ (pas le total brut)', () => {
    // 30 espèces dont 25 patrimoniales (protégées), total brut = 30, seuil = 20.
    // Filtre ON → 25 patrimoniales > 20 → bouton déplier visible ; il doit
    // annoncer « 25 espèces » (ensemble filtré), JAMAIS « 30 » (total non filtré).
    const big = Array.from({ length: 30 }, (_, i) =>
      makeEspece({ cd_ref: String(i + 1), nb_obs: 1000 - i, protege: i < 25 }),
    )
    render(<TaxonEspecesTable definitionPatrimoniale={DEFINITION_PATRIMONIALE_DEFAUT} especes={big} total={30} />)
    fireEvent.click(screen.getByLabelText('Patrimoniales seulement'))
    expect(screen.getByRole('button', { name: /Voir les 25 espèces/i })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Voir les 30 espèces/i })).not.toBeInTheDocument()
  })

  it('0 patrimoniales → message dédié, case à cocher toujours présente', () => {
    const sansPatrimoniales = [
      makeEspece({ cd_ref: '1', nb_obs: 10 }),
      makeEspece({ cd_ref: '2', nb_obs: 5, znieff: true }),
    ]
    render(<TaxonEspecesTable definitionPatrimoniale={DEFINITION_PATRIMONIALE_DEFAUT} especes={sansPatrimoniales} total={2} />)
    fireEvent.click(screen.getByLabelText('Patrimoniales seulement'))
    expect(screen.getByText(/Aucune espèce patrimoniale identifiée/i)).toBeInTheDocument()
    expect(screen.getByLabelText('Patrimoniales seulement')).toBeInTheDocument()
  })
})

describe('<TaxonEspecesTable> — garde-fou règne (AC5, dette instrumentée)', () => {
  it('accepte la prop virtualize (défaut false / non activée) sans changer le comportement', () => {
    const especes = [
      makeEspece({ cd_ref: '1', nb_obs: 100 }),
      makeEspece({ cd_ref: '2', nb_obs: 50 }),
    ]
    // virtualize={true} est accepté par la signature mais NON activé : le rendu
    // (lignes, tri instantané, déplier) doit rester strictement identique.
    const { container } = render(
      <TaxonEspecesTable definitionPatrimoniale={DEFINITION_PATRIMONIALE_DEFAUT} especes={especes} total={2} virtualize />,
    )
    // 2 lignes rendues, triées N obs DESC (cd_ref 1 en tête) — comportement inchangé.
    expect(tableRows(container)).toHaveLength(2)
    expect(screen.getAllByLabelText('Ouvrir la fiche de Vern 1 (Sci 1)').length).toBeGreaterThan(0)
  })
})

describe('<TaxonEspecesTable> — chip / pilule d\'état (story 18-33 → backlog-pilule-etat-unique)', () => {
  it('rend le chip injecté (axes re-dérivés) quand la liste reflète les filtres', () => {
    render(
      <TaxonEspecesTable definitionPatrimoniale={DEFINITION_PATRIMONIALE_DEFAUT}
        especes={[makeEspece({ cd_ref: '1', nb_obs: 10 })]}
        total={1}
        chip={<span data-testid="especes-chip">chip</span>}
      />,
    )
    expect(screen.getByTestId('especes-chip')).toBeTruthy()
    expect(screen.queryByTestId('especes-non-filtre')).toBeNull()
  })

  it('etatPilule ⇒ pilule « Non filtré » à la place du chip (jamais actif-mais-inerte)', () => {
    render(
      <TaxonEspecesTable definitionPatrimoniale={DEFINITION_PATRIMONIALE_DEFAUT}
        especes={[makeEspece({ cd_ref: '1', nb_obs: 10 })]}
        total={1}
        chip={<span data-testid="especes-chip">chip</span>}
        etatPilule="nonFiltre"
      />,
    )
    const pill = screen.getByTestId('especes-non-filtre').querySelector('[aria-label]') as HTMLElement
    expect(pill.getAttribute('aria-label')).toBe(NON_FILTRE_ARIA)
    expect(pill).toHaveTextContent('Non filtré')
    // le chip actif n'est PAS rendu (honnêteté : pas de filtre menteur).
    expect(screen.queryByTestId('especes-chip')).toBeNull()
  })

  it('AC7 — même style accent que les cartes : ni gris, ni `cursor-not-allowed` (D6)', () => {
    // La table espèces était la DERNIÈRE surface grisée ; la fusion n'est complète qu'ici.
    render(
      <TaxonEspecesTable definitionPatrimoniale={DEFINITION_PATRIMONIALE_DEFAUT}
        especes={[makeEspece({ cd_ref: '1', nb_obs: 10 })]}
        total={1}
        etatPilule="nonFiltre"
      />,
    )
    const pill = screen.getByTestId('especes-non-filtre').querySelector('[aria-label]') as HTMLElement
    expect(pill.className).not.toMatch(/cursor-not-allowed/)
    expect(pill.className).not.toMatch(/text-gray-400|border-gray-300/)
    expect(pill.getAttribute('style') ?? '').toMatch(/--color-accent/)
  })
})

/**
 * Série `backlog-noms-fr` (story 4, lot B) : la liste nomme chaque espèce par son nom français
 * (`nomFrancaisEspece`, D-N4), jamais par la liste `nom_vern` brute ; le latin en sous-ligne, en
 * italique, au bureau comme sur mobile (D-N11) ; sans nom français, le latin seul, une fois.
 */
describe('<TaxonEspecesTable> — noms français (backlog-noms-fr)', () => {
  const citron = makeEspece({
    cd_ref: '54383',
    nb_obs: 12,
    nom_vern: 'Citron (Le), Limon (Le), Piéride du Nerprun (La)',
    nom_valide: 'Gonepteryx rhamni',
  })
  const sansNom = makeEspece({ cd_ref: '9', nb_obs: 3, nom_vern: null, nom_valide: 'Xus yus' })

  it('« Citron » en principal, *Gonepteryx rhamni* en sous-ligne italique dans la table du bureau', () => {
    const { container } = render(
      <TaxonEspecesTable definitionPatrimoniale={DEFINITION_PATRIMONIALE_DEFAUT} especes={[citron]} total={1} />,
    )
    const cellule = tableRows(container)[0].querySelector('td')!
    expect(within(cellule).getByText('Citron')).not.toHaveClass('italic')
    const latin = within(cellule).getByText('Gonepteryx rhamni')
    expect(latin).toHaveClass('italic')
    expect(latin.className).not.toMatch(/sm:hidden/)
    expect(container.textContent).not.toMatch(/Limon|\(Le\)/)
    expect(screen.getAllByLabelText('Ouvrir la fiche de Citron (Gonepteryx rhamni)').length).toBe(2)
    // D-N2 : le lien vise toujours le `cd_ref`.
    expect(screen.getAllByRole('link')[0].getAttribute('href')).toMatch(/^\/espece\/54383/)
  })

  it('espèce sans nom français : le latin seul, une fois par rendu, en italique', () => {
    const { container } = render(
      <TaxonEspecesTable definitionPatrimoniale={DEFINITION_PATRIMONIALE_DEFAUT} especes={[sansNom]} total={1} />,
    )
    const cellule = tableRows(container)[0].querySelector('td')!
    const dansLaTable = within(cellule).getAllByText('Xus yus')
    expect(dansLaTable).toHaveLength(1)
    expect(dansLaTable[0]).toHaveClass('italic')
    // Deux rendus (table du bureau, cartes mobiles), un nom chacun : jamais doublé dans l'un d'eux.
    expect(screen.getAllByText('Xus yus')).toHaveLength(2)
    expect(screen.getAllByLabelText('Ouvrir la fiche de Xus yus').length).toBe(2)
  })
})
