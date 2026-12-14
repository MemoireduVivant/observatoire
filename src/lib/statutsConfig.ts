// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Ce que l'observatoire montre des **statuts de conservation** — noyau PUR (story
 * `backlog-statuts-s6`).
 *
 * ⚠️ **Aucun `pool` ici**, comme `betaFlags.ts` / `shareConfig.ts` / `layersConfig.ts` /
 * `statutsNomenclature.ts` : ce module est consommé par des Client Components (la card du
 * catalogue décide si elle rend sa pastille, le bloc de la fiche quelles familles il rend).
 * Y importer `@/lib/db` tirerait `pg` dans le bundle navigateur. La lecture DB vit dans
 * `statutsConfigServer.ts`.
 *
 * ⚠️ **L'IDIOME S'INVERSE par rapport à `share_config.tabs` et `layers_config.blocks` : on
 * stocke le MASQUÉ, pas l'AUTORISÉ.** Ces deux-là ont des membres **fixes**, connus à la
 * compilation, ce qui rend « PRÉSENCE = autorisé / ABSENCE = interdit » sûr. Ici les membres
 * viennent d'un `SELECT DISTINCT` sur la base du tenant : **l'ensemble est ouvert**. Stocker
 * l'inclusion rendrait **invisible à vie** toute famille — ou toute Liste rouge — apparue
 * après le premier enregistrement d'un tenant, qui aura légitimement coché huit cases et
 * enregistré un tableau de huit. Le nom des champs porte la règle (`*_masquees`) parce que
 * quelqu'un copiera l'idiome du voisin : c'est déjà arrivé sur `defaults.terrain3d`.
 *
 * ⚠️ **Fail-open ici = « ne throw jamais », repli sur le STATU QUO** (tout visible, pastille
 * allumée, aucune préférence) — sens de `getDefaultWorld`, **pas** celui de
 * `resolveBetaFeatures` (OFF) ni de `getAppMode` (permissif `'dual'`). Un hoquet DB ne doit
 * jamais faire disparaître les statuts d'un observatoire public.
 *
 * ⚠️ **De quoi cette clé est-elle la réponse ?** — « que montre-t-on de ce qui existe ».
 * ⛔ **Ne PAS fusionner dans `region_ref`**, qui répond à « ce tenant est en
 * Hauts-de-France » : une question d'**identité territoriale**, déjà paramètre `$1` du SQL du
 * catalogue. Les fusionner ferait qu'un admin changeant l'affichage d'une pastille modifierait
 * un paramètre de périmètre. Deux durées de vie, deux clés.
 */
import {
  cleListeLr,
  estCleListeLr,
  estFamilleConservation,
  libelleFamille,
  sansAccents,
  type LigneStatut,
} from './statutsNomenclature'
import { LR_SEVERITY_RANK } from './especeStatuts'
import { DEFINITION_PATRIMONIALE_DEFAUT, type DefinitionPatrimoniale } from './patrimoniale'

/**
 * Les catégories UICN qu'un admin peut retenir comme patrimoniales, dans l'ordre de gravité
 * (story `backlog-patrimoniale-definition-instance`, AC3, AC5). DÉRIVÉES des clés de
 * `LR_SEVERITY_RANK`, jamais recopiées : un code ajouté là devient réglable ici, et le schéma
 * d'écriture, l'assainisseur et l'écran bougent ensemble.
 */
export const CATEGORIES_LR_REGLABLES: readonly string[] = Object.keys(LR_SEVERITY_RANK).sort(
  (a, b) => LR_SEVERITY_RANK[a] - LR_SEVERITY_RANK[b]
)
const estCategorieReglable = (c: string): boolean => Object.hasOwn(LR_SEVERITY_RANK, c)

/** Codes connus, rognés, en majuscules, sans doublon, dans l'ordre reçu. */
const categoriesConnues = (v: unknown): string[] => [
  ...new Set(
    chaines(v)
      .map((c) => c.trim().toUpperCase())
      .filter(estCategorieReglable)
  ),
]

/**
 * Forme **STOCKÉE** de `admin_config['statuts_config']`. Tous les champs optionnels : une
 * instance vierge n'a aucune ligne DB, et le deep-merge en lecture **est** la migration.
 */
export interface StatutsConfig {
  carte?: {
    /** La pastille Liste rouge des cards `/especes` (S5). Absent ⇒ `true` (statu quo). */
    pilule?: boolean
    /**
     * Liste rouge que la sélection privilégie, en clé {@link cleListeLr} (`'LRR|INSEER32'`).
     *
     * ⚠️ **Ce n'est PAS une portée** — cf. le JSDoc de `cleListeLr` (décision D1) : une base
     * réelle porte 5 listes pour 4 portées, et sur le territoire franco-belge d'Epic 20 le bucket
     * `'inconnue'` n'est borné par rien.
     * ⚠️ **Le réglage déplace le VERDICT UNIQUE, pas « la pilule »** : le code retenu est
     * celui de `classifyStatuts`, partagé par la pastille, le badge de la fiche, les cubes du
     * taxon et l'axe de filtre. Une préférence appliquée à la seule pastille recréerait la
     * divergence card ↔ fiche qu'INV-007 existe pour empêcher (111 espèces mesurées en C2).
     */
    liste_preferee?: string | null
  }
  fiche?: {
    /** Clés {@link cleListeLr} des Listes rouges **retirées** du bloc statuts. */
    listes_masquees?: string[]
    /** Valeurs BRUTES de `regroupement_type` **retirées** du bloc statuts. */
    familles_masquees?: string[]
  }
  /**
   * Story `backlog-patrimoniale-definition-instance` — ce que l'instance appelle une espèce
   * patrimoniale. Un verdict d'instance, comme `carte.liste_preferee`.
   *
   * ⚠️ **Idiome INVERSE de la moitié `fiche`, et c'est voulu : on stocke l'INCLUSION.** Les
   * masques de `fiche` stockent le masqué parce que leurs membres viennent de la base (ensemble
   * ouvert). Les catégories UICN sont un ensemble FIXE, connu à la compilation (les clés de
   * `LR_SEVERITY_RANK`) : « présence = retenue » y est sûr, comme `share_config.tabs`. Le nom
   * du champ (`categories_lr`, pas `*_masquees`) porte la règle.
   */
  patrimoniale?: {
    /** Codes UICN retenus. Absent : le défaut. Vide : seule la protection compte. */
    categories_lr?: string[]
    /** Une espèce protégée est-elle toujours patrimoniale ? Absent : oui. */
    protection?: boolean
  }
}

/** Défaut = clé absente. Aucune ligne DB requise au bootstrap d'un tenant (AC2). */
export const DEFAULT_STATUTS_CONFIG: StatutsConfig = {}

/** Valeur **RÉSOLUE** — c'est ELLE que consomment les surfaces, jamais la brute. */
export interface ResolvedStatutsConfig {
  carte: {
    pilule: boolean
    /** Clé canonique, ou `null`. ⚠️ Non gatée — passer par {@link gateListePreferee}. */
    listePreferee: string | null
  }
  fiche: {
    listesMasquees: string[]
    famillesMasquees: string[]
  }
  /**
   * Définition patrimoniale de l'instance, défaut appliqué champ par champ. ⚠️ Son défaut
   * ROMPT le statu quo (D-LR3, D-LR4) : DD sortie, disparues entrées.
   */
  patrimoniale: DefinitionPatrimoniale
}

/**
 * Normalisation d'une valeur de famille pour comparaison (casse + accents).
 *
 * ⚠️ **EXPORTÉE, et l'oubli de l'exporter a produit une famille INDÉMASQUABLE.** Le rendu
 * ({@link estFamilleMasquee}) compare normalisé des deux côtés ; l'écran admin, lui, comparait
 * à l'octet (`famillesMasquees.includes(f.cle)`). Sur une base dont l'amont corrige la casse
 * d'un `regroupement_type` — `'Liste rouge'` devenu `'Liste Rouge'` —, la fiche masquait bien
 * la famille pendant que la case de l'admin s'affichait **cochée** : cliquer pour « rétablir »
 * ajoutait une seconde entrée au masque au lieu de retirer la première, et rien dans l'écran ne
 * permettait plus de revenir en arrière. Une seule normalisation, partagée. Relevé en revue
 * adverse de S6.
 */
export const cleFamille = (v: string | null | undefined): string =>
  sansAccents((v ?? '').trim()).toLocaleUpperCase('fr-FR')

const chaines = (v: unknown): string[] =>
  Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : []

/**
 * Résout la valeur stockée. Ne throw **jamais** — patron `resolveLayersConfig` /
 * `getShareConfig` : une valeur illisible en base dégrade vers le STATU QUO.
 *
 * ⚠️ Entrée typée **`unknown`, jamais `StatutsConfig`** : ce que reçoit cette fonction est du
 * JSONB arbitraire (base éditée à la main, seed, version ultérieure du code). Une signature
 * typée aurait rendu les gardes ci-dessous « mortes » aux yeux du prochain lecteur, qui les
 * aurait retirées — et forcerait les tests à écrire `as never` pour exercer le cas réel.
 *
 * ⚠️ **`pilule` : idiome `=== false`, l'absence vaut `true`** (convention du projet pour un
 * toggle dont le défaut est ON, cf. `layers_config.enabled` et `show_apropos_especes`).
 * ⚠️ **`liste_preferee` : une valeur qui n'est pas une clé de liste est IGNORÉE**, jamais
 * « réparée ». Une clé de FILTRE (`'LRN|TERFXFR|VU'`) glissée là ne doit pas devenir une
 * préférence sur une catégorie.
 * ⚠️ **Les masques ne sont validés contre AUCUNE énumération (AC7)** : une entrée dont la
 * liste a disparu de la base reste **orpheline, inerte, jamais nettoyée** — si la liste
 * revient, elle est de nouveau masquée comme l'admin l'avait voulu.
 */
export function resolveStatutsConfig(stored?: unknown): ResolvedStatutsConfig {
  const brut =
    stored && typeof stored === 'object' && !Array.isArray(stored) ? (stored as StatutsConfig) : null
  const carte = brut?.carte && typeof brut.carte === 'object' ? brut.carte : null
  const fiche = brut?.fiche && typeof brut.fiche === 'object' ? brut.fiche : null
  const patri =
    brut?.patrimoniale && typeof brut.patrimoniale === 'object' && !Array.isArray(brut.patrimoniale)
      ? brut.patrimoniale
      : null
  const preferee = typeof carte?.liste_preferee === 'string' ? carte.liste_preferee.trim().toUpperCase() : ''
  return {
    carte: {
      pilule: carte?.pilule !== false,
      listePreferee: estCleListeLr(preferee) ? preferee : null,
    },
    fiche: {
      listesMasquees: chaines(fiche?.listes_masquees)
        .map((c) => c.trim().toUpperCase())
        .filter((c) => c !== ''),
      famillesMasquees: chaines(fiche?.familles_masquees)
        .map((f) => f.trim())
        .filter((f) => f !== ''),
    },
    // ⚠️ Champ par champ. Un tableau, même vide ou vidé par le filtre des codes inconnus, est
    // une liste que l'admin a enregistrée : on ne lui substitue jamais le défaut.
    patrimoniale: {
      categoriesLr: Array.isArray(patri?.categories_lr)
        ? new Set(categoriesConnues(patri.categories_lr))
        : DEFINITION_PATRIMONIALE_DEFAUT.categoriesLr,
      protection:
        typeof patri?.protection === 'boolean' ? patri.protection : DEFINITION_PATRIMONIALE_DEFAUT.protection,
    },
  }
}

/**
 * La liste préférée, **honorée seulement si elle n'est pas masquée** (AC8, décision D4).
 *
 * ⚠️ **Normalisation à la LECTURE, jamais à l'écriture** — doctrine `app_mode` /
 * `default_world` / `gateChoroplethDefault` : l'état
 * `{ liste_preferee: 'LRR|INSEER32', listes_masquees: ['LRR|INSEER32'] }` est **légal en base
 * et n'est JAMAIS réparé** (la valeur stockée est une *intention*, la résolue un *effet*). Un
 * gate à l'écriture ne protégerait ni de l'ORDRE des changements, ni des écritures hors UI.
 *
 * ⚠️ **C'est la SEULE façon dont un masque touche la sélection, et c'est délibéré** (D4).
 * Écarter *toutes* les listes masquées avant `classifyStatuts` permettrait de **minorer la
 * menace** — cacher la liste qui dit `CR`, laisser afficher `LC` : exactement la classe de
 * mensonge que C1 et C2 existent pour tuer. Honorer une préférence que l'admin a déclarée
 * invisible dans le même écran serait, elle, une contradiction qu'il a sous les yeux.
 */
export function gateListePreferee(resolved: ResolvedStatutsConfig): string | null {
  const p = resolved.carte.listePreferee
  if (p === null) return null
  return resolved.fiche.listesMasquees.includes(p) ? null : p
}

/** Cette ligne appartient-elle à une Liste rouge masquée par le tenant ? */
export function estListeMasquee(
  resolved: ResolvedStatutsConfig,
  ligne: Pick<LigneStatut, 'cd_type_statut' | 'cd_sig'>
): boolean {
  if (resolved.fiche.listesMasquees.length === 0) return false
  return resolved.fiche.listesMasquees.includes(cleListeLr(ligne))
}

/**
 * Cette famille est-elle masquée par le tenant ?
 *
 * ⚠️ **Comparaison exacte-NORMALISÉE (casse + accents), jamais un PRÉFIXE** — l'inverse du
 * choix de `estFamilleConservation` (S1), et pour la raison symétrique : là-bas, échouer à
 * reconnaître `SENSIBILITÉ RÉGIONALE` exposerait une consigne de floutage, donc le préfixe
 * couvre large ; ici, l'erreur qui coûte est de masquer une famille que l'admin n'a pas
 * cochée (`ZNIEFF TYPE I` retiré parce que `ZNIEFF` l'était). La normalisation, elle, évite
 * qu'une correction de casse en amont ne **démasque** en silence ce que l'admin avait retiré.
 */
export function estFamilleMasquee(
  resolved: ResolvedStatutsConfig,
  famille: string | null | undefined
): boolean {
  const f = cleFamille(famille)
  if (f === '' || resolved.fiche.famillesMasquees.length === 0) return false
  return resolved.fiche.famillesMasquees.some((m) => cleFamille(m) === f)
}

/**
 * Nettoie une valeur **STOCKÉE** pour la reposter telle quelle — l'usage est l'écran admin,
 * qui repart du dernier état persisté pour n'écraser que les champs de sa propre section.
 *
 * ⚠️ **Ce n'est PAS {@link resolveStatutsConfig}, et la différence est le tout du contrat** :
 * celui-là MATÉRIALISE les défauts (il rend toujours `pilule` et deux tableaux) parce qu'il
 * sert un rendu ; celui-ci **préserve l'ABSENCE**. Reposter une valeur résolue figerait
 * `pilule: true` en base au premier enregistrement — et un 3ᵉ réglage ajouté plus tard serait
 * invisible à vie pour ce tenant, silencieusement (le sort qu'on évite à `layers_config.blocks`).
 *
 * ⚠️ Et ce n'est pas non plus un `?? {}` : la valeur reçue est du **JSONB arbitraire**.
 * Spreader `"couches"` dans un payload produit `{"0":"c","1":"o",…}`, que le schéma Zod
 * `.strict()` rejette en 400 — l'écran s'affiche normalement mais **plus aucun enregistrement
 * ne passe**, sans cause lisible.
 */
export function sanitizeStoredStatuts(stored?: unknown): StatutsConfig {
  if (!stored || typeof stored !== 'object' || Array.isArray(stored)) return {}
  const s = stored as StatutsConfig
  const out: StatutsConfig = {}

  const carte = s.carte && typeof s.carte === 'object' && !Array.isArray(s.carte) ? s.carte : null
  if (carte) {
    const c: NonNullable<StatutsConfig['carte']> = {}
    if (typeof carte.pilule === 'boolean') c.pilule = carte.pilule
    // ⚠️ Clé par clé, et l'absence est préservée : un `{ carte: { liste_preferee } }` seul ne
    // doit pas se voir ajouter un `pilule: true` fantôme. Même piège que `defaults.terrain3d`,
    // où le test groupé JETAIT la seule clé posée — toast vert, réglage disparu.
    if (typeof carte.liste_preferee === 'string' || carte.liste_preferee === null) {
      const v = (carte.liste_preferee ?? '').trim().toUpperCase()
      if (v === '' || carte.liste_preferee === null) c.liste_preferee = null
      else if (estCleListeLr(v)) c.liste_preferee = v
    }
    if (Object.keys(c).length > 0) out.carte = c
  }

  const fiche = s.fiche && typeof s.fiche === 'object' && !Array.isArray(s.fiche) ? s.fiche : null
  if (fiche) {
    const f: NonNullable<StatutsConfig['fiche']> = {}
    // ⚠️ `Array.isArray` et non « tableau non vide » : un tableau VIDE explicite est un état
    // légitime (l'admin a tout décoché puis tout recoché) et doit s'écrire, sinon le masque
    // précédent survit à sa propre suppression.
    // ⚠️ **On ne re-poste QUE ce que le schéma d'écriture accepte — doctrine `seedFromRaw`
    // (`/admin/arbre-vivant`), appliquée ici dans le sens inverse.** Le schéma Zod exige de
    // chaque masque de liste la FORME d'une `cleListeLr` (2 segments, ≤ 200 car.) ; le
    // résolveur de lecture, lui, ne valide rien (AC7). Une entrée malformée posée hors UI
    // (`['LRN']`, `['LRN|TERFXFR|VU']`, psql, seed) était donc reprise telle quelle et
    // renvoyée au serveur, qui la rejetait en 400 — **plus aucun enregistrement de la section
    // ne passait**, pour une valeur que l'admin n'avait pas saisie, avec un toast rouge ne
    // désignant aucun champ.
    // ⛔ **Ce n'est PAS une réparation** : rien n'est réécrit à la place, l'entrée illégale est
    // simplement ÉCARTÉE du payload. Elle ne peut de toute façon matcher aucune ligne — la
    // règle « entrée orpheline inerte, jamais nettoyée » (AC7) porte sur des clés VALIDES dont
    // la liste a disparu de la base, pas sur des chaînes qui n'en sont pas.
    // Les familles, elles, sont du texte libre : seule leur longueur est bornée par le schéma.
    if (Array.isArray(fiche.listes_masquees)) {
      f.listes_masquees = chaines(fiche.listes_masquees)
        .map((c) => c.trim().toUpperCase())
        .filter((c) => c !== '' && c.length <= 200 && estCleListeLr(c))
    }
    if (Array.isArray(fiche.familles_masquees)) {
      f.familles_masquees = chaines(fiche.familles_masquees)
        .map((v) => v.trim())
        .filter((v) => v !== '' && v.length <= 200)
    }
    if (Object.keys(f).length > 0) out.fiche = f
  }

  const patri =
    s.patrimoniale && typeof s.patrimoniale === 'object' && !Array.isArray(s.patrimoniale) ? s.patrimoniale : null
  if (patri) {
    const p: NonNullable<StatutsConfig['patrimoniale']> = {}
    // Codes connus et sans doublon seulement : le schéma d'écriture rejette le reste en 422,
    // et l'écran ne doit pas reposter ce que l'admin n'a pas saisi. Écarter n'est pas réparer.
    if (Array.isArray(patri.categories_lr)) p.categories_lr = categoriesConnues(patri.categories_lr)
    if (typeof patri.protection === 'boolean') p.protection = patri.protection
    if (Object.keys(p).length > 0) out.patrimoniale = p
  }

  return out
}

// ---------------------------------------------------------------------------
// Inventaire des MEMBRES — ce que la base du tenant contient (AC5, AC6)
// ---------------------------------------------------------------------------

/**
 * ⛔ **Aucune clé ne déclare quelles listes ou familles EXISTENT.** La vérité vit dans la
 * base (`SELECT DISTINCT`) : une clé d'énumération serait une **seconde vérité**,
 * désynchronisable au premier refresh d'import. L'admin choisit une *préférence* et pose des
 * *masques* parmi ce que la base contient ; il ne décrète pas l'existence.
 */

/** Une espèce, réduite à ce que l'inventaire a besoin de savoir d'elle. */
export interface LigneInventaireStatuts {
  /** Valeurs BRUTES de `regroupement_type` portées par l'espèce. */
  familles: readonly string[]
  /** Clés {@link cleListeLr} des Listes rouges portées par l'espèce. */
  listes: readonly string[]
}

/** Métadonnées d'affichage d'une Liste rouge, lues sur la ligne (jamais traduites). */
export interface MetaListeLr {
  cle: string
  libelle: string
  niveauAdmin: string | null
}

/** Un membre proposé à l'écran admin, avec ce que le masquer retirerait. */
export interface MembreStatuts {
  cle: string
  libelle: string
  niveauAdmin: string | null
  /** Espèces qui le portent. */
  nbTaxons: number
  /**
   * Espèces dont c'est le **seul** membre de son genre — celles qui perdraient tout leur
   * encart (familles) ou toute leur famille Liste rouge (listes) si on le masquait.
   *
   * ⚠️ Ce chiffre n'est pas un ornement : masquer la famille `Liste rouge` retire **tout**
   * le bloc statuts à 1 703 espèces sur 2 641 sur une base réelle (64,5 %, mesuré le 2026-08-05).
   * Le geste le plus banal du réglage est aussi le plus lourd, et l'écran doit le dire
   * AVANT le clic — même doctrine que « décocher 2 espèces / 12 observations » de l'écran
   * des règnes.
   */
  nbExclusifs: number
}

export interface InventaireStatuts {
  listes: MembreStatuts[]
  familles: MembreStatuts[]
  /** Espèces qui ont un bloc statuts aujourd'hui — le dénominateur des chiffres ci-dessus. */
  nbTaxonsAvecBloc: number
}

/** Inventaire VIDE — base non déterminable. L'écran le dit, il n'invente pas. */
export const INVENTAIRE_STATUTS_VIDE: InventaireStatuts = {
  listes: [],
  familles: [],
  nbTaxonsAvecBloc: 0,
}

/**
 * Agrège l'inventaire des membres. **Fonction pure** — le serveur remonte des lignes brutes,
 * le sens est donné ici.
 *
 * ⚠️ **`estFamilleConservation` (S1) est appliqué ICI, pas en SQL** : le réécrire en SQL en
 * ferait un second exemplaire, et il faudrait y reproduire son test de préfixe insensible aux
 * accents. `SENSIBILITE` n'est donc ni proposé au masquage (ce n'est pas un statut de
 * conservation) ni compté dans le dénominateur.
 *
 * ⚠️ **Une liste déclarée en base mais portée par aucune espèce reste PROPOSÉE, à zéro** : la
 * retirer ferait disparaître de l'écran une liste que l'admin voit dans ses données dès le
 * prochain import.
 */
export function agregerInventaireStatuts(
  lignes: readonly LigneInventaireStatuts[],
  metaListes: readonly MetaListeLr[]
): InventaireStatuts {
  const familles = new Map<string, { n: number; excl: number }>()
  const listes = new Map<string, { n: number; excl: number }>()
  for (const m of metaListes) listes.set(m.cle, { n: 0, excl: 0 })

  let nbTaxonsAvecBloc = 0
  for (const ligne of lignes) {
    const fams = [...new Set(ligne.familles.map((f) => f.trim()).filter(estFamilleConservation))]
    if (fams.length === 0) continue
    nbTaxonsAvecBloc++
    for (const f of fams) {
      const cur = familles.get(f) ?? { n: 0, excl: 0 }
      cur.n++
      if (fams.length === 1) cur.excl++
      familles.set(f, cur)
    }
    const lrs = [...new Set(ligne.listes.map((l) => l.trim().toUpperCase()).filter((l) => l !== ''))]
    for (const l of lrs) {
      const cur = listes.get(l) ?? { n: 0, excl: 0 }
      cur.n++
      if (lrs.length === 1) cur.excl++
      listes.set(l, cur)
    }
  }

  const meta = new Map(metaListes.map((m) => [m.cle, m]))
  const parVolume = (a: MembreStatuts, b: MembreStatuts): number =>
    b.nbTaxons - a.nbTaxons || a.cle.localeCompare(b.cle, 'fr')

  return {
    listes: [...listes.entries()]
      .map(([cle, v]) => ({
        cle,
        libelle: meta.get(cle)?.libelle ?? cle,
        niveauAdmin: meta.get(cle)?.niveauAdmin ?? null,
        nbTaxons: v.n,
        nbExclusifs: v.excl,
      }))
      .sort(parVolume),
    familles: [...familles.entries()]
      .map(([cle, v]) => ({
        cle,
        // Normalisé par S1 (`SENSIBILITE` → `Sensibilité`), JAMAIS traduit.
        libelle: libelleFamille(cle),
        niveauAdmin: null,
        nbTaxons: v.n,
        nbExclusifs: v.excl,
      }))
      .sort(parVolume),
    nbTaxonsAvecBloc,
  }
}
