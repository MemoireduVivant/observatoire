// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

'use client'

import { memo } from 'react'
import { Eye, Leaf, Home, LandPlot, TreePine, Trees, Shield, Building2, LayoutGrid } from 'lucide-react'
import type { LucideIcon } from 'lucide-react'
import type { TerritoireStats } from '../../utils/csvLoader'
import { formatNumberFull } from '../../utils/formatters'
import { libelleCompteEspeces } from '../../lib/compteZone'
import type { AncreVisite } from '../../lib/visites/types'

const ICON_MAP: Record<string, LucideIcon> = {
  Home,        // com
  LandPlot,    // znieff
  TreePine,    // ens
  Trees,       // pnr
  Shield,      // rnn
  Building2,   // epci
  LayoutGrid,  // mailles
}
const getZoneIcon = (iconName: string | undefined): LucideIcon =>
  (iconName && ICON_MAP[iconName]) ? ICON_MAP[iconName] : LandPlot

/**
 * Hauteur d'une ligne, GOUTTIÈRE COMPRISE — la constante que `useVirtualizer` reçoit
 * en `estimateSize`.
 *
 * 80 px de ligne + 6 px de gouttière = 86.
 *
 * ⚠️ Les 80 px sont MESURÉS en production le 2026-07-28 :
 * `/territoires/`, type `com`, **2 457 lignes sur 2 457 strictement uniformes**. Ils se
 * décomposent en `p-2.5` (10+10) + ligne du nom `text-sm` (20) + `mb-1` (4) + ligne
 * des chiffres, dont la hauteur est fixée par le bouton fiche `p-1.5` autour d'un svg
 * de 24 px (6+24+6 = 36).
 *
 * ⚠️ Les 6 px sont l'ex-`space-y-1.5`, **absorbés dans la ligne** (`pb-1.5` sur le
 * conteneur virtuel) et NON restitués par une marge. Une `margin-top` sur un élément
 * en `position: absolute` le décale par rapport à son `translateY` : la gouttière
 * ferait dériver chaque ligne de 6 px de plus que la précédente. Le contenu mesuré en
 * prod valait 211 370 px pour 2 457 × 80 = 196 560 — l'écart de 14 810 px EST cette
 * gouttière (2 456 × 6 = 14 736) plus le padding du conteneur.
 *
 * ⚠️ ET SURTOUT — CETTE CONSTANTE NE TIENT QUE PARCE QUE LE NOM EST `truncate`.
 * Le nom le plus long du jeu de données fait 134 caractères (un ZNIEFF) et tient déjà
 * sur une ligne, tronqué, avec son infobulle. Le jour où quelqu'un retire `truncate`
 * du `<span>` du nom, les lignes deviennent de hauteur variable, le spacer devient
 * faux et **la fin de la liste devient inatteignable** — sans qu'aucune erreur ne soit
 * levée. Verrouillé par un test dédié dans `__tests__/ZoneRow.test.tsx`.
 */
export const ZONE_ROW_HEIGHT = 86

interface ZoneRowProps {
  zone: TerritoireStats
  isSelected: boolean
  /** `listIconName` du type de territoire courant (cf. `getTerritoireConfig`). */
  iconName: string | undefined
  onSelect: (code: string) => void
  onOpenFiche: (code: string) => void
  /**
   * Ancre de visite guidée du bouton fiche (story `backlog-visites-3-ancres`, D3-2), et sa clé
   * (le code de zone). Des chaînes : le `memo` reste juste tant que le parent les garde stables.
   */
  dataTour?: AncreVisite
  dataTourCle?: string
}

/**
 * Une ligne de la liste des territoires.
 *
 * ⚠️ `memo` n'est pas une optimisation de confort : en liste virtualisée, le parent
 * re-rend à CHAQUE frame de scroll. Sans mémoïsation, on remplacerait un problème de
 * VOLUME (2 457 lignes montées) par un problème de FRÉQUENCE (24 lignes re-rendues
 * 60 fois par seconde). Les deux handlers doivent donc rester `useCallback` chez
 * l'appelant, et `zone` provenir directement du tableau d'état (jamais d'objet
 * reconstruit dans le rendu).
 *
 * ⚠️ PATRON ARIA — PREP-2 (« bouton overlay »), **le patron canonique du dépôt**, celui
 * de `CardEspece`/`Zone5Especes` (catalogue des ~9 500 espèces, déjà virtualisé et en
 * production) : le wrapper est un `<div>` SANS rôle interactif ; la SÉLECTION est
 * portée par un vrai `<button type="button" aria-pressed>` en OVERLAY (`absolute
 * inset-0`, en `z-0` derrière le contenu) ; le contenu est `pointer-events-none` (les
 * clics « corps » retombent donc sur l'overlay) et le bouton « fiche » réactive
 * `pointer-events-auto` en restant **sibling** de l'overlay, jamais imbriqué.
 *
 * ⚠️ CORRECTIF DE REVUE 2026-07-29 — la décision T0 avait retenu `role="button"` +
 * `aria-pressed` avec le bouton fiche focalisable À L'INTÉRIEUR, en affirmant que
 * c'était le patron de `CardEspece`. **C'était faux** : `CardEspece` a précisément
 * ABANDONNÉ ce patron en `prep-postepic10-1` / AC1 pour lever `nested-interactive`
 * (cf. l'en-tête de `CardEspece.tsx`), et le dépôt n'a aucune exclusion axe côté
 * espèces. Le patron livré faisait donc DIVERGER les deux listes jumelles — l'inverse
 * exact de l'argument invoqué. PREP-2 satisfait l'exigence clavier **sans** listbox ni
 * `Maj+Entrée` : c'est la troisième voie que le cadrage n'avait pas vue.
 *
 * Bénéfice collatéral : un vrai `<button>` répond nativement à **Entrée ET Espace**
 * (WAI-ARIA Authoring Practices). Le `role="button"` précédent n'écoutait qu'`Enter` —
 * Espace ne sélectionnait pas et faisait défiler le conteneur, emportant hors fenêtre
 * la ligne focalisée.
 */
function ZoneRowBase({ zone, isSelected, iconName, onSelect, onOpenFiche, dataTour, dataTourCle }: ZoneRowProps) {
  const Icon = getZoneIcon(iconName)
  // ⚠️ Repli TERMINAL : le filtre de `Sidebar` écrit `(z.nom ?? z.code ?? '')` — il
  // pose donc que `code` peut être nullish (VM d'un tenant renvoyant NULL). Sans ce
  // dernier repli, le libellé et le `title` vaudraient `undefined` et l'`aria-label`
  // annoncerait « undefined — cliquer pour désélectionner ».
  const libelle = zone.nom ?? zone.code ?? '(sans nom)'
  // Story `backlog-zones-vides-2-communes` (AC4) : une zone sans observation (servie en
  // `zones_affichees = referentiel`) n'a pas de fiche. Elle reste sélectionnable.
  const sansObservation = zone.nb_obs === 0
  // Story `backlog-zones-taxons-sans-espece` : « 1 taxon » au lieu de « 0 esp. » pour une zone
  // observée seulement au-dessus de l'espèce. La règle vit dans `libelleCompteEspeces`, partagée
  // avec le sélecteur de la comparaison.
  const compte = libelleCompteEspeces(zone)
  return (
    <div
      data-testid="zone-row"
      // ⚠️ `title` ICI et pas seulement sur le `<span>` du nom : le contenu est
      // `pointer-events-none` (patron PREP-2), donc une infobulle posée dessus ne
      // s'afficherait plus jamais. Or elle est la seule façon de lire en entier un nom
      // tronqué — jusqu'à 134 caractères dans le jeu de données.
      title={libelle}
      // ⚠️ Card sélectionnée : PAS de `bg-gradient-primary` ICI — le dégradé est
      // peint par le calque interne CARRÉ ci-dessous, et l'arrondi vient du SEUL
      // `overflow-hidden`. Correctif 2026-07-21 : Chromium/Brave n'applique pas le
      // `border-radius` au fond en dégradé de cet élément (retirer
      // `overflow-hidden` donnait des coins franchement CARRÉS — c'est la preuve).
      // Poser les deux ensemble faisait arrondir DEUX FOIS (fond + clip), chacun
      // anticrénelé, décalés d'un sous-pixel ⇒ liseré clair dans l'arc des coins
      // droits. Invisible à gauche, où le marqueur blanc le recouvre : d'où
      // l'asymétrie trompeuse. Un seul arrondi ⇒ plus de frange.
      //
      // ⚠️ AUCUNE classe d'animation d'ENTRÉE ici (`slide-in-right`,
      // `fade-in-scale`) — AC-NEG-1. En liste virtualisée une ligne n'est pas
      // « montée une fois » : elle est RECYCLÉE à chaque passage de fenêtre, et une
      // animation d'entrée rejouerait à chaque recyclage (scintillement permanent au
      // scroll). L'animation d'entrée du PANNEAU, elle, est conservée : elle vit sur
      // la card, qui n'est montée qu'une fois.
      className={`relative w-full text-left p-2.5 rounded-xl overflow-hidden transition-all duration-200 ${
        isSelected
          ? 'text-(--color-on-degrade) shadow-lg'
          : 'bg-white/50 hover:bg-white/70 text-gray-700'
      }`}
    >
      {/* Calque de fond dégradé — VOLONTAIREMENT sans `rounded-*` (cf. note
          ci-dessus). Sous le contenu (`z-0` + contenu en `relative z-10`). */}
      {isSelected && (
        <span aria-hidden="true" className="absolute inset-0 z-0 bg-gradient-primary" />
      )}
      {/* Overlay de sélection (PREP-2) : vrai `<button>`, couvre toute la ligne en
          `z-0` DERRIÈRE le contenu. Les clics « corps » y retombent grâce au
          `pointer-events-none` du contenu. Entrée ET Espace natifs.
          ⚠️ `aria-label` OBLIGATOIRE dans les DEUX états : l'overlay est vide, il n'a
          aucun nom accessible sans lui — et `aria-label` ÉCRASE le nom accessible,
          donc il doit REPRENDRE le nom du territoire, sinon l'état sélectionné serait
          le seul où un lecteur d'écran n'entend plus de quelle zone il s'agit
          (régression a11y produite par un ajout a11y). */}
      <button
        type="button"
        aria-pressed={isSelected}
        aria-label={isSelected ? `${libelle} — cliquer pour désélectionner` : `Sélectionner ${libelle}`}
        onClick={() => onSelect(zone.code)}
        className="absolute inset-0 z-0 cursor-pointer rounded-xl focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-(--color-primary)"
      />
      {/* Second canal NON CHROMATIQUE — pas un raffinement, un correctif de bug :
          en contraste forcé (Windows) les fonds Tailwind sont écrasés et
          l'inversion DISPARAÎT. Une bordure, elle, reste peinte (CanvasText).
          Positionnée en absolu ⇒ hauteur de card inchangée — donc ZONE_ROW_HEIGHT
          reste vrai à l'état sélectionné.
          ⚠️ `border-transparent` en rendu NORMAL : en blanc opaque, ce trait de 4px
          coupait le dégradé sur le bord gauche (grief visuel 2026-07-27). Le variant
          `forced-colors:` le REPEINT explicitement — indispensable, car `transparent`
          est la seule couleur PRÉSERVÉE par le forced-colors mode (css-color-adjust) :
          sans cette re-déclaration, le second canal disparaîtrait pour de bon. */}
      {isSelected && (
        <span
          data-selected-marker
          aria-hidden="true"
          className="absolute left-0 top-1 bottom-1 z-10 border-l-4 border-transparent forced-colors:border-[CanvasText] rounded-full pointer-events-none"
        />
      )}
      {/* ⚠️ `pointer-events-none` sur TOUT le contenu (PREP-2) : c'est ce qui fait
          retomber les clics « corps » sur l'overlay ci-dessus. Seul le bouton fiche
          réactive `pointer-events-auto`. */}
      <div className="relative z-10 font-medium mb-1 flex items-start gap-2 text-sm min-w-0 pointer-events-none">
        <Icon size={14} color={isSelected ? 'var(--color-on-degrade)' : 'var(--color-icon-ink-site)'} className="shrink-0 mt-0.5" />
        {/* ⚠️ `truncate` est STRUCTUREL, pas cosmétique : c'est lui qui garantit
            qu'une ligne fait toujours ZONE_ROW_HEIGHT. Cf. la note de la constante. */}
        <span className="truncate" style={!isSelected ? { color: 'var(--color-icon-ink-site)' } : undefined}>{libelle}</span>
      </div>
      {/* ⛔ Story 28-4.3b (D7) — LES DEUX `gap-1` CI-DESSOUS SONT STRUCTURELS, pas un
          réglage d'espacement : ils étaient `gap-2` (parent) et `gap-3` (enfant), et la
          sidebar est passée de 320 à 288 px dans la bande 1024-1279. Mesuré en navigateur
          à 288 px sur « 25 867 obs. · 1 346 esp. » : `gap-2`/`gap-3` = 12 px de
          débordement, `gap-1`/`gap-3` = 4 px, `gap-1`/`gap-1` = **0**. Les deux `<span>`
          sont `whitespace-nowrap` et l'ancêtre `.collapse-region` est `overflow: hidden`
          ⇒ la coupe est un ROGNAGE, pas une ellipse : rien ne la signale à l'écran.
          ⚠️ Les restaurer ne casse RIEN de visible ici — le gardien est l'oracle de delta
          de `e2e/responsive-sidebar-large-28-4-3b.spec.ts` (AC3), pas le compilateur ni un
          test unitaire (jsdom ne calcule aucun layout). `column-gap` seul est concerné
          (`flex items-center` sans `flex-wrap`) ⇒ `ZONE_ROW_HEIGHT` et la virtualisation
          sont intouchés. Le jumeau `especes/Zone5Especes.tsx` n'a PAS reçu ce remède,
          faute de débordement mesuré sur ce tenant (item `28-4.3b-A` du travail différé) :
          ne pas « harmoniser par symétrie ». */}
      <div className="relative z-10 text-xs opacity-80 flex items-center justify-between gap-1 min-w-0 pointer-events-none">
        <div className="flex items-center gap-1 min-w-0 shrink">
          <span className="whitespace-nowrap flex items-center gap-1">
            <Eye size={11} color={isSelected ? 'var(--color-on-degrade)' : 'var(--color-icon-ink-site)'} />
            {formatNumberFull(zone.nb_obs)} obs.
          </span>
          <span className="whitespace-nowrap flex items-center gap-1">
            <Leaf size={11} color={isSelected ? 'var(--color-on-degrade)' : 'var(--color-icon-ink-site)'} />
            {formatNumberFull(compte.valeur)} {compte.unite}
          </span>
        </div>
        {/* ⚠️ Zone sans observation : PAS de bouton de fiche, mais une CALE de sa taille
            (6 + 24 + 6 = 36 px, `w-9 h-9`). C'est le bouton qui fixe la hauteur de la ligne
            des chiffres (note de `ZONE_ROW_HEIGHT`) : sans la cale, la ligne raccourcirait
            et la liste virtualisée dériverait. */}
        {sansObservation ? (
          <span data-testid="zone-row-sans-fiche" aria-hidden="true" className="shrink-0 w-9 h-9" />
        ) : (
        /* ⚠️ SIBLING de l'overlay de sélection, jamais imbriqué dedans (PREP-2) —
            c'est ce qui lève `nested-interactive`. `pointer-events-auto` le réactive
            dans un contenu qui ne reçoit plus les clics. */
        <button
          type="button"
          onClick={() => onOpenFiche(zone.code)}
          data-tour={dataTour}
          data-tour-cle={dataTourCle}
          /* Le survol : `.survol-voile` (story backlog-cliquables-5, D5-4), plus de gris en dur.
             Sélectionnée, la ligne est peinte du dégradé d'accent : un voile d'accent y disparaîtrait,
             le voile blanc reste, et son fond au repos masque le voile d'accent (utilitaire). */
          className={`shrink-0 p-1.5 rounded-lg transition-all duration-300 hover:drop-shadow-lg pointer-events-auto survol-voile ${isSelected ? 'bg-white/20 hover:bg-white/30' : ''}`}
          title="Ouvrir la fiche territoire"
        >
          {/* ⚠️ L'`id` du dégradé est dérivé du CODE de la zone, donc UNIQUE À UN
              INSTANT DONNÉ tant qu'une zone n'est montée qu'une fois (AC-NEG-3).
              Deux `id` identiques dans un document SVG = rendu indéfini : l'icône
              devient grise, sans qu'aucune erreur ne soit levée. En liste
              virtualisée, c'est le recyclage qui pourrait remonter deux fois la même
              zone — d'où le test dédié. Avant virtualisation, ce document en portait
              2 457 ; il en porte désormais ~24. */}
          <svg width="24" height="24" viewBox="0 0 24 24" fill="none" strokeWidth="2">
            {!isSelected && (
              <defs>
                <linearGradient id={`gradient-zone-fiche-${zone.code}`} x1="0%" y1="0%" x2="100%" y2="100%">
                  <stop offset="0%" stopColor="var(--color-accent)" />
                  <stop offset="100%" stopColor="var(--color-primary)" />
                </linearGradient>
              </defs>
            )}
            <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" stroke={isSelected ? '#ffffff' : `url(#gradient-zone-fiche-${zone.code})`} />
            <path d="M14,2 L14,8 L20,8" stroke={isSelected ? '#ffffff' : `url(#gradient-zone-fiche-${zone.code})`} />
            <path d="M16,13 L8,13 M16,17 L8,17 M10,9 L8,9" stroke={isSelected ? '#ffffff' : `url(#gradient-zone-fiche-${zone.code})`} strokeWidth="1.5" opacity="0.9" />
          </svg>
        </button>
        )}
      </div>
    </div>
  )
}

export default memo(ZoneRowBase)
