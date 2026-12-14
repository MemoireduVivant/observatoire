// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

'use client'

/**
 * Epic 23 (story 23-3) — menu utilisateur de bascule entre les représentations ACTIVÉES de
 * l'arbre du vivant (`/especes`). Frère du bouton « Filtres » dans l'en-tête de la card arbre
 * (pattern maison entrée-à-panneau, comme « Fonds de plan »).
 *
 * ⚠️ **Dégradation par CONTENU, pas par placement** (§P6) :
 *  - **1 représentation** → **aucun rendu** (pas de bouton : rien à choisir).
 *  - **2-3** → panneau de tuiles (v1 = 2 ids ⇒ ce cas).
 *  - **4+** → tuiles ordonnées (même composant, la grille suffit).
 *
 * ⚠️ **ARIA `radiogroup` (PAS menu/listbox), tranché §P8** : le panneau est un
 * `role="radiogroup"` ; chaque tuile `role="radio"` + `aria-checked` ; **roving tabindex** (la
 * tuile active `tabIndex=0`, les autres `-1`) ; ←/→/↑/↓ déplacent la sélection ET l'appliquent
 * (idiome radiogroup) ; le focus reste sur le radio au switch ; une région `role="status"`
 * `aria-live="polite"` annonce le changement (« Représentation : Tableau »).
 *
 * ⚠️ **Icône + verbe TOUJOURS** (Parcourir/Explorer…), nom savant en second. Pas de labels de groupe.
 *
 * ⚠️ **localStorage = nudge UNIQUEMENT** (§P6) : la valeur `repr` NE transite JAMAIS par
 * localStorage (incompatible SSR-sans-flash — elle vit dans l'URL `?repr`, résolue serveur). Le
 * seul usage local est le « déjà-vu » du nudge d'onboarding. Toute animation (pulse, ouverture)
 * est gatée `usePrefersReducedMotion()`.
 *
 * ⭐ **Deux présentations** (story `backlog-smartphone-9`, R-2) : `flottant` (défaut, ordinateur et
 * gabarit large) rend le panneau `w-64` modal sous le bouton ; `calque` (site étroit, < 1024 px)
 * ne rend AUCUN panneau : il remonte l'ouverture au parent, qui pose `RepresentationCalque` dans la
 * boîte de la vue, par le calque des stats. La largeur décide de la présentation, le geste
 * d'ouverture (`pointerType`, R-1) décide seulement de la phrase « comment s'en servir ».
 */
import React, { useCallback, useEffect, useId, useLayoutEffect, useRef, useState } from 'react'
import FocusLock from 'react-focus-lock'
import { Shapes, X } from 'lucide-react'
import { usePrefersReducedMotion } from '@/hooks/usePrefersReducedMotion'
import { closeWatcherDisponible, useFermetureFeuille } from '@/hooks/useFermetureFeuille'
import StatOverlay from '@/components/visu/StatOverlay'
import { useDernierGeste, type Geste } from '@/lib/responsive/geste'
import { REPRESENTATIONS_REGISTRY } from './representationsRegistry'
import { phraseDeGeste } from './gestureAffordance'
import type { RepresentationId } from '@/lib/representationsCatalog'

const NUDGE_STORAGE_KEY = 'obs-repr-nudge-seen'

interface RepresentationSwitchProps {
  /** Liste RÉSOLUE + ORDONNÉE des ids activés (source = `getRepresentationsConfig(...).available`). */
  available: RepresentationId[]
  /** Représentation courante (state du container). */
  value: RepresentationId
  /** Changement de représentation (le container met à jour son state + l'URL `?repr`). */
  onChange: (id: RepresentationId) => void
}

/** Ce qu'une ouverture remonte au parent en présentation `calque` (D9-1). */
export interface OuvertureRepresentation {
  /** Geste relevé au `pointerdown` du bouton ; `null` : clavier ou activation sans pointeur. */
  geste: Geste | null
  /** Le bouton « Représentation » : il reprend le focus à la fermeture. */
  declencheur: HTMLElement | null
}

interface RepresentationTilesProps extends RepresentationSwitchProps {
  labelledById?: string
  /**
   * Geste qui a ouvert le menu : choisit la ligne « comment s'en servir » (P10-2, R-1).
   * Absent ou `null` : la phrase souris (D9-3).
   */
  geste?: Geste | null
  /**
   * CHOISIR (toucher, clic, Entrée, Espace), distinct de PARCOURIR (flèches, qui appliquent par
   * `onChange` sans rien d'autre, idiome radiogroup). Le calque étroit y ferme (P10-1) ; absent,
   * choisir revient à `onChange` (panneau flottant, inchangé).
   */
  onChoisir?: (id: RepresentationId) => void
}

/** Grille de tuiles `radiogroup` (roving tabindex + clavier fléché). Exportée pour les tests
 *  (et réutilisable par le composeur 23-5) — d'où les gardes locales : le composant ne présume
 *  PAS que son call-site a déjà appliqué le gate serveur ni la dégradation `length < 2`. */
export function RepresentationTiles({
  available,
  value,
  onChange,
  labelledById,
  geste = null,
  onChoisir,
}: RepresentationTilesProps) {
  const choisir = onChoisir ?? onChange
  const refs = useRef<(HTMLButtonElement | null)[]>([])
  const descriptionId = useId()
  // Story 26-6 (AC15) — représentation SURVOLÉE, pour que la ligne « à quoi ça sert » réponde AVANT
  // le clic. Au clavier elle n'est pas nécessaire (le roving APPLIQUE la sélection en se déplaçant,
  // donc `value` suit déjà le focus) : c'est le pointeur, qui peut regarder sans choisir, qui a
  // besoin d'un état. Retombe sur `null` en sortant de la grille.
  const [survole, setSurvole] = useState<RepresentationId | null>(null)

  const move = useCallback(
    (from: number, delta: number) => {
      const next = (from + delta + available.length) % available.length
      onChange(available[next])
      // Roving : le focus SUIT la sélection (idiome radiogroup) — reste sur un radio.
      refs.current[next]?.focus()
    },
    [available, onChange]
  )

  const onKeyDown = useCallback(
    (e: React.KeyboardEvent, index: number) => {
      switch (e.key) {
        case 'ArrowRight':
        case 'ArrowDown':
          e.preventDefault()
          move(index, 1)
          break
        case 'ArrowLeft':
        case 'ArrowUp':
          e.preventDefault()
          move(index, -1)
          break
        case ' ':
        case 'Enter':
          e.preventDefault()
          choisir(available[index])
          break
      }
    },
    [move, choisir, available]
  )

  // Garde (code-review 23-3) : liste vide → rien à rendre (et `move()` ferait un modulo par 0).
  if (available.length === 0) return null

  // Roving fallback (code-review 23-3) : si `value ∉ available` (call-site externe mal câblé),
  // le PREMIER radio reste focusable — sinon aucun `tabindex=0` et le radiogroup devient
  // inatteignable au clavier. `aria-checked` reste fidèle (aucun radio coché).
  const checkedIndex = available.indexOf(value)
  const focusIndex = checkedIndex === -1 ? 0 : checkedIndex

  // La ligne décrite : la tuile survolée si le pointeur est sur la grille, sinon la tuile active.
  // ⚠️ `survole` est re-validé contre `available` — un id resté en state après un changement de
  // palette admin ne doit pas indexer le registre hors de ce que le tenant expose.
  const idDecrit = survole && available.includes(survole) ? survole : available[focusIndex]
  const description = REPRESENTATIONS_REGISTRY[idDecrit]?.description
  // Story `backlog-smartphone-9` (P10-2) : « comment s'en servir », selon le geste d'ouverture.
  // Même nœud que « ce que ça montre » : `aria-describedby` annonce les deux (F6).
  const commentSenServir = phraseDeGeste(REPRESENTATIONS_REGISTRY[idDecrit]?.gesteVue ?? null, geste)
  // ⚠️ La relation ARIA ne tient QUE si la ligne décrit bien le radio actif. Pendant le survol d'une
  // AUTRE tuile, le texte change mais le radio actif, lui, ne change pas : garder `aria-describedby`
  // ferait annoncer « Juxtaposer les surfaces… » comme la description de « Contempler ». Un pointeur
  // et un lecteur d'écran cohabitent (loupe, VoiceOver à la souris) — on délie plutôt que de mentir.
  const decritLActif = idDecrit === available[focusIndex]

  return (
    <>
    {/* eslint-disable-next-line jsx-a11y/interactive-supports-focus -- radiogroup à tabindex mouvant : chaque tuile est un `<button role="radio">` qui porte son clavier ; le groupe n'écoute que la sortie de la souris */}
    <div
      role="radiogroup"
      onMouseLeave={() => setSurvole(null)}
      // `aria-labelledby` GAGNE sur `aria-label` quand les deux sont posés (code-review 23-3) :
      // on ne pose le label riche que standalone (sans titre de dialog à référencer).
      aria-label={labelledById ? undefined : "Choix de la représentation de l'arbre du vivant"}
      aria-labelledby={labelledById}
      className="grid grid-cols-2 gap-2"
    >
      {available.map((id, index) => {
        const entry = REPRESENTATIONS_REGISTRY[id]
        const Icon = entry.icon
        const checked = id === value
        // Story 26-11 (AC-R7b) — **pas de ligne orpheline.** À 7 tuiles, une grille à 2 colonnes
        // laissait la dernière seule sur sa ligne, à moitié vide : la 7ᵉ représentation avait l'air
        // d'un ajout collé après coup. La dernière tuile d'un nombre IMPAIR occupe donc toute la
        // largeur. ⚠️ Règle sur la PARITÉ, jamais sur `=== 7` : l'admin compose sa palette, le menu
        // peut légitimement rendre 2, 3 ou 5 tuiles selon le tenant — un seuil codé sur 7 aurait
        // rendu l'orpheline à toutes les autres cardinalités impaires.
        const derniereImpaire = index === available.length - 1 && available.length % 2 === 1
        return (
          <button
            key={id}
            ref={(el) => {
              refs.current[index] = el
            }}
            type="button"
            role="radio"
            aria-checked={checked}
            data-tour="especes.representation-option"
            data-tour-cle={id}
            // Roving tabindex : un SEUL radio focusable (la valeur active), les autres hors tab-order.
            tabIndex={index === focusIndex ? 0 : -1}
            // Focus initial du panneau sur le radio actif (idiome radiogroup), PAS sur la croix :
            // `data-autofocus` est le mécanisme documenté de react-focus-lock (code-review 23-3).
            data-autofocus={index === focusIndex ? true : undefined}
            // AC15 — la relation ARIA ne porte QUE sur le radio actif : la ligne décrit UNE
            // représentation à la fois. La poser sur les 7 ferait lire à un lecteur d'écran la
            // description de la tuile active en parcourant chacune des autres.
            aria-describedby={index === focusIndex && description && decritLActif ? descriptionId : undefined}
            onClick={() => choisir(id)}
            onKeyDown={(e) => onKeyDown(e, index)}
            onMouseEnter={() => setSurvole(id)}
            className={`flex flex-col items-center justify-center gap-1 rounded-lg px-3 py-3 text-center transition-colors focus-visible:outline-2 focus-visible:outline-offset-1 ${
              derniereImpaire ? 'col-span-2' : ''
            } ${checked ? 'bg-black/10 ring-1 ring-[var(--color-accent)]' : 'bg-black/5 hover:bg-black/10'}`}
          >
            <Icon className="w-5 h-5" aria-hidden="true" />
            {/* Icône + VERBE toujours ; nom savant (label) en second (§P6). */}
            <span className="text-sm font-semibold" style={{ color: 'var(--color-accent-ink-site)' }}>
              {entry.verb}
            </span>
            <span className="data-label-unified text-xs">{entry.label}</span>
          </button>
        )
      })}
    </div>
    {/* Story 26-6 (AC15) — **le contrat de la représentation, écrit.** La `description` du registre
        existait pour les 7 entrées mais n'était rendue que dans le composeur ADMIN
        (`ArbreVivantComposer`) : côté visiteur, les tuiles n'ont jamais montré que icône + verbe +
        label. Or c'est précisément là qu'elle règle un grief — « Galaxie / Contempler » ne dit pas
        que la vue est une ambiance bornée à la classe, et une vue d'ambiance prise pour un outil de
        navigation passe pour cassée. Une ligne, et « c'est cassé » redevient « c'est synoptique ».
        ⛔ Hors du `radiogroup` : un groupe de radios ne contient que ses radios. */}
    {description && (
      // ⛔ **PAS `data-label-unified` ici, contrairement au label des tuiles** — et c'est la leçon
      // que cette même story vient d'appliquer aux liens de la Galaxie. Cette classe peint le texte
      // d'un dégradé `--color-accent → --color-primary` découpé au `background-clip: text`, avec
      // `-webkit-text-fill-color: transparent` : la lisibilité dépend alors de `accent_color`, qui
      // est une entrée TENANT (`admin_config['theme']`). Un observatoire posant un accent clair rend
      // la première moitié de la phrase illisible sur ce panneau — sans erreur, sans test rouge.
      // Acceptable sur un label d'un mot, pas sur le texte relié par `aria-describedby`. Le gris
      // neutre tient ≥ 8:1 sur le fond `#f3f4f6` de `modern-card-solid`, quel que soit le tenant.
      // (Bonus : `data-label-unified` forçait `font-size: 0.875rem` — même `@layer utilities` que
      // Tailwind — donc la description s'affichait PLUS GROSSE que le label qu'elle commente.)
      <p id={descriptionId} className="mt-2 text-xs leading-snug text-gray-700">
        {description}
        {/* L'espace garde les deux phrases séparées dans le nom calculé de la description. */}
        {commentSenServir && (
          <>
            {' '}
            <span className="mt-1 block">{commentSenServir}</span>
          </>
        )}
      </p>
    )}
    </>
  )
}

type RepresentationSwitchPresentationProps =
  | { presentation?: 'flottant'; open?: never; onOpenChange?: never; idCalque?: never }
  | {
      /**
       * Site étroit (D9-1) : l'ouverture est CONTRÔLÉE par le parent, qui rend
       * `RepresentationCalque` dans la boîte de la vue ; ce composant ne rend que le bouton.
       */
      presentation: 'calque'
      open: boolean
      /** Ouvre (geste + déclencheur) ou ferme (`null`). */
      onOpenChange: (ouverture: OuvertureRepresentation | null) => void
      /** `id` du calque, pour `aria-controls`. */
      idCalque: string
    }

/**
 * Bouton d'entrée « Représentation ». En `flottant` (défaut), composant auto-géré : panneau
 * `radiogroup` en surimpression (contrat dialog léger : FocusLock returnFocus + Escape + croix).
 * En `calque`, l'ouverture est remontée au parent (D9-1). Rend `null` si `available.length < 2`
 * (dégradation par contenu : rien à choisir).
 */
export default function RepresentationSwitch(props: RepresentationSwitchProps & RepresentationSwitchPresentationProps) {
  const { available, value, onChange } = props
  const enCalque = props.presentation === 'calque'
  const reducedMotion = usePrefersReducedMotion()
  const [openFlottant, setOpenFlottant] = useState(false)
  const open = enCalque ? props.open : openFlottant
  // Le geste d'ouverture, relevé au `pointerdown` du bouton et lu à son `click` (R-1).
  const [gesteOuverture, setGesteOuverture] = useState<Geste | null>(null)
  const dernierGeste = useDernierGeste()
  const [nudge, setNudge] = useState(false)
  const panelId = useId()
  const titleId = useId()
  const triggerRef = useRef<HTMLButtonElement>(null)
  const rootRef = useRef<HTMLDivElement>(null)

  // Nudge unique (§P6) — pulse + tooltip la 1ʳᵉ fois seulement, mémorisé localStorage (nudge SEUL).
  // ⚠️ Mémorisé À L'AFFICHAGE, pas au clic (code-review 23-3) : sinon un visiteur qui n'ouvre
  // jamais le menu revoyait le pulse à CHAQUE visite (« unique » mensonger). L'écriture immédiate
  // désamorce aussi la double instance desktop/mobile (la 2ᵉ lit le flag posé par la 1ʳᵉ).
  // Auto-dismiss après 8 s : le tooltip ne recouvre pas indéfiniment le contenu sous le header.
  useEffect(() => {
    if (available.length < 2) return
    try {
      if (window.localStorage.getItem(NUDGE_STORAGE_KEY)) return
      window.localStorage.setItem(NUDGE_STORAGE_KEY, '1')
      setNudge(true)
    } catch {
      // localStorage indisponible (mode privé strict) → pas de nudge, jamais de crash.
      return
    }
    const timer = window.setTimeout(() => setNudge(false), 8000)
    return () => window.clearTimeout(timer)
  }, [available.length])

  const onOpenChange = enCalque ? props.onOpenChange : undefined
  const handleToggle = useCallback(() => {
    const geste = dernierGeste.consommer()
    if (onOpenChange) {
      onOpenChange(open ? null : { geste, declencheur: triggerRef.current })
    } else {
      if (!open) setGesteOuverture(geste)
      setOpenFlottant((v) => !v)
    }
    // Le flag localStorage est déjà posé à l'affichage du nudge — ici on ne fait que le cacher.
    // ⚠️ En calque, c'est aussi ce qui garantit que la pastille (`z-40`, sous le bouton) ne passe
    // jamais au-dessus du calque : il ne s'ouvre que par ce bouton (AC8).
    setNudge(false)
  }, [dernierGeste, onOpenChange, open])

  const handleClose = useCallback(() => setOpenFlottant(false), [])

  // Escape + clic-extérieur ferment le panneau (contrat dialog léger, pattern `FiltresDialog`).
  // ⚠️ Le clic-extérieur est indispensable (code-review 23-3) : sans lui, ouvrir « Filtres »
  // (frère direct) laissait DEUX dialogs `aria-modal` ouverts en même temps — et un seul Escape
  // les fermait tous les deux. `rootRef` englobe trigger + panneau (un mousedown sur le trigger
  // ne doit pas fermer-puis-rouvrir via son onClick).
  // ⚠️ Panneau flottant seulement : le calque étroit a ses propres sorties (`RepresentationCalque`).
  useEffect(() => {
    if (!openFlottant) return
    // fermeture-feuille-exempt: panneau flottant du gabarit large (≥ 1024), hors de toute feuille ; le calque étroit passe par useFermetureFeuille (RepresentationCalque)
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpenFlottant(false)
    }
    const onPointerDown = (e: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) setOpenFlottant(false)
    }
    document.addEventListener('keydown', onKey)
    document.addEventListener('mousedown', onPointerDown)
    return () => {
      document.removeEventListener('keydown', onKey)
      document.removeEventListener('mousedown', onPointerDown)
    }
  }, [openFlottant])

  // Dégradation par contenu (§P6) : 1 seule repr → rien à choisir, aucun rendu.
  if (available.length < 2) return null

  const currentLabel = REPRESENTATIONS_REGISTRY[value]?.label ?? ''

  return (
    <div ref={rootRef} className="relative inline-flex items-center">
      <button
        ref={triggerRef}
        type="button"
        onPointerDown={dernierGeste.onPointerDown}
        onClick={handleToggle}
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-controls={open ? (enCalque ? props.idCalque : panelId) : undefined}
        aria-label={`Représentation — ${currentLabel}`}
        data-tour="especes.representation"
        className={`relative inline-flex items-center gap-1.5 text-sm font-medium rounded px-1 focus-visible:outline-2 focus-visible:outline-offset-1 ${
          nudge && !reducedMotion ? 'animate-pulse' : ''
        }`}
      >
        <Shapes size={16} strokeWidth={2.5} color="var(--color-accent-ink-site)" aria-hidden="true" />
        {/* Story backlog-mobile-1 (D9) — icône seule en petit : la ligne 3 de l'en-tête étroit
            de `/especes` ne tient pas à 360 px avec ce libellé. Le nom accessible est porté par
            l'`aria-label` du bouton, inchangé. Le libellé ne passe en `sr-only` que sous 640 px
            (`max-sm:`) ; le bloc `lg:hidden` qui monte ce site vaut, lui, jusqu'à 1024 px. Le
            gabarit large n'est donc pas concerné (backlog-smartphone-9, F4). */}
        <span className="text-gradient whitespace-nowrap max-sm:sr-only">Représentation</span>
      </button>

      {/* Tooltip du nudge unique (« Une autre vue du vivant »). aria-hidden : c'est un rappel
          visuel, l'affordance parlée est déjà l'aria-label du bouton.
          Libellé : ni « arbre » (faux depuis 23-3 : l'arbre n'est qu'une représentation parmi
          d'autres), ni « taxonomie » (jargon), ni « la donnée » (ce n'est pas la donnée qui
          change, c'est sa vue). « Vue » reprend le mot du sélecteur, donc la pastille et le
          bouton se relient sans effort. */}
      {nudge && (
        <span
          aria-hidden="true"
          className="absolute top-full left-0 mt-1 z-40 whitespace-nowrap rounded-md px-2 py-1 text-xs font-medium text-(--color-on-accent) shadow-lg"
          style={{ background: 'var(--color-accent)' }}
        >
          Une autre vue du vivant
        </span>
      )}

      {/* Annonce a11y du changement de représentation (roving : le focus reste sur le radio). */}
      <span role="status" aria-live="polite" className="sr-only">
        {`Représentation : ${currentLabel}`}
      </span>

      {openFlottant && (
        <FocusLock returnFocus>
          <div
            id={panelId}
            role="dialog"
            aria-modal="true"
            aria-labelledby={titleId}
            className={`absolute top-full right-0 mt-2 z-40 w-64 modern-card modern-card-solid shadow-xl p-3 ${
              reducedMotion ? '' : 'fade-in-scale'
            }`}
          >
            <div className="flex items-center justify-between mb-2">
              <h2 id={titleId} className="text-sm font-bold text-gradient">
                Représentation
              </h2>
              <button
                type="button"
                onClick={handleClose}
                aria-label="Fermer le choix de représentation"
                // Visite guidée (story `backlog-visites-6-v2-herpeto`) : ce panneau est une modale ; la
                // bulle d'une cible qu'il recouvre désigne ce contrôle (`src/lib/visites/cible.ts`).
                data-tour-fermer=""
                className="w-6 h-6 rounded-full flex items-center justify-center bg-black/5 hover:bg-black/10 focus-visible:outline-2 focus-visible:outline-offset-1"
              >
                <X size={14} strokeWidth={2.5} color="var(--color-accent-ink-site)" aria-hidden="true" />
              </button>
            </div>
            <RepresentationTiles
              available={available}
              value={value}
              onChange={onChange}
              labelledById={titleId}
              geste={gesteOuverture}
            />
          </div>
        </FocusLock>
      )}
    </div>
  )
}

/**
 * LE MENU REPRÉSENTATION À LA PLACE DE LA VUE (story `backlog-smartphone-9`, site étroit).
 *
 * Rendu par le parent DANS la boîte de la représentation (F2 : le bouton vit dans l'en-tête, un
 * autre sous-arbre), par le calque des stats (`StatOverlay`, story 8) : non modal, en-tête
 * « Représentation » + X de 44 px, la vue reste montée derrière, `inert` (le parent le pose).
 *
 * - Toucher, clic, Entrée, Espace : applique ET ferme (P10-1). La tuile active ferme sans rien
 *   changer.
 * - Flèches : appliquent sans fermer (idiome radiogroup, D9-2).
 * - Échap, X : ferment sans appliquer. Le focus revient au bouton (`StatOverlay`).
 *
 * Focus initial : le radio actif à une ouverture au clavier (`geste === null`, D9-2) ; au doigt ou
 * à la souris, le conteneur du calque, comme tout `StatOverlay` (un anneau sous le doigt se lit
 * comme une sélection, revue du 2026-10-07).
 */
export function RepresentationCalque({
  id,
  available,
  value,
  onChange,
  ouverture,
  onFermer,
}: RepresentationSwitchProps & {
  id: string
  ouverture: OuvertureRepresentation
  onFermer: () => void
}) {
  const corps = useRef<HTMLDivElement>(null)

  // `StatOverlay` laisse Échap à son hôte (`useStatCalque`) : ce calque n'en a pas, il l'écoute.
  // backlog-smartphone-15 : là où `CloseWatcher` existe, le watcher reçoit Escape et le retour
  // d'Android ; l'écouteur ne reste qu'en repli.
  useFermetureFeuille(true, onFermer)
  useEffect(() => {
    if (closeWatcherDisponible()) return
    const surTouche = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !e.defaultPrevented) onFermer()
    }
    document.addEventListener('keydown', surTouche)
    return () => document.removeEventListener('keydown', surTouche)
  }, [onFermer])

  // Après celui de `StatOverlay` (un effet parent s'exécute après ceux de ses enfants).
  useLayoutEffect(() => {
    if (ouverture.geste !== null) return
    corps.current?.querySelector<HTMLElement>('[role="radio"][tabindex="0"]')?.focus({ preventScroll: true })
    // Montage seul : le focus initial ne se rejoue pas à chaque flèche.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const choisir = useCallback(
    (choisi: RepresentationId) => {
      if (choisi !== value) onChange(choisi)
      onFermer()
    },
    [value, onChange, onFermer],
  )

  return (
    <StatOverlay
      id={id}
      panneau="Représentation"
      etiquetteFermer="Fermer le choix de représentation"
      onFermer={onFermer}
      declencheur={ouverture.declencheur}
    >
      <div ref={corps} className="p-3">
        <RepresentationTiles
          available={available}
          value={value}
          onChange={onChange}
          onChoisir={choisir}
          geste={ouverture.geste}
        />
      </div>
    </StatOverlay>
  )
}
