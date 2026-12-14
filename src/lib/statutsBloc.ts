// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Composition du **bloc statuts** de la fiche espèce (story `backlog-statuts-s3`).
 *
 * **Ce que ce module est** : la fonction pure qui transforme les lignes brutes de
 * `taxonomie.v_bdc_status` en une structure prête à rendre — familles ordonnées, lignes
 * ordonnées, champs résolus. Le composant ne décide de rien : il met en forme.
 *
 * **Ce que ce module n'est PAS** :
 * - ⛔ **Pas un second vocabulaire.** L'identité, la portée, la famille, la nature d'un
 *   libellé et le nettoyage des citations appartiennent à {@link statutsNomenclature} (S1),
 *   la gravité UICN à `especeStatuts` (C1). Sens unique : ce module les consomme, aucun des
 *   deux ne le connaît. Un troisième exemplaire d'une de ces règles rejouerait la divergence
 *   que C2 a mesurée — 111 espèces dont la pilule contredisait le badge.
 * - ⛔ **Pas une table de traduction.** Aucune correspondance `{valeur connue → autre valeur}`.
 *   Les régions ne sont pas nommées depuis leur `cd_sig` (voir {@link libellePorteeAffichee}).
 *
 * **Pureté** : aucun import de `pool`, aucun accès réseau — consommable par un Client
 * Component. Même discipline que `statutsNomenclature.ts`, `betaFlags.ts`, `shareConfig.ts`
 * et `layersConfig.ts`.
 *
 * ⚠️ **Toutes les règles de ce module viennent du JALON DE DESSIN du 2026-08-05**, où elles
 * ont été mesurées sur les données d'une base réelle puis arbitrées. Elles ne sont pas des
 * préférences de mise en forme : chacune corrige une chose que le rendu naïf affichait faux.
 * Les mesures sont rejouables (`scripts/spike_statuts_s3_*.ts`) et consignées dans la story.
 */
import {
  cleLigneStatut,
  estFamilleConservation,
  fragmentCourt,
  libelleFamille,
  ordreFamille,
  ORDRE_PORTEES,
  LIBELLE_PORTEE,
  porteeLr,
  renduStatut,
  SEPARATEUR_CLE,
  texteBrutCitation,
  type LigneStatut,
  type PorteeLr,
} from './statutsNomenclature'
import { lrSeverityRank } from './especeStatuts'
// Story `backlog-statuts-s6` — composition tenant du bloc (quelles familles, quelles Listes
// rouges). Noyau PUR lui aussi : aucune dépendance `pool` n'entre ici.
import {
  estFamilleMasquee,
  estListeMasquee,
  type ResolvedStatutsConfig,
} from './statutsConfig'

/**
 * Cette famille porte-t-elle des portées de Liste rouge ?
 *
 * ⚠️ **Test de SOUS-CHAÎNE, jamais d'égalité — et c'est le MÊME prédicat qu'`isLR`**
 * (`especeStatuts.ts`), au mot près. Une égalité stricte sur `'Liste rouge'` bascule **quatre**
 * comportements d'un coup dès qu'un tenant écrit `'LISTE ROUGE'` ou `'Listes rouges'` : plus de
 * portée nommée (AC2 tombe), plus de mise en valeur de la plus grave (AC9), plus de détection
 * de conflit (D4) — et surtout {@link regrouperParEmprise} s'applique aux Listes rouges, ce que
 * son propre JSDoc interdit : une évaluation nationale et une régionale de même code seraient
 * **fondues en une ligne**. Aucune erreur, une évaluation en moins, sur les tenants mêmes que
 * la story cite (AuRA, base belge). Relevé en revue adverse.
 *
 * ⚠️ **EXPORTÉ, et pas par confort : c'est un anti-doublon.** L'écran admin de `statuts_config`
 * pose exactement la même question (« si toutes les Listes rouges sont masquées, cette famille
 * rend-elle encore quelque chose ? ») et en avait recopié une TROISIÈME implémentation, un
 * `includes('rouge')` inline. Sur une base belge (`'Rode lijst'`) ou anglophone, le rendu et
 * l'avertissement de l'admin divergeaient : les fiches se vidaient sans qu'un mot ne l'annonce.
 * Relevé en revue adverse de S6.
 */
export function estFamilleListeRouge(famille: string | null | undefined): boolean {
  return (famille ?? '').toLocaleLowerCase('fr-FR').includes('rouge')
}

/**
 * Rang de `lrSeverityRank` au-delà duquel une catégorie n'est plus une **menace**.
 *
 * ⚠️ **Seuil dérivé de l'ORDRE, jamais d'une valeur littérale** : C1 a décalé tous les rangs
 * de +4 en une story, et le JSDoc de `LR_SEVERITY_RANK` prévient que « les valeurs numériques
 * ne sont PAS un contrat ». Écrire `<= 7` aurait survécu au compilateur et aux tests, tout en
 * désignant la mauvaise catégorie au prochain décalage.
 */
const SEUIL_MENACE = lrSeverityRank('NT')

/** Une ligne du bloc, telle que le composant la rend. Aucun calcul ne reste à faire. */
export interface LigneBloc {
  /** Identité S1 — clé de rendu stable (quadruplet `cleLigneStatut`). */
  cle: string
  /** Portée nommée (Liste rouge) ou type de statut (autres familles). Jamais vide. */
  portee: string
  /** Code à mettre en pastille. `null` = pas de pastille (code booléen, ou code absent). */
  code: string | null
  /** Libellé court, toujours non vide : jamais une pastille sans texte accessible. */
  libelle: string
  /** Phrase entière, pour l'infobulle. Jamais tronquée. */
  infobulle: string
  /** Population évaluée (LRN/LRR seulement). */
  population: string | null
  /** Millésime, uniquement là où il est lisible sans ambiguïté. */
  millesime: string | null
  /** URL de la source, si elle existe. */
  source: string | null
  /** Nombre d'emprises géographiques fondues dans cette ligne (1 = aucune fusion). */
  emprises: number
  /** Niveau administratif des emprises fusionnées (« Département »…). */
  niveauAdmin: string | null
  /** Cette ligne porte-t-elle la menace la plus grave de sa famille ? */
  pire: boolean
  /**
   * Nombre d'évaluations divergentes que la source porte pour cette même portée. `1` = aucun
   * conflit.
   *
   * ⚠️ **Un COMPTE, pas un booléen — et le composant l'interpole.** La première version rendait
   * un `enConflit: boolean` et le composant écrivait « 2 évaluations à la source » en dur, alors
   * que le prédicat déclenche dès **deux codes distincts** et n'est borné par rien : trois
   * évaluations divergentes affichaient « 2 ». Dans le bloc dont l'argumentaire entier est
   * « citer la bonne source sans se tromper », c'est le seul chiffre que le composant affirme,
   * et il était faux. Relevé par les trois couches de la revue adverse.
   */
  nbEvaluations: number
}

/** Une famille du bloc. Une famille sans ligne n'existe pas (AC7). */
export interface FamilleBloc {
  /** Valeur BRUTE de `regroupement_type` — la clé, pas l'affichage. */
  famille: string
  /** Libellé normalisé par S1 (`libelleFamille`) — jamais traduit. */
  libelle: string
  lignes: LigneBloc[]
}

// ---------------------------------------------------------------------------
// Champs résolus, un par un
// ---------------------------------------------------------------------------

/**
 * Familles dont `full_citation` suit le patron bibliographique `Auteur. ANNÉE. Titre`.
 *
 * ⚠️ **Liste FERMÉE, et c'est la décision D2 du jalon.** Mesuré sur une base réelle le 2026-08-05 :
 * le patron matche **0 ligne sur 7 607** en `Réglementation`, 0/2 690 en
 * `Conventions internationales`, 0/1 954 en `Protection`, 0/1 059 en
 * `Directives européennes` — et leurs citations portent jusqu'à **neuf** années (texte
 * d'origine + modifications successives). En extraire une, c'est présenter la date d'un
 * règlement cité en passant comme le millésime du statut.
 *
 * ⛔ **Ne pas « compléter » en ajoutant ces familles** : le silence est le comportement
 * correct, et il est testé. La date reste lisible dans la citation, en infobulle.
 */
const FAMILLES_A_MILLESIME: ReadonlySet<string> = new Set(['ZNIEFF', 'PLAN NATIONAL'])

/** Les deux familles non-LR à millésime, comparées **sans casse** (cf. {@link estFamilleListeRouge}). */
function familleAMillesime(famille: string): boolean {
  return estFamilleListeRouge(famille) || FAMILLES_A_MILLESIME.has(famille.toLocaleUpperCase('fr-FR'))
}

/** `Auteur. ANNÉE. Titre` — l'année entre deux points, seule forme non ambiguë. */
const PATRON_ANNEE = /[.,]\s*((?:19|20)\d{2})\s*\./
/** Le même patron, suivi de ce qui reste : le titre du document. */
const PATRON_TITRE = /[.,]\s*(?:19|20)\d{2}\.\s*(.+)$/

/**
 * Millésime d'une ligne — `null` dès qu'il n'est pas lisible **sans ambiguïté**.
 *
 * ⚠️ **Ne dérive JAMAIS de `cd_doc`**, contrairement à ce que proposait AC4 : `cd_doc` est un
 * identifiant de document (165208, 434629), pas une année. Un repli sur lui afficherait un
 * numéro à quatre chiffres en guise de date dès qu'il en aurait la silhouette.
 */
export function millesimeStatut(ligne: LigneStatut): string | null {
  const famille = (ligne.regroupement_type ?? '').trim()
  if (!familleAMillesime(famille)) return null
  const m = texteBrutCitation(ligne.full_citation).match(PATRON_ANNEE)
  return m ? m[1] : null
}

/**
 * Le `code_statut` est-il un **booléen de présence** plutôt qu'un code ?
 *
 * ⚠️ **6 663 lignes d'une base réelle** portent le littéral `true` : TOUTE la famille `ZNIEFF`
 * (`ZDET`, 6 247) et TOUT `Plan national` (`PNA` 125 + `exPNA` 291). Rendues telles quelles,
 * elles affichent « true » en pastille — sept fois de suite sur *Caretta caretta*.
 *
 * ⚠️ **Test STRUCTUREL (le champ est-il un booléen ?), jamais une liste de familles** : une
 * base étrangère peut poser le même booléen sous un autre `regroupement_type`, et une liste
 * de familles y serait muette.
 */
export function estCodeBooleen(code: string | null | undefined): boolean {
  const v = (code ?? '').trim().toLowerCase()
  return v === 'true' || v === 'false'
}

/**
 * Titre du document, extrait de `full_citation` **après** le patron `Auteur. ANNÉE. `.
 * `null` si le patron est absent : on ne devine pas où commence un titre.
 *
 * ⛔ **Aucune troncature** : le titre est rendu entier, éditeur et pagination compris. Il est
 * parfois long, mais couper une référence bibliographique produit une citation fausse — et
 * les familles concernées sont rares (416 lignes `Plan national` sur toute la base).
 */
export function titreDocument(ligne: LigneStatut): string | null {
  const m = texteBrutCitation(ligne.full_citation).match(PATRON_TITRE)
  if (!m) return null
  const titre = m[1].trim().replace(/\s*\.$/, '')
  return titre === '' ? null : titre
}

/** Types de Liste rouge dont `rq_statut` désigne une **population**. */
const PREFIXE_LR_POPULATION = ['LRN', 'LRR']

/**
 * Population évaluée — **LRN et LRR seulement** (AC3).
 *
 * ⚠️ `rq_statut` est POLYSÉMIQUE (S1) : populations côté LRN/LRR (`D1 - Nicheur`,
 * `Hivernant`), **critères UICN** côté LRE (`B2ab(iii)`), et sur les conventions une **liste
 * d'espèces de 250 caractères** (Convention de Berne). L'afficher partout mettrait « nicheur »
 * à côté de « B2ab(iii) » sous le même en-tête, et ferait déborder la colonne.
 */
export function populationStatut(ligne: LigneStatut): string | null {
  const type = (ligne.cd_type_statut ?? '').trim().toUpperCase()
  if (!PREFIXE_LR_POPULATION.some((p) => type.startsWith(p))) return null
  const v = (ligne.rq_statut ?? '').trim()
  return v === '' ? null : v
}

const URL_DANS_TEXTE = /https?:\/\/[^\s,]+/
/** Seuls schémas posables dans un `href`. Voir {@link sourceStatut}. */
const SCHEMA_SUR = /^https?:\/\//i
/** Ponctuation qu'une citation colle à la fin d'une URL sans qu'elle en fasse partie. */
const PONCTUATION_FINALE = /[.,;:)\]>"'»]+$/

/**
 * URL de la source : `doc_url`, sinon la première URL de la citation.
 *
 * ⚠️ **`null` est une sortie NORMALE, pas une panne.** Mesuré : `ZNIEFF` n'a **aucune**
 * source — 0 `doc_url` et 0 URL en citation sur 6 247 lignes — et 324 lignes de
 * `Liste rouge` non plus. AC5 (« la source est accessible ») est inapplicable à cette
 * famille, qui est pourtant la 3ᵉ en volume. Le bloc affiche moins ; il n'invente pas un lien.
 *
 * ⚠️ **Le SCHÉMA est filtré sur les DEUX branches, `doc_url` comprise.** La valeur part droit
 * dans un `href` (`BlocStatutsEspece`), et `v_bdc_status` est un référentiel **externe** dont
 * le contenu n'est pas sous notre contrôle — `texteBrutCitation` (S1) le dit déjà de la
 * citation. La branche « URL extraite du texte » était bornée par {@link URL_DANS_TEXTE} ;
 * `doc_url` ne l'était pas, alors que c'est la branche PRIORITAIRE : un `javascript:` en base
 * devenait un lien exécutable (React se contente d'avertir en console). Asymétrie relevée par
 * les trois couches de la revue adverse. Un `doc_url` relatif est écarté par la même garde :
 * il pointerait sur le domaine de l'observatoire, donc sur un 404 maison.
 */
export function sourceStatut(ligne: LigneStatut): string | null {
  const u = (ligne.doc_url ?? '').trim()
  if (u !== '') return SCHEMA_SUR.test(u) ? u : null
  const m = texteBrutCitation(ligne.full_citation).match(URL_DANS_TEXTE)
  if (!m) return null
  // `…/104.htm).` — la parenthèse fermante d'une citation académique n'appartient pas à l'URL,
  // et un seul caractère retiré laissait un lien mort.
  const url = m[0].replace(PONCTUATION_FINALE, '')
  return SCHEMA_SUR.test(url) ? url : null
}

/**
 * Libellé de portée d'une ligne de Liste rouge.
 *
 * ⚠️ **Qualifié par `niveau_admin`, valeur de la BASE — jamais par une table de régions.**
 * Une base de Picardie porte deux LRR (`INSEER32` = « Région », `INSEER22` = « Ancienne région ») et
 * **901 taxons portent les deux** : sans qualification, la fiche afficherait deux fois
 * « Régionale » avec des codes différents. Écrire `INSEER32 → 'Hauts-de-France'` serait
 * précisément la table de traduction qu'AC5 de S1 interdit, et elle s'évaporerait sur AuRA,
 * une base belge. Le nom exact de la région reste lisible dans la citation.
 *
 * Un libellé de région configuré par tenant est renvoyé à **S6**.
 *
 * ⚠️ **`niveau_admin` QUALIFIE le vocabulaire S1, il ne le REMPLACE pas.** La première version
 * retournait la chaîne `'Régionale'` pour les deux portées régionales dès que `niveau_admin`
 * était vide ou valait « Région » — c'est-à-dire qu'elle jetait la distinction
 * `regionale-courante` / `regionale-autre` que S1 venait de calculer, et n'utilisait **jamais**
 * `LIBELLE_PORTEE['regionale-autre']`. La base mesurée y échappait par accident (sa seconde LRR porte
 * `niveau_admin = 'Ancienne région'`) ; deux LRR toutes deux de niveau « Région » — le cas
 * nominal hors de cette base, et **le défaut du produit** puisqu'un tenant sans `region_ref` réglé
 * n'a que des `regionale-autre` — affichaient deux lignes « Régionale » avec des codes
 * différents : exactement le symptôme que D3 dit corriger. Relevé en revue adverse.
 */
export function libellePorteeAffichee(ligne: LigneStatut, portee: PorteeLr): string {
  if (portee !== 'regionale-courante' && portee !== 'regionale-autre') return LIBELLE_PORTEE[portee]
  const niveau = (ligne.niveau_admin ?? '').trim()
  // Le niveau de la base qualifie mieux que le vocabulaire interne : « Régionale · Ancienne
  // région » dit ce que « Régionale (autre région) » ne fait qu'insinuer.
  if (niveau !== '' && niveau.toLocaleLowerCase('fr-FR') !== 'région') {
    return `${LIBELLE_PORTEE['regionale-courante']} · ${niveau}`
  }
  // Le niveau ne qualifie rien : c'est le libellé S1 qui doit distinguer les deux portées,
  // sinon deux LRR de régions différentes s'affichent toutes deux « Régionale ».
  return LIBELLE_PORTEE[portee]
}

// ---------------------------------------------------------------------------
// Regroupement et conflits
// ---------------------------------------------------------------------------

/**
 * Assemble des segments en une clé **injective**.
 *
 * ⚠️ **`SEPARATEUR_CLE` (`U+0000`), jamais un NUL LITTÉRAL** — la doctrine de S1, et la
 * constante existe pour ça. La première version de ce module en écrivait un dans le source :
 * la relecture, le diff et **les trois couches de la revue adverse** y ont vu une espace et
 * ont signalé une collision qui n'existait pas. C'est exactement ce que le JSDoc de
 * `SEPARATEUR_CLE` annonçait (« invisible à la relecture et à la revue de diff »).
 *
 * ⚠️ **Marqueur de présence obligatoire** (S1, `MARQUEUR_PRESENCE`) : sans lui `null`,
 * `undefined` et `''` produisent le même segment, et une clé qui collisionne **ne lève rien** —
 * elle fond deux vérités en une.
 */
function cle(segments: ReadonlyArray<string | number | null | undefined>): string {
  return segments.map((v) => (v === null || v === undefined ? '' : `.${v}`)).join(SEPARATEUR_CLE)
}

/**
 * La ligne porte-t-elle les colonnes que S3 a ajoutées au `SELECT` ?
 *
 * ⚠️ **`undefined` (le feed ne porte pas la colonne) n'est PAS `null` (la base n'a pas la
 * valeur)** — la distinction qu'`EspeceStatutBdc` documente, et la même figure qu'INV-004 sur
 * `cd_ref_sp`. Tous les autres helpers de ce module dégradent en rendant `null` quand les
 * colonnes manquent : le bloc affiche moins, jamais faux. Les **deux seules fonctions qui
 * AFFIRMENT** quelque chose — le conflit d'évaluations et la fusion d'emprises — doivent donc
 * se taire sur un feed amputé, sinon elles fabriquent une information à partir d'une absence.
 *
 * ⚠️ **Ce n'est pas une hypothèse : c'est un défaut CONSTATÉ en production locale** sur
 * `/espece/4117` (Merle noir) le 2026-08-05. La route `/identite` pose `CACHE_AGGREGATES`
 * (`max-age=86400`, `s-maxage=86400`, `stale-while-revalidate=604800`) : après l'élargissement
 * du `SELECT`, un client servi par le cache reçoit encore l'ANCIENNE projection à 6 colonnes.
 * `cd_doc` et `rq_statut` valant alors `undefined`, la clé d'évaluation s'effondrait et trois
 * lignes LRN distinctes (LC nicheur 2016, NA hivernant 2011, NA visiteur 2011) tombaient dans
 * le même groupe : le bloc **affirmait** « 2 évaluations à la source » sur une source qui n'a
 * aucune ambiguïté. Le cache est transitoire ; la fabrication d'une fausse affirmation à
 * partir d'une absence ne l'est pas.
 */
function porteColonnesS3(l: LigneStatut): boolean {
  return l.cd_doc !== undefined && l.rq_statut !== undefined
}

/** Ce qui identifie une ligne **à l'affichage**, emprise exclue. */
const cleHorsEmprise = (l: LigneStatut): string =>
  cle([
    l.cd_type_statut,
    l.code_statut,
    l.label_statut,
    l.cd_doc,
    l.lb_type_statut,
    l.rq_statut,
    l.niveau_admin,
    l.full_citation,
    l.doc_url,
  ])

/** Ce qui identifie une **évaluation** : une portée, un document, une population. */
const cleEvaluation = (l: LigneStatut): string =>
  cle([l.cd_type_statut, l.cd_sig, l.cd_doc, l.rq_statut])

/**
 * Fond les lignes qui ne diffèrent QUE par leur emprise (`cd_sig`), en les comptant.
 *
 * ⚠️ **Ce n'est PAS l'écrasement qu'AC6 interdit** : rien de ce qui est AFFICHÉ ne diffère
 * entre elles — même code, même libellé, même document, même millésime. Une espèce
 * déterminante ZNIEFF dans les 3 départements picards produisait 3 lignes rigoureusement
 * identiques ; répéter trois fois la même phrase est moins honnête que d'écrire « 3
 * départements ».
 *
 * ⛔ **Jamais appliqué aux Listes rouges** — voir {@link construireBlocStatuts} : là, la
 * portée EST l'information, et fondre une évaluation nationale avec une régionale de même
 * code masquerait le fait que l'espèce a été évaluée deux fois.
 *
 * ⚠️ **Le compte est celui des `cd_sig` DISTINCTS, pas des lignes.** L'élargissement du
 * `DISTINCT` par cette même story fait remonter des lignes que PostgreSQL fusionnait avant :
 * compter les lignes affichait « 2 départements » là où il n'y en a qu'un.
 *
 * ⚠️ **Ne fusionne RIEN sur un feed amputé** ({@link porteColonnesS3}) : la clé s'effondrerait
 * et « 3 départements » serait une affirmation fabriquée à partir d'une absence.
 */
function regrouperParEmprise(lignes: readonly LigneStatut[]): Array<{
  ligne: LigneStatut
  emprises: number
}> {
  const par = new Map<string, { ligne: LigneStatut; emprises: number; sig: Set<string> }>()
  const seules: Array<{ ligne: LigneStatut; emprises: number }> = []
  for (const ligne of lignes) {
    // Feed amputé ⇒ on ne fusionne RIEN : la clé s'effondrerait et « 3 départements » serait
    // une affirmation fabriquée à partir d'une absence (cf. {@link porteColonnesS3}). Trois
    // lignes identiques répétées sont laides ; une ligne qui compte faux est fausse.
    if (!porteColonnesS3(ligne)) {
      seules.push({ ligne, emprises: 1 })
      continue
    }
    const sig = (ligne.cd_sig ?? '').trim()
    const k = cleHorsEmprise(ligne)
    const groupe = par.get(k)
    if (!groupe) {
      par.set(k, { ligne, emprises: 0, sig: new Set([sig]) })
      continue
    }
    groupe.sig.add(sig)
    // ⚠️ **Le REPRÉSENTANT du groupe est le plus petit `cd_sig`, jamais « le premier arrivé ».**
    // Sa `cd_sig` entre dans la clé de rendu (`cleLigneStatut`), donc garder l'ordre d'arrivée
    // faisait dépendre les clés React du plan PostgreSQL — la liste entière se remontait à un
    // `VACUUM` près. Même motif que le « taxon représentatif » du projet
    // (`array_agg(… ORDER BY …)[1]`) : quand on n'affiche qu'une ligne d'un groupe, le choix
    // doit être reproductible. Attrapé par le test d'invariance par permutation, pas par la
    // relecture.
    if (sig < (groupe.ligne.cd_sig ?? '').trim()) groupe.ligne = ligne
  }
  return [
    ...[...par.values()].map(({ ligne, sig }) => ({ ligne, emprises: sig.size })),
    ...seules,
  ]
}

/**
 * Les évaluations que la source rend **contradictoires** : même portée, même document, même
 * population, mais des codes différents.
 *
 * ⚠️ **89 taxons mesurés sur une base réelle** — la Grenouille rousse est `CR` **et** `LC` en
 * Picardie, avec `rq_statut` vide des deux côtés : rien, dans la donnée, ne permet de les
 * départager. AC6 interdit d'en écraser une ; les afficher sans un mot fait conclure à un
 * bug de l'observatoire. On les affiche toutes deux **et on dit que la source est ambiguë**.
 *
 * ⚠️ **Rend le NOMBRE de codes divergents, pas un booléen** : le composant l'interpole. Voir
 * {@link LigneBloc.nbEvaluations} — « 2 évaluations » écrit en dur mentait dès qu'il y en
 * avait trois.
 */
function evaluationsEnConflit(lignes: readonly LigneStatut[]): ReadonlyMap<string, number> {
  const codesParEvaluation = new Map<string, Set<string>>()
  for (const ligne of lignes) {
    // Feed amputé ⇒ AUCUN conflit déclaré. Voir {@link porteColonnesS3} : c'est ici que le
    // défaut du 2026-08-05 mordait, et c'est la seule fonction du module qui affirmait au lieu
    // de dégrader.
    if (!porteColonnesS3(ligne)) continue
    const code = (ligne.code_statut ?? '').trim()
    // Un code VIDE n'est pas une évaluation divergente, c'est un trou — et `classifyStatuts`
    // écarte déjà ces lignes du badge (revue C2). Le compter ferait dire « la source porte
    // deux évaluations » là où elle en porte une et une absence.
    if (code === '') continue
    const k = cleEvaluation(ligne)
    const codes = codesParEvaluation.get(k) ?? new Set<string>()
    codes.add(code)
    codesParEvaluation.set(k, codes)
  }
  return new Map(
    [...codesParEvaluation.entries()]
      .filter(([, codes]) => codes.size > 1)
      .map(([k, codes]) => [k, codes.size])
  )
}

// ---------------------------------------------------------------------------
// Composition
// ---------------------------------------------------------------------------

/**
 * Compose le bloc statuts d'une espèce.
 *
 * `region` = codes `cd_sig` de la région de référence du tenant (`admin_config['region_ref']`).
 * Vide ⇒ aucune LRR n'est « courante » (défaut **neutre**, jamais Picardie par défaut — S1).
 *
 * ⚠️ **Un tableau VIDE veut dire « aucun bloc », pas « un bloc vide »** (AC7). Les deux tiers
 * des taxons observés (6 908 sur ~9 550, soit 72 %) n'ont aucun statut : ce n'est pas un cas
 * limite, c'est le cas majoritaire. Rendre une card à titre et à vide serait le pire cas
 * d'a11y de la série — doctrine projet, cf. `isCouchesPanelVisible`.
 */
export function construireBlocStatuts(
  lignes: readonly LigneStatut[],
  region: readonly string[] = [],
  /**
   * Ce que le tenant a choisi de montrer (story `backlog-statuts-s6`, réglages (c) et (d)).
   * Absent ⇒ **tout est visible** : une instance vierge rend exactement le bloc d'avant la
   * story, sans aucune ligne DB.
   *
   * ⚠️ **Le masquage est une composition d'AFFICHAGE, jamais une règle de sélection** (D4) :
   * il s'applique ICI, en aval de `classifyStatuts`, qui ne le connaît pas. Le remonter en
   * amont de la sélection permettrait de **minorer la menace** — cacher la liste qui dit `CR`
   * pour laisser afficher `LC` —, c'est-à-dire la classe de mensonge que C1 et C2 existent
   * pour tuer. Conséquence assumée : la pastille de la card peut désigner une ligne que ce
   * bloc masque. L'écran admin l'avertit.
   */
  statutsConfig?: ResolvedStatutsConfig
): FamilleBloc[] {
  // AC8 — `SENSIBILITE` n'est pas un statut de conservation : c'est une consigne de floutage.
  const retenues = lignes.filter((l) => {
    if (!estFamilleConservation(l.regroupement_type)) return false
    if (statutsConfig === undefined) return true
    if (estFamilleMasquee(statutsConfig, l.regroupement_type)) return false
    // ⚠️ **Le masque de LISTE est borné aux familles Liste rouge** : une ligne de Protection
    // porte elle aussi un couple `(cd_type_statut, cd_sig)`, donc une clé de liste valide.
    // Sans cette garde, masquer `PN|TERFXFR` viderait la Protection depuis un contrôle
    // intitulé « Listes rouges affichées » — un réglage qui fait autre chose que ce qu'il dit.
    if (estFamilleListeRouge(l.regroupement_type) && estListeMasquee(statutsConfig, l)) return false
    return true
  })

  const parFamille = new Map<string, LigneStatut[]>()
  for (const ligne of retenues) {
    const famille = (ligne.regroupement_type ?? '').trim()
    const groupe = parFamille.get(famille) ?? []
    groupe.push(ligne)
    parFamille.set(famille, groupe)
  }

  return [...parFamille.entries()]
    // AC1/D5 — l'ordre des familles vit dans `FAMILLES_STATUT` (S1). Famille inconnue mais
    // NOMMÉE ⇒ fin de liste, jamais masquée : masquer une contrainte juridique inconnue serait
    // le seul mode de panne réellement grave de ce bloc.
    //
    // ⚠️ **Une famille VIDE ou `NULL`, en revanche, EST écartée** — par `estFamilleConservation`
    // (S1), et c'est délibéré, pas un oubli : sans `regroupement_type`, rien ne permet de
    // distinguer une contrainte juridique d'une consigne de floutage `SENSIBILITE`, et exposer
    // la seconde dans un bloc public coûte plus cher que de taire la première. Le badge
    // consolidé, lui, accepte ces lignes sur le seul `cd_type_statut` : les deux surfaces
    // peuvent donc diverger sur une ligne à famille nulle. Écart CONNU et assumé, consigné au
    // travail différé — relevé en revue adverse, où le JSDoc promettait l'inverse.
    .sort(([a], [b]) => ordreFamille(a) - ordreFamille(b))
    .map(([famille, lignesFamille]) => ({
      famille,
      libelle: libelleFamille(famille),
      lignes: composerLignes(famille, lignesFamille, region),
    }))
    // AC7 — une famille sans ligne rendable ne se rend pas.
    .filter((f) => f.lignes.length > 0)
}

/**
 * Clé de départage **final** de l'ordre d'affichage. Voir le comparateur de
 * {@link composerLignes} : sans elle, l'ordre des ex-aequo est celui de PostgreSQL.
 */
const cleTri = (l: LigneStatut): string => cle([cleLigneStatut(l), l.code_statut, l.label_statut])

function composerLignes(
  famille: string,
  lignes: readonly LigneStatut[],
  region: readonly string[]
): LigneBloc[] {
  const estLr = estFamilleListeRouge(famille)
  const conflits = estLr ? evaluationsEnConflit(lignes) : new Map<string, number>()
  const groupes = estLr
    ? lignes.map((ligne) => ({ ligne, emprises: 1 }))
    : regrouperParEmprise(lignes)

  const enrichies = groupes.map(({ ligne, emprises }) => {
    const portee = estLr ? porteeLr(ligne, region) : null
    return {
      ligne,
      emprises,
      portee,
      // ⚠️ Rang CROISSANT = MOINS grave (`EX` = 0) : le plus grave est le MINIMUM. Un
      // `Math.max` naïf désignait `NE`/`NA` — l'ABSENCE d'évaluation — comme le plus grave,
      // et surlignait « Non évaluée » en rouge plein (relevé au jalon de dessin).
      gravite: estLr ? lrSeverityRank(ligne.code_statut ?? '') : Number.POSITIVE_INFINITY,
    }
  })

  const pireGravite = Math.min(...enrichies.map((e) => e.gravite))

  enrichies.sort((a, b) => {
    if (estLr) {
      // D1 — ordre par PORTÉE (du plus local au plus global), la gravité ne départageant que
      // les ex-aequo. Un ordre par gravité changerait à chaque espèce : la colonne de portée
      // ne se lirait plus en diagonale, et « et chez nous ? » demanderait de tout balayer.
      const parPortee = ORDRE_PORTEES[a.portee!] - ORDRE_PORTEES[b.portee!]
      if (parPortee !== 0) return parPortee
      if (a.gravite !== b.gravite) return a.gravite - b.gravite
    } else {
      const parCode = (a.ligne.code_statut ?? '').localeCompare(b.ligne.code_statut ?? '', 'fr')
      if (parCode !== 0) return parCode
    }
    // ⚠️ **Départage FINAL, sinon l'ordre affiché est celui de PostgreSQL.** Aucun des deux
    // comparateurs ci-dessus n'est total, et la route ne porte **délibérément** pas d'`ORDER BY`
    // (INV-007) : `Array.sort` étant stable, les ex-aequo gardaient l'ordre d'ARRIVÉE, donc le
    // plan d'exécution. Deux `LRN VU` (nicheur / hivernant) — le cas qu'AC6 impose d'afficher
    // en deux lignes — permutaient d'un `VACUUM` à l'autre ; et toute la famille ZNIEFF porte
    // le même `code_statut` (`true`, 6 247 lignes), donc son ordre entier en dépendait. C'est
    // la thèse même de la story appliquée au bloc qu'elle livre. Relevé en revue adverse.
    const ka = cleTri(a.ligne)
    const kb = cleTri(b.ligne)
    return ka < kb ? -1 : ka > kb ? 1 : 0
  })

  // ⚠️ **UNE seule ligne porte la couleur pleine — AC9 dit « la SEULE ».** `pire` était un test
  // d'égalité au minimum : toute espèce portant deux LR de même code menaçant (`LRN VU` +
  // `LRR VU`, banal) rendait DEUX pastilles pleines et deux bandes ambre, c'est-à-dire deux
  // « la plus grave ». Le test d'AC9 ne pouvait pas le voir : ses trois fixtures ont trois
  // gravités distinctes, donc `toHaveLength(1)` était acquis par construction. Le tri au-dessus
  // étant désormais total, « la première des ex-aequo » est un choix reproductible.
  const indexPire = enrichies.findIndex((e) => e.gravite === pireGravite && e.gravite <= SEUIL_MENACE)

  return enrichies.map(({ ligne, emprises, portee }, index) => {
    const booleen = estCodeBooleen(ligne.code_statut)
    const code = (ligne.code_statut ?? '').trim()
    return {
      // ⚠️ **`cleLigneStatut` NE SUFFIT PAS comme clé de rendu.** Le quadruplet d'identité de
      // S1 est `(cd_type_statut, cd_sig, rq_statut, cd_doc)` : il ne porte pas le
      // `code_statut`. Les deux évaluations divergentes d'une même portée (89 taxons, le cas
      // D4) partagent donc exactement la même clé — et à clés égales React est explicitement
      // autorisé à **omettre** un enfant, c'est-à-dire à faire disparaître une évaluation
      // réelle que AC6 impose d'afficher. Le seul signe en production est un avertissement
      // console que personne ne lit.
      //
      // ⛔ Ne PAS régler ça en ajoutant `code_statut` à `cleLigneStatut` : ce quadruplet est
      // l'identité d'AFFICHAGE de S1, ses collisions sont mesurées et assumées, et d'autres
      // surfaces en dépendent. L'index suffit ici — la liste est statique et jamais réordonnée
      // après rendu, donc la contre-indication habituelle des clés indicées ne s'applique pas.
      cle: `${cleLigneStatut(ligne)}#${code}#${index}`,
      portee: estLr ? libellePorteeAffichee(ligne, portee!) : (ligne.lb_type_statut ?? '').trim(),
      code: booleen || code === '' ? null : code,
      libelle: libelleLigne(ligne, estLr, booleen),
      infobulle: renduStatut(ligne, 'infobulle') ?? '',
      population: populationStatut(ligne),
      millesime: millesimeStatut(ligne),
      source: sourceStatut(ligne),
      emprises,
      niveauAdmin: (ligne.niveau_admin ?? '').trim() || null,
      // Seule une vraie MENACE est mise en valeur : `LC`, `DD`, `NA` et `NE` sont des
      // absences de menace ou d'évaluation. Les surligner « affirmerait une absence de
      // menace » avec l'emphase réservée au danger (AC négatif visuel).
      pire: estLr && index === indexPire,
      nbEvaluations: conflits.get(cleEvaluation(ligne)) ?? 1,
    }
  })
}

/**
 * Libellé court d'une ligne. **Toujours non vide** : une pastille sans texte accessible est
 * illisible en daltonisme, et la palette UICN met du rouge et du vert côte à côte.
 *
 * ⛔ **Ne raccourcit qu'en CHOISISSANT un champ existant** (`fragmentCourt` de S1), jamais en
 * coupant du texte : tronquer un intitulé juridique produit une citation fausse.
 */
function libelleLigne(ligne: LigneStatut, estLr: boolean, booleen: boolean): string {
  if (booleen) {
    // Le code ne dit rien (`true`) : c'est le document qui porte l'information.
    return titreDocument(ligne) ?? (ligne.label_statut ?? '').trim()
  }
  const label = (ligne.label_statut ?? '').trim()
  // Une catégorie UICN est déjà un nom court (`Vulnérable`) : elle se suffit.
  if (estLr) return label
  return fragmentCourt(label) ?? label
}
