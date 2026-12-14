// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

'use client'

import { useState, useEffect, useMemo } from 'react'
// preview-lien-exempt: liens de NAVIGATION ADMIN — l'écran admin lit la configuration RÉELLE,
// jamais un preview (BAS-0, décision 5 ; `avecPreview` refuse d'ailleurs `/admin*`).
// ⚠️ Cette valve est posée sur l'IMPORT, donc elle vaut pour le FICHIER : c'est la seule
// granularité que permet un rideau import-based, et c'est précisément ce que D7 met en garde.
// Les liens de ce fichier qui pointent vers le SITE PUBLIC rendent donc `<LienInterne>` — la
// valve ne les couvre plus, relevé en revue adverse (leur cible n'est pas `/admin`).
// (BAS-1 G2, BAS-0 décision 5) — le middleware efface d'ailleurs le header sur cette branche.
import Link from 'next/link'
import LienInterne from '@/components/LienInterne'
import {
  ExternalLink,
  ArrowUp,
  ArrowDown,
  Filter,
  GripVertical,
  Info,
  LayoutGrid,
  Orbit,
  Sparkles,
  ZoomOut,
} from 'lucide-react'
import {
  DndContext,
  closestCenter,
  PointerSensor,
  useSensor,
  useSensors,
  type DragEndEvent,
} from '@dnd-kit/core'
import {
  SortableContext,
  verticalListSortingStrategy,
  useSortable,
} from '@dnd-kit/sortable'
import { CSS } from '@dnd-kit/utilities'
import type { AdminDraft, VersLot } from '@/hooks/useAdminDraft'
import { useAbortableLoad } from '@/hooks/useAbortableLoad'
import { usePrefersReducedMotion } from '@/hooks/usePrefersReducedMotion'
import { AdminNotice } from '@/components/admin/AdminNotice'
import { AdminCard, ChargementAdmin, PisteInterrupteur } from '@/components/admin/kit'
import { egalProfond } from '@/lib/adminDraft'
// preview-fetch-exempt: ⚠️ **DÉCISION ÉCRITE, PAS UNE EXEMPTION DE CONFORT** (BAS-2, rideau R4,
// posé en revue adverse le 2026-09-04). Ce loader passe par `fetchApi`, donc par
// `avecPreviewFetch`, et `/api/especes/catalogue` VARIE sous preview (`getRegionRefCdSig`,
// `getListeLrPreferee`). Or `/admin/arbre-vivant` est l'un des 10 écrans OUVERTS en bac à sable,
// et un écran de configuration doit montrer la base RÉELLE (BAS-0, décision 5).
// ⚠️ Le risque est aujourd'hui INERTE pour une raison FRAGILE : `_previewCourant` n'est publié
// qu'au rendu du `RootLayout`, donc au chargement COMPLET du document, et aucun lien interne du
// dépôt ne mène du public vers `/admin` — on n'y arrive qu'en tapant l'URL, ce qui remet la
// publication à `null`. ⛔ Le jour où un lien « Configurer » apparaît sur une surface publique
// (geste que BAS-4 rend probable), la navigation devient douce et CET appel part avec le preview
// du visiteur : l'admin réglerait son arbre sur le catalogue d'un autre, en silence. Le remède
// sera alors de dé-publier à l'entrée de l'admin, pas de retirer cette valve.
import { loadCatalogueEspeces } from '@/utils/csvLoader'
import { buildTreeSource } from '@/components/especes/treeSourceAdapter'
import { buildTaxoTree } from '@/lib/especes/buildTaxoTree'
import {
  RADIAL_DEPTHS,
  RADIAL_DEPTH_LABEL,
  MAX_MOUNTED_NODES,
  measureSkeletons,
  resolveRadialDepth,
  type RadialDepth,
  type SkeletonSizes,
} from '@/lib/especes/radialTreeDepth'
import {
  MAX_ZOOM_CEILING,
  MAX_ZOOM_FLOOR,
  MAX_ZOOM_PRESETS_BY_REPR,
  MAX_ZOOM_PRESET_IDS,
  MAX_ZOOM_PRESET_LABEL,
  MIN_ZOOM_CHOICES,
  coupeLeCadrageFocus,
  isZoomableRepresentation,
  libelleMinZoom,
  resolveMinZoom,
  type MaxZoomPresetId,
  type MinZoomChoice,
} from '@/lib/especes/zoomLimits'
import {
  DEFAULT_FILTRAGE,
  FILTRAGE_AIDE,
  FILTRAGE_CHOICES,
  FILTRAGE_LIBELLE,
  resolveFiltrage,
  type FiltrageChoice,
} from '@/lib/especes/arbreFiltre'
// Échelle FIXE du cadrage focus — LUE À SA SOURCE, jamais recopiée : un `1.1` en dur ici dériverait
// du hook sans qu'aucun test ne rougisse, et l'avertissement d'écran mentirait dans les deux sens.
import { DEFAULT_FOCUS_SCALE } from '@/hooks/usePanZoom'
import {
  REPRESENTATION_IDS,
  REPRESENTATION_PRESETS,
  type RepresentationId,
} from '@/lib/representationsCatalog'
import { REPRESENTATIONS_REGISTRY } from '@/components/dashboards/representations/representationsRegistry'
import { phraseDeGeste } from '@/components/dashboards/representations/gestureAffordance'
import {
  applyConfig,
  toggleCard,
  moveCard,
  reorderCard,
  setDefault,
  setRadialDepth,
  setMaxZoom,
  setMinZoom,
  setFiltrage,
  activateAll,
  toStatePayload,
  isLastEnabled,
  enabledCount,
  type ComposerState,
} from './arbreComposerReducers'

/**
 * Story backlog-admin-13c : le brouillon porte l'ÉTAT du composeur (`ComposerState`, semé par
 * `seedFromRaw`), et le lot en poste la sérialisation `toStatePayload`, la valeur que l'ancien
 * bouton écrivait (AC9). Les cartes portent un `id` : réordonner compte pour une modification.
 */
export const VERS_LOT_REPRESENTATIONS: Readonly<Record<string, VersLot>> = {
  representations_config: (_reference, brouillon) => [
    { key: 'representations_config', data: toStatePayload(brouillon as ComposerState) },
  ],
}

/**
 * Story 26-15 (D6) — **le plafond de zoom, sur la carte de SA représentation.**
 *
 * ⛔ **Pas sept curseurs alignés dans un panneau global** : l'admin ne saurait pas lequel toucher,
 * ni ce qu'il risque, et n'y reviendrait jamais. Le composeur liste déjà les représentations : le
 * réglage vit là où on parle déjà de cette vue-là — et **uniquement** pour celles qui ont un
 * viewport zoomable (le Tableau et la Galaxie n'ont pas de ligne : afficher un réglage inapplicable
 * est la première source de confusion).
 *
 * ⭐ **Progressive disclosure, et le défaut doit se LIRE comme un défaut** (D6.2) : tant que rien
 * n'est posé, une ligne discrète — *« Zoom maximal : Standard (par défaut) »* — sans champ et sans
 * chiffre. Un chiffre affiché d'emblée fait croire à un réglage déjà pris ; et sans la mention
 * « par défaut », l'admin n'ose pas y toucher, ou y touche sans raison.
 *
 * ⚠️ **Un `<select>`, PAS un second radiogroup** : cette carte porte déjà un `role="radio"` du
 * radiogroup « Vue d'ouverture » (sur le bouton « Ouvrir ici », dont ce bloc est un FRÈRE — pas un
 * descendant : un `role="radio"` n'admet pas d'enfant focusable). Des `role="radio"` ajoutés ici
 * seraient malgré tout happés par le groupe parent — un lecteur d'écran annoncerait « 3 sur 21 » et
 * les flèches navigueraient entre deux réglages qui n'ont rien à voir. Le `<select>` natif est
 * familier, étiqueté, et neutre pour le groupe parent.
 *
 * ⚠️ **Choisir « Standard » REMET AU DÉFAUT (valeur retirée), il ne fige pas 8 en base.** Sinon le
 * premier passage sur ce réglage clouerait le tenant à la valeur du jour, et un futur ajustement du
 * défaut de code ne l'atteindrait plus jamais — sans que personne ne l'ait décidé.
 */
function ZoomSetting({
  id,
  label,
  value,
  onChange,
}: {
  id: RepresentationId
  label: string
  value: number | undefined
  onChange: (id: RepresentationId, v: number | undefined) => void
}) {
  const [ouvert, setOuvert] = useState(false)
  /**
   * Saisie du champ « Avancé » — texte LOCAL **committé au `blur` ou à `Entrée`, jamais à la
   * frappe**.
   *
   * ⛔ **CODE REVIEW 2026-08-01 — deux fautes que le commit-à-la-frappe produisait.** (1) Toute
   * frappe intermédiaire *dans* les bornes partait dans l'état : taper « 4 » avant « 45 » commitait
   * `4`, et s'interrompre là l'enregistrait. Le commentaire d'origine attribuait cette protection à
   * l'état local, alors qu'elle venait du seul test de bornes — qui ne distingue pas une frappe
   * d'une intention. (2) Effacer le champ sortait par `return` sans rien défaire : la valeur
   * abandonnée restait dans l'état, le résumé continuait d'afficher « Personnalisé (×20) », et
   * « Enregistrer » la persistait. Vider le champ **remet donc au défaut**, comme « Réinitialiser ».
   *
   * ⚠️ Et la saisie est **synchronisée sur la valeur en vigueur** à chaque ouverture du panneau : un
   * champ vide en face d'un réglage posé donnait à lire « rien de réglé » là où il y avait `40`.
   */
  const [saisie, setSaisie] = useState('')
  const paliers = MAX_ZOOM_PRESETS_BY_REPR[id]
  const palierCourant: MaxZoomPresetId | null =
    value === undefined ? 'standard' : (MAX_ZOOM_PRESET_IDS.find((p) => paliers[p] === value) ?? null)

  const resume =
    value === undefined
      ? `${MAX_ZOOM_PRESET_LABEL.standard} (par défaut)`
      : palierCourant
        ? `${MAX_ZOOM_PRESET_LABEL[palierCourant]} (×${value})`
        : `Personnalisé (×${value})`

  const saisieNb = saisie.trim() === '' ? null : Number(saisie.replace(',', '.'))
  const saisieInvalide =
    saisieNb !== null &&
    (!Number.isFinite(saisieNb) || saisieNb < MAX_ZOOM_FLOOR || saisieNb > MAX_ZOOM_CEILING)

  /** Committe la saisie courante : vide ⇒ retour au défaut, légale ⇒ posée, illégale ⇒ ignorée. */
  const commitSaisie = () => {
    if (saisieNb === null) {
      if (value !== undefined) onChange(id, undefined)
      return
    }
    // ⛔ Aucune valeur hors bornes ne part dans l'état — et aucun CLAMP non plus : on ne substitue
    // jamais une borne à ce que l'admin a tapé (D5/AC-9). Le message d'aide explique, il ne gronde pas.
    if (!saisieInvalide) onChange(id, saisieNb)
  }

  const ouvrir = () =>
    setOuvert((o) => {
      // Le champ « Avancé » repart TOUJOURS de la valeur en vigueur (ou du vide si rien n'est posé).
      if (!o) setSaisie(value === undefined ? '' : String(value))
      return !o
    })

  const effectif = value ?? paliers.standard
  const sousCadrageFocus = coupeLeCadrageFocus(id, effectif, DEFAULT_FOCUS_SCALE)

  const selectId = `zoom-select-${id}`
  const champId = `zoom-avance-${id}`

  return (
    <div className="mt-3 pt-3 border-t border-white/5" data-testid={`zoom-setting-${id}`}>
      <div className="flex items-center gap-3 flex-wrap">
        <span className="text-xs text-gray-400">
          Zoom maximal : <span className="text-gray-300" data-testid={`zoom-resume-${id}`}>{resume}</span>
        </span>
        <button
          type="button"
          onClick={ouvrir}
          aria-expanded={ouvert}
          // ⚠️ `aria-controls` UNIQUEMENT quand la cible existe : replié, `#zoom-panel-{id}` n'est pas
          // monté, et cinq IDREF pendants sont le pire cas d'a11y de cet écran.
          aria-controls={ouvert ? `zoom-panel-${id}` : undefined}
          // ⚠️ Nom accessible PORTANT LA REPRÉSENTATION : sortis de leur contexte visuel — c'est-à-dire
          // dans la liste de contrôles d'un lecteur d'écran — cinq boutons « Personnaliser » sont
          // indiscernables.
          aria-label={`${ouvert ? 'Terminer' : value === undefined ? 'Personnaliser' : 'Modifier'} le zoom maximal de « ${label} »`}
          data-testid={`zoom-toggle-${id}`}
          className="text-xs underline underline-offset-2 text-gray-400 hover:text-gray-200"
        >
          {ouvert ? 'Terminer' : value === undefined ? 'Personnaliser' : 'Modifier'}
        </button>
        {value !== undefined && (
          <button
            type="button"
            onClick={() => {
              setSaisie('')
              onChange(id, undefined)
            }}
            aria-label={`Réinitialiser le zoom maximal de « ${label} »`}
            data-testid={`zoom-reset-${id}`}
            className="text-xs text-gray-500 hover:text-gray-300"
          >
            Réinitialiser
          </button>
        )}
      </div>

      {ouvert && (
        <div id={`zoom-panel-${id}`} className="mt-3 space-y-3">
          <div className="flex items-center gap-2 flex-wrap">
            {/* ⚠️ La promesse est BORNÉE à l'arbre du vivant : `TreeTaxonomique` est aussi monté par
                `ZoneDashboards` et `ComparisonStatsGrid`, hors de tout `ZoomBoundsProvider` — ces
                surfaces gardent le défaut. Écrire « vos visiteurs » sans dire OÙ promettait un
                réglage global que le canal ne porte pas. */}
            <label htmlFor={selectId} className="text-xs text-gray-400">
              Jusqu’où vos visiteurs peuvent zoomer dans « {label} », sur la page Espèces
            </label>
            <select
              id={selectId}
              value={palierCourant ?? 'custom'}
              onChange={(e) => {
                const v = e.target.value
                if (v === 'custom') return
                setSaisie('')
                // « Standard » ⇒ on RETIRE la valeur (retour au défaut), on ne la fige pas.
                onChange(id, v === 'standard' ? undefined : paliers[v as MaxZoomPresetId])
              }}
              className="text-xs rounded-lg px-2 py-1.5 bg-white/5 border border-white/15 text-gray-200"
            >
              {MAX_ZOOM_PRESET_IDS.map((p) => (
                <option key={p} value={p}>
                  {MAX_ZOOM_PRESET_LABEL[p]} (×{paliers[p]})
                  {p === 'standard' ? ', par défaut' : ''}
                </option>
              ))}
              {/* `palierCourant === null` implique déjà `value !== undefined` (l'absence retombe sur
                  « standard ») — la seconde condition d'origine était morte et suggérait un état
                  inatteignable. */}
              {palierCourant === null && <option value="custom">Personnalisé (×{value})</option>}
            </select>
          </div>

          {/* ⚠️ AVERTISSEMENT, pas une garde : la bande dure `[FLOOR, CEILING]` n'entraîne PAS la
              relation `fit_plancher × maxZoom ≥ focusScale` pour les valeurs RÉGLÉES (26-14 ne la
              verrouille que pour les défauts), et un plancher par représentation est hors périmètre.
              Mais le palier « Vue d'ensemble » de l'Arbre est DANS cette zone, offert dans un menu
              déroulant sous un libellé rassurant : le taire aurait été le seul vrai mensonge. */}
          {sousCadrageFocus && (
            <p className="text-xs text-amber-800" data-testid={`zoom-focus-warning-${id}`}>
              À ce plafond, quand l’affichage est très dense, le clic sur un taxon ne zoomera plus :
              le cadrage automatique bute déjà sur la limite. Au-dessus de ×8, il fonctionne partout.
            </p>
          )}

          {/* « Avancé » replié — la plage est une VALIDATION D'ENTRÉE, pas un jugement éditorial :
              elle n'arbitre rien, elle empêche seulement un état où le produit ne fonctionne plus.
              Le message EXPLIQUE (pourquoi ces bornes), il ne gronde pas. */}
          <details>
            <summary className="text-xs text-gray-500 cursor-pointer">Avancé</summary>
            <div className="mt-2 space-y-1">
              <label htmlFor={champId} className="block text-xs text-gray-400">
                Valeur exacte, en multiples de la vue d’ensemble (de {MAX_ZOOM_FLOOR} à {MAX_ZOOM_CEILING})
              </label>
              <input
                id={champId}
                type="number"
                inputMode="decimal"
                min={MAX_ZOOM_FLOOR}
                max={MAX_ZOOM_CEILING}
                step={0.5}
                value={saisie}
                placeholder={String(value ?? paliers.standard)}
                data-testid={`zoom-input-${id}`}
                aria-invalid={saisieInvalide || undefined}
                aria-describedby={`${champId}-aide`}
                onChange={(e) => setSaisie(e.target.value)}
                onBlur={commitSaisie}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault()
                    commitSaisie()
                  }
                }}
                className="w-28 text-xs rounded-lg px-2 py-1.5 bg-white/5 border border-white/15 text-gray-200"
              />
              <p id={`${champId}-aide`} className="text-xs text-gray-500">
                {saisieInvalide ? (
                  <span data-testid={`zoom-hint-${id}`}>
                    En dessous de ×{MAX_ZOOM_FLOOR}, le zoom n’a plus d’effet visible ; au-delà de ×
                    {MAX_ZOOM_CEILING}, on ne voit plus assez de contexte pour se repérer. Cette
                    valeur n’a donc pas été retenue.
                  </span>
                ) : (
                  <>
                    ×1 = la vue d’ensemble. La valeur est prise en compte quand vous quittez le champ
                    (ou avec Entrée) ; le champ vidé revient au défaut.
                  </>
                )}
              </p>
            </div>
          </details>
        </div>
      )}
    </div>
  )
}

interface SortableCardProps {
  card: ComposerState['cards'][number]
  index: number
  /** Nombre de cartes actives : elles occupent les premiers rangs (état normalisé, partie B de BAS-13). */
  nbActives: number
  isDefault: boolean
  isLocked: boolean
  reducedMotion: boolean
  /** Story 26-15 — plafond de zoom POSÉ pour cette repr, `undefined` = rien posé (≠ posé au défaut). */
  maxZoom: number | undefined
  onToggle: (id: RepresentationId) => void
  onMove: (id: RepresentationId, dir: -1 | 1) => void
  onSetDefault: (id: RepresentationId) => void
  onSetMaxZoom: (id: RepresentationId, v: number | undefined) => void
  onDefaultKeyDown: (e: React.KeyboardEvent<HTMLButtonElement>, id: RepresentationId) => void
}

function SortableCard({
  card,
  index,
  nbActives,
  isDefault,
  isLocked,
  reducedMotion,
  maxZoom,
  onToggle,
  onMove,
  onSetDefault,
  onSetMaxZoom,
  onDefaultKeyDown,
}: SortableCardProps) {
  // Story `backlog-bac-a-sable-admin-13` (partie B) : l'ordre d'une inactive n'est écrit nulle part,
  // elle ne se déplace donc pas ; ses boutons le disent, sa poignée ne glisse pas.
  const { listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id: card.id, disabled: !card.enabled })
  const entry = REPRESENTATIONS_REGISTRY[card.id]
  const Icon = entry.icon

  const style: React.CSSProperties = {
    transform: CSS.Transform.toString(transform),
    // Reduced-motion : pas d'animation de glissement (§P8).
    transition: reducedMotion ? undefined : transition,
    opacity: isDragging ? 0.6 : 1,
  }

  return (
    <li
      ref={setNodeRef}
      style={style}
      data-testid={`composer-card-${card.id}`}
      className="modern-card p-4"
    >
      <div className="flex items-center gap-3">
      {/* Poignée de drag (souris SEULE) + réordonnancement clavier par boutons ↑↓.
          ⚠️ Ne PAS spreader `{...attributes}` de useSortable : ils posent tabIndex=0/role=button,
          ce qui ferait un tab-stop focusable mais aria-hidden (fantôme AT) — le clavier passe
          par les boutons ↑↓, pas par un mode drag-clavier (pas de KeyboardSensor). */}
      <div className="flex flex-col items-center gap-1 shrink-0">
        <button
          type="button"
          onClick={() => onMove(card.id, -1)}
          disabled={!card.enabled || index === 0}
          aria-label={card.enabled ? `Monter « ${entry.label} » dans l’ordre` : `Monter « ${entry.label} » : activez d’abord cette vue`}
          className="p-1 rounded text-gray-400 hover:text-gray-200 disabled:opacity-30 disabled:cursor-not-allowed"
        >
          <ArrowUp size={14} aria-hidden="true" />
        </button>
        <span
          {...listeners}
          className="cursor-grab active:cursor-grabbing text-gray-500"
          aria-hidden="true"
        >
          <GripVertical size={16} />
        </span>
        <button
          type="button"
          onClick={() => onMove(card.id, 1)}
          disabled={!card.enabled || index >= nbActives - 1}
          aria-label={card.enabled ? `Descendre « ${entry.label} » dans l’ordre` : `Descendre « ${entry.label} » : activez d’abord cette vue`}
          className="p-1 rounded text-gray-400 hover:text-gray-200 disabled:opacity-30 disabled:cursor-not-allowed"
        >
          <ArrowDown size={14} aria-hidden="true" />
        </button>
      </div>

      {/* Toggle on/off — verrouillé si dernière carte activée (« au moins une vue »).
          La raison du verrou vit AUSSI dans l'aria-label (`title` seul n'est pas restitué
          de façon fiable par les technologies d'assistance). */}
      <button
        type="button"
        role="switch"
        aria-checked={card.enabled}
        onClick={() => onToggle(card.id)}
        disabled={isLocked}
        title={isLocked ? 'Au moins une vue doit rester active' : undefined}
        aria-label={
          isLocked
            ? `Désactiver « ${entry.label} » : au moins une vue doit rester active`
            : `${card.enabled ? 'Désactiver' : 'Activer'} « ${entry.label} »`
        }
        className="relative shrink-0 disabled:cursor-not-allowed disabled:opacity-60"
      >
        <PisteInterrupteur actif={card.enabled} />
      </button>

      {/* Vignette (icône du registre, v1 statique) + nom + ligne « à quoi ça sert » */}
      <span
        className="voile-accent shrink-0 w-10 h-10 rounded-lg flex items-center justify-center"
        aria-hidden="true"
      >
        <Icon className="w-5 h-5" />
      </span>
      <div className="min-w-0 flex-1">
        <p className="text-sm font-medium text-gray-200">{entry.label}</p>
        {/* Story `backlog-smartphone-9` (D9-4) : le registre sépare « ce que ça montre » et le geste ;
            le composeur recolle la phrase SOURIS, son rendu à l'écran ne change pas. */}
        {entry.description && (
          <p className="text-xs text-gray-500 mt-0.5">
            {[entry.description, phraseDeGeste(entry.gesteVue, 'souris')].filter(Boolean).join(' ')}
          </p>
        )}
      </div>

      {/* Radio « Vue d'ouverture » : uniquement sur cartes activées (on n'ouvre pas sur une vue coupée).
          Choisi : bordure et point à l'encre d'accent, voile d'accent (`.voile-accent`), comme les
          trois radiogroupes plus bas. Le libellé lit un jeton de
          TEXTE : l'encre, calée sur 4,5:1 contre le fond nu, n'y tient plus sur le voile. */}
      {card.enabled ? (
        <button
          type="button"
          role="radio"
          aria-checked={isDefault}
          tabIndex={isDefault ? 0 : -1}
          onClick={() => onSetDefault(card.id)}
          onKeyDown={(e) => onDefaultKeyDown(e, card.id)}
          aria-label={`Ouvrir sur « ${entry.label} »`}
          className={`shrink-0 flex items-center gap-2 rounded-lg px-3 py-1.5 text-xs transition-colors${isDefault ? ' voile-accent' : ''}`}
          style={{ border: `1px solid ${isDefault ? 'var(--color-accent-ink)' : 'transparent'}` }}
        >
          <span
            aria-hidden="true"
            className="w-3.5 h-3.5 shrink-0 rounded-full border-2 flex items-center justify-center"
            style={{ borderColor: 'var(--color-accent-ink)' }}
          >
            {isDefault && (
              <span className="w-1.5 h-1.5 rounded-full" style={{ background: 'var(--color-accent-ink)' }} />
            )}
          </span>
          <span className={isDefault ? 'font-semibold text-(--admin-text)' : 'text-gray-400'}>
            {isDefault ? 'Ouvre ici' : 'Ouvrir ici'}
          </span>
        </button>
      ) : (
        <span className="shrink-0 text-[11px] italic text-gray-600 px-3">Désactivée</span>
      )}
      </div>

      {/* Story 26-15 (D6.1) — le réglage de zoom, uniquement pour les représentations à viewport
          zoomable. ⚠️ Le prédicat vient du noyau (`isZoomableRepresentation`), il n'est PAS
          ré-inliné ici : une seconde liste de reprs zoomables divergerait de celle que le résolveur
          lit, et l'écran offrirait un réglage sans effet — ou en cacherait un qui en a. */}
      {isZoomableRepresentation(card.id) && (
        <ZoomSetting id={card.id} label={entry.label} value={maxZoom} onChange={onSetMaxZoom} />
      )}
    </li>
  )
}

/**
 * Composeur admin « Arbre du vivant » (story 23-4) — grille réordonnable des représentations
 * CONSTRUCTIBLES + presets + boucle HERO hot-reload. Toute la logique de mutation vit dans les
 * réducteurs purs (`arbreComposerReducers.ts`, testables) ; ce composant peint l'état.
 *
 * Story backlog-admin-13c : il n'enregistre plus rien lui-même. Il lit et modifie la clé
 * `representations_config` du brouillon de la page (`PageEspecesPanel`, qui la charge et rend la
 * barre d'enregistrement) ; sa date lui vient de la page, qui la met à jour après un succès.
 *
 * ⚠️ Câblage config = 100 % réutilisé de 23-3 (whitelists, schéma Zod, résolveur, hot-reload
 * natif via `revalidateTag('admin-config')` au POST). Aucune plomberie serveur neuve.
 */
export default function ArbreVivantComposer({ draft, modifieLe }: { draft: AdminDraft; modifieLe: string | null }) {
  const reducedMotion = usePrefersReducedMotion()

  const state = draft.valeur<ComposerState>('representations_config') ?? null
  /** Un geste du composeur : un réducteur pur appliqué au brouillon, ou l'état suivant. */
  const setState = (f: ComposerState | ((prev: ComposerState) => ComposerState)) =>
    draft.modifier<ComposerState>('representations_config', typeof f === 'function' ? f : () => f)
  // Micro-toast LOCAL (inline discret) pour « default déplacé » — distinct du toast global de save.
  // Objet (pas string) : chaque déclenchement crée une NOUVELLE identité, donc l'effet de
  // temporisation se réarme même quand deux messages consécutifs sont identiques.
  const [defaultMovedToast, setDefaultMovedToast] = useState<{ msg: string } | null>(null)

  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 5 } }))

  /**
   * Story 26-11 (T4) — **le compte de nœuds de chaque preset, mesuré sur CETTE instance.**
   *
   * ⚠️ **Exigence non négociable d'ADR-26-16** : *« le rabattement silencieux est acceptable en
   * runtime ; il ne l'est pas dans l'écran qui règle. »* Afficher `40 / 161 / 913` en dur (les
   * chiffres d'une instance) serait un chiffre **faux** sur une autre, pas une approximation.
   *
   * ⚠️ **Aucune route neuve** : on relit le catalogue public que `/especes` charge déjà
   * (`/api/especes/catalogue`, `revalidate 86400`), et on reconstruit la même hiérarchie avec les
   * mêmes fonctions pures que la page publique. Un endpoint d'agrégation dédié donnerait le même
   * nombre au prix d'une surface serveur de plus à tenir en parité — et c'est justement la parité
   * qui compte ici : ce compte doit être **celui que la couronne montera**, pas une estimation.
   *
   * Chargement SÉPARÉ de la config (`useAbortableLoad` distinct) : le composeur reste pleinement
   * utilisable si le catalogue est lent ou indisponible — on n'affiche alors simplement aucun
   * chiffre, jamais un chiffre inventé.
   */
  const { data: catalogue, error: catalogueError } = useAbortableLoad(
    (signal) => loadCatalogueEspeces(signal),
    []
  )
  const tailles: SkeletonSizes | null = useMemo(() => {
    if (!catalogue) return null
    const source = buildTreeSource(catalogue)
    return measureSkeletons(buildTaxoTree(source.speciesData, source.observedCdRefs))
  }, [catalogue])

  // Le micro-toast « default déplacé » s'efface seul après quelques secondes.
  useEffect(() => {
    if (!defaultMovedToast) return
    const t = setTimeout(() => setDefaultMovedToast(null), 4000)
    return () => clearTimeout(t)
  }, [defaultMovedToast])

  const handleToggle = (id: RepresentationId) => {
    if (!state) return
    const next = toggleCard(state, id)
    if (next === state) return
    // Décocher la carte par défaut a déplacé la vue d'ouverture → micro-toast informatif.
    if (next.default !== state.default) {
      setDefaultMovedToast({ msg: `Vue d’ouverture déplacée sur « ${REPRESENTATIONS_REGISTRY[next.default].label} »` })
    }
    setState(next)
  }

  const handleMove = (id: RepresentationId, dir: -1 | 1) => {
    setState((prev) => (prev ? moveCard(prev, id, dir) : prev))
  }

  const handleSetDefault = (id: RepresentationId) => {
    setState((prev) => (prev ? setDefault(prev, id) : prev))
  }

  // Story 26-15 — `undefined` = « Réinitialiser » (la propriété est RETIRÉE, pas figée au défaut).
  const handleSetMaxZoom = (id: RepresentationId, v: number | undefined) => {
    setState((prev) => (prev ? setMaxZoom(prev, id, v) : prev))
  }

  /**
   * Story `backlog-arbre-vivant-plancher-dezoom-admin` : navigation clavier du radiogroup « Recul
   * maximal », même patron que `handleDefaultKeyDown` : les flèches déplacent focus ET sélection,
   * en boucle. Choisir le défaut retire la valeur (`setMinZoom`).
   */
  const handleMinZoomKeyDown = (e: React.KeyboardEvent<HTMLButtonElement>, v: MinZoomChoice) => {
    if (!['ArrowDown', 'ArrowRight', 'ArrowUp', 'ArrowLeft'].includes(e.key)) return
    e.preventDefault()
    const delta = e.key === 'ArrowDown' || e.key === 'ArrowRight' ? 1 : -1
    const i = MIN_ZOOM_CHOICES.indexOf(v)
    const j = (i + delta + MIN_ZOOM_CHOICES.length) % MIN_ZOOM_CHOICES.length
    const group = e.currentTarget.closest('[role="radiogroup"]')
    group?.querySelectorAll<HTMLButtonElement>('[role="radio"]')[j]?.focus()
    setState((prev) => (prev ? setMinZoom(prev, MIN_ZOOM_CHOICES[j]) : prev))
  }

  /**
   * Story `backlog-filtres-especes-10` (AC4) : même navigation clavier pour le radiogroup « Arbre
   * filtré ». Choisir automatique (le défaut) retire la valeur (`setFiltrage`).
   */
  const handleFiltrageKeyDown = (e: React.KeyboardEvent<HTMLButtonElement>, v: FiltrageChoice) => {
    if (!['ArrowDown', 'ArrowRight', 'ArrowUp', 'ArrowLeft'].includes(e.key)) return
    e.preventDefault()
    const delta = e.key === 'ArrowDown' || e.key === 'ArrowRight' ? 1 : -1
    const i = FILTRAGE_CHOICES.indexOf(v)
    const j = (i + delta + FILTRAGE_CHOICES.length) % FILTRAGE_CHOICES.length
    const group = e.currentTarget.closest('[role="radiogroup"]')
    group?.querySelectorAll<HTMLButtonElement>('[role="radio"]')[j]?.focus()
    setState((prev) => (prev ? setFiltrage(prev, FILTRAGE_CHOICES[j]) : prev))
  }

  const handleDragEnd = (e: DragEndEvent) => {
    const { active, over } = e
    if (!over || active.id === over.id || !state) return
    const to = state.cards.findIndex((c) => c.id === String(over.id))
    setState(reorderCard(state, String(active.id) as RepresentationId, to))
  }

  /**
   * Navigation clavier du radiogroup « Vue d'ouverture » (pattern WAI-ARIA APG, copié de
   * `AdminHomeClient`) : les flèches déplacent le focus ET la sélection parmi les cartes ACTIVÉES.
   */
  const handleDefaultKeyDown = (e: React.KeyboardEvent<HTMLButtonElement>, id: RepresentationId) => {
    if (!state) return
    if (!['ArrowDown', 'ArrowRight', 'ArrowUp', 'ArrowLeft'].includes(e.key)) return
    e.preventDefault()
    const enabledIds = state.cards.filter((c) => c.enabled).map((c) => c.id)
    const delta = e.key === 'ArrowDown' || e.key === 'ArrowRight' ? 1 : -1
    const i = enabledIds.indexOf(id)
    const j = (i + delta + enabledIds.length) % enabledIds.length
    const group = e.currentTarget.closest('[role="radiogroup"]')
    group?.querySelectorAll<HTMLButtonElement>('[role="radio"]')[j]?.focus()
    setState(setDefault(state, enabledIds[j]))
  }

  // ⚠️ La profondeur COURANTE, **les plafonds de zoom, le recul et le mode de l'arbre filtré** sont passés au preset : un preset curate
  // une composition, il ne réinitialise ni la densité du premier écran ni la profondeur
  // d'exploration (réglages que l'admin n'a pas touchés — il n'aurait aucune raison de le soupçonner).
  const applyPreset = (raw: unknown) =>
    setState((prev) => applyConfig(raw, prev?.radialDepth, prev?.maxZooms, prev?.minZoom, prev?.filtrage))
  const handleActivateAll = () => setState((prev) => (prev ? activateAll(prev) : prev))

  // Le brouillon est semé par la page (`PageEspecesPanel`) : tant qu'il ne l'est pas, un squelette.
  if (!state) return <ChargementAdmin hauteurs={['h-64']} />

  // Story backlog-admin-14b (AC14) : les quatre cartes datées écrivent toutes `representations_config`,
  // chacune ses champs. Repliée, une carte dit qu'elle porte une modification si l'un de SES champs
  // diffère de la référence, pas dès que la clé est modifiée.
  const reference = draft.reference<ComposerState>('representations_config')
  const champsModifies = (...champs: (keyof ComposerState)[]) =>
    reference !== undefined && champs.some((c) => !egalProfond(reference[c], state[c]))

  return (
    <div className="space-y-6" data-testid="arbre-composer">
      {/* Barre de presets + « Tout activer » — pré-remplissent le brouillon, rien n'est écrit. La
          carte n'écrit aucune clé à elle : pas de date (elle modifie celle des cartes suivantes). */}
      <AdminCard
        titre="Points de départ"
        icone={Sparkles}
        repliable
        description="Un modèle pré-remplit les réglages ci-dessous ; rien n’est enregistré tant que vous ne cliquez pas sur « Enregistrer »."
      >
        <div className="flex flex-wrap gap-2">
          {REPRESENTATION_PRESETS.map((preset) => (
            <button
              key={preset.id}
              type="button"
              onClick={() => applyPreset(preset.config)}
              data-testid={`preset-${preset.id}`}
              className="py-1.5 px-4 rounded-lg text-sm font-medium border border-white/15 bg-white/5 text-gray-200 hover:bg-white/10 transition-colors"
            >
              {preset.label}
            </button>
          ))}
          <button
            type="button"
            onClick={handleActivateAll}
            data-testid="preset-activate-all"
            className="py-1.5 px-4 rounded-lg text-sm font-medium border border-white/15 bg-white/5 text-gray-200 hover:bg-white/10 transition-colors"
          >
            Tout activer
          </button>
        </div>
      </AdminCard>

      {/* Grille des représentations = radiogroup « Vue d'ouverture ». Les quatre cartes suivantes
          écrivent toutes `representations_config` : chacune porte sa date (patron de Couleurs). */}
      <AdminCard
        titre="Vos représentations"
        icone={LayoutGrid}
        modifieLe={modifieLe}
        repliable
        modifiee={champsModifies('cards', 'default', 'maxZooms')}
        description="Activez, réordonnez (l’ordre du haut vers le bas = l’ordre du menu) et choisissez la vue d’ouverture."
      >

        {defaultMovedToast && (
          <div
            className="px-3 py-2 rounded-lg bg-white/5 border border-white/10 text-xs text-gray-300"
            role="status"
            data-testid="default-moved-toast"
          >
            {defaultMovedToast.msg}
          </div>
        )}

        {/* Nom accessible « Vue d'ouverture » (AC5) — PAS le h2 « Vos représentations » qui
            titre toute la section : le radiogroup ne porte que le choix de la vue par défaut. */}
        <div role="radiogroup" aria-label="Vue d’ouverture">
          <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={handleDragEnd}>
            <SortableContext items={state.cards.map((c) => c.id)} strategy={verticalListSortingStrategy}>
              <ul className="space-y-3">
                {state.cards.map((card, index) => (
                  <SortableCard
                    key={card.id}
                    card={card}
                    index={index}
                    nbActives={enabledCount(state)}
                    isDefault={state.default === card.id}
                    isLocked={isLastEnabled(state, card.id)}
                    reducedMotion={reducedMotion}
                    maxZoom={state.maxZooms[card.id]}
                    onToggle={handleToggle}
                    onMove={handleMove}
                    onSetDefault={handleSetDefault}
                    onSetMaxZoom={handleSetMaxZoom}
                    onDefaultKeyDown={handleDefaultKeyDown}
                  />
                ))}
              </ul>
            </SortableContext>
          </DndContext>
        </div>

        {/* Bandeau a11y CALME — la table reste garantie hors `available` (INV-C, container).
            Ton posé (pas une alerte) : c'est un argument de vente, pas une charge de l'admin. */}
        <div
          className="flex items-start gap-3 px-3 py-2.5 rounded-lg bg-white/5 border border-white/10"
          data-testid="table-a11y-banner"
        >
          <Info size={16} className="text-gray-400 shrink-0 mt-0.5" aria-hidden="true" />
          <p className="text-xs text-gray-400">
            Le tableau reste <strong className="text-gray-300">toujours disponible pour les lecteurs d’écran
            et au clavier</strong>, même décoché : l’accessibilité de l’arbre du vivant est garantie quoi
            que vous choisissiez.
          </p>
        </div>
      </AdminCard>

      {/* Story 26-11 (T4 / ADR-26-16) — profondeur du premier écran de la COURONNE. Section à part
          de la grille : la composition dit *quelles vues existent*, la profondeur dit *ce que l'une
          d'elles montre avant tout clic*. Deux questions orthogonales, comme `beta_features` vs
          `share_config`. */}
      <div data-testid="radial-depth-section">
      <AdminCard
        titre="Densité de la Couronne"
        icone={Orbit}
        modifieLe={modifieLe}
        repliable
        modifiee={champsModifies('radialDepth')}
        description={
          <>
            Ce que la couronne montre <strong>avant tout clic</strong>. Les visiteurs peuvent toujours
            déplier une branche pour descendre plus bas.
          </>
        }
      >

        <div role="radiogroup" aria-label="Densité de la Couronne" className="space-y-2">
          {RADIAL_DEPTHS.map((d) => {
            const choisi = state.radialDepth === d
            const compte = tailles?.[d] ?? null
            // ⚠️ Le rabattement est calculé avec le MÊME résolveur que le rendu public — pas une
            // règle réécrite ici. Une seconde implémentation dériverait, et l'écran de réglage
            // annoncerait un comportement que la page n'a pas.
            const rabattuVers = tailles ? resolveRadialDepth(d, tailles) : null
            const seraRabattu = rabattuVers !== null && rabattuVers !== d
            return (
              <button
                key={d}
                type="button"
                role="radio"
                aria-checked={choisi}
                tabIndex={choisi ? 0 : -1}
                data-testid={`radial-depth-${d}`}
                onClick={() => setState((prev) => (prev ? setRadialDepth(prev, d) : prev))}
                className={`w-full flex items-center gap-3 rounded-lg px-3 py-2.5 text-left transition-colors${choisi ? ' voile-accent' : ''}`}
                style={{ border: `1px solid ${choisi ? 'var(--color-accent-ink)' : 'rgba(255,255,255,0.1)'}` }}
              >
                <span
                  aria-hidden="true"
                  className="w-3.5 h-3.5 shrink-0 rounded-full border-2 flex items-center justify-center"
                  style={{ borderColor: 'var(--color-accent-ink)' }}
                >
                  {choisi && <span className="w-1.5 h-1.5 rounded-full" style={{ background: 'var(--color-accent-ink)' }} />}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="text-sm font-medium text-gray-200">
                    {RADIAL_DEPTH_LABEL[d]}
                    {d === 'famille' && <span aria-hidden="true"> ★</span>}
                  </span>
                  <span className="block text-xs text-gray-500 mt-0.5">
                    {/* ⚠️ Le compte est MESURÉ sur cette instance, jamais les chiffres d'une autre en
                        dur. Catalogue indisponible ⇒ on n'écrit AUCUN chiffre (« ne pas afficher un
                        chiffre faux » — ADR-26-16). */}
                    {compte !== null
                      ? `${compte.toLocaleString('fr-FR')} nœuds sur cette instance`
                      : catalogueError
                        ? 'Nombre de nœuds indisponible (catalogue non chargé)'
                        : 'Mesure du catalogue en cours…'}
                  </span>
                </span>
                {seraRabattu && (
                  <AdminNotice
                    ton="avertissement"
                    element="span"
                    data-testid={`radial-depth-clamp-${d}`}
                    className="shrink-0"
                  >
                    Trop dense, sera ramené à « {RADIAL_DEPTH_LABEL[rabattuVers!]} »
                  </AdminNotice>
                )}
              </button>
            )
          })}
        </div>

        {/* Le rabattement n'est PAS un garde-fou d'écriture : la valeur choisie est enregistrée telle
            quelle (c'est une intention), et c'est le RENDU qui descend d'un cran si la base a grossi
            depuis. Le dire ici évite que l'admin croie à un bug quand il retrouve son choix intact
            mais la couronne moins dense. */}
        <p className="text-xs text-gray-500">
          Au-delà de {MAX_MOUNTED_NODES.toLocaleString('fr-FR')} nœuds, la couronne remonte d’un cran à
          l’affichage, votre choix reste enregistré et reprend effet si la base change.
        </p>
      </AdminCard>
      </div>

      {/* Story `backlog-arbre-vivant-plancher-dezoom-admin` (B3) : le recul maximal, UN réglage pour
          les cinq représentations zoomables. Même patron que « Densité de la Couronne », plus les
          flèches. Le choix coché est celui que `resolveMinZoom` honore, donc ce que voit le
          visiteur : une valeur hors liste posée en SQL s'affiche comme le défaut. */}
      <div data-testid="min-zoom-section">
      <AdminCard
        titre="Recul maximal"
        icone={ZoomOut}
        modifieLe={modifieLe}
        repliable
        modifiee={champsModifies('minZoom')}
        description="Jusqu’où le visiteur peut s’éloigner de la vue d’ensemble, sur la page Espèces."
      >

        <div role="radiogroup" aria-label="Recul maximal" className="space-y-2">
          {MIN_ZOOM_CHOICES.map((v) => {
            const choisi = resolveMinZoom(state.minZoom) === v
            return (
              <button
                key={v}
                type="button"
                role="radio"
                aria-checked={choisi}
                tabIndex={choisi ? 0 : -1}
                data-testid={`min-zoom-${v}`}
                onClick={() => setState((prev) => (prev ? setMinZoom(prev, v) : prev))}
                onKeyDown={(e) => handleMinZoomKeyDown(e, v)}
                className={`w-full flex items-center gap-3 rounded-lg px-3 py-2.5 text-left transition-colors${choisi ? ' voile-accent' : ''}`}
                style={{ border: `1px solid ${choisi ? 'var(--color-accent-ink)' : 'rgba(255,255,255,0.1)'}` }}
              >
                <span
                  aria-hidden="true"
                  className="w-3.5 h-3.5 shrink-0 rounded-full border-2 flex items-center justify-center"
                  style={{ borderColor: 'var(--color-accent-ink)' }}
                >
                  {choisi && <span className="w-1.5 h-1.5 rounded-full" style={{ background: 'var(--color-accent-ink)' }} />}
                </span>
                <span className="text-sm font-medium text-gray-200">{libelleMinZoom(v)}</span>
              </button>
            )
          })}
        </div>

        {/* Portée DÉRIVÉE du prédicat des surfaces zoomables et des libellés du registre, jamais
            écrite en dur : elle reste vraie le jour où une autre représentation zoomera. Ordre du
            menu public (`REPRESENTATION_IDS`). */}
        <p className="text-xs text-gray-500" data-testid="min-zoom-portee">
          S’applique à :{' '}
          {REPRESENTATION_IDS.filter(isZoomableRepresentation)
            .map((id) => REPRESENTATIONS_REGISTRY[id].label)
            .join(', ')}
        </p>
      </AdminCard>
      </div>

      {/* Story `backlog-filtres-especes-10` (AC4) : comment l'arbre montre ce que les filtres de
          l'accueil ont gardé. UN réglage pour les sept représentations, à la racine de la clé. Même
          patron que « Recul maximal » ; le choix coché est celui que `resolveFiltrage` honore. */}
      <div data-testid="filtrage-section">
      <AdminCard
        titre="Arbre filtré"
        icone={Filter}
        modifieLe={modifieLe}
        repliable
        modifiee={champsModifies('filtrage')}
        description="Ce que devient l’arbre quand le visiteur pose un filtre sur la page Espèces."
      >

        <div role="radiogroup" aria-label="Arbre filtré" className="space-y-2">
          {FILTRAGE_CHOICES.map((v) => {
            const choisi = resolveFiltrage(state.filtrage) === v
            return (
              <button
                key={v}
                type="button"
                role="radio"
                aria-checked={choisi}
                tabIndex={choisi ? 0 : -1}
                data-testid={`filtrage-${v}`}
                onClick={() => setState((prev) => (prev ? setFiltrage(prev, v) : prev))}
                onKeyDown={(e) => handleFiltrageKeyDown(e, v)}
                className={`w-full flex items-start gap-3 rounded-lg px-3 py-2.5 text-left transition-colors${choisi ? ' voile-accent' : ''}`}
                style={{ border: `1px solid ${choisi ? 'var(--color-accent-ink)' : 'rgba(255,255,255,0.1)'}` }}
              >
                <span
                  aria-hidden="true"
                  className="mt-0.5 w-3.5 h-3.5 shrink-0 rounded-full border-2 flex items-center justify-center"
                  style={{ borderColor: 'var(--color-accent-ink)' }}
                >
                  {choisi && <span className="w-1.5 h-1.5 rounded-full" style={{ background: 'var(--color-accent-ink)' }} />}
                </span>
                <span>
                  <span className="block text-sm font-medium text-gray-200">
                    {FILTRAGE_LIBELLE[v]}
                    {v === DEFAULT_FILTRAGE ? ', recommandé' : ''}
                  </span>
                  <span className="block text-xs text-gray-400">{FILTRAGE_AIDE[v]}</span>
                </span>
              </button>
            )
          })}
        </div>
      </AdminCard>
      </div>

      {/* Boucle HERO : « Voir en direct → ». Story backlog-admin-13c : « Enregistrer » est celui de
          la barre de la page. */}
      <div className="flex items-center justify-end gap-3">
        {/* Cible = SITE PUBLIC, pas `/admin` : « Voir en direct » est le geste pivot du
            prospect après une composition — sans le décor, la démonstration se contredit
            elle-même (BAS-1bis, relevé en revue adverse). Inerte hors flag. */}
        <LienInterne
          href="/especes"
          target="_blank"
          rel="noopener"
          data-testid="voir-en-direct"
          className="inline-flex items-center gap-2 py-2 px-4 rounded-lg text-(--color-on-accent) text-sm font-medium transition-shadow hover:shadow-md"
          style={{ background: 'var(--color-accent)' }}
        >
          <ExternalLink size={16} aria-hidden="true" />
          Voir en direct
        </LienInterne>
      </div>
    </div>
  )
}
