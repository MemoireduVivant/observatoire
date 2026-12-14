// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * AC11 (rapport lisible sans outil), AC14 (le registre est le répertoire), AC15 (trois paires,
 * question en première ligne, critère de l'étage cher).
 */
import { describe, it, expect } from 'vitest'
import fs from 'fs'
import path from 'path'
import type { ResultatPaire } from '../executer'
import { codeDeSortie, rendreRapport } from '../rapport'
import { chargerRegistre, fichiersDePaires, REPERTOIRE_PAIRES } from '../registre'
import { absente, indetermine, nonApplicable, valeur } from '../types'

describe('AC14 : le registre est le répertoire paires/', () => {
  it('prend tout fichier .ts, ignore tests et déclarations, dans un ordre stable', () => {
    expect(fichiersDePaires(['p10-x.ts', 'p2-y.ts', 'p1-z.ts', 'p1.test.ts', 'x.d.ts', 'LISEZMOI.md'])).toEqual([
      'p1-z.ts',
      'p2-y.ts',
      'p10-x.ts',
    ])
  })

  it('charge D1 à D3, P1, P2 et P3 depuis le répertoire, sans liste centrale', async () => {
    // D1 à D3 : série diffusion (stories `backlog-sensibilite-5a` et `-5b`) ; P4 à P9 restent au lot 3.
    const paires = await chargerRegistre()
    expect(paires.map((p) => p.id)).toEqual(['D1', 'D2', 'D3', 'P1', 'P2', 'P3'])
  })

  it('aucune liste d’identifiants de paires n’est écrite dans le lanceur', () => {
    const run = fs.readFileSync(path.join(__dirname, '..', 'run.ts'), 'utf8')
    expect(run).not.toMatch(/['"]P[0-9]+['"]/)
    expect(run).not.toMatch(/paires\/p[0-9]/)
  })
})

describe('AC15 : chaque fichier de paire porte sa question en première ligne et le critère de l’étage cher', () => {
  for (const nom of fichiersDePaires(fs.readdirSync(REPERTOIRE_PAIRES))) {
    it(nom, async () => {
      const texte = fs.readFileSync(path.join(REPERTOIRE_PAIRES, nom), 'utf8')
      // La première ligne après l'en-tête de licence (deux lignes `SPDX-` et une ligne vide).
      const lignes = texte.split('\n')
      let i = 0
      while (lignes[i]?.startsWith('// SPDX-')) i++
      if (i > 0 && lignes[i] === '') i++
      const premiere = lignes[i]
      const p = (await import(path.join(REPERTOIRE_PAIRES, nom))).default
      expect(premiere.replace(/’/g, "'")).toBe(`// ${p.question.replace(/’/g, "'")}`)
      expect(texte).toMatch(/ÉTAGE CHER/)
      expect(p.etageCher).toMatch(/inventer/)
    })
  }
})

describe('AC11 : une ligne par paire, l’état, et pour un rouge le premier point divergent', () => {
  const resultats: ResultatPaire[] = [
    { id: 'P1', question: 'Combien d’observations ?', lignes: 12, dureeMs: 5, verdict: {
      etat: 'ROUGE', raison: '1 point(s) divergent(s) sur 2 ; premier : #2 « Ardea cinerea (2506) » A=87 711, B=65 789',
      premier: { numero: 2, cle: 'Ardea cinerea (2506)', a: valeur(87711), b: valeur(65789), motif: 'écart' }, divergents: 1, points: 2 } },
    { id: 'P2', question: 'Combien d’espèces ?', lignes: 0, dureeMs: 1, verdict: { etat: 'VERT', points: 3812, note: null } },
    { id: 'P3', question: 'Combien sous ce taxon ?', lignes: 0, dureeMs: 1, verdict: nonApplicable('relation web.x absente') },
    { id: 'P4', question: 'Autre ?', lignes: 0, dureeMs: 1, verdict: indetermine('verrou non obtenu') },
  ]
  const texte = rendreRapport(
    { instance: 'i', schema: 'web', serveur: 's', horodatage: 'h', mode: 'vivant', verrou: 'obtenu', fraicheur: 'non attestée' },
    resultats,
    []
  )

  it('chaque paire a sa ligne, avec son état en clair', () => {
    expect(texte).toMatch(/^P1\s+ROUGE\s+Combien d’observations \?$/m)
    expect(texte).toMatch(/^P2\s+VERT\s+/m)
    expect(texte).toMatch(/^P3\s+NON APPLICABLE\s+/m)
    expect(texte).toMatch(/^P4\s+INDÉTERMINÉ\s+/m)
  })

  it('le rouge cite son premier point divergent, le non applicable et l’indéterminé leur raison', () => {
    expect(texte).toContain('premier : #2 « Ardea cinerea (2506) » A=87 711, B=65 789')
    expect(texte).toContain('relation web.x absente')
    expect(texte).toContain('verrou non obtenu')
    expect(texte).toMatch(/Bilan : 1 vert, 1 rouge, 1 non applicable, 1 indéterminé/)
  })

  it('code de sortie : 1 sur un rouge, 2 sur un indéterminé sans rouge, 0 sinon', () => {
    expect(codeDeSortie(resultats)).toBe(1)
    expect(codeDeSortie(resultats.slice(1))).toBe(2)
    expect(codeDeSortie(resultats.slice(1, 3))).toBe(0)
  })

  it('une absence se lit « absente (raison) », jamais comme un zéro', () => {
    const r = rendreRapport(
      { instance: 'i', schema: 'web', serveur: 's', horodatage: 'h', mode: 'vivant', verrou: 'obtenu', fraicheur: 'x' },
      [{ id: 'P9', question: 'Q ?', lignes: 0, dureeMs: 0, verdict: {
        etat: 'ROUGE', raison: `premier : #1 A=${absente('fiche en 404').presente ? '' : 'absente (fiche en 404)'}, B=0`,
        premier: null, divergents: 1, points: 1 } }],
      []
    )
    expect(r).toContain('absente (fiche en 404)')
  })
})
