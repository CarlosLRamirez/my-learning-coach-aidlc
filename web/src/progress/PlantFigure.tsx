// The plant illustration (BR13.6, NFR1.24, NFR4.4): six hand-written SVGs (five levels and the
// withered plant), each well under 2 KB, with no external asset. The SVG is decorative
// (aria-hidden); the state is always said in the <figcaption>. It is loaded with React.lazy in
// its own chunk, shared by P1 and P5 (NFR5.17). Colours come from the theme tokens (theme.css).
import { useId, type ReactElement } from 'react';
import type { PlantState } from '../api/types';
import { plantCaption } from './plantText';

const Soil = () => <path className="plant-soil" d="M8 56h48v4H8z" />;

function Seed() {
  return (
    <>
      <Soil />
      <ellipse className="plant-seed" cx="32" cy="52" rx="6" ry="4" />
    </>
  );
}

function Sprout() {
  return (
    <>
      <Soil />
      <path className="plant-stem" d="M31 56V42h2v14z" />
      <path
        className="plant-leaf"
        d="M32 44c-6 0-10-4-10-8 6 0 10 3 10 8zM32 42c6 0 10-4 10-8-6 0-10 3-10 8z"
      />
    </>
  );
}

function SmallPlant() {
  return (
    <>
      <Soil />
      <path className="plant-stem" d="M31 56V30h2v26z" />
      <path
        className="plant-leaf"
        d="M32 48c-7 0-12-4-12-9 7 0 12 4 12 9zM32 44c7 0 12-4 12-9-7 0-12 4-12 9z"
      />
      <path
        className="plant-leaf"
        d="M32 34c-5 0-9-3-9-7 5 0 9 3 9 7zM32 31c5 0 9-3 9-7-5 0-9 3-9 7z"
      />
    </>
  );
}

function Plant() {
  return (
    <>
      <Soil />
      <path className="plant-stem" d="M31 56V18h2v38z" />
      <path
        className="plant-leaf"
        d="M32 50c-8 0-13-4-13-9 8 0 13 4 13 9zM32 46c8 0 13-4 13-9-8 0-13 4-13 9z"
      />
      <path
        className="plant-leaf"
        d="M32 36c-7 0-11-4-11-8 7 0 11 3 11 8zM32 33c7 0 11-4 11-8-7 0-11 3-11 8z"
      />
      <path
        className="plant-leaf"
        d="M32 24c-5 0-8-3-8-6 5 0 8 2 8 6zM32 22c5 0 8-3 8-6-5 0-8 2-8 6z"
      />
    </>
  );
}

function FloweringPlant() {
  return (
    <>
      <Plant />
      <circle className="plant-flower" cx="32" cy="10" r="4" />
      <circle className="plant-flower" cx="26" cy="13" r="3" />
      <circle className="plant-flower" cx="38" cy="13" r="3" />
      <circle className="plant-flower-center" cx="32" cy="13" r="2.5" />
    </>
  );
}

function WitheredPlant() {
  return (
    <>
      <Soil />
      <path className="plant-wilted-stem" d="M31 56V34q0-8 8-10l1 2q-7 2-7 8v22z" />
      <path
        className="plant-wilted"
        d="M32 46c-6 2-11 0-12-4 6-2 10 0 12 4zM39 26c2 5 0 9-4 10-2-5 0-9 4-10z"
      />
    </>
  );
}

const LEVEL_DRAWINGS: readonly (() => ReactElement)[] = [
  Seed,
  Sprout,
  SmallPlant,
  Plant,
  FloweringPlant,
];

export interface PlantFigureProps {
  plant: PlantState;
  /** 96 px on Inicio, 160 px on Resultado (interaction-spec.md). */
  size?: 'small' | 'large';
}

export default function PlantFigure({ plant, size = 'small' }: PlantFigureProps) {
  const withered = plant.state === 'withered';
  const index = Math.min(Math.max(plant.level, 1), 5) - 1;
  const Drawing = withered ? WitheredPlant : (LEVEL_DRAWINGS[index] ?? Seed);
  const pixels = size === 'large' ? 160 : 96;
  const captionId = useId();
  return (
    <figure
      className="plant-figure"
      aria-labelledby={captionId}
      data-testid="plant-figure"
      data-state={plant.state}
    >
      <svg
        viewBox="0 0 64 64"
        width={pixels}
        height={pixels}
        aria-hidden="true"
        focusable="false"
        data-testid={withered ? 'plant-svg-withered' : `plant-svg-level-${index + 1}`}
      >
        <Drawing />
      </svg>
      <figcaption
        id={captionId}
        className={withered ? 'warning-text' : undefined}
        data-testid="plant-caption"
      >
        {plantCaption(plant)}
      </figcaption>
    </figure>
  );
}
