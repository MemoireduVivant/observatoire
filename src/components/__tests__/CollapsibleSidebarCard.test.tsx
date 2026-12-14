// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Tests — `<CollapsibleSidebarCard>` (story 25-2, T2).
 *
 * Ce que ces tests verrouillent, et pourquoi :
 *   - AC1 : les deux modes (contrôlé / non contrôlé) sont mutuellement exclusifs
 *     PAR LE TYPE. Le compilateur est le seul garde-fou (aucun `console.warn`) —
 *     les `@ts-expect-error` ci-dessous sont donc de vrais tests, exécutés par
 *     `tsc --noEmit` : une directive devenue inutile est elle-même une erreur TS.
 *   - AC2 : contrat a11y disclosure recopié de `share/ui/Disclosure.tsx` (D1) —
 *     `aria-expanded` + `aria-controls` pointant la région réellement rendue,
 *     chevron décoratif, bouton enveloppé dans un heading de niveau paramétrable.
 *   - AC3 : contenu DÉMONTÉ au repli (pas `hidden`, pas `opacity-0`) ; `footer`
 *     rendu dans les DEUX états (D3 — la signature « Mémoire du Vivant » doit
 *     rester lisible card repliée).
 *
 * ⚠️ Le test « contrôlé : le DOM ne bouge pas » est le plus important du fichier :
 * un composant qui basculerait AUSSI son état interne en mode contrôlé aurait deux
 * sources de vérité et divergerait dès que le parent refuse le toggle (cas réel :
 * `Sidebar` résout `onToggle` vers `null` OU vers `'couches'`).
 */
import React from 'react'
import { describe, it, expect, afterEach, vi } from 'vitest'
import { render, screen, cleanup, fireEvent, waitFor } from '@testing-library/react'
import { expectNoA11yViolations } from '@/test/axe'

import CollapsibleSidebarCard, { EXIT_MS } from '../CollapsibleSidebarCard'

afterEach(() => {
  cleanup()
})

/** Le déclencheur du disclosure — seul contrôle du header. */
function trigger(): HTMLButtonElement {
  return screen.getByRole('button', { name: /Couches/ }) as HTMLButtonElement
}

describe('CollapsibleSidebarCard — mode non contrôlé', () => {
  it('defaultOpen={false} : les children sont ABSENTS du DOM et le bouton s’annonce replié', () => {
    render(
      <CollapsibleSidebarCard label="Couches" defaultOpen={false}>
        <p>contenu replié</p>
      </CollapsibleSidebarCard>,
    )

    expect(screen.queryByText('contenu replié')).toBeNull()
    expect(trigger().getAttribute('aria-expanded')).toBe('false')
  })

  it('cliquer déplie, re-cliquer replie (et démonte de nouveau, après EXIT_MS)', async () => {
    render(
      <CollapsibleSidebarCard label="Couches" defaultOpen={false}>
        <p>contenu replié</p>
      </CollapsibleSidebarCard>,
    )

    fireEvent.click(trigger())
    expect(screen.getByText('contenu replié')).toBeTruthy()
    expect(trigger().getAttribute('aria-expanded')).toBe('true')

    fireEvent.click(trigger())
    // ⚠️ `aria-expanded` bascule AU CLIC, pas en fin d'animation (AC3) : l'état
    // déclaré aux technologies d'assistance ne se négocie pas avec une courbe de
    // Bézier. Assertion SYNCHRONE, exprès.
    expect(trigger().getAttribute('aria-expanded')).toBe('false')
    // …le démontage, lui, est DIFFÉRÉ de la fenêtre de sortie (D1).
    await waitFor(() => expect(screen.queryByText('contenu replié')).toBeNull())
  })

  // Dette consignée en revue de 25-2, soldée par 25-3 (AC8) : `defaultOpen` est figé au
  // montage. Sémantique React standard, mais SILENCIEUSE — aucune erreur, aucun warning,
  // aucun type qui bronche. Un `defaultOpen={!isMobile}` se comporterait bien au premier
  // rendu puis ignorerait tout changement de viewport. Ce test rend ce contrat explicite
  // (et fait rougir quiconque ajouterait un `useEffect` de resynchronisation, qui
  // écraserait le dépli de l'utilisateur à chaque re-rendu du parent).
  it('defaultOpen est figé au MONTAGE : le rerender ne rouvre pas la card', () => {
    const { rerender } = render(
      <CollapsibleSidebarCard label="Couches" defaultOpen={false}>
        <p>contenu non contrôlé</p>
      </CollapsibleSidebarCard>,
    )
    expect(screen.queryByText('contenu non contrôlé')).toBeNull()

    rerender(
      <CollapsibleSidebarCard label="Couches" defaultOpen={true}>
        <p>contenu non contrôlé</p>
      </CollapsibleSidebarCard>,
    )

    // Le DOM NE BOUGE PAS — pour piloter le dépli, il faut le mode contrôlé.
    expect(screen.queryByText('contenu non contrôlé')).toBeNull()
    expect(trigger().getAttribute('aria-expanded')).toBe('false')
  })

  it('defaultOpen={true} : ouvert dès le premier rendu (contrat consommé par 25-3)', () => {
    render(
      <CollapsibleSidebarCard label="Couches" defaultOpen={true}>
        <p>contenu déplié</p>
      </CollapsibleSidebarCard>,
    )

    expect(screen.getByText('contenu déplié')).toBeTruthy()
    expect(trigger().getAttribute('aria-expanded')).toBe('true')
  })
})

describe('CollapsibleSidebarCard — mode contrôlé', () => {
  it('le clic appelle onToggle et le DOM NE BOUGE PAS (l’état vit chez le parent)', () => {
    const onToggle = vi.fn()
    render(
      <CollapsibleSidebarCard label="Couches" isExpanded={false} onToggle={onToggle}>
        <p>contenu piloté</p>
      </CollapsibleSidebarCard>,
    )

    fireEvent.click(trigger())

    expect(onToggle).toHaveBeenCalledTimes(1)
    // Deux sources de vérité = divergence garantie : le composant ne doit RIEN
    // basculer de lui-même quand `isExpanded` est fourni.
    expect(screen.queryByText('contenu piloté')).toBeNull()
    expect(trigger().getAttribute('aria-expanded')).toBe('false')
  })

  it('isExpanded={true} rend les children, sans que le composant ait été cliqué', () => {
    render(
      <CollapsibleSidebarCard label="Couches" isExpanded={true} onToggle={vi.fn()}>
        <p>contenu piloté</p>
      </CollapsibleSidebarCard>,
    )

    expect(screen.getByText('contenu piloté')).toBeTruthy()
    expect(trigger().getAttribute('aria-expanded')).toBe('true')
  })

  it('le parent pilote seul : re-rendre avec isExpanded={true} ouvre la card', () => {
    const { rerender } = render(
      <CollapsibleSidebarCard label="Couches" isExpanded={false} onToggle={vi.fn()}>
        <p>contenu piloté</p>
      </CollapsibleSidebarCard>,
    )
    expect(screen.queryByText('contenu piloté')).toBeNull()

    rerender(
      <CollapsibleSidebarCard label="Couches" isExpanded={true} onToggle={vi.fn()}>
        <p>contenu piloté</p>
      </CollapsibleSidebarCard>,
    )

    expect(screen.getByText('contenu piloté')).toBeTruthy()
  })
})

describe('CollapsibleSidebarCard — contrat a11y (AC2)', () => {
  it('aria-controls du bouton désigne l’id de la région réellement rendue', () => {
    const { container } = render(
      <CollapsibleSidebarCard label="Couches" defaultOpen={true}>
        <p>contenu</p>
      </CollapsibleSidebarCard>,
    )

    const controls = trigger().getAttribute('aria-controls')
    expect(controls).toBeTruthy()
    const region = container.querySelector(`#${CSS.escape(controls!)}`)
    expect(region).not.toBeNull()
    expect(region!.textContent).toContain('contenu')
  })

  it('le chevron est décoratif et pivote à l’ouverture', () => {
    const { container } = render(
      <CollapsibleSidebarCard label="Couches" defaultOpen={false}>
        <p>contenu</p>
      </CollapsibleSidebarCard>,
    )

    const chevron = container.querySelector('svg[aria-hidden="true"]')
    expect(chevron).not.toBeNull()
    expect(chevron!.getAttribute('class')).not.toContain('rotate-180')

    fireEvent.click(trigger())
    expect(container.querySelector('svg[aria-hidden="true"]')!.getAttribute('class'))
      .toContain('rotate-180')
  })

  it('une icône NON décorative ne pollue pas le nom accessible du bouton', () => {
    // ⚠️ Fixture volontairement HOSTILE : une icône SANS `aria-hidden` et PORTEUSE
    // d'un nom accessible. C'est le pire cas réaliste (`icon={<img alt=…>}` ou une
    // icône maison en `role="img"` côté 25-3). Asserter `aria-hidden` sur une
    // fixture qui le porte déjà ne testerait que la fixture elle-même.
    render(
      <CollapsibleSidebarCard
        label="Couches"
        icon={<svg data-testid="icone" role="img" aria-label="Carte du monde" />}
        defaultOpen={false}
      >
        <p>contenu</p>
      </CollapsibleSidebarCard>,
    )

    // Le nom accessible du bouton doit rester le seul libellé texte : si ce test
    // rougit, c'est au CALL-SITE de neutraliser son icône (`aria-hidden`), pas au
    // libellé de porter le bruit.
    expect(trigger()).toHaveAccessibleName('Couches')
  })

  it('headingLevel par défaut : le bouton est enveloppé dans un <h4>', () => {
    const { container } = render(
      <CollapsibleSidebarCard label="Couches" defaultOpen={false}>
        <p>contenu</p>
      </CollapsibleSidebarCard>,
    )

    expect(container.querySelector('h4')).not.toBeNull()
    expect(container.querySelector('h4')!.contains(trigger())).toBe(true)
  })

  it('headingLevel={2} : le bouton est enveloppé dans un <h2> (contrat 25-3)', () => {
    const { container } = render(
      <CollapsibleSidebarCard label="Couches" headingLevel={2} defaultOpen={true}>
        <p>contenu</p>
      </CollapsibleSidebarCard>,
    )

    expect(container.querySelector('h2')).not.toBeNull()
    expect(container.querySelector('h4')).toBeNull()
    expect(container.querySelector('h2')!.contains(trigger())).toBe(true)
  })

  it('aucune violation axe, replié comme déplié', async () => {
    const { container, rerender } = render(
      <CollapsibleSidebarCard label="Couches" isExpanded={false} onToggle={vi.fn()}>
        <p>contenu</p>
      </CollapsibleSidebarCard>,
    )
    await expectNoA11yViolations(container)

    rerender(
      <CollapsibleSidebarCard label="Couches" isExpanded={true} onToggle={vi.fn()}>
        <p>contenu</p>
      </CollapsibleSidebarCard>,
    )
    await expectNoA11yViolations(container)
  })
})

describe('CollapsibleSidebarCard — slot footer (AC3 / D3)', () => {
  it('le footer est rendu déplié ET replié, hors de la région repliable', () => {
    const { container } = render(
      <CollapsibleSidebarCard
        label="Couches"
        defaultOpen={false}
        footer={<p>Une production Mémoire du Vivant</p>}
      >
        <p>contenu</p>
      </CollapsibleSidebarCard>,
    )

    // Replié : contenu démonté, footer présent.
    expect(screen.queryByText('contenu')).toBeNull()
    expect(screen.getByText('Une production Mémoire du Vivant')).toBeTruthy()

    fireEvent.click(trigger())

    // Déplié : les deux présents, et le footer n'est PAS dans la région révélée
    // (sinon il disparaîtrait au repli — l'AC du cadrage serait faux).
    expect(screen.getByText('contenu')).toBeTruthy()
    const footer = screen.getByText('Une production Mémoire du Vivant')
    const regionId = trigger().getAttribute('aria-controls')!
    const region = container.querySelector(`#${CSS.escape(regionId)}`)!
    expect(region.contains(footer)).toBe(false)
  })
})

// ─────────────────────────────────────────────────────────────────────────────
// Story 25-7 — DÉGEL CHIRURGICAL (D5). L'AC12 de 25-5 gelait ce fichier ; le gel
// tombe pour DEUX modifications, et deux seulement : `contentClassName` (qui tue le
// `max-h-[30vh]`) et `headerAccessory` (qui rend le choix du type atteignable card
// repliée).
//
// ⚠️ L'AC12 de 25-5 était une AC de PÉRIMÈTRE, pas une AC de comportement : aucun
// test ne la portait — elle était vérifiée par `git status` / grep au moment du
// commit. Il n'y avait donc pas de test à « réécrire ». Ce bloc est ce qui la
// remplace : au lieu de geler le fichier, il verrouille CE QUE LE DÉGEL N'AUTORISE
// PAS. C'est plus mordant qu'un gel — un gel ne survit pas à la story suivante,
// ces tests si.
// ─────────────────────────────────────────────────────────────────────────────

describe('CollapsibleSidebarCard — dégel 25-7 : les DEUX ajouts autorisés (D5)', () => {
  it('headerAccessory est rendu HORS du bouton de disclosure (frère, jamais enfant)', () => {
    render(
      <CollapsibleSidebarCard
        label="Couches"
        defaultOpen={false}
        headerAccessory={<button type="button">Changer de type</button>}
      >
        <p>contenu</p>
      </CollapsibleSidebarCard>,
    )

    const accessoire = screen.getByRole('button', { name: 'Changer de type' })
    // ⚠️ LE négatif de la story : un `<button>` dans un `<button>` est du HTML
    // invalide — l'imbriqué devient inatteignable au clavier et l'externe intercepte
    // l'activation. Rien ne casse bruyamment : le rendu « marche » à la souris.
    expect(trigger().querySelector('button')).toBeNull()
    expect(trigger().contains(accessoire)).toBe(false)
    // …et il est bien dans la rangée d'EN-TÊTE, pas relégué ailleurs (sinon
    // « frère » serait vrai trivialement).
    expect(trigger().closest('h4')!.parentElement!.contains(accessoire)).toBe(true)
  })

  it('headerAccessory ne pollue pas le nom accessible du déclencheur', () => {
    render(
      <CollapsibleSidebarCard
        label="Couches"
        defaultOpen={false}
        headerAccessory={<button type="button">Changer de type</button>}
      >
        <p>contenu</p>
      </CollapsibleSidebarCard>,
    )
    expect(trigger()).toHaveAccessibleName('Couches')
  })

  it('headerAccessory est rendu dans les DEUX états (c’est un accès, pas un ornement)', () => {
    render(
      <CollapsibleSidebarCard
        label="Couches"
        defaultOpen={false}
        headerAccessory={<button type="button">Changer de type</button>}
      >
        <p>contenu</p>
      </CollapsibleSidebarCard>,
    )
    expect(screen.getByRole('button', { name: 'Changer de type' })).toBeTruthy()
    fireEvent.click(trigger())
    expect(screen.getByRole('button', { name: 'Changer de type' })).toBeTruthy()
  })

  it('contentClassName habille la RÉGION RÉVÉLÉE, et elle seule', () => {
    const { container } = render(
      <CollapsibleSidebarCard label="Couches" defaultOpen={true} contentClassName="flex-1 min-h-0">
        <p>contenu</p>
      </CollapsibleSidebarCard>,
    )

    const region = container.querySelector(`#${CSS.escape(trigger().getAttribute('aria-controls')!)}`)!
    // ⚠️ `collapse-region` en PLUS, jamais À LA PLACE : la classe du moteur
    // d'animation et celle de l'appelant cohabitent sur le même nœud, et c'est
    // volontaire (`contentClassName` doit absorber la hauteur de la card, le grid
    // animé doit être le même élément). Le test reste STRICT sur la présence des
    // deux — un successeur qui déplacerait `contentClassName` sur le wrapper
    // interne casserait `flex-1` sans qu'aucun rendu jsdom ne bronche.
    expect(region.className).toBe('collapse-region flex-1 min-h-0')
    // Le wrapper de card, lui, n'a pas hérité de ces classes : sans cette assertion,
    // les poser sur le mauvais nœud passerait inaperçu (les deux « marchent » en
    // jsdom, qui n'a pas de layout).
    expect(container.firstElementChild!.className).not.toContain('flex-1')
  })

  it('les deux slots sont OPTIONNELS : sans eux, le DOM des 3 call-sites existants ne bouge pas', () => {
    // ⚠️ Ce composant a trois instances, dont DEUX dans le monde espèce, hors
    // périmètre de 25-7. Le dégel devait être un ajout de slots non rendus par
    // défaut, pas un changement de contrat.
    const { container } = render(
      <CollapsibleSidebarCard label="Couches" defaultOpen={true}>
        <p>contenu</p>
      </CollapsibleSidebarCard>,
    )
    const region = container.querySelector(`#${CSS.escape(trigger().getAttribute('aria-controls')!)}`)!
    // ⚠️ Assertion AMENDÉE (story backlog-accordeon-sidebar-animation-depli) : la
    // région porte désormais TOUJOURS `collapse-region`, le moteur d'animation
    // n'étant pas optionnel (D6 — pas de prop d'opt-in). Ce qui reste vrai, et ce
    // que ce test continue de garder, c'est qu'AUCUNE classe d'appelant n'apparaît
    // quand aucune n'est passée : pas d'espace parasite, pas de classe fantôme.
    expect(region.className).toBe('collapse-region')
    // Le heading reste l'unique contenu de la rangée d'en-tête.
    expect(trigger().closest('h4')!.parentElement!.children).toHaveLength(1)
  })

  it('le démontage au repli n’a PAS bougé : `hidden` reste refusé (D5)', () => {
    // ⚠️ Explicitement REFUSÉ par D5 (préserver le scroll au repli via `hidden`) :
    // fuite a11y + coût perf sur trois instances. Le dégel de `contentClassName` ne
    // doit pas servir de cheval de Troie — passer `contentClassName="hidden"` ne
    // change rien, le contenu est DÉMONTÉ.
    const { container } = render(
      <CollapsibleSidebarCard
        label="Couches"
        isExpanded={false}
        onToggle={vi.fn()}
        contentClassName="flex-1 min-h-0"
      >
        <p>contenu replié</p>
      </CollapsibleSidebarCard>,
    )
    expect(screen.queryByText('contenu replié')).toBeNull()
    expect(container.querySelector('[hidden]')).toBeNull()
  })

  it('le libellé est TOUJOURS visible : aucun état ne rend un chevron nu (ADR-25-02)', () => {
    // ⚠️ Ce test verrouille un RETRAIT. Une prop `labelHidden` (libellé en `sr-only`)
    // a existé dans ce composant le temps d'une revue navigateur : elle servait à
    // faire cohabiter dans l'en-tête le libellé de la card ET le sélecteur de
    // territoire, qui redisait le même mot. Le sélecteur est redescendu dans le corps
    // de sa card ⇒ plus de redondance à masquer, prop retirée, ADR-25-02 (« jamais un
    // chevron nu, qui se confondrait avec le combobox territoire ») n'est plus amendé.
    // ⚠️ La réintroduire n'est pas un détail de style : c'est rouvrir l'ADR. Ce test
    // est là pour qu'on le sache avant, pas après.
    const { rerender } = render(
      <CollapsibleSidebarCard label="Couches" defaultOpen={false} headerAccessory={<span>X</span>}>
        <p>contenu</p>
      </CollapsibleSidebarCard>,
    )
    const libelle = () => trigger().querySelector('span:not([aria-hidden])')!
    expect(libelle().className).not.toContain('sr-only')
    expect(libelle().className).toContain('text-gradient')
    expect(libelle().textContent).toBe('Couches')
    expect(trigger()).toHaveAccessibleName('Couches')

    // …et le dépli ne le masque pas davantage : c'est le seul autre état du composant.
    rerender(
      <CollapsibleSidebarCard label="Couches" defaultOpen={true} headerAccessory={<span>X</span>}>
        <p>contenu</p>
      </CollapsibleSidebarCard>,
    )
    expect(libelle().className).not.toContain('sr-only')
  })

  it('le heading PREND la largeur (`flex-1 min-w-0`), dans tous les états', () => {
    // ⚠️ FILET STRUCTUREL, posé faute de mieux — et la raison mérite d'être écrite.
    // Le bug réel est un DÉBORDEMENT : sans `flex-1`, la largeur intrinsèque du
    // heading (dont l'unique enfant est `w-full`, donc dimensionné en POURCENTAGE de
    // lui) est indéterminée, le moteur la résout au minimum, et le libellé déborde
    // par-dessus l'accessoire — constaté à l'écran en 25-7.
    // jsdom ne calcule AUCUN layout : aucun test ne peut voir ce débordement. On
    // verrouille donc la CAUSE (le régime de largeur) à défaut de l'EFFET.
    // ⚠️ Ne pas lire ce test comme une preuve d'absence de débordement : la seule
    // preuve est la mesure navigateur, refaite à chaque changement d'en-tête.
    // ⚠️ Régime UNIQUE depuis le retrait de `labelHidden` : le second régime
    // (`shrink-0` quand le libellé était masqué) corrigeait le bug OPPOSÉ — le
    // heading avalait la place et l'accessoire sortait de la card. Il n'a plus d'objet,
    // et le réintroduire sans son déclencheur rétablirait le premier bug.
    const { container, rerender } = render(
      <CollapsibleSidebarCard label="Couches" defaultOpen={false} headerAccessory={<span>X</span>}>
        <p>contenu</p>
      </CollapsibleSidebarCard>,
    )
    const heading = () => container.querySelector('h4')!
    expect(heading().className).toContain('flex-1')
    expect(heading().className).toContain('min-w-0')
    expect(heading().className).not.toContain('shrink-0')

    rerender(
      <CollapsibleSidebarCard label="Couches" defaultOpen={true} headerAccessory={<span>X</span>}>
        <p>contenu</p>
      </CollapsibleSidebarCard>,
    )
    expect(heading().className).toContain('flex-1')
    expect(heading().className).not.toContain('shrink-0')
  })

  it('aucune violation axe avec un accessoire dans l’en-tête', async () => {
    const { container } = render(
      <CollapsibleSidebarCard
        label="Couches"
        headingLevel={3}
        isExpanded={true}
        onToggle={vi.fn()}
        headerAccessory={<button type="button">Changer de type</button>}
        contentClassName="flex-1 min-h-0"
      >
        <p>contenu</p>
      </CollapsibleSidebarCard>,
    )
    await expectNoA11yViolations(container)
  })
})

describe('CollapsibleSidebarCard — états illégaux non représentables (AC1)', () => {
  it('le TYPE refuse les mélanges de modes (vérifié par tsc, pas au runtime)', () => {
    // Ces directives sont le test : si l'union discriminante était relâchée, tsc
    // signalerait « Unused '@ts-expect-error' directive » et AC10 rougirait.
    const melange = (
      // @ts-expect-error — `isExpanded`/`onToggle` et `defaultOpen` sont exclusifs.
      <CollapsibleSidebarCard label="X" isExpanded={false} onToggle={() => {}} defaultOpen={false}>
        <p>x</p>
      </CollapsibleSidebarCard>
    )
    const aucunMode = (
      // @ts-expect-error — il faut choisir un mode : ni l'un ni l'autre est illégal.
      <CollapsibleSidebarCard label="X">
        <p>x</p>
      </CollapsibleSidebarCard>
    )
    const controleIncomplet = (
      // @ts-expect-error — `isExpanded` sans `onToggle` : card impossible à replier.
      <CollapsibleSidebarCard label="X" isExpanded={false}>
        <p>x</p>
      </CollapsibleSidebarCard>
    )

    expect([melange, aucunMode, controleIncomplet]).toHaveLength(3)
  })
})

describe('CollapsibleSidebarCard — `staticOpen` : un accordéon à un membre n\'est plus un accordéon', () => {
  // Story `backlog-couches-composition-admin` / ADR-07. Ce mode existe pour UN cas : quand
  // le tenant masque la card voisine, celle qui reste ne doit plus offrir de se replier —
  // sinon l'utilisateur replie la seule card restante et regarde un écran vide, sans rien
  // pour la rouvrir.

  it('la région est rendue, et le heading n\'est PLUS un bouton', () => {
    const { container } = render(
      <CollapsibleSidebarCard label="Territoires" staticOpen isExpanded onToggle={() => {}}>
        <p>contenu</p>
      </CollapsibleSidebarCard>,
    )
    expect(screen.getByText('contenu')).toBeTruthy()
    expect(screen.queryByRole('button')).toBeNull()
    // ⚠️ Ni `aria-expanded` ni `aria-controls` : annoncer un état de dépli sur un contrôle
    // qui n'existe plus mentirait aux lecteurs d'écran.
    expect(container.querySelector('[aria-expanded]')).toBeNull()
    expect(container.querySelector('[aria-controls]')).toBeNull()
    // Le libellé reste visible (ADR-25-02 tient) : c'est l'affordance qui part, pas le titre.
    expect(screen.getByText('Territoires')).toBeTruthy()
  })

  it('cliquer le libellé n\'appelle PAS `onToggle` (plus aucune cible)', () => {
    const onToggle = vi.fn()
    render(
      <CollapsibleSidebarCard label="Territoires" staticOpen isExpanded onToggle={onToggle}>
        <p>contenu</p>
      </CollapsibleSidebarCard>,
    )
    fireEvent.click(screen.getByText('Territoires'))
    expect(onToggle).not.toHaveBeenCalled()
  })

  it('il PRIME sur `isExpanded={false}` — court-circuit, pas seconde source de vérité', () => {
    // Un appelant n'a donc rien à restructurer pour l'activer : c'est ce qui évite au
    // call-site de dupliquer la branche « card seule » de tout son JSX.
    render(
      <CollapsibleSidebarCard label="Territoires" staticOpen isExpanded={false} onToggle={() => {}}>
        <p>contenu</p>
      </CollapsibleSidebarCard>,
    )
    expect(screen.getByText('contenu')).toBeTruthy()
  })

  it('absent ou `false` ⇒ comportement d\'accordéon INCHANGÉ (contre-épreuve)', () => {
    // Sans elle, les tests ci-dessus resteraient verts si `staticOpen` était câblé en dur :
    // on prouverait « il n'y a jamais de chevron », pas la dégradation conditionnelle.
    const { container } = render(
      <CollapsibleSidebarCard label="Territoires" staticOpen={false} isExpanded onToggle={() => {}}>
        <p>contenu</p>
      </CollapsibleSidebarCard>,
    )
    const bouton = screen.getByRole('button', { name: /Territoires/i })
    expect(bouton.getAttribute('aria-expanded')).toBe('true')
    expect(container.querySelector('.lucide-chevron-down')).toBeTruthy()
  })

  it('aucune violation a11y en mode statique', async () => {
    const { container } = render(
      <CollapsibleSidebarCard
        label="Territoires"
        icon={<span>i</span>}
        headingLevel={3}
        staticOpen
        isExpanded
        onToggle={() => {}}
      >
        <p>contenu</p>
      </CollapsibleSidebarCard>,
    )
    await expectNoA11yViolations(container)
  })
})

/**
 * Story backlog-accordeon-sidebar-animation-depli — la FENÊTRE DE SORTIE (D1).
 *
 * ⚠️ Ce que ces tests gardent, c'est un ÉQUILIBRE, pas un comportement : la région
 * reste montée assez longtemps pour s'animer, et pas une milliseconde de plus. Les
 * deux moitiés doivent rougir séparément — un test qui ne vérifierait que le
 * démontage laisserait passer la suppression pure et simple de l'animation ; un
 * test qui ne vérifierait qu'`inert` laisserait passer `hidden` déguisé.
 *
 * ⚠️ PAS de `vi.useFakeTimers()` — décision explicite de la story. Les faux timers
 * contaminent tout le fichier : `userEvent` se bloque alors sur ses propres délais
 * internes sans `advanceTimers`, source n°1 de flakiness Vitest + Testing Library.
 * On assume donc l'attente réelle de la fenêtre sur les tests de sortie.
 *
 * ⚠️ PAS de sortie pilotée par `transitionend` non plus : jsdom n'implémente pas le
 * moteur de transitions, l'évènement ne se déclencherait JAMAIS et le contenu
 * resterait monté pour toujours en test — qu'aucun `waitFor` ne sauverait. Mocker
 * l'évènement reviendrait à tester le mock.
 */
describe('CollapsibleSidebarCard — fenêtre de sortie (D1 / AC2 / AC3 / AC5)', () => {
  it('AC2/AC3 — pendant la sortie, la région est ENCORE montée et porte déjà `inert`', () => {
    const { container } = render(
      <CollapsibleSidebarCard label="Couches" defaultOpen={true}>
        <p>contenu qui sort</p>
      </CollapsibleSidebarCard>,
    )
    const regionId = trigger().getAttribute('aria-controls')!

    fireEvent.click(trigger())

    // Synchrone, dans le tick du clic : c'est tout l'objet du différé.
    const region = container.querySelector(`#${CSS.escape(regionId)}`)
    expect(region).not.toBeNull()
    expect(screen.getByText('contenu qui sort')).toBeTruthy()
    // ⚠️ `inert` dans le MÊME TICK (AC3) : il retire l'arbre de l'ordre de
    // tabulation ET de l'arbre d'accessibilité, ce qui est exactement ce que le
    // démontage garantissait. Sans lui, le différé serait une fuite a11y de 200 ms.
    expect(region!.hasAttribute('inert')).toBe(true)
    expect(region!.getAttribute('data-collapse-state')).toBe('closing')
    // …et l'état déclaré, lui, a DÉJÀ basculé : il ne se négocie pas avec une
    // courbe de Bézier.
    expect(trigger().getAttribute('aria-expanded')).toBe('false')
  })

  it('AC2 — le démontage est GARANTI : passé la fenêtre, la région a quitté le DOM', async () => {
    // ⚠️ Le cœur de D1 : le différé crée un état TRANSITOIRE et AUTO-TERMINANT. Si
    // ce test rougit, c'est que le repos fermé est redevenu un état où la région
    // vit dans le DOM — c'est-à-dire `hidden` déguisé, refusé par D5 de 25-7.
    const { container } = render(
      <CollapsibleSidebarCard label="Couches" defaultOpen={true}>
        <p>contenu qui sort</p>
      </CollapsibleSidebarCard>,
    )
    const regionId = trigger().getAttribute('aria-controls')!

    fireEvent.click(trigger())

    await waitFor(
      () => {
        expect(container.querySelector(`#${CSS.escape(regionId)}`)).toBeNull()
        expect(screen.queryByText('contenu qui sort')).toBeNull()
      },
      // ⚠️ `EXIT_MS` IMPORTÉ, jamais un `200` en dur (AC2) : une assertion qui code
      // le nombre devient fausse à la première retouche de la signature, et son
      // échec ressemble alors à un bug de produit.
      { timeout: EXIT_MS * 5 },
    )
    // Et rien n'a été remplacé par un `hidden` / `display:none` en douce.
    expect(container.querySelector('[hidden]')).toBeNull()
  })

  it('un aller-retour RAPIDE ne laisse pas de timer orphelin qui démonterait après coup', async () => {
    // ⚠️ Le scénario de rage-click. Sans annulation du timer à la ré-ouverture, la
    // région rouverte serait démontée ~EXIT_MS plus tard, card OUVERTE : un contenu
    // qui disparaît tout seul, sans erreur, sans que rien ne rougisse ailleurs.
    render(
      <CollapsibleSidebarCard label="Couches" defaultOpen={true}>
        <p>contenu qui sort</p>
      </CollapsibleSidebarCard>,
    )

    fireEvent.click(trigger()) // ferme → entre en sortie
    fireEvent.click(trigger()) // rouvre AVANT la fin de la fenêtre

    expect(trigger().getAttribute('aria-expanded')).toBe('true')
    expect(screen.getByText('contenu qui sort')).toBeTruthy()

    // On laisse largement passer la fenêtre qui aurait dû être annulée.
    await new Promise((r) => setTimeout(r, EXIT_MS * 2))

    expect(screen.getByText('contenu qui sort')).toBeTruthy()
    const region = screen.getByText('contenu qui sort').closest('[data-collapse-state]')!
    expect(region.getAttribute('data-collapse-state')).not.toBe('closing')
    expect(region.hasAttribute('inert')).toBe(false)
  })

  it('AC5 — le focus n’est pas lâché vers `<body>` quand `inert` tombe sur la région', () => {
    // ⚠️ Sans le sauvetage, `inert` arrache le focus et le `Tab` suivant repart du
    // HAUT DU DOCUMENT — l'utilisateur clavier perd sa place sans aucun signal.
    // ⚠️ La cible est le déclencheur de CETTE card, pas celui de la card qui
    // s'ouvre : le composant ne connaît pas son frère (D4), et le cas nommé par
    // l'AC se résout de lui-même (replier au clavier passe par l'activation d'un
    // en-tête, donc le focus y est déjà — la garde ne se déclenche même pas).
    const { rerender } = render(
      <CollapsibleSidebarCard label="Couches" isExpanded={true} onToggle={vi.fn()}>
        <button type="button">contrôle interne</button>
      </CollapsibleSidebarCard>,
    )
    const interne = screen.getByRole('button', { name: 'contrôle interne' })
    interne.focus()
    expect(document.activeElement).toBe(interne)

    // Fermeture pilotée par le PARENT (mode contrôlé) — le cas où le focus est
    // réellement à l'intérieur au moment où la région devient inerte.
    rerender(
      <CollapsibleSidebarCard label="Couches" isExpanded={false} onToggle={vi.fn()}>
        <button type="button">contrôle interne</button>
      </CollapsibleSidebarCard>,
    )

    expect(document.activeElement).toBe(trigger())
    expect(document.activeElement).not.toBe(document.body)
  })

  it('la card OUVERTE au premier rendu ne fait PAS son entrée en fondu', () => {
    // ⚠️ On anime des BASCULES, pas des apparitions. Sans cette garde, chaque
    // chargement de `/territoires` et de `/especes` ferait fondre les cards déjà
    // ouvertes — un mouvement gratuit, et la première impression du produit.
    const { container } = render(
      <CollapsibleSidebarCard label="Couches" defaultOpen={true}>
        <p>contenu</p>
      </CollapsibleSidebarCard>,
    )
    const region = container.querySelector(`#${CSS.escape(trigger().getAttribute('aria-controls')!)}`)!
    expect(region.getAttribute('data-collapse-state')).toBe('open')
  })

  it('l’ENTRÉE passe par un état transitoire, puis retombe au repos', async () => {
    // ⚠️ Contre-épreuve du test précédent : sans elle, on prouverait « il n'y a
    // jamais d'entrée animée », pas « l'entrée n'est animée QUE sur une bascule ».
    // ⚠️ Elle garde aussi le retour au repos : un `entering` qui resterait collé
    // laisserait la région clippée et à opacité 0 — contenu invisible, DOM intact,
    // aucun test de présence ne rougirait.
    const { container } = render(
      <CollapsibleSidebarCard label="Couches" defaultOpen={false}>
        <p>contenu</p>
      </CollapsibleSidebarCard>,
    )

    fireEvent.click(trigger())

    const region = () =>
      container.querySelector(`#${CSS.escape(trigger().getAttribute('aria-controls')!)}`)!
    expect(region().getAttribute('data-collapse-state')).toBe('entering')

    await waitFor(() => expect(region().getAttribute('data-collapse-state')).toBe('open'))
  })
})
