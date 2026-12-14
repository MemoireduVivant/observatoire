// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

'use client'

/**
 * LE GROUPE D'UNE PAGE EN MODE « TITRES DANS LA PAGE » ET SON EN-TÊTE (story
 * `backlog-sommaire-13a-titres-dans-la-page-rendu`, AC3 à AC7, AC10, AC12, AC20). Partagé par le
 * territoire et les fiches : il ne lit aucun store. L'hôte lui donne les pilules (`pilulesDuGroupe`,
 * story 12), les libellés (`libellesDesGroupes`) et deux rappels : la bascule d'une pilule (celle du
 * chipset) et « Tout effacer » (`masquerStats` du store du monde, story 11a).
 *
 * - Une section est un `<section aria-labelledby>` titré par un `h2` en texte brut, sans cadre, à
 *   l'encre du site de sa couleur (`JETONS_COULEUR_SECTION[…].encreSite`) ; couleur absente : l'encre
 *   d'accent du site, jamais matérialisée en donnée. Un trait décoratif de 32 px dessous.
 * - Un groupe sans titre n'est PAS un `<section>` : sa rangée de pilules, son « Tout effacer », et un
 *   `h2` masqué « Autres statistiques » quand il suit une section (sinon ses blocs paraîtraient
 *   appartenir à la section précédente).
 * - ⛔ Aucun défilement automatique, aucun `aria-live` : après « Tout effacer », le focus va sur la
 *   première pilule du groupe (le bouton disparaît), sinon sur le titre, jamais sur `<body>`.
 * - `data-section-entete` porte l'`id` du groupe : il se lit par `getAttribute`, jamais par un
 *   sélecteur construit (un `id` de racine peut contenir un point : `racine:fiche.kpi`).
 *
 * Plan des titres (AC13) : le contenu d'une section est rendu sous `NiveauTitreProvider` à 3 (les
 * blocs titrés par `TitreBloc` passent sous le `h2` de la section) ; un groupe sans titre ne le pose
 * pas (niveau 2, le défaut).
 *
 * Rythme : 48 px au-dessus d'un titre visible, écart de la pile COMPLÉTÉ (jamais ajouté) ; 16 px
 * entre l'en-tête et la grille. jsdom ne le mesure pas : E2E `e2e/preview/` et gate visuel.
 *
 * Cas vides (story `backlog-sommaire-13b`, AC3, AC4) : `vide` vient de `etatVideDuGroupe`, jamais
 * d'un calcul local. `'masquable'` pose `data-groupe-masquable`, que lit la règle CSS de
 * `globals.css` (le groupe disparaît, titre et pilules compris, si aucun bloc de sa grille ne rend) ;
 * `'toutEteint'` ajoute la ligne « Aucune statistique affichée », sans consigne. Un groupe `'absent'`
 * n'est pas monté : c'est l'hôte qui ne le rend pas.
 *
 * Accordéon (story `backlog-bandeau-4-accordeon-sections`, disposition `lateral`) : avec `accordeon`,
 * une section est une RÉGION (`id="accordeon-<id>"`, visée par l'`aria-controls` du sommaire),
 * `hidden` quand elle est fermée, jamais masquée par la règle CSS du cas 2 (la section ouverte montre
 * son état vide, règle 5), et terminée par « Précédente » et « Suivante » (règle 7). L'hôte ne monte
 * pas une section jamais ouverte ; un groupe de racine n'a jamais de mode accordéon.
 */

import React, { useId, useRef } from 'react'
import { JETONS_COULEUR_SECTION, type BlocSection } from '@/lib/layoutConfig'
import type { PilulesDansLaPage } from '@/lib/layoutMonde'
import type { PiluleSommaire } from '@/lib/charts/composerAffichage'
import type { EtatVideGroupe } from '@/lib/charts/etatVideGroupe'
import type { LibellesGroupe } from '@/lib/charts/libellesGroupes'
import { annonceStatsAffichees } from '@/components/filters/ChipsetSections'
import PilulesSection from './PilulesSection'
import { NIVEAU_TITRE_DANS_UNE_SECTION, NiveauTitreProvider } from '@/contexts/NiveauTitreContext'
import type { VoisinSection } from '@/hooks/useAccordeonSections'

/** L'encre par défaut d'un titre de section : celle de l'accent du site (« hérite »). */
const ENCRE_PAR_DEFAUT = JETONS_COULEUR_SECTION.accent.encreSite

/**
 * L'anneau de focus des pilules dans la page (story 13a, AC6 ; story `backlog-sommaire-17`, D17-4) :
 * l'encre d'accent du site (3:1 sur le fond de la page). Jamais `--color-toc-accent`, le repli de la
 * pilule : le badge du sommaire ne mesure pas le fond de la page. Le texte et le fond de la pilule ne
 * dépendent plus de l'hôte (dégradé ou gris des statistiques non affichées).
 */
const PILULES_DANS_LA_PAGE = {
  '--pilule-accent': 'var(--color-accent-ink-site)',
} as React.CSSProperties

export interface GroupePageProps {
  /** L'`id` stable du groupe (noyau de composition) : `section.id`, `racine:<clé>` ou `racine:fin`. */
  id: string
  section: BlocSection | null
  libelles: LibellesGroupe
  pilules: readonly PiluleSommaire[]
  onBasculer: (cle: string) => void
  /** Reçoit les clés des pilules du groupe, dans leur ordre ; un seul appel par clic. */
  onToutEffacer: (cles: readonly string[]) => void
  /** Le cas vide du groupe (`etatVideDuGroupe`) ; `'absent'` ne se rend pas. Défaut : gardé. */
  vide?: Exclude<EtatVideGroupe, 'absent'>
  /** La grille du groupe. */
  children?: React.ReactNode
  /** Le mode accordéon d'une section (`lateral`, accordéon actif) ; absent ailleurs. */
  accordeon?: AccordeonGroupe
  /**
   * Où vit la rangée de pilules (`pilulesDansLaPage` du hook de composition, correctif D-S37) :
   * `'sousLeSeuil'` en `lateral`, où l'arbre du bandeau latéral les porte à partir de 1024 px.
   * Défaut : partout.
   */
  pilulesDansLaPage?: PilulesDansLaPage
}

/** Ce qu'une section reçoit de l'accordéon de sa page (story `backlog-bandeau-4`). */
export interface AccordeonGroupe {
  /** Ouverte (ou export en cours) ; sinon `hidden`. */
  visible: boolean
  precedente: VoisinSection | null
  suivante: VoisinSection | null
  /** Ouvre une autre section (geste du visiteur). */
  onOuvrir: (id: string) => void
  /** « Retirer les filtres » de l'état vide (règle 5) ; absent sans filtre actif ou sous `?lock=1`. */
  onRetirerFiltres?: () => void
  /** La page dit déjà le vide ailleurs (repli de la fiche) : pas de ligne « Aucune donnée ». Défaut : vrai. */
  etatVide?: boolean
}

/** La ligne du cas 3 : un constat, jamais une consigne (story 13b, AC4). */
export const LIGNE_AUCUNE_STATISTIQUE = 'Aucune statistique affichée'
/**
 * La ligne du cas 3 dans une section d'accordéon (règle 9) : la section est ouverte exprès, la
 * page dit où rallumer une statistique.
 */
export const LIGNE_AUCUNE_STATISTIQUE_ACCORDEON = 'Aucune statistique affichée dans cette section. Activez-en une depuis le sommaire.'
/** L'état vide d'une section ouverte dont aucun bloc ne rend (règle 5). Caché par CSS sinon. */
export const LIGNE_SECTION_VIDE = 'Aucune donnée à afficher dans cette section.'

/**
 * Les deux boutons du pied de section (story `backlog-sommaire-17`, D-S35, D17-7) : 44 px à toutes
 * les largeurs, anneau de focus à l'encre d'accent du site (sans lui, `currentColor` : blanc sur
 * blanc pour « Suivante »). « Suivante » est pleine à l'accent, texte `--color-on-accent` ;
 * « Précédente » en contour de 2 px à l'encre d'accent, texte à l'encre de la page (à l'accent, il
 * tomberait sous 4,5:1). Jamais une opacité au survol : elle baisserait le contraste du texte.
 */
const BOUTON_PIED =
  'min-h-11 rounded-full px-4 text-sm font-semibold focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-(--color-accent-ink-site)'

/** Nom accessible du bouton « Suivante » (règle 7) : le texte visible, puis le compte en clair. */
export function nomSectionSuivante(v: VoisinSection): string {
  return `Suivante : ${v.titre} (${v.n}), ${annonceStatsAffichees(v.n)}`
}

export function GroupePage({ id, section, libelles, pilules, onBasculer, onToutEffacer, vide = 'garde', children, accordeon, pilulesDansLaPage = 'partout' }: GroupePageProps) {
  // Préfixé par useId : un monde peut être monté deux fois (précédent `ChipsetSections`), et l'id
  // du titre ne doit jamais être celui d'une ancre.
  const titreId = `${useId()}-${id}-titre`
  const titreRef = useRef<HTMLHeadingElement>(null)
  const rangeeRef = useRef<HTMLDivElement>(null)

  const encre = section?.style?.couleur ? JETONS_COULEUR_SECTION[section.style.couleur].encreSite : ENCRE_PAR_DEFAUT
  const affichees = pilules.filter((p) => p.active).length

  const toutEffacer = () => {
    onToutEffacer(pilules.map((p) => p.cle))
    // Les pilules restent montées (clé React = clé de stat) : le focus les rejoint tout de suite.
    const premiere = rangeeRef.current?.querySelector<HTMLElement>('[data-testid="sommaire-pilule"]')
    ;(premiere ?? titreRef.current)?.focus()
  }

  const entete = (
    <div data-section-entete={id} className="flex flex-col">
      {libelles.titre !== null && (
        <>
          <h2 ref={titreRef} id={titreId} tabIndex={-1} className="text-2xl font-bold break-words focus:outline-none" style={{ color: `var(${encre})` }}>
            {libelles.titre}
          </h2>
          <span data-trait-section aria-hidden="true" className="mt-2 block h-[3px] w-8 rounded-full" style={{ backgroundColor: `var(${encre})` }} />
          {section?.description && (
            <p data-description-section className="mt-3 max-w-[65ch] text-sm text-gray-600">
              {section.description}
            </p>
          )}
        </>
      )}
      {libelles.titreMasque !== null && (
        <h2 ref={titreRef} id={titreId} tabIndex={-1} className="sr-only">
          {libelles.titreMasque}
        </h2>
      )}
      {pilules.length > 0 && (
        // `lg:hidden` : `display: none`, hors de l'arbre d'accessibilité ; l'arbre du bandeau latéral
        // porte les pilules et le « Tout effacer » de la section à partir de 1024 px.
        <div
          ref={rangeeRef}
          data-pilules-page
          data-print-hide
          className={`mt-3 flex flex-wrap items-center gap-2${pilulesDansLaPage === 'sousLeSeuil' ? ' lg:hidden' : ''}`}
          style={PILULES_DANS_LA_PAGE}
        >
          <PilulesSection
            titre={libelles.titre ?? libelles.nomRangee}
            nom={`${libelles.nomRangee}, ${annonceStatsAffichees(affichees)}`}
            pilules={pilules}
            onBasculer={onBasculer}
            className="flex flex-wrap gap-2"
          />
          {affichees > 0 && (
            <button
              type="button"
              aria-label={libelles.nomToutEffacer}
              onClick={toutEffacer}
              className="min-h-11 rounded-full px-3 text-xs font-semibold text-gray-600 underline underline-offset-2 focus-visible:outline-2 focus-visible:outline-offset-1"
            >
              Tout effacer
            </button>
          )}
        </div>
      )}
    </div>
  )

  // `undefined` : React n'émet aucun attribut.
  const masquable = vide === 'masquable' ? '' : undefined
  if (section === null) {
    return (
      <div data-groupe-page={id} data-groupe-masquable={masquable} className="flex flex-col gap-4">
        {entete}
        {children}
      </div>
    )
  }
  if (accordeon) {
    // La section ouverte n'est jamais masquée par le cas 2 : elle montre son état vide (règle 5).
    return (
      <section
        id={`accordeon-${section.id}`}
        data-groupe-page={id}
        data-accordeon-section=""
        hidden={!accordeon.visible}
        aria-labelledby={titreId}
        className="flex flex-col gap-4 mt-[calc(3rem_-_var(--spacing-espace-cadre))]"
      >
        {entete}
        {vide === 'toutEteint' ? (
          <p data-ligne-aucune-statistique className="text-sm text-gray-600">
            {LIGNE_AUCUNE_STATISTIQUE_ACCORDEON}
          </p>
        ) : accordeon.etatVide === false ? null : (
          <div data-ligne-section-vide className="flex flex-wrap items-center gap-3 text-sm text-gray-600">
            <p>{LIGNE_SECTION_VIDE}</p>
            {accordeon.onRetirerFiltres && (
              <button
                type="button"
                onClick={accordeon.onRetirerFiltres}
                className="min-h-11 rounded-full px-3 text-sm font-semibold underline underline-offset-2 focus-visible:outline-2 focus-visible:outline-offset-1"
              >
                Retirer les filtres
              </button>
            )}
          </div>
        )}
        <NiveauTitreProvider value={NIVEAU_TITRE_DANS_UNE_SECTION}>{children}</NiveauTitreProvider>
        {(accordeon.precedente || accordeon.suivante) && (
          <div data-pied-section data-print-hide className="flex flex-wrap items-center justify-between gap-3 pt-2">
            {accordeon.precedente ? (
              <button
                type="button"
                onClick={() => accordeon.onOuvrir(accordeon.precedente!.id)}
                aria-label={`Section précédente : ${accordeon.precedente.titre}`}
                className={`${BOUTON_PIED} border-2 border-(--color-accent-ink-site)`}
              >
                ‹ Précédente
              </button>
            ) : <span />}
            {accordeon.suivante && (
              <button
                type="button"
                onClick={() => accordeon.onOuvrir(accordeon.suivante!.id)}
                className={`${BOUTON_PIED} text-(--color-on-accent) transition-shadow hover:shadow-md`}
                style={{ backgroundColor: 'var(--color-accent)' }}
              >
                {/* Le nom accessible commence par le texte visible (WCAG 2.5.3), le compte en clair suit. */}
                Suivante : {accordeon.suivante.titre} ({accordeon.suivante.n})
                <span className="sr-only">, {annonceStatsAffichees(accordeon.suivante.n)}</span>
              </button>
            )}
          </div>
        )}
      </section>
    )
  }
  return (
    <section data-groupe-page={id} data-groupe-masquable={masquable} aria-labelledby={titreId} className="flex flex-col gap-4 mt-[calc(3rem_-_var(--spacing-espace-cadre))]">
      {entete}
      {vide === 'toutEteint' && (
        <p data-ligne-aucune-statistique className="text-sm text-gray-600">
          {LIGNE_AUCUNE_STATISTIQUE}
        </p>
      )}
      <NiveauTitreProvider value={NIVEAU_TITRE_DANS_UNE_SECTION}>{children}</NiveauTitreProvider>
    </section>
  )
}

/**
 * Les deux lignes de l'accordéon en tête de la zone (story `backlog-bandeau-4`) : le changement de
 * section à l'arrivée (règle 6, `role="status"`) et la ligne vue seulement à l'impression (D4-12).
 */
export function LignesAccordeon({ changement, impression }: { changement: string | null; impression: string | null }) {
  return (
    <>
      {/* La région `role="status"` existe toujours, vide par défaut : une région montée avec son
          texte n'est pas annoncée de façon fiable. Vide, elle ne prend aucune hauteur. */}
      <p role="status" data-ligne-changement-section data-print-hide className="text-sm text-gray-600 empty:hidden">
        {changement ?? ''}
      </p>
      {impression !== null && (
        <p data-ligne-impression className="hidden print:block text-sm">
          {impression}
        </p>
      )}
    </>
  )
}
