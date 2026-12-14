// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { AlertTriangle } from 'lucide-react'
import RampSwatch from './RampSwatch'
import {
  groupRampsBySection,
  isRampCvdSafe,
  type RampDef,
} from '@/lib/choropleth/rampLibrary'

/**
 * Galerie de rampes de couleurs — story `backlog-rampes-librairie-et-selecteur` (T2).
 *
 * Surface PARTAGÉE : le sélecteur visiteur (dépliage inline de la sidebar) et le mode
 * « Bibliothèque » de `RampPicker` (admin) rendent EXACTEMENT ce composant. Un seul
 * comportement clavier, un seul contrat a11y, un seul endroit où les corriger.
 *
 * ⚠️ `variant` gouverne le STYLE et RIEN D'AUTRE (fond clair public vs fond sombre admin).
 * Un composant qui sert deux surfaces via des props `variant` de LOGIQUE finit en sapin de
 * Noël — c'est pour la même raison que `RampPicker` reste dans `components/admin/` au lieu
 * de déménager ici.
 *
 * ⚠️ **`role="radiogroup"` + `aria-checked`, JAMAIS `aria-selected`** (ADR-10). Choix unique
 * et exclusif dans un ensemble ⇒ sémantiquement une radiogroup. `aria-selected` appartient
 * aux listbox / onglets / grilles de données : sur une radiogroup, un lecteur d'écran annonce
 * « coché » avec `aria-checked` et IGNORE ou restitue mal `aria-selected`. Différence d'un
 * mot entre annoncé et muet.
 *
 * ⚠️ **Sélection MANUELLE, pas « selection follows focus ».** Le motif radio canonique coche
 * à la flèche ; ici la flèche ne fait que DÉPLACER LE FOCUS, et Espace/Entrée confirme. Ce
 * n'est pas une approximation : déplacer le focus REPEINT LA CARTE (aperçu à chaud, ADR-09),
 * donc cocher au passage rendrait Échap-restaure sans objet — le visiteur ne pourrait plus
 * traverser la grille pour comparer sans s'engager.
 *
 * ⚠️ **Un seul tabstop.** Focus roving : la cellule active porte `tabIndex=0`, toutes les
 * autres `-1`. Sans cela, 35 rampes = 35 arrêts de tabulation entre la sidebar et la carte.
 */

/**
 * Colonnes de la grille. **Constante partagée entre la CSS et la navigation clavier** :
 * les flèches haut/bas sautent de `COLS` cellules, et une grille à 2 colonnes en CSS
 * naviguée comme une grille à 3 est un piège invisible en test (jsdom ne calcule aucune
 * mise en page — seul ce nombre dit la vérité).
 *
 * ⚠️ **Le DOM rend UNE grille PAR SECTION**, chacune repartant en colonne 0. Un saut de
 * `±COLS` sur la liste PLATE est donc faux dès qu'une section a un nombre IMPAIR de
 * cellules — et l'entrée épinglée du tenant en a exactement une. Le focus (donc l'aperçu,
 * donc la carte) partait alors sur une palette visuellement sans rapport. La navigation
 * verticale se fait POSITION-DANS-LA-SECTION, cf. `bougerVertical`.
 */
const COLS = 2

/** Une cellule de la galerie. La rampe tenant épinglée n'a pas de `RampDef`. */
export type RampGalleryItem = {
  id: string
  label: string
  description: string
  stops: readonly string[]
  /** Absent pour l'entrée épinglée du tenant (elle n'est pas au catalogue). */
  ramp?: RampDef
}

interface RampGalleryProps {
  /** Catalogue à rendre. Injectable ⇒ testable sans monter la moitié de l'accueil. */
  ramps: readonly RampDef[]
  /** Id coché. `TENANT_RAMP_ID` quand le visiteur n'a rien choisi. */
  value: string
  /** Confirmation d'un choix (clic, Espace, Entrée). */
  onChange: (id: string) => void
  /**
   * Aperçu à chaud (ADR-09) : `id` au survol/focus, `null` à la sortie. Le parent applique
   * — la galerie ne connaît pas la carte.
   */
  onPreview?: (id: string | null) => void
  /** Échap : le parent referme ET restaure. La galerie ne fait que le signaler. */
  onEscape?: () => void
  /**
   * Entrée ÉPINGLÉE EN TÊTE (ADR-08) — la rampe réellement peinte par le tenant. On oriente
   * sans interdire : elle est première et marquée, jamais imposée.
   */
  pinned?: RampGalleryItem
  /** STYLE uniquement. Jamais de logique branchée dessus. */
  variant?: 'public' | 'admin'
  /**
   * Badges éditoriaux (⚠️ « déconseillé » + sûreté CVD qualifiée). Vrai côté admin : c'est
   * lui qui cure, donc lui qui doit voir ce qu'il expose. Faux côté visiteur — on ne demande
   * pas à un visiteur d'arbitrer une propriété colorimétrique.
   */
  showBadges?: boolean
  /** Étiquette du radiogroup. Défaut = la formulation d'ADR-10. */
  ariaLabel?: string
  className?: string
}

export default function RampGallery({
  ramps,
  value,
  onChange,
  onPreview,
  onEscape,
  pinned,
  variant = 'public',
  showBadges = false,
  ariaLabel = 'Palette de couleurs de la carte',
  className = '',
}: RampGalleryProps) {
  const admin = variant === 'admin'

  // Sections : l'épinglée d'abord (ADR-08), puis le rangement PAR INTENTION du catalogue.
  const sections = useMemo(() => {
    const cat = groupRampsBySection(ramps).map((g) => ({
      key: g.section,
      label: g.label,
      items: g.ramps.map<RampGalleryItem>((r) => ({
        id: r.id,
        label: r.label,
        description: r.description,
        stops: r.stops,
        ramp: r,
      })),
    }))
    // ⚠️ Section épinglée SANS intertitre (`label: null`) : la cellule dit déjà
    // « Couleurs de l'observatoire ». Un intertitre identique juste au-dessus, dans une
    // sidebar de ~250 px, c'est la même phrase deux fois pour une seule entrée.
    return pinned ? [{ key: 'pinned', label: null, items: [pinned] }, ...cat] : cat
  }, [ramps, pinned])

  /**
   * Ordre de navigation = ordre de lecture, toutes sections confondues — mais chaque cellule
   * porte AUSSI sa position DANS SA SECTION (`pos`) et la taille de celle-ci. C'est ce qui
   * permet à la navigation verticale de suivre la grille réellement rendue (une par
   * section) au lieu d'une grille imaginaire qui serait continue. Cf. `COLS`.
   */
  const flat = useMemo(
    () =>
      sections.flatMap((s, sectionIdx) =>
        s.items.map((item, pos) => ({ ...item, sectionIdx, pos, taille: s.items.length })),
      ),
    [sections],
  )

  /** Index global de la 1re cellule de chaque section — `flat` est contigu par section. */
  const debutsDeSection = useMemo(() => {
    const debuts: number[] = []
    let cumul = 0
    for (const s of sections) { debuts.push(cumul); cumul += s.items.length }
    return debuts
  }, [sections])

  const cellRefs = useRef<Array<HTMLButtonElement | null>>([])

  /**
   * Index du focus initial = la cellule COCHÉE (ADR-10). Si l'id coché n'est plus proposé
   * (curation resserrée entre deux sessions), on entre sur la première cellule plutôt que
   * de laisser la grille sans point d'entrée clavier.
   */
  const activeIndex = Math.max(0, flat.findIndex((i) => i.id === value))

  /**
   * **Roving tabindex RÉEL** : le tabstop unique suit le focus, il ne reste pas sur la
   * cellule cochée. Dériver `tabIndex` de `value` seul (la sélection étant MANUELLE, `value`
   * ne bouge qu'à la confirmation) faisait qu'après trois flèches, sortir puis revenir en
   * `Shift+Tab` ramenait au début de la grille — et ré-émettait un aperçu. Le motif WAI-ARIA
   * exige que le tabstop suive le focus ; c'est tout son intérêt.
   */
  const [focusedIndex, setFocusedIndex] = useState(activeIndex)

  // La confirmation d'un choix (le composant reste monté côté admin) déplace la cellule
  // cochée : le tabstop la rejoint, sinon il pointerait une cellule que plus rien ne désigne.
  useEffect(() => { setFocusedIndex(activeIndex) }, [activeIndex])

  // Focus initial : la rampe active, une seule fois à l'ouverture (le composant n'est monté
  // que lorsque le dépliage est ouvert — c'est le parent qui décide de le monter).
  useEffect(() => {
    cellRefs.current[activeIndex]?.focus()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  /**
   * ⚠️ **Nettoyage de l'aperçu au DÉMONTAGE** — sans lui, `choroplethRampPreview` (store
   * Zustand, singleton module qui SURVIT au composant) reste posé et `effectiveRampId` le
   * fait gagner sur le choix confirmé : la carte, la légende et le swatch peignent
   * indéfiniment une palette que personne n'a validée. Les trois annulations existantes
   * (souris qui sort, Échap, confirmation) sont toutes des ÉVÉNEMENTS — aucune ne se
   * produit quand le composant disparaît sous le doigt (désactivation du choroplèthe,
   * changement d'analyse, curation qui arrive vide après l'ouverture).
   *
   * `onPreview` passe par une ref : le cleanup ne doit dépendre de rien, sous peine de
   * s'exécuter à chaque rendu du parent — c'est-à-dire pendant l'aperçu lui-même.
   */
  const onPreviewRef = useRef(onPreview)
  onPreviewRef.current = onPreview
  useEffect(() => () => onPreviewRef.current?.(null), [])

  const focaliser = useCallback(
    (to: number) => {
      cellRefs.current[to]?.focus()
      setFocusedIndex(to)
      onPreview?.(flat[to].id)
    },
    [flat, onPreview],
  )

  /** Gauche/droite : ordre de LECTURE, sections traversées — comme on lit la grille. */
  const bouger = useCallback(
    (from: number, delta: number) => {
      const to = from + delta
      if (to < 0 || to >= flat.length) return
      focaliser(to)
    },
    [flat, focaliser],
  )

  /**
   * Haut/bas : une LIGNE de la grille réellement rendue. On reste dans la section tant
   * qu'il y a une ligne ; au-delà, on passe à la section voisine en conservant la COLONNE
   * (clampée si la ligne d'arrivée est incomplète). Sauter de `±COLS` sur `flat` aurait
   * décalé toute la navigation dès la première section de cardinalité impaire — et
   * l'entrée épinglée du tenant en est une.
   */
  const bougerVertical = useCallback(
    (from: number, dir: 1 | -1) => {
      const c = flat[from]
      if (!c) return
      const posCible = c.pos + dir * COLS
      if (posCible >= 0 && posCible < c.taille) { focaliser(from + dir * COLS); return }
      const sectionVoisine = c.sectionIdx + dir
      if (sectionVoisine < 0 || sectionVoisine >= debutsDeSection.length) return
      const debut = debutsDeSection[sectionVoisine]
      const taille = flat[debut].taille
      const colonne = c.pos % COLS
      // Vers le bas : première ligne de la section suivante. Vers le haut : dernière ligne
      // de la précédente. Dans les deux cas, la colonne est clampée à la dernière cellule.
      const base = dir === 1 ? 0 : Math.floor((taille - 1) / COLS) * COLS
      focaliser(debut + Math.min(base + colonne, taille - 1))
    },
    [flat, debutsDeSection, focaliser],
  )

  const onKeyDown = useCallback(
    (e: React.KeyboardEvent<HTMLButtonElement>, index: number) => {
      switch (e.key) {
        case 'ArrowRight': e.preventDefault(); bouger(index, 1); break
        case 'ArrowLeft':  e.preventDefault(); bouger(index, -1); break
        // Grille 2D : haut/bas sautent d'une LIGNE, pas d'une cellule.
        case 'ArrowDown':  e.preventDefault(); bougerVertical(index, 1); break
        case 'ArrowUp':    e.preventDefault(); bougerVertical(index, -1); break
        case ' ':
        case 'Enter':
          e.preventDefault()
          onChange(flat[index].id)
          break
        default:
      }
    },
    [bouger, bougerVertical, flat, onChange],
  )

  /**
   * Échap au niveau du GROUPE, pas de la cellule : le handler vivait sur les `<button>`, donc
   * il était perdu dès que le focus sortait de la grille (clic dans la recherche taxonomique
   * juste au-dessus, par exemple) — alors même qu'un aperçu pouvait être en cours à la souris.
   */
  const onKeyDownGroupe = useCallback(
    (e: React.KeyboardEvent<HTMLDivElement>) => {
      if (e.key !== 'Escape') return
      e.preventDefault()
      onPreview?.(null)
      onEscape?.()
    },
    [onEscape, onPreview],
  )

  /**
   * Sortie du groupe au CLAVIER (`Tab` — un seul tabstop, donc on sort du premier coup) :
   * l'aperçu était posé par `onFocus` et rien ne le retirait. `relatedTarget` hors du
   * groupe = le focus a bien quitté la grille ; `null` (fenêtre qui perd le focus) ne
   * compte pas — la carte doit rester telle que le visiteur l'a laissée.
   */
  const onBlurGroupe = useCallback(
    (e: React.FocusEvent<HTMLDivElement>) => {
      const vers = e.relatedTarget as Node | null
      if (vers && !e.currentTarget.contains(vers)) onPreview?.(null)
    },
    [onPreview],
  )

  return (
    // eslint-disable-next-line jsx-a11y/interactive-supports-focus -- radiogroup à tabindex mouvant : la cellule active (`<button role="radio">`) porte le focus, le groupe écoute les flèches et Échap qui en remontent
    <div
      role="radiogroup"
      aria-label={ariaLabel}
      className={`flex flex-col gap-2 ${className}`.trim()}
      // Sortir de la grille à la souris met fin à l'aperçu — sans quoi la carte resterait
      // peinte avec une rampe que personne n'a choisie, jusqu'au prochain survol.
      onMouseLeave={() => onPreview?.(null)}
      // Les deux jumeaux CLAVIER de la ligne ci-dessus : sortir en `Tab` met fin à l'aperçu,
      // et Échap reste entendu même si le focus a quitté la grille.
      onBlur={onBlurGroupe}
      onKeyDown={onKeyDownGroupe}
    >
      {sections.map((section, sectionIdx) => (
        <div key={section.key} className="flex flex-col gap-1.5">
          {/* Intertitre de section. `aria-hidden` : le nom accessible de chaque cellule
              porte déjà label + description, et un titre non focusable dans une radiogroup
              serait annoncé comme un enfant orphelin par certains lecteurs d'écran. */}
          {section.label !== null && (
            <p
              aria-hidden="true"
              className={`text-xs font-semibold uppercase tracking-wide ${
                admin ? 'text-gray-400' : 'text-gray-500'
              }`}
            >
              {section.label}
            </p>
          )}

          <div className="grid grid-cols-2 gap-1.5">
            {section.items.map((item, pos) => {
              // ⚠️ Index CALCULÉ, pas `flat.indexOf(item)` : `flat` porte des copies
              // enrichies (`sectionIdx`/`pos`), donc la recherche par identité y échouerait
              // en silence — toutes les cellules auraient reçu l'index -1.
              const index = debutsDeSection[sectionIdx] + pos
              const checked = item.id === value
              return (
                <button
                  key={item.id}
                  ref={(el) => { cellRefs.current[index] = el }}
                  type="button"
                  role="radio"
                  // ⚠️ `aria-checked`, JAMAIS `aria-selected` (ADR-10). L'état actif est
                  // porté ICI, jamais par le seul anneau visuel ci-dessous.
                  aria-checked={checked}
                  // Roving : le tabstop suit le FOCUS, pas la cellule cochée (cf. `focusedIndex`).
                  tabIndex={index === focusedIndex ? 0 : -1}
                  // Nom accessible = « Forêt — dégradé de verts, du clair au foncé »
                  // (AC11). Les blocs de couleur sont `aria-hidden` (dans `RampSwatch`).
                  aria-label={`${item.label} — ${item.description}`}
                  onClick={() => onChange(item.id)}
                  onKeyDown={(e) => onKeyDown(e, index)}
                  onMouseEnter={() => onPreview?.(item.id)}
                  // Le focus peut arriver SANS passer par les flèches (clic, `Shift+Tab`) :
                  // le tabstop roving doit le suivre là aussi, sinon il resterait sur une
                  // cellule que plus personne ne regarde.
                  onFocus={() => { setFocusedIndex(index); onPreview?.(item.id) }}
                  className={`flex flex-col gap-1 rounded-lg p-1.5 text-left transition-colors ${
                    admin
                      ? checked ? 'bg-white/20 ring-1 ring-white/60' : 'bg-white/5 hover:bg-white/15'
                      : checked ? 'bg-amber-50 ring-1 ring-(--color-accent)' : 'hover:bg-amber-50/60'
                  }`}
                >
                  <RampSwatch stops={item.stops} />
                  <span
                    aria-hidden="true"
                    className={`truncate text-xs ${admin ? 'text-gray-300' : 'text-gray-700'}`}
                  >
                    {item.label}
                  </span>

                  {showBadges && item.ramp && (
                    <span aria-hidden="true" className="flex flex-wrap items-center gap-1">
                      {/* ⚠️ Le code technique reste visible en SECOND rang (ADR-03) : « BrBG »
                          n'est pas déchiffrable par un chargé de mission, mais celui qui
                          cherche une rampe connue doit pouvoir la retrouver. */}
                      <span className={`text-xs font-mono ${admin ? 'text-gray-500' : 'text-gray-400'}`}>
                        {item.ramp.code}
                      </span>
                      {item.ramp.advisedFor === 'none' && (
                        <span
                          title="Déconseillé pour une analyse de type magnitude — la commune moyenne ressortira plus que la commune record."
                          className="inline-flex items-center gap-0.5 rounded px-1 text-xs text-amber-600"
                        >
                          <AlertTriangle size={9} /> déconseillée
                        </span>
                      )}
                      {/* ⚠️ Badge CVD **QUALIFIÉ** : « accessible » tout court est une promesse
                          invérifiable (audit). On dit sur QUELS axes, ou on ne dit rien. */}
                      {isRampCvdSafe(item.ramp) ? (
                        <span className="rounded px-1 text-xs text-emerald-600">
                          daltonisme : les 3 types
                        </span>
                      ) : item.ramp.cvd.deutan && item.ramp.cvd.protan ? (
                        <span className="rounded px-1 text-xs text-gray-500">
                          sauf tritanopie
                        </span>
                      ) : (
                        <span className="rounded px-1 text-xs text-gray-500">
                          non sûre en daltonisme
                        </span>
                      )}
                    </span>
                  )}
                </button>
              )
            })}
          </div>
        </div>
      ))}
    </div>
  )
}
