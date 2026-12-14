// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story `backlog-kpi-placement-3-admin-et-territoire` — **garde statique de câblage** de la
 * surface territoire, du résolveur serveur jusqu'aux trois décisions de rendu (T4/T5).
 *
 * ⚠️ **Pourquoi statique et pas un test de rendu.** Le câblage est MUET par construction : chaque
 * maillon a un défaut (`kpiEpingle?` ⇒ `false`), donc un maillon coupé laisse la page
 * parfaitement normale, la suite verte, et le réglage inerte — le symptôme remonterait des
 * semaines plus tard sous la forme « le réglage ne marche pas ». Un test de rendu ne peut pas le
 * voir : il faudrait monter la chaîne depuis `page.tsx`, un Server Component qui lit `pool`.
 * Même figure — et même patron — que `kpiPlacementCablage.test.ts` (story 2),
 * `statutsConfigCablageFiche.s6.test.ts` et `maxZoomCablage2615.test.ts`.
 *
 * ⚠️ **Ce que cette garde protège en propre : le PRÉDICAT UNIQUE** (décision 4). Les trois
 * décisions — remonter le bandeau, l'exclure du flux, neutraliser le doublon `show_header_kpis`
 * — doivent lire le MÊME booléen. Deux conditions écrites séparément ne donnent pas « presque le
 * même rendu » : elles donnent trois blocs de chiffres sur la page, ou aucun. Le compilateur ne
 * peut rien voir de tout cela.
 *
 * ⚠️ Découpage de commentaires **partagé** (`src/test/stripComments`) : une copie locale
 * rouvrirait l'angle mort mesuré sur INV-003 (un backtick vu dans une chaîne ouvrait un bloc
 * fantôme, rendant le gardien aveugle sur ses propres lignes).
 */
import { describe, it, expect } from 'vitest'
import fs from 'node:fs'
import path from 'node:path'
import { stripComments } from '@/test/stripComments'

const REPO_ROOT = path.resolve(__dirname, '../../..')
const lire = (rel: string): string =>
  stripComments(fs.readFileSync(path.join(REPO_ROOT, rel), 'utf8'))

const PAGE = 'src/app/territoire/[type]/[code]/page.tsx'
const CLIENT = 'src/app/territoire/[type]/[code]/TerritoirePageClient.tsx'
const DASHBOARDS = 'src/components/ZoneDashboards.tsx'
const BANDEAU = 'src/components/TerritoireKpiBandeau.tsx'

describe('Maillon SSR — la page RÉSOUT et transmet le prédicat', () => {
  const src = lire(PAGE)

  it('résout la clé pour la surface `territoire`, jamais la valeur brute', () => {
    expect(src).toMatch(/resolveKpiPlacement\(\s*'territoire'\s*,\s*adminConfig\.kpi_placement\s*\)/)
  })

  /**
   * ⛔ Le prédicat est appliqué CÔTÉ SERVEUR. Descendre le placement brut obligerait chaque
   * consommateur à le retraduire — c'est-à-dire à recréer les conditions séparées que la
   * décision 4 interdit.
   */
  it('applique `territoireKpiEpingle` avant de descendre au client', () => {
    expect(src).toContain('territoireKpiEpingle(')
    expect(src).toMatch(/kpiEpingle=\{kpiEpingle\}/)
  })
})

describe('Maillon client — UN booléen, TROIS décisions (décision 4)', () => {
  const src = lire(CLIENT)

  it('reçoit le prédicat en prop', () => {
    // ⚠️ `[,}]` et non `\}` : le motif d'origine exigeait que `kpiEpingle` soit le **dernier**
    // paramètre de la déstructuration, ce qui n'est pas ce que la garde veut prouver. Il a rougi
    // le 2026-09-16 dès qu'un paramètre a été ajouté APRÈS lui (`urlMap`, story B12b) — un faux
    // positif, donc du bruit, donc une incitation à désarmer un rideau qui protège autre chose.
    // Ce qui compte est que le prédicat soit **reçu avec son défaut `false`**, pas sa position.
    expect(src).toMatch(/kpiEpingle\s*=\s*false\s*[,}]/)
  })

  /**
   * ⛔ **La condition de rendu est NOMMÉE une fois, jamais recopiée** (durcissement de la revue
   * adverse 2026-09-03). `kpiEpingle` dit « l'admin a demandé l'épinglage » ; `kpiBandeauEpingle`
   * dit « le bandeau est effectivement rendu ». Les deux sites du client doivent lire le SECOND :
   * c'est ce qui empêche le doublon d'en-tête de s'effacer devant un bandeau absent.
   */
  it('nomme la condition de rendu UNE fois, en la gatant par `visibleStats.kpiCards` (AC13)', () => {
    expect(src).toMatch(/const kpiBandeauEpingle = kpiEpingle && visibleStats\.kpiCards/)
  })

  it('AC9 — insère le bandeau sur CETTE condition', () => {
    expect(src).toMatch(/\{kpiBandeauEpingle && \(/)
    expect(src).toContain('<TerritoireKpiBandeau codeZone={code} />')
  })

  /**
   * ⛔ AC10 — le gate du doublon vit AU CALL-SITE et lit le MÊME booléen. C'est l'assertion qui
   * empêche les trois bandeaux. Une variante locale (`placement === 'entete'` recalculé ici, un
   * second flag, une négation dérivée) passerait le rendu de la moitié des cas et échouerait
   * l'autre, sans rien casser de visible côté code.
   */
  it('AC10 — neutralise `show_header_kpis` sur la MÊME condition, jamais sur `kpiEpingle` seul', () => {
    expect(src).toMatch(/\{!kpiBandeauEpingle && featuresConfig\?\.show_header_kpis !== false && \(/)
    // ⛔ La régression exacte mesurée en revue : gater le doublon sur `kpiEpingle` seul efface les
    // 2 chiffres d'en-tête DEVANT UN BANDEAU ABSENT (stat masquée par le visiteur) — zéro chiffre
    // sur la page, l'autre panne nommée par la décision 4. Ce motif ne doit jamais revenir.
    expect(src).not.toMatch(/\{!kpiEpingle && featuresConfig\?\.show_header_kpis/)
  })

  it('AC15 — le flag garde sa lecture `!== false` (défaut du parc : clé absente ⇒ rendu)', () => {
    expect(src).toContain('featuresConfig?.show_header_kpis !== false')
    // ⛔ Une bascule en `=== true` éteindrait l'en-tête de TOUTES les instances vierges.
    expect(src).not.toContain('featuresConfig?.show_header_kpis === true')
  })

  it('transmet le prédicat au dashboard, qui doit exclure le bandeau du flux', () => {
    expect(src).toMatch(/<ZoneDashboards[^>]*kpiEpingle=\{kpiEpingle\}/s)
  })

  /**
   * ⛔ **Le doublon d'en-tête N'EST PAS supprimé** (hors périmètre explicite de la story) : son
   * bloc, son flag et sa lecture restent en place. Ce test tombe si quelqu'un « nettoie » ce que
   * la décision 4 a délibérément conservé — un retrait changerait le rendu de tenants qui n'ont
   * rien réglé.
   */
  it('AC15 — le bloc des 2 chiffres existe toujours', () => {
    expect(src).toContain('data-testid="territoire-header-kpis"')
  })
})

describe('Maillon dashboard — les deux sites sont MUTUELLEMENT EXCLUSIFS', () => {
  const src = lire(DASHBOARDS)

  it('AC11/AC13 — rend le bandeau seulement hors mode épinglé, et si la stat est visible', () => {
    // Story `backlog-sommaire-13b` (AC9) : hors mode page, après les filtres (statu quo) ; en mode
    // page, dans le groupe qui le contient, où il n'entre que visible (le noyau ne compose que
    // `statsOrder`). Les deux sites lisent le MÊME `kpiEpingle`.
    expect(src).toMatch(/\{!modePage && !kpiEpingle && visibleStats\.kpiCards && <TerritoireKpiBandeau/)
    expect(src).toMatch(/case 'kpiCards': return kpiEpingle \? null : <TerritoireKpiBandeau/)
  })

  /**
   * ⛔ AC12 — le badge est DÉPLACÉ, pas réécrit. S'il réapparaissait ici en parallèle du
   * composant extrait, les deux implémentations divergeraient en silence : le bandeau en flux
   * et le bandeau épinglé n'afficheraient plus les mêmes filtres actifs.
   */
  it('AC12 — plus aucune copie du bandeau ni de son badge dans le dashboard', () => {
    expect(src).not.toContain('kpiActiveFilterDetails')
    expect(src).not.toContain('data-testid="kpi-filter-badge"')
  })
})

describe('Le bandeau extrait conserve ce qui coûte cher à perdre (AC12)', () => {
  const src = lire(BANDEAU)

  it('lit `affectedByFilters` dans le registre, jamais une liste recopiée', () => {
    expect(src).toContain("STATS_REGISTRY.find((s) => s.key === 'kpiCards')")
    expect(src).toContain('affectedByFilters')
  })

  /**
   * ⛔ `onClearAll` VOLONTAIREMENT ABSENT : ce call-site ne passe pas `disabled`, donc il rend son
   * popover même en vue verrouillée (`?lock=1`), et `clearFilters` — contrairement à
   * `removeFilter` — n'honore PAS la garde `isViewLocked`. Lui câbler la pilule offrirait en un
   * clic ce que la garde interdit de faire en sept. Le trou est neutralisé PAR CONSTRUCTION (on
   * ne fournit pas le callback) ; la remontée ne doit pas le rouvrir par distraction.
   */
  it('ne câble NI `onClearAll` NI `disabled` sur le badge', () => {
    expect(src).not.toContain('onClearAll')
    expect(src).not.toMatch(/<FilterCountBadgeView[^>]*disabled/s)
  })

  it('délègue au cœur présentationnel partagé, sans réécrire son markup', () => {
    expect(src).toContain('FilterCountBadgeView')
  })
})
