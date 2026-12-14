// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

'use client'

/**
 * **L'éditeur à sections** des deux écrans Graphiques (story `backlog-sommaire-14b-editeur-sections-admin`).
 *
 * L'admin y crée des sections, leur donne un titre, une description et une couleur, et y range ses
 * graphiques à la souris comme au clavier. L'arbre est celui de `layout_config` (story 4) : une
 * racine de graphiques et de sections, chaque section ne contenant que des graphiques.
 *
 * Ce composant n'écrit rien : chaque geste part par `onGeste`, une fonction des blocs vers les
 * blocs suivants, construite par le noyau pur `src/lib/admin/layoutEditeur.ts`. La page l'applique
 * au brouillon du monde (`modifierBlocs`, story 14a), et la plomberie de la 14a en tire l'écriture.
 *
 * Pourquoi un composant neuf et pas un troisième mode de `SortableToggleList` : celle-ci sert cinq
 * écrans, et son mode à deux conteneurs repose sur un champ `section` par item ; ici l'appartenance
 * vit dans `layout_config`. Une ligne de graphique reste un `SortableRow`, enrichi par sa seule prop
 * `commandesEditeur`.
 *
 * Clavier (`docs/accessibility.md` §5.5) : la poignée est réservée à la souris (`<span aria-hidden>`,
 * non focusable, aucun `KeyboardSensor`) ; chaque ligne porte Monter, Descendre et « Déplacer vers »
 * (un choix, puis un bouton). Le focus suit la ligne déplacée. L'écran n'a pas de région `aria-live`
 * à lui : ses annonces partent par `onAnnonce` vers celle de la barre d'enregistrement.
 *
 * ⛔ Toutes les phrases de l'éditeur vivent ici (`LIBELLES_EDITEUR`), sous la garde de rédaction,
 * jamais dans `src/lib/**`. Doc : `docs/admin-config/layout-config.md`, section « L'écran ».
 */
import { useCallback, useEffect, useId, useMemo, useRef, useState, type ReactNode } from 'react'
import {
  DndContext,
  DragOverlay,
  PointerSensor,
  closestCenter,
  pointerWithin,
  useDroppable,
  useSensor,
  useSensors,
  type CollisionDetection,
  type DragEndEvent,
  type DragMoveEvent,
  type DragStartEvent,
  type Over,
} from '@dnd-kit/core'
import { SortableContext, useSortable } from '@dnd-kit/sortable'
import { CSS } from '@dnd-kit/utilities'
import { ArrowDown, ArrowUp, ArrowUpDown, GripVertical } from 'lucide-react'
import type { Monde } from '@/lib/appModeCore'
import {
  JETONS_COULEUR_SECTION,
  aplatirMonde,
  genererIdSection,
  proposerLayout,
  type Bloc,
  type BlocSection,
  type BlocSectionEspece,
  type CouleurSection,
} from '@/lib/layoutConfig'
import {
  ajouterSection,
  cibleDeGlisser,
  compterGraphiques,
  deplacerParGlisser,
  deplacerSectionVers,
  deplacerVers,
  descendre,
  modifierSection,
  monter,
  peutAjouterSection,
  peutDescendre,
  peutMonter,
  positionDe,
  supprimerSection,
  titresEnDouble,
  titresVides,
  type ChampsSection,
  type Cible,
  type Conteneur,
  type Survol,
} from '@/lib/admin/layoutEditeur'
import { STATS_REGISTRY } from '@/lib/statsRegistry'
import { ficheStatWidth } from '@/lib/fiches/registry'
import { RANG_LIBELLE, TAXON_RANGS_SUPRA, type TaxonRangSupra } from '@/lib/taxonRang'
import type { KpiPlacement } from '@/lib/kpiPlacement'
import type { AdminVisuConfig, Disponibilite } from '@/lib/visu/toggleableVisu'
import type { StatInfoOverride, StatInfoWorld } from '@/lib/statInfoTypes'
import { CONTEXTES_FICHE_ROUTABLES, contextesOuSectionInvisible, type ContexteFiche } from '@/lib/visu/sectionDisponibilite'
import { AdminNotice } from './AdminNotice'
import { SortableRow, type ReglageItem, type SortableItem } from './SortableToggleList'

// ─── La table unique des libellés (R14-10) ───────────────────────────────────

/** Le nom d'une ligne, tel que l'admin le lit. */
type Nom = string

/** Les accords du compte des graphiques d'une section. */
export function libelleCompte({ total, desactives }: { total: number; desactives: number }): string {
  if (total === 0) return 'Aucun graphique'
  const base = total === 1 ? '1 graphique' : `${total} graphiques`
  if (desactives === 0) return base
  if (desactives === total) return total === 1 ? `${base}, désactivé` : `${base}, tous désactivés`
  return `${base}, dont ${desactives} ${desactives === 1 ? 'désactivé' : 'désactivés'}`
}

/** « a », « a et b », « a, b et c ». */
function joindre(mots: readonly string[]): string {
  if (mots.length <= 1) return mots.join('')
  return `${mots.slice(0, -1).join(', ')} et ${mots.at(-1)}`
}

/** Les fiches nommées comme l'admin les connaît : « espèce », puis les rangs en minuscules. */
export function nommerFiches(contextes: readonly ContexteFiche[]): string {
  return joindre(contextes.map((c) => (c.contexte === 'espece' ? 'espèce' : RANG_LIBELLE[c.rang].toLocaleLowerCase('fr'))))
}

/** Les libellés de l'éditeur, au caractère près (AC21). */
export const LIBELLES_EDITEUR = {
  titreCarte: {
    territoire: 'Graphiques des pages territoire',
    espece: 'Graphiques des fiches espèce et taxon',
  } satisfies Record<Monde, string>,
  phraseContrat: {
    territoire:
      'Ce que vos visiteurs voient : les graphiques des pages territoire, les sections qui les rangent, ceux qui s’ouvrent d’office, et leurs explications.',
    espece:
      'Ce que vos visiteurs voient : les graphiques des fiches espèce et taxon, les sections qui les rangent, ceux qui s’ouvrent d’office, et leurs explications.',
  } satisfies Record<Monde, string>,
  aideCarte: 'Sur ordinateur, deux graphiques en demi-largeur d’une même section se placent côte à côte.',
  etatVide: 'Aucune section : vos visiteurs voient tous leurs graphiques à la suite, sans sommaire.',
  ajouter: 'Ajouter une section',
  ajouterImpossible: '30 sections au plus.',
  proposer: 'Partir des sections proposées',
  aideProposer:
    'Range vos graphiques dans les sections proposées par l’observatoire. Vous pourrez ensuite les renommer, les déplacer ou les supprimer. Le bandeau des chiffres clés reste hors section, sans entrée dans le sommaire.',
  horsSection: 'Hors section',
  largeur: { half: 'Demi-largeur', full: 'Pleine largeur' },
  nouveau: 'Nouveau',
  aideNouveau: 'Ajouté par une mise à jour de l’observatoire, placé en fin de liste.',
  modifier: 'Modifier',
  supprimer: 'Supprimer',
  modifierSection: (t: Nom) => `Modifier la section « ${t} »`,
  supprimerSection: (t: Nom) => `Supprimer la section « ${t} »`,
  monter: (t: Nom) => `Monter « ${t} » dans l’ordre`,
  descendre: (t: Nom) => `Descendre « ${t} » dans l’ordre`,
  deplacerVers: (t: Nom) => `Déplacer « ${t} » vers`,
  deplacerVersVisible: 'Déplacer vers',
  deplacer: 'Déplacer',
  deplacerNom: (t: Nom) => `Déplacer « ${t} »`,
  enPremier: 'En premier',
  apres: (t: Nom) => `Après « ${t} »`,
  annonceStat: (t: Nom, i: number, n: number, s: Nom | null) =>
    s === null ? `« ${t} » : position ${i} sur ${n} hors section.` : `« ${t} » : position ${i} sur ${n} dans la section « ${s} ».`,
  annonceSection: (t: Nom, i: number, n: number) => `Section « ${t} » : position ${i} sur ${n}.`,
  sectionVide: 'Cette section ne s’affichera pas : elle ne contient aucun graphique.',
  zoneDepot: 'Glissez des graphiques ici, ou utilisez « Déplacer vers » sur un graphique.',
  aucunActive: 'Cette section ne s’affichera pas : aucun de ses graphiques n’est activé.',
  tousEteints: 'Vos visiteurs verront le titre de cette section, sans graphique affiché au départ.',
  titreDouble: 'Une autre section porte déjà ce titre.',
  titreVide: 'Donnez un titre à cette section.',
  barreTitreVide: 'Donnez un titre à chaque section.',
  barreTitreDouble: 'Donnez un titre différent à chaque section.',
  champTitre: 'Titre',
  champDescription: 'Description',
  aideDescription:
    'Texte simple, sans mise en forme. S’affiche sous le titre de la section, et dans le sommaire si vous l’activez dans « Affichage des sections ».',
  couleur: 'Couleur du titre',
  couleurs: {
    defaut: 'Par défaut',
    accent: 'Couleur d’accentuation',
    primaire: 'Couleur primaire',
  },
  aideCouleurDefaut: 'Par défaut, couleur d’accentuation.',
  questionSuppression: (t: Nom) => `Supprimer la section « ${t} » ?`,
  suppressionN: (n: number) => `Ses ${n} graphiques resteront à leur place, hors section.`,
  suppressionUn: 'Son graphique restera à sa place, hors section.',
  suppressionVide: 'Elle ne contient aucun graphique.',
  confirmerSuppression: 'Supprimer la section',
  garder: 'Garder',
  disponibilite: 'Disponibilité',
  disponibilites: {
    espece: 'Espèce',
    taxon: 'Taxon',
    both: 'Les deux',
  } satisfies Record<Disponibilite, string>,
  seuilRang: 'Seuil de rang',
  des: 'dès :',
  jusqua: 'jusqu’à :',
  tousRangs: 'Tous rangs',
  inverserSeuil: (t: Nom) => `Inverser le sens du seuil de rang de la section « ${t} »`,
  afficheSur: (liste: string) => `S’affiche sur les fiches ${liste}.`,
  autresFiches: 'Sur les autres fiches, ses graphiques ne s’affichent pas non plus.',
  nullePartDerive: 'Cette section ne s’affichera sur aucune fiche : aucun de ses graphiques n’y est disponible.',
  nullePartDeclare: (regle: string) => `Cette section ne s’affichera sur aucune fiche : ${regle} toutes les fiches où ses graphiques s’affichent.`,
  regleDisponibilite: 'sa disponibilité exclut',
  regleSeuil: 'son seuil de rang exclut',
  regleLesDeux: 'sa disponibilité et son seuil de rang excluent',
} as const

const L = LIBELLES_EDITEUR

/** La raison qui bloque la barre (AC7) : le titre vide l'emporte sur le double. */
export function raisonBlocageTitres(blocs: readonly Bloc[]): string | null {
  if (titresVides(blocs).size > 0) return L.barreTitreVide
  if (titresEnDouble(blocs).size > 0) return L.barreTitreDouble
  return null
}

// ─── Ce qu'une ligne de section dit d'elle-même (AC9, AC10) ──────────────────

interface Phrase {
  ton: 'info' | 'avertissement'
  texte: string
}

/** Le brouillon des attributs, lu pour la disponibilité d'une section côté Espèces. */
export interface ContexteDisponibilite {
  visuConfig: AdminVisuConfig
  placementKpi: KpiPlacement
}

/** AC10 : l'information ou l'avertissement de disponibilité, depuis le module de la story 7, jamais une copie. */
function phraseDisponibilite(section: BlocSectionEspece, contexte: ContexteDisponibilite): Phrase | null {
  const invisibles = contextesOuSectionInvisible(section, contexte.visuConfig, contexte.placementKpi)
  if (invisibles.length === 0) return null
  const declare = invisibles.some((i) => i.cause === 'declare')
  if (invisibles.length === CONTEXTES_FICHE_ROUTABLES.length) {
    if (!declare) return { ton: 'avertissement', texte: L.nullePartDerive }
    const regle =
      section.disponibilite !== undefined && section.min_rang !== undefined
        ? L.regleLesDeux
        : section.min_rang !== undefined
          ? L.regleSeuil
          : L.regleDisponibilite
    return { ton: 'avertissement', texte: L.nullePartDeclare(regle) }
  }
  // Exclue seulement là où ses graphiques ne s'affichent pas : elle s'affiche partout où ils s'affichent.
  if (!declare) return null
  const exclus = new Set(invisibles.map((i) => i.ctx))
  const visibles = CONTEXTES_FICHE_ROUTABLES.filter((c) => !exclus.has(c))
  return {
    ton: 'info',
    texte: `${L.afficheSur(nommerFiches(visibles))} ${L.autresFiches}`,
  }
}

/** Une seule phrase par ligne : celles d'AC9 d'abord, puis la disponibilité. */
function phraseSection(section: BlocSection, parCle: ReadonlyMap<string, SortableItem>, contexte: ContexteDisponibilite | undefined): Phrase | null {
  const membres = section.blocs.map((b) => parCle.get(b.cle)).filter((i): i is SortableItem => i !== undefined)
  if (section.blocs.length === 0) return { ton: 'avertissement', texte: L.sectionVide }
  const actives = membres.filter((i) => i.enabled)
  if (actives.length === 0) return { ton: 'avertissement', texte: L.aucunActive }
  const eteint = (i: SortableItem) => (i.visibleByDefaultCtx !== undefined ? i.visibleByDefaultCtx === 'none' : i.visible_by_default === false)
  if (actives.every(eteint)) return { ton: 'info', texte: L.tousEteints }
  return contexte ? phraseDisponibilite(section as BlocSectionEspece, contexte) : null
}

// ─── Identifiants du glisser ─────────────────────────────────────────────────

const ID_RACINE = 'racine'
const PREFIXE_CONTENU = 'contenu:'
const PREFIXE_ZONE = 'zone:'

/** Aucun décalage pendant le glisser : la ligne d'insertion seule montre où la ligne tombera. */
const SANS_DECALAGE = () => null

type Commande = 'monter' | 'descendre' | 'deplacer' | 'supprimer' | 'modifier'

/** Où remettre le focus après un geste. */
type Focus = { ligne: string; commande: Commande } | { cible: 'titre'; section: string } | { cible: 'ajouter' }

const OPPOSEE: Partial<Record<Commande, Commande>> = {
  monter: 'descendre',
  descendre: 'monter',
}

const BOUTON =
  'rounded-md border border-black/15 bg-white px-2.5 py-1 text-xs font-medium text-(--admin-text) hover:bg-black/5 disabled:cursor-not-allowed disabled:opacity-40'
const BOUTON_ICONE =
  'rounded-md border border-black/15 bg-white p-1 text-(--admin-text) hover:bg-black/5 disabled:cursor-not-allowed disabled:opacity-40'
const CHAMP = 'rounded-md border border-black/20 bg-white px-2 py-1 text-xs text-(--admin-text)'

// ─── Composant ───────────────────────────────────────────────────────────────

export interface EditeurLayoutProps {
  monde: Monde
  /** Les blocs de l'éditeur (`blocsEditeur`, story 14a) : le brouillon, jamais aplati par la résolution. */
  blocs: readonly Bloc[]
  /** Les attributs des graphiques (activé, par défaut, personnalisation), tels que le brouillon les porte. */
  items: SortableItem[]
  onItemsChange: (items: SortableItem[]) => void
  /** Un geste sur l'arbre : la page l'applique au brouillon du monde. Toujours une fonction pure. */
  onGeste: (geste: (blocs: Bloc[]) => Bloc[]) => void
  /** Ce que la région d'annonce de la barre doit lire. */
  onAnnonce: (texte: string) => void
  /** Faux sur un monde illisible : l'arbre se lit, il ne se modifie pas (story 14a). */
  modifiable: boolean
  /** Les clés ajoutées par une mise à jour (`ajoutees` de la référence résolue) : badge « Nouveau ». */
  ajoutees: readonly string[]
  /** Côté Espèces : de quoi dire où chaque section s'affiche (AC10). Absent côté Territoires. */
  disponibilite?: ContexteDisponibilite
  /** L'aléatoire du générateur d'`id` (tests déterministes). Défaut : `Math.random`. */
  aleatoire?: () => number
  // Transmis tels quels à chaque `SortableRow`.
  showVisibleByDefault?: boolean
  showAccordion?: boolean
  showDisponibilite?: boolean
  infoOverrides?: Record<string, StatInfoOverride>
  infoEnregistrees?: Record<string, StatInfoOverride>
  onInfoChange?: (statKey: string, data: StatInfoOverride) => void
  world?: StatInfoWorld
  kpiPlacement?: KpiPlacement
  onKpiPlacementChange?: (placement: KpiPlacement) => void
  rappelsInfo?: Readonly<Record<string, ReactNode>>
  reglagesItem?: Readonly<Record<string, ReglageItem>>
}

/** Un segment de la racine : une suite de graphiques hors section, ou une section. */
type Segment = { type: 'suite'; cles: string[] } | { type: 'section'; section: BlocSection }

function segmenter(blocs: readonly Bloc[]): Segment[] {
  const segments: Segment[] = []
  for (const b of blocs) {
    if (b.type === 'section') segments.push({ type: 'section', section: b })
    else {
      const dernier = segments.at(-1)
      if (dernier?.type === 'suite') dernier.cles.push(b.cle)
      else segments.push({ type: 'suite', cles: [b.cle] })
    }
  }
  return segments
}

export function EditeurLayout({
  monde,
  blocs,
  items,
  onItemsChange,
  onGeste,
  onAnnonce,
  modifiable,
  ajoutees,
  disponibilite,
  aleatoire = Math.random,
  showVisibleByDefault = false,
  showAccordion = false,
  showDisponibilite = false,
  infoOverrides,
  infoEnregistrees,
  onInfoChange,
  world = 'territoire',
  kpiPlacement,
  onKpiPlacementChange,
  rappelsInfo,
  reglagesItem,
}: EditeurLayoutProps) {
  const idBase = useId()
  const parCle = useMemo(() => new Map(items.map((i) => [i.key, i])), [items])
  const sections = useMemo(() => blocs.filter((b): b is BlocSection => b.type === 'section'), [blocs])
  const segments = useMemo(() => segmenter(blocs), [blocs])
  const vides = useMemo(() => titresVides(blocs), [blocs])
  const doubles = useMemo(() => titresEnDouble(blocs), [blocs])
  const nouvelles = useMemo(() => new Set(ajoutees), [ajoutees])
  const rangees = useMemo(() => new Set(aplatirMonde({ blocs })), [blocs])
  /** Un graphique de la liste que l'arbre ne range pas (stat retirée du registre) : en fin, sans commande. */
  const orphelins = useMemo(() => items.filter((i) => !rangees.has(i.key)), [items, rangees])
  const largeur = useCallback(
    (cle: string) => (monde === 'territoire' ? STATS_REGISTRY.find((s) => s.key === cle)?.width : ficheStatWidth(cle)),
    [monde],
  )
  const nomDe = useCallback(
    (ligne: string): Nom => {
      const s = sections.find((x) => x.id === ligne)
      if (s) return s.titre
      const item = parCle.get(ligne)
      return item?.label || ligne
    },
    [sections, parCle],
  )

  const [expanded, setExpanded] = useState<ReadonlySet<string>>(new Set())
  const [ouvertes, setOuvertes] = useState<ReadonlySet<string>>(new Set())
  const [suppression, setSuppression] = useState<string | null>(null)
  const [actif, setActif] = useState<string | null>(null)
  const [cible, setCible] = useState<Cible | null>(null)

  const listeRef = useRef<HTMLDivElement>(null)
  /** La racine de l'éditeur : le focus se cherche dedans, jamais ailleurs dans la page. */
  const racineRef = useRef<HTMLDivElement>(null)
  /**
   * Ce qu'un geste attend du rendu qui portera ses blocs : où remettre le focus, quelle ligne
   * annoncer. `avant` est l'arbre au moment du geste : l'attente n'est servie qu'au premier rendu
   * dont les blocs ont changé (la page applique le geste au brouillon, l'éditeur le reçoit ensuite).
   */
  const attente = useRef<{
    avant: readonly Bloc[]
    focus: Focus | null
    annonce: string | null
  } | null>(null)

  // ─── Phrases des sections, et l'annonce des avertissements qui apparaissent ───
  const phrases = useMemo(() => {
    const m = new Map<string, Phrase>()
    for (const s of sections) {
      const p = phraseSection(s, parCle, disponibilite)
      if (p) m.set(s.id, p)
    }
    return m
  }, [sections, parCle, disponibilite])
  const avertissementsVus = useRef<Set<string> | null>(null)

  useEffect(() => {
    const avertissements = new Set([...phrases].filter(([, p]) => p.ton === 'avertissement').map(([id, p]) => `${id}|${p.texte}`))
    const nouveaux = avertissementsVus.current === null ? [] : [...avertissements].filter((a) => !avertissementsVus.current!.has(a))
    avertissementsVus.current = avertissements
    const morceaux: string[] = []
    const servie = attente.current && attente.current.avant !== blocs ? attente.current : null
    const ligne = servie?.annonce ?? null
    if (ligne !== null) {
      const p = positionDe(blocs, ligne)
      if (p) {
        const estSection = sections.some((s) => s.id === ligne)
        morceaux.push(
          estSection
            ? L.annonceSection(nomDe(ligne), p.position, p.total)
            : L.annonceStat(nomDe(ligne), p.position, p.total, p.conteneur === null ? null : nomDe(p.conteneur)),
        )
      }
    }
    for (const a of nouveaux) morceaux.push(a.slice(a.indexOf('|') + 1))
    if (morceaux.length > 0) onAnnonce(morceaux.join(' '))

    // ─── Le focus suit l'élément déplacé (AC13), jamais sur `<body>` ───
    if (!servie) return
    attente.current = null
    const voulu = servie.focus
    if (!voulu) return
    const racine = racineRef.current ?? document
    const trouver = (selecteur: string) => {
      const el = racine.querySelector<HTMLElement>(selecteur)
      return el && !(el as HTMLButtonElement).disabled ? el : null
    }
    const ajouter = () => trouver('[data-commande="ajouter"]')
    let el: HTMLElement | null = null
    if ('cible' in voulu) {
      el = voulu.cible === 'titre' ? trouver(`[data-titre-section="${voulu.section}"]`) : ajouter()
    } else {
      const sur = (c: Commande) => trouver(`[data-ligne="${voulu.ligne}"][data-commande="${c}"]`)
      el =
        sur(voulu.commande) ??
        (OPPOSEE[voulu.commande] ? sur(OPPOSEE[voulu.commande]!) : null) ??
        sur('monter') ??
        sur('descendre') ??
        sur('deplacer') ??
        racine.querySelector<HTMLElement>(`[data-ligne-cadre="${voulu.ligne}"] input, [data-ligne-cadre="${voulu.ligne}"] button`)
    }
    ;(el ?? ajouter() ?? racine.querySelector<HTMLElement>('button:not([disabled]), input'))?.focus()
  })

  /** Le seul point d'émission des gestes : chacun remplace l'attente du précédent. */
  const geste = (f: (b: Bloc[]) => Bloc[], annonce: string | null = null, focus: Focus | null = null) => {
    attente.current = { avant: blocs, focus, annonce }
    onGeste(f)
  }

  // ─── Gestes ───
  const surMonter = (ligne: string) => geste((b) => monter(b, ligne), ligne, { ligne, commande: 'monter' })
  const surDescendre = (ligne: string) => geste((b) => descendre(b, ligne), ligne, { ligne, commande: 'descendre' })
  const surDeplacerStat = (cle: string, destination: Conteneur) =>
    geste((b) => deplacerVers(b, cle, destination), cle, {
      ligne: cle,
      commande: 'deplacer',
    })
  const surDeplacerSection = (id: string, apres: string | null) =>
    geste((b) => deplacerSectionVers(b, id, apres), id, {
      ligne: id,
      commande: 'deplacer',
    })

  const surAjouter = () => {
    // L'`id` est tiré HORS du geste : le geste reste pur, même rejoué par React.
    const ids = new Set(sections.map((s) => s.id))
    const id = genererIdSection(ids, aleatoire)
    setOuvertes((o) => new Set([...o, id]))
    geste((b) => ajouterSection(b, (existants) => (existants.has(id) ? genererIdSection(existants, aleatoire) : id)).blocs, null, {
      cible: 'titre',
      section: id,
    })
  }

  const surProposer = () => {
    const propose = proposerLayout(monde, aplatirMonde({ blocs }), (existants) => genererIdSection(existants, aleatoire))
    geste(() => propose.blocs as Bloc[])
  }

  const surModifier = (id: string, patch: ChampsSection) => geste((b) => modifierSection(b, id, patch))

  const surSupprimer = (id: string) => {
    const index = blocs.findIndex((b) => b.type === 'section' && b.id === id)
    const section = blocs[index] as BlocSection | undefined
    setSuppression(null)
    if (!section) return
    setOuvertes((o) => new Set([...o].filter((x) => x !== id)))
    // Le premier graphique sorti ; pour une section vide, la ligne d'avant, sinon la première.
    const precedente = index > 0 ? blocs[index - 1] : undefined
    const premiere = blocs.find((b, j) => j !== index)
    const ligne =
      section.blocs[0]?.cle ??
      (precedente
        ? precedente.type === 'section'
          ? precedente.id
          : precedente.cle
        : premiere
          ? premiere.type === 'section'
            ? premiere.id
            : premiere.cle
          : null)
    geste((b) => supprimerSection(b, id), null, ligne ? { ligne, commande: 'monter' } : { cible: 'ajouter' })
  }

  // ─── Glisser ───
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 5 } }))
  const pointeur = useRef<{ x: number; y: number } | null>(null)

  /**
   * Le pointeur dans une ligne : cette ligne (une ligne l'emporte sur la zone qui la contient). Entre
   * deux lignes de la liste : la plus proche. Hors de la liste : rien, le dépôt ne change rien.
   */
  const detection = useCallback<CollisionDetection>((args) => {
    pointeur.current = args.pointerCoordinates
    const dedans = pointerWithin(args)
    if (dedans.length > 0) {
      const lignes = dedans.filter((c) => !String(c.id).startsWith(PREFIXE_ZONE))
      return lignes.length > 0 ? lignes : dedans
    }
    const r = listeRef.current?.getBoundingClientRect()
    const p = args.pointerCoordinates
    if (!r || !p || p.x < r.left || p.x > r.right || p.y < r.top || p.y > r.bottom) return []
    return closestCenter(args)
  }, [])

  const survolDe = (over: Over | null): Survol | null => {
    if (!over) return null
    const id = String(over.id)
    if (id.startsWith(PREFIXE_ZONE)) return { zone: id.slice(PREFIXE_ZONE.length) }
    const containerId = over.data?.current?.sortable?.containerId as string | undefined
    const conteneur: Conteneur | undefined =
      containerId === ID_RACINE ? null : containerId?.startsWith(PREFIXE_CONTENU) ? containerId.slice(PREFIXE_CONTENU.length) : undefined
    const p = pointeur.current
    const moitie = p && over.rect ? (p.y < over.rect.top + over.rect.height / 2 ? 'haute' : 'basse') : undefined
    return { id, conteneur, moitie }
  }

  const surDebut = (e: DragStartEvent) => setActif(String(e.active.id))
  const surMouvement = (e: DragMoveEvent) => {
    const suivante = cibleDeGlisser(blocs, String(e.active.id), survolDe(e.over))
    setCible((c) => (c?.conteneur === suivante?.conteneur && c?.index === suivante?.index ? c : suivante))
  }
  const surFin = (e: DragEndEvent) => {
    const ligne = String(e.active.id)
    const survol = survolDe(e.over)
    setActif(null)
    setCible(null)
    pointeur.current = null
    if (!modifiable) return
    // Un dépôt qui ne change rien n'émet aucun geste : son attente ne serait jamais servie et volerait
    // le focus, avec une annonce périmée, au prochain changement d'arbre venu d'ailleurs.
    if (deplacerParGlisser(blocs, ligne, survol) === blocs) return
    geste((b) => deplacerParGlisser(b, ligne, survol), ligne, {
      ligne,
      commande: 'monter',
    })
  }
  const surAnnulation = () => {
    setActif(null)
    setCible(null)
  }

  // ─── Rendu ───
  const rowProps = {
    showVisibleByDefault,
    showAccordion,
    showDisponibilite,
    world,
    kpiPlacement,
    onKpiPlacementChange,
    rappelsInfo,
    reglagesItem,
  }

  /** La ligne d'insertion, à l'index `index` du conteneur (compté sans la ligne glissée). */
  const insertion = (conteneur: Conteneur, index: number) =>
    actif !== null && cible !== null && cible.conteneur === conteneur && cible.index === index ? (
      <div aria-hidden="true" data-testid="ligne-insertion" className="h-0.5 rounded-full bg-(--color-accent-ink)" />
    ) : null

  const commandesDeplacement = (ligne: string, conteneur: Conteneur) => {
    const nom = nomDe(ligne)
    return (
      <>
        <button
          type="button"
          data-ligne={ligne}
          data-commande="monter"
          aria-label={L.monter(nom)}
          disabled={!peutMonter(blocs, ligne)}
          onClick={() => surMonter(ligne)}
          className={BOUTON_ICONE}
        >
          <ArrowUp size={14} aria-hidden="true" />
        </button>
        <button
          type="button"
          data-ligne={ligne}
          data-commande="descendre"
          aria-label={L.descendre(nom)}
          disabled={!peutDescendre(blocs, ligne)}
          onClick={() => surDescendre(ligne)}
          className={BOUTON_ICONE}
        >
          <ArrowDown size={14} aria-hidden="true" />
        </button>
        <DeplacerVers
          ligne={ligne}
          nom={nom}
          options={
            sections.some((s) => s.id === ligne)
              ? [
                  { valeur: '', libelle: L.enPremier },
                  ...sections.filter((s) => s.id !== ligne).map((s) => ({ valeur: s.id, libelle: L.apres(s.titre) })),
                ]
              : [{ valeur: '', libelle: L.horsSection }, ...sections.map((s) => ({ valeur: s.id, libelle: s.titre }))]
          }
          initiale={conteneur ?? ''}
          onDeplacer={(valeur) =>
            sections.some((s) => s.id === ligne) ? surDeplacerSection(ligne, valeur || null) : surDeplacerStat(ligne, valeur || null)
          }
        />
      </>
    )
  }

  const rendreStat = (cle: string, conteneur: Conteneur) => {
    const item = parCle.get(cle)
    if (!item) return null
    const l = largeur(cle)
    return (
      <div key={cle} data-ligne-cadre={cle}>
        <SortableRow
          item={item}
          items={items}
          onChange={onItemsChange}
          {...rowProps}
          deplacable={modifiable}
          expanded={expanded.has(cle)}
          onToggleExpand={() => setExpanded((e) => (e.has(cle) ? new Set([...e].filter((k) => k !== cle)) : new Set([...e, cle])))}
          infoOverride={infoOverrides?.[cle]}
          infoEnregistree={infoEnregistrees?.[cle]}
          onInfoChange={onInfoChange}
          commandesEditeur={
            <>
              {modifiable && commandesDeplacement(cle, conteneur)}
              {l && <span className="text-xs text-(--admin-text-muted) whitespace-nowrap">{L.largeur[l]}</span>}
              {nouvelles.has(cle) && (
                <>
                  <span className="rounded bg-(--admin-note)/10 px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-(--admin-note)">
                    {L.nouveau}
                  </span>
                  <span className="text-xs text-(--admin-text-muted)">{L.aideNouveau}</span>
                </>
              )}
            </>
          }
        />
      </div>
    )
  }

  /** Une suite de graphiques hors section, nommée par son intercalaire. */
  const rendreSuite = (cles: string[], numero: number, depart: number) => {
    const idIntercalaire = `${idBase}-suite-${numero}`
    let k = depart
    return (
      <div key={`suite-${cles[0]}`} role="group" aria-labelledby={idIntercalaire} className="space-y-2">
        <p id={idIntercalaire} className="text-[10px] font-semibold uppercase tracking-wide text-(--admin-text-muted)">
          {L.horsSection}
        </p>
        {cles.map((cle) => {
          const avant = cle === actif ? null : insertion(null, k)
          if (cle !== actif) k++
          return (
            <div key={cle} className="space-y-2">
              {avant}
              {rendreStat(cle, null)}
            </div>
          )
        })}
      </div>
    )
  }

  const etatVide = sections.length === 0
  const ajoutPossible = peutAjouterSection(blocs)
  const idRaisonAjout = `${idBase}-raison-ajout`
  const idAideProposer = `${idBase}-aide-proposer`

  const boutonAjouter = (
    <span className="inline-flex flex-wrap items-center gap-2">
      <button
        type="button"
        data-commande="ajouter"
        onClick={surAjouter}
        disabled={!ajoutPossible}
        aria-describedby={ajoutPossible ? undefined : idRaisonAjout}
        className={`${BOUTON} inline-flex items-center gap-1`}
      >
        <span aria-hidden="true">+</span>
        {L.ajouter}
      </button>
      {!ajoutPossible && (
        <span id={idRaisonAjout} className="text-xs text-(--admin-text-muted)">
          {L.ajouterImpossible}
        </span>
      )}
    </span>
  )

  // La racine, segment par segment, avec la ligne d'insertion à l'index de racine (compté sans la ligne glissée).
  let indexRacine = 0
  let numeroSuite = 0
  const contenuRacine = segments.map((seg) => {
    if (seg.type === 'suite') {
      const depart = indexRacine
      indexRacine += seg.cles.filter((c) => c !== actif).length
      return rendreSuite(seg.cles, numeroSuite++, depart)
    }
    const s = seg.section
    const avant = s.id === actif ? null : insertion(null, indexRacine)
    if (s.id !== actif) indexRacine++
    return (
      <div key={s.id} className="space-y-2">
        {avant}
        <SectionEditeur
          section={s}
          monde={monde}
          modifiable={modifiable}
          titreVide={vides.has(s.id)}
          titreDouble={doubles.has(s.id)}
          compte={libelleCompte(compterGraphiques(s, (cle) => parCle.get(cle)?.enabled !== false))}
          phrase={phrases.get(s.id) ?? null}
          ouverte={ouvertes.has(s.id)}
          onBasculer={() => setOuvertes((o) => (o.has(s.id) ? new Set([...o].filter((x) => x !== s.id)) : new Set([...o, s.id])))}
          onModifier={(patch) => surModifier(s.id, patch)}
          enSuppression={suppression === s.id}
          onDemanderSuppression={() => setSuppression(s.id)}
          onGarder={() => setSuppression(null)}
          onSupprimer={() => surSupprimer(s.id)}
          commandes={modifiable ? commandesDeplacement(s.id, null) : null}
        >
          {(() => {
            let k = 0
            return (
              <>
                {s.blocs.map((b) => {
                  const avantStat = b.cle === actif ? null : insertion(s.id, k)
                  if (b.cle !== actif) k++
                  return (
                    <div key={b.cle} className="space-y-2">
                      {avantStat}
                      {rendreStat(b.cle, s.id)}
                    </div>
                  )
                })}
                {insertion(s.id, k)}
              </>
            )
          })()}
        </SectionEditeur>
      </div>
    )
  })

  const actifItem = actif ? parCle.get(actif) : undefined
  const actifSection = actif ? sections.find((s) => s.id === actif) : undefined

  return (
    <div ref={racineRef} className="space-y-3">
      <p className="text-xs text-(--admin-text-muted)">{L.aideCarte}</p>

      {etatVide && (
        <div className="space-y-2 rounded-md border border-dashed border-black/20 p-3">
          <p className="text-sm text-(--admin-text)">{L.etatVide}</p>
          {modifiable && (
            <div className="flex flex-wrap items-start gap-2">
              {boutonAjouter}
              <button type="button" onClick={surProposer} aria-describedby={idAideProposer} className={BOUTON}>
                {L.proposer}
              </button>
            </div>
          )}
          {modifiable && (
            <p id={idAideProposer} className="text-xs text-(--admin-text-muted)">
              {L.aideProposer}
            </p>
          )}
        </div>
      )}

      <DndContext
        sensors={sensors}
        collisionDetection={detection}
        onDragStart={surDebut}
        onDragMove={surMouvement}
        onDragEnd={surFin}
        onDragCancel={surAnnulation}
      >
        <SortableContext id={ID_RACINE} items={blocs.map((b) => (b.type === 'section' ? b.id : b.cle))} strategy={SANS_DECALAGE}>
          <div ref={listeRef} className="space-y-3" data-testid="editeur-layout">
            {contenuRacine}
            {insertion(null, indexRacine)}
            {orphelins.length > 0 && (
              <div role="group" aria-labelledby={`${idBase}-orphelins`} className="space-y-2">
                <p id={`${idBase}-orphelins`} className="text-[10px] font-semibold uppercase tracking-wide text-(--admin-text-muted)">
                  {L.horsSection}
                </p>
                {orphelins.map((item) => (
                  <SortableRow
                    key={item.key}
                    item={item}
                    items={items}
                    onChange={onItemsChange}
                    {...rowProps}
                    deplacable={false}
                    expanded={expanded.has(item.key)}
                    onToggleExpand={() =>
                      setExpanded((e) => (e.has(item.key) ? new Set([...e].filter((k) => k !== item.key)) : new Set([...e, item.key])))
                    }
                    infoOverride={infoOverrides?.[item.key]}
                    infoEnregistree={infoEnregistrees?.[item.key]}
                    onInfoChange={onInfoChange}
                  />
                ))}
              </div>
            )}
          </div>
        </SortableContext>

        <DragOverlay>
          {actifItem ? (
            <SortableRow
              item={actifItem}
              items={items}
              onChange={() => {}}
              {...rowProps}
              expanded={false}
              onToggleExpand={() => {}}
              overlay
              commandesEditeur={null}
            />
          ) : actifSection ? (
            <div inert className="flex items-center gap-3 rounded-lg border border-black/15 bg-white p-3 shadow-lg">
              <GripVertical size={16} aria-hidden="true" className="text-(--admin-text-muted)" />
              <span
                aria-hidden="true"
                className="w-1 self-stretch rounded-full"
                style={{
                  background: `var(${JETONS_COULEUR_SECTION[actifSection.style?.couleur ?? 'accent'].couleur})`,
                }}
              />
              <span className="text-sm font-semibold text-(--admin-text)">{actifSection.titre}</span>
            </div>
          ) : null}
        </DragOverlay>
      </DndContext>

      {modifiable && !etatVide && <div>{boutonAjouter}</div>}
    </div>
  )
}

// ─── « Déplacer vers » : un choix, puis un bouton (AC13) ─────────────────────

function DeplacerVers({
  ligne,
  nom,
  options,
  initiale,
  onDeplacer,
}: {
  ligne: string
  nom: Nom
  options: { valeur: string; libelle: string }[]
  initiale: string
  onDeplacer: (valeur: string) => void
}) {
  const [choix, setChoix] = useState(initiale)
  // Un choix qui n'existe plus (section supprimée) revient au premier.
  const valeur = options.some((o) => o.valeur === choix) ? choix : (options[0]?.valeur ?? '')
  return (
    <span className="inline-flex items-center gap-1">
      <select aria-label={L.deplacerVers(nom)} value={valeur} onChange={(e) => setChoix(e.target.value)} className={`${CHAMP} max-w-48`}>
        {options.map((o) => (
          <option key={o.valeur} value={o.valeur}>
            {o.libelle}
          </option>
        ))}
      </select>
      <button
        type="button"
        data-ligne={ligne}
        data-commande="deplacer"
        aria-label={L.deplacerNom(nom)}
        onClick={() => onDeplacer(valeur)}
        className={BOUTON}
      >
        {L.deplacer}
      </button>
    </span>
  )
}

// ─── La ligne de section (AC3), son panneau (AC6) et sa suppression (AC8) ────

function SectionEditeur({
  section,
  monde,
  modifiable,
  titreVide,
  titreDouble,
  compte,
  phrase,
  ouverte,
  onBasculer,
  onModifier,
  enSuppression,
  onDemanderSuppression,
  onGarder,
  onSupprimer,
  commandes,
  children,
}: {
  section: BlocSection
  monde: Monde
  modifiable: boolean
  titreVide: boolean
  titreDouble: boolean
  compte: string
  phrase: Phrase | null
  ouverte: boolean
  onBasculer: () => void
  onModifier: (patch: ChampsSection) => void
  enSuppression: boolean
  onDemanderSuppression: () => void
  onGarder: () => void
  onSupprimer: () => void
  commandes: ReactNode
  children: ReactNode
}) {
  const id = useId()
  const idTitre = `${id}-titre`
  const { setNodeRef, listeners, transform, transition, isDragging } = useSortable({ id: section.id, disabled: !modifiable })
  const zone = useDroppable({
    id: `${PREFIXE_ZONE}${section.id}`,
    disabled: !modifiable,
  })
  const supprimerRef = useRef<HTMLButtonElement>(null)
  const jeton = section.style?.couleur ?? 'accent'
  const vide = section.blocs.length === 0

  const garder = () => {
    onGarder()
    supprimerRef.current?.focus()
  }

  return (
    <div role="group" aria-labelledby={idTitre} data-editeur-section={section.id} data-ligne-cadre={section.id} className="space-y-2">
      <div
        ref={setNodeRef}
        style={{ transform: CSS.Transform.toString(transform), transition }}
        className={`rounded-lg border border-black/15 bg-white ${isDragging ? 'opacity-40' : ''}`}
      >
        <div className="flex items-center gap-3 p-3">
          {modifiable ? (
            <span {...listeners} aria-hidden="true" className="shrink-0 text-(--admin-text-muted) cursor-grab active:cursor-grabbing touch-none">
              <GripVertical size={16} />
            </span>
          ) : (
            <span className="w-4 shrink-0" aria-hidden="true" />
          )}
          {/* La barre de 4 px : la couleur du titre de la section, une donnée du tenant. */}
          <span
            aria-hidden="true"
            data-barre-section={section.id}
            className="w-1 self-stretch rounded-full"
            style={{
              background: `var(${JETONS_COULEUR_SECTION[jeton].couleur})`,
            }}
          />
          <h3 id={idTitre} className="min-w-0 flex-1 truncate text-sm font-semibold text-(--admin-text)">
            {section.titre}
          </h3>
          <span className="shrink-0 whitespace-nowrap text-xs text-(--admin-text-muted)">{compte}</span>
          {modifiable && (
            <>
              <button
                type="button"
                data-ligne={section.id}
                data-commande="modifier"
                aria-expanded={ouverte}
                aria-label={L.modifierSection(section.titre)}
                onClick={onBasculer}
                className={BOUTON}
              >
                {L.modifier}
              </button>
              <button
                ref={supprimerRef}
                type="button"
                data-ligne={section.id}
                data-commande="supprimer"
                aria-label={L.supprimerSection(section.titre)}
                onClick={onDemanderSuppression}
                className={BOUTON}
              >
                {L.supprimer}
              </button>
            </>
          )}
        </div>
        {commandes && <div className="-mt-1 flex flex-wrap items-center gap-2 pl-[44px] pr-3 pb-2">{commandes}</div>}
        {phrase && (
          <div className="px-3 pb-3">
            <AdminNotice ton={phrase.ton}>{phrase.texte}</AdminNotice>
          </div>
        )}
      </div>

      {modifiable && ouverte && (
        <PanneauSection section={section} monde={monde} titreVide={titreVide} titreDouble={titreDouble} onModifier={onModifier} />
      )}

      {enSuppression && <ConfirmationSuppression titre={section.titre} n={section.blocs.length} onGarder={garder} onSupprimer={onSupprimer} />}

      <div
        ref={zone.setNodeRef}
        data-zone-section={section.id}
        className={`ml-6 space-y-2 rounded-lg ${vide ? 'min-h-12' : ''} ${zone.isOver ? 'ring-1 ring-black/20' : ''}`}
      >
        <SortableContext id={`${PREFIXE_CONTENU}${section.id}`} items={section.blocs.map((b) => b.cle)} strategy={SANS_DECALAGE}>
          {children}
        </SortableContext>
        {vide && modifiable && (
          <p className="rounded-lg border border-dashed border-black/20 p-3 text-xs italic text-(--admin-text-muted)">{L.zoneDepot}</p>
        )}
      </div>
    </div>
  )
}

function PanneauSection({
  section,
  monde,
  titreVide,
  titreDouble,
  onModifier,
}: {
  section: BlocSectionEspece
  monde: Monde
  titreVide: boolean
  titreDouble: boolean
  onModifier: (patch: ChampsSection) => void
}) {
  const id = useId()
  const nomRadio = `couleur-${id}`
  const nomDispo = `dispo-${id}`
  const message = titreVide ? L.titreVide : titreDouble ? L.titreDouble : null
  const couleur: CouleurSection | 'defaut' = section.style?.couleur ?? 'defaut'
  const dispo: Disponibilite = section.disponibilite ?? 'both'

  return (
    <div className="ml-6 space-y-3 rounded-lg border border-black/15 bg-white p-3" data-panneau-section={section.id}>
      <div className="space-y-1">
        <label htmlFor={`${id}-titre`} className="block text-xs font-medium text-(--admin-text)">
          {L.champTitre}
        </label>
        <input
          id={`${id}-titre`}
          type="text"
          required
          data-titre-section={section.id}
          value={section.titre}
          maxLength={120}
          aria-invalid={message ? true : undefined}
          aria-describedby={message ? `${id}-message` : undefined}
          onChange={(e) => onModifier({ titre: e.target.value })}
          onBlur={(e) => {
            if (e.target.value.trim() !== e.target.value) onModifier({ titre: e.target.value.trim() })
          }}
          className={`${CHAMP} w-full`}
        />
        {message && (
          <p id={`${id}-message`} className="text-xs text-(--admin-danger)">
            {message}
          </p>
        )}
      </div>

      <div className="space-y-1">
        <label htmlFor={`${id}-description`} className="block text-xs font-medium text-(--admin-text)">
          {L.champDescription}
        </label>
        <textarea
          id={`${id}-description`}
          value={section.description ?? ''}
          maxLength={300}
          rows={2}
          aria-describedby={`${id}-aide-description`}
          onChange={(e) =>
            onModifier({
              description: e.target.value === '' ? undefined : e.target.value,
            })
          }
          className={`${CHAMP} w-full`}
        />
        <p id={`${id}-aide-description`} className="text-xs text-(--admin-text-muted)">
          {L.aideDescription}
        </p>
      </div>

      <fieldset className="space-y-1">
        <legend className="mb-1 text-xs font-medium text-(--admin-text)">{L.couleur}</legend>
        {(['defaut', 'accent', 'primaire'] as const).map((choix) => (
          <div key={choix} className="flex flex-wrap items-center gap-x-2 text-xs">
            <label className="flex items-center gap-2 text-(--admin-text)">
              <input
                type="radio"
                name={nomRadio}
                value={choix}
                checked={couleur === choix}
                aria-describedby={choix === 'defaut' ? `${id}-aide-couleur` : undefined}
                onChange={() =>
                  onModifier({
                    couleur: choix === 'defaut' ? undefined : choix,
                  })
                }
              />
              {/* La pastille : la couleur du tenant, contour à 3:1 sur le fond de la carte (WCAG 1.4.11). */}
              <span
                aria-hidden="true"
                data-pastille={choix}
                className="h-3.5 w-3.5 shrink-0 rounded-full border border-black/55"
                style={{
                  background: `var(${JETONS_COULEUR_SECTION[choix === 'defaut' ? 'accent' : choix].couleur})`,
                }}
              />
              <span>{L.couleurs[choix]}</span>
            </label>
            {choix === 'defaut' && (
              <span id={`${id}-aide-couleur`} className="text-(--admin-text-muted)">
                {L.aideCouleurDefaut}
              </span>
            )}
          </div>
        ))}
      </fieldset>

      {monde === 'espece' && (
        <>
          <fieldset className="space-y-1">
            <legend className="mb-1 text-xs font-medium text-(--admin-text)">{L.disponibilite}</legend>
            <div className="flex flex-wrap gap-3">
              {(['espece', 'taxon', 'both'] as const).map((choix) => (
                <label key={choix} className="flex items-center gap-1.5 text-xs text-(--admin-text)">
                  <input
                    type="radio"
                    name={nomDispo}
                    value={choix}
                    checked={dispo === choix}
                    onChange={() =>
                      // « Espèce » cache le seuil de rang : il n'en garde aucun, on n'écrit que ce qui est affiché.
                      onModifier(
                        choix === 'espece'
                          ? {
                              disponibilite: choix,
                              min_rang: undefined,
                              min_rang_sens: undefined,
                            }
                          : {
                              disponibilite: choix === 'both' ? undefined : choix,
                            },
                      )
                    }
                  />
                  {L.disponibilites[choix]}
                </label>
              ))}
            </div>
          </fieldset>

          {dispo !== 'espece' && (
            <fieldset className="space-y-1">
              <legend className="mb-1 text-xs font-medium text-(--admin-text)">{L.seuilRang}</legend>
              <div className="flex items-center gap-1.5">
                <label htmlFor={`${id}-rang`} className="text-xs text-(--admin-text-muted)">
                  {section.min_rang && section.min_rang_sens === 'bas' ? L.jusqua : L.des}
                </label>
                <select
                  id={`${id}-rang`}
                  value={section.min_rang ?? ''}
                  onChange={(e) => {
                    const v = e.target.value as TaxonRangSupra | ''
                    onModifier(v ? { min_rang: v } : { min_rang: undefined, min_rang_sens: undefined })
                  }}
                  className={CHAMP}
                >
                  <option value="">{L.tousRangs}</option>
                  {TAXON_RANGS_SUPRA.map((r) => (
                    <option key={r} value={r}>
                      {RANG_LIBELLE[r]}
                    </option>
                  ))}
                </select>
                {section.min_rang && (
                  <button
                    type="button"
                    aria-label={L.inverserSeuil(section.titre)}
                    aria-pressed={section.min_rang_sens === 'bas'}
                    onClick={() =>
                      onModifier({
                        min_rang_sens: section.min_rang_sens === 'bas' ? undefined : 'bas',
                      })
                    }
                    className={BOUTON_ICONE}
                  >
                    <ArrowUpDown size={14} aria-hidden="true" />
                  </button>
                )}
              </div>
            </fieldset>
          )}
        </>
      )}
    </div>
  )
}

function ConfirmationSuppression({ titre, n, onGarder, onSupprimer }: { titre: Nom; n: number; onGarder: () => void; onSupprimer: () => void }) {
  const id = useId()
  const gardeRef = useRef<HTMLButtonElement>(null)

  useEffect(() => {
    gardeRef.current?.focus()
  }, [])

  // Échap vaut « Garder », même si le focus a quitté le bloc (pas de piège de focus).
  useEffect(() => {
    const surTouche = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return
      e.preventDefault()
      onGarder()
    }
    document.addEventListener('keydown', surTouche)
    return () => document.removeEventListener('keydown', surTouche)
  }, [onGarder])

  return (
    <div
      role="alertdialog"
      aria-labelledby={`${id}-question`}
      aria-describedby={`${id}-phrase`}
      className="ml-6 space-y-2 rounded-md border border-(--admin-warning) bg-white p-3"
    >
      <p id={`${id}-question`} className="text-sm font-semibold text-(--admin-text)">
        {L.questionSuppression(titre)}
      </p>
      <p id={`${id}-phrase`} className="text-xs text-(--admin-text-muted)">
        {n === 0 ? L.suppressionVide : n === 1 ? L.suppressionUn : L.suppressionN(n)}
      </p>
      <div className="flex flex-wrap gap-2">
        <button ref={gardeRef} type="button" onClick={onGarder} className={BOUTON}>
          {L.garder}
        </button>
        <button type="button" onClick={onSupprimer} className={BOUTON}>
          {L.confirmerSuppression}
        </button>
      </div>
    </div>
  )
}
