import { Fragment, useEffect, useRef } from 'react';

// Work: projects, benchmarks, and advisories, in the order they are shown.
// A sibling is another site of mine. It opens in this tab, and its button's plane carries the page
// there and back. A sibling whose page is headed with the button's title takes the title across too.
// See public/morph.js.
const WORK = [
  { name: 'TideSurf', href: 'https://github.com/tidesurf/core' },
  { name: 'Project Yukigumo', href: 'https://yukigumo.mercuriusdream.com/', sibling: true },
  { name: 'reasoning_extraction', href: 'https://extraction.mercuriusdream.com/', sibling: true, across: 'title' },
  { name: 'CVE-2026-106340', href: 'https://nvd.nist.gov/vuln/detail/cve-2026-106340' },
  { name: 'CSAT-benchmark-smol', href: 'https://csat.mercuriusdream.com/', sibling: true, across: 'title' },
];

// Essays on this origin, in the order they are shown. They follow the work as buttons of the same
// kind. Opening one grows its page out of the button, and the title travels into the page's heading.
// An essay may have a second form on a page of its own (`also`). That form's button stands against
// the essay's; under a pointer it waits beneath it until the pointer or the focus reaches the essay
// (styles.css).
const ESSAYS = [
  { name: 'About recent data neolab incidents', href: '/neolab-incidents/' },
  { name: 'You Must Face the Frontier, Part 4', href: '/you-must-face-the-frontier-part-4/' },
  { name: 'You Must Face the Frontier, Part 3', href: '/you-must-face-the-frontier-part-3/' },
  {
    name: "The Defender's Widowmaker",
    href: '/defenders-widowmaker/',
    also: { form: 'Serenade', href: '/defenders-widowmaker/serenade/' },
  },
  { name: 'Machines of Loving Export Controls', href: '/loving-controls/' },
  { name: 'You are not ensuring', href: '/you-are-not/' },
];

// Work and essays stand behind a button each, the two halves of one line: What I did and what I wrote.
// Pressing one grows its group's plane out of the button, under its line, as the dialog asking
// before a link leaves the site grows out of that link; pressing it again, Escape, or a press
// elsewhere folds it back in. One is open at a time. Whether a group is open is kept on its
// markup, not in React: public/morph.js opens the group a page is closing into before the first
// frame, and a press reads what it finds there.
const GROUPS = [
  { id: 'did', lead: 'What I', label: 'did', items: WORK },
  { id: 'wrote', lead: 'what I', label: 'wrote', items: ESSAYS },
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

// A group's plane between its button and where it rests: public/morph.js's fold(), which also grows
// the dialog that asks before a link leaves the site. Its button reads expanded from the press on,
// so a press while it folds back opens it again. Shut, it is hidden.
const flipping = new WeakMap();

function flip(button, opening) {
  const panel = document.getElementById(button.getAttribute('aria-controls'));
  for (const animation of flipping.get(panel) ?? []) animation.cancel();
  button.setAttribute('aria-expanded', String(opening));
  if (opening) panel.hidden = false;
  const moving = window.morph.fold(panel, button, opening);
  flipping.set(panel, moving);
  if (opening) return;
  Promise.all(moving.map(animation => animation.finished)).then(() => {
    panel.hidden = true;
    for (const animation of moving) animation.cancel();
    panel.removeAttribute('style');
  }, () => {});
}

function WorkItem({ item }) {
  return (
    <li className={item.also ? 'work-item work-pair' : 'work-item'}>
      <SiteLink href={item.href} className="work-link" sibling={item.sibling} across={item.across}>
        <span className="work-name" data-morph-part={item.across || item.href.startsWith('/') ? 'title' : undefined}>
          {item.name}
        </span>
      </SiteLink>
      {item.also && (
        <SiteLink href={item.also.href} className="work-link work-also" label={`${item.name}, ${item.also.form}`}>
          <span className="work-name">{item.also.form}</span>
        </SiteLink>
      )}
    </li>
  );
}

function Folds() {
  const folds = useRef(null);

  useEffect(() => {
    const el = folds.current;
    const open = () => el.querySelector('[aria-expanded="true"]');
    const key = event => {
      const button = open();
      if (event.key !== 'Escape' || !button || document.querySelector('dialog[open]')) return;
      if (el.contains(document.activeElement)) button.focus();
      flip(button, false);
    };
    const away = event => {
      const button = open();
      if (!button || el.contains(event.target) || event.target.closest?.('dialog')) return;
      flip(button, false);
    };
    document.addEventListener('keydown', key);
    // A click, not a press: a finger that only scrolls the page leaves the group open.
    document.addEventListener('click', away);
    return () => {
      document.removeEventListener('keydown', key);
      document.removeEventListener('click', away);
    };
  }, []);

  const press = event => {
    const button = event.currentTarget;
    for (const other of folds.current.querySelectorAll('[aria-expanded="true"]')) if (other !== button) flip(other, false);
    flip(button, button.getAttribute('aria-expanded') !== 'true');
  };

  return (
    <div className="folds" ref={folds}>
      {GROUPS.map(({ id, lead, label, items }, i) => (
        <Fragment key={id}>
          {i > 0 && <span className="fold-and">and</span>}
          <button type="button" className="work-link fold" aria-expanded="false" aria-controls={id} onClick={press}>
            <span className="work-name">
              <span className="fold-lead">{lead} </span>
              {label}
            </span>
          </button>
          <div className="fold-panel" id={id} hidden>
            <ul className="work-list">
              {items.map(item => (
                <WorkItem key={item.href} item={item} />
              ))}
            </ul>
          </div>
        </Fragment>
      ))}
    </div>
  );
}

export default function App() {
  return (
    <div className="app">
      <a className="skip-link" href="#main">Skip to content</a>

      <div className="stage">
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
              <Folds />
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

    </div>
  );
}
