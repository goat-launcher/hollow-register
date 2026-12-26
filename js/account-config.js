'use strict';
/* Google sign-in needs one public ID that only you, the owner of the game, can create. It is free.

   1. Open https://console.cloud.google.com and create a project.
   2. In "APIs & Services", enable the Google Drive API. Saves are kept in a hidden folder in each player's own Drive.
   3. In "Google Auth Platform", set the app name and your support email. Add these scopes: openid, profile, email, and .../auth/drive.appdata
   4. Under "Clients", create an OAuth client of type "Web application". Add the address the game is served from
      to "Authorised JavaScript origins", for example http://localhost:8137 or https://your-site.example
   5. Paste the client ID below. While the app is in testing, add your friends as test users, or publish it.

   The client ID is not a secret and is meant to be public. Never put a client SECRET in this file: the game does not need one. */
const ACCOUNT_CONFIG = {
  googleClientId: '703790848805-c80qcivd2is5dr2o1f03cq655pbn2kpp.apps.googleusercontent.com'   // looks like 1234567890-abc123.apps.googleusercontent.com
};
