// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

'use client'

/**
 * LE MENU DE LA PAGE, SOUS 1024 PX (story backlog-bandeau-3, D-S21) : une barre collante qui porte
 * le bouton « Menu », et le menu plein écran qu'il ouvre, sur la page territoire et sur les deux
 * fiches, quelle que soit la disposition.
 *
 * ## Un seul contenu, des contenants (§3 du cadrage du 2026-10-17)
 *
 * Ce module est un CONTENANT : il ne lit aucun store, aucune clé admin, et ne choisit rien par la
 * largeur pour rendre. Ce qu'il montre lui arrive de l'hôte : le type et le nom, les compteurs, les
 * blocs (le résumé des filtres, rendu par `FilterBar` ou `FicheFiltres` en mode `menu` ; la
 * diffusion), le sommaire (rendu par `ListeSommaire`, la liste du panneau de `SectionTOC`) et le
 * pied (`FilterSheetFooter`, variante `menu`). Rien n'y est recopié.
 *
 * ## Les deux accueils (story backlog-bandeau-7)
 *
 * Ils montent le MÊME dialogue (`DialogueMenu`) et le MÊME bouton (`BoutonMenu`), sans la barre :
 * leur coquille ne défile pas (`h-svh overflow-hidden`), et leur bouton vit dans l'en-tête
 * `AxeBanner`, dont la hauteur est mesurée. Leur contenu (la `Sidebar`, la liste des espèces) porte
 * ses propres listes virtualisées : le dialogue lui laisse le défilement (`defilement="contenu"`).
 *
 * ## La bascule est en CSS
 *
 * La barre porte `lg:hidden` : rendue dès le premier rendu, sans `null` d'hydratation, elle
 * n'occupe aucune hauteur à partir de 1024 px, où le bouton Sommaire flottant reprend sa place.
 * Le dialogue n'est monté qu'à l'ouverture. Seule exception, et elle ne rend rien : le menu se
 * FERME si la fenêtre passe à 1024 px ou plus (tablette tournée), sans quoi il resterait monté
 * avec son `FocusLock` sous une barre masquée (D3-13, patron `FilterBar`). Les accueils en héritent
 * sans lire le gabarit eux-mêmes (garde G10 : `/especes` n'en importe aucun).
 *
 * ## Le contrat de modale
 *
 * Celui de toutes les feuilles du dépôt (`FilterSheet`) : portail sur `<body>`, `FocusLock`,
 * `role="dialog"`, `aria-modal`, nommé par son titre, surface opaque plein écran, un seul défileur
 * en `overscroll-contain`. ⛔ Ni blocage du défilement de la page ni `inert` posé sur elle (D7 de
 * 28-3.3, D6 de backlog-smartphone-15). Le X, Escape et le retour d'Android ferment
 * (`useFermetureFeuille`) ; un écran suivant ouvert (« Filtres », puis un écran de choix) se ferme
 * d'abord, un niveau à la fois.
 *
 * ## Ce qu'il n'écrit jamais
 *
 * ⛔ Ni l'URL, ni l'historique (D3-2) : le store change en direct, comme partout, et le lien de
 * partage porte l'état au moment du clic.
 */

import React, { forwardRef, useCallback, useEffect, useId, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import FocusLock from 'react-focus-lock'
import { Menu, type LucideIcon } from 'lucide-react'
import EnteteFeuille from '@/components/ui/EnteteFeuille'
import { FeuilleEcranSuivant, type InscrireRetour } from '@/components/filters/FeuilleEcranSuivant'
import { annonceFiltresActifs } from '@/components/filters/FilterSheetTrigger'
import { useGabarit } from '@/hooks/useGabarit'
import { useTeteHorsEcran } from '@/hooks/useTeteHorsEcran'
import { closeWatcherDisponible, useFermetureFeuille } from '@/hooks/useFermetureFeuille'
import { useSectionCouranteObservee } from '@/hooks/useCurrentSection'
import { chiffreCourt } from '@/utils/formatters'
import type { AncreVisite } from '@/lib/visites/types'
import ListeSommaire from './ListeSommaire'
import { allerALaSection, brancherAccordeon, couranteDuSommaire, sommaireRendu as rendSommaire, type SommaireDeLaPage } from './sommaireBranche'

/** Le nom accessible du déclencheur : il contient le libellé visible « Menu » (WCAG 2.5.3). */
export function nomDeclencheurMenu(nbFiltres: number): string {
  return nbFiltres > 0 ? `Menu de la page, ${annonceFiltresActifs(nbFiltres)}` : 'Menu de la page'
}

/** « 1 filtre actif », « 3 filtres actifs » : le texte de la ligne sous la barre (AC5). */
export function libelleFiltresActifs(nbFiltres: number): string {
  return annonceFiltresActifs(nbFiltres)
}

/**
 * Le sommaire du menu : les MÊMES données que `SectionTOC` (dispositif, entrées, bascule), rendues
 * par la même liste. Le menu décide comme lui : sans section (`sommaireActif` faux) ou sans
 * entrée, pas de bloc « Sommaire » ; pilules et descriptions selon `presentation.sommaire`. Le
 * branchement de la liste est celui de `sommaireBranche.ts`, partagé avec le panneau et le bandeau
 * latéral (story `backlog-bandeau-5`).
 */
export type SommaireMenu = SommaireDeLaPage

/** Un compteur de l'entête du menu : un nombre, son unité au singulier et au pluriel. */
export interface CompteurMenu {
  n: number
  singulier: string
  pluriel: string
}

/**
 * Les compteurs de l'entête du menu, au format court (D-S26, `chiffreCourt`) : « 1 106 espèces ·
 * 47 k observations ». La forme courte est `aria-hidden`, la forme exacte `sr-only` (docstring de
 * `chiffreCourt`). 0 et 1 au singulier, comme `libelleObservations`.
 */
export function CompteursMenu({ compteurs }: { compteurs: readonly CompteurMenu[] }) {
  return (
    <>
      {compteurs.map(({ n, singulier, pluriel }, i) => {
        const { court, exact } = chiffreCourt(n)
        const unite = n > 1 ? pluriel : singulier
        return (
          <React.Fragment key={`${singulier}-${i}`}>
            {i > 0 && <span aria-hidden="true"> · </span>}
            <span aria-hidden="true">{`${court} ${unite}`}</span>
            <span className="sr-only">{`${exact} ${unite}${i < compteurs.length - 1 ? ',' : ''}`}</span>
          </React.Fragment>
        )
      })}
    </>
  )
}

/**
 * L'état du menu d'un hôte : ouvert ou fermé, et l'annonce de la fermeture (« Menu fermé, 2 filtres
 * actifs »), relue au moment de fermer, que la barre des pages de détail rend dans sa région
 * `aria-live`. ⛔ Jamais un store : l'état d'un menu est celui du composant qui le pose (§3 du
 * cadrage). Les accueils n'en rendent pas l'annonce (voir `BoutonMenu`).
 */
export function useEtatMenu(nbFiltres: number) {
  const [ouvert, setOuvert] = useState(false)
  const [annonce, setAnnonce] = useState('')
  const nbFiltresRef = useRef(nbFiltres)
  useEffect(() => {
    nbFiltresRef.current = nbFiltres
  }, [nbFiltres])
  const ouvrir = useCallback(() => setOuvert(true), [])
  const fermer = useCallback(() => {
    setOuvert(false)
    setAnnonce(`Menu fermé, ${annonceFiltresActifs(nbFiltresRef.current)}`)
  }, [])
  return { ouvert, setOuvert, ouvrir, fermer, annonce, setAnnonce }
}

/** Les deux apparences du bouton : dans la barre collante, ou dans l'en-tête d'un accueil. */
export type ApparenceBoutonMenu = 'barre' | 'entete'

export interface BoutonMenuProps {
  /** Le badge et le nom accessible. 0 : ni badge, ni nombre dans le nom. */
  nbFiltres: number
  ouvert: boolean
  onOuvrir: () => void
  /** L'`id` du dialogue : `aria-controls`, posé menu ouvert seulement. */
  idDialogue: string
  /** Les classes de placement, propres à l'hôte (la barre, la ligne 2 d'`AxeBanner`). */
  className: string
  apparence: ApparenceBoutonMenu
  dataTour?: AncreVisite
  testId?: string
}

/**
 * LE BOUTON « MENU » (story backlog-bandeau-7, D7-2) : celui de la barre et celui des deux
 * accueils. Il OUVRE seulement, jamais une bascule : le dialogue le couvre une fois ouvert.
 *
 * ⛔ Il ne porte pas de région `aria-live`. La barre des pages de détail a la sienne. Sur les
 * accueils, le bouton vit dans l'en-tête `AxeBanner`, et 28-4.3a (D5) y interdit toute annonce
 * côté territoire (des chiffres statiques annoncés comme s'ils changeaient) ; à la fermeture, le
 * focus revient au bouton, dont le nom dit déjà le nombre de filtres actifs.
 */
export const BoutonMenu = forwardRef<HTMLButtonElement, BoutonMenuProps>(function BoutonMenu(
  { nbFiltres, ouvert, onOuvrir, idDialogue, className, apparence, dataTour, testId = 'menu-page-trigger' },
  ref,
) {
  const enTete = apparence === 'entete'
  return (
    <button
      ref={ref}
      type="button"
      onClick={onOuvrir}
      aria-haspopup="dialog"
      aria-expanded={ouvert}
      aria-controls={ouvert ? idDialogue : undefined}
      aria-label={nomDeclencheurMenu(nbFiltres)}
      data-testid={testId}
      data-tour={dataTour}
      className={className}
    >
      <Menu size={enTete ? 20 : 18} strokeWidth={enTete ? 2 : 2.5} color="var(--color-accent-ink-site)" aria-hidden="true" />
      {enTete ? <span className="data-label-unified text-xs">Menu</span> : <span className="text-gradient">Menu</span>}
      {nbFiltres > 0 && (
        <span
          aria-hidden="true"
          data-testid={`${testId}-count`}
          className={
            enTete
              ? 'absolute top-0.5 right-0.5 h-[18px] min-w-[18px] rounded-full bg-(--color-accent) px-1 text-center text-xs font-bold leading-[18px] text-(--color-on-accent)'
              : 'ml-0.5 h-5 min-w-[20px] rounded-full bg-(--color-accent) px-1.5 text-center text-xs font-bold leading-5 text-(--color-on-accent)'
          }
        >
          {nbFiltres}
        </span>
      )}
    </button>
  )
})

export interface DialogueMenuProps {
  ouvert: boolean
  /** Le X, Escape, le retour d'Android et le passage à 1024 px ou plus l'appellent. */
  onFermer: () => void
  /** L'`id` du dialogue (`aria-controls` du bouton). */
  id: string
  titre: string
  surtitre?: string
  /** Les compteurs de l'entête, au format court (`CompteursMenu`). Absents : pas de ligne. */
  compteurs?: React.ReactNode
  icone?: LucideIcon
  etiquetteFermer: string
  /** Rend le titre focalisable (`EnteteFeuille`), cible d'une reprise de focus du contenu. */
  refTitre?: React.Ref<HTMLHeadingElement>
  /**
   * `'unique'` (défaut, pages de détail) : le dialogue porte LE seul défileur. `'contenu'` (les
   * accueils, D7-3) : le corps est borné et c'est le contenu qui défile, dans ses listes
   * virtualisées ; un défileur parent les déroulerait en entier.
   */
  defilement?: 'unique' | 'contenu'
  /** Le pied, qui reçoit la fermeture. Absent : pas de pied (l'accueil territoire, D7-5). */
  pied?: (fermer: () => void) => React.ReactNode
  /** Le retour du focus à la fermeture (`FocusLock`). Défaut : au déclencheur. */
  returnFocus?: boolean | (() => boolean)
  testId?: string
  children?: React.ReactNode
}

/**
 * LE DIALOGUE DU MENU (story backlog-bandeau-7, D7-1), extrait de `MenuPage` : un seul contrat de
 * modale plein écran pour les trois pages de détail et les deux accueils. Toujours rendu par
 * l'hôte ; il ne monte son portail que menu ouvert, mais ses gardes de fermeture vivent toujours.
 */
export function DialogueMenu({
  ouvert,
  onFermer,
  id,
  titre,
  surtitre,
  compteurs,
  icone,
  etiquetteFermer,
  refTitre,
  defilement = 'unique',
  pied,
  returnFocus = true,
  testId = 'menu-page',
  children,
}: DialogueMenuProps) {
  const idTitre = useId()
  const gabarit = useGabarit()
  const onFermerRef = useRef(onFermer)
  useEffect(() => {
    onFermerRef.current = onFermer
  }, [onFermer])
  const fermer = useCallback(() => onFermerRef.current(), [])

  // D3-13 : la forme positive (G11). ⛔ Le gabarit ne sert qu'à FERMER, jamais à rendre.
  useEffect(() => {
    if (ouvert && gabarit === 'large') onFermerRef.current()
  }, [ouvert, gabarit])

  // Les retours des écrans suivants, en pile : Escape de repli (Safari) ferme le plus haut.
  const retours = useRef<Array<() => void>>([])
  const inscrireRetour = useCallback<InscrireRetour>((retour) => {
    retours.current.push(retour)
    return () => {
      retours.current = retours.current.filter((r) => r !== retour)
    }
  }, [])

  // backlog-smartphone-15 (D2) : là où `CloseWatcher` existe, il ferme le menu sur Escape et sur
  // le retour d'Android ; l'écouteur ne reste qu'en repli.
  // ⚠️ Sur `window`, pas sur `document` (story backlog-bandeau-7, D7-4) : un contenu qui replie
  // quelque chose sur Escape (le panneau des types de la `Sidebar`) écoute `document` et marque
  // l'événement (`preventDefault`) ; il doit passer AVANT. Deux écouteurs sur le même nœud se
  // départageraient par leur ordre d'inscription, et le menu, inscrit à l'ouverture, gagnerait.
  useFermetureFeuille(ouvert, fermer)
  useEffect(() => {
    if (!ouvert || closeWatcherDisponible()) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || e.defaultPrevented) return
      const dernier = retours.current[retours.current.length - 1]
      if (dernier) dernier()
      else fermer()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [ouvert, fermer])

  if (!ouvert || typeof document === 'undefined') return null
  return createPortal(
    <FocusLock returnFocus={typeof returnFocus === 'function' ? () => returnFocus() : returnFocus}>
      <div
        id={id}
        role="dialog"
        aria-modal="true"
        aria-labelledby={idTitre}
        data-testid={testId}
        /* Ancre de focus initial : le conteneur, pas la croix (docs/accessibility.md §3). */
        tabIndex={-1}
        data-autofocus
        /* `h-[100dvh]` : la barre d'URL rétractable du mobile. ⛔ Jamais `vh`. `border-0` (patron
           `FilterSheet`) : la bordure de `sidebar-overlay-solid` décalait d'1 px les écrans
           suivants, posés en `absolute inset-0` dans la boîte de rembourrage (mesuré en E2E). */
        className="fixed inset-0 z-50 flex h-[100dvh] flex-col border-0 sidebar-overlay-solid focus:outline-none"
      >
        <FeuilleEcranSuivant inscrireRetour={inscrireRetour}>
          <EnteteFeuille
            surtitre={surtitre}
            titre={titre}
            idTitre={idTitre}
            sousTitre={compteurs}
            icone={icone}
            etiquetteFermer={etiquetteFermer}
            onFermer={fermer}
            testIdFermer="menu-page-close"
            refTitre={refTitre}
          />
          {defilement === 'unique' ? (
            /* LE SEUL défileur : `overscroll-contain` tient lieu de verrou (D3-8). */
            <div
              data-testid="menu-page-defilement"
              className="flex min-h-0 flex-1 flex-col gap-5 overflow-y-auto overflow-x-hidden overscroll-contain px-4 py-4"
            >
              {children}
            </div>
          ) : (
            /* D7-3 : borné, sans défileur ; le contenu défile dans ses listes. */
            <div data-testid="menu-page-contenu" className="flex min-h-0 flex-1 flex-col overflow-hidden">
              {children}
            </div>
          )}
          {pied?.(fermer)}
        </FeuilleEcranSuivant>
      </div>
    </FocusLock>,
    document.body,
  )
}

export interface MenuPageProps {
  /** Le type de la page (« Commune », « Espèce », le rang du taxon) : surtitre du menu, rappel de la barre. */
  type: string
  /** Le nom de la page : titre du menu, rappel de la barre. */
  nom: string
  /** Les compteurs de l'entête du menu, au format court (`chiffreCourt`). Absents : pas de ligne. */
  compteurs?: React.ReactNode
  /** Le nombre de filtres actifs : badge du bouton et ligne sous la barre. Le même que le bouton « Filtres ». */
  nbFiltres: number
  /**
   * Efface les filtres depuis la ligne sous la barre. Absent : la ligne n'offre pas « Effacer » (vue
   * verrouillée, ou rien d'effaçable : l'année de début par défaut du tenant reste un filtre visible
   * que « Tout effacer » remet à sa valeur, T0 de la story).
   */
  onEffacer?: () => void
  /** Les blocs du menu, dans l'ordre (résumé des filtres, diffusion). Montés menu ouvert seulement. */
  blocs?: React.ReactNode
  /** Le sommaire, ses données comme celles de `SectionTOC`. */
  sommaire?: SommaireMenu
  /** Le pied, `FilterSheetFooter` en variante `menu`. Il reçoit la fermeture. */
  pied: (fermer: () => void) => React.ReactNode
  /** Change quand la composition de la page change : relance la recherche de la tête de page. */
  revision?: unknown
  /**
   * Ancre de visite guidée du bouton (story `backlog-visites-3-ancres`) : le territoire y pose
   * `territoire.filtres-feuille`, le bouton qui donne accès aux filtres sous 1024 px.
   */
  dataTour?: AncreVisite
}

export default function MenuPage({
  type,
  nom,
  compteurs,
  nbFiltres,
  onEffacer,
  blocs,
  sommaire,
  pied,
  revision,
  dataTour,
}: MenuPageProps) {
  const { ouvert, setOuvert, ouvrir, fermer, annonce, setAnnonce } = useEtatMenu(nbFiltres)
  const idMenu = useId()
  const teteHorsEcran = useTeteHorsEcran(revision)
  /** Vrai le temps d'un saut vers une section : le focus va à la section, pas au bouton. */
  const sautRef = useRef(false)
  const boutonMenuRef = useRef<HTMLButtonElement>(null)

  /**
   * Le choix d'une section (AC14, §3 du cadrage) : le menu se ferme, la page saute à la section et
   * le focus va sur son en-tête, sans revenir au bouton. Le saut part après le démontage du
   * dialogue : `FocusLock` ne retient plus rien.
   */
  const accordeon = sommaire?.accordeon
  const choisirSection = useCallback((section: string, actif: boolean) => {
    if (!actif) return
    sautRef.current = true
    setOuvert(false)
    // En accordéon actif (story `backlog-bandeau-4`), la section s'ouvre et l'accordéon met le focus
    // sur son titre (règle 2) ; sinon la page y saute. Aucune ancre dans la page (fiche en cours de
    // chargement) : le focus revient au bouton.
    requestAnimationFrame(() => {
      if (!allerALaSection(section, accordeon)) boutonMenuRef.current?.focus()
      sautRef.current = false
    })
  }, [accordeon, setOuvert])

  const observee = useSectionCouranteObservee()
  // D4-16 : en accordéon actif, la section courante est la section ouverte.
  const courante = couranteDuSommaire(accordeon, observee)
  /* La condition de `SectionTOC`, nommée de la même façon (AC13) : un seul prédicat. */
  const sommaireRendu = rendSommaire(sommaire)

  return (
    <>
      <div
        data-menu-page-barre
        data-testid="menu-page-barre"
        /* `sticky` sous l'encoche, sous les feuilles (`z-40` contre `z-50`) et au-dessus des cartes
           et de leur calque (`z-30`). `lg:hidden` : la bascule est en CSS (AC2). */
        className="sticky top-[env(safe-area-inset-top)] z-40 flex flex-col gap-1 rounded-2xl border border-field-border/50 sidebar-overlay-solid px-3 py-1.5 shadow-xl lg:hidden"
      >
        <div className="flex min-h-11 items-center gap-2">
          {/* AC4 : le rappel du type et du nom, une fois la tête sortie de l'écran. Jamais un titre :
              le `h1` reste celui de la tête. `invisible` le retire aussi de l'arbre d'accessibilité. */}
          <p
            data-testid="menu-page-rappel"
            className={`min-w-0 flex-1 truncate text-sm${teteHorsEcran ? '' : ' invisible'}`}
            title={`${type} : ${nom}`}
          >
            <span className="data-label-unified text-xs">{type}</span>{' '}
            <span className="font-bold text-gradient">{nom}</span>
          </p>
          <BoutonMenu
            ref={boutonMenuRef}
            nbFiltres={nbFiltres}
            ouvert={ouvert}
            onOuvrir={ouvrir}
            idDialogue={idMenu}
            apparence="barre"
            dataTour={dataTour}
            className="relative inline-flex min-h-11 shrink-0 items-center gap-2 rounded-xl border border-field-border/50 input-search-bg px-4 text-sm font-bold focus-visible:outline-2 focus-visible:outline-offset-1"
          />
        </div>
        {nbFiltres > 0 && (
          /* AC5 : jamais une rangée de pastilles à défilement horizontal, une ligne et deux gestes. */
          <div data-menu-page-ligne data-testid="menu-page-ligne" className="flex items-center gap-2 pb-1 text-xs">
            <button
              type="button"
              onClick={ouvrir}
              className="min-h-8 rounded-lg px-1 font-semibold text-(--color-accent-ink-site) underline-offset-2 hover:underline focus-visible:outline-2 focus-visible:outline-offset-1"
            >
              {libelleFiltresActifs(nbFiltres)}
            </button>
            {onEffacer && (
              <>
                <span aria-hidden="true">·</span>
                <button
                  type="button"
                  onClick={() => {
                    onEffacer()
                    setAnnonce('Filtres effacés')
                    // La ligne se démonte avec le dernier filtre : le focus reste sur le bouton Menu.
                    boutonMenuRef.current?.focus()
                  }}
                  data-testid="menu-page-effacer"
                  className="min-h-8 rounded-lg px-1 font-semibold text-(--color-accent-ink-site) underline-offset-2 hover:underline focus-visible:outline-2 focus-visible:outline-offset-1"
                >
                  Effacer
                </button>
              </>
            )}
          </div>
        )}
        <span aria-live="polite" className="sr-only">
          {annonce}
        </span>
      </div>

      <DialogueMenu
        ouvert={ouvert}
        onFermer={fermer}
        id={idMenu}
        surtitre={type}
        titre={nom || type}
        compteurs={compteurs}
        etiquetteFermer="Fermer le menu"
        pied={pied}
        returnFocus={() => !sautRef.current}
      >
        {blocs}
        {sommaireRendu && sommaire && (
          <section aria-labelledby={`${idMenu}-sommaire`} className="flex flex-col gap-1">
            <h3 id={`${idMenu}-sommaire`} className="data-label-unified text-xs">
              Sommaire
            </h3>
            <ListeSommaire
              sections={sommaire.sections}
              courante={courante}
              description={sommaire.dispositif.sommaire.description}
              onBasculer={sommaire.dispositif.sommaire.pilules ? sommaire.onBasculer : undefined}
              onChoisir={choisirSection}
              idBase={idMenu}
              {...brancherAccordeon(accordeon, courante)}
            />
          </section>
        )}
      </DialogueMenu>
    </>
  )
}
