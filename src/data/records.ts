export interface VinylRecord {
  title: string;
  colorA: string;
  colorB: string;
}

export const VINYL_RECORDS: VinylRecord[] = [
  { title: 'Slow Orbit', colorA: '#5f6b52', colorB: '#8a4b3c' },
  { title: 'Amber Hours', colorA: '#c29a45', colorB: '#4f5a6b' },
  { title: 'Paper Moon Room', colorA: '#7d8b94', colorB: '#b9602f' },
  { title: 'Quiet Harbour', colorA: '#8a4b3c', colorB: '#77784a' },
  { title: 'Olive Grove', colorA: '#77784a', colorB: '#7d8b94' },
  { title: 'Last Train Home', colorA: '#4f5a6b', colorB: '#c29a45' },
  { title: 'Midnight Groove', colorA: '#b9602f', colorB: '#5f6b52' },
];

export const DEFAULT_RECORD_INDEX = VINYL_RECORDS.length - 1;
