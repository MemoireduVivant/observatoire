// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Tests — borne des SVG acceptés (story `backlog-images-admin-config`, T5/AC6/D5).
 *
 * ⚠️ Sonde de mutation (T11-b) : accepter un SVG portant `<script>` doit faire rougir ce
 * fichier ; rastériser un SVG doit faire rougir `imageCompression.test.ts` (AC5).
 */
import { describe, it, expect } from 'vitest'
import {
  CONSTRUCTIONS_SVG_INTERDITES,
  constructionSvgInterdite,
  estSvgEnLigne,
  refusSvgDangereux,
  svgAcceptable,
  texteSvgEnLigne,
} from '../svgSafety'

function enLigne(svg: string): string {
  return `data:image/svg+xml;base64,${Buffer.from(svg, 'utf8').toString('base64')}`
}

const SVG_SAIN =
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><path d="M0 0h24v24H0z"/></svg>'

// ─── Reconnaissance de la forme ──────────────────────────────────────────────

describe('estSvgEnLigne / texteSvgEnLigne', () => {
  it('reconnaît un SVG en ligne base64 et le décode', () => {
    const v = enLigne(SVG_SAIN)
    expect(estSvgEnLigne(v)).toBe(true)
    expect(texteSvgEnLigne(v)).toContain('<path')
  })

  it('ne voit pas de SVG dans un PNG en ligne', () => {
    expect(estSvgEnLigne('data:image/png;base64,AAAA')).toBe(false)
    expect(texteSvgEnLigne('data:image/png;base64,AAAA')).toBeNull()
  })

  it('ne voit pas de SVG dans une URL http (non inspectable, portée assumée)', () => {
    expect(estSvgEnLigne('https://exemple.fr/logo.svg')).toBe(false)
    expect(constructionSvgInterdite('https://exemple.fr/logo.svg')).toBeNull()
  })
})

// ─── Le cas nominal : un SVG propre passe ────────────────────────────────────

describe('SVG sain', () => {
  it('un logo SVG ordinaire est accepté', () => {
    expect(svgAcceptable(enLigne(SVG_SAIN))).toBe(true)
    expect(refusSvgDangereux(enLigne(SVG_SAIN))).toBeNull()
  })

  it('⚠️ HORS PÉRIMÈTRE DÉCLARÉ : une référence EXTERNE est acceptée', () => {
    // ⛔ Le cas s'intitulait « le `xmlns="http://…"` ne déclenche PAS le motif d'URL
    //    externe » et prétendait donc vérifier l'absence d'un faux positif — sur un motif
    //    QUI N'EXISTE PAS dans `CONSTRUCTIONS_SVG_INTERDITES`. Il serait resté vert quel que
    //    soit le comportement, et il laissait croire à une garde absente. Relevé en revue
    //    adverse le 2026-09-13.
    //
    // ⚠️ **Le trou n'est pas refermé ici, et c'est un arbitrage, pas un oubli** : TOUT SVG
    //    porte `xmlns="http://www.w3.org/2000/svg"`, donc un motif naïf sur `http` refuserait
    //    la totalité des logos. Un refus correct demande de distinguer l'espace de noms d'une
    //    référence de contenu (`href`, `xlink:href`, `url(…)`), c'est-à-dire de lire la
    //    structure XML — ce que ce module a délibérément renoncé à faire.
    //
    // ⇒ Ce cas EXISTE pour rendre le hors-périmètre visible et exécutable : le jour où la
    //    garde est ajoutée, il rougit, et son auteur vient lire ce commentaire. Consigné en
    //    travail différé (`IMG-G`).
    const externe = '<svg xmlns="http://www.w3.org/2000/svg"><image href="https://tiers.example/p.png"/></svg>'
    expect(svgAcceptable(enLigne(externe))).toBe(true)
    // Et le faux positif que l'ancien titre visait vraiment reste, lui, bien couvert :
    expect(svgAcceptable(enLigne(SVG_SAIN))).toBe(true)
  })

  it('un `<style>` CSS ne suffit pas à refuser (CSS n’exécute pas de script)', () => {
    const v = enLigne('<svg xmlns="x"><style>.a{fill:red}</style><rect/></svg>')
    expect(svgAcceptable(v)).toBe(true)
  })

  it('une référence INTERNE (href="#id") est acceptée', () => {
    const v = enLigne('<svg xmlns="x"><use href="#glyphe"/></svg>')
    expect(svgAcceptable(v)).toBe(true)
  })
})

// ─── AC6 — les constructions refusées ────────────────────────────────────────

describe('AC6 — refus des constructions exécutables', () => {
  it('refuse <script>', () => {
    const v = enLigne('<svg xmlns="x"><script>alert(1)</script></svg>')
    expect(constructionSvgInterdite(v)).toBe('<script>')
    expect(refusSvgDangereux(v)).toMatch(/<script>/)
  })

  it('refuse <foreignObject>', () => {
    const v = enLigne('<svg xmlns="x"><foreignObject><b/></foreignObject></svg>')
    expect(constructionSvgInterdite(v)).toBe('<foreignObject>')
  })

  it('⛔ refuse un <script> en MAJUSCULES (évasion par la casse)', () => {
    expect(svgAcceptable(enLigne('<svg xmlns="x"><SCRIPT>x</SCRIPT></svg>'))).toBe(false)
  })

  it('⛔ refuse un <script> PRÉFIXÉ d’un namespace (`<svg:script>`)', () => {
    // L'évasion la plus connue : un motif `/<script/` nu ne la voit pas.
    expect(svgAcceptable(enLigne('<svg xmlns:svg="x"><svg:script>x</svg:script></svg>'))).toBe(false)
  })

  it('⛔ refuse un <script> séparé par un espace (`< script`)', () => {
    expect(svgAcceptable(enLigne('<svg xmlns="x">< script>x</script></svg>'))).toBe(false)
  })

  it('refuse un gestionnaire d’événement en attribut (onload=)', () => {
    const v = enLigne('<svg xmlns="x" onload="alert(1)"><rect/></svg>')
    expect(constructionSvgInterdite(v)).toMatch(/gestionnaire/)
  })

  // ⛔ Les deux évasions ci-dessous ÉTAIENT ACCEPTÉES par la liste noire livrée, et les
  //    cas de test d'origine ne pouvaient pas les voir : ils n'essayaient que la forme
  //    précédée d'une espace, et le texte non encodé. Relevées en revue adverse le
  //    2026-09-13, reproduites avant correction.
  it('⛔ refuse un gestionnaire d’événement séparé par un SLASH (`<svg/onload=`)', () => {
    // Un analyseur HTML traite `/` comme séparateur d'attributs : `onload` s'exécute.
    const v = enLigne('<svg xmlns="x"/onload="alert(1)"><rect/></svg>')
    expect(constructionSvgInterdite(v)).toMatch(/gestionnaire/)
  })

  it('refuse une URL javascript:', () => {
    const v = enLigne('<svg xmlns="x"><a href="javascript:alert(1)"><rect/></a></svg>')
    expect(constructionSvgInterdite(v)).toMatch(/javascript/)
  })

  it.each([
    ['décimale', '&#106;avascript:alert(1)'],
    ['hexadécimale', '&#x6a;avascript:alert(1)'],
  ])('⛔ refuse un `javascript:` obfusqué par une entité %s', (_nom, href) => {
    // Le scan lit le XML BRUT : sans cette garde, le motif `javascript:` ne voit rien,
    // alors que tout analyseur XML/HTML décode l'entité et rend l'URL exécutable.
    const v = enLigne(`<svg xmlns="x"><a href="${href}"><rect/></a></svg>`)
    expect(constructionSvgInterdite(v)).toMatch(/entité/)
  })

  it.each([
    ['une esperluette de titre', '<title>Faune &amp; Flore</title>'],
    ['des chevrons et guillemets', '<desc>a &lt; b &gt; c &quot;d&quot; &apos;e&apos;</desc>'],
  ])('⚠️ ACCEPTE les 5 entités XML prédéfinies — %s', (_nom, fragment) => {
    // ⛔ AC négatif : refuser toute entité ferait rejeter les logos de tout exportateur
    //    (Inkscape, Illustrator) dès qu'un titre porte une esperluette. Un faux positif
    //    de masse serait pire que le trou qu'on vient de fermer.
    expect(svgAcceptable(enLigne(`<svg xmlns="x">${fragment}<rect/></svg>`))).toBe(true)
  })

  it('refuse une déclaration d’entité XML (XXE / billion laughs)', () => {
    const v = enLigne('<!DOCTYPE svg [<!ENTITY a "b">]><svg xmlns="x"/>')
    expect(constructionSvgInterdite(v)).toMatch(/entité/)
  })

  it('refuse <iframe>, <embed>, <object>, <handler>', () => {
    for (const balise of ['iframe', 'embed', 'object', 'handler']) {
      expect(
        svgAcceptable(enLigne(`<svg xmlns="x"><${balise}/></svg>`)),
        `<${balise}> devrait être refusé`,
      ).toBe(false)
    }
  })

  it('le message NOMME la construction trouvée (jamais « fichier invalide »)', () => {
    const msg = refusSvgDangereux(enLigne('<svg xmlns="x"><script/></svg>'))!
    expect(msg).toContain('<script>')
    expect(msg).not.toMatch(/invalide/i)
  })
})

// ─── Portée : ce que le module ne fait PAS, écrit noir sur blanc ──────────────

describe('portée assumée', () => {
  it('un base64 indécodable ne produit AUCUN refus (validation d’un autre étage)', () => {
    // `IMAGE_VALUE_RE` refuse déjà l'alphabet non-base64. Refuser ici produirait un message
    // faux (« votre SVG contient un script ») sur un fichier simplement tronqué.
    expect(constructionSvgInterdite('data:image/svg+xml;base64,###')).toBeNull()
  })

  it('tous les motifs déclarés portent un libellé non vide', () => {
    for (const c of CONSTRUCTIONS_SVG_INTERDITES) {
      expect(c.libelle.length).toBeGreaterThan(2)
    }
  })

  it('anti-tautologie — chaque motif déclaré mord sur au moins un cas réel', () => {
    // Sans ça, un motif mal écrit (qui ne matche jamais) resterait vert pour toujours.
    const echantillons: Record<string, string> = {
      '<script>': '<script/>',
      '<foreignObject>': '<foreignObject/>',
      '<iframe>': '<iframe/>',
      '<embed>': '<embed/>',
      '<object>': '<object/>',
      '<handler>': '<handler/>',
      'un gestionnaire d’événement (attribut on…=)': '<svg onload="x"/>',
      'une URL javascript:': '<a href="javascript:x"/>',
      'une déclaration d’entité XML (<!ENTITY)': '<!ENTITY a "b">',
      'une référence d’entité XML (&#…; ou &nom;)': '<a href="&#106;avascript:x"/>',
    }
    for (const { libelle } of CONSTRUCTIONS_SVG_INTERDITES) {
      const cas = echantillons[libelle]
      expect(cas, `aucun échantillon pour « ${libelle} »`).toBeDefined()
      expect(
        svgAcceptable(enLigne(`<svg xmlns="x">${cas}</svg>`)),
        `le motif de « ${libelle} » ne mord sur rien`,
      ).toBe(false)
    }
  })
})
