// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story `backlog-bac-a-sable-admin-1bis-liens` (BAS-1bis) — **AC7, AC8, AC10 : les tests
 * NÉGATIFS, ceux qui protègent le plus.**
 *
 * Cette story fait voyager la configuration d'un prospect d'une page à l'autre. Trois familles
 * doivent rester rigoureusement propres, et chacune a une victime nommée :
 *
 * | Famille | Ce que coûterait la contamination |
 * |---|---|
 * | Snippet badge (`<a href>` en texte HTML, collé sur le site d'un tiers) | publier le décor d'un prospect sur un site qui n'est pas le sien |
 * | Liens de partage / d'intégration / QR codes | une URL **copiée, envoyée, imprimée** qui fige un décor de démonstration |
 * | `mailto:` | une URL corrompue, un client mail qui ne s'ouvre pas |
 *
 * ⇒ Le lien partageable **qui porte volontairement la configuration** est le livrable de
 * **BAS-4**, et il vient avec un bandeau d'aveu, une version dans la charge et un bouton
 * explicite. Ce n'est pas la même chose qu'un lien de partage qui embarquerait le décor par
 * accident (D6).
 */
import { describe, it, expect } from 'vitest'
import { render, screen } from '@testing-library/react'
import fs from 'node:fs'
import path from 'node:path'
import { stripComments } from '@/test/stripComments'
import { PreviewProvider } from '@/components/PreviewProvider'
import LienInterne from '@/components/LienInterne'
import { avecPreview } from '@/lib/previewLien'
import { especeFicheHref, taxonFicheHref, ficheCanonicalPath } from '@/lib/ficheRoutes'
import { generateTerritoireShareLink, generateEmbedUrl, generateComparisonShareLink } from '@/utils/urlUtils'
import { ecrireLienVueEspeces } from '@/lib/especes/lienVueEspeces'

const CHARGE = Buffer.from(
  JSON.stringify({ theme: { accent_color: '#a76528' }, editorial: { footer: 'Et demain? Vraiment..> oui' } })
).toString('base64')

const SRC = path.resolve(__dirname, '..', '..')
const code = (rel: string) => stripComments(fs.readFileSync(path.join(SRC, rel), 'utf8'))

// ─── AC7 — aucun lien SORTANT ne porte le preview ────────────────────────────

describe('BAS-1bis / AC7 — les fabriques d’URL partageables ignorent totalement le preview', () => {
  /**
   * Ces fabriques sont **pures** et ne reçoivent jamais le preview : la preuve est donc que leur
   * module ne connaît ni le helper, ni le hook, ni le nom du paramètre. Un test qui se
   * contenterait d'appeler la fonction serait vert même si quelqu'un y ajoutait une lecture du
   * header, puisque le test ne pose pas de header.
   */
  it.each([
    'utils/urlUtils.ts',
    'components/export/BadgeTerritoireCard.tsx',
    'components/export/SocialShareButtons.tsx',
    'components/export/ShareWelcomePopup.tsx',
    'lib/ficheRoutes.ts',
    // Story `backlog-especes-partage-vue-filtree` (D7) : le lien de vue de `/especes`.
    'lib/especes/lienVueEspeces.ts',
    'components/especes/PartagerVueBouton.tsx',
  ])('%s n’importe ni `avecPreview` ni `usePreviewHref`', (rel) => {
    const src = code(rel)
    expect(src).not.toMatch(/avecPreview/)
    expect(src).not.toMatch(/usePreviewHref/)
    expect(src).not.toMatch(/PREVIEW_QUERY_PARAM|previewParamCourant|x-preview-config/)
  })

  it('les 3 fabriques de liens partageables rendent une URL SANS `preview=`', () => {
    // ⛔ **L'URL du navigateur PORTE le preview au moment de l'appel** (corrigé en revue
    // adverse). Sans cette ligne, l'assertion était vraie **par construction** : aucun preview
    // n'existait dans le processus, et la même assertion serait restée verte sur une fabrique
    // qui recopierait `window.location.search` en entier dans le lien de partage. Le mode de
    // contamination réaliste n'est pas un `import avecPreview` — que le grep ci-dessus voit —
    // mais une lecture de l'URL courante : ce module en contient déjà une
    // (`applyFiltersFromURL`, `urlUtils.ts`).
    window.history.replaceState(null, '', `/territoire/com/80001?preview=${encodeURIComponent(CHARGE)}`)
    expect(window.location.search).toContain('preview=')
    const partage = generateTerritoireShareLink('com', '80001', {} as never, [])
    const embed = generateEmbedUrl('com', '80001', 'kpiCards', {} as never)
    const comparaison = generateComparisonShareLink('com', '80001', '80002', {} as never, [])
    for (const url of [partage, embed, comparaison]) {
      expect(url).not.toContain('preview=')
    }
  })

  it('le lien de VUE de `/especes` ne porte ni `preview`, ni `open`, ni un paramètre inconnu (D7)', () => {
    // Même précaution que ci-dessus : l'adresse courante PORTE le preview au moment de l'appel.
    window.history.replaceState(null, '', `/especes?preview=${encodeURIComponent(CHARGE)}&open=Animalia&x=1`)
    expect(window.location.search).toContain('preview=')
    const lien = ecrireLienVueEspeces({
      origin: window.location.origin,
      filtres: { selectedClasse: 'Aves' },
      racineVue: { kind: 'supra', rang: 'classe', lbNom: 'Aves' },
      repr: 'radial',
      reprDefaut: 'tree',
    })
    expect(lien).not.toMatch(/preview=|open=|[?&]x=/)
    expect([...new URL(lien).searchParams.keys()]).toEqual(['classe', 'zoom', 'repr'])
  })

  it('⛔ RENDU : sous provider actif, un lien SORTANT reste nu (AC7 exige un test de rendu)', () => {
    // Les trois assertions ci-dessus portent sur des fonctions pures. AC7 demande un rendu :
    // c'est la seule preuve qui couvre la contamination par un composant, pas par une fabrique.
    render(
      <PreviewProvider valeur={CHARGE}>
        <a href="https://exemple.fr/x" target="_blank" rel="noopener">
          sortant
        </a>
      </PreviewProvider>
    )
    const sortants = screen.getAllByRole('link').filter((a) => a.getAttribute('target') === '_blank')
    expect(sortants.length).toBeGreaterThan(0)
    for (const a of sortants) expect(a.getAttribute('href')).not.toContain('preview=')
    // Et la porte elle-même refuse l'absolu, quelle que soit la main qui l'appelle.
    expect(avecPreview('https://exemple.fr/x', CHARGE)).toBe('https://exemple.fr/x')
  })

  it('⛔ le chemin canonique de PARTAGE de fiche reste nu (c’est lui qui finit en QR code)', () => {
    expect(ficheCanonicalPath('espece', 60585)).not.toContain('preview=')
    expect(ficheCanonicalPath('famille', 187248)).not.toContain('preview=')
  })

  it('⛔ un `mailto:` n’est JAMAIS décoré, même sous preview actif', () => {
    // C'est la ligne du helper qui le garantit (D3) : une URL corrompue, c'est un client mail
    // qui ne s'ouvre pas.
    expect(avecPreview('mailto:?subject=Observatoire&body=x', CHARGE)).toBe(
      'mailto:?subject=Observatoire&body=x'
    )
  })

  it('⛔ le corps du `mailto:` de ShareWelcomePopup STRIPPE `preview` de l’URL courante', () => {
    // ⛔ Fuite RÉELLE trouvée en revue adverse : `buildMailtoHref` embarque
    // `window.location.href`, et `MAILTO_SECURITY_PARAMS` ne strippait pas `preview`. Sur
    // l'instance de démonstration, la configuration COMPLÈTE du prospect partait chez un tiers
    // dans un brouillon qu'il n'a pas relu — la ligne « `mailto:` » que ce fichier déclare
    // fermée en tête. Le test d'AC7 ne prouvait que l'absence d'`import avecPreview`.
    const src = code('components/export/ShareWelcomePopup.tsx')
    const liste = src.match(/const MAILTO_SECURITY_PARAMS = \[([^\]]*)\]/)
    expect(liste, 'MAILTO_SECURITY_PARAMS introuvable — la garde ne mord plus').not.toBeNull()
    expect(liste![1]).toContain("'preview'")
    // Preuve de FORME sur le mécanisme lui-même : `URLSearchParams.delete` retire bien le
    // paramètre d'une URL courante contaminée.
    const u = new URL(`https://demo/territoire/com/80001?meta=x&preview=${encodeURIComponent(CHARGE)}`)
    for (const p of ['pin', 'expires', 'lock', 'meta', 'cite', 'from', 'action', 'present', 'preview']) {
      u.searchParams.delete(p)
    }
    expect(u.toString()).not.toContain('preview=')
  })

  it('⛔ les deux liens SORTANTS de SocialShareButtons n’ont pas changé de nature', () => {
    // `window.open(shareUrl, '_blank', …)` et `window.location.href = 'mailto:…'` : deux
    // navigations impératives sortantes, toutes deux valvées et scannées par R2/R2bis depuis la
    // revue adverse (elles ne l'étaient par AUCUN rideau à la livraison).
    const src = code('components/export/SocialShareButtons.tsx')
    expect(src).toMatch(/window\.open\(shareUrl, '_blank'/)
    expect(src).toMatch(/window\.location\.href = `mailto:/)
    expect(src).not.toMatch(/avecPreview|usePreviewHref/)
  })

  it('⛔ le snippet badge (`<a href>` en texte HTML, destiné à un site TIERS) reste nu', () => {
    // Le badge n'est pas un lien du produit : c'est du HTML que l'utilisateur COLLE ailleurs.
    // La preuve est statique (le module ne connaît pas le preview) et de forme : son `href` sort
    // d'un paramètre, pas d'un décorateur.
    const src = code('components/export/BadgeTerritoireCard.tsx')
    expect(src).toMatch(/<a href="\$\{href\}"/)
    expect(src).not.toMatch(/avecPreview|usePreviewHref/)
  })
})

// ─── AC8 — la fabrique de chemins et le `?from=` ─────────────────────────────

describe('BAS-1bis / AC8 — `ficheRoutes.ts` est INCHANGÉ et le `?from=` reste un chemin nu', () => {
  it('⛔ le `?from=` produit sous preview est identique à celui produit sans preview', () => {
    // `parseFromHref` valide contre quatre regex ANCRÉES et rejette toute query string : un
    // `from` contaminé n'est pas « un peu long », il est **rejeté**, et le bouton retour renvoie
    // le visiteur à `/territoires` en silence (D5).
    expect(especeFicheHref(60585, '/territoire/com/80001')).toBe(
      '/espece/60585?from=%2Fterritoire%2Fcom%2F80001'
    )
    expect(taxonFicheHref('famille', 187248, '/especes')).toBe('/taxon/famille/187248?from=%2Fespeces')
  })

  it('le preview est réappliqué À LA SORTIE, sur le href rendu — jamais dans le `?from=`', () => {
    const href = especeFicheHref(60585, '/territoire/com/80001')
    const decore = avecPreview(href, CHARGE)
    // Le paramètre s'ajoute APRÈS le `from`, qui reste percent-encodé tel quel.
    expect(decore).toBe(`${href}&preview=${encodeURIComponent(CHARGE)}`)
    // Et la valeur du `from` relue est bien un chemin NU, que `parseFromHref` accepte.
    const params = new URLSearchParams(decore.slice(decore.indexOf('?') + 1))
    expect(params.get('from')).toBe('/territoire/com/80001')
  })

  it('⛔ `parseFromHref` rejette ce qu’une contamination produirait (contrôle anti-tautologie)', async () => {
    const { parseFromHref } = await import('@/lib/parseFromHref')
    expect(parseFromHref('/territoire/com/80001')).toBe('/territoire/com/80001')
    // La faute que D5 interdit : y mettre l'URL courante, preview compris.
    expect(parseFromHref(`/territoire/com/80001?preview=${CHARGE}`)).toBeNull()
  })
})

// ─── AC10 — le gate : sans le flag, rien ne se propage ───────────────────────

describe('BAS-1bis / AC10 — sans `SANDBOX_ADMIN_ENABLED`, AUCUN lien ne porte de preview', () => {
  /**
   * ⛔ **C'est la propriété qui rend cette story inerte sur un tenant payant.** Le middleware ne
   * pose le header que sous le flag ; le provider ne reçoit donc rien, et `usePreviewHref()` est
   * l'identité. Un producteur de liens qui aurait lu `useSearchParams()` aurait, lui, propagé le
   * paramètre sur TOUTE instance — l'URL porte `?preview=` que le flag soit posé ou non.
   */
  it('même avec `?preview=` dans l’URL, un `<LienInterne>` sort nu quand le header manque', () => {
    // Régime « pas de flag », fidèlement reproduit : l'URL du navigateur porte le paramètre…
    window.history.replaceState(null, '', `/especes?preview=${encodeURIComponent(CHARGE)}`)
    expect(window.location.search).toContain('preview=')
    // …mais la valeur du provider vient du HEADER, que le middleware n'a pas posé, donc `null`.
    render(
      <PreviewProvider valeur={null}>
        <LienInterne href="/territoires">x</LienInterne>
      </PreviewProvider>
    )
    expect(screen.getByRole('link').getAttribute('href')).toBe('/territoires')
  })

  it('⚠️ contrôle anti-tautologie : le MÊME rendu, header posé, décore bien le lien', () => {
    // Sans lui, le test ci-dessus serait vert sur un composant qui ne décore JAMAIS rien.
    render(
      <PreviewProvider valeur={CHARGE}>
        <LienInterne href="/territoires">y</LienInterne>
      </PreviewProvider>
    )
    expect(screen.getAllByRole('link').at(-1)!.getAttribute('href')).toBe(
      `/territoires?preview=${encodeURIComponent(CHARGE)}`
    )
  })

  it('⛔ aucun module de la story ne lit `?preview=` depuis l’URL du navigateur', () => {
    for (const rel of [
      'components/PreviewProvider.tsx',
      'components/LienInterne.tsx',
      'lib/previewLien.ts',
      'lib/previewLienServeur.ts',
    ]) {
      expect(code(rel)).not.toMatch(/useSearchParams|window\.location\.search|nextUrl\.searchParams/)
    }
  })
})
