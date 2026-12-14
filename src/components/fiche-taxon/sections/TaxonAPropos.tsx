// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

'use client'

/**
 * Section « À propos » des fiches `/espece` et `/taxon` (story prep-postepic10-14).
 *
 * La fiche lit la **même table** `taxon_descriptions` que le panneau « À propos » de
 * l'arbre `/especes` (route 10-11), mais sans **dégradation générative** : la fiche est
 * canonique pour CE taxon, donc on n'affiche QUE sa description directe (candidat
 * unique → `isAncestor` toujours faux).
 *
 * Visibilité (story prep-postepic10-16, D3) : la section s'affiche si une **description
 * OU une date géo** est présente ; masquée seulement si les deux sont vides (pas de card
 * vide ni de skeleton qui clignote). Ferme l'asymétrie deferred de 10-15 : un taxon daté
 * mais sans intro Wikipédia montre désormais quand même sa profondeur temporelle.
 *
 * L'intro complète (ingérée via `prop=extracts&exintro&explaintext`) est rendue
 * **paragraphée** : un `<p>` par paragraphe (séparé par un `\n` simple ou multiple,
 * via `splitDescriptionParagraphs` — story 18-27),
 * jamais tronquée. La date géo s'affiche en **plage chiffrée** inline (`formatGeoDate`,
 * même formulation que le panneau /especes). Attribution CC-BY-SA présente quand
 * `source_url` est renseignée (V6).
 */

import { useMemo } from 'react'
import { BookOpen, Clock } from 'lucide-react'
import { useTaxonDescription, type DescriptionCandidate } from '@/hooks/useTaxonDescription'
import { splitDescriptionParagraphs, formatGeoDate } from '@/lib/taxonDescriptions'
import type { TaxonRangDescriptible } from '@/lib/taxonRang'
import CollapsibleText from '@/components/fiche-taxon/CollapsibleText'
import { TitreBloc } from '@/contexts/NiveauTitreContext'

interface Props {
  /** Rang descriptible du taxon (`espece` ou rang supra). */
  rang: TaxonRangDescriptible
  /** cd_ref TaxRef du taxon. */
  cdRef: number
  /** Nom (catalogue) — passé au candidat ; non affiché (pas de décrochage sur la fiche). */
  nom: string
}

export default function TaxonAPropos({ rang, cdRef, nom }: Props) {
  // Candidat UNIQUE : pas de cascade ancêtre sur la fiche (≠ panneau de l'arbre).
  const candidates = useMemo<DescriptionCandidate[]>(
    () => [{ rang, cdRef, nom }],
    [rang, cdRef, nom]
  )
  const { resolved } = useTaxonDescription(candidates)

  const paragraphes = splitDescriptionParagraphs(resolved?.payload.description)
  const geo = resolved ? formatGeoDate(resolved.payload) : null
  // D3 (story prep-postepic10-16) : masquée seulement si NI description NI date géo.
  if (paragraphes.length === 0 && !geo) return null
  const sourceUrl = resolved?.payload.source_url ?? null

  return (
    <section
      data-section-key="apropos"
      className="modern-card p-6"
      aria-label="Section À propos"
    >
      <TitreBloc
        className="text-lg font-semibold flex items-center gap-2 mb-4"
        style={{ color: 'var(--color-primary-ink-site)' }}
      >
        <BookOpen size={20} color="var(--color-accent-ink-site)" aria-hidden="true" />
        <span className="text-gradient">À propos</span>
      </TitreBloc>
      {geo && (
        <p
          className="inline-flex items-start gap-1 text-xs font-semibold uppercase tracking-wide mb-3"
          style={{ color: 'var(--color-accent-ink-site)' }}
        >
          {/* Icône ancrée sur la PREMIÈRE ligne (`items-start`), jamais centrée entre
              les lignes quand le libellé passe à la ligne — et dimensionnée en `em`
              pour suivre la taille du texte. Cf. jumeau `PanneauDescription.tsx`. */}
          <Clock className="size-[1.2em] shrink-0 translate-y-[0.05em]" aria-hidden="true" />
          {geo}
        </p>
      )}
      {/* Toggle « Lire la suite / Replier » au-delà de 400 car (story 18-28).
          Sous le seuil, CollapsibleText rend les paragraphes nus (zéro chrome). */}
      <CollapsibleText paragraphs={paragraphes} />
      {/* Attribution CC-BY-SA (V6) — présente sur les deux surfaces (panneau + fiche). */}
      {sourceUrl && (
        <p className="text-xs text-muted-text mt-4">
          Source :{' '}
          <a
            href={sourceUrl}
            target="_blank"
            rel="noopener noreferrer nofollow"
            className="underline hover:decoration-2 focus-visible:outline-2 focus-visible:outline-offset-1"
          >
            Wikipédia
          </a>{' '}
          (CC BY-SA)
        </p>
      )}
    </section>
  )
}
