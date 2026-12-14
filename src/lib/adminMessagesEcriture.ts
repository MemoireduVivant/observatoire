// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * **Les messages d'un enregistrement admin : une constante par cause, et nulle part ailleurs**
 * (story `backlog-admin-06-enregistrement-atomique`, AC13, qui reprend `backlog-admin-messages-erreur-cause`).
 *
 * ⛔ **Module PUR À ZÉRO IMPORT**, lu par le navigateur (`useAdminConfig`) ET par le serveur (la
 * route `/api/admin/choropleth-config`). Une chaîne d'écran recopiée ailleurs, doc comprise,
 * diverge en trois mois, et c'est la copie qui a tort.
 *
 * ⚠️ **Aucun message pour une cause que le serveur ne sait pas isoler** (D7 de la story absorbée).
 * Une base injoignable, un mot de passe changé, un tunnel tombé rendent le même 500 : ils passent
 * par le FILET, qui demande l'heure exacte (c'est elle qui rend un log retrouvable). Une phrase
 * précise posée sur une détection approximative envoie l'admin réparer la mauvaise chose, avec
 * confiance.
 *
 * ⚠️ **Jamais le texte brut d'une exception PostgreSQL** à l'écran (D6) : illisible pour l'admin,
 * et une fuite de structure interne. Les seuls textes serveur affichés tels quels sont les refus
 * 422, rédigés pour l'admin.
 */

/** Succès d'un enregistrement (bandeau du hook, texte inchangé depuis l'origine). */
export const MESSAGE_SUCCES_ENREGISTREMENT = 'Modifications enregistrées'

/**
 * Un autre enregistrement a changé ces réglages depuis leur lecture (409) : rien n'a été écrit
 * (story backlog-admin-14b, AC9b). `libelles` : les noms PRODUIT des clés en conflit, jamais leurs
 * identifiants (`libellesSections`, la table du bandeau du bac à sable, nomme côté appelant : ce
 * module n'importe rien).
 *
 * ⚠️ Recharger, pas réessayer : la version lue est périmée, un second « Enregistrer » rendrait le
 * même 409. La fusion assistée n'est pas prévue (S3-D6).
 */
export function messageConflitVersion(libelles: readonly string[]): string {
  const quoi = libelles.length > 0 ? ` : ${libelles.join(', ')}` : ''
  return `Ces réglages ont été modifiés ailleurs depuis l’ouverture de la page${quoi}. Rechargez la page pour voir la version actuelle.`
}

/**
 * Le rangement des graphiques porte des réglages qu'un code plus récent a écrits (409
 * `layout_illisible`, story `backlog-sommaire-5`) : rien n'a été écrit (story
 * `backlog-sommaire-14a`, AC12). Filet serveur : l'écran Graphiques n'écrit pas un monde illisible
 * hors du geste « Retirer les réglages inconnus », ce message ne se lit que si la base a changé
 * entre la lecture et l'enregistrement.
 *
 * `champ` : le monde refusé (`mondes.espece`), absent pour un refus de la ligne entière. Le texte
 * nomme le monde comme l'admin le voit, jamais par son identifiant.
 *
 * ⚠️ Testé mot pour mot (`adminMessagesEcriture.test.ts`) : la garde de rédaction ne lit pas `src/lib/**`.
 */
export function messageLayoutIllisible(champ: unknown): string {
  const suite = 'des réglages que cette version de l’observatoire ne connaît pas. Rien n’a été enregistré. Rechargez la page pour les voir.'
  if (champ === 'mondes.espece') return `Les sections des fiches espèce et taxon contiennent ${suite}`
  if (champ === 'mondes.territoire') return `Les sections des pages territoire contiennent ${suite}`
  return `Le rangement des graphiques contient ${suite}`
}

/**
 * Session expirée (réponse 401, la détection de `redirectToLoginOn401`).
 *
 * ⚠️ « Vos réglages sont toujours affichés » est la phrase utile : c'est le seul cas où l'admin
 * peut récupérer son travail, et il ne le devinera pas. D'où l'absence de redirection sur une
 * ÉCRITURE : partir vers `/admin/login` jetterait précisément ces réglages.
 */
export const MESSAGE_ENREGISTREMENT_EN_COURS =
  'Un enregistrement est déjà en cours : patientez un instant avant de recommencer.'

export const MESSAGE_SESSION_EXPIREE =
  'Session expirée : reconnectez-vous pour enregistrer. Vos réglages sont toujours affichés à l’écran : reconnectez-vous dans un autre onglet, puis cliquez à nouveau sur Enregistrer.'

/** Filet de sécurité : toute cause que le serveur ne sait pas isoler, et tout corps illisible. */
export const MESSAGE_FILET_ENREGISTREMENT =
  'Enregistrement impossible : une erreur inattendue s’est produite. Réessayez ; si le problème persiste, transmettez ce message et l’heure exacte à la personne qui gère l’observatoire.'

/**
 * Écritures HORS LOT en échec (story backlog-admin-13b, AC2) : les explications de graphique vivent
 * dans une autre table que la configuration, elles s'écrivent après le lot, une par une, et chacune
 * a son verdict. Le message nomme celles qui ont échoué, et seulement elles.
 *
 * ⚠️ `resteEnregistre` : le lot, ou une autre écriture hors lot, est passé. Sans le dire, l'admin
 * croirait devoir tout refaire ; en le disant à tort, il croirait son réglage posé.
 */
export function messageEchecHorsLot(nonEnregistres: readonly string[], resteEnregistre: boolean): string {
  const liste = nonEnregistres.join(', ')
  const relance = 'Vos modifications sont toujours affichées : cliquez à nouveau sur Enregistrer pour réessayer.'
  return resteEnregistre
    ? `Le reste est enregistré, sauf ${liste}. ${relance}`
    : `Enregistrement impossible pour ${liste}. ${relance}`
}

/**
 * Refus d'une valeur (réponse 422) : nomme la clé, et le champ quand Zod le donne.
 *
 * ⚠️ Sans la clé nommée, ce message ne vaut pas mieux que le filet : dans un lot de sept clés,
 * « une valeur n'est pas acceptée » ne dit pas laquelle.
 */
export function messageRefusValeur(refus: { cle: string; champ?: string; raison: string }): string {
  const champ = refus.champ ? `, champ ${refus.champ}` : ''
  // La raison rédigée par le serveur finit parfois par un point : on ne le double pas.
  const raison = refus.raison.replace(/[.\s]+$/, '')
  return `Enregistrement refusé pour « ${refus.cle} »${champ} : ${raison}. Corrigez cette valeur puis enregistrez à nouveau.`
}

/**
 * Table absente (`42P01`) à l'écriture : rien ne se réparera en réessayant.
 *
 * ⚠️ Le schéma vient de `DB_SCHEMA` (passé par l'appelant serveur), jamais d'un littéral `web` :
 * sur une instance `mdv`, la phrase renverrait le déployeur vers une table qui n'existe nulle part.
 */
export function messageTableAbsente(table: string, schema: string, script: string): string {
  return (
    'Enregistrement impossible : l’installation de la base n’est pas terminée. ' +
    'Vos réglages ne peuvent pas être écrits : la table qui les stocke n’existe pas encore dans la base de cette instance. ' +
    'Ce n’est pas une erreur de votre part et rien ne se réparera en réessayant : transmettez ce message à la personne qui a installé l’observatoire. ' +
    `Détail technique : table ${table} absente du schéma ${schema}. Script à rejouer : ${script}.`
  )
}

/**
 * **Le message d'une écriture refusée, déduit de la réponse.** Pur : statut et corps déjà lus.
 *
 * `corps` est ce que le client a pu lire, `null` quand le corps est vide, non JSON (page HTML d'un
 * proxy) ou illisible. Toute forme inattendue retombe sur le filet : jamais `undefined` dans un
 * bandeau, jamais un libellé interne (`CSRF check failed`, `Unknown section key`) qu'un admin ne
 * peut pas actionner.
 */
export function messageEchecEcriture(statut: number, corps: unknown): string {
  if (statut === 401) return MESSAGE_SESSION_EXPIREE
  if (statut === 409 && corps !== null && typeof corps === 'object' && (corps as { error?: unknown }).error === 'layout_illisible') {
    return messageLayoutIllisible((corps as { champ?: unknown }).champ)
  }
  if (statut !== 422 || corps === null || typeof corps !== 'object') return MESSAGE_FILET_ENREGISTREMENT
  const c = corps as { error?: unknown; cle?: unknown; champ?: unknown; raison?: unknown }
  const raison = typeof c.raison === 'string' && c.raison !== '' ? c.raison : null
  if (typeof c.cle === 'string' && c.cle !== '' && raison) {
    return messageRefusValeur({
      cle: c.cle,
      champ: typeof c.champ === 'string' && c.champ !== '' ? c.champ : undefined,
      raison,
    })
  }
  // Un 422 sans clé nommée : le texte serveur est rédigé pour l'admin (plafond d'images, …).
  if (typeof c.error === 'string' && c.error !== '') return c.error
  return MESSAGE_FILET_ENREGISTREMENT
}
