import { useEffect, useRef, useState } from 'react';

// Work: projects, benchmarks, and advisories, in the order they are shown.
// A sibling is another site of mine. It opens in this tab, and its button's plane carries the page
// there and back. A sibling whose page is headed with the button's title takes the title across too.
// See public/morph.js.
const WORK = [
  { name: 'TideSurf', href: 'https://github.com/tidesurf/core' },
  { name: 'Project Yukigumo', href: 'https://yukigumo.mercuriusdream.com/', sibling: true },
  { name: 'CVE-2026-106340', href: 'https://nvd.nist.gov/vuln/detail/cve-2026-106340' },
  { name: 'CSAT-benchmark-smol', href: 'https://csat.mercuriusdream.com/', sibling: true, across: 'title' },
];

// Essays on this origin, in the order they are shown. They follow the work as buttons of the same
// kind. Opening one grows its page out of the button, and the title travels into the page's heading.
// An essay may have a second form on a page of its own (`also`). Its button then parts in two under
// the pointer or the focus, one for each form: see WorkPair.
const ESSAYS = [
  {
    name: "The Defender's Widowmaker",
    href: '/defenders-widowmaker/',
    form: 'Essay',
    also: { form: 'Serenade', href: '/defenders-widowmaker/serenade/' },
  },
  { name: 'Machines of Loving Export Controls', href: '/loving-controls/' },
  { name: 'You are not ensuring', href: '/you-are-not/' },
];

const SOCIALS = [
  { name: 'Google VRP', href: 'https://bughunters.google.com/profile/3dfc69d5-8b8a-4754-80ab-ba59a56e7295' },
  { name: 'GitHub', href: 'https://github.com/mercuriusdream' },
  { name: 'X', href: 'https://x.com/mercuriusdream' },
  { name: 'Email', href: 'mailto:mercuriusdream@mercuriusdream.com' },
];

function SiteLink({ href, children, className = '', label, sibling = false, across }) {
  const newTab = /^https?:/.test(href) && !sibling;
  return (
    <a
      href={href}
      className={className}
      aria-label={label}
      data-morph-row={sibling || href.startsWith('/') ? '' : undefined}
      data-morph-across={across}
      target={newTab ? '_blank' : undefined}
      rel={newTab ? 'noopener noreferrer' : undefined}
    >
      {children}
    </a>
  );
}

// A work in two forms. Without a pointer to hover with, it is two buttons: the title, and the second
// form's name. Under a pointer it is one button that parts in two (styles.css). Each link is named
// in full, since what it shows is only half of that. The first copy of the title is never seen: it
// keeps the item as wide as its title while the links' own contents are placed over it.
function WorkPair({ item }) {
  return (
    <li className="work-item work-pair">
      <span className="work-name pair-size" aria-hidden="true">
        {item.name}
      </span>
      <SiteLink href={item.href} className="work-link" label={`${item.name}, ${item.form}`}>
        <span className="work-name pair-title" data-morph-part="title">
          {item.name}
        </span>
        <span className="work-name pair-form">{item.form}</span>
      </SiteLink>
      <SiteLink href={item.also.href} className="work-link" label={`${item.name}, ${item.also.form}`}>
        <span className="work-name pair-form">{item.also.form}</span>
      </SiteLink>
    </li>
  );
}

// A link to another site asks first. Its dialog grows out of the plane that was pressed, the way a
// page here grows out of its button, and folds back into it when dismissed. The dialog's own link
// opens the site, so the browser sees the press it is. Siblings, pages here and mail open as they
// always did, and so does a press with a modifier key: that already asks for a new tab.
const EASE = 'cubic-bezier(0.2, 0, 0, 1)';

// The dialog's plane, between where it rests and the link's plane: one movement on the compositor,
// timed as morph.js times a plane by how far its edges travel. The plane moves rather than clips, so
// its contents wait until it is nearly round them, and leave first. Under reduced motion the dialog
// fades where it is.
function fold(dialog, link, opening) {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) {
    dialog.style.setProperty('--leave-dur', '160ms');
    return [dialog.animate({ opacity: opening ? [0, 1] : [1, 0] }, { duration: 160, fill: 'both' })];
  }
  const to = dialog.getBoundingClientRect();
  const from = link.getBoundingClientRect();
  const travel = Math.max(...['left', 'top', 'right', 'bottom'].map(side => Math.abs(from[side] - to[side])));
  const duration = Math.round(Math.min(360, Math.max(180, 100 + 1.25 * travel ** 0.75)));
  const atLink = `translate(${from.left - to.left}px, ${from.top - to.top}px) scale(${(from.right - from.left) / to.width}, ${(from.bottom - from.top) / to.height})`;
  const plane = { pseudoElement: '::before', fill: 'both' };
  dialog.style.setProperty('--leave-dur', `${duration}ms`);
  return [
    dialog.animate({ transform: opening ? [atLink, 'none'] : ['none', atLink] }, { ...plane, duration, easing: EASE }),
    opening
      ? dialog.animate({ opacity: [0, 1] }, { ...plane, duration: duration * 0.15 })
      : dialog.animate({ opacity: [1, 0] }, { ...plane, duration: duration * 0.3, delay: duration * 0.7 }),
    opening
      ? dialog.firstElementChild.animate({ opacity: [0, 0, 1], offset: [0, 0.4, 1] }, { duration, fill: 'both' })
      : dialog.firstElementChild.animate({ opacity: [1, 0] }, { duration: duration * 0.35, fill: 'both' }),
  ];
}

function LeaveDialog() {
  const dialog = useRef(null);
  const go = useRef(null);
  const moving = useRef([]);
  const [leave, setLeave] = useState(null);

  useEffect(() => {
    const ask = event => {
      const link = event.target.closest?.('a[target="_blank"]');
      if (!link || dialog.current.contains(link) || event.defaultPrevented || event.button !== 0) return;
      if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      event.preventDefault();
      setLeave({ url: new URL(link.href), link });
    };
    document.addEventListener('click', ask);
    return () => document.removeEventListener('click', ask);
  }, []);

  useEffect(() => {
    if (!leave) return;
    dialog.current.showModal();
    go.current.focus();
    moving.current = fold(dialog.current, leave.link, true);
  }, [leave]);

  const shut = () => {
    const el = dialog.current;
    if (!el.open || 'shut' in el.dataset) return;
    el.dataset.shut = '';
    for (const animation of moving.current) animation.cancel();
    moving.current = fold(el, leave.link, false);
    Promise.all(moving.current.map(animation => animation.finished)).then(() => el.close(), () => {});
  };

  // However it closed, it opens next time from nothing.
  const closed = () => {
    const el = dialog.current;
    for (const animation of moving.current) animation.cancel();
    moving.current = [];
    delete el.dataset.shut;
    el.removeAttribute('style');
  };

  return (
    <dialog
      ref={dialog}
      className="leave"
      aria-labelledby="leave-title"
      onCancel={event => {
        event.preventDefault();
        shut();
      }}
      onClose={closed}
      onClick={event => event.target === event.currentTarget && shut()}
    >
      <div className="leave-body">
        <p id="leave-title">Open {leave?.url.host}?</p>
        <p className="leave-url">{leave?.url.href}</p>
        <div className="leave-actions">
          <a ref={go} className="work-link" href={leave?.url.href} target="_blank" rel="noopener noreferrer" onClick={shut}>
            Open
          </a>
          <button type="button" className="work-link" onClick={shut}>
            Cancel
          </button>
        </div>
      </div>
    </dialog>
  );
}

export default function App() {
  return (
    <div className="app">
      <a className="skip-link" href="#main">Skip to content</a>

      <div className="stage" style={{ '--work-rows': Math.ceil((WORK.length + ESSAYS.length) / 2) }}>
        <div className="portrait" aria-hidden="true">
          <img src="/portrait.svg" alt="" />
        </div>

        <main className="profile" id="main">
          <section className="identity" aria-labelledby="name">
            <h1 id="name" lang="ja">
              <ruby>
                <span data-morph="name">霧雲</span>
                <rt>きりぐも</rt>
              </ruby>
            </h1>
          </section>

          <nav className="link-groups" aria-label="Personal links">
            <section className="link-group" aria-label="Work and essays">
              <ul className="work-list">
                {[...WORK, ...ESSAYS].map(item => item.also ? <WorkPair key={item.href} item={item} /> : (
                  <li key={item.href} className="work-item">
                    <SiteLink
                      href={item.href}
                      className="work-link"
                      sibling={item.sibling}
                      across={item.across}
                    >
                      <span
                        className="work-name"
                        data-morph-part={item.across || item.href.startsWith('/') ? 'title' : undefined}
                      >
                        {item.name}
                      </span>
                    </SiteLink>
                  </li>
                ))}
              </ul>
            </section>

            <section className="link-group social-group" aria-label="Social links">
              <ul className="social-list">
                {SOCIALS.map(social => (
                  <li key={social.name}>
                    <SiteLink href={social.href} className="social-link">
                      {social.name}
                    </SiteLink>
                  </li>
                ))}
              </ul>
            </section>
          </nav>
        </main>

        <footer className="site-footer">
          <span className="account-handle">@mercuriusdream</span>
          <SiteLink href="https://icp.gov.moe/?keyword=20260535" className="icp-link">
            <span lang="zh-CN">萌ICP备20260535号</span>
          </SiteLink>
          <SiteLink href="https://mizukiakiyama.com" className="egg-link" label="Smirnova Oyama is cute">
            <span className="emoji">🍥</span>
          </SiteLink>
        </footer>
      </div>

      <LeaveDialog />
    </div>
  );
}
