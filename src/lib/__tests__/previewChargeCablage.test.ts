// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story `backlog-bac-a-sable-admin-4-partage` (BAS-4) — **GARDES STATIQUES du producteur de
 * liens** (T7 : AC4, AC5, AC10).
 *
 * ## Les trois modes d'échec, écrits une fois pour ne plus les redécouvrir
 *
 * | Rideau | Ce qu'il scanne | Ce que coûterait son absence |
 * |---|---|---|
 * | A | une LISTE de clés écrite en dur dans le producteur | la **quatrième** liste du dépôt sur le périmètre du preview, et la première à diverger : `CLES_PREVISUALISABLES` existe précisément pour l'empêcher (BAS-5, D5) |
 * | B | `document.cookie` · `localStorage` · `sessionStorage` · `indexedDB` sur le chemin de l'accumulateur | le bandeau **promet au visiteur** que rien n'est enregistré ; une persistance rendrait cet aveu faux, et un aveu faux coûte plus cher qu'une fonction manquante |
 * | C | une clé passée à `save()` qui n'est **pas classée** | ⛔ **le plus discret** : une quatrième clé d'API LOGIQUE ajoutée demain empoisonnerait la charge **en silence** — `.strict()` rejetterait le lien ENTIER, ou un payload path-scopé effacerait la moitié d'une section (D3) |
 *
 * Même famille que `previewCablage.test.ts`, `previewLiensCablage.test.ts` et
 * `previewFetchCablage.test.ts` : découpage des commentaires par `@/test/stripComments` (jamais
 * une copie), contrôle **anti-vide** (compter les occurrences SCANNÉES, pas les violations) et
 * contrôle **anti-tautologie** (rejouer la faute et vérifier que le motif la voit).
 *
 * Valve : `preview-charge-exempt: <raison>`, sur la ligne ou dans le commentaire attenant.
 */
import { describe, it, expect } from 'vitest'
import fs from 'node:fs'
import path from 'node:path'
import { stripComments } from '@/test/stripComments'
import { CLES_PREVISUALISABLES } from '@/lib/adminSchemas'
import { CLES_LOGIQUES_API, LIBELLE_SECTION } from '@/lib/previewCharge'

const SRC = path.resolve(__dirname, '..', '..')
const VALVE = /preview-charge-exempt:/

const lire = (rel: string) => fs.readFileSync(path.join(SRC, rel), 'utf8')
const propre = (rel: string) => stripComments(lire(rel))

/** Les trois fichiers que BAS-4 ajoute sur le chemin de la charge. */
const PRODUCTEUR = 'lib/previewCharge.ts'
const ACCUMULATEUR = 'components/admin/SandboxChargeProvider.tsx'
const BANDEAU = 'components/admin/SandboxBanner.tsx'
/**
 * ⛔ **Le POINT D'ÉCRITURE, et il manquait au chemin scanné** (correctif de revue adverse,
 * 2026-09-04). `useAdminConfig` est le SEUL endroit du dépôt qui alimente l'accumulateur
 * (`enregistrerDansCharge(key, data)`, sur la branche du refus 403). Un
 * `localStorage.setItem('bas4', JSON.stringify(data))` posé à côté de cet appel persisterait la
 * configuration du visiteur, rendrait FAUSSE la phrase « rien n'est enregistré » que le bandeau
 * affiche à deux mètres de là — et le rideau B serait resté VERT. Le trou était exactement à
 * l'endroit que la story a choisi comme point d'accrochage unique.
 */
const CAPTEUR = 'hooks/useAdminConfig.ts'
const CHEMIN_DE_LA_CHARGE = [PRODUCTEUR, ACCUMULATEUR, BANDEAU, CAPTEUR]

function fichiersTs(dir: string, acc: string[] = []): string[] {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name)
    if (e.isDirectory()) {
      if (e.name === '__tests__' || e.name === 'node_modules') continue
      fichiersTs(p, acc)
    } else if (/\.tsx?$/.test(e.name)) acc.push(p)
  }
  return acc
}

// ─── Rideau A — aucune liste de clés en dur (AC4) ────────────────────────────

describe('BAS-4 / AC4 · A — le périmètre est CONSOMMÉ, jamais recopié', () => {
  it('le producteur importe les deux listes de périmètre', () => {
    const src = propre(PRODUCTEUR)
    // ⚠️ Le périmètre ET le schéma viennent du même module : depuis le correctif de revue du
    // 2026-09-04, le producteur VALIDE chaque section (`previewAdminConfigSchema.shape[cle]`)
    // parce que sur le bac à sable le 403 part du middleware, donc AUCUN Zod n'a tourné.
    expect(src).toMatch(/import\s*\{[^}]*\bCLES_PREVISUALISABLES\b[^}]*\}\s*from\s*'@\/lib\/adminSchemas'/)
    expect(src).toMatch(/import\s*\{[^}]*\bpreviewAdminConfigSchema\b[^}]*\}\s*from\s*'@\/lib\/adminSchemas'/)
    expect(src).toMatch(
      /import\s*\{\s*CLES_JAMAIS_PREVISUALISABLES\s*\}\s*from\s*'@\/lib\/previewClesInterdites'/
    )
  })

  /**
   * Un TABLEAU littéral portant au moins deux clés de configuration. C'est la forme que prend
   * la faute : personne ne recopie un périmètre en objet, on le recopie en liste.
   *
   * ⚠️ `LIBELLE_SECTION` est un **objet** (`{ theme: '…' }`), et c'est délibéré : il traduit,
   * il ne décide pas. `CLES_LOGIQUES_API` est bien un tableau, mais il ne contient **aucune**
   * clé de `CLES_PREVISUALISABLES` — il ne peut donc pas servir de périmètre par accident.
   */
  function listesDeCles(src: string): string[] {
    const out: string[] = []
    for (const m of src.matchAll(/\[[^[\]]*\]/g)) {
      const trouvees = [...m[0].matchAll(/'([a-z_]+)'/g)]
        .map((x) => x[1])
        .filter((c) => (CLES_PREVISUALISABLES as readonly string[]).includes(c))
      if (trouvees.length >= 2) out.push(m[0].replace(/\s+/g, ' ').slice(0, 100))
    }
    return out
  }

  it.each([PRODUCTEUR, BANDEAU])('%s ne réécrit aucun périmètre en dur', (fichier) => {
    expect(
      listesDeCles(propre(fichier)),
      'Une liste de clés écrite ici serait la QUATRIÈME du dépôt sur le périmètre du preview, ' +
        'et la première à diverger. → consommer `CLES_PREVISUALISABLES` (@/lib/adminSchemas).'
    ).toEqual([])
  })

  it('⚠️ contrôle anti-tautologie : le motif reconnaît la faute et épargne les formes légitimes', () => {
    expect(listesDeCles("const PORTABLES = ['theme', 'seo', 'logo']").length).toBe(1)
    // Un objet de libellés n'est pas un périmètre : il traduit, il ne décide pas.
    expect(listesDeCles("const L = { theme: 'les couleurs', seo: 'le titre' }")).toEqual([])
    // Une liste d'UNE clé n'est pas un périmètre recopié (`CLES_JAMAIS_PREVISUALISABLES`).
    expect(listesDeCles("const X = ['site_access']")).toEqual([])
    // Les clés logiques ne sont pas des clés de configuration.
    expect(listesDeCles(String(JSON.stringify(CLES_LOGIQUES_API)).replace(/"/g, "'"))).toEqual([])
  })
})

// ─── Rideau B — aucune persistance (AC10) ────────────────────────────────────

describe('BAS-4 / AC10 · B — ⛔ rien n’est persisté sur le chemin de la charge', () => {
  const PERSISTANCE = /\bdocument\.cookie\b|\blocalStorage\b|\bsessionStorage\b|\bindexedDB\b/

  it.each(CHEMIN_DE_LA_CHARGE)('%s ne persiste rien', (fichier) => {
    const lignes = propre(fichier).split('\n')
    const brutes = lire(fichier).split('\n')
    const fautives = lignes
      .map((l, i) => ({ l, i }))
      .filter(({ l, i }) => PERSISTANCE.test(l) && !VALVE.test(brutes[i]))
      .map(({ i }) => `${fichier}:${i + 1}`)
    expect(
      fautives,
      'Le bandeau PROMET au visiteur que rien n’est enregistré et que sa configuration ne vit ' +
        'que dans l’adresse de la page. Une persistance rend cet aveu FAUX.\n  ' +
        fautives.join('\n  ')
    ).toEqual([])
  })

  it('⚠️ contrôle anti-tautologie : le motif voit les quatre formes', () => {
    for (const faute of [
      "document.cookie = 'x=1'",
      "localStorage.setItem('charge', j)",
      'sessionStorage.clear()',
      "indexedDB.open('charge')",
    ]) {
      expect(PERSISTANCE.test(faute)).toBe(true)
    }
    expect(PERSISTANCE.test('const entrees = new Map()')).toBe(false)
  })
})

// ─── Rideau C — toute clé écrite est CLASSÉE (AC5, D3) ───────────────────────

describe('BAS-4 / AC5 · C — aucune clé ne peut être postée sans être classée', () => {
  const ECRANS = ['app/admin', 'components/admin']

  /**
   * ⛔ **LE prédicat de classement, déclaré UNE fois et interrogé par les deux.** Le contrôle
   * anti-tautologie en portait auparavant une COPIE locale : il restait donc vert quand le
   * prédicat de production cessait de mordre (mettre `ok: true` dans `castsDeCleLogique` ne
   * faisait rougir personne). Une garde dont le contrôle anti-tautologie teste autre chose que
   * la garde est une garde sans contrôle — relevé en revue adverse le 2026-09-04.
   */
  const ligneClassee = (l: string): boolean =>
    [...CLES_LOGIQUES_API, 'KPI_PLACEMENT_SURFACE_API_KEY', 'LAYOUT_CONFIG_MONDE_API_KEY'].some((j) => l.includes(j)) ||
    [...l.matchAll(/'([a-z_]+)'/g)].some((x) => Object.hasOwn(LIBELLE_SECTION, x[1]))

  /**
   * ⛔ **Story backlog-admin-06 : le rideau est ÉTENDU, ce n'est pas une valve.** `saveMany` reçoit
   * ses clés dans des OBJETS (`{ key: 'theme', data }`), parfois bâtis loin de l'appel
   * (`lot.push({ … })`, une entrée rendue par une fonction) : le motif `save('…'` y est aveugle par
   * construction. La signature reconnue est donc celle de l'entrée elle-même, `key:` suivi de
   * `data`, sur tout le texte du fichier (une entrée peut s'étaler sur plusieurs lignes).
   */
  const ENTREE_DE_LOT = /\{\s*key:\s*'([a-z_]+)'(?:\s+as\s+AdminConfigKey)?\s*,\s*data\b/g

  /** Les clés littérales des entrées de lot d'un source (déjà débarrassé de ses commentaires). */
  function clesDeLots(source: string): { ligne: number; cle: string }[] {
    return [...source.matchAll(ENTREE_DE_LOT)].map((m) => ({
      ligne: source.slice(0, m.index).split('\n').length,
      cle: m[1],
    }))
  }

  /** Tout littéral passé en 1ᵉʳ argument d'un `save(` ou d'un `isSaving(`, ou en `key` d'une entrée de lot. */
  function clesPostees(): { fichier: string; ligne: number; cle: string; valve: boolean }[] {
    const out: { fichier: string; ligne: number; cle: string; valve: boolean }[] = []
    for (const racine of ECRANS) {
      for (const f of fichiersTs(path.join(SRC, racine))) {
        const brut = fs.readFileSync(f, 'utf8')
        const brutes = brut.split('\n')
        const sansCommentaires = stripComments(brut)
        for (const { ligne, cle } of clesDeLots(sansCommentaires)) {
          out.push({ fichier: path.relative(SRC, f), ligne, cle, valve: VALVE.test(brutes[ligne - 1] ?? '') })
        }
        // Story backlog-admin-10 : `charger('…'` est la forme du BROUILLON (`useAdminDraft`) ; la
        // barre d'enregistrement poste la clé chargée sous ce nom, dans un lot de `saveMany`. Sur
        // tout le texte, comme les entrées de lot : l'appel s'étale souvent sur plusieurs lignes.
        for (const m of sansCommentaires.matchAll(/\bcharger\(\s*'([a-z_]+)'/g)) {
          const ligne = sansCommentaires.slice(0, m.index).split('\n').length
          out.push({ fichier: path.relative(SRC, f), ligne, cle: m[1], valve: VALVE.test(brutes[ligne - 1] ?? '') })
        }
        sansCommentaires
          .split('\n')
          .forEach((l, i) => {
            // ⛔ Le motif d'origine était `\b(?:save|isSaving)\(` — **structurellement aveugle
            // à `handleSave('logo', logo)`**, qui est précisément la forme d'`IdentitePageClient`,
            // le seul écran ouvert qui poste ses quatre clés par indirection (relevé en revue
            // adverse, 2026-09-04). Une 4ᵉ clé logique ajoutée demain sous cette forme empoisonnait
            // la charge sans faire rougir quoi que ce soit. ⚠️ Ne jamais inventorier une famille
            // d'appels par l'orthographe qu'elle utilise aujourd'hui : c'est la faute de méthode
            // que ce lot a déjà payée deux fois (rideaux R4/R5 de `previewLiensCablage`).
            for (const m of l.matchAll(/\b(?:[A-Za-z]*[Ss]ave|isSaving)\(\s*'([a-z_]+)'/g)) {
              out.push({
                fichier: path.relative(SRC, f),
                ligne: i + 1,
                cle: m[1],
                valve: VALVE.test(brutes[i]),
              })
            }
          })
      }
    }
    return out
  }

  it('toute clé postée par un écran est NOMMÉE dans `LIBELLE_SECTION`', () => {
    // Une clé absente de la table des libellés n'est ni portable, ni avouable : le visiteur
    // la perdrait sans en être informé — le silence exact que tout le lot existe pour tuer.
    const inconnues = clesPostees()
      .filter((o) => !o.valve && !(o.cle in LIBELLE_SECTION))
      .map((o) => `${o.fichier}:${o.ligne}  ${o.cle}`)
    expect(
      inconnues,
      'Ces clés sont postées par un écran admin et ne sont classées nulle part :\n  ' +
        inconnues.join('\n  ') +
        '\n→ ajouter la clé à `LIBELLE_SECTION` (@/lib/previewCharge) avec son nom PRODUIT, ' +
        'ou poser la valve `preview-charge-exempt: <raison>`.'
    ).toEqual([])
  })

  /**
   * ⛔ **Le cast `as AdminConfigKey` est la SIGNATURE d'une clé d'API logique.** Il n'existe que
   * là : une vraie clé de configuration est déjà du bon type. C'est donc le seul motif qui morde
   * sur une **quatrième** clé logique ajoutée demain — celle qui empoisonnerait la charge en
   * silence (D3, F5).
   *
   * ⚠️ **Le cast n'est PAS un signal parfait, et c'est la garde elle-même qui l'a montré** :
   * `FonctionnalitesPanel` (aujourd'hui `PageEspecesPanel` et `FicheEspecePanel`) caste
   * `'statuts_config'`, qui est une VRAIE clé de configuration —
   * le cast y est simplement superflu. Une garde qui aurait tenu « cast ⇒ clé logique » serait
   * donc rouge sur du code correct, donc désarmée par lassitude. Le prédicat retenu est plus
   * juste : un cast doit porter **une clé CLASSÉE**, logique ou de configuration.
   *
   * ⚠️ Le jeton reconnu est soit un membre littéral de `CLES_LOGIQUES_API`, soit le NOM de la
   * constante `KPI_PLACEMENT_SURFACE_API_KEY` ou `LAYOUT_CONFIG_MONDE_API_KEY` (story
   * `backlog-sommaire-14a`) : `StatistiquesPanel` caste la constante et non son littéral ; soit une
   * clé de `LIBELLE_SECTION`.
   */
  function castsDeCleLogique(): { fichier: string; ligne: number; extrait: string; ok: boolean }[] {
    const out: { fichier: string; ligne: number; extrait: string; ok: boolean }[] = []
    for (const racine of ECRANS) {
      for (const f of fichiersTs(path.join(SRC, racine))) {
        stripComments(fs.readFileSync(f, 'utf8'))
          .split('\n')
          .forEach((l, i) => {
            if (/\bas\s+AdminConfigKey\b/.test(l)) {
              out.push({
                fichier: path.relative(SRC, f),
                ligne: i + 1,
                extrait: l.trim().slice(0, 100),
                ok: ligneClassee(l),
              })
            }
          })
      }
    }
    return out
  }

  it('tout `as AdminConfigKey` porte une clé logique DÉCLARÉE', () => {
    const orphelins = castsDeCleLogique()
      .filter((o) => !o.ok)
      .map((o) => `${o.fichier}:${o.ligne}  ${o.extrait}`)
    expect(
      orphelins,
      'Un cast `as AdminConfigKey` signale une clé d’API LOGIQUE — elle n’est pas une section ' +
        'de configuration, et l’accepter dans la charge est MUET :\n' +
        '  · une clé hors `AdminConfig` fait rejeter le lien ENTIER (`.strict()`) ;\n' +
        '  · un payload path-scopé (`{ fiche: … }`) EFFACE l’autre moitié de la section.\n  ' +
        orphelins.join('\n  ') +
        '\n→ déclarer la clé dans `CLES_LOGIQUES_API` (@/lib/previewCharge).'
    ).toEqual([])
  })

  it('les gardes voient bien du code (sinon elles passeraient à vide)', () => {
    expect(clesPostees().length).toBeGreaterThanOrEqual(20)
    expect(castsDeCleLogique().length).toBeGreaterThanOrEqual(4)
  })

  it('⚠️ contrôle anti-tautologie : une 4ᵉ clé logique non déclarée serait vue', () => {
    const faute = "await save('features_arbre' as AdminConfigKey, x)"
    expect(/\bas\s+AdminConfigKey\b/.test(faute)).toBe(true)
    // ⛔ C'est le prédicat DE PRODUCTION qu'on interroge, jamais une copie locale (cf. sa JSDoc).
    expect(ligneClassee(faute)).toBe(false) // ⇒ violation
    expect(Object.hasOwn(LIBELLE_SECTION, 'features_arbre')).toBe(false)
    // …et les DEUX formes correctes restent épargnées : la clé logique déclarée…
    expect(ligneClassee("await save('features_fiche' as AdminConfigKey, x)")).toBe(true)
    // …et la vraie clé de configuration au cast superflu, que la garde a débusquée elle-même.
    expect(ligneClassee("await save('statuts_config' as AdminConfigKey, x)")).toBe(true)
    // Story backlog-sommaire-14a : la constante de la clé logique du layout, castée par l'écran.
    expect(ligneClassee('const LAYOUT_API_KEY = LAYOUT_CONFIG_MONDE_API_KEY as AdminConfigKey')).toBe(true)
    expect(castsDeCleLogique().some((o) => o.fichier.endsWith('StatistiquesPanel.tsx') && o.extrait.includes('LAYOUT_CONFIG_MONDE_API_KEY'))).toBe(true)
    // ⚠️ Et la forme par INDIRECTION, aveugle au motif d'origine : `handleSave('logo', …)`.
    expect(clesPostees().some((o) => o.fichier.endsWith('IdentitePageClient.tsx'))).toBe(true)
  })

  it('⚠️ contrôle anti-tautologie (backlog-admin-06) : une clé passée à `saveMany` est VUE', () => {
    // La forme courte, celle de l'AC-BAS-3 : sans l'extension, `cle_inconnue` passait sans un mot.
    expect(clesDeLots("await saveMany([{ key: 'cle_inconnue', data }])").map((o) => o.cle)).toEqual(['cle_inconnue'])
    expect(Object.hasOwn(LIBELLE_SECTION, 'cle_inconnue')).toBe(false)
    // L'entrée bâtie loin de l'appel, sur plusieurs lignes, avec un cast de clé logique.
    const loin = "lot.push({\n  key: 'features_arbre' as AdminConfigKey,\n  data: x,\n})"
    expect(clesDeLots(loin)).toEqual([{ ligne: 1, cle: 'features_arbre' }])
    // …et les écrans migrés sont bien vus par ce chemin-là (sinon l'extension passerait à vide).
    // Story backlog-admin-14a : l'onglet Espèces de Fonctionnalités est devenu « Page Espèces » ;
    // « Présentation des fiches » poste l'année par la clé logique `features_annee_debut` (le
    // regroupement par section en est parti avec `sections_config`, story backlog-sommaire-11a).
    const viaLots = clesPostees()
      .filter((o) => o.fichier.endsWith('PageEspecesPanel.tsx') || o.fichier.endsWith('PresentationFichesPanel.tsx'))
      .map((o) => o.cle)
    expect(viaLots).toEqual(expect.arrayContaining(['filters_config_arbre', 'features_especes', 'features_annee_debut']))
  })

  it('⚠️ contrôle anti-tautologie (backlog-admin-10) : une clé chargée dans le BROUILLON est VUE', () => {
    // Les pages pilotes postent par la barre : leurs clés n'apparaissent plus dans un `save(` ni
    // une entrée de lot écrite à la main. Sans la forme `charger('…'`, la clé de Partage passait.
    const parBrouillon = clesPostees()
      .filter((o) => o.fichier.endsWith('PartagePageClient.tsx') || o.fichier.endsWith('BoutonsEtFiltresPanel.tsx'))
      .map((o) => o.cle)
    expect(parBrouillon).toEqual(expect.arrayContaining(['share_config', 'features_territoire', 'filters_config']))
  })
})

// ─── Rideau D — aucun écran de configuration n'est forké (AC12) ──────────────

describe('BAS-4 / AC12 · D — ⛔ le producteur n’essaime pas dans les écrans', () => {
  /**
   * Décision 5 de BAS-0, verbatim : **le bac à sable ne forke jamais l'écran admin.** C'est là
   * que naîtrait la maintenance permanente du lot — chaque écran ajouté demain devrait
   * apprendre à lire deux sources (la base et l'accumulateur), et la dissonance de D9bis
   * (l'écran montre la base, le lien porte le choix du visiteur) serait « réparée » écran par
   * écran, pour toujours.
   *
   * ⇒ Le traitement retenu n'est pas une réhydratation : c'est que **le bandeau DIT ce qu'il
   * emporte**. Ce rideau garde cette frontière, aujourd'hui et pour les écrans de demain.
   */
  const PORTES = new Set([
    'app/admin/layout.tsx',
    'components/admin/SandboxBanner.tsx',
    'components/admin/SandboxChargeProvider.tsx',
    // ⚠️ 4ᵉ porte, ajoutée en revue adverse : le CAPTEUR. Elle manquait, et avec elle toute la
    // racine `hooks/` — c'est-à-dire que le rideau ne voyait pas l'unique consommateur réel de
    // `useSandboxCharge` du dépôt, et qu'un écran contournant l'interdit par un hook maison
    // posé là serait passé.
    'hooks/useAdminConfig.ts',
    // ⚠️ **La 5ᵉ porte de BAS-7 (`ReglageNonPortable.tsx`) A ÉTÉ RETIRÉE par BAS-8**, avec le
    // composant qu'elle whitelistait : l'aveu servi AVANT la question se lisait comme de
    // l'anxiété, et le bandeau le portait déjà au bon moment. ⛔ Ne pas la rouvrir « au cas où » :
    // une porte sans consommateur est une porte que quelqu'un franchira. Les écrans qui ont
    // besoin de savoir s'ils sont en bac à sable reçoivent la valeur du SERVEUR **en prop**
    // (`AdminHomeClient`, patron d'`estSandboxAnonyme`), jamais par ce contexte.
  ])
  const ESSAIMAGE = /from\s+'@\/lib\/previewCharge'|useSandboxCharge|SandboxChargeProvider/

  it('aucun écran de configuration ne lit l’accumulateur ni le producteur', () => {
    const fautifs = [
      ...fichiersTs(path.join(SRC, 'app/admin')),
      ...fichiersTs(path.join(SRC, 'components/admin')),
      ...fichiersTs(path.join(SRC, 'hooks')),
    ]
      .map((f) => path.relative(SRC, f))
      .filter((rel) => !PORTES.has(rel) && ESSAIMAGE.test(propre(rel)))
    expect(
      fautifs,
      'Ces écrans lisent la charge du bac à sable — c’est le FORK que la décision 5 de BAS-0 ' +
        'interdit, et la maintenance permanente du lot :\n  ' +
        fautifs.join('\n  ') +
        '\n→ l’aveu vit dans le BANDEAU, pas dans les écrans.'
    ).toEqual([])
  })

  it('⚠️ contrôle anti-tautologie : les portes légitimes seraient bien vues', () => {
    // Sans cette vérification, le rideau pourrait passer à vide (motif qui ne reconnaît rien)
    // et rester vert pour toujours.
    for (const porte of PORTES) expect(ESSAIMAGE.test(propre(porte))).toBe(true)
    expect(ESSAIMAGE.test("import { useSandboxCharge } from '@/components/admin/SandboxChargeProvider'")).toBe(true)
    expect(ESSAIMAGE.test("import { useAdminConfig } from '@/hooks/useAdminConfig'")).toBe(false)
    // ⚠️ …et la racine `hooks/` est bien PARCOURUE : sans elle le capteur lui-même échappait
    // au rideau, et un hook maison y aurait servi de porte dérobée vers l'accumulateur.
    expect(fichiersTs(path.join(SRC, 'hooks')).length).toBeGreaterThan(5)
  })
})

// ─── Rideau E — le bandeau d'aveu est CÂBLÉ dans le layout public (AC8) ──────

describe('BAS-4 / AC8 · E — la chaîne prédicat → layout → bandeau existe vraiment', () => {
  /**
   * ⛔ **Le maillon de câblage est le plus cassable du lot, et il est MUET.** Couper le rendu du
   * bandeau laisse la page parfaitement normale, la suite verte, le build vert — et un lien de
   * configuration mort continue de rendre un site qui a l'air juste. C'est exactement la leçon
   * de BAS-2 (deux tests verts sans le code qu'ils gardaient) et de S6 (retirer une prop
   * laissait 674 tests verts sur 49 fichiers).
   *
   * ⚠️ Une garde STATIQUE, pas un test de rendu : le `RootLayout` est un Server Component
   * asynchrone qui lit `headers()` et la base — le rendre en test coûterait plus de mocks que
   * la propriété n'en vaut, et un mock de plus est un endroit de plus où mentir.
   */
  const LAYOUT = 'app/layout.tsx'

  it('le layout public APPELLE le prédicat et REND le bandeau sous sa condition', () => {
    const src = propre(LAYOUT)
    expect(src).toMatch(/import\s*\{\s*previewCourantRejete\s*\}\s*from\s*'@\/lib\/adminConfigEffective'/)
    expect(src).toMatch(/await\s+previewCourantRejete\(\)/)
    // La condition ET le composant, sur la même expression : un bandeau rendu sans condition
    // s'afficherait pour tout le monde, un prédicat appelé sans rendu ne servirait à rien.
    expect(src).toMatch(/previewRejete\s*&&\s*<PreviewRejeteBanner\s*\/>/)
  })

  it('⚠️ contrôle anti-tautologie : les trois coupures possibles seraient vues', () => {
    const rendu = /previewRejete\s*&&\s*<PreviewRejeteBanner\s*\/>/
    expect(rendu.test('{previewRejete && <PreviewRejeteBanner />}')).toBe(true)
    expect(rendu.test('{<PreviewRejeteBanner />}')).toBe(false) // condition perdue
    expect(rendu.test('{previewRejete && null}')).toBe(false) // rendu perdu
    expect(/await\s+previewCourantRejete\(\)/.test('const r = previewCourantRejete')).toBe(false)
  })
})

// ─── Rideau F — la compression ne franchit pas les frontières de runtime (BAS-6) ──

describe('BAS-6 / AC9 · F — ⛔ `node:zlib` reste côté serveur, et le middleware ne parse rien', () => {
  /**
   * Trois frontières, trois coûts si on les franchit :
   *
   * | Frontière | Ce que coûterait le franchissement |
   * |---|---|
   * | le **middleware** (edge) | il n'a **ni `Buffer` garanti, ni `node:zlib`** ; y faire entrer un module de décompression casse le build edge — bruyant, mais surtout inutile : le middleware **recopie** la chaîne, il ne la parse jamais |
   * | le **producteur** (client) | `node:zlib` dans un bundle navigateur : le bandeau du bac à sable ne se rend plus |
   * | `previewTransport.ts` | **zéro import** par contrat (BAS-0) — c'est ce qui le rend edge-safe |
   */
  const ZLIB = /from\s+'node:zlib'|require\(\s*'node:zlib'\s*\)/

  it('le middleware n’importe aucun module de compression, ni le producteur', () => {
    for (const fichier of ['proxy.ts', PRODUCTEUR, ACCUMULATEUR, BANDEAU, 'lib/previewTransport.ts']) {
      expect(ZLIB.test(propre(fichier)), `${fichier} importe node:zlib`).toBe(false)
    }
  })

  it('le middleware n’importe QUE le transport (aucune chaîne vers la compression)', () => {
    // ⛔ Le middleware ne doit connaître que `previewTransport.ts`, dont le contrat est « zéro
    // import ». Toute autre porte y ferait entrer une fermeture transitive imprévisible.
    expect(propre('proxy.ts')).not.toMatch(/from\s+'@?\/?\.*lib\/(previewCharge|parsePreviewParam)'/)
  })

  it('la LECTURE, elle, décompresse bien — sinon le rideau garderait du vide', () => {
    // Contrôle anti-vide : la moitié serveur doit exister, sans quoi les assertions ci-dessus
    // seraient vraies pour la mauvaise raison (personne ne compresse nulle part).
    expect(propre('lib/parsePreviewParam.ts')).toMatch(ZLIB)
    expect(propre('lib/parsePreviewParam.ts')).toMatch(/inflateRawSync/)
    expect(propre(PRODUCTEUR)).toMatch(/CompressionStream/)
  })

  it('⚠️ contrôle anti-tautologie : le motif reconnaît les deux formes d’import', () => {
    expect(ZLIB.test("import { inflateRawSync } from 'node:zlib'")).toBe(true)
    expect(ZLIB.test("const z = require('node:zlib')")).toBe(true)
    expect(ZLIB.test("import { inflate } from 'pako'")).toBe(false)
  })
})
