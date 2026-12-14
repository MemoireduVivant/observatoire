// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story `backlog-sommaire-14b-editeur-sections-admin` : l'éditeur à sections, rendu SEUL, sur
 * quelques graphiques (le panneau entier monte ~40 lignes : son test ne garde que le câblage).
 *
 * dnd-kit est mocké : `onDragEnd` est capturé, un dépôt se joue comme le geste réel, sans moteur.
 */
import React, { useState } from 'react'
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent, within, act } from '@testing-library/react'
import type { Bloc } from '@/lib/layoutConfig'
import { STATS_REGISTRY } from '@/lib/statsRegistry'
import type { SortableItem } from '../SortableToggleList'

type Fin = (e: { active: { id: string }; over: { id: string; data?: { current?: unknown }; rect?: unknown } | null }) => void
let finDuGlisser: Fin | undefined
vi.mock('@dnd-kit/core', () => ({
  DndContext: ({ children, onDragEnd }: { children: React.ReactNode; onDragEnd: Fin }) => {
    finDuGlisser = onDragEnd
    return <div>{children}</div>
  },
  DragOverlay: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
  closestCenter: vi.fn(),
  pointerWithin: vi.fn(),
  PointerSensor: vi.fn(),
  useSensor: vi.fn(),
  useSensors: vi.fn(() => []),
  useDroppable: () => ({ setNodeRef: vi.fn(), isOver: false }),
}))
vi.mock('@dnd-kit/sortable', () => ({
  SortableContext: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
  useSortable: () => ({ attributes: { tabIndex: 0, role: 'button' }, listeners: {}, setNodeRef: vi.fn(), transform: null, transition: '', isDragging: false }),
}))
vi.mock('@dnd-kit/utilities', () => ({ CSS: { Transform: { toString: () => '' } } }))

import { EditeurLayout, LIBELLES_EDITEUR, libelleCompte, nommerFiches, raisonBlocageTitres } from '../EditeurLayout'
import { CONTEXTES_FICHE_ROUTABLES } from '@/lib/visu/sectionDisponibilite'

// Des clés réelles du registre territoire : leurs largeurs en viennent.
const DEMI = STATS_REGISTRY.filter((s) => s.width === 'half').map((s) => s.key)
const PLEINE = STATS_REGISTRY.filter((s) => s.width === 'full').map((s) => s.key)
const [A, B, C] = DEMI
const [D, E] = PLEINE
const NOMS: Record<string, string> = { [A]: 'Alpha', [B]: 'Bêta', [C]: 'Gamma', [D]: 'Delta', [E]: 'Epsilon' }

const stat = (cle: string) => ({ type: 'stat' as const, cle })
const section = (id: string, titre: string, cles: string[], extra: object = {}) => ({ type: 'section' as const, id, titre, blocs: cles.map(stat), ...extra })
const item = (key: string, extra: Partial<SortableItem> = {}): SortableItem => ({
  key,
  label: NOMS[key] ?? key,
  enabled: true,
  visible_by_default: true,
  order: 0,
  ...extra,
})

/** Un aléatoire déterministe pour `genererIdSection`. */
const sequence = () => {
  let n = 0
  return () => ((n++ * 7 + 3) % 36) / 36
}

let blocsCourants: Bloc[] = []
let annonces: string[] = []

function Banc({
  initial,
  items: itemsInitiaux,
  monde = 'territoire',
  ajoutees = [],
  modifiable = true,
  disponibilite,
}: {
  initial: Bloc[]
  items?: SortableItem[]
  monde?: 'territoire' | 'espece'
  ajoutees?: string[]
  modifiable?: boolean
  disponibilite?: React.ComponentProps<typeof EditeurLayout>['disponibilite']
}) {
  const [blocs, setBlocs] = useState<Bloc[]>(initial)
  const [items, setItems] = useState<SortableItem[]>(itemsInitiaux ?? Object.keys(NOMS).map((k) => item(k)))
  blocsCourants = blocs
  return (
    <EditeurLayout
      monde={monde}
      blocs={blocs}
      items={items}
      onItemsChange={setItems}
      onGeste={(g) => setBlocs((b) => g(b))}
      onAnnonce={(t) => annonces.push(t)}
      modifiable={modifiable}
      ajoutees={ajoutees}
      disponibilite={disponibilite}
      aleatoire={sequence()}
    />
  )
}

/** La forme lisible de l'arbre courant : `a [Titre: b c]`. */
const forme = () =>
  blocsCourants.map((b) => (b.type === 'stat' ? NOMS[b.cle] : `[${b.titre}:${b.blocs.map((s) => ` ${NOMS[s.cle]}`).join('')}]`)).join(' ')
const pasSurBody = () => {
  expect(document.activeElement).not.toBe(document.body)
  expect(document.activeElement).not.toBeNull()
}
const bouton = (nom: string) => screen.getByRole('button', { name: nom })

/** a, [Faune : b c], d, [Flore : e] */
const ARBRE: Bloc[] = [stat(A), section('sec-faune0', 'Faune', [B, C]), stat(D), section('sec-flore0', 'Flore', [E])]

beforeEach(() => {
  blocsCourants = []
  annonces = []
  finDuGlisser = undefined
})

describe('AC1 : l’arbre à l’écran', () => {
  it('un intercalaire « Hors section » au début de CHAQUE suite hors section, qui nomme son groupe', () => {
    render(<Banc initial={ARBRE} />)
    const intercalaires = screen.getAllByText('Hors section', { selector: 'p' })
    expect(intercalaires).toHaveLength(2)
    for (const p of intercalaires) {
      const groupe = p.closest('[role="group"]')!
      expect(groupe.getAttribute('aria-labelledby')).toBe(p.id)
    }
    // Alpha dans le premier groupe, Delta dans le second : aucun graphique hors section sans intercalaire.
    expect(within(intercalaires[0].closest('[role="group"]') as HTMLElement).getByDisplayValue('Alpha')).toBeTruthy()
    expect(within(intercalaires[1].closest('[role="group"]') as HTMLElement).getByDisplayValue('Delta')).toBeTruthy()
  })

  it('les graphiques d’une section sont dans son groupe, décalés de 24 px', () => {
    render(<Banc initial={ARBRE} />)
    const groupe = screen.getByRole('group', { name: 'Faune' })
    expect(within(groupe).getByDisplayValue('Bêta')).toBeTruthy()
    expect(within(groupe).getByDisplayValue('Gamma')).toBeTruthy()
    expect(groupe.querySelector('[data-zone-section]')!.className).toContain('ml-6')
  })
})

describe('AC2 : la ligne de graphique', () => {
  it('largeur en lecture seule, badge « Nouveau » et son aide sur une clé ajoutée', () => {
    render(<Banc initial={ARBRE} ajoutees={[D]} />)
    const cadre = (cle: string) => document.querySelector<HTMLElement>(`[data-ligne-cadre="${cle}"]`)!
    expect(within(cadre(A)).getByText('Demi-largeur')).toBeTruthy()
    expect(within(cadre(D)).getByText('Pleine largeur')).toBeTruthy()
    expect(within(cadre(D)).getByText('Nouveau')).toBeTruthy()
    expect(within(cadre(D)).getByText('Ajouté par une mise à jour de l’observatoire, placé en fin de liste.')).toBeTruthy()
    expect(within(cadre(A)).queryByText('Nouveau')).toBeNull()
    expect(screen.getByText('Sur ordinateur, deux graphiques en demi-largeur d’une même section se placent côte à côte.')).toBeTruthy()
  })

  it('la poignée est réservée à la souris : un `<span aria-hidden>`, sans les attributs de dnd-kit, non focusable', () => {
    render(<Banc initial={ARBRE} />)
    const poignee = document.querySelector<HTMLElement>(`[data-poignee="${A}"]`)!
    expect(poignee.tagName).toBe('SPAN')
    expect(poignee.getAttribute('aria-hidden')).toBe('true')
    expect(poignee.hasAttribute('tabindex')).toBe(false)
    expect(poignee.hasAttribute('role')).toBe(false)
    expect(screen.queryByLabelText(/^Réordonner /)).toBeNull()
  })
})

describe('AC3 : la ligne de section', () => {
  it('titre en `<h3>`, barre de 4 px à la couleur de la section, compte, Modifier et Supprimer, aucun interrupteur', () => {
    render(<Banc initial={[section('sec-faune0', 'Faune', [B, C]), section('sec-flore0', 'Flore', [E], { style: { couleur: 'primaire' } })]} />)
    expect(screen.getByRole('heading', { level: 3, name: 'Faune' })).toBeTruthy()
    expect(document.querySelector<HTMLElement>('[data-barre-section="sec-faune0"]')!.style.background).toBe('var(--color-accent)')
    expect(document.querySelector<HTMLElement>('[data-barre-section="sec-flore0"]')!.style.background).toBe('var(--color-primary)')
    expect(document.querySelector('[data-barre-section="sec-faune0"]')!.className).toContain('w-1')
    const entete = screen.getByRole('heading', { name: 'Faune' }).parentElement!
    expect(within(entete).getByText('2 graphiques')).toBeTruthy()
    expect(within(entete).queryByRole('checkbox')).toBeNull()
    expect(bouton('Modifier la section « Faune »')).toBeTruthy()
    expect(bouton('Supprimer la section « Faune »')).toBeTruthy()
  })
})

describe('AC4 et AC15 : l’état vide et la proposition', () => {
  it('sans section : une phrase, « Ajouter une section » et « Partir des sections proposées », avec son aide', () => {
    render(<Banc initial={[stat(A), stat(B)]} />)
    expect(screen.getByText('Aucune section : vos visiteurs voient tous leurs graphiques à la suite, sans sommaire.')).toBeTruthy()
    expect(bouton('Ajouter une section')).toBeTruthy()
    const proposer = bouton('Partir des sections proposées')
    expect(document.getElementById(proposer.getAttribute('aria-describedby')!)!.textContent).toBe(LIBELLES_EDITEUR.aideProposer)
  })

  it('« Partir des sections proposées » range dans des sections, puis disparaît ; l’état vide aussi', () => {
    render(<Banc initial={STATS_REGISTRY.map((s) => stat(s.key))} items={STATS_REGISTRY.map((s) => item(s.key))} />)
    fireEvent.click(bouton('Partir des sections proposées'))
    expect(blocsCourants.some((b) => b.type === 'section')).toBe(true)
    expect(screen.queryByRole('button', { name: 'Partir des sections proposées' })).toBeNull()
    expect(screen.queryByText(LIBELLES_EDITEUR.etatVide)).toBeNull()
    // Aucune clé perdue.
    expect(blocsCourants.flatMap((b) => (b.type === 'stat' ? [b.cle] : b.blocs.map((s) => s.cle))).sort()).toEqual(STATS_REGISTRY.map((s) => s.key).sort())
  })
})

describe('AC5 : Ajouter une section', () => {
  it('en fin de racine, « Nouvelle section » puis « Nouvelle section 2 », `id` distincts, panneau ouvert et focus dans le Titre', () => {
    render(<Banc initial={[stat(A)]} />)
    fireEvent.click(bouton('Ajouter une section'))
    const titre = document.activeElement as HTMLInputElement
    expect(titre.value).toBe('Nouvelle section')
    expect(titre.hasAttribute('data-titre-section')).toBe(true)
    fireEvent.click(bouton('Ajouter une section'))
    const sections = blocsCourants.filter((b) => b.type === 'section')
    expect(sections.map((s) => s.titre)).toEqual(['Nouvelle section', 'Nouvelle section 2'])
    expect(sections[0].id).not.toBe(sections[1].id)
    for (const s of sections) expect(s.id).toMatch(/^sec-[a-z0-9]{10}$/)
    // Renommer ne change pas l'`id`.
    const id = sections[0].id
    fireEvent.change(document.querySelector(`[data-titre-section="${id}"]`)!, { target: { value: 'Oiseaux' } })
    expect(blocsCourants.find((b) => b.type === 'section' && b.id === id)).toMatchObject({ titre: 'Oiseaux' })
  })

  it('à 30 sections, le bouton est désactivé avec sa raison', () => {
    const trente = Array.from({ length: 30 }, (_, i) => section(`sec-n${String(i).padStart(5, '0')}`, `S${i}`, []))
    render(<Banc initial={trente} />)
    const ajouter = bouton('Ajouter une section') as HTMLButtonElement
    expect(ajouter.disabled).toBe(true)
    expect(document.getElementById(ajouter.getAttribute('aria-describedby')!)!.textContent).toBe('30 sections au plus.')
  })
})

describe('AC6 et AC7 : Modifier', () => {
  const ouvrir = () => fireEvent.click(bouton('Modifier la section « Faune »'))

  it('le panneau : Titre, Description et son aide, Couleur du titre à trois choix avec pastilles', () => {
    render(<Banc initial={ARBRE} />)
    expect(bouton('Modifier la section « Faune »').getAttribute('aria-expanded')).toBe('false')
    ouvrir()
    expect(bouton('Modifier la section « Faune »').getAttribute('aria-expanded')).toBe('true')
    expect((screen.getByLabelText('Titre') as HTMLInputElement).maxLength).toBe(120)
    const description = screen.getByLabelText('Description') as HTMLTextAreaElement
    expect(description.maxLength).toBe(300)
    expect(document.getElementById(description.getAttribute('aria-describedby')!)!.textContent).toBe(LIBELLES_EDITEUR.aideDescription)
    const groupe = screen.getByRole('group', { name: 'Couleur du titre' })
    expect(within(groupe).getAllByRole('radio').map((r) => (r as HTMLInputElement).labels![0].textContent)).toEqual([
      'Par défaut',
      'Couleur d’accentuation',
      'Couleur primaire',
    ])
    expect(within(groupe).getByText('Par défaut, couleur d’accentuation.')).toBeTruthy()
    // Chaque pastille est décorative, dans le libellé d'un bouton radio qui porte le nom.
    for (const pastille of groupe.querySelectorAll<HTMLElement>('[data-pastille]')) {
      expect(pastille.getAttribute('aria-hidden')).toBe('true')
      expect(pastille.closest('label')!.querySelector('input[type="radio"]')).toBeTruthy()
      expect(pastille.style.background).toMatch(/^var\(--color-(accent|primary)\)$/)
    }
  })

  it('« Par défaut » n’écrit jamais `accent` : revenir à « Par défaut » retire le champ', () => {
    render(<Banc initial={ARBRE} />)
    ouvrir()
    fireEvent.click(screen.getByLabelText('Couleur d’accentuation'))
    expect(blocsCourants[1]).toMatchObject({ style: { couleur: 'accent' } })
    fireEvent.click(screen.getByLabelText('Par défaut'))
    expect(blocsCourants[1]).not.toHaveProperty('style')
  })

  it('une description vidée quitte la section', () => {
    render(<Banc initial={ARBRE} />)
    ouvrir()
    fireEvent.change(screen.getByLabelText('Description'), { target: { value: 'Texte' } })
    expect(blocsCourants[1]).toMatchObject({ description: 'Texte' })
    fireEvent.change(screen.getByLabelText('Description'), { target: { value: '' } })
    expect(blocsCourants[1]).not.toHaveProperty('description')
  })

  it('AC7 : titre vide, titre en double : `aria-invalid` et message lié', () => {
    render(<Banc initial={ARBRE} />)
    ouvrir()
    const titre = screen.getByLabelText('Titre') as HTMLInputElement
    fireEvent.change(titre, { target: { value: ' ' } })
    expect(titre.getAttribute('aria-invalid')).toBe('true')
    expect(document.getElementById(titre.getAttribute('aria-describedby')!)!.textContent).toBe('Donnez un titre à cette section.')
    expect(raisonBlocageTitres(blocsCourants)).toBe('Donnez un titre à chaque section.')
    fireEvent.change(titre, { target: { value: 'FLORE ' } })
    expect(document.getElementById(titre.getAttribute('aria-describedby')!)!.textContent).toBe('Une autre section porte déjà ce titre.')
    expect(raisonBlocageTitres(blocsCourants)).toBe('Donnez un titre différent à chaque section.')
    // Les espaces de bord partent en quittant le champ.
    fireEvent.blur(titre)
    expect(blocsCourants[1]).toMatchObject({ titre: 'FLORE' })
    fireEvent.change(titre, { target: { value: 'Oiseaux' } })
    expect(titre.hasAttribute('aria-invalid')).toBe(false)
    expect(raisonBlocageTitres(blocsCourants)).toBeNull()
  })

  it('côté Espèces seulement : Disponibilité, et le Seuil de rang caché sur « Espèce » ; « Les deux » et « Tous rangs » n’écrivent rien', () => {
    const { unmount } = render(<Banc initial={ARBRE} />)
    ouvrir()
    expect(screen.queryByRole('group', { name: 'Disponibilité' })).toBeNull()
    unmount()
    render(<Banc initial={ARBRE} monde="espece" />)
    ouvrir()
    const dispo = screen.getByRole('group', { name: 'Disponibilité' })
    expect(within(dispo).getAllByRole('radio').map((r) => (r as HTMLInputElement).labels![0].textContent)).toEqual(['Espèce', 'Taxon', 'Les deux'])
    const seuil = () => screen.queryByRole('group', { name: 'Seuil de rang' })
    expect(within(seuil()!).getByLabelText('dès :')).toBeTruthy()
    fireEvent.change(within(seuil()!).getByLabelText('dès :'), { target: { value: 'classe' } })
    expect(blocsCourants[1]).toMatchObject({ min_rang: 'classe' })
    fireEvent.click(screen.getByRole('button', { name: 'Inverser le sens du seuil de rang de la section « Faune »' }))
    expect(within(seuil()!).getByLabelText('jusqu’à :')).toBeTruthy()
    expect(blocsCourants[1]).toMatchObject({ min_rang_sens: 'bas' })
    fireEvent.change(within(seuil()!).getByLabelText('jusqu’à :'), { target: { value: '' } })
    expect(blocsCourants[1]).not.toHaveProperty('min_rang')
    expect(blocsCourants[1]).not.toHaveProperty('min_rang_sens')
    fireEvent.click(within(dispo).getByLabelText('Espèce'))
    expect(blocsCourants[1]).toMatchObject({ disponibilite: 'espece' })
    expect(seuil()).toBeNull()
    fireEvent.click(within(dispo).getByLabelText('Les deux'))
    expect(blocsCourants[1]).not.toHaveProperty('disponibilite')
  })
})

describe('AC8 : Supprimer', () => {
  it('confirmation en ligne : question, phrase accordée, focus sur « Garder », Échap garde', () => {
    render(<Banc initial={ARBRE} />)
    fireEvent.click(bouton('Supprimer la section « Faune »'))
    const dialogue = screen.getByRole('alertdialog')
    expect(within(dialogue).getByText('Supprimer la section « Faune » ?')).toBeTruthy()
    expect(within(dialogue).getByText('Ses 2 graphiques resteront à leur place, hors section.')).toBeTruthy()
    expect(document.activeElement?.textContent).toBe('Garder')
    fireEvent.keyDown(document, { key: 'Escape' })
    expect(screen.queryByRole('alertdialog')).toBeNull()
    expect(document.activeElement).toBe(bouton('Supprimer la section « Faune »'))
    expect(forme()).toBe('Alpha [Faune: Bêta Gamma] Delta [Flore: Epsilon]')

    fireEvent.click(bouton('Supprimer la section « Flore »'))
    expect(screen.getByText('Son graphique restera à sa place, hors section.')).toBeTruthy()
    fireEvent.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Garder' }))
    expect(screen.queryByRole('alertdialog')).toBeNull()
  })

  it('confirmée : les graphiques restent à leur place, hors section ; le focus va sur le premier sorti', () => {
    render(<Banc initial={ARBRE} />)
    fireEvent.click(bouton('Supprimer la section « Faune »'))
    fireEvent.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Supprimer la section' }))
    expect(forme()).toBe('Alpha Bêta Gamma Delta [Flore: Epsilon]')
    expect(document.activeElement).toBe(bouton('Monter « Bêta » dans l’ordre'))
  })

  it('une section vide : « Elle ne contient aucun graphique. » ; le focus va sur la ligne d’avant', () => {
    render(<Banc initial={[stat(A), stat(B), section('sec-vide00', 'Vide', [])]} />)
    fireEvent.click(bouton('Supprimer la section « Vide »'))
    expect(screen.getByText('Elle ne contient aucun graphique.')).toBeTruthy()
    fireEvent.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Supprimer la section' }))
    expect(forme()).toBe('Alpha Bêta')
    // « Descendre » de Bêta est désactivé (dernier) : on reste sur « Monter ».
    expect(document.activeElement).toBe(bouton('Monter « Bêta » dans l’ordre'))
  })

  it('la ligne d’avant n’a plus ni Monter ni Descendre actifs : son « Déplacer »', () => {
    render(<Banc initial={[stat(A), section('sec-vide00', 'Vide', [])]} />)
    fireEvent.click(bouton('Supprimer la section « Vide »'))
    fireEvent.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Supprimer la section' }))
    expect(forme()).toBe('Alpha')
    expect(document.activeElement).toBe(bouton('Déplacer « Alpha »'))
  })

  it('la seule ligne de l’écran : le focus va sur « Ajouter une section », jamais sur `<body>`', () => {
    render(<Banc initial={[section('sec-vide00', 'Vide', [])]} />)
    fireEvent.click(bouton('Supprimer la section « Vide »'))
    fireEvent.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Supprimer la section' }))
    expect(document.activeElement).toBe(bouton('Ajouter une section'))
  })
})

describe('AC9 : une section qui ne s’affichera pas', () => {
  it('vide : la phrase et la zone de dépôt nommée', () => {
    render(<Banc initial={[section('sec-vide00', 'Vide', [])]} />)
    expect(screen.getByText('Cette section ne s’affichera pas : elle ne contient aucun graphique.')).toBeTruthy()
    expect(screen.getByText('Glissez des graphiques ici, ou utilisez « Déplacer vers » sur un graphique.')).toBeTruthy()
  })

  it('aucun graphique activé, puis tous éteints par défaut ; une seule phrase par ligne', () => {
    const items = Object.keys(NOMS).map((k) => item(k, k === B || k === C ? { enabled: false } : k === E ? { visible_by_default: false } : {}))
    render(<Banc initial={ARBRE} items={items} />)
    const faune = screen.getByRole('group', { name: 'Faune' })
    expect(within(faune).getByText('Cette section ne s’affichera pas : aucun de ses graphiques n’est activé.')).toBeTruthy()
    expect(within(faune).getByText('2 graphiques, tous désactivés')).toBeTruthy()
    const flore = screen.getByRole('group', { name: 'Flore' })
    expect(within(flore).getByText('Vos visiteurs verront le titre de cette section, sans graphique affiché au départ.')).toBeTruthy()
    expect(within(flore).getAllByText(/^(Information|Avertissement) :/)).toHaveLength(1)
  })
})

describe('AC10 : côté Espèces, où la section s’affiche', () => {
  // `phenologie` s'affiche sur toutes les fiches, `fiche.statutsDetail` sur la seule fiche espèce.
  const PARTOUT = 'phenologie'
  const ESPECE = 'fiche.statutsDetail'
  const dispo = { visuConfig: {}, placementKpi: 'flux' as const }
  const items = [item(PARTOUT, { label: 'Phénologie' }), item(ESPECE, { label: 'Statuts' }), item('zz', { label: 'Nulle part' })]
  const phrasesDe = (blocs: Bloc[]) => {
    const { unmount } = render(<Banc initial={blocs} items={items} monde="espece" disponibilite={dispo} />)
    const tout = document.body.textContent!
    unmount()
    return { tout }
  }

  it('affichée partout où ses graphiques s’affichent : rien', () => {
    expect(phrasesDe([section('sec-aaaaaa', 'S', [ESPECE])]).tout).not.toMatch(/S’affiche sur|ne s’affichera sur aucune/)
    expect(phrasesDe([section('sec-aaaaaa', 'S', [PARTOUT])]).tout).not.toMatch(/S’affiche sur|ne s’affichera sur aucune/)
  })

  it('sur une partie des fiches, par une restriction déclarée : l’information neutre et la seconde vérité', () => {
    const { tout } = phrasesDe([section('sec-aaaaaa', 'S', [PARTOUT], { disponibilite: 'espece' })])
    expect(tout).toContain('S’affiche sur les fiches espèce. Sur les autres fiches, ses graphiques ne s’affichent pas non plus.')
    const seuil = phrasesDe([section('sec-aaaaaa', 'S', [PARTOUT], { disponibilite: 'taxon', min_rang: 'phylum' })]).tout
    expect(seuil).toContain('S’affiche sur les fiches règne et embranchement. Sur les autres fiches, ses graphiques ne s’affichent pas non plus.')
  })

  it('nulle part : l’avertissement dérivé, ou celui qui nomme seulement ce qui est réglé', () => {
    expect(phrasesDe([section('sec-aaaaaa', 'S', ['zz'])]).tout).toContain(
      'Cette section ne s’affichera sur aucune fiche : aucun de ses graphiques n’y est disponible.',
    )
    expect(phrasesDe([section('sec-aaaaaa', 'S', [ESPECE], { disponibilite: 'taxon' })]).tout).toContain(
      'Cette section ne s’affichera sur aucune fiche : sa disponibilité exclut toutes les fiches où ses graphiques s’affichent.',
    )
    expect(phrasesDe([section('sec-aaaaaa', 'S', [ESPECE], { min_rang: 'regne' })]).tout).not.toContain('seuil de rang exclut')
    expect(phrasesDe([section('sec-bbbbbb', 'T', [ESPECE], { disponibilite: 'taxon', min_rang: 'famille' })]).tout).toContain(
      'Cette section ne s’affichera sur aucune fiche : sa disponibilité et son seuil de rang excluent toutes les fiches où ses graphiques s’affichent.',
    )
  })

  it('les fiches sont nommées par leur rang, en minuscules, jointes par « , » et « et »', () => {
    expect(nommerFiches(CONTEXTES_FICHE_ROUTABLES.slice(0, 1))).toBe('espèce')
    expect(nommerFiches(CONTEXTES_FICHE_ROUTABLES.slice(1, 3))).toBe('règne et embranchement')
    expect(nommerFiches(CONTEXTES_FICHE_ROUTABLES.slice(0, 4))).toBe('espèce, règne, embranchement et classe')
  })

  it('l’apparition d’un avertissement est annoncée (par la région de la barre), une information non', () => {
    render(<Banc initial={[section('sec-aaaaaa', 'S', [ESPECE]), section('sec-bbbbbb', 'P', [PARTOUT])]} items={items} monde="espece" disponibilite={dispo} />)
    // Une information qui apparaît : rien n'est annoncé.
    fireEvent.click(bouton('Modifier la section « P »'))
    fireEvent.click(within(screen.getByRole('group', { name: 'P' })).getByLabelText('Espèce'))
    expect(screen.getByText(/^S’affiche sur les fiches espèce\./)).toBeTruthy()
    expect(annonces).toEqual([])
    // Un avertissement qui apparaît : il est annoncé.
    fireEvent.click(bouton('Modifier la section « S »'))
    fireEvent.click(within(screen.getByRole('group', { name: 'S' })).getByLabelText('Taxon'))
    expect(annonces).toEqual(['Cette section ne s’affichera sur aucune fiche : sa disponibilité exclut toutes les fiches où ses graphiques s’affichent.'])
  })
})

describe('AC11 et AC12 : glisser', () => {
  const glisser = (actif: string, over: Parameters<Fin>[0]['over']) => act(() => finDuGlisser!({ active: { id: actif }, over }))
  const dans = (id: string) => ({ current: { sortable: { containerId: id } } })

  it('un graphique dans une section vide par sa zone, d’une section vers la racine, et rien hors cible', () => {
    render(<Banc initial={[...ARBRE, section('sec-vide00', 'Vide', [])]} />)
    glisser(A, { id: 'zone:sec-vide00' })
    expect(forme()).toBe('[Faune: Bêta Gamma] Delta [Flore: Epsilon] [Vide: Alpha]')
    glisser(B, { id: D, data: dans('racine') })
    expect(forme()).toBe('[Faune: Gamma] Bêta Delta [Flore: Epsilon] [Vide: Alpha]')
    glisser(C, null)
    expect(forme()).toBe('[Faune: Gamma] Bêta Delta [Flore: Epsilon] [Vide: Alpha]')
  })

  it('introuvable : en FIN du conteneur visé, jamais en tête', () => {
    render(<Banc initial={ARBRE} />)
    glisser(A, { id: 'fantome', data: dans('contenu:sec-faune0') })
    expect(forme()).toBe('[Faune: Bêta Gamma Alpha] Delta [Flore: Epsilon]')
  })

  it('une section glissée emporte ses graphiques et reste à la racine', () => {
    render(<Banc initial={ARBRE} />)
    glisser('sec-faune0', { id: E, data: dans('contenu:sec-flore0') })
    expect(forme()).toBe('Alpha Delta [Flore: Epsilon] [Faune: Bêta Gamma]')
    // Le dépôt est annoncé, et le focus va sur la ligne déplacée.
    expect(annonces.at(-1)).toBe('Section « Faune » : position 4 sur 4.')
    pasSurBody()
  })
})

describe('AC13 : au clavier, sans glisser', () => {
  it('Monter et Descendre : noms, désactivés en bord, une section avec ses graphiques', () => {
    render(<Banc initial={ARBRE} />)
    expect((bouton('Monter « Alpha » dans l’ordre') as HTMLButtonElement).disabled).toBe(true)
    expect((bouton('Monter « Bêta » dans l’ordre') as HTMLButtonElement).disabled).toBe(true)
    expect((bouton('Descendre « Gamma » dans l’ordre') as HTMLButtonElement).disabled).toBe(true)
    fireEvent.click(bouton('Monter « Faune » dans l’ordre'))
    expect(forme()).toBe('[Faune: Bêta Gamma] Alpha Delta [Flore: Epsilon]')
    expect(annonces.at(-1)).toBe('Section « Faune » : position 1 sur 4.')
    // « Monter » vient d'être désactivé : le focus passe sur « Descendre » de la même ligne.
    expect(document.activeElement).toBe(bouton('Descendre « Faune » dans l’ordre'))
    fireEvent.click(bouton('Descendre « Bêta » dans l’ordre'))
    expect(forme()).toBe('[Faune: Gamma Bêta] Alpha Delta [Flore: Epsilon]')
    expect(annonces.at(-1)).toBe('« Bêta » : position 2 sur 2 dans la section « Faune ».')
    expect(document.activeElement).toBe(bouton('Monter « Bêta » dans l’ordre'))
  })

  it('« Déplacer vers » : un choix PUIS un bouton ; options d’un graphique et d’une section', () => {
    render(<Banc initial={ARBRE} />)
    const choix = screen.getByLabelText('Déplacer « Alpha » vers') as HTMLSelectElement
    expect([...choix.options].map((o) => o.textContent)).toEqual(['Hors section', 'Faune', 'Flore'])
    fireEvent.change(choix, { target: { value: 'sec-flore0' } })
    // Rien au `onChange`.
    expect(forme()).toBe('Alpha [Faune: Bêta Gamma] Delta [Flore: Epsilon]')
    fireEvent.click(bouton('Déplacer « Alpha »'))
    expect(forme()).toBe('[Faune: Bêta Gamma] Delta [Flore: Epsilon Alpha]')
    expect(annonces.at(-1)).toBe('« Alpha » : position 2 sur 2 dans la section « Flore ».')
    expect(document.activeElement).toBe(bouton('Déplacer « Alpha »'))

    const choixSection = screen.getByLabelText('Déplacer « Faune » vers') as HTMLSelectElement
    expect([...choixSection.options].map((o) => o.textContent)).toEqual(['En premier', 'Après « Flore »'])
    fireEvent.change(choixSection, { target: { value: 'sec-flore0' } })
    fireEvent.click(bouton('Déplacer « Faune »'))
    expect(forme()).toBe('Delta [Flore: Epsilon Alpha] [Faune: Bêta Gamma]')
    expect(annonces.at(-1)).toBe('Section « Faune » : position 3 sur 3.')
  })

  it('l’éditeur ne monte aucune région `aria-live`', () => {
    render(<Banc initial={ARBRE} />)
    expect(document.querySelectorAll('[aria-live]')).toHaveLength(0)
  })
})

describe('AC14 : le parcours clavier complet', () => {
  it('créer, renommer, y déplacer un graphique, monter la section, la supprimer : le focus jamais sur `<body>`', () => {
    render(<Banc initial={[stat(A), stat(B)]} />)
    bouton('Ajouter une section').focus()
    fireEvent.click(document.activeElement!)
    pasSurBody()
    const titre = document.activeElement as HTMLInputElement
    fireEvent.change(titre, { target: { value: 'Oiseaux' } })
    fireEvent.blur(titre)
    const choix = screen.getByLabelText('Déplacer « Alpha » vers') as HTMLSelectElement
    choix.focus()
    fireEvent.change(choix, { target: { value: [...choix.options].find((o) => o.textContent === 'Oiseaux')!.value } })
    fireEvent.click(bouton('Déplacer « Alpha »'))
    expect(forme()).toBe('Bêta [Oiseaux: Alpha]')
    pasSurBody()
    fireEvent.click(bouton('Monter « Oiseaux » dans l’ordre'))
    expect(forme()).toBe('[Oiseaux: Alpha] Bêta')
    pasSurBody()
    fireEvent.click(bouton('Supprimer la section « Oiseaux »'))
    pasSurBody()
    fireEvent.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Supprimer la section' }))
    expect(forme()).toBe('Alpha Bêta')
    pasSurBody()
  })
})

describe('un monde illisible : lecture seule', () => {
  it('aucune commande de rangement, aucun bouton de section', () => {
    render(<Banc initial={ARBRE} modifiable={false} />)
    expect(screen.queryByRole('button', { name: /^Monter / })).toBeNull()
    expect(screen.queryByRole('button', { name: 'Ajouter une section' })).toBeNull()
    expect(screen.queryByRole('button', { name: /^Supprimer la section/ })).toBeNull()
    expect(screen.queryByRole('button', { name: /^Modifier la section/ })).toBeNull()
    expect(document.querySelector('[data-poignee]')).toBeNull()
    expect(screen.getByRole('heading', { level: 3, name: 'Faune' })).toBeTruthy()
  })
})

describe('AC21 : la table des libellés fait foi, au caractère près', () => {
  it('le compte des graphiques et ses accords', () => {
    expect(libelleCompte({ total: 1, desactives: 0 })).toBe('1 graphique')
    expect(libelleCompte({ total: 6, desactives: 0 })).toBe('6 graphiques')
    expect(libelleCompte({ total: 0, desactives: 0 })).toBe('Aucun graphique')
    expect(libelleCompte({ total: 6, desactives: 1 })).toBe('6 graphiques, dont 1 désactivé')
    expect(libelleCompte({ total: 6, desactives: 2 })).toBe('6 graphiques, dont 2 désactivés')
    expect(libelleCompte({ total: 6, desactives: 6 })).toBe('6 graphiques, tous désactivés')
  })

  it('chaque chaîne de la table', () => {
    const L = LIBELLES_EDITEUR
    expect(L.titreCarte).toEqual({ territoire: 'Graphiques des pages territoire', espece: 'Graphiques des fiches espèce et taxon' })
    expect(L.phraseContrat.territoire).toBe(
      'Ce que vos visiteurs voient : les graphiques des pages territoire, les sections qui les rangent, ceux qui s’ouvrent d’office, et leurs explications.',
    )
    expect(L.phraseContrat.espece).toBe(
      'Ce que vos visiteurs voient : les graphiques des fiches espèce et taxon, les sections qui les rangent, ceux qui s’ouvrent d’office, et leurs explications.',
    )
    expect(L.aideCarte).toBe('Sur ordinateur, deux graphiques en demi-largeur d’une même section se placent côte à côte.')
    expect(L.etatVide).toBe('Aucune section : vos visiteurs voient tous leurs graphiques à la suite, sans sommaire.')
    expect([L.ajouter, L.ajouterImpossible, L.proposer]).toEqual(['Ajouter une section', '30 sections au plus.', 'Partir des sections proposées'])
    expect(L.aideProposer).toMatch(
      /^Range vos graphiques dans les sections proposées par l’observatoire\. Vous pourrez ensuite les renommer, les déplacer ou les supprimer\. /,
    )
    expect([L.horsSection, L.largeur.half, L.largeur.full, L.nouveau]).toEqual(['Hors section', 'Demi-largeur', 'Pleine largeur', 'Nouveau'])
    expect(L.aideNouveau).toBe('Ajouté par une mise à jour de l’observatoire, placé en fin de liste.')
    expect([L.modifierSection('T'), L.supprimerSection('T'), L.monter('T'), L.descendre('T'), L.deplacerVers('T')]).toEqual([
      'Modifier la section « T »',
      'Supprimer la section « T »',
      'Monter « T » dans l’ordre',
      'Descendre « T » dans l’ordre',
      'Déplacer « T » vers',
    ])
    expect([L.deplacer, L.enPremier, L.apres('T')]).toEqual(['Déplacer', 'En premier', 'Après « T »'])
    expect(L.annonceStat('T', 1, 3, 'S')).toBe('« T » : position 1 sur 3 dans la section « S ».')
    expect(L.annonceStat('T', 1, 3, null)).toBe('« T » : position 1 sur 3 hors section.')
    expect(L.sectionVide).toBe('Cette section ne s’affichera pas : elle ne contient aucun graphique.')
    expect(L.zoneDepot).toBe('Glissez des graphiques ici, ou utilisez « Déplacer vers » sur un graphique.')
    expect(L.aucunActive).toBe('Cette section ne s’affichera pas : aucun de ses graphiques n’est activé.')
    expect(L.tousEteints).toBe('Vos visiteurs verront le titre de cette section, sans graphique affiché au départ.')
    expect([L.titreDouble, L.titreVide, L.barreTitreVide, L.barreTitreDouble]).toEqual([
      'Une autre section porte déjà ce titre.',
      'Donnez un titre à cette section.',
      'Donnez un titre à chaque section.',
      'Donnez un titre différent à chaque section.',
    ])
    expect(L.aideDescription).toBe(
      'Texte simple, sans mise en forme. S’affiche sous le titre de la section, et dans le sommaire si vous l’activez dans « Affichage des sections ».',
    )
    expect([L.couleur, L.couleurs.defaut, L.aideCouleurDefaut, L.couleurs.accent, L.couleurs.primaire]).toEqual([
      'Couleur du titre',
      'Par défaut',
      'Par défaut, couleur d’accentuation.',
      'Couleur d’accentuation',
      'Couleur primaire',
    ])
    expect([L.questionSuppression('T'), L.suppressionN(6), L.suppressionUn, L.suppressionVide, L.confirmerSuppression, L.garder]).toEqual([
      'Supprimer la section « T » ?',
      'Ses 6 graphiques resteront à leur place, hors section.',
      'Son graphique restera à sa place, hors section.',
      'Elle ne contient aucun graphique.',
      'Supprimer la section',
      'Garder',
    ])
    expect([L.disponibilite, L.disponibilites.espece, L.disponibilites.taxon, L.disponibilites.both]).toEqual(['Disponibilité', 'Espèce', 'Taxon', 'Les deux'])
    expect([L.seuilRang, L.des, L.jusqua, L.tousRangs]).toEqual(['Seuil de rang', 'dès :', 'jusqu’à :', 'Tous rangs'])
    expect(L.afficheSur('espèce')).toBe('S’affiche sur les fiches espèce.')
    expect(L.afficheSur('règne et embranchement')).toBe('S’affiche sur les fiches règne et embranchement.')
    expect(L.autresFiches).toBe('Sur les autres fiches, ses graphiques ne s’affichent pas non plus.')
    expect(L.nullePartDerive).toBe('Cette section ne s’affichera sur aucune fiche : aucun de ses graphiques n’y est disponible.')
    expect([L.regleDisponibilite, L.regleSeuil, L.regleLesDeux].map(L.nullePartDeclare)).toEqual([
      'Cette section ne s’affichera sur aucune fiche : sa disponibilité exclut toutes les fiches où ses graphiques s’affichent.',
      'Cette section ne s’affichera sur aucune fiche : son seuil de rang exclut toutes les fiches où ses graphiques s’affichent.',
      'Cette section ne s’affichera sur aucune fiche : sa disponibilité et son seuil de rang excluent toutes les fiches où ses graphiques s’affichent.',
    ])
  })
})
