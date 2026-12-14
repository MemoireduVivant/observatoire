// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

'use client'

import React from 'react'
import { RANG_LIBELLE, isTaxonRangSupra } from '@/lib/taxonRang'
import type { TaxonRangSupra } from '@/lib/taxonRang'
import { formatNumberFull } from '@/utils/formatters'
import { libelleNoeudTaxo } from '@/lib/especes/libelleTaxon'
import { EXPORT_EXCLUDE_ATTR } from '@/utils/exportCaptureFilter'

/**
 * Story backlog-especes-repr-polish (Commit 4) — tooltip PARTAGÉ des 4 représentations
 * sunburst/icicle/treemap/galaxie de l'arbre du vivant `/especes`. Remplace 4 copies quasi-identiques
 * locales (`IcicleTooltip`/`SunburstTooltip`/`TreemapTooltip`/`GalaxieTooltip`).
 *
 * ⚠️ **Surface OPAQUE `.modern-card-solid`** (existait déjà, inutilisée pour ce cas) au lieu de
 * `.modern-card` translucide (glassmorphism `rgba` + `blur`) — illisible au-dessus d'une repr colorée
 * dense. Le marqueur `.repr-tooltip` sert de point d'accroche aux tests (l'opacité réelle ne se teste
 * pas en jsdom → assertion sur la CLASSE). Contraste AA porté par `.modern-card-solid` (#f3f4f6 opaque).
 *
 * Contenu micro-fiche (§P7, INV-G — JAMAIS « biodiversité » ni « observations ») :
 *   surtitre = nom scientifique (si un nom vernaculaire FR existe ; romain pour un rang supra, D-N10)
 *   · titre = libellé FR (latin seul sinon, une fois) + pastille de
 *   la couleur de branche · rang (RANG_LIBELLE) · « X espèces observées » (`cd_ref_sp`, INV-F).
 *
 * ⚠️ **Pas de chip IUCN ici** : l'AC4 le prévoit « si pertinent », or les 4 reprs sont **supra-only**
 * (règne…famille, feuilles = FAMILLES) — un taxon supra ne porte PAS de statut UICN (attribut espèce).
 * Ajouter une prop `iucn` que personne ne passe serait du dead-code (anti-YAGNI, leçon Epic 18). Le
 * jour où une repr **espèce** apparaît, elle ajoutera le slot — pas avant.
 */
export interface RepresentationTooltipProps {
  /** Nom scientifique du taxon (`lb_nom`) — clé de traduction FR + surtitre si un vernaculaire existe. */
  name: string
  /** Rang supra (`regne`…`famille`) — libellé secondaire (`RANG_LIBELLE`). `null` (Vivant) → omis. */
  rang: string | null
  /** Richesse spécifique = `COUNT(DISTINCT cd_ref_sp)` (INV-F) — « X espèces observées ». */
  count: number
  /** Couleur de la branche (pastille) — cohérence stricte avec la repr sous-jacente. */
  color: string
  /**
   * Story 26-11 (AC-R11) — affordance PARLÉE, optionnelle : ce qu'un geste fera sur CE nœud.
   *
   * ⚠️ **Slot ajouté parce qu'un consommateur le prouve** (la Couronne, seule repr où un geste
   * change la vue au-delà du filtre), pas « au cas où » — anti-YAGNI, même discipline que le refus
   * du slot IUCN ci-dessus. Les 4 reprs existantes ne le passent pas : leur rendu est **inchangé**.
   *
   * Il porte le contrat d'AC-R11 : *« le nœud non-entièrement-ouvrable le signale AVANT le clic »*.
   * Le dessin seul (anneau plus épais) ne suffisait pas — *« une fonctionnalité livrée, testée et
   * invisible a une valeur de zéro »*, et le pan/zoom a déjà été manqué deux fois dans la même séance.
   */
  hint?: string
  /**
   * Story `backlog-arbre-inconnu-libelle-honnete` (AC1) — le nœud survolé agrège un rang non
   * renseigné. Drapeau ÉMIS en amont (`buildTaxoTree`), jamais redéduit de `name` (D3).
   *
   * ⚠️ **Ce tooltip est la SEULE voix de la Galaxie**, qui ne rend aucun label. Sans cette
   * prop, la représentation la plus muette de la série était aussi la seule à dire encore
   * « Inconnu » — invisible à toute revue qui regarde les libellés des autres surfaces.
   */
  isUnknown?: boolean
  /**
   * Story `backlog-filtres-especes-10` (AC3) — « 4 sur 61 espèces » sous les filtres de l'accueil
   * (`libelleComptesNoeud`). Remplace la ligne « X espèces observées » : sous un filtre, le total du
   * catalogue seul serait un compte non filtré présenté comme celui de la vue (esprit d'INV-010).
   * Absent ou `null` : la ligne historique, inchangée.
   */
  comptes?: string | null
  /**
   * Story `backlog-arbre-couleurs-2` (D2-6) : le groupe INPN commun à toutes les espèces du nœud
   * (« Reptiles » sous `Squamata`, ancre sans classe dans TaxRef). Rendu « Groupe INPN : … » sous le
   * rang : le visiteur retrouve son vocabulaire sans que l'arbre invente un rang.
   *
   * ⚠️ **Slot ajouté parce qu'un consommateur le prouve** (anti-YAGNI, cf. `hint`) : les cinq hôtes
   * le lisent dans `source.groupeParNoeud`. Absent (nœud qui mêle plusieurs groupes, mode
   * territoire) : aucune ligne.
   */
  groupe?: string
  /**
   * Story `backlog-couronne-labels-1` (D1-4) : le chemin d'un nœud qui a absorbé une chaîne
   * d'enfants uniques (« Animaux › Chordés »), rendu au-dessus du rang. Le dessin ne montre que le
   * nœud le plus profond de la chaîne : sans cette ligne, les rangs repliés n'auraient plus de voix
   * hors du Tableau.
   *
   * ⚠️ **Slot ajouté parce qu'un consommateur le prouve** (anti-YAGNI, cf. `hint`) : la Couronne, seule
   * représentation qui replie. Absent : aucune ligne, les autres représentations sont inchangées.
   */
  chemin?: string
}

export default function RepresentationTooltip({ name, rang, count, color, hint, isUnknown, comptes, groupe, chemin }: RepresentationTooltipProps) {
  // Le titre est TOUJOURS `fr` : le libellé du bucket (« Classe non renseignée »), le nom français,
  // ou le latin quand il n'y en a pas (`libelleNoeudTaxo` y retombe). Rendre `name` pour un bucket
  // réaffichait le jeton d'identité « Inconnu » (régression de `backlog-arbre-inconnu-libelle-honnete`).
  const fr = libelleNoeudTaxo(name, rang as TaxonRangSupra | null, isUnknown)
  // Le bucket n'a pas de nom scientifique : pas de surtitre latin (il réafficherait le jeton).
  const hasVern = !isUnknown && fr !== name
  // D-N10 (D4-5) : le latin s'écrit en italique du genre jusqu'en dessous, en ROMAIN pour un rang
  // supra (règne → famille). La racine synthétique (`rang` nul) n'est pas un latin : romain aussi.
  const latinItalique = rang !== null && !isTaxonRangSupra(rang)
  const rangLabel = RANG_LIBELLE[rang as TaxonRangSupra] ?? ''
  const especes = comptes ?? `${formatNumberFull(count)} espèce${count > 1 ? 's' : ''} observée${count > 1 ? 's' : ''}`

  return (
    <div
      // spec-export-png-sans-infobulle — marqueur d'exclusion de la capture PNG. Les 5
      // représentations posent cette infobulle dans un overlay maison en `z-index:30`, HORS de la
      // signature du `TooltipWrapper` Nivo : ce marqueur est le SEUL mécanisme qui la tiendrait
      // hors des PNG. ℹ️ PRÉVENTIF à ce jour — aucune représentation `/especes` n'expose encore de
      // bouton d'export PNG. Posé pour que le bug ne renaisse pas le jour où l'une en aura un.
      {...{ [EXPORT_EXCLUDE_ATTR]: '' }}
      className="modern-card modern-card-solid repr-tooltip"
      style={{ padding: '7px 11px', borderRadius: 8, fontSize: 12, maxWidth: 260, lineHeight: 1.4 }}
    >
      {hasVern && (
        <div data-testid="repr-tooltip-surtitre" style={{ fontSize: 12, opacity: 0.7, fontStyle: latinItalique ? 'italic' : 'normal' }}>{name}</div>
      )}
      <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontWeight: 600 }}>
        <span
          aria-hidden="true"
          style={{
            width: 9,
            height: 9,
            borderRadius: '50%',
            background: color,
            flex: '0 0 auto',
            boxShadow: '0 0 0 1px rgba(0,0,0,0.15)',
          }}
        />
        <span
          data-testid="repr-tooltip-titre"
          style={!hasVern && !isUnknown && latinItalique ? { fontStyle: 'italic' } : undefined}
        >
          {fr}
        </span>
      </div>
      {chemin && (
        <div data-testid="repr-tooltip-chemin" className="data-label-unified" style={{ opacity: 0.65, fontSize: 12 }}>
          {chemin}
        </div>
      )}
      {rangLabel && (
        <div className="data-label-unified" style={{ opacity: 0.65, fontSize: 12 }}>{rangLabel}</div>
      )}
      {groupe && (
        <div data-testid="repr-tooltip-groupe" className="data-label-unified" style={{ opacity: 0.65, fontSize: 12 }}>
          Groupe INPN : {groupe}
        </div>
      )}
      <div className="data-label-unified" style={{ opacity: 0.85, marginTop: 1 }}>{especes}</div>
      {hint && (
        <div
          data-testid="repr-tooltip-hint"
          style={{ marginTop: 5, paddingTop: 5, borderTop: '1px solid rgba(0,0,0,0.1)', fontSize: 12, opacity: 0.75 }}
        >
          {hint}
        </div>
      )}
    </div>
  )
}
