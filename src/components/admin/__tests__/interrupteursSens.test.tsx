// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story backlog-admin-11 : des interrupteurs dont l'état se lit sans distinguer deux couleurs,
 * des légendes qui disent vrai, et des messages qui passent par `AdminNotice`.
 *
 *   AC3  les trois messages écrits en couleur brute deviennent des `AdminNotice` ;
 *   AC6  en-têtes de colonne « Activée » et « Par défaut », icône œil dans la pastille du
 *        second, nom accessible de chaque case qui dit sa colonne ;
 *   AC7  les légendes reprennent les formes et les couleurs réelles des pistes ;
 *   AC8  `AdminToggle` et `SortableToggleList` lisent les mêmes styles du kit, et une garde
 *        statique interdit une couleur BRUTE du tenant (`var(--color-primary)`,
 *        `var(--color-accent)`) et `bg-amber-500` comme fond de piste.
 *
 * Décision du 2026-10-20 (spec `spec-admin-controles-couleur-accent`), qui renverse la
 * story 11 pour l'état des contrôles : « Activée » lit l'ENCRE d'accent du tenant, « Par défaut »
 * l'encre du primaire. Les jetons produit `--admin-control-*` sont retirés.
 *
 * ⚠️ Ce qui casserait EN SILENCE sans ces tests : une piste qui lit la couleur brute du tenant
 * (un accent ou un primaire clair rend l'état illisible, aucun test de rendu ne le voit), une
 * légende qui montre une couleur que l'interrupteur n'a pas (le cas d'avant la story : pastille
 * d'accent pour une piste au primaire).
 */
import React from 'react'
import { describe, it, expect, vi } from 'vitest'
import { render, screen, within } from '@testing-library/react'
import { readdirSync, readFileSync } from 'node:fs'
import { join, relative } from 'node:path'

vi.mock('@dnd-kit/core', () => ({
  DndContext: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
  DragOverlay: () => null,
  closestCenter: vi.fn(),
  closestCorners: vi.fn(),
  useDroppable: vi.fn(() => ({ setNodeRef: vi.fn(), isOver: false })),
  PointerSensor: vi.fn(),
  KeyboardSensor: vi.fn(),
  useSensor: vi.fn(),
  useSensors: vi.fn(() => []),
}))

vi.mock('@dnd-kit/sortable', () => ({
  SortableContext: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
  verticalListSortingStrategy: vi.fn(),
  useSortable: () => ({
    attributes: {},
    listeners: {},
    setNodeRef: vi.fn(),
    transform: null,
    transition: '',
    isDragging: false,
  }),
  arrayMove: vi.fn((arr) => arr),
  sortableKeyboardCoordinates: vi.fn(),
}))

vi.mock('@dnd-kit/utilities', () => ({
  CSS: { Transform: { toString: () => '' } },
}))

import { SortableToggleList, LegendeInterrupteurs, type SortableItem } from '../SortableToggleList'
import { AdminToggle } from '../kit'
import { STYLE_INTERRUPTEUR_ACTIF, STYLE_INTERRUPTEUR_DEFAUT } from '../kit/teintes'
import type { FicheContext } from '@/lib/fiches/types'

const RACINE = join(__dirname, '..', '..', '..', '..')

const ligne = (key: string, over: Partial<SortableItem> = {}): SortableItem => ({
  key,
  label: key,
  enabled: true,
  visible_by_default: true,
  order: 0,
  ...over,
})

/** Le `<label>` qui porte la case : la piste et sa pastille y sont dessinées. */
const labelDe = (caseACocher: HTMLElement) => caseACocher.closest('label') as HTMLElement
const pisteDe = (caseACocher: HTMLElement) => labelDe(caseACocher).querySelector('[data-piste]') as HTMLElement
const aUnOeil = (el: HTMLElement) => el.querySelector('svg.lucide-eye') !== null

// ─── AC8 : les jetons ────────────────────────────────────────────────────────

describe('pistes : les encres du tenant (AC5, AC8, rupture du 2026-10-20)', () => {
  it('les deux styles du kit lisent l’encre d’accent et l’encre du primaire, directement', () => {
    // Directement : un alias déclaré sur `:root` ignorerait les encres du brouillon de l'aperçu.
    expect(STYLE_INTERRUPTEUR_ACTIF).toEqual({ background: 'var(--color-accent-ink)' })
    expect(STYLE_INTERRUPTEUR_DEFAUT).toEqual({ background: 'var(--color-primary-ink)' })
  })

  it('AdminToggle et SortableToggleList peignent « activée » de la même couleur', () => {
    const { container } = render(<AdminToggle libelle="Interrupteur" actif onChange={() => {}} />)
    const pisteKit = container.querySelector('button[role="switch"] > span') as HTMLElement
    const fondKit = pisteKit.style.background
    expect(fondKit).toBe('var(--color-accent-ink)')

    render(<SortableToggleList items={[ligne('a')]} onChange={() => {}} />)
    expect(pisteDe(screen.getByRole('checkbox', { name: 'Activée : a' })).style.background).toBe(fondKit)
  })

  it('la piste « Par défaut » allumée lit --color-primary-ink, plus bg-amber-500', () => {
    render(<SortableToggleList items={[ligne('a')]} onChange={() => {}} showVisibleByDefault />)
    const piste = pisteDe(screen.getByRole('checkbox', { name: 'Visible par défaut : a' }))
    expect(piste.style.background).toBe('var(--color-primary-ink)')
    expect(piste.className).not.toMatch(/bg-amber-500/)
  })

  it('une ligne activée ET visible par défaut : ses deux pistes lisent deux VARIABLES différentes', () => {
    // Ce test compare des noms de variables, pas des couleurs résolues (jsdom ne calcule pas la
    // cascade). Que ces deux variables donnent deux COULEURS distinctes au thème par défaut, et
    // tiennent 3:1, c'est `adminJetonsSemantiques.test.ts` qui le mesure, sur les défauts de `:root`
    // égaux à ceux de `resolveThemeVars`.
    render(<SortableToggleList items={[ligne('a')]} onChange={() => {}} showVisibleByDefault />)
    const activee = pisteDe(screen.getByRole('checkbox', { name: 'Activée : a' })).style.background
    const parDefaut = pisteDe(screen.getByRole('checkbox', { name: 'Visible par défaut : a' })).style.background
    expect(activee).toBe('var(--color-accent-ink)')
    expect(parDefaut).not.toBe(activee)
  })

  it('une piste éteinte ne porte aucun jeton d’état', () => {
    render(
      <SortableToggleList
        items={[ligne('a', { enabled: false, visible_by_default: false })]}
        onChange={() => {}}
        showVisibleByDefault
      />,
    )
    // L'attribut `style` entier, pas le raccourci `background` : depuis jsdom 31 (comme Chrome), un
    // raccourci se relit vide quand seule une propriété longue est posée (`backgroundColor`), là où
    // jsdom 27 la relisait (mesuré le 2026-11-26). Lire `style.background` ne verrait plus un jeton
    // posé par `backgroundColor` ou `backgroundImage`.
    for (const nom of ['Activée : a', 'Visible par défaut : a']) {
      expect(pisteDe(screen.getByRole('checkbox', { name: nom })).getAttribute('style') ?? '').not.toMatch(/background/)
    }
  })
})

// ─── AC6 : le sens sans la couleur ───────────────────────────────────────────

describe('en-têtes de colonne et icône œil (AC6)', () => {
  it('nomme les colonnes « Activée » et « Par défaut »', () => {
    render(
      <SortableToggleList items={[ligne('a'), ligne('b')]} onChange={() => {}} showVisibleByDefault showAccordion />,
    )
    const entete = screen.getByTestId('entete-colonnes')
    expect(within(entete).getByText('Activée')).toBeTruthy()
    expect(within(entete).getByText('Par défaut')).toBeTruthy()
    // Le clone qui aligne « Par défaut » sur sa colonne ne duplique pas le texte du bouton.
    expect(within(entete).queryByText('Personnaliser')).toBeNull()
  })

  it('sans « visible par défaut », seule la colonne « Activée » est nommée', () => {
    render(<SortableToggleList items={[ligne('a')]} onChange={() => {}} />)
    const entete = screen.getByTestId('entete-colonnes')
    expect(within(entete).getByText('Activée')).toBeTruthy()
    expect(within(entete).queryByText('Par défaut')).toBeNull()
  })

  it('l’en-tête existe aussi en mode deux sections', () => {
    render(
      <SortableToggleList
        items={[ligne('a', { section: 'default' })]}
        onChange={() => {}}
        sections={{
          labels: { default: 'Filtres par défaut', avance: 'Filtres avancés' },
          avanceEmptyHint: 'Glisser ici',
          defaultEmptyWarning: 'Section vide',
        }}
      />,
    )
    expect(within(screen.getByTestId('entete-colonnes')).getByText('Activée')).toBeTruthy()
  })

  it('l’œil est dans la pastille de la seule colonne « Par défaut » (territoire)', () => {
    render(<SortableToggleList items={[ligne('a'), ligne('b')]} onChange={() => {}} showVisibleByDefault />)
    for (const nom of ['a', 'b']) {
      expect(aUnOeil(labelDe(screen.getByRole('checkbox', { name: `Activée : ${nom}` })))).toBe(false)
      expect(aUnOeil(labelDe(screen.getByRole('checkbox', { name: `Visible par défaut : ${nom}` })))).toBe(true)
    }
  })

  it('l’œil est aussi dans les pastilles par contexte (fiche)', () => {
    const item = ligne('pheno', {
      label: 'Phénologie',
      availableContexts: ['espece', 'taxon'] as FicheContext[],
      disponibilite: 'both',
      visibleByDefaultCtx: 'both',
    })
    render(<SortableToggleList items={[item]} onChange={() => {}} showVisibleByDefault showDisponibilite world="fiche" />)
    expect(aUnOeil(labelDe(screen.getByRole('checkbox', { name: 'Activée : Phénologie' })))).toBe(false)
    for (const ctx of ['espèce', 'taxon']) {
      const c = screen.getByRole('checkbox', { name: `Visible par défaut sur la fiche ${ctx} pour Phénologie` })
      expect(aUnOeil(labelDe(c))).toBe(true)
      expect(pisteDe(c).style.background).toBe('var(--color-primary-ink)')
    }
  })

  it('chaque case a un nom accessible qui dit sa colonne et sa ligne', () => {
    render(<SortableToggleList items={[ligne('a', { label: 'Groupes' })]} onChange={() => {}} showVisibleByDefault />)
    expect(screen.getByRole('checkbox', { name: 'Activée : Groupes' })).toBeTruthy()
    expect(screen.getByRole('checkbox', { name: 'Visible par défaut : Groupes' })).toBeTruthy()
  })
})

// ─── AC7 : légendes justes ───────────────────────────────────────────────────

describe('légende des interrupteurs (AC7)', () => {
  it('reprend la forme et la couleur réelle de chaque piste', () => {
    render(<LegendeInterrupteurs parDefaut />)
    const activee = screen.getByText('Activée').closest('[data-legende]') as HTMLElement
    const parDefaut = screen.getByText('Visible par défaut').closest('[data-legende]') as HTMLElement
    const fond = (el: HTMLElement) => (el.querySelector('[data-piste]') as HTMLElement).style.background
    expect(fond(activee)).toBe(STYLE_INTERRUPTEUR_ACTIF.background)
    expect(fond(parDefaut)).toBe(STYLE_INTERRUPTEUR_DEFAUT.background)
    expect(aUnOeil(activee)).toBe(false)
    expect(aUnOeil(parDefaut)).toBe(true)
  })

  it('montre la même couleur que la piste qu’elle décrit dans la liste', () => {
    render(
      <>
        <LegendeInterrupteurs parDefaut />
        <SortableToggleList items={[ligne('a')]} onChange={() => {}} showVisibleByDefault />
      </>,
    )
    const legende = (colonne: string) =>
      (document.querySelector(`[data-legende="${colonne}"] [data-piste]`) as HTMLElement).style.background
    expect(legende('activee')).toBe(pisteDe(screen.getByRole('checkbox', { name: 'Activée : a' })).style.background)
    expect(legende('defaut')).toBe(
      pisteDe(screen.getByRole('checkbox', { name: 'Visible par défaut : a' })).style.background,
    )
  })

  it('sans « par défaut », ne légende que la colonne « Activée »', () => {
    render(<LegendeInterrupteurs />)
    expect(screen.getByText('Activée')).toBeTruthy()
    expect(screen.queryByText('Visible par défaut')).toBeNull()
  })

  it.each(['src/app/admin/_graphiques/StatistiquesPanel.tsx', 'src/app/admin/territoires/TypesTerritoirePanel.tsx'])(
    '%s rend la légende partagée, plus de pastille d’accent',
    (chemin) => {
      const src = readFileSync(join(RACINE, chemin), 'utf8')
      expect(src).toMatch(/<LegendeInterrupteurs\b/)
      expect(src).not.toMatch(/w-3 h-1\.5 rounded-full/)
    },
  )
})

// ─── AC3 : les messages passent par AdminNotice ──────────────────────────────

describe('messages migrés vers AdminNotice (AC3)', () => {
  const CAS = [
    {
      chemin: 'src/app/admin/_graphiques/StatistiquesPanel.tsx',
      ton: 'info',
      texte: 'le bandeau complet remplace les deux chiffres de l’en-tête',
    },
    { chemin: 'src/components/admin/SortableToggleList.tsx', ton: 'avertissement', texte: '{warning}' },
    { chemin: 'src/app/admin/especes/ArbreVivantComposer.tsx', ton: 'avertissement', texte: 'Trop dense, sera ramené à' },
  ]

  it.each(CAS)('$chemin : « $texte » est un AdminNotice $ton', ({ chemin, ton, texte }) => {
    const src = readFileSync(join(RACINE, chemin), 'utf8')
    const i = src.indexOf(texte)
    expect(i, `message introuvable dans ${chemin}`).toBeGreaterThan(-1)
    const ouverture = src.lastIndexOf('<AdminNotice', i)
    expect(ouverture, 'aucun <AdminNotice avant le message').toBeGreaterThan(-1)
    // Le message est bien DANS cet AdminNotice : aucune fermeture entre l'ouverture et lui.
    expect(src.slice(ouverture, i)).not.toMatch(/<\/AdminNotice>/)
    expect(src.slice(ouverture, i)).toContain(`ton="${ton}"`)
  })

  it('le « ⚠ » écrit à la main a disparu : l’icône du ton le remplace', () => {
    const src = readFileSync(join(RACINE, 'src/components/admin/SortableToggleList.tsx'), 'utf8')
    expect(src).not.toMatch(/>⚠ \{warning\}/)
  })
})

// ─── AC8 : la garde statique des pistes ──────────────────────────────────────

/**
 * Une piste est une balise `<div>` ou `<span>` arrondie (`rounded-full`) aux dimensions d'un
 * interrupteur de l'admin (`w-8 h-4`, `w-10 h-5`, `w-11 h-6` pour l'interrupteur CSS de la page
 * Sécurité) ou posée en `absolute inset-0` dans une pastille. `=>` est sauté : une flèche dans un attribut ne ferme pas la balise.
 */
const BALISE = /<(?:div|span)\b(?:=>|[^>])*>/g
const estPiste = (balise: string) =>
  /\brounded-full\b/.test(balise) && /\bw-8 h-4\b|\bw-10 h-5\b|\bw-11 h-6\b|\babsolute inset-0\b/.test(balise)
/**
 * Une couleur BRUTE du tenant, en `var()` ou en classe, avec ou sans repli et espaces
 * (`var( --color-accent , #fff)`, `bg-(--color-primary)`, `bg-(--color-accent)/20`), ou l'ambre
 * trop clair d'avant la story 11, ou une famille FIXE de la palette en état coché
 * (`peer-checked:bg-green-600`, l'interrupteur de la page Sécurité avant le 2026-10-20). Les encres
 * (`--color-accent-ink`…) ne sont pas des couleurs brutes.
 */
const FOND_INTERDIT =
  /var\(\s*--color-(?:primary|accent)\s*[,)]|\bbg-\(\s*--color-(?:primary|accent)\s*[,)]|\bbg-amber-500\b(?!\/)|\bpeer-checked:bg-[a-z]+-\d{2,3}\b/

function pistesFautives(src: string, chemin: string): { pistes: number; fautes: string[] } {
  let pistes = 0
  const fautes: string[] = []
  for (const m of src.matchAll(BALISE)) {
    if (!estPiste(m[0])) continue
    pistes++
    if (FOND_INTERDIT.test(m[0])) {
      const ligneNo = src.slice(0, m.index).split('\n').length
      fautes.push(`${chemin}:${ligneNo}  ${m[0].replace(/\s+/g, ' ').slice(0, 120)}`)
    }
  }
  return { pistes, fautes }
}

function sourcesAdmin(): { chemin: string; contenu: string }[] {
  const out: { chemin: string; contenu: string }[] = []
  const parcourir = (dir: string) => {
    for (const e of readdirSync(dir, { withFileTypes: true })) {
      const p = join(dir, e.name)
      if (e.isDirectory()) {
        if (e.name !== '__tests__') parcourir(p)
      } else if (/\.tsx?$/.test(e.name)) {
        out.push({ chemin: relative(RACINE, p), contenu: readFileSync(p, 'utf8') })
      }
    }
  }
  parcourir(join(RACINE, 'src/app/admin'))
  parcourir(join(RACINE, 'src/components/admin'))
  return out
}

describe('garde statique : fond de piste (AC8)', () => {
  it('mord sur les fonds interdits, épargne les encres (anti-tautologie)', () => {
    const fictif = [
      `<div className={\`w-10 h-5 rounded-full \${on ? '' : 'bg-white/20'}\`}`,
      `  style={on ? { background: 'var(--color-primary)' } : undefined} />`,
      `<span className={\`absolute inset-0 rounded-full \${on ? 'bg-amber-500' : 'bg-white/20'}\`} />`,
      `<div className="w-8 h-4 rounded-full" onClick={() => basculer()} style={{ background: 'var(--color-primary)' }} />`,
      `<span className="w-10 h-5 rounded-full" style={{ background: 'var(--color-accent)' }} />`,
      `<span className="absolute inset-0 rounded-full bg-(--color-accent)" />`,
      `<span className="w-10 h-5 rounded-full" style={{ background: 'var( --color-accent , #a76528)' }} />`,
      `<span className="w-8 h-4 rounded-full bg-[var(--color-primary,#2d5016)]" />`,
      `<span className="absolute inset-0 rounded-full bg-(--color-accent)/20" />`,
      // Ni une piste (pas de dimensions d'interrupteur), ni un fond de piste (alpha) : ignorés.
      `<span className="bg-amber-500 rounded-full px-2" />`,
      `<span className="w-8 h-4 rounded-full bg-amber-500/10" />`,
      // Les ENCRES sont le fond voulu : épargnées.
      `<span className="w-10 h-5 rounded-full" style={{ background: 'var(--color-accent-ink)' }} />`,
      `<span className="absolute inset-0 rounded-full bg-(--color-primary-ink)" />`,
      `<span className="w-8 h-4 rounded-full" style={{ background: 'var( --color-accent-ink , #a46225)' }} />`,
      `<div className="w-11 h-6 bg-gray-200 rounded-full peer peer-checked:bg-green-600" />`,
      `<div className="w-11 h-6 bg-gray-200 rounded-full peer peer-checked:bg-(--color-accent-ink)" />`,
    ].join('\n')
    const { pistes, fautes } = pistesFautives(fictif, 'fictif.tsx')
    expect(pistes).toBe(14)
    expect(fautes.map((f) => f.split('  ')[0])).toEqual([
      'fictif.tsx:1',
      'fictif.tsx:3',
      'fictif.tsx:4',
      'fictif.tsx:5',
      'fictif.tsx:6',
      'fictif.tsx:7',
      'fictif.tsx:8',
      'fictif.tsx:9',
      'fictif.tsx:15',
    ])
  })

  it('aucune piste de l’admin ne lit une couleur brute du tenant ni bg-amber-500', () => {
    const parFichier = new Map<string, number>()
    const fautes: string[] = []
    for (const f of sourcesAdmin()) {
      const r = pistesFautives(f.contenu, f.chemin)
      parFichier.set(f.chemin.replace(/\\/g, '/'), r.pistes)
      fautes.push(...r.fautes)
    }
    // Contrôle anti-vide : la garde lit bien les deux MAISONS d'une piste, le kit et la liste
    // triable. Story backlog-admin-13c : les copies faites à la main disparaissent avec la
    // migration des pages, un seuil global (« au moins dix ») aurait rougi sur du code correct.
    expect(parFichier.get('src/components/admin/kit/AdminToggle.tsx')).toBeGreaterThanOrEqual(1)
    expect(parFichier.get('src/components/admin/SortableToggleList.tsx')).toBeGreaterThanOrEqual(1)
    expect(parFichier.get('src/app/admin/securite/page.tsx')).toBeGreaterThanOrEqual(1)
    expect(
      fautes,
      `Piste(s) d'interrupteur peinte(s) avec la couleur BRUTE du tenant ou un ambre trop clair. ` +
        `L'état « activé » lit une encre : STYLE_INTERRUPTEUR_ACTIF ou ` +
        `STYLE_INTERRUPTEUR_DEFAUT (src/components/admin/kit/teintes.ts), ou ` +
        `var(--color-accent-ink) :\n${fautes.join('\n')}`,
    ).toEqual([])
  })
})
