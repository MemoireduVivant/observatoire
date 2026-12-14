// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Tests Story 9-6 — FilArianeTaxonomique CLIQUABLE (généralisation Epic 8 → Epic 9).
 *
 * Nouvelle signature `rangs[]` + `rangCourant` + `fromHref` + `genre`.
 * Couvre AC1→AC9 : liens cliquables, aria-current, troncature, genre non-lié,
 * rétro-compat (cdRef null → texte = comportement Epic 8), landmark nav, a11y.
 */
import { describe, it, expect } from 'vitest'
import { render, screen, within } from '@testing-library/react'
import { FilArianeTaxonomique, type RangFilItem } from '../FilArianeTaxonomique'

// Rangs « pleins » avec cd_ref résolus (fil cliquable d'une fiche espèce).
const RANGS_PLEINS: RangFilItem[] = [
  { rang: 'regne', label: 'Animalia', cdRef: 1 },
  { rang: 'phylum', label: 'Chordata', cdRef: 2 },
  { rang: 'classe', label: 'Mammalia', cdRef: 3 },
  { rang: 'ordre', label: 'Carnivora', cdRef: 4 },
  { rang: 'famille', label: 'Mustelidae', cdRef: 5 },
]

// Mêmes rangs mais cd_ref tous null (dégradation = comportement Epic 8).
const RANGS_NULL: RangFilItem[] = RANGS_PLEINS.map((r) => ({ ...r, cdRef: null }))

/**
 * Provenance écrite par le fil = la page COURANTE (story
 * `backlog-retour-fiche-monde-intrinseque`, S3/D6). La prop est désormais REQUISE :
 * un maillon sans `?from=` faisait mourir le contexte de retour en silence.
 */
const FROM_COURANT = '/espece/60630'

describe('FilArianeTaxonomique — nouvelle signature cliquable (9-6)', () => {
  // ── AC2 : liens cliquables ────────────────────────────────────────────────
  it('AC2 — génère un <a href="/taxon/{rang}/{cdRef}?from=..."> pour un rang avec cdRef', () => {
    render(
      <FilArianeTaxonomique
        rangs={RANGS_PLEINS}
        genre="Lutra"
        rangCourant="espece"
        fromHref="/espece/60630"
      />,
    )
    // Story 18-43 — l'aria-label (= nom accessible) est désormais en français.
    const lien = screen.getByRole('link', { name: /Mustélidés/ })
    expect(lien).toHaveAttribute(
      'href',
      '/taxon/famille/5?from=%2Fespece%2F60630',
    )
  })

  // ⚠️ CONTRAT INVERSÉ par `backlog-retour-fiche-monde-intrinseque` (AC8). Le fil
  // générait ses maillons SANS `?from=` quand la prop était absente : le contexte de
  // retour mourait là, sans erreur, et la page suivante repliait sur un accueil. La
  // prop est requise, et TOUS les maillons portent la provenance.
  it('AC8 — chaque maillon porte la provenance, aucun href n’est généré sans `?from=`', () => {
    const { container } = render(
      <FilArianeTaxonomique rangs={RANGS_PLEINS} rangCourant="espece" fromHref={FROM_COURANT} />,
    )
    const liens = [...container.querySelectorAll('a')]
    expect(liens.length).toBeGreaterThan(0)
    liens.forEach((a) =>
      expect(a.getAttribute('href')).toContain(`?from=${encodeURIComponent(FROM_COURANT)}`),
    )
    expect(screen.getByRole('link', { name: /Carnivores/ })).toHaveAttribute(
      'href',
      `/taxon/ordre/4?from=${encodeURIComponent(FROM_COURANT)}`,
    )
  })

  it('AC2 — un rang avec cdRef === null est rendu en <span> texte (pas de lien)', () => {
    render(
      <FilArianeTaxonomique
        rangs={[
          { rang: 'regne', label: 'Animalia', cdRef: 1 },
          { rang: 'phylum', label: 'Chordata', cdRef: null },
        ]}
        rangCourant="espece"
        fromHref={FROM_COURANT}
      />,
    )
    // Story 18-43 — nom accessible du lien en français (« Animaux »).
    expect(screen.getByRole('link', { name: /Animaux/ })).toBeInTheDocument()
    expect(screen.queryByRole('link', { name: /Cordés/ })).not.toBeInTheDocument()
    // mais le texte latin reste présent (conservé en secondaire)
    expect(screen.getByText('Chordata')).toBeInTheDocument()
  })

  // ── AC3 : aria-current + troncature ───────────────────────────────────────
  it('AC3 — le rangCourant supra est rendu en aria-current="page" non focusable', () => {
    render(
      <FilArianeTaxonomique
        rangs={RANGS_PLEINS}
        rangCourant="famille"
        fromHref="/espece/60630"
      />,
    )
    // Story 18-43 — le label principal est en français ; l'aria-current="page" est porté
    // par le span conteneur (qui empile français + latin secondaire).
    const courant = screen.getByText('Mustélidés').closest('[aria-current="page"]')
    expect(courant).not.toBeNull()
    expect(courant?.tagName).toBe('SPAN')
    // latin conservé dans le même conteneur
    expect(courant).toHaveTextContent('Mustelidae')
    // non focusable → pas un <a>
    expect(screen.queryByRole('link', { name: /Mustélidés/ })).not.toBeInTheDocument()
  })

  it('AC3 — troncature : les rangs sous rangCourant sont absents du DOM', () => {
    render(<FilArianeTaxonomique rangs={RANGS_PLEINS} rangCourant="classe" fromHref={FROM_COURANT} />)
    // classe = courant ; ordre + famille masqués
    expect(screen.getByText('Mammalia')).toBeInTheDocument()
    expect(screen.queryByText('Carnivora')).not.toBeInTheDocument()
    expect(screen.queryByText('Mustelidae')).not.toBeInTheDocument()
  })

  it('AC3 — rangCourant="espece" : tous les rangs présents, aucun aria-current', () => {
    const { container } = render(
      <FilArianeTaxonomique rangs={RANGS_PLEINS} genre="Lutra" rangCourant="espece" fromHref={FROM_COURANT} />,
    )
    expect(screen.getByText('Animalia')).toBeInTheDocument()
    expect(screen.getByText('Mustelidae')).toBeInTheDocument()
    expect(container.querySelector('[aria-current]')).toBeNull()
  })

  // ── AC4 : genre, jamais lié ───────────────────────────────────────────────
  it('AC4 — genre rendu en <span> italique, jamais <a> ni aria-current (fiche espèce)', () => {
    render(
      <FilArianeTaxonomique
        rangs={RANGS_PLEINS}
        genre="Lutra"
        rangCourant="espece"
        fromHref="/espece/60630"
      />,
    )
    const genre = screen.getByText('Lutra')
    expect(genre.tagName).toBe('SPAN')
    expect(genre).not.toHaveAttribute('aria-current')
    expect(screen.queryByRole('link', { name: /Lutra/ })).not.toBeInTheDocument()
  })

  it('AC4 — genre masqué sur une fiche supra (rangCourant=famille)', () => {
    render(
      <FilArianeTaxonomique rangs={RANGS_PLEINS} genre="Lutra" rangCourant="famille" fromHref={FROM_COURANT} />,
    )
    expect(screen.queryByText('Lutra')).not.toBeInTheDocument()
  })

  // ── AC5 : a11y landmark + séparateurs ─────────────────────────────────────
  it('AC5 — wrapper <nav aria-label="Fil d\'Ariane taxonomique"> quand des liens existent', () => {
    render(<FilArianeTaxonomique rangs={RANGS_PLEINS} rangCourant="espece" fromHref={FROM_COURANT} />)
    const nav = screen.getByRole('navigation', { name: "Fil d'Ariane taxonomique" })
    expect(nav).toBeInTheDocument()
    expect(within(nav).getByRole('list').tagName).toBe('OL')
  })

  it('AC5 — séparateurs › portent aria-hidden="true"', () => {
    const { container } = render(
      <FilArianeTaxonomique rangs={RANGS_PLEINS} rangCourant="espece" fromHref={FROM_COURANT} />,
    )
    const seps = container.querySelectorAll('[aria-hidden="true"]')
    expect(seps.length).toBeGreaterThan(0)
    seps.forEach((s) => expect(s.textContent?.trim()).toBe('›'))
  })

  it('omet silencieusement un rang au label vide', () => {
    render(
      <FilArianeTaxonomique
        rangs={[
          { rang: 'regne', label: 'Animalia', cdRef: 1 },
          { rang: 'phylum', label: '', cdRef: 2 },
          { rang: 'classe', label: 'Mammalia', cdRef: 3 },
        ]}
        rangCourant="espece"
        fromHref={FROM_COURANT}
      />,
    )
    expect(screen.queryByText('Chordata')).not.toBeInTheDocument()
    expect(screen.getByText('Animalia')).toBeInTheDocument()
    expect(screen.getByText('Mammalia')).toBeInTheDocument()
  })

  it('ne rend rien quand aucun rang visible', () => {
    const { container } = render(
      <FilArianeTaxonomique rangs={[]} rangCourant="espece" fromHref={FROM_COURANT} />,
    )
    expect(container.firstChild).toBeNull()
  })

  // ── AC8 : rétro-compat dégradation = texte ────────────────────────────────
  it('AC8 — tous les cdRef null → aucun <a>, rendu 100% texte (comportement Epic 8)', () => {
    const { container } = render(
      <FilArianeTaxonomique rangs={RANGS_NULL} genre="Lutra" rangCourant="espece" fromHref={FROM_COURANT} />,
    )
    expect(container.querySelector('a')).toBeNull()
    expect(container.querySelector('button')).toBeNull()
    expect(container.querySelector('[role="link"]')).toBeNull()
    // mais les labels restent affichés
    expect(screen.getByText('Animalia')).toBeInTheDocument()
    expect(screen.getByText('Mustelidae')).toBeInTheDocument()
    expect(screen.getByText('Lutra')).toBeInTheDocument()
  })

  it('AC8 — sans aucun lien, le wrapper reste un landmark nav cohérent', () => {
    // Même dégradé, le composant reste structurellement valide (ol présent).
    render(<FilArianeTaxonomique rangs={RANGS_NULL} rangCourant="espece" fromHref={FROM_COURANT} />)
    expect(screen.getByRole('list').tagName).toBe('OL')
  })
})

/**
 * Série `backlog-noms-fr`, story 4 (D-N1, D-N10) : le nom français en principal, le latin d'un rang
 * supra en second, en ROMAIN ; sans nom français, le latin seul, une fois. Le genre reste italique.
 */
describe('FilArianeTaxonomique — nom français, latin supra en romain (backlog-noms-fr)', () => {
  const RANGS_NOMS: RangFilItem[] = [
    { rang: 'regne', label: 'Animalia', cdRef: 1 },
    { rang: 'classe', label: 'Aves', cdRef: 3 },
    { rang: 'famille', label: 'Succineidae', cdRef: 5 },
  ]

  it('Aves : « Oiseaux », sous-ligne « Aves » en romain', () => {
    render(<FilArianeTaxonomique rangs={RANGS_NOMS} genre="Succinea" rangCourant="espece" fromHref={FROM_COURANT} />)
    const lien = screen.getByRole('link', { name: /Oiseaux/ })
    const latin = within(lien).getByTestId('fil-ariane-latin')
    expect(latin.textContent).toBe('Aves')
    expect(latin.className).not.toMatch(/\bitalic\b/)
  })

  it('famille absente du fichier : le latin seul, une fois', () => {
    render(<FilArianeTaxonomique rangs={RANGS_NOMS} rangCourant="espece" fromHref={FROM_COURANT} />)
    const lien = screen.getByRole('link', { name: /Succineidae/ })
    expect(within(lien).queryByTestId('fil-ariane-latin')).toBeNull()
    expect((lien.textContent?.match(/Succineidae/g) ?? []).length).toBe(1)
  })

  it('le genre (fiche espèce) reste en italique', () => {
    render(<FilArianeTaxonomique rangs={RANGS_NOMS} genre="Succinea" rangCourant="espece" fromHref={FROM_COURANT} />)
    expect(screen.getByText('Succinea').className).toMatch(/\bitalic\b/)
  })
})
