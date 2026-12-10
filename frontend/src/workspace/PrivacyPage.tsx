import { ArrowLeft, ShieldCheck } from 'lucide-react';
import { tr } from '../i18n';
import type { Language } from '../types';

const CONTACT = (import.meta.env.VITE_PRIVACY_CONTACT as string | undefined)?.trim() || '';
const UPDATED = '2026-12-10';

type Section = { es: [string, string[]]; en: [string, string[]] };

/** Plain-language privacy policy (spec 003 RF-C07, Peru Ley 29733). Keep it in sync with what the backend really does. */
const SECTIONS: Section[] = [
  {
    es: ['Quién es responsable', ['YACHA es un producto de Soryntel (Huancayo, Perú). Soryntel es responsable de los datos que guardas en tu cuenta.']],
    en: ['Who is responsible', ['YACHA is a Soryntel product (Huancayo, Peru). Soryntel is responsible for the data stored in your account.']],
  },
  {
    es: ['Qué datos guardamos', [
      'Cuenta: nombre, email, contraseña cifrada (nunca la guardamos legible) y, si usas Google, tu identificador de Google.',
      'Parcelas: nombre, ubicación y contorno, cultivo, fecha de siembra, riego, suelo y prioridad que tú ingresas.',
      'Análisis: los resultados climáticos y de rotación calculados para tus parcelas.',
      'Preferencias del asistente YachaBot: idioma, canal y frecuencia de alertas.',
      'Si conectas WhatsApp o Telegram, guardamos una huella cifrada de tu número o usuario, no el número legible.',
    ]],
    en: ['What we store', [
      'Account: name, email, hashed password (never stored readable) and, if you use Google, your Google identifier.',
      'Fields: the name, location and outline, crop, planting date, irrigation, soil and priority you enter.',
      'Analyses: the climate and rotation results computed for your fields.',
      'YachaBot assistant preferences: language, channel and alert frequency.',
      'If you link WhatsApp or Telegram, we store a hashed fingerprint of your number or handle, not the readable number.',
    ]],
  },
  {
    es: ['Para qué los usamos', [
      'Solo para darte el servicio: diagnóstico climático de tus parcelas, comparación de rotaciones, alertas y conversación con YachaBot.',
      'No vendemos tus datos ni los usamos para publicidad.',
    ]],
    en: ['What we use them for', [
      'Only to provide the service: climate diagnosis of your fields, rotation comparison, alerts and YachaBot conversations.',
      'We do not sell your data or use it for advertising.',
    ]],
  },
  {
    es: ['Con quién se comparten', [
      'Fuentes de datos abiertos (NASA POWER, Open-Meteo/ECMWF, Microsoft Planetary Computer, FAO): reciben solo coordenadas, sin tu nombre ni email.',
      'Proveedor de inteligencia artificial (Groq u OpenRouter): recibe los mensajes y notas de voz que envías a YachaBot y el contexto de la parcela, sin tu email.',
      'Google: solo si eliges "Continuar con Google". WhatsApp (Meta) o Telegram: solo si escribes al bot por esos canales.',
      'Proveedor de correo: tu email, para enviarte enlaces de recuperación de contraseña.',
    ]],
    en: ['Who we share them with', [
      'Open data sources (NASA POWER, Open-Meteo/ECMWF, Microsoft Planetary Computer, FAO): coordinates only, never your name or email.',
      'AI provider (Groq or OpenRouter): the messages and voice notes you send to YachaBot plus the field context, without your email.',
      'Google: only if you choose "Continue with Google". WhatsApp (Meta) or Telegram: only if you message the bot there.',
      'Email provider: your email address, to send password recovery links.',
    ]],
  },
  {
    es: ['Tus derechos', [
      'Acceso y portabilidad: en "Mi cuenta" → "Descargar mis datos" obtienes todo lo que guardamos en un archivo.',
      'Rectificación: puedes editar tu nombre y tus parcelas cuando quieras.',
      'Cancelación: en "Mi cuenta" → "Eliminar cuenta" borras tu cuenta, parcelas y análisis de forma definitiva.',
      'Oposición: puedes desactivar las alertas de YachaBot en cualquier momento.',
    ]],
    en: ['Your rights', [
      'Access and portability: "My account" → "Download my data" gives you everything we store in one file.',
      'Rectification: edit your name and fields at any time.',
      'Erasure: "My account" → "Delete account" permanently deletes your account, fields and analyses.',
      'Objection: you can turn off YachaBot alerts at any time.',
    ]],
  },
  {
    es: ['Cuánto tiempo los guardamos', ['Mientras tu cuenta exista. Al eliminarla se borran de inmediato de la base de datos.']],
    en: ['How long we keep them', ['As long as your account exists. Deleting it removes them from the database immediately.']],
  },
  {
    es: ['Seguridad', ['Conexión cifrada (HTTPS), contraseñas cifradas con scrypt, sesiones con cookie protegida y límites contra intentos abusivos.']],
    en: ['Security', ['Encrypted connection (HTTPS), scrypt-hashed passwords, protected session cookies and limits against abusive attempts.']],
  },
];

export function PrivacyPage({ language }: { language: Language }) {
  const es = language === 'es';
  return (
    <div className="h-dvh overflow-y-auto bg-bg px-4 py-10 text-fg">
      <article className="mx-auto max-w-2xl space-y-6">
        <a href="/" className="inline-flex items-center gap-1 text-xs font-semibold text-muted hover:text-fg">
          <ArrowLeft className="h-3.5 w-3.5" /> YACHA
        </a>
        <header className="space-y-2">
          <div className="flex items-center gap-2 text-accent"><ShieldCheck className="h-5 w-5" /></div>
          <h1 className="text-2xl font-bold">{tr(language, 'Política de privacidad', 'Privacy policy')}</h1>
          <p className="text-sm text-muted">
            {tr(
              language,
              `Conforme a la Ley N.º 29733, Ley de Protección de Datos Personales del Perú. Actualizada el ${UPDATED}.`,
              `In line with Peru's Personal Data Protection Law (Law No. 29733). Updated ${UPDATED}.`,
            )}
          </p>
        </header>
        {SECTIONS.map((section) => {
          const [title, items] = es ? section.es : section.en;
          return (
            <section key={section.es[0]} className="space-y-2">
              <h2 className="text-base font-bold">{tr(language, section.es[0], title)}</h2>
              <ul className="list-disc space-y-1.5 pl-5 text-sm leading-relaxed text-fg-2">
                {items.map((item, i) => <li key={i}>{es ? item : tr(language, section.es[1][i], item)}</li>)}
              </ul>
            </section>
          );
        })}
        <section className="space-y-2">
          <h2 className="text-base font-bold">{tr(language, 'Contacto', 'Contact')}</h2>
          <p className="text-sm leading-relaxed text-fg-2">
            {CONTACT
              ? tr(language, `Para cualquier consulta o solicitud sobre tus datos escribe a ${CONTACT}.`, `For any question or request about your data, write to ${CONTACT}.`)
              : tr(language, 'Puedes ejercer tus derechos directamente desde "Mi cuenta" en la aplicación.', 'You can exercise your rights directly from "My account" in the app.')}
          </p>
        </section>
      </article>
    </div>
  );
}
