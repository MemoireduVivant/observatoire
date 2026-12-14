// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Le cas qui justifie l'outil : un optimiseur garde le sélecteur et retire une déclaration de la paire
 * préfixée et standard. Une comparaison par sélecteur ne voit rien ; celle-ci doit la nommer, comme
 * le repli d'une même propriété, une déclaration d'at-rule et un bloc qui disparaît.
 */
import { describe, it, expect } from 'vitest'
import { comparerFeuilles, formater, normaliserSelecteur, normaliserValeur } from '../comparerFeuilles'

const AVANT = `
.carte { -webkit-backdrop-filter: blur(8px); backdrop-filter: blur(8px); color: red }
@media (min-width: 768px) { .carte { padding: 4px; margin: 0 } }
.seule-avant { margin: 0 }
`
const APRES = `
.carte { -webkit-backdrop-filter: blur(8px); color: #f00; gap: 1px }
@media (min-width:768px) { .carte { padding: 4px } }
.seule-apres { margin: 0 }
`

describe('comparerFeuilles', () => {
  const c = comparerFeuilles(AVANT, APRES)

  it('voit la déclaration perdue dans un sélecteur commun', () => {
    expect(c.perdues).toContainEqual({ regle: '.carte', propriete: 'backdrop-filter', avant: 'blur(8px)' })
  })

  it('apparie une at-rule écrite autrement et y voit la perte', () => {
    expect(c.perdues).toContainEqual({ regle: '@media (min-width:768px) ⟩ .carte', propriete: 'margin', avant: '0' })
    expect(c.perdues).toHaveLength(2)
  })

  it('voit les gains, les valeurs changées, et nomme les blocs d’un seul côté', () => {
    expect(c.gagnees).toEqual([{ regle: '.carte', propriete: 'gap', apres: '1px' }])
    expect(c.changees).toEqual([{ regle: '.carte', propriete: 'color', avant: 'red', apres: '#f00' }])
    expect(c.communes).toBe(2)
    expect(c.disparues).toEqual(['.seule-avant'])
    expect(c.neuves).toEqual(['.seule-apres'])
  })

  it('voit le repli perdu d’une même propriété et le !important', () => {
    const r = comparerFeuilles('.h{height:100vh;height:100dvh}.i{color:red!important;color:blue}', '.h{height:100dvh}.i{color:blue}')
    expect(r.changees).toEqual([
      { regle: '.h', propriete: 'height', avant: '100vh ; 100dvh', apres: '100dvh' },
      { regle: '.i', propriete: 'color', avant: 'red !important ; blue', apres: 'blue' },
    ])
  })

  it('lit les déclarations d’une at-rule sans sélecteur', () => {
    const r = comparerFeuilles('@property --x{syntax:"<length>";inherits:false;initial-value:0}', '@property --x{syntax:"<length>";inherits:false}')
    expect(r.perdues).toEqual([{ regle: '@property --x', propriete: 'initial-value', avant: '0' }])
  })

  it('ne confond que des écritures équivalentes', () => {
    expect(normaliserSelecteur('a  >  b::before')).toBe('a>b:before')
    expect(normaliserSelecteur('input::placeholder')).toBe('input::placeholder')
    expect(normaliserValeur('calc(1px + 2px)')).not.toBe(normaliserValeur('calc(1px+2px)'))
    expect(normaliserValeur('rgb( 0 , 0 , 0 )')).toBe(normaliserValeur('rgb(0,0,0)'))
    expect(normaliserSelecteur(':is(.a) .b')).not.toBe(normaliserSelecteur(':is(.a).b'))
    expect(normaliserSelecteur(':is( .a , .b )')).toBe(normaliserSelecteur(':is(.a,.b)'))
    expect(normaliserValeur(`'"'`)).not.toBe(normaliserValeur(`"'"`))
    expect(normaliserValeur('"a"')).toBe(normaliserValeur("'a'"))
  })

  it('nomme la propriété perdue et le bloc disparu dans le rapport', () => {
    const rapport = formater(c)
    expect(rapport).toMatch(/## Propriétés perdues \(2\)\n- backdrop-filter : 1\n {4}\.carte \{ backdrop-filter: blur\(8px\) \}/)
    expect(rapport).toMatch(/## Blocs disparus \(1\)\n {4}\.seule-avant/)
  })
})
