// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Registre de navigation de l'admin : l'Accueil, puis six groupes de pages, chacune avec son
 * libellé de menu et son icône.
 *
 * ⚠️ **Une seule liste**, lue par le menu (`AdminSidebar`), par l'en-tête de chaque page
 * (`AdminPage`, src/components/admin/kit : icône du h1 et fil d'Ariane) et par le titre du
 * document (`generateMetadata` du layout admin). Avant elle, quatre pages portaient dans leur h1
 * une icône différente de leur entrée de menu : deux listes divergent au premier écran ajouté.
 * Garde : `__tests__/adminNav.test.tsx`.
 *
 * Rangement (story backlog-admin-14a, S3-D2) : par MONDE. Un réglage qui touche les deux mondes
 * vit dans Général, jamais en double ; le groupe d'un monde que l'instance ne publie pas
 * disparaît du menu (`groupesVisibles`), sans grisé.
 *
 * Pas de `'use client'` : le module ne porte que des données, lisibles par une page serveur
 * comme par un composant client.
 */
import {
  Shield,
  Image,
  Palette,
  BarChart2,
  ChartColumn,
  Layers,
  Map,
  MapPinned,
  SlidersHorizontal,
  FileText,
  Share2,
  Trees,
  KeyRound,
  Home,
  Activity,
  Compass,
  LayoutList,
  Leaf,
  FlaskConical,
  type LucideIcon,
} from 'lucide-react'
import type { AppMode } from '@/lib/appModeCore'

export interface EntreeNavAdmin {
  href: string
  label: string
  icon: LucideIcon
}

/** Le monde que règle un groupe : le groupe disparaît du menu quand ce monde n'est pas publié. */
export type MondeNavAdmin = 'territoire' | 'espece'

export interface GroupeNavAdmin {
  id: string
  label: string
  monde?: MondeNavAdmin
  entrees: readonly EntreeNavAdmin[]
}

/** L'Accueil, hors groupe, en tête du menu. */
export const ENTREE_ACCUEIL = { href: '/admin', label: 'Accueil', icon: Home } as const satisfies EntreeNavAdmin

// ⚠️ « Fréquentation », JAMAIS « Statistiques » (story analytics-3, §Décision 1) : l'écran montre
// l'AUDIENCE du site public, et un libellé voisin de celui des graphiques serait une collision de
// sens pour un chargé de mission, qui cliquerait au hasard.
// ⚠️ Deux pages s'appellent « Graphiques » (une par monde) : c'est voulu (S3-D5). Le fil d'Ariane
// et le titre du document portent le chemin complet (« Territoires › Graphiques »), et le menu les
// distingue par leur groupe (`aria-labelledby`). Leurs icônes, elles, restent distinctes.
export const GROUPES_NAV = [
  {
    id: 'general',
    label: 'Général',
    entrees: [
      { href: '/admin/perimetre', label: 'Périmètre et accueil', icon: Compass },
      { href: '/admin/fiches', label: 'Présentation des fiches', icon: LayoutList },
      { href: '/admin/carte', label: 'Cartes', icon: Map },
      { href: '/admin/partage', label: 'Partage', icon: Share2 },
      { href: '/admin/textes', label: 'Textes et messages', icon: FileText },
    ],
  },
  {
    id: 'apparence',
    label: 'Apparence',
    entrees: [
      { href: '/admin/identite', label: 'Identité visuelle', icon: Image },
      { href: '/admin/couleurs', label: 'Couleurs', icon: Palette },
    ],
  },
  {
    id: 'territoires',
    label: 'Territoires',
    monde: 'territoire',
    entrees: [
      { href: '/admin/territoires', label: 'Types de territoire', icon: Layers },
      { href: '/admin/territoires/carte-accueil', label: 'Carte d’accueil', icon: MapPinned },
      { href: '/admin/territoires/graphiques', label: 'Graphiques', icon: BarChart2 },
      { href: '/admin/territoires/boutons-et-filtres', label: 'Boutons et filtres', icon: SlidersHorizontal },
    ],
  },
  {
    id: 'especes',
    label: 'Espèces',
    monde: 'espece',
    entrees: [
      { href: '/admin/especes', label: 'Page Espèces', icon: Trees },
      { href: '/admin/especes/fiche', label: 'Fiche espèce et taxon', icon: Leaf },
      { href: '/admin/especes/graphiques', label: 'Graphiques', icon: ChartColumn },
    ],
  },
  {
    id: 'fonctions',
    label: 'Fonctions et suivi',
    entrees: [
      { href: '/admin/fonctions-en-test', label: 'Fonctions en test', icon: FlaskConical },
      { href: '/admin/analytics', label: 'Fréquentation', icon: Activity },
    ],
  },
  {
    id: 'securite',
    label: 'Sécurité',
    entrees: [{ href: '/admin/securite', label: 'Sécurité', icon: Shield }],
  },
] as const satisfies readonly GroupeNavAdmin[]

/** Toutes les pages du menu public de l'admin, Accueil compris, dans l'ordre du menu. */
export const NAV_ITEMS: readonly EntreeNavAdmin[] = [
  ENTREE_ACCUEIL,
  ...(GROUPES_NAV as readonly GroupeNavAdmin[]).flatMap((g) => g.entrees),
]

export const OPERATOR_NAV_ITEMS = [
  { href: '/admin/operator/reset-password', label: 'Reset mdp client', icon: KeyRound },
] as const satisfies readonly EntreeNavAdmin[]

/** Chemin d'une page de l'admin présente au registre : `AdminPage` n'accepte que ceux-là. */
export type HrefAdmin =
  | typeof ENTREE_ACCUEIL.href
  | (typeof GROUPES_NAV)[number]['entrees'][number]['href']
  | (typeof OPERATOR_NAV_ITEMS)[number]['href']

const TOUTES_LES_ENTREES: readonly EntreeNavAdmin[] = [...NAV_ITEMS, ...OPERATOR_NAV_ITEMS]

function entreeDe(href: string): EntreeNavAdmin | undefined {
  return TOUTES_LES_ENTREES.find((e) => e.href === href)
}

/** Le groupe d'une page, ou `undefined` (Accueil, page opérateur, chemin inconnu). */
export function groupeDePage(href: string): GroupeNavAdmin | undefined {
  return (GROUPES_NAV as readonly GroupeNavAdmin[]).find((g) => g.entrees.some((e) => e.href === href))
}

/** Icône d'une page, la même que celle de son entrée de menu. */
export function iconeDePage(href: HrefAdmin): LucideIcon {
  const entree = entreeDe(href)
  // Inatteignable par le typage : `HrefAdmin` est dérivé du registre lui-même.
  if (!entree) throw new Error(`Page absente du registre de navigation admin : ${href}`)
  return entree.icon
}

/**
 * Le chemin d'une page dans le menu, du groupe à la page : `['Territoires', 'Graphiques']`.
 *
 * Une page hors groupe (Accueil, page opérateur) rend son seul libellé. Un groupe qui ne porte
 * qu'une page du même nom (Sécurité) ne se répète pas : « Sécurité », jamais « Sécurité › Sécurité ».
 * Un chemin inconnu rend `null`.
 */
export function cheminDePage(href: string): string[] | null {
  const entree = entreeDe(href)
  if (!entree) return null
  const groupe = groupeDePage(href)
  if (!groupe || groupe.label === entree.label) return [entree.label]
  return [groupe.label, entree.label]
}

/** Séparateur du fil d'Ariane et du titre du document. */
export const SEPARATEUR_CHEMIN = ' › '

/**
 * La page du registre que désigne une URL (`x-pathname` du layout, `usePathname` du menu), barre
 * finale tolérée (`trailingSlash: true`). `null` pour une URL hors du registre (connexion, etc.).
 */
export function hrefDepuisChemin(pathname: string | null | undefined): string | null {
  if (!pathname) return null
  const norm = pathname.replace(/\/+$/, '') || '/'
  return entreeDe(norm) ? norm : null
}

/**
 * Le monde que règle une page, ou `undefined` pour une page commune aux deux mondes.
 * Lu par la note « monde non publié » des pages Territoires et Espèces (AC4).
 */
export function mondeDePage(href: string): MondeNavAdmin | undefined {
  return groupeDePage(href)?.monde
}

/**
 * Le groupe d'un monde est-il publié par ce mode d'application ?
 *
 * ⚠️ Le mode est la configuration RÉELLE (`getAppMode()`), jamais le preview (BAS-0, décision 5) :
 * un visiteur du bac à sable qui règle « Territoires seul » dans son lien explore, il ne publie
 * pas, et garde le groupe Espèces à l'écran (AC-BAS-6).
 */
export function mondePublie(monde: MondeNavAdmin, appMode: AppMode): boolean {
  return appMode === 'dual' || appMode === monde
}

/** Les groupes que le menu affiche pour ce mode : celui d'un monde non publié disparaît entièrement. */
export function groupesVisibles(appMode: AppMode): readonly GroupeNavAdmin[] {
  return (GROUPES_NAV as readonly GroupeNavAdmin[]).filter((g) => !g.monde || mondePublie(g.monde, appMode))
}
