import { translateText } from './localization';
import type { Language } from './types';

export function tr(language: Language, es: string, en: string): string {
  return language === 'es' ? es : translateText(en, language);
}

const ENGLISH_ERRORS: Record<string, string> = {
  'Verificación YachaBot no configurada': 'YachaBot verification is not configured.',
  'Demasiados intentos; espera diez minutos': 'Too many attempts; wait ten minutes.',
  'Prueba de canal inválida': 'Invalid channel proof.',
  'Código inválido': 'Invalid code.',
  'Código vencido o ya utilizado': 'Code expired or already used.',
  'Parcela no encontrada': 'Field not found.',
  'Email o contraseña incorrectos': 'Incorrect email or password.',
  'Ya existe una cuenta con ese email': 'An account with that email already exists.',
  'Email inválido': 'Invalid email.',
  'Nombre inválido': 'Invalid name.',
  'La contraseña debe tener entre 8 y 128 caracteres': 'Password must be 8 to 128 characters.',
  'Demasiados intentos; espera quince minutos': 'Too many attempts; wait fifteen minutes.',
  'Inicia sesión para continuar': 'Sign in to continue.',
  'Sesión no válida': 'Your session has expired. Sign in again.',
  'Debes aceptar la política de privacidad': 'You must accept the privacy policy.',
  'Enlace vencido o ya utilizado': 'This link has expired or was already used.',
  'La contraseña actual no es correcta': 'The current password is not correct.',
  'Escribe el email de tu cuenta para confirmar': 'Type your account email to confirm.',
  'Demasiadas solicitudes; espera un momento': 'Too many requests; please wait a moment.',
  'Protección de sesión inválida': 'Session protection failed. Reload the page.',
  'Selecciona al menos una parcela': 'Select at least one field.',
  'Máximo 20 parcelas por cuenta': 'Maximum of 20 fields per account.',
  'Ponle un nombre a la parcela': 'Give the field a name.',
  'NASA POWER no disponible; no se generan recomendaciones con datos sinteticos':
    'NASA POWER is unavailable; no recommendation is generated from synthetic data.',
};

export function translateApiError(detail: string, language: Language): string {
  return language === 'es' ? detail : translateText(ENGLISH_ERRORS[detail] || detail, language);
}
