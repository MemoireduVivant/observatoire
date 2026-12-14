// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Critère négatif 11 du cadrage de la diffusion : aucun réglage admin ne désactive le floutage
 * (story `backlog-sensibilite-9`, D9-4 ; cadrage `backlog-diffusion-especes-sensibles.md` §12).
 *
 * ── Pourquoi ? ───────────────────────────────────────────────────────────────
 * La règle de diffusion vit dans la couche (`sensi`, `diffusion`), jamais dans `admin_config`.
 * Le seul réglage de la série, `diffusion_affichage`, choisit COMMENT dire la dilution (étiquette,
 * compteur, les deux), jamais SI elle a lieu : `diffusionAffichageCore.test.ts` prouve qu'aucune
 * option ne coupe tout. Ce test prouve l'autre moitié : aucun des fichiers qui décident du grain
 * ou qui servent les observations ne lit la table des réglages. Une clé lue ici rendrait le
 * floutage réglable depuis l'écran admin, sans un test rouge.
 *
 * ── Ce qu'il surveille ───────────────────────────────────────────────────────
 *   - la couche, ses deux adaptateurs et sa construction (`scripts/sensibilite/*.sql`) ;
 *   - le contrat zonage, qui définit les liens que lit la couche (`scripts/zonage/zonage.sql`), et
 *     le rattachement calculé par la fabrication (`scripts/zonage/calculer_liens.sql`) ;
 *   - l'accesseur des lectures fines (`src/lib/sensibilite/lectureObservations.ts`) ;
 *   - le script de bascule des VMs, sonde comprise (`scripts/refresh_all_web_mv.sql`).
 * Zéro `admin_config` hors commentaire. Non-vacuité : chaque fichier existe, n'est pas vide, et la
 * section de la sonde de bascule est trouvée.
 */
import fs from 'fs'
import path from 'path'
import { describe, it, expect } from 'vitest'
import { stripComments } from '@/test/stripComments'

const RACINE = path.join(__dirname, '..', '..', '..', '..')

const FICHIERS_SQL = [
  'scripts/sensibilite/couche_diffusion.sql',
  'scripts/sensibilite/adaptateur_web.sql',
  'scripts/sensibilite/adaptateur_mdv.sql',
  'scripts/sensibilite/construire_couche.sql',
  'scripts/zonage/zonage.sql',
  'scripts/zonage/calculer_liens.sql',
  'scripts/zonage/declarer_emprise.sql',
  'scripts/refresh_all_web_mv.sql',
]
const FICHIERS_TS = ['src/lib/sensibilite/lectureObservations.ts']

const DEBUT_SONDE = '-- ── 5. Sonde de bascule'
const FIN_SONDE = '$sonde$;'

/** SQL exécutable : commentaires `--` et blocs `/* … *\/` remplacés par des espaces. */
export function sqlSansCommentaires(sql: string): string {
  return sql.replace(/\/\*[\s\S]*?\*\//g, ' ').replace(/--.*$/gm, '')
}

/** Lignes (numérotées à partir de 1) qui nomment la table des réglages. */
export function lignesAdminConfig(source: string): number[] {
  return source
    .split('\n')
    .flatMap((l, i) => (/\badmin_config\b/i.test(l) ? [i + 1] : []))
}

const lire = (rel: string) => fs.readFileSync(path.join(RACINE, rel), 'utf8')

describe('critère négatif 11 : la règle de diffusion ne lit aucun réglage admin', () => {
  it('non-vacuité : chaque fichier surveillé existe et n’est pas vide', () => {
    for (const rel of [...FICHIERS_SQL, ...FICHIERS_TS]) {
      expect(fs.existsSync(path.join(RACINE, rel)), `${rel} introuvable : la garde serait creuse`).toBe(true)
      expect(lire(rel).trim().length, `${rel} est vide`).toBeGreaterThan(0)
    }
  })

  it('non-vacuité : la sonde de bascule est trouvée dans le script de refresh', () => {
    const src = lire('scripts/refresh_all_web_mv.sql')
    const debut = src.indexOf(DEBUT_SONDE)
    const fin = src.indexOf(FIN_SONDE, debut)
    expect(debut, `repère « ${DEBUT_SONDE} » introuvable`).toBeGreaterThanOrEqual(0)
    expect(fin - debut, 'section de la sonde vide ou repère de fin introuvable').toBeGreaterThan(1000)
  })

  it.each(FICHIERS_SQL)('%s ne nomme pas admin_config hors commentaire', (rel) => {
    const lignes = lignesAdminConfig(sqlSansCommentaires(lire(rel)))
    expect(lignes, `${rel}, ligne(s) ${lignes.join(', ')} : la règle de diffusion lirait un réglage admin`).toEqual([])
  })

  it.each(FICHIERS_TS)('%s ne nomme pas admin_config hors commentaire', (rel) => {
    const lignes = lignesAdminConfig(stripComments(lire(rel)))
    expect(lignes, `${rel}, ligne(s) ${lignes.join(', ')} : l’accesseur lirait un réglage admin`).toEqual([])
  })
})

describe('critère négatif 11 : ANTI-TAUTOLOGIE sur sources forgées', () => {
  it('le détecteur voit une lecture SQL, ignore les commentaires', () => {
    const lecture = "SELECT value FROM web.admin_config WHERE key = 'diffusion_affichage';"
    expect(lignesAdminConfig(sqlSansCommentaires(lecture))).toEqual([1])
    expect(lignesAdminConfig(sqlSansCommentaires('-- admin_config jamais lu ici\nSELECT 1;'))).toEqual([])
    expect(lignesAdminConfig(sqlSansCommentaires('/* admin_config\n */ SELECT 1;'))).toEqual([])
  })

  it('le détecteur voit une lecture TypeScript, ignore les commentaires', () => {
    const lecture = "// rien\nconst r = await pool.query(`SELECT value FROM ${vm('admin_config')}`)"
    expect(lignesAdminConfig(stripComments(lecture))).toEqual([2])
    expect(lignesAdminConfig(stripComments('// admin_config\nconst a = 1'))).toEqual([])
  })
})
