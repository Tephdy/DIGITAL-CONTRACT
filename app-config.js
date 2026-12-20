'use strict';

const CONTRACT_APP_CONFIG = Object.freeze({
  WEB_APP_URL: 'https://script.google.com/macros/s/AKfycbwsTTMGO_ybJyiAWaNVJQstMV-U9iipd6ea_5jFQVpiM3h-iMkeiXaBNDBt-hx8NxS-0g/exec',
  SIGNING_API_URL: 'https://digital-contract-eosin.vercel.app',
  ROOT_FOLDER_ID: '1_Iq4oECdy-HkAGLoImQG07sH2toj9GoI',
  RESERVATION_TEMPLATE_ID: '1-n-nniopLAnO8bhaFTUb_-ys7vy9eKVwF7EdIwhQtbM',
  RENEWAL_TEMPLATE_ID: '1nECAeHP1nGgjbGGUSPkVyJdnN0Eoi8Mbz2pmyBDS51I',
  RESERVATION_OUTPUT_FOLDER_ID: '1m_EKyuOD2dfVGljnSyUuOdqJM8tLcjRp',
  STORAGE_KEY: 'eves_contract_and_reservation_v3',
  BACKEND_TIMEOUT_MS: 180000
});

if (typeof window !== 'undefined') {
  window.CONTRACT_APP_CONFIG = CONTRACT_APP_CONFIG;
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = CONTRACT_APP_CONFIG;
}
