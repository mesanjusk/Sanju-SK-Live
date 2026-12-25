import Shell, { Crumbs } from './Shell';
import { Plate, SaveButton } from './client/CardGrid';
import { photo, priceText } from './lib.mjs';
export default function ComparePage({ cards, config }) {
  const rows = [...new Map(cards.flatMap((c) => c.specs.map((s) => [s.key, s.label])))];
  return (
    <Shell config={config}><div className="st-wrap"><Crumbs trail={[{ name: 'Home', url: '/' }, { name: 'Compare', url: '/compare' }]} /><div className="st-list-head"><h1>Compare cards</h1></div>
      {cards.length < 2 ? <div className="st-empty"><p>Tick “Compare” on two to four cards to see them side by side.</p><p><a className="st-btn" href="/shop/wedding-cards">See wedding cards</a></p></div>
        : <div className="st-table"><table><thead><tr><th scope="col"><span className="st-sr">Detail</span></th>{cards.map((c) => <th key={c.id} scope="col"><a href={c.url}>{c.image ? <img src={photo(c.image.url, 360)} alt="" width="180" height="240" /> : <Plate card={c} />}{c.name}</a><SaveButton card={c} withText className="st-text" /></th>)}</tr></thead>
          <tbody><tr><th scope="row">Price</th>{cards.map((c) => <td key={c.id}>{priceText(c)}</td>)}</tr><tr><th scope="row">Smallest order</th>{cards.map((c) => <td key={c.id}>{c.minQty}</td>)}</tr>
            {rows.map(([key, label]) => <tr key={key}><th scope="row">{label}</th>{cards.map((c) => <td key={c.id}>{c.specs.find((s) => s.key === key)?.value || 'Ask us'}</td>)}</tr>)}</tbody></table></div>}
    </div></Shell>
  );
}
