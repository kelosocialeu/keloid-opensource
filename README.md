# Kelo ID

Application de vérification d’identité pour Kelo Social.

## Fonctionnalités

- connexion avec un compte AT Protocol ;
- statut retrouvé automatiquement sur tous les appareils grâce au DID ;
- deux méthodes de vérification manuelle ;
- vidéo avec geste aléatoire ;
- panneau administrateur ;
- nouvelle demande autorisée après un refus ;
- code à usage unique pour débloquer Kelo Social ;
- QR à usage unique pour la liaison ou la connexion rapide ;
- autorisation OAuth Kelo PDS par QR depuis le parcours de connexion AT Protocol, avec confirmation explicite dans Kelo ID ;
- stockage privé Supabase ;
- suppression des documents et vidéos après la décision ;
- interface mobile proche d’une application native.

## 1. Créer le projet Supabase

1. Créez un projet Supabase.
2. Ouvrez **SQL Editor**.
3. Copiez et exécutez entièrement `supabase/schema.sql`.
4. Vérifiez que le bucket privé `kelo-id-private` existe dans Storage.

## 2. Déployer sur Vercel

Importez le dépôt `kelosocialeu/keloid` dans Vercel puis ajoutez :

```env
NEXT_PUBLIC_APP_URL=https://votre-domaine-kelo-id
NEXT_PUBLIC_SUPABASE_URL=https://xxxx.supabase.co
NEXT_PUBLIC_SUPABASE_ANON_KEY=...
SUPABASE_SERVICE_ROLE_KEY=...
SESSION_SECRET=une-cle-aleatoire-de-plus-de-32-caracteres
ADMIN_DIDS=did:plc:did-administrateur
KELO_SOCIAL_SHARED_SECRET=une-autre-cle-tres-longue
KELO_SOCIAL_URL=https://kelosocial.eu
KELO_PDS_URL=https://pds.kelosocial.eu
KELO_PDS_API_KEY=la_meme_cle_que_PDS_KELO_ID_API_KEY_sur_le_PDS
IDENTITY_FILES_BUCKET=kelo-id-private
```

`SUPABASE_SERVICE_ROLE_KEY`, `SESSION_SECRET` et `KELO_SOCIAL_SHARED_SECRET` ne doivent jamais être préfixées par `NEXT_PUBLIC_`.

## 3. Connexion AT Protocol

L’utilisateur fournit :

- son handle ou son adresse e-mail ;
- un mot de passe d’application ;
- l’URL de son PDS.

Le mot de passe n’est jamais enregistré. La session AT Protocol est chiffrée avec AES-256-GCM afin de permettre la connexion rapide par QR sur Kelo Social.

## 4. API serveur-à-serveur pour Kelo Social

La connexion QR OAuth de Kelo PDS utilise les variables serveur `KELO_PDS_URL` et `KELO_PDS_API_KEY`. `KELO_PDS_API_KEY` doit être identique à `PDS_KELO_ID_API_KEY` sur le PDS. Cette clé reste exclusivement côté serveur et n’est jamais envoyée au navigateur. Aucun secret supplémentaire n’est nécessaire.

Toutes les requêtes doivent contenir :

```http
x-kelo-secret: VALEUR_DE_KELO_SOCIAL_SHARED_SECRET
```

### Créer un QR

```http
POST /api/integrations/kelo-social/challenges
Content-Type: application/json

{
  "purpose": "kelo_social_verification"
}
```

Ou pour la connexion rapide :

```json
{
  "purpose": "kelo_social_login",
  "clientState": "valeur-anti-csrf-de-kelo-social"
}
```

La réponse contient `qrPayload`, à afficher sous forme de QR dans Kelo Social.

### Vérifier le statut du QR

```http
GET /api/integrations/kelo-social/challenges?id=UUID_DU_CHALLENGE
```

Kelo Social peut interroger cette route toutes les deux secondes. Dès que l’utilisateur confirme dans Kelo ID, la réponse contient son DID. Pour un QR de connexion, la réponse contient aussi la session AT Protocol chiffrée puis déchiffrée côté serveur Kelo ID.

Le challenge est consommé une seule fois.

### Consommer un code

```http
POST /api/integrations/kelo-social/codes/redeem
Content-Type: application/json

{
  "code": "ABCD-EFGH-JKLM"
}
```

La réponse contient le DID vérifié. Le code devient immédiatement inutilisable.

## 5. Règles importantes

- Le DID est l’identité permanente de l’utilisateur.
- Le QR et le code sont deux options séparées.
- Une liaison réussie n’est jamais redemandée.
- Une demande refusée peut être recommencée.
- Les documents et vidéos sont supprimés du Storage après acceptation ou refus.
- Les métadonnées et décisions restent dans l’historique d’audit.

## Développement local

```bash
npm install
npm run dev
```

Puis ouvrez `http://localhost:3000`.
