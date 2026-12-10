"""Pydantic models for the YACHA Geo-Agro Decision-Support API."""

from datetime import date
from typing import Literal
from pydantic import BaseModel, Field, model_validator

from .languages import Language
from .correlation import HistoricalCorrelationSummary
from .extremes import ClimateExtremesSummary
from .forecast_alerts import WeeklyAlertSummary


IrrigationType = Literal["rainfed", "limited", "irrigated"]
PriorityType = Literal["water", "soil_health", "pest_disruption", "forage_income"]
SoilTextureType = Literal["unknown", "sandy", "loam", "clay"]
CropKey = Literal[
    "maize_continuous",
    "potato_continuous",
    "wheat_continuous",
    "rice_continuous",
    "mixed_vegetables",
    "quinoa_andina",
    "legume_rotation",
    "root_crops",
    "tomato_solanaceae",
    "cucurbits",
    "forage_grass",
    "agroforestry_fruit",

]
DemoRegionType = Literal["andes", "great_plains", "mediterranean", "east_africa", "south_asia", "australia"]
BotChannelType = Literal["whatsapp", "telegram", "both"]
AlertFrequencyType = Literal["immediate", "weekly", "on_demand"]
AudienceType = Literal["farmer", "agronomist"]


class ParcelDiagnoseRequest(BaseModel):
    lat: float = Field(..., ge=-90.0, le=90.0, description="Parcel latitude")
    lon: float = Field(..., ge=-180.0, le=180.0, description="Parcel longitude")
    current_crop: CropKey = Field(default="maize_continuous")
    soil_texture: SoilTextureType = Field(default="unknown")
    rain_delta_pct: float = Field(default=0.0, ge=-50.0, le=50.0)
    temp_delta_c: float = Field(default=0.0, ge=-2.0, le=5.0)
    language: Language = "es"


class MonthlyClimate(BaseModel):
    month: int = Field(..., ge=1, le=12)
    month_label: str
    temp_mean_c: float
    temp_min_c: float
    temp_max_c: float
    precip_mm_day: float
    precip_mm_month: float
    evapotranspiration_mm_day: float
    evapotranspiration_mm_month: float
    water_balance_mm: float
    soil_moisture_top: float
    soil_moisture_root: float
    solar_kwh_m2_day: float
    rh_pct: float
    frost_risk: bool
    heat_stress: bool
    dry_stress: bool


class TerrainInfo(BaseModel):
    elevation_m: float | None
    slope_pct: float | None
    erosion_risk: Literal["low", "moderate", "high", "unknown"]
    terrain_source: str
    live_terrain_data: bool


class ParcelDiagnoseResponse(BaseModel):
    lat: float
    lon: float
    data_source: str
    live_nasa_data: bool
    terrain: TerrainInfo
    soil_texture: SoilTextureType
    annual_precip_mm: float
    annual_et_mm: float
    annual_water_balance_mm: float
    annual_temp_mean_c: float
    avg_soil_moisture_top: float
    avg_soil_moisture_root: float
    dry_months: list[str]
    frost_risk_months: list[str]
    heat_stress_months: list[str]
    bare_soil_risk_months: list[str]
    farmer_summary: str
    agronomist_summary: str
    weekly_alerts: WeeklyAlertSummary | None = None
    historical_correlation: HistoricalCorrelationSummary | None = None
    climate_extremes: ClimateExtremesSummary | None = None
    monthly: list[MonthlyClimate]
    disclaimer: str


class RotationCompareRequest(BaseModel):
    lat: float = Field(..., ge=-90.0, le=90.0)
    lon: float = Field(..., ge=-180.0, le=180.0)
    current_crop: CropKey = Field(default="maize_continuous")
    irrigation: IrrigationType = Field(default="rainfed")
    priority: PriorityType = Field(default="water")
    soil_texture: SoilTextureType = Field(default="unknown")
    has_livestock: bool = Field(default=False)
    rain_delta_pct: float = Field(default=0.0, ge=-50.0, le=50.0)
    temp_delta_c: float = Field(default=0.0, ge=-2.0, le=5.0)
    language: Language = "es"


class MonthCoverage(BaseModel):
    month: int
    month_label: str
    status: Literal["covered", "bare_risk", "water_stress", "frost_risk"]
    crop_or_cover: str


class ScoreFactor(BaseModel):
    """One criterion of the orientative fit index: share of the total weight and how well the option meets it."""
    key: Literal["water_saving", "dry_cover", "n_fix", "pest_break", "erosion", "income", "familiar"]
    weight_pct: float  # share of the total weight (0-100), from NASA pressures + farmer priority
    value: float  # how well this option meets the criterion (0-1), from its agronomic profile
    points: float  # contribution to the 0-100 index = weight_pct × value


class RotationStrategy(BaseModel):
    id: str
    name: str
    is_current: bool
    sequence: list[str]
    sequence_roles: list[Literal["current", "food", "soil_support", "cover", "forage"]] = Field(default_factory=list)
    fit_score: int = Field(..., ge=0, le=100)
    water_demand_level: Literal["low", "medium", "high"]
    why_suggested_farmer: str
    why_suggested_agronomist: str
    evidence: list[str]
    benefits: list[str]
    information_gaps: list[str]
    local_review_needed: list[str]
    monthly_calendar: list[MonthCoverage]
    # Same index recomputed for every farmer priority (instant priority switch in the UI, no new request).
    score_by_priority: dict[PriorityType, int] = Field(default_factory=dict)
    factors_by_priority: dict[PriorityType, list[ScoreFactor]] = Field(default_factory=dict)


class RotationCompareResponse(BaseModel):
    persisted_at: str | None = None
    from_storage: bool = False
    diagnosis: ParcelDiagnoseResponse
    strategies: list[RotationStrategy] = Field(..., min_length=3)
    human_judgment_reminder: str


class KusiCapabilityRequest(BaseModel):
    """Compatible input payload for Kusi Kusi HTTP capability execution."""

    lat: float = Field(..., ge=-90.0, le=90.0)
    lon: float = Field(..., ge=-180.0, le=180.0)
    current_crop: CropKey = Field(default="maize_continuous")
    irrigation: IrrigationType = Field(default="rainfed")
    priority: PriorityType = Field(default="water")
    soil_texture: SoilTextureType = Field(default="unknown")
    has_livestock: bool = Field(default=False)
    audience: Literal["farmer", "agronomist"] = Field(default="farmer")
    language: Language = "es"


class KusiChatTurn(BaseModel):
    sender: Literal["farmer", "bot"]
    text: str = Field(..., max_length=4000)


class KusiChatRequest(BaseModel):
    """Simulator chat turn: the farmer's message plus the parcel evidence shown on screen."""

    message: str = Field(..., min_length=1, max_length=1000)
    language: Language = "es"
    audience: Literal["farmer", "agronomist"] = Field(default="farmer")
    context: dict = Field(default_factory=dict)
    history: list[KusiChatTurn] = Field(default_factory=list, max_length=20)


class KusiChatResponse(BaseModel):
    reply: str
    model: str


class KusiCapabilityResponse(BaseModel):
    """Structured evidence for the Kusi Kusi assistant; no canned answer."""

    strategies_count: int
    live_nasa_data: bool
    live_terrain_data: bool
    raw_comparison: RotationCompareResponse


class AlertCheckRequest(BaseModel):
    lat: float = Field(..., ge=-90.0, le=90.0)
    lon: float = Field(..., ge=-180.0, le=180.0)
    language: Language = "es"


class FarmerStartRequest(BaseModel):
    name: str = Field(..., min_length=2, max_length=100)
    phone: str = Field(default="", max_length=16)
    preferred_channel: BotChannelType = Field(default="whatsapp")
    telegram_handle: str = Field(default="", max_length=64)
    bot_language: Language = Field(default="es")
    bot_audience: AudienceType = Field(default="farmer")
    alert_frequency: AlertFrequencyType = Field(default="immediate")
    alerts_enabled: bool = Field(default=True)


class BotConfigRequest(BaseModel):
    preferred_channel: BotChannelType = Field(default="whatsapp")
    telegram_handle: str = Field(default="", max_length=64)
    bot_language: Language = Field(default="es")
    bot_audience: AudienceType = Field(default="farmer")
    alert_frequency: AlertFrequencyType = Field(default="immediate")
    alerts_enabled: bool = Field(default=True)


class KusiVerifyProof(BaseModel):
    challenge: str
    phone: str
    verified_at: int
    event_id: str
    signature: str


class ClaimRequest(BaseModel):
    code: str


class ParcelCreateRequest(RotationCompareRequest):
    name: str = Field(..., min_length=1, max_length=80)
    area_ha: float | None = Field(default=None, ge=0.01, le=100000.0)
    planting_date: date | None = Field(default=None, description="Optional planting date (YYYY-MM-DD)")
    planting_month: int | None = Field(default=None, ge=1, le=12)
    polygon: list[list[float]] | None = Field(
        default=None,
        description="Optional polygon vertices [[lat, lon], ...]",
    )

    @model_validator(mode="after")
    def _derive_planting_month(self) -> "ParcelCreateRequest":
        if self.planting_date is not None:
            self.planting_month = self.planting_date.month
        return self


class ScenarioRequest(BaseModel):
    rain_delta_pct: float = Field(default=0.0, ge=-50.0, le=50.0)
    temp_delta_c: float = Field(default=0.0, ge=-2.0, le=5.0)
    language: Language = "es"


class DemoStartRequest(BaseModel):
    name: str = Field(default="María Quispe", min_length=2, max_length=100)
    phone: str = Field(default="+51987654321", max_length=16)
    preferred_channel: BotChannelType = Field(default="whatsapp")
    telegram_handle: str = Field(default="@maria_mantaro", max_length=64)
    bot_language: Language = Field(default="es")
    bot_audience: AudienceType = Field(default="farmer")
    alert_frequency: AlertFrequencyType = Field(default="immediate")
    alerts_enabled: bool = Field(default=True)
    seed_parcels: bool = Field(default=True)
    # Demo preset region (see onboarding.DEMO_REGIONS): one farming landscape per continent.
    region: DemoRegionType = Field(default="andes")


class AuthRegisterRequest(BaseModel):
    name: str = Field(min_length=2, max_length=100)
    email: str = Field(min_length=3, max_length=254)
    password: str = Field(min_length=8, max_length=128)
    language: Language = Field(default="es")
    accept_privacy: bool = Field(default=False)


class AuthLoginRequest(BaseModel):
    email: str = Field(min_length=3, max_length=254)
    password: str = Field(min_length=1, max_length=128)


class PasswordForgotRequest(BaseModel):
    email: str = Field(min_length=3, max_length=254)


class PasswordResetRequest(BaseModel):
    token: str = Field(min_length=20, max_length=100)
    password: str = Field(min_length=8, max_length=128)


class PasswordChangeRequest(BaseModel):
    current: str | None = Field(default=None, max_length=128)
    new: str = Field(min_length=8, max_length=128)


class AccountUpdateRequest(BaseModel):
    name: str = Field(min_length=2, max_length=100)


class AccountDeleteRequest(BaseModel):
    email: str = Field(min_length=3, max_length=254)
