// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

'use client'

import { Fragment } from 'react'
import LienInterne from '@/components/LienInterne'
import { RANG_ORDER, type TaxonRangSupra } from '@/lib/taxonRang'
import { estRangVide } from '@/lib/taxonLignee'
import type { RangFilItem } from '@/lib/fiches/rangsFil'
import { taxonFicheHref } from '@/lib/ficheRoutes'
import { nomAffichableTaxon } from '@/lib/nomsFr/nomAffichableTaxon'

/**
 * ⚠️ **`RangFilItem` et `rangsFilDepuisIdentite` vivent dans `@/lib/fiches/rangsFil`**, un
 * module PUR — ce fichier est mocké par une quarantaine de tests de fiche, et un helper que
 * le CONTENU de la fiche appelle au rendu y serait `undefined` dans chacun d'eux. Le type est
 * ré-exporté ici pour les consommateurs historiques ; la FONCTION, jamais.
 */
export type { RangFilItem } from '@/lib/fiches/rangsFil'

/** Rang « courant » d'une fiche : `espece` (rien de courant dans le fil) ou un supra. */
export type FilRangCourant = 'espece' | TaxonRangSupra

export interface FilArianeTaxonomiqueProps {
  /** Rangs ordonnés règne→famille. Les labels vides sont omis. */
  rangs: RangFilItem[]
  /** Genre : texte seul, JAMAIS lié (décision D1). Affiché uniquement sur fiche espèce. */
  genre?: string | null
  /** Rang de la fiche en cours — détermine `aria-current` et la troncature. Défaut `espece`. */
  rangCourant?: FilRangCourant
  /**
   * Provenance écrite dans le `?from=` des liens générés — **la page COURANTE**
   * (`ficheCanonicalPath(rang, cdRef)`), jamais le `?from=` que la page a REÇU.
   *
   * ⚠️ **REQUIS, et c'est le point** (story `backlog-retour-fiche-monde-intrinseque`,
   * S3/D6). La prop était optionnelle : un maillon généré sans `?from=` faisait perdre
   * définitivement le contexte de retour, silencieusement — la page suivante n'avait
   * plus rien à défaire et son bouton retour repliait sur l'accueil. Un défaut
   * `undefined` rend cette faute écrivable ; la rendre requise la rend impossible.
   */
  fromHref: string
}

const RANG_LIBELLE: Record<TaxonRangSupra, string> = {
  regne: 'règne',
  phylum: 'phylum',
  classe: 'classe',
  ordre: 'ordre',
  famille: 'famille',
}

/**
 * Fil d'Ariane taxonomique CLIQUABLE — Story 9-6 (généralise le composant
 * READ-ONLY d'Epic 8, contrat « wrapper chaque rang dans un <a> sans casser le
 * markup »).
 *
 * Rendu par item :
 *  - rang === rangCourant (supra) → `<span aria-current="page">` non-cliquable
 *  - cdRef non-null               → `<Link>` préfetch vers `/taxon/{rang}/{cdRef}`
 *  - cdRef null                   → `<span>` texte (dégradation Epic 8)
 *
 * Troncature : seuls les rangs d'index ≤ index(rangCourant) sont rendus. Pour
 * `espece`, tout est rendu (l'espèce n'est pas un item du fil) et le genre suit.
 * Le genre n'a jamais de cd_ref (D1) : prop séparée, `<span>` italique gris.
 */
export function FilArianeTaxonomique({
  rangs,
  genre,
  rangCourant = 'espece',
  fromHref,
}: FilArianeTaxonomiqueProps) {
  // Index de coupe : pour `espece`, on garde tout (jusqu'à famille incluse).
  const cutIndex =
    rangCourant === 'espece'
      ? RANG_ORDER.length - 1
      : RANG_ORDER.indexOf(rangCourant)

  // Items visibles : label non vide ET rang au-dessus (ou égal) du rang courant.
  const visibles = rangs
    // ⛔ Prédicat PARTAGÉ (`estRangVide`), jamais une quatrième écriture de « ce label est-il
    // vide ? ». Défense conservée bien que `rangsFilDepuisIdentite` ne produise plus d'item
    // vide : ce composant reste appelable avec des `rangs` construits ailleurs.
    .filter((r) => !estRangVide(r.label))
    .filter((r) => RANG_ORDER.indexOf(r.rang) <= cutIndex)
    .sort((a, b) => RANG_ORDER.indexOf(a.rang) - RANG_ORDER.indexOf(b.rang))

  // Le genre n'est affiché que sur la fiche espèce (sinon il est sous le rang courant).
  const genreVisible =
    rangCourant === 'espece' && typeof genre === 'string' && genre.trim() !== ''

  type Entry =
    | { kind: 'current' | 'link' | 'text'; key: string; rang: TaxonRangSupra; label: string; cdRef: number | null }
    | { kind: 'genre'; key: string; label: string }

  const entries: Entry[] = visibles.map((r) => {
    const isCurrent = rangCourant !== 'espece' && r.rang === rangCourant
    const kind = isCurrent ? 'current' : r.cdRef != null ? 'link' : 'text'
    return { kind, key: r.rang, rang: r.rang, label: r.label, cdRef: r.cdRef }
  })

  if (genreVisible) {
    entries.push({ kind: 'genre', key: 'genre', label: genre!.trim() })
  }

  if (entries.length === 0) return null

  // Index calé à droite en scroll mobile : rang courant (supra) ou dernier item (espèce).
  const snapIndex =
    rangCourant === 'espece'
      ? entries.length - 1
      : entries.findIndex((e) => e.kind === 'current')

  return (
    <nav aria-label="Fil d'Ariane taxonomique">
      <ol
        role="list"
        className="font-mono text-sm flex flex-nowrap sm:flex-wrap items-center overflow-x-auto sm:overflow-x-visible snap-x scrollbar-thin [mask-image:linear-gradient(to_right,transparent,black_1.5rem)] sm:[mask-image:none]"
        style={{ color: 'var(--color-accent-ink-site)' }}
      >
        {entries.map((entry, index) => {
          // Helper de route (story 10-6) + provenance TOUJOURS écrite (AC8).
          const href =
            entry.kind === 'link' ? taxonFicheHref(entry.rang, entry.cdRef!, fromHref) : null

          // Story 18-43 : français en label principal, latin conservé en secondaire (grisé)
          // quand il diffère. Le genre n'est jamais traduit (D1). Série `backlog-noms-fr` : le
          // latin d'un rang supra s'écrit en ROMAIN (D-N10), jamais deux fois le même nom (D-N1).
          const latin = entry.label
          const nom = entry.kind === 'genre' ? null : nomAffichableTaxon({ rang: entry.rang, latin })
          const fr = nom ? nom.principal : latin
          const secondaire = nom?.secondaire ?? null
          const bilabel = (
            <span className="inline-flex flex-col items-start leading-tight">
              <span>{fr}</span>
              {secondaire !== null && (
                <span
                  data-testid="fil-ariane-latin"
                  className={`text-xs font-normal text-gray-500${nom?.italique ? ' italic' : ''}`}
                >
                  {secondaire}
                </span>
              )}
            </span>
          )

          return (
            <Fragment key={entry.key}>
              <li
                className={`shrink-0${index === snapIndex ? ' snap-end' : ''}`}
              >
                {entry.kind === 'current' ? (
                  <span
                    aria-current="page"
                    className="inline-block py-2 px-1.5 rounded font-semibold text-[var(--color-primary-ink-site)] bg-[var(--color-primary)]/8"
                  >
                    {bilabel}
                  </span>
                ) : entry.kind === 'link' ? (
                  <LienInterne
                    href={href!}
                    aria-label={`Voir la fiche ${RANG_LIBELLE[entry.rang]} ${fr}`}
                    data-tour="fiche.ariane-rang"
                    data-tour-cle={entry.rang}
                    className="inline-block py-2 rounded cursor-pointer transition-colors duration-150 hover:underline hover:text-[var(--color-primary-ink-site)] focus-visible:outline-2 focus-visible:outline-[var(--color-primary)] focus-visible:outline-offset-2"
                  >
                    {bilabel}
                  </LienInterne>
                ) : entry.kind === 'genre' ? (
                  <span className="inline-block py-2 text-gray-500 italic cursor-default">
                    {entry.label}
                  </span>
                ) : (
                  <span className="inline-block py-2">{bilabel}</span>
                )}
              </li>
              {index < entries.length - 1 && (
                <li aria-hidden="true" className="mx-1.5 opacity-40 shrink-0">
                  ›
                </li>
              )}
            </Fragment>
          )
        })}
      </ol>
    </nav>
  )
}
