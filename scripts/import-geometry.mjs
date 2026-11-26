import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const snapshot = '1c423398df24ddf6e730b116567d2181c9782778d0459c3f3b76ca2f9f12b6bc';
const ukrainian = new Set(['UA-09', 'UA-14', 'UA-23', 'UA-40', 'UA-43', 'UA-65']);
const precision = values => typeof values[0] === 'number'
  ? values.map(value => Math.round(value * 10000) / 10000)
  : values.map(precision);

async function source(country) {
  if (process.argv[2]) {
    return JSON.parse(readFileSync(join(process.argv[2], 'GeoRussia-' + country + '.geojson'), 'utf8'));
  }
  const url = 'https://www.geoboundaries.org/data/snapshots/' + snapshot + '/gbOpen/' + country + '/ADM1/geoBoundaries-' + country + '-ADM1_simplified.geojson';
  const response = await fetch(url);
  if (!response.ok) throw new Error(country + ': HTTP ' + response.status);
  return response.json();
}

const [rus, ukr] = await Promise.all(['RUS', 'UKR'].map(source));
const features = [...rus.features, ...ukr.features.filter(f => ukrainian.has(f.properties.shapeISO))]
  .map(({ geometry, properties }) => ({
    type: 'Feature',
    id: properties.shapeISO,
    properties: {},
    geometry: { type: geometry.type, coordinates: precision(geometry.coordinates) },
  }));
if (features.length !== 89 || new Set(features.map(f => f.id)).size !== 89) throw new Error('Expected 89 unique features');
writeFileSync(new URL('../public/regions.geojson', import.meta.url), JSON.stringify({ type: 'FeatureCollection', features }));
