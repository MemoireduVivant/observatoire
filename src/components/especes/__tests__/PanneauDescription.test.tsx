// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Tests — `PanneauDescription` + helpers purs (story prep-postepic10-12).
 *
 * Helpers : troncature 2-3 phrases (D3), gate date géo rang≥classe (V5),
 * accroche date, intro de décrochage (V3). Composant : placeholder (node null),
 * résolution directe (extrait + lien espèce), remontée ancêtre (décrochage + mini
 * fil + lien supra), pire cas (état vide assumé, sans duplication des KPI), gate
 * date géo. `fetch` mocké.
 *
 * Story 25-3 — la card est repliable (`CollapsibleSidebarCard`, `defaultOpen={true}`).
 * ⚠️ Conséquence pour ce fichier : les tests d'ABSENCE (`queryBy… === null`) sont des
 * faux positifs candidats — ils passeraient TRIVIALEMENT sur une card repliée, en ne
 * testant plus rien. Chacun porte donc une assertion-TÉMOIN sur du contenu qui n'existe
 * que déplié. Le bloc « card repliable (25-3) » en fin de fichier est le seul à exercer
 * réellement l'état replié : sans lui, la suite reste verte sans rien prouver de 25-3.
 */
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { vi, describe, it, expect, beforeEach, afterEach } from 'vitest'
import { render, screen, waitFor, fireEvent, within } from '@testing-library/react'
import { expectNoA11yViolations } from '@/test/axe'
import PanneauDescription, {
  truncateToSentences,
  degradationIntro,
} from '../PanneauDescription'
import type { EspeceCatalogue } from '@/types/espece-catalogue'
import type { ActiveNode } from '@/store/slices/types'

// ───────────────────────── Fixtures catalogue ─────────────────────────

const rowAves: EspeceCatalogue = {
  cd_ref: 999,
  nom_valide: 'Parus major',
  nom_vern: 'Mésange charbonnière',
  group1_inpn: 'Oiseaux',
  group2_inpn: 'Oiseaux',
  regne: 'Animalia',
  phylum: 'Chordata',
  classe: 'Aves',
  ordre: 'Passeriformes',
  famille: 'Paridae',
  cd_ref_regne: 100,
  cd_ref_phylum: 200,
  cd_ref_classe: 300,
  cd_ref_ordre: 400,
  cd_ref_famille: 500,
  nb_obs: 1234,
  nb_communes: 50,
  lr_categorie: 'LC',
}

const catalogue: EspeceCatalogue[] = [rowAves]

/**
 * Déplie/replie « À propos » — le contenu est DÉMONTÉ au repli depuis 25-3.
 *
 * ⚠️ ASYNCHRONE depuis la story `backlog-accordeon-sidebar-animation-depli` : le
 * démontage est DIFFÉRÉ d'une fenêtre de sortie (`EXIT_MS`), le temps que la région
 * s'anime. Sans cette attente, toute assertion d'ABSENCE qui suit un repli lit le
 * DOM au milieu de la sortie et voit encore le contenu. `await` obligatoire.
 *
 * ⚠️ On attend la CONCORDANCE entre `aria-expanded` (qui bascule dans le tick du
 * clic) et la présence réelle de la région (différée) — pas un délai en dur, et pas
 * l'un des deux seuls : c'est leur désaccord au repos qui serait le bug.
 */
async function toggleApropos() {
  const bouton = screen.getByRole('button', { name: /À propos/ })
  fireEvent.click(bouton)
  await waitFor(() => {
    const region = document.getElementById(bouton.getAttribute('aria-controls')!)
    expect(region !== null).toBe(bouton.getAttribute('aria-expanded') === 'true')
  })
}

const especeNode: ActiveNode = { rang: 'espece', cdRef: 999, nom: 'Mésange charbonnière', espece: rowAves }
const classeNode: ActiveNode = { rang: 'classe', cdRef: 300, nom: 'Aves', nbObs: 5000, nbEspeces: 400 }
// Story prep-postepic10-15 — un ORDRE (cas Orthoptera) : exclu par l'ancien gating
// par rang, désormais affiché par présence du libellé géo seedé manuellement.
const ordreNode: ActiveNode = { rang: 'ordre', cdRef: 400, nom: 'Orthoptera', nbObs: 800, nbEspeces: 120 }

beforeEach(() => {
  vi.spyOn(console, 'error').mockImplementation(() => {})
})
afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

// ───────────────────────── Helpers purs ─────────────────────────

describe('truncateToSentences', () => {
  it('garde au plus 3 phrases et ajoute une ellipse', () => {
    const out = truncateToSentences('Phrase une. Phrase deux. Phrase trois. Phrase quatre.')
    expect(out).toBe('Phrase une. Phrase deux. Phrase trois. …')
  })
  it('laisse un texte court intact', () => {
    expect(truncateToSentences('Une seule phrase.')).toBe('Une seule phrase.')
  })
  it('gère le vide', () => {
    expect(truncateToSentences('   ')).toBe('')
  })
  it('borne en dur un texte sans ponctuation terminale (filet maxChars)', () => {
    const longSansPonct = 'mot '.repeat(200).trim() // 800 chars, aucun . ! ?
    const out = truncateToSentences(longSansPonct, 3, 320)
    expect(out.length).toBeLessThanOrEqual(322) // 320 + " …"
    expect(out.endsWith('…')).toBe(true)
    expect(out).not.toMatch(/mot$/) // ne coupe pas un mot en deux
  })
})

// `formatGeoDate` (plage chiffrée, story prep-postepic10-16) a été déplacé dans le module
// pur `src/lib/taxonDescriptions.ts` et y est testé (src/lib/__tests__/taxonDescriptions.test.ts).

describe('degradationIntro', () => {
  it('accorde le possessif au rang (et traduit le taxon — Story 18-43)', () => {
    // Story 18-43 — tous les rangs sont désormais traduits (fallback latin sinon).
    expect(degradationIntro('famille', 'Paridae')).toBe('Sa famille, les Mésanges')
    expect(degradationIntro('ordre', 'Passeriformes')).toBe('Son ordre, les Passereaux')
  })
  it('fallback latin pour un taxon hors mapping', () => {
    expect(degradationIntro('famille', 'Xyzidae')).toBe('Sa famille, les Xyzidae')
  })
  it('traduit le règne', () => {
    expect(degradationIntro('regne', 'Animalia')).toContain('Son règne, les')
    expect(degradationIntro('regne', 'Animalia')).toContain('Animaux')
  })
})

// ───────────────────────── Composant ─────────────────────────

describe('PanneauDescription — placeholder', () => {
  it('rend un placeholder discret et ne fetch pas quand node est null', () => {
    const fetchMock = vi.fn()
    vi.stubGlobal('fetch', fetchMock)
    render(<PanneauDescription node={null} catalogue={catalogue} />)
    expect(screen.getByText(/Sélectionnez un groupe dans la représentation ou une espèce dans la liste/i)).toBeInTheDocument()
    expect(fetchMock).not.toHaveBeenCalled()
  })
})

// Story prep-postepic10-13 (V5e) — signature « Mémoire du Vivant » en pied (slot Couches).
describe('PanneauDescription — signature « Mémoire du Vivant » (showSignature)', () => {
  it('absente par défaut', () => {
    vi.stubGlobal('fetch', vi.fn())
    render(<PanneauDescription node={null} catalogue={catalogue} />)
    // TÉMOIN (25-3) — sans lui, ce test resterait vert sur une card REPLIÉE, où la
    // signature serait absente pour une raison qui n'a rien à voir avec `showSignature`.
    expect(screen.getByText(/Sélectionnez un groupe dans la représentation/i)).toBeInTheDocument()
    expect(screen.queryByText('Mémoire du Vivant')).toBeNull()
  })

  it('rendue en pied quand showSignature (même au placeholder)', () => {
    vi.stubGlobal('fetch', vi.fn())
    render(<PanneauDescription node={null} catalogue={catalogue} showSignature />)
    expect(screen.getByText('Mémoire du Vivant')).toBeInTheDocument()
    expect(screen.getByText('Mémoire du Vivant').closest('a')!.getAttribute('href')).toBe('https://memoireduvivant.com')
  })
})

describe('PanneauDescription — résolution directe (espèce)', () => {
  it('affiche l\'extrait et un lien fiche vers /espece/{cd_ref}', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () =>
        new Response(JSON.stringify({ description: 'La mésange charbonnière est un passereau commun.', source_url: 'https://fr.wikipedia.org/wiki/x' }), { status: 200 })
      )
    )
    render(<PanneauDescription node={especeNode} catalogue={catalogue} />)
    await waitFor(() => expect(screen.getByText(/passereau commun/i)).toBeInTheDocument())
    const lien = screen.getByRole('link', { name: /Voir la fiche complète/i })
    expect(lien).toHaveAttribute('href', expect.stringContaining('/espece/999'))
    expect(lien).toHaveAttribute('href', expect.stringContaining('from='))
  })
})

describe('PanneauDescription — intro complète paragraphée (prep-postepic10-14)', () => {
  it('rend un <p> par paragraphe (\\n\\n) et NE tronque PLUS (pas de « … »)', async () => {
    const intro =
      'La mésange charbonnière est un passereau commun.\n\n' +
      'Elle fréquente les jardins toute l\'année.\n\n' +
      'Son chant est varié et puissant.'
    vi.stubGlobal(
      'fetch',
      vi.fn(async () =>
        new Response(JSON.stringify({ description: intro, source_url: 'https://fr.wikipedia.org/wiki/x' }), { status: 200 })
      )
    )
    const { container } = render(<PanneauDescription node={especeNode} catalogue={catalogue} />)
    await waitFor(() => expect(screen.getByText(/passereau commun/i)).toBeInTheDocument())

    // Les 3 paragraphes sont rendus comme du texte distinct (3e inclus = pas de troncature).
    expect(screen.getByText(/jardins toute l'année/i)).toBeInTheDocument()
    expect(screen.getByText(/chant est varié/i)).toBeInTheDocument()
    // Aucune ellipse de troncature.
    expect(container.textContent).not.toContain('…')
    // Au moins 3 <p> portant les paragraphes (le corps a la classe text-gray-700).
    const paras = container.querySelectorAll('p.text-gray-700')
    expect(paras.length).toBeGreaterThanOrEqual(3)
  })
})

describe('PanneauDescription — remontée ancêtre (dégradation)', () => {
  it('décroche « Sa famille, les … » et cible la fiche supra du nœud regardé', async () => {
    // espèce sans texte → la route renvoie null pour /espece/, texte pour la famille.
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL) => {
        const url = typeof input === 'string' ? input : input.toString()
        if (url.includes('/espece/')) return new Response(JSON.stringify({ description: null }), { status: 200 })
        if (url.includes('/famille/')) {
          return new Response(JSON.stringify({ description: 'Les Paridae sont des passereaux.', source_url: 'u' }), { status: 200 })
        }
        return new Response(JSON.stringify({ description: null }), { status: 200 })
      })
    )
    render(<PanneauDescription node={especeNode} catalogue={catalogue} onPinTaxon={() => {}} />)
    await waitFor(() => expect(screen.getByText(/Sa famille, les/i)).toBeInTheDocument())
    expect(screen.getByText(/Paridae sont des passereaux/i)).toBeInTheDocument()
    // Mini-fil d'héritage présent (nav ancêtres).
    expect(screen.getByRole('navigation', { name: /Ancêtres taxonomiques/i })).toBeInTheDocument()
  })
})

describe('PanneauDescription — pire cas (état vide assumé)', () => {
  it('affiche un état vide honnête, sans dupliquer les KPI, quand aucun ancêtre n\'est décrit', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({ description: null }), { status: 200 })))
    render(<PanneauDescription node={especeNode} catalogue={catalogue} />)
    await waitFor(() =>
      expect(screen.getByText(/pas encore de description disponible/i)).toBeInTheDocument()
    )
    // TÉMOIN (25-3) — le titre du nœud n'existe QUE déplié. Sans lui, les trois
    // assertions d'absence ci-dessous passeraient trivialement sur une card repliée :
    // vertes, et ne testant plus rien (c'est le mode d'échec attrapé en 25-2).
    expect(screen.getByText('Mésange charbonnière')).toBeInTheDocument()
    // Ne duplique JAMAIS les KPI (déjà affichés dans la card du nœud actif au-dessus).
    expect(screen.queryByText('Observations')).not.toBeInTheDocument()
    expect(screen.queryByText('Espèces')).not.toBeInTheDocument()
    expect(
      screen.queryByText((content) => content.replace(/\s/g, '') === '1234')
    ).not.toBeInTheDocument()
  })
})

describe('PanneauDescription — date géologique (V5 / 10-16 plage chiffrée)', () => {
  it('affiche la plage chiffrée pour un rang classe avec date_geo_ma + date_geo_ma_end', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () =>
        new Response(JSON.stringify({ description: 'Les oiseaux sont des vertébrés.', date_geo_ma: 201.4, date_geo_ma_end: 145, date_geo_label: 'Jurassique', source_url: 'u' }), { status: 200 })
      )
    )
    render(<PanneauDescription node={classeNode} catalogue={catalogue} />)
    await waitFor(() =>
      expect(
        screen.getByText(/Apparu au Jurassique \(-201 à -145 millions d'années\)/i)
      ).toBeInTheDocument()
    )
    const lien = screen.getByRole('link', { name: /Voir la fiche complète/i })
    expect(lien).toHaveAttribute('href', expect.stringContaining('/taxon/classe/300'))
  })

  // AC1/AC3 — un ORDRE (Orthoptera) affiche « Apparu au {label} » par présence du
  // libellé seedé manuellement, alors que l'ancien gating par rang l'excluait.
  it('affiche « Apparu au … » pour un ORDRE porteur d\'un libellé géo (10-15)', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () =>
        new Response(
          JSON.stringify({
            description: 'Les orthoptères sont des insectes.',
            date_geo_ma: null,
            date_geo_label: 'Carbonifère supérieur',
            source_url: 'u',
          }),
          { status: 200 }
        )
      )
    )
    render(<PanneauDescription node={ordreNode} catalogue={catalogue} />)
    await waitFor(() =>
      expect(screen.getByText(/Apparu au Carbonifère supérieur/i)).toBeInTheDocument()
    )
  })
})

// ───────────────────────── Card repliable (story 25-3) ─────────────────────────

/**
 * Le SEUL bloc qui exerce l'état REPLIÉ. Les 7 tests ci-dessus restent verts sans
 * modification parce que `defaultOpen={true}` : ils ne prouvent donc rien de 25-3.
 */
describe('PanneauDescription — card repliable (25-3)', () => {
  /** Mock `fetch` : description + attribution pour tout cd_ref interrogé. */
  function stubDescription(description = 'La mésange charbonnière est un passereau commun.') {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () =>
        new Response(
          JSON.stringify({ description, source_url: 'https://fr.wikipedia.org/wiki/x' }),
          { status: 200 },
        )
      )
    )
  }

  it('est OUVERTE au premier rendu (contrat defaultOpen={true} d’ADR-25-04)', async () => {
    stubDescription()
    render(<PanneauDescription node={especeNode} catalogue={catalogue} />)

    expect(screen.getByRole('button', { name: /À propos/ }).getAttribute('aria-expanded')).toBe('true')
    await waitFor(() => expect(screen.getByText(/passereau commun/i)).toBeInTheDocument())
  })

  it('le déclencheur est enveloppé dans un <h2> et « À propos » n’apparaît QU’UNE fois', () => {
    vi.stubGlobal('fetch', vi.fn())
    const { container } = render(<PanneauDescription node={null} catalogue={catalogue} />)

    // `headingLevel={2}` (AC1) — la structure de titres de `/especes` est préservée.
    const h2 = container.querySelector('h2')
    expect(h2).not.toBeNull()
    expect(h2!.contains(screen.getByRole('button', { name: /À propos/ }))).toBe(true)
    // Le `titleBar` interne a bien DISPARU : pas de second libellé « À propos ».
    expect(screen.getAllByText('À propos')).toHaveLength(1)
  })

  it('repliée : titre, corps, lien fiche et attribution sont ABSENTS du DOM ; la signature reste', async () => {
    stubDescription()
    const { container } = render(
      <PanneauDescription node={especeNode} catalogue={catalogue} showSignature />
    )
    await waitFor(() => expect(screen.getByText(/passereau commun/i)).toBeInTheDocument())

    await toggleApropos()

    // DÉMONTAGE réel (AC4) — pas `hidden`, pas `opacity-0`.
    expect(screen.queryByText('Mésange charbonnière')).toBeNull()
    expect(screen.queryByText(/passereau commun/i)).toBeNull()
    expect(screen.queryByRole('link', { name: /Voir la fiche complète/i })).toBeNull()
    expect(screen.queryByText(/CC BY-SA/i)).toBeNull()
    expect(screen.getByRole('button', { name: /À propos/ }).getAttribute('aria-expanded')).toBe('false')

    // La signature survit au repli (AC5 / D3) — elle est dans le slot `footer`.
    expect(screen.getByText('Mémoire du Vivant')).toBeInTheDocument()
    // La <section> reste la RACINE, repliée aussi (AC3 / D2 — @invariant de l'E2E).
    expect(container.firstElementChild).toBe(
      container.querySelector('section[aria-label="À propos du taxon"]')
    )

    // Re-cliquer remonte tout.
    await toggleApropos()
    expect(screen.getByText(/passereau commun/i)).toBeInTheDocument()
  })

  it('repliée sur la branche PLACEHOLDER : le texte part, la <section> reste la racine', async () => {
    vi.stubGlobal('fetch', vi.fn())
    const { container } = render(
      <PanneauDescription node={null} catalogue={catalogue} showSignature />
    )
    expect(screen.getByText(/Sélectionnez un groupe dans la représentation/i)).toBeInTheDocument()

    await toggleApropos()

    expect(screen.queryByText(/Sélectionnez un groupe dans la représentation/i)).toBeNull()
    expect(screen.getByText('Mémoire du Vivant')).toBeInTheDocument()
    // Combinaison la moins jouée — et celle qui casserait les 5 tests E2E (AC3).
    const section = container.querySelector('section[aria-label="À propos du taxon"]')
    expect(section).not.toBeNull()
    expect(container.firstElementChild).toBe(section)
  })

  it('sans showSignature : aucune signature, ni dépliée ni repliée', async () => {
    stubDescription()
    render(<PanneauDescription node={especeNode} catalogue={catalogue} />)
    await waitFor(() => expect(screen.getByText(/passereau commun/i)).toBeInTheDocument())
    expect(screen.queryByText('Mémoire du Vivant')).toBeNull()

    await toggleApropos()

    // TÉMOIN : le corps a bien disparu — la card est réellement repliée.
    expect(screen.queryByText(/passereau commun/i)).toBeNull()
    expect(screen.queryByText('Mémoire du Vivant')).toBeNull()
  })

  it('aucune violation axe, dépliée comme repliée', async () => {
    stubDescription()
    const { container } = render(
      <PanneauDescription node={especeNode} catalogue={catalogue} showSignature />
    )
    await waitFor(() => expect(screen.getByText(/passereau commun/i)).toBeInTheDocument())
    await expectNoA11yViolations(container)

    await toggleApropos()
    await expectNoA11yViolations(container)
  })
})

// ─── Story backlog-apropos-especes-optionnel (AC-5 / ADR-02) ───────────────────
//
// Le réglage `features.show_apropos_especes` gate l'INSTANCE du panneau dans la colonne
// de droite de `/especes` (`EspecesPageClient`), JAMAIS le composant. Le composant doit
// rester intégralement ignorant du réglage : la story 26-12 prévoit de le réutiliser via
// une prop `variant` pour le « cadre 2 » (fiche taxon inline), où « À propos » et
// « Apparu en… » sont 2 des 6 blocs d'une liste FERMÉE. Un flag lu ICI ferait passer
// cette liste de 6 blocs à 5 dès qu'un admin décoche — silencieusement, sans erreur,
// sans test rouge. D'où l'assertion statique ci-dessous : elle mord sur l'AJOUT du flag,
// là où un test comportemental resterait aveugle (le nouveau chemin serait simplement
// non exercé).

// Story backlog-smartphone-2 (D5, AC5) : dans la feuille plein écran de `/especes`, le titre
// « À propos » vit dans l'en-tête de feuille. Le chevron replierait le seul contenu de la feuille,
// à côté du X : l'enveloppe repliable n'est pas rendue, le contenu l'est à plat.
describe('PanneauDescription — masquerTitre (feuille plein écran, backlog-smartphone-2)', () => {
  function stubDescription() {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () =>
        new Response(
          JSON.stringify({ description: 'La mésange charbonnière est un passereau commun.', source_url: 'https://fr.wikipedia.org/wiki/x' }),
          { status: 200 },
        )
      )
    )
  }

  it('ni titre « À propos », ni bouton aria-expanded ; signature et lien fiche rendus', async () => {
    stubDescription()
    const { container } = render(
      <PanneauDescription node={especeNode} catalogue={catalogue} showSignature masquerTitre />
    )
    await waitFor(() => expect(screen.getByText(/passereau commun/i)).toBeInTheDocument())
    expect(screen.queryByText('À propos')).toBeNull()
    expect(container.querySelector('[aria-expanded]')).toBeNull()
    expect(container.querySelector('h2')).toBeNull()
    expect(screen.getByText('Mémoire du Vivant')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: /Voir la fiche complète/i })).toBeInTheDocument()
  })

  it('la <section aria-label="À propos du taxon"> reste la racine et le seul scroller', () => {
    vi.stubGlobal('fetch', vi.fn())
    const { container } = render(
      <PanneauDescription node={null} catalogue={catalogue} showSignature masquerTitre />
    )
    const racine = container.firstElementChild as HTMLElement
    expect(racine.tagName).toBe('SECTION')
    expect(racine.getAttribute('aria-label')).toBe('À propos du taxon')
    expect(racine.getAttribute('tabindex')).toBe('0')
    expect(racine.className).toMatch(/\boverflow-y-auto\b/)
    expect(racine.className).toMatch(/\boverscroll-contain\b/)
    expect(racine.querySelectorAll('.overflow-y-auto')).toHaveLength(0)
    expect(screen.getByText(/Sélectionnez un groupe dans la représentation/i)).toBeInTheDocument()
    expect(screen.getByText('Mémoire du Vivant')).toBeInTheDocument()
  })

  it('sans la prop, le rendu garde son titre et son chevron (grand gabarit inchangé)', () => {
    vi.stubGlobal('fetch', vi.fn())
    render(<PanneauDescription node={null} catalogue={catalogue} />)
    expect(screen.getByRole('button', { name: /À propos/ }).getAttribute('aria-expanded')).toBe('true')
  })

  it('ignorée en variant cadre (qui n’a déjà ni titre ni chevron)', () => {
    vi.stubGlobal('fetch', vi.fn())
    const { container } = render(
      <PanneauDescription node={null} catalogue={catalogue} variant="cadre" masquerTitre />
    )
    expect(container.querySelector('[aria-expanded]')).toBeNull()
    expect((container.firstElementChild as HTMLElement).className).not.toMatch(/overflow-y-auto/)
  })
})

/**
 * Retire commentaires de bloc et de ligne d'une source TSX.
 *
 * ⚠️ Sans ce strip, l'assertion ci-dessous rougirait sur un simple COMMENTAIRE — or ce
 * composant est massivement commenté, et le renvoi croisé de l'Epic 26 invite justement
 * l'auteur de 26-12 à y documenter ADR-02. Une garde qui punit sa propre documentation
 * finit supprimée par le premier qui la croise : elle mordrait alors sur *rien*. Le grep
 * porte donc sur le CODE seul, là où le flag serait réellement lu.
 */
const stripComments = (src: string) =>
  src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/.*$/gm, '$1')

describe('PanneauDescription — ignorant du réglage admin (AC-5, ADR-02)', () => {
  it('le module ne référence AUCUN flag `show_apropos_especes`', () => {
    const src = readFileSync(
      join(process.cwd(), 'src/components/especes/PanneauDescription.tsx'),
      'utf8'
    )
    const code = stripComments(src)
    // TÉMOIN d'efficacité du strip : le fichier EST commenté et le code, lui, garde son
    // identifiant. Sans ces deux lignes, un `stripComments` qui viderait tout rendrait les
    // deux assertions suivantes vraies pour toujours — la tautologie exacte qu'on fuit.
    expect(src).toMatch(/\/\*|\/\//)
    expect(code).toContain('export default function PanneauDescription')
    expect(code).not.toMatch(/show_apropos_especes/)
    expect(code).not.toMatch(/featuresConfig/)
  })

  it('rendu SANS aucune prop de flag, il rend son contenu', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () =>
        new Response(
          JSON.stringify({
            description: 'La mésange charbonnière est un passereau commun.',
            source_url: 'https://fr.wikipedia.org/wiki/x',
          }),
          { status: 200 },
        )
      )
    )
    render(<PanneauDescription node={especeNode} catalogue={catalogue} showSignature />)
    await waitFor(() => expect(screen.getByText(/passereau commun/i)).toBeInTheDocument())
  })
})

// ─── Story 26-12 (T4 / AC-12i) — la prop `variant`, ajout PUR ─────────────────────────
//
// Deux moitiés, et la première compte autant que la seconde :
//  (a) `'cadre'` retire EXACTEMENT quatre choses (dépli, signature, scroller, hauteur imposée)
//      et **rien d'autre** — la `<section aria-label="À propos du taxon">` reste la RACINE,
//      sinon le locator strict de `e2e/fiches-especes/panneau-description.spec.ts` se casse ;
//  (b) le défaut `'sidebar'` est INCHANGÉ. Cette moitié-là est un test de non-régression sur
//      un composant en production : c'est elle qui rend « ajout pur » vérifiable plutôt que
//      simplement affirmé.

describe('PanneauDescription — variant `cadre` (26-12, AC-12i)', () => {
  function stubDesc(description = 'Les oiseaux sont des vertébrés à plumes.') {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () =>
        new Response(JSON.stringify({ description, source_url: 'https://fr.wikipedia.org/wiki/Aves' }), { status: 200 })
      )
    )
  }

  const sectionOf = (container: HTMLElement) =>
    container.querySelector('section[aria-label="À propos du taxon"]') as HTMLElement

  it('la `<section aria-label="À propos du taxon">` reste la RACINE (locator E2E strict)', async () => {
    stubDesc()
    const { container } = render(
      <PanneauDescription node={classeNode} catalogue={catalogue} variant="cadre" />
    )
    await waitFor(() => expect(screen.getByText(/vertébrés à plumes/i)).toBeInTheDocument())
    // RACINE, pas « présent quelque part » : `firstElementChild` du conteneur de rendu.
    expect(container.firstElementChild).toBe(sectionOf(container))
    expect(container.querySelectorAll('section[aria-label="À propos du taxon"]')).toHaveLength(1)
  })

  it('aucun dépli : le contenu est rendu directement, sans `button[aria-expanded]`', async () => {
    stubDesc()
    const { container } = render(
      <PanneauDescription node={classeNode} catalogue={catalogue} variant="cadre" />
    )
    await waitFor(() => expect(screen.getByText(/vertébrés à plumes/i)).toBeInTheDocument())
    expect(container.querySelectorAll('button[aria-expanded]')).toHaveLength(0)
    // TÉMOIN : le contenu EST là sans avoir cliqué quoi que ce soit (pas d'absence vacante).
    expect(screen.getByText('Aves')).toBeInTheDocument()
  })

  it('aucune signature « Mémoire du Vivant », MÊME avec `showSignature` (D4 point 2)', async () => {
    stubDesc()
    render(
      <PanneauDescription node={classeNode} catalogue={catalogue} variant="cadre" showSignature />
    )
    await waitFor(() => expect(screen.getByText(/vertébrés à plumes/i)).toBeInTheDocument())
    expect(screen.queryByText('Mémoire du Vivant')).toBeNull()
  })

  it('aucun scroller propre ni hauteur imposée sur la `<section>` (anti double-ascenseur, D4 point 3/4)', async () => {
    stubDesc()
    const { container } = render(
      <PanneauDescription node={classeNode} catalogue={catalogue} variant="cadre" />
    )
    await waitFor(() => expect(screen.getByText(/vertébrés à plumes/i)).toBeInTheDocument())
    const cls = sectionOf(container).className
    expect(cls).not.toContain('overflow-y-auto')
    expect(cls).not.toContain('h-full')
    // ⭐ Correctif de revue — le `tabIndex` SUIT le scroller. En `'sidebar'` il rend une région
    // défilante atteignable au clavier (WCAG 2.1.1) ; ici D4 point 3 retire ce scroller, donc
    // le garder produirait un arrêt de tabulation MORT sur un conteneur ni interactif ni
    // défilant, anneau de focus compris, juste avant le premier lien utile. L'ascenseur est
    // celui du cadre 2 — c'est LUI qui porte le tabstop (cf. `RepresentationHost.test.tsx`).
    expect(sectionOf(container).hasAttribute('tabindex')).toBe(false)
  })

  it('branche PLACEHOLDER (node null) : même traitement, pas de dépli ni de signature', () => {
    const { container } = render(
      <PanneauDescription node={null} catalogue={catalogue} variant="cadre" showSignature />
    )
    // Les DEUX branches ont été converties ensemble (D4) : oublier le placeholder l'aurait
    // laissé porter le wrapper repliable — la branche qu'on regarde le moins.
    expect(container.firstElementChild).toBe(sectionOf(container))
    expect(container.querySelectorAll('button[aria-expanded]')).toHaveLength(0)
    expect(screen.queryByText('Mémoire du Vivant')).toBeNull()
    expect(screen.getByText(/Sélectionnez un groupe/)).toBeInTheDocument()
    const cls = sectionOf(container).className
    expect(cls).not.toContain('overflow-y-auto')
    expect(cls).not.toContain('h-full')
    expect(sectionOf(container).hasAttribute('tabindex')).toBe(false)
  })

  it('aucune violation axe en variant `cadre`', async () => {
    stubDesc()
    const { container } = render(
      <PanneauDescription node={classeNode} catalogue={catalogue} variant="cadre" />
    )
    await waitFor(() => expect(screen.getByText(/vertébrés à plumes/i)).toBeInTheDocument())
    await expectNoA11yViolations(container)
  })
})

describe('PanneauDescription — le défaut `sidebar` est INCHANGÉ (26-12, AC-12i)', () => {
  function stubDesc() {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () =>
        new Response(JSON.stringify({ description: 'Les oiseaux sont des vertébrés à plumes.' }), { status: 200 })
      )
    )
  }

  it.each([
    ['prop absente', undefined],
    ['variant="sidebar"', 'sidebar' as const],
  ])('%s : dépli + signature + scroller + `h-full` conservés', async (_label, variant) => {
    stubDesc()
    const { container } = render(
      <PanneauDescription
        node={classeNode}
        catalogue={catalogue}
        showSignature
        {...(variant ? { variant } : {})}
      />
    )
    await waitFor(() => expect(screen.getByText(/vertébrés à plumes/i)).toBeInTheDocument())
    expect(container.querySelectorAll('button[aria-expanded]')).toHaveLength(1)
    expect(screen.getByText('Mémoire du Vivant')).toBeInTheDocument()
    const section = container.querySelector('section[aria-label="À propos du taxon"]') as HTMLElement
    expect(section.className).toContain('overflow-y-auto')
    expect(section.className).toContain('h-full')
    // Moitié symétrique du correctif de revue : le scroller de la sidebar garde SON tabstop.
    // Sans cette assertion, retirer le `tabIndex` des DEUX variants resterait vert et rendrait
    // une région défilante inatteignable au clavier — la régression exactement inverse.
    expect(section.getAttribute('tabindex')).toBe('0')
    expect(section.className).toContain('focus-visible:outline-2')
  })
})

// ─── Story backlog-mobile-7 (D5) — le scroller coupe le chaînage du défilement ─────────
//
// La feuille « À propos » de `/especes` est plein écran et SANS scroll-lock (D7 de 28-3.3).
// Sa seule région défilante est la `<section>` du variant `'sidebar'` : sans
// `overscroll-contain`, pousser le texte en butée puis poursuivre le geste fait défiler la
// page derrière (le document défile dès qu'un pied éditorial est renseigné). La propriété
// agit sur le conteneur qui défile, elle ne peut donc vivre que sur cette `<section>`.
describe('PanneauDescription — `overscroll-contain` suit le scroller (backlog-mobile-7)', () => {
  const sectionOf = (container: HTMLElement) =>
    container.querySelector('section[aria-label="À propos du taxon"]') as HTMLElement

  it("variant `'sidebar'` (défaut) : la section qui défile porte `overscroll-contain`", () => {
    const { container } = render(<PanneauDescription node={null} catalogue={catalogue} />)
    const cls = sectionOf(container).className
    // Témoin : c'est bien le scroller, sinon la propriété n'aurait aucun effet.
    expect(cls).toContain('overflow-y-auto')
    expect(cls).toContain('overscroll-contain')
  })

  it("variant `'cadre'` : pas de scroller propre, donc pas d'`overscroll-contain`", () => {
    const { container } = render(<PanneauDescription node={null} catalogue={catalogue} variant="cadre" />)
    const cls = sectionOf(container).className
    expect(cls).not.toContain('overflow-y-auto')
    expect(cls).not.toContain('overscroll-contain')
  })
})

// ───────────────────────── Série `backlog-noms-fr` (story 4, lot B) ─────────────────────────

/**
 * L'en-tête nomme l'espèce par son nom français (`nomFrancaisEspece`, D-N4), jamais par la liste
 * `nom_vern` brute, le latin en second et en italique ; sans nom français, le latin seul, une fois,
 * en italique. Le latin d'un rang supra s'écrit en ROMAIN (D-N10).
 */
describe('PanneauDescription — en-tête : noms français (backlog-noms-fr)', () => {
  function stubVide() {
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({}), { status: 200 })))
  }
  const enTete = (container: HTMLElement) => container.querySelector('section[aria-label="À propos du taxon"] .mb-2') as HTMLElement

  it('espèce : « Citron » en titre, *Gonepteryx rhamni* en italique dessous, jamais la liste brute', () => {
    stubVide()
    const citron: EspeceCatalogue = { ...rowAves, cd_ref: 54383, nom_valide: 'Gonepteryx rhamni', nom_vern: 'Citron (Le), Limon (Le), Piéride du Nerprun (La)' }
    const node: ActiveNode = { rang: 'espece', cdRef: 54383, nom: 'Gonepteryx rhamni', espece: citron }
    const { container } = render(<PanneauDescription node={node} catalogue={[citron]} variant="cadre" />)
    const tete = enTete(container)
    expect(within(tete).getByText('Citron')).not.toHaveClass('italic')
    expect(within(tete).getByText('Gonepteryx rhamni')).toHaveClass('italic')
    expect(tete.textContent).not.toMatch(/Limon|\(Le\)/)
  })

  it('espèce sans nom français : le latin seul en titre, une fois, en italique ; le groupe en romain', () => {
    stubVide()
    const xus: EspeceCatalogue = { ...rowAves, cd_ref: 9, nom_valide: 'Xus yus', nom_vern: null, group2_inpn: 'Insectes' }
    const node: ActiveNode = { rang: 'espece', cdRef: 9, nom: 'Xus yus', espece: xus }
    const { container } = render(<PanneauDescription node={node} catalogue={[xus]} variant="cadre" />)
    const tete = enTete(container)
    const noms = within(tete).getAllByText('Xus yus')
    expect(noms).toHaveLength(1)
    expect(noms[0]).toHaveClass('italic')
    expect(within(tete).getByText('Insectes')).not.toHaveClass('italic')
  })

  it('rang supra : « Oiseaux » en titre, « Aves » dessous en ROMAIN', () => {
    stubVide()
    const { container } = render(<PanneauDescription node={classeNode} catalogue={catalogue} variant="cadre" />)
    const tete = enTete(container)
    expect(within(tete).getByText('Oiseaux')).toBeInTheDocument()
    expect(within(tete).getByText('Aves')).not.toHaveClass('italic')
  })
})
