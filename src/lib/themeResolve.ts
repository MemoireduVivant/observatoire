// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Noyau PUR de la clé `admin_config.theme` — story `backlog-admin-07-theme-anatomie`.
 *
 * Sans `pool`, sans import serveur (méta-patron 2, patron `betaFlags.ts`) : la page
 * `/admin/couleurs` (stories 17 et 21) l'importera depuis un Client Component. Le seul import de
 * `adminConfig.ts` est un `import type`, effacé à la compilation.
 *
 * Deux fonctions, et elles seules décident d'une couleur du thème :
 *   · `resolveTheme(stocke)`      : valeur STOCKÉE (ou `unknown` illisible) ⇒ thème complet ;
 *   · `resolveThemeVars(theme)`   : thème résolu ⇒ variables CSS posées sur `<html>`.
 * Lecteurs : `layout.tsx` (variables inline), la route du badge (image côté serveur),
 * `/api/site-info` (accent des exports PDF). Doc : `docs/admin-config/theme.md`.
 *
 * ⚠️ **Le deep-merge n'est pas naïf, et c'est tout l'objet de ce module.** Trois champs ont une
 * règle de repli DÉRIVÉE, qui n'est pas leur valeur dans `DEFAULT_THEME` :
 *   · `icon_color` absent ⇒ l'accent RÉSOLU (le défaut `#a76528` repeindrait les icônes d'un
 *     tenant qui n'a réglé que l'accent) ;
 *   · `background_auto === false` sans `background_ramp` ⇒ `#a76528` / `#22c55e` (le défaut
 *     `background_ramp` est une rampe de gris jamais rendue) ;
 *   · `primary_ramp` courte ⇒ `#4a7c59` et `#8fbc8f` pour les crans manquants (fusionner par
 *     index avec la rampe par défaut donnerait `#3d6b20`).
 * Aucune de ces trois régressions ne casse quoi que ce soit de visible : chacune repeint une
 * instance avec la couleur du produit. La preuve est l'oracle figé de `themeResolve.test.ts`.
 *
 * Repli (méta-patron 4) : **statu quo**, le rendu d'avant la story. Ne lève jamais. Une couleur
 * invalide retombe sur la règle de SON champ, jamais sur le défaut de toute la section.
 */
import type { AdminConfig } from './adminConfig'
import { compositeOver, contrastRatio, getContrastTextColor, relativeLuminance } from '@/utils/colors'
import { hexToOklch, oklchToHex, clampChromaToGamut } from '@/utils/oklch'
import {
  ETAT_ORBE_DEFAUT,
  IDS_ETATS_ORBE,
  STYLES_CHARGEMENT,
  TAILLE_ORBE_FICHE,
  TEINTES_CHARGEMENT,
  type EtatOrbe,
  type StyleChargement,
  type TeinteChargement,
} from './chargement/etatsOrbe'
import {
  LARGEUR_ARBRE_DEFAUT,
  LARGEURS_ARBRE,
  MODES_ARBRE,
  TIRAGE_ARBRE,
  type EpingleArbre,
  type LargeurArbre,
  type ModeArbre,
} from './especes/reglagesArbre'

/** Forme STOCKÉE de la clé (celle que l'écran admin écrit et que `getAdminConfig` sert). */
export type ThemeStocke = AdminConfig['theme']

/** Choix du texte posé sur l'accent (story backlog-admin-29). */
export type ChoixTexteSurAccent = NonNullable<ThemeStocke['on_accent_text']>

const CHOIX_TEXTE_SUR_ACCENT: readonly ChoixTexteSurAccent[] = ['auto', 'white', 'dark']

/**
 * Couleur LISIBLE à la lecture : `#rrggbb`, et aussi le hex court `#rgb`. ⚠️ Plus large que le
 * schéma d'écriture (`#rrggbb` seul) à dessein : une instance seedée en `psql` peut servir `#abc`
 * (cf. `hexToRgb`, `src/utils/colors.ts`), le navigateur l'accepte et l'ancien layout le posait tel
 * quel. Le refuser ici remplacerait toute la rampe du tenant par le défaut, sans un mot.
 */
const HEX = /^#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/

/** Longueur imposée de `chart_ramp` (décision S2-D1 : les 7 couleurs sont la seule source). */
export const LONGUEUR_CHART_RAMP = 7

/**
 * Défaut de la clé, déclaré UNE fois. `DEFAULT_ADMIN_CONFIG.theme` est CET objet (même référence,
 * garde dans le test). ⚠️ `chart_ramp` est byte-identique à `DEFAULT_RAMP`
 * (`src/hooks/useChartRamp.ts`, garde `useChartRamp.test.ts`).
 */
export const DEFAULT_THEME: ThemeStocke = {
  primary_ramp: ['#2d5016', '#3d6b20', '#4a7c59', '#6b9e6b', '#8fbc8f'],
  background_ramp: ['#f3f4f6', '#e5e7eb', '#d1d5db'],
  // ⚠️ Byte-identique à DEFAULT_RAMP (src/hooks/useChartRamp.ts) — parité SSR↔admin, garde-fou
  // useChartRamp.test.ts. Rampe NATURE vive (story backlog-especes-repr-polish, Commit 1) ; reste
  // souverainement overridable par un tenant via admin_config['theme.chart_ramp'].
  chart_ramp: ['#1a7a43', '#12a074', '#1f8fb0', '#8a4f9c', '#c9512a', '#d99514', '#6ba32b'],
  background_auto: true,
  accent_color: '#a76528', // Brun doré assombri (WCAG AA ≥ 4.5:1 sur blanc) — contraste chaud pour les dégradés de titres
  polygon_color_light: '#2d5016',
  polygon_color_dark: '#ffffff',
  icon_color: '#a76528', // Couleur des icônes UI et titres de cards (WCAG AA ≥ 4.5:1)
}

/**
 * Les champs du type stocké, en valeur d'exécution : la garde de parité avec `themeSchema` (AC10)
 * en a besoin, le type seul ne se lit pas au runtime. `satisfies` interdit d'en oublier un.
 */
export const CHAMPS_THEME = {
  primary_ramp: true,
  background_ramp: true,
  chart_ramp: true,
  background_auto: true,
  accent_color: true,
  polygon_color_light: true,
  polygon_color_dark: true,
  icon_color: true,
  stat_inactive_color: true,
  spinner_color: true,
  spinner_style: true,
  spinner_orbe_etat: true,
  spinner_teinte: true,
  spinner_orbe_taille_fiche: true,
  field_border_color: true,
  muted_text_color: true,
  on_accent_text: true,
  toc_text_color: true,
  toc_accent_color: true,
  arbre_mode: true,
  arbre_tirage: true,
  arbre_largeur: true,
  arbre_epingles: true,
} as const satisfies Record<keyof ThemeStocke, true>

/** Replis des règles DÉRIVÉES : le rendu d'avant la story, à l'octet. */
const REPLI = {
  primaire: '#2d5016',
  primaireClaire: '#4a7c59',
  primaireFin: '#8fbc8f',
  milieu: '#4a7c59',
  accent: '#a76528',
  fondDebut: '#a76528',
  fondFin: '#22c55e',
} as const

/** Surface de référence de l'encre (story 08) : le fond des cards, comme `adminContrasteGris`. */
export const SURFACE_PAR_DEFAUT = '#f7f7f6'

export interface ThemeResolu {
  primary_ramp: string[]
  /** Exactement `LONGUEUR_CHART_RAMP` couleurs. */
  chart_ramp: string[]
  background_auto: boolean
  /** `null` ⇒ jamais réglée (ou illisible) : les replis du fond s'appliquent en mode manuel. */
  background_ramp: string[] | null
  accent_color: string
  icon_color: string
  polygon_color_light: string
  polygon_color_dark: string
  /** `null` ⇒ non réglée : aucune variable émise, le défaut de `@theme` s'applique (story 20). */
  stat_inactive_color: string | null
  /** `null` ⇒ non réglée : aucune variable émise, l'ambre de `@theme` s'applique (story 18). */
  spinner_color: string | null
  /** Forme des chargements (story backlog-chargement-orbes) : `'roue'` pour un champ absent ou hors liste. */
  spinner_style: StyleChargement
  /** Animation de l'orbe : la première de `ETATS_ORBE` pour un champ absent ou hors liste. */
  spinner_orbe_etat: EtatOrbe
  /** Couleurs des chargements : `'unie'` pour un champ absent ou hors liste. */
  spinner_teinte: TeinteChargement
  /** Taille de l'orbe des fiches en px : 160 pour un champ absent, hors bornes ou non entier. */
  spinner_orbe_taille_fiche: number
  /** `null` ⇒ non réglée : aucune variable émise, le doré de `@theme` s'applique (story 19). */
  field_border_color: string | null
  /** `null` ⇒ non réglée : aucune variable émise, le gris 400 de `@theme` s'applique (story 34). */
  muted_text_color: string | null
  /** Texte posé sur l'accent (story 29) : `'auto'` pour un champ absent ou illisible. */
  on_accent_text: ChoixTexteSurAccent
  /** `null` ⇒ non réglé : aucune variable émise, l'encre primaire du site s'applique (sommaire 3b). */
  toc_text_color: string | null
  /** `null` ⇒ non réglé : aucune variable émise, l'encre d'accent du site s'applique (sommaire 3b). */
  toc_accent_color: string | null
  /** Couleurs de l'arbre du vivant (story backlog-arbre-couleurs-3) : `'classe'` pour un champ absent ou hors liste. */
  arbre_mode: ModeArbre
  /** Tirage de la répartition : 0 pour un champ absent, hors bornes ou non entier. */
  arbre_tirage: number
  /** Écart entre couleurs voisines : `'moyenne'` pour un champ absent ou hors liste. */
  arbre_largeur: LargeurArbre
  /**
   * Couleurs fixées de grands groupes (story backlog-arbre-couleurs-6) : entrée par entrée, une
   * entrée illisible tombe seule ; `[]` pour un champ absent ou illisible.
   */
  arbre_epingles: EpingleArbre[]
  /** Surface sur laquelle les encres (story 08) sont calculées. */
  surface: string
}

export interface OptionsTheme {
  /** Surface de calcul de l'encre (story 08). Défaut `SURFACE_PAR_DEFAUT`. */
  surface?: string
}

/**
 * Encres (story `backlog-admin-08-theme-encres-derivees`) : variables EN PLUS, jamais à la place
 * d'une couleur publique. Les deux encres sont lues par l'admin seul (texte, icônes, extrémités de
 * `.text-gradient`) ; les deux variables « on » (texte posé sur un aplat) servent aussi le site
 * public depuis la story 24, qui a ses propres encres (`VARIABLES_ENCRES_SITE`).
 */
export const VARIABLES_ENCRES = [
  '--color-accent-ink',
  '--color-primary-ink',
  '--color-on-accent',
  '--color-on-primary',
  '--color-on-degrade',
] as const

/**
 * Encres du SITE PUBLIC (story `backlog-admin-24-theme-encres-site-public`) : variables EN PLUS,
 * jamais à la place d'une couleur publique. Calculées sur le fond du `body` public
 * (`SURFACE_SITE_PUBLIC`) à `CIBLE_ENCRE_SITE` ; lues par le texte, les icônes et les dégradés de
 * texte du site. Le texte posé sur un aplat lit les variables « on » de `VARIABLES_ENCRES`.
 */
export const VARIABLES_ENCRES_SITE = [
  '--color-accent-ink-site',
  '--color-primary-ink-site',
  '--color-icon-ink-site',
] as const

/**
 * Texte posé sur `.bg-gradient-primary` (accent vers primaire) : celui des deux candidats de
 * `getContrastTextColor` dont le PIRE contraste, sur l'une ou l'autre extrémité, est le meilleur.
 */
function surDegrade(a: string, b: string): string {
  const pire = (t: string) => Math.min(contrastRatio(t, a), contrastRatio(t, b))
  return pire('#ffffff') >= pire('#1a1a1a') ? '#ffffff' : '#1a1a1a'
}

/** Variables qu'émet ce noyau aujourd'hui. */
export const VARIABLES_EMISES = [
  '--color-primary',
  '--color-primary-light',
  '--color-primary-end',
  '--color-accent',
  '--color-icon',
  '--color-bg-gradient-start',
  '--color-bg-gradient-end',
  '--color-chart-1',
  '--color-chart-2',
  '--color-chart-3',
  '--color-chart-4',
  '--color-chart-5',
  '--color-chart-6',
  '--color-chart-7',
  ...VARIABLES_ENCRES,
  ...VARIABLES_ENCRES_SITE,
] as const

/**
 * Variables RÉSERVÉES (AC7) : leur nom est définitif, leur calcul appartient à la story nommée.
 * La story propriétaire ajoute un calcul dans `resolveThemeVars` et déplace la ligne dans
 * `VARIABLES_EMISES` (ou `COULEURS_INTERFACE`), sans changer aucune signature. Les stories 08
 * (encres), 20, 18 et 19 (couleurs d'interface) l'ont fait : la liste est vide, le contrat reste
 * pour la prochaine variable dont le nom précède le calcul.
 */
export const VARIABLES_RESERVEES = [] as const satisfies readonly { variable: `--color-${string}`; story: string }[]

/**
 * **Couleurs d'interface** (lot des stories 20, 18, 19) : la table unique de leurs champs, de leurs
 * jetons et de leurs défauts. Une couleur d'interface n'est émise que si son champ est réglé ;
 * absente, rien n'est posé sur `<html>` et le défaut déclaré dans `@theme` (`globals.css`)
 * s'applique (garde de parité `themeDefautsCss.test.ts`). L'aperçu de la page Couleurs pose le
 * défaut lui-même pour un champ retiré du brouillon (`ApercuCouleurs.tsx`), sans quoi il hériterait
 * de la valeur enregistrée posée sur `<html>`.
 *
 * Deux défauts par ligne :
 *   · `defaut`    : la valeur déclarée dans `@theme`, telle quelle (hex ou `var(--color-…)` de la
 *                   palette Tailwind) ; c'est elle que l'aperçu pose sur la scène ;
 *   · `defautHex` : son équivalent hex, point de départ du sélecteur (`<input type="color">` ne sait
 *                   pas afficher `oklch`) et de la mesure de lisibilité. Jamais écrit ni émis. Pour
 *                   un `var(--color-amber-600)`, c'est la conversion de la valeur `oklch` de
 *                   `tailwindcss/theme.css` (garde `themeDefautsCss.test.ts`).
 *
 * Statistiques non affichées (story 20) : gris, pas dérivé du thème, convention de l'état inactif
 * (décision S2-D4) ; le libellé blanc y tient 4,83:1 (garde `themeCouleursInterface.test.ts`).
 * Couleur de chargement (story 18) : l'ambre des roues d'avant la story, à l'identique (Tailwind 4 ;
 * le `#d97706` souvent cité est la valeur de Tailwind 3).
 * Bordure des champs (story 19) : le doré clair des contours d'avant la story (ambre 200 de
 * Tailwind 4). La variable porte la couleur pleine ; chaque classe garde son alpha
 * (`border-field-border/50`), jamais l'inverse.
 * Texte secondaire (story 34) : le gris 400 des phrases d'aide, sources et crédits d'avant la
 * story, à l'identique (D1). Il tient 2,36:1 sur le fond du site : le badge de la page Couleurs le
 * dit, l'admin choisit (« avertir sans bloquer »).
 *
 * Troisième clé, `suit` (story backlog-sommaire-3a) : la variable émise dont le défaut est la
 * copie (`defaut === var(suit)`), ou `null` quand le défaut est une teinte fixe. Seuls les deux
 * jetons du sommaire suivent une encre ; leur `defautHex` est la sortie du noyau pour `suit` sur le
 * thème par défaut, point de départ du sélecteur au thème par défaut seulement (la page Couleurs
 * part de `couleursSommaire` du brouillon, le défaut vivant).
 *
 * **Jetons du sommaire** (stories backlog-sommaire-3a et 3b) : un rôle par seuil de lisibilité.
 *   · `--color-toc-text`   : tout texte du sommaire (libellés, titre, chiffre des pastilles), 4,5:1 ;
 *   · `--color-toc-accent` : icônes, barre de la ligne courante, contours, séparateur, anneau de
 *                            focus, fonds teintés, 3:1 (WCAG 1.4.11).
 * Défauts : les encres du site public, déclarés dans `@theme` en `var(suit)`. Lus par les seules
 * classes `.sommaire-*` de `globals.css`, jamais par un utilitaire Tailwind (repli opaque mesuré,
 * `theme.md`). La 3a les tenait dans une table sœur sans `champ` ; la 3b leur a donné leur champ.
 */
export const COULEURS_INTERFACE = [
  { champ: 'field_border_color', variable: '--color-field-border', defaut: 'var(--color-amber-200)', defautHex: '#fee685', suit: null },
  { champ: 'spinner_color', variable: '--color-spinner', defaut: 'var(--color-amber-600)', defautHex: '#e17100', suit: null },
  { champ: 'stat_inactive_color', variable: '--color-stat-inactive', defaut: '#6b7280', defautHex: '#6b7280', suit: null },
  { champ: 'muted_text_color', variable: '--color-muted-text', defaut: 'var(--color-gray-400)', defautHex: '#99a1af', suit: null },
  { champ: 'toc_text_color', variable: '--color-toc-text', defaut: 'var(--color-primary-ink-site)', defautHex: '#2d5016', suit: '--color-primary-ink-site' },
  { champ: 'toc_accent_color', variable: '--color-toc-accent', defaut: 'var(--color-accent-ink-site)', defautHex: '#a76528', suit: '--color-accent-ink-site' },
] as const satisfies readonly {
  champ: keyof ThemeStocke
  variable: `--color-${string}`
  defaut: string
  defautHex: string
  suit: VariableEmise | null
}[]

/**
 * Proportions des mélanges du sommaire, en pourcents, déclarées UNE fois (garde de parité avec
 * `globals.css`, `sommaireCouleursCompilation.test.ts`) :
 *   · `panneau`  : le dégradé de `.sidebar-overlay-solid` (accent et primaire mêlés de blanc).
 *                  Propriété de cette classe, partagée par d'autres surfaces : le sommaire la lit
 *                  pour mesurer, il ne la règle pas ;
 *   · `sommaire` : l'accent du sommaire sur transparent, au survol, sur la ligne courante (et au
 *                  survol de Fermer), pour le séparateur d'en-tête, et sous une pilule enfoncée
 *                  (story backlog-sommaire-12).
 */
export const MELANGE_SOMMAIRE = {
  panneau: { accent: 13, primaire: 10 },
  sommaire: { survol: 6, courante: 12, separateur: 30, pilule: 10 },
} as const

export type VariableEmise = (typeof VARIABLES_EMISES)[number]
export type VariableReservee = (typeof VARIABLES_RESERVEES)[number]['variable']
export type VariableInterface = (typeof COULEURS_INTERFACE)[number]['variable']
export type ThemeVar = VariableEmise | VariableReservee | VariableInterface

/**
 * Sortie de `resolveThemeVars` : toute variable émise est présente ; une couleur d'interface ne
 * l'est que si son champ est réglé, une réservée peut l'être.
 */
export type ThemeVars = Record<VariableEmise, string> &
  Partial<Record<VariableReservee | VariableInterface, string>>

// ─── Lecture tolérante, champ par champ ──────────────────────────────────────

const estHex = (v: unknown): v is string => typeof v === 'string' && HEX.test(v)

/** Une couleur lisible, ou `undefined` (le champ applique alors SA règle de repli). */
function couleur(v: unknown): string | undefined {
  return estHex(v) ? v : undefined
}

/** Un tableau non vide de couleurs lisibles, copié ; sinon `undefined`. */
function rampe(v: unknown): string[] | undefined {
  if (!Array.isArray(v) || v.length === 0 || !v.every(estHex)) return undefined
  return [...v]
}

/**
 * `chart_ramp` : les 7 premières si elles sont lisibles, sinon la rampe par défaut. C'est le
 * comportement de `useChartRamp` d'avant la story (il ne lisait que `--color-chart-1..7` et
 * n'adoptait la rampe que si les 7 étaient présentes), mais décidé ici, une fois.
 */
function rampeGraphique(v: unknown): string[] {
  if (Array.isArray(v) && v.length >= LONGUEUR_CHART_RAMP) {
    const sept = v.slice(0, LONGUEUR_CHART_RAMP)
    if (sept.every(estHex)) return sept
  }
  return [...DEFAULT_THEME.chart_ramp]
}

/** Taille de l'orbe des fiches : un entier dans les bornes, sinon le défaut (jamais ramené dans les bornes). */
function tailleOrbeFiche(v: unknown): number {
  const { min, max, defaut } = TAILLE_ORBE_FICHE
  return typeof v === 'number' && Number.isInteger(v) && v >= min && v <= max ? v : defaut
}

/** Tirage de l'arbre : un entier dans les bornes, sinon le défaut (même règle que `tailleOrbeFiche`). */
function tirageArbre(v: unknown): number {
  const { min, max, defaut } = TIRAGE_ARBRE
  return typeof v === 'number' && Number.isInteger(v) && v >= min && v <= max ? v : defaut
}

/**
 * Épingles de l'arbre (story backlog-arbre-couleurs-6, D6-1) : une entrée illisible tombe seule, les
 * autres restent ; un `cd_ref` en double garde sa première couleur. La couleur est lue en
 * majuscules comme en minuscules (une ligne écrite en SQL) et servie en minuscules. Aucun plafond
 * ici : il borne l'écriture, il ne retire rien à la lecture.
 */
const HEX6 = /^#[0-9a-fA-F]{6}$/

function epinglesArbre(v: unknown): EpingleArbre[] {
  if (!Array.isArray(v)) return []
  const vus = new Set<number>()
  const out: EpingleArbre[] = []
  for (const e of v) {
    if (typeof e !== 'object' || e === null) continue
    const { cd_ref, couleur } = e as Record<string, unknown>
    if (typeof cd_ref !== 'number' || !Number.isInteger(cd_ref) || cd_ref <= 0 || vus.has(cd_ref)) continue
    if (typeof couleur !== 'string' || !HEX6.test(couleur)) continue
    vus.add(cd_ref)
    out.push({ cd_ref, couleur: couleur.toLowerCase() })
  }
  return out
}

export function resolveTheme(stocke: unknown, options: OptionsTheme = {}): ThemeResolu {
  const s: Record<string, unknown> =
    typeof stocke === 'object' && stocke !== null && !Array.isArray(stocke)
      ? (stocke as Record<string, unknown>)
      : {}

  const accent = couleur(s.accent_color) ?? (DEFAULT_THEME.accent_color as string)
  // ⚠️ Règle dérivée : l'icône suit l'accent RÉSOLU quand elle n'est pas réglée.
  const icone = couleur(s.icon_color) ?? accent

  return {
    primary_ramp: rampe(s.primary_ramp) ?? [...DEFAULT_THEME.primary_ramp],
    chart_ramp: rampeGraphique(s.chart_ramp),
    background_auto: typeof s.background_auto === 'boolean' ? s.background_auto : DEFAULT_THEME.background_auto !== false,
    // ⚠️ Règle dérivée : JAMAIS de repli sur `DEFAULT_THEME.background_ramp` (gris jamais rendus).
    background_ramp: rampe(s.background_ramp) ?? null,
    accent_color: accent,
    icon_color: icone,
    polygon_color_light: couleur(s.polygon_color_light) ?? (DEFAULT_THEME.polygon_color_light as string),
    polygon_color_dark: couleur(s.polygon_color_dark) ?? (DEFAULT_THEME.polygon_color_dark as string),
    stat_inactive_color: couleur(s.stat_inactive_color) ?? null,
    spinner_color: couleur(s.spinner_color) ?? null,
    // Story backlog-chargement-orbes (AC6) : seule une valeur de la liste est servie, jamais une
    // chaîne écrite en SQL hors liste (la librairie planterait ou rendrait autre chose).
    spinner_style: STYLES_CHARGEMENT.find((v) => v === s.spinner_style) ?? STYLES_CHARGEMENT[0],
    spinner_orbe_etat: IDS_ETATS_ORBE.find((v) => v === s.spinner_orbe_etat) ?? ETAT_ORBE_DEFAUT,
    spinner_teinte: TEINTES_CHARGEMENT.find((v) => v === s.spinner_teinte) ?? TEINTES_CHARGEMENT[0],
    spinner_orbe_taille_fiche: tailleOrbeFiche(s.spinner_orbe_taille_fiche),
    field_border_color: couleur(s.field_border_color) ?? null,
    muted_text_color: couleur(s.muted_text_color) ?? null,
    on_accent_text: CHOIX_TEXTE_SUR_ACCENT.find((c) => c === s.on_accent_text) ?? 'auto',
    toc_text_color: couleur(s.toc_text_color) ?? null,
    toc_accent_color: couleur(s.toc_accent_color) ?? null,
    arbre_mode: MODES_ARBRE.find((v) => v === s.arbre_mode) ?? MODES_ARBRE[0],
    arbre_tirage: tirageArbre(s.arbre_tirage),
    arbre_largeur: LARGEURS_ARBRE.find((v) => v === s.arbre_largeur) ?? LARGEUR_ARBRE_DEFAUT,
    arbre_epingles: epinglesArbre(s.arbre_epingles),
    surface: couleur(options.surface) ?? SURFACE_PAR_DEFAUT,
  }
}

// ─── Encres (story 08) ───────────────────────────────────────────────────────

/**
 * Cible des encres : 4,5:1, le seuil le plus exigeant de leurs usages. Une seule encre par couleur
 * sert le texte, les icônes et le dégradé ; les `h2` de l'admin (16 et 18 px gras) ne sont pas du
 * « large text » WCAG (18,66 px gras au minimum), ils exigent 4,5:1. Les icônes et les `h1`
 * (3:1, WCAG 1.4.11) sont couverts par la même encre.
 */
export const CIBLE_ENCRE = 4.5

/**
 * Surface de référence du SITE PUBLIC (story 24) : le fond du `body` (`globals.css`). Les taches
 * de fond (floutées de 100 à 150 px, repoussées dans les coins) et le verre des cartes (plus clair)
 * sont exclus, tranché le 2026-10-05 sur mesures.
 */
export const SURFACE_SITE_PUBLIC = '#f3f4f6'

/**
 * Cible des encres du site : 3:1 (grand texte, icônes et composants, WCAG 1.4.3 et 1.4.11). L'accent
 * par défaut y fait 4,21:1 : aucune instance au thème par défaut ne bouge. Le petit texte en accent
 * n'est donc pas garanti à 4,5:1 : écart assumé (cadrage de la story 24).
 */
export const CIBLE_ENCRE_SITE = 3

/** 32 pas sur `[0 ; 1]` en clarté OKLCH : très en dessous d'un octet sRGB. */
const ENCRE_ITERATIONS = 32

/**
 * `#rgb` ou `#rrggbb` ⇒ `#rrggbb` minuscule ; illisible ⇒ `#000000` (jamais d'exception). Exporté pour
 * le réglage de chargement (`chargement/reglage.ts`), dont l'orbe n'accepte que des hex.
 */
export function hex6(v: string): string {
  const court = /^#([0-9a-f])([0-9a-f])([0-9a-f])$/i.exec(v)
  if (court) return `#${court[1]}${court[1]}${court[2]}${court[2]}${court[3]}${court[3]}`.toLowerCase()
  return /^#[0-9a-f]{6}$/i.test(v) ? v.toLowerCase() : '#000000'
}

/**
 * Les deux textes posés sur un aplat, ceux que `getContrastTextColor` connaît déjà (story 29, D1) :
 * aucune troisième encre n'entre dans le système.
 */
export const TEXTE_SUR_ACCENT = { white: '#ffffff', dark: '#1a1a1a' } as const

/**
 * Texte posé sur l'accent (story `backlog-admin-29-texte-sur-accent`) : la SEULE fonction qui en
 * décide, pour `--color-on-accent` et pour le badge de la page Couleurs. `auto` rend le plus
 * lisible des deux (le rendu d'avant la story) ; `white` et `dark` forcent l'encre choisie, même
 * peu lisible (D4 : la page avertit, le gestionnaire décide). Ne lève jamais.
 */
export function texteSurAccent(accent: string, choix: ChoixTexteSurAccent): '#ffffff' | '#1a1a1a' {
  if (choix === 'white') return TEXTE_SUR_ACCENT.white
  if (choix === 'dark') return TEXTE_SUR_ACCENT.dark
  return getContrastTextColor(hex6(accent)) === TEXTE_SUR_ACCENT.white ? TEXTE_SUR_ACCENT.white : TEXTE_SUR_ACCENT.dark
}

/**
 * **Encre** de `couleur` sur `surface` : la couleur elle-même si elle atteint déjà `cible`, sinon
 * la même teinte assombrie jusqu'au PREMIER ratio ≥ `cible`.
 *
 * Assombrie en OKLCH, teinte constante, chroma ramenée dans le gamut à chaque clarté
 * (`clampChromaToGamut`, jamais un clip de canal qui déplacerait la teinte), par dichotomie sur
 * la clarté entre le noir (qui passe) et la couleur de départ (qui échoue). Le prédicat est
 * évalué sur l'hex ARRONDI : la sortie tient la cible telle qu'elle sera peinte.
 *
 * Termine toujours, sortie `#rrggbb`. Best effort : si même le noir n'atteint pas la cible (surface
 * sombre, cible au-delà de 21:1), rend le noir. Le sens est « assombrir » : les deux surfaces de
 * référence, l'admin (`#f7f7f6`) et le site public (`#f3f4f6`, story 24), sont claires.
 *
 * Pourquoi en JS et pas en CSS : `oklch(from …)` ne sait pas viser un ratio, et `contrast-color()`
 * n'est pas assez pris en charge (décision S4-1). Aucune seconde implémentation de la luminance :
 * `contrastRatio` est la seule.
 */
export function inkFor(couleur: string, surface: string, cible: number): string {
  const depart = hex6(couleur)
  const fond = hex6(surface)
  if (contrastRatio(depart, fond) >= cible) return depart

  const { l, c, h } = hexToOklch(depart)
  const teinte = (lum: number) => oklchToHex(lum, clampChromaToGamut(lum, c, h), h)
  const tient = (lum: number) => contrastRatio(teinte(lum), fond) >= cible

  if (!tient(0)) return teinte(0)
  let bas = 0 // tient
  let haut = l // échoue
  for (let i = 0; i < ENCRE_ITERATIONS; i++) {
    const milieu = (bas + haut) / 2
    if (tient(milieu)) bas = milieu
    else haut = milieu
  }
  return teinte(bas)
}

/**
 * Variables CSS du thème. Formules identiques, à l'octet, à celles qu'avait `layout.tsx`.
 * En mode auto, les taches de fond reprennent l'accent (tache chaude) et une teinte médiane de la
 * rampe primaire (tache froide) ; en mode manuel, les deux premières couleurs de `background_ramp`.
 */
export function resolveThemeVars(theme: ThemeResolu): ThemeVars {
  const ramp = theme.primary_ramp
  const milieu = ramp[Math.floor((ramp.length - 1) / 2)] || ramp[0] || REPLI.milieu
  const fond = theme.background_ramp ?? []
  const bgStart = theme.background_auto ? theme.accent_color : fond[0] || REPLI.fondDebut
  const bgEnd = theme.background_auto ? milieu : fond[1] || REPLI.fondFin
  const primaire = ramp[0] || REPLI.primaire
  const accent = theme.accent_color || REPLI.accent

  return {
    '--color-primary': primaire,
    '--color-primary-light': ramp[1] || REPLI.primaireClaire,
    '--color-primary-end': ramp[ramp.length - 1] || REPLI.primaireFin,
    '--color-accent': accent,
    '--color-icon': theme.icon_color,
    '--color-bg-gradient-start': bgStart,
    '--color-bg-gradient-end': bgEnd,
    '--color-chart-1': theme.chart_ramp[0],
    '--color-chart-2': theme.chart_ramp[1],
    '--color-chart-3': theme.chart_ramp[2],
    '--color-chart-4': theme.chart_ramp[3],
    '--color-chart-5': theme.chart_ramp[4],
    '--color-chart-6': theme.chart_ramp[5],
    '--color-chart-7': theme.chart_ramp[6],
    // Story 08 : variables EN PLUS, les couleurs brutes ci-dessus ne bougent pas (AC9).
    '--color-accent-ink': inkFor(accent, theme.surface, CIBLE_ENCRE),
    '--color-primary-ink': inkFor(primaire, theme.surface, CIBLE_ENCRE),
    '--color-on-accent': texteSurAccent(accent, theme.on_accent_text),
    '--color-on-primary': getContrastTextColor(hex6(primaire)),
    '--color-on-degrade': surDegrade(hex6(accent), hex6(primaire)),
    // Story 24 : encres du site public, EN PLUS elles aussi.
    '--color-accent-ink-site': inkFor(accent, SURFACE_SITE_PUBLIC, CIBLE_ENCRE_SITE),
    '--color-primary-ink-site': inkFor(primaire, SURFACE_SITE_PUBLIC, CIBLE_ENCRE_SITE),
    '--color-icon-ink-site': inkFor(theme.icon_color, SURFACE_SITE_PUBLIC, CIBLE_ENCRE_SITE),
    // Stories 20, 18, 19, 34 et sommaire 3b : couleurs d'interface, émises seulement si réglées (sinon
    // le défaut de `@theme`). Jamais l'accent pour la roue : `FicheRefetchIndicator` garde, lui, l'accent.
    ...(theme.stat_inactive_color !== null && { '--color-stat-inactive': theme.stat_inactive_color }),
    ...(theme.spinner_color !== null && { '--color-spinner': theme.spinner_color }),
    ...(theme.field_border_color !== null && { '--color-field-border': theme.field_border_color }),
    ...(theme.muted_text_color !== null && { '--color-muted-text': theme.muted_text_color }),
    ...(theme.toc_text_color !== null && { '--color-toc-text': theme.toc_text_color }),
    ...(theme.toc_accent_color !== null && { '--color-toc-accent': theme.toc_accent_color }),
  }
}

// ─── Lisibilité (story 20, réutilisée par la story 21) ───────────────────────

/** Seuil de lisibilité d'un texte courant (WCAG 2.1 AA). */
export const SEUIL_LISIBILITE = 4.5

/** Seuil d'un composant d'interface ou d'une icône (WCAG 2.1, 1.4.11) : badges de la story 21. */
export const SEUIL_COMPOSANT = 3

export interface Lisibilite {
  /** Ratio WCAG 2.1, dans `[1, 21]`. */
  ratio: number
  /** `ratio >= seuil`. */
  lisible: boolean
}

/**
 * Lisibilité de `texte` posé sur `fond`. Le ratio est celui de `contrastRatio`, la seule
 * implémentation du dépôt (aucune copie à la page Couleurs). Ne lève jamais : une couleur
 * illisible est lue comme le noir (`hex6`).
 */
export function mesurerLisibilite(texte: string, fond: string, seuil: number = SEUIL_LISIBILITE): Lisibilite {
  const ratio = contrastRatio(hex6(texte), hex6(fond))
  return { ratio, lisible: ratio >= seuil }
}

// ─── Sommaire (stories backlog-sommaire-3a et 3b) ────────────────────────────

/** Points d'échantillonnage du dégradé du panneau, extrémités comprises. */
const ECHANTILLONS_PANNEAU = 21

/** L'encre que suit le défaut d'un jeton du sommaire (`suit` de sa ligne de `COULEURS_INTERFACE`). */
const suitSommaire = (champ: 'toc_text_color' | 'toc_accent_color'): VariableEmise =>
  COULEURS_INTERFACE.find((c) => c.champ === champ)!.suit!

/**
 * Couleurs du sommaire telles que le site les peindra : le champ réglé, sinon la valeur que le
 * noyau calcule pour `suit` (le défaut de `@theme`, `var(suit)`, résolu sur les encres du thème).
 * Sur le brouillon de la page Couleurs, c'est le défaut VIVANT du sélecteur : il suit l'accent et
 * le primaire en cours de réglage.
 */
export function couleursSommaire(theme: ThemeResolu): { texte: string; accent: string } {
  const vars = resolveThemeVars(theme)
  return {
    texte: hex6(theme.toc_text_color ?? vars[suitSommaire('toc_text_color')]),
    accent: hex6(theme.toc_accent_color ?? vars[suitSommaire('toc_accent_color')]),
  }
}

/**
 * Toutes les surfaces sur lesquelles le sommaire pose son texte et son accent : le dégradé de
 * `.sidebar-overlay-solid` échantillonné (la luminance d'un dégradé n'est pas monotone quand ses
 * canaux varient en sens opposés), seul puis recouvert de l'accent du sommaire au survol et sur la
 * ligne courante. `color-mix(in srgb, X p%, white)` vaut `compositeOver(X, blanc, p/100)`, et un
 * dégradé de couleurs opaques s'interpole en sRGB, comme `compositeOver`.
 */
export function surfacesSommaire(theme: ThemeResolu): string[] {
  const vars = resolveThemeVars(theme)
  const { panneau, sommaire } = MELANGE_SOMMAIRE
  const debut = compositeOver(hex6(vars['--color-accent']), '#ffffff', panneau.accent / 100)
  const fin = compositeOver(hex6(vars['--color-primary']), '#ffffff', panneau.primaire / 100)
  const accent = couleursSommaire(theme).accent
  const degrade = Array.from({ length: ECHANTILLONS_PANNEAU }, (_, i) =>
    compositeOver(fin, debut, i / (ECHANTILLONS_PANNEAU - 1)),
  )
  return [
    ...degrade,
    ...degrade.map((s) => compositeOver(accent, s, sommaire.survol / 100)),
    ...degrade.map((s) => compositeOver(accent, s, sommaire.courante / 100)),
    // Le cumul le plus sombre (story backlog-sommaire-12) : une pilule enfoncée posée sur une ligne courante.
    ...degrade.map((s) => compositeOver(accent, compositeOver(accent, s, sommaire.courante / 100), sommaire.pilule / 100)),
  ]
}

/** La surface du sommaire de plus faible luminance : celle où le contraste d'une encre sombre est le pire. */
export function pireSurfaceSommaire(theme: ThemeResolu): string {
  return surfacesSommaire(theme).reduce((pire, s) => (relativeLuminance(s) < relativeLuminance(pire) ? s : pire))
}

/**
 * Ratio à afficher : « 3,1:1 », une décimale, virgule française. Tronqué, jamais arrondi vers le
 * haut : 4,46 s'afficherait « 4,5:1 » sous un message « il faut au moins 4,5:1 ».
 */
export function formaterRatio(ratio: number): string {
  const tronque = Math.floor(ratio * 10) / 10
  return `${tronque.toLocaleString('fr-FR', { maximumFractionDigits: 1 })}:1`
}
