export type Language = 'es' | 'en' | 'pt' | 'fr' | 'hi' | 'sw' | 'qu';
export type ViewMode = 'farmer' | 'agronomist';
export type BotChannelType = 'whatsapp' | 'telegram' | 'both';
export type AlertFrequencyType = 'immediate' | 'weekly' | 'on_demand';

export interface BotConfig {
  preferred_channel: BotChannelType;
  telegram_handle: string;
  bot_language: Language;
  bot_audience: ViewMode;
  alert_frequency: AlertFrequencyType;
  alerts_enabled: boolean;
}

export type CropKey =
  | 'maize_continuous'
  | 'potato_continuous'
  | 'wheat_continuous'
  | 'rice_continuous'
  | 'mixed_vegetables'
  | 'quinoa_andina'
  | 'legume_rotation'
  | 'root_crops'
  | 'tomato_solanaceae'
  | 'cucurbits'
  | 'forage_grass'
  | 'agroforestry_fruit';

export type IrrigationType = 'rainfed' | 'limited' | 'irrigated';
export type SoilTextureType = 'unknown' | 'sandy' | 'loam' | 'clay';
export type PriorityType = 'water' | 'soil_health' | 'pest_disruption' | 'forage_income';

export interface Parcel {
  id: string;
  name: string;
  lat: number;
  lon: number;
  current_crop: CropKey;
  irrigation: IrrigationType;
  soil_texture: SoilTextureType;
  priority: PriorityType;
  has_livestock: boolean;
  area_ha?: number | null;
  planting_date?: string | null;
  planting_month?: number | null;
  polygon?: [number, number][] | null;
}

export interface FarmerProfile {
  name: string;
  email: string | null;
  auth_methods: ('password' | 'google')[];
  phone_last4: string;
  csrf: string;
  bot_config: BotConfig;
  parcels: Parcel[];
}

export interface MonthlyClimate {
  month: number;
  month_label: string;
  temp_mean_c: number;
  temp_min_c: number;
  temp_max_c: number;
  precip_mm_day: number;
  precip_mm_month: number;
  evapotranspiration_mm_day: number;
  evapotranspiration_mm_month: number;
  water_balance_mm: number;
  soil_moisture_top: number;
  soil_moisture_root: number;
  solar_kwh_m2_day: number;
  rh_pct: number;
  frost_risk: boolean;
  heat_stress: boolean;
  dry_stress: boolean;
}

export interface TerrainInfo {
  elevation_m: number | null;
  slope_pct: number | null;
  erosion_risk: 'low' | 'moderate' | 'high' | 'unknown';
  terrain_source: string;
  live_terrain_data: boolean;
}

export interface ForecastDay {
  date: string;
  precip_mm: number;
  precip_prob_pct: number;
  temp_min_c: number;
  temp_max_c: number;
  is_rain: boolean;
  is_storm: boolean;
  is_frost: boolean;
}

export interface WeeklyAlertSummary {
  source: string;
  alert_level: 'normal' | 'rain' | 'frost' | 'storm';
  farmer_alert_message: string;
  days: ForecastDay[];
}

export interface HistoricalCorrelationSummary {
  live_historical: boolean;
  years_analyzed: number;
  temp_trend_c_per_decade: number;
  precip_change_pct_recent_5y: number;
  rain_soil_moisture_corr: number;
  temp_trend_p_value?: number | null;
  temp_trend_ci95_c_per_decade?: [number, number] | null;
  rain_soil_moisture_p_value?: number | null;
  drought_years_last_20: number;
  sentinel2_clear_scenes_12m: number;
  latest_ndvi: number | null;
  latest_ndvi_date: string | null;
  vegetation_status: string;
  correlation_interpretation_farmer: string;
  correlation_interpretation_agronomist: string;
}

export interface MonthlyExtremes {
  month: number;
  heavy_rain_days: number;
  heat_wave_days: number;
  frost_days: number;
}

export interface MonthlyRisk {
  month: number;
  years: number;
  p_frost: number | null;
  p_dry: number | null;
  p_heavy_rain: number | null;
  p_heat_wave: number | null;
}

/** NASA POWER daily: ETCCDI-style extremes (2005–2024) + current anomalies. Null = not available (never zero-filled). */
export interface ClimateExtremesSummary {
  live: boolean;
  source: string;
  base_period: string;
  data_end: string | null;
  heavy_rain_threshold_mm: number;
  heavy_rain_days_per_year: number | null;
  heavy_rain_change_pct: number | null;
  heat_wave_days_per_year: number | null;
  heat_wave_change_pct: number | null;
  frost_days_per_year: number | null;
  frost_change_pct: number | null;
  monthly: MonthlyExtremes[];
  rain_90d_mm: number | null;
  rain_90d_normal_mm: number | null;
  rain_90d_anomaly_pct: number | null;
  soil_wetness_30d: number | null;
  soil_wetness_30d_normal: number | null;
  soil_wetness_30d_anomaly: number | null;
  anomaly_window_end: string | null;
  /** Share of the 2005–2024 years with each event in that month (absent in older saved results). */
  monthly_risk?: MonthlyRisk[];
}

export interface ParcelDiagnosis {
  lat: number;
  lon: number;
  data_source: string;
  live_nasa_data: boolean;
  terrain: TerrainInfo;
  soil_texture: SoilTextureType;
  annual_precip_mm: number;
  annual_et_mm: number;
  annual_water_balance_mm: number;
  annual_temp_mean_c: number;
  avg_soil_moisture_top: number;
  avg_soil_moisture_root: number;
  dry_months: string[];
  frost_risk_months: string[];
  heat_stress_months: string[];
  bare_soil_risk_months: string[];
  farmer_summary: string;
  agronomist_summary: string;
  weekly_alerts: WeeklyAlertSummary | null;
  historical_correlation: HistoricalCorrelationSummary | null;
  /** Absent in older stored snapshots. */
  climate_extremes?: ClimateExtremesSummary | null;
  monthly: MonthlyClimate[];
  disclaimer: string;
}

export interface MonthCoverage {
  month: number;
  month_label: string;
  status: 'covered' | 'bare_risk' | 'water_stress' | 'frost_risk';
  crop_or_cover: string;
}

/** One criterion of the orientative fit index (see backend rotation_engine._score_breakdown). */
export interface ScoreFactor {
  key: 'water_saving' | 'dry_cover' | 'n_fix' | 'pest_break' | 'erosion' | 'income' | 'familiar';
  weight_pct: number;
  value: number;
  points: number;
}

export interface RotationStrategy {
  id: string;
  name: string;
  is_current: boolean;
  sequence: string[];
  sequence_roles?: Array<'current' | 'food' | 'soil_support' | 'cover' | 'forage'>;
  fit_score: number;
  water_demand_level: 'low' | 'medium' | 'high';
  why_suggested_farmer: string;
  why_suggested_agronomist: string;
  evidence: string[];
  benefits: string[];
  information_gaps: string[];
  local_review_needed: string[];
  monthly_calendar: MonthCoverage[];
  /** Same index for every priority; absent in older saved results. */
  score_by_priority?: Partial<Record<PriorityType, number>>;
  factors_by_priority?: Partial<Record<PriorityType, ScoreFactor[]>>;
}

export interface RotationCompareResponse {
  persisted_at?: string | null;
  from_storage?: boolean;
  diagnosis: ParcelDiagnosis;
  strategies: RotationStrategy[];
  human_judgment_reminder: string;
}

/** Demo preset regions (backend onboarding.DEMO_REGIONS): one farming landscape per continent. */
export type DemoRegion = 'andes' | 'great_plains' | 'mediterranean' | 'east_africa' | 'south_asia' | 'australia';

/** NASA NEX-GDDP-CMIP6 mid-century projection (backend app/projections.py). */
export interface ProjectionMonthDelta {
  month: number;
  d_tmax: number;
  d_tmin: number;
  precip_ratio: number;
  d_tmean_min: number;
  d_tmean_max: number;
  precip_ratio_min: number;
  precip_ratio_max: number;
}

export interface ProjectionDeltas {
  source: string;
  scenario: string;
  period: string;
  baseline_period: string;
  models: string[];
  sampled_years: string;
  grid_lat: number;
  grid_lon: number;
  months: ProjectionMonthDelta[];
}

export interface ClimateSnapshot {
  annual_temp_mean_c: number;
  annual_precip_mm: number;
  annual_et0_mm: number;
  annual_water_balance_mm: number;
  frost_risk_months: string[];
  heat_stress_months: string[];
  dry_months: string[];
}

export interface ProjectionResponse {
  status: 'ready' | 'pending' | 'failed';
  message: string | null;
  deltas: ProjectionDeltas | null;
  present: ClimateSnapshot | null;
  future: ClimateSnapshot | null;
  present_comparison: RotationCompareResponse | null;
  future_comparison: RotationCompareResponse | null;
}
