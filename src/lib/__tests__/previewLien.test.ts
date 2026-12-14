// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story `backlog-bac-a-sable-admin-1bis-liens` (BAS-1bis) — contrat du helper pur
 * `avecPreview` (AC1, AC2, AC3).
 *
 * ⚠️ **La charge de test porte les TROIS caractères `+`, `/` et `=`** (D4). Un base64 jouet
 * (`{"theme":{}}` → `eyJ0aGVtZSI6e319`) n'en contient aucun des deux premiers : un test
 * construit dessus serait vert sur un producteur qui concatène, c'est-à-dire sur la panne
 * muette exacte que BAS-0 a mesurée en revue adverse.
 */
import { describe, it, expect } from 'vitest'
import { avecPreview } from '@/lib/previewLien'

/**
 * Charge base64 **réaliste** portant `+`, `/` ET `=` — vérifié par le test ci-dessous, jamais
 * supposé. Elle a demandé un alignement délibéré, et c'est le fait à retenir : en base64 d'un
 * JSON **ASCII**, les six bits qui valent 62 (`+`) ou 63 (`/`) ne peuvent sortir que du dernier
 * groupe d'un triplet, c'est-à-dire d'un `>`, `~` ou `?` tombant à une position ≡ 2 (mod 3).
 * Autrement dit : **une charge de configuration ordinaire n'en contient souvent AUCUN**, et un
 * test bâti sur le premier JSON venu serait vert sur un producteur qui concatène — la panne
 * muette exacte que BAS-0 a mesurée en revue adverse.
 */
const CHARGE = Buffer.from(
  JSON.stringify({
    theme: { accent_color: '#a76528' },
    editorial: { footer: 'Et demain? Vraiment..> oui' },
  })
).toString('base64')

describe('BAS-1bis / AC3 — la charge de test est représentative', () => {
  it('porte bien `+`, `/` et `=` (sans quoi les tests d’encodage seraient vides)', () => {
    expect(CHARGE).toContain('+')
    expect(CHARGE).toContain('/')
    expect(CHARGE).toContain('=')
  })
})

describe('BAS-1bis / AC1 — no-op sans preview', () => {
  it.each([null, undefined, ''])('rend le href byte-identique quand preview = %o', (p) => {
    const href = '/territoire/com/80001?stats=a,b#zone'
    expect(avecPreview(href, p as string | null | undefined)).toBe(href)
  })

  it('rend le href byte-identique sur une chaîne vide (`length === 0`, PAS un trim)', () => {
    // ⚠️ Titre corrigé en revue adverse : il parlait d'un « trim implicite » que le helper ne
    // fait pas. Un titre qui décrit une garantie inexistante est ce qu'on relit six mois plus
    // tard pour conclure « c'est couvert ». La valeur vient du middleware, déjà passée par
    // `sanitizePreviewParam` (alphabet base64), donc un blanc n'y arrive pas — mais c'est la
    // raison, pas le comportement du helper.
    expect(avecPreview('/especes', '')).toBe('/especes')
  })
})

describe('BAS-1bis / AC2 — les six refus de D3', () => {
  it('URL absolue http(s)', () => {
    expect(avecPreview('https://exemple.fr/x', CHARGE)).toBe('https://exemple.fr/x')
    expect(avecPreview('http://exemple.fr/x', CHARGE)).toBe('http://exemple.fr/x')
  })

  it('URL protocole-relative', () => {
    expect(avecPreview('//exemple.fr/x', CHARGE)).toBe('//exemple.fr/x')
  })

  it('⛔ variante BACKSLASH et caractères de contrôle (relevé en revue adverse)', () => {
    // Le refus énonçait « le décor fuirait vers un site tiers » et ne tenait la promesse que
    // pour la moitié des formes qui produisent une navigation hors-site. Le dépôt portait déjà
    // le remède exact : `src/lib/sanitizeFrom.ts` (Firefox/WebKit normalisent `/\host` en
    // `//host` ; le parseur URL du WHATWG strippe `\t`/`\n`/`\r` du `Location` AVANT de
    // naviguer). Sans ces trois lignes, `/\evil.tld/x` sortait DÉCORÉ, c'est-à-dire la
    // configuration complète du prospect en query string dans les logs d'un tiers.
    for (const href of ['/\\evil.tld/x', '/\t//evil.tld/x', '/\n\\evil.tld/x', '/\r/\\evil.tld']) {
      expect(avecPreview(href, CHARGE)).toBe(href)
    }
  })

  it('⛔ un `/admin` ou un `#` masqué par un caractère de contrôle reste refusé', () => {
    expect(avecPreview('/\tadmin/couleurs', CHARGE)).toBe('/\tadmin/couleurs')
    expect(avecPreview('\t#statuts-espece', CHARGE)).toBe('\t#statuts-espece')
  })

  it('un chemin interne LÉGITIME contenant un backslash plus loin reste décoré', () => {
    // Anti-sur-blocage : seule la position 1 compte (`/\` en TÊTE), pas un backslash au milieu.
    expect(avecPreview('/especes/a\\b', CHARGE)).toContain('?preview=')
  })

  it.each(['mailto:a@b.fr', 'tel:+33123456789', 'data:text/plain,x', 'blob:http://x/y'])(
    'schéma non navigable : %s',
    (href) => {
      expect(avecPreview(href, CHARGE)).toBe(href)
    }
  )

  it('fragment pur', () => {
    expect(avecPreview('#statuts-espece', CHARGE)).toBe('#statuts-espece')
  })

  it('chemin admin (page et API)', () => {
    expect(avecPreview('/admin', CHARGE)).toBe('/admin')
    expect(avecPreview('/admin/couleurs', CHARGE)).toBe('/admin/couleurs')
    expect(avecPreview('/api/admin/config', CHARGE)).toBe('/api/admin/config')
    expect(avecPreview('/admin/couleurs?onglet=x', CHARGE)).toBe('/admin/couleurs?onglet=x')
  })

  it('⛔ href portant DÉJÀ un preview — le doublon TUE le preview (middleware getAll().length !== 1)', () => {
    const dejaLa = `/especes?preview=${encodeURIComponent(CHARGE)}`
    expect(avecPreview(dejaLa, CHARGE)).toBe(dejaLa)
    // Y compris quand il n'est pas le premier paramètre.
    const enSecond = '/especes?axe=faune&preview=abc'
    expect(avecPreview(enSecond, CHARGE)).toBe(enSecond)
  })

  it('un paramètre dont le NOM ressemble à preview n’est pas un doublon', () => {
    const href = '/especes?previewer=1'
    expect(avecPreview(href, CHARGE)).toBe(`/especes?previewer=1&preview=${encodeURIComponent(CHARGE)}`)
  })

  it('href vide', () => {
    expect(avecPreview('', CHARGE)).toBe('')
  })
})

describe('BAS-1bis / AC3 — position et encodage', () => {
  it('href nu : le paramètre est ajouté avec `?`', () => {
    expect(avecPreview('/especes', CHARGE)).toBe(`/especes?preview=${encodeURIComponent(CHARGE)}`)
  })

  it('href avec query : le paramètre est ajouté avec `&`, APRÈS l’existant', () => {
    expect(avecPreview('/territoires?stats=a,b', CHARGE)).toBe(
      `/territoires?stats=a,b&preview=${encodeURIComponent(CHARGE)}`
    )
  })

  it('href avec fragment : le paramètre s’insère AVANT le `#` (PiluleStatutCarte)', () => {
    expect(avecPreview('/espece/60585#statuts-espece', CHARGE)).toBe(
      `/espece/60585?preview=${encodeURIComponent(CHARGE)}#statuts-espece`
    )
  })

  it('href avec query ET fragment', () => {
    expect(avecPreview('/espece/60585?from=/territoires#statuts-espece', CHARGE)).toBe(
      `/espece/60585?from=/territoires&preview=${encodeURIComponent(CHARGE)}#statuts-espece`
    )
  })

  it('⛔ percent-encodage des trois caractères base64 dangereux', () => {
    const sortie = avecPreview('/x', CHARGE)
    expect(sortie).toContain('%2B') // `+` — sinon lu comme ESPACE en x-www-form-urlencoded
    expect(sortie).toContain('%2F') // `/`
    expect(sortie).toContain('%3D') // `=`
    expect(sortie).not.toMatch(/preview=[^&#]*\+/)
  })

  it('la valeur relue par un consommateur est la charge d’origine', () => {
    const sortie = avecPreview('/x', CHARGE)
    const query = sortie.slice(sortie.indexOf('?') + 1)
    expect(new URLSearchParams(query).get('preview')).toBe(CHARGE)
  })
})
