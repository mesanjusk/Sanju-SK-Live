'use client';
// The first thing on the home page: a sample invitation that takes the
// visitor's own names, in the language they choose. It is a sketch of how
// wording is set, not a picture of a product.
import { useId, useState } from 'react';
import { ArchBorder, Lotus } from './Ornaments';

const TEXT = {
  mr: { label: 'मराठी', open: '॥ श्री गणेशाय नमः ॥', title: 'शुभ विवाह', join: 'आणि', sample: ['अनिकेत', 'मृणाल'], close: 'आपली उपस्थिती प्रार्थनीय आहे', locale: 'mr-IN' },
  hi: { label: 'हिन्दी', open: '॥ श्री गणेशाय नमः ॥', title: 'शुभ विवाह', join: 'संग', sample: ['अभिषेक', 'काव्या'], close: 'आप सादर आमंत्रित हैं', locale: 'hi-IN' },
  en: { label: 'English', open: 'Together with their families', title: 'Wedding invitation', join: 'and', sample: ['Aniket', 'Mrunal'], close: 'request the pleasure of your company', locale: 'en-IN' },
};
const dateText = (iso, locale) => { const d = new Date(iso + 'T00:00:00Z'); return iso && !Number.isNaN(d.getTime()) ? d.toLocaleDateString(locale, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' }) : ''; };

export default function InviteDemo() {
  const [lang, setLang] = useState('mr'), [names, setNames] = useState(['', '']), [date, setDate] = useState('');
  const t = TEXT[lang], id = useId();
  const shown = names.map((n, i) => n.trim() || t.sample[i]);
  const long = Math.max(...shown.map((n) => [...n].length));
  return (
    <div className="st-demo">
      <div className="st-invite" lang={lang}>
        <ArchBorder />
        <div className="st-invite-text">
          <Lotus />
          <p className="st-invite-open">{t.open}</p>
          <p className="st-invite-title">{t.title}</p>
          <p className="st-invite-names" style={{ fontSize: long > 18 ? '1.35rem' : long > 12 ? '1.7rem' : undefined }}><span>{shown[0]}</span><small>{t.join}</small><span>{shown[1]}</span></p>
          {dateText(date, t.locale) && <p className="st-invite-date">{dateText(date, t.locale)}</p>}
          <p className="st-invite-close">{t.close}</p>
        </div>
      </div>
      <form className="st-demo-form" onSubmit={(e) => e.preventDefault()} aria-label="Try your names on a sample invitation">
        <p className="st-demo-head">Try your names on it</p>
        <div className="st-seg" role="group" aria-label="Language">
          {Object.entries(TEXT).map(([k, v]) => <button key={k} type="button" lang={k} aria-pressed={lang === k} onClick={() => setLang(k)}>{v.label}</button>)}
        </div>
        <div className="st-demo-fields">
          <label htmlFor={id + 'a'}>First name<input id={id + 'a'} maxLength={28} autoComplete="off" value={names[0]} onChange={(e) => setNames([e.target.value, names[1]])} placeholder={t.sample[0]} /></label>
          <label htmlFor={id + 'b'}>Second name<input id={id + 'b'} maxLength={28} autoComplete="off" value={names[1]} onChange={(e) => setNames([names[0], e.target.value])} placeholder={t.sample[1]} /></label>
          <label htmlFor={id + 'd'}>Wedding date<input id={id + 'd'} type="date" value={date} onChange={(e) => setDate(e.target.value)} /></label>
        </div>
        <p className="st-note">A sample to show how wording looks. The real layout depends on the card you choose.</p>
      </form>
    </div>
  );
}
