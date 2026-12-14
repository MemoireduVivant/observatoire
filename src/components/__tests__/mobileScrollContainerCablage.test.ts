// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story 28-2.2 (AC5/AC6) — GARDE STATIQUE de câblage de `MobileScrollContainer` en fiche.
 *
 * Trois rideaux, trois modes d'échec **muets**, aucun que le compilateur ne voie.
 *
 * **R1 — la valeur vient du RÉSOLVEUR (D1).** Le geste fautif est le copier-coller des deux
 * call-sites territoire (`ZoneDashboards.tsx`, `ComparisonStatsGrid.tsx`), qui écrivent
 * `minWidth={stat.mobileMinWidth}` — et qui ont RAISON de le faire : ils rendent des entrées de
 * `STATS_REGISTRY`. Écrit dans la carte de fiche, le même geste rend `undefined` pour les
 * **10 clés** de `FICHE_MOBILE_MIN_WIDTH` (`phenologie`, `groupes`, `statutsReglementaires`,
 * `fiche.accumulationObs`…). La page se rend, `tsc` passe, aucun test ne rougit, et 10 décisions
 * de la story 28-2.1 sont annulées.
 * ⚠️ **`decouvertesAnnuelles` ne figure plus dans ces exemples depuis le 2026-09-07** (28-2.5) :
 * elle a reçu un plancher territoire, donc le geste fautif lui rendrait **550**, pas `undefined`.
 * Un rideau qui nomme un exemple devenu faux enseigne l'inverse de ce qu'il garde.
 * ⚠️ **Ce rideau est TEXTUEL, donc contournable par une variable intermédiaire.** C'est pourquoi
 * il ne vit pas seul : l'E2E `fiche-defilement-2-2.spec.ts` prouve le même contrat **par le
 * comportement**, sur `phenologie`, dont le palier ne peut venir QUE de la table fiche. Aucun
 * des deux ne suffit — un rideau textuel se contourne, un rideau comportemental ne couvre
 * qu'une clé.
 *
 * **R2 — G11 : trois importeurs, égalité STRICTE (D6).** Jamais « au plus trois » : un seuil
 * mou laisse passer les régressions compensées (un importeur retiré, un autre ajouté). Et
 * `src/app/embed/**` est un AC **négatif** : un plancher de 700 px dans une iframe de 400 px
 * fabriquerait un défilement que l'intégrateur n'a pas demandé, sur une largeur qui est **sa**
 * décision et pas la nôtre. `EmbedChartClient` monte `STATS_REGISTRY` directement, sans passer
 * par la carte de fiche — rien ne l'empêcherait donc d'importer le conteneur « pour faire
 * pareil ».
 *
 * **R3 — le dénominateur FACTUEL (D5, ferme l'item différé 28-2.1-B).** G6 garde un ensemble
 * **postulé** (les `kind:'chart'` des deux registres). R3 le confronte à ce qui est
 * **réellement enveloppé**, lu sur disque. Sens de l'inclusion : `enveloppé ⊆ gardé`. Le
 * sur-ensemble de 2 (`fiche.statutsDetail`, `fiche.repartitionLr`) est assumé — ils sont rendus
 * par `BlocStatutsEspece` / `BlocRepartitionLr`, jamais par la card promue.
 * ⛔ Ne PAS « corriger » l'asymétrie en retirant ces deux lignes de la table : leur `'fluide'`
 * est un FAIT aujourd'hui, et redeviendra une DÉCISION le jour où une story les promeut.
 *
 * Valve : `mobile-scroll-exempt: <raison>` **sur la ligne**, pour **R2 uniquement** (patron
 * `chart-render-value-exempt:` / `mobile-min-width-exempt:` / `espece-key-exempt:`). R1 et R3
 * n'ont aucune exception concevable : un call-site de fiche qui lirait le registre territoire
 * est faux par construction, et une clé enveloppée sans plancher déclaré est très exactement
 * l'oubli que G6 existe pour refuser.
 *
 * ⛔ **Les trois rideaux lisent du CODE, jamais des commentaires** (`stripComments`, module
 * partagé de `src/test/`). Ce n'est pas cosmétique : la docstring de `FichePromotedChartCard`
 * cite `STATS_REGISTRY.find((s) => s.key === statKey)?.mobileMinWidth` en toutes lettres pour
 * dire pourquoi il ne s'écrit PAS ainsi. Sans le découpage, R1 tirerait sur la mémoire qu'il
 * est censé protéger. ⛔ Ne pas ré-inliner un découpage local : le registre des invariants
 * documente sept copies maison, toutes aveugles au même endroit.
 *
 * ⚠️ **Angle mort hérité, nommé plutôt que tu** : le marcheur suit `fs.readdirSync` et ne
 * traverse aucun lien symbolique (items différés 28-2.1-D / 28-2.3-C). Un fichier atteint par
 * symlink échapperait aux trois rideaux.
 */
import { describe, it, expect } from 'vitest'
import fs from 'fs'
import path from 'path'
import { stripComments } from '@/test/stripComments'
import { inventaireEnveloppe, type FichierSource } from '@/test/statKeysEnveloppes'
import { FICHE_MOBILE_MIN_WIDTH, FICHE_PLACEMENT, FICHE_VISU_REGISTRY, ficheStatMobileMinWidth } from '@/lib/fiches/registry'
import { STATS_REGISTRY } from '@/lib/statsRegistry'

/** Racine `src/` — ce fichier vit dans `src/components/__tests__/`. */
const RACINE_SRC = path.join(__dirname, '..', '..')

const VALVE = /mobile-scroll-exempt:/
/** Le site de rendu unique de la fiche, chemin relatif à `src`. */
const CARTE_FICHE = 'components/fiche-taxon/sections/FichePromotedChartCard.tsx'
/** R2 — l'inventaire DÉCLARÉ des importeurs. Trois, après cette story (F8 : deux avant). */
const IMPORTEURS_ATTENDUS = [
  'components/ZoneDashboards.tsx',
  // ⚠️ Chemin RÉEL, relevé par ce rideau lors de sa première exécution : la story 28-2.2 (F8)
  // et 28-1.4 le citent tous deux « `ComparisonStatsGrid.tsx:19` », sans répertoire, ce qui se
  // lit naturellement comme `components/`. Il vit sous la route de comparaison.
  'app/territoire/[type]/[code]/comparaison/ComparisonStatsGrid.tsx',
  CARTE_FICHE,
].sort()

/** Un import de `MobileScrollContainer`, sous ses formes par défaut et nommée/aliasée. */
const MOTIF_IMPORT = /\bfrom\s+['"][^'"]*\/MobileScrollContainer['"]|\brequire\(\s*['"][^'"]*\/MobileScrollContainer['"]/

// ⛔ `test` EXCLU au même titre que `__tests__` — et ce n'est pas une commodité (relevé en
// revue adverse le 2026-09-06). `src/test/` porte l'OUTILLAGE des gardes, dont
// `statKeysEnveloppes.ts`, qui cite `<FichePromotedChartCard` en LITTÉRAL DE CHAÎNE. Sans cette
// exclusion, le parseur se lit lui-même et prend ses propres chaînes pour des sites de rendu :
// le marcheur nourrit la garde avec l'outil de la garde. La docstring de `statKeysEnveloppes`
// AFFIRMAIT déjà cette exclusion (« vit sous un répertoire que les marcheurs de gardes
// ignorent ») ; elle était fausse, et seule une coïncidence la rendait inoffensive.
function fichiersTs(dir: string, acc: string[] = []): string[] {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name)
    if (e.isDirectory()) {
      if (e.name === '__tests__' || e.name === 'test' || e.name === 'node_modules') continue
      fichiersTs(p, acc)
    } else if (/\.tsx?$/.test(e.name)) acc.push(p)
  }
  return acc
}

function sourcesSrc(): FichierSource[] {
  return fichiersTs(RACINE_SRC).map((f) => ({
    chemin: path.relative(RACINE_SRC, f).split(path.sep).join('/'),
    contenu: fs.readFileSync(f, 'utf8'),
  }))
}

// ─────────────────────────── R1 ───────────────────────────

/** Rend les motifs INTERDITS trouvés dans le corps de la carte de fiche (formes pures). */
export function fautesResolveur(carte: FichierSource | undefined): string[] {
  if (!carte) return ['fichier introuvable']
  const code = stripComments(carte.contenu)
  const out: string[] = []
  if (!/\bficheStatMobileMinWidth\s*\(/.test(code)) {
    out.push('appel manquant à `ficheStatMobileMinWidth(`')
  }
  const brutes = carte.contenu.split('\n')
  code.split('\n').forEach((l, i) => {
    if (VALVE.test(brutes[i] ?? '')) return
    if (/\bSTATS_REGISTRY\b/.test(l)) out.push(`${carte.chemin}:${i + 1} — lit \`STATS_REGISTRY\``)
    if (/\.mobileMinWidth\b/.test(l)) out.push(`${carte.chemin}:${i + 1} — lit \`.mobileMinWidth\``)
  })
  return out
}

// ─────────────────────────── R2 ───────────────────────────

/** Les fichiers de `src/**` (hors `__tests__`) qui importent le conteneur. */
export function importeurs(fichiers: readonly FichierSource[]): string[] {
  const out: string[] = []
  for (const f of fichiers) {
    const brutes = f.contenu.split('\n')
    const trouve = stripComments(f.contenu)
      .split('\n')
      .some((l, i) => !VALVE.test(brutes[i] ?? '') && MOTIF_IMPORT.test(l))
    if (trouve) out.push(f.chemin)
  }
  return out.sort()
}

// ─────────────────────────── Périmètre G6 ───────────────────────────

/**
 * L'ensemble GARDÉ par G6 — recopie **structurelle** de `graphiquesDeFiche()` de 28-2.1.
 * ⚠️ Le test « les deux ensembles coïncident » ci-dessous confronte cette recopie à la garde
 * d'origine par son OBSERVABLE (`Object.hasOwn(FICHE_MOBILE_MIN_WIDTH, k) || palier hérité`) :
 * une divergence des deux définitions rougirait ici plutôt que de se taire.
 */
function ensembleGardeParG6(): string[] {
  const parCle = new Map(STATS_REGISTRY.map((s) => [s.key, s]))
  const promues = Object.keys(FICHE_PLACEMENT).filter((k) => parCle.get(k)?.kind === 'chart')
  const natifs = FICHE_VISU_REGISTRY.filter((e) => e.kind === 'chart').map((e) => e.key)
  return [...new Set([...promues, ...natifs])].sort()
}

describe('28-2.2 / AC5 — R1 : la valeur vient du RÉSOLVEUR, et de lui seul (D1)', () => {
  it('`FichePromotedChartCard` appelle `ficheStatMobileMinWidth` et ne lit AUCUN registre territoire', () => {
    const carte = sourcesSrc().find((f) => f.chemin === CARTE_FICHE)
    const fautes = fautesResolveur(carte)
    expect(
      fautes,
      `Le site de rendu de la fiche doit lire le RÉSOLVEUR :\n  ${fautes.join('\n  ')}\n` +
        '→ `<MobileScrollContainer minWidth={ficheStatMobileMinWidth(statKey)}>`, jamais\n' +
        '  `STATS_REGISTRY.find((s) => s.key === statKey)?.mobileMinWidth`.\n' +
        '→ Le second est CORRECT côté territoire (ZoneDashboards, ComparisonStatsGrid rendent\n' +
        '  des entrées de STATS_REGISTRY) et FAUX ici : il rend `undefined` pour les 10 clés de\n' +
        '  `FICHE_MOBILE_MIN_WIDTH`, en silence.',
    ).toEqual([])
  })
})

describe('28-2.2 / AC5 — R2 : G11, trois importeurs exactement, aucun sous `embed/**` (D6)', () => {
  it("l'inventaire des importeurs de `MobileScrollContainer` est EXACTEMENT celui déclaré", () => {
    const trouves = importeurs(sourcesSrc())
    expect(
      trouves,
      `L'inventaire des importeurs de \`MobileScrollContainer\` a changé :\n` +
        `  attendus : ${IMPORTEURS_ATTENDUS.join(', ')}\n` +
        `  trouvés  : ${trouves.join(', ')}\n` +
        `→ égalité STRICTE, jamais « au plus 3 » : un seuil mou laisse passer les régressions\n` +
        `  compensées (un importeur retiré, un autre ajouté).\n` +
        `→ ce n'est pas un interdit, c'est une DÉCLARATION : un quatrième call-site est\n` +
        `  légitime, il doit seulement s'inscrire ici, sciemment. Cas de bord : valve\n` +
        `  \`mobile-scroll-exempt: <raison>\` sur la ligne.`,
    ).toEqual(IMPORTEURS_ATTENDUS)
  })

  it('AC11 — aucun importeur ne vit sous `src/app/embed/**` (AC négatif)', () => {
    const embed = importeurs(sourcesSrc()).filter((c) => c.startsWith('app/embed/'))
    expect(
      embed,
      `\`/embed/**\` est HORS doctrine mobile :\n  ${embed.join('\n  ')}\n` +
        '→ un plancher de 700 px dans une iframe de 400 px fabriquerait un défilement que\n' +
        "  l'intégrateur n'a pas demandé, sur une largeur qui est SA décision.",
    ).toEqual([])
  })
})

describe('28-2.2 / AC5 — R3 : le dénominateur est FACTUEL (D5, ferme 28-2.1-B)', () => {
  const inventaire = inventaireEnveloppe(sourcesSrc())

  it('aucun `statKey` DYNAMIQUE : le dénominateur reste lisible sur disque', () => {
    const lignes = inventaire.dynamiques.map((d) => `${d.chemin}:${d.ligne} — ${d.expression}`)
    expect(
      lignes,
      `Un \`statKey\` non littéral rend son site INVISIBLE au dénominateur :\n  ${lignes.join('\n  ')}\n` +
        '→ la carte disparaît de R3, qui reste vert en ne prouvant plus rien sur elle. Rien ne\n' +
        "  casse, rien ne se voit — c'est la classe d'échec muet que ce fichier existe pour tuer.\n" +
        '→ soit écrire la clé en littéral, soit élargir R3 pour couvrir la forme dynamique,\n' +
        "  sciemment. Pas de troisième voie silencieuse.",
    ).toEqual([])
  })

  it('tout ce qui est ENVELOPPÉ est GARDÉ par G6 (inclusion, pas égalité)', () => {
    const garde = new Set(ensembleGardeParG6())
    const orphelines = inventaire.cles.filter((k) => !garde.has(k))
    expect(
      orphelines,
      `Ces clés sont enveloppées par \`MobileScrollContainer\` sans être gardées par G6 :\n` +
        `  ${orphelines.join('\n  ')}\n` +
        "→ G6 ne peut donc pas exiger qu'elles déclarent un plancher (ou un `'fluide'`), et\n" +
        '  leur oubli serait muet : le graphique se comprime sur le téléphone de quelqu’un\n' +
        '  qui ne le dira jamais.\n' +
        "→ remède : la clé doit être un `kind:'chart'` d'un des deux registres, ou G6 doit\n" +
        '  être élargi pour la couvrir.',
    ).toEqual([])
  })

  it('toute clé enveloppée résout un plancher OU un `fluide` DÉCLARÉ, jamais un silence', () => {
    // ⚠️ Le prédicat ne peut pas être `ficheStatMobileMinWidth(k) !== undefined` : `'fluide'`
    // résout `undefined` **par décision**, et c'est une réponse recevable. Ce qui ne l'est pas,
    // c'est `undefined` par ABSENCE — d'où le test de déclaration explicite.
    const muettes = inventaire.cles.filter(
      (k) => !Object.hasOwn(FICHE_MOBILE_MIN_WIDTH, k) && ficheStatMobileMinWidth(k) === undefined,
    )
    expect(
      muettes,
      `Ces clés sont ENVELOPPÉES et ne déclarent RIEN :\n  ${muettes.join('\n  ')}\n` +
        "→ ni palier dans `FICHE_MOBILE_MIN_WIDTH`, ni `'fluide'`, ni héritage territoire.\n" +
        "→ `'fluide'` n'est pas « je n'ai pas décidé » : c'est l'affirmation testable « ce\n" +
        '  graphique reste lisible à 358 px ». G6 refuse l’ABSENCE, jamais la valeur.',
    ).toEqual([])
  })

  it("témoin de périmètre : le marcheur voit des fichiers ET les vrais sites de rendu", () => {
    // Sans ce témoin, un marcheur qui ne parcourt rien rend les trois rideaux verts à vide.
    const src = sourcesSrc()
    expect(src.length, 'le marcheur doit voir des fichiers de src/**').toBeGreaterThan(100)
    expect(
      inventaire.sites.length,
      'la garde doit VOIR les sites de rendu réels, sinon elle scanne à côté',
    ).toBeGreaterThanOrEqual(20)
    const fichiers = [...new Set(inventaire.sites.map((s) => s.chemin))].sort()
    expect(fichiers).toEqual([
      'components/fiche-taxon/FicheCrossFilterBinding.tsx',
      'components/fiche-taxon/FicheCrossFilterBindingBase.tsx',
      'components/fiche-taxon/FicheTaxonCrossFilterBinding.tsx',
    ])
  })

  it('F1 — 29 sites, 27 clés distinctes (le fait sur lequel D5 repose)', () => {
    expect(inventaire.sites.length, 'sites de rendu').toBe(29)
    expect(inventaire.cles.length, 'clés distinctes').toBe(27)
  })
})

describe('28-2.2 / AC5 — anti-tautologie : R1 mord, et seulement où il faut', () => {
  const carteSaine: FichierSource = {
    chemin: CARTE_FICHE,
    contenu: '<MobileScrollContainer minWidth={ficheStatMobileMinWidth(statKey)}>\n',
  }

  it('la forme correcte ne mord pas', () => {
    expect(fautesResolveur(carteSaine)).toEqual([])
  })

  it.each([
    ['<MobileScrollContainer minWidth={STATS_REGISTRY.find((s) => s.key === statKey)?.mobileMinWidth}>', 'la faute exacte de D1'],
    ['const m = STATS_REGISTRY.find((s) => s.key === statKey)\n<MobileScrollContainer minWidth={ficheStatMobileMinWidth(statKey)}>', 'le registre importé « pour autre chose »'],
    ['<MobileScrollContainer minWidth={stat.mobileMinWidth}>', "le copier-coller du territoire (`.mobileMinWidth` nu)"],
  ])('mord sur : %s (%s)', (contenu) => {
    expect(fautesResolveur({ chemin: CARTE_FICHE, contenu }).length).toBeGreaterThan(0)
  })

  it("mord sur l'ABSENCE de l'appel au résolveur (le cas où quelqu'un décâble tout)", () => {
    const sans = { chemin: CARTE_FICHE, contenu: '<div>{children}</div>\n' }
    expect(fautesResolveur(sans)).toEqual(['appel manquant à `ficheStatMobileMinWidth(`'])
  })

  it('une faute CITÉE EN COMMENTAIRE ne compte pas', () => {
    // Le contre-exemple existe pour de bon : la docstring de la carte cite la forme fautive
    // mot pour mot, pour dire pourquoi elle ne s'écrit plus ainsi.
    const cite: FichierSource = {
      chemin: CARTE_FICHE,
      contenu:
        '/* ⛔ jamais `STATS_REGISTRY.find((s) => s.key === statKey)?.mobileMinWidth` */\n' +
        '// ni `stat.mobileMinWidth`\n' +
        '<MobileScrollContainer minWidth={ficheStatMobileMinWidth(statKey)}>\n',
    }
    expect(fautesResolveur(cite)).toEqual([])
  })

  it('la valve libère UNE ligne, et elle seule', () => {
    const avec: FichierSource = {
      chemin: CARTE_FICHE,
      contenu:
        'const x = STATS_REGISTRY.length // mobile-scroll-exempt: raison\n' +
        'const y = STATS_REGISTRY.length\n' +
        '<MobileScrollContainer minWidth={ficheStatMobileMinWidth(statKey)}>\n',
    }
    expect(fautesResolveur(avec)).toEqual([`${CARTE_FICHE}:2 — lit \`STATS_REGISTRY\``])
  })
})

describe('28-2.2 / AC5 — anti-tautologie : R2 mord, et seulement où il faut', () => {
  it.each([
    ["import MobileScrollContainer from '@/components/MobileScrollContainer'", true, 'import par défaut, chemin alias'],
    ["import MobileScrollContainer from './MobileScrollContainer'", true, 'chemin relatif'],
    ["import MSC from '../MobileScrollContainer'", true, 'ALIAS : un renommage ne doit pas rouvrir la porte'],
    ["const M = require('@/components/MobileScrollContainer')", true, 'require'],
    ["import MobileScrollBar from '@/components/MobileScrollBar'", false, 'un AUTRE composant au nom voisin'],
    ["import { useSyncScroll } from '@/hooks/useSyncScroll'", false, 'le hook du syncGroup, pas le conteneur'],
    ['// import MobileScrollContainer from "@/components/MobileScrollContainer"', false, 'cité en commentaire'],
  ])('%s ⇒ importeur=%s (%s)', (ligne, attendu) => {
    expect(importeurs([{ chemin: 'x.tsx', contenu: `${ligne}\n` }]).length > 0).toBe(attendu)
  })

  it('la valve libère la ligne', () => {
    const avec = "import MSC from '@/components/MobileScrollContainer' // mobile-scroll-exempt: raison\n"
    expect(importeurs([{ chemin: 'x.tsx', contenu: avec }])).toEqual([])
  })
})

describe('28-2.2 / AC5 — anti-tautologie : R3 mord, et seulement où il faut', () => {
  it('extrait les trois formes littérales, et compte les doublons comme deux SITES', () => {
    const inv = inventaireEnveloppe([
      { chemin: 'a.tsx', contenu: '<FichePromotedChartCard statKey="phenologie" title="x">\n' },
      { chemin: 'b.tsx', contenu: "<FichePromotedChartCard statKey='groupes'>\n" },
      { chemin: 'c.tsx', contenu: "<FichePromotedChartCard statKey={'phenologie'}>\n" },
    ])
    expect(inv.sites.length).toBe(3)
    expect(inv.cles).toEqual(['groupes', 'phenologie'])
    expect(inv.dynamiques).toEqual([])
  })

  it('mord sur la forme COUPÉE PAR LE FORMATEUR (balise et `statKey` sur deux lignes)', () => {
    // C'est le format que Prettier produit dès que la balise porte trois attributs — et c'est
    // le format MAJORITAIRE aux 29 sites réels.
    const src = '      <FichePromotedChartCard\n        statKey="calendarObs"\n        title="x"\n      >\n'
    expect(inventaireEnveloppe([{ chemin: 'a.tsx', contenu: src }]).cles).toEqual(['calendarObs'])
  })

  it('NOMME un `statKey` dynamique au lieu de le laisser disparaître', () => {
    const inv = inventaireEnveloppe([{ chemin: 'a.tsx', contenu: '<FichePromotedChartCard statKey={cle}>\n' }])
    expect(inv.cles).toEqual([])
    expect(inv.dynamiques).toHaveLength(1)
    expect(inv.dynamiques[0].expression).toContain('statKey={cle}')
  })

  it("une balise CITÉE EN COMMENTAIRE ne compte pas", () => {
    const cites: FichierSource[] = [
      { chemin: 'a.tsx', contenu: '/**\n * Exemple : `<FichePromotedChartCard statKey="phenologie">`\n */\n' },
      { chemin: 'b.tsx', contenu: '// <FichePromotedChartCard statKey="groupes">\n' },
    ]
    expect(inventaireEnveloppe(cites).sites).toEqual([])
  })

  it("un identifiant PLUS LONG n'est pas notre balise", () => {
    const src = '<FichePromotedChartCardBis statKey="phenologie">\n'
    expect(inventaireEnveloppe([{ chemin: 'a.tsx', contenu: src }]).sites).toEqual([])
  })

  it("un `>` DANS une accolade ne ferme pas la balise (le `statKey` reste vu)", () => {
    const src = '<FichePromotedChartCard partialYear={a > b} statKey="phenologie">\n'
    expect(inventaireEnveloppe([{ chemin: 'a.tsx', contenu: src }]).cles).toEqual(['phenologie'])
  })

  it("ne confond pas le `statKey` d'une balise VOISINE déjà refermée", () => {
    const src = '<FichePromotedChartCard statKey="phenologie" />\n<FicheChipBadge statKey="groupes" />\n'
    expect(inventaireEnveloppe([{ chemin: 'a.tsx', contenu: src }]).cles).toEqual(['phenologie'])
  })

  // ⛔ Les trois cas suivants ferment des trous MESURÉS en revue adverse le 2026-09-06. Chacun
  // faisait disparaître un site par une porte que le fichier ne connaissait pas, et le seul
  // filet était une égalité dure (`toBe(29)`) dont le message accuse « quelqu'un a ajouté ou
  // retiré une carte » : le remède naturel aurait été de mettre le compteur à jour.

  it("un `>` DANS UNE CHAÎNE d'attribut ne ferme pas la balise (le site ne disparaît pas)", () => {
    // `stripComments` CONSERVE le contenu des chaînes — c'est son contrat. Sans suivi de l'état
    // de chaîne, la balise se fermait sur ce `>`, le `statKey` sortait du texte, et le site
    // n'atterrissait NI dans `sites` NI dans `dynamiques` : une troisième porte, muette.
    const src = '<FichePromotedChartCard title="a > b" statKey="phenologie">\n'
    const inv = inventaireEnveloppe([{ chemin: 'a.tsx', contenu: src }])
    expect(inv.cles, 'le site doit rester compté').toEqual(['phenologie'])
    expect(inv.dynamiques).toEqual([])
  })

  it("une accolade FERMANTE ORPHELINE ne fait pas avaler le fichier (pas de vol du voisin)", () => {
    // La profondeur devenait NÉGATIVE, `depth === 0` n'était plus jamais vrai, la balise
    // courait jusqu'à EOF et s'attribuait le `statKey` du composant SUIVANT.
    // ⚠️ Le `}` est ici HORS chaîne, à dessein : dans une chaîne il serait déjà neutralisé par
    // le suivi d'état ci-dessus, et ce témoin serait vert SANS le plancher qu'il doit garder
    // (mesuré — la première rédaction de ce test avait exactement ce défaut).
    // ⚠️ Un tel source ne compile pas ; le cas réel qu'il représente est une désynchronisation
    // de `stripComments` sur son angle mort documenté (regex littérale à double slash échappé),
    // qui laisse des accolades non appariées derrière elle.
    const src = '<FichePromotedChartCard } statKey="phenologie">\n<FicheChipBadge statKey="groupes" />\n'
    expect(inventaireEnveloppe([{ chemin: 'a.tsx', contenu: src }]).cles).toEqual(['phenologie'])
  })

  it('une balise JAMAIS REFERMÉE est NOMMÉE, et les suivantes restent vues', () => {
    // Avant : `slice` jusqu'à EOF ⇒ la clé du voisin volée, et tous les sites suivants perdus.
    const src = '<FichePromotedChartCard\n  overlay={<X/>\n\n<FichePromotedChartCard statKey="groupes">\n'
    const inv = inventaireEnveloppe([{ chemin: 'a.tsx', contenu: src }])
    expect(inv.dynamiques, 'la balise ouverte doit être remontée, pas ignorée').toHaveLength(1)
    expect(inv.dynamiques[0].expression).toContain('jamais refermée')
    expect(inv.cles, 'la balise SUIVANTE reste vue').toEqual(['groupes'])
  })

  it("le numéro d'un `statKey` dynamique désigne l'expression, pas l'ouverture de balise", () => {
    const src = 'x\n<FichePromotedChartCard\n  title="t"\n  statKey={cle}\n>\n'
    const inv = inventaireEnveloppe([{ chemin: 'a.tsx', contenu: src }])
    expect(inv.dynamiques[0].ligne, '`statKey={cle}` est en ligne 4').toBe(4)
  })

  it('le numéro de ligne rapporté est juste (stripComments préserve les sauts)', () => {
    const src = '// entete\n/* bloc\n   suite */\n<FichePromotedChartCard statKey="phenologie">\n'
    expect(inventaireEnveloppe([{ chemin: 'a.tsx', contenu: src }]).sites[0].ligne).toBe(4)
  })

  it('témoin du rideau « clé orpheline » : une clé inconnue serait bien signalée', () => {
    // ⚠️ Sans ce cas, le rideau d'inclusion serait vert le jour de sa naissance et faux :
    // rien ne prouverait qu'il sait dire NON.
    const garde = new Set(ensembleGardeParG6())
    const inv = inventaireEnveloppe([{ chemin: 'a.tsx', contenu: '<FichePromotedChartCard statKey="cle.inventee">\n' }])
    expect(inv.cles.filter((k) => !garde.has(k))).toEqual(['cle.inventee'])
  })
})
