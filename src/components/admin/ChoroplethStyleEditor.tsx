// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

'use client'

import { useState } from 'react'
import { AlertTriangle, Sun, Moon } from 'lucide-react'
import { RampPicker } from './RampPicker'
import { resampleRamp } from '@/lib/choroplethColors'
import { OPACITY_DOMAIN_ADMIN } from '@/lib/choroplethOpacity'
import {
  FACTEUR_CONTOUR_DEFAUT,
  PALIERS_CONTOUR_ZONES,
  couleursContourTheme,
  largeurAuZoom,
  type CouleursContour,
  type FacteurContour,
} from '@/lib/polygonOutline'
import { pavageDense } from '@/lib/apercuPavage'

// Story backlog-choropleth-e (AC1) — éditeur de STYLE d'une analyse choroplèthe, instancié
// 2× (Observations / Espèces) depuis /admin/carte. Un composant, deux blocs jumeaux : garde
// page.tsx lisible. Contrôlé (pas d'état de style local — le parent détient la vérité).
//
//  - RampPicker (E3) — rampe multi-stop, modes Personnalisé + Bibliothèque (28 rampes) ;
//  - slider opacité, plancher ADMIN 50 % (E4, resserré par `backlog-choropleth-g2`/AC-NEG-3) ;
//  - 2 pickers contour clair/sombre NULLABLE (E5) — « suivre le thème » = null ;
//  - preview polygones fidèle avec toggle clair/sombre (E7) — montre les 3 pièges.

// Repli de l'aperçu quand le parent ne transmet pas le thème du tenant : les défauts du thème.
// Story backlog-admin-28 (AC5) : c'étaient deux littéraux, et l'aperçu peignait le vert du produit
// même pour un tenant qui avait choisi sa couleur de contour.
const COULEURS_THEME_DEFAUT = couleursContourTheme(null)
/**
 * Seuil de l'avertissement « zones presque transparentes ». **Dérivé du plancher admin**, et
 * strictement au-dessus : un avertissement ne doit jamais désigner une valeur que le curseur
 * ne permet plus d'atteindre.
 *
 * ⚠️ Il valait `0.2` — c'est-à-dire une zone devenue INATTEIGNABLE depuis que
 * `backlog-choropleth-g2` clampe le seed au domaine admin : l'admin réglait 20 %, voyait sa
 * preview à 20 %, lisait « le dégradé sera à peine visible **sur la carte publique** »,
 * enregistrait — et la carte publique peignait à 50 %. Trois organes, trois vérités
 * différentes, et le seul avertissement de l'écran était faux.
 */
const OPACITY_WARN_THRESHOLD = 0.6

/**
 * Bascule Clair / Sombre de l'aperçu : le segment choisi est un aplat de l'ACCENT du tenant, texte
 * « on » (décision du 2026-10-20 : tous les contrôles actifs de l'admin à l'accent, comme
 * les modes du `RampPicker` de la même page ; il était un gris neutre à texte blanc). Deux constantes,
 * pas une ternaire de littéraux : le `hover:text-white` de l'autre segment ne doit pas voisiner la
 * variable « on » dans une même chaîne (garde AC7 de `themeEncreCablage.test.ts`).
 */
const SEGMENT_ACTIF = 'bg-(--color-accent) text-(--color-on-accent)'
/** Segment non choisi : son blanc translucide est remappé sous `.admin-content` (`globals.css`). */
const SEGMENT_INACTIF = 'text-white/50 hover:text-white'

export type ChoroplethStyleDraft = {
  ramp: string[]
  fill_opacity: number
  outline_color_light: string | null
  outline_color_dark: string | null
}

interface Props {
  /** Libellé de l'analyse (« Observations » / « Espèces »). */
  label: string
  value: ChoroplethStyleDraft
  /**
   * Épaisseur des contours (story backlog-admin-26), réglée UNE fois pour toute la carte par le
   * bandeau commun de l'écran : l'éditeur ne la change pas, il la montre dans son aperçu.
   */
  outlineWidthFactor?: FacteurContour
  /**
   * Couleurs de contour du thème DU TENANT (story backlog-admin-28), celles que la carte trace quand
   * le contour « suit le thème ». Le parent les lit dans la config chargée. Absentes : les défauts.
   */
  couleursTheme?: CouleursContour
  onChange: (next: ChoroplethStyleDraft) => void
}

export default function ChoroplethStyleEditor({
  label,
  value,
  outlineWidthFactor = FACTEUR_CONTOUR_DEFAUT,
  couleursTheme = COULEURS_THEME_DEFAUT,
  onChange,
}: Props) {
  const opacityPct = Math.round(value.fill_opacity * 100)

  return (
    <div className="space-y-4 rounded-xl bg-white/5 p-4 border border-white/10">
      <h3 className="text-sm font-semibold text-gray-200">{label}</h3>

      {/* Rampe (E3) — RampPicker réutilisé tel quel. 5 stops = grain des 5 classes quantiles. */}
      <RampPicker
        value={value.ramp}
        onChange={(ramp) => onChange({ ...value, ramp })}
        nColors={5}
        label="Rampe de couleurs"
      />

      {/* Opacité (E4/E6) — plancher ADMIN 50 %, avertissement non-bloquant sous 60 %.

          ⚠️ **Le curseur ne doit offrir aucune valeur que la carte publique réécrira**
          (correctif de revue `backlog-choropleth-g2`). Depuis que le seed visiteur clampe au
          domaine admin (`clampOpacity(..., OPACITY_DOMAIN_ADMIN)`, `useChoroplethData`), tout
          réglage sous 50 % est **silencieusement remonté à 50 %** côté public : l'admin voyait
          sa preview à 20 %, l'écran ré-affichait 20 % à chaque ouverture, et la carte peignait
          à 50 %. Le plancher est la même constante des deux côtés, jamais un littéral recopié.

          ⛔ Ne pas le redescendre à 0 « par symétrie » avec le curseur visiteur : la
          dissymétrie EST le design (AC-NEG-3). Le visiteur fait un geste temporaire ; l'admin
          livre l'état de départ de tous les visiteurs de son instance. */}
      <div className="space-y-1.5">
        <div className="flex items-center justify-between">
          <label className="text-xs text-gray-400">Opacité du remplissage</label>
          <span className="text-xs text-gray-300 font-mono">{opacityPct} %</span>
        </div>
        <input
          type="range"
          min={OPACITY_DOMAIN_ADMIN.min * 100}
          max={OPACITY_DOMAIN_ADMIN.max * 100}
          step={1}
          value={opacityPct}
          onChange={(e) => onChange({ ...value, fill_opacity: parseInt(e.target.value, 10) / 100 })}
          aria-label={`Opacité du remplissage : ${opacityPct} %`}
          className="w-full cursor-pointer"
        />
        {value.fill_opacity < OPACITY_WARN_THRESHOLD && (
          <div
            role="alert"
            className="flex items-start gap-2 rounded-lg border border-amber-400/40 bg-amber-500/10 p-2 text-xs text-amber-800"
          >
            <AlertTriangle size={13} className="mt-0.5 shrink-0" aria-hidden="true" />
            <span>Zones très atténuées sur la carte publique : le dégradé perd en lisibilité. Le visiteur peut descendre plus bas lui-même ; ce réglage est son point de départ.</span>
          </div>
        )}
      </div>

      {/* Contour clair/sombre (E5) — nullable. « Suivre le thème » = null.
          Story backlog-admin-26 (AC8) : un titre, puis deux lignes EMPILÉES. Côte à côte, chaque
          libellé se cassait sur deux ou trois lignes dans une demi-carte. */}
      <div className="space-y-2">
        <span className="block text-xs text-(--admin-text-muted)">Couleur du contour</span>
        <OutlinePicker
          label="Sur fond clair"
          fallback={couleursTheme.claire}
          value={value.outline_color_light}
          onChange={(outline_color_light) => onChange({ ...value, outline_color_light })}
        />
        <OutlinePicker
          label="Sur fond sombre ou satellite"
          fallback={couleursTheme.sombre}
          value={value.outline_color_dark}
          onChange={(outline_color_dark) => onChange({ ...value, outline_color_dark })}
        />
      </div>

      {/* Preview fidèle (E7) — toggle clair/sombre NON négociable : le contour du fond sombre
          ne se VOIT que sur un fond sombre (piège satellite). */}
      <StylePreview
        ramp={value.ramp}
        fillOpacity={value.fill_opacity}
        outlineLight={value.outline_color_light ?? couleursTheme.claire}
        outlineDark={value.outline_color_dark ?? couleursTheme.sombre}
        outlineWidthFactor={outlineWidthFactor}
      />
    </div>
  )
}

// ─── Picker de contour NULLABLE (E5) ─────────────────────────────────────────
function OutlinePicker({
  label, fallback, value, onChange,
}: { label: string; fallback: string; value: string | null; onChange: (v: string | null) => void }) {
  const isCustom = value !== null
  return (
    <div className="space-y-1.5">
      <div className="flex items-center justify-between gap-2">
        <label className="text-xs text-gray-400">{label}</label>
        <label className="flex items-center gap-1.5 text-[11px] text-gray-400 cursor-pointer shrink-0">
          <input
            type="checkbox"
            checked={!isCustom}
            onChange={(e) => onChange(e.target.checked ? null : fallback)}
            className="w-3.5 h-3.5"
          />
          Suivre le thème
        </label>
      </div>
      {isCustom && (
        <div className="flex gap-2 items-center">
          <input
            type="color"
            value={value}
            onChange={(e) => onChange(e.target.value)}
            className="w-8 h-8 rounded cursor-pointer border border-white/20 bg-transparent p-0.5"
          />
          <input
            type="text"
            value={value}
            onChange={(e) => { if (/^#[0-9a-fA-F]{0,6}$/.test(e.target.value)) onChange(e.target.value) }}
            className="flex-1 rounded-lg border border-white/20 bg-white/5 px-2 py-1 text-xs text-gray-200 font-mono focus:outline-hidden focus:ring-1 focus:ring-white/30"
            maxLength={7}
          />
        </div>
      )}
    </div>
  )
}

// ─── Preview polygones fidèle (E7) ───────────────────────────────────────────
// Le fill utilise le MÊME `resampleRamp` que la carte réelle, l'opacité réelle, et le contour du
// ton courant. Montre les pièges : fantôme d'opacité, contour invisible sur fond sombre, rampe
// illisible, et (story backlog-admin-26) le trait qui mange les couleurs vu de loin.
//
// ⚠️ Story backlog-admin-26 (AC9) : l'aperçu MENTAIT sur l'épaisseur. `strokeWidth={1.5}` en unités
// du `viewBox`, dans un SVG `w-full`, grossissait avec le conteneur (environ 3 px à l'écran contre
// 1 à 2 px sur la carte). Les traits sont désormais en `non-scaling-stroke`, à la largeur que la
// carte trace (`largeurAuZoom`, même module qu'elle) et à son opacité de contour.

/** Formes « De près » : six communes échantillon (paths SVG statiques). */
const PREVIEW_SHAPES = [
  'M8,14 L44,8 L58,30 L40,52 L10,46 Z',
  'M58,30 L92,20 L104,44 L82,60 L40,52 Z',
  'M104,44 L140,34 L150,62 L120,78 L82,60 Z',
  'M40,52 L82,60 L120,78 L96,102 L54,92 Z',
  'M150,62 L188,54 L196,86 L162,100 L120,78 Z',
  'M120,78 L162,100 L138,120 L96,102 Z',
]
const PREVIEW_VIEWBOX = { largeur: 204, hauteur: 128 }
/** Formes « De loin » : un pavage dense de petites communes (fonction pure, déterministe). */
const PREVIEW_PAVAGE = pavageDense(9, 5, PREVIEW_VIEWBOX.largeur, PREVIEW_VIEWBOX.hauteur)
/** Nombre de classes de la carte (`nColors` de l'éditeur de rampe). */
const PREVIEW_CLASSES = 5
/** Opacité de `communes-line` sur la carte d'accueil (`Map.tsx`). */
const PREVIEW_OUTLINE_OPACITY = 0.8
/** Zooms représentés par les deux vignettes : les deux paliers du contour des zones. */
const ZOOM_DE_LOIN = PALIERS_CONTOUR_ZONES[0][0]
const ZOOM_DE_PRES = PALIERS_CONTOUR_ZONES[PALIERS_CONTOUR_ZONES.length - 1][0]
const PREVIEW_BG_LIGHT = '#e9eee3'
const PREVIEW_BG_DARK = '#1f2733'

type Forme = { d: string; fill: string }

function StylePreview({
  ramp, fillOpacity, outlineLight, outlineDark, outlineWidthFactor,
}: {
  ramp: string[]
  fillOpacity: number
  outlineLight: string
  outlineDark: string
  outlineWidthFactor: FacteurContour
}) {
  const [dark, setDark] = useState(false)
  const rampe = ramp.length >= 2 ? ramp : ['#cccccc', '#333333']
  // De près : un fill par forme, rééchantillonné exactement comme la carte (clair → foncé).
  const couleursPres = resampleRamp(rampe, PREVIEW_SHAPES.length)
  const formesPres: Forme[] = PREVIEW_SHAPES.map((d, i) => ({ d, fill: couleursPres[i] ?? couleursPres[couleursPres.length - 1] }))
  // De loin : les classes de la carte, projetées sur le champ du pavage.
  const classes = resampleRamp(rampe, PREVIEW_CLASSES)
  const formesLoin: Forme[] = PREVIEW_PAVAGE.map(({ d, niveau }) => ({
    d,
    fill: classes[Math.min(classes.length - 1, Math.floor(niveau * classes.length))],
  }))
  const bg = dark ? PREVIEW_BG_DARK : PREVIEW_BG_LIGHT
  const outline = dark ? outlineDark : outlineLight
  const fond = dark ? 'sombre' : 'clair'

  const vignette = (titre: string, formes: Forme[], zoom: number) => (
    <figure className="space-y-1">
      <svg
        viewBox={`0 0 ${PREVIEW_VIEWBOX.largeur} ${PREVIEW_VIEWBOX.hauteur}`}
        className="w-full rounded-lg"
        style={{ background: bg }}
        role="img"
        aria-label={titre}
      >
        {formes.map((f, i) => (
          <path
            key={i}
            d={f.d}
            fill={f.fill}
            fillOpacity={fillOpacity}
            stroke={outline}
            strokeWidth={largeurAuZoom(PALIERS_CONTOUR_ZONES, outlineWidthFactor, zoom)}
            strokeOpacity={PREVIEW_OUTLINE_OPACITY}
            strokeLinejoin="round"
            // non-scaling-stroke-exempt: aperçu admin hors de tout viewport scalé, seul le viewBox met à l'échelle
            vectorEffect="non-scaling-stroke"
          />
        ))}
      </svg>
      <figcaption className="text-[11px] text-(--admin-text-muted)">{titre}</figcaption>
    </figure>
  )

  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between">
        <span className="text-[11px] font-semibold text-gray-300 uppercase tracking-wide">Aperçu</span>
        <div className="flex rounded-lg overflow-hidden border border-white/15" role="group" aria-label="Fond de la carte">
          <button
            type="button"
            onClick={() => setDark(false)}
            aria-pressed={!dark}
            className={`flex items-center gap-1 px-2 py-1 text-[11px] transition-colors ${!dark ? SEGMENT_ACTIF : SEGMENT_INACTIF}`}
          >
            <Sun size={12} aria-hidden="true" /> Clair
          </button>
          <button
            type="button"
            onClick={() => setDark(true)}
            aria-pressed={dark}
            className={`flex items-center gap-1 px-2 py-1 text-[11px] transition-colors ${dark ? SEGMENT_ACTIF : SEGMENT_INACTIF}`}
          >
            <Moon size={12} aria-hidden="true" /> Sombre
          </button>
        </div>
      </div>
      {/* Une image pour les deux vignettes : son nom porte le fond, chacune porte sa distance. */}
      <div role="group" aria-label={`Aperçu du choroplèthe sur fond ${fond}, de loin et de près`} className="grid grid-cols-1 sm:grid-cols-2 gap-2">
        {vignette('De loin', formesLoin, ZOOM_DE_LOIN)}
        {vignette('De près', formesPres, ZOOM_DE_PRES)}
      </div>
    </div>
  )
}
