// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Forme de `admin_config['layout_config']` : constantes, types et aplatissement. **Module feuille**
 * (story `backlog-sommaire-4-contrat-layout-config`, AC1 bis).
 *
 * ⛔ **Aucun import à l'exécution ici, seulement des `import type`.** C'est ce qui permet aux
 * bascules des lecteurs (stories `backlog-sommaire-9` et `-10`) d'importer `LayoutMondePublic` et
 * `aplatirMonde` depuis `ficheVisibility.ts` sans cycle : le noyau `layoutConfig.ts` importe
 * `ficheVisibility.ts` (dérivation de l'ordre espèce), ce module-ci n'importe rien.
 *
 * Le point d'import ordinaire reste `@/lib/layoutConfig`, qui réexporte tout ce module. Le pourquoi
 * de la clé : `docs/adr/sommaire-layout-config-sections.md` ; sa forme : `docs/admin-config/layout-config.md`.
 */
import type { Monde } from './appModeCore'
import type { VariableEmise } from './themeResolve'
import type { Disponibilite } from './visu/toggleableVisu'
import type { RangSeuilSens, TaxonRangSupra } from './taxonRang'

// ─── Énumérations ────────────────────────────────────────────────────────────

/**
 * Les types de bloc que ce code sait lire. Un type absent d'ici, trouvé en base, rend son monde
 * `illisible` : lu au mieux, jamais réécrit. Ajouter un type : checklist « Ajouter un type de
 * bloc » de la doc de la clé.
 */
export const TYPES_BLOC = ['stat', 'section'] as const

/**
 * Couleurs d'une section. Un jeton n'entre ici qu'avec son **encre du site** nommée : le titre et
 * le trait de section lisent `encreSite`, la couleur brute ne sert qu'aux surfaces qui la mesurent.
 * Couleur absente = la section hérite ; jamais `'accent'` matérialisé.
 */
export const JETONS_COULEUR_SECTION = {
  accent: { couleur: '--color-accent', encreSite: '--color-accent-ink-site' },
  primaire: { couleur: '--color-primary', encreSite: '--color-primary-ink-site' },
} as const satisfies Record<string, { couleur: VariableEmise; encreSite: VariableEmise }>

export type CouleurSection = keyof typeof JETONS_COULEUR_SECTION

/** Les membres de `style.couleur`, dérivés de la table des jetons, jamais recopiés. */
export const COULEURS_SECTION = Object.keys(JETONS_COULEUR_SECTION) as [CouleurSection, ...CouleurSection[]]

/**
 * Les dispositions qu'un monde peut porter : `classique` (« Tableau de bord ») et `lateral`
 * (« Bandeau latéral »). Une seule liste, lue par le noyau et par les schémas d'écriture et
 * d'aperçu (story `backlog-bandeau-5` : `lateral` est écrivable depuis que le bandeau latéral
 * existe). Une disposition chaîne hors de cette liste rend le monde `illisible`, pour qu'un code
 * plus ancien n'efface jamais la suivante.
 */
export const DISPOSITIONS = ['classique', 'lateral'] as const
/** Où s'affichent les titres de section (disposition `classique`). */
export const TITRES = ['page', 'sommaire'] as const
/** Qui ordonne les graphiques d'une section, côté territoire seulement. */
export const ORDRES = ['admin', 'visiteur'] as const
/** Position du bouton Sommaire sur les grands écrans. */
export const POSITIONS_BOUTON = ['gauche', 'centre', 'droite'] as const
/**
 * Combien de sections la disposition `lateral` ouvre à la fois : au choix du visiteur (interrupteur
 * « Une à la fois / Toutes », la page s'ouvre en « Une à la fois »), toujours une, toujours toutes.
 * Inerte sous `classique`.
 */
export const SECTIONS_OUVERTES = ['visiteur', 'une', 'toutes'] as const

/**
 * Forme d'un `id` de section : opaque, jamais dérivé du titre, sûr comme ancre de sommaire, disjoint
 * des clés de stat (aucune ne commence par `sec-`) et des `SectionId`. Un seul générateur :
 * `genererIdSection`.
 */
export const FORME_ID_SECTION = /^sec-[a-z0-9]{6,32}$/

export const MAX_SECTIONS_PAR_MONDE = 30
/** Blocs d'un monde, tous niveaux confondus (borne de `visuKeyList`). */
export const MAX_BLOCS_PAR_MONDE = 200
export const LONGUEUR_MAX_TITRE_SECTION = 120
export const LONGUEUR_MAX_DESCRIPTION_SECTION = 300
/** Longueur d'une clé de stat (borne de `visuKey`). */
export const LONGUEUR_MAX_CLE = 128

// ─── Forme stockée ───────────────────────────────────────────────────────────

export type Disposition = (typeof DISPOSITIONS)[number]
export type Titres = (typeof TITRES)[number]
export type Ordre = (typeof ORDRES)[number]
export type PositionBouton = (typeof POSITIONS_BOUTON)[number]
export type SectionsOuvertes = (typeof SECTIONS_OUVERTES)[number]

export interface BlocStat {
  type: 'stat'
  cle: string
}

/** Ce qu'une section peut contenir. Union à un membre : un type de bloc futur s'y ajoute. */
export type BlocContenu = BlocStat

export interface BlocSectionTerritoire {
  type: 'section'
  id: string
  /** Texte brut, 1 à 120 caractères après `trim`, unique dans son monde (sans casse). */
  titre: string
  /** Texte brut, au plus 300 caractères, jamais interprété (ni HTML, ni Markdown). */
  description?: string
  style?: { couleur?: CouleurSection }
  /** Profondeur 1 : jamais une section dans une section. */
  blocs: BlocContenu[]
}

/** La section du monde Espèces porte en plus les trois réglages de disponibilité de `visu_config`. */
export interface BlocSectionEspece extends BlocSectionTerritoire {
  disponibilite?: Disponibilite
  min_rang?: TaxonRangSupra
  min_rang_sens?: RangSeuilSens
}

export type BlocTerritoire = BlocContenu | BlocSectionTerritoire
export type BlocEspece = BlocContenu | BlocSectionEspece

export interface PresentationTerritoire {
  disposition?: Disposition
  titres?: Titres
  ordre?: Ordre
  sommaire?: { description?: boolean; pilules?: boolean; position_bouton?: PositionBouton }
  /**
   * La section ouverte au chargement en disposition `lateral` : l'`id` d'une section du monde,
   * pointeur unique (jamais un booléen par section). Un pointeur qui ne désigne aucune section
   * lisible est écarté à la lecture ; absent, la première section servie qui a des données.
   */
  section_initiale?: string
  sections_ouvertes?: SectionsOuvertes
}

/** Côté fiches, l'ordre est toujours celui de l'admin : le champ `ordre` n'existe pas. */
export type PresentationEspece = Omit<PresentationTerritoire, 'ordre'>

export interface LayoutTerritoire {
  blocs?: BlocTerritoire[]
  presentation?: PresentationTerritoire
}

export interface LayoutEspece {
  blocs?: BlocEspece[]
  presentation?: PresentationEspece
}

interface ParMonde {
  territoire: { layout: LayoutTerritoire; bloc: BlocTerritoire; section: BlocSectionTerritoire; presentation: PresentationResolueTerritoire }
  espece: { layout: LayoutEspece; bloc: BlocEspece; section: BlocSectionEspece; presentation: PresentationResolueEspece }
}

/** Le layout stocké d'un monde. */
export type LayoutMonde<M extends Monde = Monde> = ParMonde[M]['layout']
export type BlocDuMonde<M extends Monde = Monde> = ParMonde[M]['bloc']
export type BlocSectionDuMonde<M extends Monde = Monde> = ParMonde[M]['section']
/** Une section de l'un ou l'autre monde. */
export type BlocSection = BlocSectionTerritoire | BlocSectionEspece
export type Bloc = BlocContenu | BlocSection

/** La ligne `admin_config['layout_config']` : `{}`, ou `version` et `mondes` ensemble. */
export type LayoutStocke =
  | Record<string, never>
  | { version: 1; mondes: { territoire?: LayoutTerritoire; espece?: LayoutEspece } }

/**
 * Défaut de la clé : objet VIDE, aucune ligne en base requise, aucune migration (D-S4 : sans
 * réglage, la racine plate dérivée de l'ordre historique, aucune section).
 *
 * ⚠️ **GELÉ** (patron `DEFAULT_KPI_PLACEMENT_CONFIG`) : `DEFAULT_ADMIN_CONFIG.layout_config` en
 * détient la même référence, que `getAdminConfig()` ne copie qu'en surface. Une mutation en place
 * empoisonnerait le défaut de tous les tenants du process.
 */
export const DEFAULT_LAYOUT_CONFIG: LayoutStocke = Object.freeze({})

// ─── Forme résolue ───────────────────────────────────────────────────────────

export interface PresentationResolueTerritoire {
  disposition: Disposition
  titres: Titres
  ordre: Ordre
  sommaire: { description: boolean; pilules: boolean; position_bouton: PositionBouton }
  /** Absent quand rien n'est réglé ou que le pointeur ne désigne aucune section : aucun défaut matérialisé. */
  section_initiale?: string
  sections_ouvertes: SectionsOuvertes
}

export type PresentationResolueEspece = Omit<PresentationResolueTerritoire, 'ordre'>
export type PresentationResolue<M extends Monde = Monde> = ParMonde[M]['presentation']

/**
 * - `reglee` : des blocs stockés lisibles pour ce monde ;
 * - `derivee` : aucun bloc lisible, la racine plate vient de l'ordre historique ;
 * - `illisible` : la ligne ou ce monde porte ce que ce code ne connaît pas (version, type de bloc,
 *   clé, disposition). Lu au mieux, **jamais réécrit**.
 */
export type OrigineLayout = 'reglee' | 'derivee' | 'illisible'

export interface LayoutMondeResolu<M extends Monde = Monde> {
  blocs: BlocDuMonde<M>[]
  presentation: PresentationResolue<M>
  origine: OrigineLayout
  /** Clés ajoutées en fin de racine par la réconciliation (nouvelle visu à ranger), dans l'ordre d'ajout. */
  ajoutees: string[]
  /** Chemins de ce que ce code ne connaît pas (`version`, `mondes.territoire.blocs[2]`…). */
  inconnus: string[]
}

/** Ce qui descend vers les pages : `ajoutees` et `inconnus` ne servent que l'éditeur. */
export type LayoutMondePublic<M extends Monde = Monde> = Pick<LayoutMondeResolu<M>, 'blocs' | 'presentation' | 'origine'>

/**
 * Les défauts de `presentation`, par monde. **Une seule constante, gelée en profondeur** : les tests
 * qui construisent un `LayoutMondePublic` la réutilisent, sans la recopier. `classique` lit `titres`,
 * `ordre` et `sommaire` ; `lateral` lit `ordre`, `section_initiale` et `sections_ouvertes` (table
 * « Ce que lit chaque disposition » de la doc de la clé). `section_initiale` n'a pas de défaut.
 */
export const PRESENTATION_PAR_DEFAUT: Readonly<{
  territoire: Readonly<PresentationResolueTerritoire>
  espece: Readonly<PresentationResolueEspece>
}> = Object.freeze({
  territoire: Object.freeze({
    disposition: 'classique',
    titres: 'sommaire',
    ordre: 'visiteur',
    sommaire: Object.freeze({ description: true, pilules: false, position_bouton: 'centre' }),
    sections_ouvertes: 'visiteur',
  }),
  espece: Object.freeze({
    disposition: 'classique',
    titres: 'sommaire',
    sommaire: Object.freeze({ description: true, pilules: false, position_bouton: 'centre' }),
    sections_ouvertes: 'visiteur',
  }),
} as const)

// ─── Aplatissement ───────────────────────────────────────────────────────────

/**
 * Les clés `stat` d'un monde, dans l'ordre du layout, **première occurrence gardée**. Seule source de
 * l'aplatissement : les bascules territoire et fiches l'appellent, elles ne la recréent pas.
 */
export function aplatirMonde(monde: { blocs: readonly (BlocContenu | { type: 'section'; blocs: readonly BlocContenu[] })[] }): readonly string[] {
  const vues = new Set<string>()
  const ajouter = (b: BlocContenu) => {
    if (b.type === 'stat') vues.add(b.cle)
  }
  for (const bloc of monde.blocs) {
    if (bloc.type === 'section') bloc.blocs.forEach(ajouter)
    else ajouter(bloc)
  }
  return [...vues]
}

// ─── Le dispositif de sections ───────────────────────────────────────────────

/**
 * **LE PRÉDICAT UNIQUE** du dispositif de sections (story `backlog-sommaire-11a`, AC2, D-S4, D-S8) :
 * vrai si et seulement si le monde résolu contient au moins une section. Sommaire, chipset groupé et
 * ancres en dépendent ; aucun paramètre d'appareil. Aucune section, aucun sommaire : l'encart
 * « Statistiques » d'origine, à plat, sur tous les appareils.
 *
 * ⛔ Appelé par les trois décideurs (`SectionTOC`, `StatsToggle`, `FicheStatsToggle`), jamais
 * réinliné (garde `sommaireActifCablage.test.ts`, valve `sommaire-actif-exempt: <raison>`).
 */
export function sommaireActif(monde: { readonly blocs: readonly Bloc[] }): boolean {
  return monde.blocs.some((bloc) => bloc.type === 'section')
}

/**
 * Ce que les pages lisent du monde pour leur dispositif de sections (story `backlog-sommaire-11a`,
 * AC4) : dérivé **une fois par monde** (`deriverDispositif`, sous `useMemo` au Content de chaque
 * fiche et au client de chaque page territoire), jamais un `sectionOf` par site.
 */
export interface DispositifSections {
  /** Les blocs du monde résolu : le prédicat et les segments du chipset les lisent. */
  readonly blocs: readonly Bloc[]
  /** Clé de stat vers l'`id` opaque de la section qui la contient ; absente pour une stat de racine. */
  readonly sectionDe: ReadonlyMap<string, string>
  /** Les sections du monde, blocs résolus eux-mêmes (jamais une projection), dans l'ordre du layout. */
  readonly sections: readonly BlocSection[]
  /**
   * Ce que le sommaire montre et où se tient son bouton (`presentation.sommaire`, story
   * `backlog-sommaire-12`), défauts compris. ⛔ Seule cette sous-clé descend ici, jamais `titres` :
   * le sommaire existe dans les deux modes de titres (AC13).
   */
  readonly sommaire: ReglagesSommaire
}

/** Les réglages résolus du sommaire d'un monde : identiques dans les deux mondes. */
export type ReglagesSommaire = PresentationResolueTerritoire['sommaire']

// ─── Ce que lit chaque disposition (story `backlog-bandeau-4`) ───────────────

/**
 * ⛔ **Les titres que la page applique** (D4-1) : `lateral` ne lit pas `titres` (le titre de chaque
 * section est toujours dans la page, table « Ce que lit chaque disposition » de la doc de la clé),
 * elle rend donc par sections, comme `'page'`. Les hooks de composition lisent cette valeur, jamais
 * `presentation.titres` : c'est ce qui passe une page `lateral` au rendu par sections.
 */
export function titresEffectifs(presentation: { readonly disposition: Disposition; readonly titres: Titres }): Titres {
  return presentation.disposition === 'lateral' ? 'page' : presentation.titres
}

/** Où la page rend la rangée de pilules d'une section : partout, ou sous 1024 px seulement. */
export type PilulesDansLaPage = 'partout' | 'sousLeSeuil'

/**
 * ⛔ **Où vit la rangée de pilules d'une section dans la page** (correctif D-S37 de
 * `backlog-bandeau-5`, AC12 bis). En `lateral`, sommaire et chipset fusionnent dans l'arbre du
 * bandeau latéral (`reglagesSommaireLus`) : à partir de 1024 px, la rangée de la page et son « Tout
 * effacer » les doubleraient ; sous 1024 px, la page reste celle de `classique` (AC7). Les hooks de
 * composition la lisent à côté de `titresEffectifs`, `GroupePage` l'applique : aucun hôte ne vide sa
 * liste de pilules. En mode présentation, la présentation couvre la page, plein écran.
 */
export function pilulesDansLaPage(presentation: { readonly disposition: Disposition }): PilulesDansLaPage {
  return presentation.disposition === 'lateral' ? 'sousLeSeuil' : 'partout'
}

/**
 * ⛔ **La page est-elle rendue dans le bandeau latéral ?** (story `backlog-bandeau-5`, D5-1). LA
 * seule lecture de `disposition` par les pages : chacune l'appelle une fois et passe le booléen. En
 * mode présentation (`?view=present`, territoire), la page garde sa coquille : la présentation
 * parcourt les cartes du DOM, plein écran.
 */
export function bandeauLateralActif(
  presentation: { readonly disposition: Disposition },
  contexte: { readonly presentationMode: boolean },
): boolean {
  return presentation.disposition === 'lateral' && !contexte.presentationMode
}

/**
 * Les réglages du sommaire que la page applique (D4-9) : en `lateral`, les pilules sont toujours
 * dans l'arbre (sommaire et chipset fusionnent) et la description n'y est jamais. `position_bouton`
 * est recopié mais n'est pas lu en `lateral` : la page n'y a pas de bouton flottant, l'arbre est
 * dans le bandeau latéral (story `backlog-bandeau-5`). En `classique`, les réglages stockés, même
 * référence. Jamais une mutation des défauts gelés.
 */
export function reglagesSommaireLus(presentation: { readonly disposition?: Disposition; readonly sommaire: ReglagesSommaire }): ReglagesSommaire {
  if (presentation.disposition !== 'lateral') return presentation.sommaire
  return { ...presentation.sommaire, description: false, pilules: true }
}

/**
 * La dérivation unique d'un monde vers son dispositif. Une clé compte à sa **première occurrence**,
 * comme dans `aplatirMonde` : vue d'abord à la racine, elle n'a pas de section. Le dispositif porte
 * les réglages du sommaire **lus** par la disposition (`reglagesSommaireLus`), jamais les stockés.
 */
export function deriverDispositif(monde: {
  readonly blocs: readonly Bloc[]
  readonly presentation?: { readonly disposition?: Disposition; readonly sommaire: ReglagesSommaire }
}): DispositifSections {
  const vues = new Set<string>()
  const sectionDe = new Map<string, string>()
  const sections: BlocSection[] = []
  for (const bloc of monde.blocs) {
    if (bloc.type === 'stat') vues.add(bloc.cle)
    else if (bloc.type === 'section') {
      sections.push(bloc)
      for (const membre of bloc.blocs) {
        if (membre.type !== 'stat' || vues.has(membre.cle)) continue
        vues.add(membre.cle)
        sectionDe.set(membre.cle, bloc.id)
      }
    }
  }
  return { blocs: monde.blocs, sectionDe, sections, sommaire: monde.presentation ? reglagesSommaireLus(monde.presentation) : PRESENTATION_PAR_DEFAUT.territoire.sommaire }
}
