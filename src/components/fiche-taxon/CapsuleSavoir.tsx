// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

'use client'

/**
 * Capsule Savoir (« Le saviez-vous ») — composant bi-mode UNIQUE. Socle : story
 * backlog-capsule-savoir-mvp. Évolution **v2** (story backlog-capsule-savoir-v2) : le
 * bloc devient un **accordéon** de ≤ 5 faits (1er ouvert, les autres repliés).
 *
 *   - `mode="bloc"`   : bloc PERMANENT dans le flux de la fiche, rendu comme une SECTION
 *     À PART ENTIÈRE (parité stricte « À propos » / sections stats : `.modern-card p-6`,
 *     en-tête `<h2>` icône `--color-accent` + titre `.text-gradient`). Contient
 *     l'accordéon des faits. C'est la surface de valeur de la story.
 *   - `mode="overlay"`: apparition FUGACE (écran de chargement, T7 stretch), UN SEUL fait
 *     (le 1ᵉʳ). Seuil ~450 ms, durée de lecture ~2,8 s (constantes exportées), transition
 *     gatée par `usePrefersReducedMotion` (muet sous `reduce`).
 *
 * ⚠️ Réutilisation STRICTE (pas de fork) : le corps d'un fait (`FaitCorps`) est partagé
 * entre l'accordéon et l'overlay.
 *
 * `faits` vide/`null` → rend `null` : aucun crash, aucune coquille vide (la route sert
 * `{ faits: [] }` quand aucun ancêtre n'est porteur / table absente).
 *
 * Faits HÉRITÉS (`herite = true`) : l'en-tête porte une étiquette « Chez les
 * {vernaculaire} » (AC6, ex. « Chez les oiseaux ») — jamais le code scientifique brut.
 *
 * a11y accordéon (docs/accessibility.md) : chaque item = `<h3><button aria-expanded
 * aria-controls></button></h3>` + panneau `role="region"` `aria-labelledby` masqué par
 * `hidden` quand replié ; le bouton natif couvre le clavier (Entrée/Espace) ; animation
 * d'ouverture (`fade-in-up`) et rotation du chevron gatées par `usePrefersReducedMotion`.
 *
 * Attribution CC-BY-SA discrète (`source` / `source_url`) : obligation de licence quand
 * la matière vient de Wikipédia (cf. docs/charte-capsules-savoir.md § Note juridique).
 */

import { useEffect, useId, useState } from 'react'
import { Sparkles, ChevronDown } from 'lucide-react'
import { usePrefersReducedMotion } from '@/hooks/usePrefersReducedMotion'
import type { FaitServi } from '@/lib/taxonFacts'
import { TitreBloc } from '@/contexts/NiveauTitreContext'

/** Seuil d'apparition de l'overlay (ms) — laisse passer les navigations instantanées. */
export const CAPSULE_OVERLAY_APPARITION_MS = 450
/** Durée minimale de lecture conseillée à l'orchestrateur d'overlay (ms). */
export const CAPSULE_OVERLAY_MIN_LECTURE_MS = 2800

export interface CapsuleSavoirProps {
  mode: 'bloc' | 'overlay'
  /** Liste de faits servie par la route `/fait` (ou `null` avant résolution). */
  faits: FaitServi[] | null
}

/** Libellé d'affichage de la source (clé technique → nom lisible, parité « À propos »). */
function sourceLabel(source: string): string {
  return source === 'wikipedia_fr' ? 'Wikipédia' : source
}

/**
 * Étiquette « Chez les {vernaculaire} » d'un fait hérité (AC6). Vernaculaire prioritaire,
 * replié sur le nom scientifique si absent. `null` pour un fait propre. Le vernaculaire est
 * mis en minuscules (« Oiseaux » → « oiseaux ») pour une lecture naturelle ; le repli
 * scientifique reste tel quel (nom propre).
 *
 * noms-fr-exempt: le nom du groupe arrive NOMMÉ par la route `/fait` (`served_nom_vern`) : le
 * fichier des noms pour un rang supra (série `backlog-noms-fr`, story 4, D-N7, plus jamais le
 * `nom_vern` TaxRef supra lu à l'exécution), `nomFrancaisEspece` pour une espèce. Le renommer ici
 * ferait deux sources du même nom.
 */
function groupeLabel(f: FaitServi): string | null {
  if (!f.herite) return null
  const vern = f.served_nom_vern?.trim() || null
  if (vern) return `Chez les ${vern.toLocaleLowerCase('fr')}`
  const sci = f.served_nom?.trim() || null
  return sci ? `Chez les ${sci}` : null
}

/** Corps commun d'un fait (phrase + attribution) — partagé accordéon / overlay. */
function FaitCorps({ fait }: { fait: FaitServi }) {
  const source = fait.source?.trim() || null
  const sourceUrl = fait.source_url?.trim() || null
  const isWikipedia = source === 'wikipedia_fr'
  return (
    <div className="flex flex-col gap-1.5">
      <p className="text-sm leading-relaxed text-gray-700">{fait.texte}</p>
      {(source || sourceUrl) && (
        <p className="text-xs text-muted-text mt-2">
          Source&nbsp;:{' '}
          {sourceUrl ? (
            <a
              href={sourceUrl}
              target="_blank"
              rel="noopener noreferrer nofollow"
              className="underline hover:decoration-2 focus-visible:outline-2 focus-visible:outline-offset-1"
            >
              {source ? sourceLabel(source) : sourceUrl}
            </a>
          ) : (
            source && sourceLabel(source)
          )}
          {isWikipedia && ' (CC BY-SA)'}
        </p>
      )}
    </div>
  )
}

/** Un item d'accordéon : en-tête bouton (h3) + panneau région masqué quand replié. */
function AccordionItem({
  fait,
  baseId,
  index,
  open,
  onToggle,
  prefersReducedMotion,
}: {
  fait: FaitServi
  baseId: string
  index: number
  open: boolean
  onToggle: (i: number) => void
  prefersReducedMotion: boolean
}) {
  const btnId = `${baseId}-btn-${index}`
  const panelId = `${baseId}-panel-${index}`
  const label = groupeLabel(fait)
  return (
    <div className="border-b border-gray-100 last:border-0">
      <TitreBloc decalage={1} className="m-0">
        <button
          type="button"
          id={btnId}
          aria-expanded={open}
          aria-controls={panelId}
          onClick={() => onToggle(index)}
          className="flex w-full items-center justify-between gap-3 py-3 text-left focus-visible:outline-2 focus-visible:outline-offset-2"
        >
          <span className="flex flex-col gap-0.5">
            {label && (
              // theme-color-exempt: titre de rubrique, pas un texte d'appoint (story 34)
              <span className="text-xs font-medium uppercase tracking-wide text-gray-400">{label}</span>
            )}
            {/* Titre d'item en couleur d'ACCENT (story v3-s1, §7 — décision utilisateur ;
                risque de contraste multi-tenant accepté & surveillé, §10). */}
            <span
              className="text-base font-semibold"
              style={{ color: 'var(--color-accent-ink-site)' }}
              data-capsule-titre
            >
              {fait.titre}
            </span>
          </span>
          <ChevronDown
            size={18}
            aria-hidden="true"
            // theme-color-exempt: icône de dépliage (story 34)
            className={`shrink-0 text-gray-400 ${prefersReducedMotion ? '' : 'transition-transform'} ${
              open ? 'rotate-180' : ''
            }`}
          />
        </button>
      </TitreBloc>
      <div
        id={panelId}
        role="region"
        aria-labelledby={btnId}
        hidden={!open}
        className={`pb-4 ${open && !prefersReducedMotion ? 'fade-in-up' : ''}`}
      >
        <FaitCorps fait={fait} />
      </div>
    </div>
  )
}

export function CapsuleSavoir({ mode, faits }: CapsuleSavoirProps) {
  const prefersReducedMotion = usePrefersReducedMotion()
  const baseId = useId()
  // Accordéon : ensemble des index ouverts. 1er ouvert par défaut (AC5).
  const [openSet, setOpenSet] = useState<Set<number>>(() => new Set([0]))
  const toggle = (i: number) =>
    setOpenSet((prev) => {
      const next = new Set(prev)
      if (next.has(i)) next.delete(i)
      else next.add(i)
      return next
    })

  // Overlay : apparition différée (sauf reduce → immédiat). Le contenu est TOUJOURS dans
  // le DOM (a11y), seule l'opacité/transition change → jamais de flash de layout.
  const [shown, setShown] = useState(false)
  useEffect(() => {
    if (mode !== 'overlay') return
    if (prefersReducedMotion) {
      setShown(true)
      return
    }
    const t = setTimeout(() => setShown(true), CAPSULE_OVERLAY_APPARITION_MS)
    return () => clearTimeout(t)
  }, [mode, prefersReducedMotion])

  // Aucun fait → rien (aucune coquille vide, aucun crash).
  if (!faits || faits.length === 0) return null

  if (mode === 'overlay') {
    // Overlay = UN SEUL fait (le 1ᵉʳ). Sous `reduce` : aucune transition (muet).
    const first = faits[0]
    const label = groupeLabel(first)
    const animClass = prefersReducedMotion
      ? 'opacity-100'
      : `transition-opacity duration-500 ${shown ? 'opacity-100' : 'opacity-0'}`
    return (
      <aside
        aria-label="Le saviez-vous"
        data-capsule-mode="overlay"
        data-reduced-motion={prefersReducedMotion ? 'true' : 'false'}
        className={`modern-card max-w-md p-5 shadow-xl ${animClass}`}
      >
        <div className="mb-2 flex items-center gap-2">
          <Sparkles size={16} aria-hidden="true" style={{ color: 'var(--color-accent-ink-site)' }} />
          <span className="text-xs font-semibold uppercase tracking-wide text-gray-500">
            Le saviez-vous&nbsp;?
          </span>
        </div>
        {label && (
          // theme-color-exempt: titre de rubrique, pas un texte d'appoint (story 34)
          <p className="mb-0.5 text-xs font-medium uppercase tracking-wide text-gray-400">{label}</p>
        )}
        <TitreBloc decalage={1} className="text-base font-semibold text-gray-900">{first.titre}</TitreBloc>
        <FaitCorps fait={first} />
      </aside>
    )
  }

  // Bloc permanent : SECTION à part entière, parité stricte avec « À propos ».
  return (
    <section
      aria-label="Le saviez-vous"
      data-section-key="capsule-savoir"
      data-capsule-mode="bloc"
      className="modern-card p-6"
    >
      <TitreBloc
        className="text-lg font-semibold flex items-center gap-2 mb-2"
        style={{ color: 'var(--color-primary-ink-site)' }}
      >
        <Sparkles size={20} color="var(--color-accent-ink-site)" aria-hidden="true" />
        <span className="text-gradient">Le saviez-vous&nbsp;?</span>
      </TitreBloc>
      <div>
        {faits.map((fait, i) => (
          <AccordionItem
            key={i}
            fait={fait}
            baseId={baseId}
            index={i}
            open={openSet.has(i)}
            onToggle={toggle}
            prefersReducedMotion={prefersReducedMotion}
          />
        ))}
      </div>
    </section>
  )
}

export default CapsuleSavoir
