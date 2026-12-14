// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

// preview-lien-exempt: lien de NAVIGATION ADMIN vers « Page Espèces », l'écran admin lit la
// configuration RÉELLE, jamais un preview (BAS-0, décision 5 ; `avecPreview` refuse `/admin*`).
import Link from 'next/link'
import { ArrowDown, ArrowUp } from 'lucide-react'
import { AdminNotice } from './AdminNotice'
import { MAX_COLONNES_LR, normaliserCleColonneLr } from '@/lib/colonnesLr'
import { formatNumberFull } from '@/utils/formatters'

/** Une Liste rouge de l'observatoire, nommée comme l'en-tête de sa colonne, avec son volume. */
export interface ListeColonneAdmin {
  cle: string
  libelle: string
  /** Espèces de l'observatoire (tout le catalogue, pas un territoire) qui figurent sur la liste. */
  nbEspeces: number
}

/**
 * Rubrique « Colonnes de Listes rouges » du panneau « Personnaliser » de la stat « Espèces
 * patrimoniales » (story `backlog-liste-patrimoniale-colonnes-lr`, AC9).
 *
 * Amendée le 2026-10-11 : le tableau montre les
 * listes COCHÉES et elles seules, la colonne « Statut LR » n'est plus imposée à côté. Toutes les
 * options sont des cases, dans UNE liste : les cochées en tête, numérotées dans l'ordre des
 * colonnes, avec leurs flèches ; les autres ensuite.
 *
 * Sans réglage, la Liste rouge privilégiée (`listePreferee`, gatée par l'appelant) se montre
 * cochée : c'est la colonne « Statut LR » que le tableau rend par défaut. Revenir à elle seule,
 * c'est revenir au défaut (`undefined`) ; seule cochée, sa case ne se décoche pas (ce serait sans
 * effet). Une privilégiée absente de l'inventaire n'est pas cochée d'office.
 *
 * Inclusion ORDONNÉE (R3) : trois listes au plus, l'ordre est celui des colonnes. Une liste réglée
 * que la base ne porte plus reste affichée, signalée « absente de la base » : l'écran avertit, il
 * ne répare pas (R4). Le tableau l'ignore à la lecture.
 *
 * ⚠️ Champ vide ⇒ `undefined`, jamais `[]` : décocher la dernière colonne revient exactement à la
 * valeur jamais réglée, et la barre d'enregistrement ne compte alors rien.
 */
export function ReglageColonnesLr({
  valeur,
  onChange,
  listes,
  listePreferee = null,
}: {
  valeur: readonly string[] | undefined
  onChange: (suivant: string[] | undefined) => void
  listes: readonly ListeColonneAdmin[]
  /** Liste rouge privilégiée de l'instance, déjà gatée (`gateListePreferee`), ou `null`. */
  listePreferee?: string | null
}) {
  const parCle = new Map(listes.map((l) => [normaliserCleColonneLr(l.cle), l]))
  const preferee = listePreferee ? normaliserCleColonneLr(listePreferee) : null
  const prefereeListee = preferee !== null && parCle.has(preferee)
  const reglees = (valeur ?? []).map(normaliserCleColonneLr)
  // Sans réglage, la colonne par défaut est la privilégiée : elle se montre cochée.
  const choisies = reglees.length > 0 ? reglees : prefereeListee ? [preferee] : []
  const plein = choisies.length >= MAX_COLONNES_LR
  // Inventaire illisible (`listes` vide) : on ne sait rien de la base, donc on ne dit pas qu'une
  // liste en « est absente » (faux avertissement).
  const inventaireLu = listes.length > 0
  const estDefaut = (cles: readonly string[]) => cles.length === 0 || (prefereeListee && cles.length === 1 && cles[0] === preferee)
  const publier = (cles: string[]) => onChange(estDefaut(cles) ? undefined : cles)

  const basculer = (cle: string) =>
    publier(choisies.includes(cle) ? choisies.filter((c) => c !== cle) : [...choisies, cle])
  const deplacer = (index: number, sens: -1 | 1) => {
    const suivant = [...choisies]
    const cible = index + sens
    if (cible < 0 || cible >= suivant.length) return
    ;[suivant[index], suivant[cible]] = [suivant[cible], suivant[index]]
    publier(suivant)
  }

  const nonCochees = listes.map((l) => normaliserCleColonneLr(l.cle)).filter((c) => !choisies.includes(c))
  const ligne = (cle: string) => {
    const liste = parCle.get(cle)
    const absente = inventaireLu && !liste
    const index = choisies.indexOf(cle)
    const cochee = index >= 0
    // Seule cochée et privilégiée : la décocher ramènerait au même défaut, la case ne bouge pas.
    const verrouillee = cochee && choisies.length === 1 && cle === preferee
    const bloquee = (!cochee && plein) || verrouillee
    const nom = liste ? liste.libelle : absente ? 'Liste rouge absente de la base' : 'Liste rouge non vérifiable'
    return (
      <li key={cle} className="flex items-start gap-2 text-sm text-(--admin-text)">
        <span className="w-5 shrink-0 text-right text-xs text-(--admin-text-muted) mt-0.5">{cochee ? `${index + 1}.` : ''}</span>
        <label className={`flex flex-1 items-start gap-2 ${bloquee ? (verrouillee ? '' : 'opacity-50') : 'cursor-pointer'}`}>
          <input type="checkbox" checked={cochee} disabled={bloquee} onChange={() => basculer(cle)} className="mt-0.5" />
          <span>
            <span>
              {liste
                ? `${liste.libelle} : ${formatNumberFull(liste.nbEspeces)} ${liste.nbEspeces > 1 ? 'espèces' : 'espèce'} de l’observatoire`
                : nom}
            </span>
            {cle === preferee && prefereeListee && (
              <span className="ml-1 text-xs text-(--admin-text-muted)" data-testid="colonnes-lr-privilegiee">
                (Liste rouge privilégiée)
              </span>
            )}
          </span>
        </label>
        {cochee && choisies.length > 1 && (
          <>
            <button
              type="button"
              onClick={() => deplacer(index, -1)}
              disabled={index === 0}
              aria-label={`Placer « ${liste?.libelle ?? 'cette colonne'} » plus à gauche`}
              className="p-1 rounded hover:bg-white/10 disabled:opacity-30"
            >
              <ArrowUp size={14} aria-hidden="true" />
            </button>
            <button
              type="button"
              onClick={() => deplacer(index, 1)}
              disabled={index === choisies.length - 1}
              aria-label={`Placer « ${liste?.libelle ?? 'cette colonne'} » plus à droite`}
              className="p-1 rounded hover:bg-white/10 disabled:opacity-30"
            >
              <ArrowDown size={14} aria-hidden="true" />
            </button>
          </>
        )}
      </li>
    )
  }

  return (
    <fieldset className="space-y-2" data-testid="reglage-colonnes-lr">
      <legend className="text-xs font-semibold uppercase tracking-wide text-(--admin-text-muted) mb-1">
        Colonnes de Listes rouges
      </legend>
      <p className="text-xs text-(--admin-text-muted)">
        Cochez les Listes rouges à montrer en colonnes : le tableau affiche celles-là, et seulement elles, dans
        l’ordre choisi. Par défaut, c’est la Liste rouge privilégiée, réglée sur la page{' '}
        <Link href="/admin/especes" className="font-medium underline">
          Espèces, réglage « Liste rouge privilégiée »
        </Link>
        . Le tableau est trié sur la première colonne. Les colonnes ne changent ni la sélection des espèces, ni
        les filtres : ils suivent toujours la Liste rouge privilégiée.
      </p>

      {inventaireLu && choisies.some((c) => !parCle.has(c)) && (
        <AdminNotice ton="avertissement" data-testid="colonnes-lr-absente">
          Une colonne choisie porte sur une Liste rouge que la base de l’observatoire ne contient plus :
          elle n’est pas affichée dans le tableau. Décochez-la ou laissez-la pour le jour où la liste
          reviendra.
        </AdminNotice>
      )}

      {listes.length === 0 ? (
        <>
          {choisies.length > 0 && <ul className="space-y-1">{choisies.map(ligne)}</ul>}
          <p className="text-xs text-(--admin-text-muted)">
            Les Listes rouges de l’observatoire n’ont pas pu être lues : aucune colonne à proposer.
          </p>
        </>
      ) : (
        <ul className="space-y-1">{[...choisies, ...nonCochees].map(ligne)}</ul>
      )}
      {plein && (
        <p className="text-xs text-(--admin-text-muted)" data-testid="colonnes-lr-plein">
          Trois colonnes au plus, sinon le tableau ne tient plus à l’écran : décochez-en une pour en choisir une autre.
        </p>
      )}
    </fieldset>
  )
}
