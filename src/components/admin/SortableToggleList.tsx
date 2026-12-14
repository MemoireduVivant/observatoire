// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

'use client'

import { useState, useId, useSyncExternalStore, type CSSProperties, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import type { StatInfoOverride, StatInfoWorld } from '@/lib/statInfoTypes'
import { resolveStatInfo } from '@/lib/statInfoResolver'
import {
  DndContext,
  closestCenter,
  closestCorners,
  KeyboardSensor,
  PointerSensor,
  useSensor,
  useSensors,
  DragOverlay,
  useDroppable,
  type Announcements,
  type DragEndEvent,
  type DragStartEvent,
  type KeyboardCoordinateGetter,
  type Over,
  type ScreenReaderInstructions,
  type UniqueIdentifier,
} from '@dnd-kit/core'
import {
  SortableContext,
  verticalListSortingStrategy,
  useSortable,
  arrayMove,
  sortableKeyboardCoordinates,
} from '@dnd-kit/sortable'
import { CSS } from '@dnd-kit/utilities'
import {
  GripVertical,
  ChevronRight,
  ArrowUpDown,
  Eye,
  Info,
  type LucideIcon,
} from 'lucide-react'
import { estLigneKpi, KPI_PLACEMENTS, type KpiPlacement } from '@/lib/kpiPlacement'
import { STAT_ICON_REGISTRY } from '@/lib/statIconRegistry'
import type { FicheContext } from '@/lib/fiches/types'
// Story backlog-admin-parite-personnaliser-axes : deux prédicats de REGISTRE (purs,
// client-safe) — `ficheVisuIsEditorial` retire tout contrôle d'information aux 4 blocs
// éditoriaux (D6), `FICHE_PROMOTED_KEYS` identifie les clés vivant dans les deux mondes (D8).
// `ficheVisuDecorable` (story icône/titre) : la décoration n'est éditable que là où un rendu
// public la lit — sinon l'écran persiste une valeur que personne n'affiche.
import { ficheVisuIsEditorial, ficheVisuDecorable, FICHE_PROMOTED_KEYS } from '@/lib/fiches/registry'
import { defautVisibiliteFromContexts, type Disponibilite, type DefautVisibilite } from '@/lib/visu/toggleableVisu'
import { TAXON_RANGS_SUPRA, RANG_LIBELLE, type RangSeuilSens, type TaxonRangSupra } from '@/lib/taxonRang'
import { AdminNotice } from './AdminNotice'
import { BadgeEnConstruction } from './EnConstruction'
import { STYLE_INTERRUPTEUR_ACTIF, STYLE_INTERRUPTEUR_DEFAUT, TEINTE_INTERRUPTEUR_INACTIF } from './kit/teintes'

export interface SortableItem {
  key: string
  label: string
  enabled: boolean
  /** Visibilité par défaut TERRITOIRE (booléen plat). Path fiche → `visibleByDefaultCtx`. */
  visible_by_default?: boolean
  order: number
  icone?: string
  titre_alt?: string
  /**
   * Colonnes de Listes rouges du tableau patrimonial (story backlog-liste-patrimoniale-colonnes-lr),
   * territoire, item `listePatrimoniale` seul. Le composant ne le lit pas : il est édité par un
   * réglage d'item (`reglagesItem`) fourni par la page, et voyage avec l'item jusqu'au lot.
   */
  colonnes_lr?: string[]
  defaultIconKey?: string
  defaultTitle?: string
  // Story 16-4 (path fiche uniquement) : capability STATIQUE (badge + verrou) +
  // disponibilité RÉSOLUE (sélecteur 3-états). Absent côté territoire → contrôle non rendu.
  availableContexts?: FicheContext[]
  disponibilite?: Disponibilite
  /**
   * Visibilité par défaut PAR CONTEXTE (story 18-22, path FICHE uniquement) — enum
   * `DefautVisibilite`. Rendue en toggles Esp/Tax quand `showDisponibilite`. Le territoire
   * (`showDisponibilite=false`) garde son toggle booléen `visible_by_default` (ISO).
   */
  visibleByDefaultCtx?: DefautVisibilite
  /**
   * Seuil de rang RÉSOLU (story backlog-fiche-admin-seuil-rang-visu, path FICHE taxon-capable
   * uniquement) — override admin `visu_config.min_rang[key]` SINON défaut métier registry.
   * `undefined` ⇒ « Tous rangs » (aucun seuil, visible partout). Rendu en dropdown `dès:/jusqu'à:`.
   */
  minRang?: TaxonRangSupra
  /** Sens du seuil (story seuil-rang). `undefined`/`'haut'` ⇒ du haut jusqu'au seuil inclus. */
  minRangSens?: RangSeuilSens
  /**
   * Section éditoriale (backlog-filtres-territoire-sections-avancees) — `'default'` |
   * `'avance'`. N'a d'effet que lorsque `Props.sections` est fourni (mode 2 conteneurs) ;
   * absent/ignoré dans le rendu à une seule liste (autres surfaces, non-régression).
   * Absent ⇒ `'default'` (statu quo strict, même doctrine que le résolveur territoire).
   */
  section?: 'default' | 'avance'
  /**
   * Ce qui retire ce graphique d'une fiche taxon quel que soit le réglage (story
   * `backlog-admin-31`, AC2) : la phrase de `CONDITIONS_DONNEES` (`src/lib/fiches/conditionsDonnees.ts`),
   * posée par le mapping fiche de `StatistiquesPanel`. Rendue sous la ligne, sans ouvrir
   * « Personnaliser », seulement si la visu est disponible sur Taxon. Ce composant ne la compose
   * jamais : il affiche ce que la table dit, pour que l'écran et la fiche ne puissent pas diverger.
   */
  conditionDonnees?: string
  /**
   * Story `backlog-territoires-5-registre-admin-chevron` (D5-3, AC4) : l'élément ne peut pas être
   * allumé (un type de territoire qui n'est pas proposable). Un élément déjà allumé reste
   * éteignable ; une fois éteint, son interrupteur est inactif. Absent : aucun verrou (autres écrans).
   */
  activationBloquee?: boolean
  /** Phrase d'état sous la ligne (même place que `conditionDonnees`), décrite par l'interrupteur. Absente : rien. */
  noteEtat?: string
  /** Badge « En construction » après le titre, décrit par l'interrupteur (`EnConstruction.tsx`). */
  enConstruction?: boolean
}

/** Identifiants stables des deux conteneurs `useDroppable`/`SortableContext`. */
const SECTION_CONTAINER_ID = { default: 'section-default', avance: 'section-avance' } as const
type SectionKey = 'default' | 'avance'

function sectionOf(item: SortableItem): SectionKey {
  return item.section === 'avance' ? 'avance' : 'default'
}

/**
 * Réindexe `order` séparément dans chaque section, 0..n-1, en préservant l'ordre relatif
 * fourni. Miroir local de `reindexFilterItemsBySection` (`src/lib/filterConfig.ts`) —
 * dupliqué à dessein : ce composant est générique (stats/visus/3 surfaces filtres,
 * décision 8) et ne doit pas dépendre d'une lib de domaine filtres.
 *
 * @internal export pour tests (mode 2 sections, backlog-filtres-territoire-sections-avancees).
 */
export function reindexBySection(items: SortableItem[]): SortableItem[] {
  const defaut = items.filter((i) => sectionOf(i) === 'default')
  const avance = items.filter((i) => sectionOf(i) === 'avance')
  return [
    ...defaut.map((item, i) => ({ ...item, order: i })),
    ...avance.map((item, i) => ({ ...item, order: i })),
  ]
}

/** Config du mode 2 sections (`Props.sections`) — absent ⇒ rendu à liste plate inchangé. */
export interface SortableSectionsConfig {
  labels: { default: string; avance: string }
  /** Texte d'invite affiché quand la section avancée est vide (cible de drop identifiée). */
  avanceEmptyHint: string
  /** Avertissement affiché quand la section par défaut devient vide (état signalé, pas empêché). */
  defaultEmptyWarning: string
}

// ─── Défaut visible PAR CONTEXTE (story 18-22) — toggles Esp/Tax sur le path fiche ───

/** Le contexte est-il « visible par défaut » dans l'enum courant ? */
function ctxDefautOn(value: DefautVisibilite | undefined, ctx: FicheContext): boolean {
  return value === 'both' || value === ctx
}

/** Bascule un contexte dans l'enum `DefautVisibilite` (réduction via `defautVisibiliteFromContexts`). */
function toggleCtxDefaut(value: DefautVisibilite | undefined, ctx: FicheContext, on: boolean): DefautVisibilite {
  const set = new Set<FicheContext>(
    value === 'both' ? ['espece', 'taxon'] : value === 'espece' || value === 'taxon' ? [value] : [],
  )
  if (on) set.add(ctx)
  else set.delete(ctx)
  return defautVisibiliteFromContexts(set)
}

/** Le contexte est-il dans la disponibilité résolue (donc défaut-visible possible) ? */
function dispoAllowsCtx(dispo: Disponibilite | undefined, ctx: FicheContext): boolean {
  const d = dispo ?? 'both'
  return d === 'both' || d === ctx
}

const DEFAUT_CTX_OPTIONS: { value: FicheContext; label: string }[] = [
  { value: 'espece', label: 'Esp' },
  { value: 'taxon', label: 'Tax' },
]

// ─── Disponibilité fiche (story 16-4) — badge capability + sélecteur 3-états ───

const DISPO_OPTIONS: { value: Disponibilite; label: string }[] = [
  { value: 'espece', label: 'Espèce' },
  { value: 'taxon', label: 'Taxon' },
  { value: 'both', label: 'Les deux' },
]

/** Libellé du badge dérivé de la capability (le POSSIBLE, pas la policy courante). */
function disponibiliteBadgeLabel(caps: FicheContext[]): string {
  const e = caps.includes('espece')
  const t = caps.includes('taxon')
  if (e && t) return 'Espèce + Taxon'
  if (t) return 'Taxon'
  if (e) return 'Espèce'
  return '—'
}

/** Une valeur de disponibilité est-elle DANS la capability (cochable) ? */
function isDispoAllowed(value: Disponibilite, caps: FicheContext[]): boolean {
  if (value === 'both') return caps.includes('espece') && caps.includes('taxon')
  return caps.includes(value)
}

/** Libellé du verrou pour les options hors-capability (capability mono-contexte). */
function dispoLockLabel(caps: FicheContext[]): string {
  const e = caps.includes('espece')
  const t = caps.includes('taxon')
  if (t && !e) return 'Réservée aux taxons'
  if (e && !t) return 'Réservée aux espèces'
  return 'Hors capability'
}

// ─── Interrupteurs : le sens ne passe pas par la seule couleur (story backlog-admin-11) ───

type VarianteInterrupteur = 'activee' | 'defaut'

const STYLE_PISTE: Record<VarianteInterrupteur, CSSProperties> = {
  activee: STYLE_INTERRUPTEUR_ACTIF,
  defaut: STYLE_INTERRUPTEUR_DEFAUT,
}

/**
 * Piste et pastille d'un interrupteur de la liste, dessinées UNE fois : les lignes et la légende
 * rendent ce même visuel, la légende ne peut donc pas montrer une couleur que la piste n'a pas.
 * Couleurs du kit (`kit/teintes.ts`) : l'encre d'accent du tenant pour « Activée », celle du
 * primaire pour « Par défaut », jamais une couleur brute.
 * La colonne « Par défaut » porte un œil dans sa pastille : deux colonnes ne se distinguent pas
 * par la seule couleur. Décoratif : le nom accessible est sur la case à cocher.
 */
function VisuelInterrupteur({ variante, actif }: { variante: VarianteInterrupteur; actif: boolean }) {
  return (
    <span className="relative block w-8 h-4 shrink-0" aria-hidden="true">
      <span
        data-piste={variante}
        className={`absolute inset-0 rounded-full transition-colors ${actif ? '' : TEINTE_INTERRUPTEUR_INACTIF}`}
        style={actif ? STYLE_PISTE[variante] : undefined}
      />
      <span
        className={`absolute top-0.5 flex items-center justify-center w-3 h-3 rounded-full bg-white shadow transition-transform ${
          actif ? 'translate-x-4' : 'translate-x-0.5'
        }`}
      >
        {variante === 'defaut' && <Eye size={9} strokeWidth={2.5} className="text-(--admin-text-muted)" aria-hidden="true" />}
      </span>
    </span>
  )
}

/**
 * Gabarit invisible du bouton « Personnaliser » : il réserve sa largeur dans l'en-tête de
 * colonnes, et sur une ligne qui n'a pas le bouton, pour que « Par défaut » reste au-dessus de
 * sa colonne. Le texte passe par `::after` : il n'existe pas dans le DOM, ni pour un lecteur
 * d'écran ni pour une requête de test.
 */
function GabaritPersonnaliser() {
  return (
    <span
      aria-hidden="true"
      // `normal-case tracking-normal font-normal` : dans l'en-tête, la casse, l'espacement et la
      // graisse hérités élargiraient le gabarit (mesuré : 24 px de trop à 1440 px).
      className="invisible shrink-0 flex items-center gap-1 text-xs normal-case tracking-normal font-normal px-2 py-1 rounded border after:content-['Personnaliser']"
    >
      <span className="w-3.5 h-3.5" />
      <span className="order-last w-3.5 h-3.5" />
    </span>
  )
}

/**
 * Ligne d'en-tête : nomme les colonnes « Activée » et, s'il y a lieu, « Par défaut ». Visuelle
 * (`aria-hidden`) : chaque case dit déjà sa colonne dans son nom accessible.
 */
function EnTeteColonnes({ parDefaut, personnaliser }: { parDefaut: boolean; personnaliser: boolean }) {
  return (
    <div
      aria-hidden="true"
      data-testid="entete-colonnes"
      className="flex items-center gap-3 px-3 text-[10px] font-semibold uppercase tracking-wide text-(--admin-text-muted)"
    >
      {/* Largeur de la poignée de glisser-déposer. */}
      <span className="w-4 shrink-0" />
      <span className="w-8 shrink-0 whitespace-nowrap">Activée</span>
      <span className="flex-1" />
      {parDefaut && (
        <span className="shrink-0 flex items-center gap-1 whitespace-nowrap">
          <Eye size={11} aria-hidden="true" />
          Par défaut
        </span>
      )}
      {personnaliser && <GabaritPersonnaliser />}
    </div>
  )
}

/**
 * Légende des interrupteurs (story backlog-admin-11, AC7) : la forme et la couleur réelles de
 * chaque colonne, rendues par le même `VisuelInterrupteur` que les lignes.
 */
export function LegendeInterrupteurs({ parDefaut = false }: { parDefaut?: boolean }) {
  return (
    <div className="flex items-center gap-4 mt-2 text-xs text-(--admin-text-muted)">
      <span data-legende="activee" className="flex items-center gap-1.5">
        <VisuelInterrupteur variante="activee" actif />
        Activée
      </span>
      {parDefaut && (
        <span data-legende="defaut" className="flex items-center gap-1.5">
          <VisuelInterrupteur variante="defaut" actif />
          Visible par défaut
        </span>
      )}
    </div>
  )
}

export const ADMIN_ICON_WHITELIST = STAT_ICON_REGISTRY

/**
 * Un réglage PROPRE à un graphique, rendu dans son panneau « Personnaliser » (story
 * backlog-liste-patrimoniale-colonnes-lr). Il reçoit la ligne et de quoi la modifier : la valeur
 * voyage avec l'item, donc par le brouillon et le lot de la page. Le composant ne connaît aucune
 * clé : c'est la page qui associe un réglage à un graphique.
 */
export type ReglageItem = (item: SortableItem, modifier: (patch: Partial<SortableItem>) => void) => ReactNode

interface Props {
  items: SortableItem[]
  onChange: (items: SortableItem[]) => void
  showVisibleByDefault?: boolean
  showAccordion?: boolean
  /** Story 16-4 : rendre le badge capability + sélecteur disponibilité (path fiche). */
  showDisponibilite?: boolean
  /** Les explications de chaque graphique, telles que le brouillon de la page les porte. */
  infoOverrides?: Record<string, StatInfoOverride>
  /**
   * Les explications ENREGISTRÉES (la référence du brouillon). Elles décident des champs d'axe
   * affichés (`axesExplicationAffiches`) : lue sur le brouillon, la règle ferait disparaître les
   * champs d'axe au moment où l'admin les vide.
   */
  infoEnregistrees?: Record<string, StatInfoOverride>
  /**
   * Story backlog-admin-13b (AC2) : l'explication modifiée part dans le brouillon de la page, la
   * barre d'enregistrement l'écrit. Plus de bouton « Enregistrer les infos » dans le panneau.
   */
  onInfoChange?: (statKey: string, data: StatInfoOverride) => void
  /**
   * Story 19-17 : monde d'édition du contenu info. `territoire` (défaut) → panneau
   * complet (icône, titre, axes, Méthode, Intérêt). `fiche` → panneau réduit à
   * Méthode + Intérêt (AC6), placeholders résolus pour le monde fiche (défaut/fallback D4).
   */
  world?: StatInfoWorld
  /**
   * backlog-filtres-territoire-sections-avancees (décision 8) : active le mode 2
   * conteneurs empilés verticalement (« Filtres par défaut » / « Filtres avancés »),
   * lisant/écrivant `item.section`. **Absent ⇒ rendu actuel strictement inchangé**
   * (liste plate à un seul `SortableContext`) — non-régression de tous les autres
   * call-sites (stats, visus, `filters_config_arbre`/`filters_config_fiche`).
   */
  sections?: SortableSectionsConfig
  /**
   * Story `backlog-kpi-placement-3-admin-et-territoire` (AC1) — valeur STOCKÉE du placement du
   * bandeau KPI pour LE MONDE COURANT, et son call-back de changement.
   *
   * ⚠️ **Les deux vont ensemble** : sans `onKpiPlacementChange`, le groupe radio n'est pas rendu
   * du tout (plutôt que rendu inerte). Un contrôle qui bouge à l'écran et n'écrit jamais est le
   * mode de panne le plus coûteux d'un écran de réglage — il ressemble trait pour trait à un
   * écran qui marche.
   *
   * ⚠️ Le placement est passé BRUT (valeur stockée, `undefined` quand le tenant n'a jamais rien
   * réglé) et non résolu : c'est l'affichage qui retombe sur `'flux'`, jamais la base. Voir
   * `sanitizeStoredKpiPlacement` (décision 7).
   */
  kpiPlacement?: KpiPlacement
  onKpiPlacementChange?: (placement: KpiPlacement) => void
  /**
   * Story `backlog-patrimoniale-definition-instance` (AC6) : un rappel EN LECTURE, par clé de
   * graphique, rendu en tête de l'explication dépliée (avant « Méthode de calcul »). Il dit ce
   * qu'un autre écran règle et y renvoie ; il ne modifie rien. Absent : rien n'est rendu.
   */
  rappelsInfo?: Readonly<Record<string, ReactNode>>
  /** Un réglage propre à un graphique, par clé ({@link ReglageItem}). Absent : rien n'est rendu. */
  reglagesItem?: Readonly<Record<string, ReglageItem>>
  /**
   * Story `backlog-sommaire-14a` : l'ordre se modifie depuis cette liste. Faux, aucune poignée ni
   * aucun glisser : l'écran Graphiques affiche un rangement qu'il ne doit pas réécrire (monde
   * illisible, ou monde à sections tant que l'éditeur de la story 14b n'est pas livré). Défaut : vrai.
   */
  deplacable?: boolean
}

interface SortableRowProps {
  item: SortableItem
  items: SortableItem[]
  onChange: (items: SortableItem[]) => void
  showVisibleByDefault: boolean
  showAccordion: boolean
  showDisponibilite: boolean
  expanded: boolean
  onToggleExpand: () => void
  overlay?: boolean
  infoOverride?: StatInfoOverride
  infoEnregistree?: StatInfoOverride
  onInfoChange?: (statKey: string, data: StatInfoOverride) => void
  world?: StatInfoWorld
  /**
   * Alternative NON-DRAG au reclassement de section (décision 7 — le drag ne doit
   * jamais être le seul chemin). Rendu uniquement quand `Props.sections` est fourni.
   */
  onMoveSection?: (target: SectionKey) => void
  /** Story 3 (AC1) — transportés jusqu'à `AccordionPanel`, qui décide seul du rendu. */
  kpiPlacement?: KpiPlacement
  onKpiPlacementChange?: (placement: KpiPlacement) => void
  rappelsInfo?: Readonly<Record<string, ReactNode>>
  reglagesItem?: Readonly<Record<string, ReglageItem>>
  /** La ligne se déplace (poignée et glisser) ; faux, elle reste à sa place. Défaut : vrai. */
  deplacable?: boolean
  /**
   * Story `backlog-sommaire-14b` (éditeur à sections de l'écran Graphiques) : les commandes de
   * l'éditeur (Monter, Descendre, « Déplacer vers », largeur, badge), rendues sur une seconde ligne
   * du cadre. Présentes, la poignée est réservée à la souris : un `<span aria-hidden>` sans les
   * `attributes` de dnd-kit, non focusable (précédent `ArbreVivantComposer`), le clavier passant
   * par les boutons. Absentes : le rendu des autres écrans, inchangé.
   */
  commandesEditeur?: ReactNode
}

/** @internal export pour tests AC2 (story backlog-cleanup-a11y-residuel). */
export function SortableRow({
  item,
  items,
  onChange,
  showVisibleByDefault,
  showAccordion,
  showDisponibilite,
  expanded,
  onToggleExpand,
  overlay = false,
  infoOverride,
  infoEnregistree,
  onInfoChange,
  world = 'territoire',
  onMoveSection,
  kpiPlacement,
  onKpiPlacementChange,
  rappelsInfo,
  reglagesItem,
  deplacable = true,
  commandesEditeur,
}: SortableRowProps) {
  const { attributes, listeners, setNodeRef, setActivatorNodeRef, transform, transition, isDragging } = useSortable({ id: item.key, disabled: !deplacable })

  // Story `backlog-admin-accordeons-montage-paresseux` (D1) : le panneau n'est monté qu'à la
  // première ouverture, puis maintenu. Replié jamais ouvert, il ne coûte rien : ~40 lignes ×
  // 41 pastilles d'icône sur le monde fiche. Démonter ne perdrait aucune saisie (le panneau
  // est entièrement contrôlé par le brouillon de la page), mais le maintien garde l'animation
  // de repli. Ajustement d'état pendant le rendu (patron React « state from props »).
  const [dejaOuvert, setDejaOuvert] = useState(expanded)
  if (expanded && !dejaOuvert) setDejaOuvert(true)

  const isFicheWorld = world === 'fiche'
  // D6 — un bloc éditorial n'expose AUCUN texte au public (monté hors binding, sans
  // `StatInfoBox`) : il ne reçoit donc aucun contrôle d'information, pas même le bouton
  // dépliant. Frontière de parité AC1 : ce que la fiche rend est éditable, ce qu'elle ne
  // rend pas n'a pas de contrôle.
  // ⚠️ Gaté sur `isFicheWorld` À DESSEIN : D6 est une décision du monde FICHE. Le prédicat
  // lit `FICHE_VISU_REGISTRY` par clé, sans notion de monde — une collision de clé entre les
  // deux registres retirerait au TERRITOIRE son panneau icône + titre, en silence. Le gate
  // est ce qui rend cette collision inoffensive plutôt que muette.
  const showInfoEditor = showAccordion && !(isFicheWorld && ficheVisuIsEditorial(item.key))

  const style = overlay
    ? undefined
    : { transform: CSS.Transform.toString(transform), transition }

  const opacity = isDragging && !overlay ? 'opacity-40' : 'opacity-100'

  return (
    // `inert` (HTML standard, supporté nativement React 19) désactive en bloc focus,
    // click et sélection pour tout le sous-arbre du clone DragOverlay. Couvre les 4
    // contrôles interactifs dupliqués (checkbox enabled, input label, checkbox visible,
    // chevron accordéon) qui restaient Tab-focusables avant ce wrapper.
    // Le `tabIndex={-1}` explicite sur le drag handle (ligne ~104) reste pour rétro-compat
    // avec le test AC2 qui assert directement sur l'attribut.
    <div
      ref={overlay ? undefined : setNodeRef}
      style={style}
      className={`${opacity} transition-opacity`}
      {...(overlay ? { inert: true } : {})}
    >
      {/* Cadre de la ligne : il porte le fond, pour que la phrase de condition de données
          (plus bas) vive DANS le cadre de sa statistique, pas sous lui. */}
      <div className="rounded-lg bg-white/5 hover:bg-white/10 transition-colors">
        {/* Ligne principale. Dans l'éditeur à sections (story 14b), elle passe à la ligne plutôt que
            d'écraser le titre ou de sortir de la carte (768 px et plus, AC20 de la story). */}
        <div className={`flex items-center gap-3 p-3 ${commandesEditeur !== undefined ? 'flex-wrap' : ''}`}>
          {/* Drag handle — R7 AC7 (W5 deferred-work) :
              - tabIndex={-1} retiré pour rendre le handle navigable au clavier
              - @dnd-kit `attributes` injecte déjà tabIndex={0}, role="button" et
                aria-roledescription="sortable" (Espace puis flèches : le `KeyboardSensor` du
                `DndContext`, story backlog-bac-a-sable-admin-13 ; `setActivatorNodeRef` y
                ramène le focus après un dépôt au clavier)
              - story backlog-cleanup-a11y-residuel AC2 :
                quand `overlay=true` (clone DragOverlay rendu pendant un drag actif), le
                clone NE reçoit PAS les `attributes` dnd-kit, donc le tabIndex par défaut
                (0) le rendrait Tab-focusable et dupliquerait l'original dans le tab order.
                Forcer `tabIndex={-1}` dans ce cas. */}
          {deplacable && commandesEditeur !== undefined ? (
            <span
              {...(overlay ? {} : listeners)}
              aria-hidden="true"
              data-poignee={item.key}
              className="shrink-0 text-(--admin-text-muted) cursor-grab active:cursor-grabbing touch-none"
            >
              <GripVertical size={16} />
            </span>
          ) : deplacable ? (
            <button
              {...(overlay ? { tabIndex: -1 } : { ...attributes, ...listeners, ref: setActivatorNodeRef })}
              className="shrink-0 text-gray-500 hover:text-gray-300 transition-colors cursor-grab active:cursor-grabbing touch-none"
              title="Glisser pour réordonner"
              aria-label={`Réordonner ${item.label || item.key}`}
              type="button"
            >
              <GripVertical size={16} aria-hidden="true" />
            </button>
          ) : (
            <span className="w-4 shrink-0" aria-hidden="true" />
          )}

          {/* Toggle enabled — colonne « Activée » (story backlog-admin-11, AC6) : le nom
              accessible dit la colonne et la ligne. */}
          <label
            className={`relative shrink-0 ${item.activationBloquee && !item.enabled ? 'cursor-not-allowed opacity-50' : 'cursor-pointer'}`}
            title="Activée"
          >
            <input
              type="checkbox"
              checked={item.enabled}
              aria-label={`Activée : ${item.label || item.key}`}
              disabled={Boolean(item.activationBloquee) && !item.enabled}
              aria-describedby={
                [item.noteEtat && `note-etat-${item.key}`, item.enConstruction && `en-construction-${item.key}`]
                  .filter(Boolean)
                  .join(' ') || undefined
              }
              onChange={(e) => {
                onChange(items.map(i => i.key === item.key ? { ...i, enabled: e.target.checked } : i))
              }}
              className="sr-only"
            />
            <VisuelInterrupteur variante="activee" actif={item.enabled} />
          </label>

          {/* Label — éditable dans LES DEUX mondes (story
              backlog-admin-parite-personnaliser-icone-titre, T4 / D17).
              Le `readOnly` fiche posé par la story A est retiré ICI, dans le même commit que
              la persistance (`ficheItemsToVisuConfig` écrit désormais `visu_config.label`) :
              F-dette-1 est close. ⚠️ Condition non négociable D17 — il ne doit JAMAIS exister
              de commit où cet input est actif sans être persisté ; c'est ce qui a fait mentir
              l'écran pendant deux stories. Ne pas dissocier ces deux changements. */}
          {/* ⚠️ `maxLength` : `visuConfigSchema` borne le label à 120 caractères et l'écriture
              d'`admin_config` est TOUT-OU-RIEN — un label trop long ferait échouer le POST de
              TOUT le `visu_config` (masquages, ordre, seuils de rang édités dans la même
              session), avec un toast générique. La borne est ici pour que ça n'arrive jamais.
              ⚠️ `readOnly` sur les blocs éditoriaux : leur en-tête public est LITTÉRAL (D19),
              un renommage y serait persisté sans rien changer nulle part. */}
          <input
            type="text"
            value={item.label}
            maxLength={120}
            readOnly={isFicheWorld && ficheVisuIsEditorial(item.key)}
            title={
              isFicheWorld && ficheVisuIsEditorial(item.key)
                ? "Bloc éditorial : son titre est celui de sa section, non personnalisable"
                : undefined
            }
            onChange={(e) => {
              onChange(items.map(i => i.key === item.key ? { ...i, label: e.target.value } : i))
            }}
            className={`flex-1 ${commandesEditeur !== undefined ? 'min-w-40' : 'min-w-0'} bg-transparent text-sm text-white placeholder-gray-400 focus:outline-hidden border-b border-white/20 py-0.5`}
          />

          {/* Le clone du glisser-déposer garde le badge sans `id` : `aria-describedby` vise la ligne. */}
          {item.enConstruction && (
            <BadgeEnConstruction
              id={overlay ? undefined : `en-construction-${item.key}`}
              testId={overlay ? undefined : `en-construction-${item.key}`}
              className="shrink-0"
            />
          )}

          {/* Badge capability + sélecteur disponibilité (story 16-4, path fiche) */}
          {showDisponibilite && item.availableContexts && item.availableContexts.length > 0 && (
            <div className="flex items-center gap-2 shrink-0" data-disponibilite={item.key}>
              {/* Badge = capability (le POSSIBLE), informatif — pas une action (aria neutre) */}
              <span
                className="text-[10px] uppercase tracking-wide px-1.5 py-0.5 rounded bg-white/10 text-gray-300 whitespace-nowrap"
                title="Disponibilité possible (données)"
              >
                {disponibiliteBadgeLabel(item.availableContexts)}
              </span>
              {/* Sélecteur 3-états borné à la capability — hors-capability = verrouillé non-cochable */}
              <div
                className="flex rounded overflow-hidden border border-white/15"
                role="group"
                aria-label={`Disponibilité de ${item.label || item.key}`}
              >
                {/* Segment choisi : aplat de l'ACCENT du tenant, texte « on » (décision du
                    2026-10-20), plus de primaire ni de `text-white` en dur. Pas de survol sur le
                    segment choisi : le remap `.admin-content .hover:bg-white/10:hover` de
                    `globals.css` est `!important` et blanchirait l'aplat sous son texte clair. */}
                {DISPO_OPTIONS.map((opt) => {
                  const caps = item.availableContexts!
                  const allowed = isDispoAllowed(opt.value, caps)
                  const selected = (item.disponibilite ?? 'both') === opt.value
                  return (
                    <button
                      key={opt.value}
                      type="button"
                      disabled={!allowed}
                      aria-disabled={!allowed}
                      aria-pressed={selected}
                      title={allowed ? opt.label : dispoLockLabel(caps)}
                      onClick={() => {
                        if (!allowed) return
                        onChange(items.map((i) => (i.key === item.key ? { ...i, disponibilite: opt.value } : i)))
                      }}
                      className={`px-2 py-0.5 text-[11px] transition-colors ${
                        selected ? 'text-(--color-on-accent)' : 'text-gray-400'
                      } ${!allowed ? 'opacity-40 cursor-not-allowed' : selected ? '' : 'hover:bg-white/10'}`}
                      style={selected ? { background: 'var(--color-accent)' } : undefined}
                    >
                      {opt.label}
                    </button>
                  )
                })}
              </div>
            </div>
          )}

          {/* Seuil de rang par visu (story backlog-fiche-admin-seuil-rang-visu, AC6) — path FICHE
              uniquement (showDisponibilite) ET seulement si la visu est disponible sur Taxon (le
              seuil de rang n'a aucun sens sur une fiche espèce). Dropdown `dès:` (5 rangs + « Tous
              rangs »), + icône ⇅ visible UNIQUEMENT si un seuil est posé : elle bascule le sens et
              le libellé `dès:` ↔ `jusqu'à:` pour que le sens se LISE. */}
          {showDisponibilite && item.availableContexts?.includes('taxon') && (
            <div className="flex items-center gap-1.5 shrink-0" data-min-rang={item.key}>
              <label
                htmlFor={`minrang-${item.key}`}
                className="text-[10px] uppercase tracking-wide text-gray-400 whitespace-nowrap"
              >
                {item.minRang && item.minRangSens === 'bas' ? 'jusqu’à :' : 'dès :'}
              </label>
              <select
                id={`minrang-${item.key}`}
                value={item.minRang ?? ''}
                aria-label={`Seuil de rang d’affichage de ${item.label || item.key}`}
                title="Rang taxonomique à partir duquel cette visu s’affiche sur la fiche taxon"
                onChange={(e) => {
                  const v = e.target.value
                  onChange(
                    items.map((i) =>
                      i.key === item.key
                        ? {
                            ...i,
                            minRang: v ? (v as TaxonRangSupra) : undefined,
                            // Vider le seuil retire aussi le sens (clé parasite évitée) ; poser un
                            // seuil installe le sens par défaut 'haut' s'il n'était pas déjà fixé.
                            minRangSens: v ? i.minRangSens ?? 'haut' : undefined,
                          }
                        : i,
                    ),
                  )
                }}
                className="bg-white/10 border border-white/20 rounded px-1.5 py-0.5 text-[11px] text-white focus:outline-hidden focus:border-white/40"
              >
                <option value="" className="text-black">Tous rangs</option>
                {TAXON_RANGS_SUPRA.map((r) => (
                  <option key={r} value={r} className="text-black">
                    {RANG_LIBELLE[r]}
                  </option>
                ))}
              </select>
              {item.minRang && (
                <button
                  type="button"
                  aria-label={`Inverser le sens du seuil de rang pour ${item.label || item.key}`}
                  aria-pressed={item.minRangSens === 'bas'}
                  title={
                    item.minRangSens === 'bas'
                      ? 'Sens : visible à partir du seuil et en dessous. Cliquer pour inverser'
                      : 'Sens : visible du haut jusqu’au seuil inclus. Cliquer pour inverser'
                  }
                  onClick={() =>
                    onChange(
                      items.map((i) =>
                        i.key === item.key
                          ? { ...i, minRangSens: i.minRangSens === 'bas' ? 'haut' : 'bas' }
                          : i,
                      ),
                    )
                  }
                  className="shrink-0 text-gray-400 hover:text-white transition-colors p-0.5"
                >
                  <ArrowUpDown size={14} aria-hidden="true" />
                </button>
              )}
            </div>
          )}

          {/* Toggle visible_by_default — story 18-22 :
              - path FICHE (showDisponibilite) → toggles PAR CONTEXTE (Esp/Tax), bornés par la
                disponibilité résolue (défaut-visible impossible hors-disponibilité) ;
              - path TERRITOIRE (showDisponibilite=false) → toggle booléen unique, INCHANGÉ (ISO). */}
          {showVisibleByDefault && showDisponibilite && (
            <div
              className="flex items-center gap-1.5 shrink-0"
              role="group"
              aria-label={`Visible par défaut de ${item.label || item.key}`}
              data-visible-by-default-ctx={item.key}
            >
              {DEFAUT_CTX_OPTIONS.map((opt) => {
                const allowed = dispoAllowsCtx(item.disponibilite, opt.value)
                if (!allowed) return null
                const on = ctxDefautOn(item.visibleByDefaultCtx, opt.value)
                const ctxLabel = opt.value === 'espece' ? 'la fiche espèce' : 'la fiche taxon'
                return (
                  <label
                    key={opt.value}
                    className="relative flex items-center gap-1 shrink-0 cursor-pointer"
                    title={`Visible par défaut sur ${ctxLabel}`}
                  >
                    <span className="text-[10px] uppercase tracking-wide text-gray-400">{opt.label}</span>
                    <input
                      type="checkbox"
                      checked={on}
                      aria-label={`Visible par défaut sur ${ctxLabel} pour ${item.label || item.key}`}
                      onChange={(e) => {
                        const next = toggleCtxDefaut(item.visibleByDefaultCtx, opt.value, e.target.checked)
                        onChange(items.map((i) => (i.key === item.key ? { ...i, visibleByDefaultCtx: next } : i)))
                      }}
                      className="sr-only"
                    />
                    <VisuelInterrupteur variante="defaut" actif={on} />
                  </label>
                )
              })}
            </div>
          )}
          {showVisibleByDefault && !showDisponibilite && (
            <label className="relative shrink-0 cursor-pointer" title="Visible par défaut">
              <input
                type="checkbox"
                checked={item.visible_by_default ?? false}
                aria-label={`Visible par défaut : ${item.label || item.key}`}
                onChange={(e) => {
                  onChange(items.map(i => i.key === item.key ? { ...i, visible_by_default: e.target.checked } : i))
                }}
                className="sr-only"
              />
              <VisuelInterrupteur variante="defaut" actif={item.visible_by_default ?? false} />
            </label>
          )}

          {/* Alternative NON-DRAG au reclassement de section (décision 7). Rendu uniquement
              en mode 2 sections (`onMoveSection` fourni par le parent quand `Props.sections`
              est posé). Le libellé porte la DESTINATION, jamais l'état courant. */}
          {/* Le nom accessible porte L'ITEM, jamais la seule destination : sans lui, les 11
              boutons de la carte s'annoncent « Filtres avancés » à l'identique, et l'alternative
              censée être le chemin ACCESSIBLE au drag devient la moins utilisable des deux
              (le grip, lui, porte déjà « Réordonner <label> »). */}
          {onMoveSection && (
            <button
              type="button"
              onClick={() => onMoveSection(sectionOf(item) === 'avance' ? 'default' : 'avance')}
              className="shrink-0 text-xs text-gray-400 hover:text-white transition-colors px-2 py-1 rounded border border-white/10 hover:border-white/25 whitespace-nowrap"
              aria-label={sectionOf(item) === 'avance'
                ? `Déplacer « ${item.label} » vers les filtres par défaut`
                : `Déplacer « ${item.label} » vers les filtres avancés`}
              title={sectionOf(item) === 'avance' ? 'Déplacer vers les filtres par défaut' : 'Déplacer vers les filtres avancés'}
            >
              {/* Story backlog-admin-14a (S3-D5) : le libellé nomme la DESTINATION en entier. */}
              {sectionOf(item) === 'avance' ? 'Filtres par défaut' : 'Filtres avancés'}
            </button>
          )}

          {/* Bouton dépliant icône + texte (story 19-17, AC4) — remplace le chevron seul.
              Story backlog-admin-parite-personnaliser-axes (D3) : libellé UNIQUE
              « Personnaliser » dans les deux mondes. « Contenu info » a disparu — un
              comportement identique ne doit pas porter deux noms. L'infobulle a CESSÉ d'être
              world-aware avec la story icône/titre : le panneau fiche porte désormais les mêmes
              sections que le territoire (cf. le `title` ci-dessous). */}
          {/* Une ligne sans « Personnaliser » (bloc éditorial) garde sa largeur : sans elle, la
              colonne « Par défaut » glisserait sous un autre en-tête (story backlog-admin-11). */}
          {/* L'éditeur à sections (story 14b) n'a pas d'en-tête de colonnes : sans gabarit, la ligne
              qui passe à la ligne ne garde pas un blanc à sa place. */}
          {showAccordion && !showInfoEditor && commandesEditeur === undefined && <GabaritPersonnaliser />}
          {showInfoEditor && (
            <button
              onClick={onToggleExpand}
              type="button"
              className="shrink-0 flex items-center gap-1 text-xs text-gray-400 hover:text-white transition-colors px-2 py-1 rounded border border-white/10 hover:border-white/25"
              // Story backlog-admin-parite-personnaliser-icone-titre (T4) : le panneau fiche
              // contient désormais icône + titre + infos, exactement comme le territoire — la
              // divergence d'infobulle de la story A n'a plus d'objet.
              title={expanded ? 'Réduire' : 'Personnaliser icône, titre et infos'}
              aria-label={
                expanded
                  ? `Réduire ${item.label || item.key}`
                  : `Personnaliser ${item.label || item.key}`
              }
              aria-expanded={expanded}
            >
              <Info size={14} aria-hidden="true" />
              <span>Personnaliser</span>
              <ChevronRight
                size={14}
                className={`transition-transform duration-200 ${expanded ? 'rotate-90' : ''}`}
                aria-hidden="true"
              />
            </button>
          )}
        </div>

        {commandesEditeur !== undefined && (
          <div className="-mt-1 flex flex-wrap items-center gap-2 pl-[84px] pr-3 pb-2">{commandesEditeur}</div>
        )}

        {/* Story `backlog-admin-31` (AC2) : sans cette phrase, « Visible par défaut » allumé et un
            graphique absent de la fiche font croire le réglage cassé. Même condition que le
            sélecteur « dès : » (disponible sur Taxon), et la phrase reste sur une ligne désactivée :
            elle décrit le graphique, pas l'état du réglage. Rendue dans le cadre de la ligne,
            alignée sur son titre (marge 12 + poignée 16 + écart 12 + interrupteur 32 + écart 12). */}
        {showDisponibilite && item.availableContexts?.includes('taxon') && item.conditionDonnees && (
          <p
            id={`condition-donnees-${item.key}`}
            data-testid={`condition-donnees-${item.key}`}
            className="-mt-1 pl-[84px] pr-3 pb-3 text-xs text-(--admin-text-muted)"
          >
            {item.conditionDonnees}
          </p>
        )}
        {item.noteEtat && (
          <p
            id={`note-etat-${item.key}`}
            data-testid={`note-etat-${item.key}`}
            className="-mt-1 pl-[84px] pr-3 pb-3 text-xs text-(--admin-text-muted)"
          >
            {item.noteEtat}
          </p>
        )}
      </div>

      {/* Panneau accordéon. Le conteneur est toujours monté, pour que la transition `grid-rows`
          joue dans les deux sens ; son contenu ne l'est qu'après une première ouverture (D1).
          Replié, il est `inert` (D2) : `overflow-hidden` masque, mais ne retire rien de l'ordre
          de tabulation ni de l'arbre d'accessibilité. */}
      {showInfoEditor && (
        <div
          className={`grid transition-all duration-200 ${expanded ? 'grid-rows-[1fr]' : 'grid-rows-[0fr]'}`}
          data-testid={`panneau-personnaliser-${item.key}`}
          {...(expanded ? {} : { inert: true })}
        >
          <div className="overflow-hidden">
            {(expanded || dejaOuvert) && (
              <AccordionPanel
                item={item}
                items={items}
                onChange={onChange}
                infoOverride={infoOverride}
                infoEnregistree={infoEnregistree}
                onInfoChange={onInfoChange}
                world={world}
                kpiPlacement={kpiPlacement}
                onKpiPlacementChange={onKpiPlacementChange}
                rappelInfo={rappelsInfo?.[item.key]}
                reglage={reglagesItem?.[item.key]}
              />
            )}
          </div>
        </div>
      )}
    </div>
  )
}

/**
 * Libellés du groupe « Emplacement », rédigés au cadrage (story 3, décision 2) et à coller
 * VERBATIM. Seul le nom de la surface change d'un monde à l'autre.
 *
 * ⚠️ **Deux boutons radio, jamais une case à cocher.** Une case dit « activé / désactivé »,
 * pas « ici ou là » : elle nommerait UNE des deux positions et ferait de l'autre un
 * « non-quelque-chose », exactement le défaut que l'enum `KPI_PLACEMENTS` existe pour éviter
 * côté données.
 *
 * ⚠️ **Les parenthèses ne sont pas décoratives** : elles disent ce que le déplacement change
 * pour le VISITEUR, c'est-à-dire qui contrôle l'affichage. Un admin ne devine jamais qu'un
 * réglage de position touche aussi la maîtrise de l'affichage ; sans cette phrase, le support
 * reçoit le ticket.
 */
const KPI_PLACEMENT_LABELS: Record<KpiPlacement, { titre: (monde: StatInfoWorld) => string; detail: string }> = {
  flux: {
    titre: () => 'Dans les statistiques',
    detail: 'le visiteur peut l’afficher ou la masquer',
  },
  entete: {
    titre: (monde) => `Sous le titre de la ${monde === 'fiche' ? 'fiche' : 'page'}`,
    detail: 'toujours visible, avant les filtres',
  },
}

/**
 * Groupe radio « Emplacement » — rendu sur la SEULE ligne du bandeau KPI (décision 1, AC1/AC2).
 *
 * ⚠️ `name` dérivé de `useId()` : le panneau accordéon reste MONTÉ quand il est replié (le
 * dépliage est purement CSS), et le clone `DragOverlay` en monte une seconde copie pendant un
 * drag. Deux groupes partageant un `name` littéral seraient fusionnés par le navigateur —
 * cocher ici décocherait là-bas.
 *
 * ⚠️ Désactivé ⇒ **grisé, jamais caché** (décision 3, AC4), valeur conservée. Précédent maison
 * verbatim : la section « Niveaux de filtre autorisés » grisée sur `isLayerBlockVisible`
 * (ADR-04, `layers_config`).
 */
function KpiPlacementRadioGroup({
  world,
  value,
  disabled,
  onChange,
}: {
  world: StatInfoWorld
  value: KpiPlacement
  disabled: boolean
  onChange: (placement: KpiPlacement) => void
}) {
  const name = `kpi-placement-${useId()}`
  return (
    <fieldset className={`space-y-1.5 ${disabled ? 'opacity-50' : ''}`} disabled={disabled}>
      <legend className="text-xs font-medium text-gray-300 mb-1">Emplacement</legend>
      {KPI_PLACEMENTS.map((placement) => {
        const { titre, detail } = KPI_PLACEMENT_LABELS[placement]
        return (
          <label
            key={placement}
            className={`flex items-start gap-2 text-xs ${disabled ? 'cursor-not-allowed' : 'cursor-pointer'}`}
          >
            <input
              type="radio"
              name={name}
              value={placement}
              checked={value === placement}
              disabled={disabled}
              onChange={() => onChange(placement)}
              className="mt-0.5 shrink-0"
            />
            <span className="text-gray-200">
              {titre(world)} <span className="text-gray-400 italic">({detail})</span>
            </span>
          </label>
        )
      })}
      {disabled && (
        <p className="text-[11px] text-gray-500 pt-0.5">
          Réactivez la visualisation pour modifier son emplacement : votre choix est conservé.
        </p>
      )}
    </fieldset>
  )
}

/**
 * Les champs d'axes (Abscisse, Ordonnée) sont-ils affichés pour ce graphique ? Une seule règle,
 * lue par le formulaire ET par l'écriture de la page (story backlog-admin-13b) : D4, « on n'écrit
 * que ce que le formulaire a affiché ».
 *
 * Vrai si le défaut du monde porte des axes, si un override d'axe existe déjà (`enregistre`, la
 * valeur PERSISTÉE), ou si la clé n'a aucun défaut. Une clé sans défaut d'axes et sans override ne
 * gagne pas des champs qu'elle n'affiche pas.
 *
 * ⚠️ NE PAS relire cette règle comme un pare-feu d'effaçabilité : la route écrit `NULL` pour un
 * champ ABSENT du payload (`data.abscisse?.trim() || null`), omettre efface. Ce qu'elle garantit
 * est plus modeste, et suffit : l'écriture n'envoie jamais une valeur d'axe que l'admin n'a pas vue.
 * L'effaçabilité tient ailleurs : dès qu'un override d'axe existe, la règle rend vrai, donc toute
 * valeur en base a toujours un champ où être vidée.
 */
export function axesExplicationAffiches(statKey: string, world: StatInfoWorld, enregistre: StatInfoOverride | undefined): boolean {
  const defaultInfo = resolveStatInfo(statKey, world)
  const hasOverrideAxes = !!(enregistre?.abscisse || enregistre?.ordonnee)
  return !!defaultInfo?.axes || hasOverrideAxes || defaultInfo === null
}

interface AccordionPanelProps {
  item: SortableItem
  items: SortableItem[]
  onChange: (items: SortableItem[]) => void
  infoOverride?: StatInfoOverride
  /** L'explication enregistrée : sans elle, celle du brouillon (écran rendu seul). */
  infoEnregistree?: StatInfoOverride
  onInfoChange?: (statKey: string, data: StatInfoOverride) => void
  world?: StatInfoWorld
  kpiPlacement?: KpiPlacement
  onKpiPlacementChange?: (placement: KpiPlacement) => void
  rappelInfo?: ReactNode
  reglage?: ReglageItem
}

function AccordionPanel({ item, items, onChange, infoOverride, infoEnregistree, onInfoChange, world = 'territoire', kpiPlacement, onKpiPlacementChange, rappelInfo, reglage }: AccordionPanelProps) {
  const iconEntries = Object.entries(ADMIN_ICON_WHITELIST)
  // Story backlog-admin-13b : l'explication est celle du BROUILLON de la page (contrôlée), plus un
  // état local que seul un bouton du panneau écrivait.
  const info = infoOverride ?? {}

  /**
   * Un champ vidé QUITTE l'explication, il n'y reste pas en chaîne vide : vider un champ jamais
   * rempli ne compte alors aucune modification, et vider un champ enregistré en compte une, qui
   * l'efface en base (la route écrit `NULL` pour un champ absent).
   */
  const changerChamp = (champ: keyof StatInfoOverride, valeur: string) => {
    if (!onInfoChange) return
    const suivant: StatInfoOverride = { ...info }
    if (valeur === '') delete suivant[champ]
    else suivant[champ] = valeur
    onInfoChange(item.key, suivant)
  }

  const updateItem = (patch: Partial<SortableItem>) => {
    onChange(items.map(i => i.key === item.key ? { ...i, ...patch } : i))
  }

  const isFicheWorld = world === 'fiche'

  // Story 19-17 (AC7) — défaut/fallback RÉSOLU pour le monde courant (resolver 19-15) :
  // territoire → `STATS_REGISTRY[key].info` ; fiche → défaut natif `fiche.*` ?? promu ??
  // fallback texte territoire (D4). Sert de placeholder aux champs (saisir = override,
  // vider = revenir à ce défaut).
  const defaultInfo = resolveStatInfo(item.key, world)

  // Story backlog-admin-parite-personnaliser-axes (T1/D5) : les axes s'affichent dans les deux
  // mondes. La règle vit dans `axesExplicationAffiches`, que l'écriture de la page relit : « on
  // n'écrit que ce que le formulaire a affiché » (D4) tient par une seule déclaration.
  const showAxes = axesExplicationAffiches(item.key, world, infoEnregistree ?? infoOverride)

  // D8 — clé présente dans LES DEUX mondes (stat territoire promue en fiche) : les textes
  // sont indépendants par monde, et cette indépendance est VOULUE. Sans cette ligne, la
  // parité visuelle des deux panneaux laisse croire à une parité des valeurs.
  const isCrossWorldKey = FICHE_PROMOTED_KEYS.includes(item.key)

  // Gate de RENDU (≠ gate de persistance) : la décoration n'est éditable que si un rendu
  // public la lit. Voir le commentaire de la section icône plus bas. Gaté sur `isFicheWorld`
  // à dessein, comme `showInfoEditor` : le prédicat lit un registre par clé, sans notion de
  // monde — une collision de clé retirerait au TERRITOIRE son panneau, en silence.
  const showDecoration = !isFicheWorld || ficheVisuDecorable(item.key)

  return (
    <div className="mx-3 mb-2 p-3 rounded-lg bg-white/5 border border-white/10 space-y-4">
      {/* Emplacement du bandeau KPI (story 3, AC1/AC2) — rendu sur CETTE LIGNE et sur aucune
          autre, dans aucun des deux mondes. Ce n'est pas une omission à harmoniser plus tard :
          le proposer sur les ~30 autres lignes recréerait, visuellement puis fonctionnellement,
          le moteur de mise en page écarté au cadrage (décision 1).
          `onKpiPlacementChange` absent ⇒ rien n'est rendu : un radio sans écriture serait pire
          qu'un radio absent. */}
      {onKpiPlacementChange && estLigneKpi(world, item.key) && (
        <KpiPlacementRadioGroup
          world={world}
          value={kpiPlacement ?? 'flux'}
          disabled={!item.enabled}
          onChange={onKpiPlacementChange}
        />
      )}

      {/* Sections icône + titre — rendues dans LES DEUX MONDES depuis la story
          backlog-admin-parite-personnaliser-icone-titre (T4). Le gate `!isFicheWorld` de la
          story 19-17 disparaît : `visu_config` persiste désormais `icone`/`titre_alt`/`label`
          (records plats), donc l'écran ne propose plus un contrôle sans backend.

          ⚠️ Il reste UN gate, de nature différente : la persistance ne suffit pas, il faut un
          RENDU qui lise la valeur. Côté fiche, seule `FichePromotedChartCard` lit la
          décoration ; les clés à section dédiée (`fiche.kpi`, `fiche.map`, `fiche.statutsDetail`,
          `fiche.especes` — en-tête littéral) persisteraient une icône que personne n'affiche.
          « Ce que la fiche rend est éditable, ce qu'elle ne rend pas n'a pas de contrôle »
          (même règle que D6/`showInfoEditor`). */}
      {showDecoration && (
      <>
      {/* Section icône */}
      <div>
        <p className="text-xs font-semibold uppercase tracking-wide text-gray-400 mb-2">Icône</p>
        <div className="grid grid-cols-8 gap-1.5">
          {iconEntries.map(([name, Icon]) => {
            // D21 — trois états DISTINCTS, pas deux. Une grille où aucune pastille n'est
            // marquée dirait « aucune icône » alors que le public en affiche une (celle du
            // registre) : le mensonge que la parité stricte introduirait si on ne montrait
            // que « choisi / pas choisi ».
            //   · choisi  = override admin explicite         → plein, bordure accent
            //   · hérité  = défaut du registre, non overridé → pointillé gris
            //   · neutre  = ni l'un ni l'autre
            const isSelected = item.icone === name
            const isInherited = !item.icone && item.defaultIconKey === name
            return (
              <button
                key={name}
                type="button"
                title={isInherited ? `${name} : icône actuelle, héritée du registre` : name}
                aria-label={
                  isInherited
                    ? `Reprendre l'icône héritée ${name}`
                    : `Choisir l'icône ${name}`
                }
                aria-pressed={isSelected}
                // Cliquer une icône HÉRITÉE la matérialise en override (D21) : c'est le seul
                // moyen de « figer » le défaut courant contre une évolution du registre.
                // Re-cliquer un override le retire et redonne la main au registre.
                // Choisie : voile d'accent (`.voile-accent`, `globals.css`), plus `bg-(--color-accent)/20`
                // que Tailwind 4 replie sur l'accent OPAQUE sans `color-mix` (2026-10-20).
                onClick={() => updateItem({ icone: isSelected ? undefined : name })}
                className={`flex items-center justify-center rounded p-1.5 transition-colors ${
                  isSelected
                    ? 'voile-accent border-2 border-(--color-accent-ink)'
                    : isInherited
                      ? 'bg-white/5 border border-dashed border-white/40 hover:bg-white/10'
                      : 'bg-white/5 border border-transparent hover:bg-white/10'
                }`}
              >
                <Icon
                  size={16}
                  className={isSelected ? 'text-(--color-accent-ink)' : isInherited ? 'text-gray-400' : 'text-gray-300'}
                  aria-hidden="true"
                />
              </button>
            )
          })}
        </div>
        {/* La provenance est DITE, jamais devinée : « — » sur une grille sans sélection
            laisserait croire à une absence d'icône côté public. */}
        <p className="text-xs text-gray-500 mt-1">
          {item.icone ? (
            <>Icône sélectionnée : <span className="text-gray-300">{item.icone}</span></>
          ) : item.defaultIconKey ? (
            <>Icône héritée du registre : <span className="text-gray-400">{item.defaultIconKey}</span></>
          ) : (
            <>Aucune icône</>
          )}
        </p>
      </div>

      {/* Section titre alternatif — le placeholder grisé porte la valeur que le public voit
          DÉJÀ (défaut registre) : le champ vide dit simultanément « il existe une valeur »,
          « ce n'est pas la tienne », « tu peux la remplacer ». */}
      <div>
        <label
          htmlFor={`titre-alt-${item.key}`}
          className="block text-xs font-semibold uppercase tracking-wide text-gray-400 mb-1"
        >
          Titre dans le dashboard
        </label>
        <input
          id={`titre-alt-${item.key}`}
          type="text"
          value={item.titre_alt ?? ''}
          onChange={(e) => updateItem({ titre_alt: e.target.value })}
          placeholder={item.defaultTitle ?? item.label}
          maxLength={120}
          className="w-full bg-white/5 border border-white/20 rounded px-2 py-1 text-sm text-white placeholder-gray-500 focus:outline-hidden focus:border-white/40"
        />
      </div>
      </>
      )}
      {!showDecoration && (
        <p className="text-xs text-gray-500">
          Icône et titre non personnalisables : cette représentation a un en-tête rendu par sa
          propre section.
        </p>
      )}

      {/* Réglage propre à CE graphique, fourni par la page (`reglagesItem`). */}
      {reglage?.(item, updateItem)}

      {/* Section informations (affichée si la page écrit les explications) */}
      {onInfoChange && (
        <div className="space-y-3">
          <p className="text-xs font-semibold uppercase tracking-wide text-gray-400">Informations</p>

          {/* D7 — placeholder d'HÉRITAGE : quand aucun override n'existe pour ce monde, le
              placeholder grisé porte la valeur que le public voit DÉJÀ (défaut natif fiche,
              défaut promu, ou repli sur le texte territoire — la cascade est celle de
              `resolveStatInfo`, jamais une seconde source). Saisir = override ; vider = revenir
              à cette valeur. */}
          {showAxes && (
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block text-xs text-gray-500 mb-1">Abscisse</label>
                <textarea
                  rows={1}
                  value={info.abscisse ?? ''}
                  onChange={(e) => changerChamp('abscisse', e.target.value)}
                  placeholder={defaultInfo?.axes?.x ?? 'Non renseigné'}
                  className="w-full bg-white/5 text-sm text-white rounded p-2 border border-white/20 focus:outline-hidden focus:border-white/50 resize-none placeholder-gray-600"
                />
              </div>
              <div>
                <label className="block text-xs text-gray-500 mb-1">Ordonnée</label>
                <textarea
                  rows={1}
                  value={info.ordonnee ?? ''}
                  onChange={(e) => changerChamp('ordonnee', e.target.value)}
                  placeholder={defaultInfo?.axes?.y ?? 'Non renseigné'}
                  className="w-full bg-white/5 text-sm text-white rounded p-2 border border-white/20 focus:outline-hidden focus:border-white/50 resize-none placeholder-gray-600"
                />
              </div>
            </div>
          )}

          {rappelInfo}

          <div>
            <label className="block text-xs text-gray-500 mb-1">Méthode de calcul</label>
            <textarea
              rows={4}
              value={info.methode ?? ''}
              onChange={(e) => changerChamp('methode', e.target.value)}
              placeholder={defaultInfo?.method || 'Non renseigné'}
              className="w-full bg-white/5 text-sm text-white rounded p-2 border border-white/20 focus:outline-hidden focus:border-white/50 resize-y placeholder-gray-600"
            />
          </div>

          <div>
            <label className="block text-xs text-gray-500 mb-1">Intérêt</label>
            <textarea
              rows={4}
              value={info.interet ?? ''}
              onChange={(e) => changerChamp('interet', e.target.value)}
              placeholder={defaultInfo?.insight || 'Non renseigné'}
              className="w-full bg-white/5 text-sm text-white rounded p-2 border border-white/20 focus:outline-hidden focus:border-white/50 resize-y placeholder-gray-600"
            />
          </div>

          {/* Ligne de PORTÉE (D8) — rendue seulement pour les clés qui existent dans les deux
              mondes : ailleurs il n'y a rien à désambiguïser. */}
          {isCrossWorldKey && (
            <p className="flex items-start gap-1.5 text-xs text-gray-500">
              <Info size={13} className="shrink-0 mt-0.5" aria-hidden="true" />
              <span>
                Cette visualisation existe aussi dans le monde{' '}
                {isFicheWorld ? 'Territoires' : 'Espèces'} : ces textes ne s’appliquent qu’au monde{' '}
                {isFicheWorld ? 'Espèces' : 'Territoires'}.
              </span>
            </p>
          )}

        </div>
      )}
    </div>
  )
}

/**
 * Zone de section droppable (mode 2 conteneurs). `useDroppable` sur le conteneur LUI-MÊME
 * (pas seulement sur ses items) est ce qui rend une section VIDE utilisable comme cible de
 * drop — sans lui, une section sans item n'a aucune zone où recevoir un item déplacé.
 */
function SectionDropZone({
  containerId,
  title,
  hint,
  warning,
  children,
}: {
  containerId: string
  title: string
  hint?: string
  warning?: string
  children: ReactNode
}) {
  const { setNodeRef, isOver } = useDroppable({ id: containerId })
  return (
    <div>
      <h4 className="text-xs font-semibold uppercase tracking-wide text-gray-400 mb-2">{title}</h4>
      {warning && (
        <AdminNotice ton="avertissement" className="mb-2">{warning}</AdminNotice>
      )}
      <div
        ref={setNodeRef}
        className={`space-y-2 min-h-[3rem] rounded-lg transition-colors ${isOver ? 'bg-white/5 ring-1 ring-white/20' : ''}`}
      >
        {children}
        {hint && (
          <p className="text-xs text-gray-500 italic border border-dashed border-white/15 rounded-lg p-3">
            {hint}
          </p>
        )}
      </div>
    </div>
  )
}

/**
 * Story `backlog-bac-a-sable-admin-13` (partie C, D-C) : en mode sections, les flèches ne
 * retiennent que les lignes de la section de la ligne saisie. `sortableKeyboardCoordinates`
 * parcourt sinon tous les conteneurs, et sans `onDragOver` l'autre section ne s'écarte pas : le
 * dépôt serait incohérent. Patron A de `docs/accessibility.md` §5.5, dans une section.
 *
 * ⚠️ `DroppableContainersMap` n'est pas exporté par dnd-kit : la copie filtrée passe par son
 * constructeur (une sous-classe de `Map`), qui garde `getEnabled` et `get` dont le calcul a besoin.
 */
/** @internal exporté pour le test du bornage (`SortableToggleList.clavier.bas13.test.tsx`). */
export const coordonneesDansLaSection: KeyboardCoordinateGetter = (event, args) => {
  const { context } = args
  const section = context.active?.data.current?.sortable?.containerId
  if (section === undefined) return sortableKeyboardCoordinates(event, args)
  type Conteneurs = typeof context.droppableContainers
  const Copie = context.droppableContainers.constructor as new (entrees: Iterable<[UniqueIdentifier, unknown]>) => Conteneurs
  const memeSection = new Copie(
    [...context.droppableContainers].filter(([, c]) => c.data.current?.sortable?.containerId === section),
  )
  return sortableKeyboardCoordinates(event, { ...args, context: { ...context, droppableContainers: memeSection } })
}

/** Rien à écouter : seul compte l'écart entre l'instantané serveur et l'instantané client. */
const abonnementNul = () => () => {}

/**
 * Le clone du glisser (`DragOverlay`) rendu dans `body`, hors de la carte (story
 * `backlog-bac-a-sable-admin-13`, partie C). ⚠️ `.modern-card` porte un `backdrop-filter`, qui fait
 * de la carte le bloc conteneur du clone en `position: fixed` : il se dessinait décalé de la
 * position de la carte dans la fenêtre, et dnd-kit, qui mesure la collision sur lui, désignait une
 * ligne trop basse dès la saisie (mesuré au clavier : trois rangs sur Territoires). L'enveloppe
 * `.admin-encres` garde les règles de l'admin ; les variables `--admin-*` vivent sur `:root`.
 * `false` au rendu serveur et d'hydratation : le portail n'existe qu'ensuite, avant tout glisser.
 */
function SurcoucheHorsCarte({ children }: { children: ReactNode }) {
  const monte = useSyncExternalStore(abonnementNul, () => true, () => false)
  return monte ? createPortal(<div className="admin-encres contents">{children}</div>, document.body) : children
}

/** Consignes liées à chaque poignée (`aria-describedby`), à la place des consignes anglaises de dnd-kit. */
export const CONSIGNES_REORDONNER =
  'Pour déplacer une ligne, appuyez sur Espace, puis sur les flèches haut et bas. ' +
  'Appuyez de nouveau sur Espace pour la poser, ou sur Échap pour annuler.'

/**
 * Consignes et annonces du glisser, en français, qui nomment la ligne par son LIBELLÉ, jamais par
 * sa clé technique (story `backlog-bac-a-sable-admin-13`, AC18). La position est celle de la ligne
 * survolée dans SA liste : c'est là que la ligne saisie sera posée.
 */
export function accessibiliteGlisser(items: readonly SortableItem[]): {
  screenReaderInstructions: ScreenReaderInstructions
  announcements: Announcements
} {
  const ligne = (id: UniqueIdentifier) => {
    const libelle = items.find((i) => i.key === String(id))?.label
    return libelle ? `la ligne « ${libelle} »` : 'la ligne'
  }
  const Ligne = (id: UniqueIdentifier) => {
    const nom = ligne(id)
    return nom.charAt(0).toUpperCase() + nom.slice(1)
  }
  const position = (over: Over | null) => {
    const sortable = over?.data.current?.sortable as { index: number; items: unknown[] } | undefined
    return sortable ? `en position ${sortable.index + 1} sur ${sortable.items.length}` : null
  }
  return {
    screenReaderInstructions: { draggable: CONSIGNES_REORDONNER },
    announcements: {
      onDragStart: ({ active }) => `${Ligne(active.id)} est saisie.`,
      onDragOver: ({ active, over }) => {
        const ou = position(over)
        return ou ? `${Ligne(active.id)} est ${ou}.` : `${Ligne(active.id)} est hors de la liste.`
      },
      onDragEnd: ({ active, over }) => {
        const ou = position(over)
        return ou ? `${Ligne(active.id)} est posée ${ou}.` : `${Ligne(active.id)} revient à sa place.`
      },
      onDragCancel: ({ active }) => `Déplacement annulé, ${ligne(active.id)} revient à sa place.`,
    },
  }
}

export function SortableToggleList({
  items,
  onChange,
  showVisibleByDefault = false,
  showAccordion = false,
  showDisponibilite = false,
  infoOverrides,
  infoEnregistrees,
  onInfoChange,
  world = 'territoire',
  sections,
  kpiPlacement,
  onKpiPlacementChange,
  rappelsInfo,
  reglagesItem,
  deplacable = true,
}: Props) {
  const [expandedKeys, setExpandedKeys] = useState<Set<string>>(new Set())
  const [activeId, setActiveId] = useState<string | null>(null)

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 5 } }),
    // Story backlog-bac-a-sable-admin-13 (partie C) : Espace, flèches, Espace. En mode sections, les
    // flèches restent dans la section de la ligne ; en changer reste le bouton « Déplacer vers… ».
    useSensor(KeyboardSensor, { coordinateGetter: sections ? coordonneesDansLaSection : sortableKeyboardCoordinates })
  )
  const accessibilite = accessibiliteGlisser(items)

  const handleDragStart = (event: DragStartEvent) => {
    setActiveId(String(event.active.id))
  }

  const handleDragEndFlat = (event: DragEndEvent) => {
    const { active, over } = event
    if (!deplacable) return
    if (over && active.id !== over.id) {
      const oldIndex = items.findIndex(i => i.key === String(active.id))
      const newIndex = items.findIndex(i => i.key === String(over.id))
      onChange(arrayMove(items, oldIndex, newIndex))
    }
  }

  /**
   * Résolution du drop en mode 2 sections (Dev Notes de la story) : le conteneur cible
   * est résolu via `over.data.current.sortable.containerId` (repli sur `over.id` quand
   * `over` est le conteneur droppable lui-même — cas d'une section sans item). Reorder
   * intra-section ⇒ `arrayMove` classique ; cross-section ⇒ retrait + insertion à l'index
   * visé. `order` est réindexé dans les DEUX sections touchées à CHAQUE drop (décision 2).
   */
  const handleDragEndSections = (event: DragEndEvent) => {
    const { active, over } = event
    if (!over) return

    const activeKey = String(active.id)
    const overId = String(over.id)
    const activeItem = items.find(i => i.key === activeKey)
    if (!activeItem) return

    const fromSection = sectionOf(activeItem)
    const overContainerId = over.data.current?.sortable?.containerId as string | undefined
    const toSection: SectionKey =
      overContainerId === SECTION_CONTAINER_ID.avance || overId === SECTION_CONTAINER_ID.avance
        ? 'avance'
        : overContainerId === SECTION_CONTAINER_ID.default || overId === SECTION_CONTAINER_ID.default
          ? 'default'
          : sectionOf(items.find(i => i.key === overId) ?? activeItem)

    if (fromSection === toSection) {
      if (activeKey === overId) return
      const bucket = items.filter(i => sectionOf(i) === fromSection)
      const oldIndex = bucket.findIndex(i => i.key === activeKey)
      // Drop sur la ZONE de sa propre section (padding, `min-h-[3rem]`) plutôt que sur une
      // ligne : `over.id` est alors l'id du conteneur, absent du bucket. Sans ce repli, le
      // `findIndex` rendait -1 et le geste était un NO-OP MUET — alors que `SectionDropZone`
      // venait d'afficher son surlignage `isOver`, donc de promettre une cible valide.
      const overEstConteneur =
        overId === SECTION_CONTAINER_ID.default || overId === SECTION_CONTAINER_ID.avance
      const newIndex = overEstConteneur
        ? bucket.length - 1
        : bucket.findIndex(i => i.key === overId)
      if (oldIndex === -1 || newIndex === -1) return
      const reordered = arrayMove(bucket, oldIndex, newIndex)
      const other = items.filter(i => sectionOf(i) !== fromSection)
      const merged = fromSection === 'default' ? [...reordered, ...other] : [...other, ...reordered]
      onChange(reindexBySection(merged))
      return
    }

    // Cross-section : retrait de la section source, insertion dans la section cible à
    // l'index visé (fin de liste si le drop cible le conteneur vide lui-même).
    const destBucket = items.filter(i => sectionOf(i) === toSection)
    // `-1` (l'item survolé n'est pas dans le bucket cible : rendu concurrent, droppable
    // tiers, désynchronisation `overContainerId`/`over.id`) ⇒ FIN de liste, jamais tête :
    // un `Math.max(0, -1)` transformait un « introuvable » en « insère en première
    // position » et gravait `order: 0` sur un filtre que l'admin lâchait ailleurs.
    const overIndexDest = destBucket.findIndex(i => i.key === overId)
    const destIndex =
      overId === SECTION_CONTAINER_ID.default || overId === SECTION_CONTAINER_ID.avance || overIndexDest === -1
        ? destBucket.length
        : overIndexDest
    const movedItem: SortableItem = { ...activeItem, section: toSection }
    const newDestBucket = [...destBucket.slice(0, destIndex), movedItem, ...destBucket.slice(destIndex)]
    const sourceBucket = items.filter(i => sectionOf(i) === fromSection && i.key !== activeKey)
    // `reindexBySection` re-sépare par section : peu importe l'ordre de concaténation ici.
    onChange(reindexBySection([...newDestBucket, ...sourceBucket]))
  }

  const handleDragEnd = (event: DragEndEvent) => {
    setActiveId(null)
    if (sections) handleDragEndSections(event)
    else handleDragEndFlat(event)
  }

  /**
   * dnd-kit émet `onDragCancel` — PAS `onDragEnd` — sur Échap et sur `pointercancel`
   * (tactile interrompu, changement d'onglet). Sans ce handler, `activeId` restait
   * renseigné et le `DragOverlay` laissait une ligne fantôme figée par-dessus la liste
   * jusqu'au drag suivant.
   */
  const handleDragCancel = () => setActiveId(null)

  /**
   * Reclassement non-drag (décision 7) — insertion en fin de la section cible (même
   * comportement que le drop sur un conteneur vide en drag). `moved` en dernière position
   * du tableau ⇒ dernier de son sous-ensemble de section une fois `reindexBySection` appliqué.
   */
  const moveToSection = (key: string, target: SectionKey) => {
    const item = items.find(i => i.key === key)
    if (!item || sectionOf(item) === target) return
    const rest = items.filter(i => i.key !== key)
    const moved: SortableItem = { ...item, section: target }
    onChange(reindexBySection([...rest, moved]))
  }

  const toggleExpand = (key: string) => {
    setExpandedKeys(prev => {
      const next = new Set(prev)
      if (next.has(key)) {
        next.delete(key)
      } else {
        next.add(key)
      }
      return next
    })
  }

  const activeItem = activeId ? items.find(i => i.key === activeId) : null

  const rowProps = {
    showVisibleByDefault,
    showAccordion,
    showDisponibilite,
    world,
    kpiPlacement,
    onKpiPlacementChange,
    rappelsInfo,
    reglagesItem,
    deplacable,
  }

  if (!sections) {
    return (
      <DndContext
        sensors={sensors}
        collisionDetection={closestCenter}
        onDragStart={handleDragStart}
        onDragEnd={handleDragEnd}
        onDragCancel={handleDragCancel}
        accessibility={accessibilite}
      >
        <SortableContext items={items.map(i => i.key)} strategy={verticalListSortingStrategy}>
          <div className="space-y-2">
            <EnTeteColonnes parDefaut={showVisibleByDefault} personnaliser={showAccordion} />
            {items.map((item) => (
              <SortableRow
                key={item.key}
                item={item}
                items={items}
                onChange={onChange}
                {...rowProps}
                expanded={expandedKeys.has(item.key)}
                onToggleExpand={() => toggleExpand(item.key)}
                infoOverride={infoOverrides?.[item.key]}
                infoEnregistree={infoEnregistrees?.[item.key]}
                onInfoChange={onInfoChange}
              />
            ))}
          </div>
        </SortableContext>

        <SurcoucheHorsCarte>
          <DragOverlay>
            {activeItem ? (
              <SortableRow
                item={activeItem}
                items={items}
                onChange={() => {}}
                {...rowProps}
                expanded={false}
                onToggleExpand={() => {}}
                overlay
              />
            ) : null}
          </DragOverlay>
        </SurcoucheHorsCarte>
      </DndContext>
    )
  }

  // ─── Mode 2 sections (backlog-filtres-territoire-sections-avancees) ─────────────────
  const defautBucket = items.filter(i => sectionOf(i) === 'default')
  const avanceBucket = items.filter(i => sectionOf(i) === 'avance')
  // ⚠️ L'avertissement et l'invite se règlent sur ce que le VISITEUR verra, donc sur
  // `enabled`, jamais sur la seule présence dans le bac : le résolveur front écarte les
  // items désactivés (`enabled`/`section` orthogonaux). Un admin qui décoche ses filtres
  // un à un au lieu de les glisser vidait la barre du visiteur pendant que l'écran, qui
  // comptait des lignes présentes, ne disait rien. Même doctrine qu'`isCouchesPanelVisible` :
  // un seul prédicat décide, et il décide sur le rendable.

  return (
    <DndContext
      sensors={sensors}
      collisionDetection={closestCorners}
      onDragStart={handleDragStart}
      onDragEnd={handleDragEnd}
      onDragCancel={handleDragCancel}
      accessibility={accessibilite}
    >
      <div className="space-y-6">
        <EnTeteColonnes parDefaut={showVisibleByDefault} personnaliser={showAccordion} />
        <SectionDropZone
          containerId={SECTION_CONTAINER_ID.default}
          title={sections.labels.default}
          warning={defautBucket.filter(i => i.enabled).length === 0 ? sections.defaultEmptyWarning : undefined}
        >
          <SortableContext
            id={SECTION_CONTAINER_ID.default}
            items={defautBucket.map(i => i.key)}
            strategy={verticalListSortingStrategy}
          >
            {defautBucket.map((item) => (
              <SortableRow
                key={item.key}
                item={item}
                items={items}
                onChange={onChange}
                {...rowProps}
                expanded={expandedKeys.has(item.key)}
                onToggleExpand={() => toggleExpand(item.key)}
                infoOverride={infoOverrides?.[item.key]}
                infoEnregistree={infoEnregistrees?.[item.key]}
                onInfoChange={onInfoChange}
                onMoveSection={(target) => moveToSection(item.key, target)}
              />
            ))}
          </SortableContext>
        </SectionDropZone>

        <SectionDropZone
          containerId={SECTION_CONTAINER_ID.avance}
          title={sections.labels.avance}
          hint={avanceBucket.filter(i => i.enabled).length === 0 ? sections.avanceEmptyHint : undefined}
        >
          <SortableContext
            id={SECTION_CONTAINER_ID.avance}
            items={avanceBucket.map(i => i.key)}
            strategy={verticalListSortingStrategy}
          >
            {avanceBucket.map((item) => (
              <SortableRow
                key={item.key}
                item={item}
                items={items}
                onChange={onChange}
                {...rowProps}
                expanded={expandedKeys.has(item.key)}
                onToggleExpand={() => toggleExpand(item.key)}
                infoOverride={infoOverrides?.[item.key]}
                infoEnregistree={infoEnregistrees?.[item.key]}
                onInfoChange={onInfoChange}
                onMoveSection={(target) => moveToSection(item.key, target)}
              />
            ))}
          </SortableContext>
        </SectionDropZone>
      </div>

      <SurcoucheHorsCarte>
        <DragOverlay>
          {activeItem ? (
            <SortableRow
              item={activeItem}
              items={items}
              onChange={() => {}}
              {...rowProps}
              expanded={false}
              onToggleExpand={() => {}}
              overlay
            />
          ) : null}
        </DragOverlay>
      </SurcoucheHorsCarte>
    </DndContext>
  )
}
