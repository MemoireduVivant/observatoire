// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story 23-3 (AC6/AC10) — ARIA jsdom du menu `RepresentationSwitch` : `radiogroup`, `radio` +
 * `aria-checked`, roving (un seul `tabindex=0`), `aria-live` status, dégradation par contenu
 * (1 id → aucun rendu ; 2 ids → 2 tuiles), icône + verbe. La preuve du gate `?repr` contre la
 * config admin est UNITAIRE (catalogue), pas E2E — ici on prouve l'a11y du menu.
 */
import React from 'react'
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent, within } from '@testing-library/react'
import RepresentationSwitch, { RepresentationCalque, RepresentationTiles, type OuvertureRepresentation } from '../RepresentationSwitch'
import { REPRESENTATIONS_REGISTRY } from '../representationsRegistry'
import { GESTE_DRILL_DESCRIPTION, GESTE_DRILL_DESCRIPTION_DOIGT, GESTE_ZOOM_DESCRIPTION_DOIGT } from '../gestureAffordance'
import type { RepresentationId } from '@/lib/representationsCatalog'

beforeEach(() => {
  try {
    window.localStorage.clear()
  } catch {
    /* no-op */
  }
})

describe('RepresentationSwitch — dégradation par contenu (§P6)', () => {
  it('1 seule représentation → aucun rendu (rien à choisir)', () => {
    const { container } = render(
      <RepresentationSwitch available={['tree']} value="tree" onChange={vi.fn()} />
    )
    expect(container).toBeEmptyDOMElement()
  })

  it('2 représentations → bouton d’entrée rendu', () => {
    render(<RepresentationSwitch available={['tree', 'table']} value="tree" onChange={vi.fn()} />)
    expect(screen.getByRole('button', { name: /Représentation/ })).toBeInTheDocument()
  })

  it('6 représentations (défaut vierge tree+table+icicle+sunburst+treemap+galaxie) → radiogroup de 6 tuiles ordonnées', () => {
    render(<RepresentationSwitch available={['tree', 'table', 'icicle', 'sunburst', 'treemap', 'galaxie']} value="tree" onChange={vi.fn()} />)
    fireEvent.click(screen.getByRole('button', { name: /Représentation —/ }))
    // 6 ids reste « même composant, grille suffit » (bucket 4+ → tuiles ordonnées, §P6). Palette v1 complète.
    expect(within(screen.getByRole('radiogroup')).getAllByRole('radio')).toHaveLength(6)
    // Verbes honnêtes : icicle « Comparer », sunburst « Rayonner », treemap « Juxtaposer », galaxie « Contempler » (§P6, INV-G).
    expect(screen.getByText('Comparer')).toBeInTheDocument()
    expect(screen.getByText('Rayonner')).toBeInTheDocument()
    expect(screen.getByText('Juxtaposer')).toBeInTheDocument()
    expect(screen.getByText('Contempler')).toBeInTheDocument()
  })
})

describe('RepresentationSwitch — ouverture + ARIA radiogroup', () => {
  const open = () => fireEvent.click(screen.getByRole('button', { name: /Représentation —/ }))

  it('ouvre un radiogroup avec une tuile radio par id activé', () => {
    render(<RepresentationSwitch available={['tree', 'table']} value="tree" onChange={vi.fn()} />)
    open()
    const group = screen.getByRole('radiogroup')
    const radios = within(group).getAllByRole('radio')
    expect(radios).toHaveLength(2)
  })

  it('aria-checked reflète la valeur courante', () => {
    render(<RepresentationSwitch available={['tree', 'table']} value="table" onChange={vi.fn()} />)
    open()
    const radios = screen.getAllByRole('radio')
    const checked = radios.filter((r) => r.getAttribute('aria-checked') === 'true')
    expect(checked).toHaveLength(1)
    expect(checked[0]).toHaveTextContent(/Tableau/)
  })

  it('roving tabindex : un SEUL radio focusable (tabindex=0)', () => {
    render(<RepresentationSwitch available={['tree', 'table']} value="tree" onChange={vi.fn()} />)
    open()
    const zeros = screen.getAllByRole('radio').filter((r) => r.getAttribute('tabindex') === '0')
    const minus = screen.getAllByRole('radio').filter((r) => r.getAttribute('tabindex') === '-1')
    expect(zeros).toHaveLength(1)
    expect(minus).toHaveLength(1)
  })

  it('région status aria-live annonce la représentation courante', () => {
    render(<RepresentationSwitch available={['tree', 'table']} value="tree" onChange={vi.fn()} />)
    const status = screen.getByRole('status')
    expect(status).toHaveAttribute('aria-live', 'polite')
    expect(status).toHaveTextContent(/Représentation : Arbre/)
  })

  it('icône + verbe toujours présents (Explorer / Parcourir)', () => {
    render(<RepresentationSwitch available={['tree', 'table']} value="tree" onChange={vi.fn()} />)
    open()
    expect(screen.getByText('Explorer')).toBeInTheDocument()
    expect(screen.getByText('Parcourir')).toBeInTheDocument()
  })
})

describe('RepresentationTiles — sélection clavier + clic', () => {
  const setup = (value: RepresentationId = 'tree') => {
    const onChange = vi.fn()
    render(<RepresentationTiles available={['tree', 'table']} value={value} onChange={onChange} />)
    return { onChange }
  }

  it('clic sur une tuile émet onChange avec son id', () => {
    const { onChange } = setup()
    fireEvent.click(screen.getByRole('radio', { name: /Parcourir/ }))
    expect(onChange).toHaveBeenCalledWith('table')
  })

  it('ArrowRight déplace la sélection (idiome radiogroup) et l’applique', () => {
    const { onChange } = setup('tree')
    fireEvent.keyDown(screen.getByRole('radio', { name: /Explorer/ }), { key: 'ArrowRight' })
    expect(onChange).toHaveBeenCalledWith('table')
  })

  it('ArrowLeft wrap-around → dernier élément', () => {
    const { onChange } = setup('tree')
    fireEvent.keyDown(screen.getByRole('radio', { name: /Explorer/ }), { key: 'ArrowLeft' })
    expect(onChange).toHaveBeenCalledWith('table')
  })

  it('Enter/Espace applique l’id de la tuile', () => {
    const { onChange } = setup('tree')
    fireEvent.keyDown(screen.getByRole('radio', { name: /Parcourir/ }), { key: 'Enter' })
    expect(onChange).toHaveBeenCalledWith('table')
  })
})

/**
 * Story 26-6 (**AC15**) — la `description` du registre est enfin RENDUE côté visiteur. Elle
 * existait pour les 7 entrées et ne vivait que dans le composeur admin ; les tuiles n'affichaient
 * qu'icône + verbe + label, si bien que « Galaxie / Contempler » ne disait pas que la vue est une
 * ambiance bornée à la classe — et une vue d'ambiance prise pour un outil de navigation passe pour
 * cassée (grief du porteur, ADR-26-19).
 *
 * ⚠️ Ces tests sont AJOUTÉS : aucun test ci-dessus n'a été modifié (AC négatif d'AC15 — l'idiome
 * `radiogroup`, le roving `tabIndex` et l'ordre de focus sont intouchés).
 */
describe('RepresentationTiles — AC15 ligne « à quoi ça sert »', () => {
  const setup = (value: RepresentationId = 'galaxie') => {
    const onChange = vi.fn()
    render(
      <RepresentationTiles available={['galaxie', 'table', 'treemap']} value={value} onChange={onChange} />,
    )
    return { onChange }
  }

  it('rend la description de la représentation ACTIVE (texte du registre, non réécrit)', () => {
    setup('galaxie')
    expect(screen.getByText(REPRESENTATIONS_REGISTRY.galaxie.description!)).toBeInTheDocument()
  })

  it('relie la description au radio ACTIF par aria-describedby (et à lui SEUL)', () => {
    setup('galaxie')
    const actif = screen.getByRole('radio', { name: /Contempler/ })
    const decritPar = actif.getAttribute('aria-describedby')
    expect(decritPar).toBeTruthy()
    // La cible existe vraiment et porte bien le texte (un `aria-describedby` pendouillant ne dit rien).
    expect(document.getElementById(decritPar!)?.textContent).toBe(
      REPRESENTATIONS_REGISTRY.galaxie.description,
    )
    // Les autres radios ne référencent PAS cette ligne : elle décrit UNE représentation à la fois.
    expect(screen.getByRole('radio', { name: /Parcourir/ })).not.toHaveAttribute('aria-describedby')
    expect(screen.getByRole('radio', { name: /Juxtaposer/ })).not.toHaveAttribute('aria-describedby')
  })

  it('le SURVOL décrit la tuile visée sans la sélectionner (répondre AVANT le clic)', () => {
    const { onChange } = setup('galaxie')
    fireEvent.mouseEnter(screen.getByRole('radio', { name: /Juxtaposer/ }))
    expect(screen.getByText(REPRESENTATIONS_REGISTRY.treemap.description!)).toBeInTheDocument()
    // ⭐ Le survol NE DOIT PAS changer la représentation : c'est ce qui distingue « regarder » de
    // « choisir ». Un `onMouseEnter` câblé sur `onChange` re-rendrait toute la vue au passage souris.
    expect(onChange).not.toHaveBeenCalled()
    // Sortie de la grille → la ligne revient à la représentation active.
    fireEvent.mouseLeave(screen.getByRole('radiogroup'))
    expect(screen.getByText(REPRESENTATIONS_REGISTRY.galaxie.description!)).toBeInTheDocument()
  })

  it('pendant le survol d’une AUTRE tuile, le radio actif ne revendique plus la ligne (ARIA délié)', () => {
    // ⚠️ Constat de code-review 26-6. La ligne est partagée entre « survolée » et « active » ; tant
    // qu'elle décrit l'active, `aria-describedby` dit vrai. Dès qu'un pointeur survole une autre
    // tuile, le texte change mais le radio actif ne change pas : garder la relation ferait annoncer
    // la description de « Juxtaposer » comme celle de « Contempler ». On délie plutôt que de mentir
    // — pointeur et lecteur d'écran cohabitent (loupe, VoiceOver piloté à la souris).
    setup('galaxie')
    const actif = screen.getByRole('radio', { name: /Contempler/ })
    expect(actif).toHaveAttribute('aria-describedby') // au repos : la ligne décrit bien l'actif
    fireEvent.mouseEnter(screen.getByRole('radio', { name: /Juxtaposer/ }))
    expect(actif).not.toHaveAttribute('aria-describedby')
    // Et la relation revient dès que le pointeur quitte la grille.
    fireEvent.mouseLeave(screen.getByRole('radiogroup'))
    expect(actif).toHaveAttribute('aria-describedby')
  })

  it('la description n’est PAS peinte en dégradé tenant (`data-label-unified`) — lisibilité découplée', () => {
    // ⚠️ Constat de code-review 26-6, même figure que le `linkBlendMode="multiply"` que cette story
    // corrige : `data-label-unified` rend le texte transparent découpé sur un dégradé
    // `--color-accent → --color-primary`, et `accent_color` est une entrée TENANT. Un accent clair
    // rendrait cette phrase illisible chez un observatoire — sans erreur, sans test rouge.
    setup('galaxie')
    const ligne = screen.getByText(REPRESENTATIONS_REGISTRY.galaxie.description!)
    expect(ligne.className).not.toMatch(/data-label-unified/)
  })

  it('la ligne est HORS du radiogroup (un groupe de radios ne contient que ses radios)', () => {
    setup('galaxie')
    const groupe = screen.getByRole('radiogroup')
    expect(groupe).not.toContainElement(screen.getByText(REPRESENTATIONS_REGISTRY.galaxie.description!))
  })

  it('AC négatif : l’ordre de focus et le roving tabindex sont INCHANGÉS (un seul radio à 0)', () => {
    setup('table')
    const radios = screen.getAllByRole('radio')
    expect(radios.map((r) => r.getAttribute('tabindex'))).toEqual(['-1', '0', '-1'])
  })
})

/**
 * Story `backlog-smartphone-9` (P10-2, R-1, AC5) : la description en DEUX parties : « ce que ça
 * montre », puis « comment s'en servir » selon le geste qui a ouvert le menu.
 */
describe('RepresentationTiles : la ligne « comment » suit le geste (AC5)', () => {
  const rendre = (value: RepresentationId, geste: 'doigt' | 'souris' | null) =>
    render(
      <RepresentationTiles available={['icicle', 'treemap', 'galaxie']} value={value} onChange={vi.fn()} geste={geste} />,
    )

  it('au doigt : « montre » puis la ligne doigt, toutes deux reliées au radio actif', () => {
    rendre('icicle', 'doigt')
    const actif = screen.getByRole('radio', { name: /Comparer/ })
    const ligne = document.getElementById(actif.getAttribute('aria-describedby')!)!
    expect(ligne.textContent).toContain(REPRESENTATIONS_REGISTRY.icicle.description!)
    expect(ligne.textContent).toContain(GESTE_DRILL_DESCRIPTION_DOIGT)
    expect(ligne.textContent).not.toMatch(/clic|molette/i)
  })

  it('à la souris : la ligne souris actuelle', () => {
    rendre('icicle', 'souris')
    const actif = screen.getByRole('radio', { name: /Comparer/ })
    const ligne = document.getElementById(actif.getAttribute('aria-describedby')!)!
    expect(ligne.textContent).toContain(GESTE_DRILL_DESCRIPTION)
    expect(ligne.textContent).not.toContain(GESTE_DRILL_DESCRIPTION_DOIGT)
  })

  it('sans geste relevé (clavier) : la phrase souris, statu quo (D9-3)', () => {
    rendre('icicle', null)
    expect(screen.getByText(GESTE_DRILL_DESCRIPTION)).toBeInTheDocument()
  })

  it('Mosaïque au doigt : le zoom seul ; Galaxie : aucune ligne « comment »', () => {
    const { unmount } = rendre('treemap', 'doigt')
    expect(screen.getByText(GESTE_ZOOM_DESCRIPTION_DOIGT)).toBeInTheDocument()
    unmount()
    rendre('galaxie', 'doigt')
    const actif = screen.getByRole('radio', { name: /Contempler/ })
    expect(document.getElementById(actif.getAttribute('aria-describedby')!)!.textContent).toBe(
      REPRESENTATIONS_REGISTRY.galaxie.description,
    )
  })
})

describe('RepresentationTiles : choisir n’est pas parcourir (D9-2)', () => {
  const setup = () => {
    const onChange = vi.fn()
    const onChoisir = vi.fn()
    render(<RepresentationTiles available={['tree', 'table', 'icicle']} value="tree" onChange={onChange} onChoisir={onChoisir} />)
    return { onChange, onChoisir }
  }

  it('le toucher (clic) choisit', () => {
    const { onChange, onChoisir } = setup()
    fireEvent.click(screen.getByRole('radio', { name: /Parcourir/ }))
    expect(onChoisir).toHaveBeenCalledWith('table')
    expect(onChange).not.toHaveBeenCalled()
  })

  it('Entrée et Espace choisissent', () => {
    const { onChoisir } = setup()
    fireEvent.keyDown(screen.getByRole('radio', { name: /Explorer/ }), { key: 'Enter' })
    fireEvent.keyDown(screen.getByRole('radio', { name: /Explorer/ }), { key: ' ' })
    expect(onChoisir).toHaveBeenCalledTimes(2)
    expect(onChoisir).toHaveBeenCalledWith('tree')
  })

  it('les flèches appliquent sans choisir (idiome radiogroup)', () => {
    const { onChange, onChoisir } = setup()
    fireEvent.keyDown(screen.getByRole('radio', { name: /Explorer/ }), { key: 'ArrowRight' })
    expect(onChange).toHaveBeenCalledWith('table')
    expect(onChoisir).not.toHaveBeenCalled()
  })
})

/**
 * Story `backlog-smartphone-9` (D9-1, AC1, AC3) : le site étroit : le bouton ne rend AUCUN panneau,
 * il remonte l'ouverture (geste + déclencheur) au parent, qui rend le calque dans la boîte de la vue.
 */
describe('RepresentationSwitch presentation="calque" (D9-1)', () => {
  function Site({ ouvrir }: { ouvrir?: (o: OuvertureRepresentation | null) => void }) {
    const [ouverture, setOuverture] = React.useState<OuvertureRepresentation | null>(null)
    return (
      <RepresentationSwitch
        available={['tree', 'table']}
        value="tree"
        onChange={vi.fn()}
        presentation="calque"
        open={ouverture !== null}
        onOpenChange={(o) => {
          ouvrir?.(o)
          setOuverture(o)
        }}
        idCalque="calque-repr"
      />
    )
  }
  const bouton = () => screen.getByRole('button', { name: /Représentation —/ })

  it('ouvrir ne rend aucun panneau flottant : ni dialog, ni radiogroup dans le composant', () => {
    render(<Site />)
    fireEvent.click(bouton())
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(screen.queryByRole('radiogroup')).toBeNull()
    expect(bouton()).toHaveAttribute('aria-expanded', 'true')
    expect(bouton()).toHaveAttribute('aria-controls', 'calque-repr')
  })

  it('le geste est relevé au pointerdown du bouton, et le déclencheur remonte avec lui', () => {
    const ouvrir = vi.fn()
    render(<Site ouvrir={ouvrir} />)
    fireEvent.pointerDown(bouton(), { pointerType: 'touch' })
    fireEvent.click(bouton())
    expect(ouvrir).toHaveBeenLastCalledWith({ geste: 'doigt', declencheur: bouton() })
  })

  it('ouvert au clavier (aucun pointerdown) : geste null', () => {
    const ouvrir = vi.fn()
    render(<Site ouvrir={ouvrir} />)
    fireEvent.click(bouton())
    expect(ouvrir).toHaveBeenLastCalledWith({ geste: null, declencheur: bouton() })
  })

  it('re-toucher le bouton ferme', () => {
    const ouvrir = vi.fn()
    render(<Site ouvrir={ouvrir} />)
    fireEvent.click(bouton())
    fireEvent.click(bouton())
    expect(ouvrir).toHaveBeenLastCalledWith(null)
    expect(bouton()).toHaveAttribute('aria-expanded', 'false')
  })
})

describe('RepresentationCalque : appliquer et fermer (P10-1, D9-2, AC3, AC4)', () => {
  function Banc({ geste = 'doigt' as 'doigt' | 'souris' | null, onChange = vi.fn() }) {
    // Ref par état : le calque se monte une fois le bouton dans le DOM, comme dans la page, où il
    // ne s'ouvre que par le toucher de ce bouton.
    const [declencheur, setDeclencheur] = React.useState<HTMLButtonElement | null>(null)
    const [ouvert, setOuvert] = React.useState(true)
    const [value, setValue] = React.useState<RepresentationId>('tree')
    return (
      <>
        <button ref={setDeclencheur} type="button">Représentation</button>
        <div className="relative">
          {ouvert && declencheur && (
            <RepresentationCalque
              id="calque-repr"
              available={['tree', 'table', 'icicle']}
              value={value}
              onChange={(id) => {
                onChange(id)
                setValue(id)
              }}
              ouverture={{ geste, declencheur }}
              onFermer={() => setOuvert(false)}
            />
          )}
        </div>
      </>
    )
  }

  it('un calque non modal titré « Représentation », avec son X', () => {
    render(<Banc />)
    const calque = screen.getByRole('dialog', { name: 'Représentation' })
    expect(calque).not.toHaveAttribute('aria-modal')
    expect(calque.id).toBe('calque-repr')
    expect(screen.getByRole('button', { name: 'Fermer le choix de représentation' })).toBeInTheDocument()
    expect(within(calque).getAllByRole('radio')).toHaveLength(3)
  })

  it('toucher une tuile non active : applique, ferme, rend le focus au bouton', () => {
    const onChange = vi.fn()
    render(<Banc onChange={onChange} />)
    fireEvent.click(screen.getByRole('radio', { name: /Parcourir/ }))
    expect(onChange).toHaveBeenCalledWith('table')
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Représentation' }))
  })

  it('toucher la tuile active : ferme sans rien changer', () => {
    const onChange = vi.fn()
    render(<Banc onChange={onChange} />)
    fireEvent.click(screen.getByRole('radio', { name: /Explorer/ }))
    expect(onChange).not.toHaveBeenCalled()
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('ouvert au clavier : focus sur le radio actif', () => {
    render(<Banc geste={null} />)
    expect(document.activeElement).toBe(screen.getByRole('radio', { name: /Explorer/ }))
  })

  it('← → appliquent sans fermer ; Entrée applique et ferme', () => {
    const onChange = vi.fn()
    render(<Banc geste={null} onChange={onChange} />)
    fireEvent.keyDown(screen.getByRole('radio', { name: /Explorer/ }), { key: 'ArrowRight' })
    expect(onChange).toHaveBeenLastCalledWith('table')
    expect(screen.getByRole('dialog')).toBeInTheDocument()
    expect(document.activeElement).toBe(screen.getByRole('radio', { name: /Parcourir/ }))
    fireEvent.keyDown(screen.getByRole('radio', { name: /Parcourir/ }), { key: 'ArrowRight' })
    fireEvent.keyDown(screen.getByRole('radio', { name: /Comparer/ }), { key: 'Enter' })
    expect(onChange).toHaveBeenLastCalledWith('icicle')
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Représentation' }))
  })

  it('Échap ferme sans appliquer et rend le focus au bouton', () => {
    const onChange = vi.fn()
    render(<Banc geste={null} onChange={onChange} />)
    fireEvent.keyDown(document.activeElement!, { key: 'Escape' })
    expect(onChange).not.toHaveBeenCalled()
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Représentation' }))
  })

  it('le X ferme', () => {
    render(<Banc />)
    fireEvent.click(screen.getByRole('button', { name: 'Fermer le choix de représentation' }))
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('la description suit le geste d’ouverture (doigt)', () => {
    render(<Banc />)
    fireEvent.keyDown(screen.getByRole('radio', { name: /Explorer/ }), { key: 'ArrowLeft' })
    expect(screen.getByText(GESTE_DRILL_DESCRIPTION_DOIGT)).toBeInTheDocument()
  })
})

describe('RepresentationSwitch presentation="flottant" : geste relevé (R-2, AC5, AC6)', () => {
  it('ouvert au doigt (iPad ≥ 1024) : panneau flottant, ligne doigt', () => {
    render(<RepresentationSwitch available={['icicle', 'table']} value="icicle" onChange={vi.fn()} />)
    const bouton = screen.getByRole('button', { name: /Représentation —/ })
    fireEvent.pointerDown(bouton, { pointerType: 'touch' })
    fireEvent.click(bouton)
    expect(screen.getByRole('dialog')).toHaveAttribute('aria-modal', 'true')
    expect(screen.getByText(GESTE_DRILL_DESCRIPTION_DOIGT)).toBeInTheDocument()
  })

  it('ouvert à la souris : ligne souris ; toucher une tuile applique SANS fermer (AC6)', () => {
    const onChange = vi.fn()
    render(<RepresentationSwitch available={['icicle', 'table']} value="icicle" onChange={onChange} />)
    const bouton = screen.getByRole('button', { name: /Représentation —/ })
    fireEvent.pointerDown(bouton, { pointerType: 'mouse' })
    fireEvent.click(bouton)
    expect(screen.getByText(GESTE_DRILL_DESCRIPTION)).toBeInTheDocument()
    fireEvent.click(screen.getByRole('radio', { name: /Parcourir/ }))
    expect(onChange).toHaveBeenCalledWith('table')
    expect(screen.getByRole('dialog')).toBeInTheDocument()
  })
})
