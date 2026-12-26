'use strict';
/* Connection settings for playing with friends. The defaults need no account and no server of your own.

   Browsers connect to each other directly. The public PeerJS service is used only to introduce them.
   A few networks (some offices, schools, mobile providers) block direct links. To support those, add a
   TURN relay you have access to below. Everyone who plays needs the same copy of this file. */
const NET_CONFIG = {
  iceServers: [
    { urls: ['stun:stun.l.google.com:19302', 'stun:stun1.l.google.com:19302'] },
    { urls: 'stun:stun.cloudflare.com:3478' }
    // { urls: 'turn:relay.example.com:3478', username: 'name', credential: 'secret' }
  ],
  // To use your own PeerServer instead of the public one: { host: 'peer.example.com', port: 443, path: '/', secure: true }
  peerServer: {}
};
