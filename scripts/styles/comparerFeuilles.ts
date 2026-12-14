// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Compare deux feuilles de style compilées déclaration par déclaration : pour chaque bloc présent des
 * deux côtés (règle ou at-rule, dans son contexte), les propriétés perdues, gagnées et changées, puis
 * les blocs qui n'existent que d'un côté. Une comparaison par sélecteur ne voit pas une déclaration
 * retirée d'un sélecteur qui reste. Usage : npx tsx scripts/styles/comparerFeuilles.ts <avant> <après>
 */
import { readFileSync } from 'node:fs'
import postcss from 'postcss'

export type Ecart = { regle: string; propriete: string; avant?: string; apres?: string }

export type Comparaison = {
  reglesAvant: number
  reglesApres: number
  communes: number
  perdues: Ecart[]
  gagnees: Ecart[]
  changees: Ecart[]
  disparues: string[]
  neuves: string[]
}

/** Une chaîne entre guillemets doubles sans apostrophe s'écrit aussi entre apostrophes : une seule forme. */
const guillemets = (texte: string) => texte.replace(/"([^"']*)"/g, "'$1'")

/** Sélecteur : blancs, guillemets, et les quatre pseudo-éléments que CSS 2 écrivait avec un seul deux-points. */
export function normaliserSelecteur(texte: string): string {
  return guillemets(texte)
    .replace(/\s*([>+~,])\s*/g, '$1')
    .replace(/\(\s+/g, '(')
    .replace(/\s+\)/g, ')')
    .replace(/\s+/g, ' ')
    .replace(/::(before|after|first-line|first-letter)\b/g, ':$1')
    .trim()
}

/** Valeur ou paramètre : blancs autour des virgules et des parenthèses seulement, pour ne pas confondre `calc(1px + 2px)` et `calc(1px+2px)`. */
export function normaliserValeur(texte: string): string {
  return guillemets(texte)
    .replace(/\s+/g, ' ')
    .replace(/\s*,\s*/g, ',')
    .replace(/\(\s+/g, '(')
    .replace(/\s+\)/g, ')')
    .trim()
}

const libelleAtRule = (at: postcss.AtRule) => `@${at.name} ${normaliserValeur(at.params).replace(/\s*:\s*/g, ':')}`.trim()

/** Chaque bloc qui porte des déclarations, dans son contexte, vers ses déclarations dans l'ordre, doublons compris. */
function lireBlocs(css: string): Map<string, Map<string, string[]>> {
  const blocs = new Map<string, Map<string, string[]>>()
  postcss.parse(css).walkDecls((d) => {
    const parent = d.parent
    if (!parent || parent.type === 'root') return
    const contexte: string[] = []
    for (let p = parent.parent; p && p.type !== 'root'; p = p.parent) {
      if (p.type === 'atrule') contexte.unshift(libelleAtRule(p as postcss.AtRule))
      else if (p.type === 'rule') contexte.unshift(normaliserSelecteur((p as postcss.Rule).selector))
    }
    const noms = parent.type === 'rule' ? (parent as postcss.Rule).selectors.map(normaliserSelecteur) : [libelleAtRule(parent as postcss.AtRule)]
    const valeur = normaliserValeur(`${d.value}${d.important ? ' !important' : ''}`)
    for (const nom of noms) {
      const cle = [...contexte, nom].join(' ⟩ ')
      const declarations = blocs.get(cle) ?? new Map<string, string[]>()
      declarations.set(d.prop, [...(declarations.get(d.prop) ?? []), valeur])
      blocs.set(cle, declarations)
    }
  })
  return blocs
}

export function comparerFeuilles(avant: string, apres: string): Comparaison {
  const a = lireBlocs(avant)
  const b = lireBlocs(apres)
  const resultat: Comparaison = {
    reglesAvant: a.size, reglesApres: b.size, communes: 0,
    perdues: [], gagnees: [], changees: [],
    disparues: [...a.keys()].filter((cle) => !b.has(cle)),
    neuves: [...b.keys()].filter((cle) => !a.has(cle)),
  }
  for (const [regle, da] of a) {
    const db = b.get(regle)
    if (!db) continue
    resultat.communes++
    for (const [propriete, valeurs] of da) {
      const avantTexte = valeurs.join(' ; ')
      const apresValeurs = db.get(propriete)
      if (!apresValeurs) resultat.perdues.push({ regle, propriete, avant: avantTexte })
      else if (apresValeurs.join(' ; ') !== avantTexte) resultat.changees.push({ regle, propriete, avant: avantTexte, apres: apresValeurs.join(' ; ') })
    }
    for (const [propriete, valeurs] of db) {
      if (!da.has(propriete)) resultat.gagnees.push({ regle, propriete, apres: valeurs.join(' ; ') })
    }
  }
  return resultat
}

/** Un bloc par famille d'écarts, propriétés comptées, quelques exemples chacune. */
export function formater(c: Comparaison, exemples = 3): string {
  const lignes = [`blocs : avant ${c.reglesAvant}, après ${c.reglesApres}, communs ${c.communes}`]
  const bloc = (titre: string, ecarts: Ecart[]) => {
    lignes.push('', `## ${titre} (${ecarts.length})`)
    const parPropriete = new Map<string, Ecart[]>()
    for (const e of ecarts) parPropriete.set(e.propriete, [...(parPropriete.get(e.propriete) ?? []), e])
    for (const [propriete, liste] of [...parPropriete].sort((x, y) => y[1].length - x[1].length)) {
      lignes.push(`- ${propriete} : ${liste.length}`)
      for (const e of liste.slice(0, exemples)) {
        const valeur = e.avant !== undefined && e.apres !== undefined ? `${e.avant}  →  ${e.apres}` : (e.avant ?? e.apres)
        lignes.push(`    ${`${e.regle} { ${propriete}: ${valeur} }`.slice(0, 260)}`)
      }
    }
  }
  const liste = (titre: string, cles: string[]) => {
    lignes.push('', `## ${titre} (${cles.length})`)
    for (const cle of cles.slice(0, exemples * 5)) lignes.push(`    ${cle.slice(0, 260)}`)
  }
  bloc('Propriétés perdues', c.perdues)
  bloc('Propriétés gagnées', c.gagnees)
  bloc('Valeurs changées', c.changees)
  liste('Blocs disparus', c.disparues)
  liste('Blocs neufs', c.neuves)
  return lignes.join('\n')
}

function main(): void {
  const args = process.argv.slice(2)
  if (args.length !== 2) {
    console.error('Usage : npx tsx scripts/styles/comparerFeuilles.ts <avant.css> <apres.css>')
    process.exit(2)
  }
  const exemples = process.env.EXEMPLES ? Number(process.env.EXEMPLES) : 3
  console.log(formater(comparerFeuilles(readFileSync(args[0], 'utf8'), readFileSync(args[1], 'utf8')), exemples))
}

if (process.argv[1] && /comparerFeuilles\.ts$/.test(process.argv[1])) main()
