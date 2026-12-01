// Public configuration only. Never put backend/database/service-role secrets here.
window.OMR_CONFIG = {
  apiUrl: 'http://127.0.0.1:8100',
  scannerUrl: 'http://127.0.0.1:8101',
  authProvider: 'local', // 'supabase' for standalone production; 'existing' for Firebase integration
  supabaseUrl: 'https://awygnekkqaonmzcrpich.supabase.co',
  supabasePublishableKey: ''
};
// Existing website integration may supply an async window.OMR_GET_TOKEN()
// returning its current Firebase ID token. The backend still verifies admin membership.
