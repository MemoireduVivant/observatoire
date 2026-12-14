// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

import { z } from 'zod'
import { ADMIN_ICON_NAMES } from './adminIconWhitelist'
import { LOGO_MARGE_BORNES, LOGO_SCALE_MAX, LOGO_SCALE_MIN, type LogoSlot } from './logoSizing'
import { ANNEE_DEBUT_MAX, ANNEE_DEBUT_MIN } from './anneeDebut'
import { LONGUEUR_MAX_LIBELLE_CREDIT, MAX_CREDITS_FOND, hrefCreditValide } from './carte/creditsCarte'
// Résolveur de capability UNIQUE (story 16-4, AC3) — point de vérité partagé writer
// + rendu admin. Module pur client-safe (zéro `db`/`pg`), aucun cycle avec adminSchemas.
import { DISPONIBILITES, availableContextsForKey } from './visu/toggleableVisu'
import type { FicheContext } from './fiches/types'
import { clampDonneesVolumineusesThreshold } from './ficheThresholds'
import { SENS_RANG_SEUIL, TAXON_RANGS_SUPRA } from './taxonRang'
import { CHOROPLETH_DIMS } from './choroplethTaxo'
import { IDS_ETATS_ORBE, STYLES_CHARGEMENT, TAILLE_ORBE_FICHE, TEINTES_CHARGEMENT } from './chargement/etatsOrbe'
import { COULEUR_EPINGLE_RE, EPINGLES_ARBRE_MAX, LARGEURS_ARBRE, MODES_ARBRE, TIRAGE_ARBRE } from './especes/reglagesArbre'
// Catalogue de rampes — source UNIQUE des ids valides pour `layers_config.ramps.allowed`.
// Module PUR (aucun `d3-*` dans son graphe, ADR-02) : l'importer ici n'alourdit rien.
import { RAMP_LIBRARY } from './choropleth/rampLibrary'
// Noyau PUR (imports TYPE-ONLY seuls) : l'importer ici n'alourdit rien.
import { FICHE_BOUTON_IDS } from './shareConfig'
// Registre des blocs composables du panneau « Couches » — source UNIQUE des ids valides pour
// `layers_config.blocks`. Noyau PUR (aucun `pool`), déjà consommé par la sidebar publique.
import { LAYER_BLOCK_IDS } from './layersConfig'
import { CHOIX_RELIEF } from './terrainSource'
// Analyses stylables de la carte choroplèthe (story backlog-admin-05), DÉRIVÉES des rampes par
// défaut, jamais recopiées. Noyau PUR (aucun `pool`, aucun `lucide-react`).
import { ANALYSES_STYLABLES, N_COULEURS_MAX_STOCKEES } from './choroplethStyle'
import { estFacteurContour } from './polygonOutline'
// Bornes DURES du plafond de zoom (story 26-15) — source UNIQUE, partagée par le schéma
// d'écriture (ici, fail-loud) et le résolveur de lecture (`resolveMaxZoom`, fail-open).
// Noyau PUR (aucun `pool`, aucun React) : l'importer ici n'alourdit rien.
import { MAX_ZOOM_CEILING, MAX_ZOOM_FLOOR, MIN_ZOOM_CHOICES } from './especes/zoomLimits'
import { FILTRAGE_CHOICES } from './especes/arbreFiltre'
// Règle de forme UNIQUE des origines autorisées à encadrer `/embed/*` (noyau PUR, aucun `pool`).
import { EMBED_MAX_ENTREES, EMBED_MAX_LONGUEUR, ORIGINE_AUTORISEE } from './embed/embedConfigCore'
// Noyau PUR (aucun `pool`) : l'importer ici n'alourdit rien.
import { FORME_TYPE_ZONE, SEUIL_EMPRISE_MAX_EXCEPTIONS, exceptionsEnConflit } from './seuilEmpriseCore'
// Noyau PUR (aucun `pool`) : l'importer ici n'alourdit rien.
import { ZONES_AFFICHEES_MODES } from './zonesAffichees'
import { N_RACCOURCI_MAX, N_RACCOURCI_MIN } from './especes/raccourcisParametres'
// Surfaces et positions du bandeau de chiffres clés — source UNIQUE, partagée par le schéma
// d'écriture (ici, fail-loud 422) et le résolveur de lecture (`resolveKpiPlacement`,
// fail-open `'flux'`). Noyau PUR (aucun `pool`) : l'importer ici n'alourdit rien.
import { KPI_PLACEMENTS, KPI_SURFACES } from './kpiPlacement'
import { SIGNAUX_DIFFUSION } from './diffusionAffichageCore'
// Forme d'une clé de Liste rouge (story `backlog-statuts-s6`) — source UNIQUE, partagée par
// le schéma d'écriture (ici) et le résolveur de lecture (`resolveStatutsConfig`). Noyau PUR.
import { estCleListeLr } from './statutsNomenclature'
import { CLE_STAT_COLONNES_LR, MAX_COLONNES_LR, normaliserCleColonneLr } from './colonnesLr'
import { CATEGORIES_LR_REGLABLES } from './statutsConfig'
// Story `backlog-sommaire-4-contrat-layout-config` : énumérations, bornes et catalogue de
// `layout_config`, source UNIQUE partagée avec le résolveur. Noyau PUR (aucun `pool`) ; il
// n'importe pas ce fichier, donc aucun cycle.
import {
  COULEURS_SECTION,
  DISPOSITIONS,
  FORME_ID_SECTION,
  LONGUEUR_MAX_DESCRIPTION_SECTION,
  LONGUEUR_MAX_TITRE_SECTION,
  MAX_BLOCS_PAR_MONDE,
  MAX_SECTIONS_PAR_MONDE,
  ORDRES,
  POSITIONS_BOUTON,
  SECTIONS_OUVERTES,
  TITRES,
  catalogueDuMonde,
  cleTitreSection,
  messagePointeurAbsent,
} from './layoutConfig'
import type { Monde } from './appModeCore'

// ─── Schémas Zod alignés sur l'interface AdminConfig ─────────────────────────
// Chaque schéma correspond exactement à un type dans AdminConfig (adminConfig.ts).
// Ces schémas sont utilisés par saveAdminSection pour valider les données
// avant toute écriture en base.

// ─── Primitives sécurisées ───────────────────────────────────────────────────

// Couleur hex 6-chars ; rampes admin toutes soumises à ce format
const hexColor = z.string().regex(/^#[0-9a-fA-F]{6}$/, {
  message: 'Couleur hex attendue au format #RRGGBB',
})

// URL publique http(s) uniquement (pas de javascript: / data: / file:)
const safeHttpUrl = z
  .string()
  .max(2048)
  .refine(
    (u) => {
      try {
        const proto = new URL(u).protocol
        return proto === 'http:' || proto === 'https:'
      } catch {
        return false
      }
    },
    { message: 'URL http/https attendue' }
  )

// Champ image : base64 strict (whitelist MIME) OU URL http(s) OU chemin relatif `/…`.
// Taille max côté schéma = 3.5 Mo string (≈2.6 Mo binaire) pour éviter DoS mémoire.
const MAX_IMAGE_STRING_BYTES = 3_500_000
const IMAGE_VALUE_RE =
  /^(data:image\/(png|jpeg|webp|svg\+xml|x-icon|vnd\.microsoft\.icon);base64,[A-Za-z0-9+/=]+|https?:\/\/[^\s]+|\/[^\s]*)$/

// Refine : si la valeur commence par http(s), elle doit parser comme URL valide http/https.
// Complète IMAGE_VALUE_RE qui n'impose que l'absence d'espaces après le schéma.
const imageUrlRefine = (v: string) => {
  if (!/^https?:\/\//.test(v)) return true
  try {
    const u = new URL(v)
    return u.protocol === 'http:' || u.protocol === 'https:'
  } catch {
    return false
  }
}

const imageValue = z
  .string()
  .max(MAX_IMAGE_STRING_BYTES, {
    message: `Image trop volumineuse (> ${MAX_IMAGE_STRING_BYTES} caractères)`,
  })
  .regex(IMAGE_VALUE_RE, {
    message: 'Format attendu : data:image/…;base64,… ou URL http(s) ou chemin relatif /…',
  })
  .refine(imageUrlRefine, { message: 'URL http/https invalide' })

const imageValueOptional = z
  .string()
  .max(MAX_IMAGE_STRING_BYTES)
  .regex(IMAGE_VALUE_RE)
  .refine(imageUrlRefine, { message: 'URL http/https invalide' })
  .or(z.literal(''))
  .optional()

// Champ image pouvant être vide (favicon, og_image non encore configurés)
const imageValueOrEmpty = z
  .union([
    z.literal(''),
    z
      .string()
      .max(MAX_IMAGE_STRING_BYTES)
      .regex(IMAGE_VALUE_RE, {
        message: 'Format attendu : data:image/…;base64,… ou URL http(s) ou chemin relatif /…',
      })
      .refine(imageUrlRefine, { message: 'URL http/https invalide' }),
  ])
  .optional()

// ─── Schémas de sections ─────────────────────────────────────────────────────

// Clé `theme` — story `backlog-admin-07-theme-anatomie`. Lue par le noyau pur `themeResolve.ts`
// (seul juge du rendu), doc `docs/admin-config/theme.md`. ⚠️ Pas `.strict()` : un champ que le type
// stocké déclare et que ce schéma ignore est RETIRÉ EN SILENCE ; garde de parité `themeSchema.test.ts`.
export const themeSchema = z.object({
  primary_ramp: z.array(hexColor).min(1).max(12),
  background_ramp: z.array(hexColor).min(1).max(12).optional(),
  // Décision S2-D1 : exactement 7 couleurs, la seule source de vérité de la rampe des graphiques.
  // Durci après relevé en lecture seule du parc le 2026-10-03 (4 bases : 7 ou aucune ligne).
  chart_ramp: z.array(hexColor).length(7).optional(),
  background_auto: z.boolean().optional(),
  accent_color: hexColor.optional(),
  polygon_color_light: hexColor.optional(),
  polygon_color_dark: hexColor.optional(),
  icon_color: hexColor.optional(),
  // Story backlog-admin-20 : fond des statistiques non affichées ; absent, le défaut de `@theme`.
  stat_inactive_color: hexColor.optional(),
  // Story backlog-admin-18 : roues de chargement du site public ; absent, l'ambre de `@theme`.
  spinner_color: hexColor.optional(),
  // Story backlog-chargement-orbes (D1) : forme, animation et couleurs des chargements ; absents,
  // la roue, « Respiration » et la couleur de chargement partout. Les listes : `chargement/etatsOrbe.ts`.
  spinner_style: z.enum(STYLES_CHARGEMENT).optional(),
  spinner_orbe_etat: z.enum(IDS_ETATS_ORBE).optional(),
  spinner_teinte: z.enum(TEINTES_CHARGEMENT).optional(),
  // Taille de l'orbe des fiches, en px entiers ; hors bornes refusé, jamais ramené dans les bornes.
  spinner_orbe_taille_fiche: z.number().int().min(TAILLE_ORBE_FICHE.min).max(TAILLE_ORBE_FICHE.max).optional(),
  // Story backlog-admin-19 : contour des champs et déclencheurs ; absent, le doré de `@theme`.
  // Hex sans alpha : chaque classe garde le sien (`border-field-border/50`).
  field_border_color: hexColor.optional(),
  // Story backlog-admin-34 : texte secondaire du site public ; absent, le gris 400 de `@theme`.
  muted_text_color: hexColor.optional(),
  // Story backlog-admin-29 : texte posé sur l'accent ; absent, l'automatique (le plus lisible).
  on_accent_text: z.enum(['auto', 'white', 'dark']).optional(),
  // Story backlog-sommaire-3b : texte et accent du sommaire ; absents, les encres du site (`@theme`).
  toc_text_color: hexColor.optional(),
  toc_accent_color: hexColor.optional(),
  // Story backlog-arbre-couleurs-3 (D3-1) : couleurs de l'arbre du vivant ; absents, une couleur par
  // grand groupe. Tirage hors bornes refusé, jamais ramené dans les bornes.
  arbre_mode: z.enum(MODES_ARBRE).optional(),
  arbre_tirage: z.number().int().min(TIRAGE_ARBRE.min).max(TIRAGE_ARBRE.max).optional(),
  arbre_largeur: z.enum(LARGEURS_ARBRE).optional(),
  // Story backlog-arbre-couleurs-6 (D6-1) : couleur fixée d'un grand groupe, keyée par le `cd_ref` de
  // son ancre. Au plus 12, `cd_ref` unique, `#rrggbb` en minuscules : hors bornes refusé, jamais
  // ramené dans les bornes ni normalisé. Une épingle orpheline (pas une ancre de l'arbre servi)
  // n'est PAS refusée : l'état dépend des données et de `perimetre_regnes` (D6-2).
  arbre_epingles: z
    .array(
      z
        .object({
          cd_ref: z.number().int().positive(),
          couleur: z.string().regex(COULEUR_EPINGLE_RE, { message: 'Couleur attendue au format #rrggbb, en minuscules' }),
        })
        .strict(),
    )
    .max(EPINGLES_ARBRE_MAX)
    .refine((arr) => new Set(arr.map((e) => e.cd_ref)).size === arr.length, {
      message: 'Un même groupe est épinglé deux fois',
    })
    .optional(),
})

// ─── Décoration d'une visu (icône + titre) — VALIDATEURS PARTAGÉS ────────────
//
// Story backlog-admin-parite-personnaliser-icone-titre (D14). Les deux mondes
// personnalisent la même chose (quelle icône, quel titre) et doivent donc valider avec
// les MÊMES bornes : passer à 42 icônes ou à 140 caractères ne doit changer qu'un seul
// endroit. C'est là qu'est la parité vérifiable — la divergence devient impossible par
// CONSTRUCTION plutôt que garantie par vigilance.
//
// ⚠️ Ce sont des validateurs de VALEUR, pas un fragment d'objet spreadable : les deux
// mondes portent ces valeurs dans des FORMES différentes et non transposables —
// `stats_config` est un TABLEAU d'items (`icone` sur chaque item), `visu_config` est un
// OBJET de records plats keyés par clé de visu (`icone: { [key]: … }`, miroir de
// `hidden`/`min_rang`). Un `...decorationFields` littéral produirait un `visu_config.icone`
// scalaire, c'est-à-dire une icône unique pour toute l'instance. Le partage se fait donc
// au niveau de la valeur, ce qui préserve intégralement l'intention de D14.
const iconeValue = z.enum(ADMIN_ICON_NAMES)
const titreValue = z.string().max(120)

/**
 * Clé d'une Liste rouge (`'LRR|INSEER32'`) — contrôle de **FORME**, jamais d'appartenance.
 *
 * ⛔ **Aucun `z.enum` ici, et c'est AC5** : les membres viennent d'un `SELECT DISTINCT` sur la
 * base du tenant. Une énumération serait une **seconde vérité**, désynchronisable au premier
 * refresh d'import — et elle rejetterait en 400 le masquage d'une liste que l'admin voit dans
 * ses propres données. La forme, elle, se vérifie sans rien connaître de la base : une clé de
 * FILTRE à trois segments (`'LRN|TERFXFR|VU'`) glissée là masquerait « toutes les LRN
 * vulnérables » au lieu d'une liste, et rien ne le dirait.
 */
const cleListeLrSchema = z
  .string()
  .trim()
  .max(200)
  .refine((v) => estCleListeLr(v.toLocaleUpperCase('fr-FR')), {
    message: 'Clé de Liste rouge attendue au format `CD_TYPE_STATUT|CD_SIG`',
  })

/**
 * Colonnes de Listes rouges du tableau patrimonial (story `backlog-liste-patrimoniale-colonnes-lr`,
 * AC2) : trois clés de liste au plus, sans doublon (casse et espaces comparés normalisés),
 * ORDONNÉES. Inclusion sur un ensemble ouvert, et c'est voulu (R3, `docs/admin-config/statuts-config.md`).
 * Le champ n'a de sens que sur l'item `listePatrimoniale` : ailleurs, refus (422).
 */
const colonnesLrSchema = z
  .array(cleListeLrSchema)
  .max(MAX_COLONNES_LR)
  .refine((cles) => new Set(cles.map(normaliserCleColonneLr)).size === cles.length, {
    message: 'Colonnes de Listes rouges : une liste ne peut être choisie deux fois',
  })

const statsConfigSchema = z.array(
  z.object({
    key: z.string(),
    label: z.string(),
    enabled: z.boolean(),
    visible_by_default: z.boolean(),
    /**
     * @deprecated Plus jamais écrit par l'écran (story `backlog-sommaire-14a`) : l'ordre vit dans
     * `layout_config`. Optionnel, sinon un enregistrement sans `order` rendrait 422. Lu par la seule
     * dérivation historique de `resolveLayoutConfig` ; retiré à l'état (c) de la garde
     * `layoutCablage.test.ts`.
     */
    order: z.number().optional(),
    icone: iconeValue.optional(),
    titre_alt: titreValue.optional(),
    colonnes_lr: colonnesLrSchema.optional(),
  }).refine((item) => item.colonnes_lr === undefined || item.key === CLE_STAT_COLONNES_LR, {
    message: `Colonnes de Listes rouges : réglage réservé à la stat « ${CLE_STAT_COLONNES_LR} »`,
    path: ['colonnes_lr'],
  })
)

const territoriesConfigSchema = z.array(
  z.object({
    key: z.string(),
    label: z.string(),
    enabled: z.boolean(),
    order: z.number(),
  })
)

/**
 * Un crédit de fond custom (story backlog-carte-credits-2, AC1) : un texte et un lien `https:`
 * facultatif, jamais du HTML (l'ancre est construite par `formaterCreditsHtml`). `.strict()` :
 * aucune autre clé, donc aucun balisage stocké en douce. Mêmes prédicats que la relecture
 * (`creditValide`), une seule définition des bornes.
 */
const creditFondSchema = z
  .object({
    label: z.string().refine((l) => {
      const t = l.trim()
      return t.length >= 1 && t.length <= LONGUEUR_MAX_LIBELLE_CREDIT
    }, { message: `Mention de 1 à ${LONGUEUR_MAX_LIBELLE_CREDIT} caractères attendue` }),
    href: z.string().refine(hrefCreditValide, { message: 'Lien https attendu, sans identifiants' }).optional(),
  })
  .strict()

const basemapsSchema = z.object({
  predefined: z.array(z.string()),
  dark_basemaps: z.array(z.string()),
  custom: z.array(
    z.object({
      key: z.string(),
      name: z.string(),
      url: safeHttpUrl,
      dark: z.boolean().optional(),
      // ⚠️ Facultatif : le serveur tolère un fond sans crédit (re-post d'une config existante) ;
      // c'est le formulaire de l'écran Cartes qui exige une mention.
      credits: z.array(creditFondSchema).max(MAX_CREDITS_FOND).optional(),
    })
  ),
  api_keys: z.record(z.string(), z.string()),
  labels: z.record(z.string(), z.string()),
  default: z.string(),
})

// Surcharges PAR-SURFACE FICHE des 6 toggles `chart_*` (story 19-12, ADR-19-05) — miroir
// EXACT de `FicheFeatureOverrides` (src/lib/charts/ficheFlags.ts) : 6 clés `chart_*`, toutes
// optionnelles, AUCUNE clé `csv` (ADR-19-07 : `data_export` réutilise `chart_data_export`,
// jamais une clé `csv`). `.strict()` ferme la porte aux clés parasites dans `fiche` (un
// `features.fiche.csv` ou toute clé inconnue est rejeté). Consommé en deux points : embarqué
// dans `featuresSchema.fiche` (validation du payload `features` complet) ET validé directement
// par le helper d'écriture path-scoped `saveFicheFeatureFlags` (adminConfig.ts).
export const ficheFeatureOverridesSchema = z
  .object({
    chart_info: z.boolean().optional(),
    chart_fullscreen: z.boolean().optional(),
    chart_table: z.boolean().optional(),
    chart_data_export: z.boolean().optional(),
    chart_png_export: z.boolean().optional(),
    chart_embed: z.boolean().optional(),
  })
  .strict()

/**
 * Surcharges RACINE de `features` gouvernant la composition du monde ESPÈCES
 * (story backlog-apropos-especes-optionnel, arbitrage PO du 2026-07-27).
 *
 * ⚠️ Jumeau de `ficheFeatureOverridesSchema` à UNE différence près, qui est toute la
 * subtilité : ces clés vivent à la RACINE de `features`, pas sous `features.fiche`. Le
 * path `jsonb_set` est donc `{<clé>}` et non `{fiche,<clé>}` — cf. `saveEspecesFeatureFlags`.
 *
 * `.strict()` n'est pas décoratif : les clés de ce schéma sont interpolées dans le path
 * SQL du helper. C'est LUI qui garantit qu'aucune entrée utilisateur arbitraire n'y entre.
 */
export const especesFeatureOverridesSchema = z
  .object({
    show_apropos_especes: z.boolean().optional(),
  })
  .strict()

/**
 * Fragment de la clé logique `features_annee_debut` (story `backlog-admin-02-bas-features-chemin`) :
 * l'année de début par défaut, SEULE feuille racine de `features` qu'elle écrit.
 *
 * ⚠️ Même règle que `featuresSchema.default_year_start` : les deux lisent `anneeDebutValeurSchema`,
 * une seule définition (bornes, entier, `null`). `.strict()` n'est pas décoratif : la clé est interpolée dans le
 * path `jsonb_set` du helper `saveAnneeDebutFeature`, c'est lui qui interdit toute entrée
 * arbitraire. Le nom ne cite pas d'écran : l'année quittera l'Accueil (story 14a).
 */
const anneeDebutValeurSchema = z.number().int().min(ANNEE_DEBUT_MIN).max(ANNEE_DEBUT_MAX).nullable().optional()

export const anneeDebutFeatureSchema = z
  .object({
    default_year_start: anneeDebutValeurSchema,
  })
  .strict()

/**
 * Fragment de la clé logique `features_territoire` : les feuilles RACINE de `features` que
 * l'onglet Territoires affiche (actions des pages territoire, année en cours, KPI d'en-tête).
 *
 * ⛔ Ne porte JAMAIS `fiche` (écrit par `features_fiche`), `show_apropos_especes` (écrit par
 * `features_especes`) ni `default_year_start` (écrit par `features_annee_debut`) : ce sont les
 * réglages qu'un enregistrement de cet onglet effaçait en remplaçant la clé entière. `.strict()`
 * pour la même raison que les schémas voisins : les clés entrent dans le path SQL.
 */
export const territoireFeatureOverridesSchema = z
  .object({
    share: z.boolean().optional(),
    download: z.boolean().optional(),
    comparison: z.boolean().optional(),
    quick_copy: z.boolean().optional(),
    chart_info: z.boolean().optional(),
    chart_fullscreen: z.boolean().optional(),
    chart_table: z.boolean().optional(),
    chart_data_export: z.boolean().optional(),
    chart_png_export: z.boolean().optional(),
    chart_embed: z.boolean().optional(),
    show_incomplete_year: z.boolean().optional(),
    show_header_kpis: z.boolean().optional(),
  })
  .strict()

const featuresSchema = z.object({
  share: z.boolean(),
  download: z.boolean(),
  comparison: z.boolean(),
  quick_copy: z.boolean().optional(),
  chart_info: z.boolean().optional(),
  chart_fullscreen: z.boolean().optional(),
  chart_table: z.boolean().optional(),
  chart_data_export: z.boolean().optional(),
  chart_png_export: z.boolean().optional(),
  chart_embed: z.boolean().optional(),
  // Surcharges fiche des toggles chart_* (story 19-12, ADR-19-05) — partiel optionnel.
  // Sans ce champ, un payload `features` portant `fiche` serait silencieusement strippé
  // par Zod (object non-strict) ; avec, on valide sa forme (sous-schéma strict ci-dessus).
  fiche: ficheFeatureOverridesSchema.optional(),
  show_incomplete_year: z.boolean().optional(),
  // Borne métier [1900, 2100] : `0` ou des valeurs hors plage n'ont aucun sens
  // pour des observations naturalistes. Validation runtime Zod ; en cas de payload
  // hors plage, `saveAdminSection` rejette le PATCH (réponse 400) — le caller
  // côté admin reste responsable d'afficher un message utilisateur lisible.
  default_year_start: anneeDebutValeurSchema,
  show_header_kpis: z.boolean().optional(),
  // Panneau « À propos » de la colonne de droite de `/especes` (story
  // backlog-apropos-especes-optionnel). Sans cette ligne le type compile mais le POST
  // admin est rejeté : le champ n'atteindrait jamais la base et le toggle ne ferait rien.
  show_apropos_especes: z.boolean().optional(),
})

const filtersConfigSchema = z.array(
  z.object({
    key: z.string(),
    label: z.string(),
    enabled: z.boolean(),
    order: z.number(),
    // `section` (backlog-filtres-territoire-sections-avancees) : partagé par les 3 clés
    // sœurs (filters_config / _arbre / _fiche, décision 9) ; inerte en lecture hors
    // territoire. Une valeur hors enum est rejetée en 400, jamais coercée silencieusement.
    section: z.enum(['default', 'avance']).optional(),
    // `n` (backlog-filtres-especes-12) : paramètre N d'un raccourci de l'accueil Espèce (« Non
    // revues depuis N ans », « Nouvelles »), lu sur `filters_config_arbre` seulement. Sans cette
    // ligne, Zod (objet non strict) retirerait le champ en silence et le réglage ne serait jamais
    // enregistré. Hors bornes : rejeté en 400, jamais ramené à la borne.
    n: z.number().int().min(N_RACCOURCI_MIN).max(N_RACCOURCI_MAX).optional(),
  })
)

// Story 12-5 — pop'ups éditoriales par surface (INV-C). `surfaces` non vide,
// valeurs whitelistées (`territoire` | `espece`), sans doublon. Le contenu réutilise
// les primitives existantes (texte borné + image base64/URL/chemin). Borne anti-DoS :
// ≤ 10 entrées, ≤ 2 surfaces par entrée. Le tableau s'AJOUTE aux champs welcome*
// legacy (extension douce D-s1) — ces derniers restent valides (migration lazy D-s2).
const editorialSurfaceEnum = z.enum(['territoire', 'espece'])
const editorialPopupSchema = z.object({
  title: z.string().max(200).optional(),
  content: z.string().max(20_000),
  image: imageValueOptional,
  enabled: z.boolean().optional(),
  surfaces: z
    .array(editorialSurfaceEnum)
    .min(1, { message: 'Au moins une surface ciblée requise' })
    .max(2)
    .refine((arr) => new Set(arr).size === arr.length, {
      message: 'Surfaces dupliquées',
    }),
})

const editorialSchema = z.object({
  footer: z.string().max(20_000),
  legal: z.string().max(20_000),
  welcome: z.string().max(20_000),
  welcome_title: z.string().max(200).optional(),
  welcome_image: imageValueOptional,
  popups: z.array(editorialPopupSchema).max(10).optional(),
})

const logoScale = z
  .number()
  .min(LOGO_SCALE_MIN, { message: `Échelle minimum : ${LOGO_SCALE_MIN}` })
  .max(LOGO_SCALE_MAX, { message: `Échelle maximum : ${LOGO_SCALE_MAX}` })
  .optional()

/** Marge minimale entre le logo et le bord de son cadre (story backlog-admin-32, D4). Hors
 *  bornes : refusée, jamais clampée en silence. */
const logoMarge = (slot: LogoSlot) => {
  const { min, max } = LOGO_MARGE_BORNES[slot]
  return z
    .number()
    .min(min, { message: `Marge minimale : ${min} px au moins` })
    .max(max, { message: `Marge minimale : ${max} px au plus` })
    .optional()
}

const logoSchema = z.object({
  data: imageValue,
  alt: z.string().max(500),
  // Refus des URL protocol-relative (`//evil.com`) ET des variantes backslash (`/\evil.com`) :
  // Firefox et WebKit historiquement normalisent `\\` en `//` dans <a href>, ce qui rouvrait
  // l'open redirect si on se contentait du lookahead `(?!\/)`.
  href: safeHttpUrl.or(z.literal('')).or(z.string().regex(/^\/(?![\/\\])[^\s\\]*$/)),
  scale_desktop: logoScale,
  scale_mobile: logoScale,
  // Hérité, plus lu (backlog-admin-32, D6) : seul le logo flottant, jamais monté et
  // supprimé, le lisait. Gardé pour qu'une ligne déjà enregistrée se relise sans erreur.
  scale_header: logoScale,
  marge_min_desktop: logoMarge('desktop'),
  marge_min_mobile: logoMarge('mobile'),
})

const faviconSchema = z.object({
  data: imageValueOrEmpty,
})

const ogImageSchema = z.object({
  data: imageValueOrEmpty,
})

// AD6/D9 : bloc SEO optionnel pour l'axe espèce — même forme que le bloc territoire, champs requis réduits.
const seoEspeceSchema = z.object({
  title: z.string().max(500),
  subtitle: z.string().max(500),
  description: z.string().max(2000).optional(),
  // Hérités, plus lus (backlog-admin-33, D6).
  og_title: z.string().max(500).optional(),
  og_description: z.string().max(2000).optional(),
})

const seoSchema = z.object({
  title: z.string().max(500),
  subtitle: z.string().max(500),
  description: z.string().max(2000),
  // Hérités, plus lus (backlog-admin-33, D6) : acceptés pour qu'une ligne existante se relise et
  // se réenregistre sans erreur. Plus aucun champ de l'écran ne les écrit.
  og_title: z.string().max(500).optional(),
  og_description: z.string().max(2000).optional(),
  og_url: safeHttpUrl.or(z.literal('')).optional(),
  lang: z.string().max(10).optional(),
  robots: z.string().max(200),
  citation_author: z.string().max(500).optional(),
  data_provider: z.string().max(500).optional(),
  // Story A3 (AC11) — attribution de la source des CONTOURS, distincte de
  // `data_provider` qui nomme celle des OBSERVATIONS. Sur l'instance PNR
  // Livradois-Forez les deux diffèrent, et leurs licences aussi : GBIF est un agrégat
  // CC0/CC-BY/CC-BY-NC, le polygone du parc est ODbL — attribution obligatoire et
  // partage à l'identique. ⛔ Aucun défaut : cf. `src/lib/attributionGeo.ts`.
  geo_attribution: z.string().max(500).optional(),
  espece: seoEspeceSchema.optional(),
})

// LEGACY (≤ 14-4) — conservé pour que `share_menu` reste validable : la clé n'est jamais
// DROP, et une instance en prod peut encore en porter une valeur. Plus aucun writer ne
// l'écrit depuis 14-5 (le writer produit `share_config`).
const shareMenuSchema = z.object({
  tabs: z.object({
    partage: z.boolean(),
    lien: z.boolean(),
    pdf: z.boolean(),
    fiche: z.boolean(),
    donnees: z.boolean(),
  }),
  partage_options: z.object({
    qrcode: z.boolean(),
    social: z.boolean(),
    fiche_officielle: z.boolean(),
    presenter: z.boolean(),
    integrer: z.boolean(),
  }),
})

// Composition du menu de partage par surface (story 14-5). PRÉSENCE = autorisé, ABSENCE =
// interdit ⇒ des TABLEAUX, pas des booléens. `tabs` est ORDONNÉ : il est la source de
// l'ordre d'affichage des onglets (AC7), ce que l'objet de booléens legacy ne savait pas dire.
//
// Les ids inconnus sont REJETÉS (`z.enum` sur les énumérations runtime du noyau pur — source
// unique, impossible de diverger). Les doublons sont DÉDUPLIQUÉS plutôt que rejetés (AC2 laisse
// le choix) : la sémantique est celle d'un ENSEMBLE, un doublon n'est pas une erreur de l'admin
// mais un no-op — et une dédup préserve la 1ʳᵉ occurrence, donc l'ordre voulu.
//
// ⚠️ Un tableau VIDE est LÉGAL et signifie « zéro onglet » : c'est le seul moyen pour un tenant
// de tout couper. `getAdminConfig` ne deep-merge PAS cette clé (branche `else`, remplacement
// brut) — un `tabs: []` ne doit jamais être « réparé » en défauts.
const dedupe = <T,>(xs: T[]): T[] => [...new Set(xs)]

const shareSurfaceConfigSchema = z.object({
  tabs: z.array(z.enum(['partager', 'pdf', 'fiche_synthese', 'donnees'])).transform(dedupe),
  options: z.object({
    partager: z
      .array(z.enum(['qrcode', 'social', 'fiche_officielle', 'integrer', 'presenter', 'composition']))
      .transform(dedupe),
  }),
})

// Surface fiche : + les boutons de l'en-tête (story `backlog-fiche-actions-tete-reglables`).
// OPTIONNEL : une `share_config` écrite avant ce champ reste valide (absent = les trois, résolu
// par `getBoutonsTeteFiche`). Ids inconnus rejetés, doublons dédupliqués, `[]` légal (aucun).
const ficheSurfaceConfigSchema = shareSurfaceConfigSchema.extend({
  boutons: z.array(z.enum(FICHE_BOUTON_IDS)).transform(dedupe).optional(),
})

// Les 2 surfaces sont REQUISES : le writer tient la clé entière en state et poste toujours les
// deux. Une valeur partielle (écrite par voie SQL directe) reste néanmoins inoffensive — la
// cascade de `getShareConfig` retombe sur les défauts de la surface manquante (D5, étape 3),
// et surtout jamais sur le shim territoire.
const shareConfigSchema = z.object({
  territoire: shareSurfaceConfigSchema,
  fiche: ficheSurfaceConfigSchema,
})

// Composition des représentations de l'arbre du vivant `/especes` (story 23-3). Schéma
// **FORME LÂCHE** délibéré : `available` et `default` sont validés comme des STRINGS, JAMAIS
// contre l'enum `RepresentationId`. Le gate est au READ (`getRepresentationsConfig` drop les ids
// inconnus silencieusement, §P4 « gate à la LECTURE, jamais réparer le store »). Valider les ids
// ici ferait un 400 bruyant là où la story veut un drop silencieux — et coupler le writer à
// l'union grandissante. On ne valide QUE la forme (le composeur 23-5 ne postera que des ids valides).
// Code-review 23-3 : « forme lâche » ≠ « forme non bornée » — bornes de cardinalité/longueur
// (32 ids × 64 car : très au-dessus de l'univers réel, stoppe un payload arbitraire stocké puis
// cloné à chaque getAdminConfig) ; `default` OPTIONNEL, cohérent avec le résolveur (« default
// absent → available[0] » est légal en lecture, il doit l'être à l'écriture).
// ⚠️⚠️ **Story 26-11 (D5) — LE BUG MUET DU DOSSIER, et pourquoi cette clé est là.** `z.object()` est
// en mode **strip** par défaut : toute propriété non déclarée est **silencieusement supprimée**. Et
// `saveAdminSection` (`adminConfig.ts`) écrit `JSON.stringify(parsed.data)` — la SORTIE du parse, pas
// le payload reçu. Sans la déclaration `radial` ci-dessous : l'admin choisit une profondeur, le POST
// rend **200**, le toast est **vert**, `updated_at` **avance**, la ligne est écrite en base **sans la
// propriété**, et la couronne rend le défaut **pour toujours**. Aucune erreur, aucun test rouge —
// la définition exacte du bug multi-tenant silencieux que ce projet documente partout.
// ⚠️ **Sous l'id du RADIAL, jamais sous `galaxie`** (D6) : la Galaxie n'a pas de profondeur réglable
// (ADR-26-19, `DEFAULT_MAX_LEVEL` figé). L'y ranger configurerait une repr qui ne lit rien, pendant
// que celle qui lit ne trouverait rien.
// ⚠️ **`enum`, jamais un entier** (ADR-26-16) — cf. `RADIAL_DEPTHS` dans `especes/radialTreeDepth.ts`.
// Les valeurs sont dupliquées ici EXPRÈS : importer l'union depuis `especes/` ferait dépendre le
// schéma d'écriture admin d'un module de représentation. Un test d'alignement les tient ensemble.
// ⚠️ La clé reste par ailleurs en **forme lâche** sur `available`/`default` (STRINGS, jamais l'enum
// `RepresentationId`) : le gate est au READ (`getRepresentationsConfig` drop les ids inconnus, §P4).
// Story 26-15 — bloc de réglage PAR REPRÉSENTATION. Une seule propriété aujourd'hui (`max_zoom`,
// plafond de zoom en multiples du fit), déclarée pour les CINQ surfaces à viewport zoomable.
//
// ⚠️ **Déclarer chaque repr est OBLIGATOIRE, et l'oublier est MUET** : ce schéma est en mode
// **strip**, et `saveAdminSection` écrit la SORTIE du parse — un bloc non déclaré part en base
// AMPUTÉ, avec un 200 et un toast vert. C'est le bug de 26-11 (`radial.default_depth` absent du
// schéma), et il est ici N-aire : on teste naturellement la repr qu'on vient de régler, pas les
// quatre autres. Le `it.each(ZOOMABLE_REPRESENTATION_IDS)` d'`admin-config-max-zoom.test.ts` mord
// donc automatiquement sur une 8ᵉ surface zoomable ajoutée sans son bloc ici.
//
// ⚠️ **`.min`/`.max` REJETTENT — jamais `.transform` qui clampe** (D5/AC-9), contrairement à
// `fiche_config.donnees_volumineuses_threshold` juste au-dessus. Un admin qui saisit 50 doit
// l'APPRENDRE (400 bruyant) ; découvrir qu'on a écrit 40 à sa place serait décider à sa place en
// silence. La lecture, elle, reste fail-open (repli sur le défaut de la repr) : les deux sens sont
// voulus et divergent exprès.
//
// ⚠️ **Bornes IMPORTÉES, pas recopiées** — précédent `LOGO_SCALE_MIN`/`LOGO_SCALE_MAX` en tête de
// fichier. C'est l'inverse du choix fait pour l'enum `default_depth` juste en dessous (dupliqué
// exprès, sous test d'alignement) : deux nombres qui dérivent silencieusement des bornes du
// résolveur produiraient une bande où l'écriture passe et où la lecture replie au défaut.
const reprZoomBlockSchema = z.object({
  max_zoom: z.number().min(MAX_ZOOM_FLOOR).max(MAX_ZOOM_CEILING).optional(),
})

const representationsConfigSchema = z.object({
  available: z.array(z.string().max(64)).max(32),
  default: z.string().max(64).optional(),
  // ⚠️ `radial` porte DEUX réglages orthogonaux dans le même bloc : la profondeur du premier écran
  // (26-11) et le plafond de zoom (26-15). `.extend` et non un second bloc : une clé
  // `radial_zoom` parallèle créerait deux endroits où chercher un réglage de la Couronne (D1).
  radial: reprZoomBlockSchema
    .extend({ default_depth: z.enum(['classe', 'ordre', 'famille']).optional() })
    .optional(),
  tree: reprZoomBlockSchema.optional(),
  icicle: reprZoomBlockSchema.optional(),
  sunburst: reprZoomBlockSchema.optional(),
  treemap: reprZoomBlockSchema.optional(),
  // Story `backlog-arbre-vivant-plancher-dezoom-admin` : recul maximal, en multiples du fit, UN
  // réglage pour les cinq surfaces zoomables (B1) : à la RACINE, jamais sous un bloc `{repr}`.
  // ⚠️ **Le déclarer est OBLIGATOIRE, et l'oublier est MUET** : même `strip` que pour `max_zoom`
  // ci-dessus, même bug de 26-11 (200, toast vert, ligne en base sans la propriété).
  // ⚠️ **Liste fermée IMPORTÉE de `MIN_ZOOM_CHOICES`, jamais recopiée** : c'est la liste que
  // `resolveMinZoom` honore à la lecture. Hors liste ⇒ 400, jamais d'arrondi vers le choix le plus
  // proche ni de clamp (même doctrine que `max_zoom`).
  min_zoom: z.literal(MIN_ZOOM_CHOICES).optional(),
  // Story `backlog-filtres-especes-10` (AC4) : mode de l'arbre filtré, à la RACINE (un réglage pour
  // les sept représentations). Liste fermée IMPORTÉE de `FILTRAGE_CHOICES`, celle que
  // `resolveFiltrage` honore à la lecture. Hors liste ⇒ 400. ⚠️ Le déclarer est obligatoire :
  // l'oublier, c'est le `strip` muet de `min_zoom` (200, toast vert, propriété absente en base).
  filtrage: z.enum(FILTRAGE_CHOICES).optional(),
  // ⛔ Pas de bloc `table` ni `galaxie` : aucune des deux n'a de viewport pan/zoom (D6.1). Un bloc
  // écrit à la main pour elles est stripé — sans conséquence, puisque le résolveur ne les lit pas.
})

// Hash bcrypt ≥ 60 caractères (préfixes $2a$ / $2b$ / $2y$).
// Schéma aligné sur le writer (`change-password/page.tsx`, `securite/page.tsx`)
// et le reader (`getAdminAuthHash` dans adminConfig.ts) qui utilisent `hash` (pas
// `password_hash`) et stockent `mustChangePassword` dans la même valeur JSONB.
const adminAuthSchema = z.object({
  hash: z
    .string()
    .min(60)
    .max(80)
    .regex(/^\$2[aby]\$\d{2}\$[./A-Za-z0-9]{53}$/, {
      message: 'Hash bcrypt attendu ($2a/$2b/$2y, 60 chars)',
    }),
  mustChangePassword: z.boolean(),
  // Numéro de version des sessions admin : l'augmenter révoque les sessions en cours.
  versionSessions: z.number().int().min(0).optional(),
})

// Policy de filtre choroplèthe (story backlog-choropleth-b). Deux clés OPTIONNELLES —
// patron share_menu→share_config : `allowed_ranks` (nouveau format, whitelist `ChoroplethDim`)
// + `max_filter_level` (LEGACY, jamais DROP — D1, lu en shim). Le writer admin (AC14) poste
// `allowed_ranks` ; un payload legacy portant seulement `max_filter_level` reste valide.
const choroplethUiSchema = z.object({
  max_filter_level: z.enum(['group2', 'ordre', 'famille', 'species']).optional(),
  allowed_ranks: z.array(z.enum([...CHOROPLETH_DIMS] as [string, ...string[]])).optional(),
})

// Défaut choroplèthe par tenant (story backlog-choropleth-d, D6/AC8). `metric` requise (le
// writer admin envoie toujours une métrique sélectionnée) ; `filtre` optionnel/nullable —
// un IDENTIFIANT taxo, jamais un libellé : `rang` whitelisté (`CHOROPLETH_DIMS`, source unique)
// + `valeur` (identifiant). `.strict()` ferme les clés parasites. Un `rang` hors whitelist est
// REJETÉ par `z.enum` (400 bruyant). Le superRefine impose que la `valeur` d'une ESPÈCE soit un
// cd_ref_sp entier (un libellé au lieu d'un id ⇒ 400, AC8) — pour un supra, la valeur EST le
// `lb_nom` (id ET libellé), donc aucune contrainte. `label` reste cosmétique (chip), non validé
// comme identité. Écrivable via `/api/admin/config` (ALLOWED_API_KEYS) ⇒ passe par ce schéma.
const choroplethDefaultFiltreSchema = z
  .object({
    rang: z.enum([...CHOROPLETH_DIMS] as [string, ...string[]]),
    // `.trim()` AVANT `.min(1)` : un `valeur` blanc (`'   '`) est REJETÉ (400), pas stocké tel
    // quel. Sans le trim, `min(1)` laisserait passer les espaces → filtre supra fantôme au serving
    // (`WHERE group2_inpn = '   '`). Symétrique de la garde de `makeChoroplethFiltre`/`resolveChoroplethFilter`.
    valeur: z.string().trim().min(1),
    label: z.string().max(200).optional(),
  })
  .strict()
  .superRefine((f, ctx) => {
    if (f.rang === 'espece' && !/^[1-9]\d*$/.test(f.valeur.trim())) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['valeur'],
        message: 'Pour une espèce, `valeur` doit être un cd_ref_sp (entier), pas un libellé',
      })
    }
  })

const choroplethDefaultSchema = z
  .object({
    metric: z.enum(['obs', 'species']),
    filtre: choroplethDefaultFiltreSchema.nullable().optional(),
  })
  .strict()

/**
 * Composition du panneau « Couches » (stories backlog-rampes-librairie-et-selecteur T5, puis
 * backlog-couches-composition-admin). Quatre champs : l'encart lui-même (`enabled`), les
 * blocs qu'il expose (`blocks`), l'état INITIAL de certains contrôles (`defaults`), et les
 * rampes proposées au VISITEUR (`ramps.allowed`).
 *
 * ⚠️ `allowed` est un TABLEAU d'ids validés contre le CATALOGUE RÉEL (`RAMP_LIBRARY`) et non
 * un `z.string()` libre : un id inexistant écrit ici serait ensuite filtré silencieusement
 * par `resolveVisitorRamps`, et l'admin verrait sa case cochée disparaître sans un mot au
 * rechargement. Rejeter à l'écriture (400 bruyant) est le seul moment où on peut le lui dire.
 * ⚠️ Même traitement pour `blocks` : un id de bloc inconnu est rejeté ici plutôt qu'écarté
 * en silence par `resolveLayersConfig`.
 *
 * ⚠️ `[]` est VALIDE — pour `ramps.allowed` (« aucun sélecteur », AC7) comme pour `blocks`
 * (« aucun encart », AC6). Pas de `.min(1)` : le distinguer de l'absence est tout l'objet de
 * la clé, et un `.min(1)` rendrait « je ne veux rien de ça » inexprimable.
 *
 * ⚠️ `.strict()` PARTOUT (racine, `blocks`, `defaults`, `ramps`) : une clé inconnue est
 * rejetée bruyamment plutôt qu'acceptée puis ignorée pour toujours.
 */
const layersConfigSchema = z
  .object({
    enabled: z.boolean().optional(),
    blocks: z.array(z.enum(LAYER_BLOCK_IDS as unknown as [string, ...string[]])).optional(),
    // ⚠️ **Le risque de régression le plus LARGE du lot terrain 3D, et il ne concerne pas le
    // relief** (story `backlog-carte-terrain-3d`) : `defaults` est `.strict()`, donc oublier
    // d'y déclarer `terrain3d` ne casse pas « le réglage du relief » — ça fait rejeter en 400
    // **tout enregistrement de `/admin/carte`**, composition, fonds de plan et choroplèthe
    // compris. Panne bruyante (400) mais dont la cause est ILLISIBLE dans l'UI : toast rouge
    // générique, aucun champ désigné. Toute 3ᵉ clé de `defaults` devra passer ici D'ABORD.
    defaults: z
      .object({
        buildings3d: z.boolean().optional(),
        terrain3d: z.boolean().optional(),
      })
      .strict()
      .optional(),
    // Source d'altitude du relief 3D (story backlog-fonds-libres-8). ⚠️ Racine `.strict()` : sans
    // cette ligne, tout enregistrement de `/admin/carte` portant `relief` serait rejeté en 400.
    relief: z.enum(CHOIX_RELIEF).optional(),
    ramps: z
      .object({
        allowed: z.array(z.enum(RAMP_LIBRARY.map((r) => r.id) as [string, ...string[]])).optional(),
      })
      .strict()
      .optional(),
  })
  .strict()

/**
 * Style de la carte choroplèthe, par analyse (story `backlog-admin-05-bas-choropleth-style-cle`).
 *
 * ⚠️ **Une rampe, et une seule forme** (AC3) : `ramp_id` (identifiant de `RAMP_LIBRARY`, la
 * forme compacte qui voyage dans un `?preview=`) OU `ramp` (les couleurs d'une rampe
 * personnalisée ou retouchée). Les deux à la fois, ou aucune, sont refusés : une valeur à
 * double sens obligerait le résolveur à choisir en silence.
 * ⚠️ `ramp_id` est validé contre le CATALOGUE RÉEL, comme `layers_config.ramps.allowed` : un
 * identifiant inconnu serait sinon remplacé au rendu par le défaut, sans un mot.
 * ⚠️ `ramp` est bornée à 9 couleurs (le nombre de stops du catalogue) : c'est ce qui borne la
 * charge maximale d'un lien (`previewChargeChoroplethStyle.bas05.test.ts`).
 * ⚠️ Contours : hex ou `null` (« suivre le thème »). Un hex cassé passé à MapLibre fait
 * disparaître la couche en silence : c'est ce que ce schéma intercepte, bruyamment.
 */
const choroplethStyleAnalyseSchema = z
  .object({
    ramp_id: z.enum(RAMP_LIBRARY.map((r) => r.id) as [string, ...string[]]).optional(),
    ramp: z.array(hexColor).min(2).max(N_COULEURS_MAX_STOCKEES).optional(),
    fill_opacity: z.number().min(0).max(1),
    outline_color_light: hexColor.nullable(),
    outline_color_dark: hexColor.nullable(),
  })
  .strict()
  .refine((v) => (v.ramp_id === undefined) !== (v.ramp === undefined), {
    message: 'Une rampe : son identifiant de bibliothèque OU ses couleurs, jamais les deux ni aucun',
  })

// ⚠️ `outline_width_factor` (backlog-admin-26) : champ RACINE, un cran de `FACTEURS_CONTOUR`.
// Une valeur hors crans est REJETÉE, jamais ramenée au cran voisin. Déclaré ici explicitement :
// le `.strict()` rejetterait sinon en 400 tout enregistrement qui le porte.
const choroplethStyleSchema = z
  .object({
    ...(Object.fromEntries(ANALYSES_STYLABLES.map((a) => [a, choroplethStyleAnalyseSchema.optional()])) as Record<
      string,
      z.ZodOptional<typeof choroplethStyleAnalyseSchema>
    >),
    outline_width_factor: z
      .number()
      .refine(estFacteurContour, { message: 'Épaisseur des contours : un cran attendu (0, 0,5, 1 ou 1,5)' })
      .optional(),
  })
  .strict()

/**
 * Story `backlog-statuts-s6` — ce que l'observatoire montre des statuts de conservation.
 *
 * ⚠️ **Même piège `.strict()` que `layers_config.defaults`** : oublier d'y déclarer un 3ᵉ
 * réglage ne casse pas « ce réglage-là », ça fait rejeter en 400 **tout enregistrement** de la
 * section — panne bruyante mais de cause illisible dans l'UI (toast rouge générique, aucun
 * champ désigné). Toute clé future passe ici D'ABORD.
 *
 * ⚠️ **Aucun gate croisé ici** : `{ liste_preferee: X, listes_masquees: [X] }` est **accepté**.
 * L'incohérence est normalisée à la LECTURE (`gateListePreferee`), doctrine `app_mode` /
 * `default_world` — un gate d'écriture ne protégerait ni de l'ORDRE des changements, ni des
 * écritures hors UI (psql, seed).
 */
const statutsConfigSchema = z
  .object({
    carte: z
      .object({
        pilule: z.boolean().optional(),
        liste_preferee: cleListeLrSchema.nullable().optional(),
      })
      .strict()
      .optional(),
    fiche: z
      .object({
        listes_masquees: z.array(cleListeLrSchema).max(200).optional(),
        // Valeurs BRUTES de `regroupement_type` : texte libre du référentiel, aucune
        // énumération possible (une base belge nomme ses familles autrement).
        familles_masquees: z.array(z.string().trim().min(1).max(200)).max(200).optional(),
      })
      .strict()
      .optional(),
    // Story `backlog-patrimoniale-definition-instance` (AC3). ⚠️ Ici, et ici seulement dans la
    // clé, une ÉNUMÉRATION : les catégories UICN sont un ensemble fixe, dérivé de
    // `LR_SEVERITY_RANK` (`CATEGORIES_LR_REGLABLES`), jamais recopié.
    patrimoniale: z
      .object({
        categories_lr: z
          .array(z.enum(CATEGORIES_LR_REGLABLES as [string, ...string[]]))
          .refine((v) => new Set(v).size === v.length, { message: 'Catégorie en double' })
          .optional(),
        protection: z.boolean().optional(),
      })
      .strict()
      .optional(),
  })
  .strict()

/**
 * Story `backlog-kpi-placement-1-cle-resolveur` — OÙ le bandeau de chiffres clés s'affiche.
 *
 * ⚠️ **Deux champs FIXES, aucun identifiant de visualisation** : c'est le schéma lui-même qui
 * rend impossible d'épingler autre chose que le KPI (décision 1). Ne PAS le généraliser en
 * `z.record(z.string(), …)` : ce serait rouvrir, par la porte de derrière, le moteur de mise
 * en page que le PO a écarté.
 *
 * ⚠️ **Enum, jamais booléen** (décision 2) : une valeur hors enum est rejetée BRUYAMMENT
 * (422 — le 400 est réservé à une clé de section inconnue), sans coercition silencieuse. Le
 * pendant tolérant vit dans le noyau pur (`resolveKpiPlacement` replie sur `'flux'`) : les
 * deux sens divergent EXPRÈS — un admin qui saisit une valeur illégale doit l'apprendre, un
 * visiteur qui rencontre une base éditée à la main ne doit pas voir la page casser.
 *
 * ⚠️ **Aucun gate croisé ici** : `{ fiche: 'entete' }` est accepté même si le tenant a par
 * ailleurs masqué la stat KPI. L'incohérence est normalisée à la LECTURE (story 2, AC-GATE),
 * doctrine `app_mode` / `default_world` — un gate d'écriture ne protégerait ni de l'ORDRE des
 * changements, ni des écritures hors UI (psql, seed).
 */
const kpiPlacementSchema = z
  .object(
    // ⛔ **DÉRIVÉ des constantes du noyau, jamais recopié** (revue adverse 2026-09-02). Une
    // liste de littéraux ici aurait fait DEUX sources de vérité : le jour où `KPI_PLACEMENTS`
    // gagne une 3ᵉ position — le cas que la décision 2 revendique comme « sans migration » —
    // `sanitizeStoredKpiPlacement` la laisserait passer, l'écran la reposterait, et ce schéma
    // `.strict()` la rejetterait en 422 ⇒ **plus AUCUN enregistrement de la page ne passerait**,
    // toast rouge ne désignant aucun champ, pour une valeur que l'admin a saisie légalement.
    // C'est exactement le mode de panne que le JSDoc de `sanitizeStoredKpiPlacement` dit
    // fermer. Dérivé, les deux bougent ensemble ou pas du tout.
    // (Le type inféré porte une signature d'index, mais les CLÉS RUNTIME sont bien les deux
    // surfaces : `.strict()` rejette donc tout le reste, exactement comme un littéral.)
    Object.fromEntries(KPI_SURFACES.map((surface) => [surface, z.enum(KPI_PLACEMENTS).optional()]))
  )
  .strict()

/**
 * Stories `backlog-sensibilite-7` puis `-11` : ce que la page territoire montre des observations
 * diffusées à une échelle plus large, quatre booléens. Un champ inconnu (l'ancien `mode` compris) ou
 * non booléen est rejeté BRUYAMMENT (422) ; le pendant tolérant est le résolveur pur, qui replie sur
 * `true` champ par champ. Champs DÉRIVÉS du noyau.
 */
const diffusionAffichageSchema = z
  .object(Object.fromEntries(SIGNAUX_DIFFUSION.map((s) => [s, z.boolean().optional()])))
  .strict()

/**
 * Provenance des chiffres (story `backlog-instances-gbif-5a-bloc-provenance`, D-5a-4).
 *
 * ⚠️ **Ce schéma ne voit JAMAIS passer la valeur réelle** : la clé est écrite par l'opérateur en
 * SQL au provisionnement, et elle est absente d'`ALLOWED_API_KEYS` (aucun écran ne l'écrit). Il
 * n'est déclaré que parce que le test de complétude d'`ADMIN_SCHEMAS` l'exige, et pour que le
 * jour où une écriture HTTP existerait, elle soit `.strict()` d'emblée. La défense réelle est
 * `resolveProvenance`, tolérant champ par champ (un champ mal formé disparaît SEUL).
 *
 * ⛔ Absent de `previewAdminConfigSchema` : refus, pas report (voir la docstring de celui-ci).
 */
const provenanceSchema = z
  .object({
    source: z.string().max(500).optional(),
    extraction_le: z
      .string()
      .regex(/^\d{4}-\d{2}-\d{2}$/)
      .optional(),
    referentiel: z.string().max(200).optional(),
    perimetre: z.string().max(500).optional(),
    qualificatif_especes: z.string().max(100).optional(),
    taxons_non_apparies: z.number().int().min(0).optional(),
    taxons_apparies: z.number().int().min(0).optional(),
  })
  .strict()

const lngLat = z.tuple([
  z.number().min(-180).max(180),
  z.number().min(-90).max(90),
])

const mapConstraintsSchema = z.object({
  max_bounds_enabled: z.boolean(),
  max_bounds: z.tuple([lngLat, lngLat]),
  min_zoom_accueil: z.number().int().min(0).max(10),
  max_zoom: z.number().int().min(10).max(22),
  obs_dezoom_levels: z.number().int().min(0).max(6),
})

// Hash bcrypt vide ou valide — mot de passe accès site (optionnel si enabled=false)
const bcryptHashOrEmpty = z
  .string()
  .regex(/^(\$2[aby]\$\d{2}\$[./A-Za-z0-9]{53})?$/, {
    message: 'Hash bcrypt attendu ($2a/$2b/$2y, 60 chars) ou chaîne vide',
  })

const siteAccessSchema = z.object({
  enabled: z.boolean(),
  hash: bcryptHashOrEmpty,
  version: z.number().int().min(0),
})

// Région de référence du tenant (story prep-postepic10-7). `cd_sig` = codes SINP/
// INSEE de taxonomie.v_bdc_status comptés comme « régionaux courants » (LRR
// `INSEER<code>`, ZDET `INSEED<code>`). Tokens courts alphanumériques (ex.
// INSEER22) — borne anti-DoS, jamais interpolés en SQL (passés en `$N` ANY()).
const regionRefSchema = z.object({
  cd_sig: z.array(z.string().max(32)).max(64),
})

// Mode d'application (story 12-1, AC1 / D-s1). Whitelist stricte de 3 valeurs —
// pilote les gardes des mondes désactivés et la nav publique. Clé server-only
// (lue via getAppMode()), validée ici pour le POST /api/admin/config et, depuis
// backlog-admin-04a, pour la charge `?preview=` du bac à sable.
const appModeSchema = z.object({
  mode: z.enum(['territoire', 'espece', 'dual']),
})

// Monde servi par l'URL racine `/` (story backlog-monde-par-defaut-url-racine, D2).
// Clé SÉPARÉE d'`app_mode` (D1) : `app_mode` = *périmètre* (quels mondes sont publics),
// `default_world` = *présentation* (lequel s'ouvre en premier). Server-only, validée ici
// pour le POST /api/admin/config et, depuis backlog-admin-04a, pour la charge `?preview=`.
//
// ⚠️ Deux valeurs SEULEMENT — `'dual'` est un *mode*, jamais un *monde* : un
// `{ world: 'dual' }` doit être rejeté en 422 (AC3.3), pas silencieusement replié.
// ⚠️ `.strict()` : un payload portant une clé inconnue est refusé plutôt qu'ignoré.
const defaultWorldSchema = z
  .object({
    world: z.enum(['territoire', 'espece']),
  })
  .strict()

// Périmètre taxonomique de l'instance (story `backlog-perimetre-regnes-admin`) —
// quels RÈGNES l'observatoire expose. Validée ici pour le POST /api/admin/config et,
// depuis la story `backlog-admin-04b`, pour le `?preview=` du bac à sable.
//
// ⚠️ Les valeurs sont des noms de règne TaxRef LIBRES (`Animalia`, `Plantae`,
// `Fungi`, `Chromista`, `Bacteria`…), JAMAIS un `z.enum` : le produit est
// générique, une instance flore ou une base non-française porte des règnes que
// ce fichier n'a pas à connaître. L'écran admin propose les règnes lus DANS la
// base du tenant (`getRegnesPresents`), et le schéma se contente de garde-fous
// de forme.
// ⚠️ `[]` est ACCEPTÉ et signifie « aucun filtre » (cf. `perimetreRegnesCore.ts`) :
// c'est ainsi qu'un admin revient en arrière. Contrat INVERSE de `share_config.tabs`,
// où `[]` rend zéro onglet — ici il rend TOUT, et c'est délibéré.
// ⚠️ `.strict()` : un payload portant une clé inconnue est refusé, pas ignoré.
const perimetreRegnesSchema = z
  .object({
    regnes: z.array(z.string().trim().min(1).max(128)).max(64),
  })
  .strict()

// Pilotage des visualisations (story 12-2, forme GELÉE 15-4 `AdminVisuConfig`).
// `hidden` = Record PLAT clé→boolean (clés registre, namespacées `fiche.*` ou nues
// territoire). `order` = listes ordonnées de clés par contexte. Bornes anti-DoS :
// clés ≤ 128 chars, ≤ 200 entrées par liste/record. `.strict()` rejette toute clé
// de contexte inconnue (defense en profondeur). Validé ici pour le POST /api/admin/config.
const visuKey = z.string().max(128)
const visuKeyList = z.array(visuKey).max(200)
// Story 16-4 (A.3) — deux records plats optionnels (miroir de `hidden`, préserve
// l'isolation INV-C par espace de clés) : `visible_by_default` (repris territoire) et
// `disponibilite` (enum 3 valeurs). Validés contre la capability au `.superRefine`
// (T6, invariant gravé A.2 `admin ∩ registre` — writer unique INV-F).
const disponibiliteEnum = z.enum(DISPONIBILITES)
// Story 18-22 : `visible_by_default` par CONTEXTE — union de la forme legacy booléenne
// (rétro-compat dure des configs déjà en base) et de l'enum `DefautVisibilite` à 4 valeurs.
const defautVisibiliteEnum = z.enum(['none', 'espece', 'taxon', 'both'])
const visibleByDefaultValue = z.union([z.boolean(), defautVisibiliteEnum])
// Story backlog-fiche-admin-seuil-rang-visu (T2/AC7) — seuil de rang par visu : bump
// VOLONTAIRE du schéma `.strict()`. Sans ces deux clés, un POST `visu_config` portant
// `min_rang`/`min_rang_sens` serait rejeté (clé inconnue). `min_rang` = enum des 5 rangs
// supra (whitelist `TAXON_RANGS_SUPRA`) ; `min_rang_sens` = `haut`|`bas`. Records PLATS
// optionnels (miroir de `hidden`/`disponibilite`, isolation INV-C par espace de clés).
const rangSupraEnum = z.enum([...TAXON_RANGS_SUPRA] as [string, ...string[]])
const rangSensEnum = z.enum(SENS_RANG_SEUIL)
const visuConfigSchema = z
  .object({
    hidden: z.record(visuKey, z.boolean()).optional(),
    /**
     * @deprecated Plus jamais écrit par l'écran (story `backlog-sommaire-14a`) : l'ordre vit dans
     * `layout_config`. Lu par la seule dérivation historique de `resolveLayoutConfig` ; retiré à
     * l'état (c) de la garde `layoutCablage.test.ts`.
     */
    order: z
      .object({
        territoire: visuKeyList.optional(),
        fiche: visuKeyList.optional(),
      })
      .strict()
      .optional(),
    visible_by_default: z.record(visuKey, visibleByDefaultValue).optional(),
    disponibilite: z.record(visuKey, disponibiliteEnum).optional(),
    min_rang: z.record(visuKey, rangSupraEnum).optional(),
    min_rang_sens: z.record(visuKey, rangSensEnum).optional(),
    // Story backlog-admin-parite-personnaliser-icone-titre (T1/D11/D13) — DÉCORATION :
    // bump VOLONTAIRE du schéma `.strict()`, comme l'a fait `min_rang` avant lui. Pas de
    // 3ᵉ clé admin (double whitelist à mode de panne muet), pas de réutilisation de
    // `stat_info_overrides` (sémantique « cadre info », pas « display »).
    //
    // Records PLATS, NON scopés par monde (D13) : on scope ce qui RÉFÉRENCE l'autre monde
    // (`order` l'est parce que la fiche réordonne des stats promues du territoire), pas ce
    // qui vit dans celui-ci. Une icône fiche ne référence rien — la scoper serait une
    // symétrie décorative payée en complexité.
    //
    // ⚠️ TOUS `.optional()` (D18) : le déploiement du code doit précéder la première
    // écriture porteuse de ces champs sur les 3 instances. `.strict()` fait rejeter la
    // lecture ENTIÈRE d'un `visu_config` inconnu — une instance en retard de code ne
    // perdrait pas l'icône, elle perdrait TOUTE sa config de visibilité fiche (`hidden`,
    // `min_rang`), et une stat masquée par un tenant redeviendrait publique.
    icone: z.record(visuKey, iconeValue).optional(),
    titre_alt: z.record(visuKey, titreValue).optional(),
    label: z.record(visuKey, titreValue).optional(),
  })
  .strict()
  // Validation `admin ∩ registre` (story 16-4, AC6/AC7 — invariant gravé A.2).
  // `disponibilite[k]` doit être ⊆ `availableContextsForKey(k)` ; `visible_by_default[k]`
  // interdit hors capability (stat jamais affichée en fiche ⇒ la régler n'a aucun sens).
  .superRefine((cfg, ctx) => {
    for (const [k, v] of Object.entries(cfg.disponibilite ?? {})) {
      const caps = availableContextsForKey(k)
      const required: FicheContext[] = v === 'both' ? ['espece', 'taxon'] : [v]
      if (!required.every((c) => caps.includes(c))) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['disponibilite', k],
          message: `disponibilité "${v}" hors capability [${caps.join(',')}] pour la stat "${k}"`,
        })
      }
    }
    for (const [k, v] of Object.entries(cfg.visible_by_default ?? {})) {
      const caps = availableContextsForKey(k)
      if (caps.length === 0) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['visible_by_default', k],
          message: `visible_by_default interdit pour la stat "${k}" hors capability (capability vide)`,
        })
        continue
      }
      // Story 18-22 : la forme enum PAR CONTEXTE doit être ⊆ capability ('both' → espece+taxon ;
      // 'none' → ∅ toujours ok ; legacy booléen → aucune contrainte de contexte au-delà du non-vide).
      if (typeof v === 'string') {
        const required: FicheContext[] = v === 'both' ? ['espece', 'taxon'] : v === 'none' ? [] : [v]
        if (!required.every((c) => caps.includes(c))) {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            path: ['visible_by_default', k],
            message: `visible_by_default "${v}" hors capability [${caps.join(',')}] pour la stat "${k}"`,
          })
        }
      }
    }
  })

/**
 * Story `backlog-sommaire-4-contrat-layout-config` : l'ordre des graphiques et leurs sections, par
 * monde. Écriture STRICTE (fail-loud 422) ; le pendant tolérant est le noyau pur `layoutConfig.ts`,
 * dont le résolveur ne lève jamais et dont l'assainisseur écarte l'illégal avant un re-post.
 *
 * ⛔ **Énumérations et bornes DÉRIVÉES du noyau, jamais recopiées** (patron `kpiPlacementSchema`) :
 * un membre ajouté au noyau mais pas ici serait ré-émis par l'assainisseur puis rejeté en 422, et
 * plus aucun enregistrement de l'écran ne passerait.
 *
 * ⚠️ **Un schéma par monde** : la section territoire n'a pas `disponibilite`, `min_rang`,
 * `min_rang_sens` ; la présentation espèce n'a pas `ordre` (D-S12, structurel : `.strict()` le
 * refuse en le nommant). La story `backlog-sommaire-5` les ouvre : `previewAdminConfigSchema`, les
 * deux whitelists, et le fragment d'écriture par monde `layoutConfigFragmentSchema`, construit sur les
 * deux schémas de monde.
 *
 * Story `backlog-bandeau-1` : la présentation, les mondes et la ligne sont construits par
 * `schemasLayout(dispositions)`. Story `backlog-bandeau-5` : un seul jeu, sur `DISPOSITIONS`
 * (`lateral` écrivable) ; l'écriture et l'aperçu partagent de nouveau le même objet.
 */
const blocStatLayoutSchema = z.object({ type: z.literal('stat'), cle: visuKey }).strict()
// Union à un membre (R4-3) : un type de bloc futur s'ajoute ici et à `TYPES_BLOC`. Une section n'y
// entre jamais (profondeur 1).
const blocContenuLayoutSchema = z.discriminatedUnion('type', [blocStatLayoutSchema])
const sectionTerritoireLayoutSchema = z
  .object({
    type: z.literal('section'),
    id: z.string().regex(FORME_ID_SECTION, { message: 'Identifiant de section attendu au format sec-xxxxxx' }),
    // Validateur NEUF : `titreValue` n'a ni minimum ni `trim`. La base stocke la valeur rognée
    // (l'écriture stocke `parsed.data`).
    titre: z.string().trim().min(1).max(LONGUEUR_MAX_TITRE_SECTION),
    // Texte brut, jamais interprété.
    description: z.string().max(LONGUEUR_MAX_DESCRIPTION_SECTION).optional(),
    style: z.object({ couleur: z.enum(COULEURS_SECTION).optional() }).strict().optional(),
    blocs: z.array(blocContenuLayoutSchema).max(MAX_BLOCS_PAR_MONDE),
  })
  .strict()
const sectionEspeceLayoutSchema = sectionTerritoireLayoutSchema
  .extend({
    disponibilite: disponibiliteEnum.optional(),
    min_rang: rangSupraEnum.optional(),
    min_rang_sens: rangSensEnum.optional(),
  })
  .strict()
const sommaireLayoutSchema = z
  .object({
    description: z.boolean().optional(),
    pilules: z.boolean().optional(),
    position_bouton: z.enum(POSITIONS_BOUTON).optional(),
  })
  .strict()
/**
 * Invariants d'un monde que la forme seule ne dit pas : 30 sections et 200 blocs au plus ; clé de
 * stat unique et au catalogue du monde (doctrine `admin ∩ registre` de `visuConfigSchema`) ; `id`
 * et titre de section uniques ; `presentation.section_initiale` désigne une section des `blocs` du
 * monde quand ils sont présents (story `backlog-bandeau-1`). Chaque refus nomme son chemin.
 *
 * Sans `blocs` (un fragment qui poste la présentation seule), le pointeur n'est pas contrôlé ici :
 * le `verifier` de l'écriture le compare aux blocs stockés (`refusPointeurSection`), et la ligne
 * entière refuse un pointeur sans blocs (`schemasLayout`).
 */
function raffinerMonde(monde: Monde) {
  return (
    valeur: {
      blocs?: { type: string; cle?: string; id?: string; titre?: string; blocs?: { cle: string }[] }[]
      presentation?: { section_initiale?: string }
    },
    ctx: z.RefinementCtx,
  ) => {
    const blocs = valeur.blocs ?? []
    const catalogue = new Set(catalogueDuMonde(monde))
    const cles = new Set<string>()
    const ids = new Set<string>()
    const titres = new Set<string>()
    let nbSections = 0
    let nbBlocs = 0
    const verifierCle = (cle: string, path: (string | number)[]) => {
      nbBlocs++
      if (!catalogue.has(cle)) {
        ctx.addIssue({ code: z.ZodIssueCode.custom, path, message: `la stat "${cle}" n'existe pas dans le monde ${monde}` })
      } else if (cles.has(cle)) {
        ctx.addIssue({ code: z.ZodIssueCode.custom, path, message: `la stat "${cle}" est rangée deux fois` })
      }
      cles.add(cle)
    }
    blocs.forEach((b, i) => {
      if (b.type === 'stat' && b.cle !== undefined) return verifierCle(b.cle, ['blocs', i, 'cle'])
      if (b.type !== 'section' || b.id === undefined || b.titre === undefined) return
      nbBlocs++
      nbSections++
      if (ids.has(b.id)) {
        ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['blocs', i, 'id'], message: `l'identifiant de section "${b.id}" est déjà pris` })
      }
      ids.add(b.id)
      const cleTitre = cleTitreSection(b.titre)
      if (titres.has(cleTitre)) {
        ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['blocs', i, 'titre'], message: `deux sections s'appellent "${b.titre}"` })
      }
      titres.add(cleTitre)
      ;(b.blocs ?? []).forEach((s, j) => verifierCle(s.cle, ['blocs', i, 'blocs', j, 'cle']))
    })
    if (nbSections > MAX_SECTIONS_PAR_MONDE) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['blocs'], message: `au plus ${MAX_SECTIONS_PAR_MONDE} sections par monde` })
    }
    if (nbBlocs > MAX_BLOCS_PAR_MONDE) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['blocs'], message: `au plus ${MAX_BLOCS_PAR_MONDE} blocs par monde` })
    }
    const pointeur = valeur.presentation?.section_initiale
    if (valeur.blocs !== undefined && pointeur !== undefined && !ids.has(pointeur)) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['presentation', 'section_initiale'], message: messagePointeurAbsent(pointeur) })
    }
  }
}

/**
 * La fabrique des schémas de `layout_config` pour un ensemble de dispositions (story
 * `backlog-bandeau-1`). ⛔ Zod 4 : chaque jeu est construit de bout en bout, jamais dérivé par
 * `.partial()` ou `.extend()` d'un schéma déjà raffiné (le raffinement serait perdu ou lèverait).
 */
function schemasLayout(dispositions: readonly [string, ...string[]]) {
  const presentationEspece = z
    .object({
      disposition: z.enum(dispositions).optional(),
      titres: z.enum(TITRES).optional(),
      sommaire: sommaireLayoutSchema.optional(),
      section_initiale: z
        .string()
        .regex(FORME_ID_SECTION, { message: 'Identifiant de section attendu au format sec-xxxxxx' })
        .optional(),
      sections_ouvertes: z.enum(SECTIONS_OUVERTES).optional(),
    })
    .strict()
  // Sûr : aucun des deux objets de présentation n'est raffiné, le raffinement vit au niveau du monde.
  const presentationTerritoire = presentationEspece.extend({ ordre: z.enum(ORDRES).optional() }).strict()

  const territoire = z
    .object({
      blocs: z
        .array(z.discriminatedUnion('type', [blocStatLayoutSchema, sectionTerritoireLayoutSchema]))
        .max(MAX_BLOCS_PAR_MONDE)
        .optional(),
      presentation: presentationTerritoire.optional(),
    })
    .strict()
    .superRefine(raffinerMonde('territoire'))

  const espece = z
    .object({
      blocs: z
        .array(z.discriminatedUnion('type', [blocStatLayoutSchema, sectionEspeceLayoutSchema]))
        .max(MAX_BLOCS_PAR_MONDE)
        .optional(),
      presentation: presentationEspece.optional(),
    })
    .strict()
    .superRefine(raffinerMonde('espece'))

  /**
   * La ligne : `{}` ou `{ version: 1, mondes }`. `version` est requise dès que `mondes` est présent
   * (sinon le réglage serait accepté puis ignoré à la lecture), et `{ version: 1 }` seul est refusé.
   * Un objet unique plutôt qu'une union : chaque refus garde son chemin (`mondes.espece.presentation…`).
   * Un monde qui pointe une section sans porter de `blocs` est refusé : il se dérive, sans section.
   */
  const ligne = z
    .object({
      version: z.literal(1).optional(),
      mondes: z.object({ territoire: territoire.optional(), espece: espece.optional() }).strict().optional(),
    })
    .strict()
    .superRefine((v, ctx) => {
      if (v.mondes !== undefined && v.version === undefined) {
        ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['version'], message: 'version requise avec mondes' })
      }
      if (v.version !== undefined && v.mondes === undefined) {
        ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['mondes'], message: 'mondes requis avec version' })
      }
      for (const [monde, valeur] of Object.entries(v.mondes ?? {})) {
        const pointeur = valeur?.presentation?.section_initiale
        if (valeur && valeur.blocs === undefined && pointeur !== undefined) {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            path: ['mondes', monde, 'presentation', 'section_initiale'],
            message: messagePointeurAbsent(pointeur),
          })
        }
      }
    })

  return { territoire, espece, ligne }
}

const LAYOUT = schemasLayout(DISPOSITIONS)

export const layoutTerritoireSchema = LAYOUT.territoire
export const layoutEspeceSchema = LAYOUT.espece
export const layoutConfigSchema = LAYOUT.ligne

/**
 * Story `backlog-sommaire-5-ecriture-layout-par-monde` (AC2) : le payload de la clé logique
 * `layout_config_monde`, un layout PARTIEL `{ mondes: { territoire?, espece? } }`.
 *
 * ⛔ **Construit PAR MONDE depuis les MÊMES objets** `layoutTerritoireSchema` et
 * `layoutEspeceSchema` que le schéma complet, jamais par `.partial()` : en Zod 4, `.partial()` sur
 * un schéma raffiné peut lever ou perdre le raffinement. Ici le raffinement de catalogue et de
 * doublons (`raffinerMonde`, appliqué à chaque monde) est le même pour les deux schémas, au même
 * chemin (`layoutConfigEcriture.test.ts`). Les feuilles de chaque monde y sont déjà optionnelles.
 *
 * `.strict()` à chaque niveau : une `version` dans le fragment est refusée, la base la garde.
 */
export const layoutConfigFragmentSchema = z
  .object({
    mondes: z
      .object({ territoire: layoutTerritoireSchema.optional(), espece: layoutEspeceSchema.optional() })
      .strict(),
  })
  .strict()

// Réglages fiche par tenant (story opt-in #2). `donnees_volumineuses_threshold` =
// seuil `nb_obs` de bascule « lecture seule volume », ABAISSABLE sous 60 000. Le
// `.transform` CLAMPE `[PLANCHER, 60000]` plutôt que de rejeter (AC2 : « sous plancher
// ⇒ plancher ; > 60k ⇒ 60k ») — un seuil > 60 000 rouvrirait le Chemin 1 (NO-GO spike).
// `clampDonneesVolumineusesThreshold` est aussi ré-appliqué à la lecture runtime
// (getDonneesVolumineusesThreshold) — défense en profondeur contre une écriture SQL directe.
const ficheConfigSchema = z.object({
  donnees_volumineuses_threshold: z
    .number()
    .transform((v) => clampDonneesVolumineusesThreshold(v)),
  // story opt-in #3 (AC5) — masque le bouton « Activer les filtres » par tenant (vitrine en
  // lecture seule guidée). Optionnel : absent ⇒ bouton visible (deep-merge sur le défaut `false`).
  optin_interactivite_masque: z.boolean().optional(),
})

// Features en beta (story 14-4) — objet PLAT de booléens, gouverne le CYCLE DE VIE
// (« cette capacité est-elle mûre ? »), jamais la composition (`share_menu`, clé séparée
// exprès — D1). Les 3 flags sont `.optional()` (INV-E) : un payload partiel doit passer,
// et un `beta_features` en base écrit par une version antérieure ne doit pas devenir
// invalide quand un 4e flag est ajouté au code — le deep-merge de `getAdminConfig` /
// `resolveBetaFeatures` complète les absents par leur défaut OFF.
const betaFeaturesSchema = z.object({
  pdf: z.boolean().optional(),
  fiche_synthese: z.boolean().optional(),
  presentation: z.boolean().optional(),
})

// On/off de l'analytics maison cookieless (story analytics-1) — objet PLAT `{ enabled }`.
// `enabled` REQUIS (le writer admin, menu « Statistiques » d'analytics-3, poste toujours
// l'état), `.strict()` rejette toute autre clé (« tout le reste rejeté », AC5). Défaut OFF
// fail-safe côté résolveur (getAnalyticsEnabled) et à la lecture (coerceAnalyticsConfig) :
// un `{}` écrit par voie SQL directe reste inoffensif (enabled absent → OFF).
const analyticsConfigSchema = z
  .object({
    enabled: z.boolean(),
  })
  .strict()

// Sites partenaires autorisés à afficher les graphiques (story `backlog-embed-sites-autorises`).
// Écriture STRICTE (AC2) : la regex vit une seule fois dans le noyau, stockée telle quelle,
// jamais réparée ici (la lecture normalise, AC3). Server-only et refusée au preview (D5).
const embedConfigSchema = z
  .object({
    frame_ancestors: z
      .array(z.string().max(EMBED_MAX_LONGUEUR).regex(ORIGINE_AUTORISEE))
      .max(EMBED_MAX_ENTREES),
  })
  .strict()

// Zones montrées autour du territoire (story `backlog-territoires-6`, D6-1, D6-2). `type` est
// l'`id_type` d'un type servi, jamais l'emprise ; une zone posée dans les deux listes est refusée.
// L'existence de la zone n'est pas contrôlée : une zone disparue s'affiche « zone introuvable » et
// reste en base (normaliser à la lecture, ne jamais réparer).
const zoneNommeeSchema = z
  .object({
    type: z.string().regex(FORME_TYPE_ZONE).refine((t) => t !== 'emprise', 'l’emprise n’est pas une zone affichée'),
    code: z.string().trim().min(1).max(64),
  })
  .strict()
const seuilEmpriseSchema = z
  .object({
    seuil_pct: z.number().int().min(0).max(100),
    toujours: z.array(zoneNommeeSchema).max(SEUIL_EMPRISE_MAX_EXCEPTIONS),
    jamais: z.array(zoneNommeeSchema).max(SEUIL_EMPRISE_MAX_EXCEPTIONS),
  })
  .strict()
  .superRefine((v, ctx) => {
    const conflits = exceptionsEnConflit(v)
    if (conflits.length > 0) {
      ctx.addIssue({
        code: 'custom',
        path: ['jamais'],
        message: `zone(s) à la fois toujours montrée(s) et jamais montrée(s) : ${conflits.join(', ')}`,
      })
    }
  })

// Zones sans observation montrées par l'accueil (story `backlog-zones-vides-1-reglage`). Deux modes ;
// `departements` (cadrage du 2026-10-07) est refusé : le bornage est celui de `seuil_emprise`.
// Server-only et refusée au preview tant qu'aucune surface ne la lit.
const zonesAfficheesSchema = z
  .object({
    mode: z.enum(ZONES_AFFICHEES_MODES),
  })
  .strict()

/**
 * Map clé → schéma Zod pour chaque section admin validable via saveAdminSection.
 * login_attempts et acces_attempts sont des compteurs internes, volontairement absents de cette map.
 */
export const ADMIN_SCHEMAS: Record<string, z.ZodType> = {
  theme: themeSchema,
  stats_config: statsConfigSchema,
  territories_config: territoriesConfigSchema,
  basemaps: basemapsSchema,
  features: featuresSchema,
  filters_config: filtersConfigSchema,
  // Filtres surfaces ESPÈCES (story 12-2b) — même forme que `filters_config` (réutilise
  // `filtersConfigSchema`). Clés additives, lecture tolérante, zéro migration.
  filters_config_arbre: filtersConfigSchema,
  filters_config_fiche: filtersConfigSchema,
  editorial: editorialSchema,
  logo: logoSchema,
  favicon: faviconSchema,
  og_image: ogImageSchema,
  seo: seoSchema,
  share_config: shareConfigSchema,
  share_menu: shareMenuSchema,
  admin_auth: adminAuthSchema,
  choropleth_ui: choroplethUiSchema,
  choropleth_default: choroplethDefaultSchema,
  layers_config: layersConfigSchema,
  // Story `backlog-admin-05` : remplace la table `choropleth_config` (lue en shim tant que la clé
  // est absente). Forme compacte : identifiant de rampe OU couleurs (AC3).
  choropleth_style: choroplethStyleSchema,
  // Story `backlog-statuts-s6` — ⚠️ idiome INVERSÉ (on stocke le MASQUÉ) : les membres
  // viennent de la base, donc aucune énumération dans ce schéma (AC5).
  statuts_config: statutsConfigSchema,
  // Story `backlog-kpi-placement-1-cle-resolveur` — deux champs FIXES (`fiche`, `territoire`),
  // deux valeurs nommées. Ce que l'écran admin re-poste passe par `sanitizeStoredKpiPlacement`,
  // qui préserve l'absence et écarte l'illégal : sans ça, une valeur posée en psql serait
  // ré-émise puis rejetée en 422, bloquant TOUT enregistrement de la page.
  kpi_placement: kpiPlacementSchema,
  // Story `backlog-sommaire-4-contrat-layout-config` : l'ordre des graphiques et leurs sections, par
  // monde. Ouverte à l'écriture, à la lecture et au preview par `backlog-sommaire-5`. Ce schéma sert
  // l'écriture ENTIÈRE (opérateur, seed) ; les écrans écrivent un monde par la clé logique
  // `layout_config_monde` (`layoutConfigFragmentSchema`). Ce qu'ils re-postent passe par
  // `sanitizeStoredLayoutConfig`, qui rend tel quel un monde `illisible` au lieu de l'effacer.
  layout_config: layoutConfigSchema,
  // Stories `backlog-sensibilite-7` puis `-11` — quatre booléens. Ce que l'écran re-poste passe par
  // `sanitizeStoredDiffusionAffichage`, qui préserve l'absence et écarte l'illégal.
  diffusion_affichage: diffusionAffichageSchema,
  map_constraints: mapConstraintsSchema,
  site_access: siteAccessSchema,
  region_ref: regionRefSchema,
  // `app_mode` et `default_world` sont PRÉVISUALISABLES depuis le 2026-10-02 (story
  // `backlog-admin-04a`) : la valeur prévisualisée passe EN ARGUMENT à
  // `getAppMode` / `getDefaultWorld`, après l'environnement et avant le cache et la base.
  app_mode: appModeSchema,
  default_world: defaultWorldSchema,
  // PRÉVISUALISABLE depuis la story `backlog-admin-04b` :
  // la valeur prévisualisée passe EN ARGUMENT à `getPerimetreRegnes`, avant le cache et la base.
  perimetre_regnes: perimetreRegnesSchema,
  // Server-only, JAMAIS dans `previewAdminConfigSchema` (D5) : un lien ne doit jamais pouvoir
  // élargir le cadrage des pages `/embed/*`.
  embed_config: embedConfigSchema,
  // Story `backlog-territoires-6` : server-only, PRÉVISUALISABLE (la valeur du lien passe en argument
  // à `getSeuilEmprise`).
  seuil_emprise: seuilEmpriseSchema,
  // Story `backlog-zones-vides-1-reglage` : server-only, JAMAIS dans `previewAdminConfigSchema`
  // (aucune surface ne la lit encore ; la story 2 tranche).
  zones_affichees: zonesAfficheesSchema,
  visu_config: visuConfigSchema,
  fiche_config: ficheConfigSchema,
  beta_features: betaFeaturesSchema,
  representations_config: representationsConfigSchema,
  analytics_config: analyticsConfigSchema,
  // Story `backlog-instances-gbif-5a-bloc-provenance` — déclaré pour la complétude seulement :
  // la clé est écrite en SQL par l'opérateur, jamais par `saveAdminSection` (absente
  // d'`ALLOWED_API_KEYS`), et ⛔ absente de `previewAdminConfigSchema` (refus, pas report).
  provenance: provenanceSchema,
}

/**
 * Schéma Zod **partiel et strict** pour le payload `?preview=` du bac à sable admin.
 *
 * Historiquement limité aux deux pages territoire, il gouverne depuis BAS-1 **10 pages et
 * 7 routes**, et depuis BAS-1bis il survit à la navigation. **33 clés sur les 39 d'`ADMIN_SCHEMAS`**
 * y figurent (recompté le 2026-10-20 par `Object.keys`, après le retrait de `sections_config` par la
 * story backlog-sommaire-11a ; `layout_config` y est entré à la story backlog-sommaire-5).
 *
 * - Toutes les sections sont `.optional()` : un lien peut ne porter qu'une section, le reste
 *   vient de la base (merge **shallow sur la config LIVE**, cf. `getEffectiveAdminConfig`).
 * - `.strict()` : refuse toute clé non listée (bloque l'injection de clés admin arbitraires +
 *   les payloads `__proto__` / `constructor`, qui ne sont pas des `AdminConfigKey` valides).
 *
 * ⛔ **`.strict()` rejette EN BLOC, et c'est le fait le plus coûteux de la chaîne.** Une charge
 * portant UNE seule clé non listée ne perd pas cette clé : elle **perd tout**
 * (`unrecognized_keys` ⇒ `parsePreviewParam` rend `null` ⇒ l'appelant retombe sur la base).
 * Aucune exception, aucun log, suite verte, et le visiteur voit l'instance inchangée. C'est la
 * raison d'être de `CLES_PREVISUALISABLES` ci-dessous : un producteur de lien qui sérialise la
 * configuration ENTIÈRE fabrique un lien inerte, sans un mot. ⛔ Ne pas « réparer » en retirant
 * le `.strict()` : l'acceptation silencieuse de n'importe quelle clé est pire que le problème.
 *
 * **Les 4 exclusions, et leur raison** — la question que posera le prochain développeur :
 *  1. `admin_auth` — hash du mot de passe admin. Un lien ne le manipule jamais.
 *  2. `fiche_config` (BAS-5) — clé COUPÉE EN DEUX : `optin_interactivite_masque` passe par la
 *     porte mais ne masque qu'un bouton ; `donnees_volumineuses_threshold` est lu par
 *     `getDonneesVolumineusesThreshold()`, son propre SQL, depuis 3 call-sites. Une clé à
 *     moitié morte pour une valeur de démonstration nulle.
 *  3. `analytics_config` (BAS-5) — deux raisons indépendantes : un lien ne doit pas pouvoir
 *     allumer la mesure d'audience (table sans purge, route sans limite de débit), **et** le
 *     gate autoritatif des écritures étant serveur (`getAnalyticsEnabled`), la clé serait
 *     prévisualisable ET sans effet.
 *  4. `provenance` (A5a) — ⛔ **refus, pas report**, patron `analytics_config`. Ce sont des
 *     FAITS D'IMPORT (source, date d'extraction, taxons non rattachés), pas une apparence : un
 *     lien `?preview=` pourrait sinon afficher une **fausse provenance** (« source : INPN,
 *     0 taxon non rattaché ») sur une instance réelle, et la faire circuler sous l'URL du tenant.
 *
 * **Exclusions levées le 2026-10-02 (stories `backlog-admin-04a` et `04b`)** : « ajouter
 * les paramètres de la page d'accueil au bac à sable, car cela ne fonctionne pas pour l'instant ».
 *  - `app_mode` — ancienne raison : « PÉRIMÈTRE des mondes publics : changerait ce que la page
 *    CONTIENT, pas son apparence ». Levée : le bac à sable démontre aussi le périmètre, et le
 *    preview reste confiné à l'instance qui pose `SANDBOX_ADMIN_ENABLED` (le middleware efface
 *    tout header forgé ailleurs).
 *  - `default_world` — ancienne raison : « un preview ne prévisualise pas une redirection, il
 *    transite *à travers* elle ». Levée : la 307 de `/` lit le monde prévisualisé et garde
 *    `?preview=` ; transiter à travers la redirection est justement ce qui la rend visible.
 *  ⛔ Pour les deux, la valeur prévisualisée passe EN ARGUMENT à `getAppMode` / `getDefaultWorld`
 *  (priorité environnement > preview > cache et base), jamais par une lecture du header dans
 *  `appMode.ts`, qui porte des caches de module partagés par tous les visiteurs.
 *  - `perimetre_regnes` (story `backlog-admin-04b`, même décision : « ajouter les paramètres de
 *    la page d'accueil et des choroplèthes au bas, car cela ne fonctionne pas pour l'instant ») —
 *    ancienne raison : « périmètre taxonomique, server-only : changerait ce que la page CONTIENT,
 *    pas son apparence ». Levée : un gestionnaire de base règle le périmètre dès le début, le
 *    prospect doit pouvoir le juger ; la raison « contenu, pas apparence » était déjà tombée avec
 *    `app_mode`. ⛔ La valeur passe EN ARGUMENT à `getPerimetreRegnes` (priorité preview > cache
 *    et base), tirée de `getPerimetrePrevisualise()` par chaque route et chaque service qui filtre ;
 *    toute route qui la lit sert `private, no-store` sous preview (`entetesSelonPreview`).
 *
 * ⚠️ **CONTRAT « SECTIONS COMPLÈTES », tranché par BAS-5** (l'item que BAS-1bis avait laissé
 * ouvert). Les sections sont `.optional()`, **leur contenu ne l'est pas** : `{ editorial: {
 * footer: 'x' } }` est refusé parce que `editorial.legal` et `editorial.welcome` manquent, et
 * `{ logo: { data: '' } }` parce que `data` doit matcher le format d'image. Le rejet est **en
 * bloc et muet** (la page s'affiche normalement, avec la config de la base). ⇒ **Un producteur
 * de liens doit émettre des sections COMPLÈTES**, jamais le seul delta réglé. Le contrat est
 * assumé plutôt que relâché : rendre les champs optionnels
 * ferait passer des sections à moitié écrites, que le merge shallow poserait telles quelles
 * par-dessus la config live. La rigidité est ici la moins mauvaise des deux pannes.
 * ⚠️ **Exception : `theme`** (story `backlog-admin-07`, AC9). `{ theme: { accent_color } }` est
 * accepté : la porte fusionne le thème prévisualisé CHAMP PAR CHAMP sur le thème live, puis le
 * noyau `resolveTheme` complète par le défaut (ordre défaut ← base ← preview). Le risque qui
 * fondait la règle (« un `theme` sans `primary_ramp` casserait le rendu ») n'existe plus : le noyau
 * ne lit jamais un champ absent sans repli. Chaque champ reste validé (partiel ≠ permissif). (Vécu pendant la revue de
 * BAS-5 : une charge `logo` écrite à la main, rejetée sans un mot, prise pour un bug de
 * transport pendant plusieurs essais.)
 *
 * ⛔ **ET LA SOURCE DE CES SECTIONS EST LA VALEUR *STOCKÉE*, JAMAIS LA SORTIE D'UN RÉSOLVEUR.**
 * Correctif de revue adverse de BAS-5 : la version d'origine de ce paragraphe prescrivait
 * « partir de la configuration RÉSOLUE », ce qui est **faux pour 4 des 5 clés ouvertes par la
 * story**, et faux dans les deux modes muets à la fois (mesuré le 2026-09-04) :
 *
 * | source | résultat |
 * |---|---|
 * | `resolveStatutsConfig(...)`   | **rejet EN BLOC** (`listePreferee` camelCase contre `liste_preferee`) |
 * | `resolveKpiPlacement(...)`    | **rejet EN BLOC** (rend une `string`, pas un objet) |
 * | `resolveLayersConfig(...)`    | accepté mais **AMPUTÉ** : perd `ramps.allowed` |
 * | `getRepresentationsConfig(…)` | accepté mais **AMPUTÉ** : perd `radial.default_depth` et les 5 `max_zoom` |
 *
 * Les deux premiers tuent le lien entier ; les deux suivants fabriquent un lien **valide qui
 * démontre le contraire de ce que l'admin vient de régler** (l'arbre s'ouvre à la famille et au
 * zoom standard alors qu'il a choisi l'ordre et le zoom Exploration). Les résolveurs sont des
 * *juges de lecture*, pas des sérialiseurs : leur sortie n'a jamais eu à être ré-écrivable.
 * ⇒ Sérialiser `config[cle]` (la valeur stockée), en passant par les `sanitizeStored*` quand ils
 * existent. ⚠️ Deux clés sont **absentes** de la config servie sur une instance vierge
 * (`getAdminConfig` fait `delete` de `choropleth_default` et `representations_config`, pour que
 * les résolveurs voient l'ABSENCE) : le producteur doit y substituer explicitement le défaut,
 * sans quoi le lien ne porte rien pour les deux « substituts de démonstration » concernés.
 *
 * ⚠️ **Le schéma d'écriture est plus strict que les résolveurs de lecture**, et une valeur
 * *légale en base* peut donc tuer le lien entier : `layers_config.ramps.allowed` portant une
 * rampe retirée, un `max_zoom` hors bornes, une `liste_preferee` mal formée, tous tolérés à la
 * lecture (fail-open) et refusés ici. Le nettoyage complet côté producteur reste un sujet BAS-4,
 * consigné au travail différé.
 *
 * ⚠️ **La présence ici n'est PAS la permission finale** : `site_access` y figure et est retirée
 * à l'aiguillage par `CLES_JAMAIS_PREVISUALISABLES` (elle ouvrirait un site protégé par mot de
 * passe). ⛔ Ne pas « harmoniser » en la retirant d'ici : `.strict()` ferait alors rejeter en
 * bloc tout lien la portant. Deux portes, deux périmètres, la seconde est plus étroite.
 *
 * La portée réelle de CHAQUE clé est prouvée par comportement dans
 * `src/app/api/__tests__/admin-config-portees.test.ts` (3ᵉ portée `preview`), jamais par une
 * lecture de ce littéral.
 */
/**
 * Le thème du PREVIEW, dérivé de `themeSchema` champ par champ : chaque champ optionnel, et
 * `null` = « champ retiré » (story `backlog-bac-a-sable-admin-13`, D-D). « Automatique » et
 * « Rétablir… » retirent un champ du thème posté ; la fusion champ par champ ne pouvait pas le dire,
 * la valeur stockée survivait. La porte supprime ces champs après la fusion (`fusionnerPreview`).
 * ⛔ Au preview seulement : `ADMIN_SCHEMAS.theme` (l'écriture) refuse toujours `null`.
 */
const themePreviewSchema = z.object(
  Object.fromEntries(Object.entries(themeSchema.shape).map(([cle, champ]) => [cle, champ.nullable().optional()])) as {
    [K in keyof typeof themeSchema.shape]: z.ZodOptional<z.ZodNullable<(typeof themeSchema.shape)[K]>>
  },
)

export const previewAdminConfigSchema = z
  .object({
    // ⚠️ SEULE EXCEPTION au contrat « sections complètes » (story backlog-admin-07, AC9) : un thème
    // PARTIEL est accepté ici (jamais à l'écriture), et la porte le fusionne champ par champ sur le
    // thème live (`fusionnerPreview`, `adminConfigEffective.ts`) ; le noyau complète par le défaut.
    // Un champ à `null` y est RETIRÉ du thème live (story backlog-bac-a-sable-admin-13).
    theme: themePreviewSchema.optional(),
    stats_config: statsConfigSchema.optional(),
    territories_config: territoriesConfigSchema.optional(),
    basemaps: basemapsSchema.optional(),
    features: featuresSchema.optional(),
    filters_config: filtersConfigSchema.optional(),
    filters_config_arbre: filtersConfigSchema.optional(),
    filters_config_fiche: filtersConfigSchema.optional(),
    editorial: editorialSchema.optional(),
    logo: logoSchema.optional(),
    favicon: faviconSchema.optional(),
    og_image: ogImageSchema.optional(),
    seo: seoSchema.optional(),
    // ⚠️ Ce schéma est `.strict()` : sans cette ligne, un `?preview=` portant `share_config`
    // serait REJETÉ en bloc (et pas seulement ignoré). La clé est publique et prévisualisable.
    share_config: shareConfigSchema.optional(),
    share_menu: shareMenuSchema.optional(),
    choropleth_ui: choroplethUiSchema.optional(),
    map_constraints: mapConstraintsSchema.optional(),
    site_access: siteAccessSchema.optional(),
    region_ref: regionRefSchema.optional(),
    visu_config: visuConfigSchema.optional(),
    beta_features: betaFeaturesSchema.optional(),
    // ── Les SUBSTITUTS DE DÉMONSTRATION (story BAS-5, décision 6 de BAS-0) ──────────────
    // Les cinq réglages les plus démonstratifs de l'admin : le panneau Couches se recompose,
    // les statuts apparaissent ou disparaissent des fiches, l'arbre du vivant change de tuiles
    // et de densité, le bandeau de chiffres change de place. Tous ont la même forme — un
    // résolveur PUR qui prend la valeur en argument, appelé depuis une surface déjà câblée par
    // BAS-1 : aucun résolveur n'a été touché pour les ouvrir.
    // ✅ **BAS-2 (2026-09-04) a rendu `layers_config` et `choropleth_default` VISIBLES** : la
    // note « aucun effet avant BAS-2 » qui vivait ici est CADUQUE — `/api/choropleth-ui` est
    // désormais atteinte décorée depuis `src/lib/data/choropleth.ts`. Constaté en navigateur :
    // le panneau « Couches » perd ses blocs, la carte s'ouvre sur la métrique prévisualisée.
    // ✅ **Le STYLE du choroplèthe voyage depuis `backlog-admin-05`** : il ne transite plus par
    // `/api/admin/choropleth-config` (401 pour un anonyme, header effacé sur la branche admin),
    // mais par la clé `choropleth_style`, servie résolue par `/api/choropleth-ui`. ⛔ La branche
    // `/api/admin` ne porte toujours aucun preview : ce que BAS-0 et BAS-3 ont fermé le reste.
    layers_config: layersConfigSchema.optional(),
    choropleth_default: choroplethDefaultSchema.optional(),
    // Story `backlog-admin-05` (AC-BAS-6) : prévisualisable DÈS SA CRÉATION : sans cette ligne,
    // le schéma `.strict()` rejetterait EN BLOC toute charge portant la clé. Effet visible par
    // `/api/choropleth-ui`, atteinte décorée depuis l'accueil (`src/lib/data/choropleth.ts`).
    choropleth_style: choroplethStyleSchema.optional(),
    statuts_config: statutsConfigSchema.optional(),
    kpi_placement: kpiPlacementSchema.optional(),
    // Story `backlog-sommaire-5-ecriture-layout-par-monde` (AC7) : l'ordre et les sections des
    // graphiques, même objet que l'écriture entière. Les écrans postent la clé LOGIQUE
    // `layout_config_monde` : le point de capture la recompose en clé entière, fusion à DEUX
    // niveaux (`TRADUCTION_CLE_LOGIQUE`, `previewCharge.ts`). Aucune route de `src/app/api/**` ne
    // la lit encore : rien à câbler côté cache partagé (méta-patron 12 à la première qui la lira).
    // Story `backlog-bandeau-5` : de nouveau le même objet, `lateral` étant écrivable (l'exception
    // de `backlog-bandeau-1` est retirée).
    layout_config: layoutConfigSchema.optional(),
    // Story `backlog-sensibilite-7` — prévisualisable dès sa création (le schéma est `.strict()` :
    // sans cette ligne, une charge qui la porte serait rejetée en bloc). Elle descend par le rendu
    // de la page territoire (`force-dynamic`), aucune route à cache partagé ne la lit.
    diffusion_affichage: diffusionAffichageSchema.optional(),
    representations_config: representationsConfigSchema.optional(),
    // Story `backlog-admin-04a` — les deux réglages de l'Accueil admin. Lus par
    // `getMondesPrevisualises()` (la porte) puis passés EN ARGUMENT aux résolveurs.
    app_mode: appModeSchema.optional(),
    default_world: defaultWorldSchema.optional(),
    // Story `backlog-admin-04b` — les règnes affichés. Lus par `getPerimetrePrevisualise()` (la
    // porte) puis passés EN ARGUMENT à `getPerimetreRegnes` par les routes et les services.
    perimetre_regnes: perimetreRegnesSchema.optional(),
    // Story `backlog-territoires-6` : les zones montrées autour du territoire. Lues par
    // `getSeuilEmprisePrevisualise()` (la porte) puis passées EN ARGUMENT à `getSeuilEmprise` par la
    // page d'accueil et les routes de l'accueil.
    seuil_emprise: seuilEmpriseSchema.optional(),
  })
  .strict()

export type PreviewAdminConfig = z.infer<typeof previewAdminConfigSchema>

/**
 * **Les clés qu'un `?preview=` peut porter sans être rejeté** — DÉRIVÉE du schéma, jamais
 * recopiée (story BAS-5, D5).
 *
 * ⛔ **Elle existe pour empêcher une panne muette du producteur de liens (BAS-4).** Le schéma
 * ci-dessus est `.strict()` : un « copier le lien » qui sérialise l'objet de configuration
 * ENTIER y met des clés non prévisualisables, Zod rejette **tout**, et le bouton fabrique un
 * lien inerte — sans erreur, sans log, sans rien. Le réflexe naturel serait alors d'écrire une
 * liste en dur dans le composant : ce serait la **quatrième** liste du dépôt sur le sujet, et
 * la première à diverger. Consommer cet export à la place.
 *
 * ⚠️ **Ce n'est PAS « les clés dont le preview a un effet »** : `site_access` y figure et est
 * retirée juste après, à l'aiguillage (`CLES_JAMAIS_PREVISUALISABLES`). C'est bien la liste de
 * ce que la charge peut PORTER sans être rejetée, ce qui est exactement la question de BAS-4.
 */
export const CLES_PREVISUALISABLES: readonly (keyof PreviewAdminConfig)[] = Object.freeze(
  Object.keys(previewAdminConfigSchema.shape) as (keyof PreviewAdminConfig)[]
)
