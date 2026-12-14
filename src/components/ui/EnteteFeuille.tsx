// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * L'EN-TÊTE DE FEUILLE PLEIN ÉCRAN (story backlog-smartphone-2, D1).
 *
 * P5-1 (2026-10-07) : toute feuille plein écran, présente et future, commence par
 * l'en-tête du Sommaire, titre à gauche et X rond de 44 px à droite.
 *
 * ## La règle, pour le prochain développeur
 *
 * Une feuille plein écran rend `<EnteteFeuille>` en première rangée, avec un `etiquetteFermer`
 * qui dit CE QU'IL FERME (« Fermer le sommaire », jamais « Fermer » nu). Son niveau 2 (un écran
 * suivant dans la même feuille) rend la variante `retour` : « ← Retour » + titre, sans X, sortie
 * par Retour seul (P6-1). ⛔ Jamais un bouton « Fermer » en dégradé sur sa propre ligne, jamais
 * un titre répété par la carte du dessous. Garde : `src/lib/__tests__/enteteFeuilleCablage.test.ts`.
 *
 * Un X qui ne vit pas dans un en-tête de feuille (le menu Territoire, où il est l'accessoire de
 * l'en-tête de la carte « Territoires », D2) prend `BoutonFermerFeuille` : le même X, seul.
 *
 * ## Pourquoi la réserve haute de zone sûre est ICI (D3)
 *
 * L'en-tête est toujours le haut de la feuille : c'est lui qui passerait sous la barre d'état
 * d'un iPhone à encoche (`viewportFit: 'cover'`, 28-1.6). La réserve est donc posée sur sa
 * rangée (`env(safe-area-inset-top)` ajouté au `0.75rem` d'origine), et ⛔ JAMAIS en plus sur la
 * racine de la feuille : la poser aux deux endroits la compterait deux fois
 * (`zonesSures.28-1-6.test.ts` l'assure pour les deux feuilles de `/especes`).
 *
 * Les classes sont celles de l'en-tête du Sommaire (`SectionTOC`, 28-3.2), qui en était la
 * première copie, et de `FilterSheet`, qui en était la seconde : elles vivent maintenant ici et
 * nulle part ailleurs. ⛔ Aucun seuil de gabarit importé : la feuille appartient à son appelant,
 * qui décide seul de la monter (`gabaritsCablage.test.ts`, G10).
 *
 * ## La peinture du sommaire (story backlog-sommaire-3a)
 *
 * `peinture="sommaire"` remplace les noirs de l'en-tête (filet, fond du X), le dégradé du titre et
 * l'encre codée des icônes par les classes `.sommaire-*` de `globals.css`, qui lisent les deux
 * jetons du sommaire. Seul `SectionTOC` la passe : les autres feuilles gardent leur peinture,
 * aucune ne bouge (garde `SectionTOCCouleurs.test.tsx`).
 */
import React from 'react'
import { ChevronLeft, X, type LucideIcon } from 'lucide-react'

type NiveauTitre = 2 | 3 | 4

/** Peinture de l'en-tête : celle de toutes les feuilles, ou celle du sommaire (story backlog-sommaire-3a). */
export type PeintureEntete = 'defaut' | 'sommaire'

/** La rangée : filet bas, réserve haute de zone sûre (D3), `py-3` d'origine en bas. */
const RANGEE =
  'flex shrink-0 items-center gap-2 border-b px-4 pb-3 pt-[calc(0.75rem_+_env(safe-area-inset-top))]'

/** Couleur du filet bas, selon la peinture. */
const FILET: Record<PeintureEntete, string> = { defaut: 'border-black/10', sommaire: 'sommaire-separateur' }

/** Anneau de focus du titre quand il est une cible de reprise de focus (`refTitre`). */
const FOCUS_TITRE =
  'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-(--color-primary)'

interface PropsCommunes {
  titre: string
  /** Niveau du titre. Défaut 2. */
  niveauTitre?: NiveauTitre
}

export interface EnteteFeuilleFermerProps extends PropsCommunes {
  variante?: 'fermer'
  /** Icône décorative à gauche du titre (20 px, encre du thème). */
  icone?: LucideIcon
  /**
   * Une ligne sous le titre, tronquée. Un nœud est admis pour des chiffres au format court doublés
   * de leur forme exacte en `sr-only` (le menu de la page, story backlog-bandeau-3, AC9).
   */
  sousTitre?: React.ReactNode
  /**
   * Une ligne courte AU-DESSUS du titre (le type de la page : « Commune », « Espèce »), au style du
   * surtitre de la tête de page (`data-label-unified`). Absent : rien ne change (story
   * backlog-bandeau-3, AC9).
   */
  surtitre?: string
  /**
   * Identifiants du titre et du sous-titre, pour une feuille qui se nomme par son en-tête
   * (`aria-labelledby`, backlog-smartphone-3 D3) : le nom accessible est alors le texte visible.
   */
  idTitre?: string
  idSousTitre?: string
  /** Nom accessible du X : ce qu'il ferme (D6). */
  etiquetteFermer: string
  onFermer: () => void
  testIdFermer?: string
  /** Défaut `'defaut'`. `'sommaire'` : les jetons du sommaire (story backlog-sommaire-3a). */
  peinture?: PeintureEntete
  /**
   * Rend le titre focalisable par programme (`tabIndex={-1}`, anneau `focus-visible`) : cible
   * d'une reprise de focus quand le contrôle activé quitte le DOM (D4, `Zone5Especes`).
   */
  refTitre?: React.Ref<HTMLHeadingElement>
}

export interface EnteteFeuilleRetourProps extends PropsCommunes {
  variante: 'retour'
  onRetour: () => void
  /** Id du titre, pour un écran suivant nommé par son en-tête (`FeuilleEcranSuivant`). */
  idTitre?: string
}

export type EnteteFeuilleProps = EnteteFeuilleFermerProps | EnteteFeuilleRetourProps

/**
 * Le X rond du modèle, seul : 44 × 44, fond `bg-black/5`, glyphe à l'encre du thème. Peint
 * `sommaire` : fond teinté et glyphe à l'accent du sommaire, anneau de focus compris (`.sommaire-fermer`).
 */
export function BoutonFermerFeuille({
  etiquette,
  onClick,
  testId,
  peinture = 'defaut',
}: {
  etiquette: string
  onClick: () => void
  testId?: string
  peinture?: PeintureEntete
}) {
  const sommaire = peinture === 'sommaire'
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={etiquette}
      data-testid={testId}
      /* Marqueur des visites guidées : « ce bouton ferme la feuille » (src/lib/visites/cible.ts). */
      data-tour-fermer=""
      /* Cible tactile ≥ 44 px (R4 de 28-1.6). */
      className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-full transition-colors focus-visible:outline-2 focus-visible:outline-offset-1 ${
        sommaire ? 'sommaire-fermer' : 'bg-black/5 hover:bg-black/10'
      }`}
    >
      {sommaire ? (
        <X size={20} strokeWidth={2.5} className="sommaire-icone" aria-hidden="true" />
      ) : (
        <X size={20} strokeWidth={2.5} color="var(--color-accent-ink-site)" aria-hidden="true" />
      )}
    </button>
  )
}

export default function EnteteFeuille(props: EnteteFeuilleProps) {
  const Titre = `h${props.niveauTitre ?? 2}` as 'h2'

  if (props.variante === 'retour') {
    return (
      <div className={`${RANGEE} ${FILET.defaut}`}>
        {/* Bord gauche à 16 px (celui de la rangée), jamais moins : sous 20 px, le toucher
            tombe dans la bande du geste « page précédente » d'iOS (backlog-smartphone-4, AC8 g,
            P4-2). Un `-ml-2` le mettait à 8 px. */}
        <button
          type="button"
          onClick={props.onRetour}
          data-tour-fermer=""
          className="flex min-h-11 shrink-0 items-center gap-1 rounded-full px-2 text-sm font-medium transition-colors hover:bg-black/5 focus-visible:outline-2 focus-visible:outline-offset-1"
          style={{ color: 'var(--color-accent-ink-site)' }}
        >
          <ChevronLeft size={20} strokeWidth={2.5} aria-hidden="true" />
          Retour
        </button>
        <Titre id={props.idTitre} className="min-w-0 text-lg font-bold">
          <span className="block truncate text-gradient">{props.titre}</span>
        </Titre>
      </div>
    )
  }

  const { titre, icone: Icone, sousTitre, surtitre, idTitre, idSousTitre, etiquetteFermer, onFermer, testIdFermer, refTitre } = props
  const peinture = props.peinture ?? 'defaut'
  const sommaire = peinture === 'sommaire'
  const focalisable = refTitre !== undefined

  const elementTitre = (
    <Titre
      ref={refTitre}
      id={idTitre}
      tabIndex={focalisable ? -1 : undefined}
      className={`flex min-w-0 items-center gap-2 text-lg font-bold${focalisable ? ` ${FOCUS_TITRE}` : ''}`}
    >
      {Icone &&
        (sommaire ? (
          <Icone size={20} aria-hidden="true" className="shrink-0 sommaire-icone" />
        ) : (
          <Icone size={20} color="var(--color-accent-ink-site)" aria-hidden="true" className="shrink-0" />
        ))}
      {/* Sommaire : couleur unie, l'extrémité accent du dégradé ne tiendrait pas 4,5:1 sur le panneau. */}
      <span className={`truncate ${sommaire ? 'sommaire-titre' : 'text-gradient'}`}>{titre}</span>
    </Titre>
  )

  return (
    <div className={`${RANGEE} ${FILET[peinture]} justify-between`}>
      {sousTitre || surtitre ? (
        <div className="min-w-0">
          {surtitre && <p className="data-label-unified truncate text-xs">{surtitre}</p>}
          {elementTitre}
          {sousTitre && <p id={idSousTitre} className="truncate text-xs text-gray-600">{sousTitre}</p>}
        </div>
      ) : (
        elementTitre
      )}
      <BoutonFermerFeuille etiquette={etiquetteFermer} onClick={onFermer} testId={testIdFermer} peinture={peinture} />
    </div>
  )
}
