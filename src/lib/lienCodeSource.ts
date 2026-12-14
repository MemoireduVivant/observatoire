// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Module serveur du lien « Code source » : branche le noyau pur sur `APP_SOURCE_CODE_URL`, lue à
 * chaque rendu, et sur la version de `package.json`. Importé par les deux mises en page seules,
 * jamais par un composant client (garde `lienCodeSourceCablage.test.ts`).
 * La version est importée, donc figée à la construction : elle ne dépend ni de `.git`, ni d'un
 * fichier à retrouver sur le disque de l'hébergeur.
 */
import paquet from '../../package.json'
import { resoudreLienCodeSource } from './lienCodeSourceCore'

let refusSignale = false

export function getLienCodeSource(): string {
  // Lue à chaque rendu : un redémarrage suffit à la changer, sans reconstruction.
  const { lien, variableRefusee } = resoudreLienCodeSource(process.env.APP_SOURCE_CODE_URL, paquet.version)
  if (variableRefusee && !refusSignale) {
    refusSignale = true
    console.error(
      '[code-source] APP_SOURCE_CODE_URL ignorée : adresse https absolue attendue, sans identifiants ni espace, 2 048 caractères au plus. Lien par défaut servi.',
    )
  }
  return lien
}
