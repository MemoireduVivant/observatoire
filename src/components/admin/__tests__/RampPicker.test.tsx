// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Tests du `RampPicker`.
 *
 * Story backlog-admin-21 : il relie sa première couleur au badge de lisibilité du primaire
 * (`descriptionId`), et ses boutons de mode écrivent l'encre « on » du primaire.
 *
 * Story backlog-admin-17 : les 7 couleurs des graphiques, retouchables une à une derrière la prop
 * opt-in `editable`. Décision S2-D1, confirmée le 2026-10-02 : les 7 couleurs sont la
 * seule source de vérité. Aucun mode ni extrémité n'est enregistré ; les retouches se voient pendant
 * la session (badge « retouchée », « Rétablir ») et un assistant ne les écrase qu'après
 * confirmation, en ligne dans la page (`role="alertdialog"`, jamais une modale ni `window.confirm`).
 */
import React, { useState } from 'react'
import { describe, it, expect, vi } from 'vitest'
import { render, screen, fireEvent, within } from '@testing-library/react'
import { RampPicker } from '../RampPicker'
import { DEFAULT_RAMP } from '@/hooks/useChartRamp'
import { rampeAccordee } from '@/lib/rampeAccordee'

const RAMPE = ['#264653', '#2a9d8f', '#8ab17d', '#e9c46a', '#f4a261', '#e76f51', '#9b2226']

const pastille = (n: number) => screen.getByLabelText(`Couleur ${n} sur 7`) as HTMLInputElement
const pastilles = () => Array.from({ length: 7 }, (_, i) => pastille(i + 1).value)
const confirmation = () => screen.queryByRole('alertdialog')
const ouvrirDegrade = () => fireEvent.click(screen.getByRole('button', { name: 'Créer un dégradé' }))
const ouvrirBibliotheque = () => fireEvent.click(screen.getByRole('button', { name: 'Choisir dans la bibliothèque' }))

/** Le parent tient la valeur : l'écho de chaque émission revient en `value` (cas de la page). */
function Parent({
  initiale = RAMPE,
  copier = false,
  espion,
  couleursObservatoire,
}: {
  initiale?: string[]
  /** Le brouillon rend une NOUVELLE référence au même contenu. */
  copier?: boolean
  espion?: (r: string[]) => void
  couleursObservatoire?: { principale: string; accent: string }
}) {
  const [valeur, setValeur] = useState(initiale)
  return (
    <>
      <RampPicker
        value={valeur}
        onChange={(r) => {
          espion?.(r)
          setValeur(copier ? [...r] : r)
        }}
        nColors={7}
        editable
        renduPublic={DEFAULT_RAMP}
        couleursObservatoire={couleursObservatoire}
      />
      {/* Chargement externe : « Annuler » de la barre, nouvelle valeur venue de la base. */}
      <button type="button" onClick={() => setValeur([...RAMPE])}>
        recharger
      </button>
    </>
  )
}

const RAMPE_PRIMAIRE = ['#2d5016', '#3d6b20', '#4a7c59', '#6b9e6b', '#8fbc8f']

describe('RampPicker : description de la première couleur (story 21, AC2)', () => {
  it('le sélecteur de départ cite `descriptionId`, celui d’arrivée non', () => {
    const { container } = render(<RampPicker value={RAMPE_PRIMAIRE} onChange={vi.fn()} nColors={5} descriptionId="badge-primaire" />)
    const [depart, arrivee] = container.querySelectorAll('input[type="color"]')
    expect(depart.getAttribute('aria-describedby')).toBe('badge-primaire')
    expect(arrivee.hasAttribute('aria-describedby')).toBe(false)
  })

  it('sans `descriptionId`, aucun `aria-describedby`', () => {
    const { container } = render(<RampPicker value={RAMPE_PRIMAIRE} onChange={vi.fn()} nColors={5} />)
    expect(container.querySelector('[aria-describedby]')).toBeNull()
    expect(screen.getByRole('button', { name: 'Personnalisé' })).toBeDefined()
  })
})

describe('RampPicker : le mode actif est un aplat d’accent à texte « on » (story 21, AC6 ; 2026-10-20)', () => {
  it('« Personnalisé » puis « Bibliothèque » : texte `--color-on-accent` sur `--color-accent`, jamais blanc ni primaire', () => {
    // Décision du 2026-10-20 : les contrôles actifs de l'admin suivent l'accent du tenant.
    render(<RampPicker value={RAMPE_PRIMAIRE} onChange={vi.fn()} nColors={5} />)
    const perso = screen.getByRole('button', { name: 'Personnalisé' })
    const classes = () => perso.className.split(/\s+/)
    expect(classes()).toContain('text-(--color-on-accent)')
    expect(classes()).toContain('bg-(--color-accent)')
    expect(classes()).not.toContain('text-white')
    expect(perso.getAttribute('style') ?? '').not.toContain('--color-primary')

    fireEvent.click(screen.getByRole('button', { name: 'Bibliothèque' }))
    const biblio = screen.getByRole('button', { name: 'Bibliothèque' })
    expect(biblio.className.split(/\s+/)).toContain('text-(--color-on-accent)')
    expect(biblio.className.split(/\s+/)).toContain('bg-(--color-accent)')
    expect(biblio.className.split(/\s+/)).not.toContain('text-white')
    // Le mode quitté perd l'aplat : la couleur dit bien lequel est choisi.
    expect(classes()).not.toContain('bg-(--color-accent)')
  })
})

// ─── AC1 : opt-in strict ─────────────────────────────────────────────────────

describe('RampPicker sans `editable` (AC1)', () => {
  it('aucune pastille éditable : les deux extrémités du mode Personnalisé, comme avant', () => {
    const { container } = render(<RampPicker value={RAMPE} onChange={() => {}} nColors={7} />)
    expect(container.querySelectorAll('input[type="color"]')).toHaveLength(2)
    expect(screen.queryByLabelText(/^Couleur 1 sur/)).toBeNull()
    expect(screen.getByRole('button', { name: 'Personnalisé' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Bibliothèque' })).toBeInTheDocument()
    expect(screen.getByText('Couleur départ')).toBeInTheDocument()
  })

  it('changer une extrémité émet la rampe interpolée, sans confirmation', () => {
    const onChange = vi.fn()
    const { container } = render(<RampPicker value={RAMPE} onChange={onChange} nColors={7} />)
    fireEvent.change(container.querySelectorAll('input[type="color"]')[0], { target: { value: '#000000' } })
    expect(onChange).toHaveBeenCalledOnce()
    expect(onChange.mock.calls[0][0]).toHaveLength(7)
    expect(confirmation()).toBeNull()
  })
})

// ─── AC2, AC4 : 7 pastilles, réouverture honnête ─────────────────────────────

describe('RampPicker `editable` : 7 pastilles (AC2, AC4)', () => {
  it('7 champs couleur nommés, chacun avec son hex affiché', () => {
    render(<Parent />)
    expect(pastilles()).toEqual(RAMPE)
    for (const hex of RAMPE) expect(screen.getAllByText(hex).length).toBeGreaterThan(0)
  })

  it('modifier la pastille 3 ne change que l’index 2', () => {
    const espion = vi.fn()
    render(<Parent espion={espion} />)
    fireEvent.change(pastille(3), { target: { value: '#123456' } })
    expect(espion).toHaveBeenCalledOnce()
    const emise = espion.mock.calls[0][0] as string[]
    expect(emise).toHaveLength(7)
    expect(emise).toEqual(RAMPE.map((c, i) => (i === 2 ? '#123456' : c)))
  })

  it('une valeur stockée en majuscules ou en hex court est normalisée : rien n’est « retouché »', () => {
    const stockee = ['#264653', '#2A9D8F', '#abc', '#E9C46A', '#f4a261', '#e76f51', '#9b2226']
    render(<Parent initiale={stockee} />)
    expect(pastilles()).toEqual(['#264653', '#2a9d8f', '#aabbcc', '#e9c46a', '#f4a261', '#e76f51', '#9b2226'])
    expect(screen.queryByText('retouchée')).toBeNull()
  })

  it('à l’ouverture, aucun assistant n’est ouvert ni appliqué ; aucune extrémité fictive', () => {
    const espion = vi.fn()
    render(<Parent espion={espion} />)
    expect(screen.queryByText('Couleur départ')).toBeNull()
    expect(screen.queryByRole('radiogroup')).toBeNull()
    expect(screen.getByRole('button', { name: 'Créer un dégradé' })).toHaveAttribute('aria-expanded', 'false')
    expect(espion).not.toHaveBeenCalled()
  })

  it('ouvrir un assistant ne modifie aucune pastille ; seule une génération remplace les 7', () => {
    const espion = vi.fn()
    render(<Parent espion={espion} />)
    ouvrirDegrade()
    expect(screen.getByRole('button', { name: 'Créer un dégradé' })).toHaveAttribute('aria-expanded', 'true')
    ouvrirBibliotheque()
    expect(espion).not.toHaveBeenCalled()
    expect(pastilles()).toEqual(RAMPE)

    fireEvent.click(screen.getAllByRole('radio')[0])
    expect(espion).toHaveBeenCalledOnce()
    expect(pastilles()).not.toEqual(RAMPE)
    expect(pastilles()).toHaveLength(7)
  })

  it('le dégradé part des couleurs affichées (1re et 7e pastille) et recalcule les 7', () => {
    const espion = vi.fn()
    render(<Parent espion={espion} />)
    ouvrirDegrade()
    const depart = screen.getByLabelText('Couleur de départ') as HTMLInputElement
    const arrivee = screen.getByLabelText('Couleur d’arrivée') as HTMLInputElement
    expect(depart.value).toBe(RAMPE[0])
    expect(arrivee.value).toBe(RAMPE[6])
    fireEvent.change(arrivee, { target: { value: '#ffffff' } })
    const emise = espion.mock.calls[0][0] as string[]
    expect(emise[0]).toBe(RAMPE[0])
    expect(emise[6]).toBe('#ffffff')
    expect(emise).toHaveLength(7)
  })
})

// ─── AC5 : retouches visibles pendant la session ─────────────────────────────

describe('RampPicker `editable` : retouches (AC5)', () => {
  it('une pastille retouchée porte le badge « retouchée » et « Rétablir » qui lui rend sa valeur', () => {
    render(<Parent />)
    expect(screen.queryByText('retouchée')).toBeNull()
    fireEvent.change(pastille(3), { target: { value: '#123456' } })
    expect(screen.getAllByText('retouchée')).toHaveLength(1)
    // Le badge décrit la pastille : le sens ne passe pas par la seule couleur.
    const badge = screen.getByText('retouchée')
    expect(pastille(3).getAttribute('aria-describedby')).toContain(badge.id)

    fireEvent.click(screen.getByRole('button', { name: 'Rétablir la couleur 3 sur 7' }))
    expect(pastille(3).value).toBe(RAMPE[2])
    expect(screen.queryByText('retouchée')).toBeNull()
    // Le bouton disparaît : le focus revient sur la pastille, jamais sur le corps de page.
    expect(document.activeElement).toBe(pastille(3))
  })

  it('revenir à la main sur la valeur de référence efface le badge', () => {
    render(<Parent />)
    fireEvent.change(pastille(5), { target: { value: '#000000' } })
    fireEvent.change(pastille(5), { target: { value: RAMPE[4] } })
    expect(screen.queryByText('retouchée')).toBeNull()
  })

  it('piège de l’effet : l’écho de sa propre émission (même contenu, autre référence) garde le badge', () => {
    render(<Parent copier />)
    fireEvent.change(pastille(2), { target: { value: '#123456' } })
    fireEvent.change(pastille(6), { target: { value: '#654321' } })
    expect(screen.getAllByText('retouchée')).toHaveLength(2)
    fireEvent.click(screen.getByRole('button', { name: 'Rétablir la couleur 2 sur 7' }))
    expect(pastille(2).value).toBe(RAMPE[1])
    expect(screen.getAllByText('retouchée')).toHaveLength(1)
  })

  it('un chargement externe (nouvelle valeur) devient la référence : plus aucun badge', () => {
    render(<Parent />)
    fireEvent.change(pastille(1), { target: { value: '#123456' } })
    expect(screen.getAllByText('retouchée')).toHaveLength(1)
    fireEvent.click(screen.getByRole('button', { name: 'recharger' }))
    expect(pastilles()).toEqual(RAMPE)
    expect(screen.queryByText('retouchée')).toBeNull()
  })

  it('une génération devient la nouvelle référence : ses couleurs ne sont pas « retouchées »', () => {
    render(<Parent />)
    ouvrirBibliotheque()
    fireEvent.click(screen.getAllByRole('radio')[1])
    expect(screen.queryByText('retouchée')).toBeNull()
    const genere = pastilles()
    fireEvent.change(pastille(4), { target: { value: '#123456' } })
    fireEvent.click(screen.getByRole('button', { name: 'Rétablir la couleur 4 sur 7' }))
    expect(pastille(4).value).toBe(genere[3])
  })
})

// ─── AC6, AC8 : confirmation en ligne avant écrasement ───────────────────────

describe('RampPicker `editable` : confirmation avant écrasement (AC6, AC8)', () => {
  it('sans retouche, un assistant s’applique sans confirmation', () => {
    const espion = vi.fn()
    render(<Parent espion={espion} />)
    ouvrirBibliotheque()
    fireEvent.click(screen.getAllByRole('radio')[0])
    expect(confirmation()).toBeNull()
    expect(espion).toHaveBeenCalledOnce()
  })

  it('avec une retouche : confirmation en ligne nommée et décrite, focus sur « Garder », rien d’appliqué', () => {
    const espion = vi.fn()
    render(<Parent espion={espion} />)
    fireEvent.change(pastille(3), { target: { value: '#123456' } })
    fireEvent.change(pastille(4), { target: { value: '#654321' } })
    espion.mockClear()
    const avant = pastilles()

    ouvrirBibliotheque()
    const option = screen.getAllByRole('radio')[0]
    option.focus()
    fireEvent.click(option)

    const dialogue = confirmation()!
    expect(dialogue).not.toBeNull()
    // En ligne : ni modale, ni piège de focus.
    expect(dialogue).not.toHaveAttribute('aria-modal')
    const titre = document.getElementById(dialogue.getAttribute('aria-labelledby')!)!
    expect(titre.textContent).toBe('Remplacer les 2 couleurs retouchées ?')
    expect(document.getElementById(dialogue.getAttribute('aria-describedby')!)!.textContent).not.toBe('')
    expect(document.activeElement).toBe(within(dialogue).getByRole('button', { name: 'Garder' }))
    expect(espion).not.toHaveBeenCalled()
    expect(pastilles()).toEqual(avant)
  })

  it('une seule retouche : la question est au singulier', () => {
    render(<Parent />)
    fireEvent.change(pastille(3), { target: { value: '#123456' } })
    ouvrirBibliotheque()
    fireEvent.click(screen.getAllByRole('radio')[0])
    const dialogue = confirmation()!
    expect(document.getElementById(dialogue.getAttribute('aria-labelledby')!)!.textContent).toBe(
      'Remplacer la couleur retouchée ?',
    )
  })

  it('« Garder » laisse les 7 couleurs intactes et rend le focus à la commande d’assistant', () => {
    const espion = vi.fn()
    render(<Parent espion={espion} />)
    fireEvent.change(pastille(3), { target: { value: '#123456' } })
    espion.mockClear()
    const avant = pastilles()
    ouvrirBibliotheque()
    const option = screen.getAllByRole('radio')[0]
    option.focus()
    fireEvent.click(option)
    fireEvent.click(within(confirmation()!).getByRole('button', { name: 'Garder' }))

    expect(confirmation()).toBeNull()
    expect(espion).not.toHaveBeenCalled()
    expect(pastilles()).toEqual(avant)
    expect(screen.getAllByText('retouchée')).toHaveLength(1)
    expect(document.activeElement).toBe(option)
  })

  it('Échap vaut « Garder »', () => {
    const espion = vi.fn()
    render(<Parent espion={espion} />)
    fireEvent.change(pastille(3), { target: { value: '#123456' } })
    espion.mockClear()
    ouvrirBibliotheque()
    fireEvent.click(screen.getAllByRole('radio')[0])
    fireEvent.keyDown(within(confirmation()!).getByRole('button', { name: 'Garder' }), { key: 'Escape' })
    expect(confirmation()).toBeNull()
    expect(espion).not.toHaveBeenCalled()
  })

  it('Échap vaut « Garder » même si le focus a quitté la confirmation', () => {
    const espion = vi.fn()
    render(<Parent espion={espion} />)
    fireEvent.change(pastille(3), { target: { value: '#123456' } })
    espion.mockClear()
    ouvrirBibliotheque()
    fireEvent.click(screen.getAllByRole('radio')[0])
    pastille(1).focus()
    fireEvent.keyDown(document.body, { key: 'Escape' })
    expect(confirmation()).toBeNull()
    expect(espion).not.toHaveBeenCalled()
  })

  it('« Remplacer » applique l’assistant, efface les retouches et rend le focus à la commande', () => {
    const espion = vi.fn()
    render(<Parent espion={espion} />)
    fireEvent.change(pastille(3), { target: { value: '#123456' } })
    espion.mockClear()
    ouvrirBibliotheque()
    const option = screen.getAllByRole('radio')[0]
    option.focus()
    fireEvent.click(option)
    fireEvent.click(within(confirmation()!).getByRole('button', { name: 'Remplacer' }))

    expect(confirmation()).toBeNull()
    expect(espion).toHaveBeenCalledOnce()
    expect(espion.mock.calls[0][0]).toHaveLength(7)
    expect(screen.queryByText('retouchée')).toBeNull()
    expect(document.activeElement).toBe(option)
  })

  it('clic sans focus (Safari) : le focus revient sur le bouton de l’assistant ouvert, pas sur le corps', () => {
    render(<Parent />)
    fireEvent.change(pastille(3), { target: { value: '#123456' } })
    ouvrirBibliotheque()
    ;(document.activeElement as HTMLElement | null)?.blur()
    fireEvent.click(screen.getAllByRole('radio')[0])
    fireEvent.click(within(confirmation()!).getByRole('button', { name: 'Garder' }))
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Choisir dans la bibliothèque' }))
  })

  it('le dégradé aussi demande confirmation ; « Garder » rend ses extrémités d’avant', () => {
    const espion = vi.fn()
    render(<Parent espion={espion} />)
    fireEvent.change(pastille(4), { target: { value: '#123456' } })
    espion.mockClear()
    ouvrirDegrade()
    const depart = screen.getByLabelText('Couleur de départ') as HTMLInputElement
    depart.focus()
    fireEvent.change(depart, { target: { value: '#000000' } })
    expect(confirmation()).not.toBeNull()
    expect(espion).not.toHaveBeenCalled()
    fireEvent.click(within(confirmation()!).getByRole('button', { name: 'Garder' }))
    expect(depart.value).toBe(RAMPE[0])
    expect(document.activeElement).toBe(depart)
  })

  it('une nouvelle action d’assistant pendant la confirmation la remplace (une seule à la fois)', () => {
    const espion = vi.fn()
    render(<Parent espion={espion} />)
    fireEvent.change(pastille(3), { target: { value: '#123456' } })
    espion.mockClear()
    ouvrirBibliotheque()
    const radios = screen.getAllByRole('radio')
    fireEvent.click(radios[0])
    fireEvent.click(radios[1])
    expect(screen.getAllByRole('alertdialog')).toHaveLength(1)
    fireEvent.click(within(confirmation()!).getByRole('button', { name: 'Remplacer' }))
    expect(espion).toHaveBeenCalledOnce()
    // La seconde rampe gagne : sa coche est posée.
    expect(radios[1]).toHaveAttribute('aria-checked', 'true')
  })
})

// ─── AC7 : longueur garantie ─────────────────────────────────────────────────

describe('RampPicker `editable` : toujours 7 couleurs (AC7)', () => {
  it('une valeur de 5 couleurs affiche les 7 que le site public rend, et une aide qui le dit', () => {
    render(<Parent initiale={['#000001', '#000002', '#000003', '#000004', '#000005']} />)
    expect(pastilles()).toEqual(DEFAULT_RAMP)
    expect(screen.getByText(/compte 5 couleurs/)).toBeInTheDocument()
    expect(screen.queryByText('retouchée')).toBeNull()
  })

  it('aucune rampe enregistrée : les 7 couleurs par défaut, et l’aide le dit', () => {
    render(<Parent initiale={[]} />)
    expect(pastilles()).toEqual(DEFAULT_RAMP)
    expect(screen.getByText(/Aucune rampe enregistrée/)).toBeInTheDocument()
  })

  it('retoucher une pastille de cette rampe émet ses 7 couleurs, une seule changée', () => {
    const espion = vi.fn()
    render(<Parent initiale={['#000001', '#000002']} espion={espion} />)
    fireEvent.change(pastille(2), { target: { value: '#123456' } })
    expect(espion.mock.calls[0][0]).toEqual(DEFAULT_RAMP.map((c, i) => (i === 1 ? '#123456' : c)))
    // L'écho de 7 couleurs n'efface pas la retouche.
    expect(screen.getAllByText('retouchée')).toHaveLength(1)
    expect(screen.queryByText(/compte 2 couleurs/)).toBeNull()
  })
})

describe('RampPicker `editable` : accorder aux couleurs de l’observatoire (story backlog-arbre-couleurs-5, AC4)', () => {
  const OBSERVATOIRE = { principale: '#4a7c59', accent: '#a76528' }
  const GRIS = ['#808080', '#808080', '#868686', '#868686', '#8c8c8c', '#8c8c8c', '#909090']
  const accorder = () => fireEvent.click(screen.getByRole('button', { name: 'Accorder aux couleurs de l’observatoire' }))

  it('sans `couleursObservatoire` : ni assistant d’accord, ni avertissement, même sur sept gris', () => {
    render(<Parent initiale={GRIS} />)
    expect(screen.queryByRole('button', { name: /Accorder/ })).toBeNull()
    expect(screen.queryByTestId('avertissement-rampe')).toBeNull()
  })

  it('le bouton est décrit par son aide et remplit les 7 pastilles de la rampe accordée', () => {
    const espion = vi.fn()
    render(<Parent espion={espion} couleursObservatoire={OBSERVATOIRE} />)
    const bouton = screen.getByRole('button', { name: 'Accorder aux couleurs de l’observatoire' })
    expect(document.getElementById(bouton.getAttribute('aria-describedby')!)!.textContent).toMatch(
      /^Propose sept couleurs à partir de votre couleur principale et de votre couleur d’accent\. Vous pouvez\s+ensuite les modifier une à une\.$/,
    )
    accorder()
    const attendue = rampeAccordee(OBSERVATOIRE.principale, OBSERVATOIRE.accent)
    expect(espion).toHaveBeenCalledWith(attendue)
    expect(pastilles()).toEqual(attendue)
    // Une génération devient la référence : rien n'est « retouché ».
    expect(screen.queryByText('retouchée')).toBeNull()
  })

  it('avec une retouche : confirmation, « Remplacer » applique, le focus revient sur le bouton d’accord', () => {
    render(<Parent couleursObservatoire={OBSERVATOIRE} />)
    fireEvent.change(pastille(3), { target: { value: '#123456' } })
    accorder()
    expect(confirmation()).not.toBeNull()
    expect(pastille(3).value).toBe('#123456')
    fireEvent.click(within(confirmation()!).getByRole('button', { name: 'Remplacer' }))
    expect(pastilles()).toEqual(rampeAccordee(OBSERVATOIRE.principale, OBSERVATOIRE.accent))
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Accorder aux couleurs de l’observatoire' }))
  })

  it('l’avertissement nomme les mesures en échec et propose la bibliothèque, sans rien bloquer', () => {
    const espion = vi.fn()
    render(<Parent initiale={GRIS} espion={espion} couleursObservatoire={OBSERVATOIRE} />)
    const avertissement = screen.getByTestId('avertissement-rampe')
    expect(avertissement.textContent).toMatch(/se ressemblent beaucoup : la 1 et la 2/)
    expect(avertissement.textContent).toMatch(/sont ternes/)
    expect(avertissement.textContent).toMatch(/Vous pouvez enregistrer ces couleurs/)
    // Pas d'annonce à chaque pas de pastille.
    expect(avertissement.closest('[aria-live]')).toBeNull()

    fireEvent.click(within(avertissement).getByRole('button', { name: 'choisir une rampe dans la bibliothèque' }))
    expect(screen.getByRole('button', { name: 'Choisir dans la bibliothèque' })).toHaveAttribute('aria-expanded', 'true')

    // Les pastilles restent modifiables, l'émission part.
    fireEvent.change(pastille(1), { target: { value: '#123456' } })
    expect(espion).toHaveBeenCalled()
  })

  it('une rampe qui passe les mesures n’affiche aucun avertissement ; la rampe accordée non plus', () => {
    render(<Parent initiale={[...DEFAULT_RAMP]} couleursObservatoire={OBSERVATOIRE} />)
    expect(screen.queryByTestId('avertissement-rampe')).toBeNull()
    accorder()
    expect(screen.queryByTestId('avertissement-rampe')).toBeNull()
  })
})
