// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Wrapper SERVEUR de la version du logiciel (story backlog-admin-22) : branche le noyau pur
 * `buildInfoCore.ts` sur `process.env` et sur le disque.
 *
 * ⛔ Importé par `src/app/admin/layout.tsx` SEUL (hors tests), garde `buildInfoCablage.test.ts`.
 * Ni `NEXT_PUBLIC_` ni clé `env` de `next.config.js` (D5) : la valeur descendrait dans le bundle
 * client. Le menu reçoit une prop déjà formatée.
 *
 * `package.json` est lu par `fs`, jamais par `import` : un import JSON partagé par erreur avec un
 * composant client y embarquerait le fichier entier.
 */
import { readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { formaterVersion, resolveBuildInfo, type BuildInfo, type VersionLogiciel } from './buildInfoCore'

function lireJson(chemin: string): unknown {
  try {
    return JSON.parse(readFileSync(chemin, 'utf8'))
  } catch {
    return null
  }
}

/** Lu à chaque appel : trois lectures de quelques octets, et `APP_COMMIT_SHA` reste vivant. */
export function getBuildInfo(racine: string = process.cwd()): BuildInfo {
  return resolveBuildInfo(
    { APP_COMMIT_SHA: process.env.APP_COMMIT_SHA, APP_BUILD_DATE: process.env.APP_BUILD_DATE },
    {
      buildInfoJson: () => lireJson(join(racine, 'build-info.json')),
      packageJson: () => lireJson(join(racine, 'package.json')),
      // D10 : respecte `NEXT_DIST_DIR`, comme `distDir` de `next.config.js`.
      buildIdMtime: () => {
        try {
          return statSync(join(racine, process.env.NEXT_DIST_DIR || '.next', 'BUILD_ID')).mtime
        } catch {
          return null
        }
      },
    },
  )
}

/** La ligne du pied de menu, ou `null` (rien de résoluble : aucune ligne rendue). */
export function getVersionLogiciel(hote: string | null): VersionLogiciel | null {
  return formaterVersion(getBuildInfo(), hote)
}
