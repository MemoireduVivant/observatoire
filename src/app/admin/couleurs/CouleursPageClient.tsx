// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

'use client'

import { useEffect, useRef, useState, type ReactNode } from 'react'
import { useAdminDraft, type VersLot } from '@/hooks/useAdminDraft'
import { useAbortableLoad } from '@/hooks/useAbortableLoad'
import { RampPicker } from '@/components/admin/RampPicker'
import { SaveBar } from '@/components/admin/SaveBar'
import { AdminNotice } from '@/components/admin/AdminNotice'
import { BadgeLisibilite } from '@/components/admin/BadgeLisibilite'
import { AdminCard, AdminToggle, ChargementAdmin, ErreurChargementAdmin, ReglageCouleur } from '@/components/admin/kit'
import type { AdminConfig } from '@/lib/adminConfig'
import { versionLue } from '@/lib/adminDraft'
import { loadAdminConfig } from '@/lib/data/admin'
import { formaterModifieLe } from '@/lib/formaterModifieLe'
import {
  COULEURS_INTERFACE,
  LONGUEUR_CHART_RAMP,
  SEUIL_LISIBILITE,
  SURFACE_SITE_PUBLIC,
  couleursSommaire,
  formaterRatio,
  mesurerLisibilite,
  pireSurfaceSommaire,
  resolveTheme,
} from '@/lib/themeResolve'
import { ApercuCouleurs } from './ApercuCouleurs'
import { ReglageTexteSurAccent } from './ReglageTexteSurAccent'
import {
  ReglageAnimationOrbe,
  ReglageFormeChargement,
  ReglageTailleOrbeFiche,
  ReglageTeinteChargement,
} from './ReglagesChargement'
import { resolveChargement } from '@/lib/chargement/reglage'
import { resolveReglagesArbre } from '@/lib/especes/reglagesArbre'
import { milieuDeRampe } from '@/lib/rampeAccordee'
import { ReglageArbreCouleurs } from './ReglageArbreCouleurs'
import { ApercuArbreCouleurs, useArbreObservatoire } from './ApercuArbreCouleurs'
import { EpinglesArbre } from './EpinglesArbre'
import type { EpingleArbre, ReglagesArbre } from '@/lib/especes/reglagesArbre'
import { REGLAGES_COULEURS, sectionsRendues, type IdReglage } from './sections'

type ThemeState = AdminConfig['theme']

/** Les deux teintes de fond affichées, et postées, quand le mode manuel n'en porte pas (H8). */
const FOND_PAR_DEFAUT = ['#a76528', '#22c55e']

const CLASSE_COULEUR = 'w-12 h-10 rounded cursor-pointer bg-transparent border border-white/20'

/**
 * Point de départ hex des couleurs d'interface (table `COULEURS_INTERFACE` du noyau) : le défaut de
 * `@theme`, ou son équivalent hex quand c'est une couleur de la palette Tailwind (story 18).
 */
const defautHex = (champ: (typeof COULEURS_INTERFACE)[number]['champ']) =>
  COULEURS_INTERFACE.find((c) => c.champ === champ)!.defautHex
const DEFAUT_STAT_INACTIVE = defautHex('stat_inactive_color')
const DEFAUT_SPINNER = defautHex('spinner_color')
const DEFAUT_BORDURE_CHAMPS = defautHex('field_border_color')
const DEFAUT_TEXTE_SECONDAIRE = defautHex('muted_text_color')

/** Libellé des cases décochées : toujours blanc (`CaseInactive`, story backlog-admin-20). */
const LIBELLE_CASE = '#ffffff'

/** Badges de lisibilité des réglages écrits ici (story backlog-admin-21) ; ceux du kit ont le leur. */
const ID_BADGE = {
  primaire: 'lisibilite-primaire',
  accent: 'lisibilite-accent',
  texteAccent: 'lisibilite-texte-accent',
  icone: 'lisibilite-icone',
} as const

/** L'id du `<h3>` d'un réglage : un groupe de choix s'étiquette par lui. */
const idTitre = (id: IdReglage) => `titre-reglage-${id}`

/** Réglages propres à l'orbe (story backlog-chargement-orbes) : rendus seulement avec la forme Orbe. */
const REGLAGES_ORBE: ReadonlySet<IdReglage> = new Set(['animationOrbe', 'tailleOrbeFiche'])

/**
 * **Ce qui part en base pour `theme`** : la valeur du brouillon, c'est-à-dire la valeur STOCKÉE
 * modifiée par l'admin (méta-patron 6, AC12 de la story 07), avec une seule règle de forme.
 *
 * - Mode automatique : `background_ramp` ne part pas (Option A, 4.5.3) ; le layout dérive les
 *   taches de `accent_color` et de la rampe primaire.
 * - Mode manuel sans teintes : les deux teintes affichées par défaut, pour que le schéma Zod
 *   (`.min(1)`) n'en refuse pas une liste vide (H8).
 *
 * ⛔ Aucun champ n'est reconstruit un par un : l'ancien `handleSave` recopiait chaque champ
 * connu, et un champ oublié dans la liste était perdu sans message (story backlog-admin-13a). Un
 * champ absent de la base reste absent, son défaut est l'affaire du résolveur.
 */
export function themeAPoster(theme: ThemeState): ThemeState {
  if (theme.background_auto === false) {
    const fond = theme.background_ramp
    return { ...theme, background_ramp: fond && fond.length > 0 ? fond : FOND_PAR_DEFAUT }
  }
  const { background_ramp: _fond, ...reste } = theme
  void _fond
  return reste as ThemeState
}

const VERS_LOT: Readonly<Record<string, VersLot>> = {
  theme: (_reference, brouillon) => [{ key: 'theme', data: themeAPoster(brouillon as ThemeState) }],
}

/**
 * Couleurs : la clé `theme`, un aperçu vivant puis quatre sections.
 *
 * Story backlog-admin-13a : `theme` vit dans le brouillon de la page (`useAdminDraft`) et part
 * par la barre d'enregistrement, avec sa version.
 *
 * Story backlog-admin-25 : les réglages sont rangés par ce qu'ils habillent (Identité,
 * Graphiques, Interface), dans l'ordre de `SECTIONS_COULEURS` (`sections.ts`), seule
 * déclaration de cet ordre. Les sections écrivent toutes `theme` : chacune porte la même date de
 * modification. L'aperçu lit le brouillon, l'enregistrement ne lit jamais la sortie du noyau.
 */
export default function CouleursPageClient({
  previewDisponible = false,
}: {
  /** Le transport `?preview=` est actif (bac à sable) : « Prévisualiser » est rendu. */
  previewDisponible?: boolean
}) {
  const [updatedAt, setUpdatedAt] = useState<string | null>(null)
  /**
   * `background_auto` tel que la base le porte : repasser en automatique le rend tel quel. Absent
   * en base, il veut dire « automatique » (`resolveTheme`) ; écrire `true` à sa place compterait
   * une modification que l'admin n'a pas faite.
   */
  const autoStocke = useRef<boolean | undefined>(undefined)
  /**
   * `background_ramp` tel que la base le porte : repasser en automatique le rend tel quel, sinon
   * des teintes saisies en manuel compteraient une modification qui ne partira jamais
   * (`themeAPoster` les retire en automatique) et « Enregistrer » écrirait à vide.
   */
  const rampeStockee = useRef<string[] | undefined>(undefined)
  /** Les teintes saisies en manuel, mises de côté en automatique : repasser en manuel les rend. */
  const rampeMemo = useRef<string[] | undefined>(undefined)
  /**
   * `on_accent_text` tel que la base le porte (story 29, AC7) : « Automatique » retire le champ,
   * sauf si la base porte `'auto'` explicite (seed `psql`), qu'il rend tel quel. Jamais de
   * modification comptée que l'admin n'a pas faite.
   */
  const texteAccentStocke = useRef<ThemeState['on_accent_text']>(undefined)

  const draft = useAdminDraft({
    versLot: VERS_LOT,
    apresSucces: (res, envoyes) => {
      const ecrit = formaterModifieLe(res.updated_at?.theme)
      if (ecrit) setUpdatedAt(ecrit)
      // La référence du brouillon devient la valeur envoyée : les valeurs « stockées » la suivent.
      const envoye = envoyes.theme as ThemeState | undefined
      if (envoye) {
        autoStocke.current = envoye.background_auto
        rampeStockee.current = envoye.background_ramp
        texteAccentStocke.current = envoye.on_accent_text
      }
    },
  })
  const { charger, modifier } = draft

  const { data, isLoading: loading, error } = useAbortableLoad(
    (signal) => loadAdminConfig(signal),
    [],
  )
  const loadError = error !== null

  useEffect(() => {
    if (!data) return
    // La valeur STOCKÉE, telle quelle (AC12 de la story 07) : `background_ramp` absent reste absent.
    charger('theme', data.config.theme, versionLue(data, 'theme'))
    autoStocke.current = data.config.theme.background_auto
    rampeStockee.current = data.config.theme.background_ramp
    texteAccentStocke.current = data.config.theme.on_accent_text
    setUpdatedAt(data.updatedAt['theme'] ?? null)
  }, [data, charger])

  const theme = draft.valeur<ThemeState>('theme')
  const setTheme = (f: (t: ThemeState) => ThemeState) => modifier<ThemeState>('theme', f)
  /** Retire un champ du thème : « Rétablir la couleur par défaut » n'écrit jamais le défaut. */
  const retirer = (champ: keyof ThemeState) =>
    setTheme((prev) => {
      const suivant = { ...prev }
      delete suivant[champ]
      return suivant
    })

  if (loadError) return <ErreurChargementAdmin />

  // Les cartes n'existent qu'une fois le brouillon chargé : `modifier` ignore une clé jamais chargée.
  if (loading || !theme) return <ChargementAdmin hauteurs={['h-48', 'h-48', 'h-32']} />

  const backgroundAuto = theme.background_auto !== false
  const basculerAuto = (suivant: boolean) =>
    setTheme((prev) => {
      if (!suivant) {
        const fondManuel = rampeMemo.current ?? prev.background_ramp
        return { ...prev, background_auto: false, ...(fondManuel !== undefined && { background_ramp: fondManuel }) }
      }
      rampeMemo.current = prev.background_ramp
      const { background_ramp: _saisi, ...reste } = prev
      void _saisi
      return {
        ...reste,
        background_auto: autoStocke.current === false ? true : autoStocke.current,
        ...(rampeStockee.current !== undefined && { background_ramp: rampeStockee.current }),
      } as ThemeState
    })

  const choisirTexteAccent = (choix: NonNullable<ThemeState['on_accent_text']>) =>
    setTheme((prev) => {
      if (choix !== 'auto') return { ...prev, on_accent_text: choix }
      const { on_accent_text: _choix, ...reste } = prev
      void _choix
      return texteAccentStocke.current === 'auto' ? { ...reste, on_accent_text: 'auto' } : reste
    })

  // Règle dérivée de `resolveTheme` : l'icône non réglée suit l'accent, l'aperçu montre ce que le
  // site public peint (un champ absent reste absent à l'écriture).
  const accentAffiche = theme.accent_color ?? '#a76528'
  const iconeAffichee = theme.icon_color ?? accentAffiche

  // En mode auto, les taches dérivent de accent_color + milieu primary_ramp
  const ramp = theme.primary_ramp ?? []
  const midPrimary = ramp[Math.floor((ramp.length - 1) / 2)] || ramp[0] || '#4a7c59'
  const fond = theme.background_ramp ?? []
  const previewBgStart = backgroundAuto ? (theme.accent_color ?? '#a76528') : (fond[0] ?? FOND_PAR_DEFAUT[0])
  const previewBgEnd = backgroundAuto ? midPrimary : (fond[1] ?? FOND_PAR_DEFAUT[1])

  // Story backlog-admin-20 (AC7) : avertir, jamais bloquer. Même mesure que la story 21 réutilise.
  const lisibiliteCase = mesurerLisibilite(LIBELLE_CASE, theme.stat_inactive_color ?? DEFAUT_STAT_INACTIVE)

  // Story backlog-admin-21 : les badges mesurent ce que le noyau résout du brouillon, comme le site
  // public le peint (icône non réglée = accent, rampe absente = rampe par défaut). Avertir, jamais
  // bloquer : aucun verdict ne touche à l'enregistrement (AC3).
  const resolu = resolveTheme(theme)

  // Story backlog-sommaire-3b (AC4, AC5) : le défaut d'un champ du sommaire absent est l'encre que le
  // site peindra avec les couleurs EN COURS DE RÉGLAGE (jamais `defautHex`, figé sur le thème par
  // défaut) ; les badges mesurent sur la pire surface du panneau, accent réglé compris.
  const sommaire = couleursSommaire(resolu)

  // Story backlog-chargement-orbes (AC7) : les illustrations des choix lisent le brouillon résolu,
  // comme le site le peindra (même noyau que le layout).
  const chargement = resolveChargement(resolu)
  const surfaceSommaire = pireSurfaceSommaire(resolu)
  // Story backlog-arbre-couleurs-3 : les choix lisent le brouillon résolu, comme le site le peindra.
  const reglagesArbre = resolveReglagesArbre(resolu)

  // Le corps de chaque réglage, tel que 13a l'a laissé ; titre, aide et ordre viennent de
  // `SECTIONS_COULEURS` (story backlog-admin-25). Un réglage déclaré sans corps ne compile pas.
  const corps: Record<IdReglage, ReactNode> = {
    primaire: (
      <>
        <RampPicker
          value={theme.primary_ramp}
          onChange={(r) => setTheme((prev) => ({ ...prev, primary_ramp: r }))}
          nColors={5}
          label="Rampe de 5 couleurs : de la teinte principale aux nuances claires"
          descriptionId={ID_BADGE.primaire}
        />
        <BadgeLisibilite id={ID_BADGE.primaire} couleur={resolu.primary_ramp[0]} role="texte" mentionEncre />
      </>
    ),
    // Story backlog-admin-17 : les 7 couleurs une à une. `renduPublic` : ce que le site peint quand
    // la valeur stockée n'est pas une rampe de 7 couleurs (absente, ou ligne d'avant la story 07).
    // Story backlog-arbre-couleurs-5 : `couleursObservatoire` lit le brouillon résolu, donc une
    // couleur primaire ou d'accent en cours de réglage est celle à laquelle la rampe s'accorde.
    graphiques: (
      <RampPicker
        value={theme.chart_ramp}
        onChange={(r) => setTheme((prev) => ({ ...prev, chart_ramp: r }))}
        nColors={LONGUEUR_CHART_RAMP}
        editable
        renduPublic={resolu.chart_ramp}
        couleursObservatoire={{ principale: milieuDeRampe(resolu.primary_ramp), accent: resolu.accent_color }}
        label="7 couleurs des graphiques. Les couleurs de la Liste rouge restent fixes."
      />
    ),
    accent: (
      <>
        <div className="flex items-center gap-4">
          <input
            type="color"
            aria-label="Couleur d’accentuation"
            aria-describedby={ID_BADGE.accent}
            value={theme.accent_color ?? '#a76528'}
            onChange={(e) => setTheme((prev) => ({ ...prev, accent_color: e.target.value }))}
            className={CLASSE_COULEUR}
          />
          <span className="text-xs text-(--admin-text-muted) font-mono">{theme.accent_color ?? '#a76528'}</span>
          <div
            className="flex-1 h-6 rounded text-xs font-bold flex items-center justify-center"
            style={{
              background: `linear-gradient(135deg, ${theme.accent_color ?? '#a76528'}, ${ramp[0] ?? '#2d5016'})`,
              WebkitBackgroundClip: 'text',
              WebkitTextFillColor: 'transparent',
              backgroundClip: 'text',
            }}
          >
            Aperçu titre
          </div>
        </div>
        <BadgeLisibilite id={ID_BADGE.accent} couleur={resolu.accent_color} role="texte" mentionEncre />
      </>
    ),
    // Story backlog-admin-29 : le badge mesure le texte choisi sur l'accent du brouillon, pas sur le
    // fond des cards ; il suit l'accent quand celui-ci change.
    texteAccent: (
      <ReglageTexteSurAccent
        accent={resolu.accent_color}
        choix={resolu.on_accent_text}
        onChoisir={choisirTexteAccent}
        idTitre={idTitre('texteAccent')}
        idBadge={ID_BADGE.texteAccent}
      />
    ),
    icone: (
      <>
        <div className="flex items-center gap-4">
          <input
            type="color"
            aria-label="Couleur des noms de territoire et des icônes de liste"
            aria-describedby={ID_BADGE.icone}
            value={iconeAffichee}
            onChange={(e) => setTheme((prev) => ({ ...prev, icon_color: e.target.value }))}
            className={CLASSE_COULEUR}
          />
          <span className="text-xs text-(--admin-text-muted) font-mono">{iconeAffichee}</span>
          <span className="text-xs font-bold" style={{ color: iconeAffichee }}>
            Aperçu titre
          </span>
        </div>
        <BadgeLisibilite id={ID_BADGE.icone} couleur={resolu.icon_color} role="composant" />
      </>
    ),
    fond: (
      <>
          <AdminToggle
            libelle="Dériver automatiquement depuis la rampe primaire"
            actif={backgroundAuto}
            onChange={basculerAuto}
          />

          <div className="space-y-3">
            <p className="text-xs text-(--admin-text-muted)">
              {backgroundAuto
                ? 'Aperçu : dérivé de la couleur d’accentuation et de la rampe primaire'
                : 'Choisissez les deux teintes des taches de fond'}
            </p>
            <div className="flex gap-6">
              <TacheDeFond
                libelle="Tache gauche"
                apercu={previewBgStart}
                manuel={!backgroundAuto}
                valeur={fond[0] ?? FOND_PAR_DEFAUT[0]}
                onChange={(v) =>
                  setTheme((prev) => ({
                    ...prev,
                    background_ramp: [v, (prev.background_ramp ?? [])[1] ?? FOND_PAR_DEFAUT[1]],
                  }))
                }
              />
              <TacheDeFond
                libelle="Tache droite"
                apercu={previewBgEnd}
                manuel={!backgroundAuto}
                valeur={fond[1] ?? FOND_PAR_DEFAUT[1]}
                onChange={(v) =>
                  setTheme((prev) => ({
                    ...prev,
                    background_ramp: [(prev.background_ramp ?? [])[0] ?? FOND_PAR_DEFAUT[0], v],
                  }))
                }
              />
            </div>
          </div>
      </>
    ),
    // Story backlog-arbre-couleurs-3 (D3-9) : « Essayer une autre répartition » écrit le tirage
    // suivant ; « Revenir à la répartition d'origine » retire le champ.
    // Story backlog-arbre-couleurs-4 : les aperçus lisent le brouillon résolu en props (D4-4) ;
    // « Voir sur la page Espèces » enregistre en bac à sable puis ouvre `/especes` (D4-7).
    // Story backlog-arbre-couleurs-7 : « Couleurs fixées » écrit `arbre_epingles` ; « Revenir aux
    // couleurs d'origine » et le retrait de la dernière épingle retirent le champ.
    arbre: (
      <div className="space-y-4">
        <ReglageArbreCouleurs
          reglages={reglagesArbre}
          stocke={{ mode: theme.arbre_mode, tirage: theme.arbre_tirage, largeur: theme.arbre_largeur }}
          onChoisirMode={(v) => setTheme((prev) => ({ ...prev, arbre_mode: v }))}
          onChoisirLargeur={(v) => setTheme((prev) => ({ ...prev, arbre_largeur: v }))}
          onChoisirTirage={(v) => setTheme((prev) => ({ ...prev, arbre_tirage: v }))}
          onRetirer={retirer}
          idTitre={idTitre('arbre')}
        />
        <ArbreCouleursFixeesEtApercus
          ramp={resolu.chart_ramp}
          reglages={reglagesArbre}
          epingles={theme.arbre_epingles}
          onChanger={(v) => setTheme((prev) => ({ ...prev, arbre_epingles: v }))}
          onRetirerTout={() => retirer('arbre_epingles')}
          onVoirSurLaPage={
            previewDisponible
              ? (onglet) => void draft.apercu({ chemin: Promise.resolve('/especes'), onglet }, true)
              : undefined
          }
        />
      </div>
    ),
    contours: (
      <div className="flex gap-8">
        <div className="flex flex-col gap-2">
          <label htmlFor="contour-clair" className="text-xs text-(--admin-text-muted)">☀️ Fond classique / clair</label>
          <div className="flex items-center gap-3">
            <input
              id="contour-clair"
              type="color"
              value={theme.polygon_color_light ?? '#2d5016'}
              onChange={(e) => setTheme((prev) => ({ ...prev, polygon_color_light: e.target.value }))}
              className={CLASSE_COULEUR}
            />
            <span className="text-xs text-(--admin-text-muted) font-mono">{theme.polygon_color_light ?? '#2d5016'}</span>
            <div className="w-16 h-10 rounded border-2 bg-gray-200" style={{ borderColor: theme.polygon_color_light ?? '#2d5016' }} />
          </div>
        </div>
        <div className="flex flex-col gap-2">
          <label htmlFor="contour-sombre" className="text-xs text-(--admin-text-muted)">🌙 Fond satellite / sombre</label>
          <div className="flex items-center gap-3">
            <input
              id="contour-sombre"
              type="color"
              value={theme.polygon_color_dark ?? '#ffffff'}
              onChange={(e) => setTheme((prev) => ({ ...prev, polygon_color_dark: e.target.value }))}
              className={CLASSE_COULEUR}
            />
            <span className="text-xs text-(--admin-text-muted) font-mono">{theme.polygon_color_dark ?? '#ffffff'}</span>
            <div className="w-16 h-10 rounded border-2 bg-gray-800" style={{ borderColor: theme.polygon_color_dark ?? '#ffffff' }} />
          </div>
        </div>
      </div>
    ),
    // Story backlog-admin-19 : le déclencheur de l'aperçu (`ApercuCouleurs`) est le vrai
    // `FilterSheetTrigger`, migré vers `border-field-border/50` comme les autres champs.
    bordureChamps: (
      <ReglageCouleur
        libelle="Bordure des champs"
        valeur={theme.field_border_color}
        defaut={DEFAUT_BORDURE_CHAMPS}
        onChange={(v) => setTheme((prev) => ({ ...prev, field_border_color: v }))}
        onRetablir={() => retirer('field_border_color')}
        lisibilite="composant"
      />
    ),
    // Story backlog-admin-18 : la roue de l'aperçu (`ApercuCouleurs`) est un vrai `<Spinner>`.
    // `FicheRefetchIndicator` n'en dépend pas : il garde l'accent (AC6).
    chargement: (
      <ReglageCouleur
        libelle="Couleur de chargement"
        valeur={theme.spinner_color}
        defaut={DEFAUT_SPINNER}
        onChange={(v) => setTheme((prev) => ({ ...prev, spinner_color: v }))}
        onRetablir={() => retirer('spinner_color')}
        lisibilite="composant"
        note={
          <p className="text-xs text-(--admin-text-muted)">
            L’icône « Mise à jour des statistiques… » des fiches suit la couleur d’accentuation.
          </p>
        }
      />
    ),
    // Story backlog-chargement-orbes : choisir une valeur l'écrit, même celle du défaut ; « Rétablir »
    // retire le champ.
    formeChargement: (
      <ReglageFormeChargement
        reglage={chargement}
        stocke={theme.spinner_style}
        onChoisir={(v) => setTheme((prev) => ({ ...prev, spinner_style: v }))}
        onRetablir={() => retirer('spinner_style')}
        idTitre={idTitre('formeChargement')}
      />
    ),
    animationOrbe: (
      <ReglageAnimationOrbe
        reglage={chargement}
        stocke={theme.spinner_orbe_etat}
        onChoisir={(v) => setTheme((prev) => ({ ...prev, spinner_orbe_etat: v }))}
        onRetablir={() => retirer('spinner_orbe_etat')}
        idTitre={idTitre('animationOrbe')}
      />
    ),
    tailleOrbeFiche: (
      <ReglageTailleOrbeFiche
        reglage={chargement}
        stocke={theme.spinner_orbe_taille_fiche}
        onChoisir={(v) => setTheme((prev) => ({ ...prev, spinner_orbe_taille_fiche: v }))}
        onRetablir={() => retirer('spinner_orbe_taille_fiche')}
        idTitre={idTitre('tailleOrbeFiche')}
      />
    ),
    teinteChargement: (
      <ReglageTeinteChargement
        reglage={chargement}
        stocke={theme.spinner_teinte}
        onChoisir={(v) => setTheme((prev) => ({ ...prev, spinner_teinte: v }))}
        onRetablir={() => retirer('spinner_teinte')}
        idTitre={idTitre('teinteChargement')}
      />
    ),
    // Story backlog-admin-20 : la case décochée de l'aperçu (`ApercuCouleurs`) est la vraie.
    statsInactives: (
      <ReglageCouleur
        libelle="Statistiques non affichées"
        valeur={theme.stat_inactive_color}
        defaut={DEFAUT_STAT_INACTIVE}
        onChange={(v) => setTheme((prev) => ({ ...prev, stat_inactive_color: v }))}
        onRetablir={() => retirer('stat_inactive_color')}
        note={
          lisibiliteCase.lisible ? null : (
            <AdminNotice ton="avertissement" annonce>
              Libellé peu lisible : {formaterRatio(lisibiliteCase.ratio)}, il faut au moins{' '}
              {formaterRatio(SEUIL_LISIBILITE)}
            </AdminNotice>
          )
        }
      />
    ),
    // Story backlog-admin-34 : ce texte ne vit que sur le site public, le badge mesure donc sur
    // son fond (#f3f4f6) et non sur celui des cards. L'aperçu en montre une ligne réelle.
    texteSecondaire: (
      <ReglageCouleur
        libelle="Texte secondaire"
        valeur={theme.muted_text_color}
        defaut={DEFAUT_TEXTE_SECONDAIRE}
        onChange={(v) => setTheme((prev) => ({ ...prev, muted_text_color: v }))}
        onRetablir={() => retirer('muted_text_color')}
        lisibilite="texte"
        fondLisibilite={SURFACE_SITE_PUBLIC}
        note={
          <p className="text-xs text-(--admin-text-muted)">
            Mesuré sur le fond uni des pages ; sous une tache de couleur du fond, le texte est moins lisible.
          </p>
        }
      />
    ),
    // Story backlog-sommaire-3b : la vignette de l'aperçu (`ApercuCouleurs`) est faite des vraies
    // classes `.sommaire-*` ; les deux réglages la repeignent sans code de plus.
    sommaireTexte: (
      <ReglageCouleur
        libelle="Texte du sommaire"
        valeur={theme.toc_text_color}
        defaut={sommaire.texte}
        onChange={(v) => setTheme((prev) => ({ ...prev, toc_text_color: v }))}
        onRetablir={() => retirer('toc_text_color')}
        lisibilite="texte"
        fondLisibilite={surfaceSommaire}
      />
    ),
    sommaireAccent: (
      <ReglageCouleur
        libelle="Icônes et surbrillance du sommaire"
        valeur={theme.toc_accent_color}
        defaut={sommaire.accent}
        onChange={(v) => setTheme((prev) => ({ ...prev, toc_accent_color: v }))}
        onRetablir={() => retirer('toc_accent_color')}
        lisibilite="composant"
        fondLisibilite={surfaceSommaire}
      />
    ),
  }

  return (
    <>
      <ApercuCouleurs theme={theme} />

      {sectionsRendues().map((section) => (
        <AdminCard
          key={section.id}
          titre={section.titre}
          icone={section.icone}
          modifieLe={updatedAt}
          description={section.phrase}
        >
          <div className="divide-y divide-black/10">
            {section.reglages
              .filter((id) => !REGLAGES_ORBE.has(id) || chargement.style === 'orbe')
              .map((id) => {
                const { titre, aide } = REGLAGES_COULEURS[id]
                return (
                  // `scroll-margin-top` sur le bloc ET ses descendants : le navigateur lit celui de
                  // l'élément qui reçoit le focus, jamais celui de son parent (AC7, WCAG 2.4.11).
                  <div
                    key={id}
                    data-reglage={id}
                    className="space-y-3 py-4 first:pt-0 last:pb-0 md:scroll-mt-[180px] md:[&_*]:scroll-mt-[180px]"
                  >
                    <div>
                      <h3 id={idTitre(id)} className="text-sm font-semibold text-(--admin-text)">
                        {titre}
                      </h3>
                      <p className="text-xs text-(--admin-text-muted) mt-0.5">{aide}</p>
                    </div>
                    {corps[id]}
                  </div>
                )
              })}
          </div>
        </AdminCard>
      ))}

      {/* Story backlog-admin-13a (AC2) : la barre remplace le bouton et le toast de l'écran. */}
      <SaveBar draft={draft} previewDisponible={previewDisponible} />
    </>
  )
}

/**
 * Story `backlog-arbre-couleurs-7` : les couleurs fixées et les aperçus de l'arbre lisent le MÊME
 * arbre, chargé une fois (`useArbreObservatoire`) ; le groupe qu'on s'apprête à fixer devient celui
 * de l'aperçu « À l'intérieur de » (D7-7).
 */
function ArbreCouleursFixeesEtApercus({
  ramp,
  reglages,
  epingles,
  onChanger,
  onRetirerTout,
  onVoirSurLaPage,
}: {
  ramp: string[]
  reglages: ReglagesArbre
  epingles: EpingleArbre[] | undefined
  onChanger: (v: EpingleArbre[]) => void
  onRetirerTout: () => void
  onVoirSurLaPage?: (onglet: Window) => void
}) {
  const donnees = useArbreObservatoire()
  const [groupe, setGroupe] = useState<string | null>(null)
  return (
    <>
      <EpinglesArbre
        donnees={donnees}
        ramp={ramp}
        reglages={reglages}
        epingles={epingles}
        onChanger={onChanger}
        onRetirerTout={onRetirerTout}
        onChoisirGroupe={setGroupe}
      />
      <ApercuArbreCouleurs
        ramp={ramp}
        reglages={reglages}
        onVoirSurLaPage={onVoirSurLaPage}
        donnees={donnees}
        groupe={groupe}
        onChoisirGroupe={setGroupe}
      />
    </>
  )
}

/** Une tache de fond : son aperçu, puis sa couleur en mode manuel, ou son seul nom en automatique. */
function TacheDeFond({
  libelle,
  apercu,
  manuel,
  valeur,
  onChange,
}: {
  libelle: string
  apercu: string
  manuel: boolean
  valeur: string
  onChange: (v: string) => void
}) {
  return (
    <div className="flex items-center gap-3">
      <div className="w-10 h-10 rounded-lg border border-white/20 shrink-0" style={{ background: apercu }} />
      {manuel ? (
        <div className="flex flex-col gap-0.5">
          <label className="text-xs text-(--admin-text-muted)">
            {libelle}
            <input
              type="color"
              value={valeur}
              onChange={(e) => onChange(e.target.value)}
              className="block w-24 h-7 rounded cursor-pointer bg-transparent border border-white/20"
            />
          </label>
        </div>
      ) : (
        <span className="text-xs text-(--admin-text-muted)">{libelle}</span>
      )}
    </div>
  )
}
