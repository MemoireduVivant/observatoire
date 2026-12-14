// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Cliquet des commentaires de code : il compte, par zone, les lignes de commentaire qui racontent
 * l'histoire du code au lieu de dire ce qu'il fait, et il échoue si un compte monte.
 * La règle et la marche à suivre : docs/conventions/commentaires.md.
 *
 * Usage : npx tsx scripts/check-commentaires.ts (sortie 0, ou 1 si un compte dépasse son gel).
 */
import fs from 'fs'
import path from 'path'
import { stripComments } from '../src/test/stripComments'

export const ZONES = ['produit', 'tests', 'scripts'] as const
export type Zone = (typeof ZONES)[number]

export const COMPTEURS = ['TICKETS', 'CRITERES', 'DATES', 'PERSONNES', 'RECIT', 'PICTOGRAMMES', 'BLOCS_LONGS'] as const
export type Compteur = (typeof COMPTEURS)[number]
export type Comptes = Record<Compteur, number>

/** Volumes rapportés pour information : ils ne bloquent jamais. */
export type ComptesZone = Comptes & { FICHIERS: number; LIGNES: number; LIGNES_COMMENTAIRE: number }

/** Au-delà de ce nombre de lignes de texte, un bloc de commentaire est compté comme long. */
export const BLOC_MAX_LIGNES = 6

/**
 * Mots propres au dépôt de travail, ajoutés aux motifs ci-dessous (une expression par compteur) :
 * fichier facultatif, qui ne part pas avec le dépôt public. Illisible, le cliquet s'arrête.
 */
export const FICHIER_MOTS_PRIVES = 'scripts/check-commentaires.prive.json'

export function lireMotsPrives(racine: string): Partial<Record<Compteur, string>> {
  const chemin = path.join(racine, FICHIER_MOTS_PRIVES)
  if (!fs.existsSync(chemin)) return {}
  const brut = JSON.parse(fs.readFileSync(chemin, 'utf8')) as Record<string, unknown>
  for (const [cle, valeur] of Object.entries(brut)) {
    if (!(COMPTEURS as readonly string[]).includes(cle) || cle === 'BLOCS_LONGS' || typeof valeur !== 'string') {
      throw new Error(`${FICHIER_MOTS_PRIVES} : « ${cle} » doit être un compteur à motif, associé à une expression`)
    }
    try {
      new RegExp(valeur)
    } catch (e) {
      throw new Error(`${FICHIER_MOTS_PRIVES} : expression illisible pour « ${cle} » (${(e as Error).message})`)
    }
  }
  return brut as Partial<Record<Compteur, string>>
}

/** Le motif public d'un compteur, élargi des mots propres au dépôt de travail s'il y en a. */
export function avecMotsPrives(motif: RegExp, mots: string | undefined): RegExp {
  return mots ? new RegExp(`${motif.source}|${mots}`, motif.flags) : motif
}

const MOTS_PRIVES = lireMotsPrives(path.resolve(__dirname, '..'))

/** Ce qu'une ligne de commentaire ne doit pas contenir. Une ligne compte une fois par compteur. */
export const MOTIFS: Record<Exclude<Compteur, 'BLOCS_LONGS'>, RegExp> = {
  TICKETS: avecMotsPrives(/\bbacklog-[a-z0-9]|\bstor(?:y|ies)\b|\bepics?\b/i, MOTS_PRIVES.TICKETS),
  CRITERES: avecMotsPrives(/\bAC[- ]?\d+\b|\bD-[A-Z]{0,2}\d+\b|\bTask \d+\b/, MOTS_PRIVES.CRITERES),
  DATES: avecMotsPrives(/\b20\d{2}-\d{2}-\d{2}\b/, MOTS_PRIVES.DATES),
  // Les noms des personnes du projet sont dans le fichier facultatif ; ici, un motif qui ne voit rien.
  PERSONNES: avecMotsPrives(/(?!)/, MOTS_PRIVES.PERSONNES),
  RECIT: avecMotsPrives(/\brevues?\b|\breview\b/i, MOTS_PRIVES.RECIT),
  PICTOGRAMMES: avecMotsPrives(/[⛔⚠✅❌\u{1F534}\u{1F7E2}\u{1F7E0}\u{1F6A8}]/u, MOTS_PRIVES.PICTOGRAMMES),
}

/**
 * Gel : la valeur mesurée, jamais une cible. Un compte qui descend se regèle au plus bas dans le
 * même changement, sinon il offre une marge au suivant. Relever une constante demande d'écrire la
 * raison dans docs/conventions/commentaires.md.
 */
export const GEL: Record<Zone, Comptes> = {
  produit: { TICKETS: 8047, CRITERES: 3872, DATES: 771, PERSONNES: 0, RECIT: 550, PICTOGRAMMES: 5205, BLOCS_LONGS: 2620 },
  tests: { TICKETS: 5645, CRITERES: 4103, DATES: 1067, PERSONNES: 0, RECIT: 844, PICTOGRAMMES: 4245, BLOCS_LONGS: 1612 },
  scripts: { TICKETS: 801, CRITERES: 644, DATES: 350, PERSONNES: 6, RECIT: 107, PICTOGRAMMES: 1476, BLOCS_LONGS: 489 },
}

export type Langage = 'ts' | 'sql' | 'shell'

const LANGAGES: Record<string, Langage> = {
  '.ts': 'ts',
  '.tsx': 'ts',
  '.js': 'ts',
  '.jsx': 'ts',
  '.mjs': 'ts',
  '.cjs': 'ts',
  '.sql': 'sql',
  '.sh': 'shell',
  '.py': 'shell',
}

const RACINES = ['src', 'e2e', 'scripts']
const DOSSIERS_IGNORES = new Set(['node_modules', 'test-results', 'playwright-report', '__snapshots__'])

export function langageDe(chemin: string): Langage | null {
  return LANGAGES[path.extname(chemin)] ?? null
}

/** Zone d'un chemin relatif à la racine du dépôt (séparateurs POSIX), ou null hors périmètre. */
export function zoneDe(chemin: string): Zone | null {
  if (!langageDe(chemin)) return null
  const test =
    chemin.startsWith('e2e/') ||
    chemin.startsWith('src/test/') ||
    chemin.includes('__tests__/') ||
    /\.(test|spec)\.[cm]?[jt]sx?$/.test(chemin)
  if (test) return 'tests'
  if (chemin.startsWith('src/')) return 'produit'
  if (chemin.startsWith('scripts/')) return 'scripts'
  return null
}

export interface LigneCommentaire {
  /** Le commentaire de la ligne, marqueurs compris ; vide si la ligne n'en porte pas. */
  texte: string
  /** Vrai si la ligne ne porte que du commentaire. */
  seule: boolean
}

function commentairesTs(source: string): LigneCommentaire[] {
  const sansCommentaires = stripComments(source).split('\n')
  return source.split('\n').map((ligne, i) => {
    const code = sansCommentaires[i] ?? ''
    let texte = ''
    for (let j = 0; j < ligne.length; j++) texte += code[j] === ligne[j] ? ' ' : ligne[j]
    return { texte, seule: texte.trim() !== '' && code.trim() === '' }
  })
}

function commentairesParMarqueur(source: string, langage: 'sql' | 'shell'): LigneCommentaire[] {
  let dansBloc = false
  return source.split('\n').map((ligne) => {
    const debut = ligne.trimStart()
    let commentaire = false
    if (langage === 'shell') {
      commentaire = debut.startsWith('#') && !debut.startsWith('#!')
    } else {
      if (!dansBloc && debut.startsWith('/*')) dansBloc = true
      commentaire = dansBloc || debut.startsWith('--')
      if (dansBloc && ligne.includes('*/')) dansBloc = false
    }
    return { texte: commentaire ? ligne : '', seule: commentaire }
  })
}

export function extraireCommentaires(source: string, langage: Langage): LigneCommentaire[] {
  return langage === 'ts' ? commentairesTs(source) : commentairesParMarqueur(source, langage)
}

/** Le texte d'une ligne de commentaire, sans ses marqueurs d'ouverture et de fermeture. */
function contenu(texte: string): string {
  return texte
    .replace(/^\s*(\/\/+|\/\*+|\*+\/|\*+|--+|#+)/, '')
    .replace(/\*+\/\s*$/, '')
    .trim()
}

const zero = (): ComptesZone => ({
  TICKETS: 0,
  CRITERES: 0,
  DATES: 0,
  PERSONNES: 0,
  RECIT: 0,
  PICTOGRAMMES: 0,
  BLOCS_LONGS: 0,
  FICHIERS: 0,
  LIGNES: 0,
  LIGNES_COMMENTAIRE: 0,
})

/** Les deux seules lignes d'un en-tête de licence : le titulaire et l'identifiant de la licence. */
const EN_TETE_SPDX = /^SPDX-(?:FileCopyrightText|License-Identifier): /

export function compterTexte(source: string, langage: Langage): ComptesZone {
  const comptes = zero()
  const lignes = extraireCommentaires(source, langage)
  comptes.FICHIERS = 1
  comptes.LIGNES = lignes.length

  let tailleDuBloc = 0
  const fermerLeBloc = () => {
    if (tailleDuBloc > BLOC_MAX_LIGNES) comptes.BLOCS_LONGS++
    tailleDuBloc = 0
  }

  for (const { texte, seule } of lignes) {
    // Une ligne d'en-tête de licence nomme le titulaire : ni récit, ni personne citée.
    if (texte.trim() !== '' && !EN_TETE_SPDX.test(contenu(texte))) {
      for (const [compteur, motif] of Object.entries(MOTIFS) as [keyof typeof MOTIFS, RegExp][]) {
        if (motif.test(texte)) comptes[compteur]++
      }
    }
    if (!seule) {
      fermerLeBloc()
      continue
    }
    comptes.LIGNES_COMMENTAIRE++
    const corps = contenu(texte)
    if (corps !== '' && !EN_TETE_SPDX.test(corps)) tailleDuBloc++
  }
  fermerLeBloc()
  return comptes
}

function* fichiers(dossier: string): Generator<string> {
  for (const entree of fs.readdirSync(dossier, { withFileTypes: true })) {
    if (entree.name.startsWith('.') || DOSSIERS_IGNORES.has(entree.name)) continue
    const chemin = path.join(dossier, entree.name)
    if (entree.isDirectory()) yield* fichiers(chemin)
    else if (entree.isFile()) yield chemin
  }
}

export function compterArbre(racine: string): Record<Zone, ComptesZone> {
  const total: Record<Zone, ComptesZone> = { produit: zero(), tests: zero(), scripts: zero() }
  for (const depart of RACINES) {
    const dossier = path.join(racine, depart)
    if (!fs.existsSync(dossier)) continue
    for (const absolu of fichiers(dossier)) {
      const relatif = path.relative(racine, absolu).split(path.sep).join('/')
      const zone = zoneDe(relatif)
      const langage = langageDe(relatif)
      if (!zone || !langage) continue
      const comptes = compterTexte(fs.readFileSync(absolu, 'utf8'), langage)
      for (const cle of Object.keys(comptes) as (keyof ComptesZone)[]) total[zone][cle] += comptes[cle]
    }
  }
  return total
}

export interface Ecart {
  zone: Zone
  compteur: Compteur
  compte: number
  gel: number
}

/** Dépassement : le compte est au-dessus du gel. À regeler : il est passé dessous. */
export function comparerAuGel(
  comptes: Record<Zone, Comptes>,
  gel: Record<Zone, Comptes>,
): { depassements: Ecart[]; aRegeler: Ecart[] } {
  const depassements: Ecart[] = []
  const aRegeler: Ecart[] = []
  for (const zone of ZONES) {
    for (const compteur of COMPTEURS) {
      const ecart = { zone, compteur, compte: comptes[zone][compteur], gel: gel[zone][compteur] }
      if (ecart.compte > ecart.gel) depassements.push(ecart)
      else if (ecart.compte < ecart.gel) aRegeler.push(ecart)
    }
  }
  return { depassements, aRegeler }
}

export function formaterRapport(comptes: Record<Zone, ComptesZone>, gel: Record<Zone, Comptes>): string {
  const sortie = ['Cliquet des commentaires : comptes contre le gel (un compte ne peut que stagner ou descendre)']
  for (const zone of ZONES) {
    const z = comptes[zone]
    const part = z.LIGNES > 0 ? Math.round((1000 * z.LIGNES_COMMENTAIRE) / z.LIGNES) / 10 : 0
    sortie.push(`  ${zone} : ${z.FICHIERS} fichiers, ${z.LIGNES} lignes, ${z.LIGNES_COMMENTAIRE} de commentaire (${part} %)`)
    for (const compteur of COMPTEURS) {
      const compte = z[compteur]
      const borne = gel[zone][compteur]
      const etat = compte > borne ? 'AU-DESSUS DU GEL' : compte < borne ? 'sous le gel, à regeler' : 'au gel'
      sortie.push(`    ${compteur.padEnd(14)} ${String(compte).padStart(6)} / gel ${String(borne).padStart(6)}  ${etat}`)
    }
  }
  const { depassements } = comparerAuGel(comptes, gel)
  sortie.push(
    depassements.length === 0
      ? 'Aucun compte au-dessus de son gel.'
      : `${depassements.length} compte(s) au-dessus du gel : voir docs/conventions/commentaires.md.`,
  )
  return sortie.join('\n')
}

if (require.main === module) {
  const comptes = compterArbre(path.resolve(__dirname, '..'))
  console.log(formaterRapport(comptes, GEL))
  process.exit(comparerAuGel(comptes, GEL).depassements.length === 0 ? 0 : 1)
}
