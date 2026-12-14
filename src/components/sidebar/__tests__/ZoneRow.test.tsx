// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Tests — `ZoneRow` : la ligne de la liste des territoires, extraite du `.map()` de
 * `Sidebar.tsx` (story `backlog-perf-sidebar-virtualisation`, T1).
 *
 * ⚠️ CE FICHIER EST LE FILET ANTI-RÉGRESSION VISUELLE DE TOUTE LA STORY. L'extraction
 * de T1 doit être un déplacement de code À L'IDENTIQUE — pas une classe Tailwind
 * changée. Les tâches T3→T7 réécrivent le CONTENANT (virtualisation, scroll, compteur) ;
 * elles ne doivent jamais toucher au CONTENU d'une ligne. Si un test d'ici rougit
 * pendant T3+, c'est que la ligne a bougé.
 *
 * ⚠️ PATRON ARIA — PREP-2 « bouton overlay », corrigé en revue le 2026-07-29.
 *
 * La décision T0 avait retenu `role="button"` + `aria-pressed` sur le wrapper, avec le
 * bouton « fiche » focalisable À L'INTÉRIEUR, au motif que c'était le patron de
 * `CardEspece` / `Zone5Especes`. **C'était faux.** `CardEspece` a précisément
 * ABANDONNÉ ce patron en `prep-postepic10-1` (AC1) pour lever `nested-interactive` :
 * wrapper `<div>` sans rôle, sélection portée par un vrai `<button>` en overlay, lien
 * fiche SIBLING. Le dépôt ne porte aucune exclusion axe côté espèces. Le patron initial
 * faisait donc DIVERGER les deux listes jumelles — l'inverse de l'argument invoqué.
 *
 * Conséquence testée ici : plus aucune exclusion `nested-interactive`, et la ligne
 * répond à Entrée ET à Espace (c'est un vrai `<button>`).
 */
import React from 'react'
import { describe, it, expect, vi, afterEach } from 'vitest'
import { render, cleanup, fireEvent, screen } from '@testing-library/react'
import { expectNoA11yViolations } from '@/test/axe'
import ZoneRow, { ZONE_ROW_HEIGHT } from '../ZoneRow'
import { libelleCompteEspeces } from '@/lib/compteZone'

// Compteur de rendus de la ligne (story `backlog-visites-3-ancres`, AC4) : `libelleCompteEspeces`
// est appelé une fois par rendu. L'implémentation réelle est conservée.
vi.mock('@/lib/compteZone', async (original) => {
  const reel = await original<typeof import('@/lib/compteZone')>()
  return { ...reel, libelleCompteEspeces: vi.fn(reel.libelleCompteEspeces) }
})

const ZONE = { code: '60002', nom: 'Abbecourt', nb_obs: 1234, nb_esp: 56 }

afterEach(cleanup)

function renderRow(overrides: Partial<React.ComponentProps<typeof ZoneRow>> = {}) {
  const onSelect = vi.fn()
  const onOpenFiche = vi.fn()
  const utils = render(
    <ZoneRow
      zone={ZONE}
      isSelected={false}
      iconName="Home"
      onSelect={onSelect}
      onOpenFiche={onOpenFiche}
      {...overrides}
    />
  )
  const row = utils.container.querySelector('[data-testid="zone-row"]') as HTMLElement
  const selection = utils.container.querySelector('button[aria-pressed]') as HTMLElement
  return { ...utils, row, selection, onSelect, onOpenFiche }
}

describe('ZoneRow — contrat ARIA (patron PREP-2, corrigé en revue)', () => {
  it('porte la sélection sur un VRAI <button aria-pressed>, pas sur un div role="button"', () => {
    const { row, selection, container } = renderRow()
    expect(selection).not.toBeNull()
    expect(selection.tagName).toBe('BUTTON')
    expect(selection.getAttribute('aria-pressed')).toBe('false')
    // ⚠️ Les négatifs SONT l'objet du test : ils rougissent si quelqu'un revient au
    // patron `role="button"` sur le wrapper (qui réintroduirait `nested-interactive`)
    // ou bascule vers un listbox sans rouvrir la décision.
    expect(row.getAttribute('role')).toBeNull()
    expect(row.getAttribute('tabindex')).toBeNull()
    expect(container.querySelector('[role="option"]')).toBeNull()
    expect(container.querySelector('[aria-selected]')).toBeNull()
  })

  it('sélectionnée, elle annonce l’action de désélection SANS perdre le nom du territoire', () => {
    const { selection } = renderRow({ isSelected: true })
    expect(selection.getAttribute('aria-pressed')).toBe('true')
    // `aria-label` écrase le nom accessible : il doit porter les DEUX informations.
    expect(selection.getAttribute('aria-label')).toBe('Abbecourt — cliquer pour désélectionner')
  })

  it('non sélectionnée, l’overlay porte quand même un nom accessible (il est VIDE)', () => {
    // ⚠️ Différence de fond avec le patron précédent : le bouton de sélection est un
    // overlay sans contenu. Sans `aria-label` il n'aurait AUCUN nom accessible — un
    // « bouton » anonyme pour un lecteur d'écran.
    const { selection, row } = renderRow()
    expect(selection.getAttribute('aria-label')).toBe('Sélectionner Abbecourt')
    expect(selection.textContent).toBe('')
    expect(row.textContent).toContain('Abbecourt')
  })

  it('tombe sur le code quand le nom est absent, et sur un libellé de repli si les deux manquent', () => {
    const { row } = renderRow({ zone: { ...ZONE, nom: null as unknown as string } })
    expect(row.textContent).toContain('60002')
    cleanup()
    // ⚠️ Le filtre de `Sidebar` écrit `(z.nom ?? z.code ?? '')` : il POSE que `code`
    // peut être nullish. Sans repli terminal, l'`aria-label` annoncerait
    // « undefined — cliquer pour désélectionner ».
    const orphelin = renderRow({
      zone: { ...ZONE, nom: null as unknown as string, code: null as unknown as string },
      isSelected: true,
    })
    expect(orphelin.selection.getAttribute('aria-label')).not.toContain('undefined')
  })

  it('est conforme axe-core — SANS exclusion nested-interactive', async () => {
    // ⚠️ C'EST LE TEST QUI PROUVE LE CORRECTIF DE REVUE. L'ancien patron exigeait
    // `disableRules: ['nested-interactive']` (bouton fiche imbriqué dans une card
    // `role="button"`). PREP-2 rend le bouton fiche SIBLING de l'overlay : la règle
    // passe pour de vrai. Ne jamais réintroduire l'exclusion ici.
    const { container } = renderRow({ isSelected: true })
    await expectNoA11yViolations(container)
    cleanup()
    const { container: normal } = renderRow()
    await expectNoA11yViolations(normal)
  })
})

describe('ZoneRow — interactions', () => {
  it('un clic sur le corps sélectionne (il retombe sur l’overlay)', () => {
    const { selection, onSelect } = renderRow()
    fireEvent.click(selection)
    expect(onSelect).toHaveBeenCalledWith('60002')
  })

  it('Entrée sélectionne', () => {
    const { selection, onSelect } = renderRow()
    // Un vrai `<button>` traduit nativement Entrée en `click` ; jsdom ne le simule pas,
    // d'où le `click` explicite. Le test qui MORD est celui d'Espace ci-dessous.
    fireEvent.keyDown(selection, { key: 'Enter' })
    fireEvent.click(selection)
    expect(onSelect).toHaveBeenCalledWith('60002')
  })

  it('la sélection est un <button> — donc activable à la BARRE D’ESPACE', () => {
    // ⚠️ Régression réelle du patron précédent : un `div role="button"` n'écoutait que
    // `Enter`. Espace ne sélectionnait pas et, faute de `preventDefault`, faisait
    // défiler le conteneur — emportant hors de la fenêtre la ligne focalisée. Le
    // contrat ARIA exige les DEUX touches ; un `<button>` natif les donne gratuitement.
    // On teste donc le TYPE d'élément, seule garantie qui survive à jsdom.
    const { selection } = renderRow()
    expect(selection.tagName).toBe('BUTTON')
    expect(selection.getAttribute('type')).toBe('button')
  })

  it('le bouton fiche ouvre la fiche SANS sélectionner', () => {
    const { onSelect, onOpenFiche } = renderRow()
    fireEvent.click(screen.getByTitle('Ouvrir la fiche territoire'))
    expect(onOpenFiche).toHaveBeenCalledWith('60002')
    expect(onSelect).not.toHaveBeenCalled()
  })

  it('le bouton fiche reste FOCALISABLE et cliquable (pointer-events réactivés)', () => {
    renderRow()
    const fiche = screen.getByTitle('Ouvrir la fiche territoire')
    expect(fiche.getAttribute('tabindex')).toBeNull()
    expect(fiche.getAttribute('aria-hidden')).toBeNull()
    // ⚠️ Le contenu est `pointer-events-none` (c'est ce qui fait retomber les clics
    // « corps » sur l'overlay). Sans cette classe, le bouton fiche deviendrait
    // INCLIQUABLE À LA SOURIS — silencieusement, et seulement en navigateur.
    expect(fiche.className).toContain('pointer-events-auto')
  })
})

describe('ZoneRow — gabarit (filet anti-régression visuelle de T3→T7)', () => {
  it('rend exactement 4 <svg> — le budget de montage que la virtualisation multiplie', () => {
    // AC-2 s'appuie sur ce ratio (≤ 24 lignes × 4 icônes). Si une 5ᵉ icône entre ici,
    // le plafond d'AC-2 devient faux SANS que le test de la Sidebar ne rougisse.
    const { container } = renderRow()
    expect(container.querySelectorAll('svg')).toHaveLength(4)
  })

  it('ne contient que DEUX boutons : l’overlay de sélection et la fiche (aucune croix)', () => {
    const { row } = renderRow({ isSelected: true })
    const boutons = row.querySelectorAll('button')
    expect(boutons).toHaveLength(2)
    expect(boutons[0].getAttribute('aria-pressed')).toBe('true')
    expect(boutons[1].getAttribute('title')).toBe('Ouvrir la fiche territoire')
  })

  it('conserve les classes de boîte, sélectionnée comme non sélectionnée', () => {
    const { row: normale } = renderRow()
    expect(normale.className).toContain('p-2.5')
    expect(normale.className).toContain('rounded-xl')
    cleanup()
    const { row: choisie } = renderRow({ isSelected: true })
    expect(choisie.className).toContain('p-2.5')
    expect(choisie.className).toContain('rounded-xl')
  })

  it('porte le second canal non-chromatique UNIQUEMENT à l’état sélectionné', () => {
    const { container: sans } = renderRow()
    expect(sans.querySelector('[data-selected-marker]')).toBeNull()
    cleanup()
    const { container: avec } = renderRow({ isSelected: true })
    const marker = avec.querySelector('[data-selected-marker]') as HTMLElement
    expect(marker).not.toBeNull()
    expect(marker.className).toContain('border-transparent')
    expect(marker.className).toContain('forced-colors:border-[CanvasText]')
    expect(marker.className).not.toContain('border-white')
    // Il ne doit jamais intercepter un clic destiné à l'overlay de sélection.
    expect(marker.className).toContain('pointer-events-none')
  })

  it('ne porte AUCUNE animation d’entrée (AC-NEG-1) — elle rejouerait à chaque recyclage', () => {
    const { container } = renderRow()
    expect(container.querySelectorAll('.slide-in-right, .fade-in-scale')).toHaveLength(0)
  })

  it('le nom est TRONQUÉ, et l’infobulle est portée par la LIGNE (contenu inerte au pointeur)', () => {
    // ⚠️ Fait n°6 du cadrage, promu en test : la hauteur de ligne n'est uniforme que
    // parce que le nom ne passe JAMAIS à la ligne. Retirer `truncate` casse
    // silencieusement la virtualisation (spacer faux ⇒ fin de liste inatteignable),
    // et aucun autre test ne le verrait.
    //
    // ⚠️ Le `title` est sur la LIGNE et non sur le `<span>` : le contenu est
    // `pointer-events-none` (PREP-2), une infobulle posée dessus ne s'afficherait
    // jamais. C'est pourtant la seule façon de lire un nom tronqué en entier — jusqu'à
    // 134 caractères dans le jeu de données.
    const long = 'Bois de la Garenne et coteaux calcaires attenants du versant nord de la vallée'
    const { container, row } = renderRow({ zone: { ...ZONE, nom: long } })
    const nom = Array.from(container.querySelectorAll('span')).find(s => s.textContent === long)
    expect(nom).toBeDefined()
    expect(nom!.className).toContain('truncate')
    expect(row.getAttribute('title')).toBe(long)
  })

  it('expose une hauteur de ligne constante, gouttière comprise', () => {
    // 80 px de ligne mesurés en production (2 457/2 457 lignes strictement uniformes)
    // + 6 px de gouttière absorbés (ex-`space-y-1.5`). Cf. commentaire dans ZoneRow.tsx.
    //
    // ⚠️ PORTÉE HONNÊTE DE CE TEST (relevé en revue) : il ne « garde » que la valeur
    // elle-même — il rougit si on édite la constante, c'est-à-dire dans le seul cas où
    // l'auteur sait déjà ce qu'il fait. Il ne peut PAS voir un `p-2.5` passé à `p-3` ni
    // une icône agrandie, qui rendraient la constante fausse en restant verts. jsdom
    // n'a pas de layout : la seule preuve possible de cette classe d'erreur est le gate
    // visuel et la mesure `scripts/mesure_perf_sidebar.ts`.
    expect(ZONE_ROW_HEIGHT).toBe(86)
  })
})

describe('ZoneRow — zone sans observation (story backlog-zones-vides-2-communes, AC4)', () => {
  const VIDE = { code: '62879', nom: 'Warluzel', nb_obs: 0, nb_esp: 0 }

  it('affiche « 0 obs. 0 esp. » avec la même mise en page', () => {
    const { row } = renderRow({ zone: VIDE })
    expect(row.textContent).toContain('0 obs.')
    expect(row.textContent).toContain('0 esp.')
  })

  it('n’a pas de bouton de fiche : la fiche ne s’ouvre pas', () => {
    const { container, onOpenFiche } = renderRow({ zone: VIDE })
    expect(screen.queryByTitle('Ouvrir la fiche territoire')).toBeNull()
    expect(container.querySelectorAll('button')).toHaveLength(1)
    expect(onOpenFiche).not.toHaveBeenCalled()
  })

  it('reste sélectionnable (zoom sur la commune)', () => {
    const { selection, onSelect } = renderRow({ zone: VIDE })
    fireEvent.click(selection)
    expect(onSelect).toHaveBeenCalledWith('62879')
  })

  it('garde la hauteur de ligne : une cale de la taille du bouton tient la ligne des chiffres', () => {
    const { container } = renderRow({ zone: VIDE })
    const cale = container.querySelector('[data-testid="zone-row-sans-fiche"]') as HTMLElement
    expect(cale).not.toBeNull()
    expect(cale.getAttribute('aria-hidden')).toBe('true')
    // 6 + 24 + 6 = 36 px, la hauteur du bouton fiche (`p-1.5` autour d'un svg de 24).
    expect(cale.className).toMatch(/\bw-9\b/)
    expect(cale.className).toMatch(/\bh-9\b/)
    expect(ZONE_ROW_HEIGHT).toBe(86)
  })

  it('une zone observée garde son bouton de fiche', () => {
    renderRow()
    expect(screen.getByTitle('Ouvrir la fiche territoire')).not.toBeNull()
  })

  it('est conforme axe-core', async () => {
    const { container } = renderRow({ zone: VIDE })
    await expectNoA11yViolations(container)
  })
})

describe('ZoneRow : zone observée sans espèce identifiée (story backlog-zones-taxons-sans-espece)', () => {
  it('affiche « 1 obs. 1 taxon » au lieu de « 0 esp. »', () => {
    const { row } = renderRow({ zone: { code: '62839', nom: 'Vaulx-Vraucourt', nb_obs: 1, nb_esp: 0, nb_taxons: 1 } })
    expect(row.textContent).toContain('1 obs.')
    expect(row.textContent).toContain('1 taxon')
    expect(row.textContent).not.toContain('esp.')
  })

  it('accorde au pluriel : « 3 taxons »', () => {
    const { row } = renderRow({ zone: { code: 'Z1', nom: 'Zone', nb_obs: 4, nb_esp: 0, nb_taxons: 3 } })
    expect(row.textContent).toContain('3 taxons')
  })

  it('une zone ordinaire garde « esp. »', () => {
    const { row } = renderRow()
    expect(row.textContent).toContain('56 esp.')
    expect(row.textContent).not.toContain('taxon')
  })
})

describe('ZoneRow : ancre de visite (story backlog-visites-3-ancres)', () => {
  it('pose l’ancre et sa clé sur le bouton fiche, et nulle part ailleurs', () => {
    const { container } = renderRow({ dataTour: 'accueil.zone-fiche', dataTourCle: ZONE.code })
    const ancres = container.querySelectorAll('[data-tour]')
    expect(ancres).toHaveLength(1)
    expect(ancres[0].getAttribute('title')).toBe('Ouvrir la fiche territoire')
    expect(ancres[0].getAttribute('data-tour')).toBe('accueil.zone-fiche')
    expect(ancres[0].getAttribute('data-tour-cle')).toBe(ZONE.code)
  })

  it('sans ancre, aucun attribut `data-tour` (jamais une chaîne vide)', () => {
    const { container } = renderRow()
    expect(container.querySelector('[data-tour]')).toBeNull()
    expect(container.querySelector('[data-tour-cle]')).toBeNull()
  })

  it('AC4 · le `memo` tient : un rendu du parent sans changement de props ne re-rend pas la ligne', () => {
    const onSelect = vi.fn()
    const onOpenFiche = vi.fn()
    function Parent({ tick, selected = false }: { tick: number; selected?: boolean }) {
      return (
        <div data-tick={tick}>
          <ZoneRow
            zone={ZONE}
            isSelected={selected}
            iconName="Home"
            onSelect={onSelect}
            onOpenFiche={onOpenFiche}
            dataTour="accueil.zone-fiche"
            dataTourCle={ZONE.code}
          />
        </div>
      )
    }
    const compteur = vi.mocked(libelleCompteEspeces)
    compteur.mockClear()
    const { rerender } = render(<Parent tick={0} />)
    expect(compteur).toHaveBeenCalledTimes(1)
    rerender(<Parent tick={1} />)
    rerender(<Parent tick={2} />)
    expect(compteur).toHaveBeenCalledTimes(1)
    // Témoin : une prop qui change re-rend bien la ligne (le compteur n'est pas aveugle).
    rerender(<Parent tick={3} selected />)
    expect(compteur).toHaveBeenCalledTimes(2)
  })
})
