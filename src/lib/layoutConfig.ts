// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * L'ordre des graphiques et leur rangement en sections, par monde : noyau PUR de
 * `admin_config['layout_config']` (story `backlog-sommaire-4-contrat-layout-config`).
 *
 * ⚠️ **Aucun `pool`, aucun React** (méta-patron 2, comme `kpiPlacement.ts`) : les pages et l'écran
 * admin le consomment côté client. La forme, les constantes et `aplatirMonde` vivent dans le module
 * feuille `layoutMonde.ts`, réexporté ici : `@/lib/layoutConfig` reste le point d'import ordinaire.
 *
 * ⛔ **Sens d'import** : ce module importe `ficheVisibility.ts` (dérivation de l'ordre espèce).
 * `ficheVisibility.ts` ne doit jamais l'importer à l'exécution, sinon cycle ; il importe
 * `layoutMonde.ts`, qui n'importe rien.
 *
 * Quatre fonctions, quatre usages, à ne pas confondre :
 * - `resolveLayoutConfig` sert un **rendu** : dérivation, règle 6 et défauts matérialisés ;
 * - `sanitizeStoredLayoutConfig` sert un **re-post** de l'écran : préserve l'absence, écarte
 *   l'illégal, et rend **tel quel** un monde `illisible` ;
 * - `retirerInconnus` sert le geste « Retirer les réglages inconnus » : la seule sortie d'un monde
 *   `illisible` ;
 * - `proposerLayout` sert « Partir des sections proposées ».
 *
 * ⛔ **Ne jamais poster la sortie du résolveur** (méta-patron 6) : elle figerait en base la
 * dérivation et les défauts de présentation.
 *
 * Règle de lecture, en une phrase : **ce que le code ne connaît pas, il le lit au mieux et ne
 * l'écrit jamais.** Une version, un type de bloc, une clé ou une disposition inconnus rendent le
 * monde `illisible` ; une valeur illisible sur un champ connu est écartée champ par champ.
 *
 * Doc de la clé : `docs/admin-config/layout-config.md`. Pourquoi : `docs/adr/sommaire-layout-config-sections.md`.
 */
import { MONDES, type Monde } from './appModeCore'
import { CLES_HORS_SOMMAIRE, SECTION_LABELS, SECTION_ORDER, sectionOf, type SectionId } from './charts/sections'
import { STATS_REGISTRY } from './statsRegistry'
import { SENS_RANG_SEUIL, TAXON_RANGS_SUPRA } from './taxonRang'
import { ficheAdminEditorOrder } from './visu/ficheVisibility'
import { DISPONIBILITES } from './visu/toggleableVisu'
import {
  COULEURS_SECTION,
  DISPOSITIONS,
  FORME_ID_SECTION,
  LONGUEUR_MAX_DESCRIPTION_SECTION,
  LONGUEUR_MAX_TITRE_SECTION,
  MAX_SECTIONS_PAR_MONDE,
  ORDRES,
  POSITIONS_BOUTON,
  PRESENTATION_PAR_DEFAUT,
  SECTIONS_OUVERTES,
  TITRES,
  aplatirMonde,
  type BlocContenu,
  type BlocDuMonde,
  type BlocSectionEspece,
  type BlocStat,
  type LayoutMonde,
  type LayoutMondeResolu,
  type LayoutStocke,
  type PresentationResolue,
  type PresentationTerritoire,
} from './layoutMonde'

export * from './layoutMonde'

type Objet = Record<string, unknown>

const estObjet = (v: unknown): v is Objet => typeof v === 'object' && v !== null && !Array.isArray(v)
const dans = <T extends string>(liste: readonly T[], v: unknown): v is T =>
  typeof v === 'string' && (liste as readonly string[]).includes(v)
const stat = (cle: string): BlocStat => ({ type: 'stat', cle })


// ─── Catalogue ───────────────────────────────────────────────────────────────

const catalogues = new Map<Monde, { ordre: readonly string[]; cles: ReadonlySet<string> }>()

function catalogue(monde: Monde) {
  let c = catalogues.get(monde)
  if (!c) {
    const ordre = Object.freeze(
      monde === 'territoire' ? STATS_REGISTRY.map((s) => s.key) : ficheAdminEditorOrder([]),
    )
    c = { ordre, cles: new Set(ordre) }
    catalogues.set(monde, c)
  }
  return c
}

/**
 * Les clés qu'un monde peut ranger, **ordonnées** : l'ordre de `STATS_REGISTRY` pour `territoire`
 * (projection de `ORIGINAL_ORDER`, qui n'est pas exporté), `ficheAdminEditorOrder()` sans réglage
 * pour `espece`. Le schéma d'écriture et la réconciliation lisent cette fonction, jamais une copie.
 */
export function catalogueDuMonde(monde: Monde): readonly string[] {
  return catalogue(monde).ordre
}

/** Forme de comparaison des titres de section : unicité après `trim`, sans tenir compte de la casse. */
export function cleTitreSection(titre: string): string {
  return titre.trim().toLocaleLowerCase('fr')
}

// ─── Dérivation historique (AC6) ─────────────────────────────────────────────

/**
 * Territoire : l'ordre de la page publique, qui trie `stats_config` par `order` (`adminSlice.ts`).
 * `order` illisible rangé en fin, à son indice ; doublon : première occurrence de l'ordre trié ;
 * puis les clés du registre absentes. Ne lit QUE `order`.
 */
function deriverTerritoire(statsConfig: unknown): string[] {
  const { ordre, cles } = catalogue('territoire')
  const lues: { cle: string; rang: number | null; indice: number }[] = []
  if (Array.isArray(statsConfig)) {
    statsConfig.forEach((e, indice) => {
      if (!estObjet(e) || typeof e.key !== 'string' || !cles.has(e.key)) return
      const rang = typeof e.order === 'number' && Number.isFinite(e.order) ? e.order : null
      lues.push({ cle: e.key, rang, indice })
    })
  }
  lues.sort((a, b) => {
    if (a.rang === null || b.rang === null) {
      if (a.rang !== null) return -1
      if (b.rang !== null) return 1
      return a.indice - b.indice
    }
    return a.rang - b.rang || a.indice - b.indice
  })
  return [...new Set([...lues.map((l) => l.cle), ...ordre])]
}

/**
 * Espèce : `ficheAdminEditorOrder(fiche)`. `fiche` n'est gardé que s'il est un tableau de chaînes,
 * `[]` sinon : un JSONB abîmé se lit comme « aucun ordre stocké », jamais comme une levée.
 */
function deriverEspece(visuConfig: unknown): string[] {
  // layout-exempt: dérivation historique, seul lecteur permanent de `visu_config.order.fiche`
  const fiche = estObjet(visuConfig) && estObjet(visuConfig.order) ? visuConfig.order.fiche : undefined
  const lisible = Array.isArray(fiche) && fiche.every((k) => typeof k === 'string')
  return ficheAdminEditorOrder(lisible ? (fiche as string[]) : [])
}

// ─── Lecture d'une ligne et d'un monde ───────────────────────────────────────

const VERSION_INCONNUE = Symbol('version inconnue')

/** Les mondes d'une ligne v1, `VERSION_INCONNUE`, ou `null` si la ligne ne porte rien de lisible. */
function lireLigne(stored: unknown): Objet | typeof VERSION_INCONNUE | null {
  if (!estObjet(stored) || stored.version === undefined) return null
  if (stored.version !== 1) return VERSION_INCONNUE
  return estObjet(stored.mondes) ? stored.mondes : null
}

const CLES_MONDE = ['blocs', 'presentation']
const CLES_STAT = ['type', 'cle']
// Les trois réglages de disponibilité sont CONNUS sur les deux mondes : sur `territoire` ils sont
// écartés (règle 5), pas signalés inconnus.
const CLES_SECTION = ['type', 'id', 'titre', 'description', 'style', 'blocs', 'disponibilite', 'min_rang', 'min_rang_sens']
const CLES_STYLE = ['couleur']
// `ordre` est connu sous `espece` aussi : il y est ignoré (D-S12), pas signalé inconnu. Les deux
// derniers servent la disposition `lateral` (story `backlog-bandeau-1`), inertes sous `classique`.
const CLES_PRESENTATION = ['disposition', 'titres', 'ordre', 'sommaire', 'section_initiale', 'sections_ouvertes']
const CLES_SOMMAIRE = ['description', 'pilules', 'position_bouton']

interface AnalyseMonde<M extends Monde> {
  /** Ce monde porte au moins un inconnu : il ne sera jamais réécrit. */
  illisible: boolean
  inconnus: string[]
  /** Les blocs stockés réconciliés (règles 1 à 5 et 7, sans la règle 6), absents si illisibles. */
  blocs: BlocDuMonde<M>[] | undefined
  /** La présentation stockée, champs illégaux écartés, absence préservée. */
  presentation: LayoutMonde<M>['presentation'] | undefined
}

function signalerInconnues(objet: Objet, connues: readonly string[], chemin: string, inconnus: string[]) {
  for (const cle of Object.keys(objet)) if (!connues.includes(cle)) inconnus.push(`${chemin}.${cle}`)
}

/**
 * Lit un monde stocké, sans dérivation ni défaut. Partagée par le résolveur, l'assainisseur et
 * `retirerInconnus` : les trois lisent donc les mêmes blocs et voient les mêmes inconnus.
 */
function analyserMonde<M extends Monde>(monde: M, valeur: unknown): AnalyseMonde<M> {
  const inconnus: string[] = []
  if (!estObjet(valeur)) return { illisible: false, inconnus, blocs: undefined, presentation: undefined }
  const prefixe = `mondes.${monde}`
  signalerInconnues(valeur, CLES_MONDE, prefixe, inconnus)
  const blocs = Array.isArray(valeur.blocs) ? reconcilier(monde, valeur.blocs, prefixe, inconnus) : undefined
  const presentation = estObjet(valeur.presentation)
    ? lirePresentation(monde, valeur.presentation, `${prefixe}.presentation`, inconnus)
    : undefined
  // Un pointeur qui ne désigne aucune section lisible des blocs stockés est écarté ICI, pour les
  // trois usages à la fois : l'assainisseur ne re-poste jamais un pointeur que l'écriture refuserait.
  // Ce n'est pas un inconnu : le monde reste lisible.
  if (presentation?.section_initiale !== undefined && !idsDesSections(blocs).has(presentation.section_initiale)) {
    delete presentation.section_initiale
  }
  return { illisible: inconnus.length > 0, inconnus, blocs, presentation }
}

/** Les `id` des sections de blocs lus (vide sans blocs : un monde dérivé n'a aucune section). */
function idsDesSections(blocs: readonly { type: string; id?: string }[] | undefined): Set<string> {
  return new Set((blocs ?? []).flatMap((b) => (b.type === 'section' && typeof b.id === 'string' ? [b.id] : [])))
}

/**
 * Règles 1 à 5 et 7 d'AC7 (la règle 6 est au résolveur). Aucune stat du catalogue n'est perdue : une
 * section écartée cède ses stats à sa position.
 */
function reconcilier<M extends Monde>(monde: M, liste: unknown[], prefixe: string, inconnus: string[]): BlocDuMonde<M>[] {
  const { cles: catalogueCles } = catalogue(monde)
  const clesVues = new Set<string>()
  const idsVus = new Set<string>()
  const titresVus = new Set<string>()
  const racine: BlocDuMonde<M>[] = []

  const lireStat = (b: Objet, chemin: string, dest: BlocContenu[]) => {
    signalerInconnues(b, CLES_STAT, chemin, inconnus)
    // Règle 2 (hors catalogue) et règle 3 (première occurrence).
    if (typeof b.cle !== 'string' || !catalogueCles.has(b.cle) || clesVues.has(b.cle)) return
    clesVues.add(b.cle)
    dest.push(stat(b.cle))
  }

  const signalerSection = (b: Objet, chemin: string) => {
    signalerInconnues(b, CLES_SECTION, chemin, inconnus)
    if (estObjet(b.style)) signalerInconnues(b.style, CLES_STYLE, `${chemin}.style`, inconnus)
  }

  /** Le contenu d'une section, ou celui d'une section aplatie : jamais une section de plus. */
  const lireContenu = (items: unknown, chemin: string, dest: BlocContenu[]) => {
    if (!Array.isArray(items)) return
    items.forEach((b, i) => {
      const cheminBloc = `${chemin}[${i}]`
      if (!estObjet(b) || typeof b.type !== 'string') return
      if (b.type === 'stat') return lireStat(b, cheminBloc, dest)
      // Règle 1 : type inconnu ignoré, le monde devient illisible.
      if (b.type !== 'section') return void inconnus.push(cheminBloc)
      // Règle 4 : une section imbriquée cède ses stats à sa place.
      signalerSection(b, cheminBloc)
      lireContenu(b.blocs, `${cheminBloc}.blocs`, dest)
    })
  }

  let nbSections = 0
  liste.forEach((b, i) => {
    const chemin = `${prefixe}.blocs[${i}]`
    if (!estObjet(b) || typeof b.type !== 'string') return
    if (b.type === 'stat') return lireStat(b, chemin, racine as BlocContenu[])
    if (b.type !== 'section') return void inconnus.push(chemin)
    signalerSection(b, chemin)
    const tete = nbSections < MAX_SECTIONS_PAR_MONDE ? lireTeteSection(monde, b, idsVus, titresVus) : null
    if (!tete) {
      // Règle 4 : section illisible, ou au-delà de la 30ᵉ, aplatie à sa position.
      lireContenu(b.blocs, `${chemin}.blocs`, racine as BlocContenu[])
      return
    }
    nbSections++
    idsVus.add(tete.section.id)
    titresVus.add(tete.cleTitre)
    lireContenu(b.blocs, `${chemin}.blocs`, tete.section.blocs)
    // Règle 7 : une section vide est gardée.
    racine.push(tete.section as BlocDuMonde<M>)
  })
  return racine
}

/** L'en-tête d'une section lisible (règle 4), attributs optionnels écartés champ par champ (règle 5). */
function lireTeteSection(monde: Monde, b: Objet, idsVus: ReadonlySet<string>, titresVus: ReadonlySet<string>) {
  if (typeof b.id !== 'string' || !FORME_ID_SECTION.test(b.id) || idsVus.has(b.id)) return null
  if (typeof b.titre !== 'string') return null
  const titre = b.titre.trim()
  if (titre.length < 1 || titre.length > LONGUEUR_MAX_TITRE_SECTION) return null
  const cleTitre = cleTitreSection(titre)
  if (titresVus.has(cleTitre)) return null

  const section: BlocSectionEspece = { type: 'section', id: b.id, titre, blocs: [] }
  if (typeof b.description === 'string' && b.description.length <= LONGUEUR_MAX_DESCRIPTION_SECTION) {
    section.description = b.description
  }
  if (estObjet(b.style) && dans(COULEURS_SECTION, b.style.couleur)) section.style = { couleur: b.style.couleur }
  if (monde === 'espece') {
    if (dans(DISPONIBILITES, b.disponibilite)) section.disponibilite = b.disponibilite
    if (dans(TAXON_RANGS_SUPRA, b.min_rang)) section.min_rang = b.min_rang
    if (dans(SENS_RANG_SEUIL, b.min_rang_sens)) section.min_rang_sens = b.min_rang_sens
  }
  return { section, cleTitre }
}

/**
 * La présentation stockée, champs illégaux écartés et absence préservée. Une `disposition` chaîne
 * hors `DISPOSITIONS` n'est pas écartée en silence : elle rend le monde illisible (A4-2).
 */
function lirePresentation(monde: Monde, p: Objet, chemin: string, inconnus: string[]): PresentationTerritoire {
  signalerInconnues(p, CLES_PRESENTATION, chemin, inconnus)
  const out: PresentationTerritoire = {}
  if (typeof p.disposition === 'string') {
    if (dans(DISPOSITIONS, p.disposition)) out.disposition = p.disposition
    else inconnus.push(`${chemin}.disposition`)
  }
  if (dans(TITRES, p.titres)) out.titres = p.titres
  if (monde === 'territoire' && dans(ORDRES, p.ordre)) out.ordre = p.ordre
  if (estObjet(p.sommaire)) {
    signalerInconnues(p.sommaire, CLES_SOMMAIRE, `${chemin}.sommaire`, inconnus)
    const s: NonNullable<PresentationTerritoire['sommaire']> = {}
    if (typeof p.sommaire.description === 'boolean') s.description = p.sommaire.description
    if (typeof p.sommaire.pilules === 'boolean') s.pilules = p.sommaire.pilules
    if (dans(POSITIONS_BOUTON, p.sommaire.position_bouton)) s.position_bouton = p.sommaire.position_bouton
    out.sommaire = s
  }
  // Forme seule ici ; l'existence de la section est vérifiée par `analyserMonde`, qui a les blocs.
  if (typeof p.section_initiale === 'string' && FORME_ID_SECTION.test(p.section_initiale)) out.section_initiale = p.section_initiale
  if (dans(SECTIONS_OUVERTES, p.sections_ouvertes)) out.sections_ouvertes = p.sections_ouvertes
  return out
}

/** Les défauts d'AC8, sous les champs lus. Objet neuf : les défauts gelés ne sont jamais partagés. */
function resoudrePresentation<M extends Monde>(monde: M, p: PresentationTerritoire | undefined): PresentationResolue<M> {
  const d = PRESENTATION_PAR_DEFAUT[monde]
  const base = {
    disposition: p?.disposition ?? d.disposition,
    titres: p?.titres ?? d.titres,
    sommaire: { ...d.sommaire, ...p?.sommaire },
    sections_ouvertes: p?.sections_ouvertes ?? d.sections_ouvertes,
    // Aucun défaut : absent, le rendu ouvre la première section servie qui a des données (D-S23).
    ...(p?.section_initiale !== undefined ? { section_initiale: p.section_initiale } : {}),
  }
  return (monde === 'territoire'
    ? { ...base, ordre: p?.ordre ?? PRESENTATION_PAR_DEFAUT.territoire.ordre }
    : base) as PresentationResolue<M>
}

// ─── Le résolveur (AC5 à AC8) ────────────────────────────────────────────────

/**
 * Le layout d'un monde, prêt à rendre. **Ne lève jamais**, sur tout JSONB.
 *
 * ⛔ **Les trois arguments sont requis**, jamais optionnels (leçon `resolveKpiPlacement`) : un
 * câblage oublié ne doit pas compiler en rendant le statu quo. Passer `undefined` explicitement
 * reste légal ; l'oublier ne l'est pas.
 *
 * Sans blocs lisibles, la racine plate dérivée de l'ordre historique, aucune section (D-S4). Avec,
 * la réconciliation d'AC7, dont la règle 6 : les clés du catalogue absentes vont en fin de racine,
 * listées dans `ajoutees`.
 */
export function resolveLayoutConfig<M extends Monde>(
  monde: M,
  stored: unknown,
  historique: { stats_config: unknown; visu_config: unknown },
): LayoutMondeResolu<M> {
  const deriver = (): BlocDuMonde<M>[] =>
    (monde === 'territoire' ? deriverTerritoire(historique.stats_config) : deriverEspece(historique.visu_config)).map(stat)

  const mondes = lireLigne(stored)
  if (mondes === VERSION_INCONNUE) {
    // Le code ne lit pas une forme qu'il ne connaît pas : dérivation, défauts, jamais réécrite.
    return { blocs: deriver(), presentation: resoudrePresentation(monde, undefined), origine: 'illisible', ajoutees: [], inconnus: ['version'] }
  }
  const analyse = analyserMonde(monde, mondes?.[monde])
  const ajoutees: string[] = []
  // Un monde sans aucun bloc lisible (`blocs: []`, ou rien que des blocs écartés) n'a rien rangé :
  // il garde l'ordre historique au lieu de recevoir tout le catalogue par la règle 6, sans signal.
  const lisibles = analyse.blocs && analyse.blocs.length > 0 ? analyse.blocs : undefined
  let blocs = lisibles
  if (blocs) {
    const ranges = new Set(aplatirMonde({ blocs }))
    for (const cle of catalogueDuMonde(monde)) {
      if (ranges.has(cle)) continue
      blocs.push(stat(cle))
      ajoutees.push(cle)
    }
  } else {
    blocs = deriver()
  }
  return {
    blocs,
    presentation: resoudrePresentation(monde, analyse.presentation),
    origine: analyse.illisible ? 'illisible' : lisibles ? 'reglee' : 'derivee',
    ajoutees,
    inconnus: analyse.inconnus,
  }
}

// ─── L'assainisseur de re-post (AC9) ─────────────────────────────────────────

/**
 * Nettoie la ligne STOCKÉE pour que l'écran la re-poste : rend `{}` ou `{ version: 1, mondes }`.
 *
 * ⚠️ **Ce n'est pas le résolveur** : il préserve l'absence (monde absent, champ absent) et ne
 * matérialise ni défaut, ni dérivation, ni règle 6. Il écarte l'illégal sans le clamper.
 *
 * ⛔ **Un monde `illisible` est rendu tel quel, même référence**, et une ligne de version inconnue
 * aussi : c'est la seule défense contre l'effacement silencieux après un retour arrière de
 * déploiement. D'où le type de retour, qui n'est pas toujours un `LayoutStocke`.
 *
 * Un monde que ce code ne nomme pas (`mondes.carte`) et une clé inconnue à la racine de la ligne sont
 * écartés : l'écriture est par monde (story `backlog-sommaire-5`), elle ne réécrit pas la racine.
 *
 * ⛔ **Argument requis** : un écran qui oublierait l'état persisté re-posterait `{}`.
 */
export function sanitizeStoredLayoutConfig(stored: unknown): LayoutStocke | Readonly<Record<string, unknown>> {
  const mondes = lireLigne(stored)
  if (mondes === VERSION_INCONNUE) return stored as Readonly<Record<string, unknown>>
  if (!mondes) return {}
  const out: Record<string, unknown> = {}
  for (const monde of MONDES) {
    const valeur = mondes[monde]
    if (!estObjet(valeur)) continue
    const analyse = analyserMonde(monde, valeur)
    if (analyse.illisible) {
      out[monde] = valeur
      continue
    }
    const propre: Objet = {}
    if (analyse.blocs) propre.blocs = analyse.blocs
    if (analyse.presentation) propre.presentation = analyse.presentation
    out[monde] = propre
  }
  return { version: 1, mondes: out } as LayoutStocke
}

/**
 * La sortie d'un monde `illisible` (A4-5) : un monde STOCKÉ, que le geste « Retirer les réglages
 * inconnus » poste à la place du monde lu.
 *
 * - `blocs` : le rangement lu au mieux (sans la règle 6 ni la dérivation), présent seulement si le
 *   monde stockait des blocs lisibles. Sans eux, le monde remplacé se dérive, comme avant.
 * - `presentation` : la présentation stockée sans ses inconnus, ni une disposition hors
 *   `DISPOSITIONS`, ni un pointeur `section_initiale` qui ne désigne aucune section lisible ; `{}` si
 *   rien ne reste, jamais un défaut matérialisé.
 *
 * Propriétés (tests) : la sortie passe le schéma du monde, et le monde remplacé par elle se résout
 * avec une origine autre que `illisible`.
 */
export function retirerInconnus<M extends Monde>(
  monde: M,
  stored: unknown,
): Omit<LayoutMonde<M>, 'presentation'> & { presentation: NonNullable<LayoutMonde<M>['presentation']> } {
  const mondes = lireLigne(stored)
  const analyse = analyserMonde(monde, mondes === VERSION_INCONNUE ? undefined : mondes?.[monde])
  const presentation = { ...(analyse.presentation ?? {}) } as NonNullable<LayoutMonde<M>['presentation']>
  return (analyse.blocs ? { blocs: analyse.blocs, presentation } : { presentation }) as Omit<LayoutMonde<M>, 'presentation'> & {
    presentation: NonNullable<LayoutMonde<M>['presentation']>
  }
}

// ─── Proposition et générateur d'id (AC10, AC10 bis) ─────────────────────────

const ALPHABET_ID = 'abcdefghijklmnopqrstuvwxyz0123456789'
const LONGUEUR_ALEA_ID = 10
const ESSAIS_MAX = 100

/**
 * Le **seul** générateur d'`id` de section : l'éditeur (story `backlog-sommaire-14b`) et
 * `proposerLayout` le reçoivent, jamais une copie. Retire sur collision avec `existants`.
 * L'aléatoire est injecté (pureté, tests déterministes) ; en production, `Math.random`.
 *
 * Lève après 100 tirages en collision : seul un aléatoire défaillant y arrive, et une boucle infinie
 * dans l'écran admin serait pire qu'une erreur.
 */
export function genererIdSection(existants: ReadonlySet<string>, aleatoire: () => number): string {
  for (let essai = 0; essai < ESSAIS_MAX; essai++) {
    let id = 'sec-'
    for (let i = 0; i < LONGUEUR_ALEA_ID; i++) {
      const x = aleatoire()
      const rang = Number.isFinite(x) ? Math.floor(x * ALPHABET_ID.length) : 0
      id += ALPHABET_ID[Math.min(ALPHABET_ID.length - 1, Math.max(0, rang))]
    }
    if (!existants.has(id)) return id
  }
  throw new Error(`genererIdSection : ${ESSAIS_MAX} tirages en collision, l'aléatoire est défaillant`)
}

/**
 * « Partir des sections proposées » : range `ordre` dans les sept sections de lecture de
 * `sections.ts`, devenues une **proposition**. Rend un monde STOCKÉ, accepté par le schéma.
 *
 * - les clés de `CLES_HORS_SOMMAIRE` restent à la racine, en tête ;
 * - une clé que `sectionOf` ne connaît pas reste à la racine, après elles, à sa place relative ;
 * - les autres vont dans une section par `SectionId`, dans l'ordre `SECTION_ORDER`, titrée par
 *   `SECTION_LABELS`, l'ordre reçu conservé ; une section que rien ne peuple n'est pas créée ;
 * - une clé hors catalogue du monde, ou déjà vue, est écartée.
 *
 * `genererId` reçoit les `id` déjà attribués ; un `id` en double ou hors forme est retiré.
 */
export function proposerLayout<M extends Monde>(
  monde: M,
  ordre: readonly string[],
  genererId: (existants: ReadonlySet<string>) => string,
): { blocs: BlocDuMonde<M>[] } {
  const { cles: catalogueCles } = catalogue(monde)
  const vues = new Set<string>()
  const enTete: string[] = []
  const sansSection: string[] = []
  const parSection = new Map<SectionId, string[]>()
  for (const cle of ordre) {
    if (!catalogueCles.has(cle) || vues.has(cle)) continue
    vues.add(cle)
    if (CLES_HORS_SOMMAIRE.has(cle)) {
      enTete.push(cle)
      continue
    }
    const sectionId = sectionOf(cle)
    if (!sectionId) sansSection.push(cle)
    else parSection.set(sectionId, [...(parSection.get(sectionId) ?? []), cle])
  }

  const ids = new Set<string>()
  const nouvelId = () => {
    for (let essai = 0; essai < ESSAIS_MAX; essai++) {
      const id = genererId(ids)
      if (FORME_ID_SECTION.test(id) && !ids.has(id)) {
        ids.add(id)
        return id
      }
    }
    throw new Error(`proposerLayout : ${ESSAIS_MAX} id de section refusés (doublon ou hors forme)`)
  }
  const sections = SECTION_ORDER.filter((id) => parSection.has(id)).map(
    (id): BlocSectionEspece => ({ type: 'section', id: nouvelId(), titre: SECTION_LABELS[id], blocs: parSection.get(id)!.map(stat) }),
  )
  return { blocs: [...enTete.map(stat), ...sansSection.map(stat), ...sections] as BlocDuMonde<M>[] }
}

// ─── L'écriture par monde (story backlog-sommaire-5) ─────────────────────────

/**
 * La clé d'API LOGIQUE qu'écrivent les écrans : un monde de `layout_config`, jamais la clé entière
 * (patron `KPI_PLACEMENT_SURFACE_API_KEY`). ⛔ Toujours cette constante, jamais le littéral : deux
 * littéraux finiraient par diverger, et une garde de dépôt interdit l'écriture entière depuis
 * `src/**` (`layoutConfigEcriture.test.ts`).
 */
export const LAYOUT_CONFIG_MONDE_API_KEY = 'layout_config_monde'

/**
 * Les deux feuilles d'un monde, chacune écrite ENTIÈRE par son propre `jsonb_set` : l'arbre des
 * blocs (stories 14a et 14b) et la présentation (story 15) se règlent sur une même page, mais un
 * enregistrement de l'un ne renvoie pas l'autre. Liste fermée, interpolée dans le chemin SQL.
 */
export const FEUILLES_MONDE_LAYOUT = ['blocs', 'presentation'] as const

/**
 * Les **portées** de la clé logique : une version par monde (jeton md5 du monde, calculé dans la
 * base). Le nom de portée devient le suffixe du jeton servi par le GET et rendu par le lot
 * (`layout_config_monde.espece`). Constantes interpolées dans le chemin SQL, jamais le payload.
 */
export const CHEMINS_LAYOUT_CONFIG_MONDE: Readonly<Record<Monde, readonly ['mondes', Monde]>> = Object.freeze({
  territoire: Object.freeze(['mondes', 'territoire'] as const),
  espece: Object.freeze(['mondes', 'espece'] as const),
})

/** Un refus d'écraser : la raison, le monde visé (absent pour un refus de la ligne), ce qui serait perdu. */
export interface RefusEcrasement {
  raison: string
  champ?: `mondes.${Monde}`
  inconnus: string[]
}

const RAISON_ILLISIBLE =
  'Ce réglage contient des éléments que cette version de l’observatoire ne sait pas lire. ' +
  'L’enregistrer les effacerait : rien n’a été enregistré.'

/**
 * **Faut-il refuser d'écrire ce fragment par-dessus la ligne stockée ?** Verdict PUR, appelé par le
 * `verifier` de l'écriture, sous le verrou du lot, sur la valeur même qu'on va remplacer.
 *
 * Refus quand :
 * - la ligne porte une `version` inconnue (le réglage d'un code plus récent) ;
 * - la ligne porte `mondes` sans `version` (R4-2 : l'écriture ne la tamponne jamais en v1) ;
 * - un monde que le fragment ÉCRIT est `illisible` au sens de `resolveLayoutConfig`, clé inconnue
 *   comprise (R4-17). Un monde illisible que le fragment n'écrit pas ne bloque rien.
 *
 * Les formes que le résolveur ne classe pas `illisible` (valeur scalaire, `mondes` scalaire, monde
 * scalaire) ne sont pas refusées : l'écriture les répare par son repli `{}`.
 *
 * `ecraserIllisible` lève le seul refus d'un monde : c'est le geste « Retirer les réglages
 * inconnus » (story 14a), qui remplace le monde entier par sa lecture au mieux. Il ne lève jamais
 * un refus de la ligne, qu'aucune écriture par monde ne rendrait lisible.
 */
export function refusEcrasement(
  stocke: unknown,
  fragment: { mondes: Partial<Record<Monde, unknown>> },
  options: { ecraserIllisible?: boolean } = {},
): RefusEcrasement | null {
  if (estObjet(stocke)) {
    if (stocke.version !== undefined && stocke.version !== 1) return { raison: RAISON_ILLISIBLE, inconnus: ['version'] }
    if (stocke.version === undefined && stocke.mondes !== undefined) return { raison: RAISON_ILLISIBLE, inconnus: ['version'] }
  }
  if (options.ecraserIllisible) return null
  for (const monde of MONDES) {
    if (fragment.mondes[monde] === undefined) continue
    const lu = resolveLayoutConfig(monde, stocke, { stats_config: undefined, visu_config: undefined })
    if (lu.origine === 'illisible') return { raison: RAISON_ILLISIBLE, champ: `mondes.${monde}`, inconnus: lu.inconnus }
  }
  return null
}

/** Le message du refus d'un pointeur de section, partagé par le schéma d'écriture et `verifier`. */
export const messagePointeurAbsent = (id: string) => `la section « ${id} » n'existe pas dans ce monde`

/**
 * **Le pointeur de section d'une présentation postée SEULE désigne-t-il une section du monde ?**
 * Verdict PUR (story `backlog-bandeau-1`), appelé par le `verifier` de l'écriture par monde, sous le
 * verrou, après `refusEcrasement`.
 *
 * Le schéma contrôle le pointeur quand le fragment porte aussi les `blocs` du monde ; il ne voit pas
 * les blocs stockés. Ici, un monde du fragment qui porte `presentation.section_initiale` SANS `blocs`
 * est comparé aux sections lisibles des blocs stockés (`analyserMonde`, la lecture du résolveur).
 *
 * ⛔ Un fragment de `blocs` seuls n'est jamais contrôlé : un pointeur stocké qui ne désigne plus rien
 * est écarté à la lecture, et le refuser bloquerait l'admin sur un réglage posé en `psql`. L'éditeur
 * vide le pointeur de la section qu'il supprime (`modifierBlocs`), et poste alors les deux feuilles.
 */
export function refusPointeurSection(
  stocke: unknown,
  fragment: { mondes: Partial<Record<Monde, unknown>> },
): { champ: `mondes.${Monde}.presentation.section_initiale`; raison: string } | null {
  const mondes = lireLigne(stocke)
  for (const monde of MONDES) {
    const ecrit = fragment.mondes[monde]
    if (!estObjet(ecrit) || ecrit.blocs !== undefined || !estObjet(ecrit.presentation)) continue
    const id = ecrit.presentation.section_initiale
    if (typeof id !== 'string') continue
    const lus = analyserMonde(monde, mondes === VERSION_INCONNUE ? undefined : mondes?.[monde]).blocs
    if (!idsDesSections(lus).has(id)) return { champ: `mondes.${monde}.presentation.section_initiale`, raison: messagePointeurAbsent(id) }
  }
  return null
}
