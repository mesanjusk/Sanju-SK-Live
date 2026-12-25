import { Link } from 'react-router-dom';
import { Placeholder } from '../components/store/StorePin';
import { Empty } from './Shell';
import { SaveButton } from './client/CardGrid';
import { photo, priceText } from './lib.mjs';

export default function ComparePage({ cards }) {
  const rows = [...new Map(cards.flatMap((c) => c.specs.map((s) => [s.key, s.label])))];
  if (cards.length < 2) return <Empty><p>Tick “Compare” on two to four cards to see them side by side.</p><Link className="sk-store-btn primary" to="/shop/wedding-cards">See wedding cards</Link></Empty>;
  return (
    <div className="st-table">
      <h1>Compare cards</h1>
      <table>
        <thead><tr><td />{cards.map((c) => <th key={c.id} scope="col"><Link to={c.url}><span className="sk-store-pin-media">{c.image ? <img src={photo(c.image.url, 360)} alt="" /> : <Placeholder product={{ title: c.name, code: c.code, kind: c.kind }} />}</span>{c.name}</Link><SaveButton card={c} withText className="st-link" /></th>)}</tr></thead>
        <tbody>
          <tr><th scope="row">Price</th>{cards.map((c) => <td key={c.id}>{priceText(c)}</td>)}</tr>
          <tr><th scope="row">Smallest order</th>{cards.map((c) => <td key={c.id}>{c.minQty}</td>)}</tr>
          {rows.map(([key, label]) => <tr key={key}><th scope="row">{label}</th>{cards.map((c) => <td key={c.id}>{c.specs.find((s) => s.key === key)?.value || 'Ask us'}</td>)}</tr>)}
        </tbody>
      </table>
    </div>
  );
}
