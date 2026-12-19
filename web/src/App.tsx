import ShutterCursor from './components/ShutterCursor';
import { Decode, ThemeToggle, Notices } from './components/Interactions';
import Logo from './components/Logo';
import { useEffect, useRef, useState } from 'react';
import { AnimatePresence, MotionConfig, motion } from 'motion/react';
import { load, type Data } from './lib/data';
import PipelineBand from './components/PipelineBand';
import Landing from './pages/Landing';

import RepoSheet from './components/RepoSheet';
import Home from './pages/Home';
import Snap from './pages/Snap';
import Creators from './pages/Creators';
import PipelinePage from './pages/PipelinePage';
import { ago } from './lib/format';

/* Hash routes keep GitHub Pages happy: #/ (landing), #/discover (search, ?q=…), #/snap, #/creators, #/pipeline. */
function parse() {
  const [path, qs] = location.hash.replace(/^#/, '').split('?');
  return {
    path: (!path || path === '/') && new URLSearchParams(qs).has('q') ? '/discover' : path || '/',
    q: new URLSearchParams(qs ?? '').get('q') ?? '',
    repo: new URLSearchParams(qs ?? '').get('repo') ?? '',
  };
}

const NAV = [
  ['/', 'Home'],
  ['/discover', 'Catalog'],
  ['/snap', 'Snap'],
  ['/creators', 'Creators'],
  ['/pipeline', 'Trending'],
] as const;

function scrollToTop() {
  window.scrollTo({ top: 0, behavior: 'smooth' });
}

function Brand({
  header = false,
  hidden = false,
  onHome,
}: {
  header?: boolean;
  hidden?: boolean;
  onHome: () => void;
}) {
  const mark = <><Logo size={header ? 28 : 30} />RepoReel</>;
  return (
    <a className={header ? 'word' : 'footer-brand'} href="#/" aria-label="RepoReel home"
       aria-hidden={hidden} tabIndex={hidden ? -1 : undefined}
       onClick={(event) => {
         if (event.metaKey || event.ctrlKey || event.altKey || event.shiftKey) return;
         event.preventDefault();
         onHome();
       }}>
      <span className="brand-layer">{mark}</span>
      <span className="brand-layer brand-fill" aria-hidden="true">{mark}</span>
    </a>
  );
}

export default function App() {
  const [route, setRoute] = useState(parse);
  const brandNavigation = useRef(false);
  const goHome = () => {
    if (route.path === '/') {
      scrollToTop();
      return;
    }
    brandNavigation.current = true;
    location.hash = '#/';
  };
  const [pastHero, setPastHero] = useState(false);
  useEffect(() => {
    if (route.path !== '/') {
      setPastHero(false);
      return;
    }
    const header = document.querySelector('.work-header')!;
    const update = () => {
      const hero = document.querySelector('.hero-logo-wrap');
      setPastHero(hero ? hero.getBoundingClientRect().bottom <= header.getBoundingClientRect().bottom : false);
    };
    update();
    window.addEventListener('scroll', update, { passive: true });
    window.addEventListener('resize', update);
    return () => {
      window.removeEventListener('scroll', update);
      window.removeEventListener('resize', update);
    };
  }, [route.path]);
  const [data, setData] = useState<Data | null>(null);
  const [error, setError] = useState('');
  const navSearch = useRef<HTMLInputElement>(null);
  useEffect(() => {
    const focusSearch = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault();
        navSearch.current?.focus();
        navSearch.current?.select();
      }
    };
    addEventListener('keydown', focusSearch);
    return () => removeEventListener('keydown', focusSearch);
  }, []);
  useEffect(() => {
    const on = () => setRoute(parse());
    addEventListener('hashchange', on);
    load().then(setData, (e) => setError(String(e)));
    return () => removeEventListener('hashchange', on);
  }, []);
  useEffect(() => {
    if (brandNavigation.current) {
      brandNavigation.current = false;
      scrollToTop();
    } else {
      window.scrollTo({ top: 0 });
    }
  }, [route.path]);

  const go = (path: string, params: Record<string, string> = {}) => {
    const qs = new URLSearchParams(Object.entries(params).filter(([, v]) => v)).toString();
    location.hash = `#${path}${qs ? `?${qs}` : ''}`;
  };
  const openRepo = (row: number) => data && go(route.path, { q: route.q, repo: data.repos[row].n });
  const sheetRow = data && route.repo ? data.byName.get(route.repo.toLowerCase()) : undefined;

  return (
    <MotionConfig reducedMotion="user">
      <header className="work-header">
        <Brand header onHome={goHome} hidden={route.path === '/' && !pastHero} />
        <nav aria-label="Main navigation">
          {NAV.map(([path, label]) => (
            <a
              key={path}
              href={'#' + path}
              aria-current={route.path === path ? 'page' : undefined}
              onClick={() => {
                if (route.path === path) window.scrollTo({ top: 0, behavior: 'smooth' });
              }}
            >
              <Decode text={label} />
            </a>
          ))}
        </nav>
        <div className="quick-actions">
          <ThemeToggle />
          <form
            role="search"
            onSubmit={(e) => {
              e.preventDefault();
              const q = navSearch.current?.value.trim();
              if (q) {
                go('/discover', { q });
                window.scrollTo(0, 0);
              } else navSearch.current?.focus();
            }}
          >
            <input
              key={route.q}
              ref={navSearch}
              name="q"
              defaultValue={route.q}
              placeholder="Search repos"
              aria-label="Search repos"
            />
            <button aria-label="Submit search">
              <svg
                width="17"
                height="17"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2.4"
              >
                <circle cx="10" cy="10" r="7" />
                <path d="m15 15 6 6" />
              </svg>
            </button>
          </form>
        </div>
      </header>
      <main className="site-page">
        <AnimatePresence mode="wait">
          {route.path === '/' ? (
            <motion.div
              key="landing"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.24, ease: [0.16, 1, 0.3, 1] }}
            >
              <Landing data={data} onOpen={openRepo} />
            </motion.div>
          ) : (
            <motion.div
              key={route.path}
              className="workspace"
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -8 }}
              transition={{ duration: 0.28, ease: [0.16, 1, 0.3, 1] }}
            >
              <div className="tool-page">
                <PipelineBand data={data} start={NAV.findIndex(([path]) => path === route.path)} />
                {error && <p className="empty-note wrap">Couldn't load the catalog ({error}).</p>}
                {!data && !error && <div className="boot">Loading the catalog…</div>}
                {data && route.path === '/discover' && (
                  <Home
                    data={data}
                    query={route.q}
                    setQuery={(q) => go('/discover', { q })}
                    onOpen={openRepo}
                  />
                )}
                {data && route.path === '/snap' && <Snap data={data} onOpen={openRepo} />}
                {data && route.path === '/creators' && <Creators data={data} />}
                {data && route.path === '/pipeline' && <PipelinePage data={data} onOpen={openRepo} />}
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </main>
      <footer className="site-footer">
        <Brand onHome={goHome} />
        {data && (
          <span>
            {data.repos.length.toLocaleString()} repos · refreshed {ago(data.generated)}
          </span>
        )}
        <a
          href="https://github.com/adityamalviya04692/Project-RepoReel"
          target="_blank"
          rel="noreferrer"
        >
          Source code ↗
        </a>
        <a href="https://adityamalviya04692.github.io/Portfolio/" target="_blank" rel="noreferrer">
          Aditya Malviya ↗
        </a>
        <button onClick={scrollToTop}>Back to top ↑</button>
        <small>Uses Instagram’s official embeds. Independent of GitHub and Meta.</small>
      </footer>
      <ShutterCursor/>
      <Notices />
      <AnimatePresence>
        {data && sheetRow !== undefined && (
          <RepoSheet
            key="sheet"
            data={data}
            row={sheetRow}
            onClose={() => go(route.path, { q: route.q })}
            onOpen={(row) => go(route.path, { q: route.q, repo: data.repos[row].n })}
          />
        )}
      </AnimatePresence>
    </MotionConfig>
  );
}
