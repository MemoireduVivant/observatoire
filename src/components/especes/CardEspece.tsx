// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

'use client'

/**
 * `CardEspece` — item de la liste virtualisée de la zone 5 (`/especes`).
 * Story 10-6 (Epic 10) — miroir de la card zone de `Sidebar.tsx` (L388-435).
 *
 * Modèle d'interaction (décision du 2026-06-04, « miroir Sidebar ») :
 *  - **clic sur le corps de la card** = SÉLECTION, exactement comme la card zone
 *    territoire dont le clic sélectionne (sans naviguer). Depuis la story
 *    `backlog-selection-perimetre-supra-especes`, la card sélectionnée reste **à son
 *    index** dans la liste — elle n'est plus promue en tête : l'état sélectionné est
 *    porté sur place par l'inversion (`bg-gradient-primary text-(--color-on-degrade)`) **plus** un
 *    second canal non chromatique, et le re-clic la désélectionne (toggle).
 *  - **icône fiche** (`FicheTaxonLink` variant `card-fiche`, `stopPropagation`) =
 *    NAVIGATION vers `/espece/[cd_ref]` — URL produite par le composant de route,
 *    jamais à la main. La variante `card-fiche` réplique le style exact de l'icône
 *    fiche territoire (`FicheZoneIcon`, Sidebar) : SVG document gradient accent→primary
 *    sur boîte `bg-gray-100` (blanc sur `bg-white/20` si la card est sélectionnée).
 *
 * Header pattern (mémoire `feedback_fiche_taxon_header_pattern`, identique Epic 8/9) :
 *  - nom français présent → titre = nom français (truncate), surtitre = `nom_valide` (scientifique).
 *  - nom français absent  → titre = `nom_valide` (scientifique), surtitre = `group2_inpn`.
 * Le nom français est `nomFrancaisEspece` (série `backlog-noms-fr`, D-N4), jamais la liste
 * `nom_vern` brute (« Citron (Le), Limon (Le), … ») ; le latin d'une espèce est en italique,
 * en titre comme en surtitre, le groupe INPN en romain (D-N10).
 *
 * KPI inline : `👁 nb_obs obs.` + `🗺 nb_communes com.` — abréviation **« com. »**
 * (décision du 2026-06-05, gain de place ; convention `obs.`/`esp.`), PAS
 * « territoires » : le catalogue compte des communes.
 *
 * Badge LR : rendu via `PiluleStatutCarte` (palette `IUCN_OFFICIAL` réutilisée) quand
 * `espece.lr_categorie` est présente (Story prep-postepic10-1). Fallback gracieux :
 * `lr_categorie` `null`/absent → card sans badge (jamais de crash).
 *
 * ⚠️ **Depuis `backlog-statuts-s5`, la pastille est un LIEN**, pas un ornement : elle mène au
 * bloc « Détail des statuts » de la fiche (`ANCRE_STATUTS_ESPECE`). C'est le TROISIÈME élément
 * interactif de la card (overlay de sélection, pastille, icône fiche) — les trois sont SIBLINGS,
 * aucun n'est imbriqué dans un autre, sinon `nested-interactive` renaît. La pastille ne promeut
 * donc plus la card : cliquer dessus navigue.
 * ⚠️ **`titre` et non `nom_valide` dans l'`aria-label` de la pastille** : c'est le nom que
 * l'utilisateur a sous les yeux (le header pattern peut afficher le vernaculaire), et c'est déjà
 * celui que porte l'icône fiche. Deux libellés pour la même card désorienteraient au clavier.
 *
 * ── a11y `nested-interactive` (Story prep-postepic10-1, AC1) ─────────────────
 * 10-6 posait `role="button"` sur le wrapper externe, qui imbriquait le
 * `FicheTaxonLink` (lien focusable) → violation `nested-interactive` (axe). Pattern
 * canonique PREP-2 appliqué : le wrapper redevient un `<div>` SANS rôle interactif ;
 * la SÉLECTION est portée par un vrai `<button type="button">` en OVERLAY
 * (`absolute inset-0`, derrière le contenu en `z-0`). Le contenu est
 * `pointer-events-none` → les clics « corps » retombent sur l'overlay (= promotion) ;
 * le `FicheTaxonLink` est rendu `pointer-events-auto` et reste **sibling** de
 * l'overlay (plus imbriqué) → `nested-interactive` levée, modèle 10-6 préservé.
 */
import React, { useMemo } from 'react'
import { Eye, MapPin } from 'lucide-react'
import { FicheTaxonLink } from '@/components/FicheTaxonLink'
import { PiluleStatutCarte } from '@/components/especes/PiluleStatutCarte'
import { ANCRE_STATUTS_ESPECE, especeFicheHref } from '@/lib/ficheRoutes'
import { heritageDepuisAccueil } from '@/lib/especes/accueilVersFiche'
import { formatNumberFull } from '@/utils/formatters'
import type { EspeceCatalogue } from '@/types/espece-catalogue'
import { nomAffichableTaxon } from '@/lib/nomsFr/nomAffichableTaxon'

/** Mention d'une ligne qui n'est pas une espèce (genre, famille…), résultat de recherche (D10). */
const NON_ESPECE = 'non identifié à l’espèce'

export interface CardEspeceProps {
  espece: EspeceCatalogue
  /** `true` quand cette espèce est le nœud actif — la card s'inverse SUR PLACE. */
  selected?: boolean
  /** Promotion (clic corps de card / Enter). Reçoit l'espèce cliquée. */
  onSelect: (espece: EspeceCatalogue) => void
  /** Href de retour contextuel injecté au lien fiche (`?from=`). */
  fromHref?: string | null
  /**
   * La pastille Liste rouge est-elle servie par ce tenant ? (story `backlog-statuts-s6`,
   * réglage (a)). Défaut `true` = statu quo.
   *
   * ⚠️ **Éteinte, la card retrouve EXACTEMENT sa forme d'avant S5** : aucune gouttière
   * réservée, aucune note « statuts masqués ». Une trace de ce qui a été retiré est une
   * seconde façon de le montrer.
   */
  pilule?: boolean
  /**
   * Ancien nom (synonyme TaxRef) qui a fait trouver cette espèce, story
   * `backlog-recherche-anciens-noms` (D4). Absent : rendu **identique** à avant.
   */
  ancienNom?: string
  /**
   * Story `backlog-filtres-especes-7` (AC5) : sous un filtre d'observation dont les comptes ne sont
   * pas encore calculés, la card n'affiche pas ceux du catalogue (totaux toutes périodes). Absent :
   * rendu identique à avant.
   */
  comptesMasques?: boolean
}

/**
 * Résout titre + surtitre selon la présence du nom vernaculaire (header pattern).
 * Exporté pour test unitaire direct (AC1).
 */
export function resolveEspeceHeader(espece: EspeceCatalogue): {
  titre: string
  surtitre: string | null
  /** Le titre est le latin de l'espèce (aucun nom français) : italique (D-N10). */
  titreItalique: boolean
  /** Le surtitre est le latin (titre français) : italique ; le groupe INPN reste en romain. */
  surtitreItalique: boolean
} {
  // B2 — le repli sur `nom_complet` est appliqué en SQL par la route (`exprNomValide`),
  // avec le `NULLIF(btrim(…), '')` qui reproduit exactement le `||` d'ici. Le `?.trim() || ''`
  // reste : il normalise la valeur pour l'affichage, il ne replie plus rien.
  const scientifique = espece.nom_valide?.trim() || ''
  const nom = nomAffichableTaxon({ rang: 'espece', latin: scientifique, nomVern: espece.nom_vern, cdRef: espece.cd_ref })
  if (nom.secondaire !== null) {
    return { titre: nom.principal, surtitre: nom.secondaire || null, titreItalique: false, surtitreItalique: true }
  }
  return {
    titre: scientifique || `cd_ref ${espece.cd_ref}`,
    surtitre: espece.group2_inpn?.trim() || null,
    titreItalique: scientifique !== '',
    surtitreItalique: false,
  }
}

function CardEspeceComponent({ espece, selected = false, onSelect, fromHref, pilule = true, ancienNom, comptesMasques = false }: CardEspeceProps) {
  const { titre, surtitre, titreItalique, surtitreItalique } = resolveEspeceHeader(espece)
  // La mention entre dans le nom accessible du bouton de sélection (AC9) : c'est lui que le
  // lecteur d'écran annonce pour la card, et son `aria-label` masque le texte visible.
  // D10 (lot comptage) — une non-espèce n'apparaît que dans les RÉSULTATS DE RECHERCHE : la card
  // le dit, sinon un genre se lirait comme une espèce de plus. `null` strict : `undefined` veut
  // dire « feed sans la colonne », pas « non-espèce » (INV-004).
  const nonEspece = espece.cd_ref_sp === null
  const nomAccessible = [titre, ancienNom ? `anciennement ${ancienNom}` : null, nonEspece ? NON_ESPECE : null]
    .filter(Boolean)
    .join(', ')
  const handleSelect = () => onSelect(espece)
  // Story `backlog-filtres-especes-11-heritage-fiche` : la fiche ouverte depuis la card hérite des
  // années, mois et lieux de l'accueil, lus dans sa provenance (les deux liens de la card).
  const heritage = useMemo(() => heritageDepuisAccueil(fromHref, { rang: 'espece' }), [fromHref])

  return (
    <div
      data-tour="especes.carte"
      data-tour-cle={String(espece.cd_ref)}
      // ⚠️ Sélectionnée : le dégradé est peint par le calque interne CARRÉ ci-dessous, PAS
      // ici — l'arrondi vient du seul `overflow-hidden`. Cf. note détaillée dans
      // `Sidebar.tsx` (double anticrénelage fond+clip ⇒ liseré clair dans l'arc des coins
      // droits). Ne pas remettre `bg-gradient-primary` sur ce div.
      className={`relative w-full p-2.5 rounded-xl overflow-hidden transition-all duration-200 ${
        selected
          ? 'text-(--color-on-degrade) shadow-lg'
          : 'bg-white/50 hover:bg-white/70 text-gray-700'
      }`}
    >
      {/* Calque de fond dégradé — VOLONTAIREMENT sans `rounded-*`. Sous l'overlay de
          sélection et sous le contenu (tous deux `z-0`/`z-10`, déclarés après). */}
      {selected && (
        <span aria-hidden="true" className="absolute inset-0 z-0 bg-gradient-primary" />
      )}
      {/* Overlay de sélection (AC1) : vrai <button>, couvre toute la card en
          `z-0` derrière le contenu. Le contenu `pointer-events-none` laisse les
          clics « corps » retomber ici (= promotion). Enter/Espace natifs. */}
      <button
        type="button"
        aria-pressed={selected}
        // ⚠️ `aria-label` ÉCRASE le nom accessible : à l'état sélectionné il doit donc
        // REPRENDRE le nom de l'espèce, sinon c'est le seul état où un lecteur d'écran
        // n'entend plus DE QUOI il s'agit — une régression a11y produite par un ajout
        // a11y (le piège rencontré et corrigé côté territoires, story A).
        aria-label={selected ? `${nomAccessible} — cliquer pour désélectionner` : `Sélectionner ${nomAccessible}`}
        onClick={handleSelect}
        className="absolute inset-0 z-0 cursor-pointer rounded-xl focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-(--color-primary)"
      />

      {/* Second canal NON CHROMATIQUE — pas un raffinement, un correctif de bug : en
          contraste forcé (Windows) les fonds Tailwind sont écrasés et l'inversion
          DISPARAÎT ; une bordure, elle, reste peinte (CanvasText). Positionnée en
          absolu ⇒ hauteur de card strictement inchangée. Miroir de `Sidebar.tsx`.
          ⚠️ `border-transparent` en rendu NORMAL (cf. note détaillée dans `Sidebar.tsx`) :
          en blanc opaque ce trait coupait le dégradé. Le variant `forced-colors:` le
          repeint — `transparent` est préservé par le forced-colors mode, donc sans cette
          re-déclaration le second canal disparaîtrait pour de bon. */}
      {selected && (
        <span
          data-selected-marker
          aria-hidden="true"
          className="absolute left-0 top-1 bottom-1 border-l-4 border-transparent forced-colors:border-[CanvasText] rounded-full z-10 pointer-events-none"
        />
      )}

      {/* Contenu : `pointer-events-none` global, le lien fiche réactive
          `pointer-events-auto` (sibling de l'overlay, jamais imbriqué). */}
      <div className="relative z-10 pointer-events-none">
        {/* Header pattern : titre + surtitre + badge LR */}
        <div className="min-w-0 mb-1">
          <div className="flex items-center gap-1.5 min-w-0">
            <PiluleStatutCarte
              code={pilule ? espece.lr_categorie : null}
              portee={espece.lr_portee}
              nbStatuts={espece.lr_nb_statuts}
              titre={titre}
              href={especeFicheHref(espece.cd_ref, fromHref, ANCRE_STATUTS_ESPECE, heritage)}
              selected={selected}
            />
            <div
              className={`font-medium text-sm truncate${titreItalique ? ' italic' : ''}`}
              style={!selected ? { color: 'var(--color-icon-ink-site)' } : undefined}
              title={titre}
            >
              {titre}
            </div>
          </div>
          {/* L'italique suit la NATURE du nom (D-N10), pas l'état de sélection : un latin reste un
              latin sur le dégradé, un groupe INPN reste en romain. */}
          {surtitre && (
            <div
              className={`text-xs truncate ${selected ? 'opacity-80' : 'opacity-70'}${surtitreItalique ? ' italic' : ''}`}
              title={surtitre}
            >
              {surtitre}
            </div>
          )}
          {/* Mention « anciennement » (backlog-recherche-anciens-noms, D4). Texte réel, SANS
              opacité : il hérite de la couleur pleine de la card (gris 700 sur fond clair,
              blanc sur le dégradé sélectionné), donc AA dans les deux états (AC9). */}
          {ancienNom && (
            <div data-ancien-nom className="text-xs truncate" title={`anciennement ${ancienNom}`}>
              anciennement <i>{ancienNom}</i>
            </div>
          )}
          {nonEspece && (
            <div data-non-espece className="text-xs truncate" title={NON_ESPECE}>
              {NON_ESPECE}
            </div>
          )}
        </div>

        {/* KPI inline + icône fiche */}
        <div className="text-xs opacity-80 flex items-center justify-between gap-2 min-w-0">
          <div className="flex items-center gap-3 min-w-0 shrink">
            {!comptesMasques && (
              <span className="whitespace-nowrap flex items-center gap-1">
                <Eye size={11} color={selected ? 'var(--color-on-degrade)' : 'var(--color-icon-ink-site)'} aria-hidden="true" />
                {formatNumberFull(espece.nb_obs)} obs.
              </span>
            )}
            {/* Story `backlog-filtres-especes-7` : sous un filtre d'observation sans lieu communal, la
                surcouche n'a pas de compte de communes (`null`). Il n'est pas affiché : celui du
                catalogue serait un total toutes périodes présenté comme filtré. */}
            {!comptesMasques && espece.nb_communes !== null && (
              <span className="whitespace-nowrap flex items-center gap-1">
                <MapPin size={11} color={selected ? 'var(--color-on-degrade)' : 'var(--color-icon-ink-site)'} aria-hidden="true" />
                {formatNumberFull(espece.nb_communes)} com.
              </span>
            )}
          </div>
          <FicheTaxonLink
            cdRef={espece.cd_ref}
            ariaLabel={`Ouvrir la fiche de ${titre}`}
            variant="card-fiche"
            selected={selected}
            fromHref={fromHref}
            heritage={heritage}
            className="pointer-events-auto"
            dataTour="especes.carte-fiche"
            dataTourCle={String(espece.cd_ref)}
          />
        </div>
      </div>
    </div>
  )
}

/** Mémoïsé : la liste virtualisée monte/démonte beaucoup de cards au scroll. */
export const CardEspece = React.memo(CardEspeceComponent)
export default CardEspece
