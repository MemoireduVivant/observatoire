// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Générateur du module des noms français (story `backlog-noms-fr-1`, D1-2).
 *
 *   npm run noms-fr:generer
 *
 * Lit `src/lib/nomsFr/noms-fr.tsv`, la seule source des noms français de taxons, et écrit
 * `src/lib/nomsFr/nomsFr.genere.ts`. Le test `nomsFrGenere.test.ts` rejoue ce générateur en
 * mémoire : un TSV modifié sans régénération, ou un module retouché à la main, le fait rougir.
 *
 * Refus (D1-4) : un `(rang, lb_nom)` ou un `cd_ref` d'espèce en double ; un même `lb_nom` avec
 * deux noms français sur deux rangs (l'aplati `TAXON_LABELS_FR` deviendrait ambigu) ; un nom
 * identique au latin hors seed historique (D-N9) ; des lignes hors d'ordre. Le message désigne
 * la ligne du TSV : il doit servir à qui corrige la liste sans lire le code.
 *
 * Alias : la colonne finale `alias` porte, séparés par `|`, les noms qu'un rang supra garde
 * cherchables sans les afficher (le nom savant que le nom d'usage remplace : « Passériformes »
 * pour Passereaux). Refusés : vide entre deux `|`, identique au nom ou au latin, en double, ou
 * posé sur une espèce (ses noms TaxRef secondaires le sont déjà).
 */
import fs from 'fs'
import path from 'path'

export const RANGS_NOMS_FR = ['regne', 'phylum', 'classe', 'ordre', 'famille', 'espece'] as const
type RangNomsFr = (typeof RANGS_NOMS_FR)[number]
type RangSupra = Exclude<RangNomsFr, 'espece'>

/** `seed-2026-06-23` : l'existant ; `taxref-relu`, `inat-relu` : brouillon TaxRef ou iNaturalist validé ; `editorial` : saisie d'un relecteur. */
export const SOURCES_NOMS_FR = ['seed-2026-06-23', 'taxref-relu', 'inat-relu', 'editorial'] as const

const ENTETE = 'cd_ref\trang\tlb_nom\tnom_fr\tsource\talias'
const SOURCE_HISTORIQUE = 'seed-2026-06-23'

export interface NomsFrLus {
  supra: Record<RangSupra, Record<string, string>>
  especes: Record<number, string>
  /** Alias cherchables des rangs supra, même clé `(rang, lb_nom)` ; seuls les taxons qui en ont. */
  alias: Record<RangSupra, Record<string, string[]>>
}

export function lireNomsFr(tsv: string): NomsFrLus {
  const lignes = tsv.replace(/\r\n/g, '\n').split('\n')
  if (lignes[0] !== ENTETE) {
    throw new Error(`noms-fr.tsv : en-tête attendu « ${ENTETE.replace(/\t/g, ' ⇥ ')} », lu « ${lignes[0]} »`)
  }
  const supra = { regne: {}, phylum: {}, classe: {}, ordre: {}, famille: {} } as NomsFrLus['supra']
  const especes: Record<number, string> = {}
  const alias = { regne: {}, phylum: {}, classe: {}, ordre: {}, famille: {} } as NomsFrLus['alias']
  const nomParLatin = new Map<string, { fr: string; ligne: number }>()
  let precedente: { rang: number; lbNom: string } | null = null

  lignes.slice(1).forEach((brute, i) => {
    const n = i + 2
    if (brute.trim() === '') return
    const echec = (raison: string) => {
      throw new Error(`noms-fr.tsv, ligne ${n} : ${raison}\n  « ${brute.replace(/\t/g, ' ⇥ ')} »`)
    }
    const cols = brute.split('\t')
    // La colonne `alias`, la dernière, peut manquer : un tableur retire les tabulations finales.
    if (cols.length !== 5 && cols.length !== 6) echec(`6 colonnes attendues, ${cols.length} lues`)
    const [cdRefBrut, rang, lbNom, nomFrBrut, source, aliasBrut = ''] = cols.map((c) => c.trim())
    const nomFr = nomFrBrut
    if (!(RANGS_NOMS_FR as readonly string[]).includes(rang)) echec(`rang « ${rang} » inconnu (${RANGS_NOMS_FR.join(', ')})`)
    if (!(SOURCES_NOMS_FR as readonly string[]).includes(source)) echec(`source « ${source} » inconnue (${SOURCES_NOMS_FR.join(', ')})`)
    if (lbNom === '') echec('lb_nom vide')
    if (nomFr === '') echec('nom_fr vide')
    if (lbNom === '__proto__' || lbNom === 'constructor' || lbNom === 'prototype') echec(`lb_nom « ${lbNom} » réservé`)
    if (nomFr === lbNom && source !== SOURCE_HISTORIQUE) echec('nom français identique au latin : ce n’est pas un nom français (D-N9)')
    if (cdRefBrut !== '' && !/^[1-9]\d*$/.test(cdRefBrut)) echec(`cd_ref « ${cdRefBrut} » n’est pas un entier positif`)

    const position = { rang: RANGS_NOMS_FR.indexOf(rang as RangNomsFr), lbNom }
    if (precedente && (position.rang < precedente.rang || (position.rang === precedente.rang && lbNom < precedente.lbNom))) {
      echec('hors d’ordre : les lignes se trient par rang (règne → espèce), puis par lb_nom')
    }
    precedente = position

    const aliasLigne = aliasBrut === '' ? [] : aliasBrut.split('|').map((a) => a.trim())
    const vus = new Set<string>()
    for (const a of aliasLigne) {
      if (a === '') echec('alias vide entre deux « | »')
      if (a.toLowerCase() === nomFr.toLowerCase()) echec(`alias « ${a} » identique au nom français`)
      if (a.toLowerCase() === lbNom.toLowerCase()) echec(`alias « ${a} » identique au latin`)
      if (vus.has(a.toLowerCase())) echec(`alias « ${a} » en double`)
      vus.add(a.toLowerCase())
    }

    if (rang === 'espece') {
      if (aliasLigne.length) echec('alias posé sur une espèce : ses noms TaxRef secondaires sont déjà cherchables')
      if (cdRefBrut === '') echec('une espèce se désigne par son cd_ref')
      const cdRef = Number(cdRefBrut)
      if (Object.hasOwn(especes, cdRef)) echec(`cd_ref ${cdRef} en double`)
      especes[cdRef] = nomFr
      return
    }
    const table = supra[rang as RangSupra]
    if (Object.hasOwn(table, lbNom)) echec(`(${rang}, ${lbNom}) en double`)
    const deja = nomParLatin.get(lbNom)
    if (deja && deja.fr !== nomFr) {
      echec(`« ${lbNom} » porte déjà « ${deja.fr} » ligne ${deja.ligne} : deux noms pour un latin rendraient TAXON_LABELS_FR ambigu`)
    }
    nomParLatin.set(lbNom, { fr: nomFr, ligne: n })
    table[lbNom] = nomFr
    if (aliasLigne.length) alias[rang as RangSupra][lbNom] = aliasLigne
  })
  return { supra, especes, alias }
}

const litteral = (s: string) => JSON.stringify(s)

/** Le texte exact de `nomsFr.genere.ts` : une entrée par ligne, pour des diffs relisibles. */
export function genererModuleNomsFr(tsv: string): string {
  const { supra, especes, alias } = lireNomsFr(tsv)
  const blocsDe = <T>(table: Record<RangSupra, Record<string, T>>, valeur: (v: T) => string) =>
    (Object.keys(table) as RangSupra[]).map((rang) => {
      const entrees = Object.entries(table[rang]).map(([latin, v]) => `    ${litteral(latin)}: ${valeur(v)},`)
      return `  ${rang}: {\n${entrees.join('\n')}${entrees.length ? '\n' : ''}  },`
    })
  const blocs = blocsDe(supra, litteral)
  const blocsAlias = blocsDe(alias, (as) => `[${as.map(litteral).join(', ')}]`)
  const surcharges = Object.entries(especes).map(([cdRef, fr]) => `  ${cdRef}: ${litteral(fr)},`)
  return [
    '// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)',
    '// SPDX-License-Identifier: AGPL-3.0-only',
    '',
    '// Fichier généré par scripts/noms-fr/generer.ts, ne pas modifier.',
    '// Source : src/lib/nomsFr/noms-fr.tsv. Régénérer : npm run noms-fr:generer',
    '',
    "import type { TaxonRangSupra } from '@/lib/taxonRang'",
    '',
    '/** Noms français des rangs supra, clé d’exécution `(rang, lb_nom)` (D-N8). */',
    'export const NOMS_FR_SUPRA: Record<TaxonRangSupra, Record<string, string>> = {',
    ...blocs,
    '}',
    '',
    '/** Alias cherchables des rangs supra, jamais affichés (le nom savant que le nom d’usage remplace). */',
    'export const ALIAS_FR_SUPRA: Record<TaxonRangSupra, Record<string, readonly string[]>> = {',
    ...blocsAlias,
    '}',
    '',
    '/** Surcharges éditoriales du nom d’une espèce, clé `cd_ref` (D-N4). */',
    'export const SURCHARGES_ESPECES_FR: Record<number, string> = {',
    ...surcharges,
    '}',
    '',
  ].join('\n')
}

function main() {
  const dossier = path.join(__dirname, '..', '..', 'src', 'lib', 'nomsFr')
  const tsv = fs.readFileSync(path.join(dossier, 'noms-fr.tsv'), 'utf8')
  const sortie = path.join(dossier, 'nomsFr.genere.ts')
  fs.writeFileSync(sortie, genererModuleNomsFr(tsv))
  const { supra, especes, alias } = lireNomsFr(tsv)
  const compter = (tables: Record<string, Record<string, unknown>>) => Object.values(tables).reduce((n, t) => n + Object.keys(t).length, 0)
  console.log(
    `${path.relative(process.cwd(), sortie)} : ${compter(supra)} noms supra (${compter(alias)} avec alias), ${Object.keys(especes).length} surcharges d’espèces.`,
  )
}

if (process.argv[1] && /noms-fr[\\/]generer\.ts$/.test(process.argv[1])) main()
