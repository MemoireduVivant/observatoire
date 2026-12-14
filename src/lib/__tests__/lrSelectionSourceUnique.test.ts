// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * ANCRE-TEST @invariant:INV-007
 *
 * Garde de non-régression de la story `backlog-statuts-c2` — **la sélection Liste Rouge
 * n'a plus qu'une implémentation**.
 *
 * Ce que C2 a supprimé : la règle « quel statut LR afficher pour cette espèce » vivait en
 * TROIS exemplaires — un `ORDER BY … v.code_statut LIMIT 1` dans la VM matérialisée
 * `observatoire_especes_catalogue`, un second dans le fallback live de la route catalogue,
 * et `classifyStatuts` côté fiche. Les deux SQL départageaient deux codes de même portée par
 * ORDRE ALPHABÉTIQUE, le TypeScript par GRAVITÉ UICN. Mesuré sur une base réelle le 2026-08-04 :
 * **111 espèces** voyaient la pilule de leur card contredire le badge de leur propre fiche,
 * toujours en minorant la menace.
 *
 * ⚠️ **Pourquoi un scan et pas un test comportemental.** La divergence ne vivait dans AUCUN
 * des deux fichiers : elle vivait *entre* eux. Les tests de route mockent `pool.query` (le SQL
 * ne s'exécute jamais) et les E2E tournent sans base — les deux implémentations étaient
 * testées séparément, chacune verte contre sa propre attente. Aucun test unitaire ne peut
 * attraper ça ; il faut inspecter la surface. Un commentaire de parité, lui, est une
 * assertion NON EXÉCUTABLE : c'est précisément ce qui a menti pendant toute la durée du bug.
 *
 * Deux gardes, deux portes différentes :
 *   1. **AC4** — aucun tri LR en SQL nulle part (`scripts/**` + `src/**`). Auto-découvrant :
 *      mord sur un fichier NEUF, là où une liste de fichiers surveillés serait aveugle.
 *   2. **AC3** — le fragment « lignes LR candidates » de la VM et celui du fallback live sont
 *      identiques à la casse et aux espaces près. C'est le SEUL endroit où la divergence
 *      VM ↔ live peut se réinstaller maintenant que la sélection a quitté le SQL.
 */
import fs from 'fs'
import path from 'path'
import { stripComments as stripJsComments } from '@/test/stripComments'
import { describe, it, expect } from 'vitest'

const REPO_ROOT = path.resolve(__dirname, '../../..')
const SRC_ROOT = path.join(REPO_ROOT, 'src')
const SCRIPTS_ROOT = path.join(REPO_ROOT, 'scripts')

const SCAN_EXTENSIONS = ['.ts', '.tsx', '.js', '.jsx', '.sql']

/**
 * Ce fichier est exclu de son propre scan. Ce n'est pas une commodité : il PARLE du motif
 * interdit (header, messages d'erreur), et un test qui se dénonce lui-même rougit à sa
 * naissance — la première réaction serait de le supprimer, ce qui est exactement le résultat
 * qu'on veut éviter. Le motif est par ailleurs assemblé à partir de fragments ci-dessous pour
 * ne jamais apparaître littéralement dans du code.
 */
const SELF = 'lib/__tests__/lrSelectionSourceUnique.test.ts'

/** Colonne du code UICN dans `taxonomie.v_bdc_status` — la seule qu'un tri LR peut viser. */
const COLONNE_CODE = ['code', 'statut'].join('_')

/**
 * Un `ORDER BY` suivi, **dans le même ordre de tri**, de la colonne du code UICN.
 *
 * Fenêtre de 400 caractères : le tri supprimé portait un `CASE … END` de ~250 caractères AVANT
 * `v.code_statut` — une fenêtre courte serait aveugle à la faute réelle. La fenêtre s'arrête
 * net sur `;`, sur une backquote (fin de template literal TS) et sur les mots-clés `SELECT` /
 * `FROM` : sans ces bornes, un `ORDER BY cd_ref` anodin « attrape » le `code_statut` de la
 * requête SUIVANTE du même fichier (7 faux positifs mesurés dans `taxonStatsQueries.ts`,
 * `benchmark-queries.js` et `spike_statuts_inventaire.ts`) — et un test qui crie au loup sur
 * du code innocent finit désactivé.
 */
const TRI_LR_SRC =
  `\\border\\s+by\\b(?:(?!\\bselect\\b|\\bfrom\\b|[;\`]).){0,400}?${COLONNE_CODE}`

/**
 * ⚠️ **Un `ORDER BY` n'est pas la seule façon d'écrire un tri alphabétique.**
 * `SELECT max(v.code_statut) … WHERE cd_type_statut LIKE 'LR%'` rétablit EXACTEMENT le
 * départage supprimé, en une ligne, sans le moindre `ORDER BY` — et c'est la forme que
 * prendrait naturellement la « petite optimisation » qui reviendrait précalculer le code
 * dans la VM. Le motif ci-dessus passait dessus sans broncher, pendant que l'énoncé
 * d'INV-007 promettait « il n'en CHOISIT jamais une, nulle part ». Écart relevé en revue C2 :
 * on élargit la garde plutôt que de rétrécir la promesse.
 */
const AGG_LR_SRC = `\\b(?:min|max)\\s*\\(\\s*(?:distinct\\s+)?[\\w.]*${COLONNE_CODE}`

interface Violation {
  file: string
  extrait: string
}

/**
 * Retire les commentaires en préservant les retours à la ligne : bloc `/* *\/` et ligne `//`
 * (délégués au découpage PARTAGÉ), plus la ligne SQL `--` (spécifique à ce gardien, qui scanne
 * aussi `scripts/**`).
 *
 * ⚠️ **Le découpage JS/TS est partagé depuis la revue adverse de `backlog-statuts-c3`.** Le
 * découpage maison d'ici portait le trou commun aux sept strippers du dépôt : un `/*` vu DANS
 * une chaîne ouvrait un bloc fantôme jusqu'au prochain `*​/`. Ce fichier en était lui-même
 * victime — **21 lignes aveugles mesurées**, ouvertes par le backtick de son propre
 * `it('… dans `scripts/**` ni `src/**`', …)`. Un gardien d'invariant aveugle sur son propre
 * corps est le cas le plus confortable du dispositif : sa CI reste verte.
 *
 * ⚠️ Le `--` reste traité ligne à ligne, APRÈS le découpage partagé : un `--` dans une chaîne
 * JS est donc encore coupé. Angle mort résiduel, borné à la ligne et sans conséquence connue
 * (aucun littéral JS du dépôt ne porte `--` suivi d'un motif de tri LR) — consigné plutôt que
 * masqué.
 */
export function stripComments(source: string): string {
  return stripJsComments(source)
    .split('\n')
    .map((line) => {
      const i = line.indexOf('--')
      return i === -1 ? line : line.slice(0, i)
    })
    .join('\n')
}

export function walk(dir: string): string[] {
  const out: string[] = []
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name)
    if (entry.isDirectory()) out.push(...walk(full))
    else if (SCAN_EXTENSIONS.includes(path.extname(entry.name))) out.push(full)
  }
  return out
}

export function findTriLr(roots: string[] = [SRC_ROOT, SCRIPTS_ROOT]): Violation[] {
  const violations: Violation[] = []
  for (const root of roots) {
    for (const abs of walk(root)) {
      const rel = path.relative(REPO_ROOT, abs).split(path.sep).join('/')
      if (rel.endsWith(SELF)) continue
      const code = stripComments(fs.readFileSync(abs, 'utf8')).replace(/\s+/g, ' ')
      for (const motif of [TRI_LR_SRC, AGG_LR_SRC]) {
        for (const m of code.matchAll(new RegExp(motif, 'gi'))) {
          violations.push({ file: rel, extrait: m[0].slice(0, 160) })
        }
      }
    }
  }
  return violations
}

describe('AC4 — aucun tri Liste Rouge en SQL (backlog-statuts-c2)', () => {
  it('ne trouve AUCUN `ORDER BY` sur la colonne du code UICN dans `scripts/**` ni `src/**`', () => {
    const violations = findTriLr()
    const rapport = violations.map((v) => `  · ${v.file} → ${v.extrait}`).join('\n')
    expect(
      violations,
      violations.length
        ? `Tri Liste Rouge réintroduit en SQL — la sélection doit rester dans ` +
            `classifyStatuts (src/lib/especeStatuts.ts) et NULLE PART ailleurs :\n${rapport}`
        : ''
    ).toEqual([])
  })

  it('le scan MORD réellement (contrôle anti-tautologie sur le SQL supprimé)', () => {
    // Extrait verbatim de l'ancien `create_web_mv_especes_catalogue.sql`, reconstitué à partir
    // de fragments pour ne pas se faire attraper par son propre scan. Si ce contrôle passe au
    // vert alors que le test précédent est vert lui aussi, c'est que le motif ne détecte rien.
    const ancien = [
      'SELECT v.code_statut FROM taxonomie.v_bdc_status v WHERE v.cd_ref = b.cd_ref',
      'ORDER BY CASE WHEN upper(v.cd_type_statut) = \'LRN\' THEN 0',
      "WHEN upper(v.cd_type_statut) LIKE 'LRR%' THEN 2 ELSE 3 END,",
      `v.${COLONNE_CODE} LIMIT 1`,
    ].join(' ')
    expect(ancien).toMatch(new RegExp(TRI_LR_SRC, 'i'))
  })

  it('le scan attrape AUSSI le tri alphabétique déguisé en agrégat (`max(code_statut)`)', () => {
    // Forme sans `ORDER BY`, strictement équivalente au départage supprimé. Elle passait au
    // vert avant la revue C2 : la garde décrivait une syntaxe, l'énoncé promettait une règle.
    const deguise = `SELECT max(v.${COLONNE_CODE}) FROM taxonomie.v_bdc_status v WHERE v.cd_ref = b.cd_ref`
    expect(deguise).toMatch(new RegExp(AGG_LR_SRC, 'i'))
    expect(deguise).not.toMatch(new RegExp(TRI_LR_SRC, 'i')) // l'ancien motif était aveugle
  })
})

/**
 * AC3 — le chemin VM et le chemin fallback live doivent produire le même résultat pour un
 * même `cd_ref`. Depuis C2, la seule chose qu'ils ne partagent PAS en mémoire est le fragment
 * SQL qui remonte les lignes candidates : la VM le fige au REFRESH, la route le rejoue à chaud.
 * On le compare donc caractère à caractère (espaces et casse normalisés).
 */
describe('AC3 — fragment « lignes LR candidates » identique VM ↔ fallback live', () => {
  const norm = (s: string) => s.replace(/\s+/g, ' ').trim().toLowerCase()

  /** Extrait le fragment `(SELECT jsonb_agg(x) … ) AS lr_statuts` d'un source. */
  function fragment(source: string): string {
    const m = source.match(/\(SELECT jsonb_agg\(x\)[\s\S]*?AS lr_statuts/i)
    return m ? norm(m[0]) : ''
  }

  const vmSql = fs.readFileSync(
    path.join(SCRIPTS_ROOT, 'create_web_mv_especes_catalogue.sql'),
    'utf8'
  )
  const routeTs = fs.readFileSync(
    path.join(SRC_ROOT, 'app/api/especes/catalogue/route.ts'),
    'utf8'
  )

  it('les deux fragments existent', () => {
    expect(fragment(vmSql)).not.toBe('')
    expect(fragment(routeTs)).not.toBe('')
  })

  it('les deux fragments sont IDENTIQUES (aux espaces et à la casse près)', () => {
    expect(fragment(routeTs)).toBe(fragment(vmSql))
  })

  it('le fragment reproduit le prédicat `isLR` (LR% OU regroupement « rouge »)', () => {
    // Un filtre plus étroit côté catalogue que côté fiche rouvrirait la divergence par une
    // autre porte : une ligne vue par `classifyStatuts` sur la fiche mais jamais remontée
    // pour la card.
    const f = fragment(vmSql)
    // ⚠️ `upper(…)` exigé : `isLR` fait `.toUpperCase().startsWith('LR')`, alors qu'un
    // `LIKE 'LR%'` nu est SENSIBLE À LA CASSE. Un `cd_type_statut` en minuscules serait vu
    // par la fiche et invisible pour la carte — la faute d'INV-007, troisième porte
    // (après le tri et la projection). Relevé en revue C2.
    expect(f).toContain("upper(v.cd_type_statut) like 'lr%'")
    expect(f).toContain("regroupement_type ilike '%rouge%'")
  })

  /**
   * ⚠️ **Sur la source BRUTE, jamais normalisée.** `norm()` passe tout en minuscules — donc
   * un littéral devenu `LIKE 'lr%'` (passe de reformatage SQL, éditeur qui minuscule les
   * mots-clés et emporte la chaîne au passage) reste IDENTIQUE après normalisation et les
   * deux assertions ci-dessus restent vertes. À l'exécution, `upper(cd_type_statut) LIKE
   * 'lr%'` ne matche **plus aucune ligne** : au prochain REFRESH la VM ne stocke plus un
   * seul candidat et la pilule disparaît de TOUT le catalogue, en silence. La comparaison
   * insensible à la casse est le bon outil pour la parité des deux fragments, et le mauvais
   * pour ce littéral-ci — d'où cette assertion séparée. (Relevé en revue C2.)
   */
  it('le littéral `LR%` est en MAJUSCULES dans les deux sources (norm() est aveugle ici)', () => {
    for (const [nom, src] of [['VM', vmSql], ['route', routeTs]] as const) {
      const brut = src.match(/\(SELECT jsonb_agg\(x\)[\s\S]*?\)\) x\)/i)?.[0] ?? ''
      expect(brut, `fragment ${nom} introuvable`).not.toBe('')
      expect(brut, `littéral LR en minuscules dans ${nom} : 0 ligne candidate au REFRESH`).toContain("LIKE 'LR%'")
    }
  })

  /**
   * ⚠️ **La SECONDE moitié du contrat, et celle qui a menti.** Élargir le `WHERE` à
   * `regroupement_type ILIKE '%rouge%'` sans PROJETER la colonne est un no-op silencieux :
   * la ligne remonte, puis `isLR` la rejette côté TypeScript (il ne voit qu'un
   * `cd_type_statut` non-`LR%` et un `regroupement_type` vide) — la card perd une pilule que
   * la fiche affiche, `/identite` sélectionnant `regroupement_type`, lui. Exactement la
   * divergence d'INV-007, rentrée par la porte de la PROJECTION au lieu de celle du tri.
   *
   * Le test unitaire de `lrCategorieFromBdcRows` ne peut PAS le voir : il construit ses
   * `LigneLrCandidate` à la main, avec un `regroupement_type` que le SQL ne fournit jamais.
   * Vert contre une donnée que la production ne produit pas.
   *
   * AUTO-DÉCOUVRANT : la liste des colonnes exigées est LUE dans le corps d'`isLR`, jamais
   * recopiée ici. Un 3ᵉ discriminant ajouté à `isLR` demain rougit ce test tant qu'il n'est
   * pas transporté — là où une liste en dur resterait verte.
   */
  it('la PROJECTION transporte toute colonne lue par `isLR` (pas seulement le WHERE)', () => {
    const statutsTs = fs.readFileSync(path.join(SRC_ROOT, 'lib/especeStatuts.ts'), 'utf8')
    const corpsIsLr = statutsTs.match(/function isLR\s*\([^)]*\)\s*:[^{]*\{([\s\S]*?)\n\}/)
    expect(corpsIsLr, 'corps de `isLR` introuvable — le regex a dérivé, pas le code').not.toBeNull()

    const colonnes = [...new Set([...corpsIsLr![1].matchAll(/\bs\.(\w+)/g)].map((m) => m[1]))]
    expect(colonnes.length, 'aucune colonne détectée dans `isLR` — garde tautologique').toBeGreaterThan(0)

    // Projection = ce qui précède le `FROM taxonomie.v_bdc_status` du fragment.
    const projection = fragment(vmSql).split('from taxonomie.v_bdc_status')[0]
    for (const col of colonnes) {
      expect(
        projection,
        `\`isLR\` lit \`${col}\`, mais le fragment ne la PROJETTE pas : la ligne remontera ` +
          `puis sera rejetée côté TypeScript — pilule absente là où la fiche affiche un badge.`
      ).toContain(`v.${col}`)
    }
  })

  /**
   * Le golden terrain porte une TROISIÈME copie du fragment (corrélée à `c.cd_ref`, la seule
   * différence légitime). Elle est hors du scan AC4 — rien ne la retenait d'être oubliée lors
   * d'une édition des deux autres. Or un golden qui compare la VM à un fragment périmé rougit
   * sur TOUS les cd_ref et se fait lire comme « VM périmée, relancer le REFRESH ».
   */
  it('le golden terrain porte le MÊME fragment (à la corrélation près)', () => {
    // ⚠️ Extraction BORNÉE SUR `)) x)`, pas sur `AS lr_statuts` : le golden nomme sa colonne
    // au call-site et ne porte donc PAS cet alias. Une extraction calquée sur `fragment()`
    // ci-dessus rendait `''` pour lui, et `toContain('')` est vrai pour tout — le test passait
    // au vert en comparant le fragment de la VM à rien. Tautologie attrapée en revue C2.
    const sousRequete = (source: string) => {
      const m = source.match(/\(SELECT jsonb_agg\(x\)[\s\S]*?\)\) x\)/i)
      return m ? norm(m[0]) : ''
    }
    const goldenTs = fs.readFileSync(
      path.join(SCRIPTS_ROOT, 'golden_statuts_c2_pilule_vs_badge.ts'),
      'utf8'
    )
    const golden = sousRequete(goldenTs)
    expect(golden, 'fragment du golden introuvable — extraction cassée, pas le golden').not.toBe('')
    // Seule différence légitime : la corrélation (`b.cd_ref` dans la VM, `c.cd_ref` au golden).
    expect(golden).toBe(sousRequete(vmSql).replace('v.cd_ref = b.cd_ref', 'v.cd_ref = c.cd_ref'))
  })

  it('la VM ne porte plus de méta-commande psql (region_cd_sig a quitté le DDL, AC6)', () => {
    // Sur le SQL EXÉCUTABLE seulement : l'en-tête du fichier documente longuement la
    // disparition de cette variable, et c'est très bien — la garde vise le DDL, pas la prose.
    // ⚠️ UNE exception, nommée : `\set ON_ERROR_STOP on` (lot comptage, C1). Sans elle, `psql`
    // poursuit après l'échec de l'assertion de build et sort en code 0. Les deux clients `pg`
    // (`rebuild_vms_cd_ref_sp.ts`, `migrate_2026-09_comptage.ts`) retirent les lignes `\set`
    // avant l'envoi : elle ne demande aucun pré-traitement de VALEUR, contrairement à l'ancienne
    // variable de région. Toute autre méta-commande reste interdite.
    const executable = stripComments(vmSql).replace(/^\s*\\set ON_ERROR_STOP on\s*$/m, '')
    expect(executable).not.toMatch(/^\s*\\(if|set|else|endif)\b/m)
    expect(executable).not.toContain('region_cd_sig')
    // Corollaire : plus aucune interpolation `:'…'` ne subsiste dans ce DDL — donc plus rien
    // à pré-traiter pour un client SQL non-psql (scripts/rebuild_vms_cd_ref_sp.ts).
    expect(executable).not.toMatch(/:'\w+'/)
  })
})

/**
 * Story `backlog-lr-territoire-verdict-partage` (AC2) — **la projection de la route territoire**.
 *
 * ⚠️ **Le chemin territoire choisissait sa Liste rouge par ordre d'arrivée** (`Map.set` en boucle
 * dans `joinSpeciesData`, la dernière ligne lue gagnait). La sélection y passe désormais par
 * `classifyStatuts`, côté client, sur les lignes candidates de `/api/territoires/statuts`. Or la
 * route ne projetait ni `cd_type_statut`, ni `regroupement_type`, ni `cd_doc` : brancher la
 * règle partagée sans compléter la projection **rejette toutes les lignes** (`isLR` ne reconnaît
 * plus rien) — plus aucun badge sur aucune page territoire, sans erreur, tests de route verts.
 *
 * AUTO-DÉCOUVRANT, comme la garde du catalogue : les colonnes exigées sont LUES dans le corps
 * d'`isLR` ET de `cleDepartage` (le départage final, sans lequel deux lignes à égalité se
 * départagent par le plan PostgreSQL). Une colonne ajoutée demain à l'une des deux fonctions
 * rougit ce test tant que la route ne la transporte pas.
 */
describe('AC2 (verdict territoire) — la route territoire transporte ce que lit la sélection', () => {
  const statutsTs = fs.readFileSync(path.join(SRC_ROOT, 'lib/especeStatuts.ts'), 'utf8')
  const routeTerritoire = stripComments(
    fs.readFileSync(path.join(SRC_ROOT, 'app/api/territoires/statuts/route.ts'), 'utf8')
  )

  /** Colonnes `s.xxx` lues dans le corps d'une fonction de `especeStatuts.ts`. */
  function colonnesLues(nom: string): string[] {
    const corps = statutsTs.match(new RegExp(`function ${nom}\\s*\\([^)]*\\)\\s*:[^{]*\\{([\\s\\S]*?)\\n\\}`))
    expect(corps, `corps de \`${nom}\` introuvable — le regex a dérivé, pas le code`).not.toBeNull()
    return [...new Set([...corps![1].matchAll(/\bs\.(\w+)/g)].map((m) => m[1]))]
  }

  /**
   * Projection de la requête Liste rouge de la route : le `SELECT` qui précède le
   * `FROM taxonomie.v_bdc_status` suivi du prédicat `isLR` (et non celui des statuts
   * réglementaires, qui porte `NOT LIKE 'LR%'`).
   */
  function projectionLr(source: string): string {
    const blocs = source.split(/SELECT DISTINCT/).slice(1)
    const lr = blocs.filter((b) => /FROM taxonomie\.v_bdc_status[\s\S]*?WHERE \(v\.cd_type_statut LIKE 'LR%'/.test(b))
    expect(lr.length, 'requête Liste rouge de la route introuvable — extraction cassée').toBe(1)
    return lr[0].split('FROM taxonomie.v_bdc_status')[0]
  }

  it('les colonnes lues par `isLR` et `cleDepartage` sont toutes projetées', () => {
    const colonnes = [...new Set([...colonnesLues('isLR'), ...colonnesLues('cleDepartage')])]
    // Garde anti-tautologie : le départage porte six champs, isLR deux (dont un commun).
    expect(colonnes).toEqual(expect.arrayContaining(['cd_type_statut', 'regroupement_type', 'cd_doc']))
    const projection = projectionLr(routeTerritoire)
    for (const col of colonnes) {
      expect(
        projection,
        `\`classifyStatuts\` lit \`${col}\`, mais \`/api/territoires/statuts\` ne la PROJETTE pas : ` +
          `la page territoire choisira sa Liste rouge sur des lignes incomplètes (aucun badge si ` +
          `c'est une colonne d'\`isLR\`, départage au plan PostgreSQL si c'est \`cd_doc\`).`
      ).toContain(`v.${col}`)
    }
  })

  it('le scan MORD : retirer `cd_type_statut` de la projection LR le rougit (mutation)', () => {
    // ⚠️ La mutation porte sur la projection LR EXTRAITE, pas sur le fichier : la requête des
    // statuts réglementaires projette aussi `cd_type_statut`, et un remplacement sur le fichier
    // entier pouvait la retirer de CELLE-LÀ et laisser la garde verte sans rien prouver.
    const projection = projectionLr(routeTerritoire)
    const mutee = projection.replace(/[^\n]*v\.cd_type_statut[^\n]*\n/, '')
    expect(mutee, 'la mutation n’a rien retiré : le motif ne correspond plus à la route').not.toBe(projection)
    expect(mutee).not.toContain('v.cd_type_statut')
    expect(mutee).toContain('v.code_statut')
  })
})
