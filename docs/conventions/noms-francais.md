# Les noms français des taxons

Comment relire, corriger ou compléter les noms français que l'observatoire affiche pour un taxon : « Oiseaux » pour *Aves*, « Grèbes » pour *Podicipedidae*, « Lucane cerf-volant » pour *Lucanus cervus*.
Le lecteur est un naturaliste ou un mainteneur : la liste se corrige sans lire le code.

Origine : série `backlog-noms-fr` (cadrage du 2026-10-21, décisions D-N1 à D-N15), story `backlog-noms-fr-1`.

---

## La règle d'affichage

Partout où un taxon s'affiche, le nom français vient en premier et le nom latin en second. Sans nom français, le latin seul : jamais deux fois le même nom, jamais une case vide.

| Taxon | Principal | Second |
|---|---|---|
| classe *Aves* | Oiseaux | Aves |
| famille *Succineidae*, absente de la liste | Succineidae | rien |
| espèce *Gonepteryx rhamni* | Citron | *Gonepteryx rhamni* |

Seule la chaîne affichée change. Les filtres, les liens partagés, les exports et les réglages de l'admin gardent le nom latin (ou le `cd_ref`) : traduire une valeur casserait les liens déjà envoyés.

**Typographie** (Code de nomenclature) : le latin s'écrit en italique du genre jusqu'en dessous (*Succinea putris*), en romain au-dessus (Succineidae, Chelonii).

## Le fichier

Une seule source : [`src/lib/nomsFr/noms-fr.tsv`](../../src/lib/nomsFr/noms-fr.tsv), un fichier texte à colonnes séparées par des tabulations, qu'un tableur ouvre et enregistre.

| Colonne | Contenu |
|---|---|
| `cd_ref` | Le `cd_ref` TaxRef du taxon. Obligatoire pour une espèce. Vide pour un rang supra que TaxRef ne porte pas sous ce nom à ce rang (jamais deviné). |
| `rang` | `regne`, `phylum`, `classe`, `ordre`, `famille` ou `espece`. |
| `lb_nom` | Le nom latin exact, majuscule comprise (« Podicipedidae »). |
| `nom_fr` | Le nom français à afficher. |
| `source` | `seed-2026-06-23` (liste d'origine), `taxref-relu` (nom TaxRef relu et validé), `inat-relu` (nom commun iNaturalist relu et validé), `editorial` (nom choisi par un relecteur, sa source dans la note de relecture). |
| `alias` | Vide le plus souvent. Pour un rang supra, les noms que la recherche trouve sans jamais les afficher, séparés par `\|` : le nom savant que le nom d'usage remplace (« Passériformes » pour Passereaux). Refusé s'il est identique au nom ou au latin, ou posé sur une espèce. |

Les lignes se trient par rang (règne → espèce), puis par `lb_nom`.

Une ligne `espece` est une **surcharge** : elle remplace le premier nom TaxRef de l'espèce partout, fiche comprise. Aucun nom TaxRef ne disparaît pour autant : les autres restent dans « Aussi appelé » et restent cherchables. Son `cd_ref` est celui du **taxon de référence** (`cd_ref = cd_nom` dans TaxRef), jamais celui d'un synonyme : les données se regroupent par `cd_ref`, une surcharge posée sur un synonyme ne serait jamais lue.

## Choisir un nom

1. **Rien d'inventé.** Chaque ligne nouvelle cite sa source : TaxRef relu, ou une référence que le relecteur nomme dans sa note.
2. **Le nom d'usage** pour un rang supra : Grèbes, Passereaux, Tortues, quand un seul nom couvre tout le groupe ; sinon la francisation savante reste (*Anatidae* : « Anatidés », faute d'un nom pour canards, oies et cygnes). Une liste (« Ibis, Spatules », « Hérons et apparentés ») n'est pas un nom. Quand le nom d'usage remplace un nom savant, celui-ci passe en `alias` : il reste cherchable.
3. **Un nom identique au latin est rejeté** (« Lamiales » pour *Lamiales*) : ce n'est pas un nom français, l'affichage montre déjà le latin.
4. **28 caractères au plus** pour un rang supra : c'est le titre d'une fiche taxon, sans dimensionnement adaptatif. Le test `taxonLabelsFr.test.ts` désigne la ligne qui dépasse.
5. Les noms régionaux (picard, occitan…) n'entrent pas : la liste est commune à toutes les instances.

## Relire : la chaîne d'enrichissement

Rejouable sur n'importe quelle instance (la base est celle de `.env.local`, en lecture seule). Les fichiers s'écrivent dans `sorties/noms-fr/` à la racine du dépôt, un dossier que git ignore. `<base>` est le `DB_NAME` de l'environnement, sinon de `.env.local`. Chaque étape lit par défaut le fichier que la précédente a écrit et s'arrête en le disant s'il manque. Un chemin passé en argument remplace le défaut. Sept étapes, dans l'ordre :

| Étape | Commande | Ce qu'elle produit |
|---|---|---|
| 1. Brouillon | `npx tsx scripts/noms-fr/brouillon.ts` | `sorties/noms-fr/relecture-<base>.csv` : les valeurs supra des données absentes du fichier, triées par rang puis par observations, avec le `nom_vern` TaxRef du taxon de référence (`brouillon_taxref`). Les espèces dont le nom principal garde une parenthèse ou porte plusieurs noms (top 100). Les entrées existantes, nom actuel prérempli. |
| 2. iNaturalist | `npx tsx scripts/noms-fr/enrichir-inat.ts` | `relecture-<base>-inat.csv` : les mêmes lignes, plus `inat_fr`, `inat_en`, `inat_id`, `inat_note`. Cache à côté, `relecture-<base>-inat.cache.json` (non versionné) : une coupure reprend où elle s'était arrêtée. |
| 3. GBIF et accord | `npx tsx scripts/noms-fr/enrichir-gbif.ts` | `relecture-<base>-sources.csv` : `gbif_fr` (les noms français que GBIF agrège, chacun avec sa source), puis `proposition`, `accord`, `confiance`. Cache à côté, `relecture-<base>-sources.gbif.cache.json` (non versionné). |
| 4. Wikipédia | `npx tsx scripts/noms-fr/enrichir-wiki.ts` | `relecture-<base>-sources-wiki.csv`, toutes les sources réunies : `wiki_fr` (les noms que le premier paragraphe introduit) et `wiki_phrase` (la phrase d'origine), l'accord recalculé, les lignes triées dans l'ordre de relecture (bloc, rang, confiance forte d'abord, observations). Aucune requête réseau : l'introduction est lue dans `taxon_descriptions`, la table du panneau « À propos ». |
| 5. Liste courte | `npx tsx scripts/noms-fr/valider.ts liste` | `relecture-<base>-a-valider.csv`, **le fichier à relire** : seulement ce qui passe les règles de forme (deux sources d'accord au moins pour un nom manquant, pas de liste, 28 caractères, pluriel, différent du latin), en quatre blocs : `changement` (nom d'usage d'une entrée existante, l'ancien nom en alias), `manquant`, `surcharge` (espèce), `identique-latin` (à retirer). Nom retenu, alias et source préremplis, `decision` à `garder`. |
| 6. Relecture | un tableur | pour chaque ligne : `garder`, `rejeter`, ou corriger `nom_retenu` (source `editorial`). Une ligne laissée `a-trancher` bloque l'étape suivante. |
| 7. Intégration | `npx tsx scripts/noms-fr/valider.ts integrer`, puis `npm run noms-fr:generer` | les lignes gardées entrent au TSV avec leur source et leurs alias. Le script liste les lignes modifiées. Il refuse une décision oubliée, un nom hors règles, une source inconnue. La décision du bloc `identique-latin` vaut pour toutes les lignes du TSV dont le nom est le latin, observées ou non. |

**Les sources et ce qu'elles valent** (mesuré le 2026-10-22 sur une base régionale en service) :

- **TaxRef** (`nom_vern` du taxon de référence) : bon sur les groupes très visibles, bruité ailleurs. Souvent un nom d'individu au singulier (« Guêpe-coucou » pour les Chrysididae), parfois une liste (« Ibis, Spatules »), souvent vide : 80 propositions sur 772 familles manquantes.
- **iNaturalist** (`api.inaturalist.org/v1/taxa?q=<latin>&locale=fr`, champ `preferred_common_name`) : des noms de groupe au pluriel, la convention D-N9 (« Pouillots », « Sauterelles », « Guêpes dorées ») : 371 propositions sur 772 familles. Correspondance exacte du nom ET du rang, sinon rien (`inat_note` dit pourquoi : autre rang, introuvable, homonymes). Pièges : des listes déguisées (« Hérons et apparentés »), des noms trop larges (« Champignons et lichens »), des minuscules (« plantes ») à recapitaliser. Une requête par seconde, en-tête `User-Agent` identifié.
- **GBIF** (`species/match` puis `vernacularNames`, langue `fra`) : agrège TaxRef, le Catalogue of Life, ITIS, en citant la source. Il sert surtout à CONFIRMER : un nom d'iNaturalist qu'aucune autre source ne connaît est souvent une traduction de l'anglais (« Perlides vertes » pour *Green Stoneflies*).
- **Le premier paragraphe Wikipédia FR** (celui du panneau « À propos ») : la meilleure référence d'usage, quand il cite le nom. Tournures repérées : le nom avant le latin (« Les lestes (Lestidae) »), la parenthèse après (« Les Tettigoniidae (Sauterelles) »), « appelés », « nommés », « connus sous le nom de », « noms vernaculaires ». Il donne aussi les noms savants (« Falconidés »), utiles comme alias. Un peu de bruit : la phrase est recopiée pour juger sur pièce.
- **Wikidata (titres, libellés, propriété P1843) : inutile pour un rang supra**, il ne rend que le latin. Ne pas réessayer sans fait nouveau.

**L'indice d'accord** compte les sources INDÉPENDANTES qui donnent le même nom, à la casse, aux accents et au pluriel près (TaxRef une fois, qu'il vienne du brouillon ou de GBIF) : `forte` à partir de deux, `a-verifier` avec une seule (typiquement iNaturalist seul), `aucune` sans nom. La `proposition` est le nom le plus partagé, celui d'iNaturalist à égalité. Elle reste une proposition : « Acridiens » (Wikipédia, GBIF) peut l'emporter sur « Criquets » (iNaturalist) et c'est au relecteur de choisir le nom d'usage.

Mesure sur cette base (2026-10-22, 1 054 lignes) : confiance forte pour 366 lignes, à vérifier pour 302, aucune pour 386. Les valeurs supra manquantes en confiance forte portent 80 % des observations des valeurs manquantes, celles à vérifier 14 % : les trous sans aucune proposition sont des groupes peu observés.

## Relire ligne à ligne

Pour chaque ligne : garder, corriger ou rejeter. Une ligne gardée entre dans `noms-fr.tsv` avec sa `source` : `taxref-relu` ou `inat-relu` quand le nom retenu est la proposition de la source, `editorial` quand le relecteur l'a choisi lui-même (sa référence dans la note). Rien d'inventé : un nom sans source citée ne rentre pas.

## Après une modification

```
npm run noms-fr:generer
```

La commande relit le fichier et régénère `src/lib/nomsFr/nomsFr.genere.ts`. Elle refuse, ligne à l'appui : un taxon en double, un même nom latin avec deux noms français, un nom identique au latin, des lignes hors d'ordre. Le test `nomsFrGenere.test.ts` échoue si le fichier et le module généré divergent.

## Où en est l'affichage

La grille [`docs/noms-fr-inventaire.md`](../noms-fr-inventaire.md) liste chaque surface qui nomme un taxon, avec son verdict (`conforme`, `à corriger`, `latin assumé`, `hors périmètre`). Une surface neuve qui affiche un taxon y entre et dans la garde `src/lib/__tests__/nomsFrTaxonsCablage.test.ts`.

## La recherche

Accents et casse sont indifférents : « pieride du ner » trouve « Piéride du Nerprun ». Le nom d'un rang supra, ses alias et la surcharge d'une espèce se cherchent dans le fichier (`normaliserRecherche`), le `nom_vern` et le latin d'une espèce en base, par `unaccent`. Une base qui n'a pas l'extension (une base `mdv-pipeline` peut ne pas l'avoir) garde une recherche d'espèces sensible aux accents : « pieride » n'y trouve pas « Piéride ». L'extension se crée à la copie des référentiels ([guide d'installation, étape 5](../installation.md#5-copier-les-référentiels-depuis-votre-base-geonature)).

**Les alias** se cherchent partout où se cherche un rang (la carte, les champs de rang de l'accueil Espèce, le champ « Groupe taxonomique » du territoire) et ne s'affichent nulle part ailleurs : ni titre, ni graphique, ni infobulle. Quand c'est un alias que la saisie a trouvé et ni le nom affiché ni le latin, la suggestion le dit en troisième ligne : « aussi : Lépidoptères ». « passériformes » ne le montre pas : sans accent, c'est le latin, déjà en sous-ligne.

## Le tri

Une liste rangée par ordre alphabétique suit le nom qu'elle affiche, surcharge comprise, en collation française. Deux noms identiques se départagent par le latin. Un nom sans traduction se range par son latin parmi les noms français. La valeur du tri, elle, ne change pas (`alphabetique` dans l'adresse de l'accueil Espèce).

## Dans le code

Un composant qui affiche un taxon appelle `nomAffichableTaxon({ rang, latin, nomVern, cdRef })` (`src/lib/nomsFr/nomAffichableTaxon.ts`) : il rend le principal, le second et l'italique. Le nom d'une espèce seul : `nomFrancaisEspece(cdRef, nomVern)` (`src/lib/nomVernaculaire.ts`). La cellule « nom français » d'un export (CSV, XLSX, GPKG, PDF, vue tableau) : `nomFrancaisOuNull({ latin, nomVern, cdRef })` (même module que `nomAffichableTaxon`), `null` sans nom, l'appelant choisit son absence. Un tri alphabétique compare les noms affichés par `comparerNomsAffiches` (même module). Les alias d'un rang : `aliasSupra(rang, latin)`. Celui qu'une saisie a trouvé, pour le « aussi : » d'une suggestion : `aliasTrouve` ou `aliasCorrespondant` (même module). Les filtres taxonomiques gardent leur chemin propre (`libelleValeurFiltre`, [`docs/store-reference.md`](../store-reference.md#libellés-des-rangs-taxonomiques-dans-les-filtres)), qui lit la même liste.
