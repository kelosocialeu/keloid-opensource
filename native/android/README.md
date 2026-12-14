# Identity Android

Application Android native qui charge votre instance dans un WebView et expose le pont `window.KeloNativeNfc` au site `l’URL configurée`.

## Ouvrir dans Android Studio

Ouvrir directement le dossier `native/android` comme projet Android/Gradle, et non la racine du dépôt Next.js.

## Prérequis

- JDK 17 (Android Studio peut utiliser son JDK embarqué)
- Android SDK 35
- Android Studio récent

## Gradle Wrapper

Le dépôt contient la configuration Gradle, mais pas encore le binaire `gradle-wrapper.jar`. Android Studio peut synchroniser le projet avec une installation Gradle compatible. Pour créer ensuite le wrapper localement avec Gradle 8.9 :

```bash
gradle wrapper --gradle-version 8.9
```

Une fois créé, le wrapper peut être utilisé avec :

```bash
./gradlew assembleDebug
```

L'APK de test est produit dans :

`app/build/outputs/apk/debug/app-debug.apk`

## Configurer l’instance\n\nAjoutez la propriété Gradle `identityBaseUrl` dans `~/.gradle/gradle.properties` ou dans le fichier `gradle.properties` local :\n\n```properties\nidentityBaseUrl=https://votre-domaine.example\n```\n\nL’application n’est plus liée à un domaine précis.\n\n## NFC

Le manifeste demande `android.permission.NFC` et le matériel NFC reste optionnel afin que l'application puisse aussi s'installer sur un appareil sans NFC.

Le pont natif expose :

- l'état réel de `NfcAdapter` ;
- une clé P-256 générée dans Android Keystore ;
- le mode lecteur NFC Android ;
- la réception des tags ISO-DEP ;
- la construction et la signature ES256 d'une preuve d'identité.

Les lecteurs des documents d'identité sont volontairement enregistrés par pays/type de document. Une carte inconnue est refusée tant qu'un lecteur audité n'est pas ajouté à `IdentityCardReaderRegistry`.
