// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story `backlog-bac-a-sable-admin-4-partage` (BAS-4, D7, AC8) — **l'aveu d'un lien de
 * configuration mort.**
 *
 * ⛔ **Rédaction VERBATIM. Ne pas reformuler, et surtout ne pas la rendre plus affirmative.**
 * Elle ne promet rien et **n'affirme aucune cause CERTAINE** : le code sait qu'un `?preview=`
 * était là et qu'il a été rejeté, il ne sait pas *pourquoi*. Le texte propose donc **deux
 * hypothèses au conditionnel** (« il a peut-être été tronqué, ou… ») et jamais un diagnostic.
 * ⛔ La rédaction actée en BAS-0 — « ce lien a été créé avec une version antérieure du
 * back-office » — désignait UNE cause, à l'indicatif : elle est fausse dans le cas de loin le
 * plus fréquent (une URL tronquée par un copier-coller), et un aveu qui se trompe de cause coûte
 * un diagnostic. ⚠️ Ne pas relire cette note comme « le composant ne nomme aucune cause » : il
 * en nomme deux, sans trancher. C'est la nuance, et elle est le contrat.
 *
 * ⛔ Les interdits de rédaction de BAS-0 restent en vigueur : **jamais** « tous les réglages
 * sont disponibles », « démonstration complète », « les 32 paramètres », « lien permanent ».
 *
 * ⛔ **AUCUN import de `lucide-react` ici, et ce n'est pas une préférence.** Ce composant est un
 * Server Component rendu par le `RootLayout`, donc dans l'arbre de **chaque** page — y compris
 * les 13 pages que Next prérend statiquement. Un `import { AlertTriangle } from 'lucide-react'`
 * y fait échouer le prerender de `/especes` avec un
 * `TypeError: Cannot read properties of undefined (reading 'call')` du runtime webpack, qui ne
 * nomme ni le module ni la cause (mesuré le 2026-09-04). L'échec est **bruyant au build** — donc
 * ce n'est pas un invariant — mais il coûte un diagnostic complet à qui ne l'a jamais vu, d'où
 * cette note. L'icône est donc un SVG **inline** : zéro dépendance, zéro octet de bundle client.
 * (Le bandeau ADMIN, lui, est un Client Component : `lucide-react` y est sans danger.)
 *
 * ⚠️ Il vit sur le **PUBLIC**, pas dans l'admin, et n'est pas gaté sur `SANDBOX_ADMIN_ENABLED` :
 * sans le flag le middleware ne pose pas le header, donc le prédicat est faux et ce composant
 * n'est jamais rendu. **Inerte par construction, pas par condition.**
 */
export function PreviewRejeteBanner() {
  return (
    <div
      role="status"
      aria-live="polite"
      className="bg-amber-100 text-amber-900 border-b border-amber-300 text-center text-xs py-2 px-4 flex items-center justify-center gap-2"
    >
      <svg
        width="14"
        height="14"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
        className="shrink-0"
        aria-hidden="true"
      >
        <path d="m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3" />
        <path d="M12 9v4" />
        <path d="M12 17h.01" />
      </svg>
      <span>
        Ce lien de configuration n’a pas pu être appliqué. Il a peut-être été tronqué, ou il a
        été créé avant une évolution du back-office. La page s’affiche avec la configuration de
        l’observatoire.
      </span>
    </div>
  )
}
