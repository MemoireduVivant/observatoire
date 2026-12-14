// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * **Les fonctions en construction**, une seule source pour l'admin : déjà réglables, pas finies.
 *
 * À l'inverse des capacités en test (`beta_features`), aucune n'est gardée par un interrupteur : la
 * fonction se règle là où elle s'applique (disposition d'un monde, bloc de fiche) et le badge le dit
 * à l'administrateur. Rien ne change pour le visiteur.
 *
 * Sortir une fonction de la construction : retirer sa clé de l'ensemble qui la porte ET sa ligne de
 * `FONCTIONS_EN_CONSTRUCTION`, dans ce fichier seul. Les noms recopiés ici sont confrontés au
 * libellé de la disposition et au registre des fiches par le test de la carte.
 */
import type { AppMode } from '@/lib/appModeCore'
import type { Disposition } from '@/lib/layoutConfig'
import { mondePublie, type HrefAdmin, type MondeNavAdmin } from './adminNav'

/** Dispositions de page en construction, badgées dans Graphiques › Disposition de la page. */
export const DISPOSITIONS_EN_CONSTRUCTION: ReadonlySet<Disposition> = new Set<Disposition>(['lateral'])

/** Blocs de fiche (clés du registre) en construction, badgés dans la liste des graphiques des espèces. */
export const BLOCS_FICHE_EN_CONSTRUCTION: ReadonlySet<string> = new Set(['fiche.capsule'])

export interface FonctionEnConstruction {
  nom: string
  aide: string
  /** Un lien par monde où la fonction se règle : la carte ne garde que ceux des mondes publiés. */
  liens: readonly { href: HrefAdmin; libelle: string; monde: MondeNavAdmin }[]
}

/** La carte « En construction » de Fonctions en test, dans l'ordre d'affichage. */
export const FONCTIONS_EN_CONSTRUCTION: readonly FonctionEnConstruction[] = [
  {
    nom: 'Bandeau latéral',
    aide: 'Disposition des pages territoire et des fiches espèce et taxon : une colonne à gauche porte le titre, les filtres et le sommaire. Désactivée par défaut, elle se choisit monde par monde dans « Disposition de la page ».',
    liens: [
      { href: '/admin/territoires/graphiques', libelle: 'Choisir la disposition des pages territoire', monde: 'territoire' },
      { href: '/admin/especes/graphiques', libelle: 'Choisir la disposition des fiches espèce et taxon', monde: 'espece' },
    ],
  },
  {
    nom: 'Le saviez-vous ?',
    aide: 'Bloc d’anecdotes des fiches espèce et taxon. Activé par défaut, vos visiteurs le voient déjà : pour le retirer, désactivez l’interrupteur « Activée » de sa ligne.',
    liens: [{ href: '/admin/especes/graphiques', libelle: 'Activer ou désactiver le bloc dans les graphiques des espèces', monde: 'espece' }],
  },
]

/** Les fonctions dont un monde de réglage est publié, avec ces seuls liens (patron de `groupesVisibles`). */
export function fonctionsPubliees(appMode: AppMode): FonctionEnConstruction[] {
  return FONCTIONS_EN_CONSTRUCTION.map((f) => ({ ...f, liens: f.liens.filter((l) => mondePublie(l.monde, appMode)) })).filter(
    (f) => f.liens.length > 0,
  )
}

const TITRE_BADGE = 'Fonction en construction : son fonctionnement et sa présentation peuvent encore changer.'

/**
 * Le badge, informatif et non une action : `<span>` nu, sans `role` (patron de `BetaBadge`). Le
 * contrôle qu'il qualifie le cite par `id` dans son `aria-describedby`, son nom accessible reste
 * le seul libellé. Contour sur le jeton `--admin-warning`, jamais l'aplat ambre de `BetaBadge` :
 * « Bêta » est éteint par défaut, une fonction en construction peut être déjà servie.
 */
export function BadgeEnConstruction({ id, testId, className = '' }: { id?: string; testId?: string; className?: string }) {
  return (
    <span
      id={id}
      data-testid={testId}
      title={TITRE_BADGE}
      className={`text-xs font-semibold uppercase tracking-wide px-1.5 py-0.5 rounded border border-(--admin-warning) bg-(--admin-warning)/8 text-(--admin-warning) whitespace-nowrap ${className}`}
    >
      En construction
    </span>
  )
}
