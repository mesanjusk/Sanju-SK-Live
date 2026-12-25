import { useEffect, useState } from 'react';
import { paise } from '../lib.mjs';
import EnquiryForm from './EnquiryForm';

export default function PackageBuilder({ packages, whatsapp }) {
  const [id, setId] = useState(packages[0].id), [add, setAdd] = useState([]);
  useEffect(() => { const from = () => { const h = decodeURIComponent(window.location.hash.slice(1)); if (packages.some((p) => p.id === h)) { setId(h); setAdd([]); } }; from(); window.addEventListener('hashchange', from); return () => window.removeEventListener('hashchange', from); }, [packages]);
  const p = packages.find((x) => x.id === id);
  const all = [...p.includes, ...add];
  return (
    <div className="st-packer">
      <fieldset className="st-packs"><legend>Choose a set</legend>{packages.map((x) => <label key={x.id} id={x.id} className={x.id === id ? 'is-on' : ''}><input type="radio" name="pack" checked={x.id === id} onChange={() => { setId(x.id); setAdd([]); }} /><span><b>{x.name}</b>{x.includes.join(', ')}<small>{x.pricePaise ? `From ${paise(x.pricePaise)}${x.priceNote ? `, ${x.priceNote}` : ''}` : 'Price on quotation'}</small></span></label>)}</fieldset>
      {p.addons.length > 0 && <fieldset className="sk-store-services"><legend>Add to the set</legend>{p.addons.filter((a) => !p.includes.includes(a)).map((a) => <label key={a} className={add.includes(a) ? 'is-on' : ''}><input type="checkbox" checked={add.includes(a)} onChange={() => setAdd(add.includes(a) ? add.filter((x) => x !== a) : [...add, a])} />{a}</label>)}</fieldset>}
      <EnquiryForm key={id} kind="package" title="Ask for the price of this set" submit="Send request" whatsapp={whatsapp} payload={{ packageName: p.name, choices: all }} message={(f) => `Hello SANJU SK Digital,\n\nPlease quote for this wedding set: ${p.name}\n${all.map((x) => '• ' + x).join('\n')}\n\nCards needed: ${f.quantity || ''}\nWedding Date: ${f.weddingDate || ''}\nDelivery Location: ${f.city || ''}`} />
    </div>
  );
}
