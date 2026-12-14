// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Le contrat partagé par toute la série `backlog-visites` (story 1, Dev Notes).
 *
 * ⚠️ Les stories 2 à 7 s'appuient sur ces noms : les changer ici impose de les changer partout.
 */
import type { ReactNode } from 'react'
import type { ANCRES_VISITE } from './ancres'
import type { AttenteStoreId } from './attentesStore'

export type AncreVisite = (typeof ANCRES_VISITE)[number]

export type ActionCarte = 'commencer' | 'continuer' | 'quitter' | 'garder' | 'revenir' | 'recommencer'

/**
 * Ce qu'une étape attend du visiteur pour avancer (D1-4). Une union discriminée, jamais une
 * fonction : un septième type ne compile pas tant que `brancherAttente` ne le gère pas.
 */
export type AttenteVisite =
  /** Clic sur l'élément ancré (ou un de ses enfants), écouté en capture. `cle` : `data-tour-cle`. */
  | { type: 'clic'; ancre: AncreVisite; cle?: string }
  /** Prédicat nommé de `ATTENTES_STORE`. */
  | { type: 'store'; id: AttenteStoreId }
  /** L'élément ancré entre dans la fenêtre. */
  | { type: 'visible'; ancre: AncreVisite; cle?: string }
  /** Le visiteur est sur ce chemin (liaisons `{{…}}` résolues), avec au besoin ces paramètres. */
  | { type: 'route'; chemin: string; requete?: Record<string, string> }
  /** Un attribut de l'élément ancré prend une valeur (ex. `aria-expanded="true"`). */
  | { type: 'attribut'; ancre: AncreVisite; cle?: string; attribut: string; valeur: string }
  /** Le bouton « J'ai vu » de la bulle. */
  | { type: 'jaiVu' }

/**
 * Ce qu'une étape attend de la PAGE avant de s'afficher (story `backlog-visites-10-etape-resultat`,
 * D10-2) : le changement qu'elle commente est peint. Une union discriminée, comme `AttenteVisite` :
 * un nouveau signal ne compile pas tant que `sourceDuSignal` (`./signauxPret.ts`) ne le gère pas.
 */
export type SignalPret =
  /** Le territoire courant a ses données ; ses filtres se calculent côté client (constat T0). */
  | { type: 'territoire-charge' }
  /** La carte de l'accueil a fini de peindre les contours de ce type de zone (liaisons résolues). */
  | { type: 'carte-peinte'; typeZone: string }
  /**
   * Le geste filtre une page déjà chargée, côté client, sans requête (accueil Espèce : Liste rouge,
   * taxon retenu). Toujours vrai : les deux images d'`attendrePeint` laissent la page se peindre.
   * Story `backlog-visites-13-retours-2026-10-29` (D13-6).
   */
  | { type: 'filtre-client' }

/**
 * Les données d'une page à demander d'avance (story `backlog-visites-13-retours-2026-10-29`,
 * `prechargement.ts`) ; liaisons résolues.
 */
export type Prechargement = { type: 'territoire'; typeZone: string; code: string }

export interface EtapeBulle {
  id: string
  forme: 'bulle'
  /**
   * L'élément désigné. Absent : la bulle est centrée par nature (story `backlog-visites-6-v2-herpeto`,
   * D6-4), sans l'aveu « élément introuvable » ; elle porte alors en général un `bouton`.
   */
  ancre?: AncreVisite
  cle?: string
  /** La voix du personnage, rendue en italique avant l'action (story `backlog-visites-2-cartes`, D2-7). */
  question?: string
  /** La consigne, verbe en tête. Avec `question`, 140 caractères au plus (garde de contenu). */
  action: string
  contenu?: () => ReactNode
  attente: AttenteVisite
  /**
   * L'étape « résultat » d'un geste qui change la page (story `backlog-visites-10-etape-resultat`) :
   * elle ne s'affiche qu'une fois ce signal vrai et la page peinte (`attendrePeint`), au plus tard au
   * délai de secours. Pendant l'attente, aucune bulle (D10-6). Une étape qui suit une attente
   * `store` de filtre est une étape `jaiVu` qui porte ce champ (garde de contenu).
   */
  pret?: SignalPret
  /**
   * Un bouton de la bulle qui NAVIGUE (story `backlog-visites-6-v2-herpeto`, D6-4) : la visite
   * ramène le visiteur là où l'étape suivante l'attend, au lieu de lui demander trois retours en
   * arrière. Le clic navigue (`router.push(avecPreviewHref(aller))`, liaisons résolues) ET remplit
   * l'étape, comme un bouton de carte. ⚠️ Une navigation faite par la visite : elle relève de la
   * règle de mise en scène de la story `backlog-visites-4-etat-visiteur`.
   */
  bouton?: { libelle: string; aller: string }
  /**
   * L'ancre vit dans cette liste virtualisée (story `backlog-visites-6-v2-herpeto`, D6-5) : une carte
   * hors de la fenêtre n'est pas montée. Le moteur fait défiler la liste jusqu'à elle avant de la
   * chercher (`defilement.ts`).
   */
  dansListe?: AncreVisite
  /**
   * L'élément équivalent en gabarit `petit`, quand celui du bureau n'y est pas visible (story
   * `backlog-visites-3-ancres`, D3-3) : le filtre de groupes vit dans la feuille des filtres, le
   * bouton « Filtres » de `/especes` dans le tiroir. `action` remplace la consigne. L'attente,
   * elle, reste celle de l'étape : un état du store ou une route ne dépendent pas du gabarit.
   */
  ancrePetit?: { ancre: AncreVisite; cle?: string; action?: string }
  /**
   * Passer cette étape emmène le visiteur à ce chemin (liaisons résolues). `reprendreA` : l'`id`
   * d'une étape SUIVANTE où reprendre, quand celles d'entre-deux n'ont plus de sens une fois le
   * visiteur arrivé (story `backlog-visites-5-v1-pnr`, D5-4 : passer le choix du type de zone mène
   * à la page du parc, l'étape « ouvrez la page du parc » est sautée). Inconnu ou déjà passé : la
   * machine avance d'une étape (garde de contenu `src/content/visites/__tests__/contenu.test.ts`).
   */
  siPasse?: { aller: string; reprendreA?: string }
  /**
   * Le côté de la bulle, au large (story `backlog-visites-5-v1-pnr`, répétition AC5). Sans lui,
   * driver.js choisit, et pose volontiers la bulle sous la cible : sur un sélecteur, elle recouvre
   * le menu qu'il ouvre et le geste demandé devient impossible. Sans effet sous `petit` (feuille basse).
   */
  cote?: 'top' | 'right' | 'bottom' | 'left'
  /**
   * D'autres ancres à amener à l'écran avec la cible (story `backlog-visites-13-retours-2026-10-29`,
   * D13-4) : le trajet vise le rectangle qui les englobe, centré s'il tient, aligné en haut sinon.
   * Une ancre absente (stat masquée) est ignorée. Au large seulement.
   */
  cadrer?: readonly AncreVisite[]
  /**
   * L'étape vise un élément que le gabarit étroit ne rend pas, et qui n'y a pas d'équivalent
   * (`ancrePetit` impossible) : sous 1024 px, elle est passée sans être affichée. Story
   * `backlog-visites-13-retours-2026-10-29` (D13-6) : le cadre du taxon de `/especes`, bureau seulement.
   */
  auLargeSeulement?: true
  /**
   * Quand l'étape s'affiche, les données de cette page sont demandées d'avance : le visiteur lit, la
   * page suivante arrive déjà chargée (`prechargement.ts`).
   */
  precharger?: Prechargement
  /**
   * Le lieu de l'étape, un des `lieux` de son parcours (story `backlog-visites-8-habillage`, D8-6) :
   * le fil d'Ariane de la bulle le met en accent. Requis dès que le parcours déclare ses lieux
   * (garde de contenu `src/content/visites/__tests__/contenu.test.ts`).
   */
  lieu?: string
}

/**
 * Un bouton de carte : une action de la visite, ou un vrai lien (D2-6). Un `href` vide ou
 * `'A_DEFINIR'` n'est pas rendu (`hrefCarteRendu`, `./cartes.ts`).
 */
export type BoutonCarte =
  /**
   * `commencer` et `continuer` avancent d'une étape ; `quitter` arrête la visite. Les gestes de fin
   * (story `backlog-visites-4-etat-visiteur`) : `garder` termine en gardant la vue, `revenir`
   * termine et ramène à la vue de départ, `recommencer` remet le poste à zéro pour le visiteur
   * suivant. Le moteur les pose lui-même sur la carte de récompense (`boutonsDeCarte`).
   */
  | { libelle: string; action: ActionCarte }
  /** `nouvelOnglet` : lien sortant (contact, site) ; sans lui, même onglet (l'autre instance). */
  | { libelle: string; href: string; nouvelOnglet?: boolean }

/** Carte plein écran de chapitre (ouverture) ou de récompense (fin) : story `backlog-visites-2-cartes`. */
export interface EtapeCarte {
  id: string
  forme: 'carte'
  variante: 'chapitre' | 'recompense'
  surtitre?: string
  /** Le nom accessible de la carte. */
  titre: string
  corps: string
  /** « Environ 4 min » : du texte, jamais un calcul. */
  duree?: string
  /** La ligne qui change de registre : elle parle au visiteur réel, pas au personnage (D2-5). */
  pourVotreStructure?: string
  /** « Personnage imaginaire, données réelles (GBIF) », dit une fois, à l'ouverture. */
  avertissement?: string
  boutons: readonly BoutonCarte[]
}

export type Etape = EtapeBulle | EtapeCarte

export interface Parcours {
  id: string
  /**
   * Les identifiants d'avant un renommage (story `backlog-visites-13-retours-2026-10-29`, D13-1) :
   * `/visite/<ancien>/` redirige (308) vers `/visite/<id>/`. Un QR imprimé ou un lien du site
   * ne casse pas quand le personnage change de nom.
   */
  anciensIds?: readonly string[]
  titre: string
  dureeMin: number
  /** Page de départ, vers laquelle `/visite/<id>/` redirige (liaisons résolues). */
  depart: string
  /**
   * Les lieux de la visite, dans l'ordre du trajet (story `backlog-visites-8-habillage`, D8-6) : le
   * fil d'Ariane de la bulle (« Accueil · Le parc · Le Sonneur »). Des libellés de l'instance, jamais
   * déduits de l'adresse ; ⛔ jamais un nom de territoire dans le code du moteur. Absent : la bulle
   * n'a pas de fil d'Ariane (parcours de test).
   */
  lieux?: readonly string[]
  etapes: readonly Etape[]
}

export interface VisitesInstance {
  slug: string
  /** Les données d'instance (`cd_ref`, code de zone…), citées `{{nom}}` dans les chemins. */
  liaisons: Readonly<Record<string, string>>
  parcours: readonly Parcours[]
}
