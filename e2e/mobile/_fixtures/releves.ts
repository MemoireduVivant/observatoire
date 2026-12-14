// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Fonctions de page des relevés à 390 et 768 px (story backlog-smartphone-0).
 *
 * ⛔ **Aucune de ces fonctions ne change le produit.** Les simulations (cadre retiré, titre réduit,
 * carte au bord, note réduite) passent par une feuille de style ou une retouche du DOM posée le
 * temps de la mesure, puis retirée (D5). Elles chiffrent ce que les stories 12, 13 et 5 feront ;
 * elles ne le font pas.
 *
 * ── Pourquoi un `<script>` installé plutôt que des fonctions passées une à une ──────────────
 * `page.evaluate` sérialise UNE fonction : ses voisines n'existent pas dans la page. Les outils de
 * mesure sont donc installés une fois sur `window.__releves` (par leur `toString()`), et chaque
 * relevé les appelle. Elles restent écrites ici comme des fonctions TypeScript ordinaires, sans
 * aucune dépendance : c'est la condition pour que leur texte soit exécutable tel quel dans la page.
 *
 * ── Une mesure qui ne peut pas se faire dit « non mesuré », jamais zéro ────────────────────
 * Chaque relevé rend soit des lignes, soit `{ nonMesure: raison }`. Un zéro serait lu par 12 et
 * 13 comme un fait.
 */
import type { Page } from '@playwright/test'
import fs from 'node:fs'
import path from 'node:path'

// ─── Outils exécutés DANS la page (aucune dépendance, aucune fermeture) ────────────────────

export interface Rect {
  left: number
  top: number
  right: number
  bottom: number
  width: number
  height: number
}

/** Rectangle arrondi au dixième, relatif au viewport. */
export function rectangle(el: Element): Rect {
  const r = el.getBoundingClientRect()
  const a = (n: number) => Math.round(n * 10) / 10
  return { left: a(r.left), top: a(r.top), right: a(r.right), bottom: a(r.bottom), width: a(r.width), height: a(r.height) }
}

/**
 * Nombre de lignes occupées par le texte d'un élément : sommets DISTINCTS des rectangles de
 * `Range.getClientRects()` sur ses nœuds texte. Deux rectangles dont le sommet diffère de moins de
 * 2 px sont sur la même ligne (un fragment en gras ou un glyphe de repli décale d'une fraction).
 */
export function lignesDuTexte(el: Element): number {
  const sommets: number[] = []
  const marcheur = document.createTreeWalker(el, NodeFilter.SHOW_TEXT)
  let n = marcheur.nextNode()
  while (n) {
    if ((n.textContent ?? '').trim().length > 0) {
      const range = document.createRange()
      range.selectNodeContents(n)
      for (const r of Array.from(range.getClientRects())) {
        if (r.width === 0 || r.height === 0) continue
        if (!sommets.some((s) => Math.abs(s - r.top) < 2)) sommets.push(r.top)
      }
    }
    n = marcheur.nextNode()
  }
  return sommets.length
}

/** Largeur du texte sur une seule ligne : bascule `white-space: nowrap`, mesure, restaure. */
export function largeurNaturelle(el: HTMLElement): number {
  const avant = el.style.whiteSpace
  const avantMax = el.style.maxWidth
  el.style.whiteSpace = 'nowrap'
  el.style.maxWidth = 'none'
  const l = el.getBoundingClientRect().width
  el.style.whiteSpace = avant
  el.style.maxWidth = avantMax
  return Math.round(l * 10) / 10
}

/** Pose (ou remplace) une feuille de style de simulation, repérée par son id. */
export function poserFeuille(id: string, css: string): void {
  let s = document.getElementById(id)
  if (!s) {
    s = document.createElement('style')
    s.id = id
    document.head.appendChild(s)
  }
  s.textContent = css
}

/** Retire une feuille de style de simulation. Sans effet si elle n'est pas posée. */
export function retirerFeuille(id: string): void {
  document.getElementById(id)?.remove()
}

const OUTILS = [rectangle, lignesDuTexte, largeurNaturelle, poserFeuille, retirerFeuille]

/**
 * Installe les outils sur `window.__releves`. À rappeler après chaque navigation (une page neuve
 * n'a plus rien).
 */
export async function installerOutils(page: Page): Promise<void> {
  const source = OUTILS.map((f) => f.toString()).join('\n')
  const noms = OUTILS.map((f) => f.name).join(', ')
  await page.evaluate(`(() => { ${source}\n window.__releves = { ${noms} } })()`)
}

/** Attend les polices du site (`next/font`) : une mesure de texte avant elles est fausse. */
export async function attendrePolices(page: Page): Promise<void> {
  await page.evaluate(() => document.fonts.ready.then(() => undefined))
}

/** Deux images d'animation : laisse React, les `ResizeObserver` et la mise en page se poser. */
export async function deuxImages(page: Page): Promise<void> {
  await page.evaluate(
    () => new Promise<void>((ok) => requestAnimationFrame(() => requestAnimationFrame(() => ok()))),
  )
}

/**
 * Fait défiler la page jusqu'en bas par pas d'un écran, puis revient en haut : les cartes et la
 * carte géographique montées au défilement (`MontageAuDefilement`) sont alors toutes dans le DOM.
 */
export async function parcourirLaPage(page: Page): Promise<void> {
  const hauteur = await page.evaluate(() => document.documentElement.scrollHeight)
  const ecran = page.viewportSize()?.height ?? 844
  for (let y = 0; y < hauteur; y += Math.round(ecran * 0.8)) {
    await page.evaluate((v) => window.scrollTo(0, v), y)
    await page.waitForTimeout(120)
  }
  await page.evaluate(() => window.scrollTo(0, 0))
  await deuxImages(page)
}

// ─── Simulations (D5 : feuilles de style injectées, jamais un fichier de `src/`) ────────────

export const FEUILLE_SANS_CADRE = 'releves-sans-cadre'
export const FEUILLE_TITRE = 'releves-titre'

/** Sélecteur des cartes de stat, aux deux surfaces (territoire et fiches). */
export const CARTES_DE_STAT = '.modern-card:has(> [data-chart-key]), [data-testid^="fiche-card-"]'

/**
 * P4-1 et P4-2 sous 640 px : la carte de stat perd son cadre (marge intérieure, bordure, fond,
 * ombre) et le contenu fixe se pose à 8 px du bord de l'écran (gouttière de la pile de cadres).
 * ⚠️ La bande de défilement « jusqu'au bord, contenu à 16 px » de P4-2 n'est PAS simulée : elle ne
 * change pas la question posée ici (le défilement disparaît-il ?), tous les planchers étant
 * supérieurs aux 374 px de la zone projetée.
 */
export const CSS_SANS_CADRE = `
  main[data-pile-cadres] { padding-left: 8px !important; padding-right: 8px !important; }
  ${CARTES_DE_STAT} {
    padding: 0 !important; border: 0 !important; background: none !important;
    box-shadow: none !important; backdrop-filter: none !important; border-radius: 0 !important;
  }
`

/** Taille de titre simulée (P4-3, candidates 18 et 16 px). `null` : taille du code (`text-xl`). */
export function cssTitre(px: number): string {
  return `
  .modern-card:has(> [data-chart-key]) h3.text-xl, [data-testid^="fiche-card-"] h3.text-xl {
    font-size: ${px}px !important; line-height: 1.4 !important;
  }
`
}

// ─── Sortie ──────────────────────────────────────────────────────────────────────────────

/** Dossier par défaut des sorties (AC1), à la racine du dépôt quel que soit le dossier courant. `RELEVES_SORTIE` le remplace. */
export const SORTIE_PAR_DEFAUT = path.join(__dirname, '..', '..', '..', 'sorties', 'releves-smartphone')

export function dossierDeSortie(): string {
  return process.env.RELEVES_SORTIE ?? SORTIE_PAR_DEFAUT
}

/**
 * Écrit une mesure dans `releves-{fichier}.json`. Chaque test n'écrit QUE sa clé : le fichier est
 * fusionné tant que l'identifiant d'exécution est le même, et repart de zéro sinon (une passe
 * précédente ne se mélange jamais à celle-ci).
 */
export function ecrireReleve(
  fichier: '390' | '768',
  execution: Record<string, unknown> & { id: string },
  cle: string,
  valeur: unknown,
): void {
  const dossier = dossierDeSortie()
  fs.mkdirSync(dossier, { recursive: true })
  const chemin = path.join(dossier, `releves-${fichier}.json`)
  let doc: Record<string, unknown> = {}
  if (fs.existsSync(chemin)) {
    try {
      doc = JSON.parse(fs.readFileSync(chemin, 'utf8')) as Record<string, unknown>
    } catch {
      doc = {}
    }
  }
  const precedente = doc.execution as { id?: string } | undefined
  if (precedente?.id !== execution.id) doc = {}
  doc.execution = { ...(doc.execution as object | undefined), ...execution }
  doc[cle] = valeur
  fs.writeFileSync(chemin, `${JSON.stringify(doc, null, 2)}\n`)
}

// ─── Pose et retrait des simulations depuis le test ──────────────────────────────────────

type Outils = { __releves: { poserFeuille: (id: string, css: string) => void; retirerFeuille: (id: string) => void } }

/** Pose une feuille de simulation (outils installés requis), puis laisse la mise en page se poser. */
export async function simuler(page: Page, id: string, css: string): Promise<void> {
  await page.evaluate(([i, c]) => (window as unknown as Outils).__releves.poserFeuille(i, c), [id, css] as const)
  await deuxImages(page)
}

/** Retire une feuille de simulation. */
export async function annulerSimulation(page: Page, id: string): Promise<void> {
  await page.evaluate((i) => (window as unknown as Outils).__releves.retirerFeuille(i), id)
  await deuxImages(page)
}

/**
 * Descend par pas d'un demi-écran jusqu'à ce que `selecteur` soit dans le DOM (montage au
 * défilement), dans la limite de `maxPas`. Rend `false` si l'élément n'est jamais monté.
 */
export async function defilerJusqua(page: Page, selecteur: string, maxPas = 60): Promise<boolean> {
  const ecran = page.viewportSize()?.height ?? 844
  for (let i = 0; i < maxPas; i++) {
    if ((await page.locator(selecteur).count()) > 0) return true
    await page.evaluate((pas) => window.scrollBy(0, pas), Math.round(ecran / 2))
    await page.waitForTimeout(250)
  }
  return (await page.locator(selecteur).count()) > 0
}
