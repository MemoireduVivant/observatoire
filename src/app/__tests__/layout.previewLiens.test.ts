// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story `backlog-bac-a-sable-admin-1bis-liens` (BAS-1bis) — **AC4, garde STATIQUE du câblage
 * SSR → prop → Provider.**
 *
 * ⭐ **Pourquoi une analyse de source et pas un rendu.** Ce que l'AC promet est une propriété du
 * DÉPÔT (« la valeur du header atteint le provider client, et rien d'autre ne la lit »), pas
 * d'un rendu particulier. Le précédent est écrit dans `maxZoomCablage2615.test.ts` : une
 * mutation qui retirait la prop laissait **9 884 tests verts** pendant que le réglage tenant
 * était mort. Ici la mutation équivalente — décâbler `<PreviewProvider>` — rendrait tous les
 * `<LienInterne>` équivalents à `<Link>`, c'est-à-dire la story entière inerte, sans qu'une
 * seule page change d'apparence.
 *
 * ⚠️ Et l'E2E n'y peut rien : le serveur Playwright tourne **sans le flag** ⇒ jamais de header
 * ⇒ toujours la branche « pas de preview », identique avec le câblage et sans lui. Même
 * précédent que le shim `share_menu`, `default_world` et `layers_config`.
 */
import fs from 'node:fs'
import path from 'node:path'
import { describe, it, expect } from 'vitest'
import { stripComments } from '@/test/stripComments'

const SRC = path.resolve(__dirname, '..', '..')
const lire = (rel: string) => fs.readFileSync(path.join(SRC, rel), 'utf8')
const code = (rel: string) => stripComments(lire(rel))

const LAYOUT = code('app/layout.tsx')

describe('BAS-1bis / AC4 — le RootLayout lit le header et descend la valeur EN PROP', () => {
  it('la lecture passe par le résolveur serveur unique `previewParamCourant()`', () => {
    expect(LAYOUT).toMatch(/previewParamCourant\(\s*\)/)
  })

  it('⛔ la valeur est réellement PASSÉE au provider (sinon toute la story est inerte)', () => {
    // ⚠️ Motif assoupli en revue adverse : la version d'origine exigeait `valeur={preview}` et
    // le `>` **contigus**. Ajouter un attribut au provider, ou laisser Prettier passer la balise
    // sur plusieurs lignes, rendait la garde ROUGE sur un câblage CORRECT — c'est-à-dire la
    // situation qui pousse à poser une valve ou à supprimer l'assertion « qui casse tout le
    // temps ». Le fichier voisin `previewLiensCablage.test.ts` a traité ce piège (« piège n°2 :
    // scan MULTI-LIGNE ») pour R2/R3 et ne l'avait pas appliqué ici.
    expect(LAYOUT).toMatch(/<PreviewProvider\b[^>]*\bvaleur=\{preview\}/)
  })

  it('le provider enveloppe `{children}` (sinon aucune page n’est couverte)', () => {
    const lignes = LAYOUT.split('\n')
    const ouverture = lignes.findIndex((l) => /<PreviewProvider\b/.test(l))
    const fermeture = lignes.findIndex((l) => /<\/PreviewProvider>/.test(l))
    const enfants = lignes.findIndex((l) => /\{children\}/.test(l))
    expect(ouverture).toBeGreaterThanOrEqual(0)
    expect(fermeture).toBeGreaterThan(ouverture)
    expect(enfants).toBeGreaterThan(ouverture)
    expect(enfants).toBeLessThan(fermeture)
  })

  it('⛔ le layout ne pré-décore RIEN lui-même : le seul juge d’un href est `avecPreview`, au call-site', () => {
    expect(LAYOUT).not.toMatch(/\bavecPreview\s*\(/)
  })
})

describe('BAS-1bis / AC4 — ⛔ aucun `useSearchParams()` introduit par cette story', () => {
  /**
   * Les deux raisons, chacune suffisante (D1) : (1) l'URL porte `?preview=` sur **toute**
   * instance, le header seulement sous `SANDBOX_ADMIN_ENABLED` — lire l'URL contournerait le
   * gate que BAS-1 venait de poser et propagerait le paramètre sur un tenant payant ;
   * (2) le bailout CSR de tout l'arbre du RootLayout.
   */
  const MODULES_DE_LA_STORY = [
    'components/PreviewProvider.tsx',
    'components/LienInterne.tsx',
    'lib/previewLien.ts',
    'lib/previewLienServeur.ts',
    'app/layout.tsx',
  ]

  it.each(MODULES_DE_LA_STORY)('%s ne lit jamais l’URL côté client', (rel) => {
    expect(code(rel)).not.toMatch(/useSearchParams/)
  })

  it('la garde reconnaîtrait la faute (anti-tautologie)', () => {
    expect(/useSearchParams/.test("const p = useSearchParams().get('preview')")).toBe(true)
  })
})

describe('BAS-1bis / AC11 — la lecture serveur est unique et SANS `catch` nu', () => {
  const SERVEUR = code('lib/previewLienServeur.ts')

  it('⛔ aucun `try`/`catch` autour de `headers()`', () => {
    // Le `DynamicServerError` que `headers()` lève en génération statique est le SIGNAL qui
    // bascule la route en dynamique. L'avaler rendrait la page statique en servant la
    // configuration de la base à tout le monde — silencieusement (BAS-1, D1).
    expect(SERVEUR).not.toMatch(/\btry\s*\{/)
    expect(SERVEUR).not.toMatch(/\bcatch\s*\(/)
  })

  it('la mémoïsation est `cache()` de React, JAMAIS `unstable_cache`', () => {
    // `unstable_cache` est partagé entre visiteurs : il servirait le décor d'un prospect à tous
    // les autres. `cache()` est par requête.
    expect(SERVEUR).toMatch(/\bcache\(/)
    expect(SERVEUR).not.toMatch(/unstable_cache/)
  })

  it('un seul fichier lit le header côté serveur : `previewRequete.ts`, qui vérifie le bac à sable', () => {
    // Les trois consommateurs (layout, `z/[slug]`, `assertMondeActif`) passent par lui. Un
    // quatrième qui rouvrirait `headers()` à la main ferait un second endroit où oublier une règle.
    const lecteurs: string[] = []
    const parcourir = (dir: string) => {
      for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
        const p = path.join(dir, e.name)
        if (e.isDirectory()) {
          if (e.name === '__tests__' || e.name === 'node_modules') continue
          parcourir(p)
        } else if (/\.tsx?$/.test(e.name)) {
          const rel = path.relative(SRC, p)
          if (rel === 'lib/previewTransport.ts') continue
          const src = stripComments(fs.readFileSync(p, 'utf8'))
          // Une lecture du header POUR EN FAIRE UN LIEN. ⚠️ Le motif exige la CONSTANTE
          // `PREVIEW_HEADER` : un lecteur qui écrirait `h.get('x-preview-config')` en littéral
          // — la forme naturelle quand on ignore que la constante existe — resterait invisible.
          // Angle mort assumé et borné, consigné en revue adverse.
          // ⚠️ `proxy.ts` n'apparaît PAS dans la liste attendue, et ce n'est pas un oubli :
          // il ÉCRIT le header (il lit le paramètre d'URL), il ne le lit pas. Seul
          // `adminConfigEffective.ts` le lit, pour la CONFIGURATION (BAS-0/BAS-1) — son
          // exemption est une décision, pas un trou.
          if (/get\(\s*PREVIEW_HEADER\s*\)/.test(src)) lecteurs.push(rel)
        }
      }
    }
    parcourir(SRC)
    // `previewParamCourant` (liens) et `adminConfigEffective.ts` (configuration) passent tous par
    // lui : hors bac à sable, aucun ne lit ce que le client aurait écrit.
    expect(lecteurs.sort()).toEqual(['lib/previewRequete.ts'])
  })
})
