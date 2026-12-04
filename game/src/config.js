// Farlight Survey — every tuning number, colour and name table in one place.
// The sector is a fixed 5200x3600 logical area; the renderer scales a camera
// over it, so no rule below depends on the screen size.

export const SECTOR = { width: 5200, height: 3600 };

/** The simulation's fixed step, in seconds: 60 updates a second whatever the display's rate. */
export const STEP = 1 / 60;

/** The survey window: how long the mission clock runs before the window closes. */
export const MISSION_SECONDS = 480;
/** Credits banked to complete the survey and win. */
export const TARGET_CREDITS = 400;

export const SHIP = {
  radius: 16,
  thrust: 300,
  maxSpeed: 430,
  drag: 0.22,
  turnRate: 7,
  fuelMax: 100,
  /** Fuel burned per second at full thrust. */
  fuelBurn: 3.4,
  hullMax: 100,
  cargoMax: 14,
};

export const SCAN = {
  /** How close the ship must be to start a scan. */
  range: 300,
  /** Seconds of holding the scanner on a body to reveal it. */
  seconds: 2.5,
};

export const HARVEST = {
  /** How close (beyond the body's radius) the ship must be to collect. */
  reach: 46,
  /** The ship must be slower than this to collect safely. */
  maxSpeed: 70,
  /** Seconds a collection takes. */
  seconds: 1.2,
};

export const STATION = {
  x: 2600,
  y: 1800,
  radius: 64,
  dockReach: 90,
  dockMaxSpeed: 80,
  repairPrice: 0.3,
};

export const PLANETS = 9;
export const ASTEROIDS = 26;

export const RESOURCES = {
  ore: { name: 'Ferric Ore', price: 12, unit: 't' },
  ice: { name: 'Water Ice', price: 16, unit: 't' },
  gas: { name: 'Xenogas', price: 28, unit: 'can' },
  relic: { name: 'Ancient Relic', price: 120, unit: 'pc' },
};

/** Planet names and the flavour a scan reveals. All original to this game. */
export const PLANET_NAMES = [
  'Vireo', 'Thalassa', 'Kargath', 'Mirelle', 'Ostara',
  'Pell', 'Sable', 'Ilyra', 'Norvik', 'Caldwen', 'Rhosyn', 'Tarn',
];

export const PLANET_FLAVOURS = {
  ore: [
    'Iron ridges striped like old scars.',
    'Magnetite dunes hum under the scanner.',
    'A crater field of nickel-iron, untouched.',
  ],
  ice: [
    'Glaciers glow blue in the long dusk.',
    'Frozen seas, cracked into bright panes.',
    'Snowfields of pure water ice, metres deep.',
  ],
  gas: [
    'Storm vents breathe violet gas.',
    'The clouds smell of ozone and rain.',
    'Geysers of cold gas jet into the dark.',
  ],
  relic: [
    'A ring of black stone. It predates us.',
    'Carved monoliths, still warm to the scan.',
    'Something here was built. Long ago.',
  ],
};

/** Where the best survey is kept between visits (this browser only). */
export const BEST_KEY = 'farlight-survey.best';

export const PALETTE = {
  backdrop: '#05070f',
  nebulaA: '#16213d',
  nebulaB: '#2a1540',
  station: '#c8d4e8',
  stationGlow: '#7fd4ff',
  ship: '#ffd166',
  shipDark: '#e8a33d',
  thrust: '#ff9f43',
  scanRing: '#7fffd4',
  text: '#eef2f8',
  muted: '#93a1b8',
  panel: 'rgba(10, 16, 30, 0.78)',
  panelEdge: '#2c3a55',
  fuel: '#4fc3f7',
  fuelLow: '#ff6b5e',
  hull: '#7ee081',
  hullLow: '#ff6b5e',
  credit: '#ffd166',
  danger: '#ff6b5e',
  logScan: '#7fffd4',
  logFind: '#ffd166',
  logWarn: '#ff9f43',
  logBad: '#ff6b5e',
};

export const FONT = 'system-ui, -apple-system, "Segoe UI", sans-serif';
export const FONT_MONO = '"SF Mono", "Cascadia Code", ui-monospace, Menlo, Consolas, monospace';
