// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story BAS-8 — **AC12 / AC13 : la suppression est COMPLÈTE, et ce qu'elle ne devait pas emporter
 * est resté.**
 *
 * ⛔ Le composant `ReglageNonPortable` est SUPPRIMÉ, pas neutralisé : **un composant conservé « au
 * cas où » est un composant que quelqu'un rebranchera**, et la mention reviendrait alors servir la
 * même information au même mauvais moment. Cette garde est statique parce qu'un réimport ne
 * casserait rien de visible : l'écran s'afficherait, la suite resterait verte, et seul le prospect
 * verrait de nouveau quatre avertissements ambre avant d'avoir lu une ligne sur le produit.
 *
 * ⚠️ En regard, `estSectionPortable` **RESTE exportée** (AC13) : son premier consommateur est le
 * PRODUCTEUR de liens, pas le composant retiré. L'extraction de BAS-7 n'était pas motivée par
 * l'affichage, et la retirer en même temps que la mention casserait la partition de la charge.
 */
import { describe, it, expect } from 'vitest'
import fs from 'fs'
import path from 'path'
import { estSectionPortable } from '@/lib/previewCharge'
import { stripComments } from '@/test/stripComments'

const SRC = path.join(process.cwd(), 'src')

function fichiersSources(dir: string): string[] {
  const sortie: string[] = []
  for (const entree of fs.readdirSync(dir, { withFileTypes: true })) {
    const complet = path.join(dir, entree.name)
    if (entree.isDirectory()) sortie.push(...fichiersSources(complet))
    else if (/\.(ts|tsx)$/.test(entree.name)) sortie.push(complet)
  }
  return sortie
}

describe('BAS-8 / AC12 — ⛔ `ReglageNonPortable` n’existe plus, nulle part', () => {
  it('ni le composant, ni son test ne sont sur le disque', () => {
    expect(fs.existsSync(path.join(SRC, 'components/admin/ReglageNonPortable.tsx'))).toBe(false)
    expect(
      fs.existsSync(path.join(SRC, 'components/admin/__tests__/ReglageNonPortable.bas7.test.tsx'))
    ).toBe(false)
  })

  /**
   * ⚠️ Le motif vise le **CODE** (import, JSX, chemin de module), jamais la PROSE : les deux
   * pierres tombales laissées par BAS-8 — dans la JSDoc d'`estSectionPortable` et dans le rideau D
   * de `previewChargeCablage.test.ts` — nomment le composant **pour dire qu'il a été retiré et
   * pourquoi**. Une garde qui les interdirait forcerait à effacer la trace de la décision, ce qui
   * est exactement la façon dont une décision se re-prend à l'envers six mois plus tard.
   */
  const REFERENCE_DE_CODE =
    /<ReglageNonPortable\b|from\s*'[^']*\/ReglageNonPortable'|\bReglageNonPortable\s*[({<]/

  it('⛔ AUCUN fichier de `src/**` ne l’IMPORTE ni ne le REND', () => {
    const fautifs = fichiersSources(SRC)
      .filter((f) => f !== __filename && REFERENCE_DE_CODE.test(fs.readFileSync(f, 'utf8')))
      .map((f) => path.relative(SRC, f))
    expect(
      fautifs,
      'Ces fichiers référencent un composant SUPPRIMÉ par BAS-8. S’il a été rebranché : l’aveu ' +
        'vit dans le BANDEAU du bac à sable, au moment où l’effet devient réel — pas à côté d’un ' +
        'réglage que le visiteur n’a pas encore rencontré.\n  ' +
        fautifs.join('\n  ')
    ).toEqual([])
  })

  it('⚠️ contrôle anti-tautologie : la garde VOIT bien du code (elle ne passe pas à vide)', () => {
    const tous = fichiersSources(SRC)
    expect(tous.length).toBeGreaterThan(500)
    // ⛔ Le motif attraperait bien une réintroduction — les DEUX formes, et il épargne la prose.
    expect(
      REFERENCE_DE_CODE.test("import { ReglageNonPortable } from '@/components/admin/ReglageNonPortable'")
    ).toBe(true)
    expect(REFERENCE_DE_CODE.test('        <ReglageNonPortable cle="app_mode" />')).toBe(true)
    expect(
      REFERENCE_DE_CODE.test('// la 5ᵉ porte de BAS-7 (`ReglageNonPortable.tsx`) a été retirée')
    ).toBe(false)
  })
})

describe('BAS-8 / AC13 — `estSectionPortable` survit, et le PRODUCTEUR s’en sert toujours', () => {
  it('l’export existe et tranche toujours dans les deux sens', () => {
    expect(typeof estSectionPortable).toBe('function')
    expect(estSectionPortable('theme')).toBe(true)
    // Les clés hors périmètre de BAS-5 : elles changent ce que la page CONTIENT, pas son apparence.
    for (const cle of ['fiche_config', 'provenance']) {
      expect(estSectionPortable(cle), `${cle} ne doit pas être portable`).toBe(false)
    }
    // ⚠️ Inversé par backlog-admin-04a (décision du 2026-10-02) : les deux réglages de
    // l'Accueil sont désormais portables, la racine et les pages gardées les lisent. Puis par
    // backlog-admin-04b : les règnes affichés, que les routes de données lisent en argument.
    for (const cle of ['app_mode', 'default_world', 'perimetre_regnes']) {
      expect(estSectionPortable(cle), `${cle} doit être portable depuis backlog-admin-04a / 04b`).toBe(true)
    }
    // …et `site_access`, acceptée par le schéma mais retirée à l'aiguillage.
    expect(estSectionPortable('site_access')).toBe(false)
  })

  /**
   * ⛔ **Preuve par COMPORTEMENT, jamais par grep du littéral** — le motif que `docs/admin-config/share-config.md` interdit
   * nommément (« un tel test reste vert quand la clé est déplacée vers une autre liste du même
   * fichier », mesuré le 2026-09-02). La version d'origine faisait
   * `expect(src).toMatch(/if \(!estSectionPortable\(cle\)\)/)` : elle serait restée verte sur un
   * producteur qui APPELLE le prédicat et ignore sa réponse, c'est-à-dire exactement la panne
   * qu'elle prétend garder. On fait donc partitionner le producteur pour de vrai.
   */
  it('⛔ le producteur PARTITIONNE toujours avec lui (une seconde vérité mentirait en silence)', async () => {
    const { construireChargePreview } = await import('@/lib/previewCharge')
    const charge = await construireChargePreview(
      new Map<string, unknown>([
        ['app_mode', { mode: 'dual' }],
        ['perimetre_regnes', { regnes: ['Animalia'] }],
        ['fiche_config', { donnees_volumineuses_threshold: 30_000 }],
      ]),
      'https://exemple.test'
    )
    // ⚠️ **La RAISON est le cœur de la preuve, pas le retrait.** Le producteur a DEUX portes de
    // rejet (`hors-perimetre` ⇐ `estSectionPortable`, `refusee-par-le-schema` ⇐ Zod), et elles se
    // ressemblent depuis la sortie : asserter le seul retrait laisserait le test vert sur un
    // producteur qui aurait cessé de consulter le prédicat et se contenterait du schéma.
    const parCle = new Map(charge.retirees.map((r) => [r.cle, r]))
    // ⚠️ `fiche_config`, et non plus `perimetre_regnes` (portable depuis backlog-admin-04b) : il
    // faut une clé que le SCHÉMA accepterait, pour que seul le prédicat puisse l'écarter.
    for (const cle of ['fiche_config']) {
      expect(parCle.get(cle)?.raison, `${cle} doit être écartée par le PRÉDICAT`).toBe('hors-perimetre')
      // …et NOMMÉE en langage produit, jamais par son identifiant technique.
      expect(parCle.get(cle)?.libelle).not.toBe(cle)
    }
    expect(charge.retenues).not.toContain('fiche_config')
    // ⚠️ Inversés par backlog-admin-04a et 04b : `app_mode` et `perimetre_regnes` sont RETENUES,
    // plus retirées ni nommées.
    for (const cle of ['app_mode', 'perimetre_regnes']) {
      expect(charge.retenues).toContain(cle)
      expect(parCle.has(cle)).toBe(false)
    }
  })
})

describe('BAS-8 / AC3 — le CÂBLAGE du bac à sable jusqu’à la réassurance, maillon muet s’il est coupé', () => {
  /**
   * ⛔ **Garde STATIQUE, et c'est le point.** Couper le maillon laisse l'écran parfaitement normal,
   * le build vert et la suite verte : l'écran redevient celui d'une instance normale — et le bac à
   * sable réaffiche « aucun réglage n'est perdu » là où rien n'est enregistré. C'est exactement le
   * mode d'échec mesuré en revue adverse de S6 (retirer une prop laissait 674 tests verts sur 49
   * fichiers) et celui de BAS-2 (deux tests verts sans le code qu'ils gardaient).
   *
   * Story backlog-admin-14a : la section « Type d'application » a quitté l'Accueil pour « Périmètre
   * et accueil », page ouverte SANS garde propre (aucun `auth()`, AC-BAS-1). Elle ne peut donc plus
   * recevoir une valeur calculée d'une session : elle la lit par `useAdminConfig().sandbox`, la
   * porte DÉCLARÉE de la story backlog-admin-06 (le hook relaie le booléen que le layout pose sur
   * le provider, jamais l'accumulateur).
   */
  const ECRAN = stripComments(fs.readFileSync(path.join(SRC, 'components/admin/PerimetreAccueilClient.tsx'), 'utf8'))
  const LIT_LE_HOOK = /const\s*\{[^}]*\bsandbox\b[^}]*\}\s*=\s*useAdminConfig\(\)/

  it('l’écran LIT `sandbox` par `useAdminConfig()`, et le CONSULTE pour taire la réassurance', () => {
    expect(ECRAN).toMatch(LIT_LE_HOOK)
    expect(ECRAN).toMatch(/!sandbox\s*&&/)
  })

  it('⛔ plus de prop `sandbox` à défaut `false` : son oubli retaperait la phrase fausse', () => {
    expect(ECRAN).not.toMatch(/sandbox\s*=\s*false/)
    expect(ECRAN).not.toMatch(/sandbox\?\s*:\s*boolean/)
  })

  /**
   * ⚠️ **« L'écran ne lit jamais `useSandboxCharge` » N'EST PAS testé ici, et c'est délibéré** : le
   * **rideau D** de `previewChargeCablage.test.ts` porte déjà exactement cette propriété, sur tout
   * `app/admin/**`, `components/admin/**` et `hooks/**`, avec un découpage de commentaires partagé
   * (`stripComments`) que ce fichier n'a pas. Une seconde garde ici serait une seconde vérité : le
   * jour où l'une des deux évolue, l'autre reste verte en gardant une règle périmée — et une garde
   * périmée est pire qu'une garde absente, puisqu'elle rassure. BAS-8 a au contraire RETIRÉ la 5ᵉ
   * porte de ce rideau, sans en ouvrir de nouvelle.
   */

  it('⚠️ contrôle anti-tautologie : le motif de câblage verrait bien son absence', () => {
    expect(LIT_LE_HOOK.test('const { save, notify } = useAdminConfig()')).toBe(false)
    expect(LIT_LE_HOOK.test('const { save, sandbox } = useAdminConfig()')).toBe(true)
  })
})
