// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Tests — PerimetreAccueilClient (ex-AdminHomeClient, story backlog-admin-14a) : monde servi par la racine `/`
 * (story backlog-monde-par-defaut-url-racine, volet AC5). L'« État des lieux » et « Voir mon site »
 * (AC5.6, AC16) sont restés sur l'Accueil : `AdminHomeClient.test.tsx`.
 *
 * Le hook `useAdminConfig` est mocké pour observer les écritures sans réseau. Story
 * backlog-admin-13b : l'écran s'enregistre par la barre, en UN lot (`saveMany`).
 */
import React from 'react'
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, within, fireEvent, act } from '@testing-library/react'
import type { AppMode, Monde } from '@/lib/appModeCore'
import type { ChangementAdmin, ResultatLot } from '@/hooks/useAdminConfig'

const mockRefresh = vi.fn()
// Story backlog-admin-14a (AC5) : après un `app_mode` enregistré, l'écran rafraîchit le layout.
vi.mock('next/navigation', () => ({
  useRouter: () => ({ refresh: mockRefresh, push: vi.fn() }),
  usePathname: () => '/admin/perimetre',
}))

type SaveManyFn = (changes: ChangementAdmin[]) => Promise<ResultatLot | null>
const reussite: SaveManyFn = async (changes) => ({
  updated_at: Object.fromEntries(changes.map((c) => [c.key, '2026-10-04T08:00:00.000Z'])),
  versions: Object.fromEntries(changes.map((c) => [c.key, `v2-${c.key}`])),
})
// Story backlog-admin-13b : l'écran s'enregistre par la barre, en UN lot (`saveMany`).
const saveMany = vi.fn<SaveManyFn>(reussite)
vi.mock('@/hooks/useAdminConfig', () => ({
  useAdminConfig: () => ({
    saveMany,
    notify: vi.fn(),
    toast: { visible: false, message: '', isError: false },
    // Faux ici : ces tests décrivent le régime NORMAL (instance authentifiée).
    dernierRefusSandbox: () => false,
    dernierConflit: () => [],
    dernierCodeEchec: () => null,
    dernierEchec: () => null,
    ouvrirPreview: vi.fn(),
  }),
}))

/** Toutes les écritures des lots, `[clé, valeur]`. */
const ecrits = () => saveMany.mock.calls.flatMap(([changes]) => changes.map((c) => [c.key, c.data]))
const barre = () => screen.queryByTestId('save-bar')

import { PerimetreAccueilClient } from '../PerimetreAccueilClient'


function renderHome(mode: AppMode, world: Monde | null) {
  return render(
    <PerimetreAccueilClient
      initialMode={mode}
      initialDefaultWorld={world}
      // Story backlog-perimetre-regnes-admin — ces tests-ci portent sur le monde servi
      // par la racine. Base mono-règne ⇒ la section « Règnes affichés » n'est pas rendue
      // (rien à arbitrer), donc elle n'interfère avec aucune de leurs assertions.
      initialPerimetreRegnes={null}
      regnesPresents={[{ regne: 'Animalia', nbTaxons: 9541, nbEspeces: 7917, nbObs: 3250695 }]}
    />,
  )
}

/** Le radiogroup « À l'ouverture… », ou `null` s'il n'est pas rendu. */
function radiogroup() {
  return screen.queryByRole('radiogroup', { name: /à l’ouverture/i })
}

/** Story backlog-admin-15 : les trois types d'application forment un radiogroup. */
const typesAppli = () => screen.getByRole('radiogroup', { name: /type d.application/i })
const choixType = (nom: RegExp) => within(typesAppli()).getByRole('radio', { name: nom })

/** Clique une option du radiogroup. ⚠️ Depuis BAS-8, ce geste n'écrit plus : il AFFICHE. */
async function clickMonde(nom: RegExp) {
  await act(async () => {
    fireEvent.click(within(radiogroup()!).getByRole('radio', { name: nom }))
  })
}

/**
 * « Enregistrer » de la barre, **c'est lui qui poste**, et non le clic sur la carte ou sur
 * l'option (BAS-8). Story backlog-admin-13b : sans modification, il n'y a pas de barre.
 */
async function enregistrerTypeAppli() {
  const b = barre()
  if (!b) return
  await act(async () => {
    fireEvent.click(within(b).getByRole('button', { name: /^enregistrer$/i }))
  })
}

beforeEach(() => {
  saveMany.mockReset()
  saveMany.mockImplementation(reussite)
})

describe('AC5.1 — les radios n’existent QUE en mode dual (D9)', () => {
  it('mode dual → radiogroup rendu, avec 2 options', () => {
    renderHome('dual', 'territoire')
    const group = radiogroup()
    expect(group).not.toBeNull()
    expect(within(group!).getAllByRole('radio')).toHaveLength(2)
  })

  it('mode territoire → radiogroup ABSENT DU DOM (ni grisé, ni inerte)', () => {
    renderHome('territoire', 'espece')
    expect(radiogroup()).toBeNull()
    // Story backlog-admin-15 : seuls restent les trois types d'application.
    expect(screen.queryAllByRole('radio')).toHaveLength(3)
    expect(within(typesAppli()).getAllByRole('radio')).toHaveLength(3)
  })

  it('mode espece → radiogroup absent du DOM', () => {
    renderHome('espece', 'territoire')
    expect(radiogroup()).toBeNull()
  })
})

describe('AC5.2 — phrase de mémoire hors dual (D10)', () => {
  it('stocké ≠ effectif → les DEUX phrases, la 2e portant la valeur STOCKÉE', () => {
    renderHome('territoire', 'espece')
    const p = screen.getByText(/c’est le\s+seul monde publié/i)
    expect(p.textContent).toMatch(/arrivent sur\s+Territoires/i)
    expect(p.textContent).toMatch(/choix d’ouverture \(\s*Espèces\s*\)/i)
    expect(p.textContent).toMatch(/redeviendra actif/i)
  })

  it('stocké ≡ effectif → seconde phrase COUPÉE (on ne prévient pas d’un non-changement)', () => {
    renderHome('espece', 'espece')
    const p = screen.getByText(/c’est le\s+seul monde publié/i)
    expect(p.textContent).toMatch(/arrivent sur\s+Espèces/i)
    expect(p.textContent).not.toMatch(/choix d’ouverture/i)
  })

  it('aucune valeur stockée → seconde phrase ABSENTE (pas de « Territoires » fantôme)', () => {
    renderHome('espece', null)
    const p = screen.getByText(/c’est le\s+seul monde publié/i)
    expect(p.textContent).not.toMatch(/choix d’ouverture/i)
  })

  it('la phrase de mémoire n’apparaît PAS en mode dual (le contrôle y est interactif)', () => {
    renderHome('dual', 'espece')
    expect(screen.queryByText(/seul monde publié/i)).toBeNull()
  })

  /**
   * ⛔ **Le cas que BAS-8 a rendu ATTEIGNABLE, et qui n'était couvert par rien** (relevé en revue
   * adverse). Le mot employé par la phrase est « **conservé** » : c'est une affirmation de
   * PERSISTANCE, elle ne peut donc parler que de la base. Avant BAS-8 le clic écrivait, donc
   * l'état affiché ÉTAIT le stocké et lire `world` était juste par accident. Depuis que le clic
   * n'écrit plus, un admin qui bascule l'option puis change de mode sans enregistrer lisait
   * « votre choix d'ouverture (Espèces) est conservé » avec RIEN en base — la classe exacte de
   * phrase rassurante et fausse que cette story existe pour tuer, réintroduite par elle.
   */
  it('⛔ un choix d’ouverture NON ENREGISTRÉ ne se présente jamais comme « conservé »', async () => {
    renderHome('dual', null) // rien en base
    await clickMonde(/espèces/i) // l'admin bascule l'ouverture sur Espèces… sans enregistrer
    await act(async () => {
      // …puis quitte le mode dual par l'AUTRE monde — sinon le choix rejoint le monde effectif
      // et la phrase se coupe d'elle-même, ce qui rendrait ce test tautologique (mutation vérifiée).
      fireEvent.click(choixType(/^Territoires/))
    })
    // La phrase de mémoire est là (mode non-dual), mais sa SECONDE moitié doit rester muette :
    // il n'y a aucun choix conservé, seulement un choix affiché.
    const p = screen.getByText(/c’est le\s+seul monde publié/i)
    expect(p.textContent).not.toMatch(/choix d’ouverture/i)
    expect(p.textContent).not.toMatch(/est conservé/i)
  })
})

describe('AC5.3 / AC5.4 — écriture optimiste + rollback (D11, INV-A étendu)', () => {
  /**
   * ⚠️ **Amendé par BAS-8 : la persistance n'est plus IMMÉDIATE, elle est BOUTONNÉE.** Les trois
   * réglages de cet écran postaient au clic direct, seuls du back-office à le faire — le visiteur
   * apprenait une grammaire sur neuf sections et elle ne marchait pas sur la dixième. ⛔ Ce qui ne
   * bouge PAS et reste gardé ici : la clé écrite (INV-A étendu) et le rollback.
   */
  it('clic → POST de default_world, émis par le BOUTON « Enregistrer »', async () => {
    renderHome('dual', 'territoire')

    await clickMonde(/espèces/i)
    // ⛔ AC négatif : le clic seul n'écrit rien.
    expect(saveMany).not.toHaveBeenCalled()

    await enregistrerTypeAppli()

    // INV-A étendu : on n'écrit QUE `default_world` — jamais app_mode, jamais features.
    expect(ecrits()).toEqual([['default_world', { world: 'espece' }]])
    expect(within(radiogroup()!).getByRole('radio', { name: /espèces/i })).toHaveAttribute('aria-checked', 'true')
  })

  // Story backlog-admin-13b : la barre GARDE le réglage après un échec (au lieu de le rabattre) ;
  // « Annuler » rend la valeur persistée.
  it('échec du lot → la sélection reste au brouillon, « Annuler » rend la valeur persistée', async () => {
    saveMany.mockResolvedValue(null) // `saveMany` rend null quand le lot n'est pas passé
    renderHome('dual', 'territoire')

    await clickMonde(/espèces/i)
    await enregistrerTypeAppli()

    expect(within(radiogroup()!).getByRole('radio', { name: /espèces/i })).toHaveAttribute('aria-checked', 'true')
    await act(async () => {
      fireEvent.click(within(barre()!).getByRole('button', { name: 'Annuler' }))
    })
    expect(within(radiogroup()!).getByRole('radio', { name: /territoires/i })).toHaveAttribute('aria-checked', 'true')
  })

  it('re-clic sur l’option déjà active → aucune écriture', async () => {
    renderHome('dual', 'territoire')
    await clickMonde(/territoires/i)
    expect(barre()).toBeNull()
    await enregistrerTypeAppli()
    expect(saveMany).not.toHaveBeenCalled()
  })

  // ⚠️ Le cas `world === null` (instance vierge) est celui qui divergeait : le coché est
  // dérivé de la valeur EFFECTIVE, la garde de non-écriture comparait à la valeur STOCKÉE.
  // Résultat : un clic sur l'option déjà cochée partait quand même en POST. Le test
  // ci-dessus ne le voyait pas — il fournit un `initialDefaultWorld` non-null.
  it('re-clic sur l’option cochée → aucune écriture, MÊME sans valeur stockée', async () => {
    renderHome('dual', null)
    expect(within(radiogroup()!).getByRole('radio', { name: /territoires/i })).toHaveAttribute('aria-checked', 'true')
    await clickMonde(/territoires/i)
    expect(barre()).toBeNull()
    await enregistrerTypeAppli()
    expect(saveMany).not.toHaveBeenCalled()
  })
})

describe('AC5.5 — a11y', () => {
  it('role="radiogroup" étiqueté + aria-checked sur chaque option', () => {
    renderHome('dual', 'espece')
    const group = radiogroup()
    expect(group).not.toBeNull()
    const radios = within(group!).getAllByRole('radio')
    expect(radios.map((r) => r.getAttribute('aria-checked'))).toEqual(['false', 'true'])
  })

  // Pattern WAI-ARIA radiogroup : le groupe n'expose QU'UN arrêt de tabulation, porté par
  // l'option cochée. Sans roving tabindex, `role="radiogroup"` annonce un contrat que le
  // clavier ne tient pas.
  it('roving tabindex — un seul arrêt de tabulation, sur l’option cochée', () => {
    renderHome('dual', 'espece')
    const radios = within(radiogroup()!).getAllByRole('radio')
    expect(radios.map((r) => r.getAttribute('tabindex'))).toEqual(['-1', '0'])
  })

  it('les flèches déplacent la sélection ET le focus (et n’écrivent pas — BAS-8)', async () => {
    renderHome('dual', 'territoire')
    const radios = within(radiogroup()!).getAllByRole('radio')

    await act(async () => {
      fireEvent.keyDown(radios[0], { key: 'ArrowDown' })
    })

    // ⛔ Même porte que le clic, donc même règle : le geste AFFICHE, la barre ÉCRIT.
    expect(saveMany).not.toHaveBeenCalled()
    expect(within(radiogroup()!).getByRole('radio', { name: /espèces/i })).toHaveAttribute('aria-checked', 'true')
    expect(document.activeElement).toBe(radios[1])

    await enregistrerTypeAppli()
    expect(ecrits()).toEqual([['default_world', { world: 'espece' }]])
  })

  // `aria-disabled` et non `disabled` : un contrôle `disabled` quitte l'ordre de
  // tabulation pendant le POST, le navigateur renvoie le focus sur <body>, et
  // l'utilisateur clavier est éjecté en haut du document.
  it('les options ne sont jamais `disabled` (le no-op passe par le handler)', () => {
    renderHome('dual', 'espece')
    for (const r of within(radiogroup()!).getAllByRole('radio')) {
      expect(r).not.toBeDisabled()
    }
  })
})

describe('backlog-admin-14a / AC5 — le menu suit le nouveau mode sans rechargement manuel', () => {
  beforeEach(() => mockRefresh.mockClear())

  /** Choisit un type d'application (le geste AFFICHE, depuis BAS-8). */
  async function choisirMode(nom: RegExp) {
    await act(async () => {
      fireEvent.click(choixType(nom))
    })
  }

  it('`app_mode` enregistré ⇒ `router.refresh()` (le layout relit le mode, le menu suit)', async () => {
    renderHome('dual', 'territoire')
    await choisirMode(/^Territoires/)
    await enregistrerTypeAppli()
    expect(ecrits()).toEqual([['app_mode', { mode: 'territoire' }]])
    expect(mockRefresh).toHaveBeenCalledTimes(1)
  })

  it('⛔ écriture refusée ⇒ aucun rafraîchissement : la base n’a pas changé', async () => {
    saveMany.mockResolvedValue(null)
    renderHome('dual', 'territoire')
    await choisirMode(/^Territoires/)
    await enregistrerTypeAppli()
    expect(mockRefresh).not.toHaveBeenCalled()
  })

  it('seul le monde d’ouverture change ⇒ aucun rafraîchissement : le menu n’en dépend pas', async () => {
    renderHome('dual', 'territoire')
    await clickMonde(/espèces/i)
    await enregistrerTypeAppli()
    expect(ecrits()).toEqual([['default_world', { world: 'espece' }]])
    expect(mockRefresh).not.toHaveBeenCalled()
  })
})

// ─── Story backlog-admin-13b : la page au kit ─────────────────────────────────────────────────

describe('backlog-admin-13b (AC5, AC6) : deux cartes du kit, une date chacune', () => {
  const REGNES_BASE_REELLE = [
    { regne: 'Animalia', nbTaxons: 9541, nbEspeces: 7917, nbObs: 3250695 },
    { regne: 'Plantae', nbTaxons: 6, nbEspeces: 2, nbObs: 12 },
  ]
  const rendre = () =>
    render(
      <PerimetreAccueilClient
        initialMode="dual"
        initialDefaultWorld="territoire"
        initialPerimetreRegnes={null}
        regnesPresents={REGNES_BASE_REELLE}
        modifieLe={{ typeApplication: '01/10/2026 à 09:00', regnes: null }}
      />,
    )
  const carteDe = (titre: RegExp) => screen.getByRole('heading', { name: titre }).closest('.modern-card') as HTMLElement

  it('chaque carte qui écrit une clé porte sa date au format unique ; aucune date sans ligne', () => {
    rendre()
    expect(within(carteDe(/type d.application/i)).getByText('Modifié le 01/10/2026 à 09:00')).toBeTruthy()
    expect(within(carteDe(/règnes affichés/i)).queryByText(/Modifié le/)).toBeNull()
    // AC4 : jamais l'ancienne formule.
    expect(screen.queryByText(/Dernière modification/)).toBeNull()
  })

  it('après un enregistrement réussi, la date de la carte suit l’écriture (formateur unique)', async () => {
    rendre()
    await act(async () => {
      fireEvent.click(screen.getByRole('checkbox', { name: /Plantae/ }))
    })
    await enregistrerTypeAppli()
    // 08:00 UTC en automne (heure d'été jusqu'au 25/10) = 10:00 à Paris.
    expect(within(carteDe(/règnes affichés/i)).getByText('Modifié le 04/10/2026 à 10:00')).toBeTruthy()
    // La carte « Type d'application » n'a rien écrit : sa date ne bouge pas.
    expect(within(carteDe(/type d.application/i)).getByText('Modifié le 01/10/2026 à 09:00')).toBeTruthy()
  })
})

// ─── Story backlog-admin-15 : « Type d'application » en une carte compacte ───────────────────

describe('backlog-admin-15 (AC1) : trois choix en radiogroup, dans une seule carte', () => {
  const carteTypeAppli = () =>
    screen.getByRole('heading', { name: /type d.application/i }).closest('.modern-card') as HTMLElement

  it('un radiogroup étiqueté, trois options nommées par leur monde, cochée = mode courant', () => {
    renderHome('espece', null)
    const radios = within(typesAppli()).getAllByRole('radio')
    expect(radios.map((r) => r.getAttribute('aria-checked'))).toEqual(['false', 'true', 'false'])
    // Le nom est le monde seul ; la description est dite à part (aria-describedby).
    expect(choixType(/^Territoires$/)).toBeTruthy()
    expect(choixType(/^Espèces$/)).toBeTruthy()
    expect(choixType(/^Les deux$/)).toBeTruthy()
    expect(choixType(/^Espèces$/)).toHaveAccessibleDescription(/fiches espèce et arbre du vivant/i)
  })

  it('le radiogroup et la ligne « À l’ouverture » vivent dans la MÊME carte', () => {
    renderHome('dual', 'territoire')
    expect(carteTypeAppli().contains(typesAppli())).toBe(true)
    expect(carteTypeAppli().contains(radiogroup())).toBe(true)
  })

  it('hors « Les deux », la phrase de mémoire est dans la carte, à la place de la ligne', () => {
    renderHome('territoire', 'espece')
    expect(radiogroup()).toBeNull()
    expect(within(carteTypeAppli()).getByText(/c’est le\s+seul monde publié/i)).toBeTruthy()
  })

  it('roving tabindex : un seul arrêt de tabulation, sur le mode coché', () => {
    renderHome('espece', null)
    expect(within(typesAppli()).getAllByRole('radio').map((r) => r.getAttribute('tabindex'))).toEqual(['-1', '0', '-1'])
  })

  it.each([
    ['ArrowRight', 'territoire', 1],
    ['ArrowDown', 'territoire', 1],
    ['ArrowLeft', 'territoire', 2], // boucle : de Territoires à Les deux
    ['ArrowUp', 'dual', 1],
    ['ArrowRight', 'dual', 0], // boucle : de Les deux à Territoires
  ] as const)('%s depuis %s : la sélection ET le focus vont à l’option %i, sans écrire', async (touche, depuis, attendu) => {
    renderHome(depuis, null)
    const radios = within(typesAppli()).getAllByRole('radio')
    const i = ['territoire', 'espece', 'dual'].indexOf(depuis)
    await act(async () => {
      fireEvent.keyDown(radios[i], { key: touche })
    })
    expect(radios[attendu]).toHaveAttribute('aria-checked', 'true')
    expect(document.activeElement).toBe(radios[attendu])
    expect(saveMany).not.toHaveBeenCalled()
  })

  it('une autre touche ne fait rien', async () => {
    renderHome('territoire', null)
    const radios = within(typesAppli()).getAllByRole('radio')
    await act(async () => {
      fireEvent.keyDown(radios[0], { key: 'Enter' })
    })
    expect(radios[0]).toHaveAttribute('aria-checked', 'true')
  })

  it('les options ne sont jamais `disabled` (le no-op passe par le handler)', () => {
    renderHome('dual', null)
    for (const r of within(typesAppli()).getAllByRole('radio')) expect(r).not.toBeDisabled()
  })

  it('le choix au clavier part par la barre, comme au clic (INV-A : `app_mode` seul)', async () => {
    renderHome('dual', 'territoire')
    await act(async () => {
      fireEvent.keyDown(choixType(/^Les deux$/), { key: 'ArrowRight' })
    })
    await enregistrerTypeAppli()
    expect(ecrits()).toEqual([['app_mode', { mode: 'territoire' }]])
  })
})

describe('backlog-admin-15 (AC3) : les avertissements deviennent UNE aide, celle du choix courant', () => {
  const AIDE_TERRITOIRE = 'Le monde Espèces sera masqué pour vos visiteurs. Vos réglages Espèces sont conservés.'
  const AIDE_ESPECE = 'Le monde Territoires sera masqué pour vos visiteurs. Vos réglages Territoires sont conservés.'

  it('mode Territoires : seule l’aide de Territoires, hors des options', () => {
    renderHome('territoire', null)
    const aide = screen.getByText(AIDE_TERRITOIRE)
    expect(typesAppli().contains(aide)).toBe(false)
    expect(screen.queryByText(AIDE_ESPECE)).toBeNull()
  })

  it('l’aide suit le choix AFFICHÉ (avant tout enregistrement)', async () => {
    renderHome('territoire', null)
    await act(async () => {
      fireEvent.click(choixType(/^Espèces$/))
    })
    expect(screen.getByText(AIDE_ESPECE)).toBeTruthy()
    expect(screen.queryByText(AIDE_TERRITOIRE)).toBeNull()
  })

  it('« Les deux » ne masque rien : aucune aide de masquage', () => {
    renderHome('dual', null)
    expect(screen.queryByText(/sera masqué/)).toBeNull()
  })
})

describe('backlog-admin-15 (AC4) : le verrou d’environnement nomme sa variable', () => {
  const rendre = (props: { modeVerrouille?: boolean; mondeImposeParEnv?: Monde | null; mode?: AppMode }) =>
    render(
      <PerimetreAccueilClient
        initialMode={props.mode ?? 'dual'}
        initialDefaultWorld={null}
        initialPerimetreRegnes={null}
        regnesPresents={[{ regne: 'Animalia', nbTaxons: 1, nbEspeces: 1, nbObs: 1 }]}
        modeVerrouille={props.modeVerrouille}
        mondeImposeParEnv={props.mondeImposeParEnv}
      />,
    )

  it('`APP_MODE` : les trois choix citent le verrou et la variable', () => {
    rendre({ modeVerrouille: true })
    for (const r of within(typesAppli()).getAllByRole('radio')) {
      expect(r).toHaveAttribute('aria-disabled', 'true')
      expect(r).toHaveAccessibleDescription(/Verrouillé par l’environnement de l’instance.*APP_MODE/)
    }
  })

  it('`APP_MODE` : les flèches ne déplacent ni la sélection ni le focus', async () => {
    rendre({ modeVerrouille: true, mode: 'territoire' })
    const radios = within(typesAppli()).getAllByRole('radio')
    radios[0].focus()
    await act(async () => {
      fireEvent.keyDown(radios[0], { key: 'ArrowRight' })
    })
    expect(radios[0]).toHaveAttribute('aria-checked', 'true')
    expect(document.activeElement).toBe(radios[0])
  })

  it('`APP_DEFAULT_WORLD` : la ligne « À l’ouverture » cite le verrou et la variable', () => {
    rendre({ mondeImposeParEnv: 'espece' })
    for (const r of within(radiogroup()!).getAllByRole('radio')) {
      expect(r).toHaveAccessibleDescription(/Verrouillé par l’environnement de l’instance.*APP_DEFAULT_WORLD/)
    }
    // Le type d'application, lui, reste libre.
    for (const r of within(typesAppli()).getAllByRole('radio')) expect(r).not.toHaveAttribute('aria-disabled')
  })

  it('sans verrou : aucune mention de variable', () => {
    rendre({})
    expect(screen.queryByText(/APP_MODE|APP_DEFAULT_WORLD/)).toBeNull()
  })
})
