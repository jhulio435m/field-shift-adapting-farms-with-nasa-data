import { useEffect } from 'react';
import { Rain, setAtmosphere } from './Rain';
import { CloudLayer } from './CloudLayer';

interface WeatherFXProps {
  precipMm: number;
  solarKwh: number;
  isFrost: boolean;
}

/**
 * Atmosphere effects. Publishes weather to the shared store (read by CelestialSky for
 * overcast sky / fog / light) and mounts rain and clouds.
 */
export function WeatherFX({ precipMm, solarKwh, isFrost }: WeatherFXProps) {
  useEffect(() => {
    setAtmosphere({ precipMm, solarKwh, isFrost });
  }, [precipMm, solarKwh, isFrost]);

  return (
    <>
      <CloudLayer precipMm={precipMm} solarKwh={solarKwh} />
      <Rain precipMm={precipMm} />
    </>
  );
}
