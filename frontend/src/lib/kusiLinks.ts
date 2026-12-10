// Public links to the live YachaBot. Override at build time with
// VITE_KUSI_WHATSAPP_NUMBER (digits only, intl format) and VITE_KUSI_TELEGRAM_BOT (username without @).
const whatsappNumber = (import.meta.env.VITE_KUSI_WHATSAPP_NUMBER || '51937730623').replace(/\D/g, '');
const telegramBot = (import.meta.env.VITE_KUSI_TELEGRAM_BOT ?? '').replace(/^@/, '');

const greeting = encodeURIComponent('Hi YachaBot');

export const KUSI_WHATSAPP_URL = whatsappNumber
  ? `https://wa.me/${whatsappNumber}?text=${greeting}`
  : `https://wa.me/?text=${greeting}`;

export const KUSI_TELEGRAM_URL = telegramBot ? `https://t.me/${telegramBot}` : 'https://t.me/';
