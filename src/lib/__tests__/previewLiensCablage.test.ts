// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story `backlog-bac-a-sable-admin-1bis-liens` (BAS-1bis) — **GARDE STATIQUE du câblage des
 * liens, des navigations impératives et des réécritures d'URL** (AC6, D7).
 *
 * ## Le mode d'échec, écrit une fois pour ne plus le redécouvrir
 *
 * **Un lien ajouté demain avec `<Link>` ne casse rien.** La page s'affiche, le lien fonctionne,
 * les tests passent, le build passe. Il perd simplement le décor du visiteur au clic, et le
 * prospect conclut que le produit ne tient pas sa promesse. TypeScript ne peut rien voir :
 * `<Link>` et `<LienInterne>` ont exactement la même forme. Idem pour un `router.push` écrit
 * sans passer par `usePreviewHref()`.
 *
 * ⇒ Même famille que `previewCablage.test.ts` (BAS-1), `perimetreRegnesCablage.test.ts` et
 * `especeComptable.test.ts` : garde statique, valve nommée, contrôle anti-vide, contrôle
 * anti-tautologie.
 *
 * ## Trois rideaux, et le troisième surveille l'inverse des deux premiers
 *
 * | Rideau | Ce qu'il scanne | Ce que coûterait son absence |
 * |---|---|---|
 * | R1 | `import … from 'next/link'` sous `app/**` et `components/**` | un lien qui perd le décor au clic |
 * | R2 | `router.push(` · `window.location.assign(` | idem, sur les navigations impératives |
 * | R3 | `router.replace(` · `history.pushState/replaceState` | ⛔ **pire** : une réécriture qui repart d'un jeu de paramètres RECONSTRUIT **efface** le preview de l'URL courante — le visiteur perd le décor **sans avoir cliqué**, et sa barre d'adresse cesse d'être partageable |
 *
 * ⚠️ Les sites de réécriture d'aujourd'hui (`EspeceMap`, `EspecesPageClient`, dont l'historique
 * de la vue de l'arbre et le retrait de `?open=` depuis `backlog-especes-vue-derivee-du-filtre-2`,
 * `useOpenPathUrl` ayant disparu) repartent tous de `window.location` : ils **préservent déjà** le
 * paramètre, et il ne faut **surtout pas les câbler** — l'ajouter le DOUBLERAIT, et le doublon
 * TUE le preview (le middleware refuse en bloc si `getAll().length !== 1`). Leur valve porte
 * cette raison ; c'est le seul endroit du dépôt où elle est écrite au bon endroit.
 *
 * ## Quatre pièges de rédaction, mesurés d'avance sur les précédents du dépôt
 *
 * 1. **Découpage des commentaires obligatoire** (`@/test/stripComments`, jamais une copie) : le
 *    mot `<Link>` apparaît 8 fois en commentaire dans des fichiers qui n'en rendent pas, et
 *    `router.push(` 5 fois. Sans lui, cette garde serait rouge dès sa première exécution, donc
 *    contournée par des valves posées par lassitude, donc morte.
 * 2. **Scan MULTI-LIGNE** : les appels du dépôt sont formatés par Prettier sur plusieurs lignes.
 *    Un scan ligne à ligne verrait `router.push(` sans jamais voir son argument — c'est l'angle
 *    mort qui a fait passer trois formes fautives dans la garde AC12 de BAS-1.
 * 3. **Le contrôle anti-vide compte les occurrences SCANNÉES, pas les violations**, sinon
 *    l'assertion devient rouge par construction une fois l'AC satisfaite.
 * 4. **Contrôle anti-tautologie** : les motifs doivent reconnaître la faute ET épargner la forme
 *    correcte, y compris écrite sur plusieurs lignes.
 *
 * Valve : `preview-lien-exempt: <raison>`, sur les lignes de l'appel **ou dans le bloc de
 * commentaire qui le précède immédiatement** (les raisons de ce lot tiennent rarement en fin de
 * ligne) — jamais en tête de fichier : une valve de fichier exempterait aussi ce qu'on y
 * ajoutera demain. ⚠️ Cas résiduel assumé : un appel neuf **inséré entre** un commentaire-valve
 * et son appel hériterait de la valve. Borné, visible à la relecture du diff, et strictement
 * moins large qu'une valve de fichier.
 */
import { describe, it, expect } from 'vitest'
import fs from 'node:fs'
import path from 'node:path'
import { stripComments } from '@/test/stripComments'

const SRC = path.resolve(__dirname, '..', '..')
const VALVE = /preview-lien-exempt:/

interface Occurrence {
  fichier: string
  ligne: number
  extrait: string
  argument: string
  valve: boolean
}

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

/** Fin de l'expression parenthésée ouverte à `debut` (index du `(`), parenthèses équilibrées. */
function finAppel(src: string, debut: number): number {
  let profondeur = 0
  for (let i = debut; i < src.length; i++) {
    if (src[i] === '(') profondeur++
    else if (src[i] === ')') {
      profondeur--
      if (profondeur === 0) return i
    }
  }
  return src.length - 1
}

const ligneDe = (src: string, index: number) => src.slice(0, index).split('\n').length

/**
 * Les lignes de commentaire **contiguës** immédiatement au-dessus de `index` (0-basé). C'est là
 * que vivent les valves de ce lot : leurs raisons (« l'URL dérive de `window.location`, la
 * décorer TUERAIT le preview ») ne tiennent pas en fin de ligne, et une raison illisible est une
 * raison que personne ne relit.
 */
function commentaireAttenant(lignes: string[], index: number): string[] {
  const out: string[] = []
  // ⚠️ `{/* … */}` compte : depuis les rideaux R5 (ancres `<a>`) les valves vivent aussi en
  // commentaire JSX, la seule forme qu'accepte un corps de composant. L'oublier rendrait
  // toute valve JSX invisible — donc rougirait sur du code correct, donc pousserait à
  // désarmer le rideau.
  for (let i = index - 1; i >= 0 && /^\s*(\/\/|\*|\/\*|\{\/\*)/.test(lignes[i]); i--) out.unshift(lignes[i])
  return out
}

/**
 * Scanne `src/**` pour un motif d'APPEL, en multi-ligne, sur la source **strippée** de ses
 * commentaires — mais la valve est lue sur les lignes **BRUTES** couvertes par l'appel
 * (`stripComments` préserve les sauts de ligne à l'identique, donc les deux vues ont le même
 * numérotage : un décalage ferait accuser un innocent).
 */
function appels(motif: RegExp, racine = SRC): Occurrence[] {
  const out: Occurrence[] = []
  for (const f of fichiersTs(racine)) {
    const brut = fs.readFileSync(f, 'utf8')
    const lignesBrutes = brut.split('\n')
    const propre = stripComments(brut)
    const re = new RegExp(motif.source, 'g')
    let m: RegExpExecArray | null
    while ((m = re.exec(propre)) !== null) {
      const ouvrante = propre.indexOf('(', m.index + m[0].length - 1)
      const fin = finAppel(propre, ouvrante)
      const debutLigne = ligneDe(propre, m.index)
      const finLigne = ligneDe(propre, fin)
      const brutesDeLAppel = [
        ...commentaireAttenant(lignesBrutes, debutLigne - 1),
        ...lignesBrutes.slice(debutLigne - 1, finLigne),
      ].join('\n')
      out.push({
        fichier: path.relative(SRC, f),
        ligne: debutLigne,
        extrait: propre.slice(m.index, fin + 1).replace(/\s+/g, ' ').slice(0, 120),
        argument: propre.slice(ouvrante + 1, fin),
        valve: VALVE.test(brutesDeLAppel),
      })
    }
  }
  return out
}

/** La porte des navigations impératives, reconnue par son NOM (convention du lot). */
const PORTE_NAV = /avecPreviewHref/

const rapport = (o: Occurrence[]) => o.map((x) => `${x.fichier}:${x.ligne}  ${x.extrait}`)

describe('BAS-1bis / AC6 — la VALVE elle-même est bornée', () => {
  it('⚠️ une ligne de code entre le commentaire et l’appel COUPE la valve', () => {
    // Sans cette propriété, une valve posée une fois exempterait tout ce qui suit dans le
    // fichier — c'est-à-dire exactement la « valve de fichier » que le lot refuse.
    const lignes = [
      '// preview-lien-exempt: raison légitime',
      "router.push('/a')",
      "router.push('/b')",
    ]
    expect(commentaireAttenant(lignes, 1)).toEqual(['// preview-lien-exempt: raison légitime'])
    expect(commentaireAttenant(lignes, 2)).toEqual([])
  })
})

// ─── R1 — les liens ──────────────────────────────────────────────────────────

describe('BAS-1bis / AC6 · R1 — tout lien interne passe par `<LienInterne>`', () => {
  /** Un IMPORT de `next/link`, jamais une simple mention. */
  const IMPORT_LINK = /import\s+[^\n;]*from\s+['"]next\/link['"]/

  function importsLink(): Occurrence[] {
    const out: Occurrence[] = []
    for (const f of fichiersTs(SRC)) {
      const brut = fs.readFileSync(f, 'utf8')
      const lignesBrutes = brut.split('\n')
      stripComments(brut)
        .split('\n')
        .forEach((l, i) => {
          if (IMPORT_LINK.test(l)) {
            out.push({
              fichier: path.relative(SRC, f),
              ligne: i + 1,
              extrait: l.trim(),
              argument: '',
              valve: VALVE.test([...commentaireAttenant(lignesBrutes, i), lignesBrutes[i]].join('\n')),
            })
          }
        })
    }
    return out
  }

  it('aucun `next/link` hors de la porte, sauf valve explicite', () => {
    const fautifs = rapport(
      importsLink().filter((o) => o.fichier !== 'components/LienInterne.tsx' && !o.valve)
    )
    expect(
      fautifs,
      'Ces fichiers rendent des liens qui PERDENT le décor du visiteur au clic :\n  ' +
        fautifs.join('\n  ') +
        '\n→ remplacer par `<LienInterne>` (@/components/LienInterne), ou poser la valve ' +
        '`preview-lien-exempt: <raison>` sur la ligne de l’import.\n' +
        '⚠️ Échec MUET : la page s’affiche, le lien fonctionne, et le réglage disparaît à l’arrivée.'
    ).toEqual([])
  })

  it('la garde voit bien des imports (sinon elle passerait à vide)', () => {
    // ⚠️ Occurrences SCANNÉES (valves comprises), jamais les violations. Après câblage il reste
    // `LienInterne.tsx` + les 4 écrans admin.
    expect(importsLink().length).toBeGreaterThanOrEqual(5)
  })

  it('⚠️ contrôle anti-tautologie : le motif reconnaît la faute et épargne la porte', () => {
    expect(IMPORT_LINK.test("import Link from 'next/link'")).toBe(true)
    expect(IMPORT_LINK.test('import Link from "next/link"')).toBe(true)
    expect(IMPORT_LINK.test("import LienInterne from '@/components/LienInterne'")).toBe(false)
    // Une MENTION en commentaire ne doit jamais compter — c'est le rôle de `stripComments`,
    // vérifié ici sur la silhouette réelle du dépôt.
    expect(stripComments("// on n'importe plus from 'next/link' ici").includes('next/link')).toBe(false)
  })
})

// ─── R2 — les navigations impératives ────────────────────────────────────────

describe('BAS-1bis / AC6 · R2 — toute navigation impérative passe par `usePreviewHref()`', () => {
  /**
   * ⚠️ **Élargi en revue adverse.** La version d'origine ne connaissait que `router.push(` et
   * `window.location.assign(`. Or la thèse du fichier — « l'oubli de câblage est MUET » — vaut
   * mot pour mot pour les trois formes qui manquaient, au moins aussi répandues :
   * `location.assign(` sans le `window.`, `window.open(` (le dépôt en a un) et
   * `window.location.href = …` (le dépôt en a un aussi), ce dernier traité juste en dessous
   * parce que ce n'est pas un APPEL et que l'extracteur d'argument attend une parenthèse.
   */
  const NAV = /\brouter\.push\s*\(|\blocation\.assign\s*\(|\bwindow\.open\s*\(/

  it('aucune navigation nue, sauf valve explicite', () => {
    const fautifs = rapport(appels(NAV).filter((o) => !o.valve && !PORTE_NAV.test(o.argument)))
    expect(
      fautifs,
      'Ces navigations PERDENT le décor du visiteur :\n  ' +
        fautifs.join('\n  ') +
        '\n→ envelopper la cible par `usePreviewHref()`, ou poser la valve ' +
        '`preview-lien-exempt: <raison>`.'
    ).toEqual([])
  })

  it('la garde voit bien des navigations (sinon elle passerait à vide)', () => {
    expect(appels(NAV).length).toBeGreaterThanOrEqual(9)
  })

  it('⚠️ contrôle anti-tautologie : la faute rougit, y compris en MULTI-LIGNE', () => {
    const faute = "router.push(\n  `/territoire/${type}/${code}`\n)"
    const correct = "router.push(\n  avecPreviewHref(`/territoire/${type}/${code}`)\n)"
    const argumentDe = (s: string) => {
      const i = s.indexOf('(')
      return s.slice(i + 1, finAppel(s, i))
    }
    expect(NAV.test(faute)).toBe(true)
    expect(PORTE_NAV.test(argumentDe(faute))).toBe(false) // ⇒ violation
    expect(PORTE_NAV.test(argumentDe(correct))).toBe(true) // ⇒ épargné
    // ⛔ Le piège n°2 : une garde ligne à ligne verrait `router.push(` sans jamais voir
    // l'argument de la ligne suivante, et déclarerait vert le code fautif.
    expect(faute.split('\n')[0]).not.toMatch(PORTE_NAV)
    expect(correct.split('\n')[0]).not.toMatch(PORTE_NAV)
  })
})

// ─── R3 — les réécritures d'URL sur place ────────────────────────────────────

describe('BAS-1bis / AC6 · R3 — une réécriture sur place ne doit jamais EFFACER le preview', () => {
  const REECRITURE = /\brouter\.replace\s*\(|\bhistory\.(?:pushState|replaceState)\s*\(/

  it('aucune réécriture non classée : elle dérive de `window.location` (valve) ou décore', () => {
    const fautifs = rapport(appels(REECRITURE).filter((o) => !o.valve && !PORTE_NAV.test(o.argument)))
    expect(
      fautifs,
      'Ces réécritures peuvent EFFACER le preview de l’URL courante — le visiteur perd le décor ' +
        'SANS avoir cliqué :\n  ' +
        fautifs.join('\n  ') +
        '\n→ si l’URL dérive de `window.location`, elle préserve déjà : poser la valve ' +
        '`preview-lien-exempt: dérive de window.location…`. ⛔ Ne PAS la décorer : le doublon ' +
        'TUE le preview.'
    ).toEqual([])
  })

  it('la garde voit bien des réécritures (sinon elle passerait à vide)', () => {
    expect(appels(REECRITURE).length).toBeGreaterThanOrEqual(3)
  })

  it('⚠️ contrôle anti-tautologie', () => {
    expect(REECRITURE.test('router.replace(url, { scroll: false })')).toBe(true)
    expect(REECRITURE.test("history.replaceState(null, '', u)")).toBe(true)
    expect(REECRITURE.test('router.push(x)')).toBe(false)
  })
})

// ─── R2bis — l'AFFECTATION `location.href = …` ───────────────────────────────

describe('BAS-1bis / AC6 · R2bis — `location.href = …` est une navigation, pas une expression', () => {
  /**
   * ⚠️ **Trou relevé en revue adverse.** `window.location.href = '/territoires'` est une des
   * formes les plus courantes de navigation impérative, et elle n'est **pas un appel** : elle
   * échappe donc à `appels()`, qui part d'une parenthèse ouvrante. Elle échappait aussi à R2.
   * Le dépôt en contient une (`SocialShareButtons`, un `mailto:` — sortant, donc valvé).
   */
  const AFFECTATION = /\blocation\.href\s*=(?!=)/

  function affectations(): Occurrence[] {
    const out: Occurrence[] = []
    for (const f of fichiersTs(SRC)) {
      const brut = fs.readFileSync(f, 'utf8')
      const lignesBrutes = brut.split('\n')
      stripComments(brut)
        .split('\n')
        .forEach((l, i) => {
          if (!AFFECTATION.test(l)) return
          out.push({
            fichier: path.relative(SRC, f),
            ligne: i + 1,
            extrait: l.trim().slice(0, 120),
            argument: l,
            valve: VALVE.test([...commentaireAttenant(lignesBrutes, i), lignesBrutes[i]].join('\n')),
          })
        })
    }
    return out
  }

  it('aucune affectation nue, sauf valve explicite', () => {
    const fautifs = rapport(affectations().filter((o) => !o.valve && !PORTE_NAV.test(o.argument)))
    expect(
      fautifs,
      'Ces navigations PERDENT le décor du visiteur :\n  ' +
        fautifs.join('\n  ') +
        '\n→ envelopper la cible par `usePreviewHref()`, ou poser la valve ' +
        '`preview-lien-exempt: <raison>`.'
    ).toEqual([])
  })

  it('la garde voit bien des affectations (sinon elle passerait à vide)', () => {
    expect(affectations().length).toBeGreaterThanOrEqual(1)
  })

  it('⚠️ contrôle anti-tautologie : la faute rougit, `===` est épargné', () => {
    expect(AFFECTATION.test("window.location.href = '/territoires'")).toBe(true)
    expect(AFFECTATION.test("location.href = url")).toBe(true)
    expect(AFFECTATION.test("if (location.href === url) return")).toBe(false)
  })
})

// ─── R4 — les redirections SERVEUR ───────────────────────────────────────────

describe('BAS-1bis / AC6 · R4 — une redirection serveur ne doit jamais PERDRE le preview', () => {
  /**
   * ⛔ **Le rideau qui manquait, et il manquait sur la famille que la story a dû corriger à la
   * main.** BAS-1bis a câblé `/z/[slug]` et `assertMondeActif`, puis a coché son AC — mais la
   * revue adverse a trouvé une **cinquième** redirection non classée, absente du tableau D9 :
   * `src/app/taxon/espece/[cd_ref]/page.tsx`, un `permanentRedirect`. Elle est le pire des cinq
   * sites : le **308 est PERMANENT**, donc le navigateur rejoue l'effacement du preview depuis
   * son cache même après déploiement du correctif.
   *
   * Trois classements possibles, et un seul est un trou :
   * 1. l'argument passe par `avecPreview` (la porte) ;
   * 2. la cible est un littéral `/admin…` — `avecPreview` la refuserait de toute façon (D3) ;
   * 3. valve `preview-lien-exempt: <raison>` (la gate `/acces`, la racine qui reporte déjà).
   */
  const REDIRECT = /(?<![.\w])(?:permanentRedirect|redirect)\s*\(/
  const PORTE_REDIRECT = /avecPreview/
  /** Cible admin écrite en clair : `avecPreview` la refuse, la décorer serait un mensonge d'URL. */
  const CIBLE_ADMIN = /^\s*['"`]\/(?:admin|api\/admin)/

  it('aucune redirection non classée, sauf valve explicite', () => {
    const fautifs = rapport(
      appels(REDIRECT).filter(
        (o) => !o.valve && !PORTE_REDIRECT.test(o.argument) && !CIBLE_ADMIN.test(o.argument)
      )
    )
    expect(
      fautifs,
      'Ces redirections EFFACENT le décor du visiteur, sur un hop qu’il ne voit pas :\n  ' +
        fautifs.join('\n  ') +
        '\n→ `avecPreview(cible, await previewParamCourant())`, ou poser la valve ' +
        '`preview-lien-exempt: <raison>`.\n' +
        '⚠️ Un `permanentRedirect` (308) est mis en CACHE par le navigateur : la panne y survit ' +
        'au déploiement du correctif.'
    ).toEqual([])
  })

  it('la garde voit bien des redirections (sinon elle passerait à vide)', () => {
    expect(appels(REDIRECT).length).toBeGreaterThanOrEqual(20)
  })

  it('⚠️ contrôle anti-tautologie : la faute rougit, la porte et la cible admin sont épargnées', () => {
    expect(REDIRECT.test("redirect('/territoires')")).toBe(true)
    expect(REDIRECT.test('permanentRedirect(especeFicheHref(cdRef, fromStr))')).toBe(true)
    // ⛔ `NextResponse.redirect(...)` est un AUTRE objet (middleware, edge) : il ne lit pas
    // `headers()` et n'a pas de `previewParamCourant()`. Le confondre rendrait la garde rouge
    // sur du code qui n'a rien à voir, donc désarmée.
    expect(REDIRECT.test('return NextResponse.redirect(loginUrl)')).toBe(false)
    expect(CIBLE_ADMIN.test("'/admin/login'")).toBe(true)
    expect(CIBLE_ADMIN.test('`/territoire/${type}/${code}`')).toBe(false)
    expect(PORTE_REDIRECT.test('avecPreview(homeFor(mode), preview)')).toBe(true)
  })
})

// ─── R5 — les ancres BRUTES `<a href>` ───────────────────────────────────────

describe('BAS-1bis / AC6 · R5 — une ancre `<a href>` interne perd le décor, et personne ne la voyait', () => {
  /**
   * ⛔ **Le trou le plus cher de la story, relevé en revue adverse.** L'inventaire G1 a été
   * établi par `grep "from 'next/link'"`, méthode **structurellement aveugle** aux ancres
   * brutes : le chiffre « 12 fichiers de liens » était un artefact de la méthode, pas un
   * inventaire. R1, R2 et R3 héritaient du même angle mort, et une violation était donc
   * **déjà présente au merge** : `PanneauDescription.tsx`, « Voir la fiche complète », c'est-à-dire
   * le SEUL chemin de sortie du panneau de l'arbre du vivant, sur `/especes`, la surface de
   * démonstration la plus dense du produit. Dix tests verts au-dessus.
   *
   * Trois classements, un seul est un trou :
   * 1. `target="_blank"` ⇒ lien SORTANT (AC7 : il ne doit surtout pas porter le preview) ;
   * 2. l'href passe par `usePreviewHref()` ;
   * 3. valve `preview-lien-exempt: <raison>` (fragment pur, `mailto:`, composant mort).
   */
  const SORTANT = /target\s*=\s*["'{]?\s*_blank/

  /** Le texte de la balise ouvrante, accolades équilibrées (un `=>` d'attribut n'est pas un `>`). */
  function baliseOuvrante(src: string, debut: number): string {
    let accolades = 0
    for (let i = debut; i < src.length; i++) {
      if (src[i] === '{') accolades++
      else if (src[i] === '}') accolades--
      else if (src[i] === '>' && accolades === 0) return src.slice(debut, i + 1)
    }
    return src.slice(debut, debut + 400)
  }

  function ancres(): Occurrence[] {
    const out: Occurrence[] = []
    for (const f of fichiersTs(SRC)) {
      if (!f.endsWith('.tsx')) continue
      const brut = fs.readFileSync(f, 'utf8')
      const lignesBrutes = brut.split('\n')
      const propre = stripComments(brut)
      const re = /<a[\s>]/g
      let m: RegExpExecArray | null
      while ((m = re.exec(propre)) !== null) {
        const balise = baliseOuvrante(propre, m.index)
        const debutLigne = ligneDe(propre, m.index)
        const finLigne = ligneDe(propre, m.index + balise.length)
        const brutes = [
          ...commentaireAttenant(lignesBrutes, debutLigne - 1),
          ...lignesBrutes.slice(debutLigne - 1, finLigne),
        ].join('\n')
        out.push({
          fichier: path.relative(SRC, f),
          ligne: debutLigne,
          extrait: balise.replace(/\s+/g, ' ').slice(0, 120),
          argument: balise,
          valve: VALVE.test(brutes),
        })
      }
    }
    return out
  }

  it('aucune ancre non classée : sortante, décorée, ou valvée', () => {
    const fautifs = rapport(
      ancres().filter((o) => !o.valve && !SORTANT.test(o.argument) && !PORTE_NAV.test(o.argument))
    )
    expect(
      fautifs,
      'Ces ancres PERDENT le décor du visiteur au clic, et aucun autre rideau ne les voit :\n  ' +
        fautifs.join('\n  ') +
        '\n→ rendre `<LienInterne>` (@/components/LienInterne) si la cible est interne, ' +
        'ajouter `target="_blank"` si elle est sortante, ou poser la valve ' +
        '`preview-lien-exempt: <raison>`.\n' +
        '⚠️ Échec MUET : la page s’affiche, le lien fonctionne, et le réglage disparaît à l’arrivée.'
    ).toEqual([])
  })

  it('la garde voit bien des ancres (sinon elle passerait à vide)', () => {
    expect(ancres().length).toBeGreaterThanOrEqual(10)
  })

  it('⚠️ contrôle anti-tautologie : la faute exacte du merge rougirait', () => {
    const faute = '<a\n  href={ficheHref}\n  className="x"\n>'
    const sortant = '<a\n  href={sourceUrl}\n  target="_blank"\n  rel="noopener"\n>'
    expect(/<a[\s>]/.test(faute)).toBe(true)
    expect(SORTANT.test(faute)).toBe(false) // ⇒ violation
    expect(PORTE_NAV.test(faute)).toBe(false) // ⇒ violation
    expect(SORTANT.test(sortant)).toBe(true) // ⇒ épargné
    // ⛔ Le scan est MULTI-LIGNE : une garde ligne à ligne ne verrait jamais le `target=`.
    expect(faute.split('\n')[0]).toBe('<a')
  })
})

// ─── AC3 (clause négative) — aucune concaténation nue de `?preview=` ─────────

describe('BAS-1bis / AC3 — ⛔ aucun `?preview=${…}` concaténé dans `src/**`', () => {
  /**
   * D4 l'écrit : « un producteur qui s'appuie sur la réparation de son consommateur est un
   * producteur qui ment ». La charge est du base64 **standard**, son alphabet contient `+`, et
   * dans une query string `+` signifie ESPACE. `sanitizePreviewParam` répare aujourd'hui, mais
   * le jour où la lecture change de main (un `fetch` de BAS-2, un CDN, un client tiers), la
   * chaîne n'est plus réparée et le lien devient inerte — **sans rien casser de visible**.
   *
   * ⚠️ Cette clause de l'AC3 n'avait **aucune garde** à la livraison : elle reposait sur la
   * seule discipline, alors que c'est exactement la classe d'oubli muet que le lot instrumente
   * partout ailleurs (relevé en revue adverse).
   */
  const CONCAT = /[?&]preview=\$\{|['"][?&]preview=['"]\s*\+/

  it('aucun fichier ne fabrique le paramètre à la main', () => {
    const fautifs: string[] = []
    for (const f of fichiersTs(SRC)) {
      const propre = stripComments(fs.readFileSync(f, 'utf8'))
      propre.split('\n').forEach((l, i) => {
        if (CONCAT.test(l)) fautifs.push(`${path.relative(SRC, f)}:${i + 1}  ${l.trim().slice(0, 120)}`)
      })
    }
    expect(
      fautifs,
      'Ces sites fabriquent `?preview=` à la main :\n  ' +
        fautifs.join('\n  ') +
        '\n→ passer par `avecPreview()` (@/lib/previewLien), qui percent-encode la charge.'
    ).toEqual([])
  })

  it('⚠️ contrôle anti-tautologie : le motif reconnaît les deux formes de la faute', () => {
    expect(CONCAT.test('const u = `${href}?preview=${preview}`')).toBe(true)
    expect(CONCAT.test("const u = href + '?preview=' + preview")).toBe(true)
    expect(CONCAT.test('const u = `${href}&preview=${preview}`')).toBe(true)
    // La forme correcte, celle du helper, est épargnée.
    expect(CONCAT.test('return `${prefixe}${PREVIEW_QUERY_PARAM}=${encodeURIComponent(preview)}${fragment}`')).toBe(false)
  })
})
