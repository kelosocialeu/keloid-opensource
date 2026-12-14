# Identity — Open-source

Application indépendante de vérification d’identité et de connexion AT Protocol, basée sur le code source du projet Kelo ID.

Cette version ne contient pas le panneau d’administration ni le programme développeurs d’origine. Elle ne contient aucune clé, aucun identifiant de connexion ni aucune donnée d’infrastructure Supabase appartenant au projet source. Chaque instance doit configurer ses propres services.

## Fonctionnalités conservées

- Connexion à un compte AT Protocol.
- Session chiffrée côté serveur.
- Vérification manuelle et vérification d’organisations.
- Vérification NFC sur les appareils compatibles.
- QR code de liaison et de connexion, selon les intégrations configurées.
- Interface web responsive et application Android native.

## Prérequis

- Node.js 24.12 ou version ultérieure.
- Un projet Supabase personnel.
- Un bucket Supabase Storage privé.
- Les intégrations facultatives que vous choisissez d’activer.

## Installation

```bash
git clone https://github.com/kelosocialeu/keloid-opensource.git
cd keloid-opensource
npm install
cp .env.example .env.local
```

Renseignez ensuite vos propres variables dans `.env.local`. Ne publiez jamais ce fichier et ne placez aucune clé secrète dans une variable `NEXT_PUBLIC_*`.

### Variables principales

```env
NEXT_PUBLIC_APP_URL=http://localhost:3000
NEXT_PUBLIC_SUPABASE_URL=https://YOUR_PROJECT.supabase.co
NEXT_PUBLIC_SUPABASE_ANON_KEY=YOUR_SUPABASE_ANON_KEY
SUPABASE_SERVICE_ROLE_KEY=YOUR_SUPABASE_SERVICE_ROLE_KEY
SESSION_SECRET=GENERATE_A_RANDOM_SECRET_OF_AT_LEAST_32_CHARACTERS
IDENTITY_FILES_BUCKET=kelo-id-private
```

Exécutez le schéma SQL fourni dans `supabase/schema.sql` depuis le SQL Editor de votre propre projet Supabase. Appliquez également les migrations SQL correspondant aux fonctionnalités que vous activez. Créez un bucket Storage privé et utilisez le même nom dans `IDENTITY_FILES_BUCKET`.

### Intégrations facultatives

Les intégrations externes sont désactivables ou configurables par chaque instance. Les valeurs suivantes sont des exemples vides : renseignez uniquement les services que vous exploitez.

```env
GROQ_API_KEY=
GROQ_MODEL=openai/gpt-oss-120b
FIREBASE_SERVICE_ACCOUNT_JSON=
FIREBASE_PROJECT_ID=
FIREBASE_CLIENT_EMAIL=
FIREBASE_PRIVATE_KEY=
KELO_SOCIAL_SHARED_SECRET=
KELO_SOCIAL_URL=
KELO_PDS_URL=
KELO_PDS_API_KEY=
```

Les clés de service Supabase, les secrets de session, les clés Firebase et les secrets d’intégration doivent rester exclusivement côté serveur.

## Démarrage local

```bash
npm run dev
```

Ouvrez ensuite http://localhost:3000.

## Android

Le projet Android se trouve dans `native/android`. Ouvrez ce dossier dans Android Studio. Consultez son README pour les prérequis NFC et la compilation.

## Licence

Le dépôt inclut un fichier `LICENSE` MIT. Consultez-le pour connaître les conditions de réutilisation et de redistribution.
