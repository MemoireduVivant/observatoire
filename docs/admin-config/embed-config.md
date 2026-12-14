# Sites autorisés à afficher les graphiques (`embed_config`)

> Story `backlog-embed-sites-autorises`. Les méta-patrons communs à toutes les clés sont écrits une fois dans [l'anatomie d'une clé `admin_config`](README.md). Cette page ne garde que ce qui est propre à la clé.

Quels **sites partenaires** peuvent afficher les graphiques de l'instance dans leurs pages (le « Code embed » copié par un visiteur, une iframe vers `/embed/*`). Clé `admin_config['embed_config'] = { frame_ancestors: string[] }`, réglée depuis Territoires › Boutons et filtres (`/admin/territoires/boutons-et-filtres`), carte « Sites autorisés à afficher vos graphiques », juste sous l'option « Intégrer un graphique sur un autre site ». **Défaut : aucun site tiers, aucune ligne DB requise.** Une instance vierge sert `frame-ancestors 'self'`, comme depuis la story 19-0.

## Forme

- Une entrée valide est une **origine `https://` stricte** : `https://` + hôte ASCII (labels `[a-z0-9-]`, au moins un point) + port optionnel `1-65535`, slash final toléré, 253 caractères au plus, 20 entrées au plus.
- **Refusé à l'écriture (422)** : `http://`, l'hôte nu, tout joker (`*`, `https://*.exemple.fr`), un chemin, une query, un fragment, `user@`, `'self'` / `'none'` et tout mot-clé entre quotes, `data:` / `blob:`, un IDN non ASCII (saisir le punycode), un espace, `;`, `,`, une quote, CR ou LF. Schéma Zod `.strict()`.
- **Pas de joker** (D3) : une ligne = un site que le gestionnaire connaît. `www.exemple.fr` et `exemple.fr` sont deux sites, l'écran le dit.
- **`'self'` n'est jamais stocké** (D4) : la sérialisation l'ajoute d'office.
- La regex vit **une seule fois**, dans le noyau (`ORIGINE_AUTORISEE`) ; le schéma d'écriture et l'aide à la saisie de l'écran l'importent.

## Résolveurs

- **Noyau pur, sans `pool`** : [`src/lib/embed/embedConfigCore.ts`](../../src/lib/embed/embedConfigCore.ts). `resolveEmbedConfig(raw)` (ne lève jamais : minuscules, slash final retiré, dédoublonnage, entrées invalides écartées, coupe à 20 ; valeur malformée ⇒ défaut), `serialiserFrameAncestors(liste)` (valeur de l'en-tête, qui **revalide** chaque entrée), `simplifierSaisieOrigine(saisie)` (aide de l'écran).
- **Lecteur serveur** : [`src/lib/embed/embedConfig.ts`](../../src/lib/embed/embedConfig.ts). `getEmbedConfig()` (résolu, pour le middleware) et `getEmbedConfigStored()` (brut, `null` si jamais réglé, pour l'écran). Cache du processus, TTL 30 s, une seule requête en vol.
- **L'en-tête est posé par le proxy** ([`src/proxy.ts`](../../src/proxy.ts), runtime Node, sans clé `runtime` depuis Next 16), sur `/embed` et `/embed/*` seulement : le lecteur y est chargé par `import()` dynamique, sur cette branche uniquement et la lecture est bornée à 1 s. Ce n'est pas un Server Component : une page App Router ne pose pas d'en-tête de réponse et `frame-ancestors` est ignoré dans une CSP `<meta>` (amendement de l'ADR-19-10).
- `resolveEmbedFrameAncestors` ([`frameAncestors.ts`](../../src/lib/embed/frameAncestors.ts)) délègue à `serialiserFrameAncestors`.

## Repli : fermé, `'self'`

Clé absente, valeur illisible, base injoignable, erreur ou lecture de plus d'une seconde : `frame-ancestors 'self'`. C'est le **sens inverse** de `perimetre_regnes` (statu quo ouvert) : ici, ouvrir par défaut serait ouvrir au clickjacking.

Toute sortie respecte `^frame-ancestors 'self'( https://[^\s;,']+)*$` : une valeur écrite en SQL à la main ne peut injecter ni une directive ni un saut de ligne.

## Aucun `frame-ancestors` statique

`next.config.js` ne pose plus de `Content-Security-Policy` sur `/embed/:path*` (il garde `X-Content-Type-Options`, `Referrer-Policy`, `Permissions-Policy` et toujours pas `X-Frame-Options`). Le reste du site garde `X-Frame-Options: DENY`. `netlify.toml` ne pose plus `frame-ancestors *` sur `/*`, qui neutralisait `DENY` sur tout le site.

⛔ Ne jamais en remettre un : un navigateur applique **toutes** les CSP reçues et un `'self'` statique annulerait la liste sans aucune erreur. Gardé par `src/lib/embed/__tests__/frameAncestors.test.ts`.

## Propagation : 30 secondes, et son corollaire

Le proxy charge **sa propre copie du module**, mais le cache et le pool `pg` vivent dans l'état du processus ([data-loading.md](../data-loading.md#état-de-processus--le-pool-et-les-caches-en-mémoire)) : sur le processus qui sert l'écriture, `invalidateEmbedConfigCache()` (appelé par `invaliderApresEcriture`) atteint aussi la lecture du proxy. Sur tout autre processus (plusieurs conteneurs, fonctions Netlify), le cache expire par TTL seul. La promesse reste donc la borne : un site ajouté ou retiré devient effectif **sous 30 s**. Corollaire : **un partenaire retiré peut encore encadrer pendant 30 s.** L'écran le dit (« Un changement s'applique sous 30 secondes après l'enregistrement. »).

## La barrière d'accès prime (D2)

Sur une instance protégée par mot de passe (`site_access`), un site autorisé peut encadrer la page, qui affiche « Contenu réservé » : le cookie d'accès (`SameSite=Lax`) n'est jamais envoyé dans une iframe tierce. Aucune API de données n'est ouverte par cette clé. L'écran affiche un avertissement, avec un lien vers Sécurité, sans rien bloquer. Voir [site-access.md](site-access.md).

## Une iframe en `sandbox` doit permettre les fenêtres

Le code d'intégration que l'observatoire génère (`<iframe src=… allowfullscreen>`, dans `src/components/ZoneDashboards.tsx` et `src/app/territoire/[type]/[code]/TerritoirePageClient.tsx`) ne pose pas d'attribut `sandbox`. Un site partenaire qui en ajoute un doit y permettre **`allow-popups allow-popups-to-escape-sandbox`** : sans eux, le lien « Code source » du bas du graphique, qui s'ouvre dans un nouvel onglet et qui est la seule offre du code source dans la vue intégrée, ne s'ouvre pas, sans message. Les autres jetons dont le graphique a besoin dans une iframe isolée (scripts, requêtes vers l'instance) n'ont pas été mesurés.

## Indépendante de `chart_embed`

L'en-tête ne lit que `embed_config`. Le flag `features.chart_embed` décide seul si la page embed rend « Embed désactivé » ou le graphique. Le middleware ne lit pas `features`. Option éteinte, la carte de l'écran reste visible mais grisée et la liste est conservée.

## Server-only, refusée au preview

Dans `ALLOWED_API_KEYS` et `CLES_REGLAGES_SERVEUR`, **absente de `PUBLIC_CONFIG_KEYS`** et de `previewAdminConfigSchema` (D5) : un lien `?preview=` ne doit jamais pouvoir élargir le cadrage et il n'y a rien à prévisualiser (le cadrage se joue chez le site parent). L'écran la reçoit en props de sa page serveur, avec son jeton de version et sa date et l'enregistre dans le même lot que `features_territoire` et `filters_config`.

## Non couvrable en E2E

Le serveur Playwright tourne sans base : la lecture échoue, donc `'self'` partout. La preuve de la branche configurée est unitaire (`src/__tests__/middleware.embed.test.ts`, lecteur mocké), puis terrain (AC18 de la story : un vrai domaine tiers, sur une instance ouverte).

## Netlify

Sur Netlify, le middleware Node passe par les Edge Functions, sans `fs` ni addons natifs et `pg` en TCP n'y est pas vérifié. Le repli garantit `'self'` si la lecture échoue : **fermé, jamais cassé**. Aucune promesse de fonctionnement de la liste sur Netlify.

## Aucun cache partagé sur `/embed`

Tant que la question Q4 de l'epic 19 (`Cache-Control` public sur `/embed`) n'est pas tranchée, **aucun cache partagé** sur `/embed` : une réponse mise en cache emporterait son en-tête CSP et le délai de propagation deviendrait le TTL du CDN. Q4 se traite avant la première intégration sur un site à fort trafic (pool `pg` à `max: 5`).

## Clé de table, jamais une VM

Jamais dans `HEALTH_EXPECTED_VMS`.
