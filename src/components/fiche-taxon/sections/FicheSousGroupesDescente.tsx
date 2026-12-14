// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

'use client'

/**
 * Bloc de navigation DESCENDANTE in-fiche « Sous-groupes de ce(tte) {rang} »
 * (Story prep-postepic17-8). Symétrique DESCENDANT du fil d'Ariane (montant) :
 * liste les sous-taxa enfants directs (rang R+1) sous forme de **liens** vers
 * leur propre fiche `/taxon/{childRang}/{cdRef}`.
 *
 * RÈGLE D'OR A6 (piège n°2 — cf. FicheAffinerSousTaxon.tsx:11) : « ce qui NAVIGUE
 * est un lien, ce qui FILTRE est un contrôle ; jamais le même habit. » Ce bloc
 * NAVIGUE — ce sont des `<Link>` (apparence carte/pill cliquable), JAMAIS un
 * `radiogroup`/input. Le clic OUVRE une autre fiche ; il ne réduit PAS l'affichage
 * courant. AUCUNE écriture du store / émission de filtre (AC-8.4). Coexiste avec
 * `FicheAffinerSousTaxon` (le filtre, distinct) sans fusion (D-NAV.3).
 *
 * Plafond famille / vide (D-NAV.2, AC-8.2) : `rang = 'famille'` (enfant = genre,
 * non routable D1) ou aucun enfant matérialisé → rend `null` (bloc absent, pas
 * vide). Non gaté par le volume (D-NAV.3, AC-8.3) — présent même sur un taxon
 * volumineux où l'affinage grain-ligne est indisponible.
 *
 * Les données viennent du hook mount-once `useFicheTaxonEnfants` (identité-level,
 * hors filtres) — auto-suffisant, ne bloque pas le `Promise.all` identité.
 */
import LienInterne from '@/components/LienInterne'
import { ListTree } from 'lucide-react'
import {
  RANG_ORDER,
  RANG_LIBELLE,
  type TaxonRangSupra,
} from '@/lib/taxonRang'
import { useFicheTaxonEnfants } from '@/hooks/useFicheTaxonEnfants'
import { taxonFicheHref } from '@/lib/ficheRoutes'
import { formatNumber } from '@/utils/formatters'
import { nomAffichableTaxon } from '@/lib/nomsFr/nomAffichableTaxon'

export interface FicheSousGroupesDescenteProps {
  /** Rang supra de la fiche courante — résout le titre + le rang enfant (R+1). */
  rang: TaxonRangSupra
  /** cd_ref du taxon courant — clé du fetch enfants (mount-once). */
  cdRef: number
  /**
   * Chemin canonique de la fiche COURANTE, encodé dans le `?from=` des liens sortants
   * (story `backlog-retour-fiche-monde-intrinseque`, S3/D6).
   *
   * ⚠️ **REQUISE, et ce n'est pas de la rigueur gratuite.** Ce bloc est le pendant
   * DESCENDANT du fil d'Ariane : même génération de liens sortants, donc même faute
   * possible. Optionnelle, l'omission restait écrivable — et son échec est MUET : les
   * liens sont valides, la fiche enfant s'ouvre normalement, seul son bouton retour
   * saute par-dessus la page qu'on vient de quitter.
   *
   * ⛔ Y passer le `fromHref` REÇU par la fiche (au lieu de son chemin canonique) est
   * exactement S3 : le modèle est mono-niveau, chaque retour défait le DERNIER saut.
   */
  fromHref: string
}

/** Titre rang-dynamique (élision correcte) — « Sous-groupes de ce règne »… */
const TITRE: Record<TaxonRangSupra, string> = {
  regne: 'Sous-groupes de ce règne',
  phylum: 'Sous-groupes de cet embranchement',
  classe: 'Sous-groupes de cette classe',
  ordre: 'Sous-groupes de cet ordre',
  famille: 'Sous-groupes de cette famille', // jamais affiché (famille → null)
}

export default function FicheSousGroupesDescente({
  rang,
  cdRef,
  fromHref,
}: FicheSousGroupesDescenteProps) {
  const childRang: TaxonRangSupra | undefined = RANG_ORDER[RANG_ORDER.indexOf(rang) + 1]
  const { enfants } = useFicheTaxonEnfants(childRang ? rang : null, childRang ? cdRef : null)

  // Plafond famille (genre non routable) OU aucun enfant → bloc absent (AC-8.2).
  if (!childRang || enfants.length === 0) return null

  const childLibelle = RANG_LIBELLE[childRang].toLowerCase()

  return (
    <div
      data-testid="fiche-sous-groupes-descente"
      className="mt-3 pl-3 border-l-2 border-[var(--color-primary)]/25 flex flex-col gap-1.5"
    >
      <div className="flex items-center gap-1.5">
        <ListTree size={13} aria-hidden="true" className="shrink-0 text-[var(--color-primary-ink-site)]" />
        <span className="text-xs font-semibold uppercase tracking-wide text-gray-500">
          {TITRE[rang]}
        </span>
      </div>

      {/* Liste de LIENS (navigation) — pas un fieldset/radiogroup (AC-8.4). */}
      <ul className="flex flex-wrap gap-1.5 max-h-44 overflow-y-auto" role="list">
        {enfants.map((e) => {
          // Helper de route (story 10-6) : il porte déjà la garde falsy et l'encodage
          // du `?from=`, que cette copie locale refaisait à sa manière.
          const href = taxonFicheHref(childRang, e.cdRef, fromHref)
          // Série `backlog-noms-fr` : français d'abord, latin en second, en ROMAIN (rang supra,
          // D-N10) ; sans nom français, le latin seul, une fois (D-N1).
          const nom = nomAffichableTaxon({ rang: childRang, latin: e.nom })
          return (
            <li key={e.cdRef}>
              <LienInterne
                href={href}
                aria-label={`Voir la fiche ${childLibelle} ${nom.principal} (${e.nbObs.toLocaleString('fr-FR')} observations, ${e.nbEspeces.toLocaleString('fr-FR')} espèces)`}
                className="group inline-flex items-baseline gap-1.5 px-2.5 py-1 rounded-full border border-gray-300 bg-white text-xs text-gray-700 transition-colors hover:bg-[color-mix(in_srgb,var(--color-primary)_12%,transparent)] hover:border-[var(--color-primary)] hover:text-[var(--color-primary-ink-site)] focus-visible:outline-2 focus-visible:outline-[var(--color-primary)] focus-visible:outline-offset-2"
              >
                <span className="font-medium">{nom.principal}</span>
                {nom.secondaire !== null && (
                  <span aria-hidden="true" data-testid="sous-groupe-latin" className={`opacity-50${nom.italique ? ' italic' : ''}`}>
                    {nom.secondaire}
                  </span>
                )}
                <span aria-hidden="true" className="text-gray-400 group-hover:text-[var(--color-primary-ink-site)]/70 tabular-nums">
                  {formatNumber(e.nbObs)} obs · {formatNumber(e.nbEspeces)} esp.
                </span>
              </LienInterne>
            </li>
          )
        })}
      </ul>
    </div>
  )
}
