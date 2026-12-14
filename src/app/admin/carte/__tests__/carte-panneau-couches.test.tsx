// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Tests de COMPORTEMENT de la section « Panneau Couches » de `/admin/carte`, page « Cartes »
 * (story `backlog-couches-composition-admin`, T7 — **AC7**).
 *
 * ⚠️ Pourquoi ce fichier existe : la revue de code de la story a relevé qu'AC7 (« décocher
 * `choropleth` grise `opacity` et `choropleth_filters` ; leurs valeurs ne sont pas effacées »)
 * était le SEUL critère prouvé par **lecture du code** et non par un test. Le voisin
 * `carte-layer-options.test.ts` est un garde-fou de **dérive de registre** par analyse du
 * source — il ne monte pas l'écran et ne peut donc rien dire de la hiérarchie au rendu.
 *
 * ⚠️ Cet écran n'est couvert par AUCUN E2E, et il ne peut pas l'être : le serveur E2E tourne
 * sans DB, il prend toujours la branche « défauts ». Ces tests sont la seule preuve de la
 * branche configurée — même précédent que le shim `share_menu` et que `default_world`.
 *
 * Les enfants lourds de la carte d'accueil (`ChoroplethTaxoSearch`, `ChoroplethStyleEditor`,
 * `RampCurationEditor`) ont quitté cette page avec la story backlog-admin-14a ; leurs stubs
 * restent inertes ici.
 */
import React from 'react'
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { saveManyParSave } from '@/test/saveManyParSave'
import { render, screen, fireEvent, within, waitFor, act } from '@testing-library/react'

const save = vi.fn(async () => ({ updated_at: new Date('2026-07-30T10:00:00Z') }))
// Story backlog-admin-06 (AC13) : la cause de l'échec, telle que le hook la sert aux écrans
// `silencieux`. `null` par défaut : l'écran retombe alors sur le filet.
const dernierEchec = vi.fn((): string | null => null)
vi.mock('@/hooks/useAdminConfig', () => ({
  useAdminConfig: () => ({
    save,
    // Story backlog-admin-06 : le lot est simulé par des `save` successifs (cf. le helper).
    saveMany: saveManyParSave(save),
    notify: vi.fn(),
    ouvrirPreview: vi.fn(),
    dernierEchec,
    dernierConflit: () => [],
    dernierCodeEchec: () => null,
    toast: { visible: false, message: '', isError: false },
    isSaving: () => false,
    // Story BAS-3 (AC13) — le hook expose désormais si le dernier `save` s'est heurté au refus
    // du bac à sable. Faux ici : ces tests décrivent le régime NORMAL (instance authentifiée).
    dernierRefusSandbox: () => false,
  }),
}))

const loadAdminConfig = vi.fn()
vi.mock('@/lib/data/admin', () => ({
  loadAdminConfig: (...a: unknown[]) => loadAdminConfig(...a),
  // Story backlog-admin-05 : clé `choropleth_style` absente ⇒ l'écran lit le style publié.
  loadStyleCartePublie: vi.fn(async () => undefined),
}))

vi.mock('@/components/ChoroplethTaxoSearch', () => ({
  default: () => <div data-testid="stub-taxo-search" />,
}))
vi.mock('@/components/admin/ChoroplethStyleEditor', () => ({
  default: () => <div data-testid="stub-style-editor" />,
}))
// Story backlog-admin-06 (AC12) : stub CLIQUABLE, pour changer la curation sans monter l'éditeur.
vi.mock('@/components/admin/RampCurationEditor', () => ({
  default: ({ onChange }: { onChange: (v: string[] | null) => void }) => (
    <button type="button" data-testid="stub-ramp-curation" onClick={() => onChange(['magma'])}>
      choisir magma
    </button>
  ),
}))

import CartePage from '../page'
import { CHOROPLETH_CHILD_BLOCKS, LAYER_BLOCK_IDS } from '@/lib/layersConfig'

const EMPTY_CONFIG = { config: {}, updatedAt: {} }

beforeEach(() => {
  save.mockClear()
  dernierEchec.mockReset()
  dernierEchec.mockReturnValue(null)
  loadAdminConfig.mockReset()
  loadAdminConfig.mockResolvedValue(EMPTY_CONFIG)
})

/**
 * Monte l'écran et attend que le prefill soit RÉELLEMENT passé.
 *
 * ⚠️ Le flush `act` n'est pas une précaution de style, c'est la condition de mordant du
 * fichier. `useAbortableLoad` résout dans une microtâche, et le `useEffect` de prefill ne
 * s'exécute qu'ensuite ; or l'état INITIAL de `useState` est déjà « tous les blocs cochés ».
 * Sans ce flush, un test sans clic observe la **fixture** et reste vert même si le prefill
 * est entièrement cassé. Mesuré : un prefill mis à lire la valeur brute au lieu de la
 * valeur résolue laissait ce fichier vert sur ce test précis.
 * (Les tests qui cliquent, eux, sont flushés d'office par `fireEvent` — d'où le faux
 * sentiment de sécurité.)
 */
async function monterEcran(config: unknown = EMPTY_CONFIG) {
  loadAdminConfig.mockResolvedValue(config)
  render(<CartePage />)
  await waitFor(() => expect(loadAdminConfig).toHaveBeenCalled())
  // Deux tours : `loadAdminConfig` puis `loadStyleCartePublie` sont awaités en série
  // dans le loader, et le `useEffect` de prefill ne part qu'après le commit du second.
  await act(async () => { await Promise.resolve(); await Promise.resolve() })
  await waitFor(() => expect(blocs()).toBeInTheDocument())
}

/** Le fieldset « Blocs exposés » — scope obligatoire : « Choroplèthe » apparaît ailleurs. */
const blocs = () => screen.getByRole('group', { name: /Blocs exposés/i })

/** Le fieldset « États initiaux » (défaut 3D) — volontairement HORS du précédent. */
const etatsInitiaux = () => screen.getByRole('group', { name: /États initiaux/i })

const caseBloc = (nom: RegExp) =>
  within(blocs()).getByRole('checkbox', { name: nom }) as HTMLInputElement

const CASES = {
  basemaps: /Fonds de plan/i,
  // Story `backlog-carte-terrain-3d` — 6ᵉ bloc. ⚠️ L'entrée est OBLIGATOIRE : le `satisfies`
  // ci-dessous fait échouer la COMPILATION si un bloc du registre manque ici. C'est voulu —
  // un bloc oublié serait sinon coché par le prefill, invisible dans cet écran, non
  // débrayable, et reposté à chaque enregistrement, en silence.
  terrain3d: /^Relief(?! allumé)/i,
  buildings3d: /Bâtiments 3D/i,
  choropleth: /^Choroplèthe/i,
  opacity: /Opacité/i,
  choropleth_filters: /Filtre taxonomique/i,
} as const satisfies Record<(typeof LAYER_BLOCK_IDS)[number], RegExp>

// ─── Précondition — l'écran vierge affiche le statu quo ──────────────────────

describe('prefill', () => {
  it('instance vierge — coche TOUS les blocs du registre et n\'en grise aucun', async () => {
    await monterEcran()
    for (const id of LAYER_BLOCK_IDS) {
      const c = caseBloc(CASES[id])
      expect(c, `${id} devrait être coché`).toBeChecked()
      expect(c, `${id} ne devrait pas être grisé`).not.toBeDisabled()
    }
  })

  it('lit la config PERSISTÉE, et non son propre état initial', async () => {
    // ⚠️ Ce test est le seul qui distingue « le prefill fonctionne » de « `useState` part
    // par chance sur la bonne valeur ». La fixture est choisie EXPRÈS différente du statu
    // quo (2 blocs sur 5) : un prefill supprimé, ou branché sur la valeur brute au lieu de
    // la valeur résolue, rougit ici et nulle part ailleurs.
    await monterEcran({
      config: { layers_config: { blocks: ['basemaps', 'choropleth'] } },
      updatedAt: {},
    })
    expect(caseBloc(CASES.basemaps)).toBeChecked()
    expect(caseBloc(CASES.choropleth)).toBeChecked()
    expect(caseBloc(CASES.buildings3d)).not.toBeChecked()
    expect(caseBloc(CASES.terrain3d)).not.toBeChecked()
    expect(caseBloc(CASES.opacity)).not.toBeChecked()
    expect(caseBloc(CASES.choropleth_filters)).not.toBeChecked()
  })
})

// ─── AC7 — la hiérarchie parent/enfants grise, et n'efface pas ───────────────

describe('AC7 — décocher `choropleth` grise ses deux enfants', () => {
  it('grise `opacity` et `choropleth_filters`', async () => {
    await monterEcran()
    // Précondition explicite : sans elle, un test qui trouverait les enfants déjà grisés
    // (prefill cassé) passerait en croyant prouver l'effet du clic.
    expect(caseBloc(CASES.opacity)).not.toBeDisabled()
    expect(caseBloc(CASES.choropleth_filters)).not.toBeDisabled()

    fireEvent.click(caseBloc(CASES.choropleth))

    for (const enfant of CHOROPLETH_CHILD_BLOCKS) {
      expect(
        caseBloc(CASES[enfant]),
        `${enfant} devrait être grisé quand le parent est décoché`,
      ).toBeDisabled()
    }
  })

  it('ne grise QUE les enfants — contre-épreuve', async () => {
    await monterEcran()
    fireEvent.click(caseBloc(CASES.choropleth))

    // Le `disabled` n'est pas un tapis posé sur le fieldset : les blocs sans lien avec
    // le choroplèthe restent pilotables, et le parent doit pouvoir être re-coché.
    expect(caseBloc(CASES.choropleth)).not.toBeDisabled()
    expect(caseBloc(CASES.basemaps)).not.toBeDisabled()
    expect(caseBloc(CASES.buildings3d)).not.toBeDisabled()
  })

  it('décocher un ENFANT ne grise rien — contre-épreuve inverse', async () => {
    await monterEcran()
    fireEvent.click(caseBloc(CASES.opacity))

    expect(caseBloc(CASES.opacity)).not.toBeChecked()
    expect(caseBloc(CASES.opacity)).not.toBeDisabled()
    expect(caseBloc(CASES.choropleth_filters)).not.toBeDisabled()
    expect(caseBloc(CASES.choropleth_filters)).toBeChecked()
  })

  it('les valeurs des enfants DORMENT : elles restent cochées, et elles sont ENCORE POSTÉES', async () => {
    await monterEcran()
    fireEvent.click(caseBloc(CASES.choropleth))

    // 1. Grisées mais toujours cochées — l'admin n'a rien perdu à l'œil.
    for (const enfant of CHOROPLETH_CHILD_BLOCKS) {
      expect(caseBloc(CASES[enfant]), `${enfant} ne doit pas être décoché`).toBeChecked()
    }

    // 2. Et surtout : elles survivent à l'ENREGISTREMENT. C'est l'assertion mordante —
    //    une cascade qui retirerait les enfants du tableau serait invisible à l'œil
    //    (elles seraient décochées ET grisées, ce qui se ressemble) mais définitive en base.
    fireEvent.click(screen.getByRole('button', { name: 'Enregistrer' }))
    await waitFor(() => expect(save).toHaveBeenCalledWith('layers_config', expect.anything()))

    const [, payload] = save.mock.calls[0] as unknown as [string, { blocks: string[] }]
    expect(payload.blocks).not.toContain('choropleth')
    for (const enfant of CHOROPLETH_CHILD_BLOCKS) {
      expect(payload.blocks, `${enfant} doit rester en base`).toContain(enfant)
    }
  })

  it('re-cocher le parent rend ses enfants pilotables, sans les avoir perdus', async () => {
    await monterEcran()
    fireEvent.click(caseBloc(CASES.choropleth))
    fireEvent.click(caseBloc(CASES.choropleth))

    for (const enfant of CHOROPLETH_CHILD_BLOCKS) {
      expect(caseBloc(CASES[enfant])).toBeChecked()
      expect(caseBloc(CASES[enfant])).not.toBeDisabled()
    }
  })
})

// ─── Le switcher maître grise les blocs — mais JAMAIS les états initiaux ─────

// ─── Cloisonnement des deux écrivains de `layers_config` (2ᵉ revue adverse) ───

describe('base persistée — les deux pages n\'écrasent pas la clé l\'une de l\'autre', () => {
  // ⚠️ Le mécanisme le plus commenté du diff (`persistedLayersRef`, ~20 lignes de
  // justification) n'était asserté par AUCUN test : la fixture de tous les autres tests est
  // une config VIDE, donc la base persistée y valait `{}` et la branche « préserver ce que
  // l'autre section a réglé » n'était jamais exercée. Retirer le spread de
  // `layersConfigPayload` laissait la suite entièrement verte.
  it('« Enregistrer le panneau » PRÉSERVE la curation de rampes réglée sur « Carte d’accueil »', async () => {
    await monterEcran({
      config: { layers_config: { ramps: { allowed: ['viridis', 'magma'] } } },
      updatedAt: {},
    })
    fireEvent.click(caseBloc(CASES.buildings3d))
    fireEvent.click(screen.getByRole('button', { name: 'Enregistrer' }))
    await waitFor(() => expect(save).toHaveBeenCalledWith('layers_config', expect.anything()))

    const [, payload] = save.mock.calls[0] as unknown as [string, Record<string, unknown>]
    expect(payload.ramps, 'la curation de l\'autre section a été effacée').toEqual({
      allowed: ['viridis', 'magma'],
    })
    expect(payload.blocks).not.toContain('buildings3d')
  })

  it('une valeur ILLISIBLE en base n\'est pas transportée dans le payload', async () => {
    // Sans assainissement, spreader `"couches"` produisait `{"0":"c","1":"o",…}` que le
    // schéma `.strict()` rejette en 400 : l'écran s'affichait normalement et plus AUCUN
    // enregistrement ne passait, sans cause lisible.
    await monterEcran({ config: { layers_config: 'couches' }, updatedAt: {} })
    // Story backlog-admin-13c : la barre n'apparaît qu'après une modification.
    fireEvent.click(caseBloc(CASES.buildings3d))
    fireEvent.click(screen.getByRole('button', { name: 'Enregistrer' }))
    await waitFor(() => expect(save).toHaveBeenCalled())

    const [, payload] = save.mock.calls[0] as unknown as [string, Record<string, unknown>]
    expect(Object.keys(payload).sort()).toEqual(['blocks', 'defaults', 'enabled'])
  })

  it('un POST REFUSÉ n\'avance pas la base persistée (le `catch` était mort)', async () => {
    // ⚠️ `save()` ne throw JAMAIS — il retourne `null`. Le `catch` du bloc était donc mort,
    // et la suite s'exécutait : toast vert par-dessus le toast rouge du hook, ET base
    // persistée avancée vers un état jamais écrit. Le clic suivant sur l'autre section
    // publiait alors cet état fantôme.
    await monterEcran({
      config: { layers_config: { ramps: { allowed: ['viridis'] } } },
      updatedAt: {},
    })
    save.mockResolvedValueOnce(null as never)
    fireEvent.click(caseBloc(CASES.basemaps))
    fireEvent.click(screen.getByRole('button', { name: 'Enregistrer' }))
    await waitFor(() => expect(save).toHaveBeenCalledTimes(1))
    // Story backlog-admin-13c : le message est celui du hook (toast de la barre, prouvé par
    // `carte-toast-sandbox.bas3.test.tsx` avec le vrai hook) ; l'échec GARDE le brouillon : la
    // barre reste, et aucun succès n'est affiché.
    expect(screen.queryByText(/Panneau enregistré/i)).toBeNull()

    // Second enregistrement : il doit repartir de la base d'AVANT l'échec, pas de l'état
    // refusé. `basemaps` est de nouveau retiré par le patch d'édition (le brouillon, lui,
    // a bougé) — ce qu'on vérifie, c'est que `ramps` n'a pas été perdu en route.
    fireEvent.click(await screen.findByRole('button', { name: 'Enregistrer' }))
    await waitFor(() => expect(save).toHaveBeenCalledTimes(2))
    const [, payload2] = save.mock.calls[1] as unknown as [string, Record<string, unknown>]
    expect(payload2.ramps).toEqual({ allowed: ['viridis'] })
  })
})

// ─── AC12 (backlog-admin-06) et ADR-04 (grisage des niveaux de filtre) ─────────
// Partis avec « Enregistrer les rampes » et « Niveaux de filtre taxonomique autorisés » sur la page
// « Territoires › Carte d'accueil » (story backlog-admin-14a) :
// `src/app/admin/territoires/carte-accueil/__tests__/carte-accueil-rampes.test.tsx`.

describe('switcher maître — portée du grisage', () => {
  const maitre = () =>
    screen.getByRole('checkbox', { name: /Afficher le panneau/i }) as HTMLInputElement

  it('décoché, il grise tout le fieldset des blocs', async () => {
    await monterEcran()
    fireEvent.click(maitre())
    for (const id of LAYER_BLOCK_IDS) {
      expect(caseBloc(CASES[id]), `${id} devrait être grisé`).toBeDisabled()
    }
  })

  it('décoché, il ne grise PAS le défaut « Bâtiments 3D allumés au chargement » (ADR-02)', async () => {
    await monterEcran()
    fireEvent.click(maitre())

    // « la 3D est allumée au chargement » et « le visiteur voit l'interrupteur » sont
    // ORTHOGONAUX : une vitrine peut vouloir la 3D allumée avec le panneau entièrement
    // masqué. Coupler les deux rendrait ce cas INEXPRIMABLE — et le grisage est
    // exactement la façon dont on le couplerait par mégarde.
    const defaut3D = within(etatsInitiaux()).getByRole('checkbox', {
      name: /Bâtiments 3D allumés au chargement/i,
    })
    expect(defaut3D).not.toBeDisabled()

    fireEvent.click(defaut3D)
    expect(defaut3D).toBeChecked()
  })
})

// ─── Relief 3D — 6ᵉ bloc (story `backlog-carte-terrain-3d`) ──────────────────

describe('Relief 3D — le défaut, son aller-retour et son avertissement', () => {
  const defautRelief = () =>
    within(etatsInitiaux()).getByRole('checkbox', {
      name: /Relief allumé au chargement/i,
    }) as HTMLInputElement

  it('prefill — instance vierge : le défaut relief est ÉTEINT (idiome inversé, D3)', async () => {
    await monterEcran()
    expect(defautRelief()).not.toBeChecked()
  })

  it('prefill — lit la valeur PERSISTÉE, pas son propre état initial', async () => {
    // Fixture choisie EXPRÈS différente du statu quo : un prefill oublié rougit ici, et
    // nulle part ailleurs (l'état initial de `useState` vaut déjà `false`).
    await monterEcran({
      config: { layers_config: { defaults: { terrain3d: true } } },
      updatedAt: {},
    })
    expect(defautRelief()).toBeChecked()
  })

  it('⚠️ le payload porte les DEUX défauts — l\'un n\'efface pas l\'autre', async () => {
    // ⚠️ Le piège N-aire : `compositionPatch` écrase `defaults` en ENTIER. N'y écrire que la
    // valeur qu'on vient de régler effacerait l'autre à chaque enregistrement du panneau —
    // toast vert, réglage disparu, aucune erreur. On teste toujours la clé qu'on vient de
    // toucher, jamais sa voisine : c'est précisément pourquoi cette assertion existe.
    await monterEcran({
      config: { layers_config: { defaults: { buildings3d: true } } },
      updatedAt: {},
    })
    fireEvent.click(defautRelief())
    fireEvent.click(screen.getByRole('button', { name: 'Enregistrer' }))
    await waitFor(() => expect(save).toHaveBeenCalledWith('layers_config', expect.anything()))

    const [, payload] = save.mock.calls[0] as unknown as [string, Record<string, unknown>]
    expect(payload.defaults).toEqual({ buildings3d: true, terrain3d: true })
  })

  it('D5 — défaut allumé + bloc masqué ⇒ AVERTISSEMENT, et rien n\'est réparé', async () => {
    // ⚠️ Deux affirmations en un test, et la seconde compte autant : l'état incohérent reste
    // LÉGAL en base (aucun gate à l'écriture), il est seulement neutralisé à la lecture.
    // Un écran qui « corrigerait » en décochant ferait perdre à l'admin un réglage qu'il
    // retrouvera intact s'il réexpose le bloc.
    await monterEcran({
      config: { layers_config: { blocks: ['choropleth'], defaults: { terrain3d: true } } },
      updatedAt: {},
    })
    expect(defautRelief()).toBeChecked()
    expect(screen.getByText(/restera sans effet/i)).toBeTruthy()

    // Story backlog-admin-13c : un autre geste de la carte (les bâtiments), puis la barre.
    fireEvent.click(screen.getByRole('checkbox', { name: /Bâtiments 3D allumés/i }))
    fireEvent.click(screen.getByRole('button', { name: 'Enregistrer' }))
    await waitFor(() => expect(save).toHaveBeenCalledWith('layers_config', expect.anything()))
    const [, payload] = save.mock.calls[0] as unknown as [string, Record<string, unknown>]
    expect((payload.defaults as Record<string, boolean>).terrain3d).toBe(true)
    expect(payload.blocks).not.toContain('terrain3d')
  })

  it('contre-épreuve — bloc exposé ⇒ AUCUN avertissement', async () => {
    // Sans elle, le test ci-dessus resterait vert si l'avertissement était affiché en
    // permanence : on prouverait « ce texte est toujours là ».
    await monterEcran({
      config: { layers_config: { defaults: { terrain3d: true } } },
      updatedAt: {},
    })
    expect(defautRelief()).toBeChecked()
    expect(screen.queryByText(/restera sans effet/i)).toBeNull()
  })

  it('le switcher maître ne grise PAS le défaut relief (ADR-02, comme son voisin)', async () => {
    await monterEcran()
    fireEvent.click(
      screen.getByRole('checkbox', { name: /Afficher le panneau/i }),
    )
    expect(defautRelief()).not.toBeDisabled()
  })
})
