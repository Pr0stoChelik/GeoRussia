import { geoArea, geoConicConformal, geoMercator, geoPath } from 'd3-geo';
import type { Feature, FeatureCollection, MultiPolygon, Polygon } from 'geojson';

type Geometry = Polygon | MultiPolygon;
type Shape = Feature<Geometry> & { id: string };
export type Outline = { id: string; path: string };

function clockwise(feature: Shape): Shape {
  const orient = (coordinates: Polygon['coordinates']) =>
    geoArea({ type: 'Polygon', coordinates }) > Math.PI * 2
      ? coordinates.map(ring => [...ring].reverse())
      : coordinates;
  const geometry: Geometry = feature.geometry.type === 'Polygon'
    ? { type: 'Polygon', coordinates: orient(feature.geometry.coordinates) }
    : { type: 'MultiPolygon', coordinates: feature.geometry.coordinates.map(orient) };
  return { ...feature, geometry };
}

export const width = 1000;
export const height = 530;
export const insetGroups = [
  { label: 'Балтика', center: [20.6, 54.8], scale: 1650, ids: ['RU-KGD'] },
  { label: 'Финский залив', center: [30.3, 59.94], scale: 3650, ids: ['RU-LEN', 'RU-SPE'] },
  { label: 'Средняя полоса', center: [37.4, 55.65], scale: 3350, ids: ['RU-MOS', 'RU-MOW'] },
  { label: 'Чёрное море', center: [33.76, 44.67], scale: 5400, ids: ['UA-43', 'UA-40'] },
] as const;
export const insetWidth = 156;
export const insetHeight = 88;

type Atlas = { main: Outline[]; insets: Outline[][] };

export async function loadAtlas(): Promise<Atlas> {
  const response = await fetch(import.meta.env.BASE_URL + 'regions.geojson');
  if (!response.ok) throw new Error('HTTP ' + response.status);
  const raw: FeatureCollection<Geometry> = await response.json();
  const features = raw.features.map(feature => clockwise(feature as Shape));
  const collection: FeatureCollection<Geometry> = { type: 'FeatureCollection', features };
  const projection = geoConicConformal().rotate([-100, 0]).parallels([48, 70])
    .fitExtent([[23, 20], [width - 23, height - 25]], collection);
  const main = geoPath(projection).digits(2);
  return {
    main: features.map(f => ({ id: f.id, path: main(f) ?? '' })),
    insets: insetGroups.map(group => {
      const local = geoPath(geoMercator().center([...group.center]).scale(group.scale)
        .translate([insetWidth / 2, insetHeight / 2])
        .clipExtent([[0, 0], [insetWidth, insetHeight]])).digits(2);
      return group.ids.flatMap(id => {
        const feature = features.find(f => f.id === id);
        const path = feature && local(feature);
        return path ? [{ id, path }] : [];
      });
    }),
  };
}
