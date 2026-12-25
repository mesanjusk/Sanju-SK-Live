import Shell, { Crumbs, Offline } from './Shell';
import PackageBuilder from './client/PackageBuilder';
export default function PackagesPage({ data }) {
  if (!data) return <Shell><Offline what="This page" /></Shell>;
  return (
    <Shell config={data.config} current="/wedding-packages"><div className="st-wrap st-service"><Crumbs trail={[{ name: 'Home', url: '/' }, { name: 'Wedding packages', url: '/wedding-packages' }]} />
      <header><h1>Wedding packages</h1><p>Order the cards together with the invitations, boards and tags you need, in matching wording and colours. Choose a set, add to it, and we will send one price.</p></header>
      {data.packages.length ? <PackageBuilder packages={data.packages} whatsapp={data.config.whatsapp} /> : <p>Tell us what you need on WhatsApp and we will quote for the set.</p>}</div></Shell>
  );
}
