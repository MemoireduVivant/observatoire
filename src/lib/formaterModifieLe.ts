// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * **« Modifié le JJ/MM/AAAA à HH:MM »** : le seul formateur de la date de modification de l'admin
 * (story backlog-admin-13a, AC5 ; décision S3-D5).
 *
 * ⛔ Le fuseau `Europe/Paris` est FIXÉ. Sans lui, la chaîne suit le fuseau du processus : un
 * conteneur de production en UTC affichait 12:05 pour un réglage enregistré à 14:05 à Paris, et
 * le poste de dev, lui à l'heure de Paris, ne le voyait pas.
 *
 * Module pur, sans dépendance serveur : le `GET /api/admin/config` l'emploie pour sa charge, et
 * une page de l'admin pour la date qu'elle affiche après un enregistrement réussi.
 */

const JOUR = new Intl.DateTimeFormat('fr-FR', {
  timeZone: 'Europe/Paris',
  day: '2-digit',
  month: '2-digit',
  year: 'numeric',
})

const HEURE = new Intl.DateTimeFormat('fr-FR', {
  timeZone: 'Europe/Paris',
  hour: '2-digit',
  minute: '2-digit',
})

/**
 * La date sans le préfixe « Modifié le » (c'est `ModifiedAt` qui l'écrit). `null` pour une date
 * absente ou illisible : `ModifiedAt` n'affiche alors rien, jamais « Invalid Date ».
 */
export function formaterModifieLe(date: Date | string | null | undefined): string | null {
  if (date === null || date === undefined) return null
  const d = date instanceof Date ? date : new Date(date)
  if (Number.isNaN(d.getTime())) return null
  return `${JOUR.format(d)} à ${HEURE.format(d)}`
}

const MOTIF = /^(\d{2})\/(\d{2})\/(\d{4}) à (\d{2}):(\d{2})$/

/** « JJ/MM/AAAA à HH:MM » rendu comparable (« AAAAMMJJHHMM »), `null` si illisible. */
function cleTri(date: string | null | undefined): string | null {
  const m = date ? MOTIF.exec(date) : null
  return m ? `${m[3]}${m[2]}${m[1]}${m[4]}${m[5]}` : null
}

/**
 * La plus récente de deux dates DÉJÀ formatées (story backlog-admin-13c) : une carte qui écrit deux
 * clés date par la dernière écriture de l'une ou de l'autre. Une date absente ou illisible cède.
 */
export function plusRecenteModifieLe(a: string | null | undefined, b: string | null | undefined): string | null {
  const ka = cleTri(a)
  const kb = cleTri(b)
  if (ka === null) return kb === null ? null : (b as string)
  if (kb === null) return a as string
  return kb > ka ? (b as string) : (a as string)
}
