// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

'use client'

import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { Filter, Search, X } from 'lucide-react'
import type { ChoroplethDim, ChoroplethFiltre } from '@/lib/choroplethTaxo'
import { libelleFiltreChoroplethe } from '@/lib/choroplethNoms'
import { segmentsSurlignes } from '@/lib/surlignageRecherche'
import { useEcranSuivant } from './filters/FeuilleEcranSuivant'
import LigneDeChoix from './filters/LigneDeChoix'
import { RANG_LABEL, useSourceChoroplethTaxo } from './useSourceChoroplethTaxo'
import {
  CHOROPLETH_ROW_GUTTER_CLASS,
  CHOROPLETH_ROW_ICON_SIZE,
  CHOROPLETH_ROW_PADDING_CLASS,
} from '@/lib/choroplethLayout'
import { CIBLE_TACTILE_ETENDUE } from '@/lib/responsive/touchTargets'
import { styleDePosition } from '@/lib/responsive/positionListeFlottante'
import { usePositionListeFlottante } from '@/hooks/usePositionListeFlottante'

/**
 * Champ de recherche unifié du choroplèthe (story backlog-choropleth-b). UN champ,
 * DEUX modes, zéro cascade (remplace `ChoroplethTaxoCascade` et ses 4 selects) :
 *
 *  1. DÉCOUVERTE (focus, champ vide, aucun filtre supra) → le dropdown s'ouvre déjà sur
 *     les groupes du vivant du territoire. « L'état vide n'est pas un vide, c'est la
 *     cascade » — la découverte est préservée gratuitement.
 *  2. AFFINAGE (après sélection d'un taxon supra) → le champ se vide, le placeholder
 *     devient contextuel, le focus propose les ENFANTS du taxon actif (cascade recréée,
 *     dérivée de l'état — pas d'une rangée de selects).
 *  3. RECHERCHE (≥ 2 caractères) → recherche à plat catégorisée par rang.
 *
 * A11y : combobox WAI-ARIA strict (AC12) — les options vivent DANS des `role="group"`
 * par catégorie (sinon un lecteur d'écran annonce une bouillie non structurée).
 */

/**
 * Hauteur maximale du dropdown, qui sert aussi à décider du repli vers le haut. Le plancher, l'écart
 * et la règle de repli vivent dans `positionListeFlottante.ts` (story backlog-smartphone-6).
 */
const MAX_DROPDOWN_H = 320

/**
 * Props CONTRÔLÉES (story backlog-choropleth-d, AC1) — le MÊME sélecteur sert l'accueil (mode
 * non contrôlé, branché sur le store) et l'écran admin (mode contrôlé, sans toucher le store live).
 * Fournir `onChange` bascule en mode contrôlé ; sinon le composant lit/écrit le store (accueil,
 * comportement historique inchangé). `allowedRanks`/`territoireType` surchargent le scope.
 */
interface ChoroplethTaxoSearchProps {
  value?: ChoroplethFiltre | null
  onChange?: (f: ChoroplethFiltre | null) => void
  allowedRanks?: ChoroplethDim[]
  territoireType?: string
  /**
   * Classes de la racine — `mt-4` par défaut (call-site admin, où le champ suit un bloc).
   * ⚠️ Réglable depuis l'appelant depuis que le champ vit DANS la ligne d'actions
   * contextuelle (story backlog-choroplethe-analyses-generiques, T3) : une marge haute
   * codée en dur y désalignait la zone « filtres » des deux autres zones de la ligne.
   */
  className?: string
}

/**
 * ## Dans une feuille plein écran, une LIGNE et un ÉCRAN DE CHOIX (story backlog-smartphone-5)
 *
 * Dans le menu Territoire sous 1024 px (la capture « Per » du PDF : la liste portalisée se
 * peignait sous le clavier iOS), le champ est une ligne « Filtrer par taxon : Tous › » qui ouvre
 * un écran de choix, clavier ouvert dans le geste. Choix SIMPLE (D3) : un taxon s'applique et
 * revient au menu ; rouvrir l'écran après un taxon supra propose ses enfants (le mode affinage
 * se dérive de l'état). Ailleurs (grand gabarit, écran admin), la liste flottante d'avant. Même
 * source (`useSourceChoroplethTaxo` : fetch, débounce, annulation, `allowed_ranks`).
 */
export default function ChoroplethTaxoSearch(props: ChoroplethTaxoSearchProps = {}) {
  return useEcranSuivant() ? <ChoroplethTaxoSearchEnLigne {...props} /> : <ChoroplethTaxoSearchFlottant {...props} />
}

/**
 * La portion saisie, surlignée (backlog-noms-fr-2, D-N6). `bg-transparent` et une couleur de
 * soulignement explicite : dans un titre `text-gradient` (texte transparent, fond découpé), une
 * marque à fond ou à `currentColor` serait invisible ou peindrait par-dessus le dégradé.
 */
function Surligne({ texte, saisie }: { texte: string; saisie: string | undefined }) {
  if (!saisie) return <>{texte}</>
  return (
    <>
      {segmentsSurlignes(texte, saisie).map((seg, i) =>
        seg.surligne ? (
          <mark key={i} className="bg-transparent text-inherit font-bold underline decoration-2 underline-offset-2 decoration-(--color-accent)">
            {seg.texte}
          </mark>
        ) : (
          <span key={i}>{seg.texte}</span>
        ),
      )}
    </>
  )
}

/** L'en-tête « Filtres » et la puce du filtre actif (AC8), communs aux deux rendus (D3). */
function EnteteEtPuce({ choroplethFiltre, clearFiltre }: { choroplethFiltre: ChoroplethFiltre | null; clearFiltre: () => void }) {
  // Le nom AFFICHÉ du filtre (backlog-noms-fr-2, D2-5) : un supra se recalcule depuis son `id`,
  // un lien ancien qui porte « Amphibia » s'affiche « Amphibiens ».
  const libelle = choroplethFiltre ? libelleFiltreChoroplethe(choroplethFiltre) : ''
  return (
    <>
      {/* ⚠️ Gouttière PARTAGÉE avec les lignes d'analyse de `ChoroplethControls` (story
          backlog-couches-panneau-cosmetique, ADR-04) : « Filtres » est une ligne sœur de
          « Nombre d'observations », il doit s'aligner dessus. Le retrait et l'écart
          icône→libellé viennent tous deux de `choroplethLayout.ts` — un `pl-6` codé ici
          se décollerait au premier changement de taille d'icône (elle passera à 18 avec
          la ligne compacte de `backlog-choroplethe-analyses-generiques`).
          Le champ de recherche, lui, reste pleine largeur : c'est un contrôle, pas une ligne. */}
      <div className={`flex items-center justify-between mb-2 ${CHOROPLETH_ROW_PADDING_CLASS}`}>
        <h5 className={`text-sm ${CHOROPLETH_ROW_GUTTER_CLASS}`}>
          <Filter size={CHOROPLETH_ROW_ICON_SIZE} color="var(--color-accent-ink-site)" />
          <span className="text-gradient">Filtres</span>
        </h5>
        {choroplethFiltre && (
          <button
            onClick={clearFiltre}
            className="text-xs text-gray-400 hover:text-gray-600 underline underline-offset-2 transition-colors"
          >
            Réinitialiser
          </button>
        )}
      </div>

      {/* Chip du filtre actif (AC8) — retirable, jamais une croix nue. */}
      {choroplethFiltre && (
        <div className="mb-2">
          <span
            className="inline-flex items-center gap-1.5 text-xs rounded-full pl-2.5 pr-1 py-1 text-(--color-on-primary)"
            style={{ background: 'var(--color-primary)' }}
          >
            <span className="font-semibold">{libelle}</span>
            <span className="opacity-70">· {RANG_LABEL[choroplethFiltre.rang]}</span>
            <button
              type="button"
              onClick={clearFiltre}
              aria-label={`Retirer le filtre ${libelle}`}
              className={`shrink-0 rounded-full p-0.5 hover:bg-black/20 transition-colors inline-flex items-center justify-center ${CIBLE_TACTILE_ETENDUE}`}
            >
              <X size={12} aria-hidden="true" />
            </button>
          </span>
        </div>
      )}
    </>
  )
}

function ChoroplethTaxoSearchEnLigne({ value, onChange, allowedRanks, territoireType, className = 'mt-4' }: ChoroplethTaxoSearchProps) {
  const [actif, setActif] = useState(false)
  const { source, choroplethFiltre, clearFiltre, searchQ, hasFetched, flatOptions, query } = useSourceChoroplethTaxo({
    value, onChange, allowedRanks, territoireType, actif,
  })
  const placeholder =
    choroplethFiltre?.kind === 'supra'
      ? `Affiner dans ${libelleFiltreChoroplethe(choroplethFiltre)}…`
      : 'Rechercher ou parcourir les groupes…'
  const rechercheVide = Boolean(searchQ) && hasFetched && flatOptions.length === 0
  return (
    <div className={className}>
      <EnteteEtPuce choroplethFiltre={choroplethFiltre} clearFiltre={clearFiltre} />
      <LigneDeChoix
        titre="Filtrer par taxon"
        valeur={choroplethFiltre ? libelleFiltreChoroplethe(choroplethFiltre) : 'Tous'}
        source={source}
        recherche
        invite={placeholder}
        onOuvrir={() => setActif(true)}
        onFermer={() => setActif(false)}
        avant={() =>
          rechercheVide ? (
            <p role="status" className="px-3 text-sm text-gray-500">
              Aucun taxon pour «&nbsp;{query.trim()}&nbsp;»
            </p>
          ) : null
        }
        messageVide="Aucune suggestion à parcourir. Tapez un nom pour rechercher un taxon."
      />
    </div>
  )
}

function ChoroplethTaxoSearchFlottant({ value, onChange, allowedRanks, territoireType, className = 'mt-4' }: ChoroplethTaxoSearchProps) {
  const [open, setOpen] = useState(false)
  const [activeIdx, setActiveIdx] = useState(-1)
  // La source partagée avec l'écran de choix (backlog-smartphone-5, D1) : le fetch ne part que
  // liste ouverte.
  const {
    choroplethFiltre, query, setQuery, loading, hasFetched, setBrowseGroups, searchQ, saisieServie,
    categories, visibleCategories, flatOptions, nommer, appliquer, clearFiltre,
  } = useSourceChoroplethTaxo({ value, onChange, allowedRanks, territoireType, actif: open })
  // Ne jamais réordonner sous le doigt : on repart d'un curseur neutre à chaque
  // réponse plutôt que de laisser un index pointer un autre item (AC12).
  useEffect(() => { setActiveIdx(-1) }, [categories])

  const containerRef = useRef<HTMLDivElement>(null)
  const inputRef = useRef<HTMLInputElement>(null)
  // Le dropdown vit hors de `containerRef` (portail) : il lui faut sa PROPRE ref,
  // sinon le clic-extérieur le verrait comme extérieur (cf. `onDown` plus bas).
  const dropdownRef = useRef<HTMLDivElement>(null)
  const listboxId = useId()
  const optBaseId = useId()

  // ─── Positionnement du dropdown portalisé (story 25-5, D2) ───
  //
  // ⚠️ Le dropdown est rendu par `createPortal(…, document.body)` et NON en flux, car
  // il est clippé à TROIS étages une fois la section choroplèthe inline dans la card
  // « Couches » : `overflow-hidden` sur la card, `overflow-hidden` sur le `<nav>` de
  // la sidebar, et — le piège — `backdrop-filter: blur()` sur `.modern-card`, qui fait
  // de la card un CONTAINING BLOCK pour `position: fixed`. Ce troisième obstacle
  // condamne le repli « passer en fixed sans portail » : il aurait l'air de marcher et
  // échouerait en biais. Seul le portail sort des trois d'un coup.
  //
  // La position vient de `usePositionListeFlottante` (story backlog-smartphone-6) : mesurée sur la
  // partie VISIBLE de l'écran (`visualViewport`), que le clavier virtuel réduit, et non plus sur
  // la hauteur de la fenêtre, qui l'ignore (capture « Per » du PDF smartphone : le composant écoutait
  // déjà `visualViewport`, mais mesurait sur la fenêtre). Le hook écoute le défilement en capture
  // (la zone dépliable de la card « Couches » défile elle-même, 25-5, T5), `resize` et
  // `visualViewport` ; il ne réécrit l'état que si la position bouge.
  const [mounted, setMounted] = useState(false)
  useEffect(() => { setMounted(true) }, [])
  const { position, recalculer } = usePositionListeFlottante(inputRef, open, { hauteurMax: MAX_DROPDOWN_H })

  /**
   * SEUL chemin d'ouverture. La position est calculée par le hook à l'ouverture, avant la
   * peinture (`useLayoutEffect`) : jamais de première image en haut à gauche de l'écran.
   */
  const openDropdown = () => {
    setOpen(true)
  }

  // Fermeture au clic extérieur (le suivi du champ est au hook).
  //
  // ⚠️ DEUX refs à exclure depuis que le dropdown est portalisé : avec la seule
  // `containerRef`, un `mousedown` sur une option serait vu comme EXTÉRIEUR. React
  // exécute son handler délégué avant le nôtre, donc `selectItem` partirait bien —
  // mais `setOpen(false)` le suivrait et refermerait la liste. L'affinage (sélection
  // d'un taxon supra, qui doit GARDER le dropdown ouvert sur ses enfants) mourrait
  // silencieusement, sans erreur ni type qui bronche. Patron `CustomSelect`.
  useEffect(() => {
    if (!open) return
    const onDown = (e: MouseEvent) => {
      const t = e.target as Node
      if (containerRef.current?.contains(t)) return
      if (dropdownRef.current?.contains(t)) return
      setOpen(false)
    }
    document.addEventListener('mousedown', onDown)

    // ⚠️ Depuis 25-5 le champ vit dans une zone `max-h-[30vh] overflow-y-auto`, elle-même
    // dans une card `overflow-hidden`. Le hook de position suit fidèlement le rect du champ, y
    // compris quand ce rect est CLIPPÉ hors de vue par un ancêtre : le dropdown, lui,
    // n'est plus clippé par personne (portail) et resterait pleinement peint par-dessus
    // la carte, ancré à un champ invisible. `IntersectionObserver` tient compte du
    // clipping des ancêtres — c'est ce qui le rend juste ici, là où un test de rect ne
    // verrait rien. Absent en jsdom ⇒ garde (les tests n'ont pas de layout de toute façon).
    let io: IntersectionObserver | undefined
    if (typeof IntersectionObserver !== 'undefined' && inputRef.current) {
      io = new IntersectionObserver(
        (entries) => { if (entries.some((e) => !e.isIntersecting)) setOpen(false) },
        { threshold: 0 },
      )
      io.observe(inputRef.current)
    }

    return () => {
      document.removeEventListener('mousedown', onDown)
      io?.disconnect()
    }
  }, [open])


  const selectItem = (rang: string, id: number | string, label: string) => {
    const filtre = appliquer(rang, id, label)
    if (!filtre) return
    setActiveIdx(-1)
    if (filtre.kind === 'espece') {
      // Feuille : sélection complète, on referme.
      setOpen(false)
    } else {
      // Taxon supra : on garde le dropdown ouvert pour proposer ses enfants (affinage).
      inputRef.current?.focus()
    }
  }

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault()
      if (!open) { openDropdown(); return }
      setActiveIdx((i) => Math.min(i + 1, flatOptions.length - 1))
    } else if (e.key === 'ArrowUp') {
      e.preventDefault()
      // Symétrique d'ArrowDown : ouvre d'abord si fermé (sinon `aria-activedescendant`
      // pointerait un id non rendu). Liste vide ⇒ reste neutre (-1), jamais d'index fantôme.
      if (!open) { openDropdown(); return }
      setActiveIdx((i) => (flatOptions.length === 0 ? -1 : Math.max(i - 1, 0)))
    } else if (e.key === 'Enter') {
      if (open && activeIdx >= 0 && flatOptions[activeIdx]) {
        e.preventDefault()
        const { rang, item } = flatOptions[activeIdx]
        selectItem(rang, item.id, nommer(rang, item).titre)
      }
    } else if (e.key === 'Escape') {
      // Liste ouverte : Escape la referme, elle seule. `preventDefault` ⇒ le `CloseWatcher` de la
      // feuille (menu de l'accueil) n'est pas touché (backlog-smartphone-15, D5).
      if (open) e.preventDefault()
      setOpen(false)
    } else if (e.key === 'Tab') {
      // ⚠️ Pas de `preventDefault` : on laisse le focus partir, on ferme seulement. Sans
      // ça le dropdown — portalisé, `fixed`, `zIndex: 99999` — continuait de flotter
      // au-dessus de la page alors que le focus était ailleurs, avec `aria-expanded`
      // menteur, et seul un clic souris pouvait le dissiper (Escape est sur le champ).
      // Tolérable tant qu'il était clippé dans la sidebar ; plus depuis le portail.
      setOpen(false)
    }
  }

  const placeholder =
    choroplethFiltre?.kind === 'supra'
      ? `Affiner dans ${libelleFiltreChoroplethe(choroplethFiltre)}…`
      : 'Rechercher ou parcourir les groupes…'

  // Deux états vides distincts, tous deux gardés par `hasFetched` (pas de flash) :
  //  - recherche vide → « Aucun taxon » + issue de secours « Parcourir les groupes » (AC6) ;
  //  - découverte/affinage vide (souvent : `allowed_ranks` masque tout le rang affiché) →
  //    JAMAIS un cul-de-sac muet (Signal d'échec de la story) : on oriente vers la recherche.
  const emptyResults = open && !loading && hasFetched && flatOptions.length === 0
  const showEmpty = emptyResults && Boolean(searchQ)
  const showEmptyBrowse = emptyResults && !searchQ
  const activeOptId = activeIdx >= 0 ? `${optBaseId}-${activeIdx}` : undefined
  const resultCount = flatOptions.length

  /**
   * Recalcul quand le LAYOUT DU COMPOSANT bouge sans qu'aucun événement ne parte.
   *
   * ⚠️ C'est le geste central de la story qui l'exige : sélectionner un taxon supra
   * garde le dropdown ouvert (affinage) ET fait apparaître le chip du filtre AU-DESSUS
   * du champ, qui descend d'environ 32 px. Ni `scroll` ni `resize` ne se déclenchent —
   * le dropdown restait donc trop haut, recouvrant le champ et le chip qu'il venait de
   * créer. Symétrique au retrait du filtre (« Réinitialiser », croix du chip), qui
   * laissait un trou. En `absolute`, le suivi était gratuit ; le portail le facture.
   *
   * `useLayoutEffect` : mesurer AVANT la peinture, sinon une frame s'affiche décalée.
   */
  const filtreKey = choroplethFiltre ? `${choroplethFiltre.rang}:${choroplethFiltre.id}` : ''
  useLayoutEffect(() => {
    if (open) recalculer()
  }, [open, filtreKey, loading, resultCount, recalculer])

  /**
   * Le listbox est haut de `maxHeight` et scrollable : sans cela, ArrowDown fait sortir
   * l'option surlignée du cadre visible et l'utilisateur valide au clavier un taxon
   * qu'il ne voit plus. `scrollIntoView` est absent de jsdom ⇒ appel optionnel.
   */
  useEffect(() => {
    if (!open || !activeOptId) return
    document.getElementById(activeOptId)?.scrollIntoView?.({ block: 'nearest' })
  }, [open, activeOptId])

  // ⚠️ PORTALISÉ sur `document.body` (D2) — donc `position: fixed` piloté par
  // `position` (hook), et non plus `absolute` relatif au champ.
  //
  // ⚠️ `aria-activedescendant` ne « traverse » pas le portail parce qu'un `id` suffirait :
  // la spec ARIA exige que sa cible soit un descendant de l'élément OU de celui désigné
  // par `aria-controls`/`aria-owns`. Ici le contrat ne tient QUE grâce à
  // `aria-controls={listboxId}` — le supprimer en le croyant décoratif casserait le
  // pointage pour les lecteurs d'écran, sans qu'aucun type ni test de rendu ne bronche.
  //
  // ⚠️ FONCTION, pas constante : évaluée à chaque rendu, elle reconstruisait tout le
  // `map` des suggestions même dropdown fermé (frappe au clavier, tick de scroll).
  const renderDropdown = () => {
    // Index plat courant (aligné sur `flatOptions`) pour `aria-activedescendant`.
    let running = -1
    return (
      <div
        ref={dropdownRef}
        // Point d'ancrage des tests de POSITIONNEMENT : c'est ce nœud qui porte le
        // `fixed`, et le seul moyen stable de l'atteindre depuis `document.body` sans
        // dépendre de la profondeur du sous-arbre.
        data-testid="choropleth-taxo-dropdown"
        className="rounded-xl border border-field-border/30 shadow-lg overflow-hidden sidebar-overlay-solid"
        style={{ ...styleDePosition(position), zIndex: 99999, maxHeight: position.maxHeight }}
      >
        <div className="overflow-y-auto py-1" style={{ maxHeight: position.maxHeight }}>
          {loading && flatOptions.length === 0 && (
            <p className="px-3 py-2.5 text-xs text-gray-400" aria-hidden="true">Chargement…</p>
          )}

          {showEmpty && (
            // AC6 — jamais un cul-de-sac : issue de secours vers le mode découverte.
            // ⚠️ HORS du `role="listbox"` : un `<button>` posé dans un listbox est un
            // `nested-interactive`, et un enfant qui n'est ni `option` ni `group` y viole
            // `aria-required-children`. Le message n'est pas une option — il ne doit pas
            // vivre dans la liste d'options.
            <div className="px-3 py-3 text-xs text-gray-500 space-y-2">
              <p>Aucun taxon pour «&nbsp;{query.trim()}&nbsp;»</p>
              <button
                type="button"
                onClick={() => { setBrowseGroups(true); setQuery(''); openDropdown(); inputRef.current?.focus() }}
                className="underline underline-offset-2 text-(--color-accent-ink-site) hover:opacity-80"
              >
                Parcourir les groupes
              </button>
            </div>
          )}

          {showEmptyBrowse && (
            // Découverte/affinage sans suggestion (p. ex. `allowed_ranks` masque le rang) :
            // on n'affiche jamais une boîte muette — on oriente vers la recherche libre.
            <p className="px-3 py-3 text-xs text-gray-500">
              Aucune suggestion à parcourir. Tapez un nom pour rechercher un taxon.
            </p>
          )}

          <ul role="listbox" id={listboxId}>
            {visibleCategories.map((cat) => (
              <li key={cat.rang} role="group" aria-label={`Suggestions : ${cat.label}`}>
                <div className="px-3 pt-2 pb-1 text-xs font-bold uppercase tracking-wide text-gray-400" aria-hidden="true">
                  {cat.label}
                </div>
                {cat.items.map((item) => {
                  const idx = ++running
                  const active = idx === activeIdx
                  // backlog-noms-fr-2 (D2-2) : le nom français en titre ; en sous-ligne le latin
                  // (italique du genre jusqu'en dessous, D-N10), le rang et le parent traduit ;
                  // « aussi : X » quand la saisie a trouvé un nom secondaire. La portion saisie est
                  // surlignée là où elle a été trouvée : chaque ligne dit pourquoi elle est là.
                  const ligne = nommer(cat.rang, item)
                  const suite = [RANG_LABEL[cat.rang], ligne.parent].filter(Boolean).join(' · ')
                  return (
                    // eslint-disable-next-line jsx-a11y/interactive-supports-focus -- combobox `aria-activedescendant` : le clavier vit sur le champ (flèches, Entrée), l’option ne prend jamais le focus
                    <div
                      key={`${cat.rang}-${item.id}`}
                      id={`${optBaseId}-${idx}`}
                      role="option"
                      aria-selected={active}
                      onMouseDown={(e) => { e.preventDefault(); selectItem(cat.rang, item.id, ligne.titre) }}
                      onMouseEnter={() => setActiveIdx(idx)}
                      className={`px-3 py-2 cursor-pointer flex flex-col ${active ? 'bg-amber-50/50' : 'hover:bg-amber-50/30'}`}
                    >
                      {/* Une espèce sans nom français a son binôme pour titre : italique (D-N10,
                          série `backlog-noms-fr`, story 4). Un rang supra reste en romain. */}
                      <span
                        className={`text-sm font-semibold text-gradient leading-tight truncate${cat.rang === 'espece' && ligne.latin === null ? ' italic' : ''}`}
                      >
                        <Surligne texte={ligne.titre} saisie={saisieServie} />
                      </span>
                      <span className="text-xs opacity-60 truncate" style={{ color: 'var(--color-accent-ink-site)' }}>
                        {ligne.latin && (
                          <span className={ligne.latin.italique ? 'italic' : undefined}>
                            <Surligne texte={ligne.latin.texte} saisie={saisieServie} />
                          </span>
                        )}
                        {ligne.latin ? ` · ${suite}` : suite}
                      </span>
                      {ligne.aussi && (
                        <span className="text-xs opacity-70 truncate" style={{ color: 'var(--color-accent-ink-site)' }}>
                          aussi : <Surligne texte={ligne.aussi} saisie={saisieServie} />
                        </span>
                      )}
                    </div>
                  )
                })}
              </li>
            ))}
          </ul>
        </div>
      </div>
    )
  }

  return (
    // ⚠️ Plus de `flex-1` : il n'était actif que dans le `flex flex-col` du panneau
    // supprimé par 25-5 — il est désormais inerte sur les DEUX call-sites (card
    // « Couches » inline, écran admin). Une classe qui ne fait rien ment.
    <div className={className} ref={containerRef}>
      <EnteteEtPuce choroplethFiltre={choroplethFiltre} clearFiltre={clearFiltre} />

      <div className="relative">
        {/* Champ combobox (AC12) */}
        <div className="relative">
          <Search
            size={14}
            className="absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none"
            color="var(--color-accent-ink-site)"
            aria-hidden="true"
          />
          <input
            ref={inputRef}
            type="text"
            role="combobox"
            aria-expanded={open}
            aria-controls={listboxId}
            aria-autocomplete="list"
            aria-activedescendant={activeOptId}
            aria-label="Filtrer le choroplèthe par taxon"
            value={query}
            placeholder={placeholder}
            onChange={(e) => { setQuery(e.target.value); setBrowseGroups(false); openDropdown() }}
            onFocus={() => openDropdown()}
            onKeyDown={handleKeyDown}
            className="w-full rounded-xl border border-field-border/50 pl-8 pr-3 py-2 text-sm input-commune focus:outline-hidden focus:ring-1 focus:ring-(--color-accent)"
          />
        </div>

        {/* Annonce lecteur d'écran du nombre de résultats (AC12) */}
        <span className="sr-only" aria-live="polite">
          {open && !loading ? `${resultCount} résultat${resultCount > 1 ? 's' : ''}` : ''}
        </span>

        {open && mounted && createPortal(renderDropdown(), document.body)}
      </div>
    </div>
  )
}
