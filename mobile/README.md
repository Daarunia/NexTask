# App Android

`android/` est le projet Gradle de Capacitor ; l'interface est dans `src/mobile`. `npm run sync:android` compile
l'interface et la copie dans le projet, `npm run build:android` produit l'APK (`-- --debug` sans clé de signature).

## Clé de signature

Android n'installe une mise à jour que si elle est signée par la même clé que la version en place. **Clé perdue = app à
désinstaller et réinstaller sur chaque téléphone** : en garder une copie hors du dépôt et de GitHub.

```powershell
keytool -genkeypair -v -keystore nextask-release.jks -alias nextask -keyalg RSA -keysize 4096 -validity 10000
```

Secrets du dépôt GitHub lus par `release.yml` :

| Secret                      | Contenu                                      |
| --------------------------- | -------------------------------------------- |
| `ANDROID_KEYSTORE_BASE64`   | fichier `.jks` encodé en base64              |
| `ANDROID_KEYSTORE_PASSWORD` | mot de passe du fichier                      |
| `ANDROID_KEY_ALIAS`         | `nextask`                                    |
| `ANDROID_KEY_PASSWORD`      | mot de passe de la clé (le même, par défaut) |

Sans `ANDROID_KEYSTORE_BASE64`, la release se publie sans APK, avec un avertissement.

## À vérifier sur un téléphone avant une release

Les tests (`npm run test:mobile`) tournent dans Chromium, où les plugins Capacitor ont une version web. Restent à
vérifier sur un appareil, avec l'APK de débogage que la CI joint à chaque PR (artefact `android-debug`) :

- [ ] connexion à un serveur en `http://` sur le réseau local, puis en HTTPS ; toujours connecté après un redémarrage du téléphone
- [ ] rappel : permission demandée, sonnerie à l'heure app fermée, la tâche s'ouvre au toucher
- [ ] bouton et geste retour : calque, puis écran parent, puis sortie de l'app
- [ ] appui long sur une carte, défilement des colonnes au doigt
- [ ] clavier : le champ saisi et le bouton d'enregistrement restent visibles
- [ ] document : ouverture dans une autre app, partage, ajout depuis le téléphone
- [ ] retour au premier plan après quelques minutes : les changements faits ailleurs apparaissent
- [ ] encoche et barres du système, en thème clair et sombre
- [ ] mise à jour par-dessus la version précédente, sans perdre la connexion
