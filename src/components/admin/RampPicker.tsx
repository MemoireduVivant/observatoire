// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

'use client'

import { useState, useCallback, useEffect, useId, useRef } from 'react'
import { TriangleAlert } from 'lucide-react'
import { hexToRgb } from '@/utils/colors'
import { resampleRamp } from '@/lib/choroplethColors'
import { RAMP_LIBRARY, getRamp } from '@/lib/choropleth/rampLibrary'
import { avertissementsRampe, mesurerRampe, rampeAccordee } from '@/lib/rampeAccordee'
import RampGallery from '../shared/RampGallery'

/**
 * Sélecteur de rampe ADMIN — deux modes : « Personnalisé » (deux `<input type="color">`) et
 * « Bibliothèque » (délégué à `RampGallery`).
 *
 * ⚠️ **Reste dans `components/admin/`, volontairement** (story
 * `backlog-rampes-librairie-et-selecteur`, T3). Il est stylé fond sombre, ses libellés sont
 * techniques, et il porte deux `<input type="color">` que le visiteur ne doit JAMAIS voir
 * (AC15) : le mode « Personnalisé » n'a de sens qu'à côté de l'aperçu polygones, de la
 * bascule clair/sombre et de l'avertissement d'opacité de `ChoroplethStyleEditor`. Donner
 * l'outil sans le garde-fou, c'est donner le couteau sans le manche.
 *
 * ⚠️ Ce composant a PERDU sa bibliothèque en dur : 28 `interpolateXxx` importés nommément,
 * `rampFromInterpolator`, `d3ColorToHex`, `rampGradient`. C'était le seul import runtime de
 * `d3-scale-chromatic` du dépôt (ADR-02) — les stops sont désormais pré-calculés. Ne pas
 * réintroduire d'import `d3-*` ici : le fichier est dans le graphe d'un écran admin, mais
 * `RampGallery` qu'il monte est partagée avec la sidebar PUBLIQUE.
 */

// ─── Mode « Personnalisé » ───────────────────────────────────────────────────

/**
 * Interpolation linéaire en **RGB** entre deux hex. Conservée telle quelle : la basculer en
 * OKLab sans toucher `generateColorRamp` ferait diverger deux chemins d'interpolation dans
 * la même codebase (différé §3 de la story — soit les deux, soit aucun).
 */
function interpolateHex(color1: string, color2: string, n: number): string[] {
  const c1 = hexToRgb(color1)
  const c2 = hexToRgb(color2)
  return Array.from({ length: n }, (_, i) => {
    const t = n === 1 ? 0 : i / (n - 1)
    const r = Math.round(c1.r + (c2.r - c1.r) * t)
    const g = Math.round(c1.g + (c2.g - c1.g) * t)
    const b = Math.round(c1.b + (c2.b - c1.b) * t)
    return `#${r.toString(16).padStart(2, '0')}${g.toString(16).padStart(2, '0')}${b.toString(16).padStart(2, '0')}`
  })
}

/**
 * Bouton du mode choisi : un aplat de l'ACCENT du tenant, texte « on » de l'accent (décision du
 * 2026-10-20 : les contrôles actifs de l'admin suivent l'accent, plus le primaire),
 * jamais du blanc. Story backlog-admin-21 : sous un aplat clair, le blanc tombait à 1,3:1 (relevé
 * par l'audit axe du thème hostile, `e2e/bas/axe-admin-theme-hostile.spec.ts`). Fond et texte dans
 * la même constante : la garde `controlesCouleurAccent.test.ts` reconnaît l'aplat à cette paire.
 */
const MODE_ACTIF = 'bg-(--color-accent) text-(--color-on-accent)'
/** Bouton de l'autre mode : sans aplat du tenant, son blanc est remappé sous `.admin-content`. */
const MODE_INACTIF = 'bg-white/10 text-white/60 hover:bg-white/20 hover:text-white'

interface RampPickerBaseProps {
  value: string[]
  onChange: (ramp: string[]) => void
  nColors?: number
  label?: string
  disabled?: boolean
  /**
   * Id d'un élément qui décrit la PREMIÈRE couleur (`aria-describedby` du sélecteur de départ) :
   * le badge de lisibilité du primaire (story backlog-admin-21).
   */
  descriptionId?: string
}

/**
 * Les couleurs de l'observatoire auxquelles la rampe peut s'accorder (story
 * backlog-arbre-couleurs-5) : le milieu de `primary_ramp` et `accent_color`, résolus sur le
 * brouillon. Opt-in, et seulement pour `chart_ramp` : sa présence ajoute l'assistant « Accorder aux
 * couleurs de l'observatoire » et l'avertissement des mesures de `mesurerRampe`, propres à une rampe
 * de graphiques (jamais déduits du nombre de couleurs).
 */
interface CouleursObservatoire {
  principale: string
  accent: string
}

/**
 * `editable` (story backlog-admin-17), opt-in : sans lui, rien ne change (rampe primaire, styles
 * choroplèthes de Territoires › Carte d'accueil). Avec lui, `renduPublic` est obligatoire : les
 * `nColors` couleurs que le site public peint quand `value` n'en compte pas exactement `nColors`
 * lisibles (pour `chart_ramp`, la sortie de `resolveTheme`).
 */
type RampPickerProps = RampPickerBaseProps &
  (
    | { editable?: false; renduPublic?: never; couleursObservatoire?: never }
    | { editable: true; renduPublic: readonly string[]; couleursObservatoire?: CouleursObservatoire }
  )

/**
 * Sélecteur de rampe. Deux rendus internes, un seul composant exporté (pas de fork, consensus S2) :
 * `RampeAssistee` (le sélecteur d'origine, inchangé) et `RampeEditable` (les couleurs une à une,
 * les deux modes devenant des assistants qui recalculent toute la rampe).
 */
export function RampPicker(props: RampPickerProps) {
  if (props.editable) {
    const { editable: _e, ...reste } = props
    void _e
    return <RampeEditable {...reste} />
  }
  const { editable: _e, renduPublic: _r, couleursObservatoire: _c, ...reste } = props
  void _e
  void _r
  void _c
  return <RampeAssistee {...reste} />
}

/** Le sélecteur d'origine : la rampe se règle seulement par ses deux modes. */
function RampeAssistee({ value, onChange, nColors = 7, label, disabled = false, descriptionId }: RampPickerBaseProps) {
  const [mode, setMode] = useState<'custom' | 'library'>('custom')
  const [startColor, setStartColor] = useState(value[0] || '#2d5016')
  const [endColor, setEndColor] = useState(value[value.length - 1] || '#8fbc8f')
  /**
   * Id de la rampe de bibliothèque choisie DANS CETTE SESSION D'ÉDITION.
   *
   * ⚠️ Volontairement NON re-dérivé de `value` : la valeur remontée au parent est une rampe
   * ré-échantillonnée à `nColors` (5), donc elle ne correspond byte-à-byte à aucun jeu de
   * 9 stops du catalogue. Chercher « quelle rampe est-ce ? » par comparaison de couleurs
   * échouerait silencieusement et laisserait la galerie sans coche. Ici, l'absence de coche
   * à l'ouverture est la vérité : on ne SAIT pas d'où vient la rampe enregistrée.
   */
  const [libraryId, setLibraryId] = useState<string>('')

  // Synchronise les pickers custom quand le parent change `value` (ex. chargement initial depuis API)
  useEffect(() => {
    if (value.length > 0) {
      setStartColor(value[0])
      setEndColor(value[value.length - 1])
    }
  }, [value])

  const handleCustomChange = useCallback(
    (newStart: string, newEnd: string) => {
      onChange(interpolateHex(newStart, newEnd, nColors))
    },
    [nColors, onChange]
  )

  const handleStartChange = useCallback(
    (e: React.ChangeEvent<HTMLInputElement>) => {
      const c = e.target.value
      setStartColor(c)
      handleCustomChange(c, endColor)
    },
    [endColor, handleCustomChange]
  )

  const handleEndChange = useCallback(
    (e: React.ChangeEvent<HTMLInputElement>) => {
      const c = e.target.value
      setEndColor(c)
      handleCustomChange(startColor, c)
    },
    [startColor, handleCustomChange]
  )

  const handleLibrarySelect = useCallback(
    (id: string) => {
      const ramp = getRamp(id)
      if (!ramp) return
      setLibraryId(id)
      // ⚠️ `resampleRamp` — le MÊME ré-échantillonnage que la carte. Les 9 stops du
      // catalogue ne sont pas la rampe enregistrée : `nColors` (5) est le grain des classes.
      onChange(resampleRamp([...ramp.stops], nColors))
    },
    [nColors, onChange]
  )

  return (
    <div className={disabled ? 'opacity-50 pointer-events-none' : ''}>
      {label && (
        <p className="text-sm text-gray-400 mb-3">{label}</p>
      )}

      {/* Preview de la rampe courante */}
      <div className="flex gap-1 mb-4 h-8 rounded-md overflow-hidden">
        {value.length > 0 ? (
          value.map((color, i) => (
            <div
              key={i}
              className="flex-1 rounded-sm"
              style={{ background: color }}
              title={color}
            />
          ))
        ) : (
          <div className="flex-1 rounded-sm bg-gray-700 flex items-center justify-center">
            <span className="text-xs text-gray-400">Aucune couleur</span>
          </div>
        )}
      </div>

      {/* Toggle mode */}
      <div className="flex gap-2 mb-4">
        <button
          type="button"
          onClick={() => setMode('custom')}
          className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors ${mode === 'custom' ? MODE_ACTIF : MODE_INACTIF}`}
        >
          Personnalisé
        </button>
        <button
          type="button"
          onClick={() => setMode('library')}
          className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors ${mode === 'library' ? MODE_ACTIF : MODE_INACTIF}`}
        >
          Bibliothèque
        </button>
      </div>

      {/* Mode 1 — Double picker */}
      {mode === 'custom' && (
        <div className="space-y-3">
          <div className="flex items-center gap-3">
            <label className="text-xs text-gray-400 w-24 shrink-0">Couleur départ</label>
            <input
              type="color"
              value={startColor}
              onChange={handleStartChange}
              aria-describedby={descriptionId}
              className="w-10 h-8 rounded cursor-pointer bg-transparent border border-white/20"
            />
            <span className="text-xs text-gray-500 font-mono">{startColor}</span>
          </div>
          <div className="flex items-center gap-3">
            <label className="text-xs text-gray-400 w-24 shrink-0">Couleur arrivée</label>
            <input
              type="color"
              value={endColor}
              onChange={handleEndChange}
              className="w-10 h-8 rounded cursor-pointer bg-transparent border border-white/20"
            />
            <span className="text-xs text-gray-500 font-mono">{endColor}</span>
          </div>
          <div
            className="h-4 rounded"
            style={{ background: `linear-gradient(to right, ${startColor}, ${endColor})` }}
          />
        </div>
      )}

      {/* Mode 2 — Bibliothèque partagée avec le sélecteur visiteur (T2). `showBadges` :
          c'est l'admin qui cure, donc lui qui doit voir ce qu'il expose. */}
      {mode === 'library' && (
        <div className="max-h-72 overflow-y-auto pr-1">
          <RampGallery
            ramps={RAMP_LIBRARY}
            value={libraryId}
            onChange={handleLibrarySelect}
            variant="admin"
            showBadges
            ariaLabel="Rampe de couleurs de la bibliothèque"
          />
        </div>
      )}
    </div>
  )
}

// ─── Mode éditable (story backlog-admin-17) ──────────────────────────────────

/** Hex lisible à la lecture, la règle du noyau (`themeResolve.ts`) : `#rrggbb` ou `#rgb`. */
const HEX_LISIBLE = /^#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/

/**
 * `#ABC` → `#aabbcc` : la seule forme que rend `<input type="color">`. Sans elle, une couleur
 * stockée en majuscules serait « retouchée » dès l'ouverture.
 */
function normaliserHex(c: string): string {
  const h = c.toLowerCase()
  return h.length === 4 ? `#${h[1]}${h[1]}${h[2]}${h[2]}${h[3]}${h[3]}` : h
}

/** Les `n` couleurs de `value`, normalisées, si elle en compte exactement `n` lisibles ; sinon `null`. */
function couleursConformes(value: readonly string[] | undefined, n: number): string[] | null {
  if (!Array.isArray(value) || value.length !== n) return null
  if (!value.every((c) => typeof c === 'string' && HEX_LISIBLE.test(c))) return null
  return value.map(normaliserHex)
}

/** Phrase d'aide quand la valeur reçue n'est pas une rampe de `n` couleurs lisibles (AC7). */
function aideRampeNonConforme(value: readonly string[] | undefined, n: number): string {
  if (!Array.isArray(value) || value.length === 0) {
    return `Aucune rampe enregistrée : vos visiteurs voient les ${n} couleurs par défaut. Une retouche les enregistre.`
  }
  const constat =
    value.length === n ? 'porte une couleur illisible' : `compte ${value.length} couleur${value.length > 1 ? 's' : ''}`
  return `La rampe enregistrée ${constat} : vos visiteurs voient les ${n} couleurs ci-dessous. Une retouche les enregistre à sa place.`
}

/** Une action d'assistant en attente de confirmation : rien n'est appliqué avant « Remplacer ». */
interface Attente {
  couleurs: string[]
  /** Rampe de bibliothèque choisie, `''` pour un dégradé. */
  libraryId: string
  /** La commande d'assistant qui l'a ouverte : le focus y revient à la fermeture. */
  declencheur: HTMLElement | null
  /** Extrémités du dégradé avant la PREMIÈRE action en attente : « Garder » les rend. */
  extremitesAvant: [string, string]
}

const BOUTON_CONFIRMATION =
  'rounded-md border border-black/15 bg-white px-3 py-1.5 text-xs font-medium text-(--admin-text) hover:bg-black/5'

/**
 * Les couleurs une à une (décision S2-D1, confirmée le 2026-10-02) : la valeur reçue
 * est la seule source de vérité, rien d'autre n'est émis ni enregistré (ni mode, ni extrémités,
 * ni identifiant de rampe).
 *
 * - **Référence** : la valeur au chargement, ou la dernière génération d'un assistant. Une
 *   pastille qui en diffère est « retouchée » ; « Rétablir » lui rend sa référence. Rien de cela
 *   ne survit à un rechargement, c'est voulu : la source n'est pas persistée.
 * - **Écho** : le parent renvoie en `value` ce que le composant vient d'émettre. Le reconnaître
 *   (même contenu que la dernière émission) évite de prendre sa propre frappe pour un chargement,
 *   qui remettrait la référence à zéro et effacerait les badges à chaque frappe.
 * - **Assistants** : fermés à l'ouverture. Ouvrir un assistant ne touche à rien ; seule une
 *   génération (changer une extrémité, choisir une rampe) remplace les couleurs, après une
 *   confirmation EN LIGNE s'il y a des retouches (tranché le 2026-10-02 : pas de
 *   modale, pas de piège de focus, jamais `window.confirm`).
 */
function RampeEditable({
  value,
  onChange,
  nColors = 7,
  label,
  disabled = false,
  descriptionId,
  renduPublic,
  couleursObservatoire,
}: RampPickerBaseProps & { renduPublic: readonly string[]; couleursObservatoire?: CouleursObservatoire }) {
  const id = useId()
  const conformes = couleursConformes(value, nColors)
  const affichees = conformes ?? renduPublic.map(normaliserHex)
  const cleAffichee = affichees.join(',')

  const [reference, setReference] = useState<string[]>(affichees)
  const [assistant, setAssistant] = useState<'degrade' | 'bibliotheque' | null>(null)
  const [startColor, setStartColor] = useState(affichees[0])
  const [endColor, setEndColor] = useState(affichees[nColors - 1])
  /** Rampe de bibliothèque générée dans cette session (même règle que `RampeAssistee`). */
  const [libraryId, setLibraryId] = useState('')
  const [attente, setAttente] = useState<Attente | null>(null)
  /** Contenu de la dernière émission, pour reconnaître son écho. */
  const [cleEmise, setCleEmise] = useState<string | null>(null)
  /**
   * Couleurs affichées au dernier rendu. Ajustement pendant le rendu plutôt qu'un effet : un
   * effet laisserait passer un rendu où la référence est périmée (badges qui clignotent).
   */
  const [cleVue, setCleVue] = useState(cleAffichee)
  if (cleAffichee !== cleVue) {
    setCleVue(cleAffichee)
    if (cleAffichee !== cleEmise) {
      // Chargement externe : référence, extrémités, coche et confirmation en attente sont périmées.
      setReference(affichees)
      setStartColor(affichees[0])
      setEndColor(affichees[nColors - 1])
      setLibraryId('')
      setAttente(null)
    }
  }

  const racineRef = useRef<HTMLDivElement>(null)
  const gardeRef = useRef<HTMLButtonElement>(null)
  const pastillesRef = useRef<(HTMLInputElement | null)[]>([])
  const assistantsRef = useRef<Record<'degrade' | 'bibliotheque', HTMLButtonElement | null>>({
    degrade: null,
    bibliotheque: null,
  })

  const retouchees = affichees.map((c, i) => c !== reference[i])
  const nbRetouchees = retouchees.filter(Boolean).length

  const ouverte = attente !== null
  useEffect(() => {
    if (ouverte) gardeRef.current?.focus()
  }, [ouverte])

  // Échap vaut « Garder » même si le focus a quitté le bloc (pas de piège de focus, AC8).
  const garderRef = useRef<() => void>(() => {})
  useEffect(() => {
    if (!ouverte) return
    const surTouche = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return
      e.preventDefault()
      garderRef.current()
    }
    document.addEventListener('keydown', surTouche)
    return () => document.removeEventListener('keydown', surTouche)
  }, [ouverte])

  const emettre = (couleurs: string[]) => {
    setCleEmise(couleurs.join(','))
    onChange(couleurs)
  }

  const generer = (couleurs: string[], idBibliotheque: string) => {
    emettre(couleurs)
    setReference(couleurs)
    setLibraryId(idBibliotheque)
  }

  /**
   * Une génération d'assistant : appliquée tout de suite sans retouche, confirmée sinon. `source` :
   * la commande cliquée quand elle n'ouvre pas de panneau (l'accord), pour que le focus y revienne.
   */
  const proposer = (
    couleurs: string[],
    idBibliotheque: string,
    extremitesAvant: [string, string],
    source?: HTMLElement,
  ) => {
    if (nbRetouchees === 0) {
      generer(couleurs, idBibliotheque)
      return
    }
    // Safari ne donne pas le focus au bouton cliqué : sans commande focalisée dans l'éditeur, le
    // focus reviendra sur le bouton de l'assistant ouvert, jamais sur le corps de page.
    const actif = document.activeElement
    const declencheur =
      source ??
      (actif instanceof HTMLElement && racineRef.current?.contains(actif)
        ? actif
        : assistant
          ? assistantsRef.current[assistant]
          : null)
    // Une seule confirmation à la fois : la nouvelle action remplace l'ancienne (AC8).
    setAttente((prev) => ({
      couleurs,
      libraryId: idBibliotheque,
      declencheur: prev?.declencheur ?? declencheur,
      extremitesAvant: prev?.extremitesAvant ?? extremitesAvant,
    }))
  }

  const fermer = (a: Attente) => {
    setAttente(null)
    // Repli si le déclencheur a été démonté : le bouton d'assistant ouvert, sinon la 1re pastille.
    const cible = a.declencheur?.isConnected
      ? a.declencheur
      : ((assistant ? assistantsRef.current[assistant] : null) ?? pastillesRef.current[0])
    cible?.focus()
  }

  const garder = () => {
    if (!attente) return
    setStartColor(attente.extremitesAvant[0])
    setEndColor(attente.extremitesAvant[1])
    fermer(attente)
  }

  garderRef.current = garder

  const remplacer = () => {
    if (!attente) return
    generer(attente.couleurs, attente.libraryId)
    fermer(attente)
  }

  const changerPastille = (i: number, couleur: string) => {
    const suivantes = [...affichees]
    suivantes[i] = couleur.toLowerCase()
    setLibraryId('')
    emettre(suivantes)
  }

  const retablir = (i: number) => {
    const suivantes = [...affichees]
    suivantes[i] = reference[i]
    setLibraryId('')
    emettre(suivantes)
    // Le bouton disparaît avec la retouche : le focus va sur la pastille, pas sur le corps de page.
    pastillesRef.current[i]?.focus()
  }

  const basculer = (cible: 'degrade' | 'bibliotheque') => {
    if (assistant === cible) {
      setAssistant(null)
      return
    }
    // Le dégradé part des couleurs affichées, jamais d'extrémités fictives (AC4).
    if (cible === 'degrade') {
      setStartColor(affichees[0])
      setEndColor(affichees[nColors - 1])
    }
    setAssistant(cible)
  }

  const changerDepart = (e: React.ChangeEvent<HTMLInputElement>) => {
    const c = e.target.value
    setStartColor(c)
    proposer(interpolateHex(c, endColor, nColors), '', [startColor, endColor])
  }

  const changerArrivee = (e: React.ChangeEvent<HTMLInputElement>) => {
    const c = e.target.value
    setEndColor(c)
    proposer(interpolateHex(startColor, c, nColors), '', [startColor, endColor])
  }

  const choisirRampe = (idRampe: string) => {
    const ramp = getRamp(idRampe)
    if (!ramp) return
    proposer(resampleRamp([...ramp.stops], nColors).map(normaliserHex), idRampe, [startColor, endColor])
  }

  /** L'assistant d'accord (story backlog-arbre-couleurs-5) : une génération, sans panneau. */
  const accorder = (e: React.MouseEvent<HTMLButtonElement>) => {
    if (!couleursObservatoire) return
    const couleurs = rampeAccordee(couleursObservatoire.principale, couleursObservatoire.accent)
    proposer(couleurs, '', [startColor, endColor], e.currentTarget)
  }

  // D5-3 : mesurer les couleurs affichées, jamais bloquer. Pas d'`aria-live` : une pastille glissée
  // l'annoncerait à chaque pas (même règle que les badges de lisibilité).
  const avertissements = couleursObservatoire ? avertissementsRampe(mesurerRampe(affichees)) : []

  const question =
    nbRetouchees > 1
      ? `Remplacer les ${nbRetouchees} couleurs retouchées ?`
      : nbRetouchees === 1
        ? 'Remplacer la couleur retouchée ?'
        : `Remplacer les ${nColors} couleurs ?`

  return (
    <div ref={racineRef} className={disabled ? 'opacity-50 pointer-events-none' : ''}>
      {label && <p className="text-sm text-(--admin-text-muted) mb-3">{label}</p>}

      <div className="flex gap-1 mb-3 h-8 rounded-md overflow-hidden" aria-hidden="true">
        {affichees.map((color, i) => (
          <div key={i} className="flex-1 rounded-sm" style={{ background: color }} />
        ))}
      </div>

      {/* Remplie par colonne (1 à 4, puis 5 à 7) : l'œil lit l'ordre du clavier, pas 1, 3, 5, 7. */}
      <ul
        className="grid gap-x-6 gap-y-2 sm:grid-flow-col mb-3"
        style={{ gridTemplateRows: `repeat(${Math.ceil(nColors / 2)}, auto)` }}
      >
        {affichees.map((couleur, i) => {
          const idBadge = `${id}-retouchee-${i}`
          const decrit = [i === 0 ? descriptionId : undefined, retouchees[i] ? idBadge : undefined]
            .filter(Boolean)
            .join(' ')
          return (
            <li key={i} className="flex flex-wrap items-center gap-2">
              <input
                ref={(el) => {
                  pastillesRef.current[i] = el
                }}
                type="color"
                aria-label={`Couleur ${i + 1} sur ${nColors}`}
                aria-describedby={decrit || undefined}
                value={couleur}
                onChange={(e) => changerPastille(i, e.target.value)}
                className="w-10 h-8 rounded cursor-pointer bg-transparent border border-white/20"
              />
              <span className="text-xs text-(--admin-text-muted) font-mono">{couleur}</span>
              {retouchees[i] && (
                <>
                  <span
                    id={idBadge}
                    className="rounded border border-(--admin-note) px-1.5 text-xs font-medium text-(--admin-note)"
                  >
                    retouchée
                  </span>
                  <button
                    type="button"
                    aria-label={`Rétablir la couleur ${i + 1} sur ${nColors}`}
                    onClick={() => retablir(i)}
                    className="text-xs underline underline-offset-2 text-(--admin-text-muted)"
                  >
                    Rétablir
                  </button>
                </>
              )}
            </li>
          )
        })}
      </ul>

      {!conformes && <p className="text-xs text-(--admin-note) mb-3">{aideRampeNonConforme(value, nColors)}</p>}

      {avertissements.length > 0 && (
        <div data-testid="avertissement-rampe" className="mb-3 flex items-start gap-1.5 text-xs text-(--admin-warning)">
          <TriangleAlert size={14} className="shrink-0 mt-px" aria-hidden="true" />
          <div className="space-y-1">
            {avertissements.map((phrase) => (
              <p key={phrase}>{phrase}</p>
            ))}
            <p>
              Vous pouvez enregistrer ces couleurs, ou{' '}
              <button
                type="button"
                onClick={() => setAssistant('bibliotheque')}
                className="underline underline-offset-2"
              >
                choisir une rampe dans la bibliothèque
              </button>
              .
            </p>
          </div>
        </div>
      )}

      {attente && (
        <div
          role="alertdialog"
          aria-labelledby={`${id}-question`}
          aria-describedby={`${id}-phrase`}
          className="mb-4 space-y-2 rounded-md border border-(--admin-warning) bg-white p-3"
        >
          <p id={`${id}-question`} className="text-sm font-semibold text-(--admin-text)">
            {question}
          </p>
          <p id={`${id}-phrase`} className="text-xs text-(--admin-text-muted)">
            L’assistant recalcule les {nColors} couleurs, vos retouches comprises.
          </p>
          <div className="flex flex-wrap gap-2">
            <button ref={gardeRef} type="button" onClick={garder} className={BOUTON_CONFIRMATION}>
              Garder
            </button>
            <button type="button" onClick={remplacer} className={BOUTON_CONFIRMATION}>
              Remplacer
            </button>
          </div>
        </div>
      )}

      <div className="flex flex-wrap gap-2 mb-4">
        <button
          ref={(el) => {
            assistantsRef.current.degrade = el
          }}
          type="button"
          aria-expanded={assistant === 'degrade'}
          aria-controls={`${id}-degrade`}
          onClick={() => basculer('degrade')}
          className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors ${assistant === 'degrade' ? MODE_ACTIF : MODE_INACTIF}`}
        >
          Créer un dégradé
        </button>
        <button
          ref={(el) => {
            assistantsRef.current.bibliotheque = el
          }}
          type="button"
          aria-expanded={assistant === 'bibliotheque'}
          aria-controls={`${id}-bibliotheque`}
          onClick={() => basculer('bibliotheque')}
          className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors ${assistant === 'bibliotheque' ? MODE_ACTIF : MODE_INACTIF}`}
        >
          Choisir dans la bibliothèque
        </button>
        {couleursObservatoire && (
          <button
            type="button"
            aria-describedby={`${id}-aide-accord`}
            onClick={accorder}
            className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors ${MODE_INACTIF}`}
          >
            Accorder aux couleurs de l’observatoire
          </button>
        )}
      </div>

      {couleursObservatoire && (
        <p id={`${id}-aide-accord`} className="text-xs text-(--admin-text-muted) mb-4 -mt-2">
          Propose sept couleurs à partir de votre couleur principale et de votre couleur d’accent. Vous pouvez
          ensuite les modifier une à une.
        </p>
      )}

      {assistant === 'degrade' && (
        <div id={`${id}-degrade`} className="space-y-3">
          <p className="text-xs text-(--admin-text-muted)">
            Les {nColors} couleurs sont recalculées entre la première et la dernière.
          </p>
          <div className="flex items-center gap-3">
            <label htmlFor={`${id}-depart`} className="text-xs text-(--admin-text-muted) w-32 shrink-0">
              Couleur de départ
            </label>
            <input
              id={`${id}-depart`}
              type="color"
              value={startColor}
              onChange={changerDepart}
              className="w-10 h-8 rounded cursor-pointer bg-transparent border border-white/20"
            />
            <span className="text-xs text-(--admin-text-muted) font-mono">{startColor}</span>
          </div>
          <div className="flex items-center gap-3">
            <label htmlFor={`${id}-arrivee`} className="text-xs text-(--admin-text-muted) w-32 shrink-0">
              Couleur d’arrivée
            </label>
            <input
              id={`${id}-arrivee`}
              type="color"
              value={endColor}
              onChange={changerArrivee}
              className="w-10 h-8 rounded cursor-pointer bg-transparent border border-white/20"
            />
            <span className="text-xs text-(--admin-text-muted) font-mono">{endColor}</span>
          </div>
          <div
            className="h-4 rounded"
            style={{ background: `linear-gradient(to right, ${startColor}, ${endColor})` }}
          />
        </div>
      )}

      {assistant === 'bibliotheque' && (
        <div id={`${id}-bibliotheque`} className="max-h-72 overflow-y-auto pr-1">
          <RampGallery
            ramps={RAMP_LIBRARY}
            value={libraryId}
            onChange={choisirRampe}
            variant="admin"
            showBadges
            ariaLabel="Rampe de couleurs de la bibliothèque"
          />
        </div>
      )}
    </div>
  )
}
