// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

'use client'

import React from 'react'
import { ChevronLeft, ChevronRight } from 'lucide-react'
import { segmentParent, type TaxonPathSegment } from '@/lib/taxonPath'
import { RANG_LIBELLE } from '@/lib/taxonRang'
import { translateTaxonLabel } from '@/utils/formatters'
import { nomAffichableTaxon, type NomAffichable } from '@/lib/nomsFr/nomAffichableTaxon'

interface BreadcrumbTaxonomiqueProps {
  segments: TaxonPathSegment[]
  onSelect: (segment: TaxonPathSegment) => void
  placeholder?: string
  /**
   * Site de montage (story backlog-mobile-1, D8). `etroit` : ligne 3 de l'en-tête étroit de
   * `/especes`, où le fil se replie en « ‹ parent » sous 640 px. `large` (défaut) : le header de
   * la card de l'arbre du gabarit large, rendu INCHANGÉ. Un choix de SITE, pas de viewport
   * (même patron que `PartagerVueBouton variant="etroit"`) : la bascule petit / moyen, elle,
   * reste en CSS.
   */
  variant?: 'large' | 'etroit'
}

// Story 18-43 — français pour TOUS les rangs (drop du `if rang === 'regne'`). La racine
// « Vivant » et le genre éventuel ne sont pas dans le mapping → fallback latin inchangé.
// Série `backlog-noms-fr` (D-N1, D-N4, D-N10) : l'espèce courante prend son nom français
// (`nomFrancaisEspece` par `nomAffichableTaxon`, jamais la liste `nom_vern` brute) ; le latin d'un
// rang supra s'écrit en romain, celui d'une espèce en italique.
function segmentNom(seg: TaxonPathSegment): NomAffichable {
  if (seg.rang === 'racine') return { principal: translateTaxonLabel(seg.nom), secondaire: null, nature: 'fr', italique: false }
  if (seg.rang === 'espece') return nomAffichableTaxon({ rang: 'espece', latin: seg.nom, nomVern: seg.nomVern, cdRef: seg.cdRef })
  return nomAffichableTaxon({ rang: seg.rang, latin: seg.nom })
}

function segmentLabelFr(seg: TaxonPathSegment): string {
  return segmentNom(seg).principal
}

/**
 * Petite ligne du bouton « ‹ parent » : le rang du parent en français. La racine n'a pas de
 * rang ; sa petite ligne dit le geste, et c'est ce texte visible qui ouvre le nom accessible
 * (WCAG 2.5.3 : « Remonter à Vivant »).
 */
function rangParentFr(seg: TaxonPathSegment): string {
  if (seg.rang === 'racine') return 'Remonter à'
  if (seg.rang === 'espece') return 'Espèce'
  return RANG_LIBELLE[seg.rang]
}

// ── Story backlog-mobile-1-accueils-deux-cadres (D8) — le fil REPLIÉ en petit gabarit ──
// Un seul `<nav>`, deux présentations basculées en CSS (R2 : DOM léger, aucun hook de seuil) :
// en petit (< 640), un bouton « ‹ parent » qui remonte d'UN rang ; au-dessus, l'`<ol>` complet.
// Le bouton appelle LE MÊME `onSelect(parent)` que le segment du fil complet : même sémantique,
// « Vivant » compris (vidage total des filtres, `EspecesPageClient.tsx` `handleBreadcrumbSelect`).
// Exception D6-bis n°2 (liste fermée de docs/conventions/variation-par-gabarit.md : « Fil d'Ariane de l'accueil Espèce »,
// petit, replié en un bouton « ‹ parent ») : le chemin vit dans le store et `history.state`,
// jamais dans l'URL ; replier le fil ne change ni l'état, ni le lien partagé.
//
// ⛔ `h-9` sur le `<nav>`, dans LES TROIS états (placeholder, fil complet, bouton replié) : le
// bouton tient sur deux lignes (rang + nom) et mesure 32,5 px de texte là où le placeholder et
// l'`<ol>` en mesurent 24. Sans hauteur portée par le `<nav>`, sa hauteur suivrait l'état, et
// c'est la chaîne du bloc ci-dessous (4 px ⇒ zoom ×8 annulé). La ligne 3 de l'en-tête porte
// elle aussi sa hauteur (`h-10`) : deux gardes, une par niveau.

export default function BreadcrumbTaxonomique({
  segments,
  onSelect,
  placeholder = 'Sélectionnez un taxon',
  variant = 'large',
}: BreadcrumbTaxonomiqueProps) {
  const etroit = variant === 'etroit'
  // ⛔ En `large`, les classes du `<nav>` sont celles d'avant la story : le gabarit large n'est
  // pas touché (non-objectif de backlog-mobile-1).
  const classeNav = etroit ? 'min-w-0 flex-1 h-9 flex items-center' : 'min-w-0 flex-1'
  if (segments.length === 0) {
    return (
      <nav aria-label="Fil d'Ariane taxonomique" className={classeNav}>
        {/* ⭐⭐ **`py-0.5` — la MÊME réserve verticale que l'`<ol>` ci-dessous, et ce n'est pas du
            pixel-pushing** (26-11sexies). Sans elle, le placeholder mesure 20 px et la liste 24 :
            un simple clic de cross-filter changeait donc la GÉOMÉTRIE de la page. Chaîne mesurée au
            navigateur : ce `<nav>` 20 → 24 px ⇒ header de la card 37 → 41 ⇒ le conteneur
            `flex-1 min-h-0` de la représentation perd 4 px, viewport 741 → 737 ⇒ `usePanZoom`
            re-fit (son effet de cadrage dépend de `viewport.w/h`) ⇒ le zoom de l'utilisateur passe
            de `scale(8)` à `scale(1)`. **4 px de fil d'Ariane annulaient un zoom ×8, à chaque clic,
            sur les 7 représentations.**
            ⛔ Ne pas la « nettoyer » parce qu'un texte simple n'en a pas besoin : elle n'est pas là
            pour lui, elle est là pour qu'il occupe EXACTEMENT la place de ce qui le remplace.
            Garde-fou : `BreadcrumbTaxonomique.hauteurStable.test.tsx`. */}
        <p className="text-sm text-muted-text italic truncate py-0.5">{placeholder}</p>
      </nav>
    )
  }

  const parent = segmentParent(segments)
  const courant = segments.find((s) => s.isCurrent)

  return (
    <nav aria-label="Fil d'Ariane taxonomique" className={classeNav}>
      {/* Fil complet. En `etroit` : moyen seulement (`max-sm:hidden`), et `min-w-0 flex-1`
          porte le confinement horizontal que le `<nav>` portait avant d'être un conteneur flex. */}
      <ol
        className={
          etroit
            ? 'min-w-0 flex-1 flex items-center gap-1 overflow-x-auto whitespace-nowrap py-0.5 pr-1 max-sm:hidden' /* d6-bis: fil-ariane-accueil-espece */
            : 'flex items-center gap-1 overflow-x-auto whitespace-nowrap py-0.5 pr-1'
        }
      >
        {segments.map((seg, i) => {
          // Story 18-43 — français affiché + latin conservé inline (atténué) quand il
          // diffère ; le latin reste dans `title` (déjà présent) pour le survol complet.
          const nom = segmentNom(seg)
          const latin = seg.nom
          // Le principal reste un nœud texte du segment (pas d'enveloppe) : sans second nom, c'est le
          // segment entier qui passe en italique quand il porte le latin d'une espèce.
          const italiqueSeul = nom.secondaire === null && nom.italique ? ' italic' : ''
          const content = (
            <>
              {nom.principal}
              {nom.secondaire !== null && (
                <span className={`ml-1 text-xs opacity-60${nom.italique ? ' italic' : ''}`}>· {nom.secondaire}</span>
              )}
            </>
          )
          return (
            <li key={`${seg.rang}:${seg.nom}`} className="flex items-center gap-1 shrink-0">
              {i > 0 && (
                // theme-color-exempt: séparateur, icône (story 34)
                <ChevronRight size={14} aria-hidden="true" className="text-gray-400 shrink-0" />
              )}
              {seg.isCurrent ? (
                <span
                  aria-current="page"
                  title={latin}
                  className={`max-w-[24ch] truncate text-sm font-semibold${italiqueSeul}`}
                  style={{ color: 'var(--color-primary-ink-site)' }}
                >
                  {content}
                </span>
              ) : (
                <button
                  type="button"
                  onClick={() => onSelect(seg)}
                  title={latin}
                  className={`max-w-[22ch] truncate text-sm font-medium rounded px-0.5 hover:underline focus-visible:outline-2 focus-visible:outline-offset-1 transition-colors${italiqueSeul}`}
                  style={{ color: 'var(--color-accent-ink-site)' }}
                >
                  {content}
                </button>
              )}
            </li>
          )
        })}
      </ol>
      {/* Fil replié : `etroit`, petit seulement. Le nœud courant n'est pas affiché (pas la place
          à 360), il est marqué dans l'arbre et ANNONCÉ ici, dans la même présentation que le
          bouton : chaque gabarit a un seul `aria-current` RENDU (l'autre copie est sous un
          `display: none`, donc hors de l'arbre d'accessibilité). */}
      {etroit && (
        <div className="min-w-0 flex-1 flex items-center sm:hidden">
          {parent && (
            <button
              type="button"
              onClick={() => onSelect(parent)}
              title={parent.nom}
              aria-label={
                parent.rang === 'racine'
                  ? `Remonter à ${segmentLabelFr(parent)}`
                  : `Remonter à ${rangParentFr(parent)} ${segmentLabelFr(parent)}`
              }
              className="min-w-0 max-w-full h-9 flex flex-col items-start justify-center rounded px-0.5 text-left focus-visible:outline-2 focus-visible:outline-offset-1"
              style={{ color: 'var(--color-accent-ink-site)' }}
            >
              <span className="flex items-center gap-0.5 text-xs leading-tight text-gray-600">
                <ChevronLeft size={12} aria-hidden="true" className="shrink-0" />
                {rangParentFr(parent)}
              </span>
              <span className="max-w-full truncate text-sm font-medium leading-tight">
                {segmentLabelFr(parent)}
              </span>
            </button>
          )}
          {courant && (
            <span className="sr-only" aria-current="page">
              {segmentLabelFr(courant)}
            </span>
          )}
        </div>
      )}
    </nav>
  )
}
