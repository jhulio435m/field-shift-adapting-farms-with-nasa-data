import { formatLocale } from '../../localization';
import { CloudLightning, CloudRain, Snowflake, Sun } from 'lucide-react';
import { tr } from '../../i18n';
import type { Language, ParcelDiagnosis } from '../../types';

function formatWeekdayShort(isoDate: string, language: Language): string {
  const dt = new Date(`${isoDate}T12:00:00`);
  if (Number.isNaN(dt.getTime())) return isoDate.slice(5);
  return dt.toLocaleDateString(formatLocale(language), {
    weekday: 'short',
  });
}

/** Next 7 days (ECMWF IFS via Open-Meteo): rain, storms, frost. */
export function WeeklyForecast({ language, diagnosis }: { language: Language; diagnosis: ParcelDiagnosis }) {
  return (
    <>
          {diagnosis.weekly_alerts && (
            <div className="space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs sm:text-sm">
                <strong className="text-fg">
                  {tr(language, 'Pronóstico próximos 7 días (ECMWF vía Open-Meteo)', 'Next 7 days forecast (ECMWF via Open-Meteo)')}
                </strong>
                <span className="font-medium text-accent">
                  {diagnosis.weekly_alerts.farmer_alert_message}
                </span>
              </div>

              <div className="grid grid-cols-2 gap-2 sm:grid-cols-4 md:grid-cols-7">
                {(diagnosis.weekly_alerts.days || []).map((day) => {
                  const WeatherIcon = day.is_storm
                    ? CloudLightning
                    : day.is_frost
                      ? Snowflake
                      : day.is_rain
                        ? CloudRain
                        : Sun;
                  const iconColor = day.is_storm
                    ? 'text-danger'
                    : day.is_frost
                      ? 'text-info'
                      : day.is_rain
                        ? 'text-info'
                        : 'text-warn';

                  return (
                    <div
                      key={day.date}
                      className="flex flex-col items-center rounded-lg border border-border bg-surface-2 px-2 py-2.5 text-center tabular-nums"
                    >
                      <span className="text-xs font-bold capitalize text-fg">
                        {formatWeekdayShort(day.date, language)}
                      </span>
                      <span className="font-mono text-[11px] text-muted">{day.date.slice(5)}</span>
                      <WeatherIcon className={`my-1.5 h-5 w-5 ${iconColor}`} />
                      <div className="w-full px-1">
                        <div className="h-1.5 w-full overflow-hidden rounded-full bg-surface-3">
                          <div
                            className="h-full rounded-full bg-info"
                            style={{ width: `${Math.min(100, Math.max(0, day.precip_prob_pct))}%` }}
                          />
                        </div>
                        <span className="mt-1 block font-mono text-xs font-semibold text-fg">
                          {day.precip_mm} mm · {day.precip_prob_pct}%
                        </span>
                      </div>
                      <span className="mt-0.5 font-mono text-[11px] text-muted">
                        {Math.round(day.temp_min_c)}° / {Math.round(day.temp_max_c)}°
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
    </>
  );
}
