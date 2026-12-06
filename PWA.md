# L’Éclipse de l’âme : édition installable

La PWA est intégrée à la branche `main` du site officiel. Les tests historiques ci-dessous concernent la version initiale ; la validation sur le domaine public et sur appareils physiques reste nécessaire.

## Installation

Ouvrir les instructions via le lien au pied de la page d’accueil, en français, anglais ou arabe. Installation depuis Chrome sous Android et depuis Chrome/Edge sur ordinateur, via le menu du navigateur ; sur iPhone/iPad dans Safari via **Partager → Sur l’écran d’accueil** ; sur Mac dans Safari via **Ajouter au Dock**.

- [Installation d’applications Web (MDN)](https://developer.mozilla.org/en-US/docs/Web/Progressive_web_apps/Guides/Installing)
- [Application Web sur iPhone (Apple)](https://support.apple.com/fr-fr/guide/iphone/iphea86e5236/ios)
- [Application Web sur Mac (Apple)](https://support.apple.com/fr-fr/guide/safari/ibrw9e991864/mac)

## Périmètre hors connexion

Une première visite en ligne enregistre les trois accueils, leurs extraits, éditions et manifestes, la fiche presse, les instructions et les visuels locaux. Au-delà des pages enregistrées, une aide hors ligne est présentée dans la langue du chemin. Les vidéos, PDF, calendrier, formulaires, achats et liens externes conservent leur comportement d’origine et nécessitent une connexion. Le navigateur peut supprimer le cache, auquel cas une nouvelle visite en ligne est nécessaire.

Le cache porte uniquement sur une liste de ressources publiques du site ; pas d’écriture en cache des URL visitées à l’exécution, des formulaires ou des requêtes vers des tiers. Le consentement Cloudflare existant reste inchangé. Aucun fournisseur, compte, traceur, URL d’attribution personnelle ou identifiant de visiteur n’est ajouté. Les icônes sont rendues à partir du favicon et du monogramme existants, sans métadonnées d’auteur.

## Vérification locale et mise à jour

1. Depuis la racine du dépôt, servir la branche avec `python -m http.server 8080 --bind 127.0.0.1`, puis ouvrir `http://127.0.0.1:8080/`. Ne pas utiliser `file://` : un contexte sécurisé (HTTPS ou boucle locale) est nécessaire.
2. Pour l’audit de source, lancer `python _pwa-tests/check-source.py`. Pour l’automatisation Chromium, avec Node et `playwright-core` disponibles, indiquer au besoin `PLAYWRIGHT_MODULE` (chemin du module) et `CHROME_EXECUTABLE` (Chrome/Chromium compatible), puis lancer `node _pwa-tests/chromium.cjs`. Le test ouvre un serveur éphémère local et bloque les requêtes vers les tiers. Avec WebKit installé pour Playwright, lancer aussi `node _pwa-tests/webkit.cjs` (émulation iPhone ; simulation d’une coupure du transport).
3. Avant mise en ligne, vérifier aussi les commandes d’installation et de désinstallation sur Android, iPhone/iPad (Safari) et ordinateur ; rouvrir l’icône installée en mode Avion après la première visite. Les tests de moteur ou d’émulation ne remplacent pas cette vérification sur de vrais appareils.
4. Mettre à jour la version du cache dans `sw.js` lorsqu’une ressource de la collection hors ligne est changée. La nouvelle copie prend le relais quand les anciens onglets sont fermés. Une erreur pendant le préchargement ne remplace pas un service worker déjà actif. Ne jamais supprimer des caches qui ne portent pas le préfixe de ce site.

## Résultats historiques avant mise en production

- Comparaison de tous les fichiers historiques : octets identiques après retrait des seuls points d’intégration de la PWA.
- Chromium : manifest analysé, audit d’installabilité sans erreur, quatre formats d’icônes, lecture hors ligne en français, anglais et arabe, liens profonds et pages de secours localisées ; refus et retrait du consentement, PDF/vidéo en ligne inchangés, mise à jour et nettoyage sélectif du cache. Test mobile Android simulé.
- WebKit 26.0 sous Linux, émulation iPhone : lecture hors ligne dans les trois langues, icône Apple déclarée et page de secours arabe de droite à gauche.
- Pas de test d’installation depuis l’écran d’accueil sur un appareil physique, ni de publication.
