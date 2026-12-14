// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Noyau PUR de la version du logiciel (story backlog-admin-22) : résolution et formatage.
 *
 * Aucun import de `fs`, de `process` ni de `next/*` : les lectures sont injectées
 * (`LecturesBuildInfo`), et le wrapper serveur `buildInfo.ts` les branche sur le disque. Même
 * découpage que `betaFlags.ts` / `betaFeatures.ts`.
 *
 * Chaîne de résolution du SHA (D9), ordre strict, chaque étape qui échoue passe à la suivante :
 *   1. `APP_COMMIT_SHA`, variable du PRODUIT lue à l'exécution ;
 *   2. `build-info.json`, écrit par `build:prod` quand `.git` est présent ;
 *   3. le SemVer de `package.json` (D1 : jamais à côté d'un SHA) ;
 *   4. rien : aucune ligne.
 * ⛔ Aucune variable de PLATEFORME (`SOURCE_COMMIT`, `COMMIT_REF`…) ici : les recettes de
 * `docs/configuration/env.md` les recopient dans `APP_COMMIT_SHA`.
 *
 * Date (D4, D10) : `APP_BUILD_DATE`, puis la date de `build-info.json`, puis le mtime de
 * `${distDir}/BUILD_ID`. Elle n'est jamais inventée : aucune source, aucune date.
 */

/** Variables lues par le noyau. Le wrapper passe `process.env`, les tests un objet littéral. */
export interface EnvBuildInfo {
  APP_COMMIT_SHA?: string
  APP_BUILD_DATE?: string
}

/** Lectures injectées, appelées seulement si l'étape précédente n'a rien donné. */
export interface LecturesBuildInfo {
  /** Contenu parsé de `build-info.json`, ou `null` (absent, illisible). */
  buildInfoJson: () => unknown
  /** Contenu parsé de `package.json`, ou `null`. */
  packageJson: () => unknown
  /** mtime de `${distDir}/BUILD_ID`, ou `null` (pas de build, `next dev`). */
  buildIdMtime: () => Date | null
}

export interface BuildInfo {
  sha: string | null
  version: string | null
  /** ISO 8601 (UTC). */
  date: string | null
}

/** Ce que reçoit le menu, déjà formaté : il n'importe rien de ce module de résolution. */
export interface VersionLogiciel {
  libelle: string
  /** SHA complet (attribut `title`), `null` dans le cas SemVer. */
  titre: string | null
  aCopier: string
}

/** 7 à 40 caractères hexadécimaux, rien d'autre : un saut de ligne final n'est PAS nettoyé. */
const MOTIF_SHA = /^[0-9a-f]{7,40}$/i
/** SemVer 2.0.0, sans le `v` des tags : une chaîne arbitraire n'atteint jamais l'interface. */
const MOTIF_SEMVER = /^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?(?:\+[0-9A-Za-z.-]+)?$/
/** ISO 8601 : date seule ou date et heure. Rejette `02/10/2026` et les horodatages nus. */
const MOTIF_ISO = /^\d{4}-\d{2}-\d{2}(?:[T ]\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?(?:Z|[+-]\d{2}:?\d{2})?)?$/
/** Nom d'hôte ou IPv6 entre crochets, port facultatif. */
const MOTIF_HOTE = /^(?:[A-Za-z0-9.-]{1,253}|\[[0-9A-Fa-f:.]{2,45}\])(?::\d{1,5})?$/

const FUSEAU = 'Europe/Paris'

export function shaValide(valeur: unknown): valeur is string {
  return typeof valeur === 'string' && MOTIF_SHA.test(valeur)
}

/** Version publiée, sans le `v` des étiquettes : le lien « Code source » lit le même motif. */
export function semverValide(valeur: unknown): valeur is string {
  return typeof valeur === 'string' && MOTIF_SEMVER.test(valeur)
}

function champ(objet: unknown, cle: string): unknown {
  return objet !== null && typeof objet === 'object' && !Array.isArray(objet)
    ? (objet as Record<string, unknown>)[cle]
    : undefined
}

function dateIso(valeur: unknown): string | null {
  if (typeof valeur !== 'string' || !MOTIF_ISO.test(valeur)) return null
  const d = new Date(valeur)
  return Number.isNaN(d.getTime()) ? null : d.toISOString()
}

export function resolveBuildInfo(env: EnvBuildInfo, lectures: LecturesBuildInfo): BuildInfo {
  let buildInfoLu = false
  let buildInfo: unknown = null
  const lireBuildInfo = () => {
    if (!buildInfoLu) {
      buildInfo = lectures.buildInfoJson()
      buildInfoLu = true
    }
    return buildInfo
  }

  let sha: string | null = null
  if (shaValide(env.APP_COMMIT_SHA)) sha = env.APP_COMMIT_SHA
  else {
    const duFichier = champ(lireBuildInfo(), 'sha')
    if (shaValide(duFichier)) sha = duFichier
  }

  let version: string | null = null
  if (sha === null) {
    const v = champ(lectures.packageJson(), 'version')
    if (semverValide(v)) version = v
  }

  let date = dateIso(env.APP_BUILD_DATE) ?? dateIso(champ(lireBuildInfo(), 'date'))
  if (date === null) {
    const mtime = lectures.buildIdMtime()
    if (mtime instanceof Date && !Number.isNaN(mtime.getTime())) date = mtime.toISOString()
  }

  return { sha: sha === null ? null : sha.toLowerCase(), version, date }
}

/** `2 oct. 2026`, au fuseau de Paris. */
function dateAffichee(iso: string): string {
  return new Intl.DateTimeFormat('fr-FR', { day: 'numeric', month: 'short', year: 'numeric', timeZone: FUSEAU })
    .format(new Date(iso))
}

/** `2026-10-02`, au même fuseau que la date affichée. */
function dateCopiee(iso: string): string {
  const parties = new Intl.DateTimeFormat('fr-FR', { day: '2-digit', month: '2-digit', year: 'numeric', timeZone: FUSEAU })
    .formatToParts(new Date(iso))
  const p = (type: string) => parties.find((x) => x.type === type)?.value ?? ''
  return `${p('year')}-${p('month')}-${p('day')}`
}

/**
 * Libellé, titre et chaîne à copier (D8, D10), ou `null` quand rien n'est résoluble (la ligne
 * n'est pas rendue). `hote` vient de l'en-tête `host` de la requête ; malformé, il est omis.
 */
export function formaterVersion(info: BuildInfo, hote: string | null): VersionLogiciel | null {
  const identifiant = info.sha !== null ? info.sha.slice(0, 7) : info.version
  if (identifiant === null) return null

  const libelle = [`Version ${identifiant}`, info.date && dateAffichee(info.date)].filter(Boolean).join(' · ')
  const hoteValide = hote !== null && MOTIF_HOTE.test(hote) ? hote : null
  const aCopier = [
    info.sha !== null ? `${identifiant} (${info.sha})` : identifiant,
    info.date && dateCopiee(info.date),
    hoteValide,
  ]
    .filter(Boolean)
    .join(' · ')

  return { libelle, titre: info.sha, aCopier }
}
