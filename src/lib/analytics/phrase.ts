// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Générateur de la **phrase copiable** de l'écran « Fréquentation » (story analytics-3,
 * AC5① / AC6). Module **PUR** et **autonome** : aucune dépendance, y compris aucune sur
 * `rollup.ts` (il définit son propre type d'entrée) — c'est ce qui permet à `rollup.ts`
 * d'importer `PETIT_ECHANTILLON_SEUIL` d'ici sans créer de cycle.
 *
 * Ce que cette phrase est : la réponse toute faite du chargé de mission à son élu (« ça sert
 * à quelque chose ? »), en cinq secondes, sans jargon d'analyste. C'est le trésor UX de
 * l'écran — les 4 KPI en sont la justification chiffrée, pas l'inverse.
 *
 * ⚠️ **Trois règles de véracité y sont cousues, pas décoratives :**
 *  1. le mot est **« visites »**, jamais « visiteurs » ni « personnes » — le cookieless
 *     salé-par-jour déduplique DANS la journée, jamais entre les jours (corollaire assumé de
 *     l'exemption CNIL). Un total mensuel est une somme d'uniques quotidiens ; l'appeler
 *     « personnes » serait un surcomptage présenté à un élu ;
 *  2. **petit échantillon** ⇒ aucun pourcentage nulle part (un « +300 % » sur 3→12
 *     décrédibilise le produit entier) ;
 *  3. **mois en cours** ⇒ aucun delta (comparer un mois partiel à un mois complet donne un
 *     recul mécanique, toujours négatif en début de mois).
 *
 * Les règles 2 et 3 sont appliquées EN AMONT par `kpiFromDailyRows` (qui rend `deltaPct =
 * null`) ; ce module ne fait que refuser de parler de progression quand il n'a pas de delta.
 * La duplication serait une divergence en puissance : ici, `deltaPct === null` est le seul
 * signal lu.
 */

import { nomFrancaisEspece } from '@/lib/nomVernaculaire'

/**
 * En dessous de ce nombre de visites **sur le mois comparé**, aucun pourcentage n'est
 * produit — ni dans la phrase, ni sur la carte. Seuil de crédibilité, pas de statistique :
 * la variation relative d'un très petit échantillon est vraie et trompeuse à la fois.
 */
export const PETIT_ECHANTILLON_SEUIL = 20

/** Ce dont la phrase a besoin — sous-ensemble structurel du payload de `/api/admin/analytics`. */
export interface PhraseInput {
  /** Mois affiché, `YYYY-MM`. */
  mois: string
  /** Le mois affiché est-il le mois courant (donc partiel) ? */
  enCours: boolean
  /** Aucune donnée sur le mois ⇒ la phrase cède la place à la carte d'attente. */
  vide: boolean
  visites: number
  /** Variation vs mois précédent, **déjà masquée** (null) si non publiable. */
  deltaPct: number | null
  /** Part de visites sur téléphone, `null` si aucune visite. */
  pctMobile: number | null
  /** Espèce la plus consultée du mois — nom déjà résolu par la route. */
  vedette: {
    /** Clé de la surcharge éditoriale du nom (backlog-noms-fr) ; absent : premier nom TaxRef. */
    cdRef?: number | null
    nomVern: string | null
    nomValide: string | null
  } | null
  /** Cible la plus consultée du mois (chemin normalisé), pour la version longue. */
  ficheTop: string | null
}

/** Rendu d'une phrase : le texte brut (copiable) + le nom scientifique à mettre en italique. */
export interface PhraseRendue {
  /** Texte prêt à coller dans un mail ou un rapport. */
  texte: string
  /**
   * Nom scientifique cité, quand aucun nom vernaculaire n'existait. L'UI le rend en
   * *italique* (convention taxonomique) ; le presse-papiers reçoit le texte brut.
   */
  nomScientifique: string | null
}

const MOIS_FR = [
  'janvier', 'février', 'mars', 'avril', 'mai', 'juin',
  'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre',
]

/** `2026-07` → `juillet 2026`. Entrée hors format ⇒ rendue telle quelle (jamais « NaN »). */
export function formatMoisFr(moisISO: string): string {
  const m = /^(\d{4})-(\d{2})$/.exec(moisISO)
  if (!m) return moisISO
  const index = Number(m[2]) - 1
  if (index < 0 || index > 11) return moisISO
  return `${MOIS_FR[index]} ${m[1]}`
}

/** `2026-07` → `2026-06` (mois précédent, année franchie correctement). */
export function moisPrecedent(moisISO: string): string {
  const m = /^(\d{4})-(\d{2})$/.exec(moisISO)
  if (!m) return moisISO
  const annee = Number(m[1])
  const mois = Number(m[2])
  return mois === 1
    ? `${annee - 1}-12`
    : `${annee}-${String(mois - 1).padStart(2, '0')}`
}

/**
 * Libellé humain des écrans **statiques** de l'observatoire, pour la version longue.
 *
 * ⚠️ **On ne colle JAMAIS un chemin d'URL brut dans la phrase.** Le texte est fait pour être
 * copié dans un mail à un élu ; « La page la plus consultée était /territoire/com/80001. » est
 * du jargon d'analyste — exactement ce que l'écran existe pour supprimer. Les chemins
 * dynamiques (territoire, fiche, embed) n'ont pas de libellé résolvable ici (ce module est
 * **pur** et ne connaît ni la base ni l'identité des taxons) ⇒ la proposition est **omise**
 * plutôt que rendue illisible. L'espèce vedette, elle, porte déjà un nom.
 */
const LIBELLE_CHEMIN: Record<string, string> = {
  '/': "la page d'accueil",
  '/especes': 'la liste des espèces',
  '/territoires': 'la carte des territoires',
  '/mentions-legales': 'les mentions légales',
}

/** Nombre en français, avec espace insécable fine comme séparateur (`1 234`). */
function nombreFr(n: number): string {
  return new Intl.NumberFormat('fr-FR').format(n)
}

/** « visite » / « visites » — un chiffre à 1 mérite le singulier. */
function pluriel(n: number, singulier: string, pluriel_: string): string {
  return n === 1 ? singulier : pluriel_
}

/**
 * Nom d'affichage d'une espèce : son nom français (`nomFrancaisEspece`, jamais la liste `nom_vern`
 * brute de TaxRef, backlog-noms-fr-4), sinon scientifique (que l'UI rendra en italique). Retourne
 * `null` si rien n'est résolvable, **jamais** « undefined », jamais un `cd_ref` nu montré à un élu
 * (AC6b). La phrase se colle dans un mail : le nom seul, sans le latin entre parenthèses.
 */
function nomVedette(
  vedette: PhraseInput['vedette'],
): { nom: string; scientifique: boolean } | null {
  if (!vedette) return null
  const vern = nomFrancaisEspece(vedette.cdRef, vedette.nomVern)
  if (vern) return { nom: vern, scientifique: false }
  const valide = vedette.nomValide?.trim()
  if (valide) return { nom: valide, scientifique: true }
  return null
}

/**
 * Phrase COURTE — une seule phrase, celle qu'on colle dans un mail à un élu.
 *
 * Structure adaptative : chaque proposition n'apparaît que si elle est **publiable**. Une
 * phrase sans vedette et sans delta reste une phrase valide et fière, pas un moignon.
 */
export function phraseCourte(input: PhraseInput): PhraseRendue {
  const mois = formatMoisFr(input.mois)

  if (input.vide || input.visites === 0) {
    return {
      texte: `En ${mois}, aucune visite n'a encore été enregistrée sur votre observatoire.`,
      nomScientifique: null,
    }
  }

  const parts: string[] = [
    `En ${mois}, votre observatoire a reçu ${nombreFr(input.visites)} ${pluriel(input.visites, 'visite', 'visites')}.`,
  ]

  const vedette = nomVedette(input.vedette)
  if (vedette) {
    parts.push(`L'espèce vedette du mois était ${vedette.nom}.`)
  }

  // `deltaPct === null` est le SEUL signal : petit échantillon et mois en cours ont déjà été
  // tranchés en amont (kpiFromDailyRows). Rejuger ici ferait diverger les deux endroits.
  if (input.deltaPct !== null && input.deltaPct !== 0) {
    const sens = input.deltaPct > 0 ? 'progressé' : 'reculé'
    parts.push(
      `La fréquentation a ${sens} de ${nombreFr(Math.abs(input.deltaPct))} % par rapport à ${formatMoisFr(moisPrecedent(input.mois))}.`,
    )
  } else if (input.deltaPct === 0) {
    parts.push(`La fréquentation est stable par rapport à ${formatMoisFr(moisPrecedent(input.mois))}.`)
  }

  return {
    texte: parts.join(' '),
    nomScientifique: vedette?.scientifique ? vedette.nom : null,
  }
}

/**
 * Phrase LONGUE — 2 à 3 phrases : la courte, plus la page la plus consultée et la part
 * mobile. Mêmes règles de véracité (aucune information non publiable n'est ajoutée).
 */
export function phraseLongue(input: PhraseInput): PhraseRendue {
  const courte = phraseCourte(input)
  if (input.vide || input.visites === 0) return courte

  const parts = [courte.texte]

  const libelleTop = input.ficheTop ? LIBELLE_CHEMIN[input.ficheTop] : undefined
  if (libelleTop) {
    parts.push(`La page la plus consultée était ${libelleTop}.`)
  }
  if (input.pctMobile !== null) {
    parts.push(`${nombreFr(input.pctMobile)} % des visites ont été faites depuis un téléphone.`)
  }
  parts.push(
    "Ces chiffres sont mesurés sans cookie et sans aucune donnée personnelle : la mesure d'audience est exemptée de consentement (CNIL).",
  )

  return { texte: parts.join(' '), nomScientifique: courte.nomScientifique }
}
