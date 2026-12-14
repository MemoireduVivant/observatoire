// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

'use client'

import type { CSSProperties } from 'react'
import { List, Palette } from 'lucide-react'
import FilterSheetTrigger from '@/components/filters/FilterSheetTrigger'
import { CaseActive, CaseInactive } from '@/components/filters/ChipsetSections'
import { Spinner } from '@/components/ui/Spinner'
import { ChargementProvider } from '@/components/ChargementProvider'
import { resolveChargement } from '@/lib/chargement/reglage'
import { AdminNotice } from '@/components/admin/AdminNotice'
import { AdminToggle, BoutonEnregistrer } from '@/components/admin/kit'
import { STYLE_ICONE } from '@/components/admin/kit/teintes'
import {
  COULEURS_INTERFACE,
  resolveTheme,
  resolveThemeVars,
  LONGUEUR_CHART_RAMP,
  type ThemeStocke,
  type VariableInterface,
} from '@/lib/themeResolve'

/**
 * Hauteur maximale de l'aperçu collant, en pixels (AC7). Les blocs de réglage portent un
 * `scroll-margin-top` de la même valeur (`md:scroll-mt-[180px]`, classe écrite en clair pour
 * Tailwind) : un réglage qui reçoit le focus n'est jamais masqué par l'aperçu (WCAG 2.4.11).
 */
export const HAUTEUR_APERCU_PX = 180

const sansEffet = () => {}

/**
 * Aperçu vivant de la page Couleurs (story backlog-admin-25) : des éléments RÉELS du site public,
 * peints avec le brouillon de `theme`. Story backlog-admin-21 (AC4) : un second volet montre des
 * éléments réels de l'administration, peints avec le même brouillon.
 *
 * ⛔ Les variables du thème sont posées sur le conteneur des deux volets (`apercu-volets`), jamais
 * sur `<html>` : le reste de l'admin garde le thème enregistré. Elles sortent du MÊME noyau que le
 * layout (`resolveThemeVars(resolveTheme(…))`) ; l'enregistrement, lui, ne lit jamais cette
 * sortie (méta-patron 6, il poste la valeur stockée modifiée).
 *
 * ⚠️ La scène du site (`[data-apercu-site]`) montre le site tel qu'il sera peint : la portée des
 * encres de l'admin (`.admin-encres .text-gradient`, story 08) l'exclut dans `globals.css`, et ses
 * dégradés de texte lisent les encres du SITE du brouillon (story 24), posées ici avec le reste. Le volet
 * « Administration » est HORS de ce sous-arbre : son dégradé lit les encres du brouillon, et ses
 * boutons le texte « on », comme l'admin les peindra après l'enregistrement.
 *
 * Sous `inert` : rien n'y est focusable ni annoncé (un bouton d'aperçu atteignable au clavier
 * serait un piège), ce qui neutralise aussi la région `aria-live` du déclencheur.
 */
export function ApercuCouleurs({ theme }: { theme: ThemeStocke | undefined }) {
  const resolu = resolveTheme(theme)
  const vars = { ...defautsInterface(), ...resolveThemeVars(resolu) } as CSSProperties
  const scene: CSSProperties = {
    // Les deux taches du fond de page public (`body::before`, `body::after`, `globals.css`).
    backgroundColor: '#f3f4f6',
    backgroundImage:
      'radial-gradient(circle at 0% 100%, color-mix(in srgb, var(--color-bg-gradient-start) 35%, transparent) 0%, transparent 70%), ' +
      'radial-gradient(circle at 100% 100%, color-mix(in srgb, var(--color-bg-gradient-end) 35%, transparent) 0%, transparent 70%)',
  }

  return (
    <section
      aria-labelledby="apercu-couleurs-titre"
      data-testid="apercu-couleurs"
      className="md:sticky md:top-0 md:z-20 md:max-h-[180px] overflow-hidden rounded-2xl border border-black/10 bg-[#f7f7f6] p-3 shadow-sm"
    >
      <div className="flex flex-wrap items-baseline gap-x-3">
        <h2 id="apercu-couleurs-titre" className="text-sm font-semibold text-(--admin-text)">
          Aperçu
        </h2>
        <p className="text-xs text-(--admin-text-muted)">
          Le site public et l’administration avec les couleurs en cours de réglage, avant l’enregistrement.
        </p>
      </div>
      {/* Les deux volets côte à côte, l'administration passe dessous quand la place manque : jamais
          une grille de page, et toujours dans la hauteur de l'aperçu (story 25, AC7). */}
      <div data-testid="apercu-volets" inert style={vars} className="mt-2 flex flex-wrap gap-2 select-none">
        <div
          data-apercu-site=""
          data-testid="apercu-site"
          style={scene}
          className="flex min-w-0 flex-1 basis-[32rem] flex-wrap items-center gap-x-4 gap-y-2 rounded-xl px-3 py-2"
        >
          <div className="w-72 max-w-full">
            <FilterSheetTrigger
              label="Tous les groupes d’espèces"
              count={2}
              open={false}
              onOpen={sansEffet}
              controlsId="apercu-panneau-filtres"
              testId="apercu-declencheur"
            />
          </div>
          {/* Texte secondaire (story 34) : le compteur du carrousel des espèces, avec ses classes.
              À côté du déclencheur, dans la place libre de la première rangée : accolé à la roue,
              il faisait passer roue, donut et barres sur une troisième rangée à 1024 px, rognée. */}
          {/* Sommaire (story backlog-sommaire-3b) : SOUS le texte secondaire, dans la hauteur de la
              première rangée que fixe le déclencheur. À côté, il n'y a plus de place à 1024 px : la
              scène passait sur trois rangées, rognée (mesuré, scénario `S3f`). */}
          <div className="flex flex-col items-start">
            <p data-testid="apercu-texte-secondaire" className="text-xs text-muted-text">
              10 espèces illustrées sur 83
            </p>
            <VignetteSommaire />
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <CaseActive cas={{ key: 'apercu-protegees', label: 'Espèces protégées' }} position={1} total={1} onRetirer={sansEffet} />
            <CaseInactive cas={{ key: 'apercu-phenologie', label: 'Phénologie' }} onAfficher={sansEffet} />
          </div>
          {/* Roue, donut et barres passent à la ligne ensemble : la scène tient en deux rangées
              (story 21, hauteur de l'aperçu). Roue de chargement : la vraie (story 18), à la
              taille des roues de liste. */}
          <div className="flex items-center gap-4">
            {/* Story backlog-chargement-orbes : la forme, l'animation et la couleur du BROUILLON,
                par un provider à elle (jamais celui du layout, qui porte le thème enregistré). */}
            <ChargementProvider valeur={resolveChargement(resolu)}>
              <Spinner taille={32} surface="apercu-admin" testId="apercu-roue" />
            </ChargementProvider>
            <MiniDonut />
            <MiniBarres />
          </div>
        </div>
        <VoletAdministration />
      </div>
    </section>
  )
}

/**
 * Volet « Administration » (story backlog-admin-21, AC4) : une carte miniature faite des vrais
 * composants du kit. Le titre en `.text-gradient` et son icône lisent les encres, « Enregistrer »
 * l'accent et son texte « on », et l'interrupteur suit désormais l'ENCRE d'accent du brouillon :
 * `STYLE_INTERRUPTEUR_ACTIF` lit `var(--color-accent-ink)`
 * directement, résolu sous le conteneur des volets qui la pose en style en ligne. La note garde la
 * palette produit (story 11), ce que l'aperçu montre aussi. Ni `.modern-card` (son verre dépoli et
 * son survol) ni `<h3>` : une vignette, pas une carte de plus dans le plan de la page.
 */
function VoletAdministration() {
  return (
    <div
      data-apercu-admin=""
      data-testid="apercu-admin"
      className="flex w-56 shrink-0 flex-col gap-1.5 rounded-xl border border-black/10 bg-white/60 px-3 py-2 [zoom:0.75]"
    >
      <p className="text-sm text-gradient flex items-center gap-1.5">
        <Palette size={16} className="shrink-0" style={STYLE_ICONE} aria-hidden="true" />
        Réglages de la carte
      </p>
      <AdminToggle libelle="Afficher sur le site" actif onChange={sansEffet} />
      <BoutonEnregistrer onClick={sansEffet} enCours={false} />
      <AdminNotice ton="info">Une note d’aide.</AdminNotice>
    </div>
  )
}

/**
 * Une ligne du sommaire (story backlog-sommaire-3b, AC6) : l'icône du bouton flottant et l'entrée
 * courante du panneau, sur la surface du panneau (`.sidebar-overlay-solid`), faites des MÊMES classes
 * `.sommaire-*` que `SectionTOC` (barre, fond et gras lus sur `aria-current`). Aucune couleur écrite
 * ici : les jetons `--color-toc-*` viennent du conteneur, défaut `var(--color-*-ink-site)` redéclaré
 * sur les encres du brouillon (`defautsInterface`), ou valeur réglée. Seules les dimensions sont
 * resserrées pour tenir dans la hauteur de l'aperçu. Le libellé est écrit ici : `@/lib/charts/sections`
 * a une liste fermée d'importeurs (`chartSectionsCablage.test.ts`), l'aperçu n'y entre pas.
 */
function VignetteSommaire() {
  return (
    <div data-testid="apercu-sommaire" className="sidebar-overlay-solid flex items-center gap-1.5 rounded-lg p-px pl-1.5">
      <List size={14} strokeWidth={2.5} className="sommaire-icone shrink-0" aria-hidden="true" />
      <span aria-current="true" className="sommaire-entree flex items-center gap-2 rounded-md py-[3px] pl-3 pr-1 text-xs font-bold">
        Saisons
        <span className="sommaire-pastille rounded-full px-1.5 text-xs leading-4 font-bold tabular-nums">3</span>
      </span>
    </div>
  )
}

/**
 * Le défaut de `@theme` de chaque couleur d'interface (lot des stories 20, 18, 19, 34, et le sommaire,
 * story backlog-sommaire-3b, dont le défaut `var(--color-*-ink-site)` se résout ici sur les encres
 * du brouillon posées sur le même conteneur, jamais sur celles de `<html>`). Une couleur
 * absente du brouillon n'est pas émise par le noyau (le site public applique alors le défaut de
 * `@theme`) ; sans ce défaut posé sur la scène, l'aperçu hériterait de la valeur ENREGISTRÉE posée
 * sur `<html>`, et « Rétablir la couleur par défaut » n'y changerait rien.
 */
function defautsInterface(): Record<VariableInterface, string> {
  return Object.fromEntries(COULEURS_INTERFACE.map((c) => [c.variable, c.defaut])) as Record<VariableInterface, string>
}

const RAMPE = Array.from({ length: LONGUEUR_CHART_RAMP }, (_, i) => `var(--color-chart-${i + 1})`)

const arrondi = (n: number) => Math.round(n * 100) / 100

/** Un secteur d'anneau, de l'angle `a0` à `a1` (radians, 0 = midi, sens horaire). */
function secteur(cx: number, cy: number, r: number, ri: number, a0: number, a1: number): string {
  const pt = (rayon: number, a: number) => `${arrondi(cx + rayon * Math.sin(a))} ${arrondi(cy - rayon * Math.cos(a))}`
  const grand = a1 - a0 > Math.PI ? 1 : 0
  return `M ${pt(r, a0)} A ${r} ${r} 0 ${grand} 1 ${pt(r, a1)} L ${pt(ri, a1)} A ${ri} ${ri} 0 ${grand} 0 ${pt(ri, a0)} Z`
}

/** Sept parts égales, dans l'ordre de la rampe ; SVG statique (pas de Nivo, AC4). */
function MiniDonut() {
  const pas = (2 * Math.PI) / RAMPE.length
  const jour = 0.04
  return (
    <svg data-testid="apercu-donut" width="56" height="56" viewBox="0 0 64 64" aria-hidden="true">
      {RAMPE.map((fill, i) => (
        <path key={fill} d={secteur(32, 32, 30, 17, i * pas + jour / 2, (i + 1) * pas - jour / 2)} fill={fill} />
      ))}
    </svg>
  )
}

const HAUTEURS_BARRES = [0.92, 0.74, 0.6, 0.48, 0.38, 0.28, 0.2]

function MiniBarres() {
  const largeur = 9
  const ecart = 4
  const hauteur = 48
  return (
    <svg
      data-testid="apercu-barres"
      width={RAMPE.length * (largeur + ecart) - ecart}
      height={hauteur}
      aria-hidden="true"
    >
      {RAMPE.map((fill, i) => {
        const h = Math.round(HAUTEURS_BARRES[i] * hauteur)
        return <rect key={fill} x={i * (largeur + ecart)} y={hauteur - h} width={largeur} height={h} rx={2} fill={fill} />
      })}
    </svg>
  )
}
