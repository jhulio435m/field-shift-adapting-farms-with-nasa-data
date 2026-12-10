import { formatLocale, speechInputSupported, conversationReply } from '../localization';
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  BatteryFull,
  Camera,
  CheckCheck,
  ChevronLeft,
  Code2,
  ExternalLink,
  FileText,
  Mic,
  Pause,
  Play,
  Plus,
  Send,
  Signal,
  Square,
  Trash2,
  Smile,
  Sprout,
  User,
  Video,
  Wifi,
} from 'lucide-react';
import { fetchKusiSource, kusiChat, transcribeVoice } from '../api';
import { tr } from '../i18n';
import { KUSI_TELEGRAM_URL, KUSI_WHATSAPP_URL } from '../lib/kusiLinks';
import { ConversationScope } from '../lib/conversationScope';
import type { BotConfig, Language, Parcel, ParcelDiagnosis, RotationStrategy, ViewMode } from '../types';

interface KusiSimulatorProps {
  language: Language;
  viewMode: ViewMode;
  diagnosis: ParcelDiagnosis | null;
  loading?: boolean;
  strategies: RotationStrategy[];
  parcel: Parcel | null;
  botConfig: BotConfig;
  rainDeltaPct: number;
  tempDeltaC: number;
  csrfToken?: string;
  cachedEvidence?: boolean;
  capturedAt?: string | null;
}

interface ChatMessage {
  id: string;
  sender: 'farmer' | 'bot';
  kind: 'voice' | 'text';
  text: string;
  durationLabel?: string;
  time: string;
  waveformSeed?: number;
  /** Object URL of the real recorded voice note (farmer only). */
  audioUrl?: string;
  /** Transcription in progress. */
  pending?: boolean;
  pendingReview?: boolean;
}

function formatDuration(totalSeconds: number): string {
  const sec = Math.max(0, Math.round(totalSeconds));
  return `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')}`;
}

function pickRecorderMime(): string | undefined {
  if (typeof MediaRecorder === 'undefined') return undefined;
  return ['audio/webm;codecs=opus', 'audio/webm', 'audio/ogg;codecs=opus', 'audio/mp4'].find((t) => MediaRecorder.isTypeSupported(t));
}

const WAVEFORM_BARS_COUNT = 26;

const BASE_BAR_HEIGHTS = [
  5, 9, 13, 7, 16, 11, 6, 15, 18, 10, 7, 14, 17, 9, 12, 6, 16, 13, 8, 15, 11, 7, 14, 10, 8, 5,
];

function getWaveformHeights(seed = 0): number[] {
  return Array.from({ length: WAVEFORM_BARS_COUNT }, (_, idx) => {
    return BASE_BAR_HEIGHTS[(idx + seed * 3) % BASE_BAR_HEIGHTS.length];
  });
}

function formatCurrentTime(): string {
  const now = new Date();
  return now.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
}

function getBestNonCurrentStrategy(strategies: RotationStrategy[]): RotationStrategy | undefined {
  const nonCurrent = strategies.filter((s) => !s.is_current);
  return (nonCurrent.length ? [...nonCurrent].sort((a, b) => b.fit_score - a.fit_score)[0] : strategies[0]);
}

function farmerBrief(language: Language, diagnosis: ParcelDiagnosis, parcel: Parcel | null): string {
  const name = parcel?.name ?? tr(language, 'tu parcela', 'your field');
  const snapshot = !diagnosis.live_nasa_data
    ? tr(language, ' Uso datos de respaldo, no una consulta NASA en vivo.', ' I am using backup data, not a live NASA query.') : '';
  const water = diagnosis.dry_months.length > 0
    ? tr(language, 'Hay meses con poca lluvia. Conserva los restos de la cosecha sobre la tierra para ayudar a guardar humedad.', 'Some months have little rain. Keep crop leftovers on the ground to help hold moisture.')
    : tr(language, 'Antes de sembrar, comprueba que la tierra esté húmeda donde irá la semilla y que el agua no se empoce.', 'Before planting, check that the soil is moist at seed depth and water does not pool.');
  const risk = diagnosis.frost_risk_months.length > 0
    ? tr(language, ' También hay meses con riesgo de heladas: revisa el pronóstico antes de sembrar.', ' Some months also have frost risk: check the forecast before planting.') : '';
  return tr(language, `Para ${name}: ${water}${risk}${snapshot}`, `For ${name}: ${water}${risk}${snapshot}`);
}

function buildBotGreeting(
  language: Language,
  viewMode: ViewMode,
  diagnosis: ParcelDiagnosis,
  strategies: RotationStrategy[],
  parcel: Parcel | null,
  rainDeltaPct: number,
  tempDeltaC: number
): string {
  const top = getBestNonCurrentStrategy(strategies);
  const parcelTitle = parcel?.name ?? tr(language, 'tu parcela', 'your field');
  const corr = diagnosis.historical_correlation;
  const soilRootPct = Math.round(diagnosis.avg_soil_moisture_root * 100);
  const scenarioNote =
    rainDeltaPct !== 0 || tempDeltaC !== 0
      ? tr(
          language,
          ` Bajo escenario de lluvia ${rainDeltaPct > 0 ? `+${rainDeltaPct}` : rainDeltaPct}% y +${tempDeltaC.toFixed(1)} °C:`,
          ` Under simulated rain ${rainDeltaPct > 0 ? `+${rainDeltaPct}` : rainDeltaPct}% and +${tempDeltaC.toFixed(1)} °C:`
        )
      : '';

  if (viewMode === 'agronomist') {
    return tr(
      language,
      `Resumen NASA para ${parcelTitle}:${scenarioNote} lluvia 30a ${diagnosis.annual_precip_mm} mm, ET₀ ${diagnosis.annual_et_mm} mm, balance ${diagnosis.annual_water_balance_mm} mm, humedad en raíz ${soilRootPct}%.${corr ? ` Correlación 20a lluvia-humedad r=${corr.rain_soil_moisture_corr.toFixed(2)}.` : ''}${top ? ` Alternativa con mayor adecuación en el modelo: ${top.name} (${Math.round(top.fit_score)}/100).` : ''}`,
      `NASA brief for ${parcelTitle}:${scenarioNote} 30y rain ${diagnosis.annual_precip_mm} mm, ET₀ ${diagnosis.annual_et_mm} mm, balance ${diagnosis.annual_water_balance_mm} mm, root moisture ${soilRootPct}%.${corr ? ` 20y rain-moisture r=${corr.rain_soil_moisture_corr.toFixed(2)}.` : ''}${top ? ` Highest-fit model alternative: ${top.name} (${Math.round(top.fit_score)}/100).` : ''}`
    );
  }

  return farmerBrief(language, diagnosis, parcel);

}

export function buildBotReply(
  language: Language,
  viewMode: ViewMode,
  prompt: string,
  diagnosis: ParcelDiagnosis | null,
  strategies: RotationStrategy[],
  parcel: Parcel | null,
  rainDeltaPct: number,
  tempDeltaC: number,
  country?: string | null
): string {
  const greeting = conversationReply(prompt, language);
  if (greeting) return greeting;
  const q = prompt.toLowerCase();
  const conversation = q.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9 ]/g, ' ').trim().replace(/\s+/g, ' ');
  if (['hola', 'hola kusi', 'buenos dias', 'buenas tardes', 'buenas noches', 'hi', 'hello', 'hey', 'hello kusi'].includes(conversation)) {
    return tr(language, '¡Hola! Soy YachaBot. ¿Qué te gustaría saber de tu parcela?', "Hi! I'm YachaBot. What would you like to know about your field?");
  }
  if (['que', 'como', 'no entiendo', 'what', 'i don t understand'].includes(conversation)) {
    return tr(language, 'Vamos paso a paso. Puedo ayudarte a revisar la lluvia o qué sembrar. ¿Qué necesitas saber?', 'Let’s take it step by step. I can help you check the rain or explore what to plant. What would you like to know?');
  }

  if (/\b(pais|country)\b/.test(conversation) && country) {
    return tr(language, `Según las coordenadas, tu parcela está en ${country}. Es una referencia aproximada.`, `According to the coordinates, your field is in ${country}. This is an approximate reference.`);
  }
  const nonCurrent = [...strategies.filter((s) => !s.is_current)].sort((a, b) => b.fit_score - a.fit_score);
  const top = nonCurrent[0] ?? strategies[0];
  const second = nonCurrent[1] ?? strategies[1];
  const alert = diagnosis?.weekly_alerts;
  const corr = diagnosis?.historical_correlation;

  if (!diagnosis) {
    return tr(
      language,
      'Selecciona una parcela y ejecuta el diagnóstico NASA para recibir recomendaciones reales de lluvia, calor, suelo, vegetación y agua.',
      'Select a field and run the NASA diagnosis first to receive tailored rainfall, heat, soil moisture, vegetation, and water advice.'
    );
  }

  if (viewMode !== 'agronomist') {
    const offline = tr(language, ' No pude consultar el asistente; este es un resumen de los datos cargados.', ' I could not reach the assistant; this is a summary of the loaded data.');
    if (/proximo ano|next year|temporada|season|meses|months/.test(conversation)) {
      const none = tr(language, 'sin meses señalados', 'no months flagged');
      return tr(language,
        `Según el historial: poca lluvia en ${diagnosis.dry_months.join(', ') || none}; posibles heladas en ${diagnosis.frost_risk_months.join(', ') || none}; calor en ${diagnosis.heat_stress_months.join(', ') || none}. Esto no predice el próximo año. Para elegir qué sembrar falta comprobar variedad, suelo y agua.`,
        `Historical patterns: low rainfall in ${diagnosis.dry_months.join(', ') || none}; possible frost in ${diagnosis.frost_risk_months.join(', ') || none}; heat in ${diagnosis.heat_stress_months.join(', ') || none}. This does not predict next year. Choosing a crop still requires checks of variety, soil and water.`) + offline;
    }
    if (/cultiv|alimento|crece|siembr|plant|crop|food|grow/.test(q)) {
      return tr(language,
        'No tengo un catálogo confirmado de alimentos cultivados en esta localidad. Para elegir, necesitamos revisar la época, el agua disponible y la variedad. ¿Qué cultivo te interesa?',
        'I do not have a verified inventory of foods grown in this location. We need to check the growing season, available water and variety. Which crop are you considering?') + offline;
    }
    return farmerBrief(language, diagnosis, parcel) + offline;
  }

  const soilTopPct = Math.round(diagnosis.avg_soil_moisture_top * 100);
  const soilRootPct = Math.round(diagnosis.avg_soil_moisture_root * 100);

  if (q.includes('rotac') || q.includes('siembr') || q.includes('cultiv') || q.includes('sow') || q.includes('crop')) {
    if (!top) {
      return tr(
        language,
        'No hay opciones de rotación cargadas para esta parcela todavía.',
        'No rotation options are loaded for this field yet.'
      );
    }
    if (viewMode === 'agronomist') {
      return tr(
        language,
        `1. ${top.name} (${Math.round(top.fit_score)}/100 · ${top.sequence.join(' -> ')}): ${top.why_suggested_agronomist}${second ? ` Alternativa: ${second.name} (${Math.round(second.fit_score)}/100).` : ''}`,
        `1. ${top.name} (${Math.round(top.fit_score)}/100 · ${top.sequence.join(' -> ')}): ${top.why_suggested_agronomist}${second ? ` Runner-up: ${second.name} (${Math.round(second.fit_score)}/100).` : ''}`
      );
    }
    return tr(
      language,
      `Para ${parcel?.name ?? 'tu parcela'} conviene ${top.name} (${top.sequence.join(' -> ')}): ${top.why_suggested_farmer}`,
      `For ${parcel?.name ?? 'your field'}, ${top.name} (${top.sequence.join(' -> ')}) fits well: ${top.why_suggested_farmer}`
    );
  }

  if (
    q.includes('clim') ||
    q.includes('humed') ||
    q.includes('lluv') ||
    q.includes('agua') ||
    q.includes('veget') ||
    q.includes('ndvi') ||
    q.includes('rain') ||
    q.includes('soil') ||
    q.includes('water')
  ) {
    const scenario =
      rainDeltaPct !== 0 || tempDeltaC !== 0
        ? tr(
            language,
            ` Escenario: lluvia ${rainDeltaPct > 0 ? `+${rainDeltaPct}` : rainDeltaPct}%, +${tempDeltaC.toFixed(1)} °C.`,
            ` Scenario: rain ${rainDeltaPct > 0 ? `+${rainDeltaPct}` : rainDeltaPct}%, +${tempDeltaC.toFixed(1)} °C.`
          )
        : '';
    const ndviPart =
      corr?.latest_ndvi !== null && corr?.latest_ndvi !== undefined
        ? `, NDVI ${corr.latest_ndvi.toFixed(2)} (${corr.vegetation_status})`
        : '';
    return tr(
      language,
      `NASA (${diagnosis.data_source}): lluvia ${diagnosis.annual_precip_mm} mm, ET₀ ${diagnosis.annual_et_mm} mm, balance ${diagnosis.annual_water_balance_mm} mm, humedad superficial ${soilTopPct}% / radicular ${soilRootPct}%${ndviPart}.${scenario}`,
      `NASA (${diagnosis.data_source}): rain ${diagnosis.annual_precip_mm} mm, ET₀ ${diagnosis.annual_et_mm} mm, water balance ${diagnosis.annual_water_balance_mm} mm, top moisture ${soilTopPct}% / root ${soilRootPct}%${ndviPart}.${scenario}`
    );
  }

  if (q.includes('riesg') || q.includes('helad') || q.includes('sequ') || q.includes('calor') || q.includes('alert') || q.includes('risk') || q.includes('frost') || q.includes('heat')) {
    const frostNote =
      diagnosis.frost_risk_months.length > 0
        ? tr(language, ` Heladas: ${diagnosis.frost_risk_months.join(', ')}.`, ` Frost months: ${diagnosis.frost_risk_months.join(', ')}.`)
        : '';
    const heatNote =
      diagnosis.heat_stress_months.length > 0
        ? tr(language, ` Calor extremo: ${diagnosis.heat_stress_months.join(', ')}.`, ` Heat stress: ${diagnosis.heat_stress_months.join(', ')}.`)
        : '';
    return tr(
      language,
      `Alerta 7 días (${alert?.alert_level ?? 'normal'}): ${alert?.farmer_alert_message ?? 'Sin evento crítico inmediato.'}${frostNote}${heatNote}`,
      `7-day alert (${alert?.alert_level ?? 'normal'}): ${alert?.farmer_alert_message ?? 'No immediate critical event.'}${frostNote}${heatNote}`
    );
  }

  if (q.includes('agr') || q.includes('valid') || q.includes('revis') || q.includes('hist') || q.includes('técn') || q.includes('tech')) {
    const elev = diagnosis.terrain.elevation_m !== null ? `${Math.round(diagnosis.terrain.elevation_m)} m s.n.m.` : 'N/D';
    const reviewItem = top?.local_review_needed?.[0];
    return tr(
      language,
      `Parcela ${parcel?.name ?? '-'} (${elev}, pendiente ${diagnosis.terrain.slope_pct ?? '-'}%): ${corr ? `${corr.years_analyzed} años NASA, r=${corr.rain_soil_moisture_corr.toFixed(2)}. ` : ''}${viewMode === 'agronomist' ? diagnosis.agronomist_summary : diagnosis.farmer_summary}${reviewItem ? ` Validar en campo: ${reviewItem}` : ''}`,
      `Field ${parcel?.name ?? '-'} (${elev}, slope ${diagnosis.terrain.slope_pct ?? '-'}%): ${corr ? `${corr.years_analyzed} NASA yrs, r=${corr.rain_soil_moisture_corr.toFixed(2)}. ` : ''}${viewMode === 'agronomist' ? diagnosis.agronomist_summary : diagnosis.farmer_summary}${reviewItem ? ` Field check: ${reviewItem}` : ''}`
    );
  }

  return tr(
    language,
    `NASA activo para ${parcel?.name ?? 'tu parcela'}: lluvia ${diagnosis.annual_precip_mm} mm, T ${diagnosis.annual_temp_mean_c} °C, humedad radicular ${soilRootPct}%${top ? `, top: ${top.name} (${Math.round(top.fit_score)}/100)` : ''}. Pregúntame por rotación, humedad/NDVI o riesgos.`,
    `Active NASA telemetry for ${parcel?.name ?? 'your field'}: rain ${diagnosis.annual_precip_mm} mm, T ${diagnosis.annual_temp_mean_c} °C, root moisture ${soilRootPct}%${top ? `, top pick: ${top.name} (${Math.round(top.fit_score)}/100)` : ''}. Ask about rotation, moisture/NDVI, or alerts.`
  );
}

interface VoiceBubbleProps {
  message: ChatMessage;
  language: Language;
  isPlaying: boolean;
  progress: number;
  showTranscript: boolean;
  onTogglePlay: (message: ChatMessage) => void;
  onToggleTranscript: (id: string) => void;
}

function VoiceBubble({
  message,
  language,
  isPlaying,
  progress,
  showTranscript,
  onTogglePlay,
  onToggleTranscript,
}: VoiceBubbleProps) {
  const isFarmer = message.sender === 'farmer';
  const heights = useMemo(() => getWaveformHeights(message.waveformSeed ?? 0), [message.waveformSeed]);
  const clampedProgress = Math.max(0, Math.min(1, progress));
  const activeBars = Math.round(clampedProgress * heights.length);
  const dotLeftPct = Math.round(clampedProgress * 100);

  const avatarEl = (
    <div className="relative shrink-0 self-center">
      <div
        className={`flex h-9 w-9 items-center justify-center rounded-full ${
          isFarmer ? 'bg-surface-2/45 text-accent' : 'bg-surface-3/80 text-fg'
        }`}
      >
        {isFarmer ? <User className="h-4.5 w-4.5" /> : <Sprout className="h-4.5 w-4.5 text-accent" />}
      </div>
      <span
        className={`absolute bottom-0 flex h-3.5 w-3.5 items-center justify-center rounded-full ${
          isFarmer ? '-right-0.5 bg-accent-soft text-accent' : '-left-0.5 bg-surface text-muted'
        }`}
      >
        <Mic className="h-2.5 w-2.5" />
      </span>
    </div>
  );

  return (
    <div className={`flex ${isFarmer ? 'justify-end' : 'justify-start'}`}>
      <div
        className={`w-[86%] rounded-2xl px-2.5 py-2 shadow-[0_1px_1px_rgba(0,0,0,0.3)] ${
          isFarmer
            ? 'rounded-tr-sm bg-accent-soft text-fg'
            : 'rounded-tl-sm bg-surface text-fg'
        }`}
      >
        <div className="flex items-center gap-2">
          {isFarmer && avatarEl}

          <button
            type="button"
            onClick={() => onTogglePlay(message)}
            aria-label={
              isPlaying
                ? tr(language, 'Pausar nota de voz', 'Pause voice note')
                : tr(language, 'Reproducir nota de voz', 'Play voice note')
            }
            className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full transition-colors ${
              isFarmer
                ? 'text-accent hover:bg-primary/10'
                : 'text-fg hover:bg-surface-2'
            }`}
          >
            {isPlaying ? <Pause className="h-4 w-4 fill-current" /> : <Play className="h-4 w-4 fill-current translate-x-[1px]" />}
          </button>

          <div className="min-w-0 flex-1 pt-1">
            <div className="relative flex h-5 items-center gap-[2px]">
              <span
                className="pointer-events-none absolute top-1/2 z-10 h-2.5 w-2.5 -translate-y-1/2 rounded-full bg-surface-3 transition-[left] duration-100"
                style={{ left: `calc(${dotLeftPct}% - 4px)` }}
              />
              {heights.map((barH, idx) => {
                const filled = idx < activeBars;
                return (
                  <span
                    key={idx}
                    className={`w-[2px] flex-1 rounded-full transition-colors ${
                      filled
                        ? isFarmer
                          ? 'bg-primary'
                          : 'bg-surface-3'
                        : isFarmer
                          ? 'bg-primary/35'
                          : 'bg-surface-2/65'
                    }`}
                    style={{ height: `${barH}px` }}
                  />
                );
              })}
            </div>

            <div
              className={`mt-1 flex items-center justify-between text-[10px] leading-none tabular-nums ${
                isFarmer ? 'text-accent' : 'text-muted'
              }`}
            >
              <span>{message.durationLabel ?? '0:00'}</span>
              <span className="inline-flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => onToggleTranscript(message.id)}
                  title={tr(language, 'Mostrar texto del audio', 'Show audio transcript')}
                  className="inline-flex items-center gap-0.5 underline decoration-dotted underline-offset-2 hover:opacity-80"
                >
                  <FileText className="h-2.5 w-2.5" />
                  <span>{showTranscript ? tr(language, 'Ocultar', 'Hide') : tr(language, 'Texto', 'Text')}</span>
                </button>
                <span>{message.time}</span>
                {isFarmer && <CheckCheck className="h-3 w-3 text-info" />}
              </span>
            </div>
          </div>

          {!isFarmer && avatarEl}
        </div>

        {message.pending ? (
          <p className="mt-2 border-t border-border pt-1.5 text-[11px] italic leading-relaxed text-muted">
            {tr(language, 'Transcribiendo…', 'Transcribing…')}
          </p>
        ) : showTranscript && (
          <p
            className={`mt-2 border-t pt-1.5 text-[11px] leading-relaxed ${
              isFarmer ? 'border-primary/20 text-fg' : 'border-border text-fg'
            }`}
          >
            {message.text}
          </p>
        )}
      </div>
    </div>
  );
}

export function KusiSimulator({
  language,
  viewMode,
  diagnosis,
  loading = false,
  strategies,
  parcel,
  botConfig,
  rainDeltaPct,
  tempDeltaC,
  csrfToken,
  cachedEvidence = false,
  capturedAt,
}: KusiSimulatorProps) {
  const conversationScope = useRef(new ConversationScope());
  conversationScope.current.update(JSON.stringify([parcel?.id, parcel?.lat, parcel?.lon, language, viewMode, rainDeltaPct, tempDeltaC, cachedEvidence]));
  const [country, setCountry] = useState<string | null>(null);
  useEffect(() => {
    setCountry(null);
    if (!parcel) return;
    const controller = new AbortController();
    fetch(`/v1/parcels/${encodeURIComponent(parcel.id)}/location?language=${language}`, { credentials: 'same-origin', signal: controller.signal })
      .then(async response => {
        if (!response.ok) throw new Error('location unavailable');
        return response.json() as Promise<{ country?: string }>;
      })
      .then(result => { if (!controller.signal.aborted) setCountry(result.country ?? null); })
      .catch(() => {});
    return () => controller.abort();
  }, [parcel?.id, parcel?.lat, parcel?.lon, language]);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [draft, setDraft] = useState('');
  const [reviewVoiceId, setReviewVoiceId] = useState<string | null>(null);
  const [actionsOpen, setActionsOpen] = useState(true);
  const [showJson, setShowJson] = useState(false);
  const [thinking, setThinking] = useState(false);
  const [kusiSource, setKusiSource] = useState<Record<string, unknown> | null>(null);
  const [playingId, setPlayingId] = useState<string | null>(null);
  const [playProgress, setPlayProgress] = useState<Record<string, number>>({});
  const [expandedTranscripts, setExpandedTranscripts] = useState<Record<string, boolean>>({});
  const [recording, setRecording] = useState(false);
  const [recordSeconds, setRecordSeconds] = useState(0);
  const [micError, setMicError] = useState<string | null>(null);
  const messagesEndRef = useRef<HTMLDivElement | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const discardRef = useRef(false);
  const recordStartRef = useRef(0);
  const recordTimerRef = useRef<number | null>(null);
  const audioUrlsRef = useRef<string[]>([]);

  const stopAudioPlayback = () => {
    if (audioRef.current) {
      audioRef.current.pause();
      audioRef.current = null;
    }
    setPlayingId(null);
  };

  const releaseMic = () => {
    if (recordTimerRef.current !== null) {
      window.clearInterval(recordTimerRef.current);
      recordTimerRef.current = null;
    }
    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;
    recorderRef.current = null;
    setRecording(false);
  };

  useEffect(() => {
    const scope = conversationScope.current;
    const urls = audioUrlsRef.current;
    return () => {
      scope.invalidate();
      audioRef.current?.pause();
      discardRef.current = true;
      if (recorderRef.current?.state === 'recording') recorderRef.current.stop();
      streamRef.current?.getTracks().forEach((t) => t.stop());
      if (recordTimerRef.current !== null) window.clearInterval(recordTimerRef.current);
      urls.forEach((u) => URL.revokeObjectURL(u));
    };
  }, []);

  useEffect(() => {
    let active = true;
    fetchKusiSource(parcel?.id)
      .then((data) => {
        if (active) setKusiSource(data);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [parcel?.id, diagnosis?.annual_precip_mm, rainDeltaPct, tempDeltaC]);

  useEffect(() => {
    conversationScope.current.invalidate();
    setThinking(false);
    setReviewVoiceId(null);
    setDraft('');
    discardRef.current = true;
    if (recorderRef.current?.state === 'recording') recorderRef.current.stop();
    releaseMic();
    stopAudioPlayback();
    setPlayProgress({});
    setExpandedTranscripts({});

    if (!diagnosis) {
      setMessages([
        {
          id: 'empty-wait',
          sender: 'bot',
          kind: 'text',
          text: tr(
            language,
            'Listo para recibir tu parcela. Haz clic en "Analizar con NASA" y luego escríbeme o mándame una nota de voz.',
            'Ready for your field. Run the NASA analysis, then type or send me a voice note.'
          ),
          time: '10:30 AM',
        },
      ]);
      return;
    }

    setMessages([
      {
        id: 'bot-init-text',
        sender: 'bot',
        kind: 'text',
        text: buildBotGreeting(language, viewMode, diagnosis, strategies, parcel, rainDeltaPct, tempDeltaC),
        time: '10:30 AM',
      },
    ]);
  }, [
    cachedEvidence,
    diagnosis,
    language,
    viewMode,
    parcel?.id,
    parcel?.name,
    parcel?.current_crop,
    rainDeltaPct,
    tempDeltaC,
    strategies,
  ]);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }, [messages.length, thinking, recording]);

  /** Play the farmer's real recorded voice note. */
  const handleTogglePlay = (message: ChatMessage) => {
    if (playingId === message.id) {
      stopAudioPlayback();
      return;
    }
    stopAudioPlayback();
    if (!message.audioUrl) return;
    const audio = new Audio(message.audioUrl);
    audioRef.current = audio;
    setPlayingId(message.id);
    audio.ontimeupdate = () => {
      if (Number.isFinite(audio.duration) && audio.duration > 0) {
        setPlayProgress((prev) => ({ ...prev, [message.id]: audio.currentTime / audio.duration }));
      }
    };
    audio.onended = () => {
      setPlayProgress((prev) => ({ ...prev, [message.id]: 1 }));
      if (audioRef.current === audio) stopAudioPlayback();
    };
    audio.play().catch(() => stopAudioPlayback());
  };

  const handleToggleTranscript = (id: string) => {
    setExpandedTranscripts((prev) => ({ ...prev, [id]: !(prev[id] ?? true) }));
  };

  /** Ask the OpenRouter LLM (grounded on the on-screen NASA evidence); fall back to local rules. */
  const getBotReply = async (prompt: string): Promise<string> => {
    const fallback = () =>
      buildBotReply(language, viewMode, prompt, cachedEvidence && diagnosis ? { ...diagnosis, live_nasa_data: false } : diagnosis, strategies, parcel, rainDeltaPct, tempDeltaC, country);
    if (loading) return tr(language, 'Estoy actualizando los datos de esta parcela. Espera a que termine para consultar sus temporadas.', 'I am updating this field’s data. Please wait before asking about its seasons.');
    if (!csrfToken || !diagnosis) return fallback();
    try {
      const { reply } = await kusiChat(
        {
          message: prompt,
          language,
          audience: viewMode === 'agronomist' ? 'agronomist' : 'farmer',
          context: {
            provenance: { cached: cachedEvidence, captured_at: capturedAt },
            parcel,
            scenario: { rain_delta_pct: rainDeltaPct, temp_delta_c: tempDeltaC },
            diagnosis,
            strategies: strategies.map(({ monthly_calendar: _calendar, ...rest }) => rest),
          },
          history: messages.filter(m => !m.pendingReview).slice(-8).map((m) => ({ sender: m.sender, text: m.text })),
        },
        csrfToken,
        language,
      );
      return reply;
    } catch {
      return fallback();
    }
  };

  const handleSendText = async (promptText: string) => {
    const clean = promptText.trim();
    if (!clean || thinking) return;
    const nowTime = formatCurrentTime();
    const userMsg: ChatMessage = {
      id: `user-${Date.now()}`,
      sender: 'farmer',
      kind: 'text',
      text: clean,
      time: nowTime,
    };
    setMessages((prev) => reviewVoiceId
      ? prev.map(message => message.id === reviewVoiceId ? { ...message, text: clean, pendingReview: false } : message)
      : [...prev, userMsg]);
    setReviewVoiceId(null);
    setDraft('');
    setThinking(true);
    const generation = conversationScope.current.capture();
    const replyText = await getBotReply(clean);
    if (!conversationScope.current.isCurrent(generation)) return;
    setThinking(false);
    setMessages((prev) => [
      ...prev,
      { id: `bot-${Date.now()}`, sender: 'bot', kind: 'text', text: replyText, time: formatCurrentTime() },
    ]);
  };

  const handleVoiceNote = async (blob: Blob, seconds: number) => {
    const audioUrl = URL.createObjectURL(blob);
    audioUrlsRef.current.push(audioUrl);
    const id = `farmer-voice-${Date.now()}`;
    setMessages((prev) => [
      ...prev,
      {
        id,
        sender: 'farmer',
        kind: 'voice',
        text: '',
        durationLabel: formatDuration(seconds),
        time: formatCurrentTime(),
        waveformSeed: (prev.length % 5) + 1,
        audioUrl,
        pending: true,
      },
    ]);
    setThinking(true);
    const generation = conversationScope.current.capture();
    let transcript = '';
    try {
      if (!csrfToken) throw new Error('no session');
      transcript = (await transcribeVoice(blob, csrfToken, language)).trim();
    } catch {
      transcript = '';
    }
    if (!conversationScope.current.isCurrent(generation)) return;
    setMessages((prev) => prev.map((m) => (m.id === id ? { ...m, pending: false, pendingReview: language !== 'es' && language !== 'en' && Boolean(transcript), text: transcript || tr(language, '(sin transcripción)', '(no transcript)') } : m)));
    if (!transcript) {
      setThinking(false);
      setMessages((prev) => [
        ...prev,
        {
          id: `bot-${Date.now()}`,
          sender: 'bot',
          kind: 'text',
          text: tr(language, 'No pude entender el audio. ¿Puedes repetirlo o escribirme tu pregunta?', "I couldn't understand that voice note. Could you try again or type your question?"),
          time: formatCurrentTime(),
        },
      ]);
      return;
    }
    if (language !== 'es' && language !== 'en') {
      setDraft(transcript);
      setReviewVoiceId(id);
      setThinking(false);
      return;
    }
    const replyText = await getBotReply(transcript);
    if (!conversationScope.current.isCurrent(generation)) return;
    setThinking(false);
    setMessages((prev) => [
      ...prev,
      { id: `bot-${Date.now()}`, sender: 'bot', kind: 'text', text: replyText, time: formatCurrentTime() },
    ]);
  };

  /** Ask for microphone permission and start a real recording. */
  const startRecording = async () => {
    if (thinking || recording) return;
    setMicError(null);
    if (!speechInputSupported(language)) {
      setMicError(tr(language, 'El reconocimiento de voz no está disponible en este idioma. Puedes escribir tu pregunta.', 'Speech recognition is not available for this language. You can type your question.'));
      return;
    }
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
      setMicError(tr(language, 'Tu navegador no permite grabar audio.', 'Your browser cannot record audio.'));
      return;
    }
    stopAudioPlayback();
    const generation = conversationScope.current.capture();
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } });
      if (!conversationScope.current.isCurrent(generation)) {
        stream.getTracks().forEach(track => track.stop());
        return;
      }
      const mimeType = pickRecorderMime();
      const recorder = new MediaRecorder(stream, mimeType ? { mimeType } : undefined);
      streamRef.current = stream;
      recorderRef.current = recorder;
      chunksRef.current = [];
      discardRef.current = false;
      recorder.ondataavailable = (e) => {
        if (e.data.size > 0) chunksRef.current.push(e.data);
      };
      recorder.onstop = () => {
        const seconds = (Date.now() - recordStartRef.current) / 1000;
        const blob = new Blob(chunksRef.current, { type: recorder.mimeType || mimeType || 'audio/webm' });
        releaseMic();
        if (!discardRef.current && blob.size > 0 && seconds >= 0.5) void handleVoiceNote(blob, seconds);
      };
      recordStartRef.current = Date.now();
      setRecordSeconds(0);
      recorder.start();
      setRecording(true);
      recordTimerRef.current = window.setInterval(() => {
        const elapsed = (Date.now() - recordStartRef.current) / 1000;
        setRecordSeconds(elapsed);
        if (elapsed >= 120 && recorderRef.current?.state === 'recording') recorderRef.current.stop();
      }, 200);
    } catch (err) {
      releaseMic();
      const denied = err instanceof DOMException && (err.name === 'NotAllowedError' || err.name === 'SecurityError');
      setMicError(
        denied
          ? tr(language, 'Permiso de micrófono denegado. Actívalo en la barra de direcciones del navegador.', 'Microphone permission denied. Allow it from the browser address bar.')
          : tr(language, 'No se encontró un micrófono disponible.', 'No microphone was found.'),
      );
    }
  };

  const stopRecording = (send: boolean) => {
    discardRef.current = !send;
    if (recorderRef.current?.state === 'recording') recorderRef.current.stop();
    else releaseMic();
  };

  const channelLabel =
    botConfig.preferred_channel === 'telegram'
      ? 'Telegram'
      : botConfig.preferred_channel === 'both'
        ? 'WhatsApp + Telegram'
        : 'WhatsApp';

  const handleCallTrigger = () => {
    const top = getBestNonCurrentStrategy(strategies);
    const handleText = botConfig.telegram_handle ? ` (${botConfig.telegram_handle})` : '';
    const callSummary: ChatMessage = {
      id: `call-${Date.now()}`,
      sender: 'bot',
      kind: 'text',
      text: diagnosis
        ? tr(
            language,
            `Canal ${channelLabel}${handleText} activo. ${parcel?.name ?? 'Parcela'}: ${diagnosis.annual_precip_mm} mm lluvia · Top: ${top?.name ?? 'N/D'}.`,
            `${channelLabel}${handleText} channel active. ${parcel?.name ?? 'Field'}: ${diagnosis.annual_precip_mm} mm rain · Top: ${top?.name ?? 'N/A'}.`
          )
        : tr(
            language,
            `YachaBot listo en ${channelLabel}. Ejecuta un análisis NASA primero.`,
            `YachaBot ready on ${channelLabel}. Run a NASA analysis first.`
          ),
      time: formatCurrentTime(),
    };
    setMessages((prev) => [...prev, callSummary]);
  };

  const quickActions = [
    {
      id: 'rotation',
      label: tr(language, '¿Qué rotación sembrar?', 'What crop rotation?'),
      prompt: tr(
        language,
        '¿Qué rotación sembrar en esta campaña según la humedad NASA?',
        'What crop rotation should I plant this season?'
      ),
    },
    {
      id: 'nasa-moisture',
      label: tr(language, 'Clima y agua de mi parcela', 'Weather and water in my field'),
      prompt: tr(language, '¿Qué muestran los datos de mi parcela sobre la lluvia, el agua en la tierra y las plantas?', 'What do my field data show about rain, water in the soil and plants?'),
    },
    {
      id: 'risk-alert',
      label: tr(language, 'Riesgo helada / sequía', 'Frost / drought risk'),
      prompt: tr(language, 'Riesgo de helada, calor o sequía 7 días', '7-day frost, heat, or drought risk'),
    },
    {
      id: 'agronomist-check',
      label: tr(language, 'Revisión con agrónomo', 'Agronomist check'),
      prompt: tr(language, 'Revisión técnica histórica con agrónomo', 'Historical technical check with agronomist'),
    },
  ];

  const botTitle = parcel ? `YachaBot · ${parcel.name}` : 'YachaBot · NASA';
  const statusSubtitle = loading
    ? tr(language, 'Calculando NASA...', 'Updating NASA...')
    : recording
      ? tr(language, 'Grabando nota de voz…', 'Recording voice note…')
      : tr(language, `Simulador ${channelLabel} · Texto + notas de voz`, `${channelLabel} Simulator · Text + voice notes`);

  return (
    <section aria-label={tr(language, 'Simulador móvil YachaBot', 'YachaBot mobile simulator')} className="space-y-3">
      <div className="space-y-1 text-xs text-fg-2">
        <p>{parcel?.name ?? tr(language, 'Sin parcela seleccionada', 'No field selected')}{country ? ` · ${country}` : ''}</p>
        <p className="text-muted">{tr(language, 'País aproximado por coordenadas. Temporadas basadas en datos históricos.', 'Approximate country from coordinates. Seasons are based on historical data.')}</p>
        {cachedEvidence && <p role="status">{tr(language, 'Usando datos guardados', 'Using saved data')}{capturedAt ? ` · ${new Date(capturedAt).toLocaleDateString(formatLocale(language), { timeZone: 'UTC' })} (UTC)` : ''}</p>}
        {diagnosis && <details>
          <summary className="cursor-pointer py-2">{tr(language, 'Ver meses con riesgo', 'View months with risks')}</summary>
          <p>{tr(language, 'Poca lluvia: ', 'Low rainfall: ')}{diagnosis.dry_months.join(', ') || tr(language, 'Sin meses señalados', 'No months flagged')}</p>
          <p>{tr(language, 'Posibles heladas: ', 'Possible frost: ')}{diagnosis.frost_risk_months.join(', ') || tr(language, 'Sin meses señalados', 'No months flagged')}</p>
          <p>{tr(language, 'Calor: ', 'Heat: ')}{diagnosis.heat_stress_months.join(', ') || tr(language, 'Sin meses señalados', 'No months flagged')}</p>
          <p className="py-1 text-muted">{tr(language, 'Son indicadores históricos; no predicen el próximo año ni aseguran que ocurran todos los días.', 'These are historical indicators, not next-year predictions or events expected every day.')}</p>
        </details>}
      </div>
      {/* Realistic iPhone outer chassis */}
      <div className="relative mx-auto w-full max-w-[360px]">
        {/* Decorative physical side buttons */}
        <span className="pointer-events-none absolute -left-[3px] top-24 h-7 w-[3px] rounded-l bg-surface-3" />
        <span className="pointer-events-none absolute -left-[3px] top-36 h-10 w-[3px] rounded-l bg-surface-3" />
        <span className="pointer-events-none absolute -left-[3px] top-48 h-10 w-[3px] rounded-l bg-surface-3" />
        <span className="pointer-events-none absolute -right-[3px] top-32 h-14 w-[3px] rounded-r bg-surface-3" />

        <div className="overflow-hidden rounded-[44px] border-[10px] border-border-strong bg-surface shadow-[0_18px_40px_rgba(0,0,0,0.4)]">
          {/* iOS status bar + Dynamic Island */}
          <div className="flex items-center justify-between bg-surface px-5 pb-1.5 pt-2.5 text-fg">
            <span className="text-[11px] font-semibold tracking-tight tabular-nums">10:30</span>
            <div className="h-[20px] w-[88px] rounded-full bg-surface-3" aria-hidden="true" />
            <div className="flex items-center gap-1.5">
              <Signal className="h-3 w-3" />
              <Wifi className="h-3 w-3" />
              <BatteryFull className="h-3.5 w-3.5" />
            </div>
          </div>

          {/* WhatsApp-style header bar */}
          <div className="flex items-center justify-between border-b border-border/80 bg-surface px-2.5 py-2">
            <div className="flex min-w-0 items-center gap-1.5">
              <button
                type="button"
                onClick={() => setActionsOpen((prev) => !prev)}
                aria-label={tr(language, 'Mostrar u ocultar accesos rápidos', 'Toggle quick prompts')}
                className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-fg hover:bg-surface-2"
              >
                <ChevronLeft className="h-5 w-5" />
              </button>

              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-primary/12 text-accent">
                <Sprout className="h-4.5 w-4.5" />
              </div>

              <div className="min-w-0">
                <p className="truncate text-[13px] font-semibold leading-tight text-fg">{botTitle}</p>
                <p className="truncate text-[11px] font-medium leading-tight text-muted">{statusSubtitle}</p>
              </div>
            </div>

            <div className="flex shrink-0 items-center gap-0.5 text-fg">
              <button
                type="button"
                onClick={handleCallTrigger}
                aria-label={tr(language, 'Resumen de canal', 'Channel summary')}
                className="flex h-7 w-7 items-center justify-center rounded-full hover:bg-surface-2"
              >
                <Video className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={() => setShowJson((prev) => !prev)}
                aria-label={tr(language, 'Ver contrato JSON', 'Toggle JSON payload')}
                aria-pressed={showJson}
                className={`flex h-7 w-7 items-center justify-center rounded-full transition-colors ${
                  showJson ? 'bg-primary text-primary-fg' : 'hover:bg-surface-2'
                }`}
              >
                <Code2 className="h-4 w-4" />
              </button>
            </div>
          </div>

          {/* Warm WhatsApp chat canvas */}
          <div className="h-[360px] space-y-2.5 overflow-y-auto bg-surface-2 px-3 py-3">
            <div className="mx-auto max-w-[94%] rounded-lg bg-warn-soft px-2.5 py-1.5 text-center text-[11px] font-medium leading-snug text-warn shadow-[0_1px_1px_rgba(15,23,42,0.06)]">
              {tr(
                language,
                'Escribe o graba una nota de voz: YachaBot la transcribe y responde en texto con el diagnóstico NASA de tu parcela.',
                'Type or record a voice note: YachaBot transcribes it and replies in text using your field’s NASA diagnosis.'
              )}
            </div>
            {messages.map((msg) => {
              if (msg.kind === 'voice') {
                return (
                  <VoiceBubble
                    key={msg.id}
                    message={msg}
                    language={language}
                    isPlaying={playingId === msg.id}
                    progress={playProgress[msg.id] ?? 0}
                    showTranscript={expandedTranscripts[msg.id] ?? true}
                    onTogglePlay={handleTogglePlay}
                    onToggleTranscript={handleToggleTranscript}
                  />
                );
              }

              const isFarmer = msg.sender === 'farmer';
              return (
                <div key={msg.id} className={`flex ${isFarmer ? 'justify-end' : 'justify-start'}`}>
                  <div
                    className={`max-w-[84%] rounded-2xl px-3 py-2 text-[12px] leading-[1.42] shadow-[0_1px_1px_rgba(0,0,0,0.3)] ${
                      isFarmer
                        ? 'rounded-tr-sm bg-accent-soft text-fg'
                        : 'rounded-tl-sm bg-surface text-fg'
                    }`}
                  >
                    <p className="whitespace-pre-line">{msg.text}</p>
                    <div
                      className={`mt-1 flex items-center justify-end gap-1 text-[10px] leading-none tabular-nums ${
                        isFarmer ? 'text-accent' : 'text-muted'
                      }`}
                    >
                      <span>{msg.time}</span>
                      {isFarmer && <CheckCheck className="h-3 w-3 text-info" />}
                    </div>
                  </div>
                </div>
              );
            })}
            {thinking && (
              <div className="flex justify-start" role="status">
                <div className="rounded-2xl rounded-tl-sm border border-border bg-surface px-3 py-2 text-[12px] italic text-muted">
                  {tr(language, 'YachaBot está escribiendo…', 'YachaBot is typing…')}
                </div>
              </div>
            )}
            <div ref={messagesEndRef} />
          </div>

          {/* Collapsible quick-prompt chips inside bottom drawer */}
          {actionsOpen && (
            <div className="flex flex-wrap gap-1.5 border-t border-border bg-surface-2 px-2.5 py-2">
              {quickActions.map((action) => (
                <button
                  key={action.id}
                  type="button"
                  onClick={() => handleSendText(action.prompt)}
                  className="rounded-full border border-border bg-surface px-2.5 py-1 text-[10.5px] font-medium text-accent transition-colors hover:bg-accent-soft/60"
                >
                  {action.label}
                </button>
              ))}
            </div>
          )}

          {reviewVoiceId && <p role="status" className="bg-surface px-3 py-2 text-xs text-fg-2">{({pt:'Revise a transcrição abaixo, corrija se necessário e envie.',fr:'Vérifiez la transcription ci-dessous, corrigez-la si nécessaire, puis envoyez-la.',hi:'नीचे दिया गया लिखित पाठ जाँचें, ज़रूरत हो तो सुधारें और फिर भेजें।',sw:'Kagua maandishi hapa chini, yasahihishe ikihitajika, kisha uyatume.'} as Partial<Record<Language,string>>)[language]}</p>}
          {micError && (
            <p role="alert" className="border-t border-border bg-danger-soft px-3 py-1.5 text-[10.5px] leading-snug text-danger">
              {micError}
            </p>
          )}

          {/* Authentic WhatsApp bottom composer */}
          {recording ? (
            <div className="flex items-center gap-2 border-t border-border/80 bg-surface-2 px-2.5 py-2" role="status">
              <button
                type="button"
                onClick={() => stopRecording(false)}
                aria-label={tr(language, 'Descartar nota de voz', 'Discard voice note')}
                className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-danger hover:bg-danger-soft"
              >
                <Trash2 className="h-4.5 w-4.5" />
              </button>
              <div className="flex min-w-0 flex-1 items-center gap-2 rounded-full border border-border/80 bg-surface px-3 py-1.5">
                <span className="h-2 w-2 shrink-0 animate-pulse rounded-full bg-danger" aria-hidden="true" />
                <span className="text-[12px] font-medium tabular-nums text-fg">{formatDuration(recordSeconds)}</span>
                <span className="truncate text-[11px] text-muted">{tr(language, 'Grabando… toca para enviar', 'Recording… tap to send')}</span>
              </div>
              <button
                type="button"
                onClick={() => stopRecording(true)}
                aria-label={tr(language, 'Detener y enviar nota de voz', 'Stop and send voice note')}
                className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-primary text-primary-fg hover:bg-primary-hover"
              >
                <Square className="h-3.5 w-3.5 fill-current" />
              </button>
            </div>
          ) : (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              handleSendText(draft);
            }}
            className="flex items-center gap-1.5 border-t border-border/80 bg-surface-2 px-2.5 py-2"
          >
            <button
              type="button"
              onClick={() => setActionsOpen((prev) => !prev)}
              aria-label={tr(language, 'Alternar preguntas rápidas', 'Toggle quick questions')}
              aria-expanded={actionsOpen}
              className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-fg hover:bg-surface-2/70"
            >
              <Plus className="h-5 w-5" />
            </button>

            <div className="flex min-w-0 flex-1 items-center rounded-full border border-border/80 bg-surface px-3 py-1">
              <input
                type="text"
                value={draft}
                onChange={(e) => setDraft(e.target.value)}
                placeholder={tr(language, 'Mensaje para YachaBot...', 'Message YachaBot...')}
                className="w-full min-w-0 bg-transparent text-[12px] text-fg placeholder:text-muted focus:outline-none"
              />
              <Smile className="ml-1.5 h-4 w-4 shrink-0 text-muted" />
            </div>

            <button
              type="button"
              onClick={() =>
                handleSendText(
                  tr(language, '¿Qué muestra la humedad del suelo NASA y NDVI aquí?', 'What does NASA soil moisture and NDVI show here?')
                )
              }
              aria-label={tr(language, 'Enviar consulta de parcela', 'Send field snapshot query')}
              className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-fg hover:bg-surface-2/70"
            >
              <Camera className="h-4.5 w-4.5" />
            </button>

            {draft.trim().length > 0 ? (
              <button
                type="submit"
                aria-label={tr(language, 'Enviar mensaje', 'Send message')}
                className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-primary text-primary-fg hover:bg-primary-hover"
              >
                <Send className="h-4 w-4" />
              </button>
            ) : (
              <button
                type="button"
                onClick={() => void startRecording()}
                disabled={thinking}
                aria-label={tr(language, 'Grabar nota de voz', 'Record voice note')}
                title={tr(language, 'Grabar nota de voz', 'Record voice note')}
                className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-accent hover:bg-accent-soft disabled:opacity-40"
              >
                <Mic className="h-4.5 w-4.5" />
              </button>
            )}
          </form>
          )}

          {/* iPhone bottom home indicator */}
          <div className="flex justify-center bg-surface pb-2 pt-1.5">
            <span className="h-1 w-28 rounded-full bg-surface-3" aria-hidden="true" />
          </div>
        </div>
      </div>

      {/* Real bot links — the simulator above is a preview; these open the live Kusi bot */}
      <div className="mx-auto max-w-[360px] space-y-2">
        <p className="text-center text-[11px] text-muted">
          {tr(language, '¿Quieres conversar con el bot real?', 'Want to chat with the real bot?')}
        </p>
        <div className="grid grid-cols-2 gap-2">
          <a
            href={KUSI_WHATSAPP_URL}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-primary px-3 py-2 text-xs font-semibold text-primary-fg hover:bg-primary-hover"
          >
            {tr(language, 'Probar en WhatsApp', 'Try it on WhatsApp')}
            <ExternalLink className="h-3.5 w-3.5" />
          </a>
          <a
            href={KUSI_TELEGRAM_URL}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-border bg-surface-2 px-3 py-2 text-xs font-semibold text-fg hover:border-border-strong"
          >
            {tr(language, 'Probar en Telegram', 'Try it on Telegram')}
            <ExternalLink className="h-3.5 w-3.5" />
          </a>
        </div>
      </div>

      {/* Collapsible Kusi JSON source inspector below phone */}
      {showJson && (
        <div className="mx-auto max-w-[360px] rounded-2xl border border-border bg-surface p-3">
          <div className="mb-1.5 flex items-center justify-between">
            <span className="text-[11px] font-semibold text-fg">
              /v1/bot/kusi-source
            </span>
            <button
              type="button"
              onClick={() => setShowJson(false)}
              className="text-[11px] font-medium text-muted hover:text-fg"
            >
              {tr(language, 'Cerrar', 'Close')}
            </button>
          </div>
          <pre className="max-h-56 overflow-auto rounded-xl bg-surface p-2.5 text-[10.5px] leading-relaxed text-accent">
            {JSON.stringify(
              kusiSource ?? {
                parcel_id: parcel?.id ?? null,
                preferred_channel: botConfig.preferred_channel,
              },
              null,
              2
            )}
          </pre>
        </div>
      )}
    </section>
  );
}
