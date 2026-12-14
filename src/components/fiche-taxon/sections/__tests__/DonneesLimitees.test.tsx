// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Tests Story 8-6 AC8 — `<DonneesLimitees>` (fallback < 5 obs).
 */
import { describe, it, expect } from 'vitest'
import { render, screen } from '@testing-library/react'
import DonneesLimitees from '../DonneesLimitees'

const OBS_FIXTURE = [
  { rang: 1, date: '2024-05-12', an: 2024, mois: 5, jour: 12, observateur: 'Anonyme' },
  { rang: 2, date: '2020-06-03', an: 2020, mois: 6, jour: 3,  observateur: 'Anonyme' },
]

describe('DonneesLimitees', () => {
  it('rend le titre "Données limitées"', () => {
    render(
      <DonneesLimitees
        nomScientifique="Lutra lutra"
        nbObs={2}
        observations={OBS_FIXTURE}
      />
    )
    expect(screen.getByRole('heading', { level: 2, name: /Données limitées/i })).toBeInTheDocument()
  })

  it('interpole le nom scientifique dans le paragraphe explicatif', () => {
    render(
      <DonneesLimitees
        nomScientifique="Lutra lutra"
        nbObs={2}
        observations={OBS_FIXTURE}
      />
    )
    const para = screen.getByText(/ne dispose que de 2 observations/i)
    expect(para.textContent).toContain('Lutra lutra')
  })

  it("singularise \"observation\" quand nbObs === 1", () => {
    render(
      <DonneesLimitees
        nomScientifique="Sp. unique"
        nbObs={1}
        observations={OBS_FIXTURE.slice(0, 1)}
      />
    )
    expect(screen.getByText(/ne dispose que de 1 observation\b/)).toBeInTheDocument()
  })

  it('rend <table> avec headers scope="col" Date + Observateur', () => {
    render(
      <DonneesLimitees
        nomScientifique="Lutra lutra"
        nbObs={2}
        observations={OBS_FIXTURE}
      />
    )
    const headers = screen.getAllByRole('columnheader')
    expect(headers).toHaveLength(2)
    expect(headers[0].getAttribute('scope')).toBe('col')
    expect(headers[1].getAttribute('scope')).toBe('col')
    expect(headers[0].textContent).toMatch(/Date/i)
    expect(headers[1].textContent).toMatch(/Observateur/i)
  })

  it('limite l\'affichage à 5 lignes max', () => {
    const many = Array.from({ length: 10 }, (_, i) => ({
      rang: i + 1,
      date: `2024-01-0${i % 9 + 1}`,
      an: 2024, mois: 1, jour: i % 9 + 1,
      observateur: 'Anonyme',
    }))
    render(
      <DonneesLimitees
        nomScientifique="Test"
        nbObs={10}
        observations={many}
      />
    )
    // 1 header row + 5 data rows max
    const rows = screen.getAllByRole('row')
    expect(rows.length).toBeLessThanOrEqual(6)
  })

  it('affiche "Anonyme" pour chaque observateur (AC2 anonymisation)', () => {
    render(
      <DonneesLimitees
        nomScientifique="Test"
        nbObs={2}
        observations={OBS_FIXTURE}
      />
    )
    expect(screen.getAllByText('Anonyme').length).toBeGreaterThanOrEqual(2)
  })

  it("affiche un message quand la liste d'observations est vide", () => {
    render(
      <DonneesLimitees
        nomScientifique="Test"
        nbObs={0}
        observations={[]}
      />
    )
    expect(screen.getByText(/Aucune observation à afficher/i)).toBeInTheDocument()
  })

  it("affiche un message dédié quand nbObs === 0 (aucune obs en base)", () => {
    render(
      <DonneesLimitees
        nomScientifique="Rarissima sp."
        nbObs={0}
        observations={[]}
      />
    )
    expect(screen.getByText(/n'a aucune observation enregistrée/i)).toBeInTheDocument()
    expect(screen.queryByText(/ne dispose que de/i)).not.toBeInTheDocument()
  })

  // ── Story 9-9 (AC3) : grain taxon ───────────────────────────────────────────

  it('grain="taxon" + nbObs=0 → message "Aucune espèce de la famille …"', () => {
    render(
      <DonneesLimitees
        nomScientifique="Canidae"
        nbObs={0}
        observations={[]}
        grain="taxon"
        libelleRang="Famille"
      />
    )
    const msg = screen.getByText(/Aucune espèce de la famille/i)
    // Série `backlog-noms-fr` : le nom français, en romain (« de la famille des Canidés »).
    expect(msg.textContent).toContain('de la famille des Canidés')
    // Pas de phrase grain espèce.
    expect(screen.queryByText(/n'a aucune observation enregistrée/i)).not.toBeInTheDocument()
  })

  it('grain="taxon" + nbObs=3 → "ne totalisent que 3 observations"', () => {
    render(
      <DonneesLimitees
        nomScientifique="Paridae"
        nbObs={3}
        observations={[]}
        grain="taxon"
        libelleRang="Famille"
      />
    )
    expect(screen.getByText(/ne totalisent que 3 observations/i)).toBeInTheDocument()
  })

  it('grain="taxon" + nbObs=1 → "ne totalisent que 1 observation" (singulier)', () => {
    render(
      <DonneesLimitees
        nomScientifique="Canidae"
        nbObs={1}
        observations={[]}
        grain="taxon"
        libelleRang="Famille"
      />
    )
    expect(screen.getByText(/ne totalisent que 1 observation\b/i)).toBeInTheDocument()
  })

  it('grain="taxon" + libelleRang="Règne" → "du règne" (article masculin contracté)', () => {
    render(
      <DonneesLimitees
        nomScientifique="Animalia"
        nbObs={0}
        observations={[]}
        grain="taxon"
        libelleRang="Règne"
      />
    )
    const msg = screen.getByText(/Aucune espèce du règne/i)
    expect(msg.textContent).toContain('du règne des Animaux')
  })

  it('grain="taxon" + libelleRang="Ordre" → "de l\'ordre" (élision)', () => {
    render(
      <DonneesLimitees
        nomScientifique="Carnivora"
        nbObs={2}
        observations={[]}
        grain="taxon"
        libelleRang="Ordre"
      />
    )
    expect(screen.getByText(/Les espèces de l'ordre/i)).toBeInTheDocument()
  })

  it('grain="taxon" + libelleRang="Embranchement" → "de l\'embranchement" (élision)', () => {
    render(
      <DonneesLimitees
        nomScientifique="Chordata"
        nbObs={0}
        observations={[]}
        grain="taxon"
        libelleRang="Embranchement"
      />
    )
    expect(screen.getByText(/Aucune espèce de l'embranchement/i)).toBeInTheDocument()
  })

  it('grain="taxon" masque la liste détaillée des observations', () => {
    render(
      <DonneesLimitees
        nomScientifique="Aves"
        nbObs={2}
        observations={[]}
        grain="taxon"
        libelleRang="Classe"
      />
    )
    expect(screen.queryByText(/Détails des observations disponibles/i)).not.toBeInTheDocument()
    expect(screen.queryByRole('table')).not.toBeInTheDocument()
  })

  // ── Story 18-1 : carte démasquée à côté du fallback ──────────────────────────

  it('par défaut, l\'énumération mentionne « distribution spatiale » (carte masquée)', () => {
    render(
      <DonneesLimitees nomScientifique="Lutra lutra" nbObs={2} observations={OBS_FIXTURE} />
    )
    expect(screen.getByText(/distribution spatiale/i)).toBeInTheDocument()
  })

  it('carteAffichee → retire « distribution spatiale » (pas de contradiction avec la carte rendue)', () => {
    render(
      <DonneesLimitees
        nomScientifique="Lutra lutra"
        nbObs={2}
        observations={OBS_FIXTURE}
        carteAffichee
      />
    )
    expect(screen.queryByText(/distribution spatiale/i)).not.toBeInTheDocument()
    // Les autres stats masquées restent mentionnées.
    expect(screen.getByText(/phénologie, classement par territoire/i)).toBeInTheDocument()
  })

  it('ne contient aucun graphique Nivo dans le rendu (source)', async () => {
    // Vérification statique : aucun import @nivo/* dans le composant.
    const fs = await import('fs')
    const path = await import('path')
    const url = await import('url')
    const here = path.dirname(url.fileURLToPath(import.meta.url))
    const source = fs.readFileSync(path.join(here, '..', 'DonneesLimitees.tsx'), 'utf8')
    const importLines = source.split('\n').filter((l) => /^import\b/.test(l)).join('\n')
    expect(importLines).not.toMatch(/@nivo/)
  })
})

/**
 * Série `backlog-noms-fr`, story 4 (D-N1, D-N10) : au grain taxon, le taxon se lit par son nom
 * français, en romain ; sans nom français, le latin seul, une fois, en romain. Le grain espèce garde
 * son binôme en italique.
 */
describe('DonneesLimitees — nom français du taxon supra (backlog-noms-fr)', () => {
  it('Aves : « Les espèces de la classe des Oiseaux », sans italique ni latin', () => {
    render(<DonneesLimitees nomScientifique="Aves" nbObs={2} observations={[]} grain="taxon" libelleRang="Classe" />)
    const p = screen.getByText(/Les espèces de la classe des Oiseaux ne totalisent/)
    expect(p.querySelector('em')).toBeNull()
    expect(p.textContent).not.toMatch(/Aves/)
  })

  it('famille absente du fichier : « de la famille Succineidae », le latin une fois', () => {
    render(<DonneesLimitees nomScientifique="Succineidae" nbObs={0} observations={[]} grain="taxon" libelleRang="Famille" />)
    const p = screen.getByText(/Aucune espèce de la famille Succineidae n'a été observée/)
    expect((p.textContent?.match(/Succineidae/g) ?? []).length).toBe(1)
    expect(p.querySelector('em')).toBeNull()
  })

  it('grain espèce : le binôme reste en italique', () => {
    render(<DonneesLimitees nomScientifique="Gonepteryx rhamni" nbObs={2} observations={[]} />)
    expect(screen.getByText('Gonepteryx rhamni').tagName).toBe('EM')
  })

  it('grain espèce nommée : « Citron (Gonepteryx rhamni) », le binôme en italique (backlog-noms-fr-4)', () => {
    const { container } = render(<DonneesLimitees nomScientifique="Gonepteryx rhamni" nomFrancais="Citron" nbObs={2} observations={[]} />)
    expect(container.querySelector('p')!.textContent).toMatch(/^Citron \(Gonepteryx rhamni\) ne dispose que de 2 observations/)
    expect(screen.getByText('Gonepteryx rhamni').tagName).toBe('EM')
  })
})
