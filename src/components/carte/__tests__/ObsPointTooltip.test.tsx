// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Tests — `<ObsPointTooltip>` (story backlog-popup-points-obs-cachees, AC-16).
 *
 * Le panneau est le composant PARTAGÉ entre la carte territoire (`ObsMap`) et la carte de
 * fiche espèce/taxon (`EspeceMap`). Il porte lui-même les garanties que ses appelants ne
 * doivent PAS avoir à répéter : déduplication, tri, plafond, honnêteté de l'en-tête (AC-13).
 *
 * ⚠️ Ces assertions sont la SEULE preuve de la story : Playwright tourne sans DB et le bypass
 * `obs_e2e_bypass` rend la fiche, jamais le GeoJSON de points. Un E2E vert ne prouve rien ici.
 */
import { describe, it, expect, vi } from 'vitest'
import { render, screen, fireEvent, within } from '@testing-library/react'
import ObsPointTooltip, { MAX_OBS_AFFICHEES } from '../ObsPointTooltip'

// ─── Fixtures ────────────────────────────────────────────────────────────────

/** Feature « fiche » : porte `d` (AC-3), aucun champ taxonomique (constant sur la carte). */
function obs(id: number, jour: string) {
  const [a, m] = [Number(jour.slice(0, 4)), Number(jour.slice(5, 7))]
  return { properties: { id, a, m, d: jour } }
}

/** Feature « territoire » d'avant `d` (réponse en cache) : nom + groupe + année/mois. */
function obsTerritoire(id: number, nom: string, a: number, m: number) {
  return { properties: { id, n: nom, nom_scientifique: `${nom} sp.`, groupe: 'Chordés', g2: 'Oiseaux', a, m } }
}

/** N observations de jours distincts et décroissants, servies dans un ordre arbitraire. */
function pile(n: number) {
  return Array.from({ length: n }, (_, i) => {
    const jour = `2024-${String((i % 12) + 1).padStart(2, '0')}-${String((i % 28) + 1).padStart(2, '0')}`
    return obs(i + 1, jour)
  })
}

const noop = () => {}

// ─── (d) L'en-tête ne ment jamais — les TROIS formes de D7 ───────────────────

describe('en-tête — trois formes (AC-10 / D7)', () => {
  it('N = 1 : ni libellé ni BARRE, la croix se pose dans le coin sans chevaucher la ligne', () => {
    // Spec `spec-panneau-point-carte-harmonise` : la barre sans libellé n'était qu'une bande
    // vide de 44 px. Piège n° 1 : la retirer seule ferait retomber la croix sur la première
    // ligne. La croix passe en absolu ET la liste réserve sa gouttière et sa hauteur ; l'une
    // sans l'autre recrée le chevauchement ou rogne la cible.
    const { container } = render(
      <ObsPointTooltip kind="observations" features={[obs(1, '2024-08-17')]} onClose={noop} />
    )

    const croix = screen.getByRole('button', { name: /fermer/i })
    expect(croix.className).toMatch(/\babsolute\b/)
    expect(croix.className).toMatch(/\btop-1\b/)
    expect(croix.className).toMatch(/\bright-1\b/)
    expect(croix.className).toMatch(/\bmin-w-11\b/)
    expect(screen.getByTestId('obs-point-liste').className).toMatch(/\bpr-12\b/)
    expect(screen.getByTestId('obs-point-liste').className).toMatch(/\bmin-h-13\b/)
    expect(container.querySelector('.border-b')).toBeNull()
    expect(container.textContent).not.toMatch(/1 observation/i)
    expect(container.textContent).not.toMatch(/observations/i)
  })

  it('N ≥ 2 : la barre porte libellé et croix, la croix reste dans le flux', () => {
    const { container } = render(
      <ObsPointTooltip kind="observations" features={pile(3)} onClose={noop} />
    )
    const croix = screen.getByRole('button', { name: /fermer/i })
    expect(croix.className).not.toMatch(/\babsolute\b/)
    expect(screen.getByTestId('obs-point-liste').className).not.toMatch(/\bpr-12\b/)
    expect(container.querySelector('.border-b')).not.toBeNull()
  })

  it('2 ≤ N ≤ 20 : « 12 observations », liste COMPLÈTE, aucune mention de tri', () => {
    const { container } = render(
      <ObsPointTooltip kind="observations" features={pile(12)} onClose={noop} />
    )

    expect(screen.getByText(/^12 observations$/)).toBeTruthy()
    expect(screen.getAllByTestId('obs-ligne')).toHaveLength(12)
    // Piège n° 2 : un contrat de tri posé sur une liste complète est du bruit.
    expect(container.textContent).not.toMatch(/plus récentes/i)
    expect(container.textContent).not.toMatch(/affichées/i)
  })

  it('N = 16 (p95 mesuré) : la pile s’affiche ENTIÈRE', () => {
    render(<ObsPointTooltip kind="observations" features={pile(16)} onClose={noop} />)
    expect(screen.getAllByTestId('obs-ligne')).toHaveLength(16)
    expect(screen.getByText(/^16 observations$/)).toBeTruthy()
  })

  it('N > 20 : compte « à ce point exact » + plage de dates + contrat de tri + 20 lignes', () => {
    render(<ObsPointTooltip kind="observations" features={pile(25)} onClose={noop} />)

    expect(screen.getByText(/^25 observations à ce point exact$/)).toBeTruthy()
    expect(screen.getByText(/^de 2024 à 2024$|^en 2024$/)).toBeTruthy()
    // « Les 20 plus récentes » n'est pas décoratif : c'est le CONTRAT DE TRI. Sans ces mots,
    // une liste tronquée est un échantillon d'origine inconnue.
    expect(screen.getByText(/^Les 20 plus récentes\b/)).toBeTruthy()
    expect(screen.getAllByTestId('obs-ligne')).toHaveLength(MAX_OBS_AFFICHEES)
  })

  it('N > 20 : aucun PIED de liste — l’en-tête l’a déjà dit, mieux et plus tôt', () => {
    const { container } = render(
      <ObsPointTooltip kind="observations" features={pile(25)} onClose={noop} />
    )
    expect(container.textContent).not.toMatch(/autres/i)
    expect(container.textContent).not.toMatch(/et \d+ de plus/i)
  })

  it('grande pile : le nombre est formaté en français (4 704, pas 4704)', () => {
    render(<ObsPointTooltip kind="observations" features={pile(4704)} onClose={noop} />)
    expect(screen.getByText(/^4\s704 observations à ce point exact$/)).toBeTruthy()
    expect(screen.getAllByTestId('obs-ligne')).toHaveLength(MAX_OBS_AFFICHEES)
  })

  it('plage de dates : « de 1998 à 2024 » quand la pile couvre plusieurs années', () => {
    const features = [
      ...pile(21),
      obs(999, '1998-04-03'),
    ]
    render(<ObsPointTooltip kind="observations" features={features} onClose={noop} />)
    expect(screen.getByText('de 1998 à 2024')).toBeTruthy()
  })
})

// ─── Revue de code — constats fermés ─────────────────────────────────────────

describe('revue — le panneau ne s’ouvre jamais sur du vide', () => {
  it('zéro feature ⇒ AUCUN panneau (pas une carte de 320 px à croix et à vide)', () => {
    // Le cas qui l'a motivée (le chemin cluster asynchrone d'`ObsMap`, sans garde de longueur)
    // n'existe plus depuis `backlog-clic-cluster-territoire`. La garantie reste ici : les
    // appelants restants construisent leur tableau depuis `queryRenderedFeatures`, dont la
    // non-vacuité n'est garantie par personne côté panneau.
    const { container } = render(<ObsPointTooltip kind="observations" features={[]} onClose={noop} />)
    expect(container.querySelector('[data-testid="obs-point-tooltip"]')).toBeNull()
  })

  it('un trou dans le tableau de features ne fait pas tomber la page', () => {
    const features = [obs(1, '2024-08-17'), null as never, obs(2, '2024-07-01')]
    render(<ObsPointTooltip kind="observations" features={features} onClose={noop} />)
    expect(screen.getAllByTestId('obs-ligne')).toHaveLength(2)
  })
})

describe('revue — `d` a UNE seule validation, partagée par les trois lecteurs', () => {
  it('`d` vide ne borne plus la plage à « de 0 à … »', () => {
    // `Number('')` vaut 0, et 0 est fini : la plage annonçait l'an zéro sur une donnée que
    // `formatJour` avait pourtant déjà jugée inaffichable.
    const features = [...pile(21).slice(0, 21), { properties: { id: 999, a: 2024, m: 8, d: '' } }]
    const { container } = render(
      <ObsPointTooltip kind="observations" features={features} onClose={noop} />
    )
    expect(container.textContent).not.toMatch(/de 0 à/)
  })

  it('`d` mal formé ne remonte plus artificiellement en tête des « 20 plus récentes »', () => {
    // `'2024-8-1' > '2024-08-17'` en ordre LEXICOGRAPHIQUE : sans validation partagée, la
    // valeur inaffichable prenait la première ligne du contrat de tri.
    const features = [
      { properties: { id: 1, a: 2024, m: 8, d: '2024-8-1' } },
      obs(2, '2024-08-17'),
    ]
    render(<ObsPointTooltip kind="observations" features={features} onClose={noop} />)
    expect(screen.getAllByTestId('obs-ligne')[0].textContent).toContain('17 août 2024')
  })
})

describe('revue — « à ce point exact » n’est dit que si c’est vrai', () => {
  const geo = (id: number, jour: string, lon: number, lat: number) => ({
    geometry: { type: 'Point', coordinates: [lon, lat] },
    properties: { id, a: Number(jour.slice(0, 4)), m: Number(jour.slice(5, 7)), d: jour },
  })

  it('coordonnées DIVERGENTES : la mention tombe, même avec pointExact par défaut', () => {
    // `queryRenderedFeatures(e.point, …)` interroge des PIXELS : à bas zoom, deux points
    // distants de plusieurs kilomètres tombent sous le même cercle rendu.
    const features = Array.from({ length: 25 }, (_, i) =>
      geo(i + 1, `2024-${String((i % 12) + 1).padStart(2, '0')}-01`, 2.5 + i * 0.01, 49.8)
    )
    render(<ObsPointTooltip kind="observations" features={features} onClose={noop} />)
    expect(screen.getByText(/^25 observations$/)).toBeTruthy()
    expect(screen.queryByText(/point exact/)).toBeNull()
  })

  it('coordonnées IDENTIQUES : la mention revient — c’est l’information la plus intéressante', () => {
    const features = Array.from({ length: 25 }, (_, i) =>
      geo(i + 1, `2024-${String((i % 12) + 1).padStart(2, '0')}-01`, 2.5, 49.8)
    )
    render(<ObsPointTooltip kind="observations" features={features} onClose={noop} />)
    expect(screen.getByText(/^25 observations à ce point exact$/)).toBeTruthy()
  })
})

describe('revue — Escape ne vole pas la touche d’un autre', () => {
  it('ignoré quand une modale est ouverte par-dessus la carte', () => {
    const onClose = vi.fn()
    const modale = document.createElement('div')
    modale.setAttribute('role', 'dialog')
    modale.setAttribute('aria-modal', 'true')
    document.body.appendChild(modale)

    render(<ObsPointTooltip kind="observations" features={pile(3)} onClose={onClose} />)
    fireEvent.keyDown(document, { key: 'Escape' })

    // Sinon fermer la modale referme aussi un panneau invisible sous elle, qu'aucun
    // « annuler » ne rouvre.
    expect(onClose).not.toHaveBeenCalled()
    document.body.removeChild(modale)
  })

  it('ignoré quand l’événement a déjà été consommé', () => {
    const onClose = vi.fn()
    render(<ObsPointTooltip kind="observations" features={pile(3)} onClose={onClose} />)
    const evt = new KeyboardEvent('keydown', { key: 'Escape', cancelable: true })
    evt.preventDefault()
    document.dispatchEvent(evt)
    expect(onClose).not.toHaveBeenCalled()
  })
})

// ─── AC-13 — la prop `truncated` ─────────────────────────────────────────────

describe('truncated (AC-13)', () => {
  it('truncated : l’en-tête dit « au moins N observations à ce point »', () => {
    render(
      <ObsPointTooltip kind="observations" features={pile(25)} truncated onClose={noop} />
    )
    expect(screen.getByText(/^au moins 25 observations à ce point$/)).toBeTruthy()
  })

  it('truncated : AUCUNE plage de dates — on ne reprend pas d’une main ce qu’on concède de l’autre', () => {
    const features = [...pile(21), obs(999, '1998-04-03')]
    const { container } = render(
      <ObsPointTooltip kind="observations" features={features} truncated onClose={noop} />
    )
    // Le jeu servi est « les 25 000 plus récentes » : sa borne basse n'est pas celle des
    // observations. Affirmer « de 1998 à 2024 » juste sous un « au moins N » serait faux.
    expect(container.textContent).not.toMatch(/de 1998 à/)
    expect(screen.getByText(/^au moins 22 observations à ce point$/)).toBeTruthy()
  })

  it('truncated à N = 1 : le libellé REVIENT — on n’avoue pas moins parce qu’il y a moins', () => {
    render(
      <ObsPointTooltip kind="observations" features={[obs(1, '2024-08-17')]} truncated onClose={noop} />
    )
    expect(screen.getByText(/^au moins 1 observation à ce point$/)).toBeTruthy()
  })
})

// ─── Amas ≠ point exact ──────────────────────────────────────────────────────

// ⚠️ Plus AUCUN appelant n'émet `pointExact={false}` depuis `backlog-clic-cluster-territoire`
// (le clic sur un amas zoome au lieu d'ouvrir ce panneau). Ces cas restent couverts parce que
// la prop, elle, reste : c'est le seul endroit où son contrat est encore prouvé.
describe('pointExact = false (aucun appelant aujourd’hui — contrat de la prop)', () => {
  it('n’écrit JAMAIS « à ce point exact » sur des features dispersées', () => {
    render(
      <ObsPointTooltip kind="observations" features={pile(25)} pointExact={false} onClose={noop} />
    )
    expect(screen.getByText(/^25 observations$/)).toBeTruthy()
    expect(screen.queryByText(/point exact/)).toBeNull()
  })

  it('même tronqué, l’aveu reste sans localisation', () => {
    render(
      <ObsPointTooltip
        kind="observations"
        features={pile(25)}
        pointExact={false}
        truncated
        onClose={noop}
      />
    )
    expect(screen.getByText(/^au moins 25 observations$/)).toBeTruthy()
  })
})

// ─── AC-1 — déduplication (portée par le composant, D6.3) ────────────────────

describe('déduplication sur properties.id (AC-1 / D4)', () => {
  it('deux occurrences du même id (chevauchement de tuile) comptent pour une', () => {
    const a = obs(1, '2024-08-17')
    const features = [a, obs(2, '2024-07-01'), { ...a }]
    render(<ObsPointTooltip kind="observations" features={features} onClose={noop} />)

    expect(screen.getByText(/^2 observations$/)).toBeTruthy()
    expect(screen.getAllByTestId('obs-ligne')).toHaveLength(2)
  })

  it('features SANS id : jamais fusionnées (l’absence d’identifiant n’est pas une identité)', () => {
    const sansId = [
      { properties: { a: 2024, m: 8 } },
      { properties: { a: 2024, m: 8 } },
      { properties: { a: 2024, m: 8 } },
    ]
    render(<ObsPointTooltip kind="observations" features={sansId} onClose={noop} />)
    expect(screen.getAllByTestId('obs-ligne')).toHaveLength(3)
  })
})

// ─── AC-12 — tri explicite ───────────────────────────────────────────────────

describe('tri décroissant explicite (AC-12)', () => {
  it('trie par `d` décroissant, quel que soit l’ordre de queryRenderedFeatures', () => {
    const features = [
      obs(1, '2019-03-02'),
      obs(2, '2024-08-17'),
      obs(3, '2021-11-30'),
    ]
    render(<ObsPointTooltip kind="observations" features={features} onClose={noop} />)

    const lignes = screen.getAllByTestId('obs-ligne').map((n) => n.textContent)
    expect(lignes[0]).toContain('17 août 2024')
    expect(lignes[1]).toContain('30 novembre 2021')
    expect(lignes[2]).toContain('2 mars 2019')
  })

  it('sans `d` (feed territoire), replie sur (année, mois) décroissants', () => {
    const features = [
      obsTerritoire(1, 'Mésange bleue', 2019, 3),
      obsTerritoire(2, 'Corneille noire', 2024, 8),
      obsTerritoire(3, 'Pinson des arbres', 2024, 2),
    ]
    render(<ObsPointTooltip kind="observations" features={features} groupeColors={{}} onClose={noop} />)

    const lignes = screen.getAllByTestId('obs-ligne').map((n) => n.textContent)
    expect(lignes[0]).toContain('Corneille noire')
    expect(lignes[1]).toContain('Pinson des arbres')
    expect(lignes[2]).toContain('Mésange bleue')
  })

  it('le plafond retient bien les PLUS RÉCENTES, pas les premières reçues', () => {
    // La plus récente arrive en dernier dans le tableau reçu.
    const features = [...pile(24).map((f, i) => obs(i + 1, `2001-01-${String((i % 28) + 1).padStart(2, '0')}`)), obs(999, '2024-12-31')]
    render(<ObsPointTooltip kind="observations" features={features} onClose={noop} />)
    expect(screen.getAllByTestId('obs-ligne')[0].textContent).toContain('31 décembre 2024')
  })
})

// ─── (d) La date est affichée au jour ────────────────────────────────────────

describe('rendu des lignes', () => {
  it('date au jour, mois en toutes lettres et en minuscule dans la phrase (AC-5)', () => {
    render(<ObsPointTooltip kind="observations" features={[obs(1, '2024-08-17')]} onClose={noop} />)
    expect(screen.getByText('17 août 2024')).toBeTruthy()
  })

  it('territoire : nom + nom scientifique + groupe + date au jour, plus aucune pastille', () => {
    // Spec `spec-panneau-point-carte-harmonise` : la route territoire sert `d`, la date a la
    // même forme que sur la fiche.
    const f = obsTerritoire(1, 'Corneille noire', 2024, 8)
    const { container } = render(
      <ObsPointTooltip
        kind="observations"
        features={[{ properties: { ...f.properties, d: '2024-08-06' } }]}
        groupeColors={{ 'Chordés': '#2d5016' }}
        onClose={noop}
      />
    )
    expect(screen.getByText('Corneille noire')).toBeTruthy()
    expect(screen.getByText('Corneille noire sp.')).toBeTruthy()
    expect(screen.getByText('Oiseaux')).toBeTruthy()
    expect(screen.getByText('6 août 2024')).toBeTruthy()
    expect(container.querySelector('.rounded-full')).toBeNull()
  })

  it('repli sans `d` (réponse en cache) : « mois an » en texte, minusculé', () => {
    const { container } = render(
      <ObsPointTooltip kind="observations" features={[obsTerritoire(1, 'Corneille noire', 2019, 7)]} onClose={noop} />
    )
    expect(screen.getByText('juillet 2019')).toBeTruthy()
    expect(container.querySelector('.rounded-full')).toBeNull()
  })

  it('premier du mois : « 1er », forme française', () => {
    render(<ObsPointTooltip kind="observations" features={[obs(1, '2024-08-01')]} onClose={noop} />)
    expect(screen.getByText('1er août 2024')).toBeTruthy()
  })

  it('repli année seule : « 2019 »', () => {
    render(
      <ObsPointTooltip kind="observations" features={[{ properties: { id: 1, n: 'Corneille noire', a: 2019 } }]} onClose={noop} />
    )
    expect(screen.getByText('2019')).toBeTruthy()
  })

  it('`d` malformé : repli sur (année, mois), jamais la chaîne brute', () => {
    const { container } = render(
      <ObsPointTooltip kind="observations" features={[{ properties: { id: 1, n: 'Corneille noire', a: 2024, m: 8, d: '2024-8-1' } }]} onClose={noop} />
    )
    expect(screen.getByText('août 2024')).toBeTruthy()
    expect(container.textContent).not.toContain('2024-8-1')
  })

  it('aucune date : pas de ligne de date, le nom seul', () => {
    const { container } = render(
      <ObsPointTooltip kind="observations" features={[{ properties: { id: 1, n: 'Corneille noire' } }]} onClose={noop} />
    )
    expect(screen.getAllByTestId('obs-ligne')[0].textContent).toBe('Corneille noire')
    expect(container.textContent).not.toMatch(/\d{4}/)
  })
})

// ─── (c) Une seule étiquette, partout — variante maille ──────────────────────

describe('variante maille 10 km (AC-7)', () => {
  it('rend le même châssis avec code et nombre d’observations', () => {
    render(<ObsPointTooltip kind="maille" code="E050N317" nbObs={1482} onClose={noop} />)

    // Story B10 (AC15) — la grille est nommée AVEC le code, dans l'en-tête : « E050N317 »
    // seul est un identifiant opaque dont rien ne dit qu'il désigne un carré de 10 km. Le
    // corps est ainsi libéré pour ce que le visiteur est venu chercher.
    expect(screen.getByText('Maille 10 km · E050N317')).toBeTruthy()
    expect(screen.getByText(/^1\s482 observations$/)).toBeTruthy()
    expect(screen.getByRole('button', { name: /fermer/i })).toBeTruthy()
  })

  it('B10/AC16 — affiche la période couverte, dans les mots de la pile de points', () => {
    render(
      <ObsPointTooltip kind="maille" code="E050N317" nbObs={1482} anMin={1998} anMax={2024} onClose={noop} />,
    )
    expect(screen.getByText('de 1998 à 2024')).toBeTruthy()
  })

  it('B10/AC16 — une seule année : « en 2019 », même formulation que la pile', () => {
    render(
      <ObsPointTooltip kind="maille" code="E050N317" nbObs={4} anMin={2019} anMax={2019} onClose={noop} />,
    )
    expect(screen.getByText('en 2019')).toBeTruthy()
  })

  it('B10/AC16 — bornes absentes, non finies ou INVERSÉES : le panneau se tait', () => {
    // ⛔ On ne rend rien plutôt que « de 2024 à 1998 » : une carte de répartition qui affirme
    // une plage fausse ment sur la seule chose que le visiteur ne peut pas recouper.
    const cas: [number | null | undefined, number | null | undefined][] = [
      [null, null],
      [undefined, undefined],
      [1998, null],
      [NaN, 2024],
      [2024, 1998],
    ]
    for (const [min, max] of cas) {
      const { unmount } = render(
        <ObsPointTooltip kind="maille" code="E050N317" nbObs={4} anMin={min} anMax={max} onClose={noop} />,
      )
      expect(screen.queryByText(/^(de .* à |en )/)).toBeNull()
      expect(screen.queryByText(/NaN/)).toBeNull()
      unmount()
    }
  })
})

// ─── (e) Accessible et imprimable ────────────────────────────────────────────

describe('a11y et impression (AC-14 / AC-15 / AC-4)', () => {
  it('Escape ferme le panneau — le popup MapLibre l’avait par accident', () => {
    const onClose = vi.fn()
    render(<ObsPointTooltip kind="observations" features={pile(3)} onClose={onClose} />)

    fireEvent.keyDown(document, { key: 'Escape' })
    expect(onClose).toHaveBeenCalledTimes(1)
  })

  it('le bouton de fermeture appelle onClose', () => {
    const onClose = vi.fn()
    render(<ObsPointTooltip kind="observations" features={pile(3)} onClose={onClose} />)

    fireEvent.click(screen.getByRole('button', { name: /fermer/i }))
    expect(onClose).toHaveBeenCalledTimes(1)
  })

  it('fond OPAQUE (.modern-card-solid) et masquage à l’impression (print:hidden)', () => {
    const { container } = render(
      <ObsPointTooltip kind="observations" features={pile(3)} onClose={noop} />
    )
    const panneau = container.querySelector('[data-testid="obs-point-tooltip"]')!

    // AC-4 : le fond translucide laissait transparaître les routes du fond de plan.
    expect(panneau.className).toContain('modern-card-solid')
    // AC-15 : sur le papier le clic n'existe plus — imprimer la réponse sans sa question.
    expect(panneau.className).toContain('print:hidden')
  })

  it('le panneau est une région labellisée', () => {
    render(<ObsPointTooltip kind="observations" features={pile(3)} onClose={noop} />)
    expect(screen.getByRole('region', { name: /observation/i })).toBeTruthy()
  })
})

// ─── AC-11 — le plafond est une constante nommée ─────────────────────────────

describe('plafond (AC-11 / D8)', () => {
  it('MAX_OBS_AFFICHEES vaut 20 et est exporté (jamais un littéral au point d’usage)', () => {
    expect(MAX_OBS_AFFICHEES).toBe(20)
  })
})

// ─── Série `backlog-noms-fr` (story 4, lot B) : le nom d'une observation ─────

/**
 * La route des points sert `n = COALESCE(nom_vern, lb_nom)` (le `nom_vern` TaxRef BRUT, une LISTE)
 * et `nom_scientifique = lb_nom`. Le panneau nomme l'espèce par `nomFrancaisEspece` (D-N4), le
 * latin en second, en italique ; sans nom français, le latin seul, une fois, en italique.
 */
describe('nom de l’observation (backlog-noms-fr)', () => {
  const point = (props: Record<string, unknown>) => ({ properties: { id: 1, groupe: 'Arthropodes', g2: 'Insectes', a: 2024, m: 5, ...props } })

  it('« Citron » en principal, *Gonepteryx rhamni* en italique dessous, jamais la liste brute', () => {
    render(
      <ObsPointTooltip
        kind="observations"
        features={[point({ r: '54383', n: 'Citron (Le), Limon (Le), Piéride du Nerprun (La)', nom_scientifique: 'Gonepteryx rhamni' })]}
        onClose={noop}
      />,
    )
    const ligne = screen.getByTestId('obs-ligne')
    expect(within(ligne).getByText('Citron')).not.toHaveClass('italic')
    expect(within(ligne).getByText('Gonepteryx rhamni')).toHaveClass('italic')
    expect(ligne.textContent).not.toMatch(/Limon|\(Le\)/)
  })

  it('espèce sans `nom_vern` (n = lb_nom par le COALESCE de la route) : le latin seul, une fois, en italique', () => {
    render(
      <ObsPointTooltip
        kind="observations"
        features={[point({ r: '999', n: 'Xus yus', nom_scientifique: 'Xus yus' })]}
        onClose={noop}
      />,
    )
    const ligne = screen.getByTestId('obs-ligne')
    const noms = within(ligne).getAllByText('Xus yus')
    expect(noms).toHaveLength(1)
    expect(noms[0]).toHaveClass('italic')
  })
})
