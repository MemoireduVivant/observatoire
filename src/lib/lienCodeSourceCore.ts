// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Noyau pur du lien « Code source » de chaque page : aucun import de `fs`, de `process` ni de
 * `next/*`. Le module serveur `lienCodeSource.ts` lui passe `APP_SOURCE_CODE_URL` et la version de
 * `package.json`. Une adresse refusée rend le dépôt public, jamais l'adresse de l'instance.
 * Contrat de la variable : docs/configuration/env.md.
 */
import { semverValide } from './buildInfoCore'
import { SOURCE_CODE_URL_TEMPLATE, SOURCE_REPOSITORY_URL } from './productIdentity'

/** Jeton remplacé, à chacune de ses occurrences, par la version servie. */
export const JETON_VERSION = '{version}'

/** Au-delà, une adresse est refusée, mesurée après le remplacement de `{version}`. */
export const LONGUEUR_MAX_ADRESSE = 2048

/** Version qui sert seulement à éprouver la forme d'un gabarit quand la vraie est illisible. */
const VERSION_ESSAI = '0.0.0'

/** Espace ou caractère de contrôle : `new URL` les retirerait en silence, on refuse. */
const CARACTERE_INTERDIT = /[\s\u0000-\u001f\u007f]/

/**
 * Piège : `new URL('https:forge.example/x')` lit une adresse absolue, mais le navigateur résout ce
 * `href` par rapport à la page servie en `https:` et mène à l'instance. Les deux barres sont exigées.
 */
const DEBUT_ABSOLU = /^https:\/\//i

export interface LienCodeSource {
  lien: string
  /** Vrai quand la variable était posée mais refusée : le module serveur l'écrit au journal. */
  variableRefusee: boolean
}

/** Adresse absolue en `https:`, sans identifiants ni espace, de longueur bornée. */
function adresseAcceptable(adresse: string): boolean {
  if (adresse.length > LONGUEUR_MAX_ADRESSE || CARACTERE_INTERDIT.test(adresse)) return false
  if (!DEBUT_ABSOLU.test(adresse)) return false
  try {
    const url = new URL(adresse)
    return url.protocol === 'https:' && url.username === '' && url.password === ''
  } catch {
    return false
  }
}

function remplir(gabarit: string, version: string): string {
  return gabarit.split(JETON_VERSION).join(version)
}

/**
 * Le lien rendu. Variable absente ou refusée : le dépôt public à l'étiquette `v<version>`.
 * Piège : sans version lisible, aucune étiquette n'est inventée ; un gabarit qui attend la version
 * mène alors à la racine du dépôt public, une adresse sans `{version}` reste telle quelle.
 */
export function resoudreLienCodeSource(valeur: string | undefined, version: unknown): LienCodeSource {
  const versionLue = semverValide(version) ? version : null
  const defaut = versionLue === null ? SOURCE_REPOSITORY_URL : remplir(SOURCE_CODE_URL_TEMPLATE, versionLue)
  const gabarit = (valeur ?? '').trim()
  if (gabarit === '') return { lien: defaut, variableRefusee: false }

  if (!adresseAcceptable(remplir(gabarit, versionLue ?? VERSION_ESSAI))) {
    return { lien: defaut, variableRefusee: true }
  }
  if (!gabarit.includes(JETON_VERSION)) return { lien: gabarit, variableRefusee: false }
  if (versionLue === null) return { lien: SOURCE_REPOSITORY_URL, variableRefusee: false }
  return { lien: remplir(gabarit, versionLue), variableRefusee: false }
}
