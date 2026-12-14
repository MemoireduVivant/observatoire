// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Tests Story 15-2 — châssis commun `FicheShell` (Epic 15, A.2).
 *
 * Vérifie le gabarit pleine largeur aligné territoire (AC1), la colonne
 * éditoriale centrée à largeur de lecture (AC1/D3), les emplacements réservés
 * zone filtres / zone stats collapsés sans « trou gris » (AC3/D4) et le
 * cadre de tête unique `FicheTete` + son lien retour `FicheTeteRetour`
 * (story `backlog-mobile-4-rythme-vertical-fiches`, qui remplace la rangée
 * `FicheHeaderRow` et le bouton `BackButtonCard` de 15-2).
 */
import type React from 'react'
import { describe, it, expect, vi } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import {
  FicheShell,
  FicheTete,
  FicheTeteRetour,
  FicheColonneEditoriale,
  FicheBandeLecture,
  FicheZoneFiltres,
  FicheZoneStats,
  FicheCadreCollapsible,
} from '../FicheShell'

describe('FicheShell — conteneur pleine largeur (AC1, T1)', () => {
  it('rend un <main> avec le gabarit territoire (full-width-layout + paddings de page)', () => {
    render(
      <FicheShell>
        <p>contenu</p>
      </FicheShell>
    )
    const main = screen.getByRole('main')
    expect(main.className).toContain('full-width-layout')
    expect(main.className).toContain('w-full')
    expect(main.className).toContain('px-6')
    expect(main.className).toContain('py-8')
  })

  it("n'applique PLUS la contrainte max-w-6xl sur le conteneur racine", () => {
    render(
      <FicheShell>
        <p>contenu</p>
      </FicheShell>
    )
    expect(screen.getByRole('main').className).not.toContain('max-w-6xl')
  })

  it('forwarde data-testid quand fourni (seam E2E supra conservé)', () => {
    render(
      <FicheShell testId="fiche-taxon-supra-content">
        <p>contenu</p>
      </FicheShell>
    )
    expect(screen.getByTestId('fiche-taxon-supra-content')).toBe(screen.getByRole('main'))
  })

  it('est une pile de cadres : `flex flex-col gap-espace-cadre` + `data-pile-cadres` (mobile-4, D3)', () => {
    render(
      <FicheShell>
        <p>contenu</p>
      </FicheShell>
    )
    const main = screen.getByRole('main')
    expect(main).toHaveAttribute('data-pile-cadres')
    expect(main.className).toMatch(/\bflex\b/)
    expect(main.className).toContain('flex-col')
    expect(main.className).toContain('gap-espace-cadre')
  })
})

// mobile-4 (T7) : ce bloc testait `FicheHeaderRow` (rangée `flex … mb-6` de trois cartes). La
// rangée est remplacée par UN cadre, `FicheTete`. L'intention d'origine (un en-tête unifié,
// commun aux fiches) est gardée ; ce qui change, c'est « trois cadres » devenu « un cadre ».
// mobile-9 (D6, D9) : amendé. Sous 1024, toujours UN cadre peint (le groupe `.modern-card`) ; à
// 1024 et plus, ses segments `data-cadre-tete` sont peints séparément. Ce que jsdom ne sait pas
// calculer (la bascule) est prouvé par l'E2E `e2e/desktop/tete-fiche-cadres-separes-mobile-9`.
describe('FicheTete — un arbre, deux habillages (mobile-4 AC3, amendé par mobile-9 D6)', () => {
  const rendre = (chiffres?: React.ReactNode) =>
    render(
      <FicheTete
        retour={<FicheTeteRetour href="/especes" label="Retour aux espèces" />}
        titre={<h1>Renard roux</h1>}
        actions={<div data-testid="actions">actions</div>}
        chiffres={chiffres}
      />
    )

  it('un seul `data-tete-fiche`, sur une enveloppe NON peinte, jamais en `contents`', () => {
    const { container } = rendre()
    const tetes = container.querySelectorAll('[data-tete-fiche]')
    expect(tetes).toHaveLength(1)
    const tete = tetes[0] as HTMLElement
    // L'enveloppe est observée par le Sommaire : elle doit garder sa boîte à toutes les largeurs.
    expect(tete.className).not.toMatch(/(^|\s)(\w+:)*contents\b/)
    expect(tete.className).not.toContain('modern-card')
  })

  it('un seul cadre peint sous 1024 (le groupe) contient le lien retour, le titre et les actions', () => {
    const { container } = rendre()
    const tete = container.querySelector('[data-tete-fiche]') as HTMLElement
    const groupes = tete.querySelectorAll('.modern-card')
    expect(groupes).toHaveLength(1)
    const groupe = groupes[0] as HTMLElement
    expect(groupe.className).toContain('p-marge-cadre')
    // À 1024 et plus, le groupe n'a plus de boîte : ses segments deviennent des items de la rangée.
    expect(groupe.className).toContain('lg:contents')
    expect(groupe).toContainElement(screen.getByTestId('fiche-back-link'))
    expect(groupe).toContainElement(screen.getByRole('heading', { level: 1 }))
    expect(groupe).toContainElement(screen.getByTestId('actions'))
  })

  it('les trois segments sont présents et ordonnés retour, titre, actions', () => {
    const { container } = rendre()
    const segments = Array.from(container.querySelectorAll('[data-cadre-tete]')).map(
      (s) => (s as HTMLElement).dataset.cadreTete,
    )
    expect(segments).toEqual(['retour', 'titre', 'actions'])
    // Aucun segment n'est `.modern-card` : il serait peint deux fois sous 1024.
    expect(container.querySelectorAll('[data-cadre-tete].modern-card')).toHaveLength(0)
  })

  it('le lien retour précède le titre dans le DOM (petit : lien, surtitre, titre, actions)', () => {
    rendre()
    const lien = screen.getByTestId('fiche-back-link')
    const h1 = screen.getByRole('heading', { level: 1 })
    const actions = screen.getByTestId('actions')
    expect(lien.compareDocumentPosition(h1) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    expect(h1.compareDocumentPosition(actions) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
  })

  it('un seul `fiche-back-link`, jamais deux têtes rendues l’une masquée (D5)', () => {
    rendre()
    expect(screen.getAllByTestId('fiche-back-link')).toHaveLength(1)
    expect(screen.getAllByRole('heading', { level: 1 })).toHaveLength(1)
    expect(screen.getAllByTestId('actions')).toHaveLength(1)
  })

  it('sans `chiffres`, l’emplacement est absent : l’enveloppe n’a que le groupe', () => {
    const { container } = rendre()
    const tete = container.querySelector('[data-tete-fiche]') as HTMLElement
    expect(tete.children).toHaveLength(1)
  })

  it('avec `chiffres`, le nœud est frère du groupe, après lui, et les actions passent en dernier en large', () => {
    const { container } = rendre(<div data-testid="chiffres" className="modern-card">417</div>)
    const tete = container.querySelector('[data-tete-fiche]') as HTMLElement
    expect(tete.children).toHaveLength(2)
    expect(tete.children[1]).toBe(screen.getByTestId('chiffres'))
    // Ordre DOM retour, titre, actions, chiffres ; `lg:order-last` donne retour | titre | chiffres | actions.
    const actions = container.querySelector('[data-cadre-tete="actions"]') as HTMLElement
    expect(actions.className).toContain('lg:order-last')
  })

  it('en large, la rangée se replie par le contenu : base de 240 px au titre, retour à la ligne aligné à droite', () => {
    // Décision du 2026-10-01 : le territoire « full options » ne tient pas sur une rangée à
    // 1024. Ni seuil d'écran ni `matchMedia` : c'est la base du titre qui déclenche le repli.
    const { container } = rendre()
    const tete = container.querySelector('[data-tete-fiche]') as HTMLElement
    expect(tete.className).toContain('lg:flex-wrap')
    expect(tete.className).toContain('lg:justify-end')
    const titre = container.querySelector('[data-cadre-tete="titre"]') as HTMLElement
    expect(titre.className).toContain('lg:basis-[240px]')
    expect(titre.className).toContain('flex-1')
  })

  it('sans actions, aucun filet ni segment vide', () => {
    const { container } = render(
      <FicheTete retour={<FicheTeteRetour href="/especes" label="Retour" />} titre={<h1>T</h1>} />
    )
    expect(container.querySelector('.border-t')).toBeNull()
    expect(container.querySelector('[data-cadre-tete="actions"]')).toBeNull()
  })
  it('en colonne (bandeau latéral), sans actions, aucun filet ni case vide (backlog-fiche-actions-tete-reglables, AC8)', () => {
    const { container } = render(
      <FicheTete colonne retour={<FicheTeteRetour href="/especes" label="Retour" />} titre={<h1>T</h1>} />
    )
    expect(container.querySelector('[data-tete-colonne]')).not.toBeNull()
    expect(container.querySelector('.border-t')).toBeNull()
    expect(container.querySelector('[data-cadre-tete="actions"]')).toBeNull()
  })
})

describe('FicheColonneEditoriale — colonne PLEINE LARGEUR (prep-postEpic15-1, AC1)', () => {
  it("n'est PLUS bridée par max-w-6xl mx-auto (inverse 15-2) → pleine largeur w-full", () => {
    const { container } = render(
      <FicheColonneEditoriale>
        <p>À propos</p>
      </FicheColonneEditoriale>
    )
    const col = container.firstElementChild as HTMLElement
    expect(col.className).not.toContain('max-w-6xl')
    expect(col.className).not.toContain('mx-auto')
    expect(col.className).toContain('w-full')
    expect(col.className).toContain('grid')
    expect(col.className).toContain('gap-4')
  })

  it('rend ses enfants tels quels (âme éditoriale préservée)', () => {
    render(
      <FicheColonneEditoriale>
        <p>En quelques mots</p>
      </FicheColonneEditoriale>
    )
    expect(screen.getByText('En quelques mots')).toBeInTheDocument()
  })

  it('expose le data-testid stable fiche-colonne-editoriale', () => {
    render(
      <FicheColonneEditoriale>
        <p>contenu</p>
      </FicheColonneEditoriale>
    )
    expect(screen.getByTestId('fiche-colonne-editoriale')).toBeInTheDocument()
  })
})

describe('FicheBandeLecture — PLEINE LARGEUR hors colonne (prep-postEpic15-1, D4)', () => {
  it("n'est PLUS bornée à max-w-6xl (inverse 15-2) → pleine largeur w-full (bandeau statuts, carte d'erreur)", () => {
    const { container } = render(
      <FicheBandeLecture>
        <p>statuts</p>
      </FicheBandeLecture>
    )
    const bande = container.firstElementChild as HTMLElement
    expect(bande.className).not.toContain('max-w-6xl')
    expect(bande.className).not.toContain('mx-auto')
    expect(bande.className).toContain('w-full')
    expect(screen.getByText('statuts')).toBeInTheDocument()
  })

  it('fusionne la className additionnelle (ex. mb-4)', () => {
    const { container } = render(
      <FicheBandeLecture className="mb-4">
        <p>statuts</p>
      </FicheBandeLecture>
    )
    expect((container.firstElementChild as HTMLElement).className).toContain('mb-4')
  })
})

describe('FicheZoneFiltres / FicheZoneStats — emplacements réservés (AC3, T4/D4)', () => {
  it('expose les data-testid stables fiche-zone-filtres / fiche-zone-stats', () => {
    render(
      <>
        <FicheZoneFiltres />
        <FicheZoneStats />
      </>
    )
    expect(screen.getByTestId('fiche-zone-filtres')).toBeInTheDocument()
    expect(screen.getByTestId('fiche-zone-stats')).toBeInTheDocument()
  })

  it("collapse quand vide : aucun contenu, aucune carte visible (pas de trou gris)", () => {
    render(
      <>
        <FicheZoneFiltres />
        <FicheZoneStats />
      </>
    )
    for (const id of ['fiche-zone-filtres', 'fiche-zone-stats']) {
      const zone = screen.getByTestId(id)
      expect(zone).toBeEmptyDOMElement()
      expect(zone.className).not.toContain('modern-card')
      // Pas de hauteur/padding/marge forcés qui créeraient un trou visible
      expect(zone.className).not.toMatch(/\b(h-\d|min-h|p-\d|py-\d|my-\d|mb-\d|mt-\d)/)
    }
  })

  it('vide, le réceptacle est `empty:hidden` : il ne reçoit aucun écart de la pile (mobile-4, D3)', () => {
    render(
      <>
        <FicheZoneFiltres />
        <FicheZoneStats />
      </>
    )
    for (const id of ['fiche-zone-filtres', 'fiche-zone-stats']) {
      expect(screen.getByTestId(id).className).toContain('empty:hidden')
    }
  })

  it('rend les enfants quand fournis (prêt pour 15-7/15-10)', () => {
    render(
      <FicheZoneStats>
        <p>charts</p>
      </FicheZoneStats>
    )
    expect(screen.getByTestId('fiche-zone-stats')).toContainElement(screen.getByText('charts'))
  })
})

describe('FicheZoneFiltres — cadre titré « Filtres » (prep-postEpic15-2, AC1)', () => {
  it('present=false : seam vide, aucun cadre titré (pas de chrome quand rien à filtrer)', () => {
    render(<FicheZoneFiltres present={false}>contenu masqué</FicheZoneFiltres>)
    const zone = screen.getByTestId('fiche-zone-filtres')
    expect(zone).toBeEmptyDOMElement()
    expect(screen.queryByText('Filtres')).not.toBeInTheDocument()
  })

  it("present=true : enveloppe les enfants dans un cadre .modern-card titré « Filtres » (parité FilterBar)", () => {
    render(
      <FicheZoneFiltres present>
        <p>contrôles LIEU / MOIS / PÉRIODE</p>
      </FicheZoneFiltres>
    )
    const titre = screen.getByText('Filtres')
    expect(titre.className).toContain('text-gradient')
    expect(titre.closest('.modern-card')).not.toBeNull()
    expect(screen.getByText('contrôles LIEU / MOIS / PÉRIODE')).toBeInTheDocument()
  })

  it('cadre collapsible a11y : bouton aria-expanded + aria-controls, replie/déplie le contenu', () => {
    render(
      <FicheZoneFiltres present>
        <p>contrôles</p>
      </FicheZoneFiltres>
    )
    const toggle = screen.getByRole('button', { name: /replier filtres/i })
    expect(toggle).toHaveAttribute('aria-expanded', 'true')
    expect(toggle).toHaveAttribute('aria-controls', 'fiche-filtres-collapsible')
    fireEvent.click(toggle)
    expect(screen.getByRole('button', { name: /déplier filtres/i })).toHaveAttribute(
      'aria-expanded',
      'false'
    )
  })
})

describe('FicheZoneStats — AC2bis : jamais de cadre titré « Statistiques » vide (C1 BLOQUANT)', () => {
  it("ne monte AUCUN cadre chrome titré « Statistiques » à ce stade (réceptacle pour le chipset 15-prep-3c)", () => {
    render(<FicheZoneStats />)
    const zone = screen.getByTestId('fiche-zone-stats')
    expect(zone).toBeEmptyDOMElement()
    expect(zone.querySelector('.modern-card')).toBeNull()
    // Pas de titre « Statistiques » chrome (le contenu charts a son propre header, posé ailleurs).
    expect(screen.queryByText('Statistiques')).not.toBeInTheDocument()
  })
})

describe('FicheCadreCollapsible — chrome réutilisable miroir FilterBar/StatsToggle (D1/D3)', () => {
  it('rend un .modern-card titré avec icône, contenu et région reliée (aria-controls)', () => {
    render(
      <FicheCadreCollapsible
        titre="Statistiques"
        icone={<span data-testid="icone" />}
        idRegion="zone-test"
      >
        <p>chips</p>
      </FicheCadreCollapsible>
    )
    const titre = screen.getByText('Statistiques')
    expect(titre.closest('.modern-card')).not.toBeNull()
    expect(screen.getByTestId('icone')).toBeInTheDocument()
    const region = screen.getByText('chips').closest('#zone-test')
    expect(region).not.toBeNull()
    expect(screen.getByRole('button', { name: /replier statistiques/i })).toHaveAttribute(
      'aria-controls',
      'zone-test'
    )
  })

  it('respecte defautOuvert=false (replié par défaut, contenu masqué)', () => {
    render(
      <FicheCadreCollapsible titre="Filtres" icone={<span />} idRegion="z" defautOuvert={false}>
        <p>masqué</p>
      </FicheCadreCollapsible>
    )
    expect(screen.getByRole('button', { name: /déplier filtres/i })).toHaveAttribute(
      'aria-expanded',
      'false'
    )
  })
})

// mobile-4 (T7) : ce bloc testait `BackButtonCard`, un bouton Retour dans son propre
// `.modern-card`, étiré à la hauteur de la carte titre. Il devient un petit lien EN TÊTE du cadre
// de tête. Gardé tel quel : destination, `data-testid`, flèche décorative, href non réécrit. Retiré :
// le cadre propre et le centrage vertical dans une carte étirée (il n'y a plus de carte à étirer).
describe('FicheTeteRetour — lien retour du cadre de tête (mobile-4, D4)', () => {
  it('variante lien : href contextuel, data-testid stable, flèche décorative, pas de cadre propre', () => {
    render(<FicheTeteRetour href="/territoire/com/80021" label="Retour" />)
    const link = screen.getByRole('link', { name: /^Retour$/i })
    expect(link).toHaveAttribute('href', '/territoire/com/80021')
    expect(link).toHaveAttribute('data-testid', 'fiche-back-link')
    expect(link.closest('.modern-card')).toBeNull()
    const arrow = screen.getByText('←')
    expect(arrow.className).toContain('text-gradient')
    expect(arrow.getAttribute('aria-hidden')).toBe('true')
  })

  it('cible tactile de 44 px (`min-h-11`), texte de la taille `text-sm` (`nav-button-label`)', () => {
    render(<FicheTeteRetour href="/especes" label="Retour aux espèces" />)
    const link = screen.getByTestId('fiche-back-link')
    expect(link.className).toContain('min-h-11')
    expect(screen.getByText('Retour aux espèces').className).toContain('nav-button-label')
  })

  it('préserve un href ?from= contextuel arbitraire (aucune réécriture)', () => {
    render(<FicheTeteRetour href="/taxon/famille/186141" label="Retour à la famille" />)
    expect(screen.getByRole('link', { name: /Retour à la famille/i })).toHaveAttribute(
      'href',
      '/taxon/famille/186141'
    )
  })

  it('variante bouton (territoire) : un <button>, même nom accessible, le clic appelle le handler', () => {
    const onClick = vi.fn()
    render(<FicheTeteRetour label="Retour à l'accueil" onClick={onClick} />)
    const bouton = screen.getByRole('button', { name: "Retour à l'accueil" })
    expect(bouton.className).toContain('min-h-11')
    fireEvent.click(bouton)
    expect(onClick).toHaveBeenCalledTimes(1)
    expect(screen.queryByRole('link')).toBeNull()
  })
})
