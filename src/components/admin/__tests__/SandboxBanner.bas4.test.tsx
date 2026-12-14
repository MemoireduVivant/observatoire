// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story `backlog-bac-a-sable-admin-4-partage` (BAS-4) — **T4 / AC6, AC6bis, AC7, AC9 : le
 * bandeau qui rend vraie la phrase de BAS-3.**
 *
 * Le bandeau affirme depuis BAS-3 « votre configuration ne vit que dans l'adresse de cette
 * page ». C'était **faux** : une modification n'était transportée nulle part. Ces tests
 * vérifient la promesse, et surtout ses trois aveux (rien à emporter · ce qui ne voyage pas ·
 * trop lourd), parce que **le silence est le mensonge exact que tout le lot existe pour tuer**.
 */
import { render, renderHook, screen, fireEvent, act } from '@testing-library/react'
import { vi, describe, it, expect, beforeEach, afterEach } from 'vitest'
import { useEffect } from 'react'
import { SandboxBanner } from '../SandboxBanner'
import { SandboxChargeProvider, useSandboxCharge } from '../SandboxChargeProvider'
import { LIBELLE_SECTION } from '@/lib/previewCharge'
import { imageEnLigneIncompressible } from '@/test/donneesIncompressibles'
import { parsePreviewParam } from '@/lib/parsePreviewParam'
import { DEFAULT_ADMIN_CONFIG } from '@/lib/adminConfig'

/**
 * ⛔ **Des sections RÉELLES, jamais `{ a: 1 }`.** Depuis le correctif de revue du 2026-09-04, le
 * producteur valide chaque section contre `previewAdminConfigSchema.shape[cle]` : sur le bac à
 * sable le 403 part du middleware, donc le payload capturé n'a jamais vu Zod. Une valeur bidon
 * serait désormais RETIRÉE, et ces tests mesureraient le refus au lieu de mesurer l'aveu.
 */
const THEME = DEFAULT_ADMIN_CONFIG.theme
const COUCHES = DEFAULT_ADMIN_CONFIG.layers_config

/**
 * Remplit l'accumulateur au montage, comme le ferait une suite de `save()` refusés par le bac à
 * sable. ⚠️ Dans un `useEffect` : `render` de RTL l'exécute dans un `act`, et écrire l'état du
 * parent PENDANT le rendu déclencherait l'avertissement React « setState while rendering ».
 */
function Amorce({ entrees }: { entrees: [string, unknown][] }) {
  const { enregistrer } = useSandboxCharge()
  useEffect(() => {
    entrees.forEach(([k, v]) => enregistrer(k, v))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])
  return null
}

/**
 * ⚠️ **ASYNCHRONE depuis BAS-6** : la charge est compressée par `CompressionStream`, une API de
 * flux, donc le bandeau ne connaît son lien qu'au tick suivant. On laisse l'effet s'exécuter avant
 * d'asserter — sinon chaque test lirait l'état vide, c'est-à-dire un bandeau parfaitement honnête
 * mais qui n'a encore rien à dire.
 */
const rendre = async (entrees: [string, unknown][] = []) => {
  const rendu = render(
    <SandboxChargeProvider>
      <Amorce entrees={entrees} />
      <SandboxBanner />
    </SandboxChargeProvider>
  )
  // ⚠️ Plusieurs tours : l'amorce enregistre les entrées dans un effet, ce qui déclenche le
  // calcul, qui compresse la charge ENTIÈRE puis — s'il dépasse le budget — chaque section
  // séparément pour nommer la coupable. Un seul `setTimeout(0)` attrape un état intermédiaire.
  for (let tour = 0; tour < 6; tour++) {
    await act(async () => {
      await new Promise((resoudre) => setTimeout(resoudre, 5))
    })
  }
  return rendu
}

const cliquer = async (el: HTMLElement) => {
  await act(async () => {
    fireEvent.click(el)
  })
}

const boutonVoir = () => screen.getByRole('button', { name: /voir le résultat/i })
const boutonCopier = () => screen.getByRole('button', { name: /copier le lien/i })

beforeEach(() => {
  vi.unstubAllGlobals()
})
afterEach(() => {
  vi.restoreAllMocks()
})

describe('BAS-4 — la rédaction VERBATIM de BAS-0 est intacte', () => {
  it('la phrase du bandeau n’a pas bougé', async () => {
    await rendre()
    expect(
      screen.getByText(/Rien n’est enregistré, votre configuration ne vit que dans l’adresse/)
    ).toBeInTheDocument()
  })

  it('⛔ aucune promesse chiffrée ni exhaustive (interdits de BAS-0)', async () => {
    const { container } = await rendre([['theme', THEME]])
    const texte = container.textContent ?? ''
    for (const interdit of [
      'tous les réglages sont disponibles',
      'démonstration complète',
      'les 32 paramètres',
      'lien permanent',
    ]) {
      expect(texte.toLowerCase()).not.toContain(interdit)
    }
  })
})

describe('BAS-4 / AC6bis — l’état vide est HONNÊTE', () => {
  it('rien d’enregistré ⇒ les deux actions sont désactivées, avec la raison', async () => {
    await rendre()
    expect(boutonVoir()).toBeDisabled()
    expect(boutonCopier()).toBeDisabled()
    expect(boutonVoir()).toHaveAttribute('title', expect.stringContaining('modifiez un réglage'))
    expect(screen.getByText(/Aucun réglage à emporter/)).toBeInTheDocument()
  })

  // ⚠️ Les deux assertions de compte ont été RÉÉCRITES le 2026-09-12 (BAS-9, AC9/AC15) : la
  // phrase porte désormais la jauge (« · N / 6 000 caractères »), affichée dès qu'une charge
  // existe et non plus seulement en échec. Le `\.` d'origine les rendait menteuses.
  it('un réglage ⇒ les actions s’activent et le bandeau DIT combien il emporte', async () => {
    await rendre([['theme', THEME]])
    expect(boutonVoir()).toBeEnabled()
    expect(screen.getByText(/Ce lien emporte 1 réglage ·/)).toBeInTheDocument()
  })

  it('deux réglages ⇒ le compte suit (D9bis : le visiteur LIT ce que son lien contient)', async () => {
    await rendre([
      ['theme', THEME],
      ['layers_config', COUCHES],
    ])
    expect(screen.getByText(/Ce lien emporte 2 réglages ·/)).toBeInTheDocument()
  })
})

describe('BAS-4 / AC6 — ce qui ne voyage pas est NOMMÉ, en langage produit', () => {
  // ⚠️ `analytics_config`, et non plus `perimetre_regnes` : ce dernier voyage depuis
  // backlog-admin-04b (voir le cas inversé juste après). Il faut ici une clé hors périmètre PAR
  // DÉCISION que l'admin écrit réellement.
  it('un réglage hors périmètre est avoué par son nom produit, et le lien reste valide', async () => {
    await rendre([
      ['theme', THEME],
      ['analytics_config', { enabled: true }],
    ])
    expect(
      screen.getByText(new RegExp(`Ne voyage pas dans le lien.*${LIBELLE_SECTION.analytics_config}`))
    ).toBeInTheDocument()
    // ⛔ Le retrait ne tue pas le lien : le reste part quand même.
    expect(boutonVoir()).toBeEnabled()
  })

  it('backlog-admin-04b — INVERSÉ : `perimetre_regnes` voyage, le bandeau le compte et ne l’avoue plus', async () => {
    await rendre([
      ['theme', THEME],
      ['perimetre_regnes', { regnes: ['Animalia'] }],
    ])
    expect(screen.queryByText(/Ne voyage pas dans le lien/)).toBeNull()
    expect(screen.getByText(/Ce lien emporte 2 réglages ·/)).toBeInTheDocument()
  })

  it('⛔ aucun nom de clé technique n’est montré au visiteur', async () => {
    const { container } = await rendre([
      ['theme', THEME],
      ['perimetre_regnes', {}],
      ['app_mode', {}],
    ])
    const texte = container.textContent ?? ''
    expect(texte).not.toContain('perimetre_regnes')
    expect(texte).not.toContain('app_mode')
  })
})

describe('BAS-4 / AC7 (réécrit par BAS-9) — au-dessus du budget : l’image part, le lien reste', () => {
  // ⚠️ Incompressible depuis BAS-6 : 20 000 `A` fondent à une trentaine d'octets et ce test
  // devenait vert sans rien prouver. Une vraie image en ligne est déjà compressée.
  const gros = imageEnLigneIncompressible()

  /**
   * ⚠️ **RÉÉCRIT le 2026-09-12 (BAS-9, AC15), pas supprimé.** Ce cas asseyait le refus TOTAL —
   * « aucun lien, et le compte n'est pas affiché ». C'est précisément le comportement que le
   * retour terrain a condamné : le prospect investit dix minutes et repart avec rien. Il asseoit
   * donc la même exigence d'honnêteté sur le nouveau contrat : ce qui part est **nommé**, ce qui
   * reste est **emporté**, et l'aveu contradictoire que la revue de BAS-4 avait tué ne revient
   * pas (on ne montre pas « emporte 2 réglages » quand il n'en part qu'un).
   *
   * ⛔ Le refus total n'est pas dé-couvert pour autant : `SandboxBanner.bas9.test.tsx` l'atteint
   * par une section non amputable.
   */
  it('l’image est retirée et NOMMÉE, le reste voyage, les actions restent actives', async () => {
    await rendre([
      ['theme', THEME],
      ['logo', { ...DEFAULT_ADMIN_CONFIG.logo, data: gros }],
    ])
    expect(boutonVoir()).toBeEnabled()
    expect(boutonCopier()).toBeEnabled()
    expect(
      screen.getByText(new RegExp(`Trop lourd pour le lien.*${LIBELLE_SECTION.logo}`))
    ).toBeInTheDocument()
    // ⛔ Le compte dit la VÉRITÉ : un seul réglage voyage, pas les deux enregistrés.
    expect(screen.getByText(/Ce lien emporte 1 réglage ·/)).toBeInTheDocument()
    expect(screen.queryByText(/Aucun lien pour l’instant/)).not.toBeInTheDocument()
    // ⛔ Et le poids n'emprunte NI l'une NI l'autre des deux phrases existantes (AC5).
    expect(screen.queryByText(/Ne voyage pas dans le lien/)).not.toBeInTheDocument()
    expect(screen.queryByText(/N’a pas pu être emporté/)).not.toBeInTheDocument()
  })
})

describe('BAS-4 / AC9 — « Voir le résultat » ouvre un NOUVEAU DOCUMENT', () => {
  it('⛔ `window.open`, jamais une navigation douce', async () => {
    // Une navigation douce ne re-rend pas le `RootLayout` : la destination serait rendue
    // prévisualisée CÔTÉ SERVEUR pendant que tous les appels de données partiraient NUS — la
    // « moitié de page » que BAS-2 (D3) existe pour éviter, arrivant par l'autre porte.
    const open = vi.fn()
    vi.stubGlobal('open', open)
    await rendre([['theme', THEME]])
    await cliquer(boutonVoir())
    expect(open).toHaveBeenCalledTimes(1)
    const [url, cible, options] = open.mock.calls[0]
    expect(cible).toBe('_blank')
    expect(options).toContain('noopener')
    // ⛔ Le lien porte EXACTEMENT UN `preview` : le middleware refuse en bloc si
    // `getAll().length !== 1`, donc un doublon ne donnerait pas « un preview bizarre », il
    // donnerait ZÉRO preview — sur la page d'arrivée et sur toutes les suivantes.
    expect(new URL(url as string).searchParams.getAll('preview')).toHaveLength(1)
  })

  it('la cible est la RACINE, et la charge y fait un aller-retour sans perte', async () => {
    const open = vi.fn()
    vi.stubGlobal('open', open)
    // ⚠️ Un champ CONNU du schéma : `parsePreviewParam` valide à la lecture, donc Zod strippe
    // toute clé inconnue — une modification sur un champ inventé serait invisible au retour.
    const theme = { ...THEME, primary_ramp: ['#123456'] }
    await rendre([['theme', theme]])
    await cliquer(boutonVoir())
    const url = new URL(open.mock.calls[0][0] as string)
    expect(url.pathname).toBe('/')
    expect(parsePreviewParam(url.searchParams.get('preview'))).toEqual({ theme })
  })
})

describe('BAS-4 — « Copier le lien »', () => {
  it('met l’URL dans le presse-papiers et le dit', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined)
    vi.stubGlobal('navigator', { ...navigator, clipboard: { writeText } })
    await rendre([['theme', THEME]])
    await cliquer(boutonCopier())
    expect(writeText).toHaveBeenCalledTimes(1)
    expect(await screen.findByRole('button', { name: /lien copié/i })).toBeInTheDocument()
  })

  it('un échec du presse-papiers est AVOUÉ, jamais silencieux', async () => {
    vi.stubGlobal('navigator', {
      ...navigator,
      clipboard: { writeText: vi.fn().mockRejectedValue(new Error('refusé')) },
    })
    await rendre([['theme', THEME]])
    await cliquer(boutonCopier())
    expect(await screen.findByRole('button', { name: /copie impossible/i })).toBeInTheDocument()
  })
})

describe('BAS-4 — les aveux corrigés en revue adverse (2026-09-04)', () => {
  it('⛔ « j’ai réglé, mais rien ne voyage » n’est plus rendu par « modifiez un réglage »', async () => {
    // La phrase d'origine affirmait au visiteur qu'il n'avait RIEN fait, alors qu'il venait de
    // décocher un règne ET de régler les fiches. Un aveu qui se trompe de cause coûte
    // un diagnostic — c'est la faute que tout le lot existe pour tuer, à l'intérieur du remède.
    // ⚠️ `fiche_config` remplace `default_world`, portable depuis backlog-admin-04a : il faut ici
    // deux réglages qui, l'un comme l'autre, ne voyagent pas.
    // `analytics_config` remplace à son tour `perimetre_regnes`, portable depuis backlog-admin-04b.
    await rendre([
      ['analytics_config', { enabled: true }],
      ['fiche_config', { donnees_volumineuses_threshold: 30_000 }],
    ])
    expect(boutonVoir()).toBeDisabled()
    const titre = boutonVoir().getAttribute('title') ?? ''
    expect(titre).toContain('ne peut pas voyager')
    expect(titre).not.toContain('modifiez un réglage')
  })

  it('une section REFUSÉE par le schéma est avouée par une phrase DISTINCTE du hors-périmètre', async () => {
    // « ne voyage jamais » est une limite assumée ; « n'a pas pu être emporté » est un refus sur
    // une valeur particulière. Les confondre enverrait le visiteur chercher un bug là où il n'y
    // en a pas, et l'inverse.
    await rendre([
      ['theme', THEME],
      // Hors périmètre par décision (`app_mode` est portable depuis backlog-admin-04a,
      // `perimetre_regnes` depuis backlog-admin-04b).
      ['analytics_config', { enabled: true }],
      ['logo', { data: 'x' }],
    ])
    expect(
      screen.getByText(new RegExp(`Ne voyage pas dans le lien.*${LIBELLE_SECTION.analytics_config}`))
    ).toBeInTheDocument()
    expect(
      screen.getByText(new RegExp(`N’a pas pu être emporté.*${LIBELLE_SECTION.logo}`))
    ).toBeInTheDocument()
    expect(boutonVoir()).toBeEnabled()
  })

  it('⛔ une fenêtre BLOQUÉE est avouée — sans ce test le bouton ne faisait rien, en silence', async () => {
    // Cas courant sur une démonstration : bloqueur de pop-ups, politique d'entreprise, Safari
    // strict. `window.open` rend `null` et le visiteur en conclut que le produit est cassé.
    vi.stubGlobal('open', vi.fn().mockReturnValue(null))
    await rendre([['theme', THEME]])
    fireEvent.click(boutonVoir())
    expect(screen.getByRole('button', { name: /fenêtre bloquée/i })).toBeInTheDocument()
  })

  it('⛔ l’accumulateur garde une COPIE : muter l’objet de l’écran après coup ne change rien', async () => {
    // L'accumulateur est le témoin de « ce que l'écran vient de POSTER ». Un écran qui mute son
    // objet de state en place après le refus ferait sinon voyager dans le lien une valeur que le
    // POST n'a jamais portée — et le bandeau annoncerait un réglage pour un autre.
    // ⚠️ On interroge l'ACCUMULATEUR, pas le bandeau : le bandeau mémoïse sa charge, donc un
    // test qui cliquerait juste après la mutation resterait vert SANS le clone (mesuré).
    const { result } = renderHook(() => useSandboxCharge(), { wrapper: SandboxChargeProvider })
    const theme: Record<string, unknown> = { ...THEME }
    act(() => result.current.enregistrer('theme', theme))
    theme.primary_ramp = ['#ff0000']
    expect(result.current.entrees.get('theme')).toEqual(THEME)
  })
})
