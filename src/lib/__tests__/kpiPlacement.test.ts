// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story `backlog-kpi-placement-1-cle-resolveur` — noyau pur de
 * `admin_config['kpi_placement']`.
 *
 * ⚠️ **La branche configurée n'est couvrable QUE ICI** (décision 9) : le serveur Playwright
 * tourne sans base de données, donc `admin_config` y est toujours vide et
 * `resolveKpiPlacement` y rend toujours `'flux'`. Même précédent que le shim `share_menu`,
 * `default_world`, `layers_config` et `perimetre_regnes` — ne pas croire un E2E vert sur ce
 * point : la preuve est unitaire.
 */
import { describe, it, expect } from 'vitest'
import {
  DEFAULT_KPI_PLACEMENT,
  KPI_PLACEMENTS,
  KPI_SURFACES,
  resolveKpiPlacement,
  sanitizeStoredKpiPlacement,
  type KpiPlacementConfig,
} from '@/lib/kpiPlacement'
import { ADMIN_SCHEMAS } from '@/lib/adminSchemas'

describe('contrat du module (AC1)', () => {
  it('expose les deux valeurs NOMMÉES, jamais un booléen (décision 2)', () => {
    expect([...KPI_PLACEMENTS]).toEqual(['flux', 'entete'])
  })

  it('expose les deux surfaces, et seulement elles (décision 1)', () => {
    // ⚠️ Le schéma n'a AUCUN identifiant de visualisation : c'est ce qui rend impossible
    // d'épingler autre chose que le KPI. Un `Record<clé, placement>` rouvrirait le moteur
    // de mise en page que le PO a écarté.
    expect([...KPI_SURFACES]).toEqual(['fiche', 'territoire'])
  })

  it('le défaut est le STATU QUO strict (décision 3)', () => {
    expect(DEFAULT_KPI_PLACEMENT).toBe('flux')
  })
})

describe('resolveKpiPlacement — fail-open sur le STATU QUO (AC3, décision 4)', () => {
  // ⚠️ C'est le sens de `getDefaultWorld` / `layers_config`, PAS celui de `getAppMode`
  // (`'dual'`) ni de `getPhotosNcAllowed` (`true`) : copier le réflexe du voisin ferait
  // basculer la mise en page publique d'un tenant sur un hoquet de base de données.
  const illisibles: unknown[] = [
    undefined,
    null,
    {},
    'entete',
    42,
    [],
    ['entete'],
    { fiche: null },
    { fiche: '' },
    { fiche: true },
    { fiche: 0 },
    { fiche: 'ENTETE' }, // casse différente : jamais de coercition silencieuse
    { fiche: 'nimporte_quoi' },
    { fiche: { valeur: 'entete' } },
    // ⚠️ Les mêmes formes portées par l'AUTRE clé. Sans elles, la seconde assertion de chaque
    // cas (`resolveKpiPlacement('territoire', …)`) était trivialement vraie — la clé demandée
    // était simplement ABSENTE de l'objet. Une implémentation future à chemins distincts (un
    // repli croisé « si `territoire` est illisible, reprendre `fiche` », geste tentant le jour
    // où l'admin gagne un bouton « appliquer partout ») serait passée sans broncher.
    { territoire: null },
    { territoire: true },
    { territoire: 'ENTETE' },
    { territoire: 'nimporte_quoi' },
    { fiche: 'nimporte_quoi', territoire: 'nimporte_quoi' },
  ]

  for (const raw of illisibles) {
    it(`rend 'flux' sans jamais lever pour ${JSON.stringify(raw) ?? 'undefined'}`, () => {
      expect(() => resolveKpiPlacement('fiche', raw)).not.toThrow()
      expect(resolveKpiPlacement('fiche', raw)).toBe('flux')
      expect(resolveKpiPlacement('territoire', raw)).toBe('flux')
    })
  }
})

describe('resolveKpiPlacement — les deux surfaces sont INDÉPENDANTES (AC4)', () => {
  it("un réglage sur la fiche ne fuit jamais sur le territoire", () => {
    expect(resolveKpiPlacement('fiche', { fiche: 'entete' })).toBe('entete')
    expect(resolveKpiPlacement('territoire', { fiche: 'entete' })).toBe('flux')
  })

  it("et réciproquement", () => {
    expect(resolveKpiPlacement('territoire', { territoire: 'entete' })).toBe('entete')
    expect(resolveKpiPlacement('fiche', { territoire: 'entete' })).toBe('flux')
  })

  it("`'flux'` explicitement stocké reste `'flux'` (pas de tri-state caché)", () => {
    expect(resolveKpiPlacement('fiche', { fiche: 'flux', territoire: 'entete' })).toBe('flux')
    expect(resolveKpiPlacement('territoire', { fiche: 'flux', territoire: 'entete' })).toBe('entete')
  })
})

describe('sanitizeStoredKpiPlacement — PRÉSERVE L\'ABSENCE (AC5, décision 6)', () => {
  it("ne matérialise JAMAIS la surface non réglée", () => {
    // ⚠️ Le piège n°1 de la série (il a mordu sur `representations_config`) : si l'écran
    // admin re-postait le RÉSOLU, il figerait `{fiche:'flux',territoire:'flux'}` en base au
    // premier enregistrement. Inoffensif aujourd'hui, fatal le jour où une 3ᵉ surface
    // arrive : elle serait invisible à vie pour ce tenant.
    const out = sanitizeStoredKpiPlacement({ fiche: 'entete' })
    expect(out).toEqual({ fiche: 'entete' })
    expect('territoire' in out).toBe(false)
  })

  it('une entrée vide ou illisible rend `{}`', () => {
    for (const raw of [undefined, null, {}, 'entete', 42, [], true]) {
      expect(sanitizeStoredKpiPlacement(raw)).toEqual({})
    }
  })

  it('écarte les clés INCONNUES au lieu de les transporter', () => {
    // Sinon le schéma `.strict()` rejetterait en 422 et PLUS AUCUN enregistrement de la page
    // ne passerait — écran normal, cause illisible.
    expect(sanitizeStoredKpiPlacement({ fiche: 'entete', futur: 'peu importe' })).toEqual({
      fiche: 'entete',
    })
  })

  it('AC6 — ÉCARTE une valeur hors enum posée en base, sans écrire la borne à la place', () => {
    // ⛔ Ce n'est PAS un clamp : la valeur illégale est retirée, l'écran affichera le défaut
    // (« Dans les statistiques »), ce que le visiteur voit déjà.
    expect(sanitizeStoredKpiPlacement({ fiche: 'nimporte_quoi' })).toEqual({})
    expect(sanitizeStoredKpiPlacement({ fiche: 'ENTETE', territoire: 'entete' })).toEqual({
      territoire: 'entete',
    })
  })

  it('la sortie passe TOUJOURS le schéma Zod `.strict()` de la route admin', () => {
    // C'est LE point : ce que cette fonction rend est re-posté tel quel par l'écran admin.
    const schema = ADMIN_SCHEMAS['kpi_placement']
    expect(schema).toBeDefined()
    const entrees: unknown[] = [
      undefined, null, 'entete', 42, [], {},
      { fiche: 'entete' },
      { territoire: 'flux' },
      { fiche: 'entete', territoire: 'flux' },
      { fiche: 'nimporte_quoi' },
      { futur: 1 },
    ]
    for (const v of entrees) {
      expect(schema.safeParse(sanitizeStoredKpiPlacement(v)).success, JSON.stringify(v)).toBe(true)
    }
  })

  it('round-trip : une valeur légale survit à `sanitize → Zod → resolve` (AC10)', () => {
    const schema = ADMIN_SCHEMAS['kpi_placement']
    const stored: KpiPlacementConfig = { fiche: 'entete', territoire: 'flux' }
    const nettoye = sanitizeStoredKpiPlacement(stored)
    const parse = schema.safeParse(nettoye)
    expect(parse.success).toBe(true)
    expect(resolveKpiPlacement('fiche', parse.success ? parse.data : null)).toBe('entete')
    expect(resolveKpiPlacement('territoire', parse.success ? parse.data : null)).toBe('flux')
  })

  it('le schéma Zod est DÉRIVÉ des constantes du noyau — une seule source de vérité (AC8)', () => {
    // ⛔ Relevé en revue adverse (2026-09-02) : le schéma recopiait `['flux','entete']` en
    // littéraux. Le jour où `KPI_PLACEMENTS` gagne une 3ᵉ position — le cas que la décision 2
    // revendique comme « sans migration » —, `sanitizeStoredKpiPlacement` l'aurait laissée
    // passer, l'écran l'aurait repostée, et `.strict()` l'aurait rejetée en 422 ⇒ **plus aucun
    // enregistrement de la page admin** pour une valeur pourtant saisie légalement. Cette
    // garde exige donc la couverture CROISÉE complète, calculée depuis les constantes : elle
    // rougit sur une divergence future au lieu de la découvrir en production.
    const schema = ADMIN_SCHEMAS['kpi_placement']
    for (const surface of KPI_SURFACES) {
      for (const placement of KPI_PLACEMENTS) {
        expect(
          schema.safeParse({ [surface]: placement }).success,
          `${surface} = ${placement}`
        ).toBe(true)
      }
    }
    // …et rien d'autre : ni surface inconnue, ni valeur inconnue.
    expect(schema.safeParse({ surface_inconnue: 'flux' }).success).toBe(false)
    expect(schema.safeParse({ [KPI_SURFACES[0]]: 'position_inconnue' }).success).toBe(false)
  })

  it('le schéma Zod REJETTE bruyamment une valeur hors enum (AC8, 422 — pas de coercition)', () => {
    const schema = ADMIN_SCHEMAS['kpi_placement']
    expect(schema.safeParse({ fiche: 'nimporte_quoi' }).success).toBe(false)
    expect(schema.safeParse({ fiche: true }).success).toBe(false)
    expect(schema.safeParse({ futur: 'entete' }).success).toBe(false) // `.strict()`
    expect(schema.safeParse({ fiche: 'entete' }).success).toBe(true)
    expect(schema.safeParse({}).success).toBe(true)
  })
})

describe('AC2 — `kpiPlacement.ts` est un NOYAU PUR, importable d\'un Client Component', () => {
  // ⚠️ ALLOW-LIST, pas liste noire, et vide aujourd'hui. Un import serveur au nom imprévu
  // (`@/lib/xxxServer`) passerait sous une liste noire et tirerait `pg` dans le bundle
  // navigateur — panne de BUILD sur une surface publique, pas une nuance de style. Un import
  // LÉGITIME (un type extrait dans un module frère) rougira aussi : le geste attendu est alors
  // d'ajouter UNE ligne ici après avoir vérifié que la cible est pure, jamais de supprimer la
  // garde. Le sens de la valve est celui du dépôt (`espece-key-exempt`, `perimetre-regne-exempt`).
  const SPECIFIERS_AUTORISES: string[] = []

  it("n'importe aucun module serveur — TOUTES les formes d'import (garde statique)", async () => {
    const { readFileSync } = await import('node:fs')
    const { join } = await import('node:path')
    const src = readFileSync(join(process.cwd(), 'src/lib/kpiPlacement.ts'), 'utf8')
    // ⛔ Relevé en revue adverse (2026-09-02) : la version d'origine n'acceptait que les
    // `import` STATIQUES en début de ligne. Trois portes restaient grandes ouvertes, et la
    // première est employée par ce fichier de test lui-même :
    //   `const { default: pool } = await import('@/lib/db')`   ← import dynamique
    //   `export { x } from '@/lib/statutsConfigServer'`        ← ré-export
    //   `require('@/lib/db')`                                  ← CJS
    // Aucune n'était vue, et le commentaire se disait « auto-découvrant ».
    const specifiers = [
      ...src.matchAll(/(?:^|[\s;}])(?:import|export)\s[^'"();]*?from\s*['"]([^'"]+)['"]/g),
      ...src.matchAll(/(?:^|[\s;}=(])import\s*\(\s*['"]([^'"]+)['"]/g),
      ...src.matchAll(/(?:^|[\s;}=(])require\s*\(\s*['"]([^'"]+)['"]/g),
      ...src.matchAll(/(?:^|[\s;}])import\s+['"]([^'"]+)['"]/g),
    ].map((m) => m[1])
    expect(specifiers.filter((sp) => !SPECIFIERS_AUTORISES.includes(sp))).toEqual([])
  })

  it('contrôle ANTI-TAUTOLOGIE — la garde détecte bien les quatre formes', () => {
    // Une garde qui ne peut pas rougir est pire qu'une absence de garde : elle éteint la
    // vigilance. On rejoue donc les quatre silhouettes sur une source fabriquée.
    const faux = [
      "import pool from '@/lib/db'",
      "const { default: pool } = await import('@/lib/db')",
      "export { helper } from '@/lib/statutsConfigServer'",
      "const pg = require('pg')",
    ]
    for (const ligne of faux) {
      const trouve = [
        ...ligne.matchAll(/(?:^|[\s;}])(?:import|export)\s[^'"();]*?from\s*['"]([^'"]+)['"]/g),
        ...ligne.matchAll(/(?:^|[\s;}=(])import\s*\(\s*['"]([^'"]+)['"]/g),
        ...ligne.matchAll(/(?:^|[\s;}=(])require\s*\(\s*['"]([^'"]+)['"]/g),
        ...ligne.matchAll(/(?:^|[\s;}])import\s+['"]([^'"]+)['"]/g),
      ].map((m) => m[1])
      expect(trouve.length, ligne).toBeGreaterThan(0)
    }
  })
})

describe('whitelists admin — l\'oubli de LECTURE est un échec MUET (AC9, décision 7)', () => {
  // ⛔ Relevé en revue adverse (2026-09-02) : la version d'origine cherchait la ligne
  // `'kpi_placement',` **n'importe où** dans les deux fichiers. Elle mordait sur la
  // suppression littérale, mais PAS sur la classe de panne qu'elle décrit : un refactor
  // déplaçant la clé vers une AUTRE liste de chaînes du même fichier (`SERVER_ONLY_KEYS`,
  // une liste de clés non-mergeables…) la laissait verte pendant que la lecture publique
  // retombait sur le défaut. Elle était de surcroît fragile dans l'autre sens : les entrées
  // voisines sont écrites groupées sur une ligne (`'share_config', 'share_menu', …`), donc un
  // simple regroupement cosmétique la faisait rougir sans violation — la façon classique de
  // faire supprimer une garde. On ancre donc l'extraction sur le BLOC des deux listes.
  // ⚠️ Second rideau, et c'est lui qui prouve le COMPORTEMENT :
  // `src/app/api/__tests__/admin-config-kpi-placement.test.ts` (POST 200 + `getAdminConfig()`).
  const blocSource = (src: string, entete: RegExp): string => {
    const m = entete.exec(src)
    expect(m, `bloc introuvable : ${entete}`).not.toBeNull()
    const depart = m!.index + m![0].length
    const fin = src.indexOf('\n]', depart)
    expect(fin, `fin de bloc introuvable : ${entete}`).toBeGreaterThan(depart)
    return src.slice(depart, fin)
  }

  it('`kpi_placement` est dans ALLOWED_API_KEYS (écriture) ET PUBLIC_CONFIG_KEYS (lecture)', async () => {
    const { readFileSync } = await import('node:fs')
    const { join } = await import('node:path')
    // ⚠️ Deux whitelists désynchronisables. Celle d'ÉCRITURE échoue bruyamment (« Clé
    // invalide ») ; celle de LECTURE échoue en SILENCE — le POST réussit, le toast est vert,
    // `updated_at` avance, et la fiche publique sert `'flux'` pour toujours. On vérifie donc
    // les DEUX, sans jamais tester leur ÉGALITÉ (elles divergent légitimement dans les deux
    // sens : `app_mode` est server-only, `site_access` n'est pas écrit par cette route).
    // Story backlog-admin-06 : la whitelist d'écriture a quitté la route pour le noyau partagé.
    const route = readFileSync(join(process.cwd(), 'src/lib/adminConfigEcriture.ts'), 'utf8')
    const cfg = readFileSync(join(process.cwd(), 'src/lib/adminConfig.ts'), 'utf8')
    const ecriture = blocSource(route, /const ALLOWED_API_KEYS[^=]*=\s*\[/)
    const lecture = blocSource(cfg, /const PUBLIC_CONFIG_KEYS[^=]*=\s*new Set<string>\(\[/)
    expect(ecriture).toMatch(/'kpi_placement'/)
    expect(lecture).toMatch(/'kpi_placement'/)
  })

  it("contrôle ANTI-TAUTOLOGIE — l'extraction vise bien le bloc, pas le fichier entier", async () => {
    const { readFileSync } = await import('node:fs')
    const { join } = await import('node:path')
    const cfg = readFileSync(join(process.cwd(), 'src/lib/adminConfig.ts'), 'utf8')
    const lecture = blocSource(cfg, /const PUBLIC_CONFIG_KEYS[^=]*=\s*new Set<string>\(\[/)
    // `app_mode` / `default_world` sont ABSENTS de la liste À DESSEIN (D7) mais présents
    // ailleurs dans le fichier (union de types, défauts, commentaires). Si l'extraction
    // ratait sa cible et rendait le fichier entier, ces deux-là matcheraient.
    expect(lecture).not.toMatch(/'app_mode'/)
    expect(lecture).not.toMatch(/'default_world'/)
    expect(lecture).toMatch(/'statuts_config'/)
  })

  it("AC-négatif — `kpi_placement` est une clé de TABLE ADMIN, jamais une VM (décision 8, INV-005)", async () => {
    // ⚠️ L'y faire entrer ferait boucler Coolify en restart toutes les 90 s sur un tenant
    // payant : la « VM » serait absente par construction ⇒ 'error' permanent ⇒ 503.
    //
    // ⛔ **CE QUE CETTE GARDE NE COUVRE PAS, et il faut le lire avant de s'y fier** (revue
    // adverse 2026-09-02) : le vecteur RÉEL d'INV-005 est la variable d'environnement
    // `HEALTH_EXPECTED_VMS`, lue au démarrage du process (`health/route.ts`) — une valeur de
    // DÉPLOIEMENT, hors du dépôt, qu'aucune assertion in-repo ne peut atteindre. Les deux
    // greps ci-dessous ne ferment que la porte in-repo. L'assertion d'origine sur
    // `TERRITOIRE_ORDER` (la liste des TYPES DE TERRITOIRE : com, epci, znieff…) a été
    // retirée : aucune mutation plausible ne pouvait l'y faire entrer, elle achetait du
    // décompte de tests sans acheter de protection.
    const { readFileSync } = await import('node:fs')
    const { join } = await import('node:path')
    const health = readFileSync(join(process.cwd(), 'src/app/api/health/route.ts'), 'utf8')
    expect(health).not.toContain('kpi_placement')
    const refresh = readFileSync(join(process.cwd(), 'scripts/refresh_all_web_mv.sql'), 'utf8')
    expect(refresh).not.toContain('kpi_placement')
  })
})

describe('AC7 — le défaut du module admin est `{}`, jamais le résolu', () => {
  it('`DEFAULT_ADMIN_CONFIG.kpi_placement` ne matérialise aucune surface', async () => {
    const { DEFAULT_ADMIN_CONFIG } = await import('@/lib/adminConfig')
    expect(DEFAULT_ADMIN_CONFIG.kpi_placement).toEqual({})
  })
})
