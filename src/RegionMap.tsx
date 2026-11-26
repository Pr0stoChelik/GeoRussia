import { select } from 'd3-selection';
import { zoom, zoomIdentity } from 'd3-zoom';
import { Crosshair, Maximize, Minus, Plus } from 'lucide-react';
import { memo, useEffect, useRef, useState } from 'react';
import type { KeyboardEvent, PointerEvent } from 'react';
import { height, insetGroups, insetHeight, insetWidth, loadAtlas, width } from './atlas';
import type { Outline } from './atlas';
import { byId } from './regions';

type Paint = { target?: string; correct?: string; wrong?: string };
type MapProps = Paint & {
  choose?: (id: string) => void;
  revealNames?: boolean;
  preview?: boolean;
  interactive?: boolean;
  questionKey?: number;
  reviewingMistake?: boolean;
};

let pending: ReturnType<typeof loadAtlas> | undefined;
const getAtlas = () => pending ??= loadAtlas().catch(error => {
  pending = undefined;
  throw error;
});

function useAtlas() {
  const [state, setState] = useState<{ atlas?: Awaited<ReturnType<typeof loadAtlas>>; failed?: boolean }>({});
  const [attempt, retry] = useState(0);
  useEffect(() => {
    let active = true;
    getAtlas().then(atlas => {
      if (active) setState({ atlas });
    }, () => {
      if (active) setState({ failed: true });
    });
    return () => { active = false; };
  }, [attempt]);
  return { ...state, retry: () => { setState({}); retry(count => count + 1); } };
}

const Shapes = memo(function Shapes({ outlines, target, correct, wrong, choose, revealNames, wasDrag, tabStops }: Paint & {
  outlines: Outline[];
  choose?: (id: string) => void;
  revealNames?: boolean;
  wasDrag?: () => boolean;
  tabStops?: boolean;
}) {
  return outlines.map(({ id, path }) => {
    const state = correct === id ? 'correct' : wrong === id ? 'wrong' : target === id ? 'target' : '';
    const onKey = (event: KeyboardEvent<SVGPathElement>) => {
      if (event.key === 'Enter' || event.key === ' ') {
        event.preventDefault();
        choose?.(id);
      }
    };
    return <path key={id} d={path} className={'region ' + state} data-region={id}
      data-territory={id.startsWith('UA-') ? 'ukraine' : undefined}
      role={choose ? 'button' : undefined} tabIndex={choose && tabStops ? 0 : undefined}
      aria-label={choose ? (revealNames ? byId.get(id)?.name : 'Область карты') : undefined}
      onClick={choose ? () => { if (!wasDrag?.()) choose(id); } : undefined}
      onKeyDown={choose ? onKey : undefined} />;
  });
});

export default function RegionMap({ choose, revealNames, preview, interactive, target, correct, wrong, questionKey, reviewingMistake }: MapProps) {
  const { atlas, failed, retry } = useAtlas();
  const svg = useRef<SVGSVGElement>(null);
  const layer = useRef<SVGGElement>(null);
  const controls = useRef({ change: (_factor: number) => {}, reset: () => {} });
  const pointer = useRef<{ x: number; y: number; id: number } | null>(null);
  const drag = useRef(false);
  const wasDrag = useRef(() => drag.current);
  const [insetsFor, setInsetsFor] = useState<number | null>(null);
  const insetKey = questionKey ?? -1;
  const insets = insetsFor === insetKey;
  const hasMap = Boolean(atlas);

  useEffect(() => {
    if (!interactive || !hasMap || !svg.current || !layer.current) return;
    const selection = select<SVGSVGElement, unknown>(svg.current);
    const content = layer.current;
    const behavior = zoom<SVGSVGElement, unknown>()
      .extent([[0, 0], [width, height]])
      .translateExtent([[-width * 0.55, -height * 0.55], [width * 1.55, height * 1.55]])
      .scaleExtent([1, 18])
      .clickDistance(6)
      .filter(event => svg.current?.dataset.reviewing !== 'true' && (!event.ctrlKey || event.type === 'wheel') && !event.button)
      .on('zoom', event => content.setAttribute('transform', event.transform.toString()));
    selection.call(behavior).on('dblclick.zoom', null);
    controls.current = {
      change: factor => selection.call(behavior.scaleBy, factor),
      reset: () => selection.call(behavior.transform, zoomIdentity),
    };
    return () => { selection.on('.zoom', null); };
  }, [interactive, hasMap]);

  useEffect(() => {
    if (questionKey !== undefined && hasMap) controls.current.reset();
  }, [questionKey, hasMap, reviewingMistake]);

  const down = (event: PointerEvent<SVGSVGElement>) => {
    if (!event.isPrimary) { drag.current = true; return; }
    drag.current = false;
    pointer.current = { id: event.pointerId, x: event.clientX, y: event.clientY };
  };
  const move = (event: PointerEvent<SVGSVGElement>) => {
    const start = pointer.current;
    if (start?.id === event.pointerId && Math.hypot(event.clientX - start.x, event.clientY - start.y) >= 6) {
      drag.current = true;
    }
  };
  const stop = (event: PointerEvent<SVGSVGElement>) => {
    if (pointer.current?.id === event.pointerId) pointer.current = null;
  };

  if (!hasMap) return <div className={preview ? 'hero-map map-placeholder' : 'atlas map-placeholder'}>
    {failed ? <><span>Не удалось загрузить карту.</span> <button onClick={retry}>Загрузить снова</button></> : <span>Загрузка карты…</span>}
  </div>;

  return <div className={preview ? 'hero-map' : 'atlas'}>
    <svg className={choose ? 'geo selectable' : 'geo'} ref={svg} viewBox={`0 0 ${width} ${height}`}
      data-reviewing={reviewingMistake || undefined} aria-label={preview ? undefined : 'Карта субъектов'} aria-hidden={preview || undefined}
      onPointerDownCapture={down} onPointerMoveCapture={move} onPointerUpCapture={stop} onPointerCancelCapture={stop}>
      <g ref={layer} className={reviewingMistake ? 'reviewing-map' : undefined}>
        <Shapes outlines={atlas!.main} target={target} correct={correct} wrong={wrong}
          choose={choose} revealNames={revealNames} wasDrag={wasDrag.current} tabStops />
      </g>
    </svg>
    {!preview && <>
      <div className="atlas-tools" aria-label="Масштаб карты">
        <button type="button" disabled={reviewingMistake} title="Увеличить" aria-label="Увеличить" onClick={() => controls.current.change(1.5)}><Plus size={19} /></button>
        <button type="button" disabled={reviewingMistake} title="Уменьшить" aria-label="Уменьшить" onClick={() => controls.current.change(1 / 1.5)}><Minus size={19} /></button>
        <button type="button" disabled={reviewingMistake} title="Сбросить масштаб" aria-label="Сбросить масштаб" onClick={() => controls.current.reset()}><Maximize size={16} /></button>
      </div>
      <div className="atlas-bottom">
        <button className="inset-toggle" disabled={reviewingMistake} aria-expanded={insets && !reviewingMistake} onClick={() => setInsetsFor(insets ? null : insetKey)}><Crosshair size={16} /> Врезки</button>
        {insets && !reviewingMistake && <div className="insets">
          {insetGroups.map((group, index) => <div className="inset" key={group.label}>
            <span>{group.label}</span>
            <svg className={choose ? 'selectable' : undefined} viewBox={`0 0 ${insetWidth} ${insetHeight}`} aria-label={group.label}>
              <Shapes outlines={atlas!.insets[index]} choose={choose} revealNames={revealNames} target={target} correct={correct} wrong={wrong} tabStops />
            </svg>
          </div>)}
        </div>}
      </div>
    </>}
  </div>;
}
