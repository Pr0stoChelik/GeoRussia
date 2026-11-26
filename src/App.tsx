import {
  ArrowLeft, ArrowRight, ArrowUpRight, BookOpen, Check, ChevronRight,
  CircleHelp, Clock3, Compass, Crosshair, Flag, Layers3, Map as MapIcon,
  MapPin, Moon, Play, RotateCcw, Search, Sun, Target, Trophy, X,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { FormEvent } from 'react';
import RegionMap from './RegionMap';
import { boundaryNote, byId, districtNames, regions, typeNames } from './regions';
import type { Region } from './regions';
import { choices, loadProgress, makeRound, matches, recordAnswer, shuffled, variants } from './quiz';
import type { Progress } from './quiz';

const modes = {
  find: { title: 'Найди субъект на карте', detail: 'Нажми на регион по его названию.', icon: Crosshair, color: 'mint' },
  guess: { title: 'Угадай субъект', detail: 'Определи, какой регион выделен на карте.', icon: MapIcon, color: 'sky' },
  capital: { title: 'Назови столицу', detail: 'Вспомни административный центр региона.', icon: Flag, color: 'gold' },
  byCapital: { title: 'Найди по столице', detail: 'Найди регион по его административному центру.', icon: MapPin, color: 'purple' },
  explore: { title: 'Свободное изучение', detail: 'Изучай карту в своём темпе.', icon: Compass, color: 'teal' },
  review: { title: 'Работа над ошибками', detail: 'Повтори регионы, в которых ошибался.', icon: RotateCcw, color: 'rose' },
};
type Mode = keyof typeof modes;
type QuizMode = Exclude<Mode, 'explore'>;
type Settings = {
  count: number; type: string; district: string; input: 'choice' | 'text'; timer: boolean; adaptive: boolean;
};
type Result = { region: Region; state: 'correct' | 'wrong' | 'skipped'; answer?: string; wrongId?: string };
type Round = { mode: QuizMode; questions: Region[]; settings: Settings; key: number };

const wrongAnswerDelay = 3000;
const initial: Settings = { count: 10, type: '', district: '', input: 'choice', timer: false, adaptive: false };
const glossary = [...regions].sort((a, b) => a.name.localeCompare(b.name, 'ru'));
const isMapQuiz = (mode: QuizMode) => mode === 'find' || mode === 'byCapital' || mode === 'review';
const mapCapital = (region: Region) => region.id === 'RU-MOS' ? 'Красногорск' : region.capital;
const percent = (right: number, total: number) => total > 0 ? Math.round(right / total * 100) : 0;
const timeText = (seconds: number) => [Math.floor(seconds / 60), seconds % 60].map(n => String(n).padStart(2, '0')).join(':');

function Summary({ progress }: { progress: Progress }) {
  const entries = Object.values(progress);
  const correct = entries.reduce((sum, entry) => sum + entry.correct, 0);
  const wrong = entries.reduce((sum, entry) => sum + entry.wrong, 0);
  const stats = [
    { title: 'Изучено субъектов', value: entries.filter(e => e.correct > 0).length, suffix: '/ 89', icon: Layers3 },
    { title: 'Правильных ответов', value: correct, suffix: '', icon: Check },
    { title: 'Точность ответов', value: percent(correct, correct + wrong) + '%', suffix: '', icon: Target },
  ];
  return <section className="stats-section" aria-labelledby="stats-title">
    <div className="section-heading"><h2 id="stats-title">Мой прогресс</h2><span>За всё время</span></div>
    <div className="stats-grid">
      {stats.map(({ title, value, suffix, icon: Icon }) => <div className="stat" key={title}>
        <span className="stat-icon"><Icon size={19} /></span>
        <div><span className="stat-label">{title}</span><div className="stat-number">{value} <small>{suffix}</small></div></div>
      </div>)}
    </div>
  </section>;
}

function Home({ open, progress }: { open: (mode: Mode) => void; progress: Progress }) {
  const errorCount = Object.values(progress).filter(e => e.wrong > 0).length;
  return <main className="container home">
    <section className="hero">
      <RegionMap preview />
      <div className="hero-content">
        <div className="hero-kicker"><Compass size={16} /> Тренажёр по географии</div>
        <h1>Изучай географию <em>России</em></h1>
        <p>Запоминай 89 субъектов и их административные центры на интерактивной карте.</p>
        <button className="primary hero-action" onClick={() => open('find')}><Play size={17} fill="currentColor" /> Начать тренировку <ArrowRight className="hero-arrow" size={18} /></button>
      </div>
    </section>
    <section className="modes-section" aria-labelledby="modes-title">
      <div className="section-heading"><h2 id="modes-title">Режимы тренировки</h2><span>6 режимов</span></div>
      <div className="mode-grid">
        {(Object.keys(modes) as Mode[]).map(mode => {
          const { title, detail, icon: Icon, color } = modes[mode];
          return <button className="mode-card" key={mode} onClick={() => open(mode)}>
            <span className={'mode-icon ' + color}><Icon size={22} strokeWidth={1.8} /></span>
            <span className="mode-text"><strong>{title}</strong><small>{mode === 'review' && errorCount > 0
              ? 'К повторению: ' + errorCount : detail}</small></span>
            <ArrowUpRight className="mode-arrow" size={17} />
          </button>;
        })}
      </div>
    </section>
    <Summary progress={progress} />
  </main>;
}

function Setup({ mode, settings, setSettings, pool, close, start }: {
  mode: QuizMode; settings: Settings; setSettings: (settings: Settings) => void; pool: Region[];
  close: () => void; start: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const { icon: Icon, color, title, detail } = modes[mode];
  const update = <K extends keyof Settings,>(key: K, value: Settings[K]) => setSettings({ ...settings, [key]: value });
  useEffect(() => { dialog.current?.showModal(); }, []);

  return <dialog className="setup" ref={dialog} onCancel={event => { event.preventDefault(); close(); }}
    onClick={event => { if (event.target === event.currentTarget) close(); }}>
    <div className="setup-content">
      <button className="icon-button close" onClick={close} aria-label="Закрыть"><X size={20} /></button>
      <div className={'mode-icon ' + color}><Icon size={23} /></div>
      <h2>{title}</h2><p>{detail}</p>
      {mode === 'review' && pool.length === 0 && <p className="empty-hint">Ошибок пока нет. Они появятся здесь после тренировок.</p>}
      <fieldset>
        <legend>Вопросов в раунде</legend>
        <div className="segmented">
          {[10, 20, 40, 89].map(count => <button key={count} aria-pressed={count === settings.count}
            onClick={() => update('count', count)}>{count === 89 ? 'Все 89' : count}</button>)}
        </div>
      </fieldset>
      {mode !== 'review' && <div className="filter-row">
        <label>Федеральный округ<select value={settings.district} onChange={event => update('district', event.target.value)}>
          <option value="">Все округа</option>
          {Object.entries(districtNames).map(([id, label]) => <option key={id} value={id}>{label}</option>)}
          <option value="none">Без федерального округа</option>
        </select></label>
        <label>Тип субъекта<select value={settings.type} onChange={event => update('type', event.target.value)}>
          <option value="">Все типы</option>
          {Object.entries(typeNames).map(([id, label]) => <option key={id} value={id}>{label}</option>)}
        </select></label>
      </div>}
      {!isMapQuiz(mode) && <fieldset>
        <legend>Как отвечать</legend>
        <div className="segmented">
          <button aria-pressed={settings.input === 'choice'} onClick={() => update('input', 'choice')}>4 варианта</button>
          <button aria-pressed={settings.input === 'text'} onClick={() => update('input', 'text')}>Ввод текста</button>
        </div>
      </fieldset>}
      <div className="checks">
        <label><input type="checkbox" checked={settings.timer} onChange={event => update('timer', event.target.checked)} /> Таймер раунда</label>
        {mode !== 'review' && <label><input type="checkbox" checked={settings.adaptive} onChange={event => update('adaptive', event.target.checked)} /> Чаще включать сложные регионы</label>}
      </div>
      <button className="primary setup-start" onClick={start} disabled={!pool.length}>
        <Play size={16} fill="currentColor" /> Начать <span>{Math.min(settings.count, pool.length)} / {pool.length}</span>
      </button>
    </div>
  </dialog>;
}

function Quiz({ round, onAnswer, onExit, replay }: {
  round: Round; onAnswer: (id: string, correct: boolean) => void;
  onExit: () => void; replay: (questions: Region[]) => void;
}) {
  const [results, setResults] = useState<Result[]>([]);
  const [index, setIndex] = useState(0);
  const [typed, setTyped] = useState('');
  const [timer, setTimer] = useState(round.settings.timer);
  const [elapsed, setElapsed] = useState(0);
  const [input, setInput] = useState(round.settings.input);
  const accepted = useRef(-1);
  const region = round.questions[index];
  const feedback = results[index];
  const mapQuiz = isMapQuiz(round.mode);
  const answerField = round.mode === 'capital' ? 'capital' : 'name';
  const question = region && (round.mode === 'guess' ? 'Какой субъект выделен?' : round.mode === 'byCapital' ? mapCapital(region) : region.name);
  const options = useMemo(() => region ? choices(region, answerField, shuffled(regions)) : [], [region, answerField]);
  const correct = results.filter(result => result.state === 'correct').length;
  const wrong = results.filter(result => result.state === 'wrong').length;
  const skipped = results.length - correct - wrong;
  const total = round.questions.length;

  const next = useCallback(() => {
    setIndex(previous => previous === index ? previous + 1 : previous);
    setTyped('');
  }, [index]);
  useEffect(() => {
    if (!feedback || feedback.state === 'skipped') return;
    const id = window.setTimeout(next, feedback.state === 'wrong' ? wrongAnswerDelay : 650);
    return () => window.clearTimeout(id);
  }, [feedback, next]);
  useEffect(() => {
    if (!timer || !region || feedback) return;
    const id = window.setInterval(() => setElapsed(value => value + 1), 1000);
    return () => window.clearInterval(id);
  }, [timer, region, feedback]);

  const respond = useCallback((answer?: string) => {
    if (!region || accepted.current === index) return;
    accepted.current = index;
    const right = answer !== undefined && (mapQuiz ? answer === region.id : matches(answer, variants(region, answerField)));
    const wrongRegion = answer && !right && answerField === 'name'
      ? (mapQuiz ? byId.get(answer) : regions.find(candidate => matches(answer, variants(candidate, 'name')))) : undefined;
    const result: Result = {
      region, state: answer === undefined ? 'skipped' : right ? 'correct' : 'wrong',
      answer: wrongRegion?.name ?? answer, wrongId: wrongRegion?.id,
    };
    setResults(previous => [...previous, result]);
    if (answer !== undefined) onAnswer(region.id, right);
  }, [region, index, mapQuiz, answerField, onAnswer]);

  if (!region) {
    const errors = results.filter(result => result.state !== 'correct');
    return <main className="container results-page">
      <button className="back" onClick={onExit}><ArrowLeft size={17} /> К режимам</button>
      <section className="results-card">
        <div className="result-icon"><Trophy size={30} /></div><h1>Раунд завершён</h1>
        <p>{modes[round.mode].title}{elapsed > 0 ? ' · ' + timeText(elapsed) : ''}</p>
        <div className="results-stats">
          <div><strong>{percent(correct, total)}%</strong><span>Точность</span></div>
          <div><strong className="green-text">{correct}</strong><span>Верно</span></div>
          <div><strong className="red-text">{wrong}</strong><span>Ошибки</span></div>
          <div><strong>{skipped}</strong><span>Пропущено</span></div>
        </div>
        <div className="result-actions">
          <button className="primary" onClick={() => replay(shuffled(round.questions))}><RotateCcw size={17} /> Повторить тест</button>
          <button className="secondary" disabled={!errors.length} onClick={() => replay(shuffled(errors.map(result => result.region)))}>Повторить ошибки</button>
        </div>
      </section>
      {errors.length > 0 && <section className="result-errors">
        <h2>Повторить перед следующим раундом</h2>
        {errors.map(({ region: item, state, answer }) => <div className="result-error" key={item.id}>
          <span><strong>{item.name}</strong><small>{item.capital}</small></span>
          <span>{state === 'skipped' ? 'Пропущено' : answer}</span>
        </div>)}
      </section>}
    </main>;
  }

  const instruction = round.mode === 'byCapital' ? 'Найди субъект по центру'
    : round.mode === 'capital' ? 'Назови административный центр'
      : round.mode === 'guess' ? 'Угадай субъект'
        : 'Найди субъект на карте';
  const correctAnswer = round.mode === 'capital' ? region.capital : region.name;
  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (typed.trim()) respond(typed);
  };
  return <main className="container practice active-quiz">
    <div className="activity-toolbar">
      <button className="back" onClick={onExit}><ArrowLeft size={17} /> К режимам</button>
      <div className="score" aria-label="Счёт"><span className="green-text"><Check size={17} /> {correct}</span>
        <span className="red-text"><X size={17} /> {wrong}</span>
        <button className="timer" aria-pressed={timer} onClick={() => setTimer(value => !value)} title={timer ? 'Отключить таймер' : 'Включить таймер'}>
          <Clock3 size={17} /> {timer ? timeText(elapsed) : 'Таймер'}
        </button></div>
    </div>
    <div className="round-progress"><progress value={results.length} max={total} aria-label="Прогресс раунда" /><span>{index + 1} / {total}</span></div>
    <div className="quiz-grid">
      <section className="quiz-prompt">
        <span className="prompt-label">{instruction}</span><h1>{question}</h1>
        {round.mode === 'byCapital' && region.id === 'RU-MOS' && <p>Здесь находится Дом правительства Московской области.</p>}
        {round.mode === 'byCapital' && region.id === 'RU-MOW' && <p>Выбери город федерального значения.</p>}
        {region.note && (round.mode === 'capital' || round.mode === 'byCapital') && feedback && <p className="quiz-note">{region.note}</p>}
      </section>
      <div className="quiz-map"><RegionMap interactive questionKey={index} reviewingMistake={feedback?.state === 'wrong'} choose={mapQuiz && !feedback ? respond : undefined}
        target={!feedback && round.mode === 'guess' ? region.id : undefined}
        correct={feedback ? region.id : undefined} wrong={feedback?.wrongId} /></div>
      <section className="quiz-response" data-map-answer={mapQuiz} data-feedback={Boolean(feedback)}>
        <div className="answer-entry">
          {!mapQuiz && <>
            <div className="answer-tabs">
              <button disabled={Boolean(feedback)} aria-pressed={input === 'choice'} onClick={() => setInput('choice')}>Варианты</button>
              <button disabled={Boolean(feedback)} aria-pressed={input === 'text'} onClick={() => setInput('text')}>Ввод текста</button>
            </div>
            {input === 'choice' ? <div className="choices">
              {options.map((option, position) => <button key={option} disabled={Boolean(feedback)} onClick={() => respond(option)}
                className={feedback && option === correctAnswer ? 'choice-correct' : feedback?.answer === option ? 'choice-wrong' : ''}>
                <span>{position + 1}</span>{option}
              </button>)}
            </div> : <form className="answer-form" onSubmit={submit}>
              <input aria-label="Твой ответ" placeholder="Введи ответ" autoComplete="off" maxLength={96} aria-invalid={feedback?.state === 'wrong' || undefined} value={typed} disabled={Boolean(feedback)} onChange={event => setTyped(event.target.value)} />
              <button className="primary" disabled={!typed.trim() || Boolean(feedback)} type="submit">Проверить</button>
            </form>}
          </>}
          <button className="skip" disabled={Boolean(feedback)} onClick={() => respond()}>Пропустить <ChevronRight size={17} /></button>
        </div>
        <div className="answer-outcome">
          {feedback ? <div className={'feedback ' + feedback.state} role="status">
            {feedback.state === 'correct' ? <Check size={20} /> : feedback.state === 'wrong' ? <X size={20} /> : <CircleHelp size={20} />}
            <div><strong>{feedback.state === 'correct' ? 'Верно!' : feedback.state === 'wrong' ? 'Неверно' : 'Вопрос пропущен'}</strong>
              {feedback.state === 'wrong' ? <>
                <p>Твой ответ: {feedback.answer}</p>
                <p>Правильный ответ: {correctAnswer}</p>
              </> : <p>{correctAnswer}</p>}
            </div>
          {feedback.state === 'wrong' && <div className="feedback-countdown" aria-hidden="true"
            style={{ animationDuration: wrongAnswerDelay + 'ms' }} />}
        </div> : null}
        {feedback && feedback.state !== 'correct' && <button className="primary next" onClick={next}>{index + 1 === total ? 'К результатам' : 'Следующий вопрос'} <ArrowRight size={17} /></button>}
        </div>
      </section>
    </div>
  </main>;
}

function Explore({ onExit, initialRegion }: { onExit: () => void; initialRegion?: string }) {
  const [selected, setSelected] = useState(initialRegion);
  const region = selected ? byId.get(selected) : undefined;
  return <main className="container practice">
    <div className="activity-toolbar"><button className="back" onClick={onExit}><ArrowLeft size={17} /> К режимам</button></div>
    <div className="quiz-grid explore-grid">
      <section className="quiz-prompt">
        <span className="prompt-label">Свободное изучение</span>
        <h1>{region?.name ?? 'Изучай карту'}</h1>
        {region ? <dl className="region-details">
          <dt>Административный центр</dt><dd>{region.capital}</dd>
          <dt>Тип субъекта</dt><dd>{typeNames[region.type]}</dd>
          <dt>Федеральный округ</dt><dd>{region.district ? districtNames[region.district] : 'Не указан'}</dd>
        </dl> : <p>Выбери регион, чтобы узнать его административный центр, тип и федеральный округ.</p>}
        {region?.note && <p>{region.note}</p>}
      </section>
      <div className="quiz-map"><RegionMap interactive choose={setSelected} revealNames target={selected} /></div>
    </div>
  </main>;
}

function Directory({ progress, show }: { progress: Progress; show: (id: string) => void }) {
  const [query, setQuery] = useState('');
  const normalizeSearch = (value: string) => value.trim().toLowerCase().replaceAll('ё', 'е');
  const key = normalizeSearch(query);
  const visible = glossary.filter(r => [r.name, r.capital, ...r.regionAliases, ...r.capitalAliases].some(value => normalizeSearch(value).includes(key)));
  return <main className="container directory">
    <span className="prompt-label">89 субъектов</span><h1>Справочник</h1>
    <p>Субъекты, административные центры и твои результаты по каждому региону.</p>
    <label className="directory-search"><Search size={19} />
      <input value={query} onChange={event => setQuery(event.target.value)} placeholder="Найти субъект или город" aria-label="Найти субъект или город" />
      {query && <button className="icon-button" onClick={() => setQuery('')} aria-label="Очистить поиск"><X size={17} /></button>}
    </label>
    <div className="directory-list">
      {visible.map(region => {
        const stat = progress[region.id];
        return <button className="directory-item" key={region.id} onClick={() => show(region.id)}>
          <span><strong>{region.name}</strong><small>{region.capital}</small></span>
          <span className="directory-score">{stat ? <><span className="green-text">{stat.correct} верно</span><span className="red-text">{stat.wrong} ошибок</span></> : <small>Без ответов</small>}</span>
          <ChevronRight size={17} />
        </button>;
      })}
      {visible.length === 0 && <p className="directory-empty">Ничего не найдено.</p>}
    </div>
  </main>;
}

type Page = 'home' | 'explore' | 'directory' | 'quiz' | 'about';
const storageKey = 'georussia-progress-v1';
function stored(key: string): string | null {
  try { return localStorage.getItem(key); } catch { return null; }
}
function save(key: string, value: string) {
  try { localStorage.setItem(key, value); } catch { /* Training continues when browser storage is disabled. */ }
}

export default function App() {
  const [page, setPage] = useState<Page>('home');
  const [setup, setSetup] = useState<QuizMode>();
  const [settings, setSettings] = useState(initial);
  const [progress, setProgress] = useState(loadProgress);
  const progressRef = useRef(progress);
  const [theme, setTheme] = useState(() => stored('georussia-theme') === 'light' ? 'light' : 'dark');
  const [round, setRound] = useState<Round>();
  const [initialRegion, setInitialRegion] = useState<string>();
  const sequence = useRef(0);
  const pool = useMemo(() => regions.filter(region => setup === 'review'
    ? (progress[region.id]?.wrong ?? 0) > 0
    : (!settings.district || settings.district === (region.district ?? 'none'))
      && (!settings.type || region.type === settings.type)), [setup, progress, settings]);

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    save('georussia-theme', theme);
  }, [theme]);
  useEffect(() => { window.scrollTo(0, 0); }, [page, round?.key]);
  const onAnswer = useCallback((id: string, correct: boolean) => {
    const updated = recordAnswer(progressRef.current, id, correct);
    progressRef.current = updated;
    save(storageKey, JSON.stringify(updated));
    setProgress(updated);
  }, []);

  function navigate(next: Page) {
    setSetup(undefined);
    setInitialRegion(undefined);
    setPage(next);
  }
  function open(mode: Mode) {
    if (mode === 'explore') navigate('explore');
    else setSetup(mode);
  }
  function start() {
    if (!setup || !pool.length) return;
    const questions = makeRound(pool, settings.count, settings.adaptive ? progress : undefined);
    setRound({ mode: setup, questions, settings, key: ++sequence.current });
    navigate('quiz');
  }
  function replay(questions: Region[]) {
    if (round && questions.length) setRound({ ...round, questions, key: ++sequence.current });
  }
  function show(id: string) {
    setInitialRegion(id);
    setPage('explore');
  }
  return <>
    <header className="header"><div className="header-inner container">
      <button className="brand" onClick={() => navigate('home')} aria-label="GeoRussia, главная">
        <span className="brand-icon"><MapIcon size={22} strokeWidth={2.2} /></span><span>Geo<span>Russia</span></span>
      </button>
      <nav aria-label="Основная навигация">
        <button aria-current={page === 'home' || page === 'quiz' ? 'page' : undefined} onClick={() => navigate('home')}><Target size={17} /> <span>Тренировка</span></button>
        <button aria-current={page === 'explore' ? 'page' : undefined} onClick={() => navigate('explore')}><MapIcon size={17} /> <span>Карта</span></button>
        <button aria-current={page === 'directory' ? 'page' : undefined} onClick={() => navigate('directory')}><BookOpen size={17} /> <span>Справочник</span></button>
      </nav>
      <button className="icon-button theme" onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')} aria-label={theme === 'dark' ? 'Светлая тема' : 'Тёмная тема'}>
        {theme === 'dark' ? <Sun size={20} /> : <Moon size={20} />}
      </button>
    </div></header>
    {page === 'home' && <Home open={open} progress={progress} />}
    {page === 'quiz' && round && <Quiz key={round.key} round={round} onAnswer={onAnswer} onExit={() => navigate('home')} replay={replay} />}
    {page === 'explore' && <Explore key={initialRegion} onExit={() => navigate('home')} initialRegion={initialRegion} />}
    {page === 'directory' && <Directory progress={progress} show={show} />}
    {page === 'about' && <main className="container directory about">
      <button className="back" onClick={() => navigate('home')}><ArrowLeft size={17} /> К режимам</button>
      <h1>О приложении</h1>
      <p>{boundaryNote}</p>
      <h2>Источники геоданных</h2>
      <p><a href="https://www.geoboundaries.org/api/current/gbOpen/RUS/ADM1/">geoBoundaries · Россия</a> · <a href="https://www.geoboundaries.org/api/current/gbOpen/UKR/ADM1/">geoBoundaries · Украина</a></p>
      <p><a href="https://www.openstreetmap.org/copyright">© OpenStreetMap contributors</a> · <a href="https://opendatacommons.org/licenses/odbl/1-0/">ODbL 1.0</a></p>
    </main>}
    {page !== 'quiz' && page !== 'about' && <footer className="container footer">
      <button className="back" onClick={() => navigate('about')}><CircleHelp size={16} /> О приложении</button>
    </footer>}
    {setup && <Setup mode={setup} settings={settings} setSettings={setSettings} pool={pool} close={() => setSetup(undefined)} start={start} />}
  </>;
}
