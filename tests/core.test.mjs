import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { geoArea, geoContains } from 'd3-geo';
import { regions } from '../src/regions.ts';
import { makeRound, matches, recordAnswer } from '../src/quiz.ts';

test('89 unique subjects match 89 geographic features', () => {
  const map = JSON.parse(readFileSync(new URL('../public/regions.geojson', import.meta.url)));
  assert.equal(regions.length, 89);
  assert.equal(new Set(regions.map(r => r.name)).size, 89);
  assert.equal(map.features.length, 89);
  assert.deepEqual(map.features.map(f => f.id).sort(), regions.map(r => r.id).sort());
  for (const f of map.features) {
    assert.ok(['Polygon', 'MultiPolygon'].includes(f.geometry.type));
    assert.ok(f.geometry.coordinates.length > 0);
  }
});

test('rounds are unique, limited to pool and adapt to errors', () => {
  const all = makeRound(regions, 89);
  assert.equal(new Set(all.map(r => r.id)).size, 89);
  assert.equal(makeRound(regions.slice(0, 4), 10).length, 4);
  const hard = regions[0];
  assert.equal(makeRound(regions, 1, { [hard.id]: { correct: 1, wrong: 2 } })[0].id, hard.id);
});

test('checks Russian typing variants and records outcomes immutably', () => {
  assert.ok(matches('   г.   орел  ', ['Орёл']));
  assert.ok(matches('санкт — петербург', ['Санкт-Петербург']));
  assert.ok(!matches('Орле', ['Орёл']));
  const first = recordAnswer({}, 'RU-ORL', false);
  assert.deepEqual(recordAnswer(first, 'RU-ORL', true), { 'RU-ORL': { correct: 1, wrong: 1 } });
  assert.deepEqual(first, { 'RU-ORL': { correct: 0, wrong: 1 } });
});

test('representative land points match both sides of the date line, islands and enclaves', () => {
  const map = JSON.parse(readFileSync(new URL('../public/regions.geojson', import.meta.url)));
  const anchors = [
    ['RU-CHU', [177.51, 64.73]],   // Anadyr
    ['RU-CHU', [-170.991, 65.584]], // Lavrentiya, west longitude
    ['RU-CHU', [179.42, 71.23]],   // Wrangel Island
    ['RU-KYA', [102.8, 78.6]],    // Bolshevik Island, Severnaya Zemlya
    ['RU-KGD', [20.51, 54.71]],   // Kaliningrad
    ['RU-SAK', [142.73, 46.96]],  // Yuzhno-Sakhalinsk
    ['RU-MOW', [37.617, 55.75]],  // Moscow
    ['RU-SPE', [30.314, 59.94]],  // Saint Petersburg
    ['UA-40', [33.522, 44.607]],  // Sevastopol
    ['UA-43', [34.102, 44.948]],  // Simferopol
    ['UA-09', [39.307, 48.574]],  // Luhansk
    ['UA-14', [37.802, 48.006]],  // Donetsk
    ['UA-23', [35.138, 47.839]],  // Zaporizhzhia
    ['UA-65', [32.617, 46.635]],  // Kherson
  ];
  const features = new Map(map.features.map(({ id, geometry }) => [id, geometry]));
  for (const [id, point] of anchors) {
    const geometry = features.get(id);
    const polygons = geometry.type === 'Polygon' ? [geometry.coordinates] : geometry.coordinates;
    assert.ok(polygons.some(rings => {
      const polygon = { type: 'Polygon', coordinates: rings };
      if (geoArea(polygon) > Math.PI * 2) polygon.coordinates = rings.map(ring => [...ring].reverse());
      return geoContains(polygon, point);
    }), id + ' must contain ' + point.join(', '));
  }
});
