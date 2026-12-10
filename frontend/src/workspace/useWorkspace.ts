
import { useLocation, useNavigate } from 'react-router';
import { toast } from 'sonner';
import { useCallback, useEffect, useRef, useState } from 'react';

import { analyzeParcel, createParcel, deleteParcel, fetchProfile, logoutSession, SESSION_EXPIRED, startDemoOnboarding, updateBotConfig, updateParcel } from '../api';








import { getVerifiedSnapshot, saveVerifiedSnapshot } from '../contingencySnapshots';
import { tr } from '../i18n';
import { isLanguage, formatLocale, loadLanguage, languageLoaded } from '../localization';
import { BotConfig, DemoRegion, FarmerProfile, Language, Parcel, RotationCompareResponse, ViewMode } from '../types';


export function useWorkspace() {
  // Spanish by default (spec 004 RF-H05); only an explicit selector choice is remembered.
  const [language, setLanguageState] = useState<Language>(() => {
    try {
      const saved = localStorage.getItem('yachaLanguage');
      return isLanguage(saved) && languageLoaded(saved) ? saved : 'es';
    } catch {
      return 'es';
    }
  });
  const languageRequest = useRef(0);
  const setLanguage = async (next: Language) => {
    const request = ++languageRequest.current;
    const ready = await loadLanguage(next);
    if (request !== languageRequest.current) return;
    if (!ready) {
      toast.error(tr(language,'No se pudo cargar ese idioma. Inténtalo de nuevo.','Could not load that language. Please try again.'));
      return;
    }
    setLanguageState(next);
    try {
      localStorage.setItem('yachaLanguage', next);
    } catch {
      /* storage unavailable: keep in-memory choice */
    }
  };
  useEffect(() => { document.documentElement.lang = language; }, [language]);
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const workspaceView = (pathname.slice(1) || 'field') as 'field' | 'fit' | 'yield' | 'whatif' | 'twin' | 'kusi';
  const setWorkspaceView = (view: string) => navigate(view === 'field' ? '/' : `/${view}`);
  const [viewMode, setViewMode] = useState<ViewMode>(() =>
    localStorage.getItem('fieldShiftViewMode') === 'agronomist' ? 'agronomist' : 'farmer',
  );
  const [profile, setProfile] = useState<FarmerProfile | null>(null);
  const [checkingSession, setCheckingSession] = useState(true);
  const [sessionError, setSessionError] = useState<string | null>(null);

  const [selectedLat, setSelectedLat] = useState<number | null>(null);
  const [selectedLon, setSelectedLon] = useState<number | null>(null);
  // Camera requests are distinct from loading/selecting parcel data.
  const [focusZoom, setFocusRequest] = useState(0);
  const setFocusZoom = (enabled: boolean) => { if (enabled) setFocusRequest(n => n + 1); };
  const mapCameraRef = useRef<{ center: [number, number]; zoom: number; consumedFocus: number }>({ center: [15, 0], zoom: 2, consumedFocus: 0 });

  const [focusedParcelId, setFocusedParcelId] = useState<string | null>(null);
  const [parcelStatus, setParcelStatus] = useState('');
  const [newFormTrigger, setNewFormTrigger] = useState(0);
  const [drawTrigger, setDrawTrigger] = useState(0);
  const [locateTrigger, setLocateTrigger] = useState(0);
  const [pendingPolygon, setPendingPolygon] = useState<[number, number][] | null>(null);
  const [pendingAreaHa, setPendingAreaHa] = useState<number | null>(null);
  const [isEstimatedArea, setIsEstimatedArea] = useState(false);

  const [rainDeltaPct, setRainDeltaPct] = useState(0);
  const [tempDeltaC, setTempDeltaC] = useState(0);

  const [analysisLoading, setAnalysisLoading] = useState(false);
  const [analysisError, setAnalysisError] = useState<string | null>(null);
  const [baselineData, setBaselineData] = useState<RotationCompareResponse | null>(null);
  const [lastData, setLastData] = useState<RotationCompareResponse | null>(null);
  const [isContingencySnapshot, setIsContingencySnapshot] = useState(false);
  const [snapshotTimestamp, setSnapshotTimestamp] = useState<string | null>(null);

  const [showBotSettings, setShowBotSettings] = useState(false);
  const [botDraft, setBotDraft] = useState<BotConfig>({
    preferred_channel: 'whatsapp',
    telegram_handle: '',
    bot_language: 'es',
    bot_audience: 'farmer',
    alert_frequency: 'immediate',
    alerts_enabled: true,
  });
  const [savingBot, setSavingBot] = useState(false);
  const [botStatus, setBotStatus] = useState('');

  const [demoLoading, setDemoLoading] = useState(false);
  const [demoPickerOpen, setDemoPickerOpen] = useState(false);
  const [demoTourKey, setDemoTourKey] = useState(0);

  const runIdRef = useRef(0);
  const analysisCacheRef = useRef<Map<string, RotationCompareResponse>>(new Map());
  const bootstrapRef = useRef(false);

  useEffect(() => {
    document.documentElement.lang = language;
    document.title = tr(
      language,
      'YACHA — Decisiones agrícolas con datos NASA',
      'YACHA — Climate-aware crop decisions with NASA data',
    );
  }, [language]);

  useEffect(() => {
    localStorage.setItem('fieldShiftViewMode', viewMode);
  }, [viewMode]);

  const bootstrapSession = useCallback(
    async () => {
      setCheckingSession(true);
      setSessionError(null);
      try {
        const data = await fetchProfile();
        if (!data) {
          // Not signed in: App shows the login screen.
          setProfile(null);
          return;
        }
        setProfile(data);
        if (data.bot_config) {
          setBotDraft(data.bot_config);
        }
        if (data.parcels.length > 0) {
          const first = data.parcels[0];
          setFocusedParcelId(first.id);
          setSelectedLat(first.lat);
          setSelectedLon(first.lon);
          // Restore parcel data without moving the initial world view.
        } else {
          setSelectedLat(null);
          setSelectedLon(null);
          setFocusedParcelId(null);
        }
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        setProfile(null);
        setSessionError(message);
      } finally {
        setCheckingSession(false);
      }
    },
    [language],
  );

  useEffect(() => {
    const expired = () => clearSession();
    window.addEventListener(SESSION_EXPIRED, expired);
    return () => window.removeEventListener(SESSION_EXPIRED, expired);
  }, []);

  useEffect(() => {
    if (bootstrapRef.current) return;
    bootstrapRef.current = true;
    void bootstrapSession();
  }, [bootstrapSession]);

  const refreshParcels = useCallback(async () => {
    try {
      const latest = await fetchProfile();
      if (!latest) throw new Error(tr(language, 'No se pudo actualizar la lista de parcelas. Recarga la página.', 'Could not refresh fields. Reload the page.'));
      setProfile(latest);
      return true;
    } catch (error) {
      setParcelStatus(error instanceof Error ? error.message : String(error));
      return false;
    }
  }, [language]);

  useEffect(() => {
    if (workspaceView === 'twin' && profile) void refreshParcels();
  }, [workspaceView, refreshParcels]);

  const runAnalysis = useCallback(
    async (
      parcelId: string | null,
      rain: number,
      temp: number,
      lang: Language,
      forceRefresh = false,
    ) => {
      if (!parcelId) {
        toast.warning(tr(lang, 'Elige un punto en el mapa', 'Choose a point on the map'));
        return;
      }
      if (!profile) return;
      const run = ++runIdRef.current;
      const parcelObj = profile.parcels.find((p) => p.id === parcelId) ?? null;
      if (!parcelObj || !Number.isFinite(parcelObj.lat) || !Number.isFinite(parcelObj.lon)) {
        toast.warning(tr(lang, 'Elige un punto en el mapa', 'Choose a point on the map'));
        return;
      }

      async function resolveScenario(r: number, t: number): Promise<{
        data: RotationCompareResponse;
        contingency: boolean;
        savedAt: string | null;
      }> {
        const cacheKey = `${parcelId}:${r}:${t}:${lang}`;
        const cached = !forceRefresh ? analysisCacheRef.current.get(cacheKey) : undefined;
        if (cached) {
          return { data: cached, contingency: Boolean(cached.from_storage), savedAt: cached.persisted_at ?? null };
        }
        try {
          const liveResult = await analyzeParcel(
            parcelId!,
            { rain_delta_pct: r, temp_delta_c: t, language: lang },
            profile!.csrf,
          );
          analysisCacheRef.current.set(cacheKey, liveResult);
          if (parcelObj) {
            saveVerifiedSnapshot(parcelObj, r, t, lang, liveResult);
          }
          return { data: liveResult, contingency: Boolean(liveResult.from_storage), savedAt: liveResult.persisted_at ?? null };
        } catch (err) {
          const fallback = getVerifiedSnapshot(parcelObj, r, t, lang);
          if (fallback) {
            return { data: { ...fallback.data, from_storage: true, persisted_at: fallback.savedAt }, contingency: true, savedAt: fallback.savedAt };
          }
          throw err;
        }
      }

      const activeCached = !forceRefresh
        ? analysisCacheRef.current.get(`${parcelId}:${rain}:${temp}:${lang}`)
        : undefined;
      const baseCached = !forceRefresh
        ? analysisCacheRef.current.get(`${parcelId}:0:0:${lang}`)
        : undefined;

      if (activeCached && (rain === 0 && temp === 0 ? true : baseCached !== undefined)) {
        setLastData(activeCached);
        setBaselineData(rain === 0 && temp === 0 ? activeCached : (baseCached ?? null));
        setAnalysisError(null);
        setAnalysisLoading(false);
        setIsContingencySnapshot(Boolean(activeCached.from_storage));
        setSnapshotTimestamp(activeCached.persisted_at ?? null);
        return;
      }

      setAnalysisLoading(true);
      setAnalysisError(null);

      try {
        if (rain === 0 && temp === 0) {
          const res = await resolveScenario(0, 0);
          if (run !== runIdRef.current) return;
          setLastData(res.data);
          setBaselineData(res.data);
          setIsContingencySnapshot(res.contingency);
          setSnapshotTimestamp(res.savedAt);
        } else {
          const [activeRes, baseRes] = await Promise.all([
            resolveScenario(rain, temp),
            resolveScenario(0, 0).catch(() => null),
          ]);
          if (run !== runIdRef.current) return;
          setLastData(activeRes.data);
          setBaselineData(baseRes?.data ?? null);
          setIsContingencySnapshot(activeRes.contingency || Boolean(baseRes?.contingency));
          setSnapshotTimestamp(activeRes.savedAt ?? baseRes?.savedAt ?? null);
        }
      } catch (error) {
        if (run !== runIdRef.current) return;
        const message = error instanceof Error ? error.message : String(error);
        setLastData(null);
        setBaselineData(null);
        setIsContingencySnapshot(false);
        setSnapshotTimestamp(null);
        setAnalysisError(message);
      } finally {
        if (run === runIdRef.current) {
          setAnalysisLoading(false);
        }
      }
    },
    [profile],
  );

  useEffect(() => {
    if (!profile || !focusedParcelId) {
      setLastData(null);
      setBaselineData(null);
      setAnalysisError(null);
      setIsContingencySnapshot(false);
      setSnapshotTimestamp(null);
      return;
    }
    // Invalidate the previous field immediately, including during the debounce window.
    runIdRef.current += 1;
    setLastData(null);
    setBaselineData(null);
    setAnalysisLoading(true);
    const timer = window.setTimeout(() => {
      void runAnalysis(focusedParcelId, rainDeltaPct, tempDeltaC, language);
    }, 180);
    return () => window.clearTimeout(timer);
  }, [profile, focusedParcelId, rainDeltaPct, tempDeltaC, language, runAnalysis]);

  function handleSelectCoords(lat: number, lon: number, zoom = false) {
    setFocusZoom(zoom);
    setSelectedLat(lat);
    setSelectedLon(lon);
    if (!zoom) {
      setPendingPolygon(null);
      setPendingAreaHa(null);
      setIsEstimatedArea(false);
    }
    setParcelStatus(
      tr(
        language,
        'Punto marcado en el mapa. Usa "Dibujar linderos" o "Nuevo campo" abajo para guardarlo.',
        'Pin dropped on map. Use "Draw boundary" or "New field" below to save it.',
      ),
    );
  }

  function handleFocusParcel(id: string) {
    if (!profile) return;
    const parcel = profile.parcels.find((p) => p.id === id);
    if (!parcel) return;

    runIdRef.current++;
    if (workspaceView === 'field') setFocusZoom(true);
    setSelectedLat(parcel.lat);
    setSelectedLon(parcel.lon);
    setFocusedParcelId(id);
    setPendingPolygon(null);
    setPendingAreaHa(null);
    setIsEstimatedArea(false);
    setParcelStatus('');
  }

  function handleChangeScenario(rain: number, temp: number) {
    setRainDeltaPct(rain);
    setTempDeltaC(temp);
  }

  function invalidateParcelCache(parcelId: string) {
    for (const key of analysisCacheRef.current.keys()) {
      if (key.startsWith(`${parcelId}:`)) {
        analysisCacheRef.current.delete(key);
      }
    }
  }

  async function handleSaveParcel(payload: Omit<Parcel, 'id'>) {
    if (!profile) return;
    try {
      const created = await createParcel(payload, profile.csrf, language);
      setProfile((prev) => (prev ? { ...prev, parcels: [...prev.parcels, created] } : prev));
      setFocusedParcelId(created.id);
      setSelectedLat(created.lat);
      setSelectedLon(created.lon);
      setPendingPolygon(null);
      setPendingAreaHa(null);
      setIsEstimatedArea(false);
      setFocusZoom(true);
      setParcelStatus(`${tr(language, 'Guardado:', 'Saved:')} ${created.name}`);
      return true;
    } catch (error) {
      setParcelStatus(error instanceof Error ? error.message : String(error));
      return false;
    }
  }

  function handlePolygonComplete(
    polygon: [number, number][],
    areaHa: number,
    centroidLat: number,
    centroidLon: number,
    isEstimated: boolean,
  ) {
    setFocusZoom(true);
    setSelectedLat(centroidLat);
    setSelectedLon(centroidLon);
    setPendingPolygon(polygon);
    setPendingAreaHa(areaHa);
    setIsEstimatedArea(isEstimated);
    setNewFormTrigger((n) => n + 1);
    setParcelStatus(
      isEstimated
        ? tr(
            language,
            'Ubicación lista (~1 ha estimada). Elige semilla, fecha de siembra y riego abajo.',
            'Location ready (~1 ha estimated). Choose seed, planting date, and irrigation below.',
          )
        : tr(
            language,
            `Polígono listo (${areaHa.toFixed(2)} ha). Completa semilla, fecha y riego abajo para guardar.`,
            `Polygon ready (${areaHa.toFixed(2)} ha). Complete seed, planting date, and irrigation below to save.`,
          ),
    );
    window.setTimeout(() => {
      document.getElementById('workspaceControls')?.scrollIntoView({
        behavior: 'smooth',
        block: 'nearest',
      });
    }, 60);
  }

  async function handleUpdateParcel(id: string, payload: Omit<Parcel, 'id'>) {
    if (!profile) return;
    try {
      const updated = await updateParcel(id, payload, profile.csrf, language);
      invalidateParcelCache(id);
      setProfile((prev) =>
        prev
          ? {
              ...prev,
              parcels: prev.parcels.map((p) => (p.id === id ? updated : p)),
            }
          : prev,
      );
      setFocusedParcelId(updated.id);
      setSelectedLat(updated.lat);
      setSelectedLon(updated.lon);
      setPendingPolygon(null);
      setPendingAreaHa(null);
      setIsEstimatedArea(false);
      setFocusZoom(true);
      setParcelStatus(`${tr(language, 'Actualizado:', 'Updated:')} ${updated.name}`);
      void runAnalysis(updated.id, rainDeltaPct, tempDeltaC, language, true);
    } catch (error) {
      setParcelStatus(error instanceof Error ? error.message : String(error));
    }
  }

  async function handleDeleteParcel(id: string) {
    if (!profile) return;
    try {
      await deleteParcel(id, profile.csrf, language);
      invalidateParcelCache(id);
      const remaining = profile.parcels.filter((p) => p.id !== id);
      setProfile((prev) => (prev ? { ...prev, parcels: remaining } : prev));

      let nextFocused = focusedParcelId === id ? null : focusedParcelId;
      if (!nextFocused && remaining.length > 0) {
        nextFocused = remaining[0].id;
      }
      const nextFocusParcel = remaining.find((p) => p.id === nextFocused);
      if (nextFocusParcel) {
        setSelectedLat(nextFocusParcel.lat);
        setSelectedLon(nextFocusParcel.lon);
        setFocusZoom(true);
      }
      setFocusedParcelId(nextFocused);
      setParcelStatus(tr(language, 'Campo eliminado.', 'Field deleted.'));
      return true;
    } catch (error) {
      setParcelStatus(error instanceof Error ? error.message : String(error));
      return false;
    }
  }

  async function handleSaveBotSettings(e: React.FormEvent) {
    e.preventDefault();
    if (!profile) return;
    setSavingBot(true);
    setBotStatus('');
    try {
      const updated = await updateBotConfig(botDraft, profile.csrf, language);
      setProfile((prev) => (prev ? { ...prev, bot_config: updated } : prev));
      setBotStatus(tr(language, 'Preferencias guardadas.', 'Preferences saved.'));
    } catch (error) {
      setBotStatus(error instanceof Error ? error.message : String(error));
    } finally {
      setSavingBot(false);
    }
  }

  async function handleLogout() {
    try {
      await logoutSession(language);
    } catch {
      // Ignore logout network errors: local state is cleared either way
    } finally {
      clearSession();
    }
  }

  /** Forget everything tied to the signed-out (or deleted) account; App then shows the login screen. */
  function clearSession() {
    runIdRef.current++;
    analysisCacheRef.current.clear();
    setProfile(null);
    setSelectedLat(null);
    setSelectedLon(null);
    setFocusedParcelId(null);
    setLastData(null);
    setBaselineData(null);
    setPendingPolygon(null);
    setPendingAreaHa(null);
    setIsEstimatedArea(false);
    setIsContingencySnapshot(false);
    setSnapshotTimestamp(null);
    setAnalysisError(null);
    setParcelStatus('');
    setShowBotSettings(false);
    setBotStatus('');
  }

  const patchProfile = (patch: Partial<FarmerProfile>) => setProfile((prev) => (prev ? { ...prev, ...patch } : prev));

  async function startDemo(region: DemoRegion = 'andes') {
    setDemoLoading(true);
    try {
      const demo = await startDemoOnboarding({ seed_parcels: true, region }, profile?.csrf ?? '', language);
      const latest = await fetchProfile();
      if (!latest) throw new Error(tr(language, 'No se pudo cargar la demo.', 'Could not load the demo.'));
      setProfile(latest);
      setDemoPickerOpen(false);
      const target = latest.parcels.find((p) => p.name === demo.focus_parcel) ?? latest.parcels[0];
      if (target) {
        runIdRef.current++;
        setFocusedParcelId(target.id);
        setSelectedLat(target.lat);
        setSelectedLon(target.lon);
        setFocusZoom(true);
        setPendingPolygon(null);
        setPendingAreaHa(null);
        navigate('/');
        setDemoTourKey((n) => n + 1);
      }
    } catch (error) {
      toast.error(error instanceof Error ? error.message : String(error));
    } finally {
      setDemoLoading(false);
    }
  }

  const focusedParcel = profile?.parcels.find((p) => p.id === focusedParcelId) ?? null;

  const channelBadgeText = profile
    ? profile.bot_config.preferred_channel === 'both'
      ? 'WhatsApp & Telegram'
      : profile.bot_config.preferred_channel === 'telegram'
        ? 'Telegram'
        : 'WhatsApp'
    : '';

  const formattedSnapshotDate = snapshotTimestamp
    ? new Date(snapshotTimestamp).toLocaleString(formatLocale(language), {
        dateStyle: 'medium',
        timeStyle: 'short',
      })
    : null;

 return { mapCameraRef, demoLoading, demoTourKey, startDemo, demoPickerOpen, setDemoPickerOpen, snapshotTimestamp, refreshParcels, analysisError, analysisLoading, baselineData, bootstrapSession, botDraft, botStatus, channelBadgeText, checkingSession, drawTrigger, focusZoom, focusedParcel, focusedParcelId, formattedSnapshotDate, handleChangeScenario, handleDeleteParcel, handleFocusParcel, handleLogout, clearSession, patchProfile, handlePolygonComplete, handleSaveBotSettings, handleSaveParcel, handleSelectCoords, handleUpdateParcel, isContingencySnapshot, isEstimatedArea, language, lastData, locateTrigger, newFormTrigger, parcelStatus, pendingAreaHa, pendingPolygon, profile, rainDeltaPct, runAnalysis, savingBot, selectedLat, selectedLon, sessionError, setBotDraft, setBotStatus, setDrawTrigger, setIsEstimatedArea, setLanguage, setLocateTrigger, setNewFormTrigger, setPendingAreaHa, setPendingPolygon, setShowBotSettings, setViewMode, setWorkspaceView, showBotSettings, tempDeltaC, viewMode, workspaceView };
}
