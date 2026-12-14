// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story `backlog-visites-3-ancres` (D3-4, AC1) : **garde statique des ancres de visite**.
 *
 * ## Ce qu'elle empêche, et pourquoi elle est STATIQUE
 *
 * Une visite désigne un élément par son attribut `data-tour`. Le jour où un composant perd
 * l'attribut (refonte, renommage, copier-coller d'un autre bouton), rien ne casse à l'écran ni
 * dans la suite : la visite, elle, cherche l'ancre huit secondes, affiche « élément introuvable »
 * et le visiteur du stand décroche. Aucun test de rendu ne le voit, parce que les visites ne sont
 * jouées qu'au navigateur. La seule garde qui morde sur un composant NEUF est statique.
 *
 * Trois questions :
 *
 * - (a) chaque ancre du catalogue est posée quelque part dans `src/**` hors tests, comme valeur
 *   d'un `data-tour=` ou d'une prop `dataTour=` ; une ancre répétée l'est avec sa clé ;
 * - (b) aucun `data-tour` de `src/**` ne porte une valeur hors catalogue (une ancre posée à la
 *   main et jamais référencée, ou une faute de frappe qui passe le compilateur, l'attribut DOM
 *   n'étant pas typé) ;
 * - (c) chaque ancre citée par le contenu des visites est au catalogue, et une ancre répétée y
 *   arrive avec sa `cle` (sans elle, l'orchestrateur viserait la première carte venue).
 *
 * ⚠️ Commentaires blanchis par le module PARTAGÉ `stripComments` : une garde qui tirerait sur la
 * documentation pousserait à la retirer. Les `__tests__/` sont hors scan : les tests posent les
 * ancres `visite-test-*` eux-mêmes.
 */
import { describe, it, expect } from 'vitest'
import fs from 'fs'
import path from 'path'
import { stripComments } from '../../test/stripComments'
import { ANCRES_VISITE, ANCRES_VISITE_A_CLE, PREFIXE_ANCRE_TEST } from '../visites/ancres'
import { CHARGEURS_VISITES } from '@/content/visites'
import type { Etape } from '../visites/types'

const SRC = path.join(__dirname, '..', '..')
const CATALOGUE = new Set<string>(ANCRES_VISITE)
const A_CLE = new Set<string>(ANCRES_VISITE_A_CLE)

/** Valve bornée à la LIGNE suivante, raison obligatoire. */
const VALVE = /visite-ancre-exempt\s*:\s*\S/

/**
 * Un `data-tour=` ou `dataTour=` suivi d'une valeur : littéral entre guillemets ou expression.
 * Précédé d'un blanc ou en début de ligne, comme un attribut JSX : un sélecteur CSS
 * (`[data-tour="…"]`, celui de `selecteurAncre`) n'est pas une pose.
 */
const MOTIF_POSE = /(?<=^|\s)(?:data-tour|dataTour)=(?:"([^"]*)"|'([^']*)'|\{([^}\n]*)\})/g
/**
 * Dans une expression, les littéraux qui en sont une VALEUR : en tête, ou après `?`, `:`, `&&`,
 * `||`. Le littéral d'une condition (`statKey === 'phenologie' ? …`) n'est pas une ancre.
 */
const MOTIF_VALEUR_EXPRESSION = /(?:^|[?:]|&&|\|\|)\s*(['"`])([^'"`]+)\1/g
/** Une clé posée : `data-tour-cle=` ou `dataTourCle=`. */
const MOTIF_CLE = /\b(?:data-tour-cle|dataTourCle)=/

function fichiersSource(dir: string, acc: string[] = []): string[] {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name)
    if (e.isDirectory()) {
      if (e.name === '__tests__' || e.name === '__fixtures__' || e.name === 'node_modules') continue
      fichiersSource(p, acc)
    } else if (/\.tsx?$/.test(e.name)) {
      acc.push(p)
    }
  }
  return acc
}

interface Pose {
  fichier: string
  ligne: number
  valeur: string
  aCle: boolean
}

/**
 * Les valeurs posées d'un fichier : chaque littéral de chaque `data-tour=` / `dataTour=`, avec la
 * ligne. Une expression (`{cond ? 'fiche.pheno' : undefined}`) livre ses littéraux ; un relais
 * (`{dataTour}`) n'en livre aucun. `aCle` : une clé est posée à côté de CETTE pose (la ligne
 * et les deux suivantes), pas ailleurs dans le fichier : deux ancres répétées d'un même fichier
 * ne se couvrent pas l'une l'autre.
 */
function posesDuFichier(fichier: string, contenu: string): { poses: Pose[]; valves: Set<number> } {
  const valves = new Set<number>()
  contenu.split('\n').forEach((brute, i) => {
    if (VALVE.test(brute)) valves.add(i + 2)
  })
  const code = stripComments(contenu)
  const poses: Pose[] = []
  const lignes = code.split('\n')
  lignes.forEach((texte, i) => {
    const aCle = MOTIF_CLE.test(lignes.slice(i, i + 3).join('\n'))
    for (const m of texte.matchAll(MOTIF_POSE)) {
      const litteraux = m[1] ?? m[2] ?? null
      const valeurs = litteraux !== null ? [litteraux] : [...(m[3] ?? '').matchAll(MOTIF_VALEUR_EXPRESSION)].map((x) => x[2])
      for (const valeur of valeurs) poses.push({ fichier, ligne: i + 1, valeur, aCle })
    }
  })
  return { poses, valves }
}

function toutesLesPoses(fichiers: Record<string, string>) {
  const poses: Pose[] = []
  const exemptees: Pose[] = []
  for (const [f, contenu] of Object.entries(fichiers)) {
    const r = posesDuFichier(f, contenu)
    for (const p of r.poses) (r.valves.has(p.ligne) ? exemptees : poses).push(p)
  }
  return { poses, exemptees }
}

/** (a) Les ancres du catalogue qu'aucun fichier ne pose, ou qu'il pose sans clé. */
function ancresNonPosees(fichiers: Record<string, string>): string[] {
  const { poses } = toutesLesPoses(fichiers)
  const fautes: string[] = []
  for (const ancre of ANCRES_VISITE) {
    if (ancre.startsWith(PREFIXE_ANCRE_TEST)) continue
    const sites = poses.filter((p) => p.valeur === ancre)
    if (sites.length === 0) fautes.push(`${ancre} : posée nulle part`)
    else if (A_CLE.has(ancre) && !sites.some((p) => p.aCle)) fautes.push(`${ancre} : posée sans data-tour-cle`)
  }
  return fautes
}

/** (b) Les valeurs posées hors catalogue. */
function posesHorsCatalogue(fichiers: Record<string, string>): string[] {
  return toutesLesPoses(fichiers)
    .poses.filter((p) => !CATALOGUE.has(p.valeur))
    .map((p) => `${p.fichier}:${p.ligne} → ${p.valeur}`)
}

function lireSrc(): Record<string, string> {
  const out: Record<string, string> = {}
  for (const f of fichiersSource(SRC)) out[path.relative(SRC, f)] = fs.readFileSync(f, 'utf8')
  return out
}

/**
 * (c) Les références d'ancre d'une étape : la bulle (absente d'une bulle centrée, story
 * `backlog-visites-6-v2-herpeto`), son équivalent `petit`, son attente, la liste qui la porte.
 */
function referencesDe(etape: Etape): { ancre: string; cle?: string; ou: string }[] {
  if (etape.forme !== 'bulle') return []
  const refs: { ancre: string; cle?: string; ou: string }[] = []
  if (etape.ancre !== undefined) refs.push({ ancre: etape.ancre, cle: etape.cle, ou: 'ancre' })
  if (etape.dansListe !== undefined) refs.push({ ancre: etape.dansListe, ou: 'dansListe' })
  if (etape.ancrePetit) refs.push({ ancre: etape.ancrePetit.ancre, cle: etape.ancrePetit.cle, ou: 'ancrePetit' })
  const a = etape.attente
  if ('ancre' in a) refs.push({ ancre: a.ancre, cle: a.cle, ou: 'attente' })
  return refs
}

function fautesDeContenu(etapes: readonly Etape[], origine: string): string[] {
  const fautes: string[] = []
  for (const e of etapes) {
    for (const r of referencesDe(e)) {
      const lieu = `${origine} · ${e.id} (${r.ou})`
      if (!CATALOGUE.has(r.ancre)) fautes.push(`${lieu} : ${r.ancre} hors catalogue`)
      else if (A_CLE.has(r.ancre) && r.cle === undefined) fautes.push(`${lieu} : ${r.ancre} est répétée, cle obligatoire`)
      else if (!A_CLE.has(r.ancre) && r.cle !== undefined) fautes.push(`${lieu} : ${r.ancre} n'est pas répétée, cle inutile`)
    }
  }
  return fautes
}

describe('backlog-visites-3-ancres · le catalogue', () => {
  it('ne porte aucun doublon', () => {
    expect(new Set(ANCRES_VISITE).size).toBe(ANCRES_VISITE.length)
  })

  it('les ancres répétées sont au catalogue', () => {
    for (const a of ANCRES_VISITE_A_CLE) expect(CATALOGUE.has(a)).toBe(true)
  })
})

describe('backlog-visites-3-ancres · AC1 · garde statique des poses', () => {
  const src = lireSrc()

  it('(a) chaque ancre du catalogue est posée dans `src/**`, avec sa clé si elle est répétée', () => {
    const fautes = ancresNonPosees(src)
    expect(
      fautes,
      `Une ancre du catalogue n'est plus posée : la visite qui la nomme affichera « élément ` +
        `introuvable » au stand, sans un test rouge ailleurs. Reposer \`data-tour="<ancre>"\` ` +
        `(ou la prop \`dataTour\`) sur l'élément, ou retirer l'ancre du catalogue ET du contenu :\n` +
        fautes.join('\n'),
    ).toEqual([])
  })

  it('(b) aucun `data-tour` de `src/**` ne porte une valeur hors catalogue', () => {
    const fautes = posesHorsCatalogue(src)
    expect(
      fautes,
      `Un \`data-tour\` hors catalogue n'est visé par aucune visite (ou l'est par une faute de ` +
        `frappe). L'ajouter à ANCRES_VISITE (src/lib/visites/ancres.ts), ou motiver la ligne avec ` +
        `\`visite-ancre-exempt: <raison>\` :\n` +
        fautes.join('\n'),
    ).toEqual([])
  })

  // ⛔ Anti-tautologie : la garde doit rougir sur le code nu et sur une ancre renommée.
  it('(a) rougit sur un fichier qui ne pose pas l’ancre', () => {
    const fautes = ancresNonPosees({ 'x.tsx': '<button data-tour="fiche.lien" />' })
    expect(fautes).toContain('fiche.kpi : posée nulle part')
    expect(fautes.some((f) => f.startsWith('fiche.lien'))).toBe(false)
  })

  it('(a) rougit sur une ancre renommée', () => {
    const fautes = ancresNonPosees({ 'x.tsx': '<button data-tour="fiche.lien-copie" />' })
    expect(fautes).toContain('fiche.lien : posée nulle part')
    expect(posesHorsCatalogue({ 'x.tsx': '<button data-tour="fiche.lien-copie" />' })).toEqual(['x.tsx:1 → fiche.lien-copie'])
  })

  it('(a) rougit sur une ancre répétée posée sans clé', () => {
    const fautes = ancresNonPosees({ 'x.tsx': '<a data-tour="especes.carte-fiche" />' })
    expect(fautes).toContain('especes.carte-fiche : posée sans data-tour-cle')
  })

  it('(a) la clé d\'une ancre ne couvre pas celle d\'une autre posée dans le même fichier', () => {
    const fichier = [
      '<button data-tour="especes.carte"',
      '  data-tour-cle={a} />',
      '<a data-tour="especes.carte-fiche" />',
    ].join('\n')
    const fautes = ancresNonPosees({ 'x.tsx': fichier })
    expect(fautes).toContain('especes.carte-fiche : posée sans data-tour-cle')
    expect(fautes).not.toContain('especes.carte : posée sans data-tour-cle')
  })

  it('(a) lit les trois formes de pose : littéral, prop, expression conditionnelle', () => {
    const fichiers = {
      'a.tsx': '<div data-tour="fiche.kpi" />',
      'b.tsx': '<CustomSelect dataTour="territoire.filtre-groupes" />',
      'c.tsx': "<div data-tour={statKey === 'phenologie' ? 'fiche.pheno' : undefined} />",
    }
    expect(posesHorsCatalogue(fichiers)).toEqual([])
    const fautes = ancresNonPosees(fichiers)
    for (const a of ['fiche.kpi', 'territoire.filtre-groupes', 'fiche.pheno']) {
      expect(fautes.some((f) => f.startsWith(`${a} :`))).toBe(false)
    }
  })

  // ⛔ Anti-faux-positif : la documentation et les relais ne comptent ni pour ni contre.
  it.each([
    ['un commentaire qui cite une pose', '// <div data-tour="fiche.kpi" />'],
    ['un bloc de doc qui cite une pose', '/**\n * <div data-tour="fiche.kpi" />\n */'],
    ['un relais de prop', '<button data-tour={dataTour} data-tour-cle={dataTourCle} />'],
    ['la clé seule', '<button data-tour-cle="pnr" />'],
    ['un sélecteur CSS', 'const base = `[data-tour="${echapper(ancre)}"]`'],
    ['un sélecteur de test', "document.querySelector('[data-tour=\"fiche.kpi\"]')"],
  ])('ne compte pas %s', (_l, contenu) => {
    expect(toutesLesPoses({ 'x.tsx': contenu }).poses).toEqual([])
  })

  it('la valve couvre la ligne suivante, et elle seule', () => {
    const contenu =
      '// visite-ancre-exempt: maquette de la page d’essai, jamais servie\n' +
      '<div data-tour="maquette.a" />\n' +
      '<div data-tour="maquette.b" />\n'
    expect(posesHorsCatalogue({ 'x.tsx': contenu })).toEqual(['x.tsx:3 → maquette.b'])
  })
})

describe('backlog-visites-3-ancres · AC1 (c) · le contenu des visites ne nomme que le catalogue', () => {
  it.each(Object.keys(CHARGEURS_VISITES))('instance `%s`', async (slug) => {
    const { default: visites } = await CHARGEURS_VISITES[slug]()
    const fautes = visites.parcours.flatMap((p) => fautesDeContenu(p.etapes, `${slug}/${p.id}`))
    expect(fautes).toEqual([])
  })

  it('rougit sur une ancre répétée sans clé, et sur une clé inutile', () => {
    const etapes: Etape[] = [
      { id: 'a', forme: 'bulle', ancre: 'especes.carte', action: 'x', attente: { type: 'jaiVu' } },
      { id: 'b', forme: 'bulle', ancre: 'fiche.kpi', cle: '1', action: 'x', attente: { type: 'jaiVu' } },
      {
        id: 'c',
        forme: 'bulle',
        ancre: 'fiche.kpi',
        action: 'x',
        attente: { type: 'clic', ancre: 'accueil.type-option' },
      },
    ]
    expect(fautesDeContenu(etapes, 't')).toEqual([
      't · a (ancre) : especes.carte est répétée, cle obligatoire',
      "t · b (ancre) : fiche.kpi n'est pas répétée, cle inutile",
      't · c (attente) : accueil.type-option est répétée, cle obligatoire',
    ])
  })
})
