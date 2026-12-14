// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Pavage dense de l'aperçu « De loin » (story `backlog-admin-26-epaisseur-contours-accueil`, AC9).
 *
 * L'aperçu de l'écran admin doit ressembler à la carte d'accueil vue de loin : beaucoup de petites
 * communes, des traits qui couvrent une part visible de chaque polygone. Six grandes formes
 * tracées à la main ne le montrent pas. Ce module produit une grille de quadrilatères irréguliers
 * qui partagent leurs sommets (aucun trou, aucun chevauchement), de façon DÉTERMINISTE : le même
 * aperçu à chaque rendu, et des tests qui ne dépendent pas du hasard.
 *
 * Module pur, sans React.
 */

export type CellulePavage = {
  /** Tracé SVG du quadrilatère (`M x,y L … Z`). */
  d: string
  /**
   * Position de la cellule dans le champ de couleur, de 0 (coin haut gauche, la classe la plus
   * claire) à 1 (coin bas droit, la plus foncée). L'appelant la projette sur sa rampe.
   */
  niveau: number
}

/** Bruit déterministe dans [0, 1) à partir de deux entiers (hachage entier, sans état). */
function bruit(i: number, j: number): number {
  let h = (i * 374761393 + j * 668265263) | 0
  h = Math.imul(h ^ (h >>> 13), 1274126177)
  h ^= h >>> 16
  return (h >>> 0) / 4294967296
}

const arrondi = (v: number) => Math.round(v * 10) / 10

/**
 * Une grille `colonnes × lignes` de quadrilatères irréguliers couvrant `[0, largeur] × [0, hauteur]`.
 *
 * Les sommets intérieurs sont décalés d'au plus 30 % d'une cellule ; ceux du bord restent sur le
 * bord, pour que le pavage remplisse le cadre. L'ordre des cellules est ligne par ligne, en
 * partant du coin haut gauche, dont le niveau vaut 0.
 */
export function pavageDense(colonnes: number, lignes: number, largeur: number, hauteur: number): CellulePavage[] {
  const pasX = largeur / colonnes
  const pasY = hauteur / lignes
  const sommet = (i: number, j: number): [number, number] => {
    const bordX = i === 0 || i === colonnes
    const bordY = j === 0 || j === lignes
    const dx = bordX ? 0 : (bruit(i, j) - 0.5) * 0.6 * pasX
    const dy = bordY ? 0 : (bruit(j + 101, i + 37) - 0.5) * 0.6 * pasY
    return [arrondi(i * pasX + dx), arrondi(j * pasY + dy)]
  }

  const cellules: CellulePavage[] = []
  for (let j = 0; j < lignes; j++) {
    for (let i = 0; i < colonnes; i++) {
      const coins = [sommet(i, j), sommet(i + 1, j), sommet(i + 1, j + 1), sommet(i, j + 1)]
      const d = `M${coins.map(([x, y]) => `${x},${y}`).join(' L')} Z`
      // Un champ en diagonale, perturbé : des aplats voisins, comme une vraie carte, sans damier.
      const diagonale = colonnes + lignes - 2 > 0 ? (i + j) / (colonnes + lignes - 2) : 0
      const niveau = i === 0 && j === 0 ? 0 : Math.min(1, Math.max(0, diagonale + (bruit(i + 7, j + 13) - 0.5) * 0.35))
      cellules.push({ d, niveau })
    }
  }
  return cellules
}
