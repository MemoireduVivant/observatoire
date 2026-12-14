// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Librairie de rampes de couleurs — story `backlog-rampes-librairie-et-selecteur` (T1 / ADR-01
 * / ADR-03).
 *
 * ⚠️ **MODULE PUR, jamais une table** (ADR-01). Raison structurelle, pas idéologique :
 * `interpolateViridis` est une FONCTION. On ne peut pas la stocker en base — seulement son
 * nom, c'est-à-dire une clé qui pointe vers du code de toute façon. Une table permettrait
 * alors de référencer une rampe que le build ne connaît pas, et le trou se découvrirait à
 * l'EXÉCUTION, chez le tenant, sur une carte grise. Même classe de panne que celle qu'évite
 * le registre d'analyses.
 *
 * ⚠️ **AUCUN import `d3-*` ici, ni dans le graphe de ce fichier** (ADR-02, AC2). Les stops
 * sont pré-calculés par `scripts/generate_ramp_library.ts` dans `rampLibrary.generated.ts`.
 * Ce module est consommé par la sidebar PUBLIQUE : un import d3 mettrait ~40 kB min sur le
 * chemin critique de l'accueil, dans un produit dont le mur mesuré est déjà le rendu client.
 * Verrouillé par un test de lecture de fichier (`rampLibrary.test.ts`) — la seule forme de
 * test qui attrape une régression SILENCIEUSE de bundle.
 *
 * ⚠️ La valeur de ce module n'est PAS le nombre de rampes, ce sont les MÉTADONNÉES. L'audit
 * qui a cadré la story conclut : « la bibliothèque n'est pas incomplète, elle est
 * sur-fournie en pièges et sous-fournie en outils ». `advisedFor` est ce qui rend le cadre
 * dataviz EXÉCUTABLE : sans lui, « jamais d'arc-en-ciel pour une magnitude » reste une
 * phrase dans un doc ; avec, c'est un test rouge.
 */
import { RAMP_STOPS } from './rampLibrary.generated'

// ─── Types ───────────────────────────────────────────────────────────────────

/** Famille structurelle d'une rampe — décide de ce qu'on a le droit d'en attendre. */
export type RampFamily = 'sequential' | 'diverging' | 'cyclical'

/**
 * Usage pour lequel la rampe est DÉFENDABLE.
 *  - `magnitude` : « plus il y en a, plus c'est foncé » (le seul usage du choroplèthe actuel) ;
 *  - `divergence` : donnée à point de bascule (aucune analyse n'en a aujourd'hui) ;
 *  - `none` : déconseillée pour une carte de magnitude — non monotone en luminosité, la
 *    commune MOYENNE saute aux yeux plus que la commune RECORD.
 *
 * ⚠️ `none` n'INTERDIT rien : l'admin peut cocher n'importe quelle rampe (arbitrage PO du
 * 2026-07-29, ADR-04). L'écran admin affiche un ⚠️ visible, il ne bloque pas.
 */
export type RampAdvisedFor = 'magnitude' | 'divergence' | 'none'

/**
 * Sûreté vis-à-vis des trois daltonismes — **JAMAIS un booléen unique** (ADR-03).
 *
 * ⚠️ Un badge « accessible » non qualifié est une promesse invérifiable : YlGnBu est sûre en
 * deutéranopie/protanopie et attaquable en tritanopie, et l'UI doit pouvoir le DIRE.
 *
 * ⚠️ Les rampes MONO-TEINTE sont vraies sur les trois axes : un choroplèthe ne demande
 * jamais de distinguer vert-vs-rouge, il demande de classer CLAIR-vs-FONCÉ — et aucun
 * daltonisme n'altère la luminosité. C'est pourquoi Greens/Blues (les défauts actuels) sont
 * déjà le bon choix pour un visiteur daltonien, et pourquoi cette story ne change aucun défaut.
 */
export type RampCvd = { deutan: boolean; protan: boolean; tritan: boolean }

export type RampDef = {
  /** Clé STABLE — c'est elle qui voyage en URL (`?ramp=`) et en curation admin. */
  id: string
  /** Code technique d3/ColorBrewer, conservé en SECOND rang (« PuOr », « BrBG »). */
  code: string
  /** Libellé FR — ce que voit l'humain. FIGÉ dans le code (ADR-06), jamais surchargeable. */
  label: string
  /** Nom accessible de la rampe : « dégradé de verts, du clair au foncé ». */
  description: string
  family: RampFamily
  hueCount: 1 | 2 | 3
  cvd: RampCvd
  /**
   * Rampe **perceptuellement uniforme** (Viridis, Cividis, Magma, Inferno, Plasma) : conçue
   * pour que des écarts de valeur égaux se lisent comme des écarts visuels égaux.
   *
   * ⚠️ Champ AJOUTÉ au contrat d'ADR-03, et pas par confort : c'est la seule propriété qui
   * distingue réellement ces cinq rampes, et elle n'est PAS dérivable des autres champs.
   * L'avoir tenté (« sûre sur trois axes ET multi-teintes ») rangeait Terre cuite et Fuchsia
   * sous l'intertitre « Vision daltonienne » — une dérivation fragile qui aurait fini par
   * mentir. Un champ honnête vaut mieux qu'une déduction acrobatique.
   */
  perceptual: boolean
  advisedFor: RampAdvisedFor
  /** Ordre d'affichage. Numéroté par dizaines : insérer sans tout renuméroter. */
  order: number
  /** 9 stops hex pré-calculés (ADR-02). `resampleRamp()` ré-échantillonne à n classes. */
  stops: readonly string[]
}

// ─── Métadonnées ─────────────────────────────────────────────────────────────
//
// ⚠️ Écrites à la MAIN, volontairement hors du fichier généré : un jugement éditorial
// (libellé FR, sûreté CVD, usage conseillé) n'a rien à faire dans un artefact régénérable.
// Toute entrée ici doit avoir ses stops dans `rampLibrary.generated.ts` — et réciproquement.
// L'écart est attrapé par `rampLibrary.test.ts`, jamais par le compilateur.

const MONO: RampCvd = { deutan: true, protan: true, tritan: true }
const SUR_TROIS_AXES: RampCvd = { deutan: true, protan: true, tritan: true }
/** Sûre en deutéran/protanopie (luminosité monotone), attaquable en tritanopie (axe bleu-jaune). */
const SAUF_TRITAN: RampCvd = { deutan: true, protan: true, tritan: false }
/** Défaillante sur l'axe rouge-vert (le cas d'école : RdYlGn). */
const SAUF_ROUGE_VERT: RampCvd = { deutan: false, protan: false, tritan: true }
const AUCUNE: RampCvd = { deutan: false, protan: false, tritan: false }

type RampMeta = Omit<RampDef, 'stops'>

const RAMP_META: readonly RampMeta[] = [
  // ── Séquentielles mono-teinte (ColorBrewer) — les défauts actuels du produit.
  { id: 'greens', code: 'Greens', label: 'Forêt', description: 'dégradé de verts, du clair au foncé',
    family: 'sequential', hueCount: 1, cvd: MONO, perceptual: false, advisedFor: 'magnitude', order: 10 },
  { id: 'blues', code: 'Blues', label: 'Océan', description: 'dégradé de bleus, du clair au foncé',
    family: 'sequential', hueCount: 1, cvd: MONO, perceptual: false, advisedFor: 'magnitude', order: 20 },
  // ── Séquentielles multi-teintes : elles tiennent 7–9 classes là où les mono saturent.
  { id: 'ylgn', code: 'YlGn', label: 'Prairie', description: 'du jaune pâle au vert foncé',
    family: 'sequential', hueCount: 2, cvd: SAUF_TRITAN, perceptual: false, advisedFor: 'magnitude', order: 30 },
  { id: 'ylorrd', code: 'YlOrRd', label: 'Braise', description: 'du jaune pâle au rouge sombre',
    family: 'sequential', hueCount: 3, cvd: SAUF_TRITAN, perceptual: false, advisedFor: 'magnitude', order: 40 },
  { id: 'purples', code: 'Purples', label: 'Bruyère', description: 'dégradé de violets, du clair au foncé',
    family: 'sequential', hueCount: 1, cvd: MONO, perceptual: false, advisedFor: 'magnitude', order: 50 },
  // `greys` n'était PAS dans les 28 historiques — ajoutée par cette story : c'est le repli
  // impression / noir et blanc, et il manquait à la sélection visiteur par défaut (ADR-05).
  { id: 'greys', code: 'Greys', label: 'Ardoise', description: 'dégradé de gris, du blanc au noir',
    family: 'sequential', hueCount: 1, cvd: MONO, perceptual: false, advisedFor: 'magnitude', order: 60 },
  { id: 'oranges', code: 'Oranges', label: 'Argile', description: "dégradé d'oranges, du clair au foncé",
    family: 'sequential', hueCount: 1, cvd: MONO, perceptual: false, advisedFor: 'magnitude', order: 70 },
  { id: 'reds', code: 'Reds', label: 'Coquelicot', description: 'dégradé de rouges, du clair au foncé',
    family: 'sequential', hueCount: 1, cvd: MONO, perceptual: false, advisedFor: 'magnitude', order: 80 },
  { id: 'ylorbr', code: 'YlOrBr', label: 'Sable', description: 'du jaune pâle au brun foncé',
    family: 'sequential', hueCount: 3, cvd: SAUF_TRITAN, perceptual: false, advisedFor: 'magnitude', order: 90 },
  { id: 'gnbu', code: 'GnBu', label: 'Estuaire', description: 'du vert pâle au bleu profond',
    family: 'sequential', hueCount: 2, cvd: SAUF_TRITAN, perceptual: false, advisedFor: 'magnitude', order: 100 },
  { id: 'bugn', code: 'BuGn', label: 'Lagune', description: 'du bleu pâle au vert profond',
    family: 'sequential', hueCount: 2, cvd: SAUF_TRITAN, perceptual: false, advisedFor: 'magnitude', order: 110 },
  // ── Les 6 multi-teintes MANQUANTES (manque n°1 de l'audit).
  { id: 'ylgnbu', code: 'YlGnBu', label: 'Rivière', description: 'du jaune pâle au bleu nuit, en passant par le vert',
    family: 'sequential', hueCount: 3, cvd: SAUF_TRITAN, perceptual: false, advisedFor: 'magnitude', order: 120 },
  { id: 'bupu', code: 'BuPu', label: 'Lavande', description: 'du bleu pâle au violet profond',
    family: 'sequential', hueCount: 2, cvd: SAUF_TRITAN, perceptual: false, advisedFor: 'magnitude', order: 130 },
  { id: 'pubu', code: 'PuBu', label: 'Glacier', description: 'du violet pâle au bleu profond',
    family: 'sequential', hueCount: 2, cvd: SAUF_TRITAN, perceptual: false, advisedFor: 'magnitude', order: 140 },
  { id: 'pubugn', code: 'PuBuGn', label: 'Tourbière', description: 'du violet pâle au vert profond, en passant par le bleu',
    family: 'sequential', hueCount: 3, cvd: SAUF_TRITAN, perceptual: false, advisedFor: 'magnitude', order: 150 },
  // ⚠️ `SAUF_TRITAN` et non `MONO` (revue de code) : ces deux-là sont `hueCount: 2`, alors
  // que `MONO` documente « les rampes MONO-TEINTE sont vraies sur les trois axes ». Elles
  // portaient donc le badge le plus fort du produit (« daltonisme : les 3 types ») pendant
  // que `ylorrd` — même trajet crème/jaune → rouge sombre — était marquée attaquable en
  // tritanopie. Deux verdicts opposés pour la même course chromatique, sans justification.
  // Dans le doute on ne SUR-PROMET pas une accessibilité : le badge est vendu à un admin qui
  // ne peut pas le vérifier, et c'est le sens de l'erreur qui coûte.
  { id: 'orrd', code: 'OrRd', label: 'Terre cuite', description: "du crème à l'orange puis au rouge sombre",
    family: 'sequential', hueCount: 2, cvd: SAUF_TRITAN, perceptual: false, advisedFor: 'magnitude', order: 160 },
  { id: 'rdpu', code: 'RdPu', label: 'Fuchsia', description: 'du rose pâle au violet profond',
    family: 'sequential', hueCount: 2, cvd: SAUF_TRITAN, perceptual: false, advisedFor: 'magnitude', order: 170 },
  // ── Perceptuellement uniformes — monotones par construction, lisibles en niveaux de gris.
  { id: 'viridis', code: 'Viridis', label: 'Contraste maximal', description: 'du violet foncé au jaune vif, luminosité toujours croissante',
    family: 'sequential', hueCount: 3, cvd: SUR_TROIS_AXES, perceptual: true, advisedFor: 'magnitude', order: 200 },
  { id: 'cividis', code: 'Cividis', label: 'Bleu sable', description: 'du bleu nuit au jaune paille, optimisée pour la deutéranopie',
    family: 'sequential', hueCount: 2, cvd: SUR_TROIS_AXES, perceptual: true, advisedFor: 'magnitude', order: 210 },
  { id: 'magma', code: 'Magma', label: 'Magma', description: 'du noir au blanc rosé, en passant par le pourpre',
    family: 'sequential', hueCount: 3, cvd: SUR_TROIS_AXES, perceptual: true, advisedFor: 'magnitude', order: 220 },
  { id: 'inferno', code: 'Inferno', label: 'Fournaise', description: 'du noir au jaune pâle, en passant par le rouge',
    family: 'sequential', hueCount: 3, cvd: SUR_TROIS_AXES, perceptual: true, advisedFor: 'magnitude', order: 230 },
  { id: 'plasma', code: 'Plasma', label: 'Plasma', description: 'du bleu profond au jaune, en passant par le rose',
    family: 'sequential', hueCount: 3, cvd: SUR_TROIS_AXES, perceptual: true, advisedFor: 'magnitude', order: 240 },
  // ── Divergentes : 8 rampes pour un usage qui N'EXISTE PAS encore (aucune analyse n'a de
  //    point de bascule). Conservées — le jour où une analyse en aura un, elles seront là.
  { id: 'rdbu', code: 'RdBu', label: 'Rouge-azur', description: 'du rouge au bleu, en passant par le blanc',
    family: 'diverging', hueCount: 2, cvd: SAUF_TRITAN, perceptual: false, advisedFor: 'divergence', order: 300 },
  { id: 'brbg', code: 'BrBG', label: 'Brun-turquoise', description: 'du brun au turquoise, en passant par le blanc',
    family: 'diverging', hueCount: 2, cvd: SAUF_TRITAN, perceptual: false, advisedFor: 'divergence', order: 310 },
  { id: 'puor', code: 'PuOr', label: 'Violet-orange', description: "du violet à l'orange, en passant par le blanc",
    family: 'diverging', hueCount: 2, cvd: SAUF_TRITAN, perceptual: false, advisedFor: 'divergence', order: 320 },
  { id: 'rdylbu', code: 'RdYlBu', label: 'Rouge-bleu', description: 'du rouge au bleu, en passant par le jaune',
    family: 'diverging', hueCount: 3, cvd: SAUF_TRITAN, perceptual: false, advisedFor: 'divergence', order: 330 },
  { id: 'prgn', code: 'PRGn', label: 'Violet-vert', description: 'du violet au vert, en passant par le blanc',
    family: 'diverging', hueCount: 2, cvd: SAUF_ROUGE_VERT, perceptual: false, advisedFor: 'divergence', order: 340 },
  { id: 'piyg', code: 'PiYG', label: 'Rose-vert', description: 'du rose au vert, en passant par le blanc',
    family: 'diverging', hueCount: 2, cvd: SAUF_ROUGE_VERT, perceptual: false, advisedFor: 'divergence', order: 350 },
  { id: 'rdylgn', code: 'RdYlGn', label: 'Rouge-vert', description: 'du rouge au vert, en passant par le jaune',
    family: 'diverging', hueCount: 3, cvd: SAUF_ROUGE_VERT, perceptual: false, advisedFor: 'divergence', order: 360 },
  { id: 'spectral', code: 'Spectral', label: 'Spectre', description: 'du rouge au bleu, en passant par le jaune',
    family: 'diverging', hueCount: 3, cvd: AUCUNE, perceptual: false, advisedFor: 'divergence', order: 370 },
  // ── Arcs-en-ciel / cycliques : NON monotones en luminosité (ou à luminosité qui tourne).
  //    `advisedFor: 'none'` — c'est ce champ qui rend le cadre dataviz exécutable.
  { id: 'turbo', code: 'Turbo', label: 'Turbo', description: 'bleu, vert, jaune puis rouge, sans progression de luminosité',
    family: 'cyclical', hueCount: 3, cvd: AUCUNE, perceptual: false, advisedFor: 'none', order: 400 },
  { id: 'rainbow', code: 'Rainbow', label: 'Arc-en-ciel', description: 'toutes les teintes, sans progression de luminosité',
    family: 'cyclical', hueCount: 3, cvd: AUCUNE, perceptual: false, advisedFor: 'none', order: 410 },
  { id: 'cubehelix', code: 'Cubehelix', label: 'Hélice', description: 'teintes tournantes du noir au blanc',
    family: 'cyclical', hueCount: 3, cvd: AUCUNE, perceptual: false, advisedFor: 'none', order: 420 },
  { id: 'warm', code: 'Warm', label: 'Chaud', description: 'violet, rouge, orange puis jaune, sans progression de luminosité',
    family: 'cyclical', hueCount: 3, cvd: AUCUNE, perceptual: false, advisedFor: 'none', order: 430 },
  { id: 'cool', code: 'Cool', label: 'Froid', description: 'violet, bleu, turquoise puis vert, sans progression de luminosité',
    family: 'cyclical', hueCount: 3, cvd: AUCUNE, perceptual: false, advisedFor: 'none', order: 440 },
]

// ─── Catalogue résolu ────────────────────────────────────────────────────────

/**
 * Catalogue complet, TRIÉ par `order`. Les stops sont attachés ici — un id de métadonnée
 * sans stops généré est une erreur de build (`stops` vaudrait `undefined`), et c'est voulu :
 * une rampe sans couleur ne doit jamais atteindre une carte.
 */
export const RAMP_LIBRARY: readonly RampDef[] = [...RAMP_META]
  .sort((a, b) => a.order - b.order)
  .map((m) => ({ ...m, stops: RAMP_STOPS[m.id] }))

const RAMP_BY_ID = new Map(RAMP_LIBRARY.map((r) => [r.id, r]))

/** Rampe du catalogue, ou `undefined` si l'id est inconnu. Jamais de throw. */
export function getRamp(id: string | null | undefined): RampDef | undefined {
  return id == null ? undefined : RAMP_BY_ID.get(id)
}

// ─── Sûreté CVD + rangement par intention ────────────────────────────────────

/** Sûre sur les TROIS axes de daltonisme. Voir `RampCvd` — jamais un booléen unique. */
export function isRampCvdSafe(r: RampDef): boolean {
  return r.cvd.deutan && r.cvd.protan && r.cvd.tritan
}

/** Sections d'affichage — « rangement par intention », pas par famille technique. */
export type RampSection = 'magnitude' | 'cvd' | 'divergence' | 'deconseille'

export const RAMP_SECTION_LABEL: Record<RampSection, string> = {
  magnitude: 'Dégradés',
  cvd: 'Vision daltonienne',
  divergence: 'Divergentes',
  deconseille: 'Déconseillées pour une carte de magnitude',
}

/**
 * Section d'une rampe. Dérivée, jamais stockée : un champ de plus serait un troisième
 * endroit où dire la même chose, avec un troisième endroit où se tromper.
 *
 * ⚠️ La section « Vision daltonienne » regroupe les rampes PERCEPTUELLEMENT UNIFORMES. Ce
 * n'est PAS « la liste des rampes sûres » : les mono-teintes (Forêt, Océan, Ardoise…) le
 * sont tout autant (voir `RampCvd`), elles restent dans « Dégradés » parce qu'elles n'ont
 * pas besoin d'être cherchées là — un visiteur daltonien qui garde le défaut est déjà bien
 * servi. Le badge par rampe dit la vérité axe par axe ; la section n'est qu'un raccourci de
 * rangement, et l'ordre des tests ci-dessous fait qu'une perceptuelle déconseillée (il n'y
 * en a pas aujourd'hui) irait bien dans « Déconseillées ».
 */
export function rampSection(r: RampDef): RampSection {
  if (r.advisedFor === 'none') return 'deconseille'
  if (r.family === 'diverging') return 'divergence'
  if (r.perceptual) return 'cvd'
  return 'magnitude'
}

/** Ordre de lecture des sections. Les déconseillées EN DERNIER, jamais en tête. */
const SECTION_ORDER: readonly RampSection[] = ['magnitude', 'cvd', 'divergence', 'deconseille']

/**
 * Groupe des rampes par section, dans l'ordre de lecture, en ne rendant que les sections
 * NON VIDES. Une section vide rendrait un intertitre orphelin — pire qu'un rangement absent.
 */
export function groupRampsBySection(
  ramps: readonly RampDef[],
): { section: RampSection; label: string; ramps: RampDef[] }[] {
  return SECTION_ORDER.map((section) => ({
    section,
    label: RAMP_SECTION_LABEL[section],
    ramps: ramps.filter((r) => rampSection(r) === section),
  })).filter((g) => g.ramps.length > 0)
}

// ─── Sélection visiteur ──────────────────────────────────────────────────────

/**
 * Sélection par défaut proposée au visiteur (ADR-05) : COURTE, séquentielle, sûre.
 *
 * ⚠️ Les deux premières (Forêt/Océan) sont les défauts actuels du produit — cette story ne
 * change AUCUN défaut de rendu. C'est le seul endroit du dossier où le code existant était
 * déjà juste, et il faut le dire.
 *
 * ⚠️ L'ordre de cette liste ne fait PAS l'ordre d'affichage : c'est `order` qui l'établit
 * (`resolveVisitorRamps` re-trie). Deux sources d'ordre divergeraient au premier ajout.
 */
export const DEFAULT_VISITOR_RAMP_IDS: readonly string[] = [
  'greens', 'blues', 'ylgn', 'ylorrd', 'purples', 'greys', 'viridis',
]

export const DEFAULT_VISITOR_RAMPS: readonly RampDef[] = RAMP_LIBRARY.filter((r) =>
  DEFAULT_VISITOR_RAMP_IDS.includes(r.id),
)

/**
 * Rampes réellement proposées au visiteur, d'après la curation tenant
 * (`layers_config.ramps.allowed`).
 *
 * ⚠️ **PRÉSENCE = autorisé, ABSENCE = interdit** — donc `undefined`/`null` (aucune curation)
 * et `[]` (curation vide) sont DEUX choses différentes, et `[]` n'est JAMAIS « réparé » vers
 * le défaut. Un tenant qui coupe toutes les rampes veut couper le sélecteur, pas se le voir
 * réimposer. Même piège que `tabs: []` dans `share_config`.
 *
 * ⚠️ Un id INCONNU est filtré SILENCIEUSEMENT, sans throw : une curation écrite à la main
 * en SQL, ou survivant au retrait d'une rampe du catalogue, ne doit pas casser la sidebar
 * publique. Jamais d'erreur pour une couleur.
 *
 * Le résultat est toujours trié par `order` — l'ordre d'affichage appartient au catalogue,
 * pas à l'ordre dans lequel l'admin a coché ses cases.
 */
export function resolveVisitorRamps(allowed?: readonly string[] | null): RampDef[] {
  if (allowed == null) return [...DEFAULT_VISITOR_RAMPS]
  const voulus = new Set(allowed)
  return RAMP_LIBRARY.filter((r) => voulus.has(r.id))
}

// ─── Résolution de la rampe PEINTE ───────────────────────────────────────────

/**
 * Id réservé de la rampe du TENANT (celle réglée en `/admin/carte`, donc celle réellement
 * peinte par défaut). Jamais un id de catalogue — `getRamp('tenant')` rend `undefined`,
 * ce qui fait retomber `rampStopsFor` sur les stops tenant : le repli EST la définition.
 */
export const TENANT_RAMP_ID = 'tenant'

/**
 * **Point de résolution UNIQUE** de la rampe peinte — la carte (`Map`), la légende
 * (`ChoroplethLegend`) et le swatch de la sidebar (`ChoroplethControls`) DOIVENT passer
 * par ici.
 *
 * ⚠️ Recopier ce repli ailleurs est exactement ce qui a déjà fait mentir le swatch une fois
 * (story `backlog-couches-panneau-cosmetique`) : trois surfaces qui prétendent décrire la
 * même carte, trois calculs, deux vérités.
 *
 * ⚠️ Un `rampId` inconnu — ou pointant vers une rampe DÉCURÉE par le tenant depuis que le
 * lien a été partagé — retombe sur la rampe tenant, SANS erreur ni toast (ADR-07). Patron
 * `landingFor` : la valeur reçue est une *intention*, la valeur résolue un *effet*.
 */
export function rampStopsFor(
  tenantStops: readonly string[],
  rampId: string | null | undefined,
): readonly string[] {
  return getRamp(rampId)?.stops ?? tenantStops
}

/**
 * Rampe qui fait foi À L'INSTANT T : l'aperçu à chaud l'emporte sur le choix confirmé
 * (ADR-09). Fonction d'une ligne, exportée EXPRÈS — c'est le genre de `??` qu'on recopie
 * dans trois composants avant de découvrir qu'un seul des trois a été corrigé.
 *
 * ⚠️ `preview` vaut `null` quand aucun aperçu n'est en cours — jamais `undefined`. C'est ce
 * qui permet à `TENANT_RAMP_ID` d'être une valeur d'aperçu comme une autre : survoler
 * l'entrée épinglée doit REVENIR aux couleurs du tenant, pas « ne rien faire ».
 */
export function effectiveRampId(
  selected: string | null,
  preview: string | null,
): string | null {
  return preview ?? selected
}
